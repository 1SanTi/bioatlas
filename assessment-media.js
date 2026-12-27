/* 原件只在本机解码。PDF 使用站内阅读器同一份 PDF.js，在需要时才加载。 */
(function (B, Store) {
  'use strict';
  const types = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', pdf:'application/pdf', txt:'text/plain'};
  const accept = '.png,.jpg,.jpeg,.webp,.pdf,.txt';
  const text = async file => {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', {fatal:true}).decode(buf); }
    catch { return new TextDecoder('gb18030').decode(buf); }
  };
  function fileInfo(file, role = 'paper') {
    const type = types[file.name.split('.').pop().toLowerCase()];
    if (!type || !file.size || file.size > (type === 'text/plain' ? 1 : 20)*1024*1024)
      throw Error(file.name + ' 无法导入，请选用非空 JPG、PNG、WebP、PDF（每份不超过 20 MB）或 TXT（不超过 1 MB）。');
    return {id:B.id(), role, name:file.name, type, size:file.size};
  }
  async function imageCanvas(file) {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 2200 / Math.max(image.width,image.height), 1600 / image.width);
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(image.width*scale));
      cv.height = Math.max(1, Math.round(image.height*scale));
      const ctx = cv.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,cv.width,cv.height);
      ctx.drawImage(image,0,0,cv.width,cv.height);
      return cv;
    } finally { image.close(); }
  }
  async function* pages(file, type, limit = 1) {
    if (type !== 'application/pdf') {
      yield {canvas:await imageCanvas(file), page:1, count:1};
      return;
    }
    const pdf = await import('./vendor/pdfjs/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
    const loader = pdf.getDocument({data:await file.arrayBuffer(), isEvalSupported:false, useSystemFonts:true});
    try {
      const doc = await loader.promise;
      for (let i = 1; i <= Math.min(limit, doc.numPages); i++) {
        const page = await doc.getPage(i);
        const box = page.getViewport({scale:1});
        const viewport = page.getViewport({scale:Math.min(1600/box.width, 2200/box.height)});
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(viewport.width);
        cv.height = Math.ceil(viewport.height);
        await page.render({canvasContext:cv.getContext('2d',{willReadFrequently:true}), viewport}).promise;
        page.cleanup();
        yield {canvas:cv, page:i, count:doc.numPages};
      }
    } finally { await loader.destroy(); }
  }

  async function recognize(j, sub) {
    if (!B.ready(j)) return;
    const choices = j.items.filter(q => q.kind === 'choice');
    const canScan = choices.length && choices.length <= 25 &&
      choices.every((q, i) => q.id === j.items[i].id) && choices.some(q => !sub.marks[q.id]?.answer);
    B.localGrade(j, sub);
    if (!canScan) return;
    for (const meta of sub.files) {
      if (meta.type === 'text/plain') continue;
      for await (const {canvas} of pages(await Store.blob(meta), meta.type)) {
        const result = BioSheet.read(canvas);
        if (!result || !result.answers.slice(0,choices.length).some(Boolean)) continue;
        choices.forEach((q,i) => {
          if (sub.marks[q.id]?.answer) return;
          sub.marks[q.id] = B.mark(q,result.answers[i] || '空白','OMR',result.confidences[i]);
        });
        return;
      }
    }
  }

  // 只解包 XLSX 里的首张表与共享字符串，限制解压大小，不计算公式或加载外部链接。
  async function workbook(file) {
    if (file.size > 8*1024*1024) throw Error('名单文件过大，请仅保留学号和姓名两列。');
    const bytes = new Uint8Array(await file.arrayBuffer()), view = new DataView(bytes.buffer);
    const u16 = i => view.getUint16(i,true), u32 = i => view.getUint32(i,true);
    let end = bytes.length-22;
    while (end >= 0 && u32(end) !== 0x06054b50) end--;
    if (end < 0) throw Error('无法读取表格，请另存为 XLSX，或直接粘贴两列名单。');
    const entries = new Map(), decoder = new TextDecoder();
    let pos = u32(end + 16);
    for (let n = 0; n < u16(end+10); n++) {
      if (u32(pos) !== 0x02014b50) break;
      const length = u16(pos+28), name = decoder.decode(bytes.slice(pos+46,pos+46+length));
      entries.set(name, {offset:u32(pos+42), method:u16(pos+10), length:u32(pos+20)});
      pos += 46 + length + u16(pos+30) + u16(pos+32);
    }
    async function xml(name) {
      const e = entries.get(name);
      if (!e) return null;
      const off = e.offset + 30 + u16(e.offset+26) + u16(e.offset+28);
      let stream = file.slice(off,off+e.length).stream();
      if (e.method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
      const reader = stream.getReader();
      let size = 0, content = '';
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 12*1024*1024) { await reader.cancel(); throw Error('表格内容过大，请直接粘贴名单。'); }
        content += decoder.decode(value,{stream:true});
      }
      const doc = new DOMParser().parseFromString(content+decoder.decode(),'application/xml');
      if (doc.querySelector('parsererror')) throw Error('表格解析失败，可改用粘贴名单。');
      return doc;
    }
    const strings = [...(await xml('xl/sharedStrings.xml'))?.querySelectorAll('si') || []].map(el => el.textContent);
    const sheet = await xml('xl/worksheets/sheet1.xml');
    if (!sheet) throw Error('没有找到首张工作表，请复制名单粘贴到输入框。');
    return [...sheet.querySelectorAll('sheetData row')].map(row => {
      const cells = [];
      for (const cell of row.querySelectorAll('c')) {
        const ref = cell.getAttribute('r') || '';
        if (!/^[A-Z]\d+$/.test(ref)) continue;
        const raw = cell.querySelector('v, is')?.textContent || '';
        cells[ref.charCodeAt(0)-65] = cell.getAttribute('t') === 's' ? strings[Number(raw)] : raw;
      }
      return cells.join('\t').trimEnd();
    }).filter(Boolean).join('\n');
  }
  window.BioMedia = {accept, fileInfo, text, pages, recognize, workbook};
})(BioBook, BioStore);
