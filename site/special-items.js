// =============================================================================
// THPT NGUYEN TRAI 3D - SPECIAL SANDBOX 3D PROPS & VEHICLES (Three.js r170)
// Harmless cosmetic props & sandbox vehicles with zero external asset deps:
//   - createAK47()        : Cosmetic handheld prop (~0.86m, +Z barrel, grip at 0,0,0)
//   - createLighter()     : Brushed-brass Zippo flip-top + animated flame & PointLight
//   - createLamborghini() : Sleek supercar (~4.4m x 2.02m x 1.14m, wheels at y=0, +Z)
//   - createTank()        : Main Battle Tank (~4.9m x 2.75m x 2.15m, tracks at y=0, +Z)
// =============================================================================

export const LAMBO_COLORS = {
  yellow: 0xf5b800,
  red: 0xd91e26,
  green: 0x52c41a,
  black: 0x1b1f28,
  white: 0xf2f5fa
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

function wrapAngle(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createSpecialItemsFactory(T) {
  let woodTex = null;
  let brassTex = null;
  let carbonTex = null;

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

  // ---------------------------------------------------------------------------
  // 1. AK-47 Cosmetic Handheld 3D Prop (~0.86m long, +Z barrel, grip at 0,0,0)
  // ---------------------------------------------------------------------------
  function createAK47() {
    const group = new T.Group();
    group.name = 'special_ak47';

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

    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = group, cast = true) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      setShadow(m, cast, true);
      parent.add(m);
      return m;
    };

    const addCyl = (rt, rb, len, seg, mat, x, y, z, rx = Math.PI / 2, ry = 0, rz = 0, parent = group, cast = true) => {
      const m = new T.Mesh(new T.CylinderGeometry(rt, rb, len, seg), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      setShadow(m, cast, true);
      parent.add(m);
      return m;
    };

    // Wooden pistol grip centered at local (0, 0, 0)
    const grip = addBox(0.028, 0.105, 0.038, woodMat, 0, 0, 0, 0.28, 0, 0);
    grip.name = 'ak_grip';
    // Grip steel ferrule & bottom cap
    addBox(0.030, 0.012, 0.040, steelMat, 0, -0.048, -0.014, 0.28, 0, 0, group, false);

    // Trigger guard & trigger blade
    addBox(0.010, 0.004, 0.056, steelMat, 0, 0.028, 0.038, 0, 0, 0, group, false);
    addBox(0.010, 0.026, 0.004, steelMat, 0, 0.040, 0.064, -0.22, 0, 0, group, false);
    addBox(0.005, 0.022, 0.006, steelMat, 0, 0.045, 0.036, 0.35, 0, 0, group, false);

    // Beveled matte gunmetal receiver (z: -0.062 to +0.162)
    addBox(0.036, 0.052, 0.224, receiverMat, 0, 0.082, 0.050);
    // Lower bevel rail & rivets
    addBox(0.030, 0.012, 0.220, steelMat, 0, 0.054, 0.050, 0, 0, 0, group, false);
    // Selector switch + rivets on right side (+X)
    addBox(0.005, 0.010, 0.068, steelMat, 0.020, 0.084, 0.022, -0.08, 0, 0, group, false);

    // Ribbed dust cover on top of receiver
    addCyl(0.018, 0.018, 0.214, 12, dustMat, 0, 0.109, 0.048, Math.PI / 2, 0, 0, group, true);
    for (let i = 0; i < 5; i++) {
      addBox(0.033, 0.005, 0.009, dustMat, 0, 0.125, -0.028 + i * 0.032, 0, 0, 0, group, false);
    }

    // Chrome bolt carrier & charging handle on right (+X)
    addBox(0.008, 0.016, 0.065, boltMat, 0.017, 0.102, 0.082, 0, 0, 0, group, false);
    addBox(0.022, 0.008, 0.011, boltMat, 0.026, 0.103, 0.060, 0, 0, 0, group, false);

    // Contoured wooden buttstock (ExtrudeGeometry in YZ plane, z: -0.34 to -0.062)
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
    stockGeo.rotateY(-Math.PI / 2); // maps shape X -> +Z, shape Y -> +Y
    const stockMesh = new T.Mesh(stockGeo, woodMat);
    setShadow(stockMesh, true, true);
    group.add(stockMesh);

    // Steel buttplate at rear (-0.34m) & rear sling loop
    addBox(0.034, 0.110, 0.008, steelMat, 0, 0.029, -0.339);
    addBox(0.006, 0.012, 0.016, steelMat, 0, -0.006, -0.275, 0, 0, 0, group, false);

    // Curved detachable banana magazine (4 angled segments + stamped side ribs)
    const magSegs = [
      { y: 0.034, z: 0.112, rx: 0.10, h: 0.054 },
      { y: -0.014, z: 0.124, rx: 0.25, h: 0.054 },
      { y: -0.062, z: 0.144, rx: 0.42, h: 0.054 },
      { y: -0.106, z: 0.172, rx: 0.58, h: 0.050 }
    ];
    for (const seg of magSegs) {
      addBox(0.026, seg.h, 0.062, magMat, 0, seg.y, seg.z, seg.rx, 0, 0);
      addBox(0.030, seg.h * 0.78, 0.011, steelMat, 0, seg.y, seg.z + 0.004, seg.rx, 0, 0, group, false);
    }
    // Magazine floorplate
    addBox(0.029, 0.009, 0.068, steelMat, 0, -0.128, 0.186, 0.58, 0, 0, group, false);

    // Rear sight block & tangent sight leaf
    addBox(0.028, 0.022, 0.036, steelMat, 0, 0.122, 0.174);
    addBox(0.016, 0.008, 0.032, steelMat, 0, 0.135, 0.176, -0.12, 0, 0, group, false);

    // Lower & upper wooden handguards (z: +0.165 to +0.312)
    const lowerHG = addBox(0.036, 0.034, 0.146, woodMat, 0, 0.082, 0.238);
    lowerHG.scale.set(1, 1, 1);
    addCyl(0.016, 0.016, 0.138, 10, woodMat, 0, 0.114, 0.236, Math.PI / 2, 0, 0, group, true);
    // Steel handguard retainer ring
    addBox(0.038, 0.044, 0.014, steelMat, 0, 0.095, 0.314);

    // Gas tube & angled gas block
    addCyl(0.010, 0.010, 0.155, 10, steelMat, 0, 0.116, 0.242, Math.PI / 2, 0, 0, group, false);
    addBox(0.018, 0.036, 0.024, steelMat, 0, 0.104, 0.336, 0.38, 0, 0);

    // Precision steel barrel + under-barrel cleaning rod
    addCyl(0.0095, 0.0105, 0.330, 12, steelMat, 0, 0.094, 0.326, Math.PI / 2, 0, 0);
    addCyl(0.0032, 0.0032, 0.290, 8, steelMat, 0, 0.077, 0.308, Math.PI / 2, 0, 0, group, false);

    // Hooded front sight block, twin ear guards, and sight post
    addBox(0.016, 0.034, 0.022, steelMat, 0, 0.106, 0.456);
    for (const sx of [-0.008, 0.008]) {
      addBox(0.0035, 0.020, 0.014, steelMat, sx, 0.128, 0.456, 0, 0, sx > 0 ? -0.14 : 0.14, group, false);
    }
    addCyl(0.0018, 0.0018, 0.015, 6, steelMat, 0, 0.126, 0.456, 0, 0, 0, group, false);

    // Iconic AKM slanted compensator/muzzle brake (extending to z ≈ +0.52m => total ~0.86m)
    const muzzle = addCyl(0.0115, 0.0115, 0.036, 12, steelMat, 0, 0.094, 0.502, Math.PI / 2, 0, 0);
    muzzle.rotation.z = 0.04;
    const muzzleCollar = addCyl(0.0128, 0.0115, 0.012, 12, steelMat, 0, 0.094, 0.515, Math.PI / 2 + 0.32, 0, 0, group, false);
    muzzleCollar.castShadow = true;

    return { group };
  }

  // ---------------------------------------------------------------------------
  // 2. Zippo Flip-Top Brass Lighter (~0.11m tall, base at local (0,0,0))
  // ---------------------------------------------------------------------------
  function createLighter() {
    const group = new T.Group();
    group.name = 'special_lighter';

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

    // Slightly larger handheld visual scale (~1.35x) so Zippo & flame read crisply from third-person camera
    const model = new T.Group();
    group.add(model);

    // Lower brushed-brass body (base cleanly at y = 0, height = 0.068m)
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
    const lowerCase = setShadow(new T.Mesh(lowerGeo, brassMat), true, true);
    model.add(lowerCase);

    // Hinge barrel at rear (-Z, y = 0.066)
    const hinge = new T.Mesh(new T.CylinderGeometry(0.0042, 0.0042, 0.020, 10), brassMat);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(0, 0.066, -0.013);
    model.add(hinge);

    // Open hinged top lid angled back at ~105 degrees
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
    const lidMesh = setShadow(new T.Mesh(lidGeo, brassMat), true, true);
    lidPivot.add(lidMesh);

    // Silver insert base plate & perforated wind chimney
    const insertBase = new T.Mesh(new T.BoxGeometry(0.048, 0.008, 0.020), chromeMat);
    insertBase.position.set(0, 0.066, 0);
    model.add(insertBase);

    const chimneyGroup = new T.Group();
    chimneyGroup.position.set(0, 0.082, 0.002);
    model.add(chimneyGroup);

    // Chimney walls (left, right, back, front)
    const wallSideGeo = new T.BoxGeometry(0.0025, 0.024, 0.016);
    for (const sx of [-0.0105, 0.0105]) {
      const wall = new T.Mesh(wallSideGeo, chromeMat);
      wall.position.set(sx, 0, 0);
      chimneyGroup.add(wall);
      // 6 ventilation holes per side (dark recessed dots)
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

    // Flint wheel & steel cam arm beside chimney
    const flintWheel = new T.Mesh(new T.CylinderGeometry(0.0068, 0.0068, 0.0075, 14), wheelMat);
    flintWheel.rotation.z = Math.PI / 2;
    flintWheel.position.set(0, 0.077, -0.014);
    model.add(flintWheel);

    const camArm = new T.Mesh(new T.BoxGeometry(0.0075, 0.014, 0.005), chromeMat);
    camArm.position.set(0, 0.072, -0.009);
    model.add(camArm);

    // Braided white wick
    const wick = new T.Mesh(new T.CylinderGeometry(0.002, 0.0024, 0.018, 8), wickMat);
    wick.position.set(0, 0.088, 0.002);
    model.add(wick);

    // Multi-layered animated 3D flame (inner blue core, golden-yellow body, orange tip + soft halo)
    const flameRoot = new T.Group();
    flameRoot.position.set(0, 0.094, 0.002);
    model.add(flameRoot);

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

    // Warm flickering PointLight slightly offset forward/above to avoid blowing out clothes
    const light = new T.PointLight(0xff9636, 0, 9.0, 1.65);
    light.position.set(0, 0.145, 0.09);
    light.castShadow = false;
    model.add(light);

    let active = true;

    function setActive(flag) {
      active = !!flag;
      flameRoot.visible = active;
      if (!active) light.intensity = 0;
    }

    function update(t = 0, isNight = false) {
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

      flameRoot.rotation.set(swayX, 0, swayZ);
      outerFlame.scale.set(0.95 + n2 * 0.08, 0.94 + n1 * 0.16, 0.95 + n3 * 0.08);
      midFlame.scale.set(0.96 + n3 * 0.06, 0.96 + n2 * 0.12, 0.96 + n1 * 0.06);
      blueCore.scale.setScalar(0.95 + n1 * 0.05);

      const glowBoost = isNight ? 1.35 : 0.95;
      outerFlameMat.emissiveIntensity = 3.6 * flicker * glowBoost;
      midFlameMat.emissiveIntensity = 4.6 * flicker * glowBoost;
      blueCoreMat.emissiveIntensity = 3.8 * glowBoost;
      haloMat.opacity = (isNight ? 0.30 : 0.14) * flicker;

      light.intensity = (isNight ? 2.25 : 0.95) * flicker;
    }

    return { group, light, update, setActive };
  }

  // ---------------------------------------------------------------------------
  // 3. Lamborghini Aventador / Huracán (~4.4m x 2.02m x 1.14m, y=0, +Z)
  // ---------------------------------------------------------------------------
  function createLamborghini(colorName = 'yellow') {
    const group = new T.Group();
    group.name = 'special_lamborghini';

    const resolveColor = (name) => {
      const k = String(name || 'yellow').toLowerCase();
      return LAMBO_COLORS[k] ?? LAMBO_COLORS.yellow;
    };

    const paintMat = new T.MeshPhysicalMaterial({
      color: resolveColor(colorName),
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
    const matteTrimMat = new T.MeshStandardMaterial({
      color: 0x15181e,
      metalness: 0.25,
      roughness: 0.78
    });
    const glassMat = new T.MeshPhysicalMaterial({
      color: 0x0b121c,
      metalness: 0.10,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.80
    });
    const alloyMat = new T.MeshStandardMaterial({
      color: 0xd6dde6,
      metalness: 0.92,
      roughness: 0.16
    });
    const chromeMat = new T.MeshStandardMaterial({
      color: 0xe6ecf4,
      metalness: 0.95,
      roughness: 0.10
    });
    const tireMat = new T.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.88,
      metalness: 0.05
    });
    const caliperMat = new T.MeshStandardMaterial({
      color: 0xd91e26,
      metalness: 0.35,
      roughness: 0.35
    });
    const engineAmberMat = new T.MeshStandardMaterial({
      color: 0xd98a2b,
      metalness: 0.72,
      roughness: 0.28
    });
    const headLedMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf4f9ff,
      emissiveIntensity: 0.7,
      roughness: 0.12
    });
    const tailLedMat = new T.MeshStandardMaterial({
      color: 0xff2228,
      emissive: 0xff1a22,
      emissiveIntensity: 0.75,
      roughness: 0.15
    });

    const chassis = new T.Group();
    group.add(chassis);

    // Main wedge fuselage side profile (YZ plane extruded across width 1.66m)
    const hullShape = new T.Shape();
    hullShape.moveTo(2.16, 0.20);   // front nose lower edge
    hullShape.lineTo(2.18, 0.36);   // sharp front tip
    hullShape.lineTo(1.76, 0.56);   // front fender crest
    hullShape.lineTo(1.06, 0.67);   // hood base of windshield
    hullShape.lineTo(0.24, 1.09);   // windshield top header
    hullShape.lineTo(-0.44, 1.11);  // roof apex
    hullShape.lineTo(-1.82, 0.86);  // fastback engine spine
    hullShape.lineTo(-2.14, 0.78);  // rear deck lip
    hullShape.lineTo(-2.12, 0.22);  // rear lower fascia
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
    hullGeo.rotateY(-Math.PI / 2); // shape X -> +Z, shape Y -> +Y
    chassis.add(setShadow(new T.Mesh(hullGeo, paintMat), true, true));

    // Sculpted side fender & door pods with true wheel-arch cutouts around z=+1.36 & z=-1.34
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
    // Rear wheel arch cutout (center z = -1.34, r = 0.38, clockwise over top)
    sidePodShape.absarc(-1.34, 0.34, 0.38, Math.PI + 0.32, -0.32, true);
    sidePodShape.lineTo(1.00, 0.22);
    // Front wheel arch cutout (center z = +1.36, r = 0.38, clockwise over top)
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

      // Aggressive side air intake scoop behind door
      const intakeHousing = new T.Mesh(new T.BoxGeometry(0.14, 0.28, 0.42), matteTrimMat);
      intakeHousing.position.set(sx * 0.88, 0.56, -0.58);
      intakeHousing.rotation.y = sx * 0.16;
      chassis.add(intakeHousing);

      const intakeFin = new T.Mesh(new T.BoxGeometry(0.15, 0.03, 0.34), paintMat);
      intakeFin.position.set(sx * 0.92, 0.56, -0.58);
      intakeFin.rotation.y = sx * 0.12;
      chassis.add(intakeFin);

      // Dark wheel well upper arch liners (recessed behind upper wheel half)
      for (const wz of [1.36, -1.34]) {
        const well = new T.Mesh(new T.CylinderGeometry(0.37, 0.37, 0.22, 16, 1, false, 0, Math.PI), matteTrimMat);
        well.rotation.z = Math.PI / 2;
        well.position.set(sx * 0.72, 0.34, wz);
        chassis.add(well);
      }

      // Sleek aero side mirror
      const stalk = new T.Mesh(new T.BoxGeometry(0.14, 0.028, 0.045), carbonMat);
      stalk.position.set(sx * 0.94, 0.76, 0.64);
      stalk.rotation.z = sx * 0.22;
      chassis.add(stalk);
      const mirrorCap = new T.Mesh(new T.BoxGeometry(0.14, 0.068, 0.095), paintMat);
      mirrorCap.position.set(sx * 1.02, 0.79, 0.61);
      mirrorCap.rotation.y = sx * -0.20;
      chassis.add(setShadow(mirrorCap, true, true));

      // Carbon fiber side skirt
      const skirt = new T.Mesh(new T.BoxGeometry(0.16, 0.055, 1.94), carbonMat);
      skirt.position.set(sx * 0.93, 0.16, 0.01);
      chassis.add(setShadow(skirt, true, true));

      // Angular hood nostril vent
      const hoodVent = new T.Mesh(new T.BoxGeometry(0.28, 0.025, 0.34), matteTrimMat);
      hoodVent.position.set(sx * 0.34, 0.62, 1.40);
      hoodVent.rotation.x = 0.18;
      chassis.add(hoodVent);
    }

    // Underbody dark floorpan
    const floorPan = new T.Mesh(new T.BoxGeometry(1.76, 0.06, 4.18), matteTrimMat);
    floorPan.position.set(0, 0.15, 0.0);
    chassis.add(floorPan);

    // Carbon-fiber front splitter (with twin vertical aero endplates)
    const splitter = new T.Mesh(new T.BoxGeometry(1.94, 0.042, 0.38), carbonMat);
    splitter.position.set(0, 0.135, 2.04);
    chassis.add(setShadow(splitter, true, true));
    for (const sx of [-0.96, 0.96]) {
      const endplate = new T.Mesh(new T.BoxGeometry(0.032, 0.11, 0.32), carbonMat);
      endplate.position.set(sx, 0.18, 2.02);
      chassis.add(endplate);
    }
    // Front lower aggressive center intake grille
    const frontGrille = new T.Mesh(new T.BoxGeometry(1.28, 0.14, 0.14), matteTrimMat);
    frontGrille.position.set(0, 0.25, 2.13);
    chassis.add(frontGrille);

    // Sloped tinted glass canopy (windshield + side windows + dark cabin interior)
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
    const canopyMesh = new T.Mesh(canopyGeo, glassMat);
    chassis.add(canopyMesh);

    // Interior dark seats & dashboard visible subtly through tinted canopy
    for (const sx of [-0.34, 0.34]) {
      const seat = new T.Mesh(new T.BoxGeometry(0.38, 0.42, 0.36), matteTrimMat);
      seat.position.set(sx, 0.64, -0.10);
      seat.rotation.x = -0.22;
      chassis.add(seat);
    }

    // Louvered rear engine cover with subtle amber V12 detail underneath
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

    // Stepped carbon engine louvers (5 slats)
    for (let i = 0; i < 5; i++) {
      const louver = new T.Mesh(new T.BoxGeometry(0.94 - i * 0.03, 0.024, 0.13), carbonMat);
      louver.position.set(0, 0.93 - i * 0.022, -0.76 - i * 0.21);
      louver.rotation.x = -0.24;
      chassis.add(setShadow(louver, true, false));
    }

    // Rear fascia mesh grille + carbon diffuser (4 vertical fins)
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

    // Quad chrome exhaust tips
    for (const ex of [-0.30, -0.17, 0.17, 0.30]) {
      const pipe = new T.Mesh(new T.CylinderGeometry(0.044, 0.044, 0.14, 14), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.28, -2.16);
      chassis.add(pipe);
    }

    // Sleek GT rear wing spoiler (carbon blade + twin pylons, top ~1.12m)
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

    // Iconic Y-shaped emissive white LED headlights
    for (const sx of [-1, 1]) {
      const housing = new T.Mesh(new T.BoxGeometry(0.32, 0.09, 0.18), matteTrimMat);
      housing.position.set(sx * 0.66, 0.45, 1.98);
      housing.rotation.set(0.28, sx * -0.18, 0);
      chassis.add(housing);

      // Main stem + upper/lower Y-arms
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

    // Glowing red full-width LED rear tailbar + Y-signature ends
    const tailBar = new T.Mesh(new T.BoxGeometry(1.52, 0.026, 0.03), tailLedMat);
    tailBar.position.set(0, 0.69, -2.16);
    chassis.add(tailBar);
    for (const sx of [-1, 1]) {
      const tailEnd = new T.Mesh(new T.BoxGeometry(0.16, 0.038, 0.035), tailLedMat);
      tailEnd.position.set(sx * 0.76, 0.70, -2.155);
      tailEnd.rotation.z = sx * 0.25;
      chassis.add(tailEnd);
    }

    // Night headlight PointLight illuminating the road ahead (+Z)
    const headLight = new T.PointLight(0xeef5ff, 0, 14, 1.6);
    headLight.position.set(0, 0.56, 2.65);
    headLight.castShadow = false;
    group.add(headLight);

    // Subtle additive road beam cones ahead (+Z) at night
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

    // 4 Wide wheels with multi-spoke silver alloy rims & red brake calipers (y=0 ground)
    const WHEEL_RADIUS = 0.34;
    const steerPivots = [];
    const wheelSpins = [];

    function buildWheel(x, z, width, isFront) {
      const pivot = new T.Group();
      pivot.position.set(x, WHEEL_RADIUS, z);
      group.add(pivot);

      const spin = new T.Group();
      pivot.add(spin);

      // Wide tire
      const tire = new T.Mesh(new T.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, width, 24), tireMat);
      tire.rotation.z = Math.PI / 2;
      setShadow(tire, true, true);
      spin.add(tire);

      // Outer sidewall bevel ring
      const sideSign = x >= 0 ? 1 : -1;
      const rimBarrel = new T.Mesh(new T.CylinderGeometry(0.245, 0.245, width + 0.008, 22), matteTrimMat);
      rimBarrel.rotation.z = Math.PI / 2;
      spin.add(rimBarrel);

      // Outer silver lip
      const lip = new T.Mesh(new T.TorusGeometry(0.238, 0.012, 8, 22), alloyMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = sideSign * (width * 0.5 - 0.01);
      spin.add(lip);

      // 10 multi-spoke silver alloy spokes
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const spoke = new T.Mesh(new T.BoxGeometry(0.018, 0.44, 0.022), alloyMat);
        spoke.position.x = sideSign * (width * 0.5 - 0.012);
        spoke.rotation.x = ang;
        spin.add(spoke);
      }

      // Center hub cap
      const cap = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, 0.022, 12), alloyMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = sideSign * (width * 0.5);
      spin.add(cap);

      // Stationary brake rotor & red caliper inside pivot (non-spinning)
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

    function setColor(name) {
      paintMat.color.setHex(resolveColor(name));
    }

    function update({ speed = 0, steer = 0, dt = 0.016, t = 0, isNight = false } = {}) {
      const safeDt = Math.max(0, Math.min(0.1, dt));
      const spinDelta = (speed * safeDt) / WHEEL_RADIUS;
      for (const w of wheelSpins) {
        w.rotation.x += spinDelta;
      }

      const clampedSteer = Math.max(-0.48, Math.min(0.48, steer));
      for (const p of steerPivots) {
        p.rotation.y += (clampedSteer - p.rotation.y) * Math.min(1, safeDt * 12);
      }

      // Subtle engine idle micro-suspension shimmer (wheels remain grounded)
      chassis.position.y = Math.sin(t * 28) * 0.0018;

      headLedMat.emissiveIntensity = isNight ? 3.2 : 0.7;
      tailLedMat.emissiveIntensity = isNight ? 3.4 : 0.75;
      headLight.intensity = isNight ? 2.6 : 0;
      for (const b of beams) b.visible = isNight;
      if (isNight) beamMat.opacity = 0.18;
    }

    return { group, setColor, update };
  }

  // ---------------------------------------------------------------------------
  // 4. Main Battle Tank (~4.9m x 2.75m x 2.15m, tracks at y=0, +Z)
  // ---------------------------------------------------------------------------
  function createTank() {
    const group = new T.Group();
    group.name = 'special_tank';

    const armorMat = new T.MeshStandardMaterial({
      color: 0x4b5c3b,
      roughness: 0.72,
      metalness: 0.28
    });
    const darkArmorMat = new T.MeshStandardMaterial({
      color: 0x354229,
      roughness: 0.76,
      metalness: 0.32
    });
    const skirtMat = new T.MeshStandardMaterial({
      color: 0x2c3624,
      roughness: 0.74,
      metalness: 0.34
    });
    const trackMat = new T.MeshStandardMaterial({
      color: 0x1b1e21,
      roughness: 0.88,
      metalness: 0.22
    });
    const steelMat = new T.MeshStandardMaterial({
      color: 0x24292e,
      roughness: 0.55,
      metalness: 0.65
    });
    const headLedMat = new T.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffe9a6,
      emissiveIntensity: 0.4,
      roughness: 0.18
    });
    const tailLedMat = new T.MeshStandardMaterial({
      color: 0xc22026,
      emissive: 0xff2424,
      emissiveIntensity: 0.3,
      roughness: 0.25
    });

    // 1. Sloped Olive-Drab Armored Hull (4.8m long, bottom clear of ground at y=0.34)
    const hullShape = new T.Shape();
    hullShape.moveTo(2.40, 0.64);   // front glacis tip
    hullShape.lineTo(1.62, 1.04);   // upper glacis slope
    hullShape.lineTo(-2.22, 1.04);  // hull roof / engine deck
    hullShape.lineTo(-2.40, 0.76);  // rear sloped plate
    hullShape.lineTo(-2.12, 0.34);  // rear belly
    hullShape.lineTo(2.04, 0.34);   // lower glacis belly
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
    group.add(setShadow(new T.Mesh(hullGeo, armorMat), true, true));

    // Upper fender sponsons over the tracks (width 2.75m: x from -1.375 to +1.375)
    for (const sx of [-1, 1]) {
      const sponson = new T.Mesh(new T.BoxGeometry(0.52, 0.14, 4.58), armorMat);
      sponson.position.set(sx * 1.115, 0.94, 0.0);
      group.add(setShadow(sponson, true, true));

      // Segmented armored side skirts (6 plates per side, covering upper wheel rims)
      for (let i = 0; i < 6; i++) {
        const plate = new T.Mesh(new T.BoxGeometry(0.06, 0.40, 0.72), i % 2 === 0 ? skirtMat : darkArmorMat);
        plate.position.set(sx * 1.345, 0.68, -1.85 + i * 0.74);
        group.add(setShadow(plate, true, true));
      }

      // Front & rear armored mudflaps
      const fFlap = new T.Mesh(new T.BoxGeometry(0.50, 0.22, 0.06), darkArmorMat);
      fFlap.position.set(sx * 1.115, 0.84, 2.30);
      fFlap.rotation.x = 0.28;
      group.add(fFlap);
    }

    // Driver vision periscope block at front hull center
    const driverHood = new T.Mesh(new T.BoxGeometry(0.46, 0.12, 0.32), darkArmorMat);
    driverHood.position.set(0, 1.07, 1.48);
    group.add(driverHood);
    for (const px of [-0.12, 0, 0.12]) {
      const periscope = new T.Mesh(new T.BoxGeometry(0.08, 0.05, 0.06), steelMat);
      periscope.position.set(px, 1.13, 1.62);
      group.add(periscope);
    }

    // Rear engine exhaust grilles & louver fins
    const engineDeck = new T.Mesh(new T.BoxGeometry(1.42, 0.06, 1.18), darkArmorMat);
    engineDeck.position.set(0, 1.06, -1.52);
    group.add(engineDeck);
    for (let i = 0; i < 6; i++) {
      const grilleBar = new T.Mesh(new T.BoxGeometry(1.26, 0.03, 0.07), steelMat);
      grilleBar.position.set(0, 1.09, -1.12 - i * 0.16);
      group.add(grilleBar);
    }
    for (const ex of [-0.52, 0.52]) {
      const exhaust = new T.Mesh(new T.BoxGeometry(0.32, 0.14, 0.12), steelMat);
      exhaust.position.set(ex, 0.86, -2.38);
      group.add(exhaust);

      const tail = new T.Mesh(new T.BoxGeometry(0.10, 0.05, 0.04), tailLedMat);
      tail.position.set(ex * 1.95, 0.90, -2.32);
      group.add(tail);
    }

    // Front armored headlights + brush guards
    for (const sx of [-0.94, 0.94]) {
      const lamp = new T.Mesh(new T.CylinderGeometry(0.065, 0.065, 0.10, 12), darkArmorMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(sx, 1.04, 2.08);
      group.add(lamp);

      const lens = new T.Mesh(new T.CircleGeometry(0.055, 12), headLedMat);
      lens.position.set(sx, 1.04, 2.135);
      group.add(lens);

      const guard = new T.Mesh(new T.BoxGeometry(0.16, 0.15, 0.12), steelMat);
      guard.position.set(sx, 1.04, 2.14);
      guard.scale.set(1, 0.18, 1);
      group.add(guard);
    }

    const headLight = new T.PointLight(0xfff0cc, 0, 13, 1.6);
    headLight.position.set(0, 1.08, 2.55);
    headLight.castShadow = false;
    group.add(headLight);

    // 2. Twin Caterpillar Track Assemblies + 12 Road Wheels + 4 Sprockets (y=0 ground)
    const ROAD_WHEEL_R = 0.28;
    const SPROCKET_R = 0.23;
    const trackWheels = [];

    // Continuous outer track belt shape (bottom rests cleanly at y = 0.00!)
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

    const beltGeo = new T.ExtrudeGeometry(beltOuter, {
      depth: 0.46,
      bevelEnabled: false
    });
    beltGeo.translate(0, 0, -0.23);
    beltGeo.rotateY(-Math.PI / 2);

    const roadWheelZs = [-1.55, -0.93, -0.31, 0.31, 0.93, 1.55];
    for (const sx of [-1, 1]) {
      const tx = sx * 1.11;
      const belt = setShadow(new T.Mesh(beltGeo, trackMat), true, true);
      belt.position.x = tx;
      group.add(belt);

      // Molded rubber track pads along bottom & front/rear slopes
      for (let i = 0; i < 16; i++) {
        const pad = new T.Mesh(new T.BoxGeometry(0.47, 0.025, 0.08), trackMat);
        pad.position.set(tx, 0.012, -1.62 + i * 0.215);
        group.add(pad);
      }

      // 6 rolling road wheels per side (12 total)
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

        // Hub cap + 6 lug bolts so rotation is visibly crisp
        const hub = new T.Mesh(new T.CylinderGeometry(0.085, 0.085, 0.44, 10), armorMat);
        hub.rotation.z = Math.PI / 2;
        wg.add(hub);
        for (let b = 0; b < 4; b++) {
          const bolt = new T.Mesh(new T.BoxGeometry(0.46, 0.032, 0.032), steelMat);
          bolt.rotation.x = (b * Math.PI) / 4;
          wg.add(bolt);
        }

        group.add(wg);
        trackWheels.push({ mesh: wg, r: ROAD_WHEEL_R });
      }

      // Front idler & rear drive sprocket
      for (const sz of [-2.02, 2.02]) {
        const sg = new T.Group();
        sg.position.set(tx, 0.56, sz);
        const sp = new T.Mesh(new T.CylinderGeometry(SPROCKET_R, SPROCKET_R, 0.40, 14), steelMat);
        sp.rotation.z = Math.PI / 2;
        sg.add(sp);
        const spokeBar = new T.Mesh(new T.BoxGeometry(0.44, 0.05, 0.40), armorMat);
        sg.add(spokeBar);
        group.add(sg);
        trackWheels.push({ mesh: sg, r: SPROCKET_R });
      }
    }

    // 3. Separate Rotating Turret Group (pivot at center of hull roof)
    const turretGroup = new T.Group();
    turretGroup.name = 'tank_turret';
    turretGroup.position.set(0, 1.05, -0.08);
    group.add(turretGroup);

    // Angled composite turret body
    const turretBase = new T.Mesh(new T.BoxGeometry(1.62, 0.54, 1.98), armorMat);
    turretBase.position.set(0, 0.30, -0.08);
    turretGroup.add(setShadow(turretBase, true, true));

    // Sloped wedge composite armor cheeks (left & right front)
    for (const sx of [-1, 1]) {
      const cheek = new T.Mesh(new T.BoxGeometry(0.74, 0.50, 0.92), armorMat);
      cheek.position.set(sx * 0.48, 0.28, 0.92);
      cheek.rotation.set(0.16, sx * -0.44, 0);
      turretGroup.add(setShadow(cheek, true, true));

      // Side reactive armor storage racks
      const rack = new T.Mesh(new T.BoxGeometry(0.14, 0.34, 1.48), darkArmorMat);
      rack.position.set(sx * 0.88, 0.32, -0.20);
      turretGroup.add(setShadow(rack, true, true));

      // Smoke grenade discharger pods on turret cheeks (harmless decorative tubes)
      const pod = new T.Mesh(new T.BoxGeometry(0.14, 0.14, 0.20), steelMat);
      pod.position.set(sx * 0.88, 0.32, 0.66);
      pod.rotation.set(-0.35, sx * 0.38, 0);
      turretGroup.add(pod);
    }

    // Rear turret bustle storage box
    const bustle = new T.Mesh(new T.BoxGeometry(1.42, 0.38, 0.48), darkArmorMat);
    bustle.position.set(0, 0.34, -1.24);
    turretGroup.add(setShadow(bustle, true, true));

    // Commander cupola hatch (~y = 1.05 + 0.82 = 1.87..2.12m) & loader hatch
    const cupola = new T.Mesh(new T.CylinderGeometry(0.32, 0.35, 0.24, 16), darkArmorMat);
    cupola.position.set(-0.36, 0.68, -0.18);
    turretGroup.add(setShadow(cupola, true, true));
    const cupolaLid = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.07, 14), armorMat);
    cupolaLid.position.set(-0.36, 0.82, -0.18);
    turretGroup.add(cupolaLid);
    const optic = new T.Mesh(new T.BoxGeometry(0.16, 0.14, 0.18), steelMat);
    optic.position.set(-0.36, 0.86, 0.04);
    turretGroup.add(optic);

    const loaderHatch = new T.Mesh(new T.CylinderGeometry(0.24, 0.26, 0.10, 14), darkArmorMat);
    loaderHatch.position.set(0.38, 0.61, -0.16);
    turretGroup.add(loaderHatch);

    // Dual thin swaying radio antennas on rear turret corners
    const antennas = [];
    for (const sx of [-0.66, 0.66]) {
      const antBase = new T.Group();
      antBase.position.set(sx, 0.56, -1.06);
      turretGroup.add(antBase);

      const spring = new T.Mesh(new T.CylinderGeometry(0.024, 0.030, 0.09, 8), steelMat);
      spring.position.y = 0.045;
      antBase.add(spring);

      const whip = new T.Mesh(new T.CylinderGeometry(0.005, 0.011, 1.02, 6), steelMat);
      whip.position.y = 0.58;
      antBase.add(whip);
      antennas.push(antBase);
    }

    // Mantlet & Long Rifled Cannon Barrel (+Z) with bore evacuator & muzzle brake
    const mantlet = new T.Mesh(new T.BoxGeometry(0.54, 0.36, 0.42), darkArmorMat);
    mantlet.position.set(0, 0.30, 1.12);
    turretGroup.add(setShadow(mantlet, true, true));

    const barrelPivot = new T.Group();
    barrelPivot.position.set(0, 0.30, 1.24);
    turretGroup.add(barrelPivot);

    const barrelRoot = new T.Mesh(new T.CylinderGeometry(0.088, 0.098, 0.90, 14), armorMat);
    barrelRoot.rotation.x = Math.PI / 2;
    barrelRoot.position.z = 0.45;
    barrelPivot.add(setShadow(barrelRoot, true, true));

    const boreEvacuator = new T.Mesh(new T.CylinderGeometry(0.125, 0.125, 0.50, 16), darkArmorMat);
    boreEvacuator.rotation.x = Math.PI / 2;
    boreEvacuator.position.z = 1.05;
    barrelPivot.add(setShadow(boreEvacuator, true, true));

    const barrelTip = new T.Mesh(new T.CylinderGeometry(0.072, 0.082, 1.26, 14), armorMat);
    barrelTip.rotation.x = Math.PI / 2;
    barrelTip.position.z = 1.88;
    barrelPivot.add(setShadow(barrelTip, true, true));

    const muzzleBrake = new T.Mesh(new T.BoxGeometry(0.22, 0.18, 0.24), steelMat);
    muzzleBrake.position.z = 2.55;
    barrelPivot.add(setShadow(muzzleBrake, true, true));

    // 4. Harmless Celebratory Smoke / Confetti Puff Pool at Barrel Tip
    const puffGroup = new T.Group();
    puffGroup.position.set(0, 0, 2.70);
    puffGroup.visible = false;
    barrelPivot.add(puffGroup);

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
        vx: (Math.random() - 0.5) * 1.4,
        vy: 0.4 + Math.random() * 1.1,
        vz: 1.8 + Math.random() * 2.4,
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
        vx: (Math.random() - 0.5) * 3.8,
        vy: 1.0 + Math.random() * 2.8,
        vz: 2.2 + Math.random() * 3.4,
        spin: (Math.random() - 0.5) * 14
      });
    }

    const PUFF_DURATION = 0.9;
    let puffTime = -1;

    function triggerPuff() {
      puffTime = 0;
      puffGroup.visible = true;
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

    function update({ speed = 0, turretYaw = 0, dt = 0.016, t = 0, isNight = false } = {}) {
      const safeDt = Math.max(0, Math.min(0.1, dt));

      // Spin all 12 road wheels & 4 sprockets
      for (const w of trackWheels) {
        w.mesh.rotation.x += (speed * safeDt) / w.r;
      }

      // Smoothly rotate turret yaw toward target (shortest angular path)
      const diff = wrapAngle(turretYaw - turretGroup.rotation.y);
      turretGroup.rotation.y += diff * Math.min(1, safeDt * 10);

      // Dual antenna natural sway
      const speedSway = Math.min(0.22, Math.abs(speed) * 0.02);
      antennas.forEach((ant, idx) => {
        const phase = t * 5.2 + idx * 1.7;
        ant.rotation.x = -speedSway + Math.sin(phase) * 0.055;
        ant.rotation.z = Math.cos(phase * 0.83) * 0.045;
      });

      // Night headlights
      headLedMat.emissiveIntensity = isNight ? 3.0 : 0.4;
      tailLedMat.emissiveIntensity = isNight ? 2.4 : 0.3;
      headLight.intensity = isNight ? 2.4 : 0;

      // Update harmless celebratory smoke/confetti puff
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
            if (p.kind === 'confetti') {
              p.vy -= 4.8 * safeDt;
            } else {
              p.vy += 0.35 * safeDt;
            }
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
          // Subtle barrel celebratory recoil kick
          const kick = Math.sin(Math.min(1, u * 4) * Math.PI) * 0.08 * (1 - u);
          barrelPivot.position.z = 1.24 - kick;
        }
      } else {
        barrelPivot.position.z = 1.24;
      }
    }

    return { group, turretGroup, triggerPuff, update };
  }

  return {
    createAK47,
    createLighter,
    createLamborghini,
    createTank,
    LAMBO_COLORS
  };
}
