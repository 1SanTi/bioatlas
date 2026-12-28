/* 原件只在本机解码。PDF 使用站内阅读器同一份 PDF.js，在需要时才加载。 */
(function (B, Store) {
  'use strict';
  const docx='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const xlsx='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const isText=f=>[docx,xlsx,'text/plain'].includes(f.type);
  const isImage=f=>/^image\//.test(f?.type||'');
  const normRotation=r=>((Math.round((Number(r)||0)/90)*90)%360+360)%360;
  const types = {docx,xlsx,csv:'text/plain',png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', pdf:'application/pdf', txt:'text/plain'};
  const accept = Object.keys(types).map(k=>'.'+k).join(',');
  const text = async (file,mime=file.type) => {
    if(mime===docx || mime===xlsx){
      const value=mime===xlsx ? await workbook(file) : await wordText(file);
      if(!value.trim())throw Error('文档没有可读取的文字。如含扫描件或插图，请另存为 PDF。');
      return value;
    }
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', {fatal:true}).decode(buf); }
    catch { return new TextDecoder('gb18030').decode(buf); }
  };
  function fileInfo(file, role = 'paper') {
    const type = types[file.name.split('.').pop().toLowerCase()];
    if (/\.doc$/i.test(file.name)) throw Error('请将旧版 DOC 另存为 DOCX 或 PDF。');
    if(type===xlsx && file.size>8*1024*1024)throw Error('XLSX 需小于或等于 8 MB。');
    if (!Object.values(types).includes(type) || !file.size || file.size > (type === 'text/plain' ? 1 : 20)*1024*1024)
      throw Error(file.name + ' 无法导入，请选用非空 JPG、PNG、WebP、PDF、DOCX（每份不超过 20 MB）、XLSX（不超过 8 MB）或 TXT、CSV（不超过 1 MB）。');
    return {id:B.id(), role, name:file.name, type, size:file.size, rotation:0};
  }
  // 照片可在上传/预览时按 90° 旋转，旋转只记录在元数据中，原件保持不变。
  async function imageCanvas(file, rotation = 0) {
    const image = await createImageBitmap(file);
    try {
      const deg = normRotation(rotation), swap = deg === 90 || deg === 270;
      const outW = swap ? image.height : image.width, outH = swap ? image.width : image.height;
      const scale = Math.min(1, 2200 / Math.max(outW,outH), 1600 / outW);
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(outW*scale));
      cv.height = Math.max(1, Math.round(outH*scale));
      const ctx = cv.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,cv.width,cv.height);
      if (deg) {
        ctx.save();
        ctx.translate(cv.width/2, cv.height/2);
        ctx.rotate(deg * Math.PI / 180);
        ctx.drawImage(image, -image.width*scale/2, -image.height*scale/2, image.width*scale, image.height*scale);
        ctx.restore();
      } else {
        ctx.drawImage(image,0,0,cv.width,cv.height);
      }
      return cv;
    } finally { image.close(); }
  }
  async function thumb(file, rotation = 0, size = 160) {
    const image = await createImageBitmap(file);
    try {
      const deg = normRotation(rotation), swap = deg === 90 || deg === 270;
      const outW = swap ? image.height : image.width, outH = swap ? image.width : image.height;
      const scale = Math.min(1, size / Math.max(outW, outH));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(outW * scale));
      cv.height = Math.max(1, Math.round(outH * scale));
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      if (deg) {
        ctx.save();
        ctx.translate(cv.width / 2, cv.height / 2);
        ctx.rotate(deg * Math.PI / 180);
        ctx.drawImage(image, -image.width * scale / 2, -image.height * scale / 2, image.width * scale, image.height * scale);
        ctx.restore();
      } else {
        ctx.drawImage(image, 0, 0, cv.width, cv.height);
      }
      return cv;
    } finally { image.close(); }
  }
  async function* pages(file, type, limit = 1, start = 1, rotation = 0) {
    if (type !== 'application/pdf') {
      if (start <= 1) yield {canvas:await imageCanvas(file, rotation), page:1, count:1};
      return;
    }
    const pdf = await import('./vendor/pdfjs/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
    const loader = pdf.getDocument({data:await file.arrayBuffer(), isEvalSupported:false, useSystemFonts:true});
    try {
      const doc = await loader.promise;
      const end = Number.isFinite(limit) ? Math.min(start + limit - 1, doc.numPages) : doc.numPages;
      for (let i = Math.max(1, start); i <= end; i++) {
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
      if (isText(meta)) continue;
      for await (const {canvas} of pages(await Store.blob(meta), meta.type, 1, 1, meta.rotation||0)) {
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

  // 仅读取指定 XML，不执行宏、公式，也不请求外部资源。
  async function officeXML(file) {
    const bytes = new Uint8Array(await file.arrayBuffer()), view = new DataView(bytes.buffer);
    const u16 = i => view.getUint16(i,true), u32 = i => view.getUint32(i,true);
    let end = bytes.length-22;
    while (end >= 0 && u32(end) !== 0x06054b50) end--;
    if (end < 0) throw Error('无法打开 Office 文档，请检查文件格式或移除密码。');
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
        if (size > 12*1024*1024) { await reader.cancel(); throw Error('文档解压后过大，请拆分后上传。'); }
        content += decoder.decode(value,{stream:true});
      }
      if (/<!DOCTYPE/i.test(content)) throw Error('不支持此文档格式。');
      const doc = new DOMParser().parseFromString(content+decoder.decode(),'application/xml');
      if (doc.querySelector('parsererror')) throw Error('文档格式异常，请重新另存为 Office 文档。');
      return doc;
    }
    return xml;
  }
  async function wordText(file) {
    const xml=await officeXML(file);
    const doc=await xml('word/document.xml');
    if(!doc)throw Error('没有找到 Word 正文。');
    const parts=[];
    for(const node of doc.getElementsByTagName('*')){
      switch(node.localName){
        case 'p': parts.push('\n');break;
        case 't': parts.push(node.textContent);break;
        case 'tab': parts.push('\t');break;
        case 'br': case 'cr': parts.push('\n');break;
      }
    }
    return parts.join('').trim();
  }
  async function workbook(file) {
    if (file.size > 8*1024*1024) throw Error('表格过大，请保留必要内容。');
    const xml=await officeXML(file);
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
  // 只从画布开始拖动，按钮和可复制的正文保留浏览器默认行为。
  function panCanvas(box){
    let drag=null, moved=false;
    box.addEventListener('pointerdown',e=>{
      moved=false;
      if(e.button!==0 || !e.isPrimary || e.pointerType==='touch' || e.target.tagName!=='CANVAS')return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:box.scrollLeft,top:box.scrollTop};
      e.target.setPointerCapture(e.pointerId);
      box.classList.add('panning');
    });
    box.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId)return;
      const dx=drag.x-e.clientX,dy=drag.y-e.clientY;
      if(!moved && Math.hypot(dx,dy)<4)return;
      moved=true;
      box.scrollTo(drag.left+dx,drag.top+dy);
    });
    box.addEventListener('lostpointercapture',e=>{
      if(drag?.id===e.pointerId){drag=null;box.classList.remove('panning');}
    });
    box.addEventListener('click',e=>{
      if(moved && e.target.tagName==='CANVAS'){e.stopPropagation();moved=false;}
    },true);
  }
  // 原卷 / 资料预览共享缩放：100%–400%，双指捏合、滚轮、双击放大还原。
  function zoomable(box, opts = {}) {
    if (!box) return null;
    if (box.__paperZoom) return box.__paperZoom;
    const readout = () => {
      if (opts.readout) {
        if (typeof opts.readout === 'function') return opts.readout();
        return document.querySelector(opts.readout);
      }
      return box.querySelector('.paper-zoom-readout');
    };
    const initial = 100;
    box.dataset.scale = initial;
    box.style.setProperty('--zoom', initial + '%');
    box.style.setProperty('--zoom-scale', '1');
    const sync = () => { const r = readout(); if (r) r.textContent = Number(box.dataset.scale || 100) + '%'; };
    sync();
    function zoomTo(target, event) {
      const previous = Number(box.dataset.scale || 100);
      const scale = Math.max(100, Math.min(400, Math.round(target)));
      if (scale === previous) return;
      const rect = box.getBoundingClientRect();
      const x = event ? event.clientX - rect.left : box.clientWidth / 2;
      const y = event ? event.clientY - rect.top : box.clientHeight / 2;
      const paper = event?.target || document.elementFromPoint(rect.left + x, rect.top + y);
      const anchor = paper?.closest?.('.sheet-view,.pdf-sheet,.mat-sheet');
      const before = anchor?.getBoundingClientRect();
      const left = box.scrollLeft, top = box.scrollTop;
      box.dataset.scale = scale;
      box.style.setProperty('--zoom', scale + '%');
      box.style.setProperty('--zoom-scale', String(scale / 100));
      if (anchor && box.contains(anchor) && before.width) {
        const after = anchor.getBoundingClientRect(), ratio = after.width / before.width;
        box.scrollBy(after.left - before.left + (rect.left + x - before.left) * (ratio - 1),
          after.top - before.top + (rect.top + y - before.top) * (ratio - 1));
      } else box.scrollTo((left + x) * scale / previous - x, (top + y) * scale / previous - y);
      sync();
    }
    function zoomAt(step, event) {
      const previous = Number(box.dataset.scale || 100);
      zoomTo(step ? previous + Number(step) : 100, event);
    }
    panCanvas(box);
    box.addEventListener('dblclick', e => {
      if (e.target.tagName === 'CANVAS') zoomTo(Number(box.dataset.scale) >= 175 ? 100 : 200, e);
    });
    box.addEventListener('wheel', e => {
      if (e.target.tagName !== 'CANVAS' || !e.deltaY) return;
      e.preventDefault();
      const step = Math.max(6, Math.min(18, Math.abs(e.deltaY) * 0.09 + 5));
      zoomAt(e.deltaY < 0 ? step : -step, e);
    }, {passive: false});
    let pinch = null;
    box.addEventListener('touchstart', e => {
      if (e.touches.length !== 2) { pinch = null; return; }
      const [a, b] = e.touches;
      pinch = {dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, scale: Number(box.dataset.scale || 100)};
    }, {passive: true});
    box.addEventListener('touchmove', e => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const [a, b] = e.touches, dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      zoomTo(pinch.scale * dist / pinch.dist, {clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2, target: e.target});
    }, {passive: false});
    const endPinch = e => { if (e.touches.length < 2) pinch = null; };
    box.addEventListener('touchend', endPinch, {passive: true});
    box.addEventListener('touchcancel', () => { pinch = null; }, {passive: true});
    box.__paperZoom = {zoomTo, zoomAt, reset: () => zoomTo(100)};
    return box.__paperZoom;
  }
  function toggleFull(host, btn) {
    const target = typeof host === 'string' ? document.querySelector(host) : host;
    if (!target) return;
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    target.requestFullscreen?.();
  }
  window.BioMedia = {panCanvas, zoomable, toggleFull, accept, isText, isImage, normRotation, fileInfo, text, thumb, pages, recognize, workbook};
})(BioBook, BioStore);
