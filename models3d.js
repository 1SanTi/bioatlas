/* ============================================================
   models3d.js — 生物模型库（three.js 程序化建模 + 标注）
   15 个教材核心模型：动物细胞 / 植物细胞 / 叶片 / 花 / 消化 / 循环 / 神经元 / 细菌 / 病毒 / DNA / 草履虫 / 衣藻 / 酵母菌 / 水绵 / 变形虫
   ============================================================ */
import * as THREE from './vendor/three.module.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const canvas = document.getElementById('modelCanvas');
const labelsBox = document.getElementById('modelLabels');
const infoBox = document.getElementById('modelPartInfo');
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
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.4, 0.1, 60);

  scene.add(new THREE.HemisphereLight(0xe9f4ff, 0x2a221a, 1.05));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3);
  key.position.set(4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -5; key.shadow.camera.right = 5;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
  key.shadow.bias = -0.0005;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x8fb7ff, 0.7);
  fill.position.set(-5, 2.5, -4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xaef5c9, 0.85);
  rim.position.set(0, 3, -6);
  scene.add(rim);

  const stage = new THREE.Group(); scene.add(stage);
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.05, 0.16, 64),
    new THREE.MeshStandardMaterial({ color: 0x18302a, roughness: 0.55, metalness: 0.32 })
  );
  pedestal.position.y = -0.1; pedestal.receiveShadow = true; stage.add(pedestal);
  const rimRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.93, 0.028, 12, 72),
    new THREE.MeshBasicMaterial({ color: 0x5fd6a0 })
  );
  rimRing.rotation.x = Math.PI / 2; rimRing.position.y = -0.018; stage.add(rimRing);
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.64, 64),
    new THREE.MeshBasicMaterial({ color: 0x3f7a62, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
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

  BUILDERS['animal-cell'] = function (g) {
    add(g, new THREE.SphereGeometry(1.32, 48, 32), membraneMat());
    add(g, new THREE.SphereGeometry(1.24, 32, 22), cytoMat());
    // 细胞核
    const nuc = add(g, new THREE.SphereGeometry(0.46, 32, 24), nucleusMat(), 0.12, 0.12, 0.06);
    add(g, new THREE.SphereGeometry(0.17, 18, 14), S({ color: 0x52338f, roughness: 0.4 }), 0.2, 0.16, 0.3);
    add(g, new THREE.SphereGeometry(0.5, 24, 18), P({ color: 0x9b7ae0, transparent: true, opacity: 0.18, roughness: 0.2, depthWrite: false }), 0.12, 0.12, 0.06);
    // 线粒体
    [[-0.72, 0.42, 0.34, 0.6], [0.62, -0.5, 0.5, -0.8], [-0.55, -0.55, -0.32, 1.4], [0.18, 0.74, -0.55, 2.1], [0.82, 0.28, -0.2, 0.3]].forEach(function (p, i) {
      const m = add(g, new THREE.CapsuleGeometry(0.1, 0.26, 6, 14), mitoMat(), p[0], p[1], p[2]);
      m.rotation.set(0.4 + i, p[3], 0.3 + i * 0.5);
      add(m, new THREE.CapsuleGeometry(0.05, 0.2, 4, 10), S({ color: 0xf3a26b, roughness: 0.5 }), 0, 0, 0);
    });
    // 高尔基体
    for (let i = 0; i < 4; i++) {
      const t = add(g, new THREE.TorusGeometry(0.3 - i * 0.03, 0.035, 8, 24, Math.PI * 0.9), S({ color: 0xd9a441, roughness: 0.5 }), -0.58, 0.74, 0.42, Math.PI / 2, 0, 0.5);
      t.position.y = 0.74 + i * 0.06;
    }
    // 溶酶体 / 核糖体
    [[0.8, 0.5, 0.62], [0.66, -0.2, -0.7], [-0.2, -0.9, 0.58], [-0.95, 0.05, -0.42]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.075, 14, 10), S({ color: 0x7fa6e0, roughness: 0.45 }), p[0], p[1], p[2]);
    });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 0.55 + (i % 5) * 0.13, y = Math.sin(i * 1.7) * 0.75;
      add(g, new THREE.SphereGeometry(0.024, 8, 6), S({ color: 0x5c4a86, roughness: 0.6 }), Math.cos(a) * r, y, Math.sin(a) * r);
    }
    return [
      { loc: '细胞膜', desc: '位于最外层，控制物质进出细胞，具有保护作用。', p: [1.12, 0.62, 0.36] },
      { loc: '细胞质', desc: '细胞膜以内、细胞核以外的部分，能流动，是生命活动的主要场所。', p: [-0.78, 0.1, 0.9] },
      { loc: '细胞核', desc: '内含遗传物质 DNA，是细胞生命活动的控制中心。', p: [0.12, 0.42, 0.58] },
      { loc: '线粒体', desc: '呼吸作用的主要场所，把有机物中的化学能释放出来，被称为「动力车间」。', p: [-0.72, 0.6, 0.34] }
    ];
  };

  BUILDERS['plant-cell'] = function (g) {
    // 细胞壁（棱边强调）
    const wallMat = S({ color: 0x6b9a5a, roughness: 0.6, transparent: true, opacity: 0.5 });
    const wall = add(g, new THREE.BoxGeometry(2.3, 2.4, 2.0), wallMat, 0, 0, 0);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.3, 2.4, 2.0)), new THREE.LineBasicMaterial({ color: 0x9fd486 }));
    g.add(edges);
    add(g, new THREE.BoxGeometry(2.14, 2.24, 1.84), P({ color: 0xd8f0c8, roughness: 0.5, transparent: true, opacity: 0.1, depthWrite: false }));
    // 大液泡
    const vac = add(g, new THREE.SphereGeometry(0.74, 36, 26), P({ color: 0x7fc6e8, roughness: 0.1, transparent: true, opacity: 0.38, transmission: 0.3, depthWrite: false }), 0.28, 0.02, 0.02);
    vac.scale.set(0.95, 1.12, 0.9);
    // 细胞核
    add(g, new THREE.SphereGeometry(0.33, 28, 20), nucleusMat(), -0.62, -0.55, 0.2);
    add(g, new THREE.SphereGeometry(0.11, 14, 10), S({ color: 0x52338f, roughness: 0.4 }), -0.56, -0.51, 0.42);
    // 叶绿体
    [[-0.7, 0.62, 0.5, 0.4, 0.2], [-0.25, 0.85, -0.55, 0.9, 0.5], [0.62, 0.72, -0.55, 0.2, 0.1], [-0.72, -0.05, -0.6, 1.2, 0.6], [0.68, -0.72, 0.55, 0.5, 0.3], [-0.35, -0.86, 0.55, 1.6, 0.9], [0.82, 0.3, 0.58, 0.9, 0.4], [-0.78, 0.3, -0.2, 0.3, 0.7]].forEach(function (p) {
      const c = add(g, new THREE.SphereGeometry(0.15, 18, 12), S({ color: 0x3f9a4a, roughness: 0.5, emissive: 0x103d16, emissiveIntensity: 0.4 }), p[0], p[1], p[2]);
      c.scale.set(1.7, 0.65, 0.95); c.rotation.set(p[3], p[4], 0.4);
    });
    // 线粒体
    [[0.25, -0.8, -0.6], [0.45, 0.75, 0.5]].forEach(function (p) {
      add(g, new THREE.CapsuleGeometry(0.07, 0.2, 6, 12), mitoMat(), p[0], p[1], p[2], 0.5, 0.8, 0.4);
    });
    return [
      { loc: '细胞壁', desc: '位于细胞最外层，起保护和支持作用，植物细胞才有。', p: [1.15, 1.2, 1.0] },
      { loc: '液泡', desc: '内含细胞液，溶解着糖分、色素等物质；成熟植物细胞中液泡很大。', p: [0.35, 0.5, 0.45] },
      { loc: '叶绿体', desc: '光合作用的场所，把光能转化为化学能储存在有机物中。', p: [-0.25, 0.95, -0.55] },
      { loc: '细胞核', desc: '内含遗传物质，控制细胞的发育和遗传。', p: [-0.62, -0.82, 0.42] }
    ];
  };

  BUILDERS['leaf'] = function (g) {
    const W = 3.2, D = 2.0;
    const epiMat = P({ color: 0xcfe3a0, roughness: 0.45, transparent: true, opacity: 0.86 });
    // 上表皮
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
      add(g, new THREE.BoxGeometry(0.43, 0.12, 0.46), epiMat, -W / 2 + 0.25 + i * 0.46, 0.68, -D / 2 + 0.28 + j * 0.48);
    }
    // 栅栏组织
    for (let i = 0; i < 11; i++) for (let j = 0; j < 5; j++) {
      if ((i === 5 && j === 2)) continue;
      const c = add(g, new THREE.CapsuleGeometry(0.11, 0.3, 4, 10), S({ color: 0x4f9e4f, roughness: 0.55 }), -W / 2 + 0.26 + i * 0.27, 0.38, -D / 2 + 0.3 + j * 0.34);
      c.rotation.z = 0;
      for (let k = 0; k < 3; k++) add(c, new THREE.SphereGeometry(0.045, 8, 6), S({ color: 0x2f7a3a, roughness: 0.6 }), (k - 1) * 0.05, (k - 1) * 0.14, 0.06);
    }
    // 海绵组织
    for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) {
      const x = -W / 2 + 0.24 + i * 0.25 + ((i + j) % 2) * 0.06;
      const z = -D / 2 + 0.22 + j * 0.3 + ((i + j) % 2) * 0.05;
      add(g, new THREE.SphereGeometry(0.14, 14, 10), S({ color: 0x7ab85c, roughness: 0.6, transparent: true, opacity: 0.92 }), x, -0.12 + Math.sin(i + j) * 0.05, z).scale.set(1, 0.8, 1);
    }
    // 下表皮（中间留气孔）
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
      if (i === 3 && j === 1) { continue; }
      add(g, new THREE.BoxGeometry(0.43, 0.1, 0.46), epiMat, -W / 2 + 0.25 + i * 0.46, -0.62, -D / 2 + 0.28 + j * 0.48);
    }
    // 气孔（两个保卫细胞）
    const gx = -W / 2 + 0.25 + 3 * 0.46, gz = -D / 2 + 0.28 + 1 * 0.48;
    [-1, 1].forEach(function (s) {
      const gc = add(g, new THREE.TorusGeometry(0.13, 0.055, 10, 20, Math.PI), S({ color: 0x2f7a3a, roughness: 0.55 }), gx + s * 0.02, -0.64, gz);
      gc.rotation.set(Math.PI / 2, 0, s > 0 ? 0 : Math.PI);
      gc.scale.set(1, 0.5, 1);
    });
    // 叶脉（叶脉横切）
    add(g, new THREE.CylinderGeometry(0.16, 0.16, D * 0.92, 20), S({ color: 0xb58a55, roughness: 0.7 }), W / 2 - 0.28, 0.02, 0, Math.PI / 2, 0, 0);
    add(g, new THREE.CylinderGeometry(0.07, 0.07, D * 0.92, 14), S({ color: 0x7e5a33, roughness: 0.7 }), W / 2 - 0.28, 0.02, 0, Math.PI / 2, 0, 0).position.x -= 0.14;
    // 叶脉鞘
    add(g, new THREE.CylinderGeometry(0.22, 0.22, D * 0.88, 20, 1, true), P({ color: 0xd8c6a0, transparent: true, opacity: 0.3, depthWrite: false }), W / 2 - 0.28, 0.02, 0, Math.PI / 2, 0, 0);
    return [
      { loc: '上表皮', desc: '叶片上面一层排列紧密的细胞，外壁有角质层，起保护作用。', p: [-1.3, 0.82, 0.8] },
      { loc: '叶肉 · 栅栏组织', desc: '靠近上表皮，细胞呈栅栏状整齐排列，内含叶绿体多，是光合作用的主要部位。', p: [-0.9, 0.46, 0.62] },
      { loc: '叶肉 · 海绵组织', desc: '靠近下表皮，细胞排列疏松、叶绿体较少。', p: [-1.4, -0.16, -0.5] },
      { loc: '叶脉', desc: '内有导管和筛管，运输水、无机盐和有机物，并起支持作用。', p: [1.3, 0.2, 0.85] },
      { loc: '气孔', desc: '由一对保卫细胞围成，是气体进出和水分散失（蒸腾作用）的门户。', p: [gx, -0.78, gz] }
    ];
  };

  BUILDERS['flower'] = function (g) {
    // 花梗与花托
    add(g, new THREE.CylinderGeometry(0.07, 0.09, 1.1, 16), S({ color: 0x5c8a3e, roughness: 0.7 }), 0, -1.35, 0);
    add(g, new THREE.SphereGeometry(0.32, 24, 16), S({ color: 0x6f9a45, roughness: 0.65 }), 0, -0.82, 0).scale.set(1, 0.5, 1);
    // 萼片
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + 0.3;
      const se = add(g, new THREE.SphereGeometry(0.34, 20, 12), S({ color: 0x5f9440, roughness: 0.6 }), Math.cos(a) * 0.44, -0.74, Math.sin(a) * 0.44);
      se.scale.set(0.42, 0.16, 1.15); se.rotation.y = -a + Math.PI / 2; se.rotation.z = 0.5;
      se.rotation.x = 0.3;
    }
    // 花瓣（两层）
    for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + layer * 0.63;
      const p = add(g, new THREE.SphereGeometry(0.56, 24, 16), P({ color: layer ? 0xf58cb2 : 0xffb6cf, roughness: 0.35, metalness: 0.02, transparent: true, opacity: 0.9, side: THREE.DoubleSide }), Math.cos(a) * 0.62, -0.25 + layer * 0.14, Math.sin(a) * 0.62);
      p.scale.set(0.55, 0.16, 1.05); p.rotation.y = -a + Math.PI / 2; p.rotation.x = layer ? -0.55 : -0.35;
    }
    // 雄蕊
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + 0.2;
      const r0 = 0.3, r1 = 0.52;
      const fil = add(g, new THREE.CylinderGeometry(0.018, 0.024, 0.78, 8), S({ color: 0xf3e0c0, roughness: 0.55 }), Math.cos(a) * (r0 + 0.08), 0.05, Math.sin(a) * (r0 + 0.08));
      fil.rotation.set(Math.sin(a) * 0.36, 0, -Math.cos(a) * 0.36);
      const an = add(g, new THREE.SphereGeometry(0.1, 14, 10), S({ color: 0xe8c43a, roughness: 0.5, emissive: 0x4a3a00, emissiveIntensity: 0.3 }), Math.cos(a) * r1, 0.42, Math.sin(a) * r1);
      an.scale.set(1.3, 0.65, 0.8);
    }
    // 雌蕊
    add(g, new THREE.SphereGeometry(0.26, 24, 18), S({ color: 0x7fb35b, roughness: 0.5 }), 0, -0.38, 0).scale.set(1, 1.25, 1);
    add(g, new THREE.CylinderGeometry(0.06, 0.075, 0.78, 16), S({ color: 0x8fbf68, roughness: 0.5 }), 0, 0.28, 0);
    add(g, new THREE.SphereGeometry(0.13, 18, 12), S({ color: 0xe8d24a, roughness: 0.5 }), 0, 0.7, 0).scale.set(1.3, 0.55, 1.3);
    // 柱头上的花粉
    [[0.1, 0.74, 0], [-0.08, 0.74, 0.06], [0.02, 0.75, -0.08]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.035, 10, 8), S({ color: 0xffe066, roughness: 0.6 }), p[0], p[1], p[2]);
    });
    return [
      { loc: '花瓣', desc: '颜色鲜艳，吸引昆虫传粉，并保护花蕊。', p: [0.86, 0.12, 0.9] },
      { loc: '花药', desc: '内含花粉，成熟后散出花粉。', p: [0.55, 0.55, -0.32] },
      { loc: '花丝', desc: '细长，支撑花药；花药和花丝合称雄蕊。', p: [-0.42, 0.18, 0.42] },
      { loc: '柱头', desc: '雌蕊顶端，接受花粉并受刺激分泌黏液。', p: [0.08, 0.9, 0.1] },
      { loc: '花柱', desc: '连接柱头与子房，花粉管由此向下伸长。', p: [0.14, 0.5, 0.1] },
      { loc: '子房', desc: '雌蕊基部，内含胚珠；受精后发育成果实，胚珠发育成种子。', p: [-0.3, -0.48, -0.24] },
      { loc: '萼片', desc: '位于花的最外层，起保护花蕾的作用。', p: [0.62, -0.84, 0.62] }
    ];
  };

  BUILDERS['digestive'] = function (g) {
    const skin = S({ color: 0xe8a987, roughness: 0.55 });
    const deep = S({ color: 0xd17a5a, roughness: 0.6 });
    // 口腔
    add(g, new THREE.SphereGeometry(0.34, 24, 18), S({ color: 0xd98f8f, roughness: 0.5 }), 0.12, 2.05, 0).scale.set(0.9, 0.72, 0.85);
    add(g, new THREE.BoxGeometry(0.3, 0.08, 0.28), S({ color: 0xf4f0e6, roughness: 0.5 }), 0.12, 2.02, 0.27);
    // 食道
    tube(g, [[0.08, 1.82, 0], [-0.02, 1.5, 0.02], [-0.08, 1.12, 0.04], [-0.12, 0.82, 0.06]], 0.075, S({ color: 0xe6b49a, roughness: 0.55 }), 30);
    // 胃
    const st = add(g, new THREE.SphereGeometry(0.56, 32, 24), S({ color: 0xe08d68, roughness: 0.55 }), -0.36, 0.42, 0.06);
    st.scale.set(1.05, 1.15, 0.78); st.rotation.z = 0.35;
    // 肝脏
    const lv = add(g, new THREE.SphereGeometry(0.5, 30, 20), S({ color: 0x9b4f3d, roughness: 0.5 }), 0.5, 0.82, 0.02);
    lv.scale.set(1.25, 0.62, 0.82); lv.rotation.z = -0.18;
    // 胆囊
    add(g, new THREE.SphereGeometry(0.11, 16, 12), S({ color: 0x6f9b4a, roughness: 0.5 }), 0.3, 0.56, 0.26);
    // 胰腺
    const pan = add(g, new THREE.SphereGeometry(0.3, 20, 14), S({ color: 0xf0cd6e, roughness: 0.55 }), -0.05, 0.02, -0.25);
    pan.scale.set(1.6, 0.42, 0.55); pan.rotation.z = 0.3;
    // 小肠（盘曲）
    tube(g, [
      [0.0, -0.35, 0.1], [0.28, -0.6, 0.18], [0.04, -0.86, 0.22], [-0.3, -1.06, 0.16],
      [0.04, -1.26, 0.22], [0.34, -1.46, 0.16], [0.02, -1.68, 0.2], [-0.3, -1.86, 0.12], [-0.04, -2.02, 0.04]
    ], 0.115, S({ color: 0xeaa28b, roughness: 0.55 }), 80);
    // 大肠（框住小肠）
    tube(g, [
      [0.52, -1.95, -0.08], [0.58, -1.5, -0.08], [0.56, -0.95, -0.1], [0.6, -0.5, -0.1], [0.28, -0.3, -0.1],
      [-0.2, -0.3, -0.1], [-0.62, -0.48, -0.08], [-0.66, -0.95, -0.1], [-0.6, -1.5, -0.1], [-0.56, -1.9, -0.06], [-0.3, -2.1, 0]
    ], 0.145, S({ color: 0xb9795d, roughness: 0.6 }), 110);
    // 阑尾
    tube(g, [[-0.56, -1.9, -0.06], [-0.62, -2.12, -0.04], [-0.56, -2.24, 0]], 0.05, S({ color: 0xc48a6f, roughness: 0.6 }), 12);
    return [
      { loc: '口腔', desc: '咀嚼食物，唾液中的唾液淀粉酶把淀粉初步分解为麦芽糖。', p: [0.34, 2.15, 0.2] },
      { loc: '食道', desc: '通过蠕动把食团推送入胃，没有消化作用。', p: [0.06, 1.5, 0.1] },
      { loc: '胃', desc: '暂时储存食物，胃腺分泌胃液，初步消化蛋白质。', p: [-0.85, 0.52, 0.22] },
      { loc: '肝脏', desc: '人体最大的消化腺，分泌胆汁（不含消化酶）乳化脂肪。', p: [0.92, 0.94, 0.24] },
      { loc: '胰腺', desc: '分泌胰液，含消化糖类、蛋白质和脂肪的多种酶。', p: [-0.12, -0.18, -0.45] },
      { loc: '小肠', desc: '消化和吸收的主要场所，长、内表面积大、有多种消化液。', p: [0.12, -0.86, 0.35] },
      { loc: '大肠', desc: '吸收少量水、无机盐和部分维生素，形成粪便。', p: [0.76, -1.3, 0.02] }
    ];
  };

  BUILDERS['circulation'] = function (g) {
    // 心脏
    const heart = add(g, new THREE.SphereGeometry(0.42, 32, 24), S({ color: 0xc0392b, roughness: 0.4 }), 0, 0.1, 0);
    heart.scale.set(1, 1.25, 0.85);
    add(g, new THREE.SphereGeometry(0.3, 24, 18), S({ color: 0x9b2c20, roughness: 0.45 }), 0.12, 0.38, 0).scale.set(1, 0.8, 0.8);
    add(g, new THREE.SphereGeometry(0.3, 24, 18), S({ color: 0x6f5cc7, roughness: 0.45 }), -0.14, 0.4, 0).scale.set(1, 0.8, 0.8);
    // 肺
    [-1, 1].forEach(function (s) {
      const lung = add(g, new THREE.SphereGeometry(0.5, 28, 20), P({ color: 0xf2a6b8, roughness: 0.5, transparent: true, opacity: 0.9 }), s * 0.95, 1.5, 0);
      lung.scale.set(0.78, 1.16, 0.66);
    });
    // 体循环（红）与肺循环（蓝）两条闭合管路
    const redCurve = new THREE.CatmullRomCurve3([
      [0.12, 0.3, 0.1], [0.5, 0.0, 0.3], [1.15, -0.7, 0.35], [0.7, -1.6, 0.2], [0, -1.95, 0.05],
      [-0.7, -1.6, 0.2], [-1.15, -0.7, 0.35], [-0.45, 0.0, 0.15], [-0.05, 0.36, 0.05]
    ].map((a) => new THREE.Vector3(a[0], a[1], a[2])), true);
    add(g, new THREE.TubeGeometry(redCurve, 100, 0.055, 8, true), S({ color: 0xd64535, roughness: 0.45, emissive: 0x5a110a, emissiveIntensity: 0.5 }), 0, 0, 0);
    const blueCurve = new THREE.CatmullRomCurve3([
      [-0.12, 0.32, -0.15], [-0.5, 0.9, -0.35], [-1.0, 1.5, -0.2], [-0.4, 2.0, 0.0],
      [0.4, 2.0, 0.0], [1.0, 1.5, -0.2], [0.5, 0.9, -0.35], [0.05, 0.36, -0.1]
    ].map((a) => new THREE.Vector3(a[0], a[1], a[2])), true);
    add(g, new THREE.TubeGeometry(blueCurve, 90, 0.05, 8, true), S({ color: 0x3f7fc4, roughness: 0.45, emissive: 0x0f2a52, emissiveIntensity: 0.5 }), 0, 0, 0);
    // 流动的小球（动画对象）
    const dots = [];
    const dg = new THREE.SphereGeometry(0.06, 12, 10);
    for (let i = 0; i < 8; i++) {
      const dm = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: 0xff8a73 }));
      g.add(dm); dots.push({ m: dm, curve: redCurve, t: i / 8 });
      const bm = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: 0x7fc4ff }));
      g.add(bm); dots.push({ m: bm, curve: blueCurve, t: i / 8 + 0.05 });
    }
    g.userData._dots = dots;
    // 全身毛细血管（下方网状球）
    const capMat = S({ color: 0xe58070, roughness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const t = add(g, new THREE.TorusGeometry(0.32 + i * 0.1, 0.03, 8, 28), capMat, 0, -1.95, 0, Math.PI / 2 + (i - 1) * 0.3, 0, 0);
      t.scale.set(1, 1, 0.8);
    }
    return [
      { loc: '左心室', desc: '体循环的起点，收缩时把含氧丰富的动脉血泵入主动脉。', p: [0.26, 0.2, 0.32] },
      { loc: '右心室', desc: '肺循环的起点，把含氧少的静脉血泵入肺动脉。', p: [-0.28, 0.22, 0.32] },
      { loc: '肺', desc: '肺循环经过肺泡周围的毛细血管完成气体交换，静脉血变为动脉血。', p: [0.98, 1.8, 0.25] },
      { loc: '体循环', desc: '左心室 → 主动脉 → 全身毛细血管 → 上、下腔静脉 → 右心房；动脉血变为静脉血。', p: [1.28, -0.7, 0.35] },
      { loc: '肺循环', desc: '右心室 → 肺动脉 → 肺部毛细血管 → 肺静脉 → 左心房；静脉血变为动脉血。', p: [-1.15, 1.35, -0.15] },
      { loc: '全身毛细血管', desc: '与组织细胞进行物质交换，把氧和营养送到细胞，带走二氧化碳等废物。', p: [0.4, -2.2, 0.2] }
    ];
  };

  BUILDERS['neuron'] = function (g) {
    const somaMat = S({ color: 0x9b7ad6, roughness: 0.42 });
    const soma = add(g, new THREE.SphereGeometry(0.44, 32, 24), somaMat, -0.9, 0, 0);
    soma.scale.set(1.05, 1, 0.95);
    add(g, new THREE.SphereGeometry(0.18, 18, 14), S({ color: 0x5c3fa3, roughness: 0.4 }), -0.94, 0.02, 0.08);
    // 树突（多条弯曲分支）
    const dirs = [[-1, 0.8, 0.3], [-1, -0.6, 0.4], [-0.6, 0.9, -0.5], [-0.6, -0.9, -0.4], [-0.2, 0.2, 0.9], [-0.3, -0.2, -0.9], [0.4, 0.4, 0.8]];
    dirs.forEach(function (d, i) {
      const len = 0.9 + (i % 3) * 0.18;
      tube(g, [
        [-0.9 + d[0] * 0.34, d[1] * 0.24, d[2] * 0.24],
        [-0.9 + d[0] * len * 0.7, d[1] * len * 0.78, d[2] * len * 0.7],
        [-0.9 + d[0] * len, d[1] * len + 0.08, d[2] * len * 1.1]
      ], 0.055, somaMat, 20);
      add(g, new THREE.SphereGeometry(0.08, 12, 10), S({ color: 0xbb9ee8, roughness: 0.45 }), -0.9 + d[0] * len, d[1] * len + 0.08, d[2] * len * 1.1);
    });
    // 轴突（波浪延伸）
    tube(g, [
      [-0.5, 0, 0], [0.0, 0.08, 0.05], [0.5, 0.16, -0.04], [1.0, 0.1, 0.05],
      [1.5, 0.14, -0.03], [2.0, 0.1, 0.04], [2.5, 0.12, 0]
    ], 0.07, S({ color: 0x8d6cc8, roughness: 0.45 }), 90);
    // 髓鞘
    for (let i = 0; i < 5; i++) {
      const x = -0.18 + i * 0.52;
      const sh = add(g, new THREE.CylinderGeometry(0.14, 0.14, 0.34, 20), P({ color: 0xf0e2c4, roughness: 0.35, transparent: true, opacity: 0.9 }), x, 0.07 + i * 0.02, 0.01);
      sh.rotation.z = Math.PI / 2 - 0.04;
    }
    // 神经末梢
    [[2.9, 0.7, 0.4], [2.9, 0.65, -0.45], [2.85, -0.2, 0.5], [2.85, -0.35, -0.35]].forEach(function (p) {
      tube(g, [[2.5, 0.12, 0], [(2.5 + p[0]) / 2, p[1] * 0.6, p[2] * 0.6], p], 0.04, S({ color: 0x8d6cc8, roughness: 0.45 }), 16);
      add(g, new THREE.SphereGeometry(0.09, 12, 10), S({ color: 0xe8c43a, roughness: 0.5 }), p[0], p[1], p[2]);
    });
    return [
      { loc: '细胞体', desc: '神经元膨大的部分，内含细胞核，是代谢中心。', p: [-1.05, 0.42, 0.2] },
      { loc: '树突', desc: '短而分支多，接受刺激并把冲动传给细胞体。', p: [-1.75, 0.9, 0.4] },
      { loc: '轴突', desc: '较长，把神经冲动从细胞体传向其他神经元或效应器。', p: [1.35, 0.34, 0.12] },
      { loc: '髓鞘', desc: '包在轴突外面的鞘状结构，能加快冲动传导。', p: [0.35, 0.42, 0.1] },
      { loc: '神经末梢', desc: '轴突末端的分支，与下一个神经元形成突触或连接到肌肉、腺体。', p: [2.95, 0.82, 0.42] }
    ];
  };

  BUILDERS['bacterium'] = function (g) {
    const bodyMat = P({ color: 0x4fb3a3, roughness: 0.32, metalness: 0.08, transparent: true, opacity: 0.86 });
    const wallMat = P({ color: 0x8fd8cc, roughness: 0.25, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
    const body = add(g, new THREE.CapsuleGeometry(0.56, 1.6, 16, 32), bodyMat, -0.2, 0, 0, 0, 0, Math.PI / 2);
    add(g, new THREE.CapsuleGeometry(0.66, 1.6, 16, 32), wallMat, -0.2, 0, 0, 0, 0, Math.PI / 2);
    // 拟核（盘曲的遗传物质）
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      pts.push([-1.0 + t * 1.65, Math.sin(t * 18) * 0.26, Math.cos(t * 14) * 0.26]);
    }
    tube(g, pts, 0.035, S({ color: 0xffd166, roughness: 0.45, emissive: 0x4a3500, emissiveIntensity: 0.6 }), 120);
    // 核糖体/质粒
    for (let i = 0; i < 22; i++) {
      const x = -0.95 + (i * 0.37) % 1.7, a = i * 1.9;
      add(g, new THREE.SphereGeometry(0.032, 8, 6), S({ color: 0x9be0d5, roughness: 0.5 }), x, Math.sin(a) * 0.32, Math.cos(a) * 0.32);
    }
    // 鞭毛（螺旋长尾）
    for (let f = 0; f < 2; f++) {
      const fp = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        fp.push([0.95 + t * 2.0, Math.sin(t * 22 + f * 2) * 0.26, Math.cos(t * 22 + f * 2) * 0.26]);
      }
      tube(g, fp, 0.032, S({ color: 0xd7e0e6, roughness: 0.4, metalness: 0.4 }), 140);
    }
    // 菌毛
    for (let i = 0; i < 26; i++) {
      const x = -1.1 + (i * 0.29) % 1.9, a = i * 2.4 + 0.3;
      tube(g, [[x, Math.sin(a) * 0.55, Math.cos(a) * 0.55], [x, Math.sin(a) * 0.85, Math.cos(a) * 0.85]], 0.024, S({ color: 0xa8dcd4, roughness: 0.5 }), 4);
    }
    return [
      { loc: '细胞壁', desc: '细菌最外层（有些还有荚膜），主要成分是肽聚糖，起保护和支持作用。', p: [-1.25, 0.72, 0.35] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧，控制物质进出。', p: [-1.15, -0.68, 0.3] },
      { loc: '细胞质', desc: '内有核糖体等结构，是代谢的主要场所。', p: [0.25, 0.62, 0.58] },
      { loc: '拟核（DNA）', desc: '没有成形的细胞核，遗传物质集中在拟核区域。', p: [-0.16, 0.34, -0.55] },
      { loc: '鞭毛', desc: '协助细菌在液体中运动。', p: [2.55, 0.36, 0.3] },
      { loc: '荚膜', desc: '部分细菌细胞壁外的黏性物质，有保护和抵抗吞噬的作用。', p: [0.1, -0.72, -0.1] }
    ];
  };

  BUILDERS['virus'] = function (g) {
    // 噬菌体：二十面体头部 + 颈 + 尾鞘 + 基板 + 尾丝
    const headMat = P({ color: 0x7fb6e8, roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.88 });
    const head = add(g, new THREE.IcosahedronGeometry(0.64, 1), headMat, 0, 0.95, 0);
    // 头部内部 DNA
    const dnaPts = [];
    for (let i = 0; i < 40; i++) {
      const t = i / 39, a = t * Math.PI * 6;
      dnaPts.push([Math.cos(a) * 0.3 * (1 - t * 0.5), 0.95 + (t - 0.5) * 0.9, Math.sin(a) * 0.3 * (1 - t * 0.5)]);
    }
    tube(g, dnaPts, 0.035, S({ color: 0xffd166, roughness: 0.4, emissive: 0x4a3500, emissiveIntensity: 0.5 }), 130);
    // 颈
    add(g, new THREE.CylinderGeometry(0.13, 0.16, 0.18, 20), S({ color: 0x5f93c4, roughness: 0.4 }), 0, 0.22, 0);
    // 尾鞘
    add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.95, 24), S({ color: 0x9cc4e8, roughness: 0.35, metalness: 0.15 }), 0, -0.34, 0);
    for (let i = 0; i < 6; i++) add(g, new THREE.TorusGeometry(0.115, 0.022, 8, 24), S({ color: 0x6f9cc9, roughness: 0.4 }), 0, 0.05 - i * 0.165, 0, Math.PI / 2, 0, 0);
    // 基板
    add(g, new THREE.CylinderGeometry(0.26, 0.3, 0.1, 24), S({ color: 0x5f93c4, roughness: 0.4 }), 0, -0.88, 0);
    // 尾丝
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      tube(g, [[c * 0.26, -0.92, s * 0.26], [c * 0.62, -1.18, s * 0.62], [c * 0.86, -1.5, s * 0.86], [c * 0.72, -1.86, s * 0.72]], 0.03, S({ color: 0xbfd8ee, roughness: 0.45 }), 24);
    }
    return [
      { loc: '蛋白质外壳', desc: '噬菌体的头部由蛋白质外壳构成，保护内部的遗传物质。', p: [0.62, 1.35, 0.2] },
      { loc: '遗传物质', desc: '核酸（DNA 或 RNA），携带病毒的遗传信息。', p: [0.0, 1.62, 0.0] },
      { loc: '尾部', desc: '包括颈、尾鞘和基板，噬菌体靠尾部把 DNA 注入细菌体内。', p: [0.28, -0.34, 0.1] },
      { loc: '尾丝', desc: '附着在细菌表面，帮助病毒识别并侵入宿主细胞。', p: [0.85, -1.55, 0.55] }
    ];
  };

  BUILDERS['dna'] = function (g) {
    const turns = 2.3, H = 3.4, R = 0.72, N = 90;
    const s1 = [], s2 = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = t * Math.PI * 2 * turns, y = (t - 0.5) * H;
      s1.push([Math.cos(a) * R, y, Math.sin(a) * R]);
      s2.push([Math.cos(a + Math.PI) * R, y, Math.sin(a + Math.PI) * R]);
    }
    tube(g, s1, 0.085, S({ color: 0x2f9e8f, roughness: 0.3, metalness: 0.2 }), 260);
    tube(g, s2, 0.085, S({ color: 0xd06a8f, roughness: 0.3, metalness: 0.2 }), 260);
    // 碱基对
    const cols = [0xf2c94c, 0x6fa8dc, 0x93c47d, 0xe06666];
    for (let i = 3; i < N; i += 6) {
      const p = s1[i], q = s2[i];
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      const len = 2 * R;
      const m = add(g, new THREE.CylinderGeometry(0.055, 0.055, len * 0.46, 12), S({ color: cols[(i / 6) % 4], roughness: 0.5 }), md(p, q, 0.24)[0], mid[1], md(p, q, 0.24)[2]);
      // 方向朝向
      m.lookAt(new THREE.Vector3(mid[0] + (p[0] - q[0]), mid[1], mid[2] + (p[2] - q[2])));
      m.rotateX(Math.PI / 2);
      const m2 = add(g, new THREE.CylinderGeometry(0.055, 0.055, len * 0.46, 12), S({ color: cols[(i / 6 + 1) % 4], roughness: 0.5 }), md(q, p, 0.24)[0], mid[1], md(q, p, 0.24)[2]);
      m2.lookAt(new THREE.Vector3(mid[0] + (q[0] - p[0]), mid[1], mid[2] + (q[2] - p[2])));
      m2.rotateX(Math.PI / 2);
    }
    function md(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1], a[2] + (b[2] - a[2]) * k]; }
    return [
      { loc: '骨架（脱氧核糖·磷酸）', desc: '两条长链由脱氧核糖和磷酸交替连接构成，排在外侧。', p: [0.95, 0.9, 0.55] },
      { loc: '碱基对', desc: '两条链上的碱基通过氢键连接，遵循 A—T、G—C 的互补配对原则。', p: [0.0, 0.0, 0.7] }
    ];
  };


  /* ---------- 新增：按教材图示建模的微生物 / 单细胞生物（七上 第二单元 多种多样的生物） ---------- */

  BUILDERS['paramecium'] = function (g) {
    /* 草履虫：像一只倒置的草鞋，前端钝圆、后端稍尖，全身长满纤毛；
       体侧有口沟，体内有食物泡、前后两个伸缩泡和大核、小核。 */
    const body = add(g, new THREE.SphereGeometry(1, 44, 30), P({ color: 0x9fd9c9, roughness: 0.18, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
    body.scale.set(1.28, 0.55, 0.46); body.rotation.z = 0.1;
    const inner = add(g, new THREE.SphereGeometry(1, 32, 22), P({ color: 0xe6f4ec, roughness: 0.3, transparent: true, opacity: 0.16, depthWrite: false }));
    inner.scale.set(1.2, 0.49, 0.38); inner.rotation.z = 0.1;
    // 纤毛：沿体缘密排
    const cilMat = S({ color: 0xd9f2e8, roughness: 0.45 });
    for (let i = 0; i < 56; i++) {
      const t = i / 56 * Math.PI * 2;
      const x = Math.cos(t) * 1.31, y = Math.sin(t) * 0.57, z = Math.sin(t * 3) * 0.3;
      const c = add(g, new THREE.CylinderGeometry(0.014, 0.022, 0.17, 5), cilMat, x * 1.03, y * 1.03, z * 1.02);
      c.rotation.z = -t + Math.PI / 2; c.lookAt(new THREE.Vector3(x * 3, y * 3, z * 3));
      c.rotateX(Math.PI / 2);
    }
    // 口沟：体侧的一条凹槽
    const groove = add(g, new THREE.CapsuleGeometry(0.085, 0.42, 6, 14), S({ color: 0x6fae9c, roughness: 0.5 }), 0.18, -0.16, 0.36);
    groove.rotation.z = 1.12; groove.rotation.x = 0.35;
    // 食物泡
    const fv = [0.42, 0.02, 0.22], fv2 = [0.7, -0.06, 0.12], fv3 = [-0.25, -0.16, 0.28], fv4 = [-0.62, 0.1, 0.2];
    [fv, fv2, fv3, fv4].forEach(function (p, i) {
      add(g, new THREE.SphereGeometry(0.075 + (i % 2) * 0.02, 14, 10), S({ color: 0xd9a441, roughness: 0.55 }), p[0], p[1], p[2]);
    });
    // 伸缩泡：前后各一个（花环状）
    [[-0.82, 0.14], [0.66, 0.16]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.1, 16, 12), S({ color: 0x86d7ee, roughness: 0.25, transparent: true, opacity: 0.85 }), p[0], p[1], 0.1);
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2;
        add(g, new THREE.SphereGeometry(0.045, 10, 8), S({ color: 0x6fc3e0, roughness: 0.3 }), p[0] + Math.cos(a) * 0.13, p[1] + Math.sin(a) * 0.11, 0.1);
      }
    });
    // 大核、小核
    const mac = add(g, new THREE.SphereGeometry(0.3, 24, 18), S({ color: 0x8a63d2, roughness: 0.35 }), -0.02, 0.06, 0);
    mac.scale.set(1.05, 0.62, 0.5);
    add(g, new THREE.SphereGeometry(0.085, 14, 10), S({ color: 0x6a45b0, roughness: 0.4 }), 0.3, 0.12, 0.12);
    return [
      { loc: '纤毛', desc: '草履虫体表密布纤毛，靠纤毛的摆动在水中旋转前进。', p: [1.42, 0.4, 0.15] },
      { loc: '表膜', desc: '身体最外层的膜，能控制物质进出，草履虫靠它进行呼吸。', p: [-1.0, 0.56, 0.2] },
      { loc: '口沟', desc: '体侧凹陷形成的口沟，食物（细菌、单细胞藻类）由此进入体内形成食物泡。', p: [0.36, -0.34, 0.5] },
      { loc: '食物泡', desc: '食物在食物泡中被消化吸收，残渣由胞肛排出。', p: [0.76, -0.12, 0.3] },
      { loc: '伸缩泡', desc: '体内前后各有一个伸缩泡，能把体内多余的水分和废物排到体外。', p: [-0.86, 0.34, 0.2] },
      { loc: '大核（小核）', desc: '大核控制营养代谢，小核控制生殖，是草履虫的细胞核。', p: [-0.04, 0.36, 0.25] }
    ];
  };

  BUILDERS['chlamydomonas'] = function (g) {
    /* 衣藻：单细胞绿藻，卵形，前端有两根鞭毛，杯状叶绿体里有一块眼点（感光）和淀粉核。 */
    const wall = add(g, new THREE.SphereGeometry(1, 36, 26), P({ color: 0xcfe8d2, roughness: 0.16, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }));
    wall.scale.set(0.6, 0.8, 0.58);
    const cyto = add(g, new THREE.SphereGeometry(1, 28, 20), P({ color: 0xf2e4c6, roughness: 0.3, transparent: true, opacity: 0.14, depthWrite: false }));
    cyto.scale.set(0.56, 0.76, 0.54);
    // 杯状叶绿体：开口朝上的绿色杯
    const cup = add(g, new THREE.SphereGeometry(0.5, 40, 26, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.66), S({ color: 0x2f9e5b, roughness: 0.5, side: THREE.DoubleSide }), 0, -0.12, 0);
    cup.scale.set(1, 1.34, 0.9);
    const cupIn = add(g, new THREE.SphereGeometry(0.45, 32, 22, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.62), S({ color: 0x4bb86b, roughness: 0.5, side: THREE.DoubleSide }), 0, -0.1, 0);
    cupIn.scale.set(1, 1.3, 0.86);
    // 细胞核
    add(g, new THREE.SphereGeometry(0.16, 20, 16), S({ color: 0x8a63d2, roughness: 0.35 }), 0, 0.04, 0.06);
    // 眼点
    add(g, new THREE.SphereGeometry(0.075, 16, 12), S({ color: 0xe2483a, roughness: 0.35, emissive: 0x5a120c, emissiveIntensity: 0.5 }), 0.38, 0.3, 0.3);
    // 淀粉核
    add(g, new THREE.SphereGeometry(0.1, 16, 12), S({ color: 0xf3e2a9, roughness: 0.5 }), 0.05, -0.52, 0.05);
    // 两根鞭毛
    [-1, 1].forEach(function (side) {
      const pts = [];
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        pts.push([side * (0.1 + t * 0.34 + Math.sin(t * 6) * 0.08), 0.72 + t * 0.95, Math.sin(t * 7 + side) * 0.12]);
      }
      tube(g, pts, 0.022, S({ color: 0xe8f4ec, roughness: 0.4 }), 60);
    });
    return [
      { loc: '鞭毛', desc: '前端的两根鞭毛摆动，使衣藻能在水中游动。', p: [0.5, 1.55, 0.1] },
      { loc: '眼点', desc: '叶绿体前端的一颗红色小点，能感受光线强弱，使衣藻向光亮处游动。', p: [0.46, 0.38, 0.34] },
      { loc: '叶绿体', desc: '杯状叶绿体，是衣藻进行光合作用的场所。', p: [-0.42, -0.36, 0.3] },
      { loc: '细胞核', desc: '位于杯状叶绿体的开口处，内含遗传物质。', p: [0.06, 0.3, 0.2] },
      { loc: '细胞壁', desc: '最外层的细胞壁，起保护和支持作用。', p: [-0.56, 0.44, 0.2] }
    ];
  };

  BUILDERS['yeast'] = function (g) {
    /* 酵母菌：单细胞真菌，卵圆形；有细胞壁、细胞膜、细胞核和液泡，环境适宜时会长出芽体进行出芽生殖。 */
    const wall = add(g, new THREE.SphereGeometry(1, 36, 26), P({ color: 0xdcb96e, roughness: 0.3, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }));
    wall.scale.set(0.62, 0.78, 0.62);
    const mem = add(g, new THREE.SphereGeometry(1, 28, 20), P({ color: 0xf2d79a, roughness: 0.25, transparent: true, opacity: 0.22, depthWrite: false }));
    mem.scale.set(0.58, 0.74, 0.58);
    // 细胞核
    add(g, new THREE.SphereGeometry(0.2, 22, 16), S({ color: 0x8a63d2, roughness: 0.35 }), -0.12, 0.08, 0.02);
    // 液泡
    add(g, new THREE.SphereGeometry(0.26, 22, 16), P({ color: 0x8fd3ee, roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false }), 0.18, -0.16, 0.1);
    // 营养颗粒
    [[-0.3, -0.3, 0.15], [-0.24, 0.38, 0.2], [0.3, 0.26, 0.2], [0.04, -0.48, 0.1], [0.32, -0.44, 0.12]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(0.055, 12, 8), S({ color: 0xf3e2a9, roughness: 0.5 }), p[0], p[1], p[2]);
    });
    // 芽体（出芽生殖）
    const bud = add(g, new THREE.SphereGeometry(1, 26, 18), P({ color: 0xdcb96e, roughness: 0.3, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }), 0.66, 0.46, 0.05);
    bud.scale.set(0.3, 0.36, 0.3);
    add(g, new THREE.SphereGeometry(0.11, 14, 10), S({ color: 0x8a63d2, roughness: 0.35 }), 0.68, 0.48, 0.06);
    // 芽颈
    add(g, new THREE.CylinderGeometry(0.14, 0.18, 0.16, 18), S({ color: 0xd7b56a, roughness: 0.4 }), 0.44, 0.33, 0.03, 0, 0, -0.72);
    return [
      { loc: '细胞壁', desc: '酵母菌最外层的细胞壁，起保护和支持作用。', p: [-0.62, 0.5, 0.2] },
      { loc: '细胞膜', desc: '紧贴细胞壁内侧，控制物质进出细胞。', p: [0.5, -0.3, 0.36] },
      { loc: '细胞核', desc: '酵母菌是单细胞真菌，有成形的细胞核，属于真核生物。', p: [-0.26, 0.36, 0.24] },
      { loc: '液泡', desc: '细胞质中的液泡，储存水分和营养物质。', p: [0.3, -0.24, 0.36] },
      { loc: '芽体', desc: '条件适宜时，酵母菌从母体上长出芽体进行出芽生殖。', p: [0.84, 0.72, 0.2] }
    ];
  };

  BUILDERS['spirogyra'] = function (g) {
    /* 水绵：淡绿色丝状藻类，体细胞圆柱形连成丝；细胞内有一条带状、螺旋盘绕的叶绿体。 */
    const wallMat = P({ color: 0xbfe3c8, roughness: 0.18, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const segMat = S({ color: 0x7fbf93, roughness: 0.5 });
    [-0.86, 0, 0.86].forEach(function (x) {
      const cell = add(g, new THREE.CylinderGeometry(0.4, 0.4, 0.84, 30, 1, true), wallMat, x, 0, 0, 0, 0, Math.PI / 2);
      cell.castShadow = false;
    });
    [-1.3, -0.43, 0.43, 1.3].forEach(function (x) {
      add(g, new THREE.CylinderGeometry(0.4, 0.4, 0.045, 30), segMat, x, 0, 0, 0, 0, Math.PI / 2);
    });
    // 带状螺旋叶绿体：绕圆柱一圈圈盘上去
    const pts = [];
    const turns = 3.4;
    for (let i = 0; i <= 150; i++) {
      const t = i / 150;
      const x = -1.16 + t * 2.32;
      const a = t * Math.PI * 2 * turns;
      pts.push([x, Math.cos(a) * 0.31, Math.sin(a) * 0.31]);
    }
    tube(g, pts, 0.078, S({ color: 0x3fae5d, roughness: 0.45 }), 300);
    // 淀粉粒（叶绿体上的小亮点）
    for (let i = 0; i <= 150; i += 15) {
      const p = pts[i];
      add(g, new THREE.SphereGeometry(0.042, 10, 8), S({ color: 0xf3e2a9, roughness: 0.5 }), p[0], p[1] * 1.02, p[2] * 1.02);
    }
    // 细胞核（每节一个）
    [-0.86, 0, 0.86].forEach(function (x) {
      add(g, new THREE.SphereGeometry(0.1, 14, 10), S({ color: 0x8a63d2, roughness: 0.35 }), x, 0, 0);
    });
    // 细胞质丝
    [-0.86, 0, 0.86].forEach(function (x) {
      add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.7, 8), S({ color: 0xd8efdc, roughness: 0.5 }), x, 0, 0);
    });
    return [
      { loc: '带状叶绿体', desc: '水绵细胞里有一条带状的叶绿体，呈螺旋形盘绕在细胞质中，是它进行光合作用的场所。', p: [0.42, 0.44, 0.3] },
      { loc: '细胞壁', desc: '每个细胞外面都有细胞壁，起保护和支持作用。', p: [-1.3, 0.36, 0.2] },
      { loc: '细胞核', desc: '每个细胞都有一个细胞核，位于细胞中央。', p: [-0.86, 0.26, 0.2] },
      { loc: '淀粉粒', desc: '叶绿体上分布着淀粉粒，是光合作用产生的淀粉储存处。', p: [0.05, -0.42, 0.3] }
    ];
  };

  BUILDERS['amoeba'] = function (g) {
    /* 变形虫：单细胞动物，身体没有固定形状，伸出伪足运动和摄食；体内有细胞核、食物泡等。 */
    const skin = P({ color: 0x9fd8c2, roughness: 0.18, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    const core = P({ color: 0xe8f6ee, roughness: 0.3, transparent: true, opacity: 0.14, depthWrite: false });
    const blob = add(g, new THREE.SphereGeometry(1, 32, 24), skin, 0, 0, 0);
    blob.scale.set(0.84, 0.66, 0.74);
    [[0.62, 0.36, 0.05, 0.62, 0.34, 0.34, 0.5], [-0.72, 0.1, 0.1, 0.62, 0.36, 0.36, -0.35], [-0.2, -0.56, 0.1, 0.36, 0.62, 0.34, 0.2], [0.24, 0.52, -0.2, 0.4, 0.5, 0.34, -0.4]].forEach(function (p) {
      const l = add(g, new THREE.SphereGeometry(1, 26, 18), skin, p[0], p[1], p[2]);
      l.scale.set(p[3], p[4], p[5]); l.rotation.z = p[6];
      const c = add(g, new THREE.SphereGeometry(1, 22, 16), core, p[0] * 0.92, p[1] * 0.92, p[2] * 0.9);
      c.scale.set(p[3] * 0.84, p[4] * 0.84, p[5] * 0.84);
    });
    const inr = add(g, new THREE.SphereGeometry(1, 26, 18), core, 0, 0, 0);
    inr.scale.set(0.78, 0.6, 0.68);
    // 细胞核
    add(g, new THREE.SphereGeometry(0.25, 24, 18), S({ color: 0x8a63d2, roughness: 0.35 }), 0.02, 0.06, 0.06);
    // 食物泡
    [[0.34, -0.28, 0.24, 0.1], [-0.36, 0.22, 0.36, 0.08], [0.1, 0.32, 0.34, 0.07]].forEach(function (p) {
      add(g, new THREE.SphereGeometry(p[3], 14, 10), S({ color: 0xd9a441, roughness: 0.55 }), p[0], p[1], p[2]);
    });
    // 伸缩泡
    add(g, new THREE.SphereGeometry(0.13, 16, 12), S({ color: 0x86d7ee, roughness: 0.25, transparent: true, opacity: 0.85 }), 0.05, -0.05, 0.38);
    return [
      { loc: '伪足', desc: '变形虫伸出伪足，既能靠它运动，也能把食物包围起来形成食物泡。', p: [0.92, 0.56, 0.2] },
      { loc: '细胞膜', desc: '最外层是细胞膜，能变形、控制物质进出。', p: [-0.86, 0.32, 0.3] },
      { loc: '细胞核', desc: '体内有一个细胞核，控制着细胞的各项生命活动。', p: [0.06, 0.32, 0.3] },
      { loc: '食物泡', desc: '食物泡在细胞质中慢慢移动，里面的食物被消化吸收。', p: [0.42, -0.3, 0.36] }
    ];
  };

  /* ============================================================
     模型目录（教材对应）
     ============================================================ */
  const META = [
    { id: 'animal-cell', name: '动物细胞', cat: '细胞', icon: '🧫', book: '七上 · 第二单元 第一章', desc: '动物细胞的基本结构：细胞膜、细胞质、细胞核和线粒体。与植物细胞相比，没有细胞壁、液泡和叶绿体。' },
    { id: 'plant-cell', name: '植物细胞', cat: '细胞', icon: '🌿', book: '七上 · 第二单元 第一章', desc: '植物细胞具有细胞壁、细胞膜、细胞质、细胞核、液泡和叶绿体，是进行光合作用的基本单位。' },
    { id: 'leaf', name: '叶片的结构', cat: '植物', icon: '🍃', book: '七下 · 第三单元 第二章', desc: '叶片由表皮、叶肉（栅栏组织、海绵组织）和叶脉组成，气孔是气体交换和水分散失的门户。' },
    { id: 'flower', name: '花的结构', cat: '植物', icon: '🌸', book: '七下 · 第三单元 第一章', desc: '一朵花由萼片、花瓣、雄蕊（花药、花丝）和雌蕊（柱头、花柱、子房）构成。' },
    { id: 'digestive', name: '人体消化系统', cat: '人体', icon: '🍽️', book: '七下 · 第四单元 第二章', desc: '消化道（口腔→咽→食道→胃→小肠→大肠→肛门）和消化腺（唾液腺、肝脏、胰腺等）协同完成消化和吸收。' },
    { id: 'circulation', name: '血液循环', cat: '人体', icon: '🫀', book: '七下 · 第四单元 第四章', desc: '心脏是血液循环的动力器官。体循环和肺循环同时进行，在心脏处连通，共同完成物质运输。' },
    { id: 'neuron', name: '神经元', cat: '人体', icon: '🧠', book: '八上 · 第四单元 第六章', desc: '神经元是神经系统结构和功能的基本单位，由细胞体、树突和轴突组成，能接受刺激、产生并传导兴奋。' },
    { id: 'bacterium', name: '细菌', cat: '微生物', icon: '🦠', book: '七上 · 第二单元 第三章', desc: '细菌是单细胞生物，有细胞壁、细胞膜、细胞质，但没有成形的细胞核，属于原核生物；有些有荚膜和鞭毛。' },
    { id: 'paramecium', name: '草履虫', cat: '微生物', icon: '🦠', book: '七上 · 第二单元 第二章', desc: '草履虫是单细胞动物，身体像倒置的草鞋，靠纤毛摆动旋转前进；通过口沟摄食形成食物泡，体内有前后两个伸缩泡和细胞核。' },
    { id: 'chlamydomonas', name: '衣藻', cat: '微生物', icon: '🟢', book: '七上 · 第二单元 第一章', desc: '衣藻是单细胞绿藻，卵形，前端有两根鞭毛，杯状叶绿体中进行光合作用，叶绿体上有眼点和淀粉核。' },
    { id: 'yeast', name: '酵母菌', cat: '微生物', icon: '🍞', book: '七上 · 第二单元 第三章', desc: '酵母菌是单细胞真菌，有细胞壁、细胞膜、细胞核和液泡；条件适宜时长出芽体进行出芽生殖，常用于蒸馒头和酿酒。' },
    { id: 'spirogyra', name: '水绵', cat: '微生物', icon: '🌿', book: '七上 · 第二单元 第一章', desc: '水绵是多细胞丝状绿藻，每个细胞里有一条带状、螺旋盘绕的叶绿体，常生活在池塘等淡水中。' },
    { id: 'amoeba', name: '变形虫', cat: '微生物', icon: '🦠', book: '七上 · 第二单元 第二章', desc: '变形虫是单细胞动物，身体没有固定形状，靠伸出伪足运动和摄食；体内有细胞核、食物泡和伸缩泡。' },
    { id: 'virus', name: '病毒', cat: '微生物', icon: '🧬', book: '七上 · 第二单元 第三章', desc: '病毒没有细胞结构，由蛋白质外壳和内部的遗传物质组成，只能寄生在活细胞内生活。' },
    { id: 'dna', name: 'DNA 双螺旋', cat: '遗传', icon: '🧬', book: '八下 · 第六单元 第二章', desc: 'DNA 分子由两条长链盘旋成双螺旋结构，碱基通过氢键按 A—T、G—C 互补配对。' }
  ];

  /* ---------- 相机、交互与标签 ---------- */
  const target = new THREE.Vector3(0, 0.8, 0);
  const goal = { az: 0.5, pol: 1.15, dist: 5 };
  const view = { az: goal.az, pol: goal.pol, dist: goal.dist };
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pointers = new Map();
  let dragging = null, pinch = null, moved = 0, downPos = null;
  let active = false, ready = false, lastTouch = 0, autoRot = true;
  let currentGroup = null, currentModel = null, labelEls = [], labelAnchors = [], dots = null;
  let stageWrap = canvas.parentElement, W = 1, H = 1;
  let focusLabel = -1;

  function applyPR() {
    if (!renderer) return;
    const dpr = window.devicePixelRatio || 1;
    let pr = Math.min(dpr, prCap);
    if (W * H * pr * pr > 1.9e6) pr = Math.sqrt(1.9e6 / Math.max(1, W * H));
    pr = Math.max(0.7, Math.round(pr * 100) / 100);
    if (pr !== lastPR) { lastPR = pr; renderer.setPixelRatio(pr); }
  }
  function resize() {
    if (!stageWrap) return;
    W = stageWrap.clientWidth || 600; H = stageWrap.clientHeight || 420;
    applyPR();
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.fov = W / H < 1 ? 42 : 34;
    camera.updateProjectionMatrix();
  }

  function clearLabels() {
    if (labelsBox) labelsBox.innerHTML = '';
    labelEls = []; labelAnchors = [];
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

  function select(index) {
    const meta = META[index]; if (!meta) return;
    api.current = index; currentModel = meta;
    if (currentGroup) { stage.remove(currentGroup); currentGroup.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }
    const g = new THREE.Group();
    const builder = BUILDERS[meta.id];
    const parts = builder ? builder(g) : [];
    // 居中并放在底座上
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    g.position.set(-center.x, -box.min.y + 0.16, -center.z);
    stage.add(g); currentGroup = g;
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
    const maxDim = Math.max(size.x, size.y, size.z);
    goal.dist = clamp(maxDim * 2.35 + 1.15, 2.6, 13);
    goal.pol = 1.16; goal.az = 0.52;
    // 标签
    clearLabels();
    parts.forEach(function (p, i) {
      const a = new THREE.Vector3(p.p[0] + g.position.x, p.p[1] + g.position.y, p.p[2] + g.position.z);
      labelAnchors.push(a);
      const el = document.createElement('button');
      el.className = 'ml';
      el.innerHTML = '<i></i><span>' + p.loc + '</span>';
      el.addEventListener('click', function (e) { e.stopPropagation(); showPartInfo(i); });
      if (labelsBox) labelsBox.appendChild(el);
      labelEls.push(el);
    });
    focusLabel = -1;
    showPartInfo(-1);
    api.model = meta;
    if (api.onSelect) api.onSelect(index, meta, parts);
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
      if (d > 10 && pinch.d0 > 10) goal.dist = clamp(pinch.z0 * pinch.d0 / d, 1.8, 15);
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
    goal.dist = clamp(goal.dist * (e.deltaY > 0 ? 1.09 : 0.92), 1.8, 15);
  }, { passive: false });

  api.setActive = function (on) { active = !!on; if (on) resize(); };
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
    if (!active || !ready) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (dt > 0.004 && document.visibilityState === 'visible') {
      perfAcc += dt; perfN++;
      if (perfN >= 24) {
        const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
        const CAP = HIGH_DPR ? 1.25 : 1.5;
        if (avg > 0.027 && prCap > 0.72) { prCap = Math.max(0.72, prCap - 0.14); applyPR(); }
        else if (avg < 0.019 && prCap < CAP) { prCap = Math.min(CAP, prCap + 0.07); applyPR(); }
      }
    }
    if (autoRot && performance.now() - lastTouch > 3200 && pointers.size === 0) goal.az += dt * 0.16;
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
    if (currentGroup) currentGroup.position.y = (currentGroup.userData._baseY == null ? currentGroup.userData._baseY = currentGroup.position.y : currentGroup.userData._baseY) + Math.sin(t * 1.4) * 0.03;
    if (dots) dots.forEach(function (d) {
      d.t = (d.t + dt * 0.075) % 1;
      const p = d.curve.getPointAt(d.t);
      d.m.position.copy(p);
    });
    if (rimRing) rimRing.material.color.setHSL(0.41 + Math.sin(t * 0.5) * 0.015, 0.48, 0.56);
    renderer.render(scene, camera);
    // 更新标签屏幕坐标
    for (let i = 0; i < labelEls.length; i++) {
      const el = labelEls[i], a = labelAnchors[i];
      v.copy(a).project(camera);
      const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
      const visible = v.z < 1 && x > -10 && x < W + 10 && y > -10 && y < H + 10;
      el.style.display = visible ? '' : 'none';
      el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    }
  }

  if (stageWrap && window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(stageWrap);
  else window.addEventListener('resize', resize);
  resize(); ready = true;
  select(0);
  frame();
}
