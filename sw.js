/* ============================================================
   生命经纬 · Service Worker
   目的：二次访问/重复翻页/重复打开试卷时不必重新下载书页、three.js 与 PDF。
   - 页面导航：网络优先（3.5s 超时回退缓存），保证更新能拿到
   - 书页/封面/vendor：缓存优先（同源 + jsDelivr 镜像同路径共用缓存）
   - 试卷 PDF：缓存优先（独立 DOC 缓存，最多保留 8 份），Range 分段请求直接放行
   - JS/CSS：网络优先（4s 超时回退缓存），保证修复能尽快生效
   ============================================================ */
const VER = 'v4';
const CORE = 'bioatlas-core-' + VER;
const IMG = 'bioatlas-img-' + VER;
const DOC = 'bioatlas-doc-' + VER;
const JSD_RE = /^\/gh\/1SanTi\/bioatlas@[^/]+\//i;

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf('bioatlas-') === 0 && k !== CORE && k !== IMG && k !== DOC;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function put(cacheName, req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return;
  caches.open(cacheName).then(function (cache) {
    return cache.put(req, res.clone()).then(function () {
      if (cacheName !== DOC) return;
      return cache.keys().then(function (ks) {
        if (ks.length <= 8) return;
        return Promise.all(ks.slice(0, ks.length - 8).map(function (k) { return cache.delete(k); }));
      });
    });
  }).catch(function () {});
}

function cacheFirst(req, cacheName) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) { put(cacheName, req, res); return res; });
  });
}

/* 页面导航：强制绕过浏览器 HTTP 缓存（GitHub Pages 页面缓存最长可达 10 分钟），
   7 秒内拿不到新页面才回退旧缓存，避免「刷新了还是旧版」 */
function navFetch(req, timeoutMs) {
  var url = new URL(req.url);
  var key = new Request(url.origin + url.pathname);
  return new Promise(function (resolve) {
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return; settled = true;
      caches.match(req, { ignoreSearch: true }).then(function (hit) {
        resolve(hit || Response.error());
      });
    }, timeoutMs);
    fetch(new Request(req.url, { cache: 'no-store' })).then(function (res) {
      if (res && res.ok) {
        caches.open(CORE).then(function (c) { c.put(key, res.clone()).catch(function () {}); });
      }
      if (settled) return; settled = true; clearTimeout(timer); resolve(res);
    }).catch(function () {
      if (settled) return; settled = true; clearTimeout(timer);
      caches.match(req, { ignoreSearch: true }).then(function (hit) { resolve(hit || Response.error()); });
    });
  });
}

function netFirst(req) {
  return new Promise(function (resolve) {
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return; settled = true;
      caches.match(req).then(function (hit) { resolve(hit || Response.error()); });
    }, 4000);
    fetch(new Request(req.url, { cache: 'no-store' })).then(function (res) {
      if (res && res.ok) put(CORE, req, res);
      if (settled) return; settled = true; clearTimeout(timer); resolve(res);
    }).catch(function () {
      if (settled) return; settled = true; clearTimeout(timer);
      caches.match(req).then(function (hit) { resolve(hit || Response.error()); });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;
  var url = new URL(req.url);
  var same = url.origin === self.location.origin;
  var jsd = url.origin === 'https://cdn.jsdelivr.net' && JSD_RE.test(url.pathname);
  if (!same && !jsd) return;
  var path = jsd ? url.pathname.replace(JSD_RE, '/') : url.pathname;
  if (same && req.mode === 'navigate') { e.respondWith(navFetch(req, 7000)); return; }
  if (/\/assets\/(pages|pages-low|thumbs-hd|thumbs)\//.test(path) || /\/vendor\//.test(path)) {
    e.respondWith(cacheFirst(req, IMG)); return;
  }
  if (same && /\/assets\/papers\//.test(path)) { e.respondWith(cacheFirst(req, DOC)); return; }
  if (same && /\.(js|css)$/.test(path)) { e.respondWith(netFirst(req)); return; }
});
