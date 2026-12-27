/* ============================================================
   考试中心 · 资料书架（window.BioShelf）
   - 内置示例：命题设计 · 试卷（湖南省 2026 生物学模拟卷）
   - 支持上传 PDF / Word / PPT / TXT / MD / 图片 → 站内打开阅读
   - 上传文件存浏览器 IndexedDB（bioatlas-shelf / files）
   - PDF 用 vendor/pdfjs；DOCX / PPTX 用 DecompressionStream 解包读文本
   ============================================================ */
(function () {
  'use strict';

  var DB_NAME = 'bioatlas-shelf', STORE = 'files', NOTE_STORE = 'notes', FOLDER_STORE = 'folders';
  var EXAM = window.BIO_EXAM || { folders: [], files: [] };
  /* 大文件优先走 jsDelivr CDN（国内访问 GitHub Pages 极慢），失败自动回退本站相对路径 */
  var ASSET_CDN = 'https://cdn.jsdelivr.net/gh/1SanTi/bioatlas@main/';
  function assetUrls(url) {
    if (!url || /^(blob:|data:|https?:)/i.test(url)) return [url];
    var u = String(url).replace(/^\.?\//, '');
    return [ASSET_CDN + u, u];
  }
  function fetchOneStall(url, onProgress, stallMs) {
    return new Promise(function (resolve, reject) {
      var ctl = new AbortController(), stall = 0, settled = false;
      function fail(e) { if (settled) return; settled = true; clearTimeout(stall); try { ctl.abort(); } catch (x) {} reject(e); }
      function arm() { clearTimeout(stall); stall = setTimeout(function () { fail(new Error('网络超时')); }, stallMs); }
      arm();
      fetch(url, { signal: ctl.signal }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var total = +(r.headers.get('content-length') || 0);
        if (!r.body || !r.body.getReader) return r.arrayBuffer();
        var rd = r.body.getReader(), chunks = [], got = 0;
        function pump() {
          return rd.read().then(function (x) {
            if (x.done || settled) return null;
            chunks.push(x.value); got += x.value.length; arm();
            if (onProgress) onProgress(got, total);
            return pump();
          });
        }
        return pump().then(function () {
          var out = new Uint8Array(got), off = 0;
          for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
          return out.buffer;
        });
      }).then(function (buf) {
        if (settled) return;
        settled = true; clearTimeout(stall);
        if (onProgress) onProgress(buf.byteLength, buf.byteLength);
        resolve(buf);
      }).catch(fail);
    });
  }
  /* 依次尝试候选地址（CDN → 本站），带进度回调与断流超时 */
  function fetchArrayBuffer(url, onProgress) {
    var list = Array.isArray(url) ? url : assetUrls(url);
    var p = Promise.reject(new Error('no-url'));
    list.forEach(function (u) { p = p.catch(function () { return fetchOneStall(u, onProgress, 18000); }); });
    return p;
  }
  var FOLDERS = (EXAM.folders || []).map(function (f) { return Object.assign({}, f, { builtin: true }); });
  var BUILTIN = (EXAM.files || []).map(function (f) { return Object.assign({ builtin: true }, f); });

  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no-idb')); return; }
      var r = indexedDB.open(DB_NAME, 3);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(NOTE_STORE)) d.createObjectStore(NOTE_STORE, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(FOLDER_STORE)) d.createObjectStore(FOLDER_STORE, { keyPath: 'id' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { rej(new Error('idb-blocked')); };
    });
    return dbp;
  }
  function tx(mode, fn, store) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store || STORE, mode), s = t.objectStore(store || STORE), out = fn(s);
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
  function idbDel(id) {
    return tx('readwrite', function (s) { s.delete(id); }).catch(function () {}).then(function () {
      return tx('readwrite', function (s) { s.delete(id); }, NOTE_STORE).catch(function () {});
    });
  }
  /* 笔记（按文档 id 存：{ id, strokes:[{pg,c,w,m,pts:[u,v,...]}], at }）
     同时镜像一份到 localStorage：IndexedDB 写入被中断/被清理时仍能找回上次的笔迹。 */
  function lsNoteGet(id) {
    try {
      var s = localStorage.getItem('bioatlas.note.' + id);
      if (!s) return [];
      var v = JSON.parse(s);
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function lsNotePut(id, strokes) {
    try {
      if (strokes && strokes.length) localStorage.setItem('bioatlas.note.' + id, JSON.stringify(strokes));
      else localStorage.removeItem('bioatlas.note.' + id);
    } catch (e) {
      // 超出配额时保留 IDB 里的那份，不丢数据
    }
  }
  function noteGet(id) {
    var fb = lsNoteGet(id);
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var r = d.transaction(NOTE_STORE, 'readonly').objectStore(NOTE_STORE).get(id);
        r.onsuccess = function () {
          var arr = (r.result && r.result.strokes) || [];
          res(arr.length ? arr : fb);
        };
        r.onerror = function () { rej(r.error); };
      });
    }).catch(function () { return fb; });
  }
  function notePut(id, strokes) {
    lsNotePut(id, strokes);
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(NOTE_STORE, 'readwrite');
        t.objectStore(NOTE_STORE).put({ id: id, strokes: strokes, at: Date.now() });
        t.oncomplete = function () { res(); };
        t.onerror = function () { rej(t.error); };
      });
    }).catch(function () {});
  }

  /* ---------------- 文件夹管理（新建 / 重命名 / 删除 / 移动 / 排序） ----------------
     内置三个文件夹（papers / class / mine）可改名、可隐藏（删除），排列顺序与改名存在 folders 仓库；
     用户新建的文件夹同样存在 folders 仓库（{ id, name, desc, order }）。'mine' 作为默认收纳夹不可删除。 */
  function rebuildFolders() {
    var list = FOLDERS.map(function (f, i) {
      var o = folderRecs[f.id] || {};
      return {
        id: f.id, builtin: true,
        code: f.code || '',
        name: o.name || f.name,
        desc: o.desc != null ? o.desc : f.desc,
        parent: f.parent || null,
        lock: !!f.lock,
        hidden: !!o.hidden,
        order: f.id === 'mine' ? 1000 : (o.order != null ? o.order : i)
      };
    });
    Object.keys(folderRecs).forEach(function (id) {
      var o = folderRecs[id];
      if (o.builtin) return;
      list.push({
        id: id, builtin: false, code: o.code || '',
        name: o.name || '未命名文件夹', desc: o.desc || '',
        parent: o.parent || null, lock: false,
        hidden: !!o.hidden, order: o.order != null ? o.order : 200
      });
    });
    list.sort(function (a, b) { return a.order - b.order; });
    var ids = {};
    list.forEach(function (f) { ids[f.id] = 1; });
    list.forEach(function (f) { if (f.parent && !ids[f.parent]) f.parent = null; });
    folders = list;
  }
  function folderLoad() {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        if (!d.objectStoreNames.contains(FOLDER_STORE)) { res([]); return; }
        var r = d.transaction(FOLDER_STORE, 'readonly').objectStore(FOLDER_STORE).getAll();
        r.onsuccess = function () { res(r.result || []); };
        r.onerror = function () { rej(r.error); };
      });
    }).then(function (recs) {
      folderRecs = {};
      recs.forEach(function (r) { folderRecs[r.id] = r; });
      rebuildFolders();
    }).catch(function () { rebuildFolders(); });
  }
  function folderHidden(f) {
    var guard = 0, cur = f;
    while (cur && guard++ < 20) {
      if (cur.hidden) return true;
      cur = cur.parent ? folderById(cur.parent) : null;
    }
    return false;
  }
  function foldersVisible() { return folders.filter(function (f) { return !folderHidden(f); }); }
  function folderById(id) { return folders.filter(function (f) { return f.id === id; })[0] || null; }
  function childrenOf(pid) {
    return foldersVisible().filter(function (f) { return (f.parent || null) === (pid || null); });
  }
  function descendantsOf(pid) {
    var out = [];
    (function walk(p) {
      childrenOf(p).forEach(function (c) { out.push(c); walk(c.id); });
    })(pid || null);
    return out;
  }
  function folderPath(f) {
    var arr = [], guard = 0;
    while (f && guard++ < 20) { arr.unshift(f); f = f.parent ? folderById(f.parent) : null; }
    return arr;
  }
  function folderLabel(f) {
    return (f.code ? f.code + ' · ' : '') + f.name;
  }
  function nextCode(folderId) {
    var f = folderById(folderId);
    if (!f || !f.code) return '';
    var n = allFiles(folderId).length + 1;
    var code = f.code + '-' + ('0' + n).slice(-2);
    var used = {};
    BUILTIN.forEach(function (x) { if (x.code) used[x.code] = 1; });
    uploads.forEach(function (x) { if (x.code) used[x.code] = 1; });
    while (used[code]) { n++; code = f.code + '-' + ('0' + n).slice(-2); }
    return code;
  }
  function folderSave(patch) {
    var rec = Object.assign({}, folderRecs[patch.id] || {}, patch);
    if (FOLDERS.some(function (f) { return f.id === patch.id; })) rec.builtin = true;
    folderRecs[patch.id] = rec;
    rebuildFolders();
    return tx('readwrite', function (s) { s.put(rec); }, FOLDER_STORE).catch(function () {});
  }
  function folderNameOk(name, exceptId) {
    name = (name || '').trim().replace(/\s+/g, ' ');
    if (!name) return { ok: false, msg: '文件夹名称不能为空' };
    if (name.length > 24) return { ok: false, msg: '名称最多 24 个字' };
    if (foldersVisible().some(function (f) { return f.id !== exceptId && f.name === name; })) return { ok: false, msg: '已有同名文件夹，换个名字吧' };
    return { ok: true, name: name };
  }
  function folderNameOf(id) { var f = folderById(id); return f ? f.name : '我的上传'; }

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
  var root, crumb, shelf, viewer, docBody, docTitle, docCounter, docDownload, docFoot, docPrev, docNext, docHint, docZoomRange, docZoomLabel;
  var docInk, docPen, dpTray, dpPot, docInkBtn, dpUndo, dpClear, dpColors, dpSizes;
  var uploads = [];
  var folders = [];                  // 生效的文件夹列表（内置 + 自定义，已应用改名/排序/隐藏）
  var folderRecs = {};               // 覆盖记录（来自 IndexedDB folders 仓库）
  var cardMenu, smMask, smDialog, smTitle, smSub, smInput, smErr, smList, smCancel, smOk, shelfToastEl;
  var dlg = null, toastT = 0, menuTarget = null;
  var view = { folder: null };       // null = 根目录
  var viewerState = null, viewerSeq = 0;
  // 同一个连续编号覆盖所有文档，旧请求不能写入刚打开的新试卷。
  function nextToken(state) {
    state.token = ++viewerSeq;
    return state.token;
  }
  var thumbCache = {};

  function allFiles(folder) {
    var mine = uploads.filter(function (f) { return f.folder === folder; }).map(function (f) {
      return { id: f.id, folder: f.folder, code: f.code || '', name: f.name, type: f.type, size: f.size, pages: f.pages || 0, note: f.note || '', added: f.added, blob: f.blob, kind: kindOf(f.name, f.blob && f.blob.type) };
    });
    var built = BUILTIN.filter(function (f) { return f.folder === folder; }).map(function (f) {
      return Object.assign({ kind: kindOf(f.name) }, f);
    });
    return built.concat(mine);
  }

  /* ---------------- 书架渲染 ---------------- */
  function allFolderFiles() {
    var all = [];
    foldersVisible().forEach(function (f) { all = all.concat(allFiles(f.id)); });
    return all;
  }
  function subtreeFiles(pid) {
    var out = allFiles(pid);
    descendantsOf(pid).forEach(function (c) { out = out.concat(allFiles(c.id)); });
    return out;
  }
  function scrollExamTop() {
    var host = document.getElementById('examWrap');
    if (host) {
      try { host.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { host.scrollTop = 0; }
    } else if (root) { root.scrollTop = 0; }
  }
  function goFolder(id) {
    view.folder = id || null;
    closeCardMenu();
    render();
    scrollExamTop();
  }
  function renderCrumb() {
    if (!crumb) return;
    var chain = view.folder ? folderPath(folderById(view.folder)) : [];
    if (!chain.length) {
      crumb.innerHTML = '<button type="button" class="crumb-back" data-crumb="" aria-label="返回书架首页">' +
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>' +
        '<span>书架</span></button>' +
        '<span class="crumb-path"><b class="crumb-now">全部资料</b></span>' +
        '<span class="crumb-count">共 ' + allFolderFiles().length + ' 份资料</span>';
      return;
    }
    var html = '<button type="button" class="crumb-back" data-crumb="" aria-label="返回书架首页">' +
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>' +
      '<span>书架</span></button><span class="crumb-path">';
    chain.forEach(function (f, i) {
      if (i) html += '<span class="crumb-sep" aria-hidden="true">›</span>';
      var now = i === chain.length - 1;
      html += '<button type="button" class="crumb-link' + (now ? ' is-now' : '') + '" data-crumb="' + esc(f.id) + '"' + (now ? ' aria-current="page"' : '') + '>' +
        (f.code ? '<small>' + esc(f.code) + '</small>' : '') + '<span>' + esc(f.name) + '</span></button>';
    });
    html += '</span><span class="crumb-count">' + subtreeFiles(view.folder).length + ' 份文件</span>';
    crumb.innerHTML = html;
  }

  function folderCardHTML(f, idx) {
    var files = subtreeFiles(f.id);
    var kinds = {};
    files.forEach(function (x) { kinds[x.kind] = 1; });
    var labels = Object.keys(kinds).map(function (k) { return TYPE_LABEL[k] || k; }).slice(0, 3);
    var canMenu = !(f.builtin && f.lock);
    return '<div class="folder-card" data-f="' + esc(f.id) + '" role="button" tabindex="0" style="--i:' + idx + '">' +
      (canMenu ? '<button type="button" class="card-more" data-more="f:' + esc(f.id) + '" aria-label="文件夹操作" title="更多操作">⋯</button>' : '') +
      '<div class="folder-art">' +
        '<i class="fp fp1"></i><i class="fp fp2"></i><i class="fp fp3"></i>' +
        '<span class="f-body"><em>' + esc(labels.join(' · ') || 'EMPTY') + '</em></span>' +
      '</div>' +
      '<div class="folder-meta">' +
        '<span class="f-code">' + esc(f.code || 'DIR') + '</span>' +
        '<b>' + esc(f.name) + '</b>' +
        '<span>' + esc(f.desc || '—') + '</span>' +
        '<small>' + (files.length ? files.length + ' 份文件' : '暂无文件 · 待上架') + '</small>' +
      '</div>' +
    '</div>';
  }

  function docCardHTML(f, i) {
    var meta = fmtSize(f.size) + (f.pages ? ' · ' + f.pages + ' 页' : '') + (f.added ? ' · ' + new Date(f.added).toLocaleDateString('zh-CN') : '');
    return '<div class="doc-card" data-id="' + esc(f.id) + '" role="button" tabindex="0" style="--i:' + i + '">' +
      '<div class="doc-thumb" data-thumb="' + esc(f.id) + '"><span class="doc-badge">' + (TYPE_LABEL[f.kind] || 'FILE') + '</span></div>' +
      '<div class="doc-meta">' +
        (f.code ? '<span class="doc-code">' + esc(f.code) + '</span>' : '') +
        '<b title="' + esc(f.name) + '">' + esc(f.name) + '</b>' +
        '<span>' + esc(meta) + '</span>' +
        '<small' + (f.note ? ' title="' + esc(f.note) + '"' : '') + '>' + (f.note ? esc(f.note) : '') + '</small>' +
      '</div>' +
      (f.builtin ? '' : '<button type="button" class="card-more" data-more="d:' + esc(f.id) + '" aria-label="文件操作" title="更多操作">⋯</button>') +
    '</div>';
  }

  function render() {
    if (!root) return;
    if (view.folder && !foldersVisible().some(function (f) { return f.id === view.folder; })) view.folder = null;
    renderCrumb();
    var plan = EXAM.plan;
    var planText = plan ? (plan.done >= plan.target ? '已上架 ' + plan.done + ' / ' + plan.target + ' 份，本阶段上架计划已完成。' : '当前已上架 ' + plan.done + ' / ' + plan.target + ' 份，每日 08:30 自动续传下一批。') : '';
    if (!view.folder) {
      var tops = childrenOf(null);
      root.className = 'bk-shelf bk-shelf-root';
      root.innerHTML = tops.map(function (f, idx) { return folderCardHTML(f, idx); }).join('') +
      '<div class="shelf-tip"><b>目录与编号</b><p>文件按「目录号-序号」编号（如 0101-01），点文件夹进入分类目录。' + (planText ? ' ' + esc(planText) : '') + ' 文件保存在本站资源库，您上传的文件保存在本机浏览器。</p></div>';
    } else {
      var kids = childrenOf(view.folder);
      var files = allFiles(view.folder);
      root.className = 'bk-shelf bk-shelf-files';
      var html = '';
      if (kids.length) html += '<div class="shelf-folders">' + kids.map(function (f, idx) { return folderCardHTML(f, idx); }).join('') + '</div>';
      html += files.map(function (f, i) { return docCardHTML(f, i); }).join('');
      if (kids.length && !files.length) html += '<div class="shelf-subnote">本目录为分类目录，请点开上方文件夹查看资料。</div>';
      if (!kids.length && !files.length) html += '<div class="shelf-empty"><b>这个文件夹还是空的</b><p>点右上角「＋ 上传资料」，把您的试卷、教案或课件放进来。</p></div>';
      if (files.length || kids.length) html += '<div class="shelf-tip"><b>本目录</b><p>共 ' + subtreeFiles(view.folder).length + ' 份资料。' + (planText ? esc(planText) : '') + '</p></div>';
      root.innerHTML = html;
    }
    buildThumbs();
  }

  function bindShelf() {
    if (!root || root.__bound) return;
    root.__bound = true;
    root.addEventListener('click', function (e) {
      if (e.target.closest('.crumb-back') || e.target.closest('.crumb-link')) return;
      var more = e.target.closest('.card-more');
      if (more) { e.stopPropagation(); openCardMenu(more); return; }
      var fc = e.target.closest('.folder-card');
      if (fc) { goFolder(fc.getAttribute('data-f')); return; }
      var dc = e.target.closest('.doc-card');
      if (dc) {
        var id2 = dc.getAttribute('data-id');
        var f = findFile(id2);
        if (f) { closeCardMenu(); openViewer(f); }
      }
    });
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var more = e.target.closest('.card-more');
      if (more) { e.preventDefault(); openCardMenu(more); return; }
      var t = e.target.closest('.folder-card,.doc-card');
      if (t && e.target === t) { e.preventDefault(); t.click(); }
    });
  }

  var filesIndex = {};   // id -> file (当前视图)

  function findFile(id) {
    return allFolderFiles().filter(function (x) { return x.id === id; })[0];
  }

  /* ---------------- 卡片「⋯」菜单 / 弹窗 / 提示 ---------------- */
  function closeCardMenu() {
    if (!cardMenu) return;
    cardMenu.classList.remove('on');
    cardMenu.setAttribute('hidden', '');
    cardMenu.innerHTML = '';
    menuTarget = null;
  }
  function openCardMenu(btn) {
    if (!cardMenu) return;
    var key = btn.getAttribute('data-more') || '';
    if (menuTarget === key && cardMenu.classList.contains('on')) { closeCardMenu(); return; }
    var kind = key.charAt(0), id = key.slice(2), items = [];
    if (kind === 'f') {
      var f = folderById(id); if (!f || f.lock) return;
      var vis = childrenOf(f.parent || null);
      var pos = -1; vis.forEach(function (x, i) { if (x.id === id) pos = i; });
      items.push({ act: 'f-rename', label: '重命名', icon: '✎' });
      if (pos > 0 && f.id !== 'mine') items.push({ act: 'f-up', label: '前移', icon: '↑' });
      if (pos >= 0 && pos < vis.length - 1 && vis[pos + 1].id !== 'mine') items.push({ act: 'f-down', label: '后移', icon: '↓' });
      items.push({ sep: true });
      items.push({ act: 'f-del', label: '删除文件夹', icon: '🗑', danger: true, disabled: f.id === 'mine', hint: f.id === 'mine' ? '默认收纳夹不能删除' : '' });
    } else if (kind === 'd') {
      var file = findFile(id); if (!file || file.builtin) return;
      items.push({ act: 'd-rename', label: '重命名', icon: '✎' });
      if (foldersVisible().length > 1) items.push({ act: 'd-move', label: '移动到…', icon: '⇄' });
      items.push({ sep: true });
      items.push({ act: 'd-del', label: '删除文件', icon: '🗑', danger: true });
    } else return;
    menuTarget = key;
    cardMenu.innerHTML = items.map(function (it) {
      if (it.sep) return '<div class="cm-sep"></div>';
      return '<button type="button" class="cm-item' + (it.danger ? ' danger' : '') + '" data-act="' + it.act + '"' +
        (it.disabled ? ' disabled' : '') + (it.hint ? ' title="' + esc(it.hint) + '"' : '') + '>' +
        '<i>' + it.icon + '</i>' + esc(it.label) + '</button>';
    }).join('');
    cardMenu.removeAttribute('hidden');
    var br = btn.getBoundingClientRect();
    var mw = 172, mh = cardMenu.offsetHeight || 160;
    var x = br.right - mw, y = br.bottom + 6;
    if (x < 8) x = 8;
    if (x + mw > window.innerWidth - 8) x = window.innerWidth - mw - 8;
    if (y + mh > window.innerHeight - 10) y = Math.max(8, br.top - mh - 6);
    cardMenu.style.left = Math.round(x) + 'px'; cardMenu.style.top = Math.round(y) + 'px';
    void cardMenu.offsetWidth;
    cardMenu.classList.add('on');
  }
  function menuAction(act) {
    var key = menuTarget; closeCardMenu();
    if (!key || !act) return;
    var id = key.slice(2);
    if (act === 'f-rename') renameFolder(id);
    else if (act === 'f-del') deleteFolder(id);
    else if (act === 'f-up' || act === 'f-down') moveFolder(id, act === 'f-up' ? -1 : 1);
    else if (act === 'd-rename') renameFile(id);
    else if (act === 'd-del') deleteFile(id);
    else if (act === 'd-move') moveFile(id);
  }
  function createFolder() {
    openDialog({
      mode: 'prompt', title: '新建文件夹', sub: '给分类起个名字，比如「期中复习」「实验专题」。',
      value: '', placeholder: '文件夹名称', okText: '创建',
      validate: function (v) { return folderNameOk(v, null); },
      onOk: function (v) {
        var r = folderNameOk(v, null); if (!r.ok) return false;
        var parent = view.folder || null;
        var order = 200;
        folders.forEach(function (f) { if ((f.parent || null) === parent && f.order >= order) order = f.order + 1; });
        var nid = 'f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5);
        folderSave({ id: nid, name: r.name, desc: '自定义文件夹', parent: parent, order: order });
        render();
        toast('已新建文件夹「' + r.name + '」');
        return true;
      }
    });
  }
  function renameFolder(id) {
    var f = folderById(id); if (!f) return;
    openDialog({
      mode: 'prompt', title: '重命名文件夹', sub: '只改名字，里面的文件不受影响。',
      value: f.name, okText: '保存',
      validate: function (v) { return folderNameOk(v, id); },
      onOk: function (v) {
        var r = folderNameOk(v, id); if (!r.ok) return false;
        folderSave({ id: id, name: r.name });
        render();
        toast('已重命名为「' + r.name + '」');
        return true;
      }
    });
  }
  function moveFolder(id, dir) {
    var f0 = folderById(id); if (!f0 || f0.lock) return;
    var vis = childrenOf(f0.parent || null);
    var i = -1; vis.forEach(function (f, k) { if (f.id === id) i = k; });
    if (i < 0) return;
    var j = i + dir;
    if (j < 0 || j >= vis.length) return;
    var a = vis[i], b = vis[j];
    var ao = a.order, bo = b.order;
    if (ao === bo) { ao = bo + (dir > 0 ? -0.5 : 0.5); bo = bo + (dir > 0 ? 0.5 : -0.5); }
    folderSave({ id: a.id, order: bo });
    folderSave({ id: b.id, order: ao });
    render();
  }
  function deleteFolder(id) {
    var f = folderById(id); if (!f) return;
    if (f.id === 'mine') { toast('「我的上传」是默认收纳夹，不能删除'); return; }
    if (f.lock) { toast('系统分类目录已锁定，不能删除'); return; }
    var inside = uploads.filter(function (x) { return x.folder === id; });
    var kids = folders.filter(function (x) { return !x.hidden && (x.parent || null) === id; });
    var sub = inside.length
      ? '里面有 ' + inside.length + ' 份文件，删除后这些文件会移到「我的上传」，不会丢失。'
      : '删除后无法恢复。';
    if (kids.length) sub += ' 子文件夹会移到上一级目录。';
    openDialog({
      mode: 'confirm', title: '删除文件夹「' + f.name + '」？', sub: sub, okText: '删除', danger: true,
      onOk: function () {
        var jobs = inside.map(function (rec) { rec.folder = 'mine'; rec.code = ''; return idbPut(rec); });
        kids.forEach(function (k) { folderSave({ id: k.id, parent: f.parent || null }); });
        Promise.all(jobs).then(function () {
          delete folderRecs[id];
          rebuildFolders();
          return tx('readwrite', function (s) { s.delete(id); }, FOLDER_STORE).catch(function () {});
        }).then(function () {
          if (view.folder === id) view.folder = f.parent || null;
          render();
          toast('已删除文件夹「' + f.name + '」');
        });
        return true;
      }
    });
  }
  function renameFile(id) {
    var rec = uploads.filter(function (x) { return x.id === id; })[0]; if (!rec) return;
    var ext = extOf(rec.name);
    openDialog({
      mode: 'prompt', title: '重命名文件', sub: '只改显示名称，文件内容不变。',
      value: rec.name, okText: '保存', selectStem: !!ext,
      validate: function (v) {
        v = (v || '').trim();
        if (!v) return { ok: false, msg: '文件名不能为空' };
        if (v.length > 80) return { ok: false, msg: '文件名最多 80 个字' };
        return { ok: true, name: v };
      },
      onOk: function (v) {
        v = (v || '').trim();
        if (!v) return false;
        if (ext && extOf(v) !== ext) v += '.' + ext;
        rec.name = v;
        idbPut(rec);
        render();
        toast('已重命名');
        return true;
      }
    });
  }
  function deleteFile(id) {
    var rec = uploads.filter(function (x) { return x.id === id; })[0]; if (!rec) return;
    openDialog({
      mode: 'confirm', title: '删除文件「' + rec.name + '」？', sub: '删除后笔记与文件一起移除，无法恢复。',
      okText: '删除', danger: true,
      onOk: function () {
        var card = root.querySelector('.doc-card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
        if (card) {
          card.classList.add('removing');
          setTimeout(function () { finish(); }, 190);
        } else finish();
        function finish() {
          idbDel(id).then(function () {
            uploads = uploads.filter(function (x) { return x.id !== id; });
            delete thumbCache[id];
            render();
            toast('已删除文件');
          });
        }
        return true;
      }
    });
  }
  function moveFile(id) {
    var rec = uploads.filter(function (x) { return x.id === id; })[0]; if (!rec) return;
    var opts = foldersVisible().map(function (f) { return { value: f.id, label: folderPath(f).map(folderLabel).join(' / '), current: f.id === rec.folder }; });
    openDialog({
      mode: 'pick', title: '移动文件到…', sub: rec.name, options: opts, okText: '移动到这里',
      onOk: function (v) {
        if (!v || v === rec.folder) { toast('文件已经在这个文件夹里了'); return false; }
        rec.code = nextCode(v);
        rec.folder = v;
        idbPut(rec);
        render();
        toast('已移到「' + folderNameOf(v) + '」');
        return true;
      }
    });
  }

  function openDialog(o) {
    if (!smMask) return;
    dlg = { onOk: o.onOk, validate: o.validate || null, mode: o.mode, sub: o.sub || '', pickVal: null };
    smTitle.textContent = o.title || '';
    smSub.textContent = o.sub || '';
    smSub.style.display = o.sub ? '' : 'none';
    if (smErr) smErr.textContent = '';
    smOk.textContent = o.okText || '确定';
    smOk.classList.toggle('danger', !!o.danger);
    smCancel.textContent = '取消';
    smDialog.className = 'sm-dialog sm-' + o.mode + (o.danger ? ' danger' : '');
    if (o.mode === 'prompt') {
      smInput.style.display = '';
      smInput.value = o.value || '';
      smInput.placeholder = o.placeholder || '';
      smList.style.display = 'none'; smList.innerHTML = '';
      smOk.disabled = false;
    } else if (o.mode === 'pick') {
      smInput.style.display = 'none';
      smList.style.display = '';
      smList.innerHTML = (o.options || []).map(function (op) {
        return '<button type="button" class="sm-opt' + (op.current ? ' cur' : '') + '" data-val="' + esc(op.value) + '">' +
          '<span>' + esc(op.label) + '</span>' + (op.current ? '<em>当前</em>' : '') + '</button>';
      }).join('');
      smOk.disabled = true;
    } else {
      smInput.style.display = 'none';
      smList.style.display = 'none'; smList.innerHTML = '';
      smOk.disabled = false;
    }
    smMask.removeAttribute('hidden');
    void smMask.offsetWidth;
    smMask.classList.add('on');
    if (o.mode === 'prompt') {
      setTimeout(function () {
        try {
          if (smInput.focus) smInput.focus();
          if (o.selectStem) { var dot = smInput.value.lastIndexOf('.'); smInput.setSelectionRange(0, dot > 0 ? dot : smInput.value.length); }
          else smInput.select();
        } catch (e) {}
      }, 60);
    }
  }
  function closeDialog() {
    if (!smMask) return;
    smMask.classList.remove('on');
    smMask.setAttribute('hidden', '');
    dlg = null;
  }
  function dialogShake(msg) {
    if (msg && smErr) smErr.textContent = msg;
    if (!smDialog) return;
    smDialog.classList.remove('shake'); void smDialog.offsetWidth; smDialog.classList.add('shake');
  }
  function dialogOk() {
    if (!dlg) return;
    if (dlg.mode === 'prompt') {
      var v = smInput.value;
      if (dlg.validate) {
        var r = dlg.validate(v);
        if (!r.ok) { dialogShake(r.msg || '请检查输入'); return; }
      }
      if (dlg.onOk && dlg.onOk(v) === false) return;
      closeDialog();
    } else if (dlg.mode === 'pick') {
      if (!dlg.pickVal) { dialogShake('请先选择目标文件夹'); return; }
      if (dlg.onOk && dlg.onOk(dlg.pickVal) === false) return;
      closeDialog();
    } else {
      var fn = dlg.onOk; closeDialog(); if (fn) fn();
    }
  }
  function toast(msg) {
    if (!shelfToastEl) return;
    shelfToastEl.textContent = msg;
    shelfToastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { if (shelfToastEl) shelfToastEl.classList.remove('on'); }, 1900);
  }

  /* ---------------- 缩略图 ---------------- */
  var thumbObserver;
  function buildThumbs() {
    if (!root) return;
    thumbQ.length = 0;
    if (thumbObserver) thumbObserver.disconnect();
    if (window.IntersectionObserver) {
      thumbObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var box = entry.target;
          if (!box.isConnected) return;
          if (!entry.isIntersecting) {
            thumbQ = thumbQ.filter(function (job) { return job[1] !== box; });
            return;
          }
          var f = findFile(box.dataset.thumb);
          if (f && !thumbCache[f.id]) queuePdfThumb(f, box);
        });
      }, { rootMargin: '160px 0px' });
    }
    var cards = root.querySelectorAll('.doc-card');
    cards.forEach(function (card) {
      var id = card.getAttribute('data-id');
      var box = card.querySelector('.doc-thumb');
      var f = findFile(id);
      if (!box || !f) return;
      if (f.builtin && f.kind === 'pdf' && f.code) {
        var preview = document.createElement('img');
        preview.alt = '';
        preview.loading = 'lazy';
        preview.decoding = 'async';
        preview.onerror = function () {
          preview.remove();
          if (box.isConnected) queuePdfThumb(f, box);
        };
        preview.src = 'assets/paper-previews/' + encodeURIComponent(f.code) + '.webp';
        box.prepend(preview);
        return;
      }
      if (f.kind === 'docx' || f.kind === 'doc') {
        box.classList.add('word-preview');
        var title = document.createElement('strong');
        title.textContent = f.name.replace(/\.docx?$/i, '');
        box.appendChild(title);
        return;
      }
      if (thumbCache[id]) { paintThumb(box, thumbCache[id]); return; }
      if (f.kind === 'image') {
        var url = urlFor(f);
        thumbCache[id] = { type: 'img', url: url };
        paintThumb(box, thumbCache[id]);
      } else if (f.kind === 'pdf') {
        // 延迟渲染首页缩略图：一次只跑一张，且用 Range 只取首页所需数据，避免把整份 PDF 都拉下来
        if (thumbObserver) thumbObserver.observe(box);
        else queuePdfThumb(f, box);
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
      // 与主模块使用同版本的站内 worker，避免 CDN 失败后 PDF.js 缓存失效的 worker。
      lib.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
      return lib;
    }).catch(function () {
      pdfjsP = null;
      throw new Error('PDF 引擎载入失败，请检查网络后重试');
    });
    return pdfjsP;
  }
  function warmPdf() {
    pumpThumbQ();
    loadPdf().catch(function () {});
  }
  function pdfBytes(f) {
    if (f.builtin) return fetchArrayBuffer(f.url);
    return f.blob.arrayBuffer();
  }
  function waitPdfDoc(task, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var tm = setTimeout(function () {
        if (done) return; done = true;
        try { task.destroy(); } catch (e) {}
        reject(new Error('PDF 加载超时'));
      }, timeoutMs || 25000);
      task.promise.then(function (doc) {
        if (done) return; done = true; clearTimeout(tm); resolve(doc);
      }, function (e) {
        if (done) return; done = true; clearTimeout(tm); reject(e);
      });
    });
  }
  /* 内置 PDF：用 URL + Range 让 pdf.js 按需取页（jsDelivr 支持 206），避免先整包下载 -->
     上传的 PDF 仍走内存数据 */
  function openPdfDoc(f, onProgress) {
    return loadPdf().then(function (lib) {
      if (!f.builtin) {
        return f.blob.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; });
      }
      var urls = assetUrls(f.url);
      var p = Promise.reject(new Error('no-url'));
      urls.forEach(function (u) {
        p = p.catch(function () {
          var task = lib.getDocument({ url: u, withCredentials: false });
          if (onProgress) task.onProgress = function (d) { try { onProgress(d && d.loaded, d && d.total); } catch (e) {} };
          return waitPdfDoc(task, 25000);
        });
      });
      return p;
    });
  }
  function pdfThumb(f) {
    return openPdfDoc(f, null).then(function (doc) {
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
      }).catch(function (e) { try { doc.destroy(); } catch (x) {} throw e; });
    });
  }
  /* 首页缩略图串行队列：弱网下不会同时为多份 PDF 拉整包 */
  var thumbQ = [], thumbBusy = false;
  function queuePdfThumb(f, box) {
    thumbQ.push([f, box]);
    pumpThumbQ();
  }
  function pumpThumbQ() {
    if (thumbBusy || viewerState || !thumbQ.length || document.body.dataset.panel !== '3') return;
    var job = thumbQ.shift(), f = job[0], box = job[1];
    if (!box || !box.isConnected || thumbCache[f.id]) { pumpThumbQ(); return; }
    thumbBusy = true;
    pdfThumb(f).then(function (canvas) {
      if (!canvas) return;
      thumbCache[f.id] = { type: 'img', url: canvas.toDataURL('image/jpeg', 0.82) };
      var b2 = root && (root.querySelector('.doc-thumb[data-thumb="' + (window.CSS && CSS.escape ? CSS.escape(f.id) : f.id) + '"]') || box);
      if (b2) paintThumb(b2, thumbCache[f.id]);
    }).catch(function () {}).then(function () { thumbBusy = false; pumpThumbQ(); });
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
  function parseDocxOrPptx(f, kind, ab) {
    return (ab ? Promise.resolve(ab) : f.blob.arrayBuffer()).then(unzip).then(function (zip) {
      if (kind === 'pptx') return parsePptx(zip);
      return zip.getText('word/document.xml').then(function (xml) {
        if (!xml) throw new Error('no-document-xml');
        return parseDocx(xml, zip).catch(function () { return parseDocxLegacy(xml); });
      });
    });
  }

  /* ============================================================
     文档批注（笔记模式）
     - 查看器顶栏「笔记」按钮：预览模式 ⇄ 笔记模式
     - 笔记模式下：单指书写 / 橡皮擦拭，双指滑动文档，点右下「笔筒」选笔、颜色、粗细
     - 笔画坐标按「PDF 的页」或「整张纸」归一化（0~1），缩放、旋转、全屏、重排都不错位
     - 每份文档的笔记存在 IndexedDB（bioatlas-shelf / notes），关掉再打开还在
     ============================================================ */
  var INK_PREFS_KEY = 'bioatlas.ink.doc.pref';
  var INK_COLORS = ['#1f2937', '#d92d20', '#1d6fe0', '#15803d', '#c2620a', '#eab308'];
  var inkPrefs = { tool: 'pen', color: '#1f2937', size: 3 };
  try {
    var _ip = JSON.parse(localStorage.getItem(INK_PREFS_KEY) || 'null');
    if (_ip && typeof _ip === 'object') {
      if (_ip.tool) inkPrefs.tool = _ip.tool;
      if (_ip.color) inkPrefs.color = _ip.color;
      if (+_ip.size) inkPrefs.size = +_ip.size;
    }
  } catch (e) {}
  function inkSavePrefs() { try { localStorage.setItem(INK_PREFS_KEY, JSON.stringify(inkPrefs)); } catch (e) {} }

  var inkPtrs = { map: {}, pan: null, erasing: false };
  var inkSaveT = 0, inkDirty = false, inkRaf = 0;

  function inkOn() { return !!(viewerState && viewerState.ink && viewerState.ink.on); }
  function inkCan(kind) { return ['pdf', 'docx', 'pptx', 'text', 'image'].indexOf(kind) >= 0; }
  function inkCurTool() { return inkPrefs.tool === 'eraser' ? 'eraser' : (inkPrefs.tool === 'marker' ? 'marker' : 'pen'); }
  function inkCurWidth() { return +inkPrefs.size || 3; }

  function inkSheetEl() {
    if (!viewerState) return null;
    if (viewerState.kind === 'image') return docBody.querySelector('.dv-img');
    return docBody.querySelector('.dv-doc');
  }
  function inkPageEls() {
    if (!viewerState || viewerState.kind !== 'pdf') return [];
    return Array.prototype.slice.call(docBody.querySelectorAll('.dv-page'));
  }
  function inkRect() { return docBody.getBoundingClientRect(); }

  /* 画布上的点(px，相对 docBody 可视区左上) → 所在页 + 归一化坐标 {pg,u,v} */
  function inkLocate(px, py) {
    var st = viewerState; if (!st) return null;
    var br = inkRect();
    var gx = br.left + px, gy = br.top + py;
    if (st.kind === 'pdf') {
      var pages = inkPageEls(); if (!pages.length) return null;
      var best = 0, bd = 1e9, i, r;
      for (i = 0; i < pages.length; i++) {
        r = pages[i].getBoundingClientRect();
        var d = gy < r.top ? r.top - gy : (gy > r.bottom ? gy - r.bottom : 0);
        if (d < bd) { bd = d; best = i; }
      }
      var pr = pages[best].getBoundingClientRect();
      if (!pr.width || !pr.height) return null;
      return { pg: best, u: (gx - pr.left) / pr.width, v: (gy - pr.top) / pr.height };
    }
    var el = inkSheetEl(); if (!el) return null;
    var er = el.getBoundingClientRect(); if (!er.width || !er.height) return null;
    return { pg: -1, u: (gx - er.left) / er.width, v: (gy - er.top) / er.height };
  }
  function inkRects() {
    var br = inkRect(), map = [];
    if (!viewerState) return { br: br, map: map };
    if (viewerState.kind === 'pdf') {
      inkPageEls().forEach(function (cv) { map.push(cv.getBoundingClientRect()); });
    } else {
      var el = inkSheetEl(); if (el) map.push(el.getBoundingClientRect());
    }
    return { br: br, map: map };
  }
  /* 当前可视区域中，露出最多的那一页（0 基）；非 PDF 返回 -1 */
  function inkCurPage() {
    var st = viewerState; if (!st) return 0;
    if (st.kind !== 'pdf') return -1;
    var pages = inkPageEls(), br = inkRect(), best = 0, bestVis = -1e9;
    for (var i = 0; i < pages.length; i++) {
      var r = pages[i].getBoundingClientRect();
      var vis = Math.min(r.bottom, br.bottom) - Math.max(r.top, br.top);
      if (vis > bestVis) { bestVis = vis; best = i; }
    }
    return best;
  }

  /* 用中点二次贝塞尔把采样点连成顺滑曲线 */
  function inkPath(ctx, pts, toPx) {
    var n = pts.length / 2;
    var p0 = toPx(pts[0], pts[1]); if (!p0) return false;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    if (n === 1) { ctx.lineTo(p0.x + 0.01, p0.y + 0.01); return true; }
    if (n === 2) { var p1 = toPx(pts[2], pts[3]); if (p1) ctx.lineTo(p1.x, p1.y); return true; }
    for (var i = 1; i < n - 1; i++) {
      var p = toPx(pts[i * 2], pts[i * 2 + 1]); if (!p) break;
      var q = toPx(pts[(i + 1) * 2], pts[(i + 1) * 2 + 1]); if (!q) break;
      ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    var pl = toPx(pts[n * 2 - 2], pts[n * 2 - 1]);
    if (pl) ctx.lineTo(pl.x, pl.y);
    return true;
  }

  function redrawInk() {
    var st = viewerState, ink = docInk;
    if (!st || !ink) return;
    var has = !!(st.strokes && st.strokes.length);
    if (viewer) viewer.classList.toggle('has-ink', has);
    if (!inkOn() && !has) return;
    var w = ink._w || 0, h = ink._h || 0;
    if (!w || !h) return;
    var ctx = ink.getContext('2d'), dpr = ink._dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var rc = inkRects(), strokes = st.strokes || [];
    for (var i = 0; i < strokes.length; i++) {
      var s = strokes[i];
      if (!s || !s.pts || s.pts.length < 2) continue;
      var idx = st.kind === 'pdf' ? (s.pg | 0) : 0;
      var r = rc.map[idx]; if (!r) continue;
      if (r.bottom < rc.br.top - 60 || r.top > rc.br.bottom + 60) continue;
      if (r.right < rc.br.left - 60 || r.left > rc.br.right + 60) continue;
      (function (s, r) {
        var toPx = function (u, v) {
          return { x: (r.left - rc.br.left) + u * r.width, y: (r.top - rc.br.top) + v * r.height };
        };
        ctx.save();
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = s.c || '#1f2937';
        ctx.lineWidth = (s.m === 'marker' ? s.w * 3.2 : s.w);
        ctx.globalAlpha = s.m === 'marker' ? 0.32 : 1;
        if (inkPath(ctx, s.pts, toPx)) ctx.stroke();
        ctx.restore();
      })(s, r);
    }
    if (st.ink) {
      st.ink._live = st.ink.cur || null;
      st.ink._drawn = st.ink.cur ? st.ink.cur.pts.length / 2 : 0;
    }
  }
  function queueInkRedraw() {
    if (inkRaf) return;
    inkRaf = requestAnimationFrame(function () { inkRaf = 0; redrawInk(); });
  }
  /* 布局批注画布并在需要时重画：笔记模式中，或预览模式下已有笔记（笔记一直留在页面上） */
  function paintInkAll() {
    var st = viewerState; if (!st) return;
    inkLayoutCanvas();
    if (inkOn() || (st.strokes && st.strokes.length)) queueInkRedraw();
  }
  /* 把批注画布对齐到 docBody 的可视区（位置 + 尺寸 + DPR） */
  function inkLayoutCanvas() {
    var st = viewerState, ink = docInk;
    if (!st || !ink || !viewer) return;
    var br = docBody.getBoundingClientRect(), vr = viewer.getBoundingClientRect();
    var w = Math.max(0, Math.round(br.width)), h = Math.max(0, Math.round(br.height));
    ink.style.left = Math.round(br.left - vr.left) + 'px';
    ink.style.top = Math.round(br.top - vr.top) + 'px';
    ink.style.width = w + 'px'; ink.style.height = h + 'px';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (ink._w !== w || ink._h !== h || ink._dpr !== dpr) {
      ink._w = w; ink._h = h; ink._dpr = dpr;
      ink.width = Math.max(1, Math.round(w * dpr));
      ink.height = Math.max(1, Math.round(h * dpr));
    }
    ink.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* 书写过程中只补画新增的一小段（不再整页重绘），笔记跟手、大页面也不卡 */
  function inkSeg(ctx, s, r, rc, from, to) {
    var pts = s.pts, ox = r.left - rc.br.left, oy = r.top - rc.br.top;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.c || '#1f2937';
    ctx.lineWidth = (s.m === 'marker' ? s.w * 3.2 : s.w);
    ctx.globalAlpha = 1;
    for (var i = from; i < to; i++) {
      var x = ox + pts[i * 2] * r.width, y = oy + pts[i * 2 + 1] * r.height;
      ctx.beginPath();
      if (i === 1) {
        ctx.moveTo(ox + pts[0] * r.width, oy + pts[1] * r.height); ctx.lineTo(x, y);
      } else {
        var x1 = ox + pts[(i - 1) * 2] * r.width, y1 = oy + pts[(i - 1) * 2 + 1] * r.height;
        var x0 = ox + pts[(i - 2) * 2] * r.width, y0 = oy + pts[(i - 2) * 2 + 1] * r.height;
        ctx.moveTo((x0 + x1) / 2, (y0 + y1) / 2);
        ctx.quadraticCurveTo(x1, y1, (x1 + x) / 2, (y1 + y) / 2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function inkLiveExtend(s) {
    var st = viewerState, ink = docInk, k = st && st.ink;
    if (!st || !ink || !k) return;
    var n = s.pts.length / 2;
    if (s.m === 'marker' || k._live !== s || (k._drawn || 0) >= n || (k._drawn || 0) < 1) { queueInkRedraw(); return; }
    var rc = inkRects(), idx = st.kind === 'pdf' ? (s.pg | 0) : 0, r = rc.map[idx];
    if (!r || !r.width || !ink._w) { queueInkRedraw(); return; }
    var ctx = ink.getContext('2d'), dpr = ink._dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inkSeg(ctx, s, r, rc, k._drawn, n);
    k._drawn = n;
  }

  function inkFlush() {
    var st = viewerState;
    if (!st || !st.ink || !inkDirty) return;
    inkDirty = false; clearTimeout(inkSaveT);
    var id = st.file && st.file.id; if (!id) return;
    var data = (st.strokes || []).map(function (s) { return { pg: s.pg, c: s.c, w: s.w, m: s.m, pts: s.pts.slice() }; });
    notePut(id, data);
  }
  function inkQueueSave() { inkDirty = true; clearTimeout(inkSaveT); inkSaveT = setTimeout(inkFlush, 420); }

  function inkReset(f) {
    inkPtrs.map = {}; inkPtrs.pan = null; inkPtrs.erasing = false;
    if (inkRaf) { cancelAnimationFrame(inkRaf); inkRaf = 0; }
    if (docPen) { docPen.classList.remove('show'); docPen.classList.remove('open'); }
    if (dpPot) dpPot.setAttribute('aria-expanded', 'false');
    if (viewer) viewer.classList.remove('ink-on');
    if (docInkBtn) {
      var can = !!(f && inkCan(f.kind));
      docInkBtn.style.display = can ? '' : 'none';
      docInkBtn.setAttribute('aria-pressed', 'false');
      docInkBtn.classList.remove('on');
      var lb = docInkBtn.querySelector('span'); if (lb) lb.textContent = '笔记';
    }
    if (f && f.id) {
      var docId = f.id;
      noteGet(docId).then(function (arr) {
        if (viewerState && viewerState.file && viewerState.file.id === docId) {
          viewerState.strokes = (arr || []).concat(viewerState.strokes || []);
          paintInkAll();
        }
      });
    }
  }

  function setInkMode(on) {
    var st = viewerState; if (!st) return;
    if (!inkCan(st.kind)) on = false;
    st.ink.on = !!on;
    viewer.classList.toggle('ink-on', !!on);
    if (docInkBtn) {
      docInkBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      docInkBtn.classList.toggle('on', !!on);
      var lb = docInkBtn.querySelector('span'); if (lb) lb.textContent = on ? '退出笔记' : '笔记';
    }
    if (docPen) {
      docPen.classList.toggle('show', !!on);
      if (!on) { docPen.classList.remove('open'); if (dpPot) dpPot.setAttribute('aria-expanded', 'false'); }
    }
    if (on) {
      inkPtrs.map = {}; inkPtrs.pan = null; inkPtrs.erasing = false;
      docHint.textContent = '单指书写 · 双指滑动 · 再点图标退出并保存';
      inkLayoutCanvas(); queueInkRedraw();
      paintInkUI();
    } else {
      inkPtrs.map = {}; inkPtrs.pan = null; inkPtrs.erasing = false;
      if (st.ink) { st.ink.cur = null; st.ink.sm = null; }
      inkDirty = true; inkFlush();
      if (viewer) viewer.classList.toggle('has-ink', !!(st.strokes && st.strokes.length));
      if (st.strokes && st.strokes.length) queueInkRedraw();
      docHint.textContent = st.hint || '上下滑动翻阅 · 点 ＋/− 缩放';
    }
  }

  function paintInkUI() {
    if (!dpTray) return;
    Array.prototype.forEach.call(dpTray.querySelectorAll('.dp-tool[data-tool]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tool') === inkPrefs.tool);
    });
    Array.prototype.forEach.call(dpTray.querySelectorAll('.dp-dot'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-color') === inkPrefs.color);
    });
    Array.prototype.forEach.call(dpTray.querySelectorAll('.dp-size'), function (b) {
      b.classList.toggle('on', +b.getAttribute('data-size') === +inkPrefs.size);
    });
  }

  /* ---------- 笔画绘制（带指数平滑 + 合并事件，跟手且顺滑） ---------- */
  function inkStartStroke(px, py) {
    var st = viewerState; if (!st) return;
    var loc = inkLocate(px, py); if (!loc) return;
    var s = {
      pg: loc.pg, c: inkPrefs.color || '#1f2937', w: inkCurWidth(),
      m: inkPrefs.tool === 'marker' ? 'marker' : 'pen',
      pts: [loc.u, loc.v]
    };
    st.ink.cur = s; st.ink.sm = { sx: px, sy: py, lx: px, ly: py };
    st.strokes.push(s);
    if (inkRaf) { cancelAnimationFrame(inkRaf); inkRaf = 0; }
    redrawInk();
  }
  function inkExtendStroke(px, py) {
    var st = viewerState, ink = st && st.ink, s = ink && ink.cur, sm = ink && ink.sm;
    if (!s || !sm) return;
    // 指数平滑：滤掉手指/屏幕的高频抖动，又保持跟手
    sm.sx = sm.sx * 0.4 + px * 0.6;
    sm.sy = sm.sy * 0.4 + py * 0.6;
    var dx = sm.sx - sm.lx, dy = sm.sy - sm.ly;
    if (dx * dx + dy * dy < 1.44) return;                 // 移动不足 1.2px 先不记点
    var loc = inkLocate(sm.sx, sm.sy);
    if (!loc || loc.pg !== s.pg) return;                 // 一笔不跨页
    var n = s.pts.length, thinned = false;
    if (n >= 360) {                                      // 点过多时抽稀一半，保持流畅
      var np = [];
      for (var i = 0; i < n; i += 4) np.push(s.pts[i], s.pts[i + 1]);
      np.push(s.pts[n - 2], s.pts[n - 1]);
      s.pts = np;
      thinned = true;
    }
    s.pts.push(loc.u, loc.v);
    sm.lx = sm.sx; sm.ly = sm.sy;
    if (thinned) queueInkRedraw(); else inkLiveExtend(s);
  }
  function inkEndStroke() {
    var st = viewerState; if (!st || !st.ink) return;
    var s = st.ink.cur;
    st.ink.cur = null; st.ink.sm = null;
    if (s) {
      if (s.pts.length < 4) { s.pts.push(s.pts[0] + 0.0009, s.pts[1] + 0.0009); }  // 一个点 → 圆点
      inkQueueSave();
    }
    queueInkRedraw();
  }
  /* 点到线段的距离（橡皮命中检测） */
  function inkNear(pts, toPx, x, y, tol) {
    var n = pts.length / 2, prev = null;
    for (var i = 0; i < n; i++) {
      var p = toPx(pts[i * 2], pts[i * 2 + 1]); if (!p) continue;
      if (prev) {
        var vx = p.x - prev.x, vy = p.y - prev.y, len2 = vx * vx + vy * vy;
        var t = len2 ? Math.max(0, Math.min(1, ((x - prev.x) * vx + (y - prev.y) * vy) / len2)) : 0;
        var ddx = x - (prev.x + vx * t), ddy = y - (prev.y + vy * t);
        if (ddx * ddx + ddy * ddy <= tol * tol) return true;
      } else {
        var dx0 = x - p.x, dy0 = y - p.y;
        if (dx0 * dx0 + dy0 * dy0 <= tol * tol) return true;
      }
      prev = p;
    }
    return false;
  }
  function inkEraseAt(px, py) {
    var st = viewerState; if (!st || !st.strokes || !st.strokes.length) return false;
    var loc = inkLocate(px, py); if (!loc) return false;
    var rc = inkRects();
    for (var i = st.strokes.length - 1; i >= 0; i--) {
      var s = st.strokes[i]; if (!s) continue;
      if (st.kind === 'pdf' ? ((s.pg | 0) !== loc.pg) : ((s.pg | 0) !== -1)) continue;
      var idx = st.kind === 'pdf' ? (s.pg | 0) : 0;
      var r = rc.map[idx]; if (!r || !r.width || !r.height) continue;
      var tol = Math.max(10, (s.m === 'marker' ? s.w * 3.2 : s.w) + 7);
      var rr = r, sx = px, sy = py, tt = tol;
      var hit = inkNear(s.pts, function (u, v) {
        return { x: (rr.left - rc.br.left) + u * rr.width, y: (rr.top - rc.br.top) + v * rr.height };
      }, sx, sy, tt);
      if (hit) {
        st.strokes.splice(i, 1);
        queueInkRedraw(); inkQueueSave();
        return true;
      }
    }
    return false;
  }

  function inkRelCoords(e) {
    var br = inkRect();
    return { x: e.clientX - br.left, y: e.clientY - br.top };
  }
  function onInkDown(e) {
    if (!inkOn()) return;
    if (viewerState && Date.now() - (viewerState.openedAt || 0) < 450) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    var id = e.pointerId;
    try { docInk.setPointerCapture(id); } catch (err) {}
    inkPtrs.map[id] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(inkPtrs.map);
    if (ids.length === 1) {
      inkPtrs.pan = null;
      var p = inkRelCoords(e);
      if (inkPrefs.tool === 'eraser') {
        inkPtrs.erasing = true;
        inkEraseAt(p.x, p.y);
      } else {
        inkPtrs.erasing = false;
        if (docPen && docPen.classList.contains('open')) {
          docPen.classList.remove('open');
          if (dpPot) dpPot.setAttribute('aria-expanded', 'false');
        }
        inkStartStroke(p.x, p.y);
      }
    } else if (ids.length === 2) {
      // 第二根手指落下 → 如果刚才只画了个头就撤掉，改为双指滑动
      var st = viewerState;
      if (st && st.ink && st.ink.cur) {
        var cur = st.ink.cur;
        if (cur.pts.length <= 6) { var k = st.strokes.indexOf(cur); if (k >= 0) st.strokes.splice(k, 1); }
        st.ink.cur = null; st.ink.sm = null;
        queueInkRedraw();
      }
      inkPtrs.erasing = false;
      inkPtrs.pan = {
        mx: (inkPtrs.map[ids[0]].x + inkPtrs.map[ids[1]].x) / 2,
        my: (inkPtrs.map[ids[0]].y + inkPtrs.map[ids[1]].y) / 2
      };
    }
  }
  function onInkMove(e) {
    if (!inkOn()) return;
    var rec = inkPtrs.map[e.pointerId]; if (!rec) return;
    rec.x = e.clientX; rec.y = e.clientY;
    var ids = Object.keys(inkPtrs.map);
    if (ids.length >= 2 && inkPtrs.pan) {
      e.preventDefault();
      var a = inkPtrs.map[ids[0]], b = inkPtrs.map[ids[1]];
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      docBody.scrollLeft -= (mx - inkPtrs.pan.mx);
      docBody.scrollTop -= (my - inkPtrs.pan.my);
      inkPtrs.pan.mx = mx; inkPtrs.pan.my = my;
      return;
    }
    if (ids.length === 1) {
      e.preventDefault();
      var br = inkRect();
      var list = null;
      try { list = e.getCoalescedEvents ? e.getCoalescedEvents() : null; } catch (err) { list = null; }
      if (list && list.length) {
        for (var i = 0; i < list.length; i++) {
          var ce = list[i], cx = ce.clientX - br.left, cy = ce.clientY - br.top;
          if (inkPtrs.erasing) inkEraseAt(cx, cy); else inkExtendStroke(cx, cy);
        }
      } else {
        var px = e.clientX - br.left, py = e.clientY - br.top;
        if (inkPtrs.erasing) inkEraseAt(px, py); else inkExtendStroke(px, py);
      }
    }
  }
  function onInkUp(e) {
    if (!inkPtrs.map[e.pointerId]) return;
    delete inkPtrs.map[e.pointerId];
    try { docInk.releasePointerCapture(e.pointerId); } catch (err) {}
    var ids = Object.keys(inkPtrs.map);
    if (ids.length < 2) inkPtrs.pan = null;
    if (ids.length === 0) {
      if (inkPtrs.erasing) { inkPtrs.erasing = false; inkQueueSave(); }
      else inkEndStroke();
    }
  }

  /* ---------------- 查看器 ---------------- */
  /* 载入占位：旋转动画 + 骨架微光，等文档解析/渲染完成再淡入正文 */
  function dvLoading(title, sub) {
    return '<div class="dv-load" role="status" aria-live="polite">' +
      '<span class="dv-spin" aria-hidden="true"><i></i></span>' +
      '<b>' + esc(title) + '</b>' +
      (sub ? '<span class="dv-load-sub">' + esc(sub) + '</span>' : '') +
      '<span class="dv-skel" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '</div>';
  }
  function dvFresh() {
    if (!docBody) return;
    docBody.classList.remove('dv-fresh');
    void docBody.offsetWidth;
    docBody.classList.add('dv-fresh');
    clearTimeout(dvFresh._t);
    dvFresh._t = setTimeout(function () { if (docBody) docBody.classList.remove('dv-fresh'); }, 1300);
  }

  function openViewer(f) {
    if (!viewer) return;
    closeViewer();
    viewerState = {
      file: f, kind: f.kind, zoom: 1, page: 0, pages: [], pageObjs: {}, token: 0, url: null, base: 1,
      openedAt: Date.now(),
      ink: { on: false, cur: null, sm: null }, strokes: [], hint: '上下滑动翻阅 · 拖动滑条缩放 · 双指捏合缩放'
    };
    docBody.style.fontSize = '';
    docTitle.textContent = f.name;
    var pick = document.getElementById('docPick');
    if (pick) {
      var available = f.builtin && ['zk','mn','zl','gk'].includes(f.folder) && f.kind === 'pdf';
      pick.style.display = available ? 'inline-flex' : 'none';
      if (available) pick.href = 'assessment.html#/papers/' + encodeURIComponent(f.code);
    }
    docBody.innerHTML = '';
    docBody.scrollTop = 0;
    docBody.className = 'dv-body dv-' + f.kind;
    docCounter.textContent = typeLabel(f);
    viewer.classList.add('on');
    viewer.setAttribute('aria-hidden', 'false');
    viewer.classList.remove('dv-pop');
    void viewer.offsetWidth;
    viewer.classList.add('dv-pop');
    docFoot.style.display = '';
    docPrev.disabled = docNext.disabled = true;
    docHint.textContent = viewerState.hint;
    zoomUi(1);
    inkReset(f);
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
    inkFlush();
    inkReset(null);
    docBody.style.transform = ''; docBody.style.transformOrigin = '';
    viewer.classList.remove('has-ink');
    if (viewerState && viewerState.doc) { try { viewerState.doc.destroy(); } catch (e) {} }
    if (viewerState && viewerState.url) { try { URL.revokeObjectURL(viewerState.url); } catch (e) {} }
    if (viewerState && viewerState.blobUrls) { viewerState.blobUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); }
    viewerState = null;
    queueMicrotask(pumpThumbQ);
    viewer.classList.remove('on', 'dv-pop');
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
    docBody.innerHTML = dvLoading('正在载入文本…', f.name);
    var p = f.builtin ? fetchArrayBuffer(f.url).then(function (b) { return new TextDecoder().decode(b); }) : f.blob.text();
    p.then(function (t) {
      if (!viewerState) return;
      var isMd = extOf(f.name) === 'md';
      docBody.innerHTML = '<article class="dv-doc">' + (isMd ? mdLite(t) : t.split(/\n{2,}/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('')) + '</article>';
      dvFresh(); paintInkAll();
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
    dvFresh();
  }
  function applyImgZoom() {
    if (!viewerState || !viewerState.img) return;
    viewerState.img.style.width = Math.min(100 * viewerState.zoom, 500) + '%';
    viewerState.img.style.maxWidth = 'none';
    if (inkOn() || (viewerState.strokes && viewerState.strokes.length)) queueInkRedraw();
  }

  function openOffice(f) {
    docHiddenFoot();
    var token = nextToken(viewerState);
    docCounter.textContent = '载入中…';
    docBody.innerHTML = dvLoading(f.kind === 'pptx' ? '正在解析演示文稿…' : '正在载入文档…', f.name);
    var onProg = function (loaded, total) {
      if (!viewerState || token !== viewerState.token) return;
      if (total > 0) docCounter.textContent = '载入中… ' + Math.min(99, Math.round(loaded / total * 100)) + '%';
      else if (loaded > 0) docCounter.textContent = '载入中… ' + Math.round(loaded / 1024) + ' KB';
      var sub = docBody.querySelector('.dv-load-sub');
      if (sub && total > 0) sub.textContent = f.name + ' · ' + Math.min(99, Math.round(loaded / total * 100)) + '%';
    };
    var p = f.builtin ? fetchArrayBuffer(f.url, onProg) : f.blob.arrayBuffer();
    p.then(function (buf) {
      if (!viewerState || token !== viewerState.token) return null;
      docCounter.textContent = '解析中…';
      return parseDocxOrPptx(f, f.kind, buf);
    }).then(function (html) {
      if (!viewerState || token !== viewerState.token) return;
      docCounter.textContent = f.kind === 'pptx' ? 'PPT' : 'Word';
      docBody.innerHTML = '<article class="dv-doc dv-office">' + (html || '<p>文档里没有可提取的文字。</p>') + '</article>';
      dvFresh(); paintInkAll();
    }).catch(function (e) {
      if (!viewerState || token !== viewerState.token) return;
      docBody.innerHTML = '<div class="dv-note"><b>文档载入失败</b><p>' + esc(String(e && e.message || e)) + '。可能是网络超时，或文档加了密/格式不受支持；可以点右上角「保存」下载后用本机应用打开。</p>' +
        '<button type="button" class="dv-retry">重新载入</button></div>';
      var rb = docBody.querySelector('.dv-retry');
      if (rb) rb.addEventListener('click', function () { if (viewerState && viewerState.file === f) openOffice(f); });
      docCounter.textContent = '载入失败';
    });
  }

  function openPdf(f) {
    docBody.innerHTML = dvLoading('正在载入 PDF…', f.name);
    docCounter.textContent = '载入中…';
    var token = nextToken(viewerState), progDone = false;
    var onProg = function (loaded, total) {
      if (progDone || !viewerState || token !== viewerState.token) return;
      if (total > 0) {
        var pct = Math.min(99, Math.round(loaded / total * 100));
        docCounter.textContent = '载入中… ' + pct + '%';
        var sub = docBody.querySelector('.dv-load-sub');
        if (sub) sub.textContent = f.name + ' · ' + pct + '%';
      } else if (loaded > 0) {
        docCounter.textContent = '载入中… ' + Math.round(loaded / 1024) + ' KB';
      }
    };
    openPdfDoc(f, onProg).then(function (doc) {
      if (!viewerState || token !== viewerState.token) { try { doc.destroy(); } catch (e) {} return null; }
      progDone = true;
      viewerState.doc = doc;
      viewerState.pages = [];
      for (var i = 1; i <= doc.numPages; i++) viewerState.pages.push(i);
      viewerState.cur = 0;
      viewerState.pageObjs = {};
      viewerState.hint = '上下滑动翻页 · 拖动滑条缩放 · 点百分比回 100%';
      docHint.textContent = inkOn() ? '单指书写 · 双指滑动 · 再点图标退出并保存' : viewerState.hint;
      docCounter.textContent = '1 / ' + doc.numPages;
      return buildPdfPages(token, 0);
    }).catch(function (e) {
      progDone = true;
      if (!viewerState || token !== viewerState.token) return;
      docBody.innerHTML = '<div class="dv-note"><b>PDF 载入失败</b><p>' + esc(String(e && e.message || e)) + '。请检查网络后重试；也可以点右上角「保存」下载原文件。</p>' +
        '<button type="button" class="dv-retry">重新载入</button></div>';
      var rb = docBody.querySelector('.dv-retry');
      if (rb) rb.addEventListener('click', function () { if (viewerState && viewerState.file === f) openPdf(f); });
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
  function docZoomPct() { return ''; }
  function docCounterSet(cur, total) {
    docCounter.textContent = (cur + 1) + ' / ' + total;
  }
  function docCounterType(kind) {
    var base = kind === 'image' ? '图片' : kind === 'text' ? '文本' : kind === 'pptx' ? 'PPT' : kind === 'docx' ? 'Word' : (TYPE_LABEL[kind] || 'FILE');
    docCounter.textContent = base;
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
      docCounterSet(keep, st.pages.length);
    }
  }
  /* 高清渲染策略（v15）：
     每页 = 「底座」缩略画布（占位 / 缩放拉伸时的瞬态）+ 「高清层」：
       · 整页满分辨率（DPR≤2）所需像素 ≤ PDF_FULL_MAX 时，整页直接按满 DPR 画进底座（整页清晰）；
       · 倍率很大、整页满分辨率代价太高时，只把页面上「当前可见的一块（外扩 PDF_MARGIN）」按满 DPR
         画进独立的 .dv-detail 小画布盖在底座上，滚到哪块高清就补到哪块。
     任何倍率下屏幕上看得见的区域都是满清晰度；屏幕外的页只留缩略底座，内存有上限。 */
  var PDF_THUMB_AREA = 1.5e6;
  var PDF_FULL_MAX = 1.35e7;
  var PDF_MARGIN = 150;
  function pdfDpr() { return Math.min(window.devicePixelRatio || 1, 2); }
  function pdfFullOk(w, h) { var d = pdfDpr(); return w * h * d * d <= PDF_FULL_MAX; }
  function pdfFullKey(z) { return 'F|' + Math.round(z * 100) + '|' + pdfDpr(); }
  function pdfDrawBase(pg, baseScale, cssW, cssH, full) {
    var dpr = pdfDpr();
    var s = full ? dpr : Math.min(dpr, Math.sqrt(PDF_THUMB_AREA / Math.max(1, cssW * cssH)));
    s = Math.max(0.25, s);
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(cssW * s));
    cv.height = Math.max(1, Math.round(cssH * s));
    cv.className = 'dv-base';
    var vp = pg.getViewport({ scale: baseScale * s });
    return { cv: cv, task: pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }) };
  }
  function pdfDrawDetail(pg, baseScale, rect, dpr) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(rect.w * dpr));
    cv.height = Math.max(1, Math.round(rect.h * dpr));
    cv.className = 'dv-detail';
    cv.style.left = rect.x + 'px'; cv.style.top = rect.y + 'px';
    cv.style.width = rect.w + 'px'; cv.style.height = rect.h + 'px';
    var vp = pg.getViewport({ scale: baseScale * dpr, offsetX: -rect.x * dpr, offsetY: -rect.y * dpr });
    return { cv: cv, task: pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }) };
  }
  function inkAfterPdf() {
    if (viewerState && (inkOn() || (viewerState.strokes && viewerState.strokes.length))) queueInkRedraw();
  }
  /* 按倍率 z 重排每页盒子尺寸：只改 CSS 宽高（底座画布自动拉伸，即时反馈），
     清掉旧倍率的高清层并登记 _z，随后由 pdfHiRefresh() 给可见区补满清晰度。 */
  function pdfLayoutAt(z) {
    var st = viewerState; if (!st) return;
    var avail = st.avail || pdfAvail();
    var holders = docBody.querySelectorAll('.dv-page-wrap');
    for (var i = 0; i < holders.length; i++) {
      var holder = holders[i], pg = holder._pg; if (!pg) continue;
      var vp1 = pg.getViewport({ scale: 1 });
      var base = (avail / vp1.width) * z;
      var vp = pg.getViewport({ scale: base });
      var w = Math.round(vp.width), h = Math.round(vp.height);
      holder._z = z; holder._base = base; holder._w = w; holder._h = h; holder._drect = null;
      var pageEl = holder.querySelector('.dv-page'); if (!pageEl) continue;
      pageEl.style.width = w + 'px'; pageEl.style.height = h + 'px';
      var det = pageEl.querySelector('.dv-detail'); if (det) det.remove();
      holder._hi = '';
      holder.dataset.z = String(z);
    }
  }
  /* 先把所有页离屏渲染进 DocumentFragment，全部画完再一次性换进 docBody：
     渲染过程中旧内容或「正在载入」占位一直在，不会出现一页页空白或跳动。 */
  function buildPdfPages(token, keep) {
    var st = viewerState;
    var total = st.pages.length;
    keep = Math.max(0, Math.min(total - 1, keep || 0));
    st.cur = keep;
    docPrev.disabled = total < 2; docNext.disabled = total < 2;
    docCounterSet(keep, total);
    var avail = pdfAvail();
    st.avail = avail;
    st.perPage = [];
    if (!st.pageObjs) st.pageObjs = {};
    var fresh = !!docBody.querySelector('.dv-load');
    var frag = document.createDocumentFragment();
    function one(idx) {
      if (!viewerState || token !== viewerState.token) return Promise.resolve(false);
      if (idx >= total) return Promise.resolve(true);
      return st.doc.getPage(idx + 1).then(function (page) {
        if (!viewerState || token !== viewerState.token) return false;
        st.pageObjs[idx + 1] = page;
        var vp1 = page.getViewport({ scale: 1 });
        var base = (avail / vp1.width) * st.zoom;
        var vp = page.getViewport({ scale: base });
        var cssW = Math.round(vp.width), cssH = Math.round(vp.height);
        var full = idx === keep && pdfFullOk(cssW, cssH);   // 首屏只有当前页直接满分辨率，其余先底座
        var d = pdfDrawBase(page, base, cssW, cssH, full);
        var holder = document.createElement('div'); holder.className = 'dv-page-wrap';
        holder.style.setProperty('--i', String(Math.min(idx, 6)));
        holder._pg = page; holder._base = base; holder._w = cssW; holder._h = cssH; holder._z = st.zoom;
        holder._full = full; holder._hi = full ? pdfFullKey(st.zoom) : ''; holder._drect = null;
        holder.dataset.z = String(st.zoom);
        var pageEl = document.createElement('div');
        pageEl.className = 'dv-page';
        pageEl.setAttribute('data-page', String(idx + 1));
        pageEl.style.width = cssW + 'px'; pageEl.style.height = cssH + 'px';
        pageEl.appendChild(d.cv);
        holder.appendChild(pageEl);
        return d.task.promise.then(function () {
          frag.appendChild(holder);
          return one(idx + 1);
        });
      });
    }
    return one(0).then(function (ok) {
      if (!ok || !viewerState || token !== viewerState.token) return;
      docBody.innerHTML = '';
      docBody.appendChild(frag);
      docBody.scrollTop = 0;
      if (fresh) dvFresh();
      paintInkAll();
      pdfHiRefresh();
    });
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
    docCounterSet(i, st.pages.length);
  }

  /* 放大上限：PDF / 图片 / Word / 文本都可以放到 500%，小字题也能看清 */
  var DOC_ZOOM_MIN = 0.45, DOC_ZOOM_MAX = 5;
  var zoomT = 0;
  function zoomPosToZ(p) {
    p = Math.max(0, Math.min(100, +p || 0));
    return DOC_ZOOM_MIN * Math.pow(DOC_ZOOM_MAX / DOC_ZOOM_MIN, p / 100);
  }
  function zoomZToPos(z) {
    z = Math.max(DOC_ZOOM_MIN, Math.min(DOC_ZOOM_MAX, z || 1));
    return Math.round(100 * Math.log(z / DOC_ZOOM_MIN) / Math.log(DOC_ZOOM_MAX / DOC_ZOOM_MIN));
  }
  function zoomUi(z) {
    if (docZoomRange && document.activeElement !== docZoomRange) docZoomRange.value = zoomZToPos(z);
    if (docZoomLabel) docZoomLabel.textContent = Math.round(z * 100) + '%';
  }
  /* 缩放后把视口中心（或双指中点）下的同一点留在原处：anchor = {x, y, fx, fy} */
  function applyZoomAnchor(anchor) {
    var st = viewerState; if (!st || !anchor) return;
    var sw = docBody.scrollWidth, sh = docBody.scrollHeight;
    var maxL = Math.max(0, sw - docBody.clientWidth), maxT = Math.max(0, sh - docBody.clientHeight);
    docBody.scrollLeft = Math.max(0, Math.min(maxL, anchor.fx * sw - anchor.x));
    docBody.scrollTop = Math.max(0, Math.min(maxT, anchor.fy * sh - anchor.y));
  }
  function setZoom(z, immediate) {
    var st = viewerState; if (!st) return;
    z = Math.max(DOC_ZOOM_MIN, Math.min(DOC_ZOOM_MAX, Math.round(z * 100) / 100));
    if (Math.abs(z - st.zoom) < 0.004) { zoomUi(st.zoom); st._anchor = null; return; }
    st.zoom = z;
    zoomUi(z);
    if (st.kind === 'pdf' && st.doc) {
      clearTimeout(zoomT); zoomT = 0;
      if (immediate) { renderPdfZoom(); return; }
      zoomT = setTimeout(function () { if (viewerState && viewerState.kind === 'pdf') renderPdfZoom(); }, 50);
    } else if (st.kind === 'image') {
      applyImgZoom();
      docCounterType('image');
      paintInkAll();
      applyZoomAnchor(st._anchor); st._anchor = null;
    } else if (st.kind === 'docx' || st.kind === 'pptx' || st.kind === 'text') {
      // Word / PPT / 文本：子元素字号与表格宽度都是固定 px，改父级字号无效；
      // 这里对整张纸用 CSS zoom 等比缩放，正文、标题、图片、表格一起变大变小，墨迹坐标也随纸张缩放。
      docBody.style.fontSize = '';
      var art = docBody.querySelector('.dv-doc');
      if (art) {
        art.style.zoom = String(z);
        art.style.maxWidth = '';
      }
      docCounterType(st.kind);
      paintInkAll();
      applyZoomAnchor(st._anchor); st._anchor = null;
    }
  }
  function zoomBy(factor) { if (viewerState) setZoom(viewerState.zoom * factor); }

  /* 缩放（PDF）：拖动滑条/双指松手时先按新倍率拉伸页面（即时反馈、保持中心点不动），
     稍后 commitPdfZoom 提交倍率并给可见区补满清晰度。 */
  function renderPdfZoom() {
    var st = viewerState;
    if (!st || st.kind !== 'pdf' || !st.doc || !st.pages || !st.pages.length) return;
    var holders = docBody.querySelectorAll('.dv-page-wrap');
    if (holders.length !== st.pages.length) { buildPdfPages(nextToken(st), st.cur || 0); return; }
    var anchor = st._anchor; st._anchor = null;
    var oldSW = Math.max(1, docBody.scrollWidth), oldSH = Math.max(1, docBody.scrollHeight);
    var ax = anchor && anchor.x != null ? anchor.x : docBody.clientWidth / 2;
    var ay = anchor && anchor.y != null ? anchor.y : docBody.clientHeight / 2;
    var fx = anchor && anchor.fx != null ? anchor.fx : (docBody.scrollLeft + ax) / oldSW;
    var fy = anchor && anchor.fy != null ? anchor.fy : (docBody.scrollTop + ay) / oldSH;
    pdfLayoutAt(st.zoom);
    var sw = docBody.scrollWidth, sh = docBody.scrollHeight;
    var maxL = Math.max(0, sw - docBody.clientWidth), maxT = Math.max(0, sh - docBody.clientHeight);
    docBody.scrollLeft = Math.max(0, Math.min(maxL, fx * sw - ax));
    docBody.scrollTop = Math.max(0, Math.min(maxT, fy * sh - ay));
    paintInkAll();
    pdfHiRefresh();
  }
  function pdfPreviewZoom(z) {
    var st = viewerState; if (!st || st.kind !== 'pdf' || !st.doc) return;
    var holders = docBody.querySelectorAll('.dv-page-wrap');
    if (!holders.length || holders.length !== (st.pages || []).length) return;
    var oldSW = Math.max(1, docBody.scrollWidth), oldSH = Math.max(1, docBody.scrollHeight);
    var fx = (docBody.scrollLeft + docBody.clientWidth / 2) / oldSW;
    var fy = (docBody.scrollTop + docBody.clientHeight / 2) / oldSH;
    pdfLayoutAt(z);
    var sw = docBody.scrollWidth, sh = docBody.scrollHeight;
    var maxL = Math.max(0, sw - docBody.clientWidth), maxT = Math.max(0, sh - docBody.clientHeight);
    docBody.scrollLeft = Math.max(0, Math.min(maxL, fx * sw - docBody.clientWidth / 2));
    docBody.scrollTop = Math.max(0, Math.min(maxT, fy * sh - docBody.clientHeight / 2));
  }
  function sliderZoom(z, commit) {
    var st = viewerState; if (!st) return;
    z = Math.max(DOC_ZOOM_MIN, Math.min(DOC_ZOOM_MAX, Math.round(z * 100) / 100));
    if (st.kind === 'pdf' && st.doc && st.pages && st.pages.length) {
      if (docZoomLabel) docZoomLabel.textContent = Math.round(z * 100) + '%';
      if (Math.abs(z - st.zoom) < 0.004) { clearTimeout(zoomT); st._pendZoom = null; zoomUi(st.zoom); return; }
      st._pendZoom = z;
      pdfPreviewZoom(z);
      clearTimeout(zoomT);
      zoomT = setTimeout(commitPdfZoom, commit ? 0 : 130);
      return;
    }
    setZoom(z, commit);
  }
  function commitPdfZoom() {
    var st = viewerState; if (!st || st.kind !== 'pdf' || st._pendZoom == null) return;
    var z = st._pendZoom; st._pendZoom = null;
    z = Math.max(DOC_ZOOM_MIN, Math.min(DOC_ZOOM_MAX, Math.round(z * 100) / 100));
    st.zoom = z; st._anchor = null;
    zoomUi(z);
    var holders = docBody.querySelectorAll('.dv-page-wrap');
    if (holders.length !== (st.pages || []).length) { buildPdfPages(nextToken(st), st.cur || 0); return; }
    paintInkAll();
    pdfHiRefresh();
  }
  /* 让「屏幕上看得见的页」保持满清晰度：
       整页能满 DPR 渲染的 → 底座重绘成满分辨率整页；
       否则只画可见区域外扩 PDF_MARGIN 的高清层；
       已滚出屏幕的整页高清降回缩略底座，释放内存。
     逐页串行执行（离当前页近的优先），同一时刻只跑一条链。 */
  function pdfHiRefresh() {
    var st = viewerState;
    if (!st || st.kind !== 'pdf' || !st.doc || !st.pages || !st.pages.length) return;
    if (st._pendZoom != null) return;   /* 滑条还在拖：等提交 */
    if (st._hiBusy) { st._hiAgain = true; return; }
    var z = st.zoom, dpr = pdfDpr();
    var holders = Array.prototype.slice.call(docBody.querySelectorAll('.dv-page-wrap'));
    if (holders.length !== st.pages.length) return;
    var br = docBody.getBoundingClientRect();
    var vx0 = br.left, vy0 = br.top, vx1 = br.left + docBody.clientWidth, vy1 = br.top + docBody.clientHeight;
    var jobs = [], fullKey = pdfFullKey(z), dkeyPre = 'D|' + Math.round(z * 100) + '|' + dpr + '|';
    holders.forEach(function (holder, i) {
      var pg = holder._pg; if (!pg || !holder._z) return;
      if (Math.abs(holder._z - z) > 0.02) return;   /* 缩放布局还没跟上，等下一次 */
      var pr = holder.getBoundingClientRect();
      var ox0 = Math.max(vx0, pr.left), oy0 = Math.max(vy0, pr.top);
      var ox1 = Math.min(vx1, pr.right), oy1 = Math.min(vy1, pr.bottom);
      var visW = ox1 - ox0, visH = oy1 - oy0;
      var w = holder._w, h = holder._h, base = holder._base;
      var dist = Math.abs(i - (st.cur || 0));
      if (visW <= 2 || visH <= 2) {
        if (holder._full) jobs.push({ kind: 'thumb', holder: holder, w: w, h: h, base: base, dist: 900 + dist });
        return;
      }
      if (pdfFullOk(w, h)) {
        if (holder._hi !== fullKey) jobs.push({ kind: 'full', holder: holder, key: fullKey, w: w, h: h, base: base, dist: dist });
      } else {
        var M = PDF_MARGIN;
        var lx = Math.max(0, Math.floor((ox0 - pr.left) - M));
        var ly = Math.max(0, Math.floor((oy0 - pr.top) - M));
        var lw = Math.max(1, Math.min(w - lx, Math.ceil((ox1 - pr.left) + M) - lx));
        var lh = Math.max(1, Math.min(h - ly, Math.ceil((oy1 - pr.top) + M) - ly));
        if (holder._hi && holder._hi.indexOf(dkeyPre) === 0 && holder._drect) {
          var r = holder._drect;
          if (r.x <= (ox0 - pr.left) + 1 && r.y <= (oy0 - pr.top) + 1 &&
              r.x + r.w >= (ox1 - pr.left) - 1 && r.y + r.h >= (oy1 - pr.top) - 1) return;
        }
        jobs.push({ kind: 'detail', holder: holder, key: dkeyPre + lx + ',' + ly + ',' + lw + ',' + lh,
                    rect: { x: lx, y: ly, w: lw, h: lh }, base: base, w: w, h: h, dist: dist });
      }
    });
    if (!jobs.length) return;
    jobs.sort(function (a, b) { return a.dist - b.dist; });
    st._hiBusy = true;
    var token = (st.hiToken = (st.hiToken || 0) + 1);
    var chain = Promise.resolve();
    jobs.forEach(function (job) {
      chain = chain.then(function () {
        if (!viewerState || token !== viewerState.hiToken || viewerState.kind !== 'pdf') return;
        var holder = job.holder;
        if (!holder.parentNode) return;
        if (Math.abs(holder._z - z) > 0.02) return;   /* 期间又缩放了 */
        if (job.kind === 'full') {
          var db = pdfDrawBase(holder._pg, job.base, job.w, job.h, true);
          return db.task.promise.then(function () {
            if (!viewerState || token !== viewerState.hiToken || Math.abs(holder._z - z) > 0.02) return;
            var pageEl = holder.querySelector('.dv-page'); if (!pageEl) return;
            var old = pageEl.querySelector('.dv-base');
            if (old) pageEl.replaceChild(db.cv, old); else pageEl.insertBefore(db.cv, pageEl.firstChild);
            var det = pageEl.querySelector('.dv-detail'); if (det) det.remove();
            holder._full = true; holder._hi = job.key; holder._drect = null;
            inkAfterPdf();
          }).catch(function () {});
        }
        if (job.kind === 'thumb') {
          var dbt = pdfDrawBase(holder._pg, job.base, job.w, job.h, false);
          return dbt.task.promise.then(function () {
            if (!viewerState || token !== viewerState.hiToken || Math.abs(holder._z - z) > 0.02) return;
            var pageEl = holder.querySelector('.dv-page'); if (!pageEl) return;
            var old = pageEl.querySelector('.dv-base');
            if (old) pageEl.replaceChild(dbt.cv, old); else pageEl.insertBefore(dbt.cv, pageEl.firstChild);
            var det = pageEl.querySelector('.dv-detail'); if (det) det.remove();
            holder._full = false; holder._hi = ''; holder._drect = null;
          }).catch(function () {});
        }
        var dd = pdfDrawDetail(holder._pg, job.base, job.rect, dpr);
        return dd.task.promise.then(function () {
          if (!viewerState || token !== viewerState.hiToken || Math.abs(holder._z - z) > 0.02) return;
          var pageEl = holder.querySelector('.dv-page'); if (!pageEl) return;
          var oldDet = pageEl.querySelector('.dv-detail');
          if (oldDet) pageEl.replaceChild(dd.cv, oldDet); else pageEl.appendChild(dd.cv);
          holder._full = false; holder._hi = job.key; holder._drect = job.rect;
        }).catch(function () {});
      });
    });
    chain.then(function () {
      st._hiBusy = false;
      if (!viewerState || token !== viewerState.hiToken) return;
      if (st._hiAgain) { st._hiAgain = false; pdfHiRefresh(); }
    });
  }

  /* 容器宽度变了（旋转屏幕 / 切换全屏 / 电脑上拖窗口）→ 按新宽度重新适宽渲染，保持当前页与放大比例 */
  var refitT = 0;
  function refitPdf() {
    var st = viewerState;
    if (!st || st.kind !== 'pdf' || !st.doc || !viewer || !viewer.classList.contains('on')) return;
    if (!st.pages || !st.pages.length) return;
    var avail = pdfAvail();
    if (st.avail && Math.abs(avail - st.avail) < 6) return;
    var keep = st.cur || 0, token = nextToken(st);
    var cx = (docBody.scrollLeft + docBody.clientWidth / 2) / Math.max(1, docBody.scrollWidth);
    buildPdfPages(token, keep).then(function () {
      if (!viewerState || token !== viewerState.token) return;
      restorePdfPos(keep, cx);
    });
  }
  function queueRefit() {
    clearTimeout(refitT);
    inkLayoutCanvas();
    refitT = setTimeout(function () {
      refitPdf();
      paintInkAll();
    }, 160);
  }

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
      p = p.then(function () { rec.code = nextCode(folder); return idbPut(rec); }).then(function () {
        uploads.push(rec);
      });
    });
    p.then(function () {
      view.folder = folder;
      render();
    });
  }

  /* ---------------- 初始化 ---------------- */
  /* ---------------- 白板：课堂板书 / 知识拓展 ----------------
     点「白板」弹出一张浮窗白纸，可书写、缩放、拖动、多页编辑；工具收进笔筒，内容自动存本地。 */
  var WB_KEY = 'whiteboard';
  var wbEl, wbCard, wbBody, wbSheet, wbCanvas, wbCounter, wbPen, wbPot, wbPrev, wbNext, wbAdd, wbDel, wbUndo, wbClear;
  var wbZoomOut, wbZoomIn, wbZoomReset, wbHint, wbFull;
  var WB_S_MIN = 0.6, WB_S_MAX = 4.5;
  var wb = {
    open: false, loaded: false, pages: [[]], cur: 0,
    prefs: { tool: 'pen', color: '#1f2937', size: 3 },
    view: { s: 1, tx: 0, ty: 0, _user: false },
    _w: 0, _h: 0, _dpr: 1, _k: 0,
    cur_stroke: null, sm: null, ptrId: null, ptrs: {}, gesture: null, pan: null, pinch: null,
    raf: 0, saveT: 0, settleT: 0, dirty: false,
    _liveStroke: null, _drawnPts: 0
  };
  var WB_WIDTH = { 2: 0.0026, 3: 0.0038, 4.6: 0.0062 };

  function wbPage() { if (!wb.pages[wb.cur]) wb.pages[wb.cur] = []; return wb.pages[wb.cur]; }
  function wbPath(ctx, pts, w, h) {
    var n = pts.length / 2;
    if (n < 1) return false;
    var x0 = pts[0] * w, y0 = pts[1] * h;
    ctx.beginPath(); ctx.moveTo(x0, y0);
    if (n === 1) { ctx.lineTo(x0 + 0.01, y0 + 0.01); return true; }
    if (n === 2) { ctx.lineTo(pts[2] * w, pts[3] * h); return true; }
    for (var i = 1; i < n - 1; i++) {
      var x = pts[i * 2] * w, y = pts[i * 2 + 1] * h;
      var nx = pts[(i + 1) * 2] * w, ny = pts[(i + 1) * 2 + 1] * h;
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(pts[n * 2 - 2] * w, pts[n * 2 - 1] * h);
    return true;
  }
  /* 画布像素密度随缩放提高，放大后笔迹依然清晰；同时限制总像素量，避免高倍率画布过大拖慢书写 */
  function wbK() {
    var w = Math.max(1, wb._w), h = Math.max(1, wb._h);
    var dpr = wb._dpr || Math.min(window.devicePixelRatio || 1, 2);
    var k = dpr * Math.min(2, Math.max(1, wb.view.s));
    var maxK = Math.sqrt(6.5e6 / (w * h));
    if (k > maxK) k = Math.max(1, maxK);
    return Math.max(0.5, Math.round(k * 100) / 100);
  }
  function wbCtx() {
    var w = Math.max(1, wb._w), h = Math.max(1, wb._h);
    var k = wbK();
    if (wb._k !== k) {
      wb._k = k;
      wbCanvas.width = Math.round(w * k); wbCanvas.height = Math.round(h * k);
    }
    var ctx = wbCanvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    return ctx;
  }
  function wbStroke(ctx, s, w, h) {
    if (!s || !s.pts || s.pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.c || '#1f2937';
    ctx.lineWidth = Math.max(1, (s.w || 0.0038) * w * (s.m === 'marker' ? 3.4 : 1));
    ctx.globalAlpha = s.m === 'marker' ? 0.3 : 1;
    if (wbPath(ctx, s.pts, w, h)) ctx.stroke();
    if (s.pts.length === 2) {
      ctx.beginPath(); ctx.arc(s.pts[0] * w, s.pts[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = s.c || '#1f2937'; ctx.fill();
    }
    ctx.restore();
  }
  function wbPaint() {
    var cv = wbCanvas; if (!cv || !wb._w || !wb._h) return;
    var ctx = wbCtx(), w = wb._w, h = wb._h;
    ctx.clearRect(0, 0, w, h);
    var list = wbPage();
    for (var i = 0; i < list.length; i++) wbStroke(ctx, list[i], w, h);
    if (wb.cur_stroke) wbStroke(ctx, wb.cur_stroke, w, h);
    wb._liveStroke = wb.cur_stroke || null;
    wb._drawnPts = wb.cur_stroke ? wb.cur_stroke.pts.length / 2 : 0;
  }
  /* 书写时只补画新增的一小段（不再整页重绘），与手指同步 */
  /* 增量直绘：每段线都画到当前手指的真实位置（不再画到中点/做平滑预测），落笔即出墨、笔尖紧跟手指；抬笔后再由 wbPaint 统一圆滑重绘 */
  function wbLivePaint() {
    var s = wb.cur_stroke, cv = wbCanvas;
    if (!s || !cv || !wb._w) return;
    var n = s.pts.length / 2, w = wb._w, h = wb._h;
    if (wb._liveStroke !== s || wb._drawnPts > n || wb._drawnPts < 1 || wbK() !== wb._k) { wbPaint(); return; }
    var ctx = cv.getContext('2d'), pts = s.pts, mk = s.m === 'marker';
    ctx.save();
    ctx.setTransform(wb._k, 0, 0, wb._k, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.c || '#1f2937';
    ctx.lineWidth = Math.max(1, (s.w || 0.0038) * w * (mk ? 3.4 : 1));
    ctx.globalAlpha = mk ? 0.3 : 1;
    if (n <= 1) {
      /* 刚落笔：先点一个圆点，不等第一段移动 */
      ctx.beginPath(); ctx.arc(pts[0] * w, pts[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = s.c || '#1f2937'; ctx.fill();
      wb._drawnPts = 1; ctx.restore(); return;
    }
    for (var i = Math.max(1, wb._drawnPts); i < n; i++) {
      var px = pts[(i - 1) * 2] * w, py = pts[(i - 1) * 2 + 1] * h;
      var x = pts[i * 2] * w, y = pts[i * 2 + 1] * h;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.restore();
    wb._drawnPts = n;
  }
  function wbQueuePaint() {
    if (wb.raf) return;
    wb.raf = requestAnimationFrame(function () { wb.raf = 0; wbPaint(); });
  }
  /* 双指缩放/拖动结束后稍作停顿再把画布按新倍率重绘（手势过程中只做变换，不重绘） */
  function wbQueueSettlePaint() {
    clearTimeout(wb.settleT);
    wb.settleT = setTimeout(function () {
      if (wb.open && wb.gesture !== 'pinch' && wb.gesture !== 'draw') wbPaint();
    }, 150);
  }
  function wbApplyView() {
    if (!wbSheet) return;
    var v = wb.view;
    wbSheet.style.transform = 'translate(' + v.tx.toFixed(1) + 'px,' + v.ty.toFixed(1) + 'px) scale(' + v.s.toFixed(4) + ')';
    if (wbZoomReset) wbZoomReset.textContent = Math.round(v.s * 100) + '%';
  }
  function wbClampView() {
    if (!wbBody) return;
    var v = wb.view, br = wbBody.getBoundingClientRect(), w = wb._w, h = wb._h, pad = 26;
    if (!br.width || !br.height || !w || !h) return;
    var sw = w * v.s, sh = h * v.s;
    if (sw <= br.width - pad * 2) v.tx = Math.max(pad, Math.min(br.width - sw - pad, v.tx));
    else v.tx = Math.max(br.width - sw - pad, Math.min(pad, v.tx));
    if (sh <= br.height - pad * 2) v.ty = Math.max(pad, Math.min(br.height - sh - pad, v.ty));
    else v.ty = Math.max(br.height - sh - pad, Math.min(pad, v.ty));
  }
  function wbLayout() {
    if (!wbBody || !wbSheet || !wbCanvas || !wb.open) return;
    var br = wbBody.getBoundingClientRect();
    if (!br.width || !br.height) return;
    var availW = Math.max(160, br.width - 28), availH = Math.max(130, br.height - 28);
    var ratio = 1.42;
    var w = Math.min(availW, availH * ratio), h = w / ratio;
    if (h > availH) { h = availH; w = h * ratio; }
    var changed = Math.round(w) !== wb._w || Math.round(h) !== wb._h;
    wb._w = Math.round(w); wb._h = Math.round(h);
    wb._dpr = Math.min(window.devicePixelRatio || 1, 2);
    wbSheet.style.width = wb._w + 'px'; wbSheet.style.height = wb._h + 'px';
    var v = wb.view;
    if (!v._user) {
      v.s = 1;
      v.tx = Math.round((br.width - wb._w) / 2);
      v.ty = Math.round((br.height - wb._h) / 2);
    } else if (changed) {
      v.tx = Math.round((br.width - wb._w * v.s) / 2);
      v.ty = Math.round((br.height - wb._h * v.s) / 2);
    }
    wbClampView(); wbApplyView(); wbPaint();
    potClamp(wbPen, wbCard, 170);
    if (wbHint) wbHint.classList.toggle('hide', !!(wb.pages[wb.cur] && wb.pages[wb.cur].length));
  }
  function wbZoomAt(ns, cx, cy) {
    if (!wbBody) return;
    var v = wb.view;
    ns = Math.max(WB_S_MIN, Math.min(WB_S_MAX, ns));
    if (Math.abs(ns - v.s) < 0.002) return;
    var k = ns / v.s;
    v.tx = cx - (cx - v.tx) * k;
    v.ty = cy - (cy - v.ty) * k;
    v.s = ns; v._user = true;
    wbClampView(); wbApplyView(); wbPaint();
    if (wbHint && ns !== 1) wbHint.classList.add('hide');
  }
  function wbZoomBy(f) {
    if (!wbBody) return;
    var br = wbBody.getBoundingClientRect();
    wbZoomAt(wb.view.s * f, br.width / 2, br.height / 2);
  }
  function wbResetView() {
    if (!wbBody) return;
    var br = wbBody.getBoundingClientRect();
    wb.view.s = 1; wb.view._user = false;
    wb.view.tx = Math.round((br.width - wb._w) / 2);
    wb.view.ty = Math.round((br.height - wb._h) / 2);
    wbClampView(); wbApplyView(); wbPaint();
  }
  function wbHideHint() { if (wbHint) wbHint.classList.add('hide'); }
  function wbSave() {
    wb.dirty = false;
    var pages = wb.pages.map(function (p) { return Array.isArray(p) ? p.slice() : []; });
    notePut(WB_KEY, pages).catch(function () {});
  }
  function wbQueueSave() {
    wb.dirty = true;
    clearTimeout(wb.saveT);
    wb.saveT = setTimeout(wbSave, 400);
  }
  function wbFlush() {
    if (wb.saveT) { clearTimeout(wb.saveT); wb.saveT = 0; }
    if (wb.dirty) wbSave();
  }
  function wbPaintUI() {
    if (!wbEl) return;
    Array.prototype.forEach.call(wbEl.querySelectorAll('.dp-tool[data-tool]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tool') === wb.prefs.tool);
    });
    Array.prototype.forEach.call(wbEl.querySelectorAll('.dp-dot'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-color') === wb.prefs.color);
    });
    Array.prototype.forEach.call(wbEl.querySelectorAll('.dp-size'), function (b) {
      b.classList.toggle('on', +b.getAttribute('data-size') === +wb.prefs.size);
    });
    if (wbCounter) wbCounter.textContent = (wb.cur + 1) + ' / ' + wb.pages.length;
    if (wbPrev) wbPrev.disabled = wb.cur <= 0;
    if (wbNext) wbNext.disabled = wb.cur >= wb.pages.length - 1;
    if (wbBody) wbBody.setAttribute('data-tool', wb.prefs.tool || 'pen');
    if (wbZoomReset) wbZoomReset.textContent = Math.round(wb.view.s * 100) + '%';
    if (wbHint) wbHint.classList.toggle('hide', !!(wb.pages[wb.cur] && wb.pages[wb.cur].length));
  }
  function wbRel(e) {
    var r = wbSheet.getBoundingClientRect();
    return { x: e.clientX, y: e.clientY, u: Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))), v: Math.max(0, Math.min(1, (e.clientY - r.top) / (r.height || 1))) };
  }
  function wbEraseAt(u, v) {
    var list = wbPage(), R = 0.03;
    var before = list.length;
    for (var i = list.length - 1; i >= 0; i--) {
      var s = list[i], pts = s.pts, hit = false;
      for (var j = 0; j + 1 < pts.length; j += 2) {
        var x = pts[j], y = pts[j + 1];
        if (Math.abs(x - u) < R && Math.abs(y - v) < R && (x - u) * (x - u) + (y - v) * (y - v) < R * R) { hit = true; break; }
      }
      if (hit) list.splice(i, 1);
    }
    if (list.length !== before) { wbQueuePaint(); wbQueueSave(); wbPaintUI(); }
  }
  function wbDown(e) {
    if (!wb.open) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { wbBody.setPointerCapture(e.pointerId); } catch (err) {}
    wb.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (wbPen && wbPen.classList.contains('open')) { wbPen.classList.remove('open'); if (wbPot) wbPot.setAttribute('aria-expanded', 'false'); }
    var ids = Object.keys(wb.ptrs);
    if (ids.length >= 2) {
      if (wb.cur_stroke) { wb.cur_stroke = null; wb.sm = null; wbPaint(); }
      wb.ptrId = null; wb.gesture = 'pinch';
      var pa = wb.ptrs[ids[0]], pb = wb.ptrs[ids[1]], b0 = wbBody.getBoundingClientRect();
      wb.pinch = {
        d0: Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y)),
        mx: (pa.x + pb.x) / 2 - b0.left, my: (pa.y + pb.y) / 2 - b0.top,
        s0: wb.view.s, tx0: wb.view.tx, ty0: wb.view.ty
      };
      return;
    }
    if (wb.prefs.tool === 'hand') {
      wb.ptrId = e.pointerId; wb.gesture = 'pan';
      wb.pan = { x: e.clientX, y: e.clientY, tx0: wb.view.tx, ty0: wb.view.ty, id: e.pointerId };
      return;
    }
    wb.ptrId = e.pointerId; wb.gesture = 'draw';
    var p = wbRel(e);
    if (wb.prefs.tool === 'eraser') {
      wb.cur_stroke = null; wb.sm = { erasing: true };
      wbEraseAt(p.u, p.v);
      return;
    }
    wb.cur_stroke = {
      c: wb.prefs.color || '#1f2937',
      w: WB_WIDTH[wb.prefs.size] || WB_WIDTH[3],
      m: wb.prefs.tool === 'marker' ? 'marker' : 'pen',
      pts: [p.u, p.v]
    };
    wb.sm = { sx: p.x, sy: p.y, lx: p.x, ly: p.y };
    /* 落笔瞬间不整页重绘（大画布会推迟笔迹出现）；画布上已有内容保持，新笔画接入增量绘制 */
    wb._liveStroke = wb.cur_stroke; wb._drawnPts = 1;
    /* 按下即显示笔尖墨点，不等 pointermove */
    wbLivePaint();
  }
  function wbMove(e) {
    var pt = wb.ptrs[e.pointerId];
    if (!pt) return;
    e.preventDefault();
    pt.x = e.clientX; pt.y = e.clientY;
    if (wb.gesture === 'pinch') {
      var ids = Object.keys(wb.ptrs);
      if (ids.length < 2 || !wb.pinch) return;
      var a = wb.ptrs[ids[0]], b = wb.ptrs[ids[1]], pn = wb.pinch, br = wbBody.getBoundingClientRect();
      var d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      var ns = Math.max(WB_S_MIN, Math.min(WB_S_MAX, pn.s0 * d / pn.d0));
      var k = ns / pn.s0;
      var mx = (a.x + b.x) / 2 - br.left, my = (a.y + b.y) / 2 - br.top;
      wb.view.s = ns;
      wb.view.tx = mx - (pn.mx - pn.tx0) * k;
      wb.view.ty = my - (pn.my - pn.ty0) * k;
      wb.view._user = true;
      wbClampView(); wbApplyView();
      wbQueueSettlePaint();
      return;
    }
    if (wb.gesture === 'pan') {
      var p0 = wb.pan; if (!p0 || p0.id !== e.pointerId) return;
      wb.view.tx = p0.tx0 + (e.clientX - p0.x);
      wb.view.ty = p0.ty0 + (e.clientY - p0.y);
      wb.view._user = true;
      wbClampView(); wbApplyView();
      return;
    }
    if (wb.gesture !== 'draw' || e.pointerId !== wb.ptrId) return;
    var sm = wb.sm; if (!sm) return;
    var evs = (e.getCoalescedEvents && e.getCoalescedEvents().length) ? e.getCoalescedEvents() : [e];
    var r = wbSheet.getBoundingClientRect(), rw = r.width || 1, rh = r.height || 1;
    var minD = 0.45, minD2 = minD * minD;
    for (var k2 = 0; k2 < evs.length; k2++) {
      var ex = evs[k2].clientX, ey = evs[k2].clientY;
      if (sm.erasing) {
        wbEraseAt(Math.max(0, Math.min(1, (ex - r.left) / rw)), Math.max(0, Math.min(1, (ey - r.top) / rh)));
        continue;
      }
      var st = wb.cur_stroke; if (!st) continue;
      var u = Math.max(0, Math.min(1, (ex - r.left) / rw));
      var v = Math.max(0, Math.min(1, (ey - r.top) / rh));
      var m = st.pts.length;
      if (m >= 2) {
        /* 采点不去抖、不做低通滤波：只合并亚像素重复点，笔尖位置 = 手指当前位置 */
        var lx = st.pts[m - 2] * rw, ly = st.pts[m - 1] * rh;
        var dx = u * rw - lx, dy = v * rh - ly;
        if (dx * dx + dy * dy < minD2) continue;
      }
      st.pts.push(u, v);
    }
    wbLivePaint();
  }
  function wbUp(e) {
    var wasNav = wb.gesture === 'pinch' || wb.gesture === 'pan';
    var id = e ? e.pointerId : undefined;
    if (id !== undefined) {
      delete wb.ptrs[id];
      try { wbBody.releasePointerCapture(id); } catch (err) {}
    }
    var left = Object.keys(wb.ptrs).length;
    if (wb.gesture === 'draw') {
      if (id === undefined || id === wb.ptrId) {
        wb.ptrId = null; wb.sm = null;
        if (wb.cur_stroke) {
          var s = wb.cur_stroke; wb.cur_stroke = null;
          wbPage().push(s);
          wbPaint(); wbQueueSave(); wbHideHint();
          wbPaintUI();
        }
        wb.gesture = left ? 'wait' : null;
      }
    } else if (wb.gesture === 'pinch') {
      if (left >= 2) {
        var ids = Object.keys(wb.ptrs), a = wb.ptrs[ids[0]], b = wb.ptrs[ids[1]], br = wbBody.getBoundingClientRect();
        wb.pinch = {
          d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          mx: (a.x + b.x) / 2 - br.left, my: (a.y + b.y) / 2 - br.top,
          s0: wb.view.s, tx0: wb.view.tx, ty0: wb.view.ty
        };
      } else { wb.pinch = null; wb.gesture = left ? 'wait' : null; }
    } else if (wb.gesture === 'pan') {
      if (!wb.pan || id === undefined || id === wb.pan.id) { wb.pan = null; wb.gesture = left ? 'wait' : null; }
    } else if (wb.gesture === 'wait' && !left) {
      wb.gesture = null;
    }
    if (!left) { wb.gesture = null; wb.pinch = null; wb.pan = null; wb.cur_stroke = null; }
    if (wasNav && wb.open) { clearTimeout(wb.settleT); wbPaint(); }
  }
  function wbLoad() {
    if (wb.loaded) return;
    wb.loaded = true;
    noteGet(WB_KEY).then(function (arr) {
      if (Array.isArray(arr) && arr.length) {
        wb.pages = arr.map(function (p) { return Array.isArray(p) ? p : []; });
        if (!wb.pages.length) wb.pages = [[]];
        wb.cur = Math.min(wb.cur, wb.pages.length - 1);
      }
      if (wb.open) { wbPaintUI(); wbLayout(); }
    });
  }
  function wbOpen() {
    if (!wbEl) return;
    wb.open = true;
    wb.gesture = null; wb.ptrs = {}; wb.pan = null; wb.pinch = null;
    wb.cur_stroke = null; wb.sm = null; wb.ptrId = null;
    wb.view._user = false;
    wbEl.classList.add('on'); wbEl.setAttribute('aria-hidden', 'false');
    wbSetFull(true, false);
    if (wbPen) wbPen.classList.remove('open');
    if (wbPot) wbPot.setAttribute('aria-expanded', 'false');
    wbLoad();
    wbPaintUI();
    /* 打开时最多重排两次（首帧 + 实际布局稳定后），避免多个 rAF/定时器叠加整页重绘拖慢落笔 */
    requestAnimationFrame(function () { wbLayout(); setTimeout(function () { if (wb.open) wbLayout(); }, 120); });
  }
  function wbClose() {
    if (!wbEl || !wb.open) return;
    wbFlush();
    wb.open = false; wb.gesture = null; wb.ptrs = {}; wb.pan = null; wb.pinch = null; wb.cur_stroke = null;
    wbEl.classList.remove('on'); wbEl.setAttribute('aria-hidden', 'true');
  }

  /* 笔筒可自由拖动：按住笔筒拖到顺手的位置；轻点仍然开合笔筒 */
  function potClamp(host, boundsEl, minTopPad) {
    if (!host || !boundsEl) return;
    if (host.style.left === '' || host.style.left == null) return;
    var l = parseFloat(host.style.left), t = parseFloat(host.style.top);
    if (isNaN(l) || isNaN(t)) return;
    var br = boundsEl.getBoundingClientRect(), hr = host.getBoundingClientRect();
    if (!br.width || !hr.width) return;
    var maxL = Math.max(4, br.width - hr.width - 4), maxT = Math.max(4, br.height - hr.height - 4);
    var minT = Math.min(minTopPad || 4, maxT);
    var L = Math.max(4, Math.min(maxL, l)), T = Math.max(minT, Math.min(maxT, t));
    host.style.left = L + 'px'; host.style.top = T + 'px';
    host.classList.toggle('tray-right', (L + hr.width / 2) < br.width / 2);
  }
  function draggablePot(handle, host, boundsEl, minTopPad) {
    if (!handle || !host || !boundsEl) return;
    var drag = null;
    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var br = boundsEl.getBoundingClientRect(), hr = host.getBoundingClientRect();
      if (!br.width || !hr.width) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: hr.left - br.left, t: hr.top - br.top, w: hr.width, h: hr.height, br: br, moved: false };
    });
    handle.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 10) return;
        drag.moved = true;
        try { handle.setPointerCapture(e.pointerId); } catch (err) {}
        host.classList.add('dragging');
        host.style.right = 'auto'; host.style.bottom = 'auto';
        host.style.left = drag.l + 'px'; host.style.top = drag.t + 'px';
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (err) {}
      }
      if (e.cancelable) e.preventDefault();
      var maxL = Math.max(4, drag.br.width - drag.w - 4), maxT = Math.max(4, drag.br.height - drag.h - 4);
      var minT = Math.min(minTopPad || 4, maxT);
      var L = Math.max(4, Math.min(maxL, drag.l + dx)), T = Math.max(minT, Math.min(maxT, drag.t + dy));
      host.style.left = L + 'px'; host.style.top = T + 'px';
      host.classList.toggle('tray-right', (L + drag.w / 2) < drag.br.width / 2);
    });
    function finish(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var d = drag; drag = null;
      try { handle.releasePointerCapture(e && e.pointerId !== undefined ? e.pointerId : d.id); } catch (err) {}
      host.classList.remove('dragging');
      if (d.moved) handle.__dragAt = Date.now();
    }
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  }
  function wbSetFull(on, defer) {
    if (!wbEl) return;
    wbEl.classList.toggle('wb-big', !!on);
    if (wbCard) wbCard.classList.toggle('big', !!on);
    if (wbFull) {
      wbFull.setAttribute('aria-label', on ? '退出白板全屏' : '白板全屏');
      wbFull.setAttribute('title', on ? '退出全屏' : '全屏白板');
      wbFull.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    wbLayout();
    if (defer !== false) requestAnimationFrame(function () { if (wb.open) wbLayout(); });
  }

  function init() {
    root = document.getElementById('shelf');
    crumb = document.getElementById('shelfCrumb');
    viewer = document.getElementById('docViewer');
    docBody = document.getElementById('docBody');
    docTitle = document.getElementById('docTitle');
    docCounter = document.getElementById('docCounter');
    docZoomRange = document.getElementById('docZoomRange');
    docZoomLabel = document.getElementById('docZoomPct');
    docDownload = document.getElementById('docDownload');
    docFoot = document.getElementById('docFoot');
    docPrev = document.getElementById('docPrev');
    docNext = document.getElementById('docNext');
    docHint = document.getElementById('docHint');
    if (!docHint) docHint = { textContent: '' };
    if (!docFoot) docFoot = { style: {} };
    if (!root || !viewer) return;
    // 批注（笔记模式）元素
    docInk = document.getElementById('docInk');
    docPen = document.getElementById('docPen');
    dpTray = document.getElementById('dpTray');
    dpPot = document.getElementById('dpPot');
    docInkBtn = document.getElementById('docInkBtn');
    dpUndo = document.getElementById('dpUndo');
    dpClear = document.getElementById('dpClear');
    dpColors = document.getElementById('dpColors');
    dpSizes = document.getElementById('dpSizes');
    bindShelf();
    if (crumb && !crumb.__navBound) {
      crumb.__navBound = true;
      crumb.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-crumb]');
        if (!b) return;
        e.preventDefault();
        goFolder(b.getAttribute('data-crumb') || null);
      });
    }

    var upBtn = document.getElementById('shelfUploadBtn');
    var upInput = document.getElementById('shelfUpload');
    if (upBtn && upInput) {
      upBtn.addEventListener('click', function () { upInput.click(); });
      upInput.addEventListener('change', function () {
        handleFiles(upInput.files);
        upInput.value = '';
      });
    }
    // 新建文件夹 + 卡片「⋯」菜单 + 弹窗 + 提示
    var nfBtn = document.getElementById('shelfNewFolderBtn');
    if (nfBtn) nfBtn.addEventListener('click', createFolder);
    cardMenu = document.getElementById('cardMenu');
    smMask = document.getElementById('smMask');
    smDialog = document.getElementById('smDialog');
    smTitle = document.getElementById('smTitle'); smSub = document.getElementById('smSub');
    smInput = document.getElementById('smInput'); smErr = document.getElementById('smErr');
    smList = document.getElementById('smList');
    smCancel = document.getElementById('smCancel'); smOk = document.getElementById('smOk');
    shelfToastEl = document.getElementById('shelfToast');
    if (cardMenu) {
      cardMenu.addEventListener('click', function (e) {
        var b = e.target.closest('.cm-item');
        if (!b || b.disabled) return;
        e.stopPropagation();
        menuAction(b.getAttribute('data-act'));
      });
      document.addEventListener('click', function (e) {
        if (!cardMenu.classList.contains('on')) return;
        if (e.target.closest('#cardMenu') || e.target.closest('.card-more')) return;
        closeCardMenu();
      }, true);
      window.addEventListener('scroll', closeCardMenu, true);
      window.addEventListener('resize', closeCardMenu);
    }
    if (smMask) {
      smOk.addEventListener('click', dialogOk);
      smCancel.addEventListener('click', closeDialog);
      smMask.addEventListener('click', function (e) { if (e.target === smMask) closeDialog(); });
      smInput.addEventListener('input', function () { smErr.textContent = ''; });
      smInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); dialogOk(); } });
      smList.addEventListener('click', function (e) {
        var b = e.target.closest('.sm-opt'); if (!b) return;
        smList.querySelectorAll('.sm-opt').forEach(function (x) { x.classList.remove('sel'); });
        b.classList.add('sel');
        if (dlg) dlg.pickVal = b.getAttribute('data-val');
        smErr.textContent = '';
        smOk.disabled = false;
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { if (dlg) closeDialog(); else closeCardMenu(); }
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
    if (docZoomRange) {
      docZoomRange.addEventListener('input', function () {
        if (!viewerState) return;
        var z = zoomPosToZ(docZoomRange.value);
        if (docZoomLabel) docZoomLabel.textContent = Math.round(z * 100) + '%';
        sliderZoom(z, false);
      });
      docZoomRange.addEventListener('change', function () {
        if (viewerState) sliderZoom(zoomPosToZ(docZoomRange.value), true);
      });
    }
    if (docZoomLabel) docZoomLabel.addEventListener('click', function () { if (viewerState) { docBody.scrollLeft = 0; docBody.scrollTop = 0; setZoom(1, true); } });
    docPrev.addEventListener('click', function () { if (viewerState) scrollToPage((viewerState.cur || 0) - 1); });
    docNext.addEventListener('click', function () { if (viewerState) scrollToPage((viewerState.cur || 0) + 1); });
    // 笔记模式：切换按钮、笔筒、笔/颜色/粗细、撤销、清空
    if (docInkBtn && docInk) {
      docInkBtn.addEventListener('click', function () { if (viewerState && inkCan(viewerState.kind)) setInkMode(!inkOn()); });
      docInk.addEventListener('pointerdown', onInkDown);
      docInk.addEventListener('pointermove', onInkMove);
      docInk.addEventListener('pointerup', onInkUp);
      docInk.addEventListener('pointercancel', onInkUp);
      docInk.addEventListener('contextmenu', function (e) { if (inkOn()) e.preventDefault(); });
    }
    if (dpPot) dpPot.addEventListener('click', function () {
      if (dpPot.__dragAt && Date.now() - dpPot.__dragAt < 450) return;
      if (!docPen) return;
      var open = docPen.classList.toggle('open');
      dpPot.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    draggablePot(dpPot, docPen, viewer, 170);
    if (dpTray) {
      dpTray.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('.dp-tool[data-tool]') : null;
        if (t) { inkPrefs.tool = t.getAttribute('data-tool'); inkSavePrefs(); paintInkUI(); return; }
        var d = e.target.closest ? e.target.closest('.dp-dot') : null;
        if (d) {
          inkPrefs.color = d.getAttribute('data-color');
          if (inkPrefs.tool === 'eraser') inkPrefs.tool = 'pen';
          inkSavePrefs(); paintInkUI(); return;
        }
        var z = e.target.closest ? e.target.closest('.dp-size') : null;
        if (z) { inkPrefs.size = +z.getAttribute('data-size'); inkSavePrefs(); paintInkUI(); }
      });
    }
    if (dpUndo) dpUndo.addEventListener('click', function () {
      var st = viewerState; if (!st || !st.strokes || !st.strokes.length) return;
      st.strokes.pop(); queueInkRedraw(); inkQueueSave();
    });
    if (dpClear) dpClear.addEventListener('click', function () {
      var st = viewerState; if (!st || !st.strokes) return;
      if (st.kind === 'pdf') {
        var pg = inkCurPage();
        st.strokes = st.strokes.filter(function (s) { return (s.pg | 0) !== pg; });
      } else {
        st.strokes = [];
      }
      queueInkRedraw(); inkQueueSave();
    });
    paintInkUI();
    // 滚动时更新页码（用相对位置计算，放大后页面宽度不再固定）
    var stT = null, hiT = null;
    docBody.addEventListener('scroll', function () {
      if (inkOn() || (viewerState && viewerState.strokes && viewerState.strokes.length)) queueInkRedraw();
      if (!viewerState || viewerState.kind !== 'pdf' || !viewerState.pages || !viewerState.pages.length) return;
      clearTimeout(hiT);
      hiT = setTimeout(function () { if (viewerState && viewerState.kind === 'pdf') pdfHiRefresh(); }, 140);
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
          docCounterSet(cur, viewerState.pages.length);
          pdfHiRefresh();
        }
      }, 90);
    });
    // 点页码回到适宽 / 100%
    docCounter.addEventListener('click', function () { if (viewerState && viewerState.zoom !== 1) setZoom(1); });
    // 电脑上 Ctrl/⌘ + 滚轮：以鼠标所在位置为锚点缩放（PDF / 图片 / Word / PPT / 文本通用）
    docBody.addEventListener('wheel', function (e) {
      if (!viewerState) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        var br = docBody.getBoundingClientRect();
        var ax = Math.max(0, Math.min(docBody.clientWidth, e.clientX - br.left));
        var ay = Math.max(0, Math.min(docBody.clientHeight, e.clientY - br.top));
        var z = viewerState.zoom * (e.deltaY < 0 ? 1.12 : 0.9);
        viewerState._anchor = { x: ax, y: ay };
        setZoom(z, viewerState.kind === 'pdf');
      }
    }, { passive: false });
    // 电脑端拖拽平移：放大后按住左键左右 / 上下拖动查看；触屏沿用原生滚动
    var panD = null, panClickGuard = 0;
    function panOverflow() {
      return docBody.scrollWidth > docBody.clientWidth + 2 || docBody.scrollHeight > docBody.clientHeight + 2;
    }
    docBody.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || inkOn() || e.altKey) return;
      if (!viewerState || !panOverflow()) return;
      var t = e.target;
      if (t && t.closest && t.closest('a,button,input,select,textarea,label,.dv-tbl-wrap,.dp-pot,.wb-card')) return;
      panD = { id: e.pointerId, x: e.clientX, y: e.clientY, sl: docBody.scrollLeft, st: docBody.scrollTop, moved: false };
      docBody.classList.add('dv-panning');
    });
    docBody.addEventListener('pointermove', function (e) {
      if (!panD || e.pointerId !== panD.id) return;
      var dx = e.clientX - panD.x, dy = e.clientY - panD.y;
      if (!panD.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 4) return;
        panD.moved = true;
        try { docBody.setPointerCapture(e.pointerId); } catch (err) {}
        if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch (err) {} }
      }
      e.preventDefault();
      docBody.scrollLeft = panD.sl - dx;
      docBody.scrollTop = panD.st - dy;
    });
    function endPan(e) {
      if (!panD) return;
      var d = panD; panD = null;
      docBody.classList.remove('dv-panning');
      if (e && e.pointerId !== d.id) return;
      try { docBody.releasePointerCapture(d.id); } catch (err) {}
      if (d.moved) panClickGuard = Date.now() + 220;
    }
    docBody.addEventListener('pointerup', endPan);
    docBody.addEventListener('pointercancel', endPan);
    docBody.addEventListener('pointerleave', endPan);
    docBody.addEventListener('click', function (e) {
      if (Date.now() < panClickGuard) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    // 预览模式双指捏合缩放（笔记模式下双指用于滑动，不触发缩放）
    // 捏合过程只做 transform（GPU 合成，不重排不重绘），松手后一次性按新倍率原位重绘。
    var pinch = null;
    function touchDist(t) {
      var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
      return Math.sqrt(dx * dx + dy * dy) || 1;
    }
    function endPinch() {
      if (!pinch) return;
      var p = pinch; pinch = null;
      docBody.style.transform = ''; docBody.style.transformOrigin = '';
      docBody.classList.remove('pinching');
      if (viewerState && Math.abs(p.scale - 1) > 0.01) {
        viewerState._anchor = { x: p.mx, y: p.my, fx: p.fx, fy: p.fy };
        setZoom(p.z0 * p.scale, true);
      }
    }
    docBody.addEventListener('touchstart', function (e) {
      if (inkOn() || !viewerState || e.touches.length !== 2) return;
      var br = docBody.getBoundingClientRect();
      var mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - br.left;
      var my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - br.top;
      mx = Math.max(0, Math.min(docBody.clientWidth, mx));
      my = Math.max(0, Math.min(docBody.clientHeight, my));
      pinch = {
        d0: touchDist(e.touches), z0: viewerState.zoom, scale: 1, mx: mx, my: my,
        left: br.left, top: br.top,
        cw: docBody.clientWidth, ch: docBody.clientHeight,
        sl: docBody.scrollLeft, st: docBody.scrollTop,
        sw: Math.max(1, docBody.scrollWidth), sh: Math.max(1, docBody.scrollHeight),
        fx: (docBody.scrollLeft + mx) / Math.max(1, docBody.scrollWidth),
        fy: (docBody.scrollTop + my) / Math.max(1, docBody.scrollHeight)
      };
      docBody.classList.add('pinching');
    }, { passive: false });
    docBody.addEventListener('touchmove', function (e) {
      if (!pinch || e.touches.length !== 2 || inkOn()) return;
      if (e.cancelable) e.preventDefault();
      var d = touchDist(e.touches);
      var want = pinch.z0 * (d / pinch.d0);
      want = Math.max(DOC_ZOOM_MIN, Math.min(DOC_ZOOM_MAX, want));
      pinch.scale = want / pinch.z0;
      /* 变换期间 docBody 自身被 scale，getBoundingClientRect 会漂移；
         用捏合开始时的视口矩形来算手指中点，保证缩放围绕手指中点进行 */
      var mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - pinch.left;
      var my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - pinch.top;
      mx = Math.max(0, Math.min(pinch.cw, mx));
      my = Math.max(0, Math.min(pinch.ch, my));
      pinch.mx = mx; pinch.my = my;
      pinch.fx = (pinch.sl + mx) / pinch.sw;
      pinch.fy = (pinch.st + my) / pinch.sh;
      docBody.style.transformOrigin = mx.toFixed(0) + 'px ' + my.toFixed(0) + 'px';
      docBody.style.transform = 'scale(' + pinch.scale.toFixed(3) + ')';
    }, { passive: false });
    docBody.addEventListener('touchend', function (e) { if (pinch && e.touches.length < 2) endPinch(); });
    docBody.addEventListener('touchcancel', function () { endPinch(); });

    // 白板绑定（浮窗卡片：视口内缩放、拖动画布，工具收进笔筒）
    wbEl = document.getElementById('wb');
    wbCard = document.getElementById('wbCard');
    wbBody = document.getElementById('wbBody');
    wbSheet = document.getElementById('wbSheet');
    wbCanvas = document.getElementById('wbCanvas');
    wbCounter = document.getElementById('wbCounter');
    wbPen = document.getElementById('wbPen');
    wbPot = document.getElementById('wbPot');
    wbPrev = document.getElementById('wbPrev'); wbNext = document.getElementById('wbNext');
    wbAdd = document.getElementById('wbAdd'); wbDel = document.getElementById('wbDel');
    wbUndo = document.getElementById('wbUndo'); wbClear = document.getElementById('wbClear');
    wbZoomOut = document.getElementById('wbZoomOut'); wbZoomIn = document.getElementById('wbZoomIn');
    wbZoomReset = document.getElementById('wbZoomReset'); wbHint = document.getElementById('wbHint');
    wbFull = document.getElementById('wbFull');
    var wbCloseBtn = document.getElementById('wbClose');
    if (wbEl && wbCanvas) {
      if (wbCloseBtn) wbCloseBtn.addEventListener('click', wbClose);
      wbEl.addEventListener('click', function (e) { if (e.target === wbEl) wbClose(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && wb.open) wbClose(); });
      var swb1 = document.getElementById('shelfWbBtn'), swb2 = document.getElementById('docWbBtn');
      if (swb1) swb1.addEventListener('click', wbOpen);
      if (swb2) swb2.addEventListener('click', wbOpen);
      wbBody.addEventListener('pointerdown', wbDown, { passive: false });
      wbBody.addEventListener('pointermove', wbMove, { passive: false });
      wbBody.addEventListener('pointerup', wbUp);
      wbBody.addEventListener('pointercancel', wbUp);
      wbBody.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      wbBody.addEventListener('wheel', function (e) {
        if (!e.ctrlKey) return;
        e.preventDefault();
        var br = wbBody.getBoundingClientRect();
        wbZoomAt(wb.view.s * (e.deltaY < 0 ? 1.12 : 0.9), e.clientX - br.left, e.clientY - br.top);
      }, { passive: false });
      if (wbZoomOut) wbZoomOut.addEventListener('click', function () { wbZoomBy(0.82); });
      if (wbZoomIn) wbZoomIn.addEventListener('click', function () { wbZoomBy(1.22); });
      if (wbZoomReset) wbZoomReset.addEventListener('click', wbResetView);
      if (wbPot && wbPen) wbPot.addEventListener('click', function () {
        if (wbPot.__dragAt && Date.now() - wbPot.__dragAt < 450) return;
        var open = wbPen.classList.toggle('open');
        wbPot.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      draggablePot(wbPot, wbPen, wbCard, 170);
      if (wbFull) wbFull.addEventListener('click', function () { wbSetFull(!(wbCard && wbCard.classList.contains('big'))); });
      var wbTray = document.getElementById('wbTray');
      if (wbTray) wbTray.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('.dp-tool[data-tool]') : null;
        if (t) { wb.prefs.tool = t.getAttribute('data-tool'); wbPaintUI(); return; }
        var d = e.target.closest ? e.target.closest('.dp-dot') : null;
        if (d) {
          wb.prefs.color = d.getAttribute('data-color');
          if (wb.prefs.tool === 'eraser' || wb.prefs.tool === 'hand') wb.prefs.tool = 'pen';
          wbPaintUI(); return;
        }
        var z = e.target.closest ? e.target.closest('.dp-size') : null;
        if (z) { wb.prefs.size = +z.getAttribute('data-size'); wbPaintUI(); }
      });
      if (wbPrev) wbPrev.addEventListener('click', function () { if (wb.cur > 0) { wb.cur--; wbResetView(); wbPaintUI(); wbPaint(); } });
      if (wbNext) wbNext.addEventListener('click', function () { if (wb.cur < wb.pages.length - 1) { wb.cur++; wbResetView(); wbPaintUI(); wbPaint(); } });
      if (wbAdd) wbAdd.addEventListener('click', function () { wb.pages.push([]); wb.cur = wb.pages.length - 1; wbResetView(); wbPaintUI(); wbPaint(); wbQueueSave(); });
      if (wbDel) wbDel.addEventListener('click', function () {
        if (wb.pages.length > 1) { wb.pages.splice(wb.cur, 1); wb.cur = Math.min(wb.cur, wb.pages.length - 1); }
        else wb.pages[wb.cur] = [];
        wbResetView(); wbPaintUI(); wbPaint(); wbQueueSave();
      });
      if (wbUndo) wbUndo.addEventListener('click', function () { var l = wbPage(); if (!l.length) return; l.pop(); wbPaintUI(); wbPaint(); wbQueueSave(); });
      if (wbClear) wbClear.addEventListener('click', function () { wb.pages[wb.cur] = []; wbPaintUI(); wbPaint(); wbQueueSave(); });
      window.addEventListener('resize', function () { if (wb.open) wbLayout(); });
      window.addEventListener('orientationchange', function () { setTimeout(function () { if (wb.open) wbLayout(); }, 260); });
      document.addEventListener('fullscreenchange', function () { setTimeout(function () { if (wb.open) wbLayout(); }, 260); });
    }
    // 离开页面 / 切到后台时立即落盘，避免「关闭后笔记没了」
    document.addEventListener('visibilitychange', function () { if (document.hidden) { inkFlush(); wbFlush(); } });
    window.addEventListener('pagehide', function () { inkFlush(); wbFlush(); });
    window.addEventListener('blur', function () { inkFlush(); wbFlush(); });

    // 窗口尺寸 / 全屏切换：PDF 重新适宽
    window.addEventListener('resize', queueRefit);
    window.addEventListener('orientationchange', queueRefit);
    document.addEventListener('fullscreenchange', function () {
      setTimeout(function () { refitPdf(); paintInkAll(); }, 260);
    });
    if (window.ResizeObserver) {
      try {
        new ResizeObserver(function () { queueRefit(); paintInkAll(); }).observe(docBody);
      } catch (e) {}
    }

    rebuildFolders();
    render();
    folderLoad().then(function () { render(); });
    idbAll().then(function (rows) {
      uploads = rows || [];
      render();
    });
  }

  window.BioShelf = {
    init: init, openFolder: function (id) { goFolder(id); }, warmPdf: warmPdf, openPdfDoc: openPdfDoc,
    openFileId: function (id) {
      var f = findFile(id);
      if (!f) return false;
      view.folder = f.folder;
      closeCardMenu();
      render();
      openViewer(f);
      return true;
    },
    openWhiteboard: wbOpen, closeWhiteboard: wbClose, enablePotDrag: draggablePot,
    /* 解析器直通（供站内自检页 / 调试用，不影响正常流程） */
    _parseDocx: parseDocx, _parseDocxLegacy: parseDocxLegacy, _unzip: unzip
  };
})();
