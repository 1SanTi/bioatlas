/* ============================================================
   活页课本 · BIoatlas — app
   ============================================================ */
(function () {
  'use strict';
  var D = window.BIO_DATA || {};
  var EXT = '.webp';
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function editing(e) {
    return e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
      e.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  }
  var pad3 = function (n) { return ('00' + n).slice(-3); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ?dbg=1：把关键加载事件写到可见日志，供实机无控制台时排查 */
  var DBG = /[?&]dbg=1/.test(location.search);
  var dbgLines = [];
  function dbg(msg) {
    if (!DBG) return;
    dbgLines.push(new Date().toISOString().slice(11, 19) + ' ' + msg);
    if (dbgLines.length > 4) dbgLines.shift();
    try { fetch('/__dbg?m=' + encodeURIComponent(msg)); } catch (e) {}
    var el = document.getElementById('dbgLog');
    if (!el) {
      el = document.createElement('pre');
      el.id = 'dbgLog';
      el.style.cssText = 'position:fixed;left:8px;top:70px;z-index:99999;max-width:76vw;max-height:30vh;overflow:hidden;margin:0;padding:6px 8px;background:rgba(0,0,0,.78);color:#9f9;font:10px/1.35 monospace;white-space:pre-wrap;pointer-events:none;border-radius:6px';
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = dbgLines.join('\n');
  }
  window.BioDebug = dbg;
  window.addEventListener('error', function (e) { dbg('ERR ' + (e.message || '') + ' @' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || '')); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; dbg('REJ ' + ((r && (r.message || r.name)) || r)); });

  /* 八上已换成彩色版，加版本号让浏览器自动跳过旧图缓存 */
  var PAGE_V = { 'g8shang-2025': 2 };
  function pageSrc(book, n) {
    if (!book || n < 1 || n > book.pages) return '';
    var v = PAGE_V[book.id] ? '?v=' + PAGE_V[book.id] : '';
    /* 高中 5 本只发布一套 144dpi 书页（pages-low），平面阅读同样从低清目录取图 */
    if (book.zone === 'senior') return 'assets/pages-low/' + book.id + '/page-' + pad3(n) + EXT;
    return 'assets/pages/' + book.id + '/page-' + pad3(n) + EXT + v;
  }

  function thumbSrc(b) { return 'assets/thumbs-hd/' + b.id + '.webp'; }
  var VEC = { id: 'g7shang-2025', pdf: null, boot: null, cache: {}, order: [], busy: {} };

  /* ---------------- 3D 书桌 ---------------- */
  function bookSize() {
    var w = Math.max(96, Math.min(196, Math.round(window.innerWidth * 0.124)));
    return w;
  }

  function renderShelf() {
    var host = $('#shelfGrid');
    if (!host || !D.books) return;
    var w = bookSize();
    var mid = (D.books.length - 1) / 2;
    host.innerHTML = D.books.map(function (b, i) {
      var off = i - mid;                       // 相对中心的偏移
      var bw = Math.round(w * 0.72);
      var h = Math.round(bw * 1.4);
      var t = Math.max(22, Math.round(bw * 0.26));
      /* 书架式 3/4 侧视：统一侧转，书脊厚度 + 页块可见 */
      var ry = (-30 + off * -5).toFixed(1);
      var z = Math.round(-Math.abs(off) * 55);
      var ty = [8, -6, 6, -8][i % 4];
      var rz = (off * -0.8).toFixed(1);
      return '<div class="bcell" style="--w:' + bw + 'px;--h:' + h + 'px;--t:' + t + 'px;--ty:' + ty + 'px;--z:' + z + 'px">' +
        '<span class="bshadow"></span>' +
        '<div class="book3d" role="button" tabindex="0" data-book="' + b.id + '" ' +
          'aria-label="打开 ' + b.short + '" ' +
          'style="--rz:' + rz + 'deg;--ry:' + ry + 'deg;--rx:2deg;--lift:0px;--bc:' + b.color + '">' +
          '<span class="face bcover"><img src="' + thumbSrc(b) + '" alt="' + b.short + ' 封面" loading="lazy"></span>' +
          '<span class="face bback"></span>' +
          '<span class="bspine">' + b.short + '</span>' +
          '<span class="bpages"></span>' +
          '<span class="bedge"></span>' +
        '</div>' +
        '<span class="breflect" aria-hidden="true"><img src="' + thumbSrc(b) + '" alt=""></span>' +
        '<div class="blabel"><b>' + b.short + '</b><i>' + b.pages + ' 页 · 点开摊平</i></div>' +
        '</div>';
    }).join('');

    $$('.book3d', host).forEach(function (el) {
      var open = function () { Reader.open(el.getAttribute('data-book')); };
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });

    /* 书做了 3D 旋转后，原生命中区会偏移（点视觉上的书却落在背景上）。
       这里用投影后的包围盒做几何判定，点哪本开哪本。 */
    if (!host._hitBound) {
      host._hitBound = true;
      host.addEventListener('click', function (e) {
        var t = e.target.closest('.book3d');
        if (t) { Reader.open(t.getAttribute('data-book')); return; }
        var cell = e.target.closest('.bcell');
        if (cell) {
          var b = cell.querySelector('.book3d');
          if (b) { Reader.open(b.getAttribute('data-book')); return; }
        }
        var best = null, bestD = 1e9;
        $$('.book3d', host).forEach(function (el) {
          var r = el.getBoundingClientRect();
          var pad = 10;
          if (e.clientX < r.left - pad || e.clientX > r.right + pad) return;
          if (e.clientY < r.top - pad || e.clientY > r.bottom + pad) return;
          var d = Math.abs(e.clientX - (r.left + r.right) / 2);
          if (d < bestD) { bestD = d; best = el; }
        });
        if (best) Reader.open(best.getAttribute('data-book'));
      });
    }
  }

  /* ---------------- 阅读器 ---------------- */
  var Reader = (function () {
    var book = null, spread = 0, zoom = 1, busy = false, live = false, panx = 0, pany = 0;
    var el, bookEl, wrap, imgL, imgR, sheet, sfF, sfB, counter, range, chapterSel, titleEl, subEl, tocList, tocPanel;

    function spans() { return Math.max(1, Math.ceil(book.pages / 2)); }

    var pageField, pageStatus;
    function status(message, retry) {
      pageStatus.hidden = !message;
      pageStatus.textContent = message || '';
      pageStatus.disabled = !retry;
    }
    function flatStatus() {
      if (!book || gl() || busy) return;
      var failed = [imgL,imgR].some(function (img) { return img.dataset.state === 'failed'; });
      var loading = [imgL,imgR].some(function (img) { return img.dataset.state === 'loading'; });
      status(failed ? '书页未能载入，点此重试' : loading ? '正在读取书页…' : '', failed);
    }
    function setImg(img, src) {
      if (img._src === src && img.dataset.state === 'ready') return;
      var session = readerSession, index = img._index = (img._index || 0) + 1;
      clearTimeout(img._timeout);
      img._src = src;
      img.style.visibility = 'hidden';
      img.dataset.state = src ? 'loading' : 'ready';
      img.onload = img.onerror = null;
      if (!src) { img.src = BLANK; flatStatus(); return; }
      var urls = [src];
      if (src.startsWith('assets/')) {
        if (src.startsWith('assets/pages/')) urls.push(src.replace('assets/pages/', 'assets/pages-low/'));
        urls.push('https://cdn.jsdelivr.net/gh/1SanTi/bioatlas@main/' + urls[urls.length - 1]);
      }
      function stale() { return session !== readerSession || index !== img._index; }
      function offer() {
        if (stale()) return;
        clearTimeout(img._timeout);
        if (!urls.length) {
          img.onload = img.onerror = null;
          img.dataset.state = 'failed';
          flatStatus();
          return;
        }
        img.onload = function () {
          if (stale()) return;
          clearTimeout(img._timeout);
          img.dataset.state = 'ready';
          img.style.visibility = 'visible';
          flatStatus();
        };
        img.onerror = offer;
        img._timeout = setTimeout(offer, 10000);
        img.src = urls.shift();
      }
      offer();
      flatStatus();
    }

    function load(src) {
      return new Promise(function (res) {
        if (!src) return res(true);
        var im = new Image();
        im.onload = function () {
          if (im.decode) im.decode().then(function () { res(true); }, function () { res(false); });
          else res(true);
        };
        im.onerror = function () { res(false); };
        im.src = src;
      });
    }

    /* 等一张已挂到 DOM 上的 img 的位图真正解码完成。
       仅设 img.src 后浏览器可能还要异步解码，这一帧若撤掉遮蔽就会露旧图/空白 → 闪屏。
       decode() resolve 表示位图已可无闪烁上屏；失败/不支持时退回 load 事件与兜底计时。 */
    function decoded(img) {
      if (!img) return Promise.resolve();
      if (img.complete && img.naturalWidth > 0 && !img.decode) return Promise.resolve();
      return new Promise(function (res) {
        var done = false;
        var ok = function () { if (!done) { done = true; res(); } };
        var timer = setTimeout(ok, 1200);           // 极端情况兜底，不让翻页卡住
        if (img.decode) {
          img.decode().then(function () { clearTimeout(timer); ok(); },
                            function () { clearTimeout(timer); ok(); });
        } else {
          img.addEventListener('load', function () { clearTimeout(timer); ok(); }, { once: true });
          img.addEventListener('error', function () { clearTimeout(timer); ok(); }, { once: true });
          if (img.complete && img.naturalWidth > 0) { clearTimeout(timer); ok(); }
        }
      });
    }

    /* 尺寸只在换书/换倍率时量一次：clientWidth/Height 每帧读会强制重排，是拖动卡顿的主因 */
    var met = { bw: 0, bh: 0, vw: 0, vh: 0 };
    var raf = 0;
    /* 预览模式：false=电子书（平面正视，文字最锐利） true=3D 教材空间（透视+视差+书页厚度） */
    /* 预览模式：spread=3D 摊开（默认） single=3D 单页 flat=平面阅读（文字最锐利） */
    var modeName = 'spread';
    var glZoom = 100;
    function gl() { var G = window.Bio3D; return (G && G.ok && modeName !== 'flat' && book) ? G : null; }
    function syncModes() {
      var host = $('#rdModes'); if (!host) return;
      var ok = !!(window.Bio3D && window.Bio3D.ok);
      $$('button', host).forEach(function (b) {
        b.classList.toggle('on', b.getAttribute('data-m') === modeName);
        b.style.display = (!ok && b.getAttribute('data-m') !== 'flat') ? 'none' : '';
      });
    }
    // 关闭、换书或切换显示模式后，旧的图片解码和翻页动画不得再改动当前页。
    var readerSession = 0;
    function cancelPageWork() {
      readerSession++;
      clearTimeout(imgL._timeout); clearTimeout(imgR._timeout);
      status('');
      clearTimeout(pfT);
      clearTimeout(applyZoom._rz);
      busy = false;
      sheet.classList.remove('live');
      sheet.style.transition = 'none';
      bookEl.classList.remove('turn-next', 'turn-prev');
    }
    function setMode(m) {
      cancelPageWork();
      var session = readerSession;
      modeName = (m === 'flat') ? 'flat' : 'spread';
      if (window.Bio3D && !window.Bio3D.ok) modeName = 'flat';
      el.classList.toggle('is-gl', modeName !== 'flat');
      if (wrap) wrap.style.display = (modeName === 'flat') ? '' : 'none';
      syncModes();
      try { localStorage.setItem('bioatlas.mode', modeName); } catch (e) {}
      if (!book) return;
      if (modeName === 'flat') {
        if (window.Bio3D && window.Bio3D.ok) { window.Bio3D.leave(); window.Bio3D.panel(false); }
        var gw0 = document.getElementById('glWrap'); if (gw0) gw0.style.display = 'none';
        requestAnimationFrame(function () {   /* 书页重新可见后再量基准尺寸 */
          if (session !== readerSession || !book) return;
          bookEl.setAttribute('data-base', String(bookEl.offsetHeight || 0));
          met.bw = 0; zoom = 1; panx = 0; pany = 0;
          bookEl.classList.remove('zoomed');
          applyZoom(); render();
        });
      } else {
        glZoom = 100;
        var gw = document.getElementById('glWrap'); if (gw) gw.style.display = '';
        if (window.Bio3D && window.Bio3D.enter) window.Bio3D.enter(book, spread, modeName);
        paintUI();
      }
    }

    function measure() {
      var base = parseFloat(bookEl.getAttribute('data-base') || '0');
      if (!base) return false;
      met.bh = base; met.bw = base * 1.416;
      met.vw = wrap.clientWidth; met.vh = wrap.clientHeight;
      return true;
    }

    function clampPan() {
      var maxX = Math.max(0, (met.bw * zoom - met.vw) / 2);
      var maxY = Math.max(0, (met.bh * zoom - met.vh) / 2);
      panx = Math.max(-maxX, Math.min(maxX, panx));
      pany = Math.max(-maxY, Math.min(maxY, pany));
    }

    /* ---- 矢量页（七上）：按当前缩放倍率实时渲染 PDF ---- */
    function isVec() { return !!(book && book.id === VEC.id); }

    /* 扫描本源图 2173×3070 已是原始像素，放大到 4.2× 仍可读；
       矢量本（七上）按需重渲，放到 8× 依然锐利 */
    function maxZoom() { return isVec() ? 8 : 4.2; }

    function vecW() {
      var cssW = (met.bw > 0 ? met.bw : 620) / 2;
      var dpr = window.devicePixelRatio || 1;
      /* ×1.35 超采样：文字边缘更锐利，代价仅是单页 canvas 稍大，缓存仍限 16 张 */
      var w = cssW * dpr * Math.max(1, zoom) * 1.5;
      return Math.min(4096, Math.max(1400, Math.round(w / 200) * 200));
    }

    // 普通书页已有 2173px 宽，只在放大后确实需要更多细节时加载 PDF。
    function useVectorPage() {
      return isVec() && zoom > 1 && vecW() > 2173;
    }
    function vecBoot() {
      if (VEC.boot) return VEC.boot;
      VEC.boot = window.BioShelf.openPdfDoc({ builtin: true, url: 'assets/books/' + VEC.id + '.pdf' })
        .then(function (doc) { VEC.pdf = doc; return doc; })
        .catch(function (e) { console.warn('[vec] boot fail', e); VEC.boot = null; throw e; });
      return VEC.boot;
    }

    function vecPage(n) {
      if (!book || n < 1 || n > book.pages) return Promise.resolve('');
      var source = book, W = vecW(), key = n + '@' + W;
      if (VEC.cache[key]) return Promise.resolve(VEC.cache[key]);
      if (VEC.busy[key]) return VEC.busy[key];
      var p = vecBoot().then(function (doc) { return doc.getPage(n); }).then(function (page) {
        var v1 = page.getViewport({ scale: 1 });
        var vp = page.getViewport({ scale: W / v1.width });
        var cv = document.createElement('canvas');
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        return page.render({ canvasContext: ctx, viewport: vp, background: 'white' }).promise.then(function () {
          var url = cv.toDataURL('image/webp', 0.97);
          VEC.cache[key] = url; VEC.order.push(key);
          if (VEC.order.length > 16) delete VEC.cache[VEC.order.shift()];
          delete VEC.busy[key];
          return url;
        });
      }).catch(function (e) {
        delete VEC.busy[key];
        console.warn('[vec] page fail', n, e);
        return pageSrc(source, n);   /* 回退到 300dpi webp */
      });
      VEC.busy[key] = p;
      return p;
    }

    /* 统一取图：矢量本返回 Promise<dataURL>，其余直接给 webp 路径 */
    function srcFor(n) {
      return useVectorPage() ? vecPage(n) : Promise.resolve(pageSrc(book, n));
    }

    /* 翻页用：矢量首渲超过 900ms 就先用 300dpi 顶上，不让动画卡住 */
    function srcFast(n) {
      if (!useVectorPage()) return Promise.resolve(pageSrc(book, n));
      var fallback = pageSrc(book, n);
      return Promise.race([
        vecPage(n),
        new Promise(function (res) { setTimeout(function () { res(fallback); }, 900); })
      ]).then(function (u) { return u || fallback; });
    }

    function paint() {
      /* 正视，杜绝 3D 重采样导致的文字发虚；放大时仅位移+缩放 */
      bookEl.style.transform = zoom > 1
        ? 'translate(' + Math.round(panx) + 'px,' + Math.round(pany) + 'px) scale(' + zoom + ')'
        : 'none';
    }

    function requestPaint() {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; paint(); });
    }

    function applyZoom(anim) {
      if (!met.bw && !measure()) return;
      clampPan();
      if (anim) {
        bookEl.classList.add('zooming');
        clearTimeout(applyZoom._t);
        applyZoom._t = setTimeout(function () { bookEl.classList.remove('zooming'); }, 280);
      }
      bookEl.classList.toggle('zoomed', zoom > 1);
      wrap.classList.toggle('zoomable', zoom > 1);
      paint();
      if (book) label();
      /* 矢量本：倍率变了就按新分辨率重渲可见页，放大后仍锐 */
      if (isVec() && !gl()) {
        clearTimeout(applyZoom._rz);
        applyZoom._rz = setTimeout(function () { if (book && isVec() && !busy && !gl()) render(); }, 300);
      }
    }

    function label() {
      var l = spread * 2 + 1;
      var tag = '';
      if (zoom > 1) tag = ' · ' + Math.round(zoom * 100) + '%';
      if (!isVec() && zoom >= 4.1) tag += ' · 已达原始清晰度';
      counter.textContent = '/ ' + book.pages + tag;
    }

    function zoomBy(d) {
      var G = gl();
      if (G) { G.zoomBy(d); return; }
      var z = Math.max(1, Math.min(maxZoom(), Math.round((zoom + d) * 100) / 100));
      if (z === zoom) return;
      zoom = z;
      if (zoom === 1) { panx = 0; pany = 0; }
      applyZoom(true);
    }

    function render() {
      var l = spread * 2 + 1, r = spread * 2 + 2;
      if (useVectorPage()) {
        /* 缓存里已有该倍率的矢量页就直接上高清图，不再「先 webp 后 dataURL」二次换图闪一下 */
        var session = readerSession, tok = (render._tok = (render._tok || 0) + 1);
        var w = vecW();
        [[imgL, l], [imgR, r]].forEach(function (pair) {
          var img = pair[0], n = pair[1];
          var cached = VEC.cache[n + '@' + w];
          if (cached) { setImg(img, cached); return; }
          setImg(img, pageSrc(book, n));
          vecPage(n).then(function (u) {
            if (session === readerSession && !busy && tok === render._tok && u && useVectorPage() && w === vecW()) setImg(img, u);
          });
        });
      } else {
        setImg(imgL, pageSrc(book, l));
        setImg(imgR, pageSrc(book, r));
      }
      paintUI();
      flatStatus();
      saveLast();
      prefetch();
      inkDraw();
    }

    /* 只刷新界面（页码、章节、按钮），不加载图片——3D 模式下用 */
    function paintUI() {
      var l = spread * 2 + 1;
      var ztag = '';
      if (gl()) ztag = ' · ' + glZoom + '%';
      else if (zoom > 1) ztag = ' · ' + Math.round(zoom * 100) + '%';
      counter.textContent = '/ ' + book.pages + ztag;
      range.value = l;
      pageField.value = l;
      var ch = -1;
      for (var i = 0; i < book.chapters.length; i++) {
        if (book.chapters[i].page <= l) ch = i; else break;
      }
      chapterSel.value = String(ch);
      $('#rdPrev').disabled = busy || spread <= 0;
      $('#rdNext').disabled = busy || spread >= spans() - 1;
    }
    function saveLast() {
      try {
        localStorage.setItem('bioatlas.last', JSON.stringify({ id: book.id, spread: spread, t: Date.now() }));
      } catch (e) {}
    }

    /* 空闲时把前后两页预热进缓存：下一次翻页就是「已解码」状态，不会顿一下 */
    var pfT = 0;
    function prefetch() {
      clearTimeout(pfT);
      pfT = setTimeout(function () {
        if (!book) return;
        var n = [spread * 2 + 3, spread * 2 + 4, spread * 2 - 1, spread * 2 - 2];
        for (var i = 0; i < n.length; i++) {
          if (n[i] < 1 || n[i] > book.pages) continue;
          var im = new Image(); im.src = pageSrc(book, n[i]);
        }
      }, 260);
    }

    function setNav() {
      $('#rdPrev').disabled = busy || spread <= 0;
      $('#rdNext').disabled = busy || spread >= spans() - 1;
    }

    function flip(dir) {
      if (busy || !book) return;
      var session = readerSession;
      var G3 = gl();
      if (G3) {
        busy = true; setNav();
        if (!G3.flip(dir, function (k) { if (session !== readerSession) return; spread = k; busy = false; paintUI(); saveLast(); })) { busy = false; setNav(); }
        return;
      }
      var S = spans();
      if (dir > 0 && spread >= S - 1) return;
      if (dir < 0 && spread <= 0) return;
      busy = true; setNav();

      var k = spread;
      var frontP, backP, preP, preHalf, endP, endHalf;
      if (dir > 0) {
        frontP = 2 * k + 2; backP = 2 * k + 3;
        preHalf = 'right'; preP = 2 * k + 4;
        endHalf = 'left'; endP = 2 * k + 3;
      } else {
        frontP = 2 * k; backP = 2 * k + 1;
        preHalf = 'left'; preP = 2 * k - 1;
        endHalf = 'right'; endP = 2 * k;
      }

      Promise.all([srcFast(frontP), srcFast(backP), srcFast(preP)]).then(function (ss) {
      var srcF = ss[0], srcB = ss[1], srcPre = ss[2];
      return Promise.race([
        Promise.all([load(srcF), load(srcB), load(srcPre)]),
        new Promise(function (resolve) { setTimeout(resolve, 650); })
      ]).then(function (ready) {
        if (session !== readerSession) return;
        if (!ready || !ready.every(Boolean)) {
          spread = k + dir;
          busy = false;
          render();
          return;
        }

        var sfFimg = sfF.querySelector('img'), sfBimg = sfB.querySelector('img');
        sfFimg.src = srcF || BLANK;
        sfBimg.src = srcB || BLANK;

        /* 关键：先等薄片正反两面的图解码完成再开始动画。
           否则薄片刚显示时位图还没上来，会先露出旧图/空白一帧。 */
        return Promise.all([decoded(sfFimg), decoded(sfBimg)]).then(start);
      });

      function start() {
        if (session !== readerSession) return;
        var dur = reduced ? 1 : 420;
        bookEl.classList.add(dir > 0 ? 'turn-next' : 'turn-prev');
        sheet.classList.add('live');
        setImg(preHalf === 'right' ? imgR : imgL, srcPre);
        sheet.style.transition = 'none';
        sheet.style.transform = 'translateZ(2.5px) rotateY(' + (dir > 0 ? 0 : -180) + 'deg)';
        /* 强制回流，保证起始帧生效 */
        void sheet.offsetWidth;
        sheet.style.transition = 'transform ' + dur + 'ms cubic-bezier(.33,.72,.18,1)';
        requestAnimationFrame(function () {
          if (session !== readerSession) return;
          sheet.style.transform = 'translateZ(2.5px) rotateY(' + (dir > 0 ? -180 : 0) + 'deg)';
        });

        var done = false;
        var finish = function () {
          if (done || session !== readerSession) return; done = true;
          var endImg = endHalf === 'left' ? imgL : imgR;
          /* 用本轮已解码好的那张图（或矢量缓存），不再现取现解 */
          var cached = useVectorPage() ? VEC.cache[endP + '@' + vecW()] : null;
          var endSrc = cached || (dir > 0 ? srcB : srcF);

          /* 反闪关键：此刻薄片仍完整盖着落定页这一半。
             先把底层 img 换成新页并等它真正解码上屏，再撤掉薄片——
             这样永远不会出现「薄片已消失、底层还是旧页/空白」的那一帧。 */
          setImg(endImg, endSrc || pageSrc(book, endP));
          decoded(endImg).then(function () {
            requestAnimationFrame(function () {
              if (session !== readerSession) return;
              spread = k + dir;
              sheet.classList.remove('live');
              bookEl.classList.remove('turn-next', 'turn-prev');
              sheet.style.transition = 'none';
              busy = false;
              render();
              setNav();
            });
          });
        };
        sheet.addEventListener('transitionend', finish, { once: true });
        setTimeout(finish, dur + 220);
      }
      });
    }

    function jump(n) {
      if (!book || busy) return;
      n = Math.max(1, Math.min(book.pages, n | 0));
      var s = Math.floor((n - 1) / 2);
      if (s === spread) return;
      var session = readerSession, G4 = gl();
      if (G4) {
        /* 3D 摊开：等目标跨页两页贴图上屏后再同步计数器，避免「页码跳了、书还是旧页」 */
        busy = true; setNav();
        if (!G4.show(s, function () {
          if (session !== readerSession) return;
          spread = s; busy = false;
          zoom = 1; panx = 0; pany = 0; applyZoom();
          paintUI(); saveLast();
        })) { busy = false; paintUI(); }
        return;
      }
      spread = s;
      zoom = 1; panx = 0; pany = 0; applyZoom();
      render();
    }

    /* ---- 笔记：平面模式下的 SVG 笔迹层（叠在书页上，随缩放/平移自动一起变换） ----
       笔迹用「书页归一化坐标 [0,1]×[0,1]」存储，按页保存到 localStorage；
       渲染时画进 #rdBook 里的 <svg viewBox="0 0 1416 1000">，因为 SVG 在 #rdBook 内，
       所以书页放大/缩小时，笔迹会跟着文字一起放大、不会错位。 */
    var INK_COLOR = '#1f2937', INK_W = 4.2, INK_VBW = 1416, INK_VBH = 1000, INK_ERASE = 30;
    /* 与考试中心文档笔记同一套：6 色 / 3 档粗细 / 钢笔·荧光笔·橡皮 */
    var INK_W_MAP = { '2': 3.0, '3': 4.2, '4.6': 6.4 };
    var INK_PREF_KEY = 'bioatlas.ink.reader.pref';
    var inkColor = '#1f2937', inkSize = '3';
    var inkOn = false, inkTool = 'pen', inkSvg = null, inkData = {}, inkDraw1 = null, inkHistory = [], inkToolsOpen = false;
    (function () {
      try {
        var pr = JSON.parse(localStorage.getItem(INK_PREF_KEY) || 'null');
        if (pr && typeof pr === 'object') {
          if (pr.tool === 'pen' || pr.tool === 'marker' || pr.tool === 'eraser') inkTool = pr.tool;
          if (typeof pr.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(pr.color)) inkColor = pr.color;
          if (pr.size && INK_W_MAP[String(pr.size)]) inkSize = String(pr.size);
        }
      } catch (e) {}
    })();
    function inkSavePrefs() {
      try { localStorage.setItem(INK_PREF_KEY, JSON.stringify({ tool: inkTool, color: inkColor, size: inkSize })); } catch (e) {}
    }
    function inkMyWidth() { return INK_W_MAP[String(inkSize)] || INK_W; }
    function inkCurrent() {
      var w = inkMyWidth();
      if (inkTool === 'marker') return { c: inkColor, w: w * 2.7, m: 1 };
      return { c: inkColor, w: w, m: 0 };
    }
    function inkStoreKey() { return 'bioatlas.ink.' + (book ? book.id : ''); }
    function inkLoad() {
      inkHistory = [];
      try { inkData = JSON.parse(localStorage.getItem(inkStoreKey()) || '{}') || {}; } catch (e) { inkData = {}; }
      if (typeof inkData !== 'object') inkData = {};
    }
    function inkSave() {
      try { localStorage.setItem(inkStoreKey(), JSON.stringify(inkData)); } catch (e) {}
    }
    function inkSnapshot() {
      inkHistory.push(JSON.stringify(inkData));
      if (inkHistory.length > 30) inkHistory.shift();
      inkData = JSON.parse(inkHistory[inkHistory.length - 1]);
    }
    function inkUndo() {
      if (inkHistory.length < 2) return;
      inkHistory.pop();
      inkData = JSON.parse(inkHistory[inkHistory.length - 1]);
      inkSave(); inkDraw();
    }
    function inkPathD(st) {
      var p = st.p, n = p.length, d = '', i;
      if (!n) return '';
      d = 'M' + (p[0][0] * INK_VBW).toFixed(1) + ' ' + (p[0][1] * INK_VBH).toFixed(1);
      if (n === 1) return d + 'l.1.1';
      if (n === 2) return d + 'L' + (p[1][0] * INK_VBW).toFixed(1) + ' ' + (p[1][1] * INK_VBH).toFixed(1);
      for (i = 1; i < n - 1; i++) {
        var x = p[i][0] * INK_VBW, y = p[i][1] * INK_VBH;
        var nx = p[i + 1][0] * INK_VBW, ny = p[i + 1][1] * INK_VBH;
        d += 'Q' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + ((x + nx) / 2).toFixed(1) + ' ' + ((y + ny) / 2).toFixed(1);
      }
      d += 'L' + (p[n - 1][0] * INK_VBW).toFixed(1) + ' ' + (p[n - 1][1] * INK_VBH).toFixed(1);
      return d;
    }
    function inkNode(st) {
      var ns = 'http://www.w3.org/2000/svg';
      var path = document.createElementNS(ns, 'path');
      path.setAttribute('d', inkPathD(st));
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', st.c || INK_COLOR);
      path.setAttribute('stroke-width', String(st.w || INK_W));
      if (st.m) path.setAttribute('stroke-opacity', '0.38');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      return path;
    }
    function inkNotify3D() {
      if (window.Bio3D && window.Bio3D.redrawInk) {
        try { window.Bio3D.redrawInk(); } catch (e) {}
      }
    }
    function inkDraw() {
      if (inkSvg && book) {
        while (inkSvg.firstChild) inkSvg.removeChild(inkSvg.firstChild);
        var pages = [spread * 2 + 1, spread * 2 + 2];
        for (var k = 0; k < pages.length; k++) {
          var list = inkData[pages[k]] || [];
          for (var i = 0; i < list.length; i++) inkSvg.appendChild(inkNode(list[i]));
        }
      }
      inkNotify3D();
    }
    function inkPoint(e) {
      var r = bookEl.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))),
        y: Math.max(0, Math.min(1, (e.clientY - r.top) / (r.height || 1)))
      };
    }
    function inkCancel() {
      if (inkDraw1 && inkDraw1.path && inkDraw1.path.parentNode) inkDraw1.path.parentNode.removeChild(inkDraw1.path);
      inkDraw1 = null;
    }
    function inkDown(e) {
      if (!inkOn || !book || busy) return;
      if (e.button !== undefined && e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      var pt = inkPoint(e);
      if (inkToolsOpen) setInkToolsOpen(false);
      if (inkTool === 'eraser') {
        inkSnapshot();
        inkEraseAt(pt);
        inkDraw1 = { erasing: true, id: e.pointerId };
        try { inkSvg.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
      inkSnapshot();
      var cs = inkCurrent();
      var st = { c: cs.c, w: cs.w, m: cs.m, p: [[pt.x, pt.y]] };
      var path = inkNode(st);
      inkSvg.appendChild(path);
      inkDraw1 = { id: e.pointerId, st: st, path: path };
      try { inkSvg.setPointerCapture(e.pointerId); } catch (err) {}
    }
    function inkEraseAt(pt) {
      var pages = [spread * 2 + 1, spread * 2 + 2], changed = false;
      var rx = INK_ERASE / INK_VBW, ry = INK_ERASE / INK_VBH;
      for (var k = 0; k < pages.length; k++) {
        var list = inkData[pages[k]] || [];
        for (var i = list.length - 1; i >= 0; i--) {
          var ps = list[i].p, hit = false;
          for (var j = 0; j < ps.length; j++) {
            var dx = (ps[j][0] - pt.x) / rx, dy = (ps[j][1] - pt.y) / ry;
            if (dx * dx + dy * dy <= 1) { hit = true; break; }
          }
          if (hit) { list.splice(i, 1); changed = true; }
        }
        if (list.length) inkData[pages[k]] = list; else delete inkData[pages[k]];
      }
      if (changed) inkDraw();
      return changed;
    }
    function inkMove(e) {
      if (!inkDraw1) return;
      if (e.pointerId !== inkDraw1.id) return;
      e.preventDefault(); e.stopPropagation();
      var pt = inkPoint(e);
      if (inkDraw1.erasing) { inkEraseAt(pt); return; }
      var ps = inkDraw1.st.p, last = ps[ps.length - 1];
      if (Math.abs(pt.x - last[0]) < 0.002 && Math.abs(pt.y - last[1]) < 0.002) return;
      ps.push([pt.x, pt.y]);
      inkDraw1.path.setAttribute('d', inkPathD(inkDraw1.st));
    }
    function inkUp(e) {
      if (!inkDraw1) return;
      if (e && e.pointerId !== undefined && e.pointerId !== inkDraw1.id) return;
      if (inkDraw1.erasing) { inkSave(); inkDraw1 = null; return; }
      var st = inkDraw1.st;
      var page = (st.p[0][0] < 0.5) ? (spread * 2 + 1) : (spread * 2 + 2);
      if (!inkData[page]) inkData[page] = [];
      inkData[page].push(st);
      inkSave();
      inkDraw1 = null;
      inkNotify3D();
    }
    function applyInkUI() {
      if (!el) return;
      el.classList.toggle('ink-on', inkOn);
      var b = $('#rdInk');
      if (b) { b.classList.toggle('on', inkOn); b.setAttribute('aria-pressed', inkOn ? 'true' : 'false'); }
      var bar = $('#inkBar');
      if (bar) {
        bar.classList.toggle('show', inkOn);
        bar.classList.toggle('open', inkOn && inkToolsOpen);
        bar.setAttribute('aria-hidden', inkOn ? 'false' : 'true');
      }
      var pot = $('#inkPot');
      if (pot) pot.setAttribute('aria-expanded', (inkOn && inkToolsOpen) ? 'true' : 'false');
      var ts = el.querySelectorAll('#inkTray .dp-tool[data-tool]');
      for (var ti = 0; ti < ts.length; ti++) ts[ti].classList.toggle('on', ts[ti].getAttribute('data-tool') === inkTool);
      var ds = el.querySelectorAll('#inkColors .dp-dot');
      for (var di = 0; di < ds.length; di++) ds[di].classList.toggle('on', (ds[di].getAttribute('data-color') || '').toLowerCase() === inkColor.toLowerCase());
      var zs = el.querySelectorAll('#inkSizes .dp-size');
      for (var zi = 0; zi < zs.length; zi++) zs[zi].classList.toggle('on', String(zs[zi].getAttribute('data-size')) === String(inkSize));
      if (bar) bar.style.left = bar.style.left;   // 保持拖动位置
    }
    function setInkToolsOpen(on) {
      inkToolsOpen = !!on && inkOn;
      applyInkUI();
    }
    function setInk(on) {
      inkOn = !!on;
      inkToolsOpen = false;
      inkPending = null;
      if (inkOn) {
        inkLoad();
        applyInkUI();
        if (modeName === 'flat') {
          /* 平面：书页可见时量一次基准，SVG 笔迹层随缩放变换 */
          bookEl.setAttribute('data-base', String(bookEl.offsetHeight || 0));
          met.bw = 0; applyZoom();
        } else if (window.Bio3D && window.Bio3D.redrawInk) {
          /* 3D 摊开：直接在 3D 书页上画（canvas 贴图层），不切平面 */
          window.Bio3D.redrawInk();
        }
        inkDraw();
      } else {
        applyInkUI();
        inkNotify3D();
      }
    }
    function setInkTool(t) {
      inkTool = (t === 'eraser' || t === 'marker') ? t : 'pen';
      inkSavePrefs();
      applyInkUI();
    }
    function setInkColor(c) {
      if (typeof c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(c)) return;
      inkColor = c;
      if (inkTool === 'eraser') inkTool = 'pen';
      inkSavePrefs();
      applyInkUI();
    }
    function setInkSize(sz) {
      if (!INK_W_MAP[String(sz)]) return;
      inkSize = String(sz);
      inkSavePrefs();
      applyInkUI();
    }

    /* ---- 3D 书页笔记接口（scene3d.js 调用）：坐标统一用书页归一化 [0,1]×[0,1]，x<0.5 为左页 ---- */
    var inkPending = null;
    function inkInfo() { var cs = inkCurrent(); return { on: inkOn, tool: inkTool, c: cs.c, w: cs.w, m: cs.m }; }
    function inkStrokes(pageNo) { return inkData[pageNo] || []; }
    function inkBegin(pageNo, x, y) {
      inkSnapshot();
      if (inkToolsOpen) setInkToolsOpen(false);
      var cs = inkCurrent();
      inkPending = { page: pageNo, st: { c: cs.c, w: cs.w, m: cs.m, p: [[x, y]] } };
      return inkPending.st;
    }
    function inkExtend(x, y) {
      if (!inkPending) return;
      var ps = inkPending.st.p, last = ps[ps.length - 1];
      if (Math.abs(x - last[0]) < 0.0015 && Math.abs(y - last[1]) < 0.0015) return;
      ps.push([x, y]);
    }
    function inkEnd() {
      if (!inkPending) return;
      var page = inkPending.page, st = inkPending.st;
      if (!inkData[page]) inkData[page] = [];
      inkData[page].push(st);
      inkPending = null;
      inkSave();
      inkNotify3D();
    }
    function inkCancelStroke() { inkPending = null; }
    function inkEraseStart() { inkSnapshot(); }
    function inkEraseMove(x, y) { inkEraseAt({ x: x, y: y }); }
    function inkEraseEnd() { inkSave(); inkNotify3D(); }


    function open(id, viaGl, page) {
      var b = (D.books || []).filter(function (x) { return x.id === id; })[0];
      if (!b) return;
      init();
      cancelPageWork();
      book = b;
      titleEl.textContent = b.title;
      subEl.textContent = b.subtitle || ('人教版 · 共 ' + b.pages + ' 页');
      // 章节可从任意面板打开，3D 尚未就绪时先显示平面书页。
      modeName = window.Bio3D && window.Bio3D.ok ? 'spread' : 'flat';
      spread = Math.floor((Math.max(1, Math.min(b.pages, page || 1)) - 1) / 2);
      zoom = 1; panx = 0; pany = 0; glZoom = 100;
      range.min = 1; range.max = b.pages;
      pageField.max = b.pages;
      chapterSel.innerHTML = '<option value="-1">封面与前言</option>' + b.chapters.map(function (c, i) {
        return '<option value="' + i + '">' + c.title + ' · p' + c.page + '</option>';
      }).join('');
      tocList.innerHTML = b.chapters.map(function (c, i) {
        return '<div class="toc-item" data-p="' + c.page + '">' + c.title + '<small>p' + c.page + '</small></div>';
      }).join('');
      busy = false;
      el.classList.toggle('is-gl', modeName !== 'flat');
      if (wrap) wrap.style.display = (modeName === 'flat') ? '' : 'none';
      inkOn = false; inkToolsOpen = false;
      applyInkUI();
      if (inkOn) inkDraw();
      syncModes();
      el.classList.add('open');
      document.body.classList.add('reading');
      el.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      if (viaGl) {
        paintUI(); saveLast();
        // 打开动画早于控件挂载，重用已有缓存并重新同步加载状态。
        window.Bio3D.show(spread);
        return;
      }
      var G5 = gl();
      if (G5) { G5.enter(book, spread, modeName); paintUI(); saveLast(); return; }
      render();
      var session = readerSession;
      requestAnimationFrame(function () {
        if (session !== readerSession) return;
        var base = bookEl.offsetHeight || 0;   /* offsetHeight 不受 transform 影响 */
        bookEl.setAttribute('data-base', String(base));
        met.bw = 0;               /* 重新量基准 */
        bookEl.classList.remove('zoomed');
        applyZoom();
      });
    }

    function close() {
      if (window.Bio3D && window.Bio3D.ok) window.Bio3D.leave();
      var busyTip = $('#glBusy'); if (busyTip) busyTip.classList.remove('on');
      cancelPageWork();
      inkPending = null;
      inkCancel();
      el.classList.remove('open');
      el.classList.remove('ink-on');
      inkOn = false; inkToolsOpen = false;
      var inkBarEl = $('#inkBar'); if (inkBarEl) { inkBarEl.classList.remove('show'); inkBarEl.classList.remove('open'); inkBarEl.setAttribute('aria-hidden', 'true'); }
      document.body.classList.remove('reading');
      el.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      tocPanel.classList.remove('on');
      book = null;
      if (window.Bio3D && window.Bio3D.ok) window.Bio3D.panel(document.body.dataset.panel === '0');
    }

    function init() {
      if (live) return; live = true;
      el = $('#reader'); if (!el) return;
      bookEl = $('#rdBook'); wrap = $('#rdWrap');
      imgL = $('#rdLeft'); imgR = $('#rdRight');
      sheet = $('#rdSheet'); sfF = $('.sf-front', sheet); sfB = $('.sf-back', sheet);
      counter = $('#rdCounter'); range = $('#rdRange'); chapterSel = $('#rdChapter');
      pageStatus = document.createElement('button');
      pageStatus.type = 'button'; pageStatus.hidden = true; pageStatus.id = 'rdStatus';
      pageStatus.setAttribute('aria-live', 'polite');
      pageStatus.addEventListener('click', function () {
        if (!book || busy) return;
        if (gl()) gl().show(spread);
        else render();
      });
      el.appendChild(pageStatus);
      pageField = document.createElement('input');
      pageField.id = 'rdPage'; pageField.type = 'number'; pageField.min = 1;
      pageField.setAttribute('aria-label', '跳到页码');
      counter.before(pageField);
      pageField.addEventListener('focus', function () { pageField.select(); });
      pageField.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pageField.blur(); } });
      pageField.addEventListener('change', function () {
        if (pageField.value) jump(+pageField.value);
        pageField.value = spread * 2 + 1;
      });
      titleEl = $('#rdTitle'); subEl = $('#rdSub');
      tocList = $('#rdTocList'); tocPanel = $('#rdTocPanel');
      /* 打开书籍时根据 3D 场景就绪状态选择阅读模式。 */
      setMode('spread');
      var modes = $('#rdModes');
      if (modes) modes.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (b) setMode(b.getAttribute('data-m'));
      });

      $('#rdClose').addEventListener('click', close);
      $('#rdNext').addEventListener('click', function () { flip(1); });
      $('#rdPrev').addEventListener('click', function () { flip(-1); });
      $('#rdZoomIn').addEventListener('click', function () { zoomBy(0.4); });
      $('#rdZoomOut').addEventListener('click', function () { zoomBy(-0.4); });
      range.addEventListener('input', function () { jump(parseInt(range.value, 10)); });
      chapterSel.addEventListener('change', function () {
        var c = book.chapters[parseInt(chapterSel.value, 10)];
        jump(c ? c.page : 1);
      });
      $('#rdToc').addEventListener('click', function () { tocPanel.classList.toggle('on'); });
      $('#rdTocClose').addEventListener('click', function () { tocPanel.classList.remove('on'); });
      tocList.addEventListener('click', function (e) {
        var it = e.target.closest('.toc-item');
        if (!it) return;
        jump(parseInt(it.getAttribute('data-p'), 10));
        tocPanel.classList.remove('on');
      });

      /* ---- 笔记工具绑定 ---- */
      inkSvg = $('#rdInkSvg');
      /* 批注默认关闭：每次打开书都是只读状态，用户点「✎ 笔记」后才进入书写 */
      inkOn = false; inkToolsOpen = false;
      applyInkUI();
      $('#rdInk').addEventListener('click', function (ev) { ev.stopPropagation(); setInk(!inkOn); });
      var wbBtn = $('#rdWb');
      if (wbBtn) wbBtn.addEventListener('click', function (ev) { ev.stopPropagation(); if (window.BioShelf && window.BioShelf.openWhiteboard) window.BioShelf.openWhiteboard(); });
      var potBtn = $('#inkPot');
      if (potBtn) {
        potBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (potBtn.__dragAt && Date.now() - potBtn.__dragAt < 450) return;
          setInkToolsOpen(!inkToolsOpen);
        });
        if (window.BioShelf && window.BioShelf.enablePotDrag) {
          try { window.BioShelf.enablePotDrag(potBtn, $('#inkBar'), el, 190); } catch (err) {}
        }
      }
      var inkTray = $('#inkTray');
      if (inkTray) {
        inkTray.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
          if (!b) return;
          var tool = b.getAttribute('data-tool');
          if (tool) { setInkTool(tool); return; }
          var col = b.getAttribute('data-color');
          if (col) { setInkColor(col); return; }
          var sz = b.getAttribute('data-size');
          if (sz) { setInkSize(sz); return; }
          if (b.id === 'inkUndo') { inkUndo(); return; }
          if (b.id === 'inkClear') {
            inkSnapshot();
            var pages = [spread * 2 + 1, spread * 2 + 2];
            pages.forEach(function (p) { delete inkData[p]; });
            inkSave(); inkDraw();
            return;
          }
          if (b.id === 'inkClose') { setInk(false); return; }
        });
      }
      if (inkSvg) {
        inkSvg.addEventListener('pointerdown', inkDown);
        inkSvg.addEventListener('pointermove', inkMove);
        inkSvg.addEventListener('pointerup', inkUp);
        inkSvg.addEventListener('pointercancel', inkUp);
        inkSvg.addEventListener('lostpointercapture', inkUp);
      }

      // 滚轮缩放：以鼠标所在点为锚，放大后内容仍在指针下，接着拖就顺手
      wrap.addEventListener('wheel', function (e) {
        if (!book) return;
        e.preventDefault();
        var rect = wrap.getBoundingClientRect();
        var cx = e.clientX - rect.left - rect.width / 2;
        var cy = e.clientY - rect.top - rect.height / 2;
        var old = zoom;
        var z = Math.max(1, Math.min(maxZoom(), Math.round((zoom + (e.deltaY < 0 ? 0.16 : -0.16)) * 100) / 100));
        if (z === old) return;
        panx = cx - (cx - panx) * (z / old);
        pany = cy - (cy - pany) * (z / old);
        zoom = z;
        if (zoom === 1) { panx = 0; pany = 0; }
        applyZoom(true);
      }, { passive: false });

      // 双击：1× ↔ 2.4×
      wrap.addEventListener('dblclick', function () {
        if (!book || inkOn) return;
        if (zoom > 1.05) { zoom = 1; panx = 0; pany = 0; }
        else { zoom = Math.min(maxZoom(), 2.4); }
        applyZoom(true);
      });

      // 双指捏合缩放
      var pinch0 = 0, zoom0 = 1;
      var dist2 = function (t) {
        var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
        return Math.sqrt(dx * dx + dy * dy) || 1;
      };
      wrap.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) { inkCancel(); pinch0 = dist2(e.touches); zoom0 = zoom; }
      }, { passive: true });
      wrap.addEventListener('touchmove', function (e) {
        if (e.touches.length === 2 && pinch0) {
          if (e.cancelable) e.preventDefault();
          zoom = Math.max(1, Math.min(maxZoom(), zoom0 * dist2(e.touches) / pinch0));
          if (zoom === 1) { panx = 0; pany = 0; }
          bookEl.classList.remove('zooming');
          bookEl.classList.toggle('zoomed', zoom > 1);
          clampPan();
          requestPaint();
          if (book) label();
        }
      }, { passive: false });
      wrap.addEventListener('touchend', function (e) {
        if (e.touches.length < 2 && pinch0) {
          pinch0 = 0;
          /* 捏合结束：走一遍 applyZoom —— 刷新百分比，并让矢量本(七上)按新倍率重渲，放大后依然锐利 */
          applyZoom(true);
        } else if (e.touches.length < 2) { pinch0 = 0; }
      }, { passive: true });

      // 拖动平移（放大后）：绑到整个可视区而非书页，鼠标按住任意空白处都能拖
      var dragging = false, dragId = null, sx = 0, sy = 0, px = 0, py = 0;
      wrap.addEventListener('pointerdown', function (e) {
        if (zoom <= 1 || busy || inkOn) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;  // 仅左键
        e.preventDefault();                       // 阻止浏览器原生图片拖影/选中文字
        dragging = true; dragId = e.pointerId;
        sx = e.clientX; sy = e.clientY; px = panx; py = pany;
        bookEl.classList.remove('zooming');       // 取消缩放过渡，拖动立刻跟手
        clearTimeout(applyZoom._t);
        bookEl.classList.add('dragging');
        wrap.classList.add('dragging');
        try { wrap.setPointerCapture(e.pointerId); } catch (err) {}  // 某些环境无活动指针时忽略
      });
      wrap.addEventListener('pointermove', function (e) {
        if (!dragging || e.pointerId !== dragId) return;
        panx = px + (e.clientX - sx);
        pany = py + (e.clientY - sy);
        clampPan();
        requestPaint();
      });
      var stopDrag = function (e) {
        if (!dragging) return;
        dragging = false; dragId = null;
        bookEl.classList.remove('dragging');
        wrap.classList.remove('dragging');
        if (wrap.hasPointerCapture && wrap.hasPointerCapture(e.pointerId)) wrap.releasePointerCapture(e.pointerId);
        if (book) label();
      };
      wrap.addEventListener('pointerup', stopDrag);
      wrap.addEventListener('pointercancel', stopDrag);
      wrap.addEventListener('lostpointercapture', stopDrag);

      // 窗口尺寸变化后重新量基准
      window.addEventListener('resize', function () {
        if (!book || gl()) return;
        bookEl.setAttribute('data-base', String(bookEl.offsetHeight));
        measure();
        clampPan();
        paint();
      });

      // 键盘
      document.addEventListener('keydown', function (e) {
        if (!el.classList.contains('open')) return;
        if (e.key === 'Escape') { close(); return; }
        if (editing(e)) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); flip(1); }
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); flip(-1); }
      });

      // 触摸滑动（未放大时）
      var tx = 0, ty = 0, tt = 0;
      wrap.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1 || zoom > 1 || inkOn) return;
        tx = e.touches[0].clientX; ty = e.touches[0].clientY; tt = Date.now();
      }, { passive: true });
      wrap.addEventListener('touchend', function (e) {
        if (zoom > 1 || inkOn) return;
        var t = e.changedTouches[0];
        var dx = t.clientX - tx, dy = t.clientY - ty;
        if (Date.now() - tt > 700) return;
        if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) flip(dx < 0 ? 1 : -1);
      }, { passive: true });
    }

    /* WebGL 场景加载完成后接上回调 */
    function glReady() {
      syncModes();
      var G = window.Bio3D;
      if (!G || !G.ok) return;
      G.onOpened = function (id) { open(id, true); };
      G.onFlip = function (k) { spread = k; busy = false; paintUI(); saveLast(); };
      G.onWait = function (on, failed) {
        status(failed ? '书页未能载入，点此重试' : on ? '正在读取书页…' : '', failed);
      };
      G.onZoom = function (p) {
        glZoom = p;
        if (book && gl()) counter.textContent = '/ ' + book.pages + ' · ' + p + '%';
      };
      if (book && modeName !== 'flat') setMode(modeName);
    }
    return {
      open: open, close: close, init: init, jump: jump, setMode: setMode, glReady: glReady,
      setInk: setInk, isInkOn: function () { return inkOn; }, setInkTool: setInkTool,
      inkInfo: inkInfo, inkStrokes: inkStrokes, inkBegin: inkBegin, inkExtend: inkExtend,
      inkEnd: inkEnd, inkCancelStroke: inkCancelStroke, inkEraseStart: inkEraseStart,
      inkEraseMove: inkEraseMove, inkEraseEnd: inkEraseEnd,
      mode: function () { return modeName; },
      current: function () { return book ? book.id : null; }
    };
  })();

  window.BioApp = { reader: Reader };

  /* Service Worker：线上（HTTPS）二次访问时直接命中本地缓存，翻过的书页不再重新下载 */
  try {
    if (location.protocol === 'https:' && 'serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
          if (reg && reg.update) reg.update().catch(function () {});
        }).catch(function () {});
      });
    }
  } catch (e) {}
  /* ---------------- 3D 模块按需加载与就绪等待 ---------------- */
  /* 首屏只加载当前面板所需场景；three.js 走 CDN（失败回退本地 vendor），避免阻塞页面主体 UI */
  var MOD3D = {
    0: { file: 'scene3d.js?v=43', name: '3D 书桌' },
    1: { file: 'lab3d.js?v=13', name: '3D 实验室' },
    2: { file: 'models3d.js?v=24', name: '3D 模型库' }
  };
  var load3dState = {};
  function load3dEl(k) {
    if (k === 0) return $('#glBusy');
    if (k === 1) return $('#labLoad');
    return $('#modelLoad');
  }
  function load3dMsg(k, text) {
    var el = load3dEl(k); if (!el) return;
    if (k === 0) {
      var sp = el.querySelector('span'); if (sp) sp.textContent = text;
      el.classList.remove('retry');
      el.classList.add('on');
    } else { el.classList.remove('off'); el.textContent = text; }
  }
  var load3dTimer = {}, load3dSeq = {}, load3dTry = {};
  function bindLoadRetry(k) {
    var el = load3dEl(k);
    if (el && !el.__retry) {
      el.__retry = true;
      el.style.pointerEvents = 'auto';
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        if (load3dState[k] === 'error') { load3dTry[k] = 0; load3D(k, true); }
      });
    }
  }
  function prefetch3D() {
    [1, 2].forEach(function (k) {
      if (load3dState[k]) return;
      try { fetch('./' + MOD3D[k].file).then(function () {}).catch(function () {}); } catch (e) {}
    });
  }
  function load3D(k, force) {
    k = +k;
    if (!MOD3D[k]) return;
    if (load3dState[k] === 'loading' || load3dState[k] === 'ok') return;
    load3dState[k] = 'loading';
    var seq = (load3dSeq[k] = (load3dSeq[k] || 0) + 1);
    var attempt = (load3dTry[k] = (load3dTry[k] || 0) + 1);
    load3dMsg(k, '正在加载 ' + MOD3D[k].name + '…');
    var url = './' + MOD3D[k].file + (force || attempt > 1 ? '&r=' + Date.now() : '');
    var _t0 = Date.now();
    dbg('load3D start ' + MOD3D[k].file + ' try ' + attempt);
    var settled = false;
    function fail(msg) {
      if (settled || seq !== load3dSeq[k]) return;
      settled = true;
      clearTimeout(load3dTimer[k]);
      dbg('load3D fail ' + MOD3D[k].file + ' ' + (Date.now() - _t0) + 'ms: ' + msg);
      load3dState[k] = 'error';
      if (attempt < 2) {
        load3dMsg(k, '加载较慢，正在重试…');
        setTimeout(function () {
          if (seq !== load3dSeq[k]) return;
          load3dState[k] = 'error';
          load3D(k, true);
        }, 700);
        return;
      }
      load3dMsg(k, '加载失败，点此重试');
      load3dEl(k)?.classList.add('retry');
      bindLoadRetry(k);
    }
    // 超时后保持同一轮 import 可用，避免重复初始化两个场景和渲染循环。
    load3dTimer[k] = setTimeout(function () {
      if (seq !== load3dSeq[k] || settled) return;
      load3dMsg(k, '加载较慢，点此重新载入');
      var el = load3dEl(k);
      if (el) {
        el.classList.add('retry');
        el.onclick = function () { if (seq === load3dSeq[k] && !settled) location.reload(); };
      }
    }, 20000);
    import(url).then(function () {
      if (settled || seq !== load3dSeq[k]) return;
      settled = true;
      clearTimeout(load3dTimer[k]);
      dbg('load3D ok ' + MOD3D[k].file + ' ' + (Date.now() - _t0) + 'ms');
      load3dState[k] = 'ok';
      var stageTip = load3dEl(k); if (stageTip) { stageTip.onclick = null; stageTip.classList.remove('retry'); }
      if (k === 0) { var el0 = load3dEl(0); if (el0) el0.classList.remove('on'); }
      try { document.dispatchEvent(new CustomEvent('bio3d-ready', { detail: { panel: k } })); } catch (e) {}
      if (k === 0) {
        setTimeout(prefetch3D, 1800);
      }
    }).catch(function (err) {
      fail((err && (err.message || err.name)) || String(err));
    });
  }
  function whenReady(prop, cb) {
    // 只在相应模块完成初始化后接入，无需持续轮询未访问的面板。
    function attach() {
      var mod = window[prop];
      if (!mod) return;
      document.removeEventListener('bio3d-ready', attach);
      cb(mod.ok ? mod : null);
    }
    document.addEventListener('bio3d-ready', attach);
    attach();
  }

  /* ---------------- 3D 虚拟实验室 ---------------- */
  var LabCtl = (function () {
    var list = $('#labList'), detail = $('#labDetail'), chip = $('#labStepChip'),
        load = $('#labLoad'), tip = $('#labTip'),
        nowEl = $('#labNow'), subEl = $('#labNowSub'), pick = $('#labPick'),
        prevBtn = $('#labPrev'), nextBtn = $('#labNext');
    var cur = 0, mod = null, active = false, open = false;
    var demo = false, demoT = 0, demoStep = 0;
    function stepCount() { var e = (D.experiments || [])[cur]; return ((e && e.steps) || []).length || 1; }
    function stepUI(k) {
      var lis = $$('.ld-steps li', detail);
      lis.forEach(function (x, i) { x.classList.toggle('on', i === k); });
      demoStep = k;
      if (chip) {
        var li = lis[k], txt = li ? li.textContent : ('');
        chip.textContent = '步骤 ' + (k + 1) + ' / ' + (lis.length || 1) + (txt ? ' · ' + txt.replace(/^\s*\d+\.\s*/, '').split('：')[0].slice(0, 20) : '');
      }
    }
    function stopDemoTimer() { if (demoT) { clearInterval(demoT); demoT = 0; } }
    function startDemoTimer() {
      stopDemoTimer();
      if (!demo || !active || !mod) return;
      demoT = setInterval(function () {
        if (!demo || !active || !mod) return;
        if (document.body.dataset.panel !== '1') return;
        goStep(demoStep + 1);
      }, 3600);
    }
    function stepText(k) {
      var e = (D.experiments || [])[cur];
      return ((e && e.steps) || [])[k] || '';
    }
    function focusStep(k) {
      if (!mod) return;
      if (mod.focusStep) mod.focusStep(stepText(k), k);
      else mod.focusAt(k);
    }
    function goStep(k) {
      var n = stepCount(); k = ((k % n) + n) % n;
      stepUI(k);
      focusStep(k);
      if (demo) startDemoTimer();
    }
    function setDemo(on) {
      demo = !!on;
      var b = $('#labDemo');
      if (b) {
        b.classList.toggle('on', demo);
        b.setAttribute('aria-label', demo ? '暂停自动演示' : '自动演示');
        b.setAttribute('title', demo ? '暂停自动演示' : '自动演示');
        b.textContent = demo ? '❚❚' : '▶';
      }
      if (demo) { goStep(active ? demoStep : 0); startDemoTimer(); }
      else { stopDemoTimer(); if (mod && mod.clearFocus) mod.clearFocus(); }
    }

    function exps() { return D.experiments || []; }
    function closeList() {
      open = false;
      if (list) list.classList.remove('open');
      if (pick) pick.setAttribute('aria-expanded', 'false');
    }
    function renderList() {
      if (!list) return;
      list.innerHTML = exps().map(function (e, i) {
        return '<button type="button" role="option" class="model-item' + (i === cur ? ' on' : '') + '" data-i="' + i + '" aria-selected="' + (i === cur ? 'true' : 'false') + '">' +
          '<b>' + e.name + '</b><small>' + (e.chapter || e.category || '') + '</small></button>';
      }).join('');
    }
    function paintNav() {
      var arr = exps(), e = arr[cur]; if (!e) return;
      if (nowEl) nowEl.textContent = e.name;
      if (subEl) subEl.textContent = (cur + 1) + ' / ' + arr.length;
    }

    function paint(i) {
      var e = (D.experiments || [])[i]; if (!e) return;
      cur = i;
      var tools = (e.tools || []).map(function (t) { return '<span class="tag">' + t + '</span>'; }).join('');
      var mats = (e.materials || []).map(function (t) { return '<span class="tag">' + t + '</span>'; }).join('');
      var steps = (e.steps || []).map(function (s, k) { return '<li data-k="' + k + '">' + s + '</li>'; }).join('');
      var eqIds = (e.equipment || []);
      var eqs = (D.equipment3D || []).map(function (q) {
        var on = eqIds.indexOf(q.id) >= 0 || (e.tools || []).some(function (t) { return t.indexOf(q.name) >= 0 || q.name.indexOf(t) >= 0; });
        return '<div class="eq-card' + (on ? ' on' : '') + '" title="' + (q.description || '') + '">' +
          '<span class="eq-ic">' + (q.emoji || '🔬') + '</span><b>' + q.name + '</b></div>';
      }).join('');
      detail.innerHTML =
        '<div class="ld-head">' +
          '<span class="ld-h-ic">' + (e.icon || '🧪') + '</span>' +
          '<div><h3>' + e.name + '</h3><div class="ld-tags">' +
            '<span class="tag g">' + (e.chapter || '') + '</span>' +
            '<span class="tag">' + (e.category || '') + '</span>' +
          '</div></div>' +
        '</div>' +
        (e.objective ? '<div class="ld-sec"><h4>实验目的</h4><p>' + e.objective + '</p></div>' : '') +
        (tools ? '<div class="ld-sec"><h4>实验器材</h4><div class="ld-tags">' + tools + '</div></div>' : '') +
        (mats ? '<div class="ld-sec"><h4>实验材料</h4><div class="ld-tags">' + mats + '</div></div>' : '') +
        (steps ? '<div class="ld-sec"><h4>实验步骤 <small style="color:var(--paper-dim);font-weight:400">· 点击步骤定位器材</small></h4><ol class="ld-steps">' + steps + '</ol></div>' : '') +
        (e.observation ? '<div class="ld-sec"><h4>观察与现象</h4><p>' + e.observation + '</p></div>' : '') +
        (e.notes ? '<div class="ld-sec"><h4>注意事项</h4><p>' + e.notes + '</p></div>' : '') +
        '<div class="equip"><h4>实验台上的器具</h4><div class="equip-grid">' + eqs + '</div></div>';

      $$('.ld-steps li', detail).forEach(function (li) {
        li.addEventListener('click', function () {
          goStep(parseInt(li.getAttribute('data-k'), 10));
        });
      });
      stepUI(0);
      if (mod) { mod.setExperiment(e.id); focusStep(0); }
      if (demo) startDemoTimer();
      renderList(); paintNav(); closeList();
    }

    var labBound = false;
    function bindButtons() {
      if (labBound) return; labBound = true;
      var prev = $('#labFocusPrev'), next = $('#labFocusNext'), auto = $('#labAuto'), reset = $('#labReset'), demoBtn = $('#labDemo');
      if (prev) prev.addEventListener('click', function () { if (mod) goStep(demoStep - 1); });
      if (next) next.addEventListener('click', function () { if (mod) goStep(demoStep + 1); });
      if (auto) auto.addEventListener('click', function () {
        if (!mod) return;
        var on = !mod.autoRotate(); mod.setAutoRotate(on); auto.classList.toggle('on', on);
      });
      if (reset) reset.addEventListener('click', function () { if (mod) mod.resetView(); });
      if (demoBtn) demoBtn.addEventListener('click', function () { setDemo(!demo); });
    }

    function attach(m) {
      mod = m;
      if (!mod) { if (load) load.textContent = '当前设备不支持 WebGL，3D 实验台暂不可用，可阅读右侧图文步骤。'; return; }
      if (load) load.classList.add('off');
      bindButtons();
      var a = $('#labAuto'); if (a && mod.autoRotate && mod.autoRotate()) a.classList.add('on');
      var e = (D.experiments || [])[cur];
      if (e) { mod.setExperiment(e.id); focusStep(0); }
      active = document.body.dataset.panel === '1'; mod.setActive(active); if (active) mod.resize();
    }

    function init() {
      if (!detail || !exps().length) return;
      renderList(); paintNav();
      if (list) list.addEventListener('click', function (e) {
        var it = e.target.closest('.model-item'); if (!it) return;
        paint(parseInt(it.getAttribute('data-i'), 10));
      });
      if (pick) pick.addEventListener('click', function (e) {
        e.stopPropagation();
        open = !open;
        if (list) list.classList.toggle('open', open);
        pick.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open && list) {
          var sel = $('.model-item.on', list);
          if (sel && sel.scrollIntoView) { try { sel.scrollIntoView({ block: 'nearest' }); } catch (err) {} }
        }
      });
      document.addEventListener('pointerdown', function (e) {
        if (!open || !list) return;
        if (e.target.closest && (e.target.closest('#labList') || e.target.closest('#labPick'))) return;
        closeList();
      });
      if (prevBtn) prevBtn.addEventListener('click', function () { var n = exps().length; if (n) paint((cur - 1 + n) % n); });
      if (nextBtn) nextBtn.addEventListener('click', function () { var n = exps().length; if (n) paint((cur + 1) % n); });
      bindButtons();
      paint(cur);
      whenReady('BioLab3D', attach);
    }

    return {
      init: init,
      show: function (i) { var n = exps().length; if (n) paint(((i | 0) % n + n) % n); },
      setActive: function (on) {
        active = !!on;
        if (mod) { mod.setActive(active); if (active) mod.resize(); }
        if (active && demo) startDemoTimer(); else stopDemoTimer();
      }
    };
  })();

  /* ---------------- 生物模型库（3D） ---------------- */
  var ModelCtl = (function () {
    var side = $('.model-side'), list = $('#modelList'), partBox = $('#modelPartInfo'), load = $('#modelLoad'),
        nowEl = $('#modelNow'), subEl = $('#modelNowSub'), pick = $('#modelPick'),
        prevBtn = $('#modelPrev'), nextBtn = $('#modelNext');
    var infoBox = null, cur = 0, mod = null, active = false, defs = [], styleBtn = null;
    function applyStyleBtn() {
      if (!styleBtn) return;
      var p = !!(mod && mod.style && mod.style() === 'paint');
      styleBtn.classList.toggle('on', p);
      styleBtn.setAttribute('aria-pressed', p ? 'true' : 'false');
      styleBtn.title = p ? '切回精细 3D 风格' : '切换手绘风格';
    }
    var view = { tab: 'cat', vol: '', cat: '', query: '' };

    function buildDefs() {
      if (mod && mod.models) defs = mod.models;
      else defs = (D.models || []).map(function (m, i) {
        return { id: m.id || ('m' + i), name: m.name, cat: m.cat || m.category || '', icon: m.icon || m.emoji || '🧬', book: m.book || '', desc: m.desc || '', parts: (m.keyParts || []).map(function (k) { return { loc: k, desc: '' }; }) };
      });
    }
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function parseBook(book) {
      var s = book || '', k = s.indexOf(' · ');
      var vol = k >= 0 ? s.slice(0, k) : (s || '未分册');
      var ch = k >= 0 ? s.slice(k + 3) : '';
      ch = ch.replace(/^第[一二三四五六七八九十]+单元\s*/, '');
      return { vol: vol, chapter: ch || '其他内容' };
    }
    var VOL_ORDER = { '七上': 1, '七下': 2, '八上': 3, '八下': 4 };
    function sortVols(a, b) {
      return (VOL_ORDER[a] || 99) - (VOL_ORDER[b] || 99) || a.localeCompare(b, 'zh');
    }

    function closeList() {
      view.open = false;
      list.classList.remove('open'); list.innerHTML = '';
      pick.setAttribute('aria-expanded', 'false'); pick.focus({preventScroll:true});
    }
    function openList() {
      view.open = true;
      list.classList.add('open');
      pick.setAttribute('aria-expanded', 'true');
      renderPicker();
      var on = $('.mp-row.on', list);
      if (on) on.scrollIntoView({block:'nearest'});
      if (!matchMedia('(pointer: coarse)').matches) $('input',list).focus({preventScroll:true});
    }
    function renderResults() {
      var query = view.query.toLowerCase().trim(), n = 0;
      $('.mp-body',list).innerHTML = defs.map(function (m,i) {
        var book = parseBook(m.book);
        if (query) {
          if (![m.name, m.book, m.cat, m.id].join(' ').toLowerCase().includes(query)) return '';
        } else if (view.tab === 'book' ? view.vol && book.vol !== view.vol :
                   view.cat && view.cat !== '__all' && m.cat !== view.cat) return '';
        n++;
        return '<button type="button" class="mp-row'+(cur===i?' on':'')+'" data-mp-act="pick" data-i="'+i+'" aria-pressed="'+(cur===i)+'">' +
          '<span class="mp-row-ico" aria-hidden="true"><img src="assets/model-previews/'+encodeURIComponent(m.id)+'.webp" loading="lazy" alt=""></span>' +
          '<span class="mp-row-main"><b>'+esc(m.name)+'</b><small title="'+esc(m.book)+'">'+esc(m.book)+'</small></span>' +
          '<span class="mp-check">'+(cur===i?'✓':'')+'</span></button>';
      }).join('') || '<div class="mp-empty">没有找到模型，请换个关键词。</div>';
      $('.mp-foot span',list).textContent = '显示 '+n+' / '+defs.length+' 个模型';
    }
    function renderPicker() {
      if (!list || !view.open) return;
      var byBook = view.tab === 'book';
      var filters = Array.from(new Set(defs.map(function (m) {return byBook ? parseBook(m.book).vol : m.cat;}))).filter(Boolean);
      if (byBook) filters.sort(sortVols);
      var selected = byBook ? view.vol : view.cat === '__all' ? '' : view.cat;
      list.innerHTML = '<div class="mp-card">' +
        '<div class="mp-head"><div class="mp-tabs">' +
          '<button type="button" class="mp-tab'+(!byBook?' on':'')+'" aria-pressed="'+!byBook+'" data-mp-act="tab" data-tab="cat">按类别</button>' +
          '<button type="button" class="mp-tab'+(byBook?' on':'')+'" aria-pressed="'+byBook+'" data-mp-act="tab" data-tab="book">按教材</button>' +
          '</div><button type="button" class="mp-close" data-mp-act="close" aria-label="关闭选择面板">✕</button></div>' +
        '<div class="mp-search"><input type="search" aria-label="搜索全部模型" value="'+esc(view.query)+'" placeholder="搜索全部模型、章节或教材"></div>' +
        '<div class="mp-filters">'+[''].concat(filters).map(function (f) {
          return '<button type="button" data-mp-act="filter" data-filter="'+esc(f)+'" aria-pressed="'+(f===selected&&!view.query)+'">'+esc(f||'全部')+'</button>';
        }).join('')+'</div><div class="mp-body"></div>' +
        '<div class="mp-foot"><span aria-live="polite"></span><span>当前 · '+esc(defs[cur]?.name)+'</span></div></div>';
      renderResults();
    }
    function paintNow() {
      var m = defs[cur]; if (!m) return;
      if (nowEl) nowEl.textContent = m.name;
      if (subEl) {
        const asset = $('#modelCanvas').dataset.asset;
        subEl.textContent = (cur + 1) + ' / ' + defs.length + (asset === 'glb' ? ' · 精细版' : ' · 简版');
      }
    }
    function paintInfo(meta, parts, index) {
      if (!infoBox) return;
      var btns = (parts || []).map(function (p, j) {
        return '<button type="button" data-j="' + j + '"' + (j === index ? ' class="on"' : '') + '>' + esc(p.loc) + '</button>';
      }).join('');
      infoBox.innerHTML = '<h3>' + esc(meta.name) + '</h3>' +
        (meta.book ? '<div class="md-book">' + esc(meta.book) + '</div>' : '') +
        (function () { var sc = (mod && mod.score) ? mod.score(meta.id) : null; if (!sc || !sc.d) return ''; var d = sc.d; return '<div class="md-score" title="多智能体评审：准确性 ' + d.accuracy + ' · 美术 ' + d.aesthetic + ' · 清晰 ' + d.clarity + ' · 教学 ' + d.teaching + '"><b>' + sc.s.toFixed(1) + '</b><span> / 10 · 评审团综合</span></div>'; })() +
        '<p>' + esc(meta.desc || '') + '</p>' +
        (btns ? '<div class="model-parts">' + btns + '</div>' : '');
      $$('.model-parts button', infoBox).forEach(function (b) {
        b.addEventListener('click', function () {
          var j = parseInt(b.getAttribute('data-j'), 10);
          $$('.model-parts button', infoBox).forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          if (mod && mod.focusPart) mod.focusPart(j);
        });
      });
    }
    function show(i) {
      var n = defs.length; if (!n) return;
      i = ((i % n) + n) % n;
      cur = i;
      if (view.open) closeList();
      paintNow();
      if (mod && mod.select) { mod.select(i); return; }
      var m = defs[i];
      paintInfo(m, m.parts || [], -1);
      if (partBox) partBox.innerHTML = '<span class="mi-empty">3D 视图不可用，可在「模型说明」里查看结构与功能。</span>';
    }
    function attach(m) {
      mod = m;
      if (!mod) { if (load) load.textContent = '当前设备不支持 WebGL，3D 模型库暂不可用。'; return; }
      if (load) load.classList.add('off');
      buildDefs(); paintNow();
      paintInfo(defs[cur], defs[cur].parts || [], -1);
      if (partBox) partBox.innerHTML = '';
      mod.onSelect = function (i, meta, parts) {
        cur = i; paintNow();
        paintInfo(meta, parts, -1);
        if (partBox) partBox.innerHTML = '';
        if (view.open && !list.querySelector("input:focus")) renderPicker();
      };
      mod.select(cur);
      active = document.body.dataset.panel === '2'; mod.setActive(active); if (active) mod.resize();
      var ab = $('#modelAuto'); if (ab) ab.classList.toggle('on', mod.autoRotate());
      if (mod.setStyle) mod.setStyle(mod.style ? mod.style() : 'refined');
      applyStyleBtn();
    }
    function init() {
      if (!list) return;
      infoBox = document.createElement('div'); infoBox.className = 'model-desc'; infoBox.id = 'modelInfo';
      if (side) side.appendChild(infoBox);
      buildDefs(); paintNow();
      paintInfo(defs[0], defs[0].parts || [], -1);
      if (partBox) partBox.innerHTML = '';
      var standards = document.createElement('details');
      standards.className = 'model-standards';
      standards.innerHTML = '<summary class="st-btn">课程标准</summary><div>' +
        '<button type="button" data-standard="std-yiwu-2022">义务教育 · 2022</button>' +
        '<button type="button" data-standard="std-gz-2025">普通高中 · 2025 修订</button></div>';
      $('#modelStage .stage-tools').prepend(standards);
      styleBtn = document.createElement('button');
      styleBtn.id = 'modelStyleBtn'; styleBtn.type = 'button'; styleBtn.className = 'st-btn';
      styleBtn.textContent = '手绘'; styleBtn.title = '切换手绘风格'; styleBtn.setAttribute('aria-pressed', 'false');
      var lb0 = $('#modelLabelBtn'); if (lb0) lb0.after(styleBtn);
      styleBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!mod || !mod.setStyle) return;
        mod.setStyle(mod.style && mod.style() === 'paint' ? 'refined' : 'paint');
        applyStyleBtn();
      });
      standards.addEventListener('click',function(e){
        var b=e.target.closest('[data-standard]');
        if (!b) return;
        standards.open=false;
        if (window.BioShelf?.openFileId) window.BioShelf.openFileId(b.dataset.standard);
        else window.BioApp?.openStandard(b.dataset.standard);
      });
      document.addEventListener('pointerdown', function(e){
        if (!standards.contains(e.target)) standards.open=false;
      });
      list.addEventListener('input', function(e) {
        if (e.target.type !== 'search') return;
        view.query=e.target.value;
        var selected=view.tab==='book' ? view.vol : view.cat==='__all' ? '' : view.cat;
        list.querySelectorAll('[data-filter]').forEach(function(b){
          b.setAttribute('aria-pressed', !view.query && b.dataset.filter === selected);
        });
        renderResults();
      });
      list.addEventListener('keydown', function(e) {
        if(e.target.type==='search' && e.key==='Enter' && !e.isComposing) {
          e.preventDefault(); list.querySelector('[data-mp-act=pick]')?.click();
        }
        if (e.key==='Tab') {
          var controls=list.querySelectorAll('input,button');
          if (e.shiftKey && e.target===controls[0]) {e.preventDefault();controls[controls.length-1].focus();}
          if (!e.shiftKey && e.target===controls[controls.length-1]) {e.preventDefault();controls[0].focus();}
        }
      });
      list.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('[data-mp-act]') : null;
        if (e.target === list) { closeList(); return; }   // 点遮罩空白关闭
        if (!t) return;
        var act = t.getAttribute('data-mp-act');
        if (act === 'close') { closeList(); return; }
        if (act === 'tab' || act === 'filter') {
          view.query = '';
          if (act === 'tab') view.tab = t.dataset.tab;
          else if (view.tab === 'book') view.vol = t.dataset.filter;
          else view.cat = t.dataset.filter;
          renderPicker();
          list.querySelector('[data-mp-act="'+act+'"][aria-pressed=true]')?.focus({preventScroll:true});
          return;
        }
        if (act === 'pick') {
          var i = parseInt(t.getAttribute('data-i'), 10);
          if (!isNaN(i)) show(i);
        }
      });
      if (pick) pick.addEventListener('click', function (e) {
        e.stopPropagation();
        if (view.open) closeList(); else openList();
      });
      document.addEventListener('pointerdown', function (e) {
        if (!view.open) return;
        if (e.target.closest && (e.target.closest('#modelList') || e.target.closest('#modelPick'))) return;
        closeList();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {standards.open=false; if(view.open) closeList();}
      });
      if (prevBtn) prevBtn.addEventListener('click', function () { show(cur - 1); });
      if (nextBtn) nextBtn.addEventListener('click', function () { show(cur + 1); });
      var ab = $('#modelAuto'), rb = $('#modelReset'), lb = $('#modelLabelBtn'), labelsEl = $('#modelLabels');
      if (ab) ab.addEventListener('click', function () {
        if (!mod) return; var on = !mod.autoRotate(); mod.setAutoRotate(on); ab.classList.toggle('on', on);
      });
      if (rb) rb.addEventListener('click', function () { if (mod) { if (mod.resetView) mod.resetView(); else mod.select(cur); } });
      // 标签显示开关（顶部按钮，可关闭；偏好记忆）
      var showLabels = true;
      try { if (localStorage.getItem('bioatlas.modelLabels') === '0') showLabels = false; } catch (e) {}
      function applyLabels() {
        if (labelsEl) labelsEl.classList.toggle('off', !showLabels);
        if (lb) {
          lb.classList.toggle('on', showLabels);
          lb.setAttribute('aria-pressed', showLabels ? 'true' : 'false');
          lb.title = showLabels ? '隐藏模型标签' : '显示模型标签';
        }
        try { localStorage.setItem('bioatlas.modelLabels', showLabels ? '1' : '0'); } catch (e) {}
      }
      if (lb) lb.addEventListener('click', function (e) { e.stopPropagation(); showLabels = !showLabels; applyLabels(); });
      applyLabels();
      whenReady('BioModels3D', attach);
    }

    return {
      init: init,
      show: function (i) { show(i); },
      filterCat: function (c) {
        buildDefs(); view.tab = 'cat'; view.cat = c && c !== '全部' ? c : '__all'; view.vol = ''; view.query = '';
        show(0);
      },
      setActive: function (on) {
        active = !!on;
        if (!active && view.open) closeList();
        if (mod) { mod.setActive(active); if (active) mod.resize(); }
      }
    };
  })();

  /* ---------------- 版块卡片（考试中心 / 论文库） ---------------- */
  function renderSections() {
    var map = { textbook: '#secTextbook', exam: '#secExam', lab: '#secLab', paper: '#secPaper' };
    Object.keys(map).forEach(function (k) {
      var host = $(map[k]);
      var arr = (D.sections || {})[k];
      if (!host || !arr) return;
      host.innerHTML = arr.map(function (c) {
        return '<article class="sc-card">' +
          '<div class="sc-ic">' + (c.icon || '📘') + '</div>' +
          '<h3>' + c.title + '</h3>' +
          '<p>' + (c.desc || '') + '</p>' +
          (c.tag ? '<span class="tag">' + c.tag + '</span>' : '') +
          '</article>';
      }).join('');
    });
  }

  /* ---------------- 考试中心：随堂检测 + 命题蓝图 ---------------- */
  var QUIZ = [
    { q: '用显微镜观察时，若视野中的物像位于左下方，要把它移到视野中央，应将玻片标本向哪个方向移动？', o: ['左下方', '右上方', '左上方', '右下方'], a: 0, exp: '显微镜下看到的物像是上下颠倒、左右相反的倒像；物像偏左下方，玻片也向左下方移动，物像才会移向视野中央。' },
    { q: '与动物细胞相比，植物细胞特有的结构是（  ）', o: ['细胞膜、细胞质、细胞核', '细胞壁、液泡、叶绿体', '线粒体、细胞核、细胞膜', '细胞壁、线粒体、核糖体'], a: 1, exp: '植物细胞具有细胞壁、液泡和叶绿体，而动物细胞没有这些结构；两者都有细胞膜、细胞质、细胞核和线粒体。' },
    { q: '细胞分裂过程中，变化最明显的是（  ）', o: ['细胞膜', '细胞质', '染色体', '液泡'], a: 2, exp: '细胞分裂时，细胞核内的染色体先复制加倍，再平均分配到两个新细胞中，因此变化最明显的是染色体。' },
    { q: '血液流经肺泡周围的毛细血管后，血液成分的变化是（  ）', o: ['氧气增多、二氧化碳减少', '氧气减少、二氧化碳增多', '养料增多、氧气减少', '尿素减少、二氧化碳增多'], a: 0, exp: '肺泡内的氧气扩散进入血液，血液中的二氧化碳扩散进入肺泡，静脉血变为含氧丰富的动脉血。' },
    { q: '绿色植物进行光合作用，把光能转变成化学能储存在有机物中的结构是（  ）', o: ['线粒体', '叶绿体', '细胞核', '液泡'], a: 1, exp: '叶绿体是光合作用的场所，能利用光能把二氧化碳和水合成有机物并储存能量。' },
    { q: '下列关于生物特征的叙述，错误的是（  ）', o: ['生物能进行呼吸', '生物能排出体内产生的废物', '生物能对外界刺激作出反应', '能逐渐长大的物体都是生物'], a: 3, exp: '钟乳石、珊瑚礁也能逐渐长大，但它们不属于生物；判断是否为生物要综合多种生命特征。' }
  ];

  function initExam() {
    var title = $('#quizTitle'), score = $('#quizScore'), bar = $('#quizBar i'),
        body = $('#quizBody'), dots = $('#quizDots'),
        prev = $('#quizPrev'), next = $('#quizNext'), reset = $('#quizReset'), card = $('#quizCard');
    if (!body || !card) return;
    var cur = 0, picks = [];

    function render() {
      var q = QUIZ[cur], pick = picks[cur];
      if (title) title.textContent = q.q;
      if (dots) dots.innerHTML = QUIZ.map(function (_, j) {
        var cls = picks[j] == null ? '' : (picks[j] === QUIZ[j].a ? ' ok' : ' bad');
        return '<i class="' + (j === cur ? 'on ' : '') + cls + '"></i>';
      }).join('');
      var done = 0; picks.forEach(function (p, j) { if (p != null && p === QUIZ[j].a) done++; });
      var allDone = picks.filter(function (p) { return p != null; }).length;
      if (score) score.textContent = '答对 ' + done + ' / ' + (allDone || 0);
      if (bar) bar.style.width = ((cur + 1) / QUIZ.length * 100) + '%';
      if (prev) prev.disabled = cur === 0;
      if (next) next.disabled = cur === QUIZ.length - 1;
      var html = '<div class="quiz-opts">' + q.o.map(function (o, j) {
        var cls = '';
        if (pick != null) {
          if (j === q.a) cls = ' right';
          else if (j === pick) cls = ' wrong';
        }
        return '<button type="button" class="quiz-opt' + cls + '" data-j="' + j + '"><em>' + 'ABCD'[j] + '</em><span>' + o + '</span></button>';
      }).join('') + '</div>';
      if (pick != null) html += '<div class="quiz-exp"><b>' + (pick === q.a ? '回答正确' : '正确答案：' + 'ABCD'[q.a]) + '</b>' + q.exp + '</div>';
      body.innerHTML = html;
      $$('.quiz-opt', body).forEach(function (b) {
        b.addEventListener('click', function () {
          if (picks[cur] != null) return;
          picks[cur] = parseInt(b.getAttribute('data-j'), 10);
          render();
        });
      });
    }
    if (prev) prev.addEventListener('click', function () { if (cur > 0) { cur--; render(); } });
    if (next) next.addEventListener('click', function () { if (cur < QUIZ.length - 1) { cur++; render(); } });
    if (reset) reset.addEventListener('click', function () { picks = []; cur = 0; render(); });
    render();

    // 命题蓝图（示例分布）
    var bp = $('#bpRows');
    if (bp) {
      var rows = [['识记 · 基础', 15], ['理解 · 概念', 30], ['应用 · 情境', 35], ['探究 · 开放', 20]];
      bp.innerHTML = rows.map(function (r) {
        return '<div class="bp-row"><b>' + r[0] + '</b><span class="bp-track"><i style="width:' + r[1] + '%"></i></span><span>' + r[1] + '%</span></div>';
      }).join('');
    }
  }

  /* ---------------- 论文库：参考文献生成器 ---------------- */
  function initCite() {
    var btn = $('#citeBuild'), out = $('#citeOut'), copy = $('#citeCopy');
    if (!btn || !out) return;
    function build() {
      var a = ($('#citeAuthor') || {}).value || '', t = ($('#citeTitle') || {}).value || '',
          j = ($('#citeJournal') || {}).value || '', y = ($('#citeYear') || {}).value || '';
      if (!a.trim() && !t.trim()) { out.textContent = '请至少填写作者与篇名。'; return; }
      var type = /出版|书局|教育|Press/i.test(j) ? '[M]' : '[J]';
      var s = (a.trim() || '佚名') + '. ' + (t.trim() || '（题名待补）') + type + '. ';
      if (type === '[M]') s += (j.trim() || '出版社待补') + ', ' + (y.trim() || '出版年待补') + '.';
      else s += (j.trim() || '期刊名待补') + ', ' + (y.trim() || '年份待补') + '.';
      out.textContent = s; out.__text = s;
    }
    btn.addEventListener('click', build);
    if (copy) copy.addEventListener('click', function () {
      var s = out.__text || out.textContent;
      function fb() {
        var ta = document.createElement('textarea'); ta.value = s; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        copy.textContent = '已复制'; setTimeout(function () { copy.textContent = '复制引用'; }, 1200);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(function () { copy.textContent = '已复制'; setTimeout(function () { copy.textContent = '复制引用'; }, 1200); }, fb);
      else fb();
    });
  }

  /* ---------------- 搜索 ---------------- */
  function initSearch() {
    var input = $('#searchInput'), pop = $('#searchPop');
    if (!input || !pop) return;
    var index = [];
    (D.books || []).forEach(function (b) {
      (b.chapters || []).forEach(function (c) {
        index.push({ t: c.title, meta: b.short + ' · p' + c.page, ic: '📖', book: b.id, page: c.page });
      });
    });
    (D.experiments || []).forEach(function (e, i) {
      index.push({ t: e.name, meta: '实验 · ' + (e.chapter || ''), ic: e.icon || '🧪', exp: i });
    });
    var m3 = (window.BioModels3D && window.BioModels3D.models) ? window.BioModels3D.models : null;
    if (m3) m3.forEach(function (m, i) {
      index.push({ t: m.name, meta: '模型 · ' + (m.cat || ''), ic: m.icon || '🧬', model: i });
    });
    else (D.models || []).forEach(function (m, i) {
      index.push({ t: m.name, meta: '模型 · ' + (m.cat || ''), ic: m.icon || m.emoji || '🧬', model: i });
    });

    var hits = [], selected = -1;
    function hide() {
      pop.classList.remove('on');
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      selected = -1;
    }
    function choose(h) {
      if (!h) return;
      hide(); input.value = ''; input.blur();
      if (h.book) {
        Panel.go(0);
        Reader.open(h.book, false, h.page);
      } else if (h.exp != null) { Panel.go(1); LabCtl.show(h.exp); }
      else if (h.model != null) { Panel.go(2); ModelCtl.show(h.model); }
    }
    function renderResults() {
      var q = input.value.trim();
      hide();
      if (!q) return;
      var key = q.toLowerCase();
      hits = index.filter(function (x) {
        return x.t.toLowerCase().includes(key) || x.meta.toLowerCase().includes(key);
      }).slice(0, 20);
      pop.replaceChildren();
      hits.forEach(function (x, i) {
        var row = document.createElement('div');
        row.className = 'sp-item'; row.dataset.i = i; row.id = 'search-hit-' + i;
        row.setAttribute('role', 'option');
        ['i', 'span', 'small'].forEach(function (tag, j) {
          var field = document.createElement(tag);
          field.textContent = [x.ic, x.t, x.meta][j];
          row.appendChild(field);
        });
        pop.appendChild(row);
      });
      if (!hits.length) {
        var empty = document.createElement('div');
        empty.className = 'sp-empty';
        empty.textContent = '没有找到「' + q + '」';
        pop.appendChild(empty);
      }
      pop.scrollTop = 0;
      pop.classList.add('on');
      input.setAttribute('aria-expanded', 'true');
    }
    input.addEventListener('input', renderResults);
    input.addEventListener('focus', renderResults);
    input.addEventListener('keydown', function (e) {
      if (e.isComposing || !pop.classList.contains('on')) return;
      if (e.key === 'Escape' || e.key === 'Tab') { hide(); return; }
      if (!hits.length) return;
      if (e.key === 'Enter') { e.preventDefault(); choose(hits[Math.max(0, selected)]); return; }
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      var delta = e.key === 'ArrowDown' ? 1 : -1;
      selected = selected < 0 ? (delta > 0 ? 0 : hits.length - 1) : (selected + delta + hits.length) % hits.length;
      Array.from(pop.children).forEach(function (row, i) {
        row.setAttribute('aria-selected', String(i === selected));
      });
      var item = pop.children[selected];
      input.setAttribute('aria-activedescendant', item.id);
      item.scrollIntoView({ block: 'nearest' });
    });
    pop.addEventListener('click', function (e) {
      var it = e.target.closest('.sp-item');
      if (it) choose(hits[Number(it.dataset.i)]);
    });

    document.addEventListener('click', function (e) {
      if (!pop.contains(e.target) && e.target !== input) hide();
    });
  }

  /* ---------------- 横向分屏 ---------------- */
  var Panel = (function () {
    var i = 0, n = 0, track, tabs, panels;
    var hashes = ['#desk', '#lab', '#models', '#exam', '#paper'];

    function revealTab() {
      var tab = tabs && $('.nav-btn.on', tabs);
      if (!tab || tabs.scrollWidth <= tabs.clientWidth) return;
      var offset = tab.getBoundingClientRect().left - tabs.getBoundingClientRect().left;
      tabs.scrollLeft += offset + (tab.offsetWidth - tabs.clientWidth) / 2;
    }

    function popTab(tab) {
      if (!tab) return;
      tab.classList.remove('nav-pop');
      void tab.offsetWidth;
      tab.classList.add('nav-pop');
    }

    function go(k, silent) {
      if (!track) return;
      k = Math.max(0, Math.min(n - 1, k));
      var changed = i !== k;
      if (!silent && changed && hashes[k] !== location.hash) {
        history.pushState(null, '', hashes[k]);
      }
      i = k;
      load3D(k);
      document.body.dataset.panel = String(k);
      if (k === 3 && window.BioShelf && window.BioShelf.warmPdf) window.BioShelf.warmPdf();
      track.style.transform = 'translate3d(' + (-k * 100) + 'vw,0,0)';
      if (window.Bio3D && window.Bio3D.panel) window.Bio3D.panel(k === 0);
      /* 3D 模块尚未加载时，避免 #glWrap 黑色画布盖住非书桌面板（如直连 #exam/#models） */
      if (k !== 0 && !(window.Bio3D && window.Bio3D.ok)) { var gwFallback = $('#glWrap'); if (gwFallback) gwFallback.style.display = 'none'; }
      if (window.BioLab3D) LabCtl.setActive(k === 1);
      if (window.BioModels3D) ModelCtl.setActive(k === 2);
      /* 顶部标签栏保持常驻、顶栏统一白色；只有用户主动点击「全屏」才隐藏无关界面 */
      document.body.classList.remove('gl-clean', 'nav-open');
      ['lab', 'model'].forEach(function (name, j) {
        if (k === j + 1) return;
        document.body.classList.remove('drawer-' + name);
        $('#' + name + 'Drawer').classList.remove('open');
        $('#' + name + 'InfoBtn').setAttribute('aria-expanded', 'false');
      });
      /* 3D 书桌面板若把 #glWrap 关掉（panel(true)），阅读器切平面时也要保证 glWrap 的显示由 Bio3D 自己控制 */
      var gm = $('#glMenu'); if (gm) gm.setAttribute('aria-expanded', 'false');
      panels.forEach(function (panel, j) {
        panel.inert = j !== k;
        if (!silent) {
          panel.classList.remove('panel-in');
          if (j === k) { void panel.offsetWidth; panel.classList.add('panel-in'); }
        }
      });
      if (tabs) $$('.nav-btn[data-panel]', tabs).forEach(function (b) {
        var current = Number(b.dataset.panel) === k;
        b.classList.toggle('on', current);
        if (current) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
      if (changed && !silent && tabs) popTab($('.nav-btn.on', tabs));
      revealTab();
      if (!silent) { try { localStorage.setItem('bioatlas.panel', String(k)); } catch (e) {} }
    }

    function init() {
      track = $('#track');
      if (!track) return;
      panels = $$('.panel', track);
      n = panels.length;
      tabs = $('#navTabs');
      window.addEventListener('resize', revealTab);
      if (tabs) tabs.addEventListener('click', function (e) {
        var b = e.target.closest('.nav-btn');
        if (!b) return;
        if (b.hasAttribute('data-assessment')) {
          location.href = 'assessment.html';
          return;
        }
        if (b.classList.contains('on')) popTab(b);
        go(+b.getAttribute('data-panel'));
      });

      // 触摸 / 鼠标拖拽
      var x0 = null, y0 = null, dx = 0, dy = 0, drag = false;
      function down(e) {
        /* 书桌面板里横向拖动是「挪桌子」，不切板块 */
        if (e.target.closest('.scene')) return;
        if (e.target.closest('.rd-book,.stage3d,.lab-detail,.lab-list,.lab-stage,.lab-tools,.model-card,.model-stage,.model-side,.model-part,.model-list,.shelf,.s-chipbar,.s-drawer,.stage-head,.stage-tools,.stage-foot,.exam-wrap,.doc-viewer,.quiz-card,.cite-card,.exam-side,.paper-note,.sc-card,input,select,button,.book3d')) return;
        var p = e.touches ? e.touches[0] : e;
        x0 = p.clientX; y0 = p.clientY; dx = dy = 0; drag = true;
      }
      function move(e) {
        if (!drag || x0 === null) return;
        var p = e.touches ? e.touches[0] : e;
        dx = p.clientX - x0; dy = p.clientY - y0;
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
          /* 跟手：拖动过程中轨道实时位移，松手才吸附 */
          var edge = (i === 0 && dx > 0) || (i === n - 1 && dx < 0);
          var off = edge ? dx * 0.28 : dx;
          track.classList.add('drag');
          track.style.transform = 'translate3d(calc(' + (-i * 100) + 'vw + ' + off + 'px),0,0)';
        }
      }
      function up() {
        if (!drag) return;
        drag = false;
        track.classList.remove('drag');
        if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) go(i + (dx < 0 ? 1 : -1));
        else go(i);
        x0 = null;
      }
      var stage = track;
      stage.addEventListener('touchstart', down, { passive: true });
      stage.addEventListener('touchmove', move, { passive: true });
      stage.addEventListener('touchend', up);
      stage.addEventListener('mousedown', down);
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);

      document.addEventListener('keydown', function (e) {
        if (editing(e) || $('#reader.open,#docViewer.on,#modelList.open,#labList.open,#smMask:not([hidden])')) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(i + 1); }
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(i - 1); }
      });

      function followHash() {
        var k = hashes.indexOf(location.hash.toLowerCase() || '#desk');
        if (k < 0 && document.body.dataset.panel != null) return;
        if ($('#reader.open')) Reader.close();
        go(Math.max(0, k), true);
      }
      followHash();
      window.addEventListener('hashchange', followHash);
    }

    return { init: init, go: go };
  })();

  /* ---------------- 3D 舞台：说明抽屉 / 随堂检测折叠 ---------------- */
  function initStages() {
    function fold(btnId, panelId, cls) {
      var b = $('#' + btnId), p = $('#' + panelId);
      if (!b || !p) return;
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var on = p.classList.toggle('open');
        b.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) document.body.classList.add(cls); else document.body.classList.remove(cls);
      });
    }
    fold('labInfoBtn', 'labDrawer', 'drawer-lab');
    fold('modelInfoBtn', 'modelDrawer', 'drawer-model');
    ['labDrawerX', 'modelDrawerX'].forEach(function (id) {
      var x = $('#' + id);
      if (x) x.addEventListener('click', function (e) {
        e.stopPropagation();
        var dr = x.closest('.s-drawer'); if (!dr) return;
        dr.classList.remove('open');
        var btn = dr.id === 'labDrawer' ? $('#labInfoBtn') : $('#modelInfoBtn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('drawer-lab', 'drawer-model');
      });
    });
  }

  /* ---------------- 全屏 / 沉浸模式 ----------------
     点页面内的「全屏」按钮：进入原生全屏（若支持）并给 body 加 .fs，
     用 CSS 隐藏站点顶栏标签、面板大标题等与当前内容无关的东西；
     同一个按钮原地切换回「退出全屏」，不再另设悬浮退出按钮。
     浏览器原生退出（Esc/返回）时自动同步状态。 */
  function initFullscreen() {
    var fsLock = false;   /* 防止 requestFullscreen 被拒时状态错乱 */
    function syncBtns() {
      var on = document.body.classList.contains('fs');
      var bs = $$('[data-fs]');
      for (var i = 0; i < bs.length; i++) {
        var b = bs[i];
        var lb = b.querySelector('.fs-label');
        if (lb) lb.textContent = on ? (b.getAttribute('data-fs-off') || '退出全屏') : '全屏';
        else {
          var tip = on ? '退出全屏' : '全屏';
          b.setAttribute('title', tip);
          b.setAttribute('aria-label', tip);
          b.classList.toggle('on', on);
        }
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    function nativeOn() {
      try {
        var el = document.documentElement;
        if (!document.fullscreenElement && el.requestFullscreen) {
          var p = el.requestFullscreen({ navigationUI: 'hide' });
          if (p && p.catch) p.catch(function () {});
        }
      } catch (e) {}
    }
    function nativeOff() {
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          var p = document.exitFullscreen();
          if (p && p.catch) p.catch(function () {});
        }
      } catch (e) {}
    }
    function setFs(on) {
      on = !!on;
      document.body.classList.toggle('fs', on);
      if (on) nativeOn(); else nativeOff();
      syncBtns();
    }
    function toggle() { setFs(!document.body.classList.contains('fs')); }
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-fs]') : null;
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      toggle();
    }, true);
    document.addEventListener('fullscreenchange', function () {
      if (fsLock) return;
      if (!document.fullscreenElement && document.body.classList.contains('fs')) {
        /* 用户用系统手势 / Esc 退出了原生全屏 → 一并退出沉浸态 */
        fsLock = true;
        document.body.classList.remove('fs');
        syncBtns();
        fsLock = false;
      }
    });
    /* 没有原生全屏（部分内置浏览器）时，按 Esc 退出沉浸态 */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('fs')) {
        var rd = $('#reader');
        if (rd && rd.classList.contains('open')) return;
        setFs(false);
      }
    });
    syncBtns();
    window.BioApp = window.BioApp || {};
    window.BioApp.setFullscreen = setFs;
    window.BioApp.isFullscreen = function () { return document.body.classList.contains('fs'); };
  }

  function initNav() {
    var top = $('#top');
    if (top) top.style.boxShadow = 'none';
    /* 3D 场景里的 ☰ 按钮：唤出/收起顶部导航 */
    var gm = $('#glMenu');
    if (gm) gm.addEventListener('click', function (e) {
      e.stopPropagation();
      var on = document.body.classList.toggle('nav-open');
      gm.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    var tabs = $('#navTabs');
    if (tabs) tabs.addEventListener('click', function (e) {
      if (e.target.closest('.nav-btn')) {
        document.body.classList.remove('nav-open');
        var gm2 = $('#glMenu'); if (gm2) gm2.setAttribute('aria-expanded', 'false');
      }
    });
    /* 底部提示自动淡出（8 秒后或第一次触屏后） */
    setTimeout(function () { document.body.classList.add('hint-fade'); }, 8000);
    var gw = $('#glWrap');
    if (gw) gw.addEventListener('pointerdown', function () { document.body.classList.add('hint-fade'); }, { passive: true });
  }

  /* ---------------- 3D 教材分区 · 课程标准入口 ---------------- */
  function initStdLinks() {
    var bar = document.getElementById('glStdBar');
    if (!bar) return;
    function sync() {
      var z = 'junior';
      try { z = (window.Bio3D && window.Bio3D.activeZone) ? window.Bio3D.activeZone() : 'junior'; } catch (e) {}
      var n = 0;
      $$('.gl-stdbtn', bar).forEach(function (b) {
        var on = b.getAttribute('data-zone') === z;
        b.hidden = !on;
        if (on) n++;
      });
      bar.classList.toggle('on', n > 0);
    }
    window.addEventListener('biozonechange', sync);
    bar.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    bar.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.gl-stdbtn') : null;
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (window.BioApp && window.BioApp.openStandard) window.BioApp.openStandard(b.getAttribute('data-std'));
    });
    window.__syncStdBar = sync;
    sync();
  }

  function init() {
    Reader.init();
    renderShelf();
    renderSections();
    LabCtl.init();
    ModelCtl.init();
    initStages();
    initFullscreen();
    if (window.BioShelf) window.BioShelf.init();
    initExam();
    initCite();
    initSearch();
    Panel.init();
    initNav();
    initStdLinks();
    if (window.BioApp) window.BioApp.goPanel = Panel.go;
    window.BioApp = window.BioApp || {};
    window.BioApp.openStandard = function (id) {
      Panel.go(3);
      setTimeout(function () { if (window.BioShelf && window.BioShelf.openFileId) window.BioShelf.openFileId(id); }, 30);
      return true;
    };
    var t = null;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(function () { renderShelf(); if (window.BioLab3D && window.BioLab3D.resize) window.BioLab3D.resize(); if (window.BioModels3D && window.BioModels3D.resize) window.BioModels3D.resize(); }, 220);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
