/* ============================================================
   考试中心 · 资料书架（window.BioShelf）
   - 内置示例：命题设计 · 试卷（湖南省 2026 生物学模拟卷）
   - 支持上传 PDF / Word / PPT / TXT / MD / 图片 → 站内打开阅读
   - 上传文件存浏览器 IndexedDB（bioatlas-shelf / files）
   - PDF 用 vendor/pdfjs；DOCX / PPTX 用 DecompressionStream 解包读文本
   ============================================================ */
(function () {
  'use strict';

  var DB_NAME = 'bioatlas-shelf', STORE = 'files';
  var FOLDERS = [
    { id: 'papers', name: '命题设计 · 试卷', desc: '模拟卷与命题终稿' },
    { id: 'class', name: '课堂资料', desc: '导学案与复习提纲' },
    { id: 'mine',  name: '我的上传', desc: '您上传的文档' }
  ];
  var BUILTIN = [
    {
      id: 'builtin-hunan-2026-mock', folder: 'papers', builtin: true,
      name: '2026湖南省初中学业水平考试生物学模拟试卷（终稿）.pdf',
      type: 'pdf', size: 398438, pages: 8,
      url: 'assets/papers/2026湖南省初中学业水平考试生物学模拟试卷（终稿）.pdf',
      note: '示例 · 来自知识库「03-试卷命制与修改」'
    }
  ];

  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no-idb')); return; }
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, mode), s = t.objectStore(STORE), out = fn(s);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function idbAll() {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var r = d.transaction(STORE, 'readonly').objectStore(STORE).getAll();
        r.onsuccess = function () { res(r.result || []); };
        r.onerror = function () { rej(r.error); };
      });
    }).catch(function () { return []; });
  }
  function idbPut(rec) { return tx('readwrite', function (s) { s.put(rec); }).catch(function () {}); }
  function idbDel(id) { return tx('readwrite', function (s) { s.delete(id); }).catch(function () {}); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtSize(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }
  function extOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }
  function kindOf(name, mime) {
    var e = extOf(name);
    if (e === 'pdf' || mime === 'application/pdf') return 'pdf';
    if (e === 'docx') return 'docx';
    if (e === 'doc') return 'doc';
    if (e === 'pptx') return 'pptx';
    if (e === 'ppt') return 'ppt';
    if (e === 'txt' || e === 'md') return 'text';
    if (['jpg', 'jpeg', 'png', 'webp', 'gif'].indexOf(e) >= 0) return 'image';
    return 'other';
  }
  var TYPE_LABEL = { pdf: 'PDF', docx: 'DOCX', doc: 'DOC', pptx: 'PPTX', ppt: 'PPT', text: 'TXT', image: 'IMG', other: 'FILE' };

  /* ---------------- 状态 ---------------- */
  var root, crumb, shelf, viewer, docBody, docTitle, docCounter, docDownload, docFoot, docPrev, docNext, docHint;
  var uploads = [];
  var view = { folder: null };       // null = 根目录
  var viewerState = null;
  var thumbCache = {};

  function allFiles(folder) {
    var mine = uploads.filter(function (f) { return f.folder === folder; }).map(function (f) {
      return { id: f.id, folder: f.folder, name: f.name, type: f.type, size: f.size, added: f.added, blob: f.blob, kind: kindOf(f.name, f.blob && f.blob.type) };
    });
    var built = BUILTIN.filter(function (f) { return f.folder === folder; }).map(function (f) {
      return Object.assign({ kind: kindOf(f.name) }, f);
    });
    return built.concat(mine);
  }

  /* ---------------- 书架渲染 ---------------- */
  function renderCrumb() {
    if (!crumb) return;
    if (!view.folder) { crumb.innerHTML = '<b>书架</b>'; return; }
    var f = FOLDERS.filter(function (x) { return x.id === view.folder; })[0];
    crumb.innerHTML = '<button type="button" class="crumb-back" id="shelfBack">‹ 书架</button><span class="crumb-sep">/</span><b>' + esc(f ? f.name : '') + '</b>' +
      '<span class="crumb-count">' + allFiles(view.folder).length + ' 份文件</span>';
    var b = document.getElementById('shelfBack');
    if (b) b.addEventListener('click', function () { view.folder = null; render(); });
  }

  function render() {
    if (!root) return;
    renderCrumb();
    if (!view.folder) {
      root.className = 'bk-shelf bk-shelf-root';
      root.innerHTML = FOLDERS.map(function (f) {
        var files = allFiles(f.id);
        var kinds = {};
        files.forEach(function (x) { kinds[x.kind] = 1; });
        var labels = Object.keys(kinds).map(function (k) { return TYPE_LABEL[k] || k; }).slice(0, 3);
        return '<div class="folder-card" data-f="' + f.id + '" role="button" tabindex="0">' +
          '<div class="folder-art">' +
            '<i class="fp fp1"></i><i class="fp fp2"></i><i class="fp fp3"></i>' +
            '<span class="f-body"><em>' + esc(labels.join(' · ') || 'EMPTY') + '</em></span>' +
          '</div>' +
          '<div class="folder-meta"><b>' + esc(f.name) + '</b>' +
            '<span>' + esc(f.desc) + '</span>' +
            '<small>' + files.length + ' 份文件</small>' +
          '</div>' +
        '</div>';
      }).join('') +
      '<div class="shelf-tip"><b>上传资料</b><p>点右上角「＋ 上传资料」，支持 PDF、Word、PPT、TXT 与图片，上传后可直接在站内打开。文件只保存在本机浏览器。</p></div>';
    } else {
      var files = allFiles(view.folder);
      root.className = 'bk-shelf bk-shelf-files';
      root.innerHTML = (files.length ? files.map(function (f) {
        var meta = fmtSize(f.size) + (f.pages ? ' · ' + f.pages + ' 页' : '') + (f.added ? ' · ' + new Date(f.added).toLocaleDateString('zh-CN') : '');
        return '<div class="doc-card" data-id="' + esc(f.id) + '" role="button" tabindex="0">' +
          '<div class="doc-thumb" data-thumb="' + esc(f.id) + '"><span class="doc-badge">' + (TYPE_LABEL[f.kind] || 'FILE') + '</span></div>' +
          '<div class="doc-meta"><b title="' + esc(f.name) + '">' + esc(f.name) + '</b>' +
            '<span>' + esc(meta) + '</span>' +
            (f.note ? '<small>' + esc(f.note) + '</small>' : '') +
          '</div>' +
          (f.builtin ? '' : '<button type="button" class="doc-del" data-del="' + esc(f.id) + '" aria-label="删除">删除</button>') +
        '</div>';
      }).join('') : '<div class="shelf-empty"><b>这个文件夹还是空的</b><p>点右上角「＋ 上传资料」，把您的试卷、教案或课件放进来。</p></div>');
    }
    buildThumbs();
  }

  function bindShelf() {
    if (!root || root.__bound) return;
    root.__bound = true;
    root.addEventListener('click', function (e) {
      if (e.target.closest('.crumb-back')) return;
      var del = e.target.closest('.doc-del');
      if (del) {
        e.stopPropagation();
        var id = del.getAttribute('data-del');
        idbDel(id).then(function () {
          uploads = uploads.filter(function (x) { return x.id !== id; });
          delete thumbCache[id];
          render();
        });
        return;
      }
      var fc = e.target.closest('.folder-card');
      if (fc) { view.folder = fc.getAttribute('data-f'); render(); return; }
      var dc = e.target.closest('.doc-card');
      if (dc) {
        var id2 = dc.getAttribute('data-id');
        var f = findFile(id2);
        if (f) openViewer(f);
      }
    });
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target.closest('.folder-card,.doc-card');
      if (t) { e.preventDefault(); t.click(); }
    });
  }

  var filesIndex = {};   // id -> file (当前视图)

  function findFile(id) {
    var all = [];
    FOLDERS.forEach(function (f) { all = all.concat(allFiles(f.id)); });
    return all.filter(function (x) { return x.id === id; })[0];
  }

  /* ---------------- 缩略图 ---------------- */
  function buildThumbs() {
    if (!root || view.folder == null) return;
    var cards = root.querySelectorAll('.doc-card');
    cards.forEach(function (card) {
      var id = card.getAttribute('data-id');
      var box = card.querySelector('.doc-thumb');
      var f = findFile(id);
      if (!box || !f) return;
      if (thumbCache[id]) { paintThumb(box, thumbCache[id]); return; }
      if (f.kind === 'image') {
        var url = urlFor(f);
        thumbCache[id] = { type: 'img', url: url };
        paintThumb(box, thumbCache[id]);
      } else if (f.kind === 'pdf') {
        // 延迟渲染首页缩略图
        setTimeout(function () {
          if (!box.isConnected) return;
          pdfThumb(f).then(function (canvas) {
            if (!canvas) return;
            thumbCache[id] = { type: 'img', url: canvas.toDataURL('image/jpeg', 0.82) };
            var b2 = root.querySelector('.doc-thumb[data-thumb="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]') || box;
            paintThumb(b2, thumbCache[id]);
          }).catch(function () {});
        }, 60);
      }
    });
  }
  function paintThumb(box, t) {
    var badge = box.querySelector('.doc-badge');
    box.innerHTML = '';
    if (badge) box.appendChild(badge);
    if (t.type === 'img') {
      var img = document.createElement('img'); img.src = t.url; img.alt = ''; box.insertBefore(img, badge || null);
    }
  }
  function urlFor(f) {
    if (f.builtin) return f.url;
    if (!f.__url) f.__url = URL.createObjectURL(f.blob);
    return f.__url;
  }

  /* ---------------- PDF.js ---------------- */
  var pdfjsP = null;
  function loadPdf() {
    if (pdfjsP) return pdfjsP;
    pdfjsP = import('./vendor/pdfjs/pdf.min.mjs').then(function (m) {
      var lib = m.default || m;
      lib.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
      return lib;
    });
    return pdfjsP;
  }
  function pdfBytes(f) {
    if (f.builtin) return fetch(f.url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
    return f.blob.arrayBuffer();
  }
  function pdfThumb(f) {
    return Promise.all([loadPdf(), pdfBytes(f)]).then(function (a) {
      var lib = a[0];
      return lib.getDocument({ data: a[1] }).promise.then(function (doc) {
        return doc.getPage(1).then(function (p) {
          var vp = p.getViewport({ scale: 1 });
          var s = 260 / vp.height;
          var v2 = p.getViewport({ scale: s });
          var cv = document.createElement('canvas');
          cv.width = Math.round(v2.width * 2); cv.height = Math.round(v2.height * 2);
          return p.render({ canvasContext: cv.getContext('2d'), viewport: v2, transform: [2, 0, 0, 2, 0, 0] }).promise.then(function () {
            try { doc.destroy(); } catch (e) {}
            return cv;
          });
        });
      });
    });
  }

  /* ---------------- 文档解析：ZIP + XML ---------------- */
  function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no-DS'));
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function unzip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1, min = Math.max(0, u8.length - 22 - 65535);
    for (var i = u8.length - 22; i >= min; i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) return Promise.reject(new Error('bad-zip'));
    var n = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
    var entries = {}, p = cdOff, td = new TextDecoder('utf-8');
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), cmtLen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = td.decode(u8.subarray(p + 46, p + 46 + nameLen));
      entries[name] = { method: method, csize: csize, lho: lho };
      p += 46 + nameLen + extraLen + cmtLen;
    }
    function getBytes(name) {
      var e = entries[name]; if (!e) return Promise.resolve(null);
      var ln = dv.getUint16(e.lho + 26, true), le = dv.getUint16(e.lho + 28, true);
      var start = e.lho + 30 + ln + le;
      var data = u8.subarray(start, start + e.csize);
      if (e.method === 0) return Promise.resolve(data);
      if (e.method === 8) return inflateRaw(data);
      return Promise.reject(new Error('zip-method-' + e.method));
    }
    function getText(name) {
      return getBytes(name).then(function (b) { return b ? td.decode(b) : null; });
    }
    return Promise.resolve({ names: Object.keys(entries), getText: getText, getBytes: getBytes });
  }
  function xmlCols(xml, tag) {
    var out = [], re = new RegExp('<(?:\\w+:)?' + tag + '[\\s>][\\s\\S]*?<\\/(?:\\w+:)?' + tag + '>|<(?:\\w+:)?' + tag + '\\s*\\/>', 'g');
    var m; while ((m = re.exec(xml))) out.push(m[0]);
    return out;
  }
  function xmlTexts(frag, tag) {
    var out = [], re = new RegExp('<(?:\\w+:)?' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:\\w+:)?' + tag + '>', 'g');
    var m; while ((m = re.exec(frag))) out.push(m[1]);
    return out;
  }
  function stripTags(s) {
    return s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  /* ---- DOCX 富文本解析（v2）：按文档顺序输出 段落 / 标题 / 列表 / 表格 / 图片 ----
     旧版只抓全文的 w:p 文字：表格里的图片、文本框、对齐与粗体全都丢了，
     用户会看到「显示不全」。新版沿 body 子节点顺序遍历，表格输出真 <table>，
     嵌入图片从 word/media 解出转 blob URL 内联显示；解析异常时退回旧版纯文本。 */
  var DOCX_IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' };
  var wGet = function (el, local, attr) {
    if (!el) return '';
    var arr = el.getElementsByTagNameNS('*', local);
    if (!arr || !arr.length) return '';
    var a = attr || 'val';
    var v = arr[0].getAttribute('w:' + a);
    if (v == null) v = arr[0].getAttribute(a);
    return v == null ? '' : v;
  };
  function docxZipPath(target) {
    var t = String(target || '').replace(/^\/+/, '').replace(/\\/g, '/');
    if (/^word\//i.test(t)) return t;
    var parts = ('word/' + t).split('/'), out = [];
    parts.forEach(function (p) { if (!p || p === '.') return; if (p === '..') out.pop(); else out.push(p); });
    return out.join('/');
  }
  function docxRid(node) {
    var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    var blips = node.getElementsByTagNameNS('*', 'blip');
    for (var i = 0; i < blips.length; i++) {
      var v = blips[i].getAttributeNS(NS_R, 'embed') || blips[i].getAttribute('r:embed');
      if (v) return v;
    }
    var imd = node.getElementsByTagNameNS('*', 'imagedata');
    for (var k = 0; k < imd.length; k++) {
      var v2 = imd[k].getAttributeNS(NS_R, 'id') || imd[k].getAttribute('r:id');
      if (v2) return v2;
    }
    return '';
  }
  function docxImgHtml(node, ctx) {
    var rid = docxRid(node);
    if (!rid || !ctx.rels || !ctx.rels[rid]) return '';
    if (ctx.wanted.indexOf(rid) < 0) ctx.wanted.push(rid);
    return '<img class="dv-wimg" data-rid="' + esc(rid) + '" alt="">';
  }
  function docxRunHtml(run, ctx) {
    var out = '', hasImg = false, kids = run.childNodes;
    function child(n) {
      if (n.nodeType !== 1) return;
      var ln = n.localName;
      if (ln === 't') out += esc(n.textContent || '');
      else if (ln === 'tab') out += '\u3000';
      else if (ln === 'br' || ln === 'cr') out += '<br>';
      else if (ln === 'noBreakHyphen') out += '-';
      else if (ln === 'sym') {
        var code = n.getAttribute('w:char') || n.getAttribute('char');
        if (code) { var c = parseInt(code, 16); if (c > 0) out += esc(String.fromCharCode(c)); }
      }
      else if (ln === 'drawing' || ln === 'pict' || ln === 'object') {
        var im = docxImgHtml(n, ctx);
        if (im) { out += im; hasImg = true; }
      }
      else if (ln === 'AlternateContent') {
        var pick = n.getElementsByTagNameNS('*', 'Choice')[0] || n.getElementsByTagNameNS('*', 'Fallback')[0];
        if (pick) for (var k = 0; k < pick.childNodes.length; k++) child(pick.childNodes[k]);
      }
    }
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].nodeType === 1 && kids[i].localName === 'rPr') continue;
      child(kids[i]);
    }
    if (!out) return '';
    if (!hasImg) {
      var rPr = run.getElementsByTagNameNS('*', 'rPr')[0];
      if (rPr) {
        var b = rPr.getElementsByTagNameNS('*', 'b')[0], it = rPr.getElementsByTagNameNS('*', 'i')[0], u = rPr.getElementsByTagNameNS('*', 'u')[0];
        var off = function (el) { if (!el) return true; var v = el.getAttribute('w:val') || el.getAttribute('val'); return v === '0' || v === 'false' || v === 'none'; };
        if (b && !off(b)) out = '<b>' + out + '</b>';
        if (it && !off(it)) out = '<em>' + out + '</em>';
        if (u && !off(u)) out = '<u>' + out + '</u>';
      }
    }
    return out;
  }
  function docxParaHtml(p, ctx) {
    var pPr = null, i;
    for (i = 0; i < p.childNodes.length; i++) { if (p.childNodes[i].nodeType === 1 && p.childNodes[i].localName === 'pPr') { pPr = p.childNodes[i]; break; } }
    var style = '', align = '', isList = false, lvl = 0, headingLvl = 0, indent = false;
    if (pPr) {
      style = wGet(pPr, 'pStyle');
      align = wGet(pPr, 'jc');
      if (pPr.getElementsByTagNameNS('*', 'numPr').length) {
        isList = true;
        var il = pPr.getElementsByTagNameNS('*', 'ilvl')[0];
        if (il) lvl = parseInt(il.getAttribute('w:val') || il.getAttribute('val') || '0', 10) || 0;
      }
      var ol = pPr.getElementsByTagNameNS('*', 'outlineLvl')[0];
      if (ol) { var lv = parseInt(ol.getAttribute('w:val') || ol.getAttribute('val') || '9', 10); if (lv >= 0 && lv <= 2) headingLvl = lv + 1; }
      var ind = pPr.getElementsByTagNameNS('*', 'ind')[0];
      if (ind) {
        var flc = parseInt(ind.getAttribute('w:firstLineChars') || ind.getAttribute('firstLineChars') || '0', 10) || 0;
        var fl = parseInt(ind.getAttribute('w:firstLine') || ind.getAttribute('firstLine') || '0', 10) || 0;
        if (flc >= 100 || fl >= 300) indent = true;
      }
    }
    var inner = '', hasImg = false;
    function walk(node) {
      var ch = node.childNodes;
      for (var k = 0; k < ch.length; k++) {
        var c = ch[k];
        if (c.nodeType !== 1) continue;
        var ln = c.localName;
        if (ln === 'pPr') continue;
        if (ln === 'r') {
          var h = docxRunHtml(c, ctx);
          if (h) { inner += h; if (h.indexOf('<img') >= 0) hasImg = true; }
        } else if (ln === 'hyperlink' || ln === 'ins' || ln === 'smartTag' || ln === 'sdt' || ln === 'sdtContent' || ln === 'fldSimple' || ln === 'moveTo' || ln === 'customXml') {
          walk(c);
        }
        /* 跳过 w:del / w:moveFrom / bookmarkStart / proofErr / commentReference */
      }
    }
    walk(p);
    if (!inner && !hasImg) return '';
    var text = inner.replace(/<[^>]+>/g, '').replace(/\u3000/g, ' ').trim();
    if (!text && !hasImg) return '';
    /* 标题识别：outlineLvl / styles.xml 里的样式名（Heading N、标题 N、Title）→ 再看版式启发式。
       不能拿数字样式 id 当标题（不少中文 Word 文档里 "2" 是 Body Text 正文样式）。 */
    var stInfo = (style && ctx.styles && ctx.styles[style]) || null;
    var stName = stInfo ? (stInfo.name || '') : '';
    var tag = '';
    var olv = headingLvl || (stInfo && stInfo.outline ? stInfo.outline : 0);
    if (olv) tag = 'dv-h' + olv;
    else if (/^(title|标题)$/i.test(stName) || /^(Title|标题)$/.test(style)) tag = 'dv-h1';
    else if (/heading\s*(\d)/i.test(stName) || /heading\s*(\d)/i.test(style)) tag = 'dv-h' + Math.min(3, parseInt(RegExp.$1 || '1', 10) || 1);
    else if (/标题\s*(\d)/.test(stName)) tag = 'dv-h' + Math.min(3, parseInt(RegExp.$1 || '1', 10) || 1);
    else if (!hasImg && align === 'center' && text.length <= 32 && !/[。；，,、]$/.test(text)) tag = 'dv-h1';
    else if (!hasImg && text.length <= 30 && !/[。；，,、]$/.test(text) && /^(?:[一二三四五六七八九十]{1,3}[、．.]|[（(][一二三四五六七八九十\d]{1,3}[)）]|\d{1,2}[、．.)）]\s*\D|第[一二三四五六七八九十\d]{1,3}[章节部分])/.test(text)) {
      tag = /^[（(]/.test(text) ? 'dv-h3' : 'dv-h2';
    }
    var cls = tag ? tag : ('dv-p' + (isList ? ' dv-li l' + Math.min(3, lvl + 1) : ''));
    var st = '';
    if (align === 'center') st = ' style="text-align:center"';
    else if (align === 'right' || align === 'end') st = ' style="text-align:right"';
    else if (indent && !tag) st = ' style="text-indent:2em"';
    return '<div class="' + cls + '"' + st + '>' + inner + '</div>';
  }
  function docxTableHtml(tbl, ctx) {
    var trs = [];
    (function collect(node) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var c = node.childNodes[i];
        if (c.nodeType !== 1) continue;
        if (c.localName === 'tr') trs.push(c);
        else if (c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'customXml') collect(c);
      }
    })(tbl);
    if (!trs.length) return '';
    var html = '<div class="dv-tbl-wrap"><table class="dv-tbl">';
    for (var r = 0; r < trs.length; r++) {
      var tr = trs[r], tcs = [];
      for (var i = 0; i < tr.childNodes.length; i++) { if (tr.childNodes[i].nodeType === 1 && tr.childNodes[i].localName === 'tc') tcs.push(tr.childNodes[i]); }
      if (!tcs.length) continue;
      html += '<tr>';
      for (var k = 0; k < tcs.length; k++) {
        var tc = tcs[k], span = 1, cont = false, tcPr = null, j;
        for (j = 0; j < tc.childNodes.length; j++) { if (tc.childNodes[j].nodeType === 1 && tc.childNodes[j].localName === 'tcPr') { tcPr = tc.childNodes[j]; break; } }
        if (tcPr) {
          var gs = tcPr.getElementsByTagNameNS('*', 'gridSpan')[0];
          if (gs) span = Math.max(1, parseInt(gs.getAttribute('w:val') || gs.getAttribute('val') || '1', 10) || 1);
          var vm = tcPr.getElementsByTagNameNS('*', 'vMerge')[0];
          if (vm) { var vv = vm.getAttribute('w:val') || vm.getAttribute('val'); if (vv !== 'restart') cont = true; }
        }
        if (cont) continue;   /* 被上方合并掉的单元格不重复输出 */
        var cell = '';
        for (var c2 = 0; c2 < tc.childNodes.length; c2++) {
          var cc = tc.childNodes[c2];
          if (cc.nodeType !== 1) continue;
          if (cc.localName === 'p') cell += docxParaHtml(cc, ctx);
          else if (cc.localName === 'tbl') cell += docxTableHtml(cc, ctx);
          else if (cc.localName === 'sdt' || cc.localName === 'sdtContent') {
            for (var c3 = 0; c3 < cc.childNodes.length; c3++) {
              var q = cc.childNodes[c3];
              if (q.nodeType === 1 && q.localName === 'p') cell += docxParaHtml(q, ctx);
            }
          }
        }
        html += '<td' + (span > 1 ? ' colspan="' + span + '"' : '') + '>' + cell + '</td>';
      }
      html += '</tr>';
    }
    return html + '</table></div>';
  }
  function docxBlocksHtml(xml, ctx) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('bad-docx-xml');
    var body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
    function walk(node) {
      var html = '';
      for (var i = 0; i < node.childNodes.length; i++) {
        var c = node.childNodes[i];
        if (c.nodeType !== 1) continue;
        var ln = c.localName;
        if (ln === 'p') html += docxParaHtml(c, ctx);
        else if (ln === 'tbl') html += docxTableHtml(c, ctx);
        else if (ln === 'sdt' || ln === 'sdtContent' || ln === 'customXml') html += walk(c);
      }
      return html;
    }
    return walk(body);
  }
  function parseDocxLegacy(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    var ns = doc.getElementsByTagNameNS('*', 'p');
    var blocks = [];
    for (var i = 0; i < ns.length; i++) {
      var p = ns[i];
      var ts = p.getElementsByTagNameNS('*', 't'), txt = '';
      for (var j = 0; j < ts.length; j++) txt += ts[j].textContent || '';
      txt = txt.trim();
      if (!txt) continue;
      var style = wGet(p, 'pStyle');
      var cls = 'dv-p';
      if (/^Heading1$/i.test(style) || /^1$/.test(style)) cls = 'dv-h1';
      else if (/^Heading2$/i.test(style) || /^2$/.test(style)) cls = 'dv-h2';
      else if (/^Heading3$/i.test(style) || /^3$/.test(style)) cls = 'dv-h3';
      blocks.push('<div class="' + cls + '">' + esc(txt) + '</div>');
    }
    return blocks.join('');
  }
  function parseDocxStyles(xml) {
    var out = {};
    if (!xml) return out;
    try {
      var d = new DOMParser().parseFromString(xml, 'application/xml');
      var ss = d.getElementsByTagNameNS('*', 'style');
      for (var i = 0; i < ss.length; i++) {
        var sid = ss[i].getAttribute('w:styleId') || ss[i].getAttribute('styleId') || '';
        if (!sid) continue;
        var info = { name: '', outline: 0 };
        var ns = ss[i].getElementsByTagNameNS('*', 'name');
        if (ns.length) info.name = ns[0].getAttribute('w:val') || ns[0].getAttribute('val') || '';
        var pPr = ss[i].getElementsByTagNameNS('*', 'pPr')[0];
        if (pPr) {
          var ol = pPr.getElementsByTagNameNS('*', 'outlineLvl')[0];
          if (ol) {
            var lv = parseInt(ol.getAttribute('w:val') || ol.getAttribute('val') || '9', 10);
            if (lv >= 0 && lv <= 2) info.outline = lv + 1;
          }
        }
        if (!info.outline) {
          var m = /heading\s*(\d)/i.exec(info.name) || /标题\s*(\d)/.exec(info.name);
          if (m) info.outline = Math.min(3, parseInt(m[1], 10) || 1);
          else if (/^(title|标题)$/i.test(info.name)) info.outline = 1;
        }
        out[sid] = info;
      }
    } catch (e) {}
    return out;
  }
  function parseDocx(xml, zip) {
    return Promise.resolve().then(function () {
      var relsP = Promise.resolve({}), stylesP = Promise.resolve({});
      if (zip) {
        relsP = zip.getText('word/_rels/document.xml.rels').then(function (rx) {
          var rels = {};
          if (rx) {
            try {
              var rd = new DOMParser().parseFromString(rx, 'application/xml');
              var rs = rd.getElementsByTagNameNS('*', 'Relationship');
              for (var i = 0; i < rs.length; i++) {
                var id = rs[i].getAttribute('Id'), tg = rs[i].getAttribute('Target'), ty = rs[i].getAttribute('Type') || '';
                if (id && tg && /image/i.test(ty)) rels[id] = docxZipPath(tg);
              }
            } catch (e) {}
          }
          return rels;
        }).catch(function () { return {}; });
        stylesP = zip.getText('word/styles.xml').then(parseDocxStyles).catch(function () { return {}; });
      }
      return Promise.all([relsP, stylesP]).then(function (a) {
        var rels = a[0];
        var ctx = { rels: rels, styles: a[1], wanted: [] };
        var html = docxBlocksHtml(xml, ctx);
        if (!zip || !ctx.wanted.length) return html;
        return Promise.all(ctx.wanted.map(function (rid) {
          var path = rels[rid];
          var ext = (path.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
          var mime = DOCX_IMG_MIME[ext.toLowerCase()];
          if (!mime) return null;
          return zip.getBytes(path).then(function (bytes) {
            if (!bytes || !bytes.byteLength) return null;
            var url = URL.createObjectURL(new Blob([bytes], { type: mime }));
            if (viewerState) (viewerState.blobUrls = viewerState.blobUrls || []).push(url);
            return { rid: rid, url: url };
          }).catch(function () { return null; });
        })).then(function (list) {
          var map = {};
          list.forEach(function (x) { if (x) map[x.rid] = x.url; });
          return html.replace(/data-rid="([^"]+)"/g, function (m, rid) {
            return map[rid] ? 'src="' + map[rid] + '"' : 'data-missing="1"';
          }).replace(/<img class="dv-wimg" data-missing="1" alt="">/g, '');
        });
      });
    });
  }
  function parsePptx(zip) {
    var slides = zip.names.filter(function (n) { return /^ppt\/slides\/slide\d+\.xml$/.test(n); })
      .sort(function (a, b) { return parseInt(a.match(/(\d+)\.xml$/)[1], 10) - parseInt(b.match(/(\d+)\.xml$/)[1], 10); });
    if (!slides.length) return Promise.resolve('');
    var html = '', idx = 0;
    function next() {
      if (idx >= slides.length) return Promise.resolve(html);
      var name = slides[idx], no = parseInt(name.match(/(\d+)\.xml$/)[1], 10);
      return zip.getText(name).then(function (xml) {
        var ps = xmlCols(xml, 'p'), paras = [];
        ps.forEach(function (frag) {
          var ts = xmlTexts(frag, 't'), s = ts.map(stripTags).join('').trim();
          if (s) paras.push(s);
        });
        html += '<section class="dv-slide"><div class="dv-slide-no">第 ' + no + ' 页</div>' + paras.map(function (s) { return '<p>' + esc(s) + '</p>'; }).join('') + '</section>';
        idx++; return next();
      });
    }
    return next();
  }
  function parseDocxOrPptx(f, kind) {
    return f.blob.arrayBuffer().then(unzip).then(function (zip) {
      if (kind === 'pptx') return parsePptx(zip);
      return zip.getText('word/document.xml').then(function (xml) {
        if (!xml) throw new Error('no-document-xml');
        return parseDocx(xml, zip).catch(function () { return parseDocxLegacy(xml); });
      });
    });
  }

  /* ---------------- 查看器 ---------------- */
  function openViewer(f) {
    if (!viewer) return;
    closeViewer();
    viewerState = { file: f, kind: f.kind, zoom: 1, page: 0, pages: [], token: 0, url: null, base: 1 };
    docBody.style.fontSize = '';
    docTitle.textContent = f.name;
    docBody.innerHTML = '';
    docBody.scrollTop = 0;
    docBody.className = 'dv-body dv-' + f.kind;
    docCounter.textContent = typeLabel(f);
    viewer.classList.add('on');
    viewer.setAttribute('aria-hidden', 'false');
    docFoot.style.display = '';
    docPrev.disabled = docNext.disabled = true;
    docHint.textContent = '上下滑动翻阅 · 点 ＋/− 缩放';
    // 下载链接
    var dlUrl = f.builtin ? f.url : URL.createObjectURL(f.blob);
    viewerState.url = f.builtin ? null : dlUrl;
    docDownload.href = dlUrl;
    docDownload.setAttribute('download', f.name);
    docDownload.textContent = '保存';

    if (f.kind === 'pdf') openPdf(f);
    else if (f.kind === 'image') openImage(f, dlUrl);
    else if (f.kind === 'text') openText(f);
    else if (f.kind === 'docx' || f.kind === 'pptx') openOffice(f);
    else openOther(f);
  }

  function typeLabel(f) { return TYPE_LABEL[f.kind] || 'FILE'; }

  function closeViewer() {
    if (!viewer) return;
    if (viewerState && viewerState.token) viewerState.token++;
    if (viewerState && viewerState.doc) { try { viewerState.doc.destroy(); } catch (e) {} }
    if (viewerState && viewerState.url) { try { URL.revokeObjectURL(viewerState.url); } catch (e) {} }
    if (viewerState && viewerState.blobUrls) { viewerState.blobUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); }
    viewerState = null;
    viewer.classList.remove('on');
    viewer.setAttribute('aria-hidden', 'true');
    docBody.innerHTML = '';
  }

  function openOther(f) {
    docHiddenFoot();
    docBody.innerHTML = '<div class="dv-note"><b>' + esc(f.name) + '</b>' +
      '<p>这种格式（' + esc(extOf(f.name).toUpperCase() || '未知') + '）暂不支持站内直接预览。' +
      '可以点右上角「保存」下载后用本机应用打开；新版 Word（.docx）与 PPT（.pptx）可以直接在这里预览。</p></div>';
    docCounter.textContent = '不支持预览';
  }
  function docHiddenFoot() { docFoot.style.display = 'none'; }

  function openText(f) {
    docHiddenFoot();
    docCounter.textContent = '文本';
    f.blob.text().then(function (t) {
      if (!viewerState) return;
      var isMd = extOf(f.name) === 'md';
      docBody.innerHTML = '<article class="dv-doc">' + (isMd ? mdLite(t) : t.split(/\n{2,}/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('')) + '</article>';
    });
  }
  function mdLite(s) {
    var out = [], lines = s.split(/\r?\n/), buf = [], inList = false;
    function flushP() { if (buf.length) { out.push('<p>' + esc(buf.join(' ')) + '</p>'); buf = []; } }
    function closeL() { if (inList) { out.push('</ul>'); inList = false; } }
    lines.forEach(function (ln) {
      var m;
      if ((m = /^(#{1,3})\s+(.*)$/.exec(ln))) { flushP(); closeL(); out.push('<h' + m[1].length + '>' + esc(m[2]) + '</h' + m[1].length + '>'); }
      else if ((m = /^[-*]\s+(.*)$/.exec(ln))) { flushP(); if (!inList) { out.push('<ul>'); inList = true; } out.push('<li>' + esc(m[1]) + '</li>'); }
      else if (!ln.trim()) { flushP(); closeL(); }
      else buf.push(ln.trim());
    });
    flushP(); closeL();
    return out.join('');
  }

  function openImage(f, url) {
    docHiddenFoot();
    docCounter.textContent = '图片';
    var img = document.createElement('img');
    img.className = 'dv-img'; img.src = url; img.alt = f.name;
    docBody.innerHTML = '';
    docBody.appendChild(img);
    viewerState.img = img;
    applyImgZoom();
  }
  function applyImgZoom() {
    if (!viewerState || !viewerState.img) return;
    viewerState.img.style.width = Math.min(100 * viewerState.zoom, 300) + '%';
    viewerState.img.style.maxWidth = 'none';
  }

  function openOffice(f) {
    docHiddenFoot();
    docCounter.textContent = '正在解析…';
    parseDocxOrPptx(f, f.kind).then(function (html) {
      if (!viewerState) return;
      docCounter.textContent = f.kind === 'pptx' ? 'PPT' : 'Word';
      docBody.innerHTML = '<article class="dv-doc dv-office">' + (html || '<p>文档里没有可提取的文字。</p>') + '</article>';
    }).catch(function (e) {
      if (!viewerState) return;
      docBody.innerHTML = '<div class="dv-note"><b>无法在站内解析这份文件</b><p>可能是文档加了密、是旧版格式，或包含不支持的压缩方式。可以点右上角「保存」下载后用本机应用打开。</p></div>';
      docCounter.textContent = '解析失败';
    });
  }

  function openPdf(f) {
    docBody.innerHTML = '<div class="dv-note"><b>正在载入 PDF…</b><p>' + esc(f.name) + '</p></div>';
    var token = ++viewerState.token;
    Promise.all([loadPdf(), pdfBytes(f)]).then(function (a) {
      if (!viewerState || token !== viewerState.token) return null;
      return a[0].getDocument({ data: a[1] }).promise.then(function (doc) {
        if (!viewerState || token !== viewerState.token) { try { doc.destroy(); } catch (e) {} return; }
        viewerState.doc = doc;
        viewerState.pages = [];
        for (var i = 1; i <= doc.numPages; i++) viewerState.pages.push(i);
        viewerState.cur = 0;
        docHint.textContent = '上下滑动翻页 · ＋/− 缩放 · 点页码回到适宽';
        return buildPdfPages(token, 0);
      });
    }).catch(function (e) {
      if (!viewerState) return;
      docBody.innerHTML = '<div class="dv-note"><b>PDF 载入失败</b><p>' + esc(String(e && e.message || e)) + '</p></div>';
      docCounter.textContent = '载入失败';
    });
  }

  /* PDF 适宽：页面默认完整落在可视区内（宽页面/横向双栏卷也先看全貌），
     放大后可以上下、左右两个方向滑动查看局部。 */
  function pdfAvail() {
    var cw = docBody.clientWidth || window.innerWidth || 800;
    return Math.max(180, Math.min(cw - 20, 920));
  }
  function pdfRelTop(el) {
    var br = docBody.getBoundingClientRect(), rr = el.getBoundingClientRect();
    return rr.top - br.top + docBody.scrollTop;
  }
  function restorePdfPos(keep, cx) {
    var st = viewerState; if (!st) return;
    var cv = docBody.querySelector('.dv-page[data-page="' + (keep + 1) + '"]');
    if (cv && cv.parentElement) docBody.scrollTop = Math.max(0, pdfRelTop(cv.parentElement) - 8);
    if (cx != null) {
      var sw = docBody.scrollWidth;
      docBody.scrollLeft = sw > docBody.clientWidth + 2 ? Math.max(0, cx * sw - docBody.clientWidth / 2) : 0;
    } else {
      docBody.scrollLeft = 0;
    }
    if (st.pages && st.pages.length) {
      st.cur = keep;
      docCounter.textContent = (keep + 1) + ' / ' + st.pages.length;
    }
  }
  function buildPdfPages(token, keep) {
    var st = viewerState;
    var wrap = docBody; wrap.innerHTML = '';
    var total = st.pages.length;
    keep = Math.max(0, Math.min(total - 1, keep || 0));
    st.cur = keep;
    docPrev.disabled = total < 2; docNext.disabled = total < 2;
    docCounter.textContent = (keep + 1) + ' / ' + total;
    var avail = pdfAvail();
    st.avail = avail;
    st.perPage = [];
    function one(idx) {
      if (!viewerState || token !== viewerState.token) return Promise.resolve();
      if (idx >= total) return Promise.resolve();
      return st.doc.getPage(idx + 1).then(function (page) {
        if (!viewerState || token !== viewerState.token) return;
        var vp1 = page.getViewport({ scale: 1 });
        var base = avail / vp1.width;
        var scale = base * st.zoom;
        var vp = page.getViewport({ scale: scale });
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var cv = document.createElement('canvas');
        cv.width = Math.round(vp.width * dpr); cv.height = Math.round(vp.height * dpr);
        cv.style.width = Math.round(vp.width) + 'px';
        cv.style.height = Math.round(vp.height) + 'px';
        cv.className = 'dv-page'; cv.setAttribute('data-page', String(idx + 1));
        var holder = document.createElement('div'); holder.className = 'dv-page-wrap'; holder.appendChild(cv);
        wrap.appendChild(holder);
        var rp = page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
        return rp.promise.then(function () { return one(idx + 1); });
      });
    }
    return one(0);
  }

  function scrollToPage(i) {
    var st = viewerState; if (!st || !st.pages || !st.pages.length) return;
    i = Math.max(0, Math.min(st.pages.length - 1, i));
    st.cur = i;
    var cv = docBody.querySelector('.dv-page[data-page="' + (i + 1) + '"]');
    if (cv && cv.parentElement) {
      try { docBody.scrollTo({ top: Math.max(0, pdfRelTop(cv.parentElement) - 8), behavior: 'smooth' }); }
      catch (e) { docBody.scrollTop = Math.max(0, pdfRelTop(cv.parentElement) - 8); }
    }
    docCounter.textContent = (i + 1) + ' / ' + st.pages.length;
  }

  function setZoom(z) {
    var st = viewerState; if (!st) return;
    z = Math.max(0.55, Math.min(3, Math.round(z * 100) / 100));
    if (z === st.zoom) return;
    st.zoom = z;
    if (st.kind === 'pdf' && st.doc) {
      var token = ++st.token, keep = st.cur || 0;
      var cx = (docBody.scrollLeft + docBody.clientWidth / 2) / Math.max(1, docBody.scrollWidth);
      buildPdfPages(token, keep).then(function () {
        if (!viewerState || token !== viewerState.token) return;
        restorePdfPos(keep, cx);
      });
    } else if (st.kind === 'image') {
      applyImgZoom();
    } else if (docBody.classList.contains('dv-text') || docBody.querySelector('.dv-doc')) {
      docBody.style.fontSize = (15 * z) + 'px';
    }
  }
  function zoomBy(factor) { if (viewerState) setZoom(viewerState.zoom * factor); }

  /* 容器宽度变了（旋转屏幕 / 切换全屏 / 电脑上拖窗口）→ 按新宽度重新适宽渲染，保持当前页与放大比例 */
  var refitT = 0;
  function refitPdf() {
    var st = viewerState;
    if (!st || st.kind !== 'pdf' || !st.doc || !viewer || !viewer.classList.contains('on')) return;
    if (!st.pages || !st.pages.length) return;
    var avail = pdfAvail();
    if (st.avail && Math.abs(avail - st.avail) < 6) return;
    var keep = st.cur || 0, token = ++st.token;
    var cx = (docBody.scrollLeft + docBody.clientWidth / 2) / Math.max(1, docBody.scrollWidth);
    buildPdfPages(token, keep).then(function () {
      if (!viewerState || token !== viewerState.token) return;
      restorePdfPos(keep, cx);
    });
  }
  function queueRefit() { clearTimeout(refitT); refitT = setTimeout(refitPdf, 160); }

  /* ---------------- 上传 ---------------- */
  function ensureFolder() {
    if (view.folder) return view.folder;
    return 'mine';
  }
  function handleFiles(fileList) {
    var arr = Array.prototype.slice.call(fileList || []);
    if (!arr.length) return;
    var folder = ensureFolder();
    var p = Promise.resolve();
    arr.forEach(function (file) {
      var rec = {
        id: 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
        folder: folder, name: file.name, size: file.size, type: file.type || '',
        added: Date.now(), blob: file
      };
      p = p.then(function () { return idbPut(rec); }).then(function () {
        uploads.push(rec);
      });
    });
    p.then(function () {
      view.folder = folder;
      render();
    });
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    root = document.getElementById('shelf');
    crumb = document.getElementById('shelfCrumb');
    viewer = document.getElementById('docViewer');
    docBody = document.getElementById('docBody');
    docTitle = document.getElementById('docTitle');
    docCounter = document.getElementById('docCounter');
    docDownload = document.getElementById('docDownload');
    docFoot = document.getElementById('docFoot');
    docPrev = document.getElementById('docPrev');
    docNext = document.getElementById('docNext');
    docHint = document.getElementById('docHint');
    if (!root || !viewer) return;
    bindShelf();

    var upBtn = document.getElementById('shelfUploadBtn');
    var upInput = document.getElementById('shelfUpload');
    if (upBtn && upInput) {
      upBtn.addEventListener('click', function () { upInput.click(); });
      upInput.addEventListener('change', function () {
        handleFiles(upInput.files);
        upInput.value = '';
      });
    }
    // 拖拽上传
    var panel = root.closest('.panel');
    if (panel) {
      panel.addEventListener('dragover', function (e) {
        if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') < 0) return;
        e.preventDefault();
        root.classList.add('drag');
      });
      panel.addEventListener('dragleave', function (e) { if (e.target === panel || e.target === root) root.classList.remove('drag'); });
      panel.addEventListener('drop', function (e) {
        if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
        e.preventDefault();
        root.classList.remove('drag');
        handleFiles(e.dataTransfer.files);
      });
    }
    // 查看器按钮
    document.getElementById('docClose').addEventListener('click', closeViewer);
    document.getElementById('docZoomIn').addEventListener('click', function () { zoomBy(1.25); });
    document.getElementById('docZoomOut').addEventListener('click', function () { zoomBy(0.8); });
    docPrev.addEventListener('click', function () { if (viewerState) scrollToPage((viewerState.cur || 0) - 1); });
    docNext.addEventListener('click', function () { if (viewerState) scrollToPage((viewerState.cur || 0) + 1); });
    // 滚动时更新页码（用相对位置计算，放大后页面宽度不再固定）
    var stT = null;
    docBody.addEventListener('scroll', function () {
      if (!viewerState || viewerState.kind !== 'pdf' || !viewerState.pages || !viewerState.pages.length) return;
      clearTimeout(stT);
      stT = setTimeout(function () {
        var views = docBody.querySelectorAll('.dv-page');
        var br = docBody.getBoundingClientRect(), cur = 0;
        views.forEach(function (cv, i) {
          var pr = cv.parentElement.getBoundingClientRect();
          if (pr.top - br.top <= 90) cur = i;
        });
        if (viewerState) {
          viewerState.cur = cur;
          docCounter.textContent = (cur + 1) + ' / ' + viewerState.pages.length;
        }
      }, 90);
    });
    // 点页码回到适宽 / 100%
    docCounter.addEventListener('click', function () { if (viewerState && viewerState.zoom !== 1) setZoom(1); });
    // 电脑上 Ctrl + 滚轮缩放图片
    docBody.addEventListener('wheel', function (e) {
      if (!viewerState || (viewerState.kind !== 'image')) return;
      if (e.ctrlKey) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 0.9); }
    }, { passive: false });
    // 窗口尺寸 / 全屏切换：PDF 重新适宽
    window.addEventListener('resize', queueRefit);
    window.addEventListener('orientationchange', queueRefit);
    document.addEventListener('fullscreenchange', function () { setTimeout(refitPdf, 260); });
    if (window.ResizeObserver) { try { new ResizeObserver(queueRefit).observe(docBody); } catch (e) {} }

    render();
    idbAll().then(function (rows) {
      uploads = rows || [];
      render();
    });
  }

  window.BioShelf = {
    init: init, openFolder: function (id) { view.folder = id; render(); },
    /* 解析器直通（供站内自检页 / 调试用，不影响正常流程） */
    _parseDocx: parseDocx, _parseDocxLegacy: parseDocxLegacy, _unzip: unzip
  };
})();
