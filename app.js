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

  function pageSrc(book, n) {
    if (!book || n < 1 || n > book.pages) return '';
    return 'assets/pages/' + book.id + '/page-' + pad3(n) + EXT;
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
    var dims = [
      { r: -4, ry: -23, rx: 11, ty: 14, z: 26, lift: 10, k: 1.05 },
      { r: 2.5, ry: -13, rx: 12, ty: -10, z: -6, lift: 2, k: 0.97 },
      { r: -2, ry: -19, rx: 11, ty: 4, z: -22, lift: 5, k: 0.94 },
      { r: 3.5, ry: -9, rx: 13, ty: -2, z: 12, lift: 1, k: 1.0 }
    ];
    host.innerHTML = D.books.map(function (b, i) {
      var d = dims[i % dims.length];
      var bw = Math.round(w * (d.k || 1));
      var h = Math.round(bw * 1.4);
      var t = Math.max(26, Math.round(bw * 0.26));
      return '<div class="bcell" style="--w:' + bw + 'px;--h:' + h + 'px;--t:' + t + 'px;--ty:' + d.ty + 'px;--z:' + d.z + 'px">' +
        '<span class="bshadow"></span>' +
        '<div class="book3d" role="button" tabindex="0" data-book="' + b.id + '" ' +
          'aria-label="打开 ' + b.short + '" ' +
          'style="--rz:' + d.r + 'deg;--ry:' + d.ry + 'deg;--rx:' + d.rx + 'deg;--lift:' + (d.lift||0) + 'px;--bc:' + b.color + '">' +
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
      el.addEventListener('click', open);
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });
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
    var stageEl = null, modeBtn = null, mode3d = false, paraRaf = 0;

    function setMode(m3) {
      mode3d = !!m3;
      if (el) el.classList.toggle('mode-3d', mode3d);
      if (modeBtn) {
        modeBtn.textContent = mode3d ? '▣ 平面阅读' : '✦ 3D 空间';
        modeBtn.classList.toggle('on', mode3d);
        modeBtn.title = mode3d ? '切换到平面电子书模式（文字最清晰）' : '切换到 3D 教材空间模式';
      }
      try { localStorage.setItem('bioatlas.mode', mode3d ? '3d' : 'flat'); } catch (e) {}
      if (stageEl) {
        stageEl.style.setProperty('--ry', '0deg');
      }
      if (mode3d && zoom > 1) { zoom = 1; panx = 0; pany = 0; applyZoom(true); }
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
      counter.textContent = (l) + ' / ' + book.pages + (zoom > 1 ? ' · ' + Math.round(zoom * 100) + '%' : '');
      range.value = l;
      var ch = -1;
      for (var i = 0; i < book.chapters.length; i++) {
        if (book.chapters[i].page <= l) ch = i; else break;
      }
      if (ch >= 0) chapterSel.value = String(ch);
      $('#rdPrev').disabled = spread <= 0;
      $('#rdNext').disabled = spread >= spans() - 1;
      try {
        localStorage.setItem('bioatlas.last', JSON.stringify({ id: book.id, spread: spread, t: Date.now() }));
      } catch (e) {}
      paintLast();
      prefetch();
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
      render();
    }

    function open(id) {
      var b = (D.books || []).filter(function (x) { return x.id === id; })[0];
      if (!b) return;
      init();
      book = b;
      titleEl.textContent = b.title;
      subEl.textContent = b.subtitle || ('人教版 · 共 ' + b.pages + ' 页');
      spread = 0; zoom = 1; panx = 0; pany = 0;
      range.min = 1; range.max = b.pages;
      chapterSel.innerHTML = b.chapters.map(function (c, i) {
        return '<option value="' + i + '">' + c.title + ' · p' + c.page + '</option>';
      }).join('');
      tocList.innerHTML = b.chapters.map(function (c, i) {
        return '<div class="toc-item" data-p="' + c.page + '">' + c.title + '<small>p' + c.page + '</small></div>';
      }).join('');
      el.classList.add('open');
      el.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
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
      el.classList.remove('open');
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
      stageEl = $('#rdStage'); modeBtn = $('#rdMode');

      // 恢复上次使用的预览模式
      var savedMode = 'flat';
      try { savedMode = localStorage.getItem('bioatlas.mode') || 'flat'; } catch (e) {}
      setMode(savedMode === '3d');
      if (modeBtn) modeBtn.addEventListener('click', function () { setMode(!mode3d); });

      // 3D 空间模式：鼠标视差——书随指针轻微转动，营造空间感（放大时不参与）
      wrap.addEventListener('pointermove', function (e) {
        if (!mode3d || zoom > 1 || busy || reduced || !stageEl) return;
        if (e.pointerType !== 'mouse') return;
        if (paraRaf) return;
        var r = wrap.getBoundingClientRect();
        var nx = (e.clientX - r.left) / r.width - 0.5;
        var ny = (e.clientY - r.top) / r.height - 0.5;
        paraRaf = requestAnimationFrame(function () {
          paraRaf = 0;
          stageEl.style.setProperty('--ry', (nx * 6).toFixed(2) + 'deg');
        });
      });
      wrap.addEventListener('pointerleave', function () {
        if (!stageEl) return;
        if (paraRaf) { cancelAnimationFrame(paraRaf); paraRaf = 0; }
        stageEl.style.setProperty('--ry', '0deg');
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
        if (!book) return;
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
        if (e.touches.length === 2) { pinch0 = dist2(e.touches); zoom0 = zoom; }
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
        if (zoom <= 1 || busy) return;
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
        if (e.touches.length !== 1 || zoom > 1) return;
        tx = e.touches[0].clientX; ty = e.touches[0].clientY; tt = Date.now();
      }, { passive: true });
      wrap.addEventListener('touchend', function (e) {
        if (zoom > 1) return;
        var t = e.changedTouches[0];
        var dx = t.clientX - tx, dy = t.clientY - ty;
        if (Date.now() - tt > 700) return;
        if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) flip(dx < 0 ? 1 : -1);
      }, { passive: true });
    }

    return { open: open, close: close, init: init, jump: jump, current: function () { return book ? book.id : null; } };
  })();

  /* ---------------- 继续上次 ---------------- */
  function paintLast() {
    var card = $('#dcLast'); if (!card) return;
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem('bioatlas.last') || 'null'); } catch (e) {}
    if (!raw) return;
    var b = (D.books || []).filter(function (x) { return x.id === raw.id; })[0];
    if (!b) return;
    var p = Math.min(b.pages, (raw.spread || 0) * 2 + 1);
    var title = '继续上次';
    card.innerHTML = '<span class="dc-k">' + title + '</span><b class="dc-t">' + b.short +
      ' · 第 ' + p + ' 页</b><span class="dc-s">' + b.title + '</span>';
  }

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
    var i = 0, n = 0, track, dots, tabs, busy = false;

    function go(k, silent) {
      if (!track) return;
      k = Math.max(0, Math.min(n - 1, k));
      i = k;
      track.style.transform = 'translate3d(' + (-k * 100) + 'vw,0,0)';
      if (dots) $$('.dot', dots).forEach(function (d, j) { d.classList.toggle('on', j === k); });
      if (tabs) $$('.nav-btn', tabs).forEach(function (b, j) { b.classList.toggle('on', j === k); });
      if (!silent) { try { localStorage.setItem('bioatlas.panel', String(k)); } catch (e) {} }
    }

    function init() {
      track = $('#track');
      if (!track) return;
      var panels = $$('.panel', track);
      n = panels.length;
      dots = $('#dots');
      tabs = $('#navTabs');
      if (dots) {
        dots.innerHTML = panels.map(function (p, k) {
          return '<button class="dot' + (k === 0 ? ' on' : '') + '" data-k="' + k + '" aria-label="第 ' + (k + 1) + ' 块"></button>';
        }).join('') + '<span>左右滑动</span>';
        dots.addEventListener('click', function (e) {
          var b = e.target.closest('.dot');
          if (b) go(+b.getAttribute('data-k'));
        });
      }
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

  /* ---------------- 书桌自由拖动（带惯性） ---------------- */
  function initDeskPan() {
    var sc = $('#scene'), shelf = $('#shelfGrid');
    if (!sc || !shelf) return;
    var pan = 0, start = 0, base = 0, v = 0, last = 0, dragging = false, raf = null;

    function limit() { return Math.min(window.innerWidth * 0.34, 420); }
    function paint() {
      var lim = limit();
      pan = Math.max(-lim, Math.min(lim, pan));
      sc.style.setProperty('--panx', pan.toFixed(1) + 'px');
      sc.style.setProperty('--floorx', (pan * 0.55).toFixed(1) + 'px');
    }
    function glide() {
      if (Math.abs(v) < 0.12) { v = 0; raf = null; return; }
      pan += v; v *= 0.94;
      paint();
      raf = requestAnimationFrame(glide);
    }
    function down(e) {
      if (e.target.closest('.note-card,.desk-head a,.book3d')) return;
      dragging = true; start = e.clientX; base = pan; v = 0; last = e.clientX;
      sc.classList.add('dragging');
      if (raf) { cancelAnimationFrame(raf); raf = null; }
    }
    function move(e) {
      if (!dragging) return;
      pan = base + (e.clientX - start);
      v = (e.clientX - last) * 0.6; last = e.clientX;
      paint();
    }
    function up() {
      if (!dragging) return;
      dragging = false; sc.classList.remove('dragging');
      if (!raf) raf = requestAnimationFrame(glide);
    }
    sc.addEventListener('pointerdown', down);
    /* move/up 挂在 window：不用 setPointerCapture（捕获丢失会让后续点击全部失效） */
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('resize', function () { pan = 0; v = 0; paint(); });
    paint();
  }

  /* ---------------- 3D 场景视差 ---------------- */
  function initScene() {
    var sc = $('#scene');
    if (!sc || !window.matchMedia) return;
    var raf = null, tx = 0, ty = 0;
    window.addEventListener('mousemove', function (e) {
      tx = (e.clientX / window.innerWidth - 0.5);
      ty = (e.clientY / window.innerHeight - 0.5);
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = null;
        sc.style.transform = 'rotateY(' + (tx * 5).toFixed(2) + 'deg) rotateX(' + (-ty * 3).toFixed(2) + 'deg)';
      });
    });
    window.addEventListener('devicemotion', function () {});
  }

  function initNav() {
    var top = $('#top');
    if (top) top.style.boxShadow = 'none';
  }

  function initDeskCards() {
    var last = $('#dcLast'), next = $('#dcNext');
    if (last) last.addEventListener('click', function () {
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem('bioatlas.last') || 'null'); } catch (e) {}
      if (raw) Reader.open(raw.id); else if (D.books && D.books.length) Reader.open(D.books[0].id);
    });
    if (next) next.addEventListener('click', function () {
      var s = document.querySelector('#lab');
      if (s) s.scrollIntoView({ behavior: 'smooth' });
    });
  }

  function init() {
    Reader.init();
    renderShelf();
    renderLab();
    renderModels();
    renderSections();
    initSearch();
    Panel.init();
    initScene();
    initDeskPan();
    initNav();
    initDeskCards();
    paintLast();
    var t = null;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(renderShelf, 220);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
