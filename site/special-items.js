// =============================================================================
// THPT NGUYEN TRAI 3D - SPECIAL SANDBOX 3D PROPS, FOOD & VEHICLES (Three.js r170)
// Instant synchronous procedural fallbacks + async GLB upgrades via GLTFLoader:
//   - preloadModels()           : Async preloads CC0/CC-BY GLBs from /assets/models/
//   - getModelStatus()          : Returns load status per model ('idle'|'loading'|'ready'|'error')
//   - createAK47()              : ~0.86m, +Z barrel, grip at (0,0,0), muzzleAnchor, setRecoil(v)
//   - createLighter()           : ~0.11m, y=0 base, flameAnchor, light, setLit(bool), setActive(bool)
//   - createLamborghini(color)  : ~4.4m, y=0 wheels, +Z, LAMBO_COLORS, setNitro(bool), setHeadlights(bool)
//   - createTank()              : ~4.9m, y=0 tracks, +Z, userData.turret, muzzleAnchor, triggerPuff, setRecoil
//   - createFoodProp(kind)      : 'bread' | 'rice' | 'tea' handheld props for FPV
// =============================================================================

import { GLTFLoader } from './vendor/GLTFLoader.js';

export const LAMBO_COLORS = {
  yellow: 0xf5b800,
  red: 0xd91e26,
  green: 0x52c41a,
  black: 0x1b1f28,
  white: 0xf2f5fa
};

const MODEL_URLS = {
  ak47: '/assets/models/ak47.glb',
  tank: '/assets/models/tank.glb',
  lambo: '/assets/models/lambo.glb',
  lighter: '/assets/models/lighter.glb',
  bread: '/assets/models/bread.glb',
  tea: '/assets/models/tea.glb'
};

function makeWoodTexture(T) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7a4420';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.22) * 0.5 + Math.cos(y * 0.53) * 0.5;
    ctx.fillStyle = wave > 0 ? 'rgba(52, 24, 8, 0.20)' : 'rgba(154, 96, 48, 0.14)';
    ctx.fillRect(0, y, 128, 1.5);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  return tex;
}

function makeBrushedMetalTexture(T) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d9a84e';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    const alpha = ((y * 17) % 11) / 110;
    ctx.fillStyle = y % 4 === 0 ? `rgba(255, 240, 195, ${alpha})` : `rgba(110, 75, 20, ${alpha})`;
    ctx.fillRect(0, y, 128, 1);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  return tex;
}

function makeCarbonTexture(T) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 4) {
    for (let x = 0; x < 64; x += 4) {
      ctx.fillStyle = ((x + y) / 4) % 2 === 0 ? '#232833' : '#12151a';
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function setShadow(obj, cast = true, receive = true) {
  obj.castShadow = cast;
  obj.receiveShadow = receive;
  return obj;
}

function setShadowTree(root, cast = true, receive = true) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
  return root;
}

function wrapAngle(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function resolveLamboColor(name) {
  const k = String(name || 'yellow').toLowerCase();
  return LAMBO_COLORS[k] ?? LAMBO_COLORS.yellow;
}

function disposeGroupMeshes(root) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') {
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

function createFlameRig(T) {
  const flameRoot = new T.Group();
  flameRoot.name = 'lighter_flame';

  const outerFlameGeo = new T.ConeGeometry(0.017, 0.070, 12);
  outerFlameGeo.translate(0, 0.035, 0);
  const outerFlameMat = new T.MeshStandardMaterial({
    color: 0xff6e1a,
    emissive: 0xff5a0c,
    emissiveIntensity: 3.6,
    transparent: true,
    opacity: 0.84,
    roughness: 0.2,
    depthWrite: false
  });
  const outerFlame = new T.Mesh(outerFlameGeo, outerFlameMat);
  flameRoot.add(outerFlame);

  const midFlameGeo = new T.ConeGeometry(0.012, 0.050, 12);
  midFlameGeo.translate(0, 0.025, 0);
  const midFlameMat = new T.MeshStandardMaterial({
    color: 0xffd54f,
    emissive: 0xffbe24,
    emissiveIntensity: 4.5,
    transparent: true,
    opacity: 0.94,
    roughness: 0.15,
    depthWrite: false
  });
  const midFlame = new T.Mesh(midFlameGeo, midFlameMat);
  flameRoot.add(midFlame);

  const blueCoreGeo = new T.SphereGeometry(0.0085, 10, 10);
  blueCoreGeo.scale(1, 1.45, 1);
  blueCoreGeo.translate(0, 0.011, 0);
  const blueCoreMat = new T.MeshStandardMaterial({
    color: 0x6ac4ff,
    emissive: 0x3b9eff,
    emissiveIntensity: 3.8,
    transparent: true,
    opacity: 0.96,
    roughness: 0.1,
    depthWrite: false
  });
  const blueCore = new T.Mesh(blueCoreGeo, blueCoreMat);
  flameRoot.add(blueCore);

  const haloMat = new T.MeshBasicMaterial({
    color: 0xff9f40,
    transparent: true,
    opacity: 0.26,
    blending: T.AdditiveBlending,
    depthWrite: false
  });
  const halo = new T.Mesh(new T.SphereGeometry(0.038, 10, 10), haloMat);
  halo.position.set(0, 0.028, 0);
  flameRoot.add(halo);

  return {
    flameRoot,
    outerFlame,
    midFlame,
    blueCore,
    outerFlameMat,
    midFlameMat,
    blueCoreMat,
    haloMat
  };
}

function createExhaustFlamePair(T) {
  const pair = new T.Group();
  pair.name = 'lambo_nitro_flames';
  pair.visible = false;

  const outerMat = new T.MeshBasicMaterial({
    color: 0x4cc9ff,
    transparent: true,
    opacity: 0.85,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  });
  const innerMat = new T.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.92,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  });

  const outerGeo = new T.ConeGeometry(0.065, 0.65, 12, 1, true);
  outerGeo.translate(0, -0.325, 0);
  outerGeo.rotateX(Math.PI / 2);

  const innerGeo = new T.ConeGeometry(0.036, 0.40, 10, 1, true);
  innerGeo.translate(0, -0.20, 0);
  innerGeo.rotateX(Math.PI / 2);

  const cones = [];
  for (const ex of [-0.23, 0.23]) {
    const holder = new T.Group();
    holder.position.set(ex, 0.28, -2.18);
    const outer = new T.Mesh(outerGeo, outerMat);
    const inner = new T.Mesh(innerGeo, innerMat);
    holder.add(outer, inner);
    pair.add(holder);
    cones.push(holder);
  }
  return { pair, cones };
}

function createPuffPool(T) {
  const puffGroup = new T.Group();
  puffGroup.name = 'tank_puff_pool';
  puffGroup.visible = false;

  const smokeGeo = new T.SphereGeometry(0.18, 10, 8);
  const confettiGeo = new T.BoxGeometry(0.06, 0.06, 0.015);
  const confettiPalette = [0xff4d6d, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xf72585, 0xffffff];
  const puffParticles = [];

  for (let i = 0; i < 10; i++) {
    const mat = new T.MeshBasicMaterial({
      color: 0xf4f7fb,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const mesh = new T.Mesh(smokeGeo, mat);
    puffGroup.add(mesh);
    puffParticles.push({
      kind: 'smoke',
      mesh,
      mat,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: (Math.random() - 0.5) * 3
    });
  }
  for (let i = 0; i < 18; i++) {
    const mat = new T.MeshBasicMaterial({
      color: confettiPalette[i % confettiPalette.length],
      transparent: true,
      opacity: 0,
      side: T.DoubleSide
    });
    const mesh = new T.Mesh(confettiGeo, mat);
    puffGroup.add(mesh);
    puffParticles.push({
      kind: 'confetti',
      mesh,
      mat,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: (Math.random() - 0.5) * 14
    });
  }

  return { puffGroup, puffParticles };
}

export function createSpecialItemsFactory(T) {
  let woodTex = null;
  let brassTex = null;
  let carbonTex = null;

  const modelStatus = {
    ak47: 'idle',
    tank: 'idle',
    lambo: 'idle',
    lighter: 'idle',
    bread: 'idle',
    tea: 'idle'
  };
  const modelCache = {};
  const pendingUpgrades = {};
  const lamboTexCache = new Map();
  let preloadPromise = null;
  let loaderInstance = null;

  function getWoodTex() {
    if (!woodTex) woodTex = makeWoodTexture(T);
    return woodTex;
  }
  function getBrassTex() {
    if (!brassTex) brassTex = makeBrushedMetalTexture(T);
    return brassTex;
  }
  function getCarbonTex() {
    if (!carbonTex) carbonTex = makeCarbonTexture(T);
    return carbonTex;
  }

  function getLoader() {
    if (!loaderInstance) {
      loaderInstance = new GLTFLoader();
    }
    return loaderInstance;
  }

  function onModelReady(key, cb) {
    if (modelCache[key]) {
      cb(modelCache[key]);
      return;
    }
    if (!pendingUpgrades[key]) pendingUpgrades[key] = [];
    pendingUpgrades[key].push(cb);
    if (!preloadPromise && typeof window !== 'undefined') {
      preloadModels();
    }
  }

  function loadOneModel(key, url) {
    if (modelCache[key]) {
      modelStatus[key] = 'ready';
      return Promise.resolve(modelCache[key]);
    }
    modelStatus[key] = 'loading';
    return new Promise((resolve) => {
      try {
        getLoader().load(
          url,
          (gltf) => {
            modelCache[key] = gltf;
            modelStatus[key] = 'ready';
            const cbs = pendingUpgrades[key];
            if (cbs && cbs.length) {
              pendingUpgrades[key] = [];
              for (const fn of cbs) {
                try { fn(gltf); } catch (_) { /* keep procedural fallback */ }
              }
            }
            resolve(gltf);
          },
          undefined,
          () => {
            modelStatus[key] = 'error';
            resolve(null);
          }
        );
      } catch (_) {
        modelStatus[key] = 'error';
        resolve(null);
      }
    });
  }

  function preloadModels() {
    if (preloadPromise) return preloadPromise;
    if (typeof window === 'undefined' && typeof fetch === 'undefined') {
      return Promise.resolve(getModelStatus());
    }
    const tasks = Object.entries(MODEL_URLS).map(([key, url]) => loadOneModel(key, url));
    preloadPromise = Promise.all(tasks).then(() => getModelStatus());
    return preloadPromise;
  }

  function getModelStatus() {
    return { ...modelStatus };
  }

  // Recolors ONLY the yellow-orange painted body panels of lambo.glb diffuse texture,
  // preserving carbon trim, grilles, tires, headlights, and ambient shading.
  function getTintedLamboTexture(srcTex, hexColor) {
    if (!srcTex || !srcTex.image || typeof document === 'undefined') return srcTex;
    if (hexColor === LAMBO_COLORS.yellow) return srcTex;
    if (lamboTexCache.has(hexColor)) return lamboTexCache.get(hexColor);

    const img = srcTex.image;
    const w = Math.min(1024, img.naturalWidth || img.width || 512);
    const h = Math.min(1024, img.naturalHeight || img.height || 512);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const target = new T.Color(hexColor);
      const tr = target.r;
      const tg = target.g;
      const tb = target.b;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Saturated yellow-orange paint pixels in Aventador diffuse map
        if (r > 110 && g > 65 && b < 95 && (r - b) > 55) {
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 215;
          const shade = Math.min(1.22, Math.max(0.18, lum));
          data[i] = Math.min(255, Math.round(tr * 255 * shade));
          data[i + 1] = Math.min(255, Math.round(tg * 255 * shade));
          data[i + 2] = Math.min(255, Math.round(tb * 255 * shade));
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch (_) {
      return srcTex;
    }

    const outTex = new T.CanvasTexture(canvas);
    outTex.colorSpace = srcTex.colorSpace || T.SRGBColorSpace;
    outTex.flipY = srcTex.flipY;
    outTex.wrapS = srcTex.wrapS;
    outTex.wrapT = srcTex.wrapT;
    outTex.needsUpdate = true;
    lamboTexCache.set(hexColor, outTex);
    return outTex;
  }

  // ---------------------------------------------------------------------------
  // 1. AK-47 (~0.86m long, +Z barrel, pistol grip near (0,0,0))
  // ---------------------------------------------------------------------------
  function buildProceduralAK47() {
    const proc = new T.Group();
    proc.name = 'ak47_procedural';

    const woodMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: getWoodTex(),
      roughness: 0.56,
      metalness: 0.04
    });
    const receiverMat = new T.MeshStandardMaterial({
      color: 0x2b3038,
      metalness: 0.78,
      roughness: 0.36
    });
    const dustMat = new T.MeshStandardMaterial({
      color: 0x343a44,
      metalness: 0.80,
      roughness: 0.32
    });
    const steelMat = new T.MeshStandardMaterial({
      color: 0x1e232a,
      metalness: 0.86,
      roughness: 0.28
    });
    const boltMat = new T.MeshStandardMaterial({
      color: 0x9aa3b0,
      metalness: 0.90,
      roughness: 0.22
    });
    const magMat = new T.MeshStandardMaterial({
      color: 0x242931,
      metalness: 0.75,
      roughness: 0.38
    });

    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      setShadow(m, cast, true);
      proc.add(m);
      return m;
    };

    const addCyl = (rt, rb, len, seg, mat, x, y, z, rx = Math.PI / 2, ry = 0, rz = 0, cast = true) => {
      const m = new T.Mesh(new T.CylinderGeometry(rt, rb, len, seg), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      setShadow(m, cast, true);
      proc.add(m);
      return m;
    };

    const grip = addBox(0.028, 0.105, 0.038, woodMat, 0, 0, 0, 0.28, 0, 0);
    grip.name = 'ak_grip';
    addBox(0.030, 0.012, 0.040, steelMat, 0, -0.048, -0.014, 0.28, 0, 0, false);

    addBox(0.010, 0.004, 0.056, steelMat, 0, 0.028, 0.038, 0, 0, 0, false);
    addBox(0.010, 0.026, 0.004, steelMat, 0, 0.040, 0.064, -0.22, 0, 0, false);
    addBox(0.005, 0.022, 0.006, steelMat, 0, 0.045, 0.036, 0.35, 0, 0, false);

    addBox(0.036, 0.052, 0.224, receiverMat, 0, 0.082, 0.050);
    addBox(0.030, 0.012, 0.220, steelMat, 0, 0.054, 0.050, 0, 0, 0, false);
    addBox(0.005, 0.010, 0.068, steelMat, 0.020, 0.084, 0.022, -0.08, 0, 0, false);

    addCyl(0.018, 0.018, 0.214, 12, dustMat, 0, 0.109, 0.048, Math.PI / 2, 0, 0, true);
    for (let i = 0; i < 5; i++) {
      addBox(0.033, 0.005, 0.009, dustMat, 0, 0.125, -0.028 + i * 0.032, 0, 0, 0, false);
    }

    addBox(0.008, 0.016, 0.065, boltMat, 0.017, 0.102, 0.082, 0, 0, 0, false);
    addBox(0.022, 0.008, 0.011, boltMat, 0.026, 0.103, 0.060, 0, 0, 0, false);

    const stockShape = new T.Shape();
    stockShape.moveTo(-0.062, 0.108);
    stockShape.lineTo(-0.335, 0.082);
    stockShape.lineTo(-0.335, -0.024);
    stockShape.lineTo(-0.240, -0.004);
    stockShape.lineTo(-0.062, 0.055);
    stockShape.closePath();
    const stockGeo = new T.ExtrudeGeometry(stockShape, {
      depth: 0.030,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2
    });
    stockGeo.translate(0, 0, -0.015);
    stockGeo.rotateY(-Math.PI / 2);
    proc.add(setShadow(new T.Mesh(stockGeo, woodMat), true, true));

    addBox(0.034, 0.110, 0.008, steelMat, 0, 0.029, -0.339);
    addBox(0.006, 0.012, 0.016, steelMat, 0, -0.006, -0.275, 0, 0, 0, false);

    const magSegs = [
      { y: 0.034, z: 0.112, rx: 0.10, h: 0.054 },
      { y: -0.014, z: 0.124, rx: 0.25, h: 0.054 },
      { y: -0.062, z: 0.144, rx: 0.42, h: 0.054 },
      { y: -0.106, z: 0.172, rx: 0.58, h: 0.050 }
    ];
    for (const seg of magSegs) {
      addBox(0.026, seg.h, 0.062, magMat, 0, seg.y, seg.z, seg.rx, 0, 0);
      addBox(0.030, seg.h * 0.78, 0.011, steelMat, 0, seg.y, seg.z + 0.004, seg.rx, 0, 0, false);
    }
    addBox(0.029, 0.009, 0.068, steelMat, 0, -0.128, 0.186, 0.58, 0, 0, false);

    addBox(0.028, 0.022, 0.036, steelMat, 0, 0.122, 0.174);
    addBox(0.016, 0.008, 0.032, steelMat, 0, 0.135, 0.176, -0.12, 0, 0, false);

    addBox(0.036, 0.034, 0.146, woodMat, 0, 0.082, 0.238);
    addCyl(0.016, 0.016, 0.138, 10, woodMat, 0, 0.114, 0.236, Math.PI / 2, 0, 0, true);
    addBox(0.038, 0.044, 0.014, steelMat, 0, 0.095, 0.314);

    addCyl(0.010, 0.010, 0.155, 10, steelMat, 0, 0.116, 0.242, Math.PI / 2, 0, 0, false);
    addBox(0.018, 0.036, 0.024, steelMat, 0, 0.104, 0.336, 0.38, 0, 0);

    addCyl(0.0095, 0.0105, 0.330, 12, steelMat, 0, 0.094, 0.326, Math.PI / 2, 0, 0);
    addCyl(0.0032, 0.0032, 0.290, 8, steelMat, 0, 0.077, 0.308, Math.PI / 2, 0, 0, false);

    addBox(0.016, 0.034, 0.022, steelMat, 0, 0.106, 0.456);
    for (const sx of [-0.008, 0.008]) {
      addBox(0.0035, 0.020, 0.014, steelMat, sx, 0.128, 0.456, 0, 0, sx > 0 ? -0.14 : 0.14, false);
    }
    addCyl(0.0018, 0.0018, 0.015, 6, steelMat, 0, 0.126, 0.456, 0, 0, 0, false);

    const muzzle = addCyl(0.0115, 0.0115, 0.036, 12, steelMat, 0, 0.094, 0.502, Math.PI / 2, 0, 0);
    muzzle.rotation.z = 0.04;
    const muzzleCollar = addCyl(0.0128, 0.0115, 0.012, 12, steelMat, 0, 0.094, 0.515, Math.PI / 2 + 0.32, 0, 0, false);
    muzzleCollar.castShadow = true;

    return proc;
  }

  function createAK47() {
    const group = new T.Group();
    group.name = 'special_ak47';

    const recoilPivot = new T.Group();
    recoilPivot.name = 'ak47_recoil_pivot';
    group.add(recoilPivot);

    const muzzleAnchor = new T.Object3D();
    muzzleAnchor.name = 'ak47_muzzle_anchor';
    muzzleAnchor.position.set(0, 0.094, 0.522);
    recoilPivot.add(muzzleAnchor);

    let procVisual = buildProceduralAK47();
    recoilPivot.add(procVisual);

    let recoil = 0;
    let recoilLastSetAt = 0;

    function setRecoil(v = 0) {
      recoil = Math.max(0, Math.min(1, Number(v) || 0));
      recoilLastSetAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      recoilPivot.position.z = -0.055 * recoil;
      recoilPivot.position.y = 0.012 * recoil;
      recoilPivot.rotation.x = -0.13 * recoil;
    }

    function update(dt = 0.016) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (recoil > 0.0005 && now - recoilLastSetAt > 20) {
        const safeDt = Math.max(0, Math.min(0.1, dt));
        recoil *= Math.exp(-safeDt * 18);
        if (recoil < 0.001) recoil = 0;
        recoilPivot.position.z = -0.055 * recoil;
        recoilPivot.position.y = 0.012 * recoil;
        recoilPivot.rotation.x = -0.13 * recoil;
      }
    }

    onModelReady('ak47', (gltf) => {
      const modelRoot = gltf.scene.clone(true);
      const wrap = new T.Group();
      wrap.name = 'ak47_glb';

      // Align barrel (-X in raw GLB) to +Z
      modelRoot.rotation.y = Math.PI / 2;
      wrap.add(modelRoot);
      wrap.updateMatrixWorld(true);

      const rawBox = new T.Box3().setFromObject(wrap);
      const rawSize = rawBox.getSize(new T.Vector3());
      const scale = rawSize.z > 0 ? 0.86 / rawSize.z : 0.0846;
      modelRoot.scale.setScalar(scale);
      wrap.updateMatrixWorld(true);

      // Anchor pistol grip (Base_3) near (0,0,0)
      let gripObj = null;
      let barrelObj = null;
      modelRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mName = String(obj.material?.name || '').toLowerCase();
          if (obj.material && !obj.material.userData?.akTuned) {
            obj.material = obj.material.clone();
            if (mName.includes('wood')) {
              obj.material.roughness = 0.52;
              obj.material.metalness = 0.05;
            } else {
              obj.material.roughness = 0.34;
              obj.material.metalness = 0.78;
            }
            obj.material.userData = { ...obj.material.userData, akTuned: true };
          }
          if (obj.name === 'Base_3') gripObj = obj;
          if (obj.name === 'Front_2') barrelObj = obj;
        }
      });

      if (gripObj) {
        const gBox = new T.Box3().setFromObject(gripObj);
        const gCenter = gBox.getCenter(new T.Vector3());
        modelRoot.position.set(-gCenter.x, -gCenter.y, -gCenter.z);
      } else {
        const center = rawBox.getCenter(new T.Vector3()).multiplyScalar(scale);
        modelRoot.position.set(-center.x, -center.y + 0.025, -center.z + 0.15);
      }
      wrap.updateMatrixWorld(true);

      if (barrelObj) {
        const bBox = new T.Box3().setFromObject(barrelObj);
        const bCenter = bBox.getCenter(new T.Vector3());
        muzzleAnchor.position.set(bCenter.x, bCenter.y, bBox.max.z + 0.008);
      } else {
        const normBox = new T.Box3().setFromObject(wrap);
        muzzleAnchor.position.set(0, normBox.max.y * 0.78, normBox.max.z);
      }

      if (procVisual) {
        recoilPivot.remove(procVisual);
        disposeGroupMeshes(procVisual);
        procVisual = null;
      }
      recoilPivot.add(wrap);
    });

    group.userData.muzzleAnchor = muzzleAnchor;
    group.userData.setRecoil = setRecoil;

    return { group, muzzleAnchor, setRecoil, update };
  }

  // ---------------------------------------------------------------------------
  // 2. Zippo / Metal Lighter (~0.11m tall, base at y=0, flameAnchor + light)
  // ---------------------------------------------------------------------------
  function buildProceduralLighter() {
    const model = new T.Group();
    model.name = 'lighter_procedural';

    const brassMat = new T.MeshPhysicalMaterial({
      color: 0xffffff,
      map: getBrassTex(),
      metalness: 0.88,
      roughness: 0.22,
      clearcoat: 0.35,
      clearcoatRoughness: 0.2
    });
    const chromeMat = new T.MeshStandardMaterial({
      color: 0xd8e0ea,
      metalness: 0.90,
      roughness: 0.20
    });
    const darkHoleMat = new T.MeshStandardMaterial({
      color: 0x16191e,
      metalness: 0.4,
      roughness: 0.85
    });
    const wheelMat = new T.MeshStandardMaterial({
      color: 0xc48f34,
      metalness: 0.85,
      roughness: 0.34
    });
    const wickMat = new T.MeshStandardMaterial({
      color: 0xf4f0e4,
      roughness: 0.92
    });

    const bodyShape = new T.Shape();
    const hw = 0.026, hd = 0.011, r = 0.004;
    bodyShape.moveTo(-hw + r, -hd);
    bodyShape.lineTo(hw - r, -hd);
    bodyShape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    bodyShape.lineTo(hw, hd - r);
    bodyShape.quadraticCurveTo(hw, hd, hw - r, hd);
    bodyShape.lineTo(-hw + r, hd);
    bodyShape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    bodyShape.lineTo(-hw, -hd + r);
    bodyShape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

    const lowerGeo = new T.ExtrudeGeometry(bodyShape, {
      depth: 0.064,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2
    });
    lowerGeo.rotateX(-Math.PI / 2);
    lowerGeo.translate(0, 0.002, 0);
    model.add(setShadow(new T.Mesh(lowerGeo, brassMat), true, true));

    const hinge = new T.Mesh(new T.CylinderGeometry(0.0042, 0.0042, 0.020, 10), brassMat);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(0, 0.066, -0.013);
    model.add(hinge);

    const lidPivot = new T.Group();
    lidPivot.position.set(0, 0.066, -0.013);
    lidPivot.rotation.x = -(105 * Math.PI) / 180;
    model.add(lidPivot);

    const lidGeo = new T.ExtrudeGeometry(bodyShape, {
      depth: 0.030,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2
    });
    lidGeo.rotateX(-Math.PI / 2);
    lidGeo.translate(0, 0.001, 0.013);
    lidPivot.add(setShadow(new T.Mesh(lidGeo, brassMat), true, true));

    const insertBase = new T.Mesh(new T.BoxGeometry(0.048, 0.008, 0.020), chromeMat);
    insertBase.position.set(0, 0.066, 0);
    model.add(insertBase);

    const chimneyGroup = new T.Group();
    chimneyGroup.position.set(0, 0.082, 0.002);
    model.add(chimneyGroup);

    const wallSideGeo = new T.BoxGeometry(0.0025, 0.024, 0.016);
    for (const sx of [-0.0105, 0.0105]) {
      const wall = new T.Mesh(wallSideGeo, chromeMat);
      wall.position.set(sx, 0, 0);
      chimneyGroup.add(wall);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const hole = new T.Mesh(new T.CylinderGeometry(0.0018, 0.0018, 0.0032, 8), darkHoleMat);
          hole.rotation.z = Math.PI / 2;
          hole.position.set(sx, -0.005 + row * 0.009, -0.0045 + col * 0.0045);
          chimneyGroup.add(hole);
        }
      }
    }
    const frontWall = new T.Mesh(new T.BoxGeometry(0.022, 0.022, 0.0025), chromeMat);
    frontWall.position.set(0, -0.001, 0.0075);
    chimneyGroup.add(frontWall);
    const backWall = new T.Mesh(new T.BoxGeometry(0.022, 0.022, 0.0025), chromeMat);
    backWall.position.set(0, -0.001, -0.0075);
    chimneyGroup.add(backWall);

    const flintWheel = new T.Mesh(new T.CylinderGeometry(0.0068, 0.0068, 0.0075, 14), wheelMat);
    flintWheel.rotation.z = Math.PI / 2;
    flintWheel.position.set(0, 0.077, -0.014);
    model.add(flintWheel);

    const camArm = new T.Mesh(new T.BoxGeometry(0.0075, 0.014, 0.005), chromeMat);
    camArm.position.set(0, 0.072, -0.009);
    model.add(camArm);

    const wick = new T.Mesh(new T.CylinderGeometry(0.002, 0.0024, 0.018, 8), wickMat);
    wick.position.set(0, 0.088, 0.002);
    model.add(wick);

    return { model, lidPivot, flintWheel };
  }

  function createLighter() {
    const group = new T.Group();
    group.name = 'special_lighter';

    const flameAnchor = new T.Object3D();
    flameAnchor.name = 'lighter_flame_anchor';
    flameAnchor.position.set(0, 0.094, 0.002);
    group.add(flameAnchor);

    const flame = createFlameRig(T);
    flameAnchor.add(flame.flameRoot);

    const light = new T.PointLight(0xff9636, 0, 9.0, 1.65);
    light.position.set(0, 0.145, 0.09);
    light.castShadow = false;
    group.add(light);

    let procRef = buildProceduralLighter();
    group.add(procRef.model);

    let glbWheel = null;
    let glbCap = null;
    let active = true;
    let capOpenAmt = 1;
    let flarePulse = 0;

    function setLit(flag) {
      const next = !!flag;
      if (next && !active) {
        flarePulse = 1.0;
        if (glbWheel) glbWheel.rotation.z += Math.PI * 0.7;
      }
      active = next;
      flame.flameRoot.visible = active;
      if (!active) light.intensity = 0;
    }

    function setActive(flag) {
      setLit(flag);
    }

    function triggerFlare() {
      flarePulse = 1.0;
      if (glbWheel) glbWheel.rotation.z += Math.PI * 0.65;
    }

    function update(t = 0, isNight = false) {
      const targetCap = active ? 1 : 0;
      capOpenAmt += (targetCap - capOpenAmt) * 0.22;
      if (procRef?.lidPivot) {
        procRef.lidPivot.rotation.x = -(105 * Math.PI * capOpenAmt) / 180;
      }
      if (glbCap) {
        glbCap.rotation.z = -0.14 * capOpenAmt;
      }

      if (flarePulse > 0.001) {
        flarePulse *= 0.88;
        if (flarePulse < 0.005) flarePulse = 0;
      }

      if (!active) {
        light.intensity = 0;
        return;
      }

      const n1 = Math.sin(t * 17.3);
      const n2 = Math.sin(t * 29.7 + 1.1);
      const n3 = Math.cos(t * 43.1 + 0.4);
      const flicker = 0.88 + (n1 * 0.065 + n2 * 0.045 + n3 * 0.03);
      const swayX = Math.sin(t * 9.5) * 0.07 + Math.cos(t * 15.2) * 0.04;
      const swayZ = Math.cos(t * 11.1) * 0.06 + Math.sin(t * 19.4) * 0.03;
      const flareScale = 1 + flarePulse * 0.55;

      flame.flameRoot.rotation.set(swayX, 0, swayZ);
      flame.outerFlame.scale.set((0.95 + n2 * 0.08) * flareScale, (0.94 + n1 * 0.16) * flareScale, (0.95 + n3 * 0.08) * flareScale);
      flame.midFlame.scale.set((0.96 + n3 * 0.06) * flareScale, (0.96 + n2 * 0.12) * flareScale, (0.96 + n1 * 0.06) * flareScale);
      flame.blueCore.scale.setScalar((0.95 + n1 * 0.05) * (1 + flarePulse * 0.25));

      const glowBoost = (isNight ? 1.35 : 0.95) * (1 + flarePulse * 0.65);
      flame.outerFlameMat.emissiveIntensity = 3.6 * flicker * glowBoost;
      flame.midFlameMat.emissiveIntensity = 4.6 * flicker * glowBoost;
      flame.blueCoreMat.emissiveIntensity = 3.8 * glowBoost;
      flame.haloMat.opacity = (isNight ? 0.30 : 0.14) * flicker * (1 + flarePulse * 0.6);

      light.intensity = (isNight ? 2.25 : 0.95) * flicker * (1 + flarePulse * 0.5);
    }

    onModelReady('lighter', (gltf) => {
      const modelRoot = gltf.scene.clone(true);
      const wrap = new T.Group();
      wrap.name = 'lighter_glb';
      wrap.add(modelRoot);
      wrap.updateMatrixWorld(true);

      const rawBox = new T.Box3().setFromObject(wrap);
      const rawSize = rawBox.getSize(new T.Vector3());
      const scale = rawSize.y > 0 ? 0.11 / rawSize.y : 0.00053;
      modelRoot.scale.setScalar(scale);
      wrap.updateMatrixWorld(true);

      const scaledBox = new T.Box3().setFromObject(wrap);
      const center = scaledBox.getCenter(new T.Vector3());
      modelRoot.position.set(-center.x, -scaledBox.min.y, -center.z);
      wrap.updateMatrixWorld(true);

      let capBox = null;
      modelRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.material) {
            const matName = obj.material.name;
            obj.material = obj.material.clone();
            if (matName === 'Mat.1') {
              obj.material.metalness = 0.88;
              obj.material.roughness = 0.22;
            } else if (matName === 'Mat.2') {
              obj.material.metalness = 0.55;
              obj.material.roughness = 0.26;
            } else if (matName === 'Mat') {
              obj.material.metalness = 0.32;
              obj.material.roughness = 0.28;
            } else {
              obj.material.metalness = 0.45;
              obj.material.roughness = 0.42;
            }
          }
          if (obj.name === 'lighter_cap') {
            glbCap = obj;
            capBox = new T.Box3().setFromObject(obj);
          } else if (obj.name === 'lighter_wheel') {
            glbWheel = obj;
          }
        }
      });

      if (capBox) {
        const capCenter = capBox.getCenter(new T.Vector3());
        flameAnchor.position.set(capCenter.x, capBox.max.y - 0.003, capCenter.z);
      } else {
        flameAnchor.position.set(0.0058, 0.106, 0);
      }
      light.position.set(flameAnchor.position.x, flameAnchor.position.y + 0.05, flameAnchor.position.z + 0.08);

      if (procRef) {
        group.remove(procRef.model);
        disposeGroupMeshes(procRef.model);
        procRef = null;
      }
      group.add(wrap);
    });

    group.userData.flameAnchor = flameAnchor;
    group.userData.setLit = setLit;

    return { group, light, flameAnchor, setLit, setActive, triggerFlare, update };
  }

  // ---------------------------------------------------------------------------
  // 3. Lamborghini Aventador (~4.4m long, wheels grounded at y=0, facing +Z)
  // ---------------------------------------------------------------------------
  function buildProceduralLambo(initialHex) {
    const proc = new T.Group();
    proc.name = 'lambo_procedural';

    const paintMat = new T.MeshPhysicalMaterial({
      color: initialHex,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      metalness: 0.55,
      roughness: 0.16
    });
    const carbonMat = new T.MeshPhysicalMaterial({
      color: 0xffffff,
      map: getCarbonTex(),
      metalness: 0.25,
      roughness: 0.40,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22
    });
    const matteTrimMat = new T.MeshStandardMaterial({ color: 0x15181e, metalness: 0.25, roughness: 0.78 });
    const glassMat = new T.MeshPhysicalMaterial({
      color: 0x0b121c,
      metalness: 0.10,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.80
    });
    const alloyMat = new T.MeshStandardMaterial({ color: 0xd6dde6, metalness: 0.92, roughness: 0.16 });
    const chromeMat = new T.MeshStandardMaterial({ color: 0xe6ecf4, metalness: 0.95, roughness: 0.10 });
    const tireMat = new T.MeshStandardMaterial({ color: 0x16191f, roughness: 0.88, metalness: 0.05 });
    const caliperMat = new T.MeshStandardMaterial({ color: 0xd91e26, metalness: 0.35, roughness: 0.35 });
    const engineAmberMat = new T.MeshStandardMaterial({ color: 0xd98a2b, metalness: 0.72, roughness: 0.28 });
    const headLedMat = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f9ff, emissiveIntensity: 0.7, roughness: 0.12 });
    const tailLedMat = new T.MeshStandardMaterial({ color: 0xff2228, emissive: 0xff1a22, emissiveIntensity: 0.75, roughness: 0.15 });

    const chassis = new T.Group();
    proc.add(chassis);

    const hullShape = new T.Shape();
    hullShape.moveTo(2.16, 0.20);
    hullShape.lineTo(2.18, 0.36);
    hullShape.lineTo(1.76, 0.56);
    hullShape.lineTo(1.06, 0.67);
    hullShape.lineTo(0.24, 1.09);
    hullShape.lineTo(-0.44, 1.11);
    hullShape.lineTo(-1.82, 0.86);
    hullShape.lineTo(-2.14, 0.78);
    hullShape.lineTo(-2.12, 0.22);
    hullShape.lineTo(2.16, 0.20);
    hullShape.closePath();

    const hullGeo = new T.ExtrudeGeometry(hullShape, {
      depth: 1.34,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    hullGeo.translate(0, 0, -0.67);
    hullGeo.rotateY(-Math.PI / 2);
    chassis.add(setShadow(new T.Mesh(hullGeo, paintMat), true, true));

    const sidePodShape = new T.Shape();
    sidePodShape.moveTo(2.08, 0.22);
    sidePodShape.lineTo(2.08, 0.38);
    sidePodShape.lineTo(1.74, 0.64);
    sidePodShape.lineTo(1.36, 0.78);
    sidePodShape.lineTo(0.86, 0.73);
    sidePodShape.lineTo(-0.56, 0.76);
    sidePodShape.lineTo(-1.02, 0.88);
    sidePodShape.lineTo(-2.06, 0.78);
    sidePodShape.lineTo(-2.06, 0.22);
    sidePodShape.lineTo(-1.70, 0.22);
    sidePodShape.absarc(-1.34, 0.34, 0.38, Math.PI + 0.32, -0.32, true);
    sidePodShape.lineTo(1.00, 0.22);
    sidePodShape.absarc(1.36, 0.34, 0.38, Math.PI + 0.32, -0.32, true);
    sidePodShape.lineTo(2.08, 0.22);
    sidePodShape.closePath();

    const sidePodGeo = new T.ExtrudeGeometry(sidePodShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    sidePodGeo.translate(0, 0, -0.11);
    sidePodGeo.rotateY(-Math.PI / 2);

    for (const sx of [-1, 1]) {
      const sidePod = setShadow(new T.Mesh(sidePodGeo, paintMat), true, true);
      sidePod.position.x = sx * 0.86;
      chassis.add(sidePod);

      const intakeHousing = new T.Mesh(new T.BoxGeometry(0.14, 0.28, 0.42), matteTrimMat);
      intakeHousing.position.set(sx * 0.88, 0.56, -0.58);
      intakeHousing.rotation.y = sx * 0.16;
      chassis.add(intakeHousing);

      const intakeFin = new T.Mesh(new T.BoxGeometry(0.15, 0.03, 0.34), paintMat);
      intakeFin.position.set(sx * 0.92, 0.56, -0.58);
      intakeFin.rotation.y = sx * 0.12;
      chassis.add(intakeFin);

      for (const wz of [1.36, -1.34]) {
        const well = new T.Mesh(new T.CylinderGeometry(0.37, 0.37, 0.22, 16, 1, false, 0, Math.PI), matteTrimMat);
        well.rotation.z = Math.PI / 2;
        well.position.set(sx * 0.72, 0.34, wz);
        chassis.add(well);
      }

      const stalk = new T.Mesh(new T.BoxGeometry(0.14, 0.028, 0.045), carbonMat);
      stalk.position.set(sx * 0.94, 0.76, 0.64);
      stalk.rotation.z = sx * 0.22;
      chassis.add(stalk);
      const mirrorCap = new T.Mesh(new T.BoxGeometry(0.14, 0.068, 0.095), paintMat);
      mirrorCap.position.set(sx * 1.02, 0.79, 0.61);
      mirrorCap.rotation.y = sx * -0.20;
      chassis.add(setShadow(mirrorCap, true, true));

      const skirt = new T.Mesh(new T.BoxGeometry(0.16, 0.055, 1.94), carbonMat);
      skirt.position.set(sx * 0.93, 0.16, 0.01);
      chassis.add(setShadow(skirt, true, true));

      const hoodVent = new T.Mesh(new T.BoxGeometry(0.28, 0.025, 0.34), matteTrimMat);
      hoodVent.position.set(sx * 0.34, 0.62, 1.40);
      hoodVent.rotation.x = 0.18;
      chassis.add(hoodVent);
    }

    const floorPan = new T.Mesh(new T.BoxGeometry(1.76, 0.06, 4.18), matteTrimMat);
    floorPan.position.set(0, 0.15, 0.0);
    chassis.add(floorPan);

    const splitter = new T.Mesh(new T.BoxGeometry(1.94, 0.042, 0.38), carbonMat);
    splitter.position.set(0, 0.135, 2.04);
    chassis.add(setShadow(splitter, true, true));
    for (const sx of [-0.96, 0.96]) {
      const endplate = new T.Mesh(new T.BoxGeometry(0.032, 0.11, 0.32), carbonMat);
      endplate.position.set(sx, 0.18, 2.02);
      chassis.add(endplate);
    }
    const frontGrille = new T.Mesh(new T.BoxGeometry(1.28, 0.14, 0.14), matteTrimMat);
    frontGrille.position.set(0, 0.25, 2.13);
    chassis.add(frontGrille);

    const canopyShape = new T.Shape();
    canopyShape.moveTo(1.04, 0.68);
    canopyShape.lineTo(0.25, 1.10);
    canopyShape.lineTo(-0.42, 1.115);
    canopyShape.lineTo(-0.90, 0.94);
    canopyShape.lineTo(-0.90, 0.72);
    canopyShape.lineTo(1.04, 0.68);
    canopyShape.closePath();

    const canopyGeo = new T.ExtrudeGeometry(canopyShape, {
      depth: 1.38,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    canopyGeo.translate(0, 0, -0.69);
    canopyGeo.rotateY(-Math.PI / 2);
    chassis.add(new T.Mesh(canopyGeo, glassMat));

    for (const sx of [-0.34, 0.34]) {
      const seat = new T.Mesh(new T.BoxGeometry(0.38, 0.42, 0.36), matteTrimMat);
      seat.position.set(sx, 0.64, -0.10);
      seat.rotation.x = -0.22;
      chassis.add(seat);
    }

    const engineBay = new T.Mesh(new T.BoxGeometry(0.92, 0.14, 1.05), matteTrimMat);
    engineBay.position.set(0, 0.76, -1.16);
    chassis.add(engineBay);

    for (const sx of [-0.18, 0.18]) {
      const valveCover = new T.Mesh(new T.BoxGeometry(0.18, 0.09, 0.76), engineAmberMat);
      valveCover.position.set(sx, 0.81, -1.16);
      chassis.add(valveCover);
    }
    const plenum = new T.Mesh(new T.BoxGeometry(0.16, 0.10, 0.72), carbonMat);
    plenum.position.set(0, 0.83, -1.16);
    chassis.add(plenum);

    for (let i = 0; i < 5; i++) {
      const louver = new T.Mesh(new T.BoxGeometry(0.94 - i * 0.03, 0.024, 0.13), carbonMat);
      louver.position.set(0, 0.93 - i * 0.022, -0.76 - i * 0.21);
      louver.rotation.x = -0.24;
      chassis.add(setShadow(louver, true, false));
    }

    const rearGrille = new T.Mesh(new T.BoxGeometry(1.76, 0.26, 0.08), matteTrimMat);
    rearGrille.position.set(0, 0.56, -2.14);
    chassis.add(rearGrille);

    const diffuserBase = new T.Mesh(new T.BoxGeometry(1.72, 0.11, 0.24), carbonMat);
    diffuserBase.position.set(0, 0.18, -2.06);
    chassis.add(diffuserBase);
    for (const fx of [-0.62, -0.22, 0.22, 0.62]) {
      const fin = new T.Mesh(new T.BoxGeometry(0.032, 0.15, 0.26), carbonMat);
      fin.position.set(fx, 0.19, -2.07);
      chassis.add(fin);
    }

    for (const ex of [-0.30, -0.17, 0.17, 0.30]) {
      const pipe = new T.Mesh(new T.CylinderGeometry(0.044, 0.044, 0.14, 14), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.28, -2.16);
      chassis.add(pipe);
    }

    const wingBlade = new T.Mesh(new T.BoxGeometry(1.88, 0.034, 0.26), carbonMat);
    wingBlade.position.set(0, 1.07, -1.96);
    wingBlade.rotation.x = 0.08;
    chassis.add(setShadow(wingBlade, true, true));
    for (const sx of [-0.94, 0.94]) {
      const wingTip = new T.Mesh(new T.BoxGeometry(0.024, 0.11, 0.30), paintMat);
      wingTip.position.set(sx, 1.06, -1.96);
      chassis.add(wingTip);
    }
    for (const px of [-0.46, 0.46]) {
      const pylon = new T.Mesh(new T.BoxGeometry(0.032, 0.25, 0.14), carbonMat);
      pylon.position.set(px, 0.94, -1.92);
      pylon.rotation.x = 0.22;
      chassis.add(pylon);
    }

    for (const sx of [-1, 1]) {
      const housing = new T.Mesh(new T.BoxGeometry(0.32, 0.09, 0.18), matteTrimMat);
      housing.position.set(sx * 0.66, 0.45, 1.98);
      housing.rotation.set(0.28, sx * -0.18, 0);
      chassis.add(housing);

      const stem = new T.Mesh(new T.BoxGeometry(0.15, 0.022, 0.03), headLedMat);
      stem.position.set(sx * 0.64, 0.46, 2.07);
      stem.rotation.set(0.22, sx * -0.22, sx * 0.12);
      chassis.add(stem);

      const armTop = new T.Mesh(new T.BoxGeometry(0.11, 0.018, 0.03), headLedMat);
      armTop.position.set(sx * 0.74, 0.48, 2.02);
      armTop.rotation.set(0.22, sx * -0.35, sx * 0.42);
      chassis.add(armTop);

      const armBot = new T.Mesh(new T.BoxGeometry(0.11, 0.018, 0.03), headLedMat);
      armBot.position.set(sx * 0.74, 0.43, 2.03);
      armBot.rotation.set(0.22, sx * -0.35, sx * -0.35);
      chassis.add(armBot);
    }

    const tailBar = new T.Mesh(new T.BoxGeometry(1.52, 0.026, 0.03), tailLedMat);
    tailBar.position.set(0, 0.69, -2.16);
    chassis.add(tailBar);
    for (const sx of [-1, 1]) {
      const tailEnd = new T.Mesh(new T.BoxGeometry(0.16, 0.038, 0.035), tailLedMat);
      tailEnd.position.set(sx * 0.76, 0.70, -2.155);
      tailEnd.rotation.z = sx * 0.25;
      chassis.add(tailEnd);
    }

    const WHEEL_RADIUS = 0.34;
    const steerPivots = [];
    const wheelSpins = [];

    function buildWheel(x, z, width, isFront) {
      const pivot = new T.Group();
      pivot.position.set(x, WHEEL_RADIUS, z);
      proc.add(pivot);

      const spin = new T.Group();
      pivot.add(spin);

      const tire = new T.Mesh(new T.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, width, 24), tireMat);
      tire.rotation.z = Math.PI / 2;
      setShadow(tire, true, true);
      spin.add(tire);

      const sideSign = x >= 0 ? 1 : -1;
      const rimBarrel = new T.Mesh(new T.CylinderGeometry(0.245, 0.245, width + 0.008, 22), matteTrimMat);
      rimBarrel.rotation.z = Math.PI / 2;
      spin.add(rimBarrel);

      const lip = new T.Mesh(new T.TorusGeometry(0.238, 0.012, 8, 22), alloyMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = sideSign * (width * 0.5 - 0.01);
      spin.add(lip);

      for (let i = 0; i < 10; i++) {
        const spoke = new T.Mesh(new T.BoxGeometry(0.018, 0.44, 0.022), alloyMat);
        spoke.position.x = sideSign * (width * 0.5 - 0.012);
        spoke.rotation.x = (i / 10) * Math.PI * 2;
        spin.add(spoke);
      }

      const cap = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, 0.022, 12), alloyMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = sideSign * (width * 0.5);
      spin.add(cap);

      const rotor = new T.Mesh(new T.CylinderGeometry(0.20, 0.20, 0.025, 18), alloyMat);
      rotor.rotation.z = Math.PI / 2;
      rotor.position.x = -sideSign * 0.02;
      pivot.add(rotor);

      const caliper = new T.Mesh(new T.BoxGeometry(0.06, 0.14, 0.09), caliperMat);
      caliper.position.set(sideSign * 0.03, 0.04, isFront ? -0.14 : 0.14);
      pivot.add(caliper);

      if (isFront) steerPivots.push(pivot);
      wheelSpins.push(spin);
    }

    buildWheel(-0.85, 1.36, 0.27, true);
    buildWheel(0.85, 1.36, 0.27, true);
    buildWheel(-0.86, -1.34, 0.31, false);
    buildWheel(0.86, -1.34, 0.31, false);

    return {
      proc,
      chassis,
      paintMat,
      headLedMat,
      tailLedMat,
      steerPivots,
      wheelSpins,
      wheelRadius: WHEEL_RADIUS
    };
  }

  function createLamborghini(colorName = 'yellow') {
    const group = new T.Group();
    group.name = 'special_lamborghini';

    let currentHex = resolveLamboColor(colorName);
    let procRef = buildProceduralLambo(currentHex);
    group.add(procRef.proc);

    const headLight = new T.PointLight(0xeef5ff, 0, 14, 1.6);
    headLight.position.set(0, 0.56, 2.65);
    headLight.castShadow = false;
    group.add(headLight);

    const beamMat = new T.MeshBasicMaterial({
      color: 0xeaf4ff,
      transparent: true,
      opacity: 0.0,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide
    });
    const beamGeo = new T.ConeGeometry(0.36, 3.0, 16, 1, true);
    beamGeo.translate(0, -1.5, 0);
    beamGeo.rotateX(-Math.PI / 2 + 0.02);
    const beams = [];
    for (const sx of [-0.62, 0.62]) {
      const b = new T.Mesh(beamGeo, beamMat);
      b.position.set(sx, 0.44, 2.08);
      b.visible = false;
      group.add(b);
      beams.push(b);
    }

    const exhaustFlames = createExhaustFlamePair(T);
    group.add(exhaustFlames.pair);

    let nitroOn = false;
    let headlightsOverride = null; // null = follow isNight, true/false = manual override
    let glbBodyMat = null;
    let glbBaseDiffuseTex = null;
    let glbSteerPivots = [];
    let glbWheelSpins = [];
    let glbWheelRadius = 0.32;
    let glbChassis = null;

    function applyColorToGlb() {
      if (!glbBodyMat) return;
      if (glbBaseDiffuseTex) {
        glbBodyMat.map = getTintedLamboTexture(glbBaseDiffuseTex, currentHex);
        glbBodyMat.color.setHex(0xffffff);
        glbBodyMat.needsUpdate = true;
      } else {
        glbBodyMat.color.setHex(currentHex);
      }
    }

    function setColor(name) {
      currentHex = resolveLamboColor(name);
      if (procRef?.paintMat) procRef.paintMat.color.setHex(currentHex);
      applyColorToGlb();
    }

    function setNitro(flag) {
      nitroOn = !!flag;
      exhaustFlames.pair.visible = nitroOn;
    }

    function setHeadlights(flag) {
      headlightsOverride = flag === null || flag === undefined ? null : !!flag;
    }

    function update({ speed = 0, steer = 0, dt = 0.016, t = 0, isNight = false } = {}) {
      const safeDt = Math.max(0, Math.min(0.1, dt));
      const activeSteer = glbSteerPivots.length ? glbSteerPivots : (procRef?.steerPivots || []);
      const activeSpins = glbWheelSpins.length ? glbWheelSpins : (procRef?.wheelSpins || []);
      const wRadius = glbWheelSpins.length ? glbWheelRadius : (procRef?.wheelRadius || 0.34);

      const spinDelta = (speed * safeDt) / wRadius;
      for (const w of activeSpins) w.rotation.x += spinDelta;

      const clampedSteer = Math.max(-0.48, Math.min(0.48, steer));
      for (const p of activeSteer) {
        p.rotation.y += (clampedSteer - p.rotation.y) * Math.min(1, safeDt * 12);
      }

      const jitter = Math.sin(t * 28) * 0.0018;
      if (procRef?.chassis) procRef.chassis.position.y = jitter;
      if (glbChassis) glbChassis.position.y = jitter;

      const lightsOn = headlightsOverride !== null ? headlightsOverride : Boolean(isNight);
      if (procRef) {
        procRef.headLedMat.emissiveIntensity = lightsOn ? 3.2 : 0.7;
        procRef.tailLedMat.emissiveIntensity = lightsOn ? 3.4 : 0.75;
      }
      headLight.intensity = lightsOn ? 2.6 : 0;
      for (const b of beams) b.visible = lightsOn;
      if (lightsOn) beamMat.opacity = 0.18;

      if (nitroOn) {
        const pulse = 0.85 + Math.sin(t * 48) * 0.22 + Math.cos(t * 31) * 0.12;
        for (const c of exhaustFlames.cones) {
          c.scale.set(0.95 + Math.sin(t * 37) * 0.1, 0.95, Math.max(0.45, pulse));
        }
      }
    }

    onModelReady('lambo', (gltf) => {
      const modelRoot = gltf.scene.clone(true);
      const wrap = new T.Group();
      wrap.name = 'lambo_glb';
      wrap.add(modelRoot);
      wrap.updateMatrixWorld(true);

      const rawBox = new T.Box3().setFromObject(wrap);
      const rawSize = rawBox.getSize(new T.Vector3());
      const scale = rawSize.z > 0 ? 4.4 / rawSize.z : 0.00899;
      modelRoot.scale.setScalar(scale);
      wrap.updateMatrixWorld(true);

      const scaledBox = new T.Box3().setFromObject(wrap);
      const center = scaledBox.getCenter(new T.Vector3());
      modelRoot.position.set(-center.x, -scaledBox.min.y, -center.z);
      wrap.updateMatrixWorld(true);

      const chassisGroup = new T.Group();
      chassisGroup.name = 'lambo_glb_chassis';
      wrap.add(chassisGroup);
      glbChassis = chassisGroup;

      const wheelNodes = [];
      modelRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const lname = obj.name.toLowerCase();
          if (lname.includes('wheel')) {
            wheelNodes.push(obj);
          } else if (obj.material) {
            obj.material = obj.material.clone();
            const matName = String(obj.material.name || '').toLowerCase();
            if (matName.includes('glass')) {
              obj.material.metalness = 0.15;
              obj.material.roughness = 0.08;
              obj.material.opacity = 0.78;
            } else if (matName.includes('body')) {
              glbBaseDiffuseTex = obj.material.map || null;
              obj.material.metalness = 0.42;
              obj.material.roughness = 0.24;
              glbBodyMat = obj.material;
            }
          }
        }
      });

      // Reparent body & glass into chassisGroup for subtle engine idle vibration
      const bodyChildren = [...modelRoot.children].filter((c) => !wheelNodes.includes(c));
      for (const c of bodyChildren) chassisGroup.attach(c);

      // Re-pivot each wheel around its own Box3 center so spinning & front steering are true
      const newSteer = [];
      const newSpins = [];
      let sumRadius = 0;
      for (const wMesh of wheelNodes) {
        const wBox = new T.Box3().setFromObject(wMesh);
        const wCenter = wBox.getCenter(new T.Vector3());
        const wSize = wBox.getSize(new T.Vector3());
        if (wSize.y > 0.1) sumRadius += wSize.y * 0.5;

        const pivot = new T.Group();
        pivot.position.copy(wCenter);
        wrap.add(pivot);

        const spin = new T.Group();
        pivot.add(spin);
        spin.attach(wMesh);

        const lname = wMesh.name.toLowerCase();
        if (lname.includes('_fl') || lname.includes('_fr')) {
          newSteer.push(pivot);
        }
        newSpins.push(spin);
      }

      glbSteerPivots = newSteer;
      glbWheelSpins = newSpins;
      if (wheelNodes.length > 0 && sumRadius > 0) {
        glbWheelRadius = sumRadius / wheelNodes.length;
      }

      // Position headlights & exhaust flames accurately on Aventador rear/front
      const normBox = new T.Box3().setFromObject(wrap);
      headLight.position.set(0, 0.52, normBox.max.z + 0.42);
      for (let i = 0; i < beams.length; i++) {
        beams[i].position.set(i === 0 ? -0.62 : 0.62, 0.44, normBox.max.z - 0.12);
      }
      for (let i = 0; i < exhaustFlames.cones.length; i++) {
        exhaustFlames.cones[i].position.set(i === 0 ? -0.18 : 0.18, 0.24, normBox.min.z - 0.04);
      }

      applyColorToGlb();

      if (procRef) {
        group.remove(procRef.proc);
        disposeGroupMeshes(procRef.proc);
        procRef = null;
      }
      group.add(wrap);
    });

    return { group, setColor, setNitro, setHeadlights, update };
  }

  // ---------------------------------------------------------------------------
  // 4. Main Battle Tank (~4.9m long, tracks at y=0, +Z, userData.turret + recoil)
  // ---------------------------------------------------------------------------
  const TANK_GLB_TURRET_NODES = new Set([
    'group1756563036',
    'group199881357',
    'group1270404686',
    'group1209059260',
    'group2010693461',
    'group148977792',
    'group1372141255',
    'group891633796',
    'group1027435839'
  ]);
  const TANK_GLB_BARREL_NODES = new Set(['group817116119', 'group992683376']);
  const TANK_GLB_WHEEL_NODES = new Set([
    'group629430316',
    'group582267779',
    'group536446600',
    'group734967092',
    'group118968215',
    'group405757797',
    'group1013115455',
    'group1070314612'
  ]);

  function buildProceduralTankParts(turretGroup, barrelPivot) {
    const hullProc = new T.Group();
    hullProc.name = 'tank_hull_procedural';
    const turretProc = new T.Group();
    turretProc.name = 'tank_turret_procedural';
    const barrelProc = new T.Group();
    barrelProc.name = 'tank_barrel_procedural';

    const armorMat = new T.MeshStandardMaterial({ color: 0x4b5c3b, roughness: 0.72, metalness: 0.28 });
    const darkArmorMat = new T.MeshStandardMaterial({ color: 0x354229, roughness: 0.76, metalness: 0.32 });
    const skirtMat = new T.MeshStandardMaterial({ color: 0x2c3624, roughness: 0.74, metalness: 0.34 });
    const trackMat = new T.MeshStandardMaterial({ color: 0x1b1e21, roughness: 0.88, metalness: 0.22 });
    const steelMat = new T.MeshStandardMaterial({ color: 0x24292e, roughness: 0.55, metalness: 0.65 });
    const headLedMat = new T.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe9a6, emissiveIntensity: 0.4, roughness: 0.18 });
    const tailLedMat = new T.MeshStandardMaterial({ color: 0xc22026, emissive: 0xff2424, emissiveIntensity: 0.3, roughness: 0.25 });

    const hullShape = new T.Shape();
    hullShape.moveTo(2.40, 0.64);
    hullShape.lineTo(1.62, 1.04);
    hullShape.lineTo(-2.22, 1.04);
    hullShape.lineTo(-2.40, 0.76);
    hullShape.lineTo(-2.12, 0.34);
    hullShape.lineTo(2.04, 0.34);
    hullShape.closePath();

    const hullGeo = new T.ExtrudeGeometry(hullShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    hullGeo.translate(0, 0, -0.86);
    hullGeo.rotateY(-Math.PI / 2);
    hullProc.add(setShadow(new T.Mesh(hullGeo, armorMat), true, true));

    for (const sx of [-1, 1]) {
      const sponson = new T.Mesh(new T.BoxGeometry(0.52, 0.14, 4.58), armorMat);
      sponson.position.set(sx * 1.115, 0.94, 0.0);
      hullProc.add(setShadow(sponson, true, true));

      for (let i = 0; i < 6; i++) {
        const plate = new T.Mesh(new T.BoxGeometry(0.06, 0.40, 0.72), i % 2 === 0 ? skirtMat : darkArmorMat);
        plate.position.set(sx * 1.345, 0.68, -1.85 + i * 0.74);
        hullProc.add(setShadow(plate, true, true));
      }

      const fFlap = new T.Mesh(new T.BoxGeometry(0.50, 0.22, 0.06), darkArmorMat);
      fFlap.position.set(sx * 1.115, 0.84, 2.30);
      fFlap.rotation.x = 0.28;
      hullProc.add(fFlap);
    }

    const driverHood = new T.Mesh(new T.BoxGeometry(0.46, 0.12, 0.32), darkArmorMat);
    driverHood.position.set(0, 1.07, 1.48);
    hullProc.add(driverHood);
    for (const px of [-0.12, 0, 0.12]) {
      const periscope = new T.Mesh(new T.BoxGeometry(0.08, 0.05, 0.06), steelMat);
      periscope.position.set(px, 1.13, 1.62);
      hullProc.add(periscope);
    }

    const engineDeck = new T.Mesh(new T.BoxGeometry(1.42, 0.06, 1.18), darkArmorMat);
    engineDeck.position.set(0, 1.06, -1.52);
    hullProc.add(engineDeck);
    for (let i = 0; i < 6; i++) {
      const grilleBar = new T.Mesh(new T.BoxGeometry(1.26, 0.03, 0.07), steelMat);
      grilleBar.position.set(0, 1.09, -1.12 - i * 0.16);
      hullProc.add(grilleBar);
    }
    for (const ex of [-0.52, 0.52]) {
      const exhaust = new T.Mesh(new T.BoxGeometry(0.32, 0.14, 0.12), steelMat);
      exhaust.position.set(ex, 0.86, -2.38);
      hullProc.add(exhaust);

      const tail = new T.Mesh(new T.BoxGeometry(0.10, 0.05, 0.04), tailLedMat);
      tail.position.set(ex * 1.95, 0.90, -2.32);
      hullProc.add(tail);
    }

    for (const sx of [-0.94, 0.94]) {
      const lamp = new T.Mesh(new T.CylinderGeometry(0.065, 0.065, 0.10, 12), darkArmorMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(sx, 1.04, 2.08);
      hullProc.add(lamp);

      const lens = new T.Mesh(new T.CircleGeometry(0.055, 12), headLedMat);
      lens.position.set(sx, 1.04, 2.135);
      hullProc.add(lens);

      const guard = new T.Mesh(new T.BoxGeometry(0.16, 0.15, 0.12), steelMat);
      guard.position.set(sx, 1.04, 2.14);
      guard.scale.set(1, 0.18, 1);
      hullProc.add(guard);
    }

    const ROAD_WHEEL_R = 0.28;
    const SPROCKET_R = 0.23;
    const trackWheels = [];

    const beltOuter = new T.Shape();
    beltOuter.moveTo(-1.70, 0.00);
    beltOuter.lineTo(1.70, 0.00);
    beltOuter.lineTo(2.29, 0.40);
    beltOuter.lineTo(2.29, 0.82);
    beltOuter.lineTo(-2.29, 0.82);
    beltOuter.lineTo(-2.29, 0.40);
    beltOuter.closePath();

    const beltHole = new T.Path();
    beltHole.moveTo(-1.66, 0.06);
    beltHole.lineTo(1.66, 0.06);
    beltHole.lineTo(2.21, 0.42);
    beltHole.lineTo(2.21, 0.76);
    beltHole.lineTo(-2.21, 0.76);
    beltHole.lineTo(-2.21, 0.42);
    beltHole.closePath();
    beltOuter.holes.push(beltHole);

    const beltGeo = new T.ExtrudeGeometry(beltOuter, { depth: 0.46, bevelEnabled: false });
    beltGeo.translate(0, 0, -0.23);
    beltGeo.rotateY(-Math.PI / 2);

    const roadWheelZs = [-1.55, -0.93, -0.31, 0.31, 0.93, 1.55];
    for (const sx of [-1, 1]) {
      const tx = sx * 1.11;
      const belt = setShadow(new T.Mesh(beltGeo, trackMat), true, true);
      belt.position.x = tx;
      hullProc.add(belt);

      for (let i = 0; i < 16; i++) {
        const pad = new T.Mesh(new T.BoxGeometry(0.47, 0.025, 0.08), trackMat);
        pad.position.set(tx, 0.012, -1.62 + i * 0.215);
        hullProc.add(pad);
      }

      for (const wz of roadWheelZs) {
        const wg = new T.Group();
        wg.position.set(tx, 0.34, wz);
        const rim = new T.Mesh(new T.CylinderGeometry(ROAD_WHEEL_R, ROAD_WHEEL_R, 0.40, 18), darkArmorMat);
        rim.rotation.z = Math.PI / 2;
        setShadow(rim, true, true);
        wg.add(rim);

        const tireRing = new T.Mesh(new T.CylinderGeometry(ROAD_WHEEL_R + 0.004, ROAD_WHEEL_R + 0.004, 0.34, 18), trackMat);
        tireRing.rotation.z = Math.PI / 2;
        wg.add(tireRing);

        const hub = new T.Mesh(new T.CylinderGeometry(0.085, 0.085, 0.44, 10), armorMat);
        hub.rotation.z = Math.PI / 2;
        wg.add(hub);
        for (let b = 0; b < 4; b++) {
          const bolt = new T.Mesh(new T.BoxGeometry(0.46, 0.032, 0.032), steelMat);
          bolt.rotation.x = (b * Math.PI) / 4;
          wg.add(bolt);
        }

        hullProc.add(wg);
        trackWheels.push({ mesh: wg, r: ROAD_WHEEL_R });
      }

      for (const sz of [-2.02, 2.02]) {
        const sg = new T.Group();
        sg.position.set(tx, 0.56, sz);
        const sp = new T.Mesh(new T.CylinderGeometry(SPROCKET_R, SPROCKET_R, 0.40, 14), steelMat);
        sp.rotation.z = Math.PI / 2;
        sg.add(sp);
        sg.add(new T.Mesh(new T.BoxGeometry(0.44, 0.05, 0.40), armorMat));
        hullProc.add(sg);
        trackWheels.push({ mesh: sg, r: SPROCKET_R });
      }
    }

    const turretBase = new T.Mesh(new T.BoxGeometry(1.62, 0.54, 1.98), armorMat);
    turretBase.position.set(0, 0.30, -0.08);
    turretProc.add(setShadow(turretBase, true, true));

    for (const sx of [-1, 1]) {
      const cheek = new T.Mesh(new T.BoxGeometry(0.74, 0.50, 0.92), armorMat);
      cheek.position.set(sx * 0.48, 0.28, 0.92);
      cheek.rotation.set(0.16, sx * -0.44, 0);
      turretProc.add(setShadow(cheek, true, true));

      const rack = new T.Mesh(new T.BoxGeometry(0.14, 0.34, 1.48), darkArmorMat);
      rack.position.set(sx * 0.88, 0.32, -0.20);
      turretProc.add(setShadow(rack, true, true));

      const pod = new T.Mesh(new T.BoxGeometry(0.14, 0.14, 0.20), steelMat);
      pod.position.set(sx * 0.88, 0.32, 0.66);
      pod.rotation.set(-0.35, sx * 0.38, 0);
      turretProc.add(pod);
    }

    const bustle = new T.Mesh(new T.BoxGeometry(1.42, 0.38, 0.48), darkArmorMat);
    bustle.position.set(0, 0.34, -1.24);
    turretProc.add(setShadow(bustle, true, true));

    const cupola = new T.Mesh(new T.CylinderGeometry(0.32, 0.35, 0.24, 16), darkArmorMat);
    cupola.position.set(-0.36, 0.68, -0.18);
    turretProc.add(setShadow(cupola, true, true));
    const cupolaLid = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.07, 14), armorMat);
    cupolaLid.position.set(-0.36, 0.82, -0.18);
    turretProc.add(cupolaLid);
    const optic = new T.Mesh(new T.BoxGeometry(0.16, 0.14, 0.18), steelMat);
    optic.position.set(-0.36, 0.86, 0.04);
    turretProc.add(optic);

    const loaderHatch = new T.Mesh(new T.CylinderGeometry(0.24, 0.26, 0.10, 14), darkArmorMat);
    loaderHatch.position.set(0.38, 0.61, -0.16);
    turretProc.add(loaderHatch);

    const antennas = [];
    for (const sx of [-0.66, 0.66]) {
      const antBase = new T.Group();
      antBase.position.set(sx, 0.56, -1.06);
      turretProc.add(antBase);

      const spring = new T.Mesh(new T.CylinderGeometry(0.024, 0.030, 0.09, 8), steelMat);
      spring.position.y = 0.045;
      antBase.add(spring);

      const whip = new T.Mesh(new T.CylinderGeometry(0.005, 0.011, 1.02, 6), steelMat);
      whip.position.y = 0.58;
      antBase.add(whip);
      antennas.push(antBase);
    }

    const mantlet = new T.Mesh(new T.BoxGeometry(0.54, 0.36, 0.42), darkArmorMat);
    mantlet.position.set(0, 0.30, 1.12);
    turretProc.add(setShadow(mantlet, true, true));

    const barrelRoot = new T.Mesh(new T.CylinderGeometry(0.088, 0.098, 0.90, 14), armorMat);
    barrelRoot.rotation.x = Math.PI / 2;
    barrelRoot.position.z = 0.45;
    barrelProc.add(setShadow(barrelRoot, true, true));

    const boreEvacuator = new T.Mesh(new T.CylinderGeometry(0.125, 0.125, 0.50, 16), darkArmorMat);
    boreEvacuator.rotation.x = Math.PI / 2;
    boreEvacuator.position.z = 1.05;
    barrelProc.add(setShadow(boreEvacuator, true, true));

    const barrelTip = new T.Mesh(new T.CylinderGeometry(0.072, 0.082, 1.26, 14), armorMat);
    barrelTip.rotation.x = Math.PI / 2;
    barrelTip.position.z = 1.88;
    barrelProc.add(setShadow(barrelTip, true, true));

    const muzzleBrake = new T.Mesh(new T.BoxGeometry(0.22, 0.18, 0.24), steelMat);
    muzzleBrake.position.z = 2.55;
    barrelProc.add(setShadow(muzzleBrake, true, true));

    turretGroup.add(turretProc);
    barrelPivot.add(barrelProc);

    return {
      hullProc,
      turretProc,
      barrelProc,
      trackWheels,
      antennas,
      headLedMat,
      tailLedMat
    };
  }

  function createTank() {
    const group = new T.Group();
    group.name = 'special_tank';

    const turretGroup = new T.Group();
    turretGroup.name = 'tank_turret';
    turretGroup.position.set(0, 1.05, -0.08);
    group.add(turretGroup);

    const barrelPivot = new T.Group();
    barrelPivot.name = 'tank_barrel_pivot';
    barrelPivot.position.set(0, 0.30, 1.24);
    turretGroup.add(barrelPivot);

    const muzzleAnchor = new T.Object3D();
    muzzleAnchor.name = 'tank_muzzle_anchor';
    muzzleAnchor.position.set(0, 0, 2.70);
    barrelPivot.add(muzzleAnchor);

    const { puffGroup, puffParticles } = createPuffPool(T);
    puffGroup.position.set(0, 0, 2.70);
    barrelPivot.add(puffGroup);

    const headLight = new T.PointLight(0xfff0cc, 0, 13, 1.6);
    headLight.position.set(0, 1.08, 2.55);
    headLight.castShadow = false;
    group.add(headLight);

    let procParts = buildProceduralTankParts(turretGroup, barrelPivot);
    group.add(procParts.hullProc);

    let baseBarrelZ = 1.24;
    let glbWheels = [];
    let glbHull = null;
    let recoilAmt = 0;
    let recoilLastSetAt = 0;
    let headlightsOverride = null;

    const PUFF_DURATION = 0.9;
    let puffTime = -1;

    function setRecoil(v = 0) {
      recoilAmt = Math.max(0, Math.min(1, Number(v) || 0));
      recoilLastSetAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      barrelPivot.position.z = baseBarrelZ - 0.24 * recoilAmt;
    }

    function setHeadlights(flag) {
      headlightsOverride = flag === null || flag === undefined ? null : !!flag;
    }

    function triggerPuff() {
      puffTime = 0;
      puffGroup.visible = true;
      setRecoil(0.95);
      for (const p of puffParticles) {
        p.mesh.position.set(0, 0, 0);
        p.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        if (p.kind === 'smoke') {
          p.vx = (Math.random() - 0.5) * 1.3;
          p.vy = 0.35 + Math.random() * 1.0;
          p.vz = 1.6 + Math.random() * 2.2;
          p.mesh.scale.setScalar(0.6);
        } else {
          p.vx = (Math.random() - 0.5) * 3.6;
          p.vy = 0.9 + Math.random() * 2.6;
          p.vz = 2.0 + Math.random() * 3.2;
          p.mesh.scale.setScalar(1.0);
        }
      }
    }

    function update({ speed = 0, turretYaw, dt = 0.016, t = 0, isNight = false } = {}) {
      const safeDt = Math.max(0, Math.min(0.1, dt));

      const wheels = glbWheels.length ? glbWheels : (procParts?.trackWheels || []);
      for (const w of wheels) {
        w.mesh.rotation.x += (speed * safeDt) / w.r;
      }

      if (turretYaw !== undefined && turretYaw !== null) {
        const diff = wrapAngle(turretYaw - turretGroup.rotation.y);
        turretGroup.rotation.y += diff * Math.min(1, safeDt * 10);
      }

      if (procParts?.antennas) {
        const speedSway = Math.min(0.22, Math.abs(speed) * 0.02);
        procParts.antennas.forEach((ant, idx) => {
          const phase = t * 5.2 + idx * 1.7;
          ant.rotation.x = -speedSway + Math.sin(phase) * 0.055;
          ant.rotation.z = Math.cos(phase * 0.83) * 0.045;
        });
      }

      const lightsOn = headlightsOverride !== null ? headlightsOverride : Boolean(isNight);
      if (procParts) {
        procParts.headLedMat.emissiveIntensity = lightsOn ? 3.0 : 0.4;
        procParts.tailLedMat.emissiveIntensity = lightsOn ? 2.4 : 0.3;
      }
      headLight.intensity = lightsOn ? 2.4 : 0;

      if (puffTime >= 0) {
        puffTime += safeDt;
        const u = Math.min(1, puffTime / PUFF_DURATION);
        if (u >= 1) {
          puffTime = -1;
          puffGroup.visible = false;
        } else {
          const drag = Math.exp(-safeDt * 2.4);
          for (const p of puffParticles) {
            p.vx *= drag;
            p.vz *= drag;
            if (p.kind === 'confetti') p.vy -= 4.8 * safeDt;
            else p.vy += 0.35 * safeDt;
            p.mesh.position.x += p.vx * safeDt;
            p.mesh.position.y += p.vy * safeDt;
            p.mesh.position.z += p.vz * safeDt;
            p.mesh.rotation.x += p.spin * safeDt;
            p.mesh.rotation.y += p.spin * 0.7 * safeDt;
            if (p.kind === 'smoke') {
              p.mesh.scale.setScalar(0.6 + u * 2.8);
              p.mat.opacity = (1 - u) * (1 - u) * 0.65;
            } else {
              p.mat.opacity = 1 - u * u;
            }
          }
        }
      }

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (recoilAmt > 0.0005 && now - recoilLastSetAt > 20) {
        recoilAmt *= Math.exp(-safeDt * 9.5);
        if (recoilAmt < 0.001) recoilAmt = 0;
        barrelPivot.position.z = baseBarrelZ - 0.24 * recoilAmt;
      }
    }

    onModelReady('tank', (gltf) => {
      const modelRoot = gltf.scene.clone(true);
      const wrap = new T.Group();
      wrap.name = 'tank_glb_hull';
      wrap.add(modelRoot);
      wrap.updateMatrixWorld(true);

      const rawBox = new T.Box3().setFromObject(wrap);
      const rawSize = rawBox.getSize(new T.Vector3());
      const scale = rawSize.z > 0 ? 4.9 / rawSize.z : 3.096;
      modelRoot.scale.setScalar(scale);
      wrap.updateMatrixWorld(true);

      const scaledBox = new T.Box3().setFromObject(wrap);
      const center = scaledBox.getCenter(new T.Vector3());
      // Center X on 0, ground tracks at y = 0, shift Z so hull center is near 0
      modelRoot.position.set(-center.x, -scaledBox.min.y, -center.z + 0.65);
      wrap.updateMatrixWorld(true);

      setShadowTree(modelRoot, true, true);

      // Extract turret, barrel, and road wheel subtrees cleanly
      const turretNodes = [];
      const barrelNodes = [];
      const wheelNodes = [];
      let mainTurretBody = null;

      for (const child of [...modelRoot.children]) {
        if (TANK_GLB_BARREL_NODES.has(child.name)) {
          barrelNodes.push(child);
        } else if (TANK_GLB_TURRET_NODES.has(child.name)) {
          turretNodes.push(child);
          if (child.name === 'group1756563036') mainTurretBody = child;
        } else if (TANK_GLB_WHEEL_NODES.has(child.name)) {
          wheelNodes.push(child);
        }
      }

      const savedTurretYaw = turretGroup.rotation.y;
      const savedBarrelZ = barrelPivot.position.z;
      turretGroup.rotation.y = 0;
      barrelPivot.position.z = 0;

      // Compute turret pivot center from main turret body
      const tCenter = mainTurretBody
        ? new T.Box3().setFromObject(mainTurretBody).getCenter(new T.Vector3())
        : new T.Vector3(0, 1.45, -0.14);

      turretGroup.position.set(tCenter.x, 0, tCenter.z);
      barrelPivot.position.set(0, 0, 0);
      baseBarrelZ = 0;

      // Remove procedural parts before attaching GLB parts
      if (procParts) {
        group.remove(procParts.hullProc);
        turretGroup.remove(procParts.turretProc);
        barrelPivot.remove(procParts.barrelProc);
        disposeGroupMeshes(procParts.hullProc);
        disposeGroupMeshes(procParts.turretProc);
        disposeGroupMeshes(procParts.barrelProc);
        procParts = null;
      }

      // Attach turret nodes into persistent turretGroup preserving world transforms
      turretGroup.updateMatrixWorld(true);
      for (const tn of turretNodes) {
        turretGroup.attach(tn);
      }

      // Attach barrel nodes into persistent barrelPivot
      barrelPivot.updateMatrixWorld(true);
      for (const bn of barrelNodes) {
        barrelPivot.attach(bn);
      }

      // Measure muzzle tip in barrelPivot local space (at yaw=0, recoil=0)
      barrelPivot.updateMatrixWorld(true);
      if (barrelNodes.length > 0) {
        const bBox = new T.Box3();
        for (const bn of barrelNodes) bBox.expandByObject(bn);
        const bCenter = bBox.getCenter(new T.Vector3());
        const tipWorld = new T.Vector3(bCenter.x, bCenter.y, bBox.max.z + 0.04);
        const tipLocal = barrelPivot.worldToLocal(tipWorld.clone());
        muzzleAnchor.position.copy(tipLocal);
        puffGroup.position.copy(tipLocal);
      }

      // Restore turret yaw & current recoil offset
      turretGroup.rotation.y = savedTurretYaw;
      if (savedBarrelZ !== 1.24) {
        barrelPivot.position.z = -0.24 * recoilAmt;
      }

      // Re-pivot road wheels so they spin cleanly around their axle
      const spunWheels = [];
      for (const wn of wheelNodes) {
        const wBox = new T.Box3().setFromObject(wn);
        const wCenter = wBox.getCenter(new T.Vector3());
        const wSize = wBox.getSize(new T.Vector3());
        const wPivot = new T.Group();
        wPivot.position.copy(wCenter);
        wrap.add(wPivot);
        wPivot.attach(wn);
        spunWheels.push({ mesh: wPivot, r: Math.max(0.22, wSize.y * 0.5) });
      }
      glbWheels = spunWheels;

      const hullBox = new T.Box3().setFromObject(wrap);
      headLight.position.set(0, 1.05, hullBox.max.z + 0.2);

      glbHull = wrap;
      group.add(glbHull);
    });

    group.userData.turret = turretGroup;
    group.userData.muzzleAnchor = muzzleAnchor;
    group.userData.setRecoil = setRecoil;

    return { group, turretGroup, muzzleAnchor, triggerPuff, setRecoil, setHeadlights, update };
  }

  // ---------------------------------------------------------------------------
  // 5. Handheld Food & Drink Props ('bread' | 'rice' | 'tea')
  // ---------------------------------------------------------------------------
  function buildProceduralFood(kind) {
    const proc = new T.Group();
    proc.name = `food_${kind}_procedural`;

    if (kind === 'tea') {
      const cupMat = new T.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.25, metalness: 0.05 });
      const teaMat = new T.MeshStandardMaterial({ color: 0xc97b1e, roughness: 0.14, metalness: 0.08, transparent: true, opacity: 0.92 });
      const body = new T.Mesh(new T.CylinderGeometry(0.046, 0.036, 0.095, 16), cupMat);
      body.position.y = 0.048;
      proc.add(setShadow(body, true, true));

      const liquid = new T.Mesh(new T.CylinderGeometry(0.042, 0.042, 0.008, 16), teaMat);
      liquid.position.y = 0.088;
      proc.add(liquid);

      const handle = new T.Mesh(new T.TorusGeometry(0.024, 0.006, 8, 14, Math.PI), cupMat);
      handle.rotation.z = -Math.PI / 2;
      handle.position.set(0.044, 0.052, 0);
      proc.add(handle);
      return proc;
    }

    if (kind === 'rice') {
      const bowlMat = new T.MeshStandardMaterial({ color: 0xf6f7fb, roughness: 0.24, metalness: 0.04 });
      const rimMat = new T.MeshStandardMaterial({ color: 0x2255a4, roughness: 0.35 });
      const riceMat = new T.MeshStandardMaterial({ color: 0xfbf9f2, roughness: 0.85 });
      const meatMat = new T.MeshStandardMaterial({ color: 0x8d451f, roughness: 0.65 });
      const herbMat = new T.MeshStandardMaterial({ color: 0x4ca638, roughness: 0.72 });
      const stickMat = new T.MeshStandardMaterial({ color: 0xb67b42, roughness: 0.55 });

      const bowl = new T.Mesh(new T.CylinderGeometry(0.072, 0.040, 0.062, 18), bowlMat);
      bowl.position.y = 0.031;
      proc.add(setShadow(bowl, true, true));

      const rim = new T.Mesh(new T.TorusGeometry(0.071, 0.004, 8, 20), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.061;
      proc.add(rim);

      const riceMound = new T.Mesh(new T.SphereGeometry(0.064, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), riceMat);
      riceMound.scale.set(1, 0.55, 1);
      riceMound.position.y = 0.048;
      proc.add(riceMound);

      const cutlet = new T.Mesh(new T.BoxGeometry(0.048, 0.014, 0.032), meatMat);
      cutlet.position.set(-0.012, 0.076, 0.008);
      cutlet.rotation.y = 0.3;
      proc.add(cutlet);

      const herb = new T.Mesh(new T.SphereGeometry(0.012, 8, 8), herbMat);
      herb.position.set(0.022, 0.075, -0.012);
      proc.add(herb);

      for (const oz of [-0.006, 0.008]) {
        const stick = new T.Mesh(new T.CylinderGeometry(0.0022, 0.0014, 0.16, 6), stickMat);
        stick.rotation.set(0, 0.15, Math.PI / 2 - 0.08);
        stick.position.set(0.01, 0.085, oz + 0.025);
        proc.add(stick);
      }
      return proc;
    }

    // Default: Vietnamese bánh mì / crusty bread loaf (~0.24m long)
    const crustMat = new T.MeshStandardMaterial({ color: 0xc98236, roughness: 0.72 });
    const scoreMat = new T.MeshStandardMaterial({ color: 0xe6b56c, roughness: 0.80 });
    const loaf = new T.Mesh(new T.CapsuleGeometry(0.038, 0.14, 8, 14), crustMat);
    loaf.rotation.x = Math.PI / 2;
    loaf.scale.set(1.05, 1.0, 0.78);
    loaf.position.y = 0.035;
    proc.add(setShadow(loaf, true, true));

    for (let i = -1; i <= 1; i++) {
      const slash = new T.Mesh(new T.BoxGeometry(0.042, 0.010, 0.022), scoreMat);
      slash.position.set(0, 0.062, i * 0.045);
      slash.rotation.y = 0.45;
      proc.add(slash);
    }
    return proc;
  }

  function createFoodProp(kind = 'bread') {
    const safeKind = kind === 'tea' || kind === 'rice' ? kind : 'bread';
    const group = new T.Group();
    group.name = `special_food_${safeKind}`;

    let procVisual = buildProceduralFood(safeKind);
    group.add(procVisual);

    if (safeKind === 'bread' || safeKind === 'tea') {
      onModelReady(safeKind, (gltf) => {
        const modelRoot = gltf.scene.clone(true);
        const wrap = new T.Group();
        wrap.name = `food_${safeKind}_glb`;
        wrap.add(modelRoot);
        wrap.updateMatrixWorld(true);

        const rawBox = new T.Box3().setFromObject(wrap);
        const rawSize = rawBox.getSize(new T.Vector3());
        const targetSize = safeKind === 'bread' ? 0.24 : 0.105;
        const axisSpan = safeKind === 'bread' ? Math.max(rawSize.z, rawSize.x) : rawSize.y;
        const scale = axisSpan > 0 ? targetSize / axisSpan : 0.15;
        modelRoot.scale.setScalar(scale);
        wrap.updateMatrixWorld(true);

        const scaledBox = new T.Box3().setFromObject(wrap);
        const center = scaledBox.getCenter(new T.Vector3());
        modelRoot.position.set(-center.x, -scaledBox.min.y, -center.z);
        setShadowTree(modelRoot, true, true);

        if (procVisual) {
          group.remove(procVisual);
          disposeGroupMeshes(procVisual);
          procVisual = null;
        }
        group.add(wrap);
      });
    }

    return { group, kind: safeKind };
  }

  return {
    preloadModels,
    getModelStatus,
    createAK47,
    createLighter,
    createLamborghini,
    createTank,
    createFoodProp,
    LAMBO_COLORS
  };
}
