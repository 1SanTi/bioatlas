/* ============================================================
   lab3d.js — 3D 虚拟实验室（three.js 程序化器材）
   每个实验是一张 3D 实验台：拖动旋转、捏合/滚轮缩放、点选器材看说明
   ============================================================ */
const THREE = await (async () => {
  const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
  const LOCAL = './vendor/three.module.min.js';
  function load(u, ms) {
    return Promise.race([
      import(u),
      new Promise((_, rej) => setTimeout(() => rej(new Error('three load timeout')), ms))
    ]);
  }
  if (window.BioDebug) window.BioDebug('lab: three import begin');
  try { const m = await load(LOCAL, 30000); if (window.BioDebug) window.BioDebug('lab: three LOCAL ok'); return m; }
  catch (e) { if (window.BioDebug) window.BioDebug('lab: LOCAL fail ' + (e && e.message)); const m = await load(CDN, 9000); if (window.BioDebug) window.BioDebug('lab: three CDN ok'); return m; }
})();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const canvas = document.getElementById('labCanvas');
const api = (window.BioLab3D = { ok: false });

if (window.BioDebug) window.BioDebug('lab: module evaluated, canvas=' + !!canvas);
if (canvas) boot();
if (window.BioDebug) window.BioDebug('lab: boot returned, ok=' + api.ok);

function boot() {
  let renderer;
  const HIGH_DPR = (window.devicePixelRatio || 1) >= 1.5;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !HIGH_DPR, powerPreference: 'high-performance', stencil: false });
  } catch (e) { return; }
  api.ok = true;
  renderer.setPixelRatio(1.2);
  /* 清晰度上限：高分屏默认略降/像素总量设上限，并随帧率自适应升降（流畅优先） */
  let prCap = HIGH_DPR ? 1.25 : 1.5, lastPR = 0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x24493d);
  scene.fog = new THREE.Fog(0x24493d, 14, 30);

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);

  /* ---------- 灯光（明亮实验室：主光 + 天光 + 补光，暗部不发黑） ---------- */
  scene.add(new THREE.HemisphereLight(0xeef6ff, 0x4a4030, 1.55));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6);
  key.position.set(4.5, 7.5, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -5; key.shadow.camera.right = 5;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
  key.shadow.bias = -0.0006;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.95);
  fill.position.set(-5, 3, -2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xc9ffe2, 0.8);
  rim.position.set(0, 2.5, -6);
  scene.add(rim);
  const top = new THREE.DirectionalLight(0xffffff, 0.55);
  top.position.set(0, 6, 1.5);
  scene.add(top);

  /* ---------- 实验台 ---------- */
  const bench = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7d5a36, roughness: 0.72, metalness: 0.04 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(12, 0.32, 8), wood);
  slab.position.y = -0.17; slab.receiveShadow = true; bench.add(slab);
  const matTop = new THREE.Mesh(
    new THREE.BoxGeometry(8.4, 0.035, 5.2),
    new THREE.MeshStandardMaterial({ color: 0x2f5445, roughness: 0.9, metalness: 0.05 })
  );
  matTop.position.y = 0.005; matTop.receiveShadow = true; bench.add(matTop);
  const matEdge = new THREE.Mesh(
    new THREE.BoxGeometry(8.44, 0.012, 5.24),
    new THREE.MeshStandardMaterial({ color: 0x3f725d, roughness: 0.6, metalness: 0.2 })
  );
  matEdge.position.y = 0.012; matEdge.receiveShadow = true; bench.add(matEdge);
  scene.add(bench);

  /* 台面刻度线（装饰） */
  const grid = new THREE.GridHelper(5, 10, 0x6fb392, 0x3a6a55);
  grid.position.y = 0.03; grid.material.opacity = 0.32; grid.material.transparent = true;
  bench.add(grid);

  /* ---------- 材质库 ---------- */
  const M = {
    dark: () => new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.46, metalness: 0.55 }),
    steel: () => new THREE.MeshStandardMaterial({ color: 0x9ba4ab, roughness: 0.3, metalness: 0.85 }),
    brass: () => new THREE.MeshStandardMaterial({ color: 0xc6a458, roughness: 0.38, metalness: 0.8 }),
    glass: () => new THREE.MeshStandardMaterial({
      color: 0xcfe9f2, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.42,
      side: THREE.DoubleSide, depthWrite: false
    }),
    white: () => new THREE.MeshStandardMaterial({ color: 0xf3f1e9, roughness: 0.85 }),
    wood: () => new THREE.MeshStandardMaterial({ color: 0xa8763f, roughness: 0.7 }),
    rubber: () => new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.9 }),
    amber: () => new THREE.MeshStandardMaterial({ color: 0x8a4a17, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.88 }),
    red: () => new THREE.MeshStandardMaterial({ color: 0xc8382e, roughness: 0.5 }),
    blue: () => new THREE.MeshStandardMaterial({ color: 0x2f6f9e, roughness: 0.5 }),
    green: () => new THREE.MeshStandardMaterial({ color: 0x4d8a4a, roughness: 0.7 }),
    paper: () => new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.95, side: THREE.DoubleSide }),
    black: () => new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.98 })
  };
  const add = (parent, geo, mat, x, y, z, rx, ry, rz) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  /* ============================================================
     器材建模
     ============================================================ */
  function makeMicroscope() {
    const g = new THREE.Group();
    const dk = M.dark(), st = M.steel(), br = M.brass();
    add(g, new THREE.BoxGeometry(1.34, 0.14, 0.98), dk, 0, 0.07, 0);
    add(g, new THREE.BoxGeometry(1.2, 0.035, 0.86), new THREE.MeshStandardMaterial({ color: 0x343b42, roughness: 0.5, metalness: 0.5 }), 0, 0.15, 0);
    // 镜臂
    add(g, new THREE.BoxGeometry(0.26, 1.42, 0.34), dk, 0, 0.86, -0.34);
    add(g, new THREE.BoxGeometry(0.26, 0.3, 0.6), dk, 0, 1.52, -0.12);
    // 载物台
    add(g, new THREE.BoxGeometry(0.92, 0.06, 0.76), new THREE.MeshStandardMaterial({ color: 0x171a1e, roughness: 0.42, metalness: 0.6 }), 0, 0.8, 0.06);
    add(g, new THREE.CylinderGeometry(0.13, 0.13, 0.07, 24), M.black(), 0, 0.83, 0.06);
    // 压片夹
    add(g, new THREE.BoxGeometry(0.05, 0.03, 0.34), st, -0.32, 0.86, 0.12);
    add(g, new THREE.BoxGeometry(0.05, 0.03, 0.34), st, 0.32, 0.86, 0.12);
    // 镜筒 + 目镜
    add(g, new THREE.CylinderGeometry(0.115, 0.115, 0.72, 24), dk, 0, 1.38, 0.02, 0.2, 0, 0);
    add(g, new THREE.CylinderGeometry(0.09, 0.08, 0.3, 24), st, 0, 1.82, 0.13, 0.2, 0, 0);
    add(g, new THREE.CylinderGeometry(0.104, 0.104, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0x171a1e, roughness: 0.4 }), 0, 1.96, 0.16, 0.2, 0, 0);
    // 转换器 + 物镜
    const nos = new THREE.Group(); nos.position.set(0, 1.02, 0.06); nos.rotation.z = 0.1; g.add(nos);
    add(nos, new THREE.CylinderGeometry(0.2, 0.2, 0.1, 24), dk, 0, 0, 0);
    [[-0.09, 0.16, 0.55], [0.11, 0.13, 0.72], [0, 0.2, 0.42]].forEach(function (o, i) {
      const ob = add(nos, new THREE.CylinderGeometry(0.052, 0.046, 0.36, 20), st, o[0], -0.24, 0.1 + i * 0.03);
      ob.rotation.x = -0.25;
      add(nos, new THREE.CylinderGeometry(0.056, 0.056, 0.06, 20), i === 1 ? M.blue() : (i === 0 ? M.red() : br), o[0], -0.08, 0.14 + i * 0.03);
    });
    // 反光镜
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.34, 12), dk, 0, 0.52, -0.12);
    const mir = add(g, new THREE.CylinderGeometry(0.23, 0.23, 0.035, 32), new THREE.MeshStandardMaterial({ color: 0xdfe9ee, roughness: 0.08, metalness: 0.95 }), 0, 0.5, 0.1);
    mir.rotation.x = 1.05;
    // 准焦螺旋
    [-0.2, 0.2].forEach(function (x) {
      add(g, new THREE.CylinderGeometry(0.16, 0.16, 0.07, 24), M.rubber(), x, 0.82, -0.36, 0, 0, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.09, 20), st, x, 0.82, -0.36, 0, 0, Math.PI / 2);
    });
    g.userData = { name: '显微镜', desc: '取镜安放 → 对光 → 放片 → 调焦 → 观察。转动转换器换物镜，先粗准焦再细准焦。' };
    return g;
  }

  function makeBeaker(scale) {
    const g = new THREE.Group();
    const r = 0.34, h = 0.72;
    const glass = M.glass();
    add(g, new THREE.CylinderGeometry(r, r, h, 40, 1, true), glass, 0, h / 2, 0);
    add(g, new THREE.CylinderGeometry(r, r, 0.025, 40), glass, 0, 0.012, 0);
    const rim = add(g, new THREE.TorusGeometry(r, 0.016, 10, 40), M.glass(), 0, h, 0);
    rim.rotation.x = Math.PI / 2;
    // 液体
    const liq = add(g, new THREE.CylinderGeometry(r * 0.93, r * 0.93, h * 0.5, 36), new THREE.MeshStandardMaterial({
      color: 0x49a8d8, roughness: 0.1, transparent: true, opacity: 0.62, depthWrite: false
    }), 0, h * 0.27, 0);
    liq.castShadow = false;
    // 刻度
    for (let i = 1; i <= 4; i++) {
      const t = add(g, new THREE.BoxGeometry(0.012, 0.008, 0.11), M.white(), -r + 0.02, 0.12 + i * 0.13, 0.0);
      t.rotation.y = Math.PI / 2.4;
    }
    g.scale.setScalar(scale || 1.25);
    g.userData = { name: '烧杯', desc: '盛放和加热液体。加热时放在石棉网上，使受热均匀；读数时视线与凹液面最低处相平。' };
    return g;
  }

  function makeTestTubeRack() {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(1.15, 0.08, 0.52), M.wood(), 0, 0.04, 0);
    add(g, new THREE.BoxGeometry(1.15, 0.08, 0.06), M.wood(), 0, 0.36, -0.23);
    add(g, new THREE.BoxGeometry(1.15, 0.08, 0.06), M.wood(), 0, 0.36, 0.23);
    add(g, new THREE.BoxGeometry(0.06, 0.36, 0.52), M.wood(), -0.55, 0.2, 0);
    add(g, new THREE.BoxGeometry(0.06, 0.36, 0.52), M.wood(), 0.55, 0.2, 0);
    [-0.36, -0.12, 0.12, 0.36].forEach(function (x, i) {
      add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.62, 20, 1, true), M.glass(), x, 0.36, 0);
      add(g, new THREE.SphereGeometry(0.07, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.glass(), x, 0.05, 0);
      const col = [0x63b7e2, 0xe8b64a, 0x7ed08f, 0xe07b6a][i];
      add(g, new THREE.CylinderGeometry(0.055, 0.055, 0.2 + i * 0.03, 16), new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.7, roughness: 0.15 }), x, 0.18 + i * 0.015, 0);
    });
    g.userData = { name: '试管与试管架', desc: '少量液体的反应容器。加热时用试管夹夹在距管口约 1/3 处，管口不要对着人。' };
    return g;
  }

  function makeAlcoholLamp() {
    const g = new THREE.Group();
    const pts = [];
    [[0.001, 0], [0.2, 0], [0.22, 0.04], [0.22, 0.12], [0.14, 0.24], [0.11, 0.34], [0.09, 0.42], [0.1, 0.46]].forEach(function (p) { pts.push(new THREE.Vector2(p[0], p[1])); });
    const body = add(g, new THREE.LatheGeometry(pts, 32), M.amber(), 0, 0, 0);
    body.material = new THREE.MeshStandardMaterial({ color: 0x7d4318, roughness: 0.2, metalness: 0.05, transparent: true, opacity: 0.92 });
    // 灯帽/灯芯
    add(g, new THREE.CylinderGeometry(0.075, 0.075, 0.1, 20), M.brass(), 0, 0.5, 0);
    add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.09, 20), M.white(), 0, 0.58, 0);
    add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), M.black(), 0, 0.66, 0);
    // 火焰
    const flameG = new THREE.Group(); flameG.position.set(0, 0.72, 0); g.add(flameG);
    const f1 = add(flameG, new THREE.ConeGeometry(0.07, 0.3, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.15, 0);
    const f2 = add(flameG, new THREE.ConeGeometry(0.036, 0.18, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.1, 0);
    const pl = new THREE.PointLight(0xff9d3c, 2.2, 4.5, 2); pl.position.set(0, 0.95, 0); g.add(pl);
    g.userData = { name: '酒精灯', desc: '用外焰加热；用完必须用灯帽盖灭，不能用嘴吹灭。酒精量不超过容积的 2/3。', flame: { g: flameG, f1: f1, f2: f2, light: pl } };
    return g;
  }

  function makePetriDish(inner) {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.44, 0.42, 0.1, 36, 1, true), M.glass(), 0, 0.05, 0);
    add(g, new THREE.CylinderGeometry(0.42, 0.42, 0.015, 36), M.glass(), 0, 0.012, 0);
    const rim = add(g, new THREE.TorusGeometry(0.44, 0.016, 10, 36), M.glass(), 0, 0.1, 0); rim.rotation.x = Math.PI / 2;
    if (inner) g.add(inner);
    g.userData = { name: inner && inner.userData.name || '培养皿', desc: inner && inner.userData.desc || '圆形浅皿，用于盛放材料、培养生物或染色观察。' };
    return g;
  }

  function makeOnionSlice() {
    const g = new THREE.Group();
    const ring = new THREE.MeshStandardMaterial({ color: 0xe8e3ef, roughness: 0.5 });
    const inner = new THREE.MeshStandardMaterial({ color: 0xc9b6e0, roughness: 0.55 });
    add(g, new THREE.TorusGeometry(0.26, 0.07, 16, 36), ring, 0, 0.04, 0, Math.PI / 2);
    add(g, new THREE.TorusGeometry(0.16, 0.05, 14, 30), inner, 0, 0.05, 0, Math.PI / 2);
    add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 20), inner, 0, 0.05, 0);
    g.userData = { name: '洋葱鳞片叶', desc: '撕取内表皮制作临时装片：擦、滴、撕、展、盖、染、吸。' };
    return g;
  }

  function makeSlide() {
    const g = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ color: 0xbfe1ee, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.46, depthWrite: false });
    add(g, new THREE.BoxGeometry(1.0, 0.024, 0.36), glass, 0, 0.012, 0);
    add(g, new THREE.BoxGeometry(0.16, 0.03, 0.28), new THREE.MeshStandardMaterial({ color: 0xd3c8e6, roughness: 0.6, transparent: true, opacity: 0.85 }), -0.1, 0.03, 0);
    g.userData = { name: '载玻片', desc: '放置标本的长方形薄玻璃片；中央滴清水或生理盐水，盖盖玻片时一侧先接触液滴缓缓放下。' };
    return g;
  }

  function makeCoverslip() {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(0.32, 0.014, 0.32), new THREE.MeshStandardMaterial({ color: 0xd8f0f7, roughness: 0.04, transparent: true, opacity: 0.52, depthWrite: false }), 0, 0.01, 0);
    g.userData = { name: '盖玻片', desc: '极薄的方形玻璃片，盖在液滴上；要避免产生气泡。' };
    return g;
  }

  function makeDropper() {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.03, 0.012, 0.62, 16), M.glass(), 0, 0.31, 0);
    const bulb = add(g, new THREE.SphereGeometry(0.09, 20, 14), M.rubber(), 0, 0.72, 0);
    bulb.scale.y = 1.25;
    add(g, new THREE.TorusGeometry(0.032, 0.01, 8, 20), M.brass(), 0, 0.6, 0, Math.PI / 2);
    g.rotation.z = 0.55; g.rotation.y = 0.3;
    g.userData = { name: '滴管', desc: '吸取和滴加少量液体。滴液时垂直悬空在容器上方，不可伸入容器内。' };
    return g;
  }

  function makeTweezers() {
    const g = new THREE.Group();
    [-0.03, 0.03].forEach(function (x, i) {
      const b = add(g, new THREE.BoxGeometry(0.018, 0.03, 0.72), M.steel(), x, 0.02, 0);
      b.rotation.y = i ? -0.08 : 0.08; b.rotation.x = -0.08;
    });
    g.userData = { name: '镊子', desc: '夹取盖玻片、表皮等微小材料，尖端细而灵活。' };
    return g;
  }

  function makeIodineBottle() {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.16, 0.17, 0.42, 28), M.amber(), 0, 0.21, 0);
    add(g, new THREE.CylinderGeometry(0.075, 0.075, 0.14, 20), M.amber(), 0, 0.47, 0);
    add(g, new THREE.CylinderGeometry(0.1, 0.1, 0.1, 20), M.rubber(), 0, 0.56, 0);
    add(g, new THREE.CylinderGeometry(0.168, 0.168, 0.18, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xf1e8cf, roughness: 0.9, side: THREE.DoubleSide }), 0, 0.22, 0);
    g.userData = { name: '碘液', desc: '稀碘液用于染色，便于观察细胞核；淀粉遇碘变蓝。' };
    return g;
  }

  function makeIronStand() {
    const g = new THREE.Group();
    const st = M.steel(), dk = M.dark();
    add(g, new THREE.BoxGeometry(0.95, 0.09, 0.6), dk, 0, 0.045, 0);
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 1.8, 16), st, -0.3, 0.95, 0);
    // 铁圈
    const ring = add(g, new THREE.TorusGeometry(0.34, 0.022, 10, 36), st, 0.12, 1.18, 0); ring.rotation.x = Math.PI / 2;
    add(g, new THREE.BoxGeometry(0.34, 0.04, 0.06), st, -0.14, 1.18, 0);
    // 石棉网
    add(g, new THREE.BoxGeometry(0.72, 0.018, 0.72), new THREE.MeshStandardMaterial({ color: 0x8d8f93, roughness: 0.9 }), 0.12, 1.2, 0);
    add(g, new THREE.CylinderGeometry(0.28, 0.28, 0.02, 32), M.white(), 0.12, 1.212, 0);
    g.userData = { name: '铁架台与石棉网', desc: '支撑固定加热装置，石棉网使烧杯受热均匀。' };
    return g;
  }

  function makeMagnifier() {
    const g = new THREE.Group();
    const ring = add(g, new THREE.TorusGeometry(0.26, 0.035, 14, 36), M.brass(), 0, 0.3, 0);
    ring.rotation.set(Math.PI / 2 - 0.35, 0, 0);
    const lens = add(g, new THREE.CylinderGeometry(0.25, 0.25, 0.02, 32), new THREE.MeshStandardMaterial({ color: 0xd9f2ff, roughness: 0.03, transparent: true, opacity: 0.42, depthWrite: false }), 0, 0.3, 0);
    lens.rotation.set(-0.35, 0, 0);
    const h = add(g, new THREE.CylinderGeometry(0.04, 0.045, 0.62, 16), M.wood(), 0, -0.02, 0.28);
    h.rotation.x = 0.55;
    g.userData = { name: '放大镜', desc: '观察种子等较大结构的细节，观察时让物像清晰。' };
    return g;
  }

  function makeTimer() {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(0.42, 0.14, 0.32), M.dark(), 0, 0.07, 0);
    add(g, new THREE.CylinderGeometry(0.13, 0.13, 0.02, 28), M.white(), 0, 0.145, 0);
    const hand = add(g, new THREE.BoxGeometry(0.018, 0.012, 0.11), M.red(), 0.03, 0.16, 0.0);
    hand.rotation.y = 0.7;
    add(g, new THREE.CylinderGeometry(0.04, 0.04, 0.06, 16), M.red(), 0, 0.17, 0.18);
    g.userData = { name: '计时器', desc: '对照实验计时用，每分钟记录一次鼠妇分布，共统计 10 次。' };
    return g;
  }

  function makePaper() {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(0.5, 0.012, 0.36), M.paper(), 0, 0.006, 0);
    add(g, new THREE.BoxGeometry(0.5, 0.012, 0.36), M.paper(), 0.04, 0.02, 0.03, 0, 0.12, 0);
    g.userData = { name: '吸水纸 / 纱布', desc: '吸水纸从盖玻片另一侧吸引染液；纱布用来擦拭载玻片和盖玻片。' };
    return g;
  }

  function makeBlade() {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(0.62, 0.012, 0.14), M.steel(), 0, 0.012, 0);
    add(g, new THREE.BoxGeometry(0.62, 0.014, 0.04), M.steel(), 0, 0.012, 0.07);
    add(g, new THREE.BoxGeometry(0.36, 0.03, 0.16), M.rubber(), 0.46, 0.018, 0);
    g.userData = { name: '刀片', desc: '纵剖玉米种子等材料，使用时注意安全，不要划伤手指。' };
    return g;
  }

  function makeTray() {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(1.7, 0.05, 1.1), new THREE.MeshStandardMaterial({ color: 0x858c92, roughness: 0.4, metalness: 0.6 }), 0, 0.025, 0);
    [[0, 0.09, -0.53, 1.7, 0.18, 0.04], [0, 0.09, 0.53, 1.7, 0.18, 0.04], [-0.83, 0.09, 0, 0.04, 0.18, 1.1], [0.83, 0.09, 0, 0.04, 0.18, 1.1]].forEach(function (w) {
      add(g, new THREE.BoxGeometry(w[3], w[4], w[5]), new THREE.MeshStandardMaterial({ color: 0x858c92, roughness: 0.4, metalness: 0.6 }), w[0], w[1], w[2]);
    });
    // 湿土
    add(g, new THREE.BoxGeometry(1.58, 0.04, 0.98), new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 }), 0, 0.06, 0);
    // 黑纸板一半
    add(g, new THREE.BoxGeometry(0.76, 0.02, 0.98), M.black(), -0.4, 0.13, 0);
    // 玻璃板另一半
    add(g, new THREE.BoxGeometry(0.76, 0.016, 0.98), M.glass(), 0.4, 0.14, 0);
    // 鼠妇（几个小灰球）
    [[-0.55, 0.1], [-0.3, 0.17], [-0.42, -0.2], [0.5, 0.1], [0.25, -0.15]].forEach(function (p) {
      const b = add(g, new THREE.SphereGeometry(0.045, 14, 10), new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.5 }), p[0], 0.115, p[1]);
      b.scale.set(1.4, 0.6, 0.9);
    });
    g.userData = { name: '铁盘对照装置', desc: '一侧盖黑纸板（阴暗）、一侧盖玻璃板（明亮），其余条件相同，变量只有光。' };
    return g;
  }

  function makeFish() {
    const g = new THREE.Group();
    const body = add(g, new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshStandardMaterial({ color: 0xe0a25a, roughness: 0.35, metalness: 0.25, transparent: true, opacity: 0.92 }), 0, 0.08, 0);
    body.scale.set(1.5, 0.55, 0.55);
    const tail = add(g, new THREE.ConeGeometry(0.18, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0xe07b45, roughness: 0.5, side: THREE.DoubleSide }), 0.62, 0.08, 0);
    tail.rotation.z = -Math.PI / 2; tail.scale.z = 0.3;
    const eye = add(g, new THREE.SphereGeometry(0.035, 12, 10), M.black(), -0.33, 0.13, 0.1);
    g.userData = { name: '小鱼（尾鳍观察）', desc: '用湿棉絮包裹小鱼头部和躯干部，只露出尾鳍，放在培养皿中低倍镜观察血液流动。' };
    return g;
  }

  /* ---------- 实验配置 ---------- */
  const SETS = {
    'microscope': [
      { make: makeMicroscope, x: -1.55, z: 0.1, ry: 0.32, s: 1.0 },
      { make: makeSlide, x: 0.55, z: 0.72, ry: -0.3 },
      { make: makeCoverslip, x: 1.05, z: 0.95, ry: 0.2 },
      { make: makeDropper, x: 1.35, z: 0.45, s: 0.95 }
    ],
    'onion-epidermis': [
      { make: makeMicroscope, x: -1.65, z: 0.15, ry: 0.35 },
      { make: function () { return makePetriDish(makeOnionSlice()); }, x: 0.1, z: 0.55, s: 1.0 },
      { make: makeSlide, x: 0.95, z: 0.95, ry: -0.25 },
      { make: makeCoverslip, x: 1.32, z: 1.1, ry: 0.2 },
      { make: makeDropper, x: 1.5, z: 0.5, ry: 0.4 },
      { make: makeTweezers, x: 0.55, z: 1.25, ry: 0.5 },
      { make: makeIodineBottle, x: 1.95, z: 0.05 },
      { make: makePaper, x: -0.25, z: 1.15, ry: 0.15 }
    ],
    'oral-epithelial': [
      { make: makeMicroscope, x: -1.65, z: 0.15, ry: 0.35 },
      { make: makeSlide, x: 0.35, z: 0.8, ry: -0.2 },
      { make: makeCoverslip, x: 0.85, z: 1.0, ry: 0.15 },
      { make: makeDropper, x: 1.25, z: 0.55, ry: 0.5 },
      { make: makeIodineBottle, x: 1.65, z: 0.15 },
      { make: makePaper, x: 0.1, z: 1.2 }
    ],
    'plant-cell-structure': [
      { make: makeMicroscope, x: -1.65, z: 0.15, ry: 0.35 },
      { make: makeSlide, x: 0.35, z: 0.8, ry: -0.2 },
      { make: makeTweezers, x: 0.95, z: 1.05, ry: 0.4 },
      { make: makeBlade, x: 1.45, z: 0.55, ry: -0.3 },
      { make: makeIodineBottle, x: 1.75, z: 0.15 }
    ],
    'starch-light': [
      { make: function () { return makeBeaker(1.3); }, x: -0.9, z: 0.2 },
      { make: makeAlcoholLamp, x: -1.7, z: -0.75, s: 0.95 },
      { make: makeIronStand, x: -0.85, z: -0.85, s: 0.95 },
      { make: makeTestTubeRack, x: 0.85, z: 0.65, ry: -0.2 },
      { make: makeIodineBottle, x: 1.95, z: 0.55 },
      { make: makeDropper, x: 1.55, z: -0.1, ry: 0.2 },
      { make: makePaper, x: 1.55, z: 1.2, ry: -0.15 }
    ],
    'seed-structure': [
      { make: function () { return makePetriDish(null); }, x: -1.1, z: 0.35, s: 1.15 },
      { make: function () { return makePetriDish(null); }, x: -0.1, z: 0.75, s: 1.15 },
      { make: makeMagnifier, x: 0.85, z: 0.9, ry: 0.3 },
      { make: makeBlade, x: 1.35, z: 0.35, ry: -0.4 },
      { make: makeIodineBottle, x: 1.8, z: 0.05 },
      { make: makeTweezers, x: 0.25, z: 1.25, ry: 0.5 }
    ],
    'woodlouse-light': [
      { make: makeTray, x: -0.85, z: 0.1, ry: 0.12, s: 1.15 },
      { make: makeTimer, x: 1.35, z: 0.55, ry: -0.3 },
      { make: makeMagnifier, x: 1.55, z: -0.25, ry: 0.2 },
      { make: makePaper, x: 0.55, z: 1.15, ry: 0.2 }
    ],
    'fish-tail-bloodflow': [
      { make: makeMicroscope, x: -1.65, z: 0.15, ry: 0.35 },
      { make: function () {
          var d = makePetriDish(null); d.add(makeFish()); return d;
        }, x: 0.35, z: 0.65, s: 1.2 },
      { make: makeDropper, x: 1.35, z: 0.45, ry: 0.3 },
      { make: makePaper, x: 1.25, z: 1.1, ry: -0.1 }
    ]
  };

  /* ---------- 相机与交互 ---------- */
  const target = new THREE.Vector3(0, 0.55, 0);
  const goal = { az: 0.42, pol: 1.02, dist: 7.6 };
  const view = { az: goal.az, pol: goal.pol, dist: goal.dist };
  let active = false, autoRot = true, lastTouch = 0, ready = false;
  let currentSet = null, pickables = [], picks = [];
  let focusIndex = -1, selRing = null, tipTimer = 0;
  const baseTarget = new THREE.Vector3(0, 0.55, 0);
  const focusTarget = new THREE.Vector3(0, 0.55, 0);
  const camGoal = new THREE.Vector3(0, 0.55, 0);
  let flameObjs = [];
  const tipEl = document.getElementById('labTip');
  const stageWrap = canvas.parentElement;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let W = 1, H = 1;

  function applyPR() {
    if (!renderer) return;
    const dpr = window.devicePixelRatio || 1;
    let pr = Math.min(dpr, prCap);
    if (W * H * pr * pr > 2.1e6) pr = Math.sqrt(2.1e6 / Math.max(1, W * H));
    pr = Math.max(0.7, Math.round(pr * 100) / 100);
    if (pr !== lastPR) { lastPR = pr; renderer.setPixelRatio(pr); }
  }
  function resize() {
    if (!stageWrap) return;
    W = stageWrap.clientWidth || 640; H = stageWrap.clientHeight || 420;
    applyPR();
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.fov = W / H < 1 ? 46 : 36;
    camera.updateProjectionMatrix();
    goal.dist = W / H < 1 ? 9.2 : 7.6;
  }

  function clearSet() {
    if (currentSet) {
      scene.remove(currentSet);
      currentSet.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    }
    currentSet = new THREE.Group(); scene.add(currentSet);
    pickables = []; picks = []; focusIndex = -1; flameObjs = [];
    if (selRing) { selRing.visible = false; }
  }

  function setExperiment(id) {
    clearSet();
    const items = SETS[id] || SETS['microscope'];
    items.forEach(function (it) {
      const g = it.make();
      g.position.set(it.x || 0, 0, it.z || 0);
      if (it.ry) g.rotation.y = it.ry;
      const sc = it.s || 1;
      g.scale.multiplyScalar(sc);
      g.userData._baseScale = sc;
      g.userData._basePos = g.position.clone();
      g.userData._baseRy = g.rotation.y;
      g.userData._baseRz = g.rotation.z;
      g.userData._t0 = 0;
      g.userData._phase = (pickables.length * 1.37) % 6.28;
      currentSet.add(g);
      g.traverse(function (o) { if (o.isMesh) { o.userData.owner = g; } });
      pickables.push(g);
      if (g.userData.flame) flameObjs.push(g.userData.flame);
    });
    // 选择环
    if (!selRing) {
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x9be8b8, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      selRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 48), ringMat);
      selRing.rotation.x = -Math.PI / 2; selRing.position.y = 0.035; selRing.visible = false;
      scene.add(selRing);
    }
    focusIndex = -1;
    focusTarget.copy(baseTarget);
    api.experiment = id;
    renderer.shadowMap.needsUpdate = true;   // 场景变了才重算阴影（其余时间复用）
  }

  function showTip(g) {
    if (!tipEl || !g) return;
    const u = g.userData;
    tipEl.innerHTML = '<b>' + u.name + '</b><span>' + (u.desc || '') + '</span>';
    tipEl.classList.add('on');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(function () { tipEl.classList.remove('on'); }, 5200);
  }

  function focusAt(i) {
    if (!pickables.length) return;
    i = ((i % pickables.length) + pickables.length) % pickables.length;
    focusIndex = i;
    const g = pickables[i];
    g.userData._t0 = clock.elapsedTime;          /* 触发一次「拿起 → 操作 → 放回」演示动作 */
    focusTarget.set(g.position.x * 0.72, 0.55, g.position.z * 0.72);
    if (selRing) {
      selRing.position.set(g.position.x, 0.035, g.position.z);
      selRing.scale.setScalar(1.0);
      selRing.visible = true;
    }
    showTip(g);
  }
  function clearFocus() {
    focusIndex = -1;
    if (selRing) selRing.visible = false;
    if (tipEl) tipEl.classList.remove('on');
  }
  api.clearFocus = clearFocus;
  api.focusIndex = function () { return focusIndex; };
  api.focusNext = function () { focusAt(focusIndex + 1); return focusIndex; };
  api.focusPrev = function () { focusAt(focusIndex - 1); return focusIndex; };
  api.focusCount = function () { return pickables.length; };
  /* 按步骤文字匹配器材名：步骤里提到哪件器材就聚焦哪件，否则退回按步骤序号轮换 */
  api.focusStep = function (text, fallback) {
    if (!pickables.length) return -1;
    let hit = -1;
    text = String(text || "");
    for (let i = 0; i < pickables.length; i++) {
      const nm = pickables[i].userData.name || "";
      const keys = nm.split(/[\s/（(、]+/).filter(function (x) { return x.length >= 2; });
      if (keys.some(function (x) { return text.indexOf(x) >= 0; })) { hit = i; break; }
    }
    if (hit < 0) hit = ((fallback % pickables.length) + pickables.length) % pickables.length;
    focusAt(hit);
    return hit;
  };
  api.setActive = function (on) { active = !!on; if (on) { resize(); } };
  api.focusDist = function () { return goal.dist; };
  api.setAutoRotate = function (on) { autoRot = !!on; };
  api.autoRotate = function () { return autoRot; };
  api.resetView = function () { goal.az = 0.42; goal.pol = 1.02; goal.dist = W / H < 1 ? 9.2 : 7.6; };

  /* ---------- 指针交互（旋转 / 捏合缩放 / 点击） ---------- */
  const pointers = new Map();
  let dragging = null, pinch = null, moved = 0, downPos = null;
  function pos(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, pos(e));
    lastTouch = performance.now();
    if (pointers.size === 1) {
      const p = pos(e); dragging = { id: e.pointerId, x: p.x, y: p.y }; moved = 0; downPos = p;
    } else if (pointers.size === 2) {
      const arr = Array.from(pointers.values());
      pinch = { d0: Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y), z0: goal.dist };
      dragging = null;
    }
  }, { passive: false });

  canvas.addEventListener('pointermove', function (e) {
    if (!pointers.has(e.pointerId)) return;
    const p = pos(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2 && pinch) {
      const arr = Array.from(pointers.values());
      const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (d > 10 && pinch.d0 > 10) goal.dist = clamp(pinch.z0 * pinch.d0 / d, 4.6, 12.5);
      moved += 10;
      return;
    }
    if (dragging && dragging.id === e.pointerId) {
      const dx = p.x - dragging.x, dy = p.y - dragging.y;
      dragging.x = p.x; dragging.y = p.y;
      moved += Math.abs(dx) + Math.abs(dy);
      goal.az -= dx * 0.0075;
      goal.pol = clamp(goal.pol - dy * 0.006, 0.42, 1.46);
    }
  }, { passive: true });

  function endPointer(e) {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      if (dragging && moved < 8 && downPos) {
        ndc.x = (downPos.x / W) * 2 - 1;
        ndc.y = -(downPos.y / H) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(pickables, true);
        if (hits.length) {
          let o = hits[0].object, owner = null;
          while (o) { if (o.userData && o.userData.owner) { owner = o.userData.owner; break; } o = o.parent; }
          if (owner) {
            const k = pickables.indexOf(owner);
            if (k >= 0) focusAt(k);
          }
        } else if (tipEl) {
          tipEl.classList.remove('on');
        }
      }
      dragging = null; downPos = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    goal.dist = clamp(goal.dist * (e.deltaY > 0 ? 1.08 : 0.925), 4.6, 12.5);
  }, { passive: false });
  canvas.addEventListener('dblclick', function () { api.resetView(); });

  /* ---------- 渲染循环 ---------- */
  const clock = new THREE.Clock();
  let perfAcc = 0, perfN = 0;
  function frame() {
    requestAnimationFrame(frame);
    if (!active || !ready) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    /* 帧率自适应：连续掉帧就临时降低渲染分辨率，流畅后再慢慢升回 */
    if (dt > 0.004 && document.visibilityState === 'visible') {
      perfAcc += dt; perfN++;
      if (perfN >= 24) {
        const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
        const CAP = HIGH_DPR ? 1.25 : 1.5;
        if (avg > 0.027 && prCap > 0.72) { prCap = Math.max(0.72, prCap - 0.14); applyPR(); }
        else if (avg < 0.019 && prCap < CAP) { prCap = Math.min(CAP, prCap + 0.07); applyPR(); }
      }
    }
    if (autoRot && performance.now() - lastTouch > 2600 && pointers.size === 0) goal.az += dt * 0.12;
    /* 相机目标：聚焦某件器材时平移过去，未选中时回到台面中心 */
    const tgt = focusIndex >= 0 ? focusTarget : baseTarget;
    camGoal.lerp(tgt, Math.min(1, dt * 3.2));
    target.copy(camGoal);
    view.az += (goal.az - view.az) * Math.min(1, dt * 7);
    view.pol += (goal.pol - view.pol) * Math.min(1, dt * 7);
    view.dist += (goal.dist - view.dist) * Math.min(1, dt * 6);
    const r = view.dist;
    camera.position.set(
      target.x + r * Math.sin(view.pol) * Math.sin(view.az),
      target.y + r * Math.cos(view.pol),
      target.z + r * Math.sin(view.pol) * Math.cos(view.az)
    );
    camera.lookAt(target);
    // 火焰跳动
    flameObjs.forEach(function (f) {
      if (!f.g.parent) return;
      const k = 1 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23) * 0.04;
      f.f1.scale.set(1, k, 1); f.f2.scale.set(1, k * 0.94, 1);
      f.light.intensity = 2.1 + Math.sin(t * 17) * 0.4;
    });
    // 选中器材做「拿起 — 操作 — 放回」循环演示动作；其余器材轻微呼吸浮动，台面不再是一张死图
    pickables.forEach(function (g, i) {
      const u = g.userData, on = i === focusIndex;
      const base = u._baseScale || 1;
      const want = on ? base * 1.08 : base;
      const cur = g.scale.x; const nx = cur + (want - cur) * 0.12;
      g.scale.setScalar(nx);
      const idle = Math.sin(t * 1.15 + (u._phase || 0)) * 0.006;
      if (on) {
        const since = Math.max(0, t - (u._t0 || 0));
        const cyc = (since % 3.6) / 3.6;                       /* 每 3.6 秒完成一轮操作动作 */
        const lift = Math.sin(Math.min(1, cyc / 0.55) * Math.PI);   /* 抬起 → 悬停操作 → 放回 */
        const sway = Math.sin(since * 2.3) * 0.14 * lift;
        const targetY = 0.08 + lift * 0.24;
        g.position.y += (targetY - g.position.y) * Math.min(1, dt * 8);
        g.rotation.y = (u._baseRy || 0) + sway;
        g.rotation.z = (u._baseRz || 0) + Math.sin(since * 3.1) * 0.1 * lift;
      } else {
        g.position.y += ((idle - g.position.y) * 0.1);
        g.rotation.y += ((u._baseRy || 0) - g.rotation.y) * Math.min(1, dt * 6);
        g.rotation.z += ((u._baseRz || 0) - g.rotation.z) * Math.min(1, dt * 6);
      }
    });
    if (selRing && selRing.visible) {
      const s = 1 + Math.sin(t * 3) * 0.06;
      selRing.material.opacity = 0.55 + Math.sin(t * 3) * 0.25;
      const g = pickables[focusIndex];
      if (g) selRing.scale.setScalar(s * (g.userData._baseScale || 1) * 1.15);
    }
    renderer.render(scene, camera);
  }

  if (stageWrap && window.ResizeObserver) {
    new ResizeObserver(function () { resize(); }).observe(stageWrap);
  } else {
    window.addEventListener('resize', resize);
  }
  resize();
  ready = true;
  setExperiment('microscope');
  frame();
  api.setExperiment = setExperiment;
  api.resize = resize;
  api.focusAt = focusAt;
}
