/* ============================================================
   生命经纬 · Service Worker
   目的：二次访问/重复翻页时不必重新下载书页与 three.js。
   - 页面导航：网络优先（3.5s 超时回退缓存），保证更新能拿到
   - 书页/封面/vendor：缓存优先（内容不变，路径带版本号）
   - JS/CSS：先用缓存、后台更新（stale-while-revalidate）
   ============================================================ */
const VER = 'v2';
const CORE = 'bioatlas-core-' + VER;
const IMG = 'bioatlas-img-' + VER;

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf('bioatlas-') === 0 && k !== CORE && k !== IMG;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function put(cacheName, req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return;
  var c = caches.open(cacheName);
  c.then(function (cache) { cache.put(req, res.clone()).catch(function () {}); });
}

function cacheFirst(req, cacheName) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) { put(cacheName, req, res); return res; });
  });
}

function netFirst(req, timeoutMs) {
  return new Promise(function (resolve) {
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return; settled = true;
      caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) resolve(hit);
        else fetch(req).then(resolve).catch(function () { resolve(Response.error()); });
      });
    }, timeoutMs);
    fetch(req).then(function (res) {
      put(CORE, req, res);
      if (settled) return; settled = true; clearTimeout(timer); resolve(res);
    }).catch(function () {
      if (settled) return; settled = true; clearTimeout(timer);
      caches.match(req, { ignoreSearch: true }).then(function (hit) { resolve(hit || Response.error()); });
    });
  });
}

function swr(req) {
  return caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (res) { put(CORE, req, res); return res; }).catch(function () { return hit; });
    if (hit) { net.catch(function () {}); return hit; }
    return net;
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.headers.has('range')) return;
  if (req.mode === 'navigate') { e.respondWith(netFirst(req, 3500)); return; }
  if (/\/assets\/(pages|pages-low|thumbs-hd|thumbs)\//.test(url.pathname) || /\/vendor\//.test(url.pathname)) {
    e.respondWith(cacheFirst(req, IMG)); return;
  }
  if (/\.(js|css)$/.test(url.pathname)) { e.respondWith(swr(req)); return; }
});
