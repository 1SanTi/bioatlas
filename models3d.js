/* ============================================================
   models3d.js — 生物模型库（three.js 程序化建模 + 标注）
   27 个教材核心模型：动物细胞 / 植物细胞 / 叶片 / 花 / 消化 / 循环 / 神经元 / 细菌 / 病毒 / DNA / 草履虫 / 衣藻 / 酵母菌 / 水绵 / 变形虫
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

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const canvas = document.getElementById('modelCanvas');
const labelsBox = document.getElementById('modelLabels');
const infoBox = document.getElementById('modelPartInfo');
const AGENT_SCORES = {"animal-cell":{"s":6.9,"d":{"accuracy":7,"aesthetic":6.2,"clarity":7.1,"teaching":7},"sp":1.1},"plant-cell":{"s":6.3,"d":{"accuracy":6.6,"aesthetic":5.9,"clarity":6.2,"teaching":6.4},"sp":0.6},"leaf":{"s":8.4,"d":{"accuracy":8.4,"aesthetic":8.1,"clarity":8.5,"teaching":8.4},"sp":0.9},"flower":{"s":7.9,"d":{"accuracy":7.8,"aesthetic":7.9,"clarity":8.1,"teaching":8.1},"sp":1},"digestive":{"s":8.2,"d":{"accuracy":8.1,"aesthetic":8.1,"clarity":8,"teaching":8.5},"sp":1},"circulation":{"s":7.5,"d":{"accuracy":7.5,"aesthetic":7.2,"clarity":7.6,"teaching":7.9},"sp":1},"neuron":{"s":5.9,"d":{"accuracy":6.2,"aesthetic":6,"clarity":5.5,"teaching":6},"sp":0.9},"bacterium":{"s":8.2,"d":{"accuracy":8.1,"aesthetic":7.9,"clarity":8.1,"teaching":8.1},"sp":0.8},"paramecium":{"s":7.7,"d":{"accuracy":7.8,"aesthetic":7.8,"clarity":7.5,"teaching":7.9},"sp":2},"chlamydomonas":{"s":8.1,"d":{"accuracy":8.1,"aesthetic":7.9,"clarity":8.1,"teaching":8.1},"sp":1.2},"yeast":{"s":7.5,"d":{"accuracy":7.5,"aesthetic":7.4,"clarity":7.4,"teaching":7.6},"sp":0.8},"spirogyra":{"s":6.8,"d":{"accuracy":7,"aesthetic":6.9,"clarity":6.6,"teaching":7},"sp":1.8},"amoeba":{"s":6.8,"d":{"accuracy":6.8,"aesthetic":6.5,"clarity":7,"teaching":6.9},"sp":2.2},"virus":{"s":8.1,"d":{"accuracy":8,"aesthetic":8.1,"clarity":8.2,"teaching":8.2},"sp":1.1},"dna":{"s":7.7,"d":{"accuracy":7.8,"aesthetic":7.6,"clarity":7.8,"teaching":7.5},"sp":1.2},"seed":{"s":7.3,"d":{"accuracy":7.4,"aesthetic":7.1,"clarity":7.2,"teaching":7.4},"sp":1.2},"root-tip":{"s":8.2,"d":{"accuracy":8.2,"aesthetic":8.1,"clarity":8.2,"teaching":8.2},"sp":0.8},"bud":{"s":7.4,"d":{"accuracy":7.4,"aesthetic":7.2,"clarity":7.4,"teaching":7.5},"sp":0.9},"heart":{"s":8.3,"d":{"accuracy":8.2,"aesthetic":8.6,"clarity":8.1,"teaching":8.2},"sp":0.8},"respiratory":{"s":7.4,"d":{"accuracy":7.5,"aesthetic":7.2,"clarity":7.4,"teaching":7.6},"sp":1.6},"alveoli":{"s":7.4,"d":{"accuracy":7.5,"aesthetic":7.5,"clarity":7.1,"teaching":7.6},"sp":0.8},"nephron":{"s":6.9,"d":{"accuracy":7.2,"aesthetic":7.2,"clarity":6.5,"teaching":6.9},"sp":3.3},"urinary":{"s":7.9,"d":{"accuracy":7.9,"aesthetic":7.6,"clarity":8,"teaching":7.9},"sp":1.3},"eye":{"s":7.8,"d":{"accuracy":7.6,"aesthetic":7.8,"clarity":7.9,"teaching":7.6},"sp":1.4},"ear":{"s":7.3,"d":{"accuracy":7.2,"aesthetic":7.1,"clarity":7.4,"teaching":7.2},"sp":1.4},"reflex-arc":{"s":6.5,"d":{"accuracy":6.6,"aesthetic":6,"clarity":6.6,"teaching":6.9},"sp":2},"chromosome":{"s":7.9,"d":{"accuracy":7.6,"aesthetic":8.1,"clarity":7.9,"teaching":7.8},"sp":0.6}}; /* injected by tmp/score_embed.js */
const api = (window.BioModels3D = { ok: false, models: [], current: -1 });

if (canvas) boot();

function boot() {
  let renderer;
  const HIGH_DPR = (window.devicePixelRatio || 1) >= 1.5;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !HIGH_DPR, powerPreference: 'high-performance', alpha: true, stencil: false });
  } catch (e) { return; }
  api.ok = true;
  let prCap = HIGH_DPR ? 1.25 : 1.5, lastPR = 0;
  renderer.setPixelRatio(1.2);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.4, 0.1, 60);

  scene.add(new THREE.HemisphereLight(0xe9f4ff, 0x75675b, 1.45));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.15);
  key.position.set(4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -5; key.shadow.camera.right = 5;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
  key.shadow.bias = -0.0005;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xa4c4ff, 0.90);
  fill.position.set(-5, 2.5, 3);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xaef5c9, 0.85);
  rim.position.set(0, 3, -6);
  scene.add(rim);

  const stage = new THREE.Group(); scene.add(stage);
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.05, 0.16, 64),
    new THREE.MeshStandardMaterial({ color: 0x21453f, roughness: 0.55, metalness: 0.32 })
  );
  pedestal.position.y = -0.1; pedestal.receiveShadow = true; stage.add(pedestal);
  const rimRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.93, 0.012, 12, 72),
    new THREE.MeshBasicMaterial({ color: 0x658e7e })
  );
  rimRing.rotation.x = Math.PI / 2; rimRing.position.y = -0.018; stage.add(rimRing);
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.64, 64),
    new THREE.MeshBasicMaterial({ color: 0x528572, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  innerRing.rotation.x = -Math.PI / 2; innerRing.position.y = 0.012; stage.add(innerRing);

  /* ---------- 建模工具 ---------- */
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const P = (o) => {
    // 去掉 transmission（透射会额外整场景再渲一遍，手机上很卡），用半透明近似玻璃质感
    const c = Object.assign({}, o); delete c.transmission; delete c.thickness; delete c.clearcoat; delete c.attenuationColor; delete c.attenuationDistance;
    if (c.opacity != null && c.transparent) c.opacity = Math.min(0.85, c.opacity + 0.08);
    return new THREE.MeshStandardMaterial(c);
  };
  const add = (p, geo, mat, x, y, z, rx, ry, rz) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz;
    m.castShadow = true; m.receiveShadow = true; p.add(m); return m;
  };
  const tube = (p, pts, r, mat, seg, closed) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((a) => new THREE.Vector3(a[0], a[1], a[2])), !!closed);
    return add(p, new THREE.TubeGeometry(curve, seg || 48, r, 8, !!closed), mat, 0, 0, 0);
  };

  const membraneMat = () => P({ color: 0x86d0b0, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.24, transmission: 0.55, thickness: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const cytoMat = () => P({ color: 0xf2e4c6, roughness: 0.3, transparent: true, opacity: 0.16, depthWrite: false });
  const nucleusMat = () => S({ color: 0x8a63d2, roughness: 0.35, metalness: 0.05 });
  const mitoMat = () => S({ color: 0xe0763f, roughness: 0.45 });

  /* ============================================================
     模型构建器
     ============================================================ */

  const BUILDERS = {};

  /* ---------- v18 共用建模辅助 ---------- */
  // 沿曲线生成变半径圆管（树突、轴突、鞭毛、微丝等）
  function taper(g, pts, r0, r1, mat, seg, radial) {
    seg = seg || 20; radial = radial || 7;
    const curve = new THREE.CatmullRomCurve3(pts.map(function (a) { return new THREE.Vector3(a[0], a[1], a[2]); }), false);
    const frames = curve.computeFrenetFrames(seg, false);
    const pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, p = curve.getPointAt(t), r = r0 + (r1 - r0) * t;
      const N = frames.normals[i], B = frames.binormals[i];
      for (let j = 0; j < radial; j++) {
        const a = j / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(p.x + r * (c * N.x + s * B.x), p.y + r * (c * N.y + s * B.y), p.z + r * (c * N.z + s * B.z));
      }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + (j + 1) % radial, c = (i + 1) * radial + j, d = (i + 1) * radial + (j + 1) % radial;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    return add(g, geo, mat, 0, 0, 0);
  }
  // 两点之间的圆柱
  function strut(g, a, b, r, mat, radial) {
    const dv = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dv.length() || 0.001;
    const m = add(g, new THREE.CylinderGeometry(r, r, len, radial || 8, 1), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize());
    return m;
  }
  // 两点之间的胶囊（髓鞘）
  function capsuleBetween(g, a, b, r, mat) {
    const dv = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dv.length() || 0.001;
    const m = add(g, new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 6, 14), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize());
    return m;
  }
  // 椭球
  function blob(g, mat, x, y, z, sx, sy, sz, seg) {
    const m = add(g, new THREE.SphereGeometry(1, seg || 28, seg ? Math.round(seg * 0.7) : 20), mat, x, y, z);
    m.scale.set(sx, sy, sz); return m;
  }
  // 切开式细胞核（朝向默认相机方位留出缺口，露出核仁）
  const nucleusCutMat = () => P({ color: 0x8a63cf, roughness: 0.32, side: THREE.DoubleSide });
  const nucleolusMat = () => S({ color: 0x4c2d94, roughness: 0.4 });
  function cutNucleus(g, x, y, z, r, lobe) {
    const n = add(g, new THREE.SphereGeometry(r, 36, 24, Math.PI * 0.92, Math.PI * 1.5, 0, Math.PI), nucleusCutMat(), x, y, z, 0, 0, lobe || 0);
    add(g, new THREE.SphereGeometry(r * 0.38, 20, 14), nucleolusMat(), x + r * 0.1, y + r * 0.08, z + r * 0.12);
    return n;
  }
  // 线粒体（半透明外膜 + 内部褶皱）
  const mitoOuter = () => P({ color: 0xd9554f, roughness: 0.35, transparent: true, opacity: 0.72 });
  const mitoInner = () => S({ color: 0xa8373a, roughness: 0.5 });
  function mito(g, x, y, z, rotZ, rotY, len, r) {
    const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.set(0, rotY || 0, rotZ || 0); g.add(grp);
    add(grp, new THREE.CapsuleGeometry(r, len, 8, 16), mitoOuter(), 0, 0, 0);
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, yy = (t - 0.5) * (len + r * 1.0);
      pts.push([Math.sin(t * Math.PI * 3) * r * 0.42, yy, Math.cos(t * Math.PI * 3) * r * 0.42]);
    }
    taper(grp, pts, r * 0.16, r * 0.16, mitoInner(), 24, 5);
    return grp;
  }

  /* ============================================================
     1. 动物细胞 —— 七上·第一单元 第二章 认识细胞（图1-13，第26页）
     教材图：淡黄/肤色球形切面，顶部偏左为紫色细胞核（内含深色核仁），
     红色线粒体（切开可见褶皱）散布在细胞质中，外缘为细胞膜；共 4 个标注。
     ============================================================ */
  BUILDERS['animal-cell'] = function (g) {
    // 细胞被切去上半部，露出浅黄色细胞质和内部细胞器
    const bowl = new THREE.Group(); g.add(bowl);
    const R = 1.38, theta0 = Math.PI * 0.36;
    // 细胞膜（粉红薄层，半透明，切开边缘略厚）
    const mem = add(bowl, new THREE.SphereGeometry(R, 56, 34, 0, Math.PI * 2, theta0, Math.PI - theta0), P({ color: 0xf4a9a4, roughness: 0.22, transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false }));
    mem.renderOrder = 3;
    add(bowl, new THREE.TorusGeometry(R * Math.sin(theta0), 0.035, 10, 64), S({ color: 0xf08f92, roughness: 0.35 }), 0, R * Math.cos(theta0), 0, Math.PI / 2, 0, 0);
    // 细胞质：内壁与切面
    const cyt = add(bowl, new THREE.SphereGeometry(R - 0.07, 48, 28, 0, Math.PI * 2, theta0, Math.PI - theta0), P({ color: 0xf6d9a8, roughness: 0.4, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false }));
    cyt.renderOrder = 2;
    const floor = add(bowl, new THREE.CircleGeometry(R * Math.sin(theta0) - 0.05, 48), P({ color: 0xf8dcae, roughness: 0.45, transparent: true, opacity: 0.72, side: THREE.DoubleSide }), 0, R * Math.cos(theta0) - 0.06, 0, -Math.PI / 2, 0, 0);
    floor.renderOrder = 1;
    // 细胞核（顶部偏左，切开露出核仁）
    cutNucleus(bowl, -0.42, 0.98, 0.08, 0.48, 0.15);
    add(bowl, new THREE.SphereGeometry(0.5, 32, 22, 0, Math.PI * 2, 0.6 * Math.PI, 0.4 * Math.PI), P({ color: 0x7a54bd, roughness: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide }), -0.42, 0.98, 0.08);
    // 线粒体（红色，内部褶皱）
    mito(bowl, 0.48, 0.68, 0.26, 0.35, 0.4, 0.26, 0.13);
    mito(bowl, 0.02, 0.62, 0.55, -0.5, 0.2, 0.22, 0.12);
    mito(bowl, 0.70, 0.62, -0.28, 0.1, 1.0, 0.26, 0.12);
    mito(bowl, -0.78, 0.60, -0.34, -0.2, 0.7, 0.22, 0.12);
    mito(bowl, -0.22, 0.60, -0.62, 0.2, -0.3, 0.20, 0.10);
    mito(bowl, 0.25, 0.58, -0.62, 0.0, 0.3, 0.20, 0.10);
    // 少量细胞质颗粒
    [[0.92, 0.58, 0.42, 0.055], [-0.88, 0.58, 0.46, 0.05], [0.55, 0.58, 0.62, 0.045], [-0.25, 0.56, 0.7, 0.04], [0.8, 0.58, -0.42, 0.05], [-0.62, 0.58, -0.55, 0.045]].forEach(function (p) {
      add(bowl, new THREE.SphereGeometry(p[3], 12, 10), P({ color: 0xf1cf9a, roughness: 0.5, transparent: true, opacity: 0.85 }), p[0], p[1], p[2]);
    });
    // 标注点（教材 4 项）
    return [
      { loc: '细胞核', desc: '内含遗传物质，是细胞生命活动的控制中心。图中顶部偏左、切开可见深色核仁的紫色结构。', p: [-0.42, 1.52, 0.08] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧（动物细胞最外层）的一层极薄的膜，能控制物质进出细胞。', p: [1.18, 1.02, 0.28] },
      { loc: '线粒体', desc: '细胞质中的能量转换器，把有机物中的化学能释放出来供细胞利用；切开可见内膜折叠形成的嵴。', p: [0.62, 0.82, 0.36] },
      { loc: '细胞质', desc: '细胞膜以内、细胞核以外的部分，内有线粒体等结构，是生命活动的主要场所。', p: [0.30, 0.62, 0.64] }
    ];
  };

  /* ============================================================
     2. 植物细胞 —— 七上·第一单元 第二章 认识细胞（图1-12，第21页）
     教材图：绿色正六边形棱柱状细胞，切去前上方一部分露出内部；
     厚细胞壁（带棱角加厚）、内侧薄膜为细胞膜；中央偏左为浅蓝色大液泡；
     右上方紫色细胞核（切开有核仁）；绿色椭球叶绿体（内有基粒堆叠）；
     红色线粒体（内有褶皱）；橙黄色细胞质。共 7 个标注。
     ============================================================ */
  BUILDERS['plant-cell'] = function (g) {
    const R = 1.36, wallH = 1.55, lowH = 0.34;
    const wallMat = S({ color: 0x6f9c55, roughness: 0.55 });
    const wallLite = S({ color: 0x8fb86c, roughness: 0.55 });
    const memMat = P({ color: 0xe9d6a0, roughness: 0.4, transparent: true, opacity: 0.75 });
    // 六边形顶点（有一个面朝向 +z 前方）
    const verts = [];
    for (let i = 0; i < 6; i++) { const a = (30 + i * 60) * Math.PI / 180; verts.push([Math.cos(a) * R, Math.sin(a) * R]); }
    const baseY = -0.18;
    // 前面两片墙切低，露出内部
    for (let i = 0; i < 6; i++) {
      const v1 = verts[i], v2 = verts[(i + 1) % 6];
      const mx = (v1[0] + v2[0]) / 2, mz = (v1[1] + v2[1]) / 2;
      const len = Math.hypot(v2[0] - v1[0], v2[1] - v1[1]);
      const ang = -Math.atan2(v2[1] - v1[1], v2[0] - v1[0]);
      const front = mz > 0.3 || i === 5;
      const h = front ? lowH : wallH, yc = baseY + h / 2;
      const isCut = front;
      const w = add(g, new THREE.BoxGeometry(len + 0.02, h, 0.17), isCut ? wallLite : wallMat, mx, yc, mz);
      w.rotation.y = ang;
      // 细胞膜：紧贴细胞壁内侧的薄层
      const inS = (R - 0.14) / R;
      const imx = mx * inS, imz = mz * inS;
      const mh = isCut ? lowH - 0.03 : wallH - 0.05;
      const im = add(g, new THREE.BoxGeometry(len - 0.12, mh, 0.035), memMat, imx, baseY + mh / 2 + 0.02, imz);
      im.rotation.y = ang;
    }
    // 后侧棱角加厚（六边形细胞壁的角）
    for (let i = 0; i < 6; i++) {
      const vx = verts[i][0] * 1.01, vz = verts[i][1] * 1.01, front = i === 0 || i === 1;
      const h = front ? lowH + 0.04 : wallH + 0.06;
      const c = add(g, new THREE.CylinderGeometry(0.11, 0.12, h, 8), wallMat, vx, baseY + h / 2, vz);
      c.rotation.y = i * 0.5;
    }
    // 细胞质底：浅橙色半透明
    const cyto = add(g, new THREE.CylinderGeometry(R - 0.17, R - 0.15, 0.46, 6, 1, false), P({ color: 0xf2cf92, roughness: 0.45, transparent: true, opacity: 0.62, depthWrite: false }), 0, baseY + 0.2, 0);
    cyto.rotation.y = Math.PI / 6;
    // 大液泡（浅蓝色，肾形：两个融合的椭球）
    const vacMat = P({ color: 0x9ad3f2, roughness: 0.12, transparent: true, opacity: 0.62, depthWrite: false });
    const v1 = blob(g, vacMat, -0.38, 0.72, 0.16, 0.68, 0.46, 0.52); v1.renderOrder = 5;
    const v2 = blob(g, vacMat, -0.76, 0.86, 0.02, 0.40, 0.34, 0.38); v2.renderOrder = 5;
    const v3 = blob(g, vacMat, 0.12, 0.60, 0.26, 0.42, 0.30, 0.36); v3.renderOrder = 5;
    // 细胞核（右上方，切开）
    cutNucleus(g, 0.52, 1.00, -0.12, 0.46, -0.1);
    add(g, new THREE.TorusGeometry(0.47, 0.022, 8, 40), S({ color: 0x6d4ab0, roughness: 0.4 }), 0.52, 1.00, -0.12, Math.PI / 2, 0, 0);
    // 叶绿体（绿色椭球，内部基粒）
    function chloro(x, y, z, ry, rz) {
      const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.set(0.15, ry || 0, rz || 0); g.add(c);
      add(c, new THREE.CapsuleGeometry(0.155, 0.24, 8, 16), P({ color: 0x4c9a50, roughness: 0.4, transparent: true, opacity: 0.78 }), 0, 0, 0);
      for (let k = -1; k <= 1; k++) add(c, new THREE.CylinderGeometry(0.075, 0.075, 0.035, 14), S({ color: 0x2e6b38, roughness: 0.55 }), k * 0.11, 0, 0, 0, 0, Math.PI / 2);
      return c;
    }
    chloro(-0.12, 0.40, 0.62, 0.5, Math.PI / 2 - 0.3);
    chloro(-0.62, 0.40, -0.52, 1.2, Math.PI / 2 + 0.2);
    chloro(0.72, 0.44, 0.34, -0.4, Math.PI / 2 + 0.4);
    chloro(0.24, 0.38, -0.62, 0.3, Math.PI / 2 - 0.15);
    // 线粒体
    mito(g, 0.32, 0.42, -0.5, 0.4, 0.3, 0.22, 0.10);
    mito(g, -0.02, 0.42, 0.66, -0.3, 0.2, 0.20, 0.095);
    mito(g, 0.9, 0.38, -0.05, 0.1, 0.8, 0.2, 0.09);
    // 细胞质颗粒
    [[0.42, 0.4, 0.58], [-0.22, 0.36, 0.7], [0.5, 0.38, -0.38], [-0.85, 0.36, 0.42], [-0.1, 0.38, -0.68], [0.88, 0.36, 0.34], [0.0, 0.36, 0.14]].forEach(function (p, i) {
      add(g, new THREE.SphereGeometry(0.045, 10, 8), P({ color: 0xf0d093, roughness: 0.5, transparent: true, opacity: 0.8 }), p[0], p[1], p[2]);
    });
    return [
      { loc: '细胞核', desc: '近似球形，内含遗传物质，控制细胞的发育和遗传。图中右上方切开露出核仁的紫色结构。', p: [0.52, 1.48, -0.12] },
      { loc: '液泡', desc: '内含细胞液，溶解着糖分、色素等多种物质；成熟植物细胞中大液泡占据细胞中央大部分空间。', p: [-0.42, 1.02, 0.18] },
      { loc: '线粒体', desc: '细胞质中的能量转换器，将有机物中的化学能释放出来供细胞利用。', p: [0.34, 0.56, -0.62] },
      { loc: '细胞质', desc: '细胞膜以内、细胞核以外的部分，能缓缓流动，内有液泡、叶绿体、线粒体等。', p: [0.16, 0.44, 0.6] },
      { loc: '叶绿体', desc: '光合作用的场所，把光能转变成化学能储存在有机物中；绿色椭球内有基粒堆叠。', p: [-0.62, 0.56, -0.62] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧的一层薄膜，在光学显微镜下不易看清，能控制物质进出细胞。', p: [1.16, 0.74, 0.58] },
      { loc: '细胞壁', desc: '位于植物细胞最外层，起保护和支持作用；图中正六边形厚壁并带棱角加厚。', p: [1.0, 0.52, 0.86] }
    ];
  };

  /* ============================================================
     3. 叶片的结构 —— 七下·第二章 植物体内的物质与能量变化（图3-15，第25页）
     教材图：立体切块；上表皮（一层扁平细胞）、栅栏组织（近上表皮的柱状细胞）、
     海绵组织（近下表皮的球状疏松细胞）、叶脉（内有红色木质部导管和蓝色韧皮部筛管）、
     下表皮、气孔（两个保卫细胞围成）。图中前右方切去一块以显示内部；共 6 个标注。
     ============================================================ */
  BUILDERS['leaf'] = function (g) {
    const root = g; g = new THREE.Group();
    // 切块范围：x ∈ [-1.62, 1.62]，z ∈ [-0.92, 0.86]
    const X0 = -1.62, X1 = 1.62, Z0 = -0.92, Z1 = 0.86;
    // 上表皮（只保留后半部 z <= 0.22，前半部切开露出叶肉）
    const topMat = P({ color: 0x9fc775, roughness: 0.45, transparent: true, opacity: 0.95 });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
      const x = -1.5 + i * 0.43, z = -0.82 + j * 0.34;
      add(g, new THREE.BoxGeometry(0.40, 0.13, 0.31), topMat, x, 0.84, z);
    }
    // 上表皮切面的浅色边缘
    add(g, new THREE.BoxGeometry(3.3, 0.06, 0.05), S({ color: 0xd9e9c2, roughness: 0.5 }), 0, 0.84, 0.24);
    // 栅栏组织（柱状细胞，两层错位排列）
    const palMat = P({ color: 0x5aa25a, roughness: 0.5 });
    for (let i = 0; i < 11; i++) for (let j = 0; j < 8; j++) {
      const x = X0 + 0.2 + i * 0.285 + (j % 2) * 0.07, z = Z0 + 0.18 + j * 0.22;
      if (x > X1 - 0.1) continue;
      const c = add(g, new THREE.CapsuleGeometry(0.108, 0.36, 5, 12), palMat, x, 0.45 + Math.sin(i * 1.3 + j) * 0.03, z);
      // 叶绿体颗粒（深绿小点）
      add(c, new THREE.SphereGeometry(0.04, 8, 6), S({ color: 0x2f7a3a, roughness: 0.55 }), 0.06, 0.12, 0.08);
      add(c, new THREE.SphereGeometry(0.04, 8, 6), S({ color: 0x2f7a3a, roughness: 0.55 }), -0.03, -0.08, 0.085);
    }
    // 海绵组织（球形/椭球形，排列疏松，有细胞间隙）
    const spMat = P({ color: 0x8cbf6e, roughness: 0.55 });
    for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) {
      const x = X0 + 0.2 + i * 0.255 + ((i + j) % 2) * 0.08;
      const z = Z0 + 0.16 + j * 0.30 + ((i * 3 + j) % 2) * 0.07;
      if (x > X1 - 0.12) continue;
      const y = -0.14 + Math.sin(i * 1.7 + j * 0.9) * 0.09;
      const r = 0.135 + 0.035 * Math.abs(Math.sin(i * 2.3 + j));
      blob(g, spMat, x, y, z, r, r * 0.85, r);
    }
    // 叶脉：贯穿叶片的圆柱形维管束（蓝灰色鞘），前端露出横切面：红点木质部、蓝点韧皮部
    const veinMat = P({ color: 0x8fa6c4, roughness: 0.4 });
    const vx = -0.28, vy = 0.06;
    add(g, new THREE.CylinderGeometry(0.27, 0.27, 2.35, 24, 1, false), veinMat, vx, vy, -0.08, Math.PI / 2, 0, 0);
    add(g, new THREE.CircleGeometry(0.27, 28), S({ color: 0xb9c7db, roughness: 0.45 }), vx, vy, 1.09);
    // 维管束横切面：上方红色木质部（导管），下方蓝色韧皮部（筛管）
    [[-0.12, 0.09], [0.0, 0.12], [0.12, 0.09], [-0.06, 0.16], [0.06, 0.16], [0.0, 0.03]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.052, 12, 10), S({ color: 0xd9534f, roughness: 0.4 }), vx + p[0], vy + p[1], 1.10);
    });
    [[-0.11, -0.08], [0.0, -0.11], [0.11, -0.08], [-0.05, -0.04], [0.05, -0.04], [0.02, -0.16]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.042, 12, 10), S({ color: 0x4a7fd9, roughness: 0.4 }), vx + p[0], vy + p[1], 1.10);
    });
    // 第二段叶脉（左侧前方露出小切面）
    add(g, new THREE.CylinderGeometry(0.17, 0.17, 1.7, 20, 1, false), veinMat, -1.12, 0.04, -0.1, Math.PI / 2, 0, 0);
    add(g, new THREE.CircleGeometry(0.17, 24), S({ color: 0xb9c7db, roughness: 0.45 }), -1.12, 0.04, 0.76);
    [[-0.05, 0.05], [0.05, 0.05], [0, 0.1]].forEach(function (p) { add(g, new THREE.SphereGeometry(0.038, 10, 8), S({ color: 0xd9534f, roughness: 0.4 }), -1.12 + p[0], 0.04 + p[1], 0.77); });
    [[-0.06, -0.05], [0.02, -0.07], [0.08, -0.03]].forEach(function (p) { add(g, new THREE.SphereGeometry(0.03, 10, 8), S({ color: 0x4a7fd9, roughness: 0.4 }), -1.12 + p[0], 0.04 + p[1], 0.77); });
    // 下表皮（浅色扁平细胞，留出气孔位置）
    const lowMat = P({ color: 0xd3e4b4, roughness: 0.5 });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) {
      const x = -1.5 + i * 0.43, z = -0.82 + j * 0.34;
      if (i === 5 && j === 4) continue;
      if (i === 2 && j === 4) continue;
      add(g, new THREE.BoxGeometry(0.40, 0.10, 0.31), lowMat, x, -0.38, z);
    }
    // 气孔（一对肾形保卫细胞，中间为气孔孔隙）
    function stoma(sx, sz) {
      const grp = new THREE.Group(); grp.position.set(sx, -0.39, sz); g.add(grp);
      [-1, 1].forEach(function (s) {
        const c = add(grp, new THREE.CapsuleGeometry(0.075, 0.20, 6, 14), S({ color: 0x3f8a4c, roughness: 0.45 }), s * 0.095, 0, 0);
        c.scale.set(0.75, 1, 1); c.rotation.y = s * 0.25;
      });
      add(grp, new THREE.SphereGeometry(0.07, 14, 10), S({ color: 0x1f3d28, roughness: 0.7 }), 0, -0.005, 0.01).scale.set(0.62, 1.5, 0.5);
    }
    stoma(0.65, 0.54);
    stoma(-0.64, 0.54);
    const parts = [
      { loc: '上表皮', desc: '叶片上表面的一层扁平细胞，排列紧密，外壁有角质层，起保护作用。', p: [-0.82, 0.95, -0.42] },
      { loc: '栅栏组织', desc: '靠近上表皮的叶肉，细胞呈圆柱形，排列整齐紧密，叶绿体较多，是光合作用的主要部位。', p: [-0.95, 0.72, 0.34] },
      { loc: '海绵组织', desc: '靠近下表皮的叶肉，细胞形状不规则、排列疏松，细胞间隙较大，叶绿体较少。', p: [1.28, 0.02, 0.45] },
      { loc: '叶脉', desc: '贯穿叶片的维管束，内有运输水和无机盐的导管（红色）和运输有机物的筛管（蓝色），还有支持作用。', p: [-0.28, 0.10, 1.12] },
      { loc: '下表皮', desc: '叶片下表面的一层细胞，气孔多分布于此，是气体交换和水分散失的门户。', p: [1.42, -0.44, 0.42] },
      { loc: '气孔', desc: '由一对半月形的保卫细胞围成的空腔，是植物蒸腾失水的“门户”，也是气体交换的“窗口”。', p: [0.65, -0.56, 0.70] }
    ];
    // 整块略向后倾，使下表皮与气孔、叶脉切面和层层结构同时可见；锚点同步旋转
    const LEAF_TILT = -0.58, cs = Math.cos(LEAF_TILT), sn = Math.sin(LEAF_TILT);
    g.rotation.x = LEAF_TILT; root.add(g);
    parts.forEach(function (p0) { const q = p0.p; p0.p = [q[0], q[1] * cs - q[2] * sn, q[1] * sn + q[2] * cs]; });
    return parts;
  };

  /* ============================================================
     4. 花的结构 —— 七下·第一章 被子植物的一生（图3-7，第17页）
     教材图：桃花纵剖示意图（彩色）；花柄、花托、绿色的花萼、5 枚粉红色花瓣、
     多数雄蕊（白色/淡粉花丝 + 橙黄色花药）、中央 1 枚雌蕊（黄色柱头、花柱、
     基部绿色子房；子房切开可见 1 个胚珠）。共 10 个标注。
     ============================================================ */
  BUILDERS['flower'] = function (g) {
    // 花柄与花托
    add(g, new THREE.CylinderGeometry(0.075, 0.10, 0.72, 16), S({ color: 0x7c8f4d, roughness: 0.6 }), 0, -1.62, 0);
    add(g, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 16), S({ color: 0x6f8244, roughness: 0.6 }), 0, -1.94, 0);
    blob(g, S({ color: 0x9a9a46, roughness: 0.5 }), 0, -1.10, 0, 0.30, 0.22, 0.30);
    // 花萼（5 枚绿色萼片，位于花瓣外侧基部，向下反折）
    for (let k = 0; k < 5; k++) {
      const a = (66 + k * 72) * Math.PI / 180;
      const grp = new THREE.Group(); grp.rotation.y = -a; g.add(grp);
      const s = add(grp, new THREE.SphereGeometry(1, 20, 12), S({ color: 0x6c8f43, roughness: 0.55 }), 0.44, -1.02, 0);
      s.scale.set(0.38, 0.05, 0.14); s.rotation.z = -0.4;
    }
    // 花瓣（5 枚，粉红色，卵圆形，单层；形成开口向上的碗状花冠）
    for (let k = 0; k < 5; k++) {
      const a = (30 + k * 72) * Math.PI / 180;
      const grp = new THREE.Group(); grp.rotation.y = -a; g.add(grp);
      const mat = P({ color: k % 2 ? 0xf28fb2 : 0xf7a6c3, roughness: 0.45, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
      const p = add(grp, new THREE.SphereGeometry(1, 28, 18), mat, 0.74, -0.88, 0);
      p.scale.set(0.56, 0.055, 0.26); p.rotation.z = 0.40;
      // 花瓣基部颜色略深
      const ve = add(grp, new THREE.SphereGeometry(1, 16, 10), P({ color: 0xe37099, roughness: 0.5, transparent: true, opacity: 0.5 }), 0.46, -0.98, 0);
      ve.scale.set(0.20, 0.03, 0.10); ve.rotation.z = 0.40;
    }
    // 雄蕊（多数，围绕雌蕊）：花丝淡粉白色，花药橙黄色
    for (let i = 0; i < 20; i++) {
      const a = i * 2.39996 + 0.3;               // 黄金角分布，避免重叠
      const rad = 0.24 + 0.14 * ((i * 7) % 5) / 4;
      const bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
      const lean = 1.65 + 0.55 * ((i * 3) % 4) / 3;
      const tx = Math.cos(a) * rad * lean, tz = Math.sin(a) * rad * lean;
      const ty = 0.10 + 0.22 * ((i * 5) % 3) / 2;
      const mx = Math.cos(a) * rad * (0.7 + 0.3 * lean), mz = Math.sin(a) * rad * (0.7 + 0.3 * lean);
      taper(g, [[bx, -0.96, bz], [mx, -0.42 + ty * 0.3, mz], [tx, ty, tz]], 0.024, 0.015, P({ color: 0xfbecdf, roughness: 0.4 }), 12, 6);
      const an = add(g, new THREE.SphereGeometry(1, 14, 10), P({ color: 0xf2a23a, roughness: 0.4, emissive: 0x5a3200, emissiveIntensity: 0.25 }), tx, ty + 0.045, tz);
      an.scale.set(0.085, 0.055, 0.062); an.rotation.y = -a; an.rotation.z = 0.3;
    }
    // 雌蕊（中央 1 枚）：子房（切开，露出胚珠）→ 花柱 → 柱头
    const pistil = new THREE.Group(); g.add(pistil);
    // 子房外壁（切开前上方一个缺口，露出胚珠）
    const ovWall = add(pistil, new THREE.SphereGeometry(0.225, 28, 18, Math.PI * 0.92, Math.PI * 1.5, 0, Math.PI), P({ color: 0x7aa64a, roughness: 0.4, side: THREE.DoubleSide }), 0, -0.80, 0.02);
    ovWall.scale.set(0.95, 1.28, 0.95);
    // 子房壁切面边缘
    add(pistil, new THREE.TorusGeometry(0.215, 0.027, 8, 30), S({ color: 0x9cbf68, roughness: 0.45 }), 0, -0.80, 0.02, Math.PI / 2, 0, 0).scale.set(0.95, 0.95, 1.28);
    // 胚珠（浅黄绿色，着生在子房内壁胎座上，内有胚囊）
    blob(pistil, P({ color: 0xf0e7a8, roughness: 0.4 }), 0.01, -0.81, 0.17, 0.108, 0.15, 0.085, 20);
    [[0.0, -0.745, 0.252, 0x4a7fd9], [0.06, -0.83, 0.252, 0xd9534f], [-0.04, -0.80, 0.250, 0x4a7fd9], [0.01, -0.885, 0.250, 0xd9534f]].forEach(function (p) {
      add(pistil, new THREE.SphereGeometry(0.019, 8, 6), S({ color: p[3], roughness: 0.4 }), p[0], p[1], p[2]);
    });
    // 花柱（黄绿色细长）
    taper(pistil, [[0, -0.62, 0.02], [0.01, -0.25, 0.03], [0.02, 0.10, 0.03], [0.02, 0.28, 0.03]], 0.055, 0.040, S({ color: 0xd8dc7c, roughness: 0.4 }), 20, 10);
    // 柱头（略膨大，表面有橙色花粉粒）
    blob(pistil, S({ color: 0xe8d66a, roughness: 0.45 }), 0.02, 0.33, 0.03, 0.115, 0.075, 0.11, 22);
    [[0.06, 0.38, 0.08], [-0.04, 0.385, 0.09], [0.10, 0.34, 0.10], [0.0, 0.36, 0.12], [-0.08, 0.36, 0.06], [0.04, 0.40, 0.02]].forEach(function (p) {
      add(pistil, new THREE.SphereGeometry(0.024, 8, 6), S({ color: 0xf2a23a, roughness: 0.4 }), p[0], p[1], p[2]);
    });
    return [
      { loc: '花瓣', desc: '花冠的主要部分，颜色鲜艳，能吸引昆虫传粉，并保护花内部结构。桃花有 5 枚粉红色花瓣。', p: [0.62, -0.34, 0.62] },
      { loc: '花药', desc: '雄蕊顶端膨大的囊状结构，内含花粉；花药成熟后裂开，散放出花粉。', p: [0.42, 0.30, 0.32] },
      { loc: '花丝', desc: '雄蕊下部细长的部分，起支持和输导作用，顶端着生花药。', p: [0.24, -0.10, 0.42] },
      { loc: '柱头', desc: '雌蕊顶端略膨大的部分，能分泌黏液，接受并黏住花粉。', p: [0.15, 0.42, 0.16] },
      { loc: '花柱', desc: '雌蕊中部细长的部分，连接柱头和子房，花粉萌发后花粉管由此向下伸入子房。', p: [0.05, 0.02, 0.16] },
      { loc: '子房', desc: '雌蕊基部膨大的部分，内含胚珠；传粉受精后子房发育成果实。', p: [0.22, -0.95, 0.22] },
      { loc: '胚珠', desc: '着生在子房内，内含卵细胞；受精后胚珠发育成种子。图中子房切开可见。', p: [0.02, -0.78, 0.36] },
      { loc: '花萼', desc: '由萼片组成，位于花瓣外侧，绿色，在花蕾期包被和保护花各部分。', p: [0.56, -1.02, 0.24] },
      { loc: '花托', desc: '花梗顶端略膨大的部分，着生花萼、花瓣、雄蕊和雌蕊。', p: [0.26, -1.22, 0.20] },
      { loc: '花柄', desc: '连接花和茎的柄状结构，起支持、输导作用。', p: [0.06, -1.66, 0.15] }
    ];
  };

  /* ============================================================
     5. 消化系统 —— 七下·第四单元 第二章 人体的营养（图4-18，第82页）
     教材图：人体正面轮廓；口腔（牙、舌）→ 咽 → 食管 → 胃（观者右侧 J 形）→
     十二指肠（C 形环）→ 小肠（盘曲于中下部）→ 大肠（框形：盲肠、阑尾、升/横/降/乙状结肠、直肠）；
     肝（观者左侧大暗红褐色）、胆囊（绿色梨形）、胰（淡黄，头位于十二指肠弯内）、
     唾液腺（黄色分叶状）。共 16 个标注（含 胃腺、肠腺）。
     ============================================================ */
  BUILDERS['digestive'] = function (g) {
    // 人体半透明轮廓
    const bodyMat = P({ color: 0xf3d9c4, roughness: 0.7, transparent: true, opacity: 0.22, depthWrite: false });
    blob(g, bodyMat, 0, 0.02, -0.16, 0.86, 1.72, 0.35, 40).renderOrder = 0;
    blob(g, bodyMat, 0, 1.82, -0.1, 0.34, 0.38, 0.25, 28).renderOrder = 0; // 头轮廓
    // 口腔与咽
    add(g, new THREE.SphereGeometry(0.20, 20, 14), S({ color: 0x8f3c46, roughness: 0.5 }), 0, 1.72, 0.12).scale.set(1.25, 0.72, 0.8);
    add(g, new THREE.BoxGeometry(0.30, 0.055, 0.12), S({ color: 0xfbf6ea, roughness: 0.35 }), 0, 1.80, 0.22);
    add(g, new THREE.BoxGeometry(0.28, 0.05, 0.11), S({ color: 0xfbf6ea, roughness: 0.35 }), 0, 1.685, 0.21);
    blob(g, P({ color: 0xe8798a, roughness: 0.5 }), 0.02, 1.69, 0.15, 0.16, 0.07, 0.12);          // 舌
    taper(g, [[0, 1.58, 0.08], [0.01, 1.44, 0.04], [0.02, 1.26, 0.03]], 0.12, 0.09, S({ color: 0xd98b92, roughness: 0.55 }), 8, 12); // 咽
    // 唾液腺（黄色分叶状：腮腺 + 下颌下腺）
    function gland(x, y, z, s) {
      const grp = new THREE.Group(); grp.position.set(x, y, z); g.add(grp);
      [[0, 0, 0, 0.13], [0.10, -0.05, 0.02, 0.09], [-0.08, -0.07, 0.02, 0.085], [0.02, -0.13, 0.02, 0.075]].forEach(function (b) {
        blob(grp, P({ color: 0xf0c24a, roughness: 0.5 }), b[0] * s, b[1] * s, b[2], b[3] * s, b[3] * s * 0.92, b[3] * s * 0.72, 16);
      });
      grp.scale.set(s, s, s);
    }
    gland(-0.32, 1.70, 0.04, 0.95); gland(0.32, 1.70, 0.04, 0.95);   // 腮腺（两侧耳前下方）
    gland(-0.20, 1.56, 0.14, 0.72); gland(0.20, 1.56, 0.14, 0.72);   // 舌下/下颌下腺
    // 食管
    taper(g, [[0.02, 1.22, 0.04], [0.05, 0.95, 0.10], [0.12, 0.70, 0.14], [0.20, 0.53, 0.14]], 0.085, 0.075, S({ color: 0xd98f96, roughness: 0.55 }), 16, 10);
    // 胃（J 形，观者右侧）：胃底膨大在右上，胃体向下，幽门在左下
    const stom = new THREE.Group(); g.add(stom);
    const stMat = P({ color: 0xe39a8c, roughness: 0.45 });
    const sb = blob(stom, stMat, 0.42, 0.35, 0.12, 0.30, 0.37, 0.25, 32); sb.rotation.z = 0.35;
    taper(stom, [[0.34, 0.10, 0.13], [0.18, 0.03, 0.15], [0.08, 0.06, 0.16], [0.03, 0.12, 0.16]], 0.16, 0.085, stMat, 16, 14);
    // 胃腺（胃壁上的小凹点）
    [[0.40, 0.46, 0.345], [0.46, 0.36, 0.35], [0.37, 0.30, 0.355], [0.50, 0.27, 0.33], [0.42, 0.21, 0.35]].forEach(function (p) {
      add(stom, new THREE.SphereGeometry(0.028, 8, 6), S({ color: 0xb35a4e, roughness: 0.5 }), p[0], p[1], p[2]);
    });
    // 十二指肠（C 形环，包绕胰头）
    taper(g, [[0.05, 0.05, 0.16], [0.14, -0.02, 0.17], [0.26, -0.06, 0.17], [0.33, -0.16, 0.16], [0.27, -0.27, 0.15], [0.10, -0.29, 0.14], [-0.02, -0.24, 0.13]], 0.075, 0.07, S({ color: 0xe7a59a, roughness: 0.5 }), 26, 10);
    // 肝（观者左侧，大暗红褐色，左叶跨中线）
    const livMat = S({ color: 0x8a4038, roughness: 0.5 });
    const liv = blob(g, livMat, -0.42, 0.62, 0.13, 0.56, 0.30, 0.28, 32); liv.rotation.z = -0.18;
    blob(g, livMat, -0.82, 0.46, 0.06, 0.24, 0.42, 0.22, 24);
    blob(g, P({ color: 0x9c4a40, roughness: 0.5 }), 0.03, 0.60, 0.14, 0.22, 0.20, 0.22, 24);
    taper(g, [[-0.44, 0.62, 0.33], [-0.44, 0.40, 0.34], [-0.55, 0.26, 0.2]], 0.045, 0.04, P({ color: 0x9e3d3d, roughness: 0.5 }), 8, 8); // 肝圆韧带/胆囊管示意
    // 胆囊（绿色梨形，位于肝下）
    const gb = blob(g, P({ color: 0x4f9a56, roughness: 0.4 }), -0.30, 0.36, 0.30, 0.11, 0.17, 0.10, 20); gb.rotation.z = 0.5;
    taper(g, [[-0.28, 0.26, 0.29], [-0.20, 0.18, 0.26], [-0.12, 0.10, 0.22]], 0.032, 0.026, S({ color: 0x3f8a4a, roughness: 0.45 }), 8, 8);
    // 胰（淡黄，头在十二指肠 C 弯内，体尾伸向观者右侧）
    const panMat = P({ color: 0xe8cf6a, roughness: 0.5 });
    blob(g, panMat, 0.16, -0.06, 0.14, 0.15, 0.16, 0.11, 20);
    taper(g, [[0.22, -0.03, 0.14], [0.46, 0.06, 0.13], [0.72, 0.16, 0.11], [0.84, 0.22, 0.09]], 0.105, 0.04, panMat, 20, 12);
    // 小肠（盘曲的空肠、回肠，位于中下部中央）
    const siMat = P({ color: 0xf0b3a6, roughness: 0.5 });
    const loops = [
      [[-0.14, -0.22, 0.20], [-0.32, -0.32, 0.22], [-0.34, -0.48, 0.23], [-0.12, -0.54, 0.24], [0.10, -0.46, 0.24], [0.18, -0.32, 0.23], [0.26, -0.24, 0.22]],
      [[0.08, -0.34, 0.26], [-0.12, -0.42, 0.27], [-0.24, -0.58, 0.27], [-0.06, -0.66, 0.28], [0.14, -0.58, 0.28], [0.22, -0.46, 0.27]],
      [[0.12, -0.48, 0.30], [-0.08, -0.56, 0.31], [-0.16, -0.72, 0.31], [0.04, -0.78, 0.32], [0.20, -0.70, 0.31], [0.26, -0.58, 0.30]],
      [[0.22, -0.62, 0.28], [0.06, -0.68, 0.29], [-0.10, -0.84, 0.28], [0.10, -0.92, 0.28], [0.26, -0.84, 0.27], [0.30, -0.72, 0.27]],
      [[0.26, -0.78, 0.24], [0.08, -0.84, 0.25], [-0.04, -0.94, 0.24], [0.14, -0.98, 0.24], [0.28, -0.92, 0.24]]
    ];
    loops.forEach(function (pts, i) { taper(g, pts, 0.075, 0.068, siMat, 30, 10); });
    // 小肠腺（肠壁小点）
    [[-0.28, -0.38, 0.265], [-0.20, -0.50, 0.285], [-0.08, -0.60, 0.33], [-0.02, -0.72, 0.355], [0.08, -0.80, 0.30], [0.16, -0.90, 0.27], [0.22, -0.64, 0.30], [-0.06, -0.90, 0.31]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.024, 8, 6), S({ color: 0xc06a5a, roughness: 0.5 }), p[0], p[1], p[2]);
    });
    // 大肠（框形，包绕小肠）：盲肠→升→横→降→乙状→直肠→肛门
    const liMat = P({ color: 0xdca08b, roughness: 0.55 });
    // 盲肠
    blob(g, liMat, -0.62, -0.92, 0.14, 0.19, 0.20, 0.16, 22);
    // 阑尾
    taper(g, [[-0.66, -1.05, 0.14], [-0.74, -1.16, 0.13], [-0.72, -1.26, 0.12], [-0.64, -1.32, 0.11]], 0.048, 0.036, P({ color: 0xd98e7a, roughness: 0.55 }), 14, 8);
    // 升结肠（观者左侧上行）
    taper(g, [[-0.62, -0.84, 0.13], [-0.64, -0.55, 0.12], [-0.66, -0.20, 0.12], [-0.65, 0.10, 0.12], [-0.55, 0.24, 0.12]], 0.12, 0.115, liMat, 22, 12);
    // 横结肠（横跨上腹，位于胃与肝的后方下缘）
    taper(g, [[-0.55, 0.24, 0.12], [-0.30, 0.16, 0.10], [0.0, 0.10, 0.09], [0.32, 0.08, 0.09], [0.56, 0.12, 0.10], [0.66, 0.24, 0.11]], 0.115, 0.11, liMat, 26, 12);
    // 降结肠（观者右侧下行）
    taper(g, [[0.66, 0.24, 0.11], [0.68, -0.08, 0.12], [0.68, -0.42, 0.13], [0.66, -0.72, 0.14], [0.56, -0.96, 0.15]], 0.115, 0.105, liMat, 22, 12);
    // 乙状结肠（弯曲入盆腔）
    taper(g, [[0.56, -0.96, 0.15], [0.40, -1.12, 0.14], [0.20, -1.16, 0.13], [0.06, -1.14, 0.12], [0.0, -1.22, 0.11]], 0.095, 0.08, liMat, 18, 12);
    // 直肠 + 肛门
    taper(g, [[0.0, -1.22, 0.11], [0.0, -1.42, 0.09], [0.0, -1.58, 0.08]], 0.08, 0.07, P({ color: 0xc9867a, roughness: 0.55 }), 10, 10);
    add(g, new THREE.TorusGeometry(0.065, 0.028, 8, 18), S({ color: 0xa85f56, roughness: 0.55 }), 0, -1.62, 0.08, Math.PI / 2, 0, 0);
    // 结肠带（浅色纵纹）
    taper(g, [[-0.60, -0.82, 0.25], [-0.62, -0.52, 0.245], [-0.64, -0.18, 0.245], [-0.62, 0.10, 0.24], [-0.5, 0.22, 0.24]], 0.018, 0.018, S({ color: 0xf2cdb8, roughness: 0.5 }), 14, 6);
    taper(g, [[-0.51, 0.26, 0.21], [-0.26, 0.18, 0.20], [0.0, 0.12, 0.19], [0.30, 0.10, 0.19], [0.52, 0.14, 0.20], [0.63, 0.25, 0.21]], 0.018, 0.018, S({ color: 0xf2cdb8, roughness: 0.5 }), 18, 6);
    taper(g, [[0.645, 0.22, 0.22], [0.665, -0.08, 0.225], [0.665, -0.42, 0.23], [0.645, -0.72, 0.24]], 0.018, 0.018, S({ color: 0xf2cdb8, roughness: 0.5 }), 16, 6);
    return [
      { loc: '口腔', desc: '消化道的起始部位，内有牙齿、舌和唾液腺的开口；牙齿咀嚼食物，舌搅拌，唾液含唾液淀粉酶，能把淀粉初步分解为麦芽糖。', p: [0, 1.74, 0.34] },
      { loc: '咽', desc: '食物和空气的共同通道，位于口腔后方；食物经咽进入食管。', p: [0.02, 1.40, 0.14] },
      { loc: '食管', desc: '连接咽和胃的细长管道，能蠕动，把食团向下推送入胃。', p: [0.10, 0.86, 0.22] },
      { loc: '唾液腺', desc: '位于口周的分叶状腺体（腮腺、下颌下腺、舌下腺），分泌唾液，含唾液淀粉酶。', p: [-0.38, 1.82, 0.12] },
      { loc: '胃', desc: '位于腹腔左上部（观者右侧），呈 J 形囊状，上接食管、下通十二指肠；能暂时储存食物，蠕动搅拌，分泌胃液。', p: [0.62, 0.56, 0.28] },
      { loc: '胃腺', desc: '胃壁黏膜内的腺体，分泌胃液；胃液含盐酸和胃蛋白酶，能初步消化蛋白质。', p: [0.42, 0.30, 0.37] },
      { loc: '肝', desc: '人体最大的消化腺，位于腹腔右上部（观者左侧）；分泌胆汁，胆汁不含消化酶，但能乳化脂肪。', p: [-0.72, 0.82, 0.26] },
      { loc: '胆囊', desc: '位于肝下方的绿色梨形囊，储存和浓缩胆汁，进食后胆汁经胆管流入十二指肠。', p: [-0.30, 0.40, 0.42] },
      { loc: '胰', desc: '位于胃后下方的狭长腺体，头部嵌在十二指肠弯内；分泌胰液，含消化糖类、蛋白质和脂肪的多种消化酶。', p: [0.66, 0.22, 0.18] },
      { loc: '十二指肠', desc: '小肠的起始段，呈 C 形弯曲，接收来自胃的食糜以及胆汁和胰液，是消化的主要场所之一。', p: [0.34, -0.20, 0.26] },
      { loc: '小肠', desc: '消化道中最长的一段，内表面有皱襞和小肠绒毛；是消化和吸收营养物质的主要场所。', p: [-0.36, -0.58, 0.30] },
      { loc: '肠腺', desc: '小肠壁黏膜内的腺体，分泌肠液，含多种消化酶，能进一步消化糖类、蛋白质和脂肪。', p: [-0.08, -0.62, 0.36] },
      { loc: '大肠', desc: '管径较粗、呈框形包绕小肠；能吸收部分水和无机盐，形成粪便。', p: [0.80, -0.40, 0.24] },
      { loc: '盲肠', desc: '大肠的起始部，位于右下腹（观者左下），上接升结肠、下连阑尾。', p: [-0.80, -0.94, 0.22] },
      { loc: '阑尾', desc: '附着于盲肠的细小蚯蚓状盲管，位于右下腹。', p: [-0.80, -1.32, 0.16] },
      { loc: '肛门', desc: '消化道的末端开口，粪便由此排出体外。', p: [0.12, -1.64, 0.12] }
    ];
  };

  /* ============================================================
     6. 血液循环 —— 七下·第四章 人体内物质的运输（人体血液循环示意图，第119页）
     教材图：肺在上部（两叶 + 毛细血管网）；四腔心脏居中（观者左蓝色：右心房/右心室；
     观者右红色：左心房/左心室）；身体上部毛细血管床在顶端；主动脉红色弓在观者右侧下行；
     肺动脉蓝色从右心室至肺；肺静脉红色由肺回左心房；上、下腔静脉蓝色沿观者左侧上行回右心房；
     腹腔内器官毛细血管（中部 3 个器官网状）；身体下部毛细血管在底端；红蓝渐变表示动脉血/静脉血。
     共 13 个标注。
     ============================================================ */
  BUILDERS['circulation'] = function (g) {
    const red = P({ color: 0xd9473f, roughness: 0.4 });
    const blue = P({ color: 0x3d6fd3, roughness: 0.4 });
    const redD = S({ color: 0xb8342e, roughness: 0.45 });
    const blueD = S({ color: 0x2c5bb5, roughness: 0.45 });
    const mixed = P({ color: 0x9a4fa0, roughness: 0.4 });
    // 毛细血管网（左蓝右红）
    function capNet(cx, cy, z, w, h, blueLeft) {
      const grp = new THREE.Group(); grp.position.set(cx, cy, z); g.add(grp);
      const matL = blueLeft ? blue : red, matR = blueLeft ? red : blue;
      // 轮廓
      add(grp, new THREE.TorusGeometry(1, 0.035, 8, 40), matL, -w * 0.26, 0, 0).scale.set(w * 0.27, h, 0.9);
      add(grp, new THREE.TorusGeometry(1, 0.035, 8, 40), matR, w * 0.26, 0, 0).scale.set(w * 0.27, h, 0.9);
      // 网状支
      for (let i = -3; i <= 3; i++) {
        const x = i * w / 7;
        taper(grp, [[x, -h, 0], [x + w * 0.04, -h * 0.4, 0.01], [x - w * 0.03, h * 0.35, -0.01], [x, h, 0]], 0.025, 0.024, i < 0 ? matL : matR, 12, 6);
      }
      for (let j = -2; j <= 2; j++) {
        const y = j * h / 2.4;
        taper(grp, [[-w, y, 0.005], [-w * 0.35, y + h * 0.08, 0], [w * 0.35, y - h * 0.07, 0], [w, y, 0.005]], 0.022, 0.022, j < 0 ? matL : matR, 12, 6);
      }
      return grp;
    }
    // 肺（两叶，淡粉白，顶部圆，位于心脏上方两侧）
    function lung(x, flip) {
      const grp = new THREE.Group(); grp.position.set(x, 0.86, -0.22); g.add(grp);
      const lm = P({ color: 0xf2c9cc, roughness: 0.5, transparent: true, opacity: 0.88 });
      const l = blob(grp, lm, 0, 0, 0, 0.34, 0.50, 0.22, 28); l.rotation.z = flip * 0.18;
      blob(grp, lm, -flip * 0.12, -0.22, 0.0, 0.24, 0.30, 0.20, 22);
      // 肺内支气管树示意（淡蓝）
      taper(grp, [[-flip * 0.30, 0.28, 0.08], [-flip * 0.12, 0.10, 0.12], [0, -0.08, 0.13], [0.08, -0.24, 0.12]], 0.055, 0.035, S({ color: 0x8aa6c9, roughness: 0.5 }), 10, 8);
      taper(grp, [[-flip * 0.12, 0.10, 0.12], [0.10, 0.10, 0.12], [0.22, 0.02, 0.10]], 0.036, 0.022, S({ color: 0x8aa6c9, roughness: 0.5 }), 8, 6);
      // 肺毛细血管网（包裹在肺叶表面偏外）
      capNet(flip * 0.16 + (x < 0 ? 0.10 : -0.10), 0.86, 0.06, 0.30, 0.40, x < 0 ? true : true).rotation.y = flip * 0.3;
    }
    lung(-0.72, -1); lung(0.72, 1);
    // 心脏（四腔，居中偏上 y≈0.05，x≈0.02）
    const heart = new THREE.Group(); heart.position.set(0.02, 0.02, 0.20); g.add(heart);
    // 心脏外形（淡红肌肉底，略带透明）
    blob(heart, P({ color: 0xcf6a6a, roughness: 0.5, transparent: true, opacity: 0.28 }), 0.04, -0.02, -0.02, 0.62, 0.56, 0.24, 32);
    // 右心房（观者左上，蓝）
    const ra = blob(heart, blue, -0.26, 0.16, 0.08, 0.30, 0.22, 0.18, 26);
    // 右心室（观者左下，蓝）
    const rv = blob(heart, blue, -0.24, -0.20, 0.08, 0.28, 0.28, 0.19, 26);
    // 左心房（观者右上，红）
    blob(heart, red, 0.30, 0.16, 0.08, 0.30, 0.22, 0.18, 26);
    // 左心室（观者右下，红，壁最厚）
    const lv = blob(heart, red, 0.26, -0.20, 0.08, 0.34, 0.34, 0.21, 28);
    // 心房/心室间隔示意
    add(heart, new THREE.BoxGeometry(0.045, 0.50, 0.26), S({ color: 0xe8cdb8, roughness: 0.5 }), 0.03, -0.04, 0.10);
    add(heart, new THREE.BoxGeometry(0.52, 0.04, 0.24), S({ color: 0xe8cdb8, roughness: 0.5 }), 0.03, 0.03, 0.10);
    // 血管：主动脉（红，从左心室发出，向右上弓起再沿观者右侧下行）
    taper(g, [[0.22, 0.16, 0.22], [0.30, 0.42, 0.18], [0.42, 0.56, 0.14], [0.58, 0.48, 0.12], [0.66, 0.22, 0.12], [0.68, -0.20, 0.12], [0.68, -0.62, 0.12], [0.68, -0.95, 0.12]], 0.085, 0.075, red, 26, 12);
    // 主动脉弓上分支 → 身体上部毛细血管（右侧供血）
    taper(g, [[0.50, 0.54, 0.12], [0.48, 0.80, 0.10], [0.38, 1.08, 0.08], [0.26, 1.30, 0.06]], 0.06, 0.052, red, 16, 10);
    taper(g, [[0.42, 0.56, 0.12], [0.22, 0.86, 0.08], [0.12, 1.14, 0.06], [0.06, 1.32, 0.06]], 0.052, 0.046, red, 16, 10);
    // 上腔静脉（蓝，观者左侧，从上部毛细血管回到右心房）
    taper(g, [[-0.30, 1.30, 0.06], [-0.38, 1.06, 0.08], [-0.52, 0.78, 0.10], [-0.60, 0.48, 0.12], [-0.50, 0.24, 0.14], [-0.38, 0.18, 0.16]], 0.07, 0.075, blue, 20, 12);
    // 身体上部毛细血管（顶端 y≈1.50，左蓝右红）
    capNet(0, 1.52, 0.06, 0.56, 0.20, true);
    // 下腔静脉（蓝，从身体下部沿观者左侧上行入右心房）
    taper(g, [[-0.68, -1.32, 0.06], [-0.68, -1.04, 0.10], [-0.68, -0.70, 0.12], [-0.66, -0.34, 0.14], [-0.58, -0.06, 0.16], [-0.48, 0.10, 0.17], [-0.42, 0.12, 0.18]], 0.075, 0.085, blue, 26, 12);
    // 肺动脉（蓝，从右心室发出，向上分左右入两肺）
    taper(g, [[-0.20, 0.02, 0.24], [-0.22, 0.38, 0.22], [-0.28, 0.62, 0.18], [-0.42, 0.76, 0.12], [-0.58, 0.82, 0.08]], 0.075, 0.055, blue, 22, 12);
    taper(g, [[-0.28, 0.62, 0.18], [-0.08, 0.74, 0.14], [0.16, 0.78, 0.12], [0.38, 0.80, 0.10]], 0.058, 0.05, blue, 18, 10);
    // 肺静脉（红，由两肺回到左心房）
    taper(g, [[0.56, 0.74, 0.10], [0.50, 0.62, 0.14], [0.46, 0.46, 0.17], [0.40, 0.30, 0.19], [0.34, 0.22, 0.21]], 0.052, 0.058, red, 18, 10);
    taper(g, [[0.02, 0.66, 0.14], [0.16, 0.52, 0.17], [0.26, 0.38, 0.19], [0.30, 0.26, 0.21]], 0.05, 0.055, red, 16, 10);
    // 到腹腔器官的动脉分支（红，从腹主动脉发出）
    taper(g, [[0.68, -0.48, 0.12], [0.56, -0.58, 0.13], [0.40, -0.68, 0.14], [0.20, -0.72, 0.14]], 0.048, 0.04, red, 14, 8);
    taper(g, [[0.66, -0.62, 0.12], [0.48, -0.76, 0.13], [0.24, -0.82, 0.13]], 0.042, 0.034, red, 12, 8);
    taper(g, [[0.68, -0.58, 0.12], [0.60, -0.74, 0.13], [0.42, -0.86, 0.13]], 0.04, 0.032, red, 12, 8);
    // 腹腔内器官毛细血管（中部 3 个器官，左蓝右红网状）
    [[-0.34, -0.64], [0.04, -0.62], [0.40, -0.68]].forEach(function (p) {
      capNet(p[0], p[1], 0.10, 0.20, 0.16, true);
      // 小器官轮廓（淡褐）
      blob(g, P({ color: 0xd8a27f, roughness: 0.55, transparent: true, opacity: 0.45 }), p[0], p[1], 0.02, 0.15, 0.12, 0.10, 18);
    });
    // 腹腔毛细血管 → 肝门静脉/下腔静脉（蓝，汇入下腔静脉）
    taper(g, [[-0.34, -0.72, 0.08], [-0.46, -0.58, 0.09], [-0.56, -0.40, 0.10], [-0.62, -0.26, 0.11]], 0.042, 0.05, blue, 12, 8);
    taper(g, [[0.04, -0.70, 0.08], [-0.22, -0.60, 0.09], [-0.50, -0.36, 0.10]], 0.04, 0.045, blue, 14, 8);
    taper(g, [[0.40, -0.74, 0.08], [0.10, -0.72, 0.09], [-0.30, -0.52, 0.10], [-0.58, -0.30, 0.11]], 0.04, 0.045, blue, 16, 8);
    // 腹主动脉 → 身体下部（观者右侧红色下行）
    taper(g, [[0.68, -0.88, 0.08], [0.66, -1.08, 0.08], [0.54, -1.26, 0.07], [0.34, -1.36, 0.06]], 0.075, 0.062, red, 16, 10);
    taper(g, [[0.68, -0.95, 0.08], [0.46, -1.16, 0.07], [0.20, -1.28, 0.06]], 0.06, 0.05, red, 16, 10);
    // 身体下部毛细血管（底端 y≈-1.58，左蓝右红）
    capNet(0, -1.56, 0.06, 0.60, 0.20, true);
    // 血流方向箭头（橙色/蓝色小锥体）
    function arrow(x, y, z, dir, col) {
      const m = add(g, new THREE.ConeGeometry(0.045, 0.13, 12), P({ color: col, roughness: 0.35, emissive: col, emissiveIntensity: 0.25 }), x, y, z);
      m.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2; return m;
    }
    arrow(0.68, -0.62, 0.22, -1, 0xf07a2a);   // 主动脉下行
    arrow(-0.68, -0.52, 0.22, 1, 0x2f6fe0);   // 下腔静脉上行
    arrow(0.46, 0.62, 0.20, 1, 0xf07a2a);     // 主动脉弓向头部
    arrow(-0.52, 0.66, 0.20, -1, 0x2f6fe0);   // 上腔静脉下行
    arrow(-0.48, 0.84, 0.16, 0, 0x2f6fe0);
    return [
      { loc: '身体上部的毛细血管', desc: '位于身体上部（头颈、上肢）组织中的毛细血管网；动脉血在此与组织细胞进行物质交换后变成静脉血，经上腔静脉流回右心房。', p: [0.42, 1.72, 0.12] },
      { loc: '肺部的毛细血管', desc: '包绕在肺泡外的毛细血管网；静脉血在此与肺泡进行气体交换，排出二氧化碳、获得氧气，变成动脉血后经肺静脉流回左心房。', p: [-0.86, 1.06, 0.12] },
      { loc: '主动脉', desc: '从左心室发出的最粗大动脉，管壁厚、弹性大；先向上弓起再下行，把动脉血送往全身各处（观者右侧红色血管）。', p: [0.82, 0.34, 0.14] },
      { loc: '肺静脉', desc: '把肺部毛细血管出来的动脉血送回左心房的血管（观者右上红色血管）。', p: [0.60, 0.70, 0.12] },
      { loc: '上腔静脉', desc: '汇集身体上部毛细血管的静脉血，沿观者左侧下行流入右心房（蓝色血管）。', p: [-0.68, 0.72, 0.14] },
      { loc: '肺动脉', desc: '从右心室发出，把静脉血送到肺部毛细血管的血管（蓝色，向上分支进入两肺）。', p: [-0.36, 0.48, 0.26] },
      { loc: '左心房', desc: '心脏右上部（观者右上，红色）的腔，接收来自肺静脉的动脉血。', p: [0.36, 0.26, 0.34] },
      { loc: '右心房', desc: '心脏左上部（观者左上，蓝色）的腔，接收来自上、下腔静脉的静脉血。', p: [-0.34, 0.26, 0.34] },
      { loc: '左心室', desc: '心脏右下部（观者右下，红色）的腔，壁最厚，收缩时把动脉血泵入主动脉。', p: [0.34, -0.24, 0.36] },
      { loc: '右心室', desc: '心脏左下部（观者左下，蓝色）的腔，收缩时把静脉血泵入肺动脉。', p: [-0.32, -0.26, 0.36] },
      { loc: '下腔静脉', desc: '汇集身体下部及腹腔内器官的静脉血，沿观者左侧上行流入右心房（蓝色血管）。', p: [-0.78, -0.96, 0.14] },
      { loc: '腹腔内器官的毛细血管', desc: '腹腔内器官（胃、肠、肝等）组织中的毛细血管网；动脉血在此完成物质交换后变为静脉血，汇入下腔静脉。', p: [0.04, -0.86, 0.20] },
      { loc: '身体下部的毛细血管', desc: '位于身体下部（躯干下部、下肢）组织中的毛细血管网；动脉血在此变为静脉血，经下腔静脉流回右心房。', p: [0.48, -1.78, 0.12] }
    ];
  };

  /* ============================================================
     7. 神经元（神经细胞）—— 八上·第六章 人体生命活动的调节（图4-10，第14页）
     教材图：两个相邻的神经元；标注 神经末梢、胞体、细胞核、突起；
     正文：短而分支多的突起是树突（接受信息），长而分支少的突起是轴突（传出信息），
     长突起外面套有一层鞘组成神经纤维，末端细小分支为神经末梢。共 6 个标注。
     ============================================================ */
  BUILDERS['neuron'] = function (g) {
    const somaMat = P({ color: 0xe9a04a, roughness: 0.42 });      // 胞体：橙黄/肉色
    const soma2Mat = P({ color: 0xeda14c, roughness: 0.42 });
    const dendMat = S({ color: 0xd98a36, roughness: 0.5 });
    const axonMat = P({ color: 0xf0b866, roughness: 0.45 });
    const myelinMat = P({ color: 0xf7efd9, roughness: 0.4, transparent: true, opacity: 0.86 }); // 髓鞘：浅米白
    const nuclMat = P({ color: 0x8a5bd0, roughness: 0.3 });
    const nucleoMat = S({ color: 0x4a2a88, roughness: 0.4 });
    const bulbMat = P({ color: 0xd9782e, roughness: 0.45 });       // 神经末梢膨大
    const termMat = S({ color: 0xc47a3a, roughness: 0.5 });
    // 树突：从胞体表面发出的短而多分支的突起
    function dendrite(cx, cy, dir, len, r0) {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6, a = dir + Math.sin(t * 2.2 + dir * 3) * 0.28;
        pts.push([cx + Math.cos(a) * len * t, cy + Math.sin(a) * len * t, Math.sin(t * 3 + dir) * 0.10]);
      }
      taper(g, pts, r0, r0 * 0.38, dendMat, 18, 8);
      // 端部分叉
      const end = pts[pts.length - 1], a2 = dir + Math.sin(2.2 + dir * 3) * 0.28;
      [[0.42, 0.55], [-0.42, -0.55]].forEach(function (b) {
        const d = a2 + b[0];
        taper(g, [end, [end[0] + Math.cos(d) * len * 0.28, end[1] + Math.sin(d) * len * 0.28, end[2] + b[1] * 0.08], [end[0] + Math.cos(d + b[0] * 0.5) * len * 0.46, end[1] + Math.sin(d + b[0] * 0.5) * len * 0.46, end[2]]], r0 * 0.36, r0 * 0.14, dendMat, 10, 7);
      });
      // 中段小分支
      const mid = pts[3], dm = dir + 0.9 * Math.sign(Math.cos(dir) || 1);
      taper(g, [mid, [mid[0] + Math.cos(dm) * len * 0.20, mid[1] + Math.sin(dm) * len * 0.20, mid[2] + 0.06], [mid[0] + Math.cos(dm - 0.4) * len * 0.34, mid[1] + Math.sin(dm - 0.4) * len * 0.34, mid[2]]], r0 * 0.3, r0 * 0.12, dendMat, 8, 6);
    }
    // 主神经元（左侧，胞体大）
    const s1x = -1.02, s1y = 0.28;
    blob(g, somaMat, s1x, s1y, 0, 0.40, 0.38, 0.34, 32);
    // 树突（从胞体四周放射）
    [2.30, 1.72, 1.15, 0.62, -0.25, -0.86, -1.52, -2.15, 2.95].forEach(function (a, i) {
      dendrite(s1x, s1y, a, 0.62 + (i % 3) * 0.10, 0.095);
    });
    // 细胞核（切开，露出核仁）
    cutNucleus(g, s1x, s1y, 0.08, 0.22, 0.2);
    // 轴突（长突起，从胞体右侧发出，水平向右）
    const axPts = [[s1x + 0.32, s1y - 0.02, 0.02], [-0.50, s1y - 0.06, 0.03], [-0.10, s1y - 0.06, 0.04], [0.28, s1y - 0.02, 0.04], [0.42, s1y + 0.04, 0.04]];
    taper(g, axPts, 0.062, 0.052, axonMat, 30, 10);
    // 髓鞘（分节包裹轴突的浅色鞘，节间为郎飞结）
    const segs = [[-0.50, -0.02, 0.18], [-0.15, -0.05, 0.19], [0.20, -0.02, 0.17]];
    segs.forEach(function (s) {
      const m = add(g, new THREE.CapsuleGeometry(0.105, s[2], 8, 18), myelinMat, s[0] + 0.02, s1y + s[1], 0.04);
      m.rotation.z = Math.PI / 2;
    });
    // 轴突终末：分枝成多个细小分支，末端膨大形成神经末梢（突触小体），与第二个神经元胞体接触
    const axEnd = [0.42, s1y + 0.04, 0.04];
    const s2x = 0.84, s2y = 0.20;
    [[0.10, 0.20], [0.18, 0.04], [0.14, -0.14], [0.26, -0.26]].forEach(function (t, i) {
      const tx = s2x - 0.34 + t[0] * 0.3, ty = s2y + t[1];
      const pts = [axEnd, [axEnd[0] + 0.14, axEnd[1] + t[1] * 0.25, 0.06], [tx - 0.08, ty, 0.07], [tx, ty, 0.07]];
      taper(g, pts, 0.030, 0.018, termMat, 12, 6);
      blob(g, bulbMat, tx, ty, 0.07, 0.050, 0.050, 0.042, 14);
    });
    // 第二神经元（右侧，胞体较小，树突接收第一个神经元的神经末梢）
    blob(g, soma2Mat, s2x, s2y, 0, 0.30, 0.29, 0.26, 28);
    [2.45, 1.9, 1.35, 0.95, 0.25, -0.45, -1.1, -1.75, -2.35, 2.95].forEach(function (a, i) {
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5, ang = a + Math.sin(t * 2 + a) * 0.22;
        pts.push([s2x + Math.cos(ang) * (0.30 + 0.34 * t), s2y + Math.sin(ang) * (0.30 + 0.34 * t), Math.sin(t * 3 + i) * 0.08]);
      }
      taper(g, pts, 0.070, 0.026, dendMat, 14, 7);
    });
    cutNucleus(g, s2x, s2y, 0.06, 0.16, -0.15);
    // 第二个神经元的短轴突向右延伸出画面（示意继续传导）
    taper(g, [[s2x + 0.26, s2y - 0.02, 0.02], [1.42, s2y - 0.04, 0.03], [1.72, s2y - 0.02, 0.03]], 0.05, 0.035, axonMat, 16, 9);
    add(g, new THREE.CapsuleGeometry(0.082, 0.20, 6, 14), myelinMat, 1.42, s2y - 0.04, 0.03).rotation.z = Math.PI / 2;
    [[1.80, 0.14], [1.84, -0.10], [1.78, -0.24]].forEach(function (p) {
      taper(g, [[1.70, s2y - 0.02, 0.03], [1.76, p[1] * 0.5 + 0.04, 0.04], [p[0], p[1], 0.05]], 0.026, 0.014, termMat, 8, 6);
      blob(g, bulbMat, p[0], p[1], 0.05, 0.042, 0.042, 0.036, 12);
    });
    return [
      { loc: '细胞核', desc: '位于胞体中央，内含遗传物质，是神经元代谢和营养的中心。', p: [s1x + 0.05, s1y + 0.30, 0.18] },
      { loc: '胞体', desc: '神经元的细胞体，内含细胞核，是神经元的代谢和营养中心；树突和轴突都由胞体发出。', p: [s1x - 0.42, s1y - 0.18, 0.20] },
      { loc: '树突', desc: '从胞体发出的短而分支多的突起，能接受刺激并将兴奋传向胞体。', p: [s1x - 0.72, s1y + 0.72, 0.10] },
      { loc: '轴突', desc: '从胞体发出的长而分支少的突起，能把兴奋从胞体传出；其外面套有一层髓鞘时组成神经纤维。', p: [-0.12, s1y + 0.22, 0.18] },
      { loc: '髓鞘', desc: '套在长轴突外面的一层鞘，具有绝缘和保护作用，使兴奋传导更快；轴突与髓鞘共同组成神经纤维。', p: [-0.62, s1y - 0.28, 0.20] },
      { loc: '神经末梢', desc: '轴突末端细小分支的膨大末端，分布在全身各处；兴奋传到神经末梢后，通过突触传给下一个神经元。', p: [s2x - 0.36, s2y + 0.26, 0.16] }
    ];
  };

  /* ============================================================
     8. 细菌（大肠杆菌）—— 七上·第二单元 第三章 微生物（图，第108页）
     教材图：黄色/橙色杆状菌；由外到内：荚膜（黄，厚而透明）、细胞壁（绿线）、细胞膜（蓝线）；
     中央浅黄色细胞质内含红色盘曲的 DNA（无成形细胞核）；周身伸出许多金黄色短菌毛；
     一端有一根长而弯曲的金黄色鞭毛。共 7 个标注。
     ============================================================ */
  BUILDERS['bacterium'] = function (g) {
    // 菌体沿 x 轴横放，半径 0.44，圆柱长 1.18，两端半球
    const cx = 0, cy = 0.06, R = 0.44, L = 1.18;
    const ang = Math.PI / 2; // CapsuleGeometry 沿 y，旋转 z=90° 沿 x
    // 荚膜（厚的外层，半透明黄）
    const cap = add(g, new THREE.CapsuleGeometry(R + 0.14, L + 0.10, 12, 36), P({ color: 0xf2cf52, roughness: 0.22, transparent: true, opacity: 0.34, depthWrite: false }), cx, cy, 0);
    cap.rotation.z = ang; cap.renderOrder = 4;
    // 细胞壁（绿色，透明外壳）
    const wall = add(g, new THREE.CapsuleGeometry(R + 0.055, L + 0.02, 10, 32), P({ color: 0x7fbf4a, roughness: 0.35, transparent: true, opacity: 0.55 }), cx, cy, 0);
    wall.rotation.z = ang; wall.renderOrder = 3;
    // 细胞膜（蓝色紧邻内侧的薄层）
    const mem = add(g, new THREE.CapsuleGeometry(R, L, 10, 30), P({ color: 0x3f8fd9, roughness: 0.35, transparent: true, opacity: 0.50 }), cx, cy, 0);
    mem.rotation.z = ang; mem.renderOrder = 2;
    // 细胞质（浅黄橙色，半透明，露出内部 DNA）
    const cyt = add(g, new THREE.CapsuleGeometry(R - 0.09, L - 0.06, 10, 28), P({ color: 0xf6d98a, roughness: 0.42, transparent: true, opacity: 0.62 }), cx, cy, 0);
    cyt.rotation.z = ang;
    // 环状切面高光（让层次分明）
    add(g, new THREE.TorusGeometry(R + 0.055, 0.012, 6, 36), S({ color: 0x4c9a3a, roughness: 0.4 }), cx - L / 2 + 0.05, cy, 0, 0, Math.PI / 2, 0);
    add(g, new THREE.TorusGeometry(R + 0.055, 0.012, 6, 36), S({ color: 0x4c9a3a, roughness: 0.4 }), cx + L / 2 - 0.05, cy, 0, 0, Math.PI / 2, 0);
    // DNA：红色盘曲的丝状（拟核，无核膜）
    const dnaPts = [];
    for (let i = 0; i <= 90; i++) {
      const t = i / 90, x = -0.52 + t * 1.04;
      const ph = t * Math.PI * 10, env = Math.sin(t * Math.PI);
      dnaPts.push([x, cy + Math.sin(ph) * 0.20 * env + Math.sin(t * Math.PI * 3) * 0.10, Math.cos(ph * 1.1) * 0.22 * env]);
    }
    taper(g, dnaPts, 0.032, 0.030, P({ color: 0xd83a32, roughness: 0.35, emissive: 0x3a0806, emissiveIntensity: 0.3 }), 120, 6);
    // 另一条小环（质粒）
    const plPts = [];
    for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2; plPts.push([0.34 + Math.cos(a) * 0.11, cy - 0.20 + Math.sin(a) * 0.11, 0.18]); }
    taper(g, plPts, 0.016, 0.016, P({ color: 0xe0534a, roughness: 0.4 }), 28, 5);
    // 菌毛（周身金黄色短直毛）
    const piliMat = S({ color: 0xe8b63a, roughness: 0.45 });
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996, j = ((i * 7) % 9) / 9;
      const x = -L / 2 - 0.22 + j * (L + 0.44);
      const y0 = cy + Math.cos(a) * R, z0 = Math.sin(a) * R;
      const dir = new THREE.Vector3(x * 0.12, Math.cos(a), Math.sin(a)).normalize();
      const len = 0.17 + (i % 3) * 0.05;
      strut(g, [x, y0, z0], [x + dir.x * len, y0 + dir.y * len, z0 + dir.z * len], 0.017, piliMat, 5);
      add(g, new THREE.SphereGeometry(0.022, 6, 5), piliMat, x + dir.x * len, y0 + dir.y * len, z0 + dir.z * len);
    }
    // 鞭毛（一极生出的单根长波浪形金黄色鞭毛）
    const fx0 = L / 2 + R - 0.04;
    const flPts = [];
    for (let i = 0; i <= 56; i++) {
      const t = i / 56, x = fx0 + t * 1.18;
      flPts.push([x, cy + Math.sin(t * Math.PI * 4.2) * 0.22 * (0.25 + 0.75 * t), Math.cos(t * Math.PI * 4.2) * 0.20 * (0.25 + 0.75 * t) * 0.6]);
    }
    taper(g, flPts, 0.032, 0.014, P({ color: 0xe9b93c, roughness: 0.4, emissive: 0x4a3400, emissiveIntensity: 0.2 }), 80, 7);
    return [
      { loc: '荚膜', desc: '细菌细胞壁外面的一层黏液性物质，能保护细菌、抵抗吞噬，还与致病性有关（图中黄色厚外层）。', p: [0, cy + R + 0.30, 0.20] },
      { loc: '细胞壁', desc: '位于荚膜内侧、细胞膜外侧的坚韧结构，起保护和支持作用（图中绿色层）。', p: [-0.70, cy + R + 0.14, 0.10] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧的一层薄膜，控制物质进出（图中蓝色层）。', p: [0.78, cy + R + 0.12, 0.12] },
      { loc: '细胞质', desc: '细胞膜以内的胶状物质，含有 DNA 和核糖体等，是细菌代谢的主要场所（图中浅黄色区域）。', p: [-0.52, cy - R + 0.06, 0.22] },
      { loc: 'DNA', desc: '细菌的遗传物质，呈环状盘曲集中在细胞质中央（拟核区），没有核膜包被，不形成真正的细胞核（图中红色盘曲丝）。', p: [0.06, cy + 0.30, 0.26] },
      { loc: '菌毛', desc: '细菌表面许多短而细的丝状结构，能帮助细菌附着在物体表面或宿主细胞上（图中周身金黄色短毛）。', p: [-0.20, cy + R + 0.30, 0.02] },
      { loc: '鞭毛', desc: '细菌一端生出的细长波浪状丝状物，能摆动使细菌在液体中运动（图中右端金黄色长丝）。', p: [fx0 + 0.90, cy + 0.34, 0.10] }
    ];
  };

  /* ============================================================
     9. 病毒 —— 七上·第二单元 第三章 微生物（图2-40，第115页）
     教材图：三类病毒并列，标注共同的 蛋白质外壳 与 遗传物质：
     ①烟草花叶病毒：紫色螺旋圆柱状蛋白质（堆叠壳粒），顶端伸出红色 RNA；
     ②腺病毒：绿色二十面体衣壳，各顶点伸出黄色纤突（末端球状），剖开处露出红色遗传物质；
     ③大肠杆菌噬菌体：淡蓝色二十面体头部（内有红色 DNA）、橙色环纹尾鞘、蓝色基板、
     6 根淡蓝色折角尾丝。共 6 个标注（每种病毒各 2 项）。
     ============================================================ */
  BUILDERS['virus'] = function (g) {
    const protein = P({ color: 0x8e72c9, roughness: 0.42 });
    const rnaMat = P({ color: 0xd9423b, roughness: 0.4, emissive: 0x4a0c0a, emissiveIntensity: 0.3 });
    const green = P({ color: 0x4fa46a, roughness: 0.4, transparent: true, opacity: 0.82 });
    const yellow = P({ color: 0xf0c43c, roughness: 0.4 });
    const blueHead = P({ color: 0x7fb6e8, roughness: 0.32, transparent: true, opacity: 0.62 });
    const blueHeadRim = S({ color: 0x4a86c4, roughness: 0.4 });
    const orange = P({ color: 0xf08a3a, roughness: 0.45 });
    const bluePlate = P({ color: 0x4f8fd0, roughness: 0.45 });
    const tailMat = P({ color: 0x86b6e0, roughness: 0.45 });
    // ---------- ① 烟草花叶病毒（左侧，竖立的螺旋棒） ----------
    const tmx = new THREE.Group(); tmx.position.set(-1.32, 0.42, 0); g.add(tmx);
    for (let i = 0; i < 16; i++) {
      const r = 0.185 - i * 0.0012;
      add(tmx, new THREE.CylinderGeometry(r, r, 0.072, 26, 1), i % 2 ? P({ color: 0x9a80d4, roughness: 0.42 }) : P({ color: 0x7f63bd, roughness: 0.42 }), 0, -0.74 + i * 0.088, 0, 0, i * 0.25, 0);
      add(tmx, new THREE.TorusGeometry(r, 0.022, 8, 26), P({ color: 0x6a4fae, roughness: 0.45 }), 0, -0.74 + i * 0.088, 0, Math.PI / 2, 0, 0);
    }
    // 中空孔洞
    add(tmx, new THREE.CylinderGeometry(0.04, 0.04, 1.42, 12, 1, true), P({ color: 0x3a2866, roughness: 0.6, side: THREE.DoubleSide }), 0, 0, 0);
    // 顶端伸出的红色 RNA 螺旋
    const rnaPts = [];
    for (let i = 0; i <= 42; i++) { const t = i / 42, a = t * Math.PI * 5; rnaPts.push([Math.cos(a) * 0.11 * (1 - t * 0.25), 0.66 + t * 0.46, Math.sin(a) * 0.11 * (1 - t * 0.25)]); }
    taper(tmx, rnaPts, 0.036, 0.028, rnaMat, 60, 8);
    // ---------- ② 腺病毒（中上，二十面体 + 12 根纤突） ----------
    const aden = new THREE.Group(); aden.position.set(0.03, 0.92, 0); g.add(aden);
    const ico = add(aden, new THREE.IcosahedronGeometry(0.48, 0), green);
    // 内部遗传物质 DNA（红色盘绕）
    const dnaA = [];
    for (let i = 0; i <= 46; i++) { const t = i / 46, a = t * Math.PI * 9; dnaA.push([Math.sin(a) * 0.24 * (0.4 + 0.6 * Math.sin(t * Math.PI)), (t - 0.5) * 0.56, Math.cos(a) * 0.24 * (0.4 + 0.6 * Math.sin(t * Math.PI))]); }
    taper(aden, dnaA, 0.030, 0.028, rnaMat, 70, 6);
    // 20 个三角面棱线（浅绿）
    const icoV = [];
    for (let k = 0; k < 12; k++) {
      const v = new THREE.Vector3(0, 0, 1); // 由 Icosahedron 的顶点方向：用公式生成
    }
    const phi = (1 + Math.sqrt(5)) / 2;
    [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]].forEach(function (v, i) {
      const n = new THREE.Vector3(v[0], v[1], v[2]).normalize();
      const s = n.clone().multiplyScalar(0.48), e = n.clone().multiplyScalar(0.94);
      strut(aden, [s.x, s.y, s.z], [e.x, e.y, e.z], 0.032, yellow, 8);
      add(aden, new THREE.SphereGeometry(0.085, 14, 10), yellow, e.x, e.y, e.z);
    });
    // 棱（绿）用线状圆柱连接相邻顶点
    const verts = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]].map(function (v) { return new THREE.Vector3(v[0], v[1], v[2]).normalize().multiplyScalar(0.49); });
    const edges = [];
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) if (verts[i].distanceTo(verts[j]) < 1.05) edges.push([verts[i], verts[j]]);
    edges.forEach(function (e) { strut(aden, [e[0].x, e[0].y, e[0].z], [e[1].x, e[1].y, e[1].z], 0.024, S({ color: 0x2f7a4a, roughness: 0.45 }), 6); });
    // ---------- ③ 大肠杆菌噬菌体（右侧） ----------
    const ph = new THREE.Group(); ph.position.set(1.28, 0.80, 0); g.add(ph);
    // 头部（二十面体，淡蓝半透明，内见红色 DNA）
    const head = add(ph, new THREE.IcosahedronGeometry(0.44, 0), blueHead);
    head.scale.set(1.24, 1.06, 1.0);
    edges.forEach(function (e) { strut(ph, [e[0].x * 1.24, e[0].y * 1.06, e[0].z], [e[1].x * 1.24, e[1].y * 1.06, e[1].z], 0.022, blueHeadRim, 6); });
    const dnaP = [];
    for (let i = 0; i <= 52; i++) { const t = i / 52, a = t * Math.PI * 10; dnaP.push([Math.sin(a) * 0.24 * (0.35 + 0.65 * Math.sin(t * Math.PI)), Math.sin(a * 0.7 + 1.2) * 0.22 * (0.4 + 0.6 * Math.sin(t * Math.PI)), Math.cos(a) * 0.24 * (0.35 + 0.65 * Math.sin(t * Math.PI))]); }
    taper(ph, dnaP, 0.028, 0.026, rnaMat, 76, 6);
    // 颈圈
    add(ph, new THREE.CylinderGeometry(0.10, 0.13, 0.07, 20), P({ color: 0x9ac2e8, roughness: 0.4 }), 0, -0.50, 0);
    // 尾鞘（橙色，带环纹）
    for (let i = 0; i < 9; i++) {
      add(ph, new THREE.CylinderGeometry(0.105, 0.105, 0.058, 22), i % 2 ? P({ color: 0xf29548, roughness: 0.45 }) : P({ color: 0xe0762e, roughness: 0.45 }), 0, -0.57 - i * 0.072, 0);
      add(ph, new THREE.TorusGeometry(0.105, 0.014, 6, 22), orange, 0, -0.60 - i * 0.072, 0, Math.PI / 2, 0, 0);
    }
    add(ph, new THREE.CylinderGeometry(0.06, 0.06, 0.10, 14), P({ color: 0x86b6e0, roughness: 0.45 }), 0, -1.21, 0);
    // 基板（六边形蓝色板）
    add(ph, new THREE.CylinderGeometry(0.26, 0.30, 0.075, 6, 1), bluePlate, 0, -1.29, 0, 0, Math.PI / 6, 0);
    add(ph, new THREE.CylinderGeometry(0.075, 0.05, 0.16, 12, 1), bluePlate, 0, -1.40, 0);
    // 6 根折角尾丝
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + 0.26, ca = Math.cos(a), sa = Math.sin(a);
      const p0 = [ca * 0.28, -1.28, sa * 0.28];
      const p1 = [ca * 0.62, -1.44, sa * 0.62];
      const p2 = [ca * 0.70, -1.72, sa * 0.70];
      const p3 = [ca * 0.56, -1.96, sa * 0.56];
      taper(ph, [p0, p1], 0.036, 0.032, tailMat, 6, 7);
      taper(ph, [p1, p2], 0.032, 0.028, tailMat, 6, 7);
      taper(ph, [p2, p3], 0.028, 0.022, tailMat, 6, 7);
    }
    return [
      { loc: '烟草花叶病毒 · 蛋白质外壳', desc: '由蛋白质壳粒螺旋堆叠成的圆柱状外壳，保护内部的遗传物质。', p: [-1.32, 0.10, 0.24] },
      { loc: '烟草花叶病毒 · 遗传物质（RNA）', desc: '藏在蛋白质外壳内的 RNA，是烟草花叶病毒的遗传物质，能传递和表达遗传信息。', p: [-1.18, 1.62, 0.12] },
      { loc: '腺病毒 · 蛋白质外壳', desc: '由蛋白质亚单位构成的二十面体衣壳，各顶点伸出纤突，帮助病毒吸附宿主细胞。', p: [0.28, 1.52, 0.20] },
      { loc: '腺病毒 · 遗传物质（DNA）', desc: '位于二十面体衣壳内部的 DNA，是腺病毒的遗传物质，控制病毒的繁殖。', p: [0.04, 0.82, 0.26] },
      { loc: '大肠杆菌噬菌体 · 蛋白质外壳', desc: '包括二十面体头部外壳、尾鞘和尾丝等，由蛋白质构成，尾丝帮助噬菌体识别并吸附在大肠杆菌表面。', p: [1.86, 0.62, 0.12] },
      { loc: '大肠杆菌噬菌体 · 遗传物质（DNA）', desc: '噬菌体头部内的 DNA；侵染时 DNA 注入大肠杆菌，利用细菌体内的物质合成新的噬菌体。', p: [1.30, 1.22, 0.16] }
    ];
  };

  /* ============================================================
     10. DNA 双螺旋 —— 八下·第二章 生物的遗传与变异（第27页）
     教材图：扭转的双螺旋梯状结构，两条浅色骨架（脱氧核糖与磷酸交替连接）在外侧，
     横档为配对的碱基（A-T、G-C）；框选出其中一段标注“基因”。
     标注：DNA（双螺旋/骨架）、碱基对、基因（有效片段）。
     ============================================================ */
  BUILDERS['dna'] = function (g) {
    const turns = 2, R = 0.44, H = 1.62;
    const sugarMat = P({ color: 0xa9b6cc, roughness: 0.32 });
    const sugarMat2 = P({ color: 0x8f9fbb, roughness: 0.32 });
    const geneGold = P({ color: 0xf4b63a, roughness: 0.3, emissive: 0x6a4000, emissiveIntensity: 0.35 });
    function helixPts(phase, t0, t1, seg) {
      const pts = [];
      for (let i = 0; i <= seg; i++) { const t = t0 + (t1 - t0) * i / seg, a = -t * Math.PI * 2 * turns + phase; pts.push([Math.cos(a) * R, -H + t * 2 * H, Math.sin(a) * R]); }
      return pts;
    }
    // 两条磷酸-脱氧核糖骨架（管状带，盘旋）
    taper(g, helixPts(0, 0, 1, 90), 0.085, 0.085, sugarMat, 110, 8);
    taper(g, helixPts(Math.PI, 0, 1, 90), 0.085, 0.085, sugarMat2, 110, 8);
    // 基因片段：t ∈ [0.56, 0.78] 的骨架涂成金色
    const g0 = 0.56, g1 = 0.78;
    taper(g, helixPts(0, g0, g1, 26), 0.092, 0.092, geneGold, 30, 8);
    taper(g, helixPts(Math.PI, g0, g1, 26), 0.092, 0.092, geneGold, 30, 8);
    // 教学示意序列。所有碱基与氢键共用一个圆柱网格。
    const colors = { A: 0xe25c53, T: 0xf0c04a, G: 0x4f8fd9, C: 0x57b36a };
    const complement = { A: 'T', T: 'A', G: 'C', C: 'G' };
    const sequence = 'ATGCCTAGTCAGTACGATGCA';
    const bonds = Array.from(sequence, base => 'AT'.includes(base) ? 2 : 3);
    const count = bonds.reduce((n, b) => n + b + 2, 0);
    const rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), P({ roughness: 0.4 }), count);
    rods.castShadow = rods.receiveShadow = true;
    g.add(rods);
    const pose = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
    let index = 0;
    for (let k = 0; k < sequence.length; k++) {
      const t = (k + 0.5) / sequence.length, a = -t * Math.PI * 2 * turns;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      pose.quaternion.setFromUnitVectors(up, dir);
      function rod(start, end, dy, radius, color) {
        pose.position.copy(dir).multiplyScalar((start + end) / 2);
        pose.position.y = H * (2 * t - 1) + dy;
        pose.scale.set(radius, end - start, radius);
        pose.updateMatrix();
        rods.setMatrixAt(index, pose.matrix);
        rods.setColorAt(index++, new THREE.Color(color));
      }
      const base = sequence[k];
      rod(0.075, R, 0, 0.05, colors[base]);
      rod(-R, -0.075, 0, 0.05, colors[complement[base]]);
      for (let j = 0; j < bonds[k]; j++) {
        rod(-0.078, 0.078, (j - (bonds[k] - 1) / 2) * 0.033, 0.009, 0x87a5b8);
      }
    }
    for (const t of [g0, g1]) {
      add(g, new THREE.TorusGeometry(R + 0.17, 0.018, 8, 48), geneGold, 0, H * (2 * t - 1), 0, Math.PI / 2);
    }
    // 标注锚点
    return [
      { loc: 'DNA', desc: '脱氧核糖核酸，是主要的遗传物质；由两条长链盘旋成规则的双螺旋结构，外侧是交替连接的脱氧核糖和磷酸，内侧是配对的碱基。', p: [R, -H / 2, 0] },
      { loc: '碱基对', desc: '放大观察横档中央的细线。A（红）与 T（黄）之间有两条氢键，G（蓝）与 C（绿）之间有三条氢键。', p: [0, -2 * H / sequence.length, 0] },
      { loc: '基因', desc: 'DNA 上有遗传效应的片段（两道金环之间为示意片段，长度未按比例绘制），是控制生物性状的基本遗传单位。', p: [R + 0.17, H * (2 * g1 - 1), 0] }
    ];
  };

  /* ============================================================
     11. 草履虫 —— 七上·第一单元 第三章 从细胞到生物体（图1-22，第49页）
     教材图：拖鞋形（前端钝圆、后端稍尖），青蓝色胞体，外被表膜、周身金黄纤毛；
     左上侧口沟（漏斗状，带橙色排状纤毛）内通胞咽形成食物泡（绿色带点）；
     后端附近有胞肛；中央偏右紫色肾形大核，紧贴一粒小核；
     前后各一个星状伸缩泡（淡黄绿小球 + 5~6 条放射状收集管）。
     标注：前端/后端、表膜、纤毛、口沟、食物泡、胞肛、细胞质、大核、小核、伸缩泡、收集管。
     ============================================================ */
  BUILDERS['paramecium'] = function (g) {
    // 体形：拖鞋形（前端 -x 钝圆而宽，后端 +x 收窄稍尖），单壳参数曲面
    const LEN = 1.22, RY = 0.46, RZ = 0.335;
    function profile(t) { const a = Math.min(1, Math.abs(t)); return Math.sqrt(Math.max(0, 1 - Math.pow(a, 2.6))) * (1 - 0.20 * t); }
    function surf(t, ang, rs) { const pr = profile(t) * (rs == null ? 1 : rs); return [t * LEN, RY * pr * Math.cos(ang), RZ * pr * Math.sin(ang)]; }
    function bodyGeo(scale) {
      const nt = 60, na = 40, pos = [], idx = [], sc = scale || 1;
      for (let i = 0; i <= nt; i++) {
        const t = -1 + 2 * i / nt, pr = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6))) * (1 - 0.20 * t);
        for (let j = 0; j <= na; j++) { const a = j / na * Math.PI * 2; pos.push(t * LEN * sc, RY * pr * Math.cos(a) * sc, RZ * pr * Math.sin(a) * sc); }
      }
      for (let i = 0; i < nt; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + na + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
    }
    const body = add(g, bodyGeo(1), P({ color: 0x8ad4dc, roughness: 0.32, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0); body.renderOrder = 3;
    const pel = add(g, bodyGeo(1.035), P({ color: 0xa4e6c6, roughness: 0.28, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0); pel.renderOrder = 6;
    // 纤毛：周身金黄短毛（口沟区域留空）
    const cilMat = S({ color: 0xe8be3a, roughness: 0.42 });
    const TM0 = -0.56, TM1 = 0.44;
    function mouthAng(t) { return 1.08 - 0.32 * (t - TM0) / (TM1 - TM0); }
    const slices = []; for (let i = 0; i < 21; i++) slices.push(-0.94 + i * 0.094);
    slices.forEach(function (t, si) {
      const n = 20;
      for (let j = 0; j < n; j++) {
        const a = j / n * Math.PI * 2 + (si % 2) * 0.12;
        if (t > TM0 && t < TM1 && Math.abs(a - mouthAng(t)) < 0.30) continue;
        const b = surf(t, a, 1.012);
        const dir = new THREE.Vector3(0.02, Math.cos(a) * 0.85, Math.sin(a)).normalize();
        const len = 0.10 + (si % 3) * 0.018;
        strut(g, b, [b[0] + dir.x * len, b[1] + dir.y * len, b[2] + dir.z * len], 0.0105, cilMat, 5);
      }
    });
    // 口沟（左上侧斜向漏斗状凹沟，内有橙色排状纤毛），向胞内通胞咽
    const groovePts = [], lipA = [], lipB = [], oralCil = [];
    for (let i = 0; i <= 16; i++) {
      const t = TM0 + (TM1 - TM0) * i / 16, a = mouthAng(t);
      groovePts.push(surf(t, a, 0.945)); lipA.push(surf(t, a + 0.17, 0.985)); lipB.push(surf(t, a - 0.17, 0.985)); oralCil.push([t, a]);
    }
    taper(g, groovePts, 0.085, 0.050, P({ color: 0x2a7a8b, roughness: 0.45 }), 26, 10);
    taper(g, lipA, 0.030, 0.022, P({ color: 0x7fd0b0, roughness: 0.35 }), 22, 7);
    taper(g, lipB, 0.030, 0.022, P({ color: 0x7fd0b0, roughness: 0.35 }), 22, 7);
    const oralMat = P({ color: 0xf09332, roughness: 0.42 });
    oralCil.forEach(function (q) {
      const t = q[0], a = q[1];
      [-0.085, 0.085].forEach(function (da) {
        const b = surf(t, a + da, 0.995), o = surf(t, a + da, 1.16);
        strut(g, b, [o[0] + 0.02, o[1], o[2]], 0.0145, oralMat, 5);
      });
    });
    // 胞咽：口沟后端向内延伸
    const ph0 = surf(TM1 - 0.02, mouthAng(TM1 - 0.02), 0.90);
    taper(g, [ph0, [0.42, 0.02, 0.10], [0.30, -0.04, 0.05]], 0.060, 0.035, P({ color: 0x2f8d9b, roughness: 0.45 }), 18, 8);
    // 食物泡（绿色带点小球）
    const fvMat = P({ color: 0x7fb84a, roughness: 0.42 });
    [[0.34, -0.02, 0.17, 0.125], [0.55, -0.12, 0.11, 0.112], [0.68, -0.02, 0.05, 0.092], [0.12, -0.19, 0.13, 0.10], [-0.22, -0.13, 0.18, 0.092], [0.46, 0.08, -0.10, 0.095]].forEach(function (p) {
      blob(g, fvMat, p[0], p[1], p[2], p[3], p[3] * 0.94, p[3] * 0.9, 18);
      add(g, new THREE.SphereGeometry(p[3] * 0.32, 8, 6), S({ color: 0x4b8a2a, roughness: 0.5 }), p[0] + p[3] * 0.3, p[1] + p[3] * 0.2, p[2] + p[3] * 0.55);
      add(g, new THREE.SphereGeometry(p[3] * 0.24, 8, 6), S({ color: 0xa9d76c, roughness: 0.5 }), p[0] - p[3] * 0.3, p[1] - p[3] * 0.22, p[2] + p[3] * 0.62);
    });
    // 胞肛（后端附近的小孔）
    const ab = surf(0.86, 0.45, 1.005);
    add(g, new THREE.TorusGeometry(0.050, 0.017, 8, 18), P({ color: 0xc26b55, roughness: 0.5 }), ab[0], ab[1], ab[2] + 0.005, 1.05, 0.4, 0.5);
    // 大核（肾形紫色）+ 小核（紧贴小球）
    const macMat = P({ color: 0x9a6fd8, roughness: 0.32 });
    const mac = blob(g, macMat, 0.16, 0.03, 0.11, 0.25, 0.18, 0.16, 26); mac.rotation.z = 0.35;
    const mac2 = blob(g, macMat, 0.31, 0.11, 0.11, 0.145, 0.135, 0.125, 22); mac2.rotation.z = 0.35;
    blob(g, P({ color: 0x6a45b0, roughness: 0.3 }), 0.00, 0.17, 0.11, 0.070, 0.070, 0.066, 16);
    // 伸缩泡（前、后各一个，星状：淡黄绿球 + 6 条放射收集管）
    function vacuole(x, y, z, scale) {
      const grp = new THREE.Group(); grp.position.set(x, y, z); g.add(grp);
      blob(grp, P({ color: 0xfaf6b2, roughness: 0.25, transparent: true, opacity: 0.92 }), 0, 0, 0.03, 0.13 * scale, 0.125 * scale, 0.11 * scale, 20);
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 + 0.3, ca = Math.cos(a), sa = Math.sin(a);
        const pts = [[ca * 0.10 * scale, sa * 0.10 * scale, 0.03], [ca * 0.24 * scale, sa * 0.24 * scale, 0.04], [ca * 0.36 * scale, sa * 0.36 * scale, 0.04]];
        taper(grp, pts, 0.032 * scale, 0.016 * scale, P({ color: 0xf0ec98, roughness: 0.38 }), 8, 6);
        add(grp, new THREE.SphereGeometry(0.028 * scale, 8, 6), P({ color: 0xe8e69c, roughness: 0.35 }), ca * 0.37 * scale, sa * 0.37 * scale, 0.04);
      }
      return grp;
    }
    vacuole(-0.82, -0.04, 0.18, 1.02);
    vacuole(0.66, -0.02, 0.15, 0.84);
    // 细胞质颗粒
    for (let i = 0; i < 14; i++) {
      const q = surf(-0.7 + i * 0.11, 1.2 + (i * 1.7) % 3.0, 0.62);
      if (q[2] > 0.05) add(g, new THREE.SphereGeometry(0.022 + (i % 3) * 0.006, 8, 6), P({ color: 0x56a8b6, roughness: 0.5, transparent: true, opacity: 0.75 }), q[0], q[1], q[2]);
    }
    return [
      { loc: '前端', desc: '草履虫身体前端较钝圆而宽（图中左端），后端较尖。它靠纤毛摆动在水中旋转前进。', p: [-1.30, -0.02, 0.06] },
      { loc: '后端', desc: '草履虫身体后端收窄稍尖（图中右端），胞肛位于其后端附近。', p: [1.25, 0.02, 0.06] },
      { loc: '表膜', desc: '草履虫细胞最外层的膜，有保护和呼吸（气体交换）的功能。', p: [-0.45, 0.47, 0.15] },
      { loc: '纤毛', desc: '表膜上密布的细短毛状结构，靠其摆动使草履虫在水中旋转前进。', p: [-0.93, 0.34, 0.10] },
      { loc: '口沟', desc: '身体一侧（图中左上侧）的斜向漏斗状凹陷，内有橙色纤毛摆动，把水中的细菌和微小浮游植物送入口内。', p: [-0.04, 0.52, 0.22] },
      { loc: '食物泡', desc: '食物在胞咽末端形成的小泡，随细胞质流动，其中的食物被消化吸收。', p: [0.73, -0.22, 0.17] },
      { loc: '胞肛', desc: '位于身体后端附近的小孔，不能消化的食物残渣由此排出。', p: [1.12, 0.22, 0.12] },
      { loc: '细胞质', desc: '细胞膜以内、细胞核以外的部分，能流动，食物泡随其流动完成消化和营养运输。', p: [-0.36, -0.33, 0.23] },
      { loc: '大核', desc: '肾形的大细胞核，控制营养代谢和生长分裂。', p: [0.21, 0.33, 0.22] },
      { loc: '小核', desc: '紧贴大核的小球状核，与生殖（接合生殖）有关。', p: [-0.03, 0.28, 0.18] },
      { loc: '伸缩泡', desc: '前后各一个，淡黄绿色小球，收集细胞质中多余的水分和废物，借表膜小孔排出体外，维持细胞内外水分平衡。', p: [-0.84, 0.36, 0.20] },
      { loc: '收集管', desc: '围绕伸缩泡的 5~6 条放射状细管，收集多余水分和含氮废物，注入伸缩泡。', p: [-0.50, 0.22, 0.21] }
    ];
  };

  /* ============================================================
     12. 衣藻

  /* ============================================================
     12. 衣藻 —— 七上·第二单元 第一章 藻类、苔藓植物和蕨类植物（图1-21，第46页）
     教材图：单细胞绿色藻类，梨形/卵形；前端 2 条等长鞭毛；
     杯状叶绿体占据细胞大部和底部，基部有橙黄色淀粉核；
     前端侧面有红色眼点；中央紫色细胞核。共 7 个标注。
     ============================================================ */
  BUILDERS['chlamydomonas'] = function (g) {
    // 细胞壁（外层半透明黄绿）
    const wallMat = P({ color: 0xa8d46f, roughness: 0.3, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    const cell = blob(g, wallMat, 0, -0.05, 0, 0.60, 0.82, 0.56, 36); cell.renderOrder = 5;
    // 细胞膜（内层薄绿）
    const memMat = P({ color: 0x7fbf58, roughness: 0.35, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false });
    const mem = blob(g, memMat, 0, -0.05, 0, 0.55, 0.77, 0.51, 36); mem.renderOrder = 4;
    // 细胞质（浅黄绿透明）
    const cytMat = P({ color: 0xcfe9a0, roughness: 0.45, transparent: true, opacity: 0.45 });
    const cyt = blob(g, cytMat, 0, -0.05, 0, 0.50, 0.72, 0.46, 32); cyt.renderOrder = 2;
    // 杯状叶绿体：占据细胞下半部及侧壁的绿色杯（半球形切壳 + 两个向上延伸的侧片）
    const chMat = P({ color: 0x3f9a4a, roughness: 0.4, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    // 杯底：下半球（朝上开口）
    const cup = add(g, new THREE.SphereGeometry(0.48, 40, 24, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54), chMat, 0, -0.04, 0);
    cup.scale.set(1.02, 1.42, 0.95);
    // 杯壁：左右两片向上抱起的叶绿体侧片
    [-1, 1].forEach(function (s) {
      const pts = [];
      for (let i = 0; i <= 12; i++) { const t = i / 12, a = Math.PI * 0.55 + t * Math.PI * 0.55; pts.push([Math.cos(a) * 0.47 * s, -0.04 + Math.sin(a) * 0.62 + 0.06, 0]); }
      // 用扁椭球贴壁
      const flap = add(g, new THREE.SphereGeometry(1, 24, 16), chMat, s * 0.43, 0.02, 0);
      flap.scale.set(0.10, 0.56, 0.42); flap.rotation.z = -s * 0.18;
    });
    // 淀粉核（杯状叶绿体基部中央的橙黄色球，周围一圈淀粉粒）
    blob(g, S({ color: 0xf0b63c, roughness: 0.4 }), 0, -0.60, 0.06, 0.135, 0.12, 0.12, 20);
    add(g, new THREE.TorusGeometry(0.15, 0.032, 8, 22), S({ color: 0xd99a2a, roughness: 0.45 }), 0, -0.60, 0.06, Math.PI / 2, 0, 0);
    // 细胞核（中央偏上，紫色，切开）
    cutNucleus(g, 0.02, -0.04, 0.10, 0.17, 0.1);
    // 眼点（前端侧面的红色小球）
    blob(g, P({ color: 0xe8452e, roughness: 0.3, emissive: 0x5a0e06, emissiveIntensity: 0.35 }), 0.34, 0.30, 0.33, 0.095, 0.075, 0.05, 16);
    // 两条等长鞭毛（从前端顶端伸出，向外弯曲）
    [[-1, 0.2], [1, -0.1]].forEach(function (d) {
      const pts = [[d[0] * 0.08, 0.68, 0.02], [d[0] * 0.22, 1.02, 0.05], [d[0] * 0.38, 1.32, 0.08], [d[0] * 0.62, 1.58, 0.10], [d[0] * 0.86, 1.72, 0.08]];
      taper(g, pts, 0.030, 0.012, P({ color: 0x5a9a5a, roughness: 0.4 }), 22, 6);
    });
    return [
      { loc: '细胞壁', desc: '衣藻细胞最外层的壁，较薄，起保护和支持作用。', p: [-0.52, 0.24, 0.28] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧的一层薄膜，控制物质进出细胞。', p: [0.56, 0.02, 0.22] },
      { loc: '细胞质', desc: '细胞内的胶状物质，叶绿体、细胞核等分布其中。', p: [-0.30, 0.34, 0.34] },
      { loc: '叶绿体', desc: '杯状（占据细胞大部和基部），含叶绿素，是光合作用的场所。', p: [0.48, -0.30, 0.34] },
      { loc: '淀粉核', desc: '位于叶绿体基部，与淀粉的合成和贮藏有关（图中橙黄色球）。', p: [0.02, -0.78, 0.12] },
      { loc: '细胞核', desc: '位于细胞中央偏上，控制细胞的代谢和遗传（图中紫色结构）。', p: [0.20, 0.10, 0.30] },
      { loc: '眼点', desc: '位于细胞前端侧面的红色感光结构，能感知光线强弱，使衣藻趋向适宜光照。', p: [0.46, 0.36, 0.36] },
      { loc: '鞭毛', desc: '前端伸出的 2 条等长鞭毛，能摆动使衣藻在水中游动。', p: [-0.52, 1.50, 0.12] }
    ];
  };

  /* ============================================================
     13. 酵母菌 —— 七上·第二单元 第三章 微生物（第111页正文、图1-21）
     教材图：卵圆形单细胞真菌，橙黄色；细胞壁（外）、细胞膜（内）；细胞质；
     细胞核（紫色，位于一侧）；液泡（大而明显，淡黄）；线粒体（红褐色短棒）；
     细胞一端长出大小不一的突起——芽体（出芽生殖）。共 7 个标注。
     ============================================================ */
  BUILDERS['yeast'] = function (g) {
    // 细胞壁（外层厚壁，半透明橙黄）
    const wallMat = P({ color: 0xf0b95a, roughness: 0.38, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const wall = blob(g, wallMat, -0.18, -0.08, 0, 0.72, 0.84, 0.68, 36); wall.renderOrder = 6;
    // 细胞膜（薄层）
    const memMat = P({ color: 0xf7d98a, roughness: 0.35, transparent: true, opacity: 0.22, depthWrite: false });
    blob(g, memMat, -0.18, -0.08, 0, 0.66, 0.78, 0.62, 32).renderOrder = 5;
    // 细胞质（浅橙）
    const ycyto = blob(g, P({ color: 0xf5cf7a, roughness: 0.5, transparent: true, opacity: 0.30, depthWrite: false }), -0.18, -0.08, 0, 0.61, 0.73, 0.57, 30); ycyto.renderOrder = 3;
    // 液泡（大，淡黄白色，位于上方偏一侧）
    const vac = blob(g, P({ color: 0xfaf3c4, roughness: 0.18, transparent: true, opacity: 0.86 }), -0.12, 0.22, 0.06, 0.40, 0.42, 0.36, 28); vac.renderOrder = 4;
    // 细胞核（紫色圆球，位于下方）
    cutNucleus(g, -0.32, -0.38, 0.10, 0.25, 0.15);
    // 线粒体（红褐色短棒）
    mito(g, 0.30, -0.10, 0.24, 0.5, 0.4, 0.16, 0.075);
    mito(g, 0.36, 0.22, -0.06, -0.3, 0.8, 0.15, 0.07);
    mito(g, -0.56, 0.06, 0.20, 1.0, 0.2, 0.15, 0.065);
    mito(g, -0.04, -0.34, -0.34, 0.4, 0.9, 0.15, 0.065);
    // 小颗粒（贮藏物/核糖体）
    [[0.05, 0.06, 0.46, 0.045], [0.24, -0.36, 0.32, 0.045], [-0.50, -0.44, 0.26, 0.04], [-0.55, 0.34, 0.22, 0.04], [0.02, 0.38, -0.32, 0.04], [0.38, -0.26, -0.26, 0.04]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(p[3], 10, 8), P({ color: 0xf0c97c, roughness: 0.5 }), p[0], p[1], p[2]);
    });
    // 芽体（母细胞右上方出芽形成的大小不一的突起）：大芽体 + 小芽体
    const bud1 = blob(g, P({ color: 0xf3c56a, roughness: 0.4, transparent: true, opacity: 0.90 }), 0.74, 0.48, 0.06, 0.34, 0.36, 0.32, 26);
    blob(g, P({ color: 0xf7e0a4, roughness: 0.4, transparent: true, opacity: 0.55 }), 0.74, 0.48, 0.06, 0.37, 0.39, 0.35, 22).renderOrder = 4;
    cutNucleus(g, 0.78, 0.48, 0.14, 0.12, 0.2);
    const bud2 = blob(g, P({ color: 0xf3c56a, roughness: 0.4 }), 0.96, 0.72, 0.04, 0.16, 0.17, 0.15, 18);
    return [
      { loc: '细胞壁', desc: '酵母菌细胞最外层较厚的壁，起保护和支持作用（图中外层半透明橙黄色厚壁）。', p: [-0.84, 0.30, 0.26] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧的薄层，控制物质进出细胞。', p: [0.34, -0.42, 0.44] },
      { loc: '细胞质', desc: '细胞膜以内的胶状物质，内含液泡、线粒体、细胞核等。', p: [-0.10, -0.10, 0.64] },
      { loc: '细胞核', desc: '位于细胞内一侧的紫色球状结构，内含遗传物质，是遗传信息库。', p: [-0.34, -0.58, 0.30] },
      { loc: '液泡', desc: '大而明显的泡状结构（图中淡黄白色大泡），内含细胞液。', p: [-0.02, 0.56, 0.26] },
      { loc: '线粒体', desc: '细胞质中的红褐色短棒状结构，是进行呼吸作用的主要场所，为生命活动提供能量。', p: [0.46, 0.28, 0.18] },
      { loc: '芽体', desc: '酵母菌在环境适宜时，从母细胞一端长出的突起（图中右上方大小不一的芽体）；芽体长大后脱离母体成为新个体，这种生殖方式叫出芽生殖。', p: [0.92, 0.86, 0.18] }
    ];
  };

  /* ============================================================
     14. 水绵 —— 七上·第二单元 第一章 藻类、苔藓植物和蕨类植物（图2-1，第59页）
     教材图：细长绿色丝状多细胞藻类，由圆柱形细胞连接成丝；
     每个细胞内有螺旋带状叶绿体；细胞中央有细胞核；
     叶绿体上有淀粉粒；细胞壁外有胶质层。共 6 个标注。
     ============================================================ */
  BUILDERS['spirogyra'] = function (g) {
    // 细长丝状体：4 个长圆柱形细胞首尾相连（总长 4.08，直径约 0.63）
    const R = 0.28, n = 4, cellLen = 1.02, x0 = -n * cellLen / 2, total = n * cellLen;
    const wallMat = P({ color: 0xa8d47c, roughness: 0.3, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    const memMat = P({ color: 0x84c060, roughness: 0.3, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false });
    const cytoMat = P({ color: 0xd4eab4, roughness: 0.45, transparent: true, opacity: 0.12, depthWrite: false });
    const outer = add(g, new THREE.CylinderGeometry(R + 0.035, R + 0.035, total, 36, 1, false), wallMat, 0, 0, 0, 0, 0, Math.PI / 2); outer.renderOrder = 8;
    const inner = add(g, new THREE.CylinderGeometry(R + 0.005, R + 0.005, total - 0.02, 36, 1, false), memMat, 0, 0, 0, 0, 0, Math.PI / 2); inner.renderOrder = 7;
    const cyto = add(g, new THREE.CylinderGeometry(R - 0.03, R - 0.03, total - 0.04, 32, 1, false), cytoMat, 0, 0, 0, 0, 0, Math.PI / 2); cyto.renderOrder = 2;
    const sepMat = P({ color: 0x7fb45a, roughness: 0.45, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
    const colA = [0x4aad4a, 0x3fa246, 0x54b552, 0x46a84a];
    for (let c = 0; c < n; c++) {
      const xc = x0 + cellLen * (c + 0.5);
      if (c < n - 1) {
        const sx = x0 + cellLen * (c + 1);
        add(g, new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.022, 34, 1, false), sepMat, sx - 0.016, 0, 0, 0, 0, Math.PI / 2);
        add(g, new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.022, 34, 1, false), sepMat, sx + 0.016, 0, 0, 0, 0, Math.PI / 2);
      }
      // 螺旋带状叶绿体：贴壁盘绕约 1.55 圈的连续绿色带（窄径向厚度、宽沿轴/切向）
      const L = cellLen - 0.10, turns = 1.55, seg = 48;
      const ribbonMat = P({ color: colA[c], roughness: 0.36, emissive: 0x0a260c, emissiveIntensity: 0.25 });
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, a = t * Math.PI * 2 * turns, rad = R - 0.060;
        const m = add(g, new THREE.SphereGeometry(1, 10, 7), ribbonMat, xc - L / 2 + t * L, Math.cos(a) * rad, Math.sin(a) * rad);
        m.scale.set(0.095, 0.10, 0.028);
        m.rotation.x = a + Math.PI / 2;
      }
      // 淀粉粒：嵌在叶绿体带上的黄绿色小颗粒
      for (let k = 0; k < 10; k++) {
        const t = (k + 0.5) / 10, a = t * Math.PI * 2 * turns, rad = R - 0.032;
        blob(g, P({ color: 0xf0da6a, roughness: 0.35, emissive: 0x3a3000, emissiveIntensity: 0.2 }), xc - L / 2 + t * L, Math.cos(a) * rad, Math.sin(a) * rad, 0.030, 0.030, 0.026, 12);
      }
      // 细胞核（中央紫色小球）+ 细胞质丝（放射状连接核与细胞壁）
      cutNucleus(g, xc, 0.0, 0.0, 0.112, 0.2);
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 + 0.3;
        strut(g, [xc, Math.cos(a) * 0.08, Math.sin(a) * 0.08], [xc, Math.cos(a) * (R - 0.055), Math.sin(a) * (R - 0.055)], 0.008, P({ color: 0xcbe6a8, roughness: 0.5 }), 5);
      }
      strut(g, [xc - L / 2 + 0.03, 0.045, 0.03], [xc + L / 2 - 0.03, 0.045, 0.03], 0.006, P({ color: 0xcbe6a8, roughness: 0.5 }), 5);
    }
    // 端部隔膜
    add(g, new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.024, 34, 1), sepMat, x0 + 0.02, 0, 0, 0, 0, Math.PI / 2);
    add(g, new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.024, 34, 1), sepMat, -x0 - 0.02, 0, 0, 0, 0, Math.PI / 2);
    return [
      { loc: '细胞壁', desc: '水绵每个细胞最外层的壁，外有一层胶质使丝体滑腻；细胞呈长圆柱形，首尾相连成细长的丝。', p: [-2.02, 0.36, 0.06] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧的一层薄层，控制物质进出细胞。', p: [-1.30, 0.31, 0.10] },
      { loc: '细胞质', desc: '细胞内的胶状物质，叶绿体、细胞核、液泡等分布其中，并形成细胞质丝连接细胞核与周围。', p: [-0.86, 0.06, 0.20] },
      { loc: '细胞核', desc: '位于每个细胞中央的紫色球状结构，控制细胞的代谢和遗传。', p: [-0.51, 0.17, 0.07] },
      { loc: '叶绿体', desc: '呈绿色的螺旋带状，缠绕在细胞内的细胞质中，是进行光合作用的场所（水绵的重要特征）。', p: [0.06, 0.27, 0.07] },
      { loc: '淀粉粒', desc: '叶绿体上的一串黄绿色小颗粒，是光合作用制造的有机物（淀粉）贮藏处，也具鉴定意义。', p: [-0.92, 0.27, 0.12] }
    ];
  };

  /* ============================================================
     15. 变形虫

  /* ============================================================
     15. 变形虫 —— 七上·第一单元 第三章 从细胞到生物体（图1-21，第46页）
     教材图：淡蓝色不规则形单细胞生物，伸出多个钝圆形的伪足；
     中央偏上有紫色椭圆细胞核；细胞质中散布多个粉红色食物泡；
     右下方有一个较大的浅蓝色伸缩泡。共 6 个标注。
     ============================================================ */
  BUILDERS['amoeba'] = function (g) {
    // 伪足方向（单位球面方向 + 突出长度/宽度）
    const lobes = [
      [1.0, 0.25, 0.15, 0.38, 0.38],    // 右前大伪足
      [0.55, 0.85, 0.10, 0.32, 0.36],   // 右上伪足
      [-0.35, 0.95, 0.12, 0.32, 0.35],  // 顶部伪足
      [-0.95, 0.45, 0.05, 0.30, 0.36],  // 左上伪足
      [-1.0, -0.20, 0.15, 0.34, 0.38],  // 左侧伪足
      [-0.55, -0.85, 0.10, 0.30, 0.35], // 左下伪足
      [0.30, -0.95, 0.05, 0.30, 0.36],  // 底部伪足
      [0.92, -0.42, 0.15, 0.30, 0.35]   // 右下伪足
    ].map(function (l) { const v = new THREE.Vector3(l[0], l[1], l[2]).normalize(); return { d: v, len: l[3], w: l[4] }; });
    // 基础球体，顶点沿伪足方向向外鼓出
    const geo = new THREE.SphereGeometry(1, 72, 48);
    const pos = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      let r = 0.72;
      for (let k = 0; k < lobes.length; k++) {
        const L = lobes[k], dot = Math.max(-1, Math.min(1, v.dot(L.d)));
        const ang = Math.acos(dot);
        r += L.len * Math.exp(-(ang / L.w) * (ang / L.w));
      }
      // 伪足之间的轻微凹陷
      r -= 0.05 * Math.cos(v.x * 9 + 1.2) * Math.cos(v.y * 8.3 + 0.4);
      pos.setXYZ(i, v.x * r * 1.02, v.y * r * 0.94, v.z * r * 0.80);
    }
    geo.computeVertexNormals();
    const body = add(g, geo, P({ color: 0x7db8de, roughness: 0.34, transparent: true, opacity: 0.40, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0); body.renderOrder = 3;
    // 细胞膜外缘（略大的同形淡蓝层，模拟膜轮廓）
    const geo2 = geo.clone();
    const pos2 = geo2.attributes.position;
    for (let i = 0; i < pos2.count; i++) pos2.setXYZ(i, pos2.getX(i) * 1.035, pos2.getY(i) * 1.035, pos2.getZ(i) * 1.035);
    geo2.computeVertexNormals();
    const mem = add(g, geo2, P({ color: 0xa8d8f0, roughness: 0.25, transparent: true, opacity: 0.22, side: THREE.BackSide, depthWrite: false }), 0, 0, 0);
    mem.renderOrder = 5;
    // 细胞质内颗粒（浅蓝小点）
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996, r = 0.30 + 0.30 * ((i * 7) % 10) / 10, yy = Math.sin(i * 1.7) * 0.44;
      add(g, new THREE.SphereGeometry(0.030 + (i % 3) * 0.008, 8, 6), P({ color: 0x5a9ec8, roughness: 0.5, transparent: true, opacity: 0.7 }), Math.cos(a) * r, yy, Math.sin(a) * r * 0.55 + 0.30);
    }
    // 细胞核（中央偏上，紫色椭圆）
    const nuc = blob(g, P({ color: 0x8a5fd0, roughness: 0.3 }), 0.02, 0.20, 0.36, 0.23, 0.17, 0.16, 26); nuc.rotation.z = 0.3;
    add(g, new THREE.TorusGeometry(0.155, 0.022, 8, 30), S({ color: 0x6a44b0, roughness: 0.4 }), 0.02, 0.20, 0.36, Math.PI / 2, 0, 0).scale.set(1.35, 1, 1);
    // 食物泡（粉红色球，数量较多，分布在不同伪足基部）
    const fvMat = P({ color: 0xe8a3b8, roughness: 0.38, transparent: true, opacity: 0.85 });
    [[-0.44, 0.44, 0.40, 0.14], [0.46, 0.50, 0.38, 0.125], [-0.62, -0.14, 0.38, 0.13], [0.22, -0.42, 0.40, 0.12], [-0.20, -0.52, 0.34, 0.11], [0.66, 0.16, 0.30, 0.10], [-0.34, 0.14, 0.50, 0.095]].forEach(function (p) {
      blob(g, fvMat, p[0], p[1], p[2], p[3], p[3] * 0.92, p[3] * 0.86, 18);
      add(g, new THREE.SphereGeometry(p[3] * 0.34, 8, 6), S({ color: 0xb96a86, roughness: 0.5 }), p[0] + p[3] * 0.25, p[1] + p[3] * 0.2, p[2] + p[3] * 0.45);
    });
    // 伸缩泡（右下方一个较大的浅蓝色泡）
    const cv = blob(g, P({ color: 0xc4ecf8, roughness: 0.16, transparent: true, opacity: 0.70 }), 0.46, -0.30, 0.44, 0.21, 0.20, 0.17, 26); cv.renderOrder = 4;
    add(g, new THREE.TorusGeometry(0.205, 0.020, 8, 28), P({ color: 0x8fd0e8, roughness: 0.3, transparent: true, opacity: 0.7 }), 0.46, -0.30, 0.44, Math.PI / 2, 0, 0);
    return [
      { loc: '细胞膜', desc: '变形虫最外层的膜，能随着细胞质的流动而改变形状，伸出伪足。', p: [-0.22, 0.74, 0.36] },
      { loc: '细胞质', desc: '细胞膜以内的部分，能流动；流动时把细胞质推向一方伸出伪足，使变形虫缓慢移动并摄取食物。', p: [0.72, 0.36, 0.44] },
      { loc: '细胞核', desc: '位于细胞中央略偏上，呈紫色的椭圆形，控制细胞的代谢和遗传。', p: [0.16, 0.42, 0.50] },
      { loc: '食物泡', desc: '伪足包围食物形成的小泡，食物泡内的食物被消化吸收，残渣由细胞膜排出。', p: [-0.66, 0.48, 0.50] },
      { loc: '伸缩泡', desc: '位于细胞右下方的浅蓝色大泡，收集细胞质内多余的水分和含氮废物，排出体外。', p: [0.66, -0.46, 0.58] },
      { loc: '伪足', desc: '细胞质流动时向外伸出的临时性突起，用于运动和摄取食物（图中多个钝圆形突起）。', p: [1.20, 0.30, 0.32] }
    ];
  };

  /* ============================================================
     v20 新增模型：种子 / 根尖 / 叶芽 / 心脏 / 呼吸系统 / 肺泡
     肾单位 / 泌尿系统 / 眼球 / 耳 / 反射弧 / 染色体
     ============================================================ */

  /* 24. 种子的结构（七下 第10页） */
  BUILDERS['seed'] = function (g) {
    const coat = S({ color: 0x9a5a3e, roughness: 0.55 });
    const pale = S({ color: 0xf2e2b0, roughness: 0.5 });
    const embryoC = S({ color: 0xe8d9a0, roughness: 0.5 });
    const green = S({ color: 0x78b55a, roughness: 0.5 });
    // 菜豆种子（左侧，剖面）
    blob(g, coat, -0.58, 0.0, 0.0, 0.58, 0.82, 0.30, 32);
    blob(g, S({ color: 0xd8c68a, roughness: 0.55 }), -0.58, 0.0, 0.10, 0.50, 0.73, 0.25, 30);
    blob(g, pale, -0.61, 0.08, 0.18, 0.43, 0.64, 0.17, 28);
    // 胚芽、胚轴、胚根
    const pl = []; for (let i = 0; i < 3; i++) pl.push([-0.36 + i * 0.045, 0.18 + i * 0.02, 0.34]);
    taper(g, [[-0.34, 0.10, 0.34], [-0.28, 0.28, 0.34], [-0.20, 0.38, 0.34]], 0.025, 0.015, green, 12, 6);
    blob(g, green, -0.24, 0.34, 0.34, 0.06, 0.10, 0.035, 12);
    taper(g, [[-0.32, 0.10, 0.34], [-0.30, -0.10, 0.34], [-0.22, -0.30, 0.34]], 0.045, 0.035, embryoC, 12, 7);
    taper(g, [[-0.22, -0.30, 0.34], [-0.16, -0.52, 0.33], [-0.10, -0.66, 0.31]], 0.055, 0.02, pale, 12, 7);
    // 种脐
    blob(g, S({ color: 0x5b3324, roughness: 0.6 }), -0.98, -0.02, 0.16, 0.05, 0.12, 0.05, 12);
    // 玉米种子（右侧，纵剖）
    blob(g, S({ color: 0xe0a83e, roughness: 0.55 }), 0.66, -0.02, 0.0, 0.52, 0.76, 0.32, 30);
    blob(g, S({ color: 0xf4d574, roughness: 0.5 }), 0.68, 0.12, 0.14, 0.40, 0.60, 0.22, 28);
    blob(g, S({ color: 0xf8efcc, roughness: 0.5 }), 0.46, -0.42, 0.28, 0.17, 0.28, 0.10, 20);
    taper(g, [[0.44, -0.28, 0.34], [0.36, -0.48, 0.34], [0.34, -0.68, 0.33]], 0.045, 0.022, pale, 12, 7);
    taper(g, [[0.44, -0.28, 0.34], [0.54, -0.12, 0.34], [0.56, 0.04, 0.34]], 0.035, 0.02, green, 12, 6);
    blob(g, green, 0.55, 0.04, 0.34, 0.055, 0.10, 0.03, 12);
    return [
      { loc: '种皮', desc: '包在种子最外面的保护层，能保护里面的胚；菜豆种子的种皮上有种脐。', p: [-1.02, 0.55, 0.24] },
      { loc: '子叶', desc: '菜豆种子有 2 片肥厚的子叶，储存营养物质；玉米种子只有 1 片子叶（盾片），转运胚乳中的营养。', p: [-0.62, 0.20, 0.42] },
      { loc: '胚芽', desc: '胚的一部分，将来发育成植物的茎和叶。', p: [-0.19, 0.40, 0.40] },
      { loc: '胚轴', desc: '连接胚芽和胚根的短轴，将来发育成连接根和茎的部位。', p: [-0.29, -0.12, 0.40] },
      { loc: '胚根', desc: '胚的一部分，将来发育成植物的根，种子萌发时最先突破种皮。', p: [-0.10, -0.64, 0.37] },
      { loc: '胚乳', desc: '玉米种子储存营养物质的结构，主要含淀粉；胚乳和子叶都为胚的发育提供营养。', p: [0.94, 0.38, 0.38] },
      { loc: '玉米的胚', desc: '玉米种子的胚由胚芽、胚轴、胚根和一片子叶组成，位于种子的一侧。', p: [0.36, -0.58, 0.38] }
    ];
  };

  /* 25. 根尖的结构（七下 第26页） */
  BUILDERS['root-tip'] = function (g) {
    const skin = P({ color: 0xdcc8a2, roughness: 0.6, transparent: true, opacity: 0.40, depthWrite: false });
    const core = S({ color: 0xe8d9b8, roughness: 0.55 });
    const stele = S({ color: 0xd8876a, roughness: 0.5 });
    const hairM = S({ color: 0xcaa97a, roughness: 0.6 });
    // 半透明根体
    taper(g, [[0, -1.35, 0], [0, -0.9, 0], [0, 0.2, 0], [0, 1.45, 0]], 0.05, 0.36, skin, 36, 16);
    // 中柱（导管）
    taper(g, [[0, -0.9, 0], [0, 0.4, 0], [0, 1.4, 0]], 0.05, 0.13, stele, 24, 10);
    // 四个分区（略粗的色环）
    add(g, new THREE.CylinderGeometry(0.12, 0.10, 0.22, 18), S({ color: 0xd9a6cf, roughness: 0.55 }), 0, -1.20, 0);
    add(g, new THREE.CylinderGeometry(0.15, 0.125, 0.42, 18), S({ color: 0x9fcf8b, roughness: 0.55 }), 0, -0.88, 0);
    add(g, new THREE.CylinderGeometry(0.26, 0.16, 1.25, 20), P({ color: 0xe6d2a8, roughness: 0.58, transparent: true, opacity: 0.55, depthWrite: false }), 0, 0.20, 0);
    // 根冠
    blob(g, S({ color: 0x87643f, roughness: 0.6 }), 0, -1.34, 0, 0.25, 0.24, 0.25, 24);
    // 根毛（成熟区）
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * Math.PI * 2, y = -0.25 + (i % 5) * 0.26 + Math.sin(i * 1.7) * 0.04;
      const r = 0.27;
      const x0 = Math.cos(a) * r, z0 = Math.sin(a) * r;
      const len = 0.38 + (i % 4) * 0.05;
      strut(g, [x0, y, z0], [x0 * (1 + len / r), y + 0.06, z0 * (1 + len / r)], 0.012, hairM, 6);
    }
    return [
      { loc: '根冠', desc: '位于根尖最顶端，细胞排列疏松，起保护分生区的作用。', p: [0, -1.60, 0.28] },
      { loc: '分生区', desc: '细胞很小、排列紧密、分裂能力强，不断产生新细胞，属于分生组织。', p: [0.20, -1.18, 0.26] },
      { loc: '伸长区', desc: '细胞逐渐停止分裂，迅速伸长，是根生长最快的部位。', p: [0.22, -0.78, 0.30] },
      { loc: '成熟区', desc: '细胞停止伸长并开始分化，表皮细胞向外突出形成根毛，是吸收水和无机盐的主要部位。', p: [0.36, 0.30, 0.34] },
      { loc: '根毛', desc: '成熟区表皮细胞向外延伸形成的细长突起，大大增加了根吸水的表面积。', p: [0.86, 0.55, 0.22] },
      { loc: '导管', desc: '成熟区内部输导水和无机盐的管道，把根吸收的水和无机盐向上运输到茎、叶。', p: [0.12, 1.02, 0.32] }
    ];
  };

  /* 26. 叶芽的结构（七下 第26—27页） */
  BUILDERS['bud'] = function (g) {
    const axisM = S({ color: 0x7fae5a, roughness: 0.55 });
    const leafM = S({ color: 0x5fa344, roughness: 0.5 });
    const youngM = S({ color: 0x9fd06b, roughness: 0.5 });
    const primM = S({ color: 0xc8e19a, roughness: 0.5 });
    // 芽轴
    taper(g, [[0, -1.30, 0], [0, -0.3, 0], [0, 0.45, 0], [0, 0.86, 0]], 0.13, 0.07, axisM, 20, 10);
    // 生长点
    blob(g, primM, 0, 0.96, 0, 0.16, 0.17, 0.16, 20);
    // 幼叶（多层，由内到外展开）
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996, r = 0.30 + (i % 3) * 0.13, hy = 0.72 - i * 0.15;
      const lf = blob(g, i < 3 ? youngM : leafM, Math.cos(a) * r, hy, Math.sin(a) * r, 0.16, 0.50, 0.055, 18);
      lf.rotation.y = -a + Math.PI / 2; lf.rotation.z = 0.42;
      lf.rotation.x = 0.25;
    }
    // 叶原基
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + 0.5;
      blob(g, primM, Math.cos(a) * 0.10, 0.52, Math.sin(a) * 0.10, 0.055, 0.11, 0.055, 12);
    }
    // 芽原基
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + 0.3;
      blob(g, S({ color: 0x7fb85a, roughness: 0.5 }), Math.cos(a) * 0.22, -0.20, Math.sin(a) * 0.22, 0.085, 0.13, 0.085, 14);
    }
    return [
      { loc: '生长点', desc: '位于芽的顶端，细胞分裂能力强，能使芽轴不断伸长。', p: [0, 1.14, 0.22] },
      { loc: '叶原基', desc: '生长点基部周围的小突起，将来发育成幼叶。', p: [0.20, 0.58, 0.22] },
      { loc: '幼叶', desc: '叶原基长大形成的幼叶，继续生长，将来发育成成熟的叶。', p: [0.72, 0.56, 0.38] },
      { loc: '芽轴', desc: '芽的中央轴，顶端的生长点使芽轴伸长，将来发育成植物的茎。', p: [0.0, -0.10, 0.30] },
      { loc: '芽原基', desc: '着生在幼叶叶腋里的小突起，将来发育成新的芽。', p: [0.26, -0.24, 0.28] }
    ];
  };

  /* 27. 心脏的结构（七下 第117页） */
  BUILDERS['heart'] = function (g) {
    const blue = S({ color: 0x4a7fb5, roughness: 0.45 });
    const red = S({ color: 0xd45752, roughness: 0.45 });
    const deepB = S({ color: 0x3a628f, roughness: 0.5 });
    const deepR = S({ color: 0xb03c38, roughness: 0.5 });
    const septumM = S({ color: 0xe9c8bb, roughness: 0.55 });
    const valveM = S({ color: 0xf8ecd8, roughness: 0.4 });
    const vesselR = S({ color: 0xd8524a, roughness: 0.45 });
    const vesselB = S({ color: 0x4e7fba, roughness: 0.45 });
    // 心室、心房
    blob(g, deepB, -0.40, -0.26, 0.02, 0.46, 0.54, 0.33, 30);
    blob(g, deepR, 0.38, -0.28, 0.02, 0.52, 0.68, 0.35, 30);
    blob(g, blue, -0.52, 0.52, 0.04, 0.36, 0.30, 0.28, 28);
    blob(g, red, 0.50, 0.52, 0.04, 0.35, 0.28, 0.28, 28);
    // 室间隔
    add(g, new THREE.BoxGeometry(0.10, 1.05, 0.34), septumM, 0.0, 0.0, 0.16);
    // 心尖
    blob(g, deepR, 0.06, -0.78, 0.02, 0.25, 0.22, 0.20, 22);
    // 主动脉（弓形）
    tube(g, [[0.16, 0.30, 0.06], [0.12, 0.88, 0.06], [0.34, 1.28, 0.04], [0.72, 1.20, 0.02], [0.84, 0.92, 0.0]], 0.11, vesselR, 36, false);
    // 肺动脉（蓝，向左右分支）
    tube(g, [[-0.12, 0.34, 0.10], [-0.12, 0.92, 0.10], [-0.20, 1.24, 0.08]], 0.10, vesselB, 26, false);
    tube(g, [[-0.20, 1.24, 0.08], [-0.58, 1.26, 0.04], [-0.88, 1.10, 0.0]], 0.065, vesselB, 20, false);
    tube(g, [[-0.20, 1.24, 0.08], [0.18, 1.32, 0.04], [0.42, 1.28, 0.0]], 0.06, vesselB, 20, false);
    // 上、下腔静脉
    tube(g, [[-0.54, 0.72, 0.02], [-0.58, 1.02, 0.0], [-0.64, 1.34, 0.0]], 0.10, vesselB, 24, false);
    tube(g, [[-0.56, 0.30, 0.02], [-0.62, 0.0, 0.0], [-0.68, -0.45, 0.0]], 0.10, vesselB, 24, false);
    // 肺静脉
    tube(g, [[0.50, 0.52, 0.06], [0.78, 0.64, 0.02], [1.02, 0.56, 0.0]], 0.065, vesselR, 20, false);
    tube(g, [[0.48, 0.44, 0.02], [0.76, 0.30, 0.0], [0.96, 0.20, -0.02]], 0.06, vesselR, 20, false);
    // 房室瓣（白色瓣膜）
    blob(g, valveM, -0.40, 0.22, 0.30, 0.16, 0.055, 0.04, 14);
    blob(g, valveM, 0.40, 0.22, 0.32, 0.16, 0.055, 0.04, 14);
    // 表面高光腔体
    blob(g, S({ color: 0x5d8fc4, roughness: 0.4 }), -0.52, 0.56, 0.24, 0.20, 0.15, 0.10, 20);
    blob(g, S({ color: 0xe36860, roughness: 0.4 }), 0.50, 0.56, 0.24, 0.20, 0.14, 0.10, 20);
    return [
      { loc: '右心房', desc: '接受上、下腔静脉送回的体循环静脉血，并将血液压入右心室。', p: [-0.86, 0.62, 0.36] },
      { loc: '右心室', desc: '把静脉血压入肺动脉，送往肺进行气体交换。', p: [-0.50, -0.32, 0.46] },
      { loc: '左心房', desc: '接受肺静脉送回的动脉血，并将血液压入左心室。', p: [0.84, 0.62, 0.36] },
      { loc: '左心室', desc: '壁最厚，收缩有力，把动脉血压入主动脉，送往全身各处。', p: [0.76, -0.34, 0.46] },
      { loc: '主动脉', desc: '从左心室发出，把含氧丰富的动脉血输送到全身。', p: [0.66, 1.38, 0.24] },
      { loc: '肺动脉', desc: '从右心室发出，把含氧较少的静脉血输送到肺。', p: [-0.34, 1.38, 0.28] },
      { loc: '上腔静脉', desc: '收集头部和上肢等处的静脉血，送回右心房。', p: [-0.80, 1.20, 0.20] },
      { loc: '下腔静脉', desc: '收集身体下部各器官的静脉血，送回右心房。', p: [-1.12, -0.58, 0.14] },
      { loc: '房室瓣', desc: '位于心房与心室之间，只能向心室方向开放，防止血液从心室倒流回心房。', p: [0.08, 0.34, 0.38] }
    ];
  };

  /* 28. 呼吸系统的组成（七下 第93页） */
  BUILDERS['respiratory'] = function (g) {
    const air = S({ color: 0xefc9b8, roughness: 0.5 });
    const lungM = S({ color: 0xf0a39b, roughness: 0.55 });
    const lungD = S({ color: 0xd98782, roughness: 0.55 });
    const tubeM = S({ color: 0xf1d4c4, roughness: 0.5 });
    const diaM = S({ color: 0xdd9d8e, roughness: 0.6 });
    // 躯干轮廓
    blob(g, P({ color: 0xf3e2d6, roughness: 0.8, transparent: true, opacity: 0.10, depthWrite: false }), 0, 0.05, -0.35, 1.42, 1.72, 0.42, 30);
    // 鼻、咽、喉
    blob(g, S({ color: 0xe8b8a8, roughness: 0.5 }), 0, 1.62, 0.08, 0.22, 0.14, 0.22, 18);
    blob(g, S({ color: 0x7c4a3a, roughness: 0.6 }), -0.08, 1.60, 0.26, 0.045, 0.035, 0.03, 10);
    blob(g, S({ color: 0x7c4a3a, roughness: 0.6 }), 0.08, 1.60, 0.26, 0.045, 0.035, 0.03, 10);
    taper(g, [[0, 1.50, 0.08], [0, 1.30, 0.10], [0, 1.10, 0.10]], 0.16, 0.12, air, 16, 10);
    blob(g, S({ color: 0xd9a6a0, roughness: 0.5 }), 0, 1.02, 0.12, 0.13, 0.10, 0.12, 16);
    // 气管及软骨环
    taper(g, [[0, 1.04, 0.10], [0, 0.62, 0.10], [0, 0.26, 0.10]], 0.115, 0.105, tubeM, 20, 12);
    for (let i = 0; i < 9; i++) add(g, new THREE.TorusGeometry(0.118, 0.018, 6, 20), S({ color: 0xe4b5a4, roughness: 0.5 }), 0, 0.98 - i * 0.085, 0.10, Math.PI / 2, 0, 0);
    // 支气管
    tube(g, [[0, 0.28, 0.10], [-0.28, 0.08, 0.12], [-0.52, -0.08, 0.12]], 0.075, tubeM, 24, false);
    tube(g, [[0, 0.28, 0.10], [0.28, 0.08, 0.12], [0.52, -0.08, 0.12]], 0.075, tubeM, 24, false);
    // 左、右肺
    blob(g, lungM, -0.56, -0.28, 0.0, 0.44, 0.62, 0.32, 30);
    blob(g, lungM, 0.56, -0.30, 0.0, 0.46, 0.66, 0.32, 30);
    blob(g, lungD, -0.68, -0.52, 0.12, 0.26, 0.28, 0.18, 20);
    blob(g, lungD, 0.66, -0.56, 0.12, 0.28, 0.30, 0.18, 20);
    // 肺内支气管分支
    taper(g, [[-0.52, -0.08, 0.16], [-0.62, -0.36, 0.18], [-0.70, -0.62, 0.16]], 0.04, 0.015, tubeM, 12, 6);
    taper(g, [[0.52, -0.08, 0.16], [0.62, -0.36, 0.18], [0.70, -0.62, 0.16]], 0.04, 0.015, tubeM, 12, 6);
    // 膈
    blob(g, diaM, 0, -1.00, 0.0, 1.12, 0.18, 0.46, 32);
    return [
      { loc: '鼻', desc: '呼吸道起点，鼻腔内有鼻毛和黏膜，能温暖、湿润、清洁吸入的空气。', p: [-0.20, 1.74, 0.28] },
      { loc: '咽', desc: '呼吸道和消化道的共同通道，空气和食物都经过这里。', p: [0.20, 1.34, 0.28] },
      { loc: '喉', desc: '呼吸道的一部分，有声带，是发声的器官。', p: [0.22, 1.04, 0.30] },
      { loc: '气管', desc: '由 C 形软骨环构成，保持呼吸道畅通；黏膜能清洁、湿润空气。', p: [0.22, 0.62, 0.32] },
      { loc: '支气管', desc: '气管分出的左右两支，分别进入左、右肺，并在肺内不断分支。', p: [0.44, 0.10, 0.34] },
      { loc: '肺', desc: '呼吸系统的主要器官，是气体交换的场所；肺泡是肺进行气体交换的基本单位。', p: [0.96, -0.30, 0.36] },
      { loc: '膈', desc: '位于胸腔与腹腔之间的肌肉，收缩时膈顶下降、胸廓扩大，完成吸气。', p: [0.82, -1.02, 0.34] }
    ];
  };

  /* 29. 肺泡与气体交换（七下 第94、99页） */
  BUILDERS['alveoli'] = function (g) {
    const sacM = S({ color: 0xf3b3aa, roughness: 0.45 });
    const sacD = S({ color: 0xe88f88, roughness: 0.5 });
    const capR = S({ color: 0xd6564c, roughness: 0.45 });
    const capB = S({ color: 0x4b7fbb, roughness: 0.45 });
    const airway = S({ color: 0xefc9b8, roughness: 0.5 });
    // 细支气管
    tube(g, [[-1.30, 1.15, 0.02], [-1.02, 0.88, 0.04], [-0.72, 0.60, 0.04], [-0.42, 0.42, 0.04]], 0.13, airway, 28, false);
    tube(g, [[-0.72, 0.60, 0.04], [-0.36, 0.56, 0.02], [-0.12, 0.34, 0.02]], 0.08, airway, 20, false);
    // 肺泡簇
    const cells = [[-0.42, 0.18, 0.10, 0.30], [-0.05, 0.22, 0.06, 0.34], [0.34, 0.10, 0.05, 0.30], [0.60, -0.26, 0.08, 0.26],
      [-0.62, -0.20, 0.08, 0.32], [-0.20, -0.28, 0.06, 0.35], [0.18, -0.36, 0.06, 0.31], [0.50, -0.64, 0.12, 0.23],
      [-0.42, -0.60, 0.12, 0.25], [-0.02, -0.78, 0.10, 0.24], [0.30, 0.52, 0.02, 0.24], [-0.86, 0.28, 0.04, 0.22]];
    cells.forEach(function (c, i) { blob(g, i % 3 === 0 ? sacD : sacM, c[0], c[1], c[2], c[3], c[3] * 0.92, c[3] * 0.8, 22); });
    // 正面切开的肺泡（大）
    blob(g, P({ color: 0xf7c7c0, roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false }), 0.10, -0.06, 0.42, 0.46, 0.38, 0.30, 26);
    blob(g, S({ color: 0xa84d52, roughness: 0.55 }), 0.10, -0.06, 0.62, 0.26, 0.20, 0.10, 20);
    // 毛细血管网（红/蓝交织围绕肺泡）
    const capPath = function (pts) { tube(g, pts, 0.045, capR, 36, false); };
    capPath([[-0.95, 0.25, 0.34], [-0.62, 0.48, 0.40], [-0.20, 0.58, 0.42], [0.22, 0.66, 0.40], [0.62, 0.38, 0.36], [0.84, 0.02, 0.34], [0.72, -0.38, 0.34], [0.38, -0.78, 0.36], [-0.10, -0.92, 0.36], [-0.56, -0.72, 0.34], [-0.82, -0.34, 0.32], [-0.98, 0.05, 0.32]]);
    tube(g, [[-0.98, 0.05, 0.32], [-0.72, 0.2, 0.08], [-0.36, 0.42, 0.08], [0.02, 0.46, 0.08], [0.42, 0.28, 0.08], [0.62, -0.1, 0.08], [0.42, -0.52, 0.08], [0.06, -0.74, 0.08], [-0.34, -0.63, 0.08], [-0.62, -0.38, 0.08], [-0.80, -0.10, 0.08]], 0.04, capB, 36, false);
    // 毛细血管内的红细胞
    for (let i = 0; i < 8; i++) {
      const t = i / 8 * Math.PI * 2;
      blob(g, S({ color: 0xb8322f, roughness: 0.5 }), 0.70 + 0.14 * Math.cos(t), -0.17 + 0.10 * Math.sin(t), 0.34, 0.055, 0.04, 0.04, 10);
    }
    return [
      { loc: '细支气管', desc: '支气管在肺内不断分支，最细的分支末端形成许多肺泡。', p: [-1.06, 0.98, 0.24] },
      { loc: '肺泡', desc: '肺泡数量多、壁很薄，外面缠绕着丰富的毛细血管，有利于气体交换。', p: [0.42, 0.30, 0.52] },
      { loc: '毛细血管', desc: '紧贴肺泡外壁，管壁只由一层细胞构成；血液流经时与肺泡进行气体交换。', p: [0.90, -0.08, 0.42] },
      { loc: '红细胞', desc: '毛细血管中的红细胞携带氧气，把氧运输到全身各处。', p: [0.86, -0.38, 0.40] },
      { loc: '气体交换', desc: '肺泡内的氧气扩散进入血液，血液中的二氧化碳扩散进入肺泡，随呼气排出体外。', p: [-0.48, -0.86, 0.42] }
    ];
  };

  /* 30. 肾单位（七下 第126页 图4-37） */
  BUILDERS['nephron'] = function (g) {
    const tubeM = S({ color: 0xdca66c, roughness: 0.55 });
    const loopM = S({ color: 0xcdb792, roughness: 0.55 });
    const ductM = S({ color: 0xa8c2d6, roughness: 0.5 });
    const capsM = P({ color: 0xf0ddb0, roughness: 0.4, transparent: true, opacity: 0.42, depthWrite: false });
    const glomR = S({ color: 0xd0524b, roughness: 0.45 });
    const artM = S({ color: 0xc4473f, roughness: 0.45 });
    // 肾小囊（杯状）
    blob(g, capsM, -0.66, 0.82, 0.02, 0.42, 0.40, 0.36, 28);
    // 肾小球（毛细血管球）
    const gl = [[-0.66, 0.86, 0.12], [-0.76, 0.76, 0.16], [-0.58, 0.72, 0.16], [-0.70, 0.64, 0.16], [-0.54, 0.88, 0.14]];
    gl.forEach(function (a) { blob(g, glomR, a[0], a[1], a[2], 0.12, 0.11, 0.10, 16); });
    // 入球、出球小动脉
    tube(g, [[-1.22, 1.22, 0.06], [-0.96, 1.06, 0.08], [-0.72, 0.94, 0.10]], 0.055, artM, 20, false);
    tube(g, [[-0.58, 0.96, 0.10], [-0.34, 1.08, 0.08], [-0.16, 1.34, 0.06]], 0.05, artM, 20, false);
    // 近端小管
    taper(g, [[-0.40, 0.62, 0.06], [-0.78, 0.36, 0.06], [-0.44, 0.14, 0.06], [-0.92, -0.06, 0.06], [-0.60, -0.32, 0.06], [-0.93, -0.50, 0.06], [-0.56, -0.68, 0.06]], 0.075, 0.065, tubeM, 40, 8);
    // 髓袢（U 形细段）
    taper(g, [[-0.56, -0.68, 0.06], [-0.44, -1.02, 0.06], [-0.22, -1.24, 0.06], [0.04, -1.20, 0.06], [0.08, -0.92, 0.06], [0.02, -0.56, 0.06]], 0.052, 0.048, loopM, 36, 8);
    // 远端小管
    taper(g, [[0.02, -0.56, 0.06], [0.34, -0.38, 0.06], [0.16, -0.08, 0.06], [0.54, 0.08, 0.06], [0.42, 0.40, 0.06], [0.68, 0.56, 0.06], [0.96, 0.46, 0.06]], 0.062, 0.060, tubeM, 36, 8);
    // 集合管
    tube(g, [[0.96, 1.30, 0.04], [0.98, 0.78, 0.04], [0.96, 0.20, 0.04], [1.00, -0.42, 0.04], [1.02, -0.94, 0.04]], 0.085, ductM, 36, false);
    // 管周毛细血管
    tube(g, [[-1.00, 0.66, -0.04], [-0.90, 0.20, -0.04], [-0.70, -0.24, -0.04], [-0.30, -0.68, -0.04], [0.20, -0.74, -0.04], [0.64, -0.28, -0.04], [0.70, 0.22, -0.04], [0.34, 0.66, -0.04]], 0.035, S({ color: 0xd06b5a, roughness: 0.5 }), 40, false);
    tube(g, [[0.34, 0.66, -0.10], [0.20, 0.20, -0.10], [0.44, -0.24, -0.10], [0.10, -0.56, -0.10], [-0.40, -0.46, -0.10], [-0.68, -0.04, -0.10], [-0.50, 0.32, -0.10]], 0.032, S({ color: 0x5b83b5, roughness: 0.5 }), 36, false);
    return [
      { loc: '肾小球', desc: '由入球小动脉分出的毛细血管球，血液流经时，除血细胞和大分子蛋白质外，其他物质过滤到肾小囊中。', p: [-0.82, 1.00, 0.40] },
      { loc: '肾小囊', desc: '包在肾小球外面的杯状囊，内壁很薄，容纳过滤形成的原尿。', p: [-0.40, 0.72, 0.42] },
      { loc: '肾小管', desc: '细长而弯曲，周围缠绕毛细血管；重吸收原尿中全部葡萄糖、大部分水和部分无机盐。', p: [-0.98, -0.22, 0.34] },
      { loc: '集合管', desc: '收集多个肾小管送来的尿液，汇入肾盂。', p: [0.98, 0.92, 0.30] },
      { loc: '入球小动脉', desc: '把血液送入肾小球的小动脉，管径比出球小动脉粗。', p: [-1.16, 1.34, 0.26] },
      { loc: '出球小动脉', desc: '把肾小球中未被过滤的血液运出，随后分支形成缠绕肾小管的毛细血管。', p: [-0.16, 1.44, 0.26] },
      { loc: '毛细血管', desc: '缠绕在肾小管周围，把肾小管重吸收的营养物质送回血液。', p: [0.38, -0.52, 0.36] }
    ];
  };

  /* 31. 泌尿系统（七下 第125页） */
  BUILDERS['urinary'] = function (g) {
    const kidney = S({ color: 0xa84a40, roughness: 0.5 });
    const kidneyD = S({ color: 0x8b3a34, roughness: 0.55 });
    const ureter = S({ color: 0xe4c05a, roughness: 0.5 });
    const bladder = S({ color: 0xe8cf7a, roughness: 0.45 });
    const artery = S({ color: 0xd04c44, roughness: 0.45 });
    const vein = S({ color: 0x4e7fba, roughness: 0.45 });
    // 躯干轮廓
    blob(g, P({ color: 0xf3e2d6, roughness: 0.8, transparent: true, opacity: 0.09, depthWrite: false }), 0, 0.2, -0.35, 1.22, 1.6, 0.36, 28);
    // 肾脏（豆形）
    const kl = blob(g, kidney, -0.72, 0.42, 0.04, 0.38, 0.52, 0.28, 28); kl.rotation.z = 0.18;
    const kr = blob(g, kidney, 0.72, 0.42, 0.04, 0.38, 0.52, 0.28, 28); kr.rotation.z = -0.18;
    blob(g, kidneyD, -0.58, 0.42, 0.24, 0.16, 0.18, 0.10, 16);
    blob(g, kidneyD, 0.58, 0.42, 0.24, 0.16, 0.18, 0.10, 16);
    // 肾动脉、肾静脉（腹主动脉/下腔静脉分支）
    tube(g, [[-0.04, 1.15, 0.04], [-0.04, 0.52, 0.04], [-0.02, 0.12, 0.04]], 0.075, artery, 28, false);
    tube(g, [[0.06, 1.15, 0.02], [0.06, 0.52, 0.02], [0.04, 0.12, 0.02]], 0.085, vein, 28, false);
    tube(g, [[-0.04, 0.56, 0.04], [-0.34, 0.52, 0.10], [-0.62, 0.46, 0.12]], 0.055, artery, 20, false);
    tube(g, [[-0.04, 0.56, 0.04], [0.34, 0.52, 0.10], [0.62, 0.46, 0.12]], 0.055, artery, 20, false);
    tube(g, [[-0.56, 0.38, 0.14], [-0.26, 0.34, 0.14], [0.04, 0.46, 0.06]], 0.06, vein, 20, false);
    tube(g, [[0.56, 0.38, 0.14], [0.26, 0.34, 0.14], [0.04, 0.46, 0.06]], 0.06, vein, 20, false);
    // 输尿管
    tube(g, [[-0.54, 0.20, 0.20], [-0.46, -0.24, 0.20], [-0.30, -0.62, 0.18], [-0.12, -0.80, 0.16]], 0.055, ureter, 28, false);
    tube(g, [[0.54, 0.20, 0.20], [0.46, -0.24, 0.20], [0.30, -0.62, 0.18], [0.12, -0.80, 0.16]], 0.055, ureter, 28, false);
    // 膀胱
    blob(g, bladder, 0, -0.88, 0.10, 0.40, 0.30, 0.28, 28);
    // 尿道
    tube(g, [[0, -1.12, 0.10], [0, -1.30, 0.12], [0, -1.44, 0.10]], 0.065, S({ color: 0xd9b866, roughness: 0.5 }), 16, false);
    return [
      { loc: '肾脏', desc: '形成尿液的器官，位于腹腔后壁脊柱两侧，左右各一个；每个肾脏由约 100 万个肾单位组成。', p: [-1.08, 0.56, 0.32] },
      { loc: '肾动脉', desc: '把含代谢废物的血液送入肾脏。', p: [-0.38, 0.68, 0.30] },
      { loc: '肾静脉', desc: '把肾脏处理后的血液送回下腔静脉。', p: [0.40, 0.68, 0.30] },
      { loc: '输尿管', desc: '细长的管道，把肾脏形成的尿液输送到膀胱。', p: [-0.52, -0.34, 0.34] },
      { loc: '膀胱', desc: '暂时贮存尿液的器官，位于盆腔内。', p: [0.30, -0.96, 0.36] },
      { loc: '尿道', desc: '把膀胱内的尿液排出体外的通道。', p: [0.10, -1.48, 0.26] }
    ];
  };

  /* 32. 眼球的结构（八上 第4页 图4-1） */
  BUILDERS['eye'] = function (g) {
    const R = 1.12;
    const sclera = S({ color: 0xf4f0e6, roughness: 0.5, side: THREE.DoubleSide });
    const choroid = S({ color: 0x7a4638, roughness: 0.55, side: THREE.DoubleSide });
    const retina = S({ color: 0xf2a58c, roughness: 0.55, side: THREE.DoubleSide });
    // 眼球壁：朝向相机开口的四分之三球壳（前房方向为 -x）
    const wall = function (r, mat) { return add(g, new THREE.SphereGeometry(r, 44, 30, Math.PI * 0.78, Math.PI * 1.44), mat, 0.12, 0, 0); };
    wall(R, sclera);
    wall(R * 0.965, choroid);
    wall(R * 0.935, retina);
    // 玻璃体
    blob(g, P({ color: 0xcfeee9, roughness: 0.15, transparent: true, opacity: 0.18, depthWrite: false }), 0.16, 0, 0, 0.86, 0.86, 0.80, 28);
    // 晶状体
    const lens = blob(g, P({ color: 0xbfe4ef, roughness: 0.12, transparent: true, opacity: 0.62, depthWrite: false }), -0.44, 0, 0.15, 0.17, 0.52, 0.42, 26);
    lens.rotation.z = 0.05;
    // 虹膜与瞳孔（上下两片）
    blob(g, S({ color: 0x7a5638, roughness: 0.5 }), -0.86, 0.34, 0.10, 0.07, 0.18, 0.34, 16);
    blob(g, S({ color: 0x7a5638, roughness: 0.5 }), -0.86, -0.34, 0.10, 0.07, 0.18, 0.34, 16);
    // 角膜
    blob(g, P({ color: 0xa9dbe8, roughness: 0.08, transparent: true, opacity: 0.34, depthWrite: false }), -0.98, 0, 0.06, 0.26, 0.52, 0.52, 28);
    // 视神经
    tube(g, [[1.14, 0.0, 0.0], [1.44, -0.10, 0.04], [1.68, -0.26, 0.08]], 0.14, S({ color: 0xe6cf80, roughness: 0.5 }), 20, false);
    // 睫状体
    blob(g, S({ color: 0xd98f7a, roughness: 0.5 }), -0.38, 0.52, 0.16, 0.14, 0.12, 0.14, 14);
    blob(g, S({ color: 0xd98f7a, roughness: 0.5 }), -0.38, -0.52, 0.16, 0.14, 0.12, 0.14, 14);
    return [
      { loc: '角膜', desc: '眼球最前端透明、无血管的膜，能让光线透过并发生折射。', p: [-1.18, 0.44, 0.34] },
      { loc: '瞳孔', desc: '虹膜中央的圆孔，光线由此进入眼球；瞳孔大小可调节进入眼内的光线量。', p: [-1.04, 0.0, 0.48] },
      { loc: '晶状体', desc: '透明、有弹性的双凸透镜，能折射光线；睫状体调节其曲度，使物像落在视网膜上。', p: [-0.40, 0.56, 0.48] },
      { loc: '玻璃体', desc: '透明胶状物质，位于晶状体和视网膜之间，起支撑眼球壁和折射光线的作用。', p: [0.22, -0.46, 0.48] },
      { loc: '视网膜', desc: '眼球壁的内层，含有感光细胞，能接受光刺激产生神经冲动。', p: [0.72, 0.52, 0.36] },
      { loc: '脉络膜', desc: '眼球壁的中层，含丰富的血管和色素，使眼球内部成为暗室。', p: [0.84, 0.26, 0.34] },
      { loc: '巩膜', desc: '眼球壁的外层，白色坚韧，保护眼球内部结构。', p: [0.90, -0.12, 0.34] },
      { loc: '视神经', desc: '把视网膜产生的神经冲动传到大脑皮层的视觉中枢，形成视觉。', p: [1.58, -0.24, 0.34] }
    ];
  };

  /* 33. 耳的结构（八上 第8页） */
  BUILDERS['ear'] = function (g) {
    const skinM = S({ color: 0xf0c5b4, roughness: 0.55 });
    const boneM = S({ color: 0xf6ecdc, roughness: 0.45 });
    const blueM = S({ color: 0x9ccbdc, roughness: 0.45 });
    const nerveM = S({ color: 0xf0d06a, roughness: 0.5 });
    // 耳郭（外耳）
    add(g, new THREE.TorusGeometry(0.42, 0.12, 12, 30, Math.PI * 1.45), skinM, -1.02, 0.32, 0.0, 0, 0, -0.9);
    blob(g, skinM, -0.92, 0.18, 0.04, 0.20, 0.26, 0.14, 20);
    blob(g, S({ color: 0xe2a898, roughness: 0.55 }), -0.86, 0.22, 0.14, 0.10, 0.13, 0.07, 14);
    // 外耳道
    tube(g, [[-0.74, 0.10, 0.02], [-0.42, -0.02, 0.04], [-0.12, -0.10, 0.05]], 0.095, skinM, 24, false);
    // 鼓膜
    add(g, new THREE.CircleGeometry(0.19, 28), S({ color: 0xe7b0a4, roughness: 0.45, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), -0.04, -0.11, 0.06, 0, Math.PI / 2, 0);
    // 中耳腔
    blob(g, P({ color: 0xf3d5c8, roughness: 0.6, transparent: true, opacity: 0.24, depthWrite: false }), 0.12, -0.10, 0.02, 0.22, 0.22, 0.16, 20);
    // 听小骨（锤骨、砧骨、镫骨）
    strut(g, [-0.01, -0.09, 0.10], [0.10, 0.00, 0.11], 0.038, boneM, 8);
    strut(g, [0.10, 0.00, 0.11], [0.18, 0.07, 0.11], 0.035, boneM, 8);
    strut(g, [0.18, 0.07, 0.11], [0.29, 0.02, 0.11], 0.030, boneM, 8);
    blob(g, boneM, 0.10, 0.00, 0.11, 0.05, 0.05, 0.05, 12);
    // 耳蜗（蜗牛壳状螺旋管）
    const coch = [];
    for (let i = 0; i <= 50; i++) {
      const t = i / 50, a = t * Math.PI * 4.4, r = 0.28 * (1 - t * 0.82);
      coch.push([0.56 + Math.cos(a) * r, -0.26 + Math.sin(a) * r, 0.08 + t * 0.05]);
    }
    tube(g, coch, 0.070, blueM, 70, false);
    // 半规管（三个环）
    add(g, new THREE.TorusGeometry(0.20, 0.036, 8, 28), blueM, 0.34, 0.44, 0.06, 0, 0, 0.3);
    add(g, new THREE.TorusGeometry(0.18, 0.034, 8, 26), blueM, 0.50, 0.40, 0.02, Math.PI / 2.6, 0, 0);
    add(g, new THREE.TorusGeometry(0.17, 0.032, 8, 24), blueM, 0.42, 0.30, -0.06, Math.PI / 2, 0.5, 0);
    // 听觉神经
    tube(g, [[0.62, -0.36, 0.08], [0.86, -0.44, 0.06], [1.18, -0.54, 0.04]], 0.075, nerveM, 22, false);
    // 咽鼓管
    tube(g, [[0.12, -0.22, 0.02], [0.36, -0.62, 0.04], [0.62, -0.98, 0.04]], 0.065, S({ color: 0xe8b6a8, roughness: 0.5 }), 24, false);
    return [
      { loc: '外耳道', desc: '收集声波并把它传到鼓膜；耳郭能收集声波。', p: [-0.36, 0.10, 0.28] },
      { loc: '鼓膜', desc: '外耳道底部的一层薄膜，声波引起它振动，把声波转化成机械振动。', p: [0.02, -0.34, 0.32] },
      { loc: '听小骨', desc: '三块小骨组成，把鼓膜的振动放大并传到内耳。', p: [0.24, 0.22, 0.32] },
      { loc: '耳蜗', desc: '内有听觉感受器，能感受声波振动产生的神经冲动。', p: [0.60, -0.62, 0.34] },
      { loc: '半规管', desc: '内有感受头部位置变动的感受器，与维持身体平衡有关。', p: [0.56, 0.62, 0.30] },
      { loc: '听觉神经', desc: '把耳蜗产生的神经冲动传到大脑皮层的听觉中枢，形成听觉。', p: [1.08, -0.62, 0.32] },
      { loc: '咽鼓管', desc: '连通中耳和咽部，使鼓膜内外的气压保持平衡。', p: [0.58, -0.94, 0.28] }
    ];
  };

  /* 34. 反射弧（八上 第15—16页 图4-11 膝跳反射） */
  BUILDERS['reflex-arc'] = function (g) {
    const cordM = S({ color: 0xf1ebdb, roughness: 0.55 });
    const grayM = S({ color: 0xa98bc6, roughness: 0.5 });
    const brainM = S({ color: 0xeab2a8, roughness: 0.55 });
    const affM = S({ color: 0x4e7fba, roughness: 0.45 });
    const effM = S({ color: 0xd1544c, roughness: 0.45 });
    const skinM = S({ color: 0xf0c6b2, roughness: 0.55 });
    const muscleM = S({ color: 0xcc5e58, roughness: 0.5 });
    // 脊髓横切面（白色 + 蝶形灰质）
    blob(g, cordM, 0, 0.72, 0.04, 0.62, 0.44, 0.24, 30);
    const gy = [0.72, 0.72];
    blob(g, grayM, -0.13, 0.84, 0.18, 0.14, 0.16, 0.08, 18);
    blob(g, grayM, 0.13, 0.84, 0.18, 0.14, 0.16, 0.08, 18);
    blob(g, grayM, -0.13, 0.60, 0.18, 0.14, 0.16, 0.08, 18);
    blob(g, grayM, 0.13, 0.60, 0.18, 0.14, 0.16, 0.08, 18);
    blob(g, S({ color: 0x7a5c9c, roughness: 0.5 }), 0, 0.72, 0.22, 0.04, 0.05, 0.03, 10);
    // 脑（示意）
    blob(g, brainM, 0, 1.72, 0.02, 0.34, 0.24, 0.22, 24);
    tube(g, [[0, 1.42, 0.04], [0, 1.26, 0.04], [0, 1.12, 0.04]], 0.075, S({ color: 0xe8d7a8, roughness: 0.55 }), 14, false);
    // 感受器（皮肤）
    blob(g, skinM, -1.20, -0.86, 0.04, 0.36, 0.15, 0.26, 22);
    blob(g, S({ color: 0xd95c52, roughness: 0.5 }), -1.18, -0.72, 0.18, 0.08, 0.08, 0.07, 14);
    // 传入神经：皮肤 → 脊髓背侧
    tube(g, [[-1.18, -0.64, 0.14], [-1.20, -0.24, 0.14], [-1.02, 0.18, 0.14], [-0.74, 0.52, 0.14], [-0.42, 0.88, 0.14]], 0.065, affM, 38, false);
    // 传入神经节
    blob(g, S({ color: 0x3e699c, roughness: 0.5 }), -0.92, 0.34, 0.14, 0.10, 0.13, 0.09, 14);
    // 脊髓内中间神经元
    tube(g, [[-0.42, 0.88, 0.14], [-0.22, 0.84, 0.18], [-0.02, 0.74, 0.20], [0.18, 0.62, 0.18], [0.36, 0.54, 0.14]], 0.050, S({ color: 0x8c5aa8, roughness: 0.45 }), 22, false);
    // 传出神经：脊髓腹侧 → 肌肉
    tube(g, [[0.38, 0.52, 0.14], [0.56, 0.24, 0.14], [0.66, -0.12, 0.14], [0.82, -0.46, 0.14], [1.02, -0.66, 0.14]], 0.065, effM, 38, false);
    // 效应器（肌肉）
    blob(g, muscleM, 1.12, -0.80, 0.04, 0.44, 0.18, 0.20, 22);
    blob(g, S({ color: 0xf0ddc0, roughness: 0.55 }), 0.72, -0.80, 0.04, 0.10, 0.10, 0.12, 14);
    blob(g, S({ color: 0xf0ddc0, roughness: 0.55 }), 1.50, -0.80, 0.04, 0.10, 0.10, 0.12, 14);
    return [
      { loc: '感受器', desc: '接受刺激并产生神经冲动，如皮肤中的感觉神经末梢。', p: [-1.28, -0.58, 0.36] },
      { loc: '传入神经', desc: '把感受器产生的神经冲动传到神经中枢，其上有神经节。', p: [-1.12, 0.10, 0.38] },
      { loc: '神经中枢', desc: '位于脊髓内的灰质中，接受传入神经的冲动并产生新的冲动。', p: [0.0, 0.98, 0.32] },
      { loc: '传出神经', desc: '把神经中枢产生的神经冲动传到效应器。', p: [0.84, -0.14, 0.38] },
      { loc: '效应器', desc: '由传出神经末梢和它支配的肌肉或腺体组成，接受冲动后作出反应。', p: [1.30, -0.60, 0.36] },
      { loc: '大脑', desc: '高级神经中枢；大脑皮层可以控制脊髓中的低级反射，使反射活动更灵活准确。', p: [0.36, 1.80, 0.30] }
    ];
  };

  /* 35. 染色体与 DNA（八下 第25—26页） */
  BUILDERS['chromosome'] = function (g) {
    const chromM = S({ color: 0xb27ac9, roughness: 0.45 });
    const chromD = S({ color: 0x9a62b2, roughness: 0.5 });
    const proM = S({ color: 0xeadcf2, roughness: 0.45 });
    const dnaA = S({ color: 0x3f7fb8, roughness: 0.45 });
    const dnaB = S({ color: 0xe0b84e, roughness: 0.45 });
    // 两条姐妹染色单体
    const armL = [[-0.42, -1.22, 0], [-0.30, -0.72, 0.04], [-0.06, -0.12, 0.04], [-0.20, 0.45, 0.04], [-0.44, 1.16, 0]];
    const armR = [[0.42, -1.22, 0], [0.30, -0.72, 0.04], [0.06, -0.12, 0.04], [0.20, 0.45, 0.04], [0.44, 1.16, 0]];
    tube(g, armL, 0.15, chromM, 40, false);
    tube(g, armR, 0.15, chromM, 40, false);
    blob(g, chromM, -0.42, -1.22, 0, 0.16, 0.16, 0.16, 16);
    blob(g, chromM, 0.42, -1.22, 0, 0.16, 0.16, 0.16, 16);
    blob(g, chromM, -0.44, 1.16, 0, 0.16, 0.16, 0.16, 16);
    blob(g, chromM, 0.44, 1.16, 0, 0.16, 0.16, 0.16, 16);
    // 着丝点
    blob(g, proM, 0, -0.12, 0.10, 0.17, 0.15, 0.16, 16);
    // 组蛋白（染色单体上的小珠）
    for (let i = 0; i < 7; i++) {
      blob(g, proM, 0.26 + (i % 2) * 0.04, 0.06 + i * 0.17, 0.16, 0.07, 0.07, 0.05, 10);
      blob(g, proM, -0.26 - (i % 2) * 0.04, -0.72 + i * 0.15, 0.16, 0.065, 0.065, 0.05, 10);
    }
    // 解旋的 DNA 双螺旋
    const hx = 1.22;
    for (let s = 0; s < 2; s++) {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const y = -0.95 + i / 24 * 1.9;
        const a = -y * 5.2 + s * Math.PI;
        pts.push([hx + Math.cos(a) * 0.17, y, 0.12 + Math.sin(a) * 0.17]);
      }
      tube(g, pts, 0.045, s === 0 ? dnaA : dnaB, 60, false);
    }
    for (let i = 0; i < 9; i++) {
      const y = -0.82 + i * 0.21;
      const a = -y * 5.2;
      strut(g, [hx + Math.cos(a) * 0.17, y, 0.12 + Math.sin(a) * 0.17], [hx - Math.cos(a) * 0.17, y, 0.12 - Math.sin(a) * 0.17], 0.022, proM, 6);
    }
    // 染色单体 → DNA 的连接线
    tube(g, [[0.44, 1.16, 0.02], [0.80, 1.14, 0.04], [1.08, 0.98, 0.08], [1.22, 0.84, 0.12]], 0.05, S({ color: 0xeed9a0, roughness: 0.5 }), 22, false);
    return [
      { loc: '染色体', desc: '细胞核中容易被碱性染料染成深色的物质，主要由 DNA 和蛋白质组成。', p: [-0.64, 1.28, 0.24] },
      { loc: '姐妹染色单体', desc: '一条染色体复制后含有两条姐妹染色单体，由同一个着丝点连接。', p: [0.66, 1.26, 0.24] },
      { loc: '着丝点', desc: '两条姐妹染色单体相连的部位。', p: [0.0, 0.10, 0.36] },
      { loc: '蛋白质', desc: '染色体的重要组成部分，与 DNA 结合并帮助 DNA 高度盘绕、压缩。', p: [0.44, -0.58, 0.34] },
      { loc: 'DNA', desc: '主要的遗传物质，是规则的双螺旋结构，上面有决定生物性状的基因。', p: [1.32, 0.48, 0.42] },
      { loc: '基因', desc: 'DNA 上有遗传效应的片段，控制生物的性状。', p: [1.34, -0.42, 0.42] }
    ];
  };

  /* ============================================================
     模型目录（教材对应）
     ============================================================ */
  const META = [
    { id: 'animal-cell', name: '动物细胞', cat: '细胞', icon: '🧫', book: '七上 · 第一单元 第二章 认识细胞', desc: '教材图（第26页 图1-13）：动物细胞基本结构为细胞膜、细胞质、细胞核和线粒体；与植物细胞相比，没有细胞壁、中央大液泡和叶绿体。' },
    { id: 'plant-cell', name: '植物细胞', cat: '细胞', icon: '🌿', book: '七上 · 第一单元 第二章 认识细胞', desc: '教材图（第21页 图1-12）：植物细胞有细胞壁、细胞膜、细胞质、细胞核、液泡和叶绿体，植物细胞也有线粒体。叶绿体是光合作用的场所，主要分布在绿色部分。' },
    { id: 'leaf', name: '叶片的结构', cat: '植物', icon: '🍃', book: '七下 · 第二章 植物体内的物质与能量变化', desc: '教材图（第25页 图3-15）：叶片由表皮（上、下表皮）、叶肉（栅栏组织、海绵组织）和叶脉组成；气孔由一对保卫细胞围成，是气体交换和水分散失的门户。' },
    { id: 'flower', name: '花的结构', cat: '植物', icon: '🌸', book: '七下 · 第一章 被子植物的一生', desc: '教材图（第17页 图3-7，桃花纵剖）：花由花柄、花托、花萼、花瓣（5枚）、雄蕊（花药+花丝）和雌蕊（柱头+花柱+子房，子房内有胚珠）组成。' },
    { id: 'digestive', name: '人体消化系统', cat: '人体', icon: '🍽️', book: '七下 · 第二章 人体的营养', desc: '教材图（第82页 图4-18）：消化道包括口腔、咽、食管、胃、小肠、大肠、肛门；消化腺有唾液腺、肝、胰及胃腺、肠腺。小肠是消化和吸收的主要场所。' },
    { id: 'circulation', name: '血液循环', cat: '人体', icon: '🫀', book: '七下 · 第四章 人体内物质的运输', desc: '教材示意图（第119页）：心脏四腔（右心房、右心室、左心房、左心室）是血液循环的动力器官；体循环和肺循环同时进行，在心脏处连通，肺循环使静脉血变成动脉血。' },
    { id: 'neuron', name: '神经元', cat: '人体', icon: '🧠', book: '八上 · 第六章 人体生命活动的调节', desc: '教材图（第14页 图4-10）：神经元是神经系统结构和功能的基本单位，由胞体（内有细胞核）和突起（短的树突、长的轴突）组成；长突起外套髓鞘组成神经纤维，末端为神经末梢。' },
    { id: 'bacterium', name: '细菌', cat: '微生物', icon: '🦠', book: '七上 · 第二单元 第三章 微生物', desc: '教材图（第104页）：细菌是单细胞生物，基本结构有细胞壁、细胞膜、细胞质和 DNA 集中的区域（无成形细胞核）；有些还有荚膜（保护）和鞭毛（运动），菌毛帮助附着。' },
    { id: 'paramecium', name: '草履虫', cat: '微生物', icon: '🦠', book: '七上 · 第一单元 第三章 从细胞到生物体', desc: '教材图（第46页 图1-21）：草履虫是单细胞动物，前端钝圆、后端稍尖，靠纤毛摆动旋转前进；口沟摄食形成食物泡，前端和后端各有一个伸缩泡，大核肾形、小核紧贴大核。' },
    { id: 'chlamydomonas', name: '衣藻', cat: '微生物', icon: '🟢', book: '七上 · 第二单元 第一章 藻类、苔藓植物和蕨类植物', desc: '教材图（第46页 图1-21）：衣藻是单细胞绿藻，卵形/梨形，前端有两条等长鞭毛，杯状叶绿体占细胞大部，基部有淀粉核，前端侧面有红色眼点，中央有细胞核。' },
    { id: 'yeast', name: '酵母菌', cat: '微生物', icon: '🍞', book: '七上 · 第二单元 第三章 微生物', desc: '教材内容（第111页 正文、第46页 图1-21）：酵母菌是单细胞真菌，有细胞壁、细胞膜、细胞质、细胞核、液泡和线粒体；环境适宜时从母细胞长出芽体进行出芽生殖。' },
    { id: 'spirogyra', name: '水绵', cat: '微生物', icon: '🌿', book: '七上 · 第二单元 第一章 藻类、苔藓植物和蕨类植物', desc: '教材图（第59页 图2-1）：水绵是多细胞丝状绿藻，细胞长圆柱形、首尾相连；每个细胞内有呈螺旋带状盘绕的叶绿体，叶绿体上有淀粉粒，细胞中央有细胞核。' },
    { id: 'amoeba', name: '变形虫', cat: '微生物', icon: '🦠', book: '七上 · 第一单元 第三章 从细胞到生物体', desc: '教材图（第46页 图1-21）：变形虫是单细胞动物，没有固定形状，靠伸出伪足运动并摄食；体内有细胞核、多个食物泡和一个较大的伸缩泡。' },
    { id: 'virus', name: '病毒', cat: '微生物', icon: '🧬', book: '七上 · 第二单元 第三章 微生物', desc: '教材图（第115页 图2-40）：病毒没有细胞结构，由蛋白质外壳和内部的遗传物质组成；图示烟草花叶病毒（RNA）、腺病毒（DNA）和大肠杆菌噬菌体（DNA）三类。' },
    { id: 'dna', name: 'DNA 双螺旋', cat: '遗传', icon: '🧬', book: '八下 · 第二章 生物的遗传与变异', desc: '教材图（第27页）：DNA 分子由两条长链盘旋成规则的双螺旋，外侧是交替连接的脱氧核糖和磷酸，内侧碱基按 A—T、G—C 互补配对；基因是 DNA 上有遗传效应的片段。' }    ,{ id: 'seed', name: '种子的结构', cat: '植物', icon: '🌱', book: '七下 · 第一章 被子植物的一生', desc: '教材图（参照人教版经典图式）：菜豆种子由种皮和胚组成，胚包括胚芽、胚轴、胚根和两片肥厚的子叶；玉米种子还有胚乳，储存营养物质。' }
    ,{ id: 'root-tip', name: '根尖的结构', cat: '植物', icon: '🌿', book: '七下 · 第一章 被子植物的一生', desc: '教材图（第9页 图3-3）：根尖从下到上分为根冠、分生区、伸长区和成熟区；成熟区生有大量根毛，是根吸收水和无机盐的主要部位。' }
    ,{ id: 'bud', name: '叶芽的结构', cat: '植物', icon: '🌱', book: '七下 · 第一章 被子植物的一生', desc: '教材图（第10页 图3-4）：叶芽由生长点、叶原基、幼叶、芽轴和芽原基组成；生长点使芽轴伸长，幼叶发育成叶，芽轴发育成茎，芽原基发育成新芽。' }
    ,{ id: 'heart', name: '心脏的结构', cat: '人体', icon: '🫀', book: '七下 · 第四章 人体内物质的运输', desc: '教材图（第117页）：心脏主要由肌肉组织构成，分为左心房、左心室、右心房、右心室四个腔；同侧心房与心室相通，心室与动脉相连，房室瓣防止血液倒流。' }
    ,{ id: 'respiratory', name: '呼吸系统的组成', cat: '人体', icon: '🫁', book: '七下 · 第三章 人体的呼吸', desc: '教材图（第93页）：呼吸系统由呼吸道（鼻、咽、喉、气管、支气管）和肺组成；膈是呼吸肌，位于胸腔底部，收缩时膈顶下降帮助吸气。' }
    ,{ id: 'alveoli', name: '肺泡与气体交换', cat: '人体', icon: '🫧', book: '七下 · 第三章 人体的呼吸', desc: '教材图（第100页 图4-27）：肺泡数量多、壁很薄，外面缠绕着丰富的毛细血管；肺泡内的氧气扩散进入血液，血液中的二氧化碳扩散进入肺泡，随呼气排出。' }
    ,{ id: 'nephron', name: '肾单位', cat: '人体', icon: '💧', book: '七下 · 第五章 人体内废物的排出', desc: '教材图（第126页 图4-37）：肾单位由肾小球、肾小囊和肾小管组成，是肾脏形成尿液的基本单位；肾小球和肾小囊内壁起过滤作用，肾小管起重吸收作用。' }
    ,{ id: 'urinary', name: '泌尿系统', cat: '人体', icon: '🫘', book: '七下 · 第五章 人体内废物的排出', desc: '教材图（第125页 图4-36）：泌尿系统由肾脏、输尿管、膀胱和尿道组成；肾脏形成尿液，输尿管输送尿液，膀胱暂时贮存尿液，尿道排出尿液。' }
    ,{ id: 'eye', name: '眼球的结构', cat: '人体', icon: '👁️', book: '八上 · 第六章 人体生命活动的调节', desc: '教材图（第3页 图4-1）：眼球由眼球壁和内容物组成；眼球壁包括角膜、巩膜、虹膜、脉络膜和视网膜，内容物主要有晶状体和玻璃体。' }
    ,{ id: 'ear', name: '耳的结构', cat: '人体', icon: '👂', book: '八上 · 第六章 人体生命活动的调节', desc: '教材图（第8页）：耳由外耳（耳郭、外耳道）、中耳（鼓膜、听小骨）和内耳（耳蜗、半规管）组成；声波经外耳道传到鼓膜，通过听小骨传到内耳。' }
    ,{ id: 'reflex-arc', name: '反射弧', cat: '人体', icon: '⚡', book: '八上 · 第六章 人体生命活动的调节', desc: '教材图（第15—16页 图4-11 膝跳反射）：反射弧包括感受器、传入神经、神经中枢、传出神经和效应器五部分；神经中枢位于脊髓，大脑皮层可控制低级反射。' }
    ,{ id: 'chromosome', name: '染色体与 DNA', cat: '遗传', icon: '🧬', book: '八下 · 第二章 生物的遗传与变异', desc: '教材图（第26—27页）：染色体主要由 DNA 和蛋白质组成，DNA 是主要的遗传物质；基因是有遗传效应的 DNA 片段，染色体在体细胞中成对存在。' }

  ];

  /* ---------- 相机、交互与标签 ---------- */
  const target = new THREE.Vector3(0, 0.8, 0);
  const goal = { az: 0.5, pol: 1.15, dist: 5 };
  const view = { az: goal.az, pol: goal.pol, dist: goal.dist };
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pointers = new Map();
  let dragging = null, pinch = null, moved = 0, downPos = null;
  let active = false, ready = false, lastTouch = 0, autoRot = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let currentGroup = null, currentModel = null, labelEls = [], labelAnchors = [], dots = null;
  let stageWrap = canvas.parentElement, W = 1, H = 1;
  let focusLabel = -1, redraw = true;
  const pins = [];
  const picker = document.getElementById('modelList');
  const bounds = new THREE.Vector3();
  let fitDist = goal.dist;
  function fitCamera(preserveZoom) {
    const maxDim = Math.max(bounds.x, bounds.y, bounds.z);
    const halfWidth = Math.max(bounds.x, bounds.z) * 0.5;
    // 竖屏按水平视野留白。旋转设备或替换高清模型时保留用户的缩放比例。
    const halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const next = clamp(Math.max(maxDim * 2.35 + 1.15, halfWidth / Math.sin(halfFov) * 1.18), 2.6, 32);
    const zoom = preserveZoom ? goal.dist / fitDist : 1;
    fitDist = next;
    goal.dist = clamp(fitDist * zoom, 1.8, Math.max(15, fitDist * 1.25));
    view.dist = goal.dist;
  }
  api.resetView = function () {
    goal.dist = fitDist; const cutaway = currentModel?.id.endsWith('-cell');
    goal.pol = cutaway ? 0.76 : 1.22;
    goal.az = cutaway ? 0.12 : 0.28;
    lastTouch = performance.now();
  };

  function applyPR() {
    if (!renderer) return;
    const dpr = window.devicePixelRatio || 1;
    let pr = Math.min(dpr, prCap);
    if (W * H * pr * pr > 2.2e6) pr = Math.sqrt(2.2e6 / Math.max(1, W * H));
    pr = Math.max(0.7, Math.round(pr * 100) / 100);
    if (pr !== lastPR) { lastPR = pr; renderer.setPixelRatio(pr); }
  }
  function resize() {
    if (!stageWrap) return;
    const width = stageWrap.clientWidth, height = stageWrap.clientHeight;
    if (!width || !height || (width === W && height === H)) return;
    W = width; H = height; redraw = true;
    applyPR();
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.fov = W / H < 1 ? 42 : 34;
    camera.updateProjectionMatrix();
    if (currentGroup) fitCamera(true);
  }

  function clearLabels() {
    if (labelsBox) labelsBox.innerHTML = '';
    labelEls = []; labelAnchors = []; pins.length = 0;
  }

  function showPartInfo(i) {
    if (!currentModel || !infoBox) return;
    const p = currentModel.parts[i];
    if (!p) { infoBox.innerHTML = '<span class="mi-empty">点击模型上的标注，或打开右上角「模型说明」查看各部位结构</span>'; return; }
    infoBox.innerHTML = '<b>' + p.loc + '</b><p>' + p.desc + '</p>';
    focusLabel = i;
    labelEls.forEach(function (el, j) { el.classList.toggle('on', j === i); });
  }
  api.focusPart = showPartInfo;

  /* ---------- Blender 资源按需加载。慢网或离线时保留程序化示意。 ---------- */
  const glbCache = new Map();
  let loadTimer;
  function disposeModel(root) {
    root.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      o.geometry?.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      materials.forEach(m => m?.dispose());
    });
  }
  function remember(id, scene) {
    glbCache.delete(id);
    glbCache.set(id,scene);
    if (glbCache.size > 5) {
      for (const [key, group] of glbCache) {
        if (key === currentModel.id) continue;
        glbCache.delete(key);
        disposeModel(group);
        break;
      }
    }
  }
  const glbParts = {};
  const pendingGLB = new Map();
  const glbAnchors = {
    'animal-cell': {
      '细胞核': [-.50, .41, -.36], '细胞膜': [-1.37, 0, 0],
      '线粒体': [.94, .11, .36], '细胞质': [.46, .03, -.05]
    },
    'plant-cell': {
      '细胞核': [.47, .39, -.50], '液泡': [-.38, .43, .04],
      '叶绿体': [-.63, .17, .71], '线粒体': [.86, .11, .24],
      '细胞质': [.48, .01, .40], '细胞膜': [-1.48, -.015, 0], '细胞壁': [.80, -.23, 1.19]
    },
    'alveoli': { '细支气管': [-0.982, 0.919, 0.078], '肺泡': [0.416, 0.434, 0.499], '毛细血管': [0.854, 0.353, 0.129], '红细胞': [0.781, 0.463, 0.276], '气体交换': [0.213, -0.036, 0.598] },
    'amoeba': { '细胞膜': [0.14, 0.06, 0.418], '细胞质': [0.2, 0.46, 0.332], '细胞核': [-0.03, 0.25, 0.365], '食物泡': [0.47, 0.32, 0.322], '伸缩泡': [0.24, -0.26, 0.363], '伪足': [0.978, 0.262, -0.023] },
    'bacterium': { '荚膜': [-0.42, 0.46, 0.43], '细胞壁': [-0.72, 0.3, 0.0], '细胞膜': [-0.56, 0.27, 0.07], '细胞质': [0.52, -0.2, 0.15], 'DNA': [-0.24, 0.12, 0.2], '菌毛': [-0.3, 0.66, 0.34], '鞭毛': [1.56, 0.86, 0.1] },
    'bud': { '生长点': [0.02, 0.6, 0.13], '叶原基': [0.232, 0.395, 0.062], '幼叶': [0.475, 0.02, 0.062], '芽轴': [0.0, -0.48, 0.045], '芽原基': [0.395, -0.68, 0.12] },
    'chlamydomonas': { '细胞壁': [-0.21, 0.22, 0.455], '细胞膜': [0.555, 0.05, 0.095], '细胞质': [0.13, 0.62, 0.04], '叶绿体': [0.46, -0.04, 0.235], '淀粉核': [0.1, -0.315, 0.125], '细胞核': [0.17, 0.44, 0.185], '眼点': [-0.3, 0.44, 0.36], '鞭毛': [-0.52, 1.37, 0.08] },
    'chromosome': { '染色体': [-1.195, 0.7, 0.15], '姐妹染色单体': [-0.605, 0.7, 0.15], '着丝点': [-0.9, 0.0, 0.212], '蛋白质': [0.476, -0.444, 0.15], 'DNA': [0.856, 0.56, 0.28], '基因': [0.915, -0.46, 0.303] },
    'circulation': { '身体上部的毛细血管': [-0.1, 1.3, 0.092], '肺部的毛细血管': [0.745, 1.06, 0.2], '主动脉': [0.455, 0.775, 0.09], '肺静脉': [0.35, 0.74, 0.118], '上腔静脉': [-0.385, 0.66, 0.065], '肺动脉': [-0.17, 0.5, 0.105], '左心房': [0.272, 0.345, 0.145], '右心房': [-0.242, 0.345, 0.146], '左心室': [0.26, 0.035, 0.152], '右心室': [-0.235, 0.075, 0.145], '下腔静脉': [-0.585, -0.32, 0.075], '腹腔内器官的毛细血管': [0.3, -0.56, 0.112], '身体下部的毛细血管': [-0.12, -1.28, 0.092] },
    'digestive': { '口腔': [-0.19, 1.245, 0.096], '咽': [0.06, 1.16, 0.105], '食管': [0.048, 0.8, 0.158], '唾液腺': [0.205, 1.225, 0.132], '胃': [0.672, 0.44, 0.236], '胃腺': [0.405, 0.43, 0.332], '肝': [-0.46, 0.8, 0.315], '胆囊': [-0.205, 0.535, 0.398], '胰': [0.585, 0.145, 0.245], '十二指肠': [0.472, 0.19, 0.262], '小肠': [-0.305, -0.455, 0.302], '肠腺': [-0.16, -0.635, 0.325], '大肠': [0.618, -0.49, 0.205], '盲肠': [-0.572, -0.895, 0.218], '阑尾': [-0.352, -1.145, 0.158], '肛门': [0.052, -1.418, 0.232] },
    'dna': { 'DNA': [0.0, -1.056, 0.605], '碱基对': [0.029, 0.781, 0.169], '基因': [0.0, 0.0, 0.634] },
    'ear': { '外耳道': [0.35, 0.262, 0.165], '鼓膜': [-0.205, 0.4, 0.095], '听小骨': [-0.392, 0.555, 0.06], '耳蜗': [-1.16, 0.02, 0.12], '半规管': [-0.56, 0.925, 0.085], '听觉神经': [-1.32, 0.18, 0.022], '咽鼓管': [-0.79, -0.215, 0.125] },
    'eye': { '角膜': [-1.109, 0.47, 0.03], '瞳孔': [-0.8, 0.0, 0.03], '晶状体': [-0.642, 0.181, 0.233], '玻璃体': [0.027, -0.194, 0.57], '视网膜': [0.76, 0.49, 0.04], '脉络膜': [0.9, 0.31, 0.045], '巩膜': [0.61, 0.8, 0.045], '视神经': [1.25, -0.1, 0.15] },
    'flower': { '花瓣': [-0.23, -0.18, 0.87], '花药': [-0.298, 0.182, 0.59], '花丝': [-0.248, 0.041, 0.49], '柱头': [0.02, 0.95, 0.06], '花柱': [0.025, 0.67, 0.035], '子房': [-0.218, -0.082, 0.157], '胚珠': [0.035, -0.066, 0.112], '花萼': [0.279, -0.485, 0.772], '花托': [0.05, -0.35, 0.33], '花柄': [0.03, -0.89, 0.1] },
    'heart': { '右心房': [-0.665, 0.455, 0.045], '右心室': [-0.2, -0.4, 0.02], '左心房': [0.485, 0.445, 0.02], '左心室': [0.375, -0.615, -0.02], '主动脉': [0.315, 0.995, -0.01], '肺动脉': [-0.035, 0.72, 0.185], '上腔静脉': [-0.455, 0.98, 0.062], '下腔静脉': [-0.625, -0.3, -0.03], '房室瓣': [0.3, 0.1, 0.16] },
    'leaf': { '上表皮': [1.02, 0.96, 0.1], '栅栏组织': [0.42, 0.44, 0.27], '海绵组织': [-0.95, -0.3, 0.26], '叶脉': [0.86, -0.1, 0.66], '下表皮': [-0.25, -0.74, 0.26], '气孔': [0.92, -0.74, 0.31] },
    'nephron': { '肾小球': [-0.34, 0.9, 0.36], '肾小囊': [-0.04, 0.76, 0.14], '肾小管': [-0.86, 0.1, 0.28], '集合管': [0.82, 0.72, 0.15], '入球小动脉': [-0.9, 1.16, 0.09], '出球小动脉': [-0.02, 0.92, 0.17], '毛细血管': [0.42, -0.26, 0.29] },
    'paramecium': { '前端': [-1.335, 0.045, 0.045], '后端': [1.335, 0.02, 0.03], '表膜': [-0.55, 0.505, 0.235], '纤毛': [-0.88, 0.47, 0.2], '口沟': [-0.18, 0.42, 0.44], '食物泡': [-0.58, 0.34, 0.34], '胞肛': [1.02, 0.175, 0.195], '细胞质': [-0.34, -0.32, 0.29], '大核': [0.3, 0.1, 0.2], '小核': [0.105, 0.175, 0.222], '伸缩泡': [-0.86, -0.12, 0.205], '收集管': [-0.935, 0.265, 0.115] },
    'reflex-arc': { '感受器': [-1.16, 0.5, 0.205], '传入神经': [-0.42, 0.475, 0.128], '神经中枢': [1.014, 0.05, 0.207], '传出神经': [-0.48, -0.5, 0.125], '效应器': [-1.12, -0.4, 0.205], '大脑': [0.58, 1.13, 0.335] },
    'respiratory': { '鼻': [-0.252, 0.836, 0.085], '咽': [0.135, 0.775, 0.082], '喉': [0.095, 0.6, 0.086], '气管': [0.085, 0.3, 0.086], '支气管': [-0.225, 0.036, 0.07], '肺': [-0.755, -0.18, 0.175], '膈': [0.0, -0.8, 0.33] },
    'root-tip': { '根冠': [0.13, -1.12, 0.13], '分生区': [0.14, -0.74, 0.134], '伸长区': [-0.2, -0.06, 0.134], '成熟区': [0.34, 0.86, 0.132], '根毛': [0.928, 0.665, -0.046], '导管': [0.035, 1.02, 0.165] },
    'seed': { '种皮': [-1.255, 0.38, 0.104], '子叶': [-0.98, -0.4, 0.138], '胚芽': [-0.388, 0.295, 0.222], '胚轴': [-0.355, 0.02, 0.228], '胚根': [-0.388, -0.225, 0.226], '胚乳': [0.93, 0.32, 0.144], '玉米的胚': [0.37, -0.225, 0.17] },
    'spirogyra': { '细胞壁': [0.5, 0.055, 0.206], '细胞膜': [0.0, 0.03, 0.204], '细胞质': [0.392, 0.036, 0.132], '细胞核': [-0.352, 0.016, 0.056], '叶绿体': [0.132, 0.008, 0.186], '淀粉粒': [-0.236, 0.154, 0.158] },
    'urinary': { '肾脏': [-0.74, 0.64, 0.16], '肾动脉': [0.2, 0.705, 0.06], '肾静脉': [0.22, 0.525, 0.06], '输尿管': [0.425, 0.06, 0.135], '膀胱': [0.155, -0.625, 0.185], '尿道': [0.0, -1.14, 0.085] },
    'virus': { '烟草花叶病毒 · 蛋白质外壳': [-1.02, 0.145, 0.192], '烟草花叶病毒 · 遗传物质（RNA）': [-1.023, 0.952, 0.104], '腺病毒 · 蛋白质外壳': [0.02, 0.47, 0.149], '腺病毒 · 遗传物质（DNA）': [-0.025, 0.193, 0.168], '大肠杆菌噬菌体 · 蛋白质外壳': [0.799, 0.969, 0.0], '大肠杆菌噬菌体 · 遗传物质（DNA）': [0.999, 0.76, 0.113] },
    'yeast': { '细胞壁': [-0.64, 0.26, 0.43], '细胞膜': [-0.83, -0.33, 0.084], '细胞质': [0.12, -0.34, 0.52], '细胞核': [-0.2, -0.26, 0.5], '液泡': [0.05, 0.32, 0.59], '线粒体': [0.43, -0.16, 0.455], '芽体': [0.79, 0.75, 0.74] }
  };
  function loadGLB(id,retry=false) {
    if (pendingGLB.has(id)) return pendingGLB.get(id);
    const path='assets/models/'+id+'.glb?v=5';
    const controller=new AbortController();
    let timer;
    const timeout=new Promise((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},35000);
    });
    const fetchModel=async()=>{
      const url=retry?path+'&retry='+Date.now():path;
      const res=await fetch(url,{signal:controller.signal});
      if(!res.ok)throw Error('Model HTTP '+res.status);
      return res.arrayBuffer();
    };
    const moduleURL='./vendor/GLTFLoader.js'+(retry?'?retry='+Date.now():'');
    const request=Promise.all([import(moduleURL),fetchModel()]).then(([mod,bytes])=>
      new mod.GLTFLoader().parseAsync(bytes,'assets/models/'));
    const task=Promise.race([request,timeout]).then(({scene})=>{
      scene.traverse(o=>{
        if(!o.isMesh||!o.material)return;
        const m=o.material;
        o.castShadow=true;o.receiveShadow=true;
        if(m.map)m.map.colorSpace=THREE.SRGBColorSpace;
        m.roughness=Math.max(.44,m.roughness);
        m.depthWrite=m.opacity>.88;
      });
      remember(id,scene);
      return scene;
    }).catch(()=>null).finally(()=>{
      clearTimeout(timer);
      pendingGLB.delete(id);
    });
    pendingGLB.set(id,task);
    return task;
  }

  const assetState=document.createElement('button');
  assetState.className='model-asset-state';
  assetState.type='button';
  assetState.setAttribute('aria-live','polite');
  assetState.hidden=true;
  document.getElementById('modelStage').append(assetState);
  function select(index, upgrade = false) {
    const meta = META[index]; if (!meta) return;
    if (!upgrade && api.current === index && currentGroup) return;
    clearTimeout(loadTimer);
    const previousFocus = upgrade ? focusLabel : -1;
    api.current = index; currentModel = meta;
    if (currentGroup) {
      stage.remove(currentGroup);
      // GLB 场景复用同一份几何体和材质，只释放程序化模型。
      if (!currentGroup.userData.cachedGLB) disposeModel(currentGroup);
    }
    const g = new THREE.Group();
    const builder = BUILDERS[meta.id];
    let parts = [];
    const cached = glbCache.get(meta.id);
    if (cached) {
      assetState.hidden=true;
      parts = glbParts[meta.id];
      g.userData.cachedGLB = true;
      remember(meta.id, cached);
      g.add(cached);
    } else {
      parts = builder ? builder(g) : [];
      const anchors = glbAnchors[meta.id] || {};
      glbParts[meta.id] = parts.map(p => anchors[p.loc] ? { ...p, p: anchors[p.loc] } : p);
      if(meta.id==='animal-cell')glbParts[meta.id].push(
        {loc:'粗面内质网',desc:'膜表面附着核糖体，参与分泌蛋白等的合成和初步加工。',p:[.18,.14,-.32]},
        {loc:'高尔基体',desc:'由多层扁平的膜囊组成，参与蛋白质等物质的加工、分类和运输。',p:[.40,.18,.49]}
      );
      // Avoid issuing one request per tap while skipping through a long selection.
      const request=(retry=false)=>{
        assetState.hidden=false;
        assetState.disabled=true;
        assetState.textContent='正在载入精细模型…';
        loadGLB(meta.id,retry).then(src=>{
          if(currentGroup!==g)return;
          if(src)return select(index,true);
          assetState.disabled=false;
          assetState.textContent='当前为简版 · 重试精细模型';
        });
      };
      assetState.hidden=true;
      assetState.onclick=()=>request(true);
      loadTimer=setTimeout(request,100);
    }
    // 居中并放在底座上
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    g.position.set(-center.x, -box.min.y + 0.16, -center.z);
    stage.add(g); currentGroup = g;
    if (modelStyle === 'paint') applyStyleToGroup(currentGroup);
    canvas.dataset.model = meta.id;
    canvas.dataset.asset = g.userData.cachedGLB ? 'glb' : 'procedural';
    canvas.setAttribute('aria-label',meta.name+(g.userData.cachedGLB?' · Blender 精细模型':' · 简版示意'));
    redraw = true;
    renderer.shadowMap.needsUpdate = true;
    currentModel = { id: meta.id, name: meta.name, parts: parts };
    dots = g.userData._dots || null;
    // 底座自适应
    const rad = Math.max(size.x, size.z) * 0.56 + 0.45;
    pedestal.scale.set(rad / 1.9, 1, rad / 1.9);
    rimRing.scale.set(rad / 1.9, rad / 1.9, 1);
    innerRing.position.y = 0.012;
    // 相机目标与距离
    const height = box.max.y - box.min.y;
    target.set(0, height * 0.5 + 0.05, 0);
    bounds.copy(size);
    fitCamera(upgrade);
    if (!upgrade) api.resetView();
    // 标签
    clearLabels();
    parts.forEach(function (p, i) {
      const a = new THREE.Vector3(p.p[0] + g.position.x, p.p[1] + g.position.y, p.p[2] + g.position.z);
      labelAnchors.push(a);
      const el = document.createElement('button');
      el.className = 'ml';
      el.innerHTML = '<b></b><i></i><span>' + p.loc + '</span>';
      el.addEventListener('click', function (e) { e.stopPropagation(); showPartInfo(i); });
      if (labelsBox) labelsBox.appendChild(el);
      labelEls.push(el);
      pins.push({el, anchor:a, line:el.firstElementChild, text:el.lastElementChild, x:0, y:0});
    });
    focusLabel = -1;
    showPartInfo(-1);
    api.model = meta;
    if (api.onSelect) api.onSelect(index, meta, parts);
    if (previousFocus >= 0) showPartInfo(previousFocus);
  }

  /* ---------- 交互 ---------- */
  function pos(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, pos(e)); lastTouch = performance.now();
    if (pointers.size === 1) { const p = pos(e); dragging = { id: e.pointerId, x: p.x, y: p.y }; moved = 0; downPos = p; }
    else if (pointers.size === 2) {
      const arr = Array.from(pointers.values());
      pinch = { d0: Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y), z0: goal.dist };
      dragging = null;
    }
  }, { passive: false });
  canvas.addEventListener('pointermove', function (e) {
    if (!pointers.has(e.pointerId)) return;
    const p = pos(e); pointers.set(e.pointerId, p);
    if (pointers.size === 2 && pinch) {
      const arr = Array.from(pointers.values());
      const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (d > 10 && pinch.d0 > 10) goal.dist = clamp(pinch.z0 * pinch.d0 / d, 1.8, Math.max(15, fitDist * 1.25));
      moved += 10; return;
    }
    if (dragging && dragging.id === e.pointerId) {
      const dx = p.x - dragging.x, dy = p.y - dragging.y;
      dragging.x = p.x; dragging.y = p.y; moved += Math.abs(dx) + Math.abs(dy);
      goal.az -= dx * 0.008;
      goal.pol = clamp(goal.pol - dy * 0.006, 0.35, 1.75);
    }
  }, { passive: true });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      if (dragging && moved < 8 && downPos) {
        ndc.x = (downPos.x / W) * 2 - 1; ndc.y = -(downPos.y / H) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const hits = currentGroup ? raycaster.intersectObject(currentGroup, true) : [];
        if (hits.length) {
          // 找到离命中点最近的标签
          let best = -1, bd = 1e9;
          labelAnchors.forEach(function (a, i) {
            const d = a.distanceTo(hits[0].point);
            if (d < bd) { bd = d; best = i; }
          });
          if (best >= 0 && bd < 0.75) showPartInfo(best);
        }
      }
      dragging = null; downPos = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    goal.dist = clamp(goal.dist * (e.deltaY > 0 ? 1.09 : 0.92), 1.8, Math.max(15, fitDist * 1.25));
  }, { passive: false });

  /* ---------- 画风：精细 / 手绘彩铅水彩 ---------- */
  let modelStyle = (function () { try { return localStorage.getItem('bioatlas.modelStyle') === 'paint' ? 'paint' : 'refined'; } catch (e) { return 'refined'; } })();
  let toonGrad = null, paintCv = null, paintCtx = null, paintSrc = null, paintSrcCtx = null, paperTex = null, paperKey = '';
  const matToon = new WeakMap(), matOrig = new WeakMap();
  function toonGradient() {
    if (toonGrad) return toonGrad;
    const d = new Uint8Array([92, 150, 200, 236, 255]);
    const t = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
    return (toonGrad = t);
  }
  function applyStyleToGroup(g) {
    if (!g) return;
    g.traverse(function (o) {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const src = o.material;
      if (modelStyle === 'paint') {
        if (!matToon.has(src)) {
          const t = new THREE.MeshToonMaterial({
            color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
            map: src.map || null, gradientMap: toonGradient(),
            transparent: !!src.transparent, opacity: src.opacity != null ? src.opacity : 1,
            side: src.side, depthWrite: src.depthWrite, alphaTest: src.alphaTest || 0
          });
          matToon.set(src, t); matOrig.set(t, src);
        }
        o.material = matToon.get(src);
      } else {
        const orig = matOrig.get(src);
        if (orig) o.material = orig;
      }
    });
  }
  function syncStyle() {
    const paint = modelStyle === 'paint';
    pedestal.visible = rimRing.visible = innerRing.visible = !paint;
    renderer.toneMapping = paint ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    if (stageWrap) stageWrap.classList.toggle('style-paint', paint);
    if (paint && !paintCv && stageWrap) {
      paintCv = document.createElement('canvas');
      paintCv.className = 'model-paint-layer';
      paintCv.setAttribute('aria-hidden', 'true');
      stageWrap.appendChild(paintCv);
      paintCtx = paintCv.getContext('2d');
    }
    if (paintCv) paintCv.style.display = paint ? 'block' : 'none';
    applyStyleToGroup(currentGroup);
    redraw = true;
  }
  function setStyle(s) {
    modelStyle = s === 'paint' ? 'paint' : 'refined';
    try { localStorage.setItem('bioatlas.modelStyle', modelStyle); } catch (e) {}
    syncStyle();
  }
  api.setStyle = setStyle;
  api.style = function () { return modelStyle; };
  /* 评审智能体综合分（由 tmp/score_embed.js 注入 AGENT_SCORES） */
  api.score = function (id) { try { return (typeof AGENT_SCORES !== 'undefined' && AGENT_SCORES[id]) || null; } catch (e) { return null; } };
  function phash(x, y) { let n = (x * 374761393 + y * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
  function paperFor(pw, ph) {
    const key = pw + 'x' + ph;
    if (paperKey === key && paperTex) return paperTex;
    paperKey = key;
    const buf = new Float32Array(pw * ph * 3);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const i = (y * pw + x) * 3;
      const blot = phash(x >> 4, y >> 4) * 6 + phash(x >> 2, y >> 2) * 4;
      const grain = (phash(x, y) - 0.5) * 10;
      const vx = (x / pw - 0.5), vy = (y / ph - 0.5), vig = 1 - (vx * vx + vy * vy) * 0.16;
      buf[i] = (247 - blot * .55 + grain) * vig;
      buf[i + 1] = (240 - blot * .7 + grain) * vig;
      buf[i + 2] = (224 - blot * .9 + grain) * vig;
    }
    return (paperTex = buf);
  }
  function paintFrame() {
    if (!paintCv || !paintCtx) return;
    const cw = canvas.clientWidth || W, ch = canvas.clientHeight || H;
    if (!cw || !ch) return;
    paintCv.style.left = canvas.offsetLeft + 'px';
    paintCv.style.top = canvas.offsetTop + 'px';
    paintCv.style.width = cw + 'px';
    paintCv.style.height = ch + 'px';
    const pw = Math.max(120, Math.min(560, Math.round(cw))), ph = Math.max(90, Math.round(pw * ch / cw));
    if (paintCv.width !== pw || paintCv.height !== ph) { paintCv.width = pw; paintCv.height = ph; }
    if (!paintSrc) { paintSrc = document.createElement('canvas'); paintSrcCtx = paintSrc.getContext('2d', { willReadFrequently: true }); }
    if (paintSrc.width !== pw || paintSrc.height !== ph) { paintSrc.width = pw; paintSrc.height = ph; }
    paintSrcCtx.clearRect(0, 0, pw, ph);
    paintSrcCtx.drawImage(canvas, 0, 0, pw, ph);
    const sd = paintSrcCtx.getImageData(0, 0, pw, ph).data;
    const od = paintCtx.createImageData(pw, ph), out = od.data;
    const paper = paperFor(pw, ph);
    const n = pw * ph, lum = new Float32Array(n), alp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lum[i] = (sd[i * 4] * 0.299 + sd[i * 4 + 1] * 0.587 + sd[i * 4 + 2] * 0.114) / 255;
      alp[i] = sd[i * 4 + 3] / 255;
    }
    const inkBuf = new Float32Array(n);
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const i = y * pw + x;
        const xm = x > 0 ? i - 1 : i, xp = x < pw - 1 ? i + 1 : i, ym = y > 0 ? i - pw : i, yp = y < ph - 1 ? i + pw : i;
        const gx = (lum[xp] + alp[xp] * 0.9) - (lum[xm] + alp[xm] * 0.9);
        const gy = (lum[yp] + alp[yp] * 0.9) - (lum[ym] + alp[ym] * 0.9);
        const e = Math.sqrt(gx * gx + gy * gy);
        inkBuf[i] = Math.max(0, Math.min(1, (e - 0.032) * 4.8));
      }
    }
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const i = y * pw + x, o = i * 4, a = alp[i];
        let ink = inkBuf[i], inkN = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && xx < pw && yy >= 0 && yy < ph) { const v2 = inkBuf[yy * pw + xx]; if (v2 > inkN) inkN = v2; }
        }
        ink = Math.max(ink, inkN * 0.62);
        let R = paper[i * 3], G = paper[i * 3 + 1], B = paper[i * 3 + 2];
        if (a > 0.04) {
          const jn = (phash(x + 97, y + 53) - 0.5) * 18 + (phash(x >> 3, y >> 3) - 0.5) * 10;
          let r = (sd[o] * 1.06 + 4 + jn) * (paper[i * 3] / 255);
          let g = (sd[o + 1] * 1.06 + 4 + jn) * (paper[i * 3 + 1] / 255);
          let b = (sd[o + 2] * 1.06 + 4 + jn) * (paper[i * 3 + 2] / 255);
          const la = ink * 0.88 * Math.min(1, a * 1.4);
          r = r * (1 - la) + 58 * la; g = g * (1 - la) + 42 * la; b = b * (1 - la) + 34 * la;
          const w = a * 0.93;
          R = R * (1 - w) + r * w; G = G * (1 - w) + g * w; B = B * (1 - w) + b * w;
        }
        out[o] = R; out[o + 1] = G; out[o + 2] = B; out[o + 3] = 255;
      }
    }
    paintCtx.putImageData(od, 0, 0);
  }

  api.setActive = function (on) { active = !!on; redraw = true; if (on) resize(); };
  api.setAutoRotate = function (on) { autoRot = !!on; };
  api.autoRotate = function () { return autoRot; };
  api.models = META;
  api.select = select;
  api.resize = resize;

  /* ---------- 渲染 ---------- */
  const clock = new THREE.Clock();
  const v = new THREE.Vector3();
  let perfAcc = 0, perfN = 0;
  function frame() {
    requestAnimationFrame(frame);
    if (!active || !ready || document.hidden || picker?.classList.contains('open')) return;
    const rotating = autoRot && performance.now() - lastTouch > 3200 && pointers.size === 0;
    const moving = Math.abs(goal.az-view.az)+Math.abs(goal.pol-view.pol)+Math.abs(goal.dist-view.dist) > .00008;
    if (!redraw && !rotating && !moving && !dots) return;
    redraw = false;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (dt > 0.004 && document.visibilityState === 'visible') {
      perfAcc += dt; perfN++;
      if (perfN >= 24) {
        const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
        const CAP = HIGH_DPR ? 1.25 : 1.5;
        if (avg > 0.027 && prCap > 0.72) { prCap = Math.max(0.72, prCap - 0.14); applyPR(); }
        else if (avg < 0.019 && prCap < CAP) { prCap = Math.min(CAP, prCap + 0.07); applyPR(); }
      }
    }
    if (rotating) goal.az += dt * 0.14;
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

    if (dots) dots.forEach(function (d) {
      d.t = (d.t + dt * 0.075) % 1;
      const p = d.curve.getPointAt(d.t);
      d.m.position.copy(p);
    });

    renderer.render(scene, camera);
    if (modelStyle === 'paint') paintFrame();
    // Split projected anchors into two banks and separate callouts vertically.
    const banks = [[], []];
    for (const pin of pins) {
      v.copy(pin.anchor).project(camera);
      pin.x = (v.x * .5 + .5) * W;
      pin.y = (.5 - v.y * .5) * H;
      const visible = v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
      pin.el.style.display = visible ? '' : 'none';
      if (visible) banks[Number(pin.x > W/2)].push(pin);
    }
    const rail = Math.min(W * .5 - 80, H * .36);
    const top = H > 400 ? 82 : 54, bottom = Math.max(top, H - (H > 400 ? 108 : 68));
    banks.forEach((bank, side) => {
      bank.sort((a,b) => a.y - b.y);
      const gap = Math.min(35, (bottom - top)/Math.max(1, bank.length-1));
      let next = top;
      bank.forEach((pin, index) => {
        const y = clamp(pin.y, next, bottom - (bank.length-1-index)*gap);
        next = y + gap;
        const x = W/2 + (side ? rail : -rail);
        const dx = x-pin.x, dy = y-pin.y;
        pin.el.style.transform = 'translate('+pin.x.toFixed(1)+'px,'+pin.y.toFixed(1)+'px)';
        pin.el.classList.toggle('label-left', !side);
        pin.line.style.transform = 'rotate('+Math.atan2(dy,dx)+'rad) scaleX('+Math.hypot(dx,dy)+')';
        pin.text.style.transform = 'translate('+dx.toFixed(1)+'px,'+dy.toFixed(1)+'px)';
      });
    });
  }

  if (stageWrap && window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(stageWrap);
  else window.addEventListener('resize', resize);
  syncStyle();
  resize(); ready = true;
  // 由模型面板接入时选择首个模型，保留加载期间的搜索选择。
  frame();
}
