/* ============================================================
   scene3d.js — 真 WebGL 3D 书桌（开始界面 + 3D 阅读界面）
   俯视视角、可自由拖动旋转、滚轮缩放、翻页动画
   ============================================================ */
import * as THREE from './vendor/three.module.js';

const $ = (s) => document.querySelector(s);
const pad3 = (n) => ('00' + n).slice(-3);
const PAGE_V = { 'g8shang-2025': 2 };
const pageSrc = (b, n) => 'assets/pages/' + b.id + '/page-' + pad3(n) + '.webp' +
  (PAGE_V[b && b.id] ? '?v=' + PAGE_V[b.id] : '');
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
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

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
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = key.shadow.camera.bottom = -7;
key.shadow.camera.right = key.shadow.camera.top = 7;
key.shadow.bias = -0.0004;
key.shadow.normalBias = .02;
scene.add(key);
const lamp = new THREE.SpotLight(0xffd9a0, 40, 22, .7, .95, 1.4);
lamp.position.set(-1.2, 8.5, 2.4);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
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

/* ---------- 书页贴图（带 LRU 缓存，显存可控） ---------- */
const W = 1, H = 1.413;
const texCache = new Map(), texBusy = new Map(), MAXTEX = 14;
function touch(key) { const v = texCache.get(key); texCache.delete(key); texCache.set(key, v); }
function evict() {
  while (texCache.size > MAXTEX) {
    const k = texCache.keys().next().value;
    texCache.get(k).dispose(); texCache.delete(k);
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
function pageTex(book, n) {
  const key = book.id + ':' + n;
  if (texCache.has(key)) { touch(key); return Promise.resolve(texCache.get(key)); }
  if (texBusy.has(key)) return texBusy.get(key);
  const p = new Promise((res) => {
    if (n < 1 || n > book.pages) return res(paperTex);
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      const s = Math.min(1, 1400 / im.naturalHeight);
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      const g = c.getContext('2d');
      g.fillStyle = '#fbf8ef'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      try { g.getImageData(0, 0, 1, 1); } catch (e) {
        /* 画布被污染：WebGL 上传后会得到纯黑页面，改用米白纸面 */
        texBusy.delete(key); warnTaint(); res(paperTex); return;
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      t.userData.key = key;
      texCache.set(key, t); texBusy.delete(key); evict();
      /* texDelay 仅用于自动化测试：模拟慢速图片加载 */
      setTimeout(function () { res(t); }, api.texDelay || 0);
    };
    im.onerror = () => { texBusy.delete(key); res(paperTex); };
    im.src = pageSrc(book, n);
  });
  texBusy.set(key, p); return p;
}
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

function makeClosed(b) {
  const g = new THREE.Group();
  const col = std(new THREE.Color(b.color).getHex(), { roughness: .5 });
  const ct = .02, pt = .07;   /* 真实课本比例：内页厚度约为宽度的 7% */
  const under = new THREE.Mesh(new THREE.BoxGeometry(1.07, ct, 1.06 * H), col);
  under.position.y = ct / 2;
  const block = new THREE.Mesh(new THREE.BoxGeometry(1.0, pt, H), edgeMat);
  block.position.set(.012, ct + pt / 2, 0);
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
  g.add(under, block, pivot, first);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = {
    book: b, pivot: pivot, face: face, first: first, lift: 0, cover: 0, tilt: 0,
    hov: false, phase: Math.random() * 6.28, home: new THREE.Vector3(), yaw: 0, sink: 0
  };
  pageTex(b, 1).then((t) => setMap(face.material, t));
  g.scale.setScalar(1.14);
  scene.add(g);
  closed.push(g);
  return g;
}

function preset(name) {
  const narrow = wrap.clientWidth / Math.max(1, wrap.clientHeight) < .9;
  if (name === 'start') {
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
  const narrow = wrap.clientWidth / Math.max(1, wrap.clientHeight) < .9;
  const pos = narrow ? [[-.82, 1.25], [.82, 1.25], [-.82, -1.15], [.82, -1.15]] : [[-2.72, .25], [-.9, .5], [.9, .12], [2.72, .38]];
  const yaw = [.11, -.07, .07, -.12];
  closed.forEach((g, i) => { g.userData.home.set(pos[i][0], 0, pos[i][1]); g.userData.yaw = yaw[i]; });
  if (state === 'start') Object.assign(goal, preset('start'));
  return narrow;
}

/* ---------- 阅读界面：摊开的书 ---------- */
function makeOpen(b) {
  const g = new THREE.Group();
  const col = std(new THREE.Color(b.color).getHex(), { roughness: .5 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.14, .05, 1.07 * H), col);
  base.position.y = .025; base.castShadow = true; base.receiveShadow = true;
  const lb = new THREE.Mesh(new THREE.BoxGeometry(W, .05, H), edgeMat);
  lb.position.set(-W / 2, .075, 0); lb.castShadow = true;
  const rb = lb.clone(); rb.position.x = W / 2;
  const lp = pagePlane(pageMat()); lp.position.set(-W / 2, .102, 0);
  const rp = pagePlane(pageMat()); rp.position.set(W / 2, .102, 0);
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
  sf.castShadow = sb.castShadow = true;
  sf.receiveShadow = sb.receiveShadow = false;
  sheet.add(sf, sb);
  sheet.visible = false;
  g.add(base, lb, rb, lp, rp, sheet);
  g.userData = { book: b, lm: lp.material, rm: rp.material, sfm: frontMat, sbm: backMat,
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
function touchSpread(book, k) {
  /* 预取前后各两跨，连翻两页也能立刻显示 */
  [2 * k + 1, 2 * k + 2, 2 * k + 3, 2 * k + 4,
   2 * k + 5, 2 * k + 6, 2 * k - 1, 2 * k - 2, 2 * k - 3, 2 * k - 4
  ].forEach((n) => { if (n >= 1 && n <= book.pages) pageTex(book, n); });
}
function paintSpread(k) {
  const b = openB.userData.book;
  openSpread = k;
  Promise.all([pageTex(b, 2 * k + 1), pageTex(b, 2 * k + 2)]).then((ts) => {
    if (openSpread !== k || !openB) return;
    setMap(openB.userData.lm, ts[0]);
    setMap(openB.userData.rm, ts[1]);
  });
  touchSpread(b, k);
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
/* 翻页动画：dir=1 向后翻，-1 向前翻；完成后回调新的跨页序号 */
function flip(dir, cb) {
  if (!openB || busy) return false;
  const b = openB.userData.book;
  const k = openSpread, spans = Math.ceil(b.pages / 2);
  if ((dir > 0 && k >= spans - 1) || (dir < 0 && k <= 0)) return false;
  busy = true;
  hideSheet();
  if (api.onWait) api.onWait(true);
  const front = dir > 0 ? 2 * k + 2 : 2 * k;
  const back = dir > 0 ? 2 * k + 3 : 2 * k + 1;
  const destK = k + dir;
  /* 关键：动画开始前就把翻页后左右两页的贴图也加载好。
     这样动画落定时同步显示新页，不会出现「翻完了页面过很久才变」。 */
  Promise.all([
    pageTex(b, front), pageTex(b, back),
    pageTex(b, 2 * destK + 1), pageTex(b, 2 * destK + 2)
  ]).then((ts) => {
    if (!openB) { busy = false; return; }
    if (api.onWait) api.onWait(false);
    const u = openB.userData;
    u.curl = null;
    setMap(u.sfm, ts[0]);
    setMap(u.sbm, ts[1]);
    u.turn = dir > 0 ? 0 : Math.PI;
    bendSheet(u);
    u.sheet.visible = true;
    return tween(api.flipDur || 900, (t) => {
      const e = easeIO(t);
      u.turn = dir > 0 ? e * Math.PI : (1 - e) * Math.PI;
      bendSheet(u);
      u.sheet.position.y = .128 + Math.sin(e * Math.PI) * .07;
    }).then(() => {
      /* 同步换页：贴图已就绪，不再走异步 then */
      setMap(u.lm, ts[2]);
      setMap(u.rm, ts[3]);
      openSpread = destK;
      hideSheet();
      busy = false;
      touchSpread(b, destK);
      if (cb) cb(destK);
    });
  }).catch(() => { busy = false; if (api.onWait) api.onWait(false); });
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
function baseDist() { return preset(state === 'reader' ? viewMode : 'start').dist; }
function distLimits() {
  if (state === 'reader') return viewMode === 'single' ? [1.4, 8] : [1.9, 11];
  return [3.4, 18];
}
function zoomedIn() {
  return state === 'reader' && !!openB && goal.dist < baseDist() * .92;
}
function applyDist(d) {
  const lim = distLimits();
  const nd = clamp(d, lim[0], lim[1]);
  goal.dist = nd;
  lastInteract = performance.now();
  /* 缩回默认视野附近时把平移归位 */
  if (state === 'reader' && openB && nd >= baseDist() * .92) {
    const p = preset(viewMode); goal.tx = p.tx; goal.tz = p.tz;
  }
}
function panLimits() {
  const p = preset(viewMode), k = clamp(1 - goal.dist / p.dist, 0, 1);
  return { x: 1.15 * k, z: .85 * k };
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
  const p = preset(viewMode), lim = panLimits();
  goal.tx = clamp(goal.tx, p.tx - lim.x, p.tx + lim.x);
  goal.tz = clamp(goal.tz, p.tz - lim.z, p.tz + lim.z);
  lastInteract = performance.now();
}

/* ---- 多点触控：单指旋转（放大后改为平移书页）、双指捏合缩放 ---- */
const pointers = new Map();
let pinch = null, multi = false;
function pinchSpan() {
  const a = Array.from(pointers.values());
  return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
}
function startPinch() {
  if (pointers.size < 2) return;
  pinch = { span0: pinchSpan(), dist0: goal.dist };
}

wrap.addEventListener('pointerdown', (e) => {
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
  const p = pointers.get(e.pointerId);
  if (p) { p.x = e.clientX; p.y = e.clientY; }
  if (pointers.size >= 2) {
    if (!pinch) startPinch();
    const span = pinchSpan();
    if (span > 4) applyDist(pinch.dist0 * pinch.span0 / span);   /* 两指拉远 → 放大（dist 变小） */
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
  if (state === 'start') setHover(pick(e, closed));
  else if (state === 'reader' && openB) {
    const u = openB.userData;
    const o = pick(e, [u.lp, u.rp]);
    const side = o === u.rp ? 'r' : (o === u.lp ? 'l' : null);
    hoverSide = side; curl(side);
    wrap.style.cursor = side ? 'pointer' : 'grab';
  }
});
function endPointer(e) {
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
    const g = pick(e, closed);
    if (g) openFrom(g);
  } else if (state === 'reader' && openB) {
    const u = openB.userData;
    const o = pick(e, [u.lp, u.rp]);
    const side = o === u.rp ? 'r' : (o === u.lp ? 'l' : null);
    if (side === 'r') flip(1, api.onFlip);
    else if (side === 'l') flip(-1, api.onFlip);
  }
}
wrap.addEventListener('pointerup', endPointer);
wrap.addEventListener('pointercancel', (e) => {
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
async function openFrom(g) {
  if (state !== 'start') return;
  state = 'opening';
  const u = g.userData, b = u.book, from = u.home.clone(), yaw = u.yaw;
  setHover(null);
  Object.assign(goal, { tx: from.x, ty: .25, tz: from.z, dist: 4.3, el: 1.08, az: 0 });
  await Promise.all([
    tween(720, (t) => {
      const e = easeIO(t), a = Math.sin(e * Math.PI);
      u.cover = e * Math.PI; u.lift = a * .95; u.tilt = a * -.38;
    }),
    tween(560, (t) => { closed.forEach((o) => { if (o !== g) o.userData.sink = easeIO(t); }); }),
    /* 只等首跨两页；3、4 页后台继续加载，不阻塞进入 */
    Promise.all([1, 2].map((n) => pageTex(b, n)))
  ]);
  [3, 4].forEach((n) => pageTex(b, n));
  await setFade(true);
  closed.forEach((o) => { o.visible = false; const x = o.userData; x.cover = 0; x.lift = 0; x.tilt = 0; });
  setOpen(b);
  paintSpread(0);
  openB.position.copy(from); openB.rotation.y = yaw;
  state = 'reader';
  Object.assign(goal, preset(viewMode));
  await tween(420, (t) => {
    const e = easeIO(t);
    openB.position.lerpVectors(from, tmpV.set(0, 0, 0), e);
    openB.rotation.y = yaw * (1 - e);
  });
  await setFade(false);
  if (api.onOpened) api.onOpened(b.id);
}

/* ---------- 主循环 ---------- */
let lastPct = -1;
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!visible) return;
  const t = now / 1000;
  stepTweens(now);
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
      g.visible = state === 'start' && u.sink < .985;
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
api.enter = function (book, k, mode) {
  state = 'reader';
  closed.forEach((g) => { g.visible = false; });
  setOpen(book); paintSpread(k);
  openB.position.set(0, 0, 0); openB.rotation.y = 0;
  Object.assign(view, preset(mode)); Object.assign(goal, preset(mode));
  applyMode(mode);
};
api.show = function (k) { if (!openB) return; hideSheet(); paintSpread(k); };
api.setMode = function (mode) { applyMode(mode); };
function applyMode(mode) {
  viewMode = mode;
  Object.assign(goal, preset(mode));
  if (openB && !busy) curl(null);
}
api.flip = flip;
api.zoomBy = function (d) { applyDist(goal.dist * (d > 0 ? .82 : 1.2)); };
api.zoomPct = function () { return Math.round(baseDist() / goal.dist * 100); };
api.leave = function () {
  if (state === 'start') return;
  state = 'start';
  if (openB) { scene.remove(openB); openB = null; }
  closed.forEach((g) => { const u = g.userData; u.sink = 1; g.visible = true; u.cover = 0; u.lift = 0; u.tilt = 0; u.hov = false; });
  Object.assign(goal, preset('start'));
};
/* 翻页纸当前角度与可见性（自动化测试用） */
/* 仅测试：清空贴图缓存 */
api.clearCache = function () { texCache.forEach(function (t) { t.dispose(); }); texCache.clear(); };
api.state = function () {
  if (!openB) return null;
  const u = openB.userData;
  return { k: openSpread, left: u.lm.map && u.lm.map.userData.key,
           right: u.rm.map && u.rm.map.userData.key, busy: busy };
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
api.panel = function (on) { visible = !!on; wrap.style.display = on ? '' : 'none'; if (on) resize(); };

(D.books || []).forEach(makeClosed);
/* 3D 可用：隐藏降级书架 */
const fb = $('#scene'), fbHead = $('.panel-desk .desk-head');
if (fb) fb.style.display = 'none';
if (fbHead) fbHead.style.display = 'none';
layout();
resize();
window.addEventListener('resize', function () { layout(); resize(); });
api.panel(true);
requestAnimationFrame(frame);
/* 告诉 app.js：3D 已就绪，接上回调 */
if (window.BioApp && window.BioApp.reader) window.BioApp.reader.glReady();
}
