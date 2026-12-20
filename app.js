/* ============================================================
   活页课本 · 生命经纬 — app
   ============================================================ */
(function () {
  'use strict';
  var D = window.BIO_DATA || {};
  var EXT = '.webp';
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var pad3 = function (n) { return ('00' + n).slice(-3); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 八上已换成彩色版，加版本号让浏览器自动跳过旧图缓存 */
  var PAGE_V = { 'g8shang-2025': 2 };
  function pageSrc(book, n) {
    if (!book || n < 1 || n > book.pages) return '';
    var v = PAGE_V[book.id] ? '?v=' + PAGE_V[book.id] : '';
    return 'assets/pages/' + book.id + '/page-' + pad3(n) + EXT + v;
  }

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
          '<span class="face bcover"><img src="' + pageSrc(b, 1) + '" alt="' + b.short + ' 封面" loading="lazy"></span>' +
          '<span class="face bback"></span>' +
          '<span class="bspine">' + b.short + '</span>' +
          '<span class="bpages"></span>' +
          '<span class="bedge"></span>' +
        '</div>' +
        '<span class="breflect" aria-hidden="true"><img src="' + pageSrc(b, 1) + '" alt=""></span>' +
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

    function setImg(img, src) {
      /* 不在换图时弹「正在加载…」：预取+预解码后翻页，正文区不该闪出文字 */
      if (src) {
        img.style.visibility = 'visible';
        if (img.getAttribute('src') !== src) img.src = src;
      } else {
        img.style.visibility = 'hidden';
        img.src = BLANK;
      }
    }

    function load(src) {
      return new Promise(function (res) {
        if (!src) return res();
        var im = new Image();
        im.onload = function () {
          if (im.decode) { im.decode().then(res, res); } else res();
        };
        im.onerror = function () { res(); };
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
    function setMode(m) {
      modeName = (m === 'flat') ? 'flat' : 'spread';
      if (window.Bio3D && !window.Bio3D.ok) modeName = 'flat';
      el.classList.toggle('is-gl', modeName !== 'flat');
      if (wrap) wrap.style.display = (modeName === 'flat') ? '' : 'none';
      syncModes();
      try { localStorage.setItem('bioatlas.mode', modeName); } catch (e) {}
      if (!book) return;
      if (modeName === 'flat') {
        if (window.Bio3D) window.Bio3D.leave();
        var gw0 = document.getElementById('glWrap'); if (gw0) gw0.style.display = 'none';
        requestAnimationFrame(function () {   /* 书页重新可见后再量基准尺寸 */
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

    /* 扫描本源图 2173×3070 已是原始像素，2.8× 时单页约 2600px 仍接近原生，允许放大细看；
       矢量本（七上）按需重渲，放到 6× 依然锐利 */
    function maxZoom() { return isVec() ? 6 : 2.8; }

    function vecW() {
      var cssW = (met.bw > 0 ? met.bw : 620) / 2;
      var dpr = window.devicePixelRatio || 1;
      /* ×1.35 超采样：文字边缘更锐利，代价仅是单页 canvas 稍大，缓存仍限 16 张 */
      var w = cssW * dpr * Math.max(1, zoom) * 1.35;
      return Math.min(4096, Math.max(1400, Math.round(w / 200) * 200));
    }

    function vecBoot() {
      if (VEC.boot) return VEC.boot;
      var base = 'vendor/pdfjs/';
      VEC.boot = import(base + 'pdf.min.mjs').then(function (m) {
        m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
        return m.getDocument('assets/books/' + VEC.id + '.pdf');
      }).then(function (doc) { VEC.pdf = doc; return doc; })
        .catch(function (e) { console.warn('[vec] boot fail', e); VEC.boot = null; throw e; });
      return VEC.boot;
    }

    function vecPage(n) {
      if (!book || n < 1 || n > book.pages) return Promise.resolve('');
      var W = vecW(), key = n + '@' + W;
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
        return pageSrc(book, n);   /* 回退到 300dpi webp */
      });
      VEC.busy[key] = p;
      return p;
    }

    /* 统一取图：矢量本返回 Promise<dataURL>，其余直接给 webp 路径 */
    function srcFor(n) {
      return isVec() ? vecPage(n) : Promise.resolve(pageSrc(book, n));
    }

    /* 翻页用：矢量首渲超过 900ms 就先用 300dpi 顶上，不让动画卡住 */
    function srcFast(n) {
      if (!isVec()) return Promise.resolve(pageSrc(book, n));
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
      if (isVec()) {
        clearTimeout(applyZoom._rz);
        applyZoom._rz = setTimeout(function () { if (book && isVec()) render(); }, 300);
      }
    }

    function label() {
      var l = spread * 2 + 1;
      var tag = '';
      if (zoom > 1) tag = ' · ' + Math.round(zoom * 100) + '%';
      if (!isVec() && zoom >= 2.75) tag += ' · 已达原始清晰度';
      counter.textContent = l + ' / ' + book.pages + tag;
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
      if (isVec()) {
        /* 缓存里已有该倍率的矢量页就直接上高清图，不再「先 webp 后 dataURL」二次换图闪一下 */
        var tok = (render._tok = (render._tok || 0) + 1);
        var w = vecW();
        [[imgL, l], [imgR, r]].forEach(function (pair) {
          var img = pair[0], n = pair[1];
          var cached = VEC.cache[n + '@' + w];
          if (cached) { setImg(img, cached); return; }
          setImg(img, pageSrc(book, n));
          vecPage(n).then(function (u) {
            if (tok === render._tok && u && book) setImg(img, u);
          });
        });
      } else {
        setImg(imgL, pageSrc(book, l));
        setImg(imgR, pageSrc(book, r));
      }
      paintUI();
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
      counter.textContent = l + ' / ' + book.pages + ztag;
      range.value = l;
      var ch = -1;
      for (var i = 0; i < book.chapters.length; i++) {
        if (book.chapters[i].page <= l) ch = i; else break;
      }
      if (ch >= 0) chapterSel.value = String(ch);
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
          if (isVec()) { vecPage(n[i]); }
          else { var im = new Image(); im.src = pageSrc(book, n[i]); }
        }
      }, 260);
    }

    function setNav() {
      $('#rdPrev').disabled = busy || spread <= 0;
      $('#rdNext').disabled = busy || spread >= spans() - 1;
    }

    function flip(dir) {
      if (busy || !book) return;
      var G3 = gl();
      if (G3) {
        busy = true; setNav();
        if (!G3.flip(dir, function (k) { spread = k; busy = false; paintUI(); saveLast(); })) { busy = false; setNav(); }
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
      return Promise.all([load(srcF), load(srcB), load(srcPre)]).then(function () {
        // 预置被揭示的那一页（此刻被薄片完全遮住，不会闪）
        if (preHalf === 'right') setImg(imgR, srcPre); else setImg(imgL, srcPre);

        var sfFimg = sfF.querySelector('img'), sfBimg = sfB.querySelector('img');
        sfFimg.src = srcF || BLANK;
        sfBimg.src = srcB || BLANK;

        /* 关键：先等薄片正反两面的图解码完成再开始动画。
           否则薄片刚显示时位图还没上来，会先露出旧图/空白一帧。 */
        return Promise.all([decoded(sfFimg), decoded(sfBimg)]).then(start);
      });

      function start() {
        var dur = reduced ? 1 : 620;
        bookEl.classList.add(dir > 0 ? 'turn-next' : 'turn-prev');
        sheet.classList.add('live');
        sheet.style.transition = 'none';
        sheet.style.transform = 'translateZ(2.5px) rotateY(' + (dir > 0 ? 0 : -180) + 'deg)';
        /* 强制回流，保证起始帧生效 */
        void sheet.offsetWidth;
        sheet.style.transition = 'transform ' + dur + 'ms cubic-bezier(.33,.72,.18,1)';
        requestAnimationFrame(function () {
          sheet.style.transform = 'translateZ(2.5px) rotateY(' + (dir > 0 ? -180 : 0) + 'deg)';
        });

        var done = false;
        var finish = function () {
          if (done) return; done = true;
          var endImg = endHalf === 'left' ? imgL : imgR;
          /* 用本轮已解码好的那张图（或矢量缓存），不再现取现解 */
          var cached = isVec() ? VEC.cache[endP + '@' + vecW()] : null;
          var endSrc = cached || (dir > 0 ? srcB : srcF);

          /* 反闪关键：此刻薄片仍完整盖着落定页这一半。
             先把底层 img 换成新页并等它真正解码上屏，再撤掉薄片——
             这样永远不会出现「薄片已消失、底层还是旧页/空白」的那一帧。 */
          setImg(endImg, endSrc || pageSrc(book, endP));
          decoded(endImg).then(function () {
            requestAnimationFrame(function () {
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
      spread = s;
      zoom = 1; panx = 0; pany = 0; applyZoom();
      var G4 = gl();
      if (G4) { G4.show(s); paintUI(); saveLast(); return; }
      render();
    }

    /* ---- 笔记：平面模式下的 SVG 笔迹层（叠在书页上，随缩放/平移自动一起变换） ----
       笔迹用「书页归一化坐标 [0,1]×[0,1]」存储，按页保存到 localStorage；
       渲染时画进 #rdBook 里的 <svg viewBox="0 0 1416 1000">，因为 SVG 在 #rdBook 内，
       所以书页放大/缩小时，笔迹会跟着文字一起放大、不会错位。 */
    var INK_COLOR = '#d93a30', INK_W = 4.2, INK_VBW = 1416, INK_VBH = 1000, INK_ERASE = 30;
    var inkOn = false, inkTool = 'pen', inkSvg = null, inkData = {}, inkDraw1 = null, inkHistory = [];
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
      var p = st.p, d = '';
      for (var i = 0; i < p.length; i++) {
        d += (i ? 'L' : 'M') + (p[i][0] * INK_VBW).toFixed(1) + ' ' + (p[i][1] * INK_VBH).toFixed(1);
      }
      return d;
    }
    function inkNode(st) {
      var ns = 'http://www.w3.org/2000/svg';
      var path = document.createElementNS(ns, 'path');
      path.setAttribute('d', inkPathD(st));
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', st.c || INK_COLOR);
      path.setAttribute('stroke-width', String(st.w || INK_W));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      return path;
    }
    function inkDraw() {
      if (!inkSvg || !book) return;
      while (inkSvg.firstChild) inkSvg.removeChild(inkSvg.firstChild);
      var pages = [spread * 2 + 1, spread * 2 + 2];
      for (var k = 0; k < pages.length; k++) {
        var list = inkData[pages[k]] || [];
        for (var i = 0; i < list.length; i++) inkSvg.appendChild(inkNode(list[i]));
      }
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
      if (inkTool === 'eraser') {
        inkSnapshot();
        inkEraseAt(pt);
        inkDraw1 = { erasing: true, id: e.pointerId };
        try { inkSvg.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
      inkSnapshot();
      var st = { c: INK_COLOR, w: INK_W, p: [[pt.x, pt.y]] };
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
    }
    function applyInkUI() {
      if (!el) return;
      el.classList.toggle('ink-on', inkOn);
      var b = $('#rdInk');
      if (b) { b.classList.toggle('on', inkOn); b.setAttribute('aria-pressed', inkOn ? 'true' : 'false'); }
      var bar = $('#inkBar');
      if (bar) bar.classList.toggle('on', inkOn);
      var pen = $('#inkPen'), era = $('#inkEraser');
      if (pen) pen.classList.toggle('on', inkTool === 'pen');
      if (era) era.classList.toggle('on', inkTool === 'eraser');
    }
    function setInk(on) {
      inkOn = !!on;
      if (inkOn) {
        if (modeName !== 'flat') setMode('flat');
        /* 笔记只在平面（2D 书页）模式下可用：确保 3D 画布隐藏、书页可见 */
        if (el) el.classList.remove('is-gl');
        var gwv = document.getElementById('glWrap'); if (gwv) gwv.style.display = 'none';
        if (wrap) { wrap.style.display = ''; wrap.style.visibility = 'visible'; }
        bookEl.setAttribute('data-base', String(bookEl.offsetHeight || 0));
        met.bw = 0; zoom = 1; panx = 0; pany = 0; applyZoom(); render();
      }
      applyInkUI();
      if (window.Bio3D && window.Bio3D.ok && inkOn) { /* 平面模式：隐藏 3D 画布，露出 PDF 书页 */ try { document.getElementById('glWrap').style.display = 'none'; } catch (e) {} }
      if (inkOn) { inkLoad(); inkDraw(); }
      try { localStorage.setItem('bioatlas.ink.on', inkOn ? '1' : '0'); } catch (e) {}
    }
    function setInkTool(t) { inkTool = (t === 'eraser') ? 'eraser' : 'pen'; applyInkUI(); }

    function open(id, viaGl) {
      var b = (D.books || []).filter(function (x) { return x.id === id; })[0];
      if (!b) return;
      init();
      book = b;
      titleEl.textContent = b.title;
      subEl.textContent = b.subtitle || ('人教版 · 共 ' + b.pages + ' 页');
      spread = 0; zoom = 1; panx = 0; pany = 0; glZoom = 100;
      range.min = 1; range.max = b.pages;
      chapterSel.innerHTML = b.chapters.map(function (c, i) {
        return '<option value="' + i + '">' + c.title + ' · p' + c.page + '</option>';
      }).join('');
      tocList.innerHTML = b.chapters.map(function (c, i) {
        return '<div class="toc-item" data-p="' + c.page + '">' + c.title + '<small>p' + c.page + '</small></div>';
      }).join('');
      busy = false;
      el.classList.toggle('is-gl', modeName !== 'flat');
      if (wrap) wrap.style.display = (modeName === 'flat') ? '' : 'none';
      if (inkOn) inkLoad();
      applyInkUI();
      if (inkOn) inkDraw();
      syncModes();
      el.classList.add('open');
      document.body.classList.add('reading');
      el.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      if (viaGl) { paintUI(); saveLast(); return; }
      var G5 = gl();
      if (G5) { G5.enter(book, spread, modeName); paintUI(); saveLast(); return; }
      render();
      requestAnimationFrame(function () {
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
      busy = false;
      inkCancel();
      el.classList.remove('open');
      el.classList.remove('ink-on');
      var inkBarEl = $('#inkBar'); if (inkBarEl) inkBarEl.classList.remove('on');
      document.body.classList.remove('reading');
      el.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      tocPanel.classList.remove('on');
      book = null;
    }

    function init() {
      if (live) return; live = true;
      el = $('#reader'); if (!el) return;
      bookEl = $('#rdBook'); wrap = $('#rdWrap');
      imgL = $('#rdLeft'); imgR = $('#rdRight');
      sheet = $('#rdSheet'); sfF = $('.sf-front', sheet); sfB = $('.sf-back', sheet);
      counter = $('#rdCounter'); range = $('#rdRange'); chapterSel = $('#rdChapter');
      titleEl = $('#rdTitle'); subEl = $('#rdSub');
      tocList = $('#rdTocList'); tocPanel = $('#rdTocPanel');
      var savedMode = 'spread';
      try { savedMode = localStorage.getItem('bioatlas.mode') || 'spread'; } catch (e) {}
      /* model 一直用 3D 摊开；只有用户主动点「笔记」才临时切平面，避免上次的 flat 残留让 3D 消失 */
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
        if (c) jump(c.page);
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
      try { inkOn = localStorage.getItem('bioatlas.ink.on') === '1'; } catch (e) {}
      applyInkUI();
      $('#rdInk').addEventListener('click', function (ev) { ev.stopPropagation(); setInk(!inkOn); });
      $('#inkClose').addEventListener('click', function () { setInk(false); });
      $('#inkPen').addEventListener('click', function () { setInkTool('pen'); });
      $('#inkEraser').addEventListener('click', function () { setInkTool('eraser'); });
      $('#inkUndo').addEventListener('click', function () { inkUndo(); });
      $('#inkClear').addEventListener('click', function () {
        inkSnapshot();
        var pages = [spread * 2 + 1, spread * 2 + 2];
        pages.forEach(function (p) { delete inkData[p]; });
        inkSave(); inkDraw();
      });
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
        }
      }, { passive: false });
      wrap.addEventListener('touchend', function (e) {
        if (e.touches.length < 2) pinch0 = 0;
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
        if (!book) return;
        measure();
        clampPan();
        paint();
      });

      // 键盘
      document.addEventListener('keydown', function (e) {
        if (!el.classList.contains('open')) return;
        if (e.key === 'Escape') { close(); return; }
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
      G.onWait = function (on) {
        var w = $('#glBusy');
        if (w) w.classList.toggle('on', !!on);
      };
      G.onZoom = function (p) {
        glZoom = p;
        if (book && gl()) counter.textContent = (spread * 2 + 1) + ' / ' + book.pages + ' · ' + p + '%';
      };
      if (book && modeName !== 'flat') setMode(modeName);
    }
    return {
      open: open, close: close, init: init, jump: jump, setMode: setMode, glReady: glReady,
      setInk: setInk, isInkOn: function () { return inkOn; }, setInkTool: setInkTool,
      mode: function () { return modeName; },
      current: function () { return book ? book.id : null; }
    };
  })();

  window.BioApp = { reader: Reader };

  /* ---------------- 其他版块 ---------------- */
  function renderLab() {
    var list = $('#labList'), detail = $('#labDetail');
    if (!list || !D.experiments) return;
    var cur = 0;
    list.innerHTML = D.experiments.map(function (e, i) {
      return '<div class="lab-item' + (i === 0 ? ' active' : '') + '" data-i="' + i + '">' +
        '<span class="li-ic">' + (e.icon || '🧪') + '</span>' +
        '<span><span class="li-t">' + e.name + '</span><span class="li-c">' + (e.category || '') + '</span></span>' +
        '</div>';
    }).join('');

    function paint(i) {
      var e = D.experiments[i];
      var tools = (e.tools || []).map(function (t) { return '<span class="tag">' + t + '</span>'; }).join('');
      var mats = (e.materials || []).map(function (t) { return '<span class="tag">' + t + '</span>'; }).join('');
      var steps = (e.steps || []).map(function (s) { return '<li>' + s + '</li>'; }).join('');
      var eqIds = (e.equipment || []).map(function (x) { return x; });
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
        (steps ? '<div class="ld-sec"><h4>实验步骤</h4><ol class="ld-steps">' + steps + '</ol></div>' : '') +
        (e.observation ? '<div class="ld-sec"><h4>观察与现象</h4><p>' + e.observation + '</p></div>' : '') +
        (e.notes ? '<div class="ld-sec"><h4>注意事项</h4><p>' + e.notes + '</p></div>' : '') +
        '<div class="equip"><h4>实验台上的器具</h4><div class="equip-grid">' + eqs + '</div></div>';

      $$('.ld-steps li', detail).forEach(function (li) {
        li.addEventListener('click', function () { li.classList.toggle('on'); });
      });
    }

    list.addEventListener('click', function (e) {
      var it = e.target.closest('.lab-item');
      if (!it) return;
      $$('.lab-item', list).forEach(function (x) { x.classList.remove('active'); });
      it.classList.add('active');
      cur = parseInt(it.getAttribute('data-i'), 10);
      paint(cur);
    });
    paint(cur);
  }

  function renderModels() {
    var host = $('#modelGrid'); if (!host || !D.models) return;
    host.innerHTML = D.models.map(function (m) {
      var parts = (m.keyParts || []).map(function (p) { return '<span>' + p + '</span>'; }).join('');
      return '<article class="model-card">' +
        '<div class="mc-orb">' + (m.emoji || '🧬') + '</div>' +
        '<h3>' + m.name + '</h3>' +
        '<p>' + (m.desc || '') + '</p>' +
        (parts ? '<div class="mc-parts">' + parts + '</div>' : '') +
        '</article>';
    }).join('');
  }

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
    (D.experiments || []).forEach(function (e) {
      index.push({ t: e.name, meta: '实验 · ' + (e.chapter || ''), ic: e.icon || '🧪', sec: '#lab' });
    });
    (D.models || []).forEach(function (m) {
      index.push({ t: m.name, meta: '模型', ic: m.emoji || '🧬', sec: '#models' });
    });

    function hide() { pop.classList.remove('on'); }

    input.addEventListener('input', function () {
      var q = input.value.trim();
      if (!q) { hide(); return; }
      var hits = index.filter(function (x) { return x.t.indexOf(q) >= 0 || (x.meta || '').indexOf(q) >= 0; }).slice(0, 20);
      pop.innerHTML = hits.length
        ? hits.map(function (x, i) {
            return '<div class="sp-item" data-i="' + i + '"><i>' + x.ic + '</i><span>' + x.t + '</span><small>' + x.meta + '</small></div>';
          }).join('')
        : '<div class="sp-empty">没有找到「' + q + '」</div>';
      pop.classList.add('on');
      pop.__hits = hits;
    });

    pop.addEventListener('click', function (e) {
      var it = e.target.closest('.sp-item');
      if (!it) return;
      var h = (pop.__hits || [])[parseInt(it.getAttribute('data-i'), 10)];
      if (!h) return;
      hide(); input.value = '';
      if (h.book) Reader.open(h.book), setTimeout(function () {
        var b = (D.books || []).filter(function (x) { return x.id === h.book; })[0];
        if (b) Reader.jump && Reader.jump(h.page);
      }, 60);
      else if (h.sec) document.querySelector(h.sec).scrollIntoView({ behavior: 'smooth' });
    });

    document.addEventListener('click', function (e) {
      if (!pop.contains(e.target) && e.target !== input) hide();
    });
  }

  /* ---------------- 横向分屏 ---------------- */
  var Panel = (function () {
    var i = 0, n = 0, track, tabs, busy = false;

    function go(k, silent) {
      if (!track) return;
      k = Math.max(0, Math.min(n - 1, k));
      i = k;
      document.body.dataset.panel = String(k);
      track.style.transform = 'translate3d(' + (-k * 100) + 'vw,0,0)';
      if (window.Bio3D && window.Bio3D.panel) window.Bio3D.panel(k === 0);
      /* 3D 书桌面板：隐藏顶部导航，做纯净全屏 3D 场景（导航由 ☰ 浮动按钮唤出） */
      var glOk = !!(window.Bio3D && window.Bio3D.ok);
      document.body.classList.toggle('gl-clean', k === 0 && glOk);
      document.body.classList.remove('nav-open');
      /* 3D 书桌面板若把 #glWrap 关掉（panel(true)），阅读器切平面时也要保证 glWrap 的显示由 Bio3D 自己控制 */
      var gm = $('#glMenu'); if (gm) gm.setAttribute('aria-expanded', 'false');
      if (tabs) $$('.nav-btn', tabs).forEach(function (b, j) { b.classList.toggle('on', j === k); });
      if (!silent) { try { localStorage.setItem('bioatlas.panel', String(k)); } catch (e) {} }
    }

    function init() {
      track = $('#track');
      if (!track) return;
      var panels = $$('.panel', track);
      n = panels.length;
      tabs = $('#navTabs');
      if (tabs) tabs.addEventListener('click', function (e) {
        var b = e.target.closest('.nav-btn');
        if (b) go(+b.getAttribute('data-panel'));
      });

      // 触摸 / 鼠标拖拽
      var x0 = null, y0 = null, dx = 0, dy = 0, drag = false;
      function down(e) {
        /* 书桌面板里横向拖动是「挪桌子」，不切板块 */
        if (e.target.closest('.scene')) return;
        if (e.target.closest('.rd-book,.lab-detail,.lab-list,.model-card,.sc-card,input,select,button,.book3d')) return;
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
        if ($('#reader') && $('#reader').classList.contains('open')) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') go(i + 1);
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(i - 1);
      });

      go(0, true);
    }

    return { init: init, go: go };
  })();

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

  function init() {
    Reader.init();
    renderShelf();
    renderLab();
    renderModels();
    renderSections();
    initSearch();
    Panel.init();
    initNav();
    var t = null;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(renderShelf, 220);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
