/* ============================================================
   scene3d.js — 真 WebGL 3D 书桌（开始界面 + 3D 阅读界面）
   俯视视角、可自由拖动旋转、滚轮缩放、翻页动画
   ============================================================ */
const THREE = await (async () => {
  const LOCAL = './vendor/three.module.min.js';
  const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
  function load(u, ms) {
    return Promise.race([
      import(u),
      new Promise((_, rej) => setTimeout(() => rej(new Error('three load timeout')), ms))
    ]);
  }
  /* 优先同源（GitHub Pages gzip ~167KB，且可被 Service Worker 缓存）；失败再走 CDN */
  try { return await load(LOCAL, 30000); }
  catch (e) { return await load(CDN, 9000); }
})();

const $ = (s) => document.querySelector(s);
const pad3 = (n) => ('00' + n).slice(-3);
const PAGE_V = { 'g8shang-2025': 2 };
const LOW_V = { 'g8shang-2025': 2 };
/* 低清（正常阅读，约 1000×1400）与高清（放大 ≥155% 时按需加载）分离：翻页更快、首读更省流量 */
const ASSET_CDN = 'https://cdn.jsdelivr.net/gh/1SanTi/bioatlas@main/';
/* 高中 5 本目前只发布一套 144dpi 书页（pages-low），高清模式也回退读取同一套，避免重复体积 */
const pageRel = (b, n, hi) => {
  const useHi = hi && b.zone !== 'senior';
  const dir = useHi ? 'assets/pages/' : 'assets/pages-low/';
  const v = (useHi ? PAGE_V : LOW_V)[b.id];
  return dir + b.id + '/page-' + pad3(n) + '.webp' + (v ? '?v=' + v : '');
};
const pageSrc = (b, n, hi) => pageRel(b, n, hi);
/* 线上实测 GitHub Pages 相对路径偶发极慢/断流；jsDelivr 同文件稳定得多，CDN 优先、本站兜底 */
const pageAttempts = (b, n, hi) => { const rel = pageRel(b, n, hi); return [ASSET_CDN + rel, rel, ASSET_CDN + rel, rel]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeIO = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const wrap = $('#glWrap');
const canvas = $('#gl');
const tip = $('#glTip');
const fadeEl = $('#glFade');
const D = window.BIO_DATA || {};

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { renderer = null; }
if (!renderer) { window.Bio3D = { ok: false }; wrap.style.display = 'none'; }

const api = { ok: !!renderer };
window.Bio3D = api;
if (renderer) boot();

function boot() {
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
/* WebGL 上下文异常（显存紧张 / 切后台 / 大窗口）时：阻止默认丢失、给出恢复提示，恢复后自动降分辨率重绘。
   电脑上最大化窗口或放大页面时最容易触发，所以恢复时强制走一次 resize() 限制画布像素总量。 */
let glLostTip = null;
function showGlLostTip() {
  if (!glLostTip) {
    glLostTip = document.createElement('div');
    glLostTip.id = 'glLostTip';
    glLostTip.style.cssText = 'position:absolute;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(10,8,6,.92);color:#f3ecdd;font:14px/1.7 system-ui,sans-serif;text-align:center;padding:24px;';
    glLostTip.innerHTML = '<div>3D 画面正在自动恢复…<br><span style="opacity:.65;font-size:12px">已开启省显存模式；若长时间无响应可点下面按钮重新载入</span></div>';
    const rb = document.createElement('button');
    rb.type = 'button'; rb.textContent = '重新载入';
    rb.style.cssText = 'border:1px solid rgba(255,235,200,.35);background:rgba(255,235,200,.1);color:#f3ecdd;border-radius:999px;padding:8px 20px;font-size:13px;cursor:pointer';
    rb.addEventListener('click', () => { try { location.reload(); } catch (e) {} });
    glLostTip.appendChild(rb);
    wrap.appendChild(glLostTip);
  }
  glLostTip.style.display = 'flex';
}
function hideGlLostTip() { if (glLostTip) glLostTip.style.display = 'none'; }
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  showGlLostTip();
}, false);
canvas.addEventListener('webglcontextrestored', () => {
  hideGlLostTip();
  try { resize(); renderer.shadowMap.needsUpdate = true; } catch (err) {}
}, false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0806);
scene.fog = new THREE.Fog(0x0a0806, 9, 24);

/* ---------- 程序化纹理 ---------- */
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
/* 深色胡桃木桌面 */
const woodTex = canvasTex(1024, 1024, (g, w, h) => {
  const pw = w / 5;
  for (let i = 0; i < 5; i++) {
    const b = 40 + Math.random() * 16;
    g.fillStyle = 'rgb(' + (b + 34) + ',' + (b + 12) + ',' + (b - 10) + ')';
    g.fillRect(i * pw, 0, pw, h);
    for (let k = 0; k < 90; k++) {
      g.strokeStyle = 'rgba(18,' + (10 + Math.random() * 12) + ',4,' + (.10 + Math.random() * .28) + ')';
      g.lineWidth = .6 + Math.random() * 1.8;
      const x = i * pw + Math.random() * pw, ph = Math.random() * 9;
      g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= h; y += 14) g.lineTo(x + Math.sin(y * .011 + ph) * 7 + Math.sin(y * .047 + ph) * 1.7, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(i * pw, 0, 2, h);
    g.fillStyle = 'rgba(255,220,170,.05)'; g.fillRect(i * pw + 2, 0, 2, h);
  }
}, [3.4, 3.4]);
/* 纸面 / 书页侧面 */
const paperTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#fbf7ec'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = 'rgba(120,95,60,' + Math.random() * .06 + ')';
    g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }
});
const edgeTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#f4eedf'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) {
    g.fillStyle = 'rgba(120,95,60,' + (.18 + Math.random() * .22) + ')';
    g.fillRect(0, y, w, 1);
  }
});

/* ---------- 灯光与镜头 ---------- */
const cam = new THREE.PerspectiveCamera(34, 1, .1, 100);
const view = { az: 0, el: .95, dist: 8.6, tx: 0, ty: .2, tz: .55 };
const goal = Object.assign({}, view);

scene.add(new THREE.HemisphereLight(0xfff1dc, 0x1a100a, .5));
const key = new THREE.DirectionalLight(0xfff0d8, .7);
key.position.set(2.6, 7, 4.2);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = key.shadow.camera.bottom = -7;
key.shadow.camera.right = key.shadow.camera.top = 7;
key.shadow.bias = -0.0004;
key.shadow.normalBias = .02;
scene.add(key);
const lamp = new THREE.SpotLight(0xffd9a0, 40, 22, .7, .95, 1.4);
lamp.position.set(-1.2, 8.5, 2.4);
lamp.castShadow = true;
lamp.shadow.mapSize.set(1024, 1024);
lamp.shadow.bias = -0.0004;
lamp.shadow.normalBias = .02;
scene.add(lamp);
scene.add(lamp.target);
lamp.target.position.set(0, 0, .3);

/* ---------- 书桌 ---------- */
const desk = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ map: woodTex, roughness: .58, metalness: .06 })
);
desk.rotation.x = -Math.PI / 2;
desk.receiveShadow = true;
scene.add(desk);

/* ---------- 桌面小物件：让书桌不空 ---------- */
function std(color, opt) { return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: .55 }, opt || {})); }
function addProp(mesh, x, z, ry) {
  mesh.position.set(x, mesh.position.y, z); mesh.rotation.y = ry;
  mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh); return mesh;
}
(function props() {
  const pencil = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.034, .034, 1.5, 6), std(0xe0a93b));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(.034, .16, 12), std(0xe9cfa6)); tip.position.y = -.83; tip.rotation.x = Math.PI;
  const lead = new THREE.Mesh(new THREE.ConeGeometry(.011, .05, 10), std(0x222222)); lead.position.y = -.9; lead.rotation.x = Math.PI;
  const eraser = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .1, 16), std(0xe58a8a)); eraser.position.y = .8;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(.036, .036, .08, 16), std(0xc9c2a8, { metalness: .7, roughness: .3 })); band.position.y = .72;
  pencil.add(body, tip, lead, eraser, band);
  pencil.rotation.z = Math.PI / 2; pencil.position.y = .035;
  addProp(pencil, 2.9, 1.45, -.35);
  addProp(new THREE.Mesh(new THREE.BoxGeometry(.3, .09, .13), std(0xf3f0e6)), -2.95, 1.25, .3).position.y = .045;
  const ruler = new THREE.Mesh(new THREE.BoxGeometry(1.6, .012, .17), std(0xdfe9f3, { transparent: true, opacity: .6, roughness: .2 }));
  addProp(ruler, .2, -1.75, .06).position.y = .006;
  const mug = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.21, .19, .36, 40, 1, true), std(0x3f6b4f, { side: THREE.DoubleSide }));
  cup.position.y = .18;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(.19, 40), std(0x3f6b4f)); bottom.rotation.x = -Math.PI / 2; bottom.position.y = .004;
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(.19, 40), std(0x2a1a0e, { roughness: .25 })); coffee.rotation.x = -Math.PI / 2; coffee.position.y = .3;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.1, .025, 12, 28), std(0x3f6b4f)); handle.position.set(.23, .19, 0);
  mug.add(cup, bottom, coffee, handle);
  addProp(mug, 3.0, -1.75, -.6);
})();

/* ---------- 书页贴图 ----------
   两档分辨率：低清（高 1400，常驻缓存，桌面与常规视角用，省显存）
   高清（原始 300dpi，约 2173×3071，放大 ≥155% 时自动替上，保证放大后字迹清晰）
   LRU 缓存，正在显示的页不会被淘汰。 */
const W = 1, H = 1.413;
const texCache = new Map(), texBusy = new Map();      /* 低清 */
const hiCache = new Map(), hiBusy = new Map();        /* 高清 */
const coverCache = new Map(), coverBusy = new Map();  /* 合上的封面：单独缓存，不参与书页 LRU */
const MAXTEX = 24, MAXHI = 3;
const LOW_H = 1400, HI_H = 2400;   /* 高清页 2400 高已足够 500% 放大，显存占用比 3072 少约 40% */
let hiMode = false, hiAskK = -1, hiZoneSince = 0;

function touchMap(map, key) { const v = map.get(key); if (!v) return; map.delete(key); map.set(key, v); }
function liveKeys() {
  const s = new Set();
  const b = openB && openB.userData.book;
  if (b) { s.add(b.id + ':' + (2 * openSpread + 1)); s.add(b.id + ':' + (2 * openSpread + 2)); }
  /* 只保护书桌上「当前真正贴着的」封面 / 第一页，不能把所有书的 :1 都当常驻页，
     否则 10 本书 + 当前跨页会占满小缓存，把即将翻到的书页淘汰掉（左页永远不更新）。 */
  closed.forEach((g) => {
    const u = g.userData; if (!u) return;
    [u.face, u.first].forEach((mesh) => {
      const t = mesh && mesh.material && mesh.material.map;
      if (t && t.userData && t.userData.key) s.add(t.userData.key);
    });
  });
  return s;
}
function evictMap(map, max) {
  const live = liveKeys();
  let guard = map.size * 2 + 8, rotated = 0;
  while (map.size > max && guard-- > 0) {
    const k = map.keys().next().value;
    if (live.has(k)) {                       /* 正在显示的页不淘汰 */
      touchMap(map, k);
      if (++rotated >= map.size) break;      /* 全是常驻页，淘汰结束 */
      continue;
    }
    rotated = 0;
    map.get(k).dispose(); map.delete(k);
  }
}
/* 画布被跨域污染时 WebGL 上传会得到黑页：探测到污染即回退白纸并提示 */
let taintWarned = false;
function warnTaint() {
  if (taintWarned) return;
  taintWarned = true;
  const w = document.createElement('div');
  w.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:99;' +
    'max-width:82%;background:rgba(30,20,10,.92);color:#f3e9d8;padding:12px 18px;border-radius:12px;' +
    'font:13px/1.7 system-ui,sans-serif;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.4);';
  w.innerHTML = '教材图片被浏览器跨域安全策略拦截，书页暂以空白显示。' +
    '请访问线上网址查看完整 3D 效果，或点右上角「平面」模式继续阅读。';
  document.body.appendChild(w);
  setTimeout(() => w.remove(), 12000);
}
function loadImgOnce(url, ms) {
  return new Promise((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    let settled = false;
    const timer = setTimeout(() => { if (settled) return; settled = true; im.onload = im.onerror = null; resolve(null); }, ms);
    im.onload = () => { if (settled) return; settled = true; clearTimeout(timer); resolve(im); };
    im.onerror = () => { if (settled) return; settled = true; clearTimeout(timer); resolve(null); };
    im.src = url;
  });
}
const texRetry = new Map();
const texReady = { n: 0 };
function applyLoadedTex(book, n, hi, t) {
  if (!openB || openB.userData.book !== book) return;
  const k = openSpread;
  if (hi) {
    if (openSpread === k && zoomRatio() >= HI_MIN * .9) applyHi(k);
    return;
  }
  if (hiMode) return;
  const want = n === 2 * k + 1 ? 'lm' : n === 2 * k + 2 ? 'rm' : null;
  if (want) { setMap(openB.userData[want], t); try { redrawInk(); } catch (e) {} }
}
/* 纸面回退后继续在后台补拉真正的书页：弱网下先保证翻页/打开不卡死，图到了再替换，避免永久空白 */
function scheduleTexRetry(book, n, hi, key) {
  const rk = (hi ? 'hi:' : 'lo:') + key;
  const c = texRetry.get(rk) || 0;
  if (c >= 6) return;
  texRetry.set(rk, c + 1);
  setTimeout(() => {
    if (openB && openB.userData.book === book && (hi ? hiCache : texCache).has(key)) return;
    loadPageTex(book, n, hi, true).then((t) => {
      if (t !== paperTex) texRetry.delete(rk);
      else scheduleTexRetry(book, n, hi, key);
    });
  }, 2500 + c * 1500);
}
function loadPageTex(book, n, hi, bg) {
  const cache = hi ? hiCache : texCache, busyMap = hi ? hiBusy : texBusy;
  const key = book.id + ':' + n;
  if (cache.has(key)) { touchMap(cache, key); return Promise.resolve(cache.get(key)); }
  if (busyMap.has(key)) return busyMap.get(key);
  const p = (async () => {
    if (n < 1 || n > book.pages) return paperTex;
    /* 前台（打开/翻页）只在 CDN 与本站各等一次，尽快回退并继续；后台补拉再试更多轮 */
    const allUrls = pageAttempts(book, n, hi);
    const urls = bg ? allUrls : allUrls.slice(0, 2);
    const perMs = Math.min(api.texTimeout || 12000, bg ? 12000 : 7500);
    let im = null;
    for (let i = 0; i < urls.length && !im; i++) {
      if (i) await new Promise((r) => setTimeout(r, 250 * i));
      im = await loadImgOnce(urls[i], perMs);
    }
    if (!im) {
      if (!bg) scheduleTexRetry(book, n, hi, key);
      return paperTex;
    }
    try {
      const s = Math.min(1, (hi ? HI_H : LOW_H) / im.naturalHeight);
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      const g = c.getContext('2d');
      const useF = hi && g.filter !== undefined;
      if (useF) g.filter = 'contrast(1.04) saturate(1.03)';
      g.fillStyle = '#fbf8ef'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      if (useF) g.filter = 'none';
      try { g.getImageData(0, 0, 1, 1); } catch (e) {
        warnTaint(); return paperTex;
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), hi ? 8 : 4);
      t.userData.key = key;
      t.userData.hi = !!hi;
      cache.set(key, t); evictMap(cache, hi ? MAXHI : MAXTEX);
      texRetry.delete((hi ? 'hi:' : 'lo:') + key);
      texReady.n++;
      applyLoadedTex(book, n, hi, t);
      if (api.texDelay) await new Promise((r) => setTimeout(r, api.texDelay));
      return t;
    } catch (e) { return paperTex; }
  })().catch(() => paperTex).then((t) => { busyMap.delete(key); return t; });
  busyMap.set(key, p); return p;
}
function pageTex(book, n) { return loadPageTex(book, n, false); }
/* 书桌封面贴图：360px 小图（约 30KB），弱网也能秒开；不再用整页 300dpi 大图当封面 */
function coverSrc(b) { return 'assets/thumbs-hd/' + b.id + '.webp'; }
const coverAttempts = (b) => { const rel = coverSrc(b); return [ASSET_CDN + rel, rel, ASSET_CDN + rel, rel]; };
function coverTex(book) {
  const key = book.id + ':cover';
  if (coverCache.has(key)) return Promise.resolve(coverCache.get(key));
  if (coverBusy.has(key)) return coverBusy.get(key);
  const p = (async () => {
    const urls = coverAttempts(book);
    let im = null;
    for (let i = 0; i < urls.length && !im; i++) {
      if (i) await new Promise((r) => setTimeout(r, 300 * i));
      im = await loadImgOnce(urls[i], 10000);
    }
    if (!im) return paperTex;
    try {
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d');
      g.fillStyle = '#fbf8ef'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0);
      g.getImageData(0, 0, 1, 1);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      t.userData.key = key;
      coverCache.set(key, t);
      return t;
    } catch (e) { return paperTex; }
  })().then((t) => { coverBusy.delete(key); return t; });
  coverBusy.set(key, p); return p;
}
function pageTexHi(book, n) { return loadPageTex(book, n, true); }
function pageMat() { return new THREE.MeshStandardMaterial({ map: paperTex, roughness: .92 }); }
function setMap(mat, tex) { mat.map = tex; mat.needsUpdate = true; }
function pagePlane(mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
  return m;
}
const edgeMat = new THREE.MeshStandardMaterial({ map: edgeTex, roughness: .9 });

/* ---------- 动画工具 ---------- */
const tweens = [];
function tween(dur, fn) {
  if (reduced) dur = 1;
  return new Promise((res) => tweens.push({ t0: performance.now(), dur: dur, fn: fn, res: res }));
}
function stepTweens(now) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    let t = (now - tw.t0) / tw.dur;
    if (t >= 1) t = 1;
    tw.fn(t);
    if (t === 1) { tweens.splice(i, 1); tw.res(); }
  }
}

/* ---------- 开始界面：平躺在书桌上的教材 ---------- */
let state = 'start';            /* start | opening | reader */
let viewMode = 'spread';       /* spread | flat */
let openB = null, openSpread = 0, busy = false;
const closed = [];
const ZONES = (D.bookZones && D.bookZones.length) ? D.bookZones
  : [{ id: 'junior', name: '初中区' }, { id: 'senior', name: '高中区' }, { id: 'university', name: '大学区' }];
let activeZone = ZONES[0].id;
function zoneOf(g) { return (g.userData.book && g.userData.book.zone) || 'junior'; }
function booksInZone(z) { return closed.filter((g) => zoneOf(g) === z); }

function makeClosed(b) {
  const g = new THREE.Group();
  const col = std(new THREE.Color(b.color).getHex(), { roughness: .5 });
  const ct = .02, pt = .07;   /* 真实课本比例：内页厚度约为宽度的 7% */
  const under = new THREE.Mesh(new THREE.BoxGeometry(1.07, ct, 1.06 * H), col);
  under.position.y = ct / 2;
  const block = new THREE.Mesh(new THREE.BoxGeometry(1.0, pt, H), edgeMat);
  block.position.set(.012, ct + pt / 2, 0);
  /* 书脊：与封面同色，封住左侧书口，让合上的书是一整本有封皮的书 */
  const spine = new THREE.Mesh(new THREE.BoxGeometry(.045, ct + pt + .012, 1.06 * H), col);
  spine.position.set(-.523, ct + pt / 2, 0);
  /* 封面绕左侧书脊翻开 */
  const pivot = new THREE.Group();
  pivot.position.set(-.535, ct + pt, 0);
  const cover = new THREE.Mesh(new THREE.BoxGeometry(1.07, ct, 1.06 * H), col);
  cover.position.set(.535, ct / 2, 0);
  const face = pagePlane(pageMat());
  face.position.set(.535, ct + .002, 0);
  pivot.add(cover, face);
  /* 封面下面露出的第一页 */
  const first = pagePlane(pageMat());
  first.position.set(.012, ct + pt + .003, 0);
  first.visible = false;
  g.add(under, block, spine, pivot, first);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = {
    book: b, pivot: pivot, face: face, first: first, lift: 0, cover: 0, tilt: 0,
    hov: false, phase: Math.random() * 6.28, home: new THREE.Vector3(), yaw: 0, sink: 0
  };
  coverTex(b).then((t) => setMap(face.material, t));
  g.scale.setScalar(1.14);
  scene.add(g);
  closed.push(g);
  return g;
}

/* 封面临时加载失败（弱网/抖动）时回退成了纸面贴图：回到书桌或面板重新可见时自动重试，直到封面出来 */
let coverRetryT = 0, coverRetryN = 0;
function refreshClosedCovers() {
  clearTimeout(coverRetryT); coverRetryT = 0;
  let pending = 0;
  closed.forEach((g) => {
    const u = g.userData, b = u && u.book;
    if (!b || !u.face || u.face.material.map !== paperTex) return;
    pending++;
    coverTex(b).then((t) => {
      if (t && t !== paperTex && u.face.material.map === paperTex) setMap(u.face.material, t);
    });
  });
  if (pending && coverRetryN < 4) { coverRetryN++; coverRetryT = setTimeout(refreshClosedCovers, 5000); }
  else if (!pending) coverRetryN = 0;
}

function zonePositions(n, narrow) {
  if (!n) return [];
  if (n === 1) return [[0, .3]];
  if (n === 2) return narrow ? [[-.82, 1.25], [.82, 1.25]] : [[-1.06, .25], [1.06, .2]];
  if (n === 3) return narrow ? [[0, .45], [-.82, -1.15], [.82, -1.15]] : [[-2.0, .25], [0, .42], [2.0, .2]];
  if (n === 4) return narrow ? [[-.82, 1.25], [.82, 1.25], [-.82, -1.15], [.82, -1.15]] : [[-2.72, .25], [-.9, .5], [.9, .12], [2.72, .38]];
  /* 5 本及以上：按行排布（窄屏 2 列 / 宽屏 3 列），供后续分区扩充 */
  const cols = narrow ? 2 : 3, rows = Math.ceil(n / cols), pos = [];
  const xg = narrow ? .84 : 1.55, zg = narrow ? 2.0 : 1.75;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), col = i % cols;
    const inRow = Math.min(cols, n - row * cols);
    pos.push([(col - (inRow - 1) / 2) * 2 * xg, (row - (rows - 1) / 2) * zg + .25]);
  }
  return pos;
}
function preset(name) {
  const narrow = wrap.clientWidth / Math.max(1, wrap.clientHeight) < .9;
  if (name === 'start') {
    const n = booksInZone(activeZone).length;
    if (n === 0) return narrow ? { az: 0, el: 1.06, dist: 13.2, tx: 0, ty: .1, tz: .25 } : { az: 0, el: 1.08, dist: 8.2, tx: 0, ty: .12, tz: .35 };
    if (n === 1) return narrow ? { az: 0, el: 1.0, dist: 10.8, tx: 0, ty: .1, tz: .2 } : { az: 0, el: 1.02, dist: 5.3, tx: 0, ty: .1, tz: .3 };
    if (n <= 3) return narrow ? { az: 0, el: 1.0, dist: 13.4, tx: 0, ty: .1, tz: .25 } : { az: 0, el: 1.04, dist: 7.2, tx: 0, ty: .1, tz: .4 };
    return narrow
      ? { az: 0, el: 1.0, dist: 13.4, tx: 0, ty: .1, tz: .25 }
      : { az: 0, el: 1.06, dist: 7.9, tx: 0, ty: .12, tz: .45 };
  }
  if (name === 'single') return { az: 0, el: 1.0, dist: 2.75, tx: W / 2, ty: .1, tz: 0 };
  return narrow
    ? { az: 0, el: 1.12, dist: 6.6, tx: 0, ty: .1, tz: 0 }
    : { az: 0, el: .74, dist: 4.5, tx: 0, ty: .08, tz: 0 };
}
function layout() {
  const cw = wrap.clientWidth, ch = wrap.clientHeight;
  if (!cw || !ch) return;   /* 面板隐藏时尺寸为 0，不要按 0 宽窄屏把书摆错位 */
  const narrow = cw / Math.max(1, ch) < .9;
  const list = booksInZone(activeZone);
  const pos = zonePositions(list.length, narrow);
  const yaw = [.11, -.07, .07, -.12];
  list.forEach((g, i) => {
    g.userData.home.set(pos[i][0], 0, pos[i][1]);
    g.userData.yaw = list.length === 1 ? 0 : yaw[i % yaw.length];
  });
  if (state === 'start') Object.assign(goal, preset('start'));
  return narrow;
}

/* ---------- 阅读界面：摊开的书 ---------- */
/* 书下柔和的接触阴影：替代原先由右前方主光把整本书投到桌面左侧的大块硬阴影 */
let contactShadowTex = null;
function getContactShadowTex() {
  if (contactShadowTex) return contactShadowTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 18, 128, 128, 126);
  grd.addColorStop(0, 'rgba(18,11,5,.58)');
  grd.addColorStop(.52, 'rgba(18,11,5,.34)');
  grd.addColorStop(.82, 'rgba(18,11,5,.10)');
  grd.addColorStop(1, 'rgba(18,11,5,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  contactShadowTex = new THREE.CanvasTexture(c);
  return contactShadowTex;
}
function makeOpen(b) {
  const g = new THREE.Group();
  const col = std(new THREE.Color(b.color).getHex(), { roughness: .5 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.14, .05, 1.07 * H), col);
  base.position.y = .025; base.castShadow = false; base.receiveShadow = false;
  const lb = new THREE.Mesh(new THREE.BoxGeometry(W, .05, H), edgeMat);
  lb.position.set(-W / 2, .075, 0); lb.castShadow = false;
  const rb = lb.clone(); rb.position.x = W / 2;
  /* 两侧同色封皮立边：把最外侧书口用封面颜色封起来（书皮包住内页） */
  const rimL = new THREE.Mesh(new THREE.BoxGeometry(.024, .1, 1.07 * H), col);
  rimL.position.set(-1.06, .05, 0); rimL.castShadow = false; rimL.receiveShadow = false;
  const rimR = rimL.clone(); rimR.position.x = 1.06;
  const lp = pagePlane(pageMat()); lp.position.set(-W / 2, .102, 0);
  const rp = pagePlane(pageMat()); rp.position.set(W / 2, .102, 0);
  /* 笔记层：每页一张透明 canvas 贴图，盖在书页上方一点点，随书页一起透视/缩放/平移 */
  const inkCvL = document.createElement('canvas'); inkCvL.width = 1024; inkCvL.height = Math.round(1024 * H / W);
  const inkCvR = document.createElement('canvas'); inkCvR.width = 1024; inkCvR.height = inkCvL.height;
  const inkTexL = new THREE.CanvasTexture(inkCvL), inkTexR = new THREE.CanvasTexture(inkCvR);
  [inkTexL, inkTexR].forEach((t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  });
  const inkMatL = new THREE.MeshBasicMaterial({ map: inkTexL, transparent: true, depthWrite: false, toneMapped: false });
  const inkMatR = new THREE.MeshBasicMaterial({ map: inkTexR, transparent: true, depthWrite: false, toneMapped: false });
  const inkL = new THREE.Mesh(new THREE.PlaneGeometry(W, H), inkMatL); inkL.rotation.x = -Math.PI / 2; inkL.position.set(-W / 2, .1038, 0); inkL.renderOrder = 2;
  const inkR = new THREE.Mesh(new THREE.PlaneGeometry(W, H), inkMatR); inkR.rotation.x = -Math.PI / 2; inkR.position.set(W / 2, .1038, 0); inkR.renderOrder = 2;
  /* 翻动的纸：细分网格，每帧逐顶点弯曲，像真纸一样卷着翻过去。
     两面共用同一套形变；背面用 BackSide 渲染，转到左半边时才朝上。 */
  const sheet = new THREE.Group();
  sheet.position.y = .108;
  const segX = 26, segY = 16;
  const fg = new THREE.PlaneGeometry(W, H, segX, segY);
  fg.rotateX(-Math.PI / 2);
  fg.translate(W / 2, 0, 0);
  const bg = fg.clone();
  const fuv = fg.attributes.uv, buv = bg.attributes.uv;
  /* 翻过去以后 x 方向反转，背面贴图左右镜像补偿，文字才是正的 */
  for (let i = 0; i < buv.count; i++) buv.setX(i, 1 - fuv.getX(i));
  buv.needsUpdate = true;
  const frontMat = new THREE.MeshStandardMaterial({ map: paperTex, roughness: .86, side: THREE.FrontSide });
  const backMat = new THREE.MeshStandardMaterial({ map: paperTex, roughness: .86, side: THREE.BackSide });
  const sf = new THREE.Mesh(fg, frontMat);
  const sb = new THREE.Mesh(bg, backMat);
  sf.castShadow = sb.castShadow = false;
  sf.receiveShadow = sb.receiveShadow = false;
  sheet.add(sf, sb);
  sheet.visible = false;
  /* 居中柔和接触阴影（左右对称，不再有左侧大黑块） */
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(2.72, 1.6),
    new THREE.MeshBasicMaterial({ map: getContactShadowTex(), transparent: true, opacity: .82, depthWrite: false, toneMapped: false })
  );
  contact.rotation.x = -Math.PI / 2; contact.position.y = .006; contact.renderOrder = -1;
  g.add(contact, base, lb, rb, rimL, rimR, lp, rp, inkL, inkR, sheet);
  g.userData = { book: b, lm: lp.material, rm: rp.material, sfm: frontMat, sbm: backMat,
                 ink: { cvL: inkCvL, cvR: inkCvR, texL: inkTexL, texR: inkTexR, L: inkL, R: inkR },
                 sheet: sheet, fg: fg, bg: bg, segX: segX, segY: segY,
                 basePos: Float32Array.from(fg.attributes.position.array),
                 turn: 0, lp: lp, rp: rp, lb: lb };
  scene.add(g);
  return g;
}
function setOpen(book) {
  if (openB) scene.remove(openB);
  openB = makeOpen(book);
}
/* 提前把「下一页」放到下面：2k+3 是翻过去那张纸的背面、2k+4 是翻开后露出的右页。
   这样用户点下一页瞬间贴图已在缓存里，翻页动画零等待，也不会出现「卡在上一页」。 */
let preT = 0;
function preloadNext(b, k) {
  [2 * k + 3, 2 * k + 4].forEach((n) => { if (n >= 1 && n <= b.pages) pageTex(b, n); });
  /* 往回翻的那一跨页稍后再预热，别和下一页抢带宽 */
  clearTimeout(preT);
  preT = setTimeout(() => {
    if (!openB || openSpread !== k) return;
    [2 * k - 1, 2 * k].forEach((n) => { if (n >= 1 && n <= b.pages) pageTex(b, n); });
  }, 900);
}
/* ---------- 3D 书页笔记：读取 app.js 的 inkData，画进每页 canvas 贴图 ---------- */
const INK_COL = '#1f2937';
function inkReader() { return (window.BioApp && window.BioApp.reader && window.BioApp.reader.inkInfo) ? window.BioApp.reader : null; }
function inkOnNow() { const R = inkReader(); return !!(R && R.inkInfo().on && state === 'reader'); }
function inkToolNow() { const R = inkReader(); return R ? R.inkInfo().tool : 'pen'; }
function inkStrokesOf(n) { const R = inkReader(); return R ? R.inkStrokes(n) : []; }
function inkPageScale(cv) { return cv.width / 708; }   /* 2D 视图 box 1416×1000 → 单页 708×1000 */
function paintInkPage(cv, pageNo) {
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  const list = inkStrokesOf(pageNo), sc = inkPageScale(cv);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < list.length; i++) {
    const st = list[i], p = st.p; if (!p || !p.length) continue;
    g.globalAlpha = st.m ? 0.38 : 1;
    g.strokeStyle = st.c || INK_COL; g.lineWidth = (st.w || 4.2) * sc;
    g.beginPath();
    const P = p.map((q) => [
      Math.max(0, Math.min(1, (q[0] - (pageNo % 2 === 1 ? 0 : .5)) * 2)) * cv.width,
      Math.max(0, Math.min(1, q[1])) * cv.height
    ]);
    if (P.length === 1) { g.moveTo(P[0][0], P[0][1]); g.lineTo(P[0][0] + .01, P[0][1] + .01); }
    else {
      g.moveTo(P[0][0], P[0][1]);
      for (let j = 1; j < P.length - 1; j++) {
        const mx = (P[j][0] + P[j + 1][0]) / 2, my = (P[j][1] + P[j + 1][1]) / 2;
        g.quadraticCurveTo(P[j][0], P[j][1], mx, my);
      }
      const e = P[P.length - 1]; g.lineTo(e[0], e[1]);
    }
    g.stroke();
    g.globalAlpha = 1;
  }
}
function redrawInk() {
  if (!openB || !openB.userData.ink) return;
  const u = openB.userData, k = openSpread;
  paintInkPage(u.ink.cvL, 2 * k + 1);
  paintInkPage(u.ink.cvR, 2 * k + 2);
  u.ink.texL.needsUpdate = true; u.ink.texR.needsUpdate = true;
}
function inkSegmentOn(side, x0, y0, x1, y1, sty) {
  if (!openB || !openB.userData.ink) return;
  const u = openB.userData.ink, cv = side ? u.cvR : u.cvL, g = cv.getContext('2d'), sc = inkPageScale(cv);
  const s2 = sty || { c: INK_COL, w: 4.2, m: 0 };
  g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = s2.m ? 0.38 : 1;
  g.strokeStyle = s2.c || INK_COL; g.lineWidth = (s2.w || 4.2) * sc;
  g.beginPath(); g.moveTo(x0 * cv.width, y0 * cv.height); g.lineTo(x1 * cv.width, y1 * cv.height); g.stroke();
  g.globalAlpha = 1;
  (side ? u.texR : u.texL).needsUpdate = true;
}
function inkHitPage(e) {
  if (!openB) return null;
  const r = wrap.getBoundingClientRect();
  const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -((e.clientY - r.top) / r.height) * 2 + 1;
  rayCam.set(nx, ny); ray.setFromCamera(rayCam, cam);
  const u = openB.userData;
  const hits = ray.intersectObjects([u.lp, u.rp], false);
  if (!hits.length || !hits[0].uv) return null;
  const h = hits[0], uv = h.uv;
  const side = h.object === u.rp ? 1 : 0;
  const xp = clamp(uv.x, 0, 1), y = clamp(1 - uv.y, 0, 1);
  return { side: side, page: 2 * openSpread + 1 + side, x: side ? .5 + xp * .5 : xp * .5, y: y, xp: xp };
}
const rayCam = new THREE.Vector2();
let inkDraw = null;

function paintSpread(k) {
  const b = openB.userData.book, u = openB.userData;
  openSpread = k;
  hiMode = false; hiAskK = -1;
  const l = 2 * k + 1, r = 2 * k + 2;
  const tl = texCache.get(b.id + ':' + l), tr = texCache.get(b.id + ':' + r);
  if (tl) setMap(u.lm, tl);   /* 已在缓存就同步上屏，不等异步 */
  if (tr) setMap(u.rm, tr);
  const waiting = !(tl && tr);
  if (waiting && api.onWait) api.onWait(true);
  Promise.all([pageTex(b, l), pageTex(b, r)]).then((ts) => {
    if (openSpread !== k || !openB) { if (waiting && api.onWait) api.onWait(false); return; }
    if (waiting && api.onWait) api.onWait(false);
    if (hiMode) return;   /* 高清已上屏时不被低清覆盖 */
    setMap(u.lm, ts[0]);
    setMap(u.rm, ts[1]);
  });
  preloadNext(b, k);
  hiZoneSince = 0;
  redrawInk();
}
/* turn: 0=平摊在右页，PI=完全翻到左页；中间状态纸会自然弯曲 */
function bendSheet(u) {
  const turn = u.turn;
  const nx = u.segX, ny = u.segY;
  const curl = Math.sin(turn) * .95;
  const arch = Math.sin(turn) * .2;
  const xs = new Float32Array(nx + 1), zs = new Float32Array(nx + 1);
  let x = 0, z = 0;
  for (let i = 0; i <= nx; i++) {
    const f = i / nx;
    xs[i] = x; zs[i] = z;
    const ang = turn + curl * Math.sin(Math.PI * f);
    x += Math.cos(ang) * W / nx;
    z -= Math.sin(ang) * W / nx;
  }
  const pf = u.fg.attributes.position, pb = u.bg.attributes.position, base = u.basePos;
  for (let row = 0; row <= ny; row++) {
    for (let col = 0; col <= nx; col++) {
      const idx = (row * (nx + 1) + col) * 3;
      const f = col / nx;
      const y = base[idx + 1] + arch * Math.sin(Math.PI * f);
      const z = zs[col] + base[idx + 2];
      pf.array[idx] = xs[col]; pf.array[idx + 1] = y; pf.array[idx + 2] = z;
      pb.array[idx] = xs[col]; pb.array[idx + 1] = y; pb.array[idx + 2] = z;
    }
  }
  pf.needsUpdate = true; pb.needsUpdate = true;
  u.fg.computeVertexNormals(); u.bg.computeVertexNormals();
}
function hideSheet() {
  const u = openB.userData;
  u.sheet.visible = false;
  u.turn = 0; bendSheet(u);
  u.sheet.position.y = .128;
  u.curl = null;
}
/* 翻页动画：dir=1 向后翻，-1 向前翻；完成后回调新的跨页序号。
   下一页两页在上一跨页显示时已由 preloadNext 预载进缓存 → 这里立刻开始动画；
   万一还没就绪，就等落定跨页两页贴图全部到位再开始翻页：
   不等就翻会让薄片用白纸上屏、落定后露出旧页（看起来像空白页，且页数与书上内容对不上）。 */
function flip(dir, cb) {
  if (!openB || busy) return false;
  const b = openB.userData.book;
  const k = openSpread, spans = Math.ceil(b.pages / 2);
  try { if (api.pages) api.pages['last:' + b.id] = spans - 1; } catch (e) {}
  if ((dir > 0 && k >= spans - 1) || (dir < 0 && k <= 0)) return false;
  busy = true;
  hideSheet();
  const front = dir > 0 ? 2 * k + 2 : 2 * k;
  const back = dir > 0 ? 2 * k + 3 : 2 * k + 1;
  const destK = k + dir;
  const need = [front, back, 2 * destK + 1, 2 * destK + 2];
  const all = Promise.all(need.map((n) => pageTex(b, n)));
  let destTex = null;
  all.then((ts) => { const m = {}; need.forEach((n, i) => { m[n] = ts[i]; }); destTex = m; }).catch(() => {});
  if (hiMode) requestHi(destK);      /* 已在看高清时顺手把下一页的高清贴图备好 */
  let kicked = false;
  const kick = () => {
    if (kicked) return; kicked = true;
    if (api.onWait) api.onWait(false);
    if (!openB || openSpread !== k) { busy = false; return; }
    const u = openB.userData;
    u.curl = null;
    setMap(u.sfm, texOf(b, front)); setMap(u.sbm, texOf(b, back));
    u.turn = dir > 0 ? 0 : Math.PI;
    bendSheet(u);
    u.sheet.visible = true;
    tween(api.flipDur || 900, (t) => {
      const e = easeIO(t);
      u.turn = dir > 0 ? e * Math.PI : (1 - e) * Math.PI;
      bendSheet(u);
      u.sheet.position.y = .128 + Math.sin(e * Math.PI) * .07;
    }).then(() => {
      if (!openB) { busy = false; return; }
      const uu = openB.userData;
      const lk = b.id + ':' + (2 * destK + 1), rk = b.id + ':' + (2 * destK + 2);
      const ntl = (destTex && destTex[2 * destK + 1]) || texCache.get(lk);
      const ntr = (destTex && destTex[2 * destK + 2]) || texCache.get(rk);
      const hasHi = hiCache.has(lk) && hiCache.has(rk);
      if (hasHi && zoomRatio() >= HI_MIN) { setMap(uu.lm, hiCache.get(lk)); setMap(uu.rm, hiCache.get(rk)); }
      else if (ntl && ntr) { setMap(uu.lm, ntl); setMap(uu.rm, ntr); }
      /* 贴图还没到：先不动书页（保留刚翻过去的纸面），绝不换成空白纸；到了再补上并收起加载提示 */
      const waiting = !(ntl && ntr);
      openSpread = destK;
      hideSheet();
      redrawInk();
      busy = false;
      const zoomed = zoomRatio() >= HI_MIN;
      hiMode = false; hiAskK = -1; hiZoneSince = 0;
      if (zoomed) requestHi(destK);
      preloadNext(b, destK);
      if (cb) cb(destK);
      if (waiting) {
        if (api.onWait) api.onWait(true);
        all.then(() => {
          if (!openB || openSpread !== destK) { if (api.onWait) api.onWait(false); return; }
          if (!hiMode) {
            const nl = (destTex && destTex[2 * destK + 1]) || texCache.get(lk);
            const nr = (destTex && destTex[2 * destK + 2]) || texCache.get(rk);
            if (nl) setMap(uu.lm, nl);
            if (nr) setMap(uu.rm, nr);
          }
          if (api.onWait) api.onWait(false);
        });
      }
    });
  };
  const ready = need.every((n) => texCache.has(b.id + ':' + n)) || need.every((n) => hiCache.has(b.id + ':' + n));
  if (ready) kick();
  else {
    /* 必须等本跨页与落定跨页的贴图都到位再翻页：否则薄片会用白纸上屏、落定后露出旧页（看起来像空白页且页数对不上） */
    if (api.onWait) api.onWait(true);
    /* 最多等 2.5 秒：网络慢/卡住也先把翻页动画走完，落定后到齐再补上，busy 绝不长期卡住 */
    Promise.race([all, wait(2500)]).then(() => { if (!kicked) kick(); else if (api.onWait) api.onWait(false); });
  }
  return true;
}

/* ---------- 交互：拖动旋转视角 / 滚轮缩放 / 悬停预览 / 点击翻开 ---------- */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), tmpV = new THREE.Vector3();
let down = null, dragging = false, hover = null, hoverSide = null, lastInteract = 0, visible = true;

function pick(e, objs) {
  const r = wrap.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, cam);
  const hits = ray.intersectObjects(objs, true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && !o.userData.book) o = o.parent;
  return o;
}
function pickActive(e) {
  const list = closed.filter((g) => g.visible && zoneOf(g) === activeZone);
  return pick(e, list);
}
function pickSide(e) {
  if (!openB) return null;
  const r = wrap.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, cam);
  const u = openB.userData;
  const hits = ray.intersectObjects([u.lp, u.rp], true);
  if (!hits.length) return null;
  const o = hits[0].object;
  return o === u.rp ? 'r' : (o === u.lp ? 'l' : null);
}
function setHover(g) {
  if (hover === g) return;
  hover = g;
  closed.forEach((o) => { o.userData.hov = (o === g); });
  wrap.style.cursor = g ? 'pointer' : 'grab';
  if (g) {
    const b = g.userData.book;
    tip.innerHTML = '<b>' + b.short + '</b><i>' + b.pages + ' 页 · 点击翻开</i>';
    pageTex(b, 2).then((t) => setMap(g.userData.first.material, t));
    /* 悬停即预载首页 4 页，点击后几乎无需等待 */
    [1, 3, 4].forEach((n) => pageTex(b, n));
    tip.classList.add('on');
  } else tip.classList.remove('on');
}
/* 阅读时把书页边角微微掀起，提示这一侧可以翻 */
function curl(side) {
  const u = openB.userData, b = u.book, k = openSpread;
  if (!side) { if (!busy && u.curl) hideSheet(); return; }
  const want = side + ':' + k;
  if (u.curl === want || busy) return;
  const spans = Math.ceil(b.pages / 2);
  if ((side === 'r' && k >= spans - 1) || (side === 'l' && k <= 0)) return;
  u.curl = want;
  const f = side === 'r' ? 2 * k + 2 : 2 * k, bk = side === 'r' ? 2 * k + 3 : 2 * k + 1;
  Promise.all([pageTex(b, f), pageTex(b, bk)]).then((ts) => {
    if (u.curl !== want || busy) return;
    setMap(u.sfm, ts[0]); setMap(u.sbm, ts[1]);
    u.turn = side === 'r' ? .16 : Math.PI - .16;
    bendSheet(u);
    u.sheet.position.y = .142;
    u.sheet.visible = true;
  });
}

/* ---- 缩放范围与反馈：书桌可拉近、阅读模式可贴近书页 ---- */
const ZOOM_MAX = 5.0;      /* 3D 阅读最多放大到 500%（小字也能贴近看清） */
const PAN_MIN = 1.35;      /* 放大 ≥135% 单指拖动才切到「平移」；100% 原比例拖动=旋转，不会误触平移 */
const HI_MIN = 1.55;       /* ≥155% 自动换上 300dpi 原始贴图，放大后字迹仍清晰 */
function baseDist() { return preset(state === 'reader' ? viewMode : 'start').dist; }
function zoomRatio() { return baseDist() / goal.dist; }
function distLimits() {
  if (state === 'reader') {
    const b = baseDist();
    const dmin = Math.max(.9, b / ZOOM_MAX);
    /* 下限 100%：原比例就是最远，再远只会把书缩成一小块、更难操作 */
    return [dmin, Math.max(b * 1.02, dmin)];
  }
  return [3.4, 18];
}
function zoomedIn() {
  return state === 'reader' && !!openB && zoomRatio() >= PAN_MIN;
}
/* 当前视口落在书页平面上的半宽 / 半深（世界单位）。
   放大后用它把目标点夹在书页内：拖到页边不会拖出书外，避免画面变成一片黑（深色桌面）。 */
function viewExtents() {
  const d = Math.max(.4, goal.dist || 1);
  const th = Math.tan(cam.fov * Math.PI / 360);
  const asp = cam.aspect || (wrap.clientWidth / Math.max(1, wrap.clientHeight)) || 1.6;
  const el = Math.max(.5, view.el || 1);
  const hw = d * th * asp;
  const hd = (d * th) / Math.max(.35, Math.sin(el));
  const c = Math.abs(Math.cos(view.az || 0)), s = Math.abs(Math.sin(view.az || 0));
  return { x: Math.min(W, hw * c + hd * s), z: Math.min(H / 2, hw * s + hd * c) };
}
function clampTarget() {
  if (state !== 'reader' || !openB) return;
  const ex = viewExtents();
  const mx = Math.max(0, W - ex.x);
  const mz = Math.max(0, H / 2 - ex.z);
  goal.tx = clamp(goal.tx, -mx, mx);
  goal.tz = clamp(goal.tz, -mz, mz);
}
function applyDist(d) {
  const lim = distLimits();
  const nd = clamp(d, lim[0], lim[1]);
  goal.dist = nd;
  lastInteract = performance.now();
  if (state === 'reader' && openB) {
    if (zoomRatio() >= PAN_MIN) {
      /* 放大后仍可旋转/俯仰；限制最低仰角（不贴地看到黑底），目标点夹在书页内 */
      goal.el = clamp(goal.el, .55, 1.48);
    } else {
      /* 缩回「旋转区」（< PAN_MIN）时把平移归位，书页不会莫名偏移 */
      const p = preset(viewMode); goal.tx = p.tx; goal.tz = p.tz;
    }
    clampTarget();
  }
}
/* ---- 放大后自动换高清贴图 ---- */
function applyHi(k) {
  if (!openB) return false;
  const b = openB.userData.book, u = openB.userData;
  const tl = hiCache.get(b.id + ':' + (2 * k + 1)), tr = hiCache.get(b.id + ':' + (2 * k + 2));
  if (!tl || !tr) return false;
  setMap(u.lm, tl); setMap(u.rm, tr);
  hiMode = true;
  return true;
}
function requestHi(k) {
  if (!openB) return;
  if (applyHi(k)) return;
  if (hiAskK === k) return;
  hiAskK = k;
  const b = openB.userData.book;
  Promise.all([pageTexHi(b, 2 * k + 1), pageTexHi(b, 2 * k + 2)]).then(() => {
    if (hiAskK === k) hiAskK = -1;
    if (openB && openSpread === k && zoomRatio() >= HI_MIN * .9) applyHi(k);
  }).catch(() => { if (hiAskK === k) hiAskK = -1; });
}
function texOf(b, n) {
  const key = b.id + ':' + n;
  return (hiMode && hiCache.get(key)) || texCache.get(key) || paperTex;
}
function panBy(dx, dy) {
  if (!openB) return;
  const h = wrap.clientHeight || 1;
  const k = 2 * goal.dist * Math.tan(cam.fov * Math.PI / 360) / h;
  const az = view.az;
  const rx = Math.cos(az), rz = -Math.sin(az);
  const fx = -Math.sin(az), fz = -Math.cos(az);
  goal.tx += (-dx * rx + dy * fx) * k;
  goal.tz += (-dx * rz + dy * fz) * k;
  clampTarget();
  lastInteract = performance.now();
}

/* ---- 多点触控 ----
   单指拖动：未放大（<135%）时旋转视角/挪桌子；放大到 ≥135% 后改为平移书页（看边角）。
   双指：张开/收拢 = 捏合缩放；两指平行移动（间距基本不变）= 旋转视角（放大后也能调朝向）。 */
const pointers = new Map();
let pinch = null, multi = false;
function pinchSpan() {
  const a = Array.from(pointers.values());
  return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
}
function pinchMid() {
  const a = Array.from(pointers.values());
  return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
}
function startPinch() {
  if (pointers.size < 2) return;
  const m = pinchMid();
  pinch = { span0: pinchSpan(), dist0: goal.dist, mx: m.x, my: m.y, scaling: false };
}

wrap.addEventListener('pointerdown', (e) => {
  /* 按钮/提示在 #glWrap 内部：点在它们上面不进入 3D 手势（否则点 ☰ 会顺带旋转/点书） */
  if (e.target && e.target.closest && e.target.closest('.gl-fab,.gl-hintbar,.gl-zones,.gl-zonebar,.gl-zoneempty')) return;
  /* 3D 书页笔记开启时：单指在书页上写/擦；第二根手指则放弃这一笔，转为双指缩放/旋转 */
  if (inkOnNow() && openB && !busy) {
    if (!inkDraw && pointers.size === 0) {
      const R = inkReader();
      const h = inkHitPage(e);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      lastInteract = performance.now();
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      if (h && R) {
        if (inkToolNow() === 'eraser') {
          R.inkEraseStart(); R.inkEraseMove(h.x, h.y);
          inkDraw = { id: e.pointerId, side: h.side, erasing: true };
        } else {
          const cs = R.inkInfo();
          R.inkBegin(h.page, h.x, h.y);
          inkDraw = { id: e.pointerId, side: h.side, erasing: false, lx: h.xp, ly: h.y, page: h.page, sty: { c: cs.c, w: cs.w, m: cs.m } };
          inkSegmentOn(h.side, h.xp, h.y, h.xp + .0002, h.y, inkDraw.sty);
        }
        redrawInk();
      } else {
        inkDraw = { id: e.pointerId, side: 0, erasing: false, none: true };
      }
      return;
    }
    if (inkDraw && inkDraw.id === e.pointerId) return;
    if (inkDraw) {   /* 第二根手指 → 放弃这一笔，交给下面的双指逻辑 */
      const R = inkReader(); if (R && R.inkCancelStroke) R.inkCancelStroke();
      inkDraw = null; redrawInk();
    }
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  lastInteract = performance.now();
  try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
  if (pointers.size === 1) {
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId };
    dragging = false;
  } else {
    multi = true;
    down = null; dragging = false; wrap.classList.remove('dragging');
    setHover(null);
    startPinch();
  }
});
wrap.addEventListener('pointermove', (e) => {
  lastInteract = performance.now();
  if (inkDraw && e.pointerId === inkDraw.id) {
    if (inkDraw.none) return;
    const R = inkReader();
    const h = inkHitPage(e);
    if (!h || !R) return;
    if (inkDraw.erasing) { R.inkEraseMove(h.x, h.y); redrawInk(); }
    else {
      R.inkExtend(h.x, h.y);
      const x0 = inkDraw.lx, y0 = inkDraw.ly, x1 = h.xp, y1 = h.y;
      inkSegmentOn(inkDraw.side, x0, y0, x1, y1, inkDraw.sty);
      inkDraw.lx = x1; inkDraw.ly = y1;
    }
    return;
  }
  const p = pointers.get(e.pointerId);
  if (p) { p.x = e.clientX; p.y = e.clientY; }
  if (pointers.size >= 2) {
    if (!pinch) startPinch();
    const span = pinchSpan();
    const m = pinchMid();
    /* 双指同时做两件事：两指间距变化 → 缩放；两指中点移动 → 旋转视角（可同时生效，不再二选一，
       也不会因为两指事件前后错开一帧就被误判成“只缩放”，放大后照样跟手旋转） */
    if (span > 4 && pinch.span0 > 4) applyDist(pinch.dist0 * pinch.span0 / span);
    const dx = m.x - pinch.mx, dy = m.y - pinch.my;
    pinch.mx = m.x; pinch.my = m.y;
    if (Math.abs(dx) + Math.abs(dy) > .2) {
      const lo = zoomedIn() ? .55 : .3;
      goal.az -= dx * .0062;
      goal.el = clamp(goal.el - dy * .005, lo, 1.5);
      clampTarget();
    }
    return;
  }
  if (down && e.pointerId === down.id) {
    const mx = e.clientX - down.lx, my = e.clientY - down.ly;
    down.lx = e.clientX; down.ly = e.clientY;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!dragging && Math.abs(dx) + Math.abs(dy) > 6) {
      dragging = true; wrap.classList.add('dragging'); setHover(null);
      if (state === 'reader' && openB) curl(null);
    }
    if (dragging) {
      if (zoomedIn()) panBy(mx, my);
      else {
        goal.az -= mx * .0062;
        goal.el = clamp(goal.el + my * .005, .3, 1.5);
      }
      return;
    }
  }
  if (state === 'start') setHover(pickActive(e));
  else if (state === 'reader' && openB) {
    const side = pickSide(e);
    hoverSide = side; curl(side);
    wrap.style.cursor = side ? 'pointer' : 'grab';
  }
});
function endPointer(e) {
  if (inkDraw && e.pointerId === inkDraw.id) {
    const R = inkReader();
    if (R && !inkDraw.none) { if (inkDraw.erasing) R.inkEraseEnd(); else R.inkEnd(); }
    inkDraw = null;
    if (pointers.has(e.pointerId)) pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) { down = null; dragging = false; multi = false; wrap.classList.remove('dragging'); }
    redrawInk();
    return;
  }
  if (pointers.has(e.pointerId)) pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size > 0) {           /* 还有手指按着：这一轮不算点击 */
    down = null; dragging = false; wrap.classList.remove('dragging'); return;
  }
  if (!down) { multi = false; dragging = false; wrap.classList.remove('dragging'); return; }
  const wasDrag = dragging || multi;
  down = null; dragging = false; multi = false; wrap.classList.remove('dragging');
  if (wasDrag) return;
  if (state === 'start') {
    const g = pickActive(e);
    if (g) openFrom(g);
  } else if (state === 'reader' && openB) {
    const side = pickSide(e);
    if (side === 'r') flip(1, api.onFlip);
    else if (side === 'l') flip(-1, api.onFlip);
  }
}
wrap.addEventListener('pointerup', endPointer);
wrap.addEventListener('pointercancel', (e) => {
  if (inkDraw && e.pointerId === inkDraw.id) {
    const R = inkReader(); if (R && R.inkCancelStroke) R.inkCancelStroke();
    inkDraw = null; redrawInk();
  }
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) { down = null; dragging = false; multi = false; wrap.classList.remove('dragging'); }
});
wrap.addEventListener('pointerleave', () => { if (pointers.size) return; setHover(null); hoverSide = null; if (openB && !busy) curl(null); });
wrap.addEventListener('wheel', (e) => {
  e.preventDefault();
  applyDist(goal.dist * (e.deltaY > 0 ? 1.1 : .91));
}, { passive: false });

/* ---------- 从书桌拿起一本书并翻开 ---------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function setFade(on) { fadeEl.style.opacity = on ? '1' : '0'; return wait(reduced ? 20 : 200); }
let openSeq = 0;   /* 打开/离开令牌：异步流程过期后不再改状态，避免半途卡死 */
async function openFrom(g) {
  if (state !== 'start') return;
  state = 'opening';
  const mySeq = ++openSeq;
  const u = g.userData, b = u.book, from = u.home.clone(), yaw = u.yaw;
  setHover(null);
  Object.assign(goal, { tx: from.x, ty: .25, tz: from.z, dist: 4.3, el: 1.08, az: 0 });
  try {
    const pages = Promise.all([1, 2].map((n) => pageTex(b, n)));
    let pagesReady = false;
    pages.then(() => { pagesReady = true; if (state === 'reader' && openB && openSpread === 0 && api.onWait) api.onWait(false); }).catch(() => {});
    /* 只等首跨两页，且最多等 2.4 秒：图片慢/卡住也照常翻开，到齐后再补上 */
    await Promise.all([
      tween(720, (t) => {
        const e = easeIO(t), a = Math.sin(e * Math.PI);
        u.cover = e * Math.PI; u.lift = a * .95; u.tilt = a * -.38;
      }),
      tween(560, (t) => { closed.forEach((o) => { if (o !== g) o.userData.sink = easeIO(t); }); }),
      Promise.race([pages, wait(2400)])
    ]);
    if (mySeq !== openSeq) return;
    [3, 4].forEach((n) => pageTex(b, n));
    await setFade(true);
    if (mySeq !== openSeq) { setFade(false); return; }
    closed.forEach((o) => { o.visible = false; const x = o.userData; x.cover = 0; x.lift = 0; x.tilt = 0; });
    setOpen(b);
    paintSpread(0);
    openB.position.copy(from); openB.rotation.y = yaw;
    state = 'reader';
    Object.assign(goal, preset(viewMode));
    if (!pagesReady && api.onWait) api.onWait(true);
    /* 首跨页若还在路上，到了自动补上（不阻塞进入阅读） */
    pages.then((ts) => {
      if (!openB || openB.userData.book !== b || openSpread !== 0 || hiMode) return;
      setMap(openB.userData.lm, ts[0]); setMap(openB.userData.rm, ts[1]);
    }).catch(() => {});
    await tween(420, (t) => {
      const e = easeIO(t);
      if (openB) {
        openB.position.lerpVectors(from, tmpV.set(0, 0, 0), e);
        openB.rotation.y = yaw * (1 - e);
      }
    });
    if (mySeq !== openSeq) return;
    await setFade(false);
    if (mySeq === openSeq && api.onOpened) api.onOpened(b.id);
  } catch (err) {
    /* 任何异常都不能把遮罩/状态留在半途：清场回到书桌 */
    if (mySeq === openSeq) { try { api.leave(); } catch (e) {} }
  }
}

/* ---------- 主循环 ---------- */
let lastPct = -1, lastDbg = 0;
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  /* 高分屏 / 大窗口：限制像素比与像素总量，避免显存吃紧导致 WebGL 上下文丢失黑屏。
     关键：允许像素比低于 1（以前 Math.max(1, pr) 会把大屏上限完全抵消，4K/最大化时仍按 1:1 分配整块画布）。 */
  const dpr = window.devicePixelRatio || 1;
  let pr = Math.min(dpr, 2);
  pr = Math.min(pr, 2400 / Math.max(w, h), Math.sqrt(2.4e6 / Math.max(1, w * h)));
  pr = Math.max(0.25, Math.round(pr * 100) / 100);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  if (state === 'reader' && openB && zoomRatio() < 1.02) {
    /* 窗口尺寸/方向变化时，未放大状态下重新适配整跨页 */
    Object.assign(goal, preset(viewMode));
  }
  clampTarget();
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!visible) return;
  const t = now / 1000;
  stepTweens(now);
  /* 阅读状态静止时复用阴影贴图，省掉每帧的阴影通道 */
  renderer.shadowMap.autoUpdate = !(state === 'reader' && !busy);
  if (state === 'reader' && !busy && renderer.shadowMap.needsUpdate === false) { /* keep frozen */ }
  /* 放大阅读：允许自由俯仰（≥0.55），只把目标点夹在书页内，避免看到一片黑 */
  if (state === 'reader' && openB && !busy && zoomedIn()) {
    goal.el = clamp(goal.el, .55, 1.48);
    clampTarget();
  }
  const r = wrap.getBoundingClientRect();

  if (state === 'start' || state === 'reader') {
    closed.forEach((g) => {
      const u = g.userData;
      if (state === 'start') {
        u.sink = lerp(u.sink, 0, .09);
        u.lift = lerp(u.lift, u.hov ? .34 : 0, .14);
        u.cover = lerp(u.cover, u.hov ? .95 : 0, .13);
        u.tilt = lerp(u.tilt, u.hov ? -.17 : 0, .14);
        g.position.x = lerp(g.position.x, u.home.x, .1);
        g.position.z = lerp(g.position.z, u.home.z, .1);
      }
      const bob = reduced ? 0 : Math.sin(t * 1.1 + u.phase) * .012;
      g.position.y = u.lift + bob - u.sink * 1.6;
      g.rotation.set(u.tilt, u.yaw + (reduced ? 0 : Math.sin(t * .5 + u.phase) * .014), 0);
      u.pivot.rotation.z = u.cover;
      u.first.visible = u.cover > .1;
      g.visible = state === 'start' && u.sink < .985 && zoneOf(g) === activeZone;
    });
  }

  /* 镜头：平滑跟随目标；无人操作时在开始界面轻轻环视，让人一眼看出是 3D */
  const idle = state === 'start' && !reduced && now - lastInteract > 3200;
  const sway = idle ? Math.sin(t * .42) * .09 : 0;
  view.az = lerp(view.az, goal.az + sway, .11);
  view.el = lerp(view.el, goal.el, .11);
  view.dist = lerp(view.dist, goal.dist, .11);
  view.tx = lerp(view.tx, goal.tx, .11); view.ty = lerp(view.ty, goal.ty, .11); view.tz = lerp(view.tz, goal.tz, .11);
  const pct = Math.round(baseDist() / goal.dist * 100);
  if (pct !== lastPct) { lastPct = pct; if (api.onZoom) api.onZoom(pct); }
  /* 放大 ≥ HI_MIN 自动换 300dpi 高清贴图（翻页/缩放后都检查）；缩回则换回低清省显存 */
  if (state === 'reader' && openB && !busy) {
    const zr = zoomRatio();
    if (!hiMode && zr >= HI_MIN) {
      if (!hiZoneSince) hiZoneSince = now;
      if (now - hiZoneSince > 250) requestHi(openSpread);
    } else if (!hiMode) {
      hiZoneSince = 0;
    } else if (hiMode && zr < HI_MIN * .92) {
      hiZoneSince = 0;
      hiMode = false; hiAskK = -1;
      const bb = openB.userData.book, uu = openB.userData;
      const lk = bb.id + ':' + (2 * openSpread + 1), rk = bb.id + ':' + (2 * openSpread + 2);
      if (texCache.get(lk)) setMap(uu.lm, texCache.get(lk));
      if (texCache.get(rk)) setMap(uu.rm, texCache.get(rk));
    }
  }
  if (api._dbgSet && (now - lastDbg > 220)) {
    lastDbg = now;
    api._dbgSet('k=' + openSpread + ' zoom=' + pct + '% hi=' + (hiMode ? 1 : 0) + ' busy=' + (busy ? 1 : 0) +
      ' st=' + state + ' vm=' + viewMode + ' pan=' + (zoomedIn() ? 1 : 0) +
      ' texL=' + (openB && openB.userData.lm.map && openB.userData.lm.map.userData.key || '-') +
      ' texR=' + (openB && openB.userData.rm.map && openB.userData.rm.map.userData.key || '-'));
  }
  const ce = Math.cos(view.el);
  cam.position.set(view.tx + view.dist * ce * Math.sin(view.az), view.ty + view.dist * Math.sin(view.el), view.tz + view.dist * ce * Math.cos(view.az));
  cam.lookAt(view.tx, view.ty, view.tz);
  renderer.render(scene, cam);

  if (hover && state === 'start') {
    tmpV.copy(hover.position); tmpV.y += 1.05; tmpV.project(cam);
    tip.style.transform = 'translate(-50%,-100%) translate(' + ((tmpV.x + 1) / 2 * r.width).toFixed(1) + 'px,' + ((1 - tmpV.y) / 2 * r.height).toFixed(1) + 'px)';
  }
}

/* ---------- 对外接口（app.js 调用） ---------- */
api.open = openFrom;
api.pages = {};   /* 书籍总跨页数：{ [bookId]: spans }，由 api.enter 写入，供翻页测试用 */
api.enter = function (book, k, mode) {
  api.pages[book.id] = Math.ceil(book.pages / 2);
  state = 'reader';
  closed.forEach((g) => { g.visible = false; });
  k = clamp(k | 0, 0, Math.ceil(book.pages / 2) - 1);
  setOpen(book);
  openB.position.set(0, 0, 0); openB.rotation.y = 0;
  Object.assign(view, preset(mode)); Object.assign(goal, preset(mode));
  applyMode(mode);
  /* 先把目标跨页两页贴图载进来再上屏：直接进阅读器时不会先闪一页空白纸 */
  const l = 2 * k + 1, r = 2 * k + 2;
  const u = openB.userData;
  const tl = texCache.get(book.id + ':' + l), tr = texCache.get(book.id + ':' + r);
  if (tl) setMap(u.lm, tl);
  if (tr) setMap(u.rm, tr);
  openSpread = k; hiMode = false; hiAskK = -1;
  const waiting = !(tl && tr);
  if (waiting && api.onWait) api.onWait(true);
  Promise.all([pageTex(book, l), pageTex(book, r)]).then((ts) => {
    if (waiting && api.onWait) api.onWait(false);
    if (!openB || openB.userData.book !== book || openSpread !== k) return;
    if (hiMode) return;
    setMap(u.lm, ts[0]); setMap(u.rm, ts[1]);
  }).catch(() => { if (waiting && api.onWait) api.onWait(false); });
  preloadNext(book, k);
  hiZoneSince = 0;
  redrawInk();
};
api.show = function (k, cb) {
  if (!openB) return;
  hideSheet();
  const b = openB.userData.book;
  const l = 2 * k + 1, r = 2 * k + 2;
  const has = () => texCache.has(b.id + ':' + l) && texCache.has(b.id + ':' + r);
  const go = () => {
    if (!openB || openB.userData.book !== b) return;
    paintSpread(k);
    if (cb) cb(k);
  };
  if (has()) { go(); return; }
  /* 跳页时同样等两页贴图到位再上屏，避免计数器与书页内容错位 */
  if (api.onWait) api.onWait(true);
  Promise.all([pageTex(b, l), pageTex(b, r)]).then(() => {
    go();
    if (api.onWait) api.onWait(false);
  }).catch(() => { go(); if (api.onWait) api.onWait(false); });
};
api.setMode = function (mode) { applyMode(mode); };
function applyMode(mode) {
  viewMode = mode;
  Object.assign(goal, preset(mode));
  if (openB && !busy) curl(null);
}
api.flip = flip;
api.redrawInk = redrawInk;
api.zoomBy = function (d) { applyDist(goal.dist * (d > 0 ? .82 : 1.2)); };
api.zoomPct = function () { return Math.round(baseDist() / goal.dist * 100); };
api.leave = function () {
  openSeq++;
  inkDraw = null;
  busy = false;
  try { fadeEl.style.opacity = '0'; } catch (e) {}
  if (openB) hideSheet();
  if (state === 'start') return;
  state = 'start';
  if (openB) { scene.remove(openB); openB = null; }
  closed.forEach((g) => { const u = g.userData; u.sink = 1; g.visible = true; u.cover = 0; u.lift = 0; u.tilt = 0; u.hov = false; });
  layout();
  updateZoneUI();
  refreshClosedCovers();
};
/* 翻页纸当前角度与可见性（自动化测试用） */
/* 仅测试：清空贴图缓存 */
api.clearCache = function () {
  texCache.forEach(function (t) { t.dispose(); }); texCache.clear();
  hiCache.forEach(function (t) { t.dispose(); }); hiCache.clear();
  hiMode = false; hiAskK = -1;
};
api.state = function () {
  if (!openB) return null;
  const u = openB.userData;
  return { k: openSpread, left: u.lm.map && u.lm.map.userData.key,
           right: u.rm.map && u.rm.map.userData.key, busy: busy,
           zoom: Math.round(baseDist() / goal.dist * 100), hi: hiMode, pan: zoomedIn() };
};
/* 自动化/诊断：当前跨页的「下一页」两页是否已在缓存（低清或高清任一命中即算预载就绪） */
api.preloadInfo = function () {
  if (!openB) return null;
  const b = openB.userData.book, k = openSpread;
  const has = (n) => texCache.has(b.id + ':' + n) || hiCache.has(b.id + ':' + n);
  return {
    k: k, next: [2 * k + 3, 2 * k + 4].filter((n) => n <= b.pages),
    ready: [2 * k + 3, 2 * k + 4].filter((n) => n <= b.pages).every(has),
    low: [2 * k + 3, 2 * k + 4].map((n) => texCache.has(b.id + ':' + n)),
    hi: [2 * k + 3, 2 * k + 4].map((n) => hiCache.has(b.id + ':' + n))
  };
};
api.angle = function () {
  if (!openB) return null;
  const u = openB.userData;
  return { deg: Math.round((u.turn || 0) * 180 / Math.PI), visible: u.sheet.visible, k: openSpread, mode: viewMode };
};
/* 书在屏幕上的位置（自动化测试用） */
api.bookPoint = function (i) {
  const g = closed[i]; if (!g) return null;
  tmpV.copy(g.position); tmpV.y += .1; tmpV.project(cam);
  const r = wrap.getBoundingClientRect();
  return { x: r.left + (tmpV.x + 1) / 2 * r.width, y: r.top + (1 - tmpV.y) / 2 * r.height };
};
/* ---------- 教材分区（初中区 / 高中区 / 大学区） ---------- */
function updateZoneUI() {
  const z = ZONES.filter((x) => x.id === activeZone)[0] || ZONES[0];
  const list = booksInZone(activeZone);
  const n = list.length;
  document.querySelectorAll('.gl-zonebtn').forEach((el) => {
    const on = el.dataset.zone === activeZone;
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
    const cnt = el.querySelector('i');
    if (cnt) cnt.textContent = booksInZone(el.dataset.zone).length + ' 本';
  });
  const nameEl = document.getElementById('glZoneName');
  const subEl = document.getElementById('glZoneSub');
  if (nameEl) nameEl.textContent = z.name + (z.label ? ' · ' + z.label : '');
  if (subEl) subEl.textContent = n
    ? n + ' 本教材 · ' + list.reduce((s, g) => s + (g.userData.book.pages || 0), 0) + ' 页 · 点击书本翻开'
    : (z.desc || '本区暂无教材');
  const empty = document.getElementById('glZoneEmpty');
  if (empty) {
    empty.classList.toggle('on', n === 0);
    const et = document.getElementById('glZoneEmptyTitle');
    const es = document.getElementById('glZoneEmptySub');
    const jump = document.getElementById('glZoneJump');
    if (n === 0) {
      if (et) et.textContent = z.name + '暂无教材';
      if (es) es.textContent = '这个分区还没有可用的 3D 教材。';
      if (jump) { jump.textContent = '返回初中区 →'; jump.dataset.go = 'junior'; }
    }
  }
  try { window.dispatchEvent(new CustomEvent('biozonechange', { detail: { zone: activeZone } })); } catch (e) {}
}
function setZone(id) {
  if (state !== 'start' || busy) return;
  if (!ZONES.some((z) => z.id === id) || id === activeZone) return;
  activeZone = id;
  setHover(null);
  layout();
  Object.assign(goal, preset('start'));
  updateZoneUI();
}
document.querySelectorAll('.gl-zonebtn').forEach((b) => {
  b.addEventListener('click', () => setZone(b.dataset.zone));
});
(function () {
  const jump = document.getElementById('glZoneJump');
  if (jump) jump.addEventListener('click', () => setZone(jump.dataset.go || 'university'));
})();
api.setZone = setZone;
api.activeZone = () => activeZone;
api.zones = () => ZONES.map((z) => ({ id: z.id, name: z.name, count: booksInZone(z.id).length }));
api.panel = function (on) {
  visible = !!on; wrap.style.display = on ? '' : 'none';
  /* 阅读器在平面模式时（笔记），即使书桌面板可见也不能抢显示 */
  if (on && document.getElementById('reader') && document.getElementById('reader').classList.contains('ink-on') && document.getElementById('reader').classList.contains('open')) {
    wrap.style.display = 'none';
  }
  /* 3D 书桌面板 = 纯净模式：由 3D 就绪本身驱动，避免脚本加载竞态导致导航没隐藏 */
  var deskActive = document.body.dataset.panel == null || document.body.dataset.panel === '0';
  document.body.classList.toggle('gl-clean', !!on && deskActive);
  if (!on) document.body.classList.remove('nav-open');
  if (on) { layout(); resize(); refreshClosedCovers(); }
};

(D.books || []).forEach(makeClosed);
/* 3D 可用：隐藏降级书架 */
const fb = $('#scene'), fbHead = $('.panel-desk .desk-head');
if (fb) fb.style.display = 'none';
if (fbHead) fbHead.style.display = 'none';
layout();
resize();
updateZoneUI();
/* 窗口变化 / 全屏切换 / CSS 布局变化统一合并到一帧，避免拖动窗口时连续重建画布造成显存峰值 */
var resizeRaf = 0;
function queueResize() {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(function () {
    resizeRaf = 0;
    if (!wrap.clientWidth || !wrap.clientHeight) return;
    layout(); resize();
  });
}
window.addEventListener('resize', queueResize);
document.addEventListener('fullscreenchange', function () { setTimeout(function () { if (wrap.clientWidth && wrap.clientHeight) { layout(); resize(); } }, 90); });
if (window.ResizeObserver) {
  try { new ResizeObserver(function () { if (wrap.clientWidth && wrap.clientHeight) queueResize(); }).observe(wrap); } catch (e) {}
}
api.panel(document.body.dataset.panel == null || document.body.dataset.panel === '0');
/* ?dbg=1：屏幕左上角显示状态（自动化验收用，不影响正常使用） */
if (/[?&]dbg=1/.test(location.search)) {
  const dbgEl = document.createElement('pre');
  dbgEl.style.cssText = 'position:fixed;left:8px;top:66px;z-index:99999;margin:0;padding:6px 10px;' +
    'background:rgba(0,0,0,.72);color:#9f9;font:12px/1.5 monospace;border-radius:8px;pointer-events:none;' +
    'max-width:96vw;white-space:pre-wrap;';
  dbgEl.textContent = 'dbg';
  document.body.appendChild(dbgEl);
  api._dbgSet = function (s) { dbgEl.textContent = s; };
}
window.__bio3d = api;
requestAnimationFrame(frame);
/* 告诉 app.js：3D 已就绪，接上回调 */
if (window.BioApp && window.BioApp.reader) window.BioApp.reader.glReady();
}
