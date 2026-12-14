// =============================================================================
// THPT NGUYEN TRAI 3D - FIRST-PERSON VIEWMODEL & COCKPIT OVERLAY (Three.js r170)
// Renders in a depth-cleared overlay pass via postfx.render(camera, overlay).
// Supports:
//   - Empty hand ('none') with Minecraft-style avatar-matched sleeve/skin
//   - AK-47 ('ak47') two-handed stance, ADS (FOV 58 -> 45), recoil, muzzle flash, reload
//   - Zippo Lighter ('lighter') flip cap, animated flame, warm hand PointLight, flare
//   - Food/Drink ('bread' | 'rice' | 'tea') with Minecraft eating/drinking bob
//   - Lamborghini cockpit ('lambo') carbon/Alcantara wheel, glowing dash, both hands
//   - Tank gunner view ('tank') armored viewport frame + 120mm cannon recoil
// =============================================================================

import { avatarDefaults, skinTones, normalizeAvatar } from '/student.js';
import { LAMBO_COLORS } from '/special-items.js';

const BASE_FOV = 58;
const ADS_FOV = 45;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function damp(cur, target, lambda, dt) {
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}

function validHex(v) {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '';
}

function shadeHex(hex, amt) {
  const h = validHex(hex);
  if (!h) return hex;
  const n = parseInt(h.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(c + (amt >= 0 ? (255 - c) * amt : c * amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

function resolveSkinHex(skin) {
  return skinTones[skin] || skinTones[avatarDefaults.skin] || '#ffd9c3';
}

function resolveUniformStyle(uniform, topColor = '') {
  const tc = validHex(topColor);
  if (uniform === 'jacket') {
    const sleeve = tc || '#f2f4f7';
    const trim = tc ? shadeHex(tc, -0.30) : '#7a1f35';
    return { sleeve, cuff: trim, stripe: tc ? '#f2f4f7' : '#7a1f35', hasStripe: true };
  }
  if (uniform === 'sport') {
    const sleeve = tc || '#0a63b7';
    return { sleeve, cuff: '#f2f4f7', stripe: '#f2f4f7', hasStripe: true };
  }
  if (uniform === 'hoodie') {
    const sleeve = tc || '#355c7d';
    return { sleeve, cuff: shadeHex(sleeve, -0.24), stripe: shadeHex(sleeve, 0.22), hasStripe: false };
  }
  if (uniform === 'aodai') {
    const sleeve = tc || '#f4f6fb';
    return { sleeve, cuff: shadeHex(sleeve, -0.10), stripe: '#d4a954', hasStripe: false };
  }
  if (uniform === 'vest') {
    const vestAccent = tc || '#1f2b48';
    return { sleeve: '#f3f5f8', cuff: vestAccent, stripe: vestAccent, hasStripe: true };
  }
  // shirt (default)
  const sleeve = tc || '#f3f5f8';
  return { sleeve, cuff: tc ? shadeHex(sleeve, -0.12) : '#dfe4ee', stripe: '#9aa4b2', hasStripe: false };
}

function createMinecraftArm(T, side = 'right') {
  const root = new T.Group();
  root.name = `fpv_arm_${side}`;

  const skinMat = new T.MeshStandardMaterial({
    color: resolveSkinHex(avatarDefaults.skin),
    roughness: 0.74,
    metalness: 0.02
  });
  const sleeveMat = new T.MeshStandardMaterial({
    color: 0xf3f5f8,
    roughness: 0.80,
    metalness: 0.02
  });
  const cuffMat = new T.MeshStandardMaterial({
    color: 0xdfe4ee,
    roughness: 0.72,
    metalness: 0.04
  });
  const stripeMat = new T.MeshStandardMaterial({
    color: 0x0a63b7,
    roughness: 0.70,
    metalness: 0.05
  });

  // Forearm sleeve extends along +Z (toward shoulder), hand extends along -Z (forward)
  const sleeve = new T.Mesh(new T.BoxGeometry(0.092, 0.092, 0.28), sleeveMat);
  sleeve.position.set(0, 0, 0.04);
  root.add(sleeve);

  const cuff = new T.Mesh(new T.BoxGeometry(0.098, 0.098, 0.036), cuffMat);
  cuff.position.set(0, 0, -0.105);
  root.add(cuff);

  const stripeSign = side === 'right' ? 1 : -1;
  const stripe = new T.Mesh(new T.BoxGeometry(0.012, 0.026, 0.27), stripeMat);
  stripe.position.set(stripeSign * 0.043, 0.008, 0.04);
  stripe.visible = false;
  root.add(stripe);

  // Blocky Minecraft hand / fist
  const hand = new T.Mesh(new T.BoxGeometry(0.088, 0.088, 0.132), skinMat);
  hand.position.set(0, 0, -0.186);
  root.add(hand);

  // Subtle blocky thumb + knuckle bar for crisp FPS readability
  const thumb = new T.Mesh(new T.BoxGeometry(0.030, 0.036, 0.068), skinMat);
  thumb.position.set(-stripeSign * 0.042, 0.024, -0.168);
  thumb.rotation.y = stripeSign * 0.12;
  root.add(thumb);

  const fingers = new T.Mesh(new T.BoxGeometry(0.084, 0.024, 0.030), skinMat);
  fingers.position.set(0, -0.028, -0.244);
  root.add(fingers);

  function setAppearance(avatar) {
    const a = normalizeAvatar(avatar);
    skinMat.color.set(resolveSkinHex(a.skin));
    const u = resolveUniformStyle(a.uniform, a.topColor);
    sleeveMat.color.set(u.sleeve);
    cuffMat.color.set(u.cuff);
    stripeMat.color.set(u.stripe);
    stripe.visible = u.hasStripe;
  }

  return {
    root,
    sleeve,
    cuff,
    stripe,
    rightSleeve: side === 'right' ? sleeve : null,
    leftSleeve: side === 'left' ? sleeve : null,
    setAppearance
  };
}

function buildFallbackFoodProp(T, kind) {
  const group = new T.Group();
  group.name = `fpv_fallback_food_${kind}`;

  if (kind === 'tea') {
    const cupMat = new T.MeshPhysicalMaterial({
      color: 0xeef5fa,
      transparent: true,
      opacity: 0.45,
      roughness: 0.15,
      metalness: 0.02
    });
    const teaMat = new T.MeshStandardMaterial({ color: 0xc98a4b, roughness: 0.35 });
    const bobaMat = new T.MeshStandardMaterial({ color: 0x1e1512, roughness: 0.45 });
    const lidMat = new T.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.25 });
    const strawMat = new T.MeshStandardMaterial({ color: 0x17876d, roughness: 0.35 });

    const tea = new T.Mesh(new T.CylinderGeometry(0.034, 0.024, 0.092, 14), teaMat);
    tea.position.y = 0.050;
    group.add(tea);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pearl = new T.Mesh(new T.SphereGeometry(0.0055, 8, 8), bobaMat);
      pearl.position.set(Math.cos(a) * 0.013, 0.012 + (i % 2) * 0.006, Math.sin(a) * 0.013);
      group.add(pearl);
    }

    const cup = new T.Mesh(new T.CylinderGeometry(0.037, 0.026, 0.108, 16), cupMat);
    cup.position.y = 0.054;
    group.add(cup);

    const lid = new T.Mesh(new T.SphereGeometry(0.037, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat);
    lid.position.y = 0.108;
    group.add(lid);

    const straw = new T.Mesh(new T.CylinderGeometry(0.0042, 0.0042, 0.115, 10), strawMat);
    straw.position.set(0.008, 0.132, 0);
    straw.rotation.z = -0.14;
    group.add(straw);
  } else if (kind === 'rice') {
    const bowlMat = new T.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.22 });
    const rimMat = new T.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.32 });
    const riceMat = new T.MeshStandardMaterial({ color: 0xfffcf4, roughness: 0.86 });
    const noriMat = new T.MeshStandardMaterial({ color: 0x1d2b20, roughness: 0.78 });
    const stickMat = new T.MeshStandardMaterial({ color: 0xb8844c, roughness: 0.55 });

    const bowl = new T.Mesh(new T.CylinderGeometry(0.064, 0.036, 0.056, 18), bowlMat);
    bowl.position.y = 0.030;
    group.add(bowl);

    const rim = new T.Mesh(new T.TorusGeometry(0.063, 0.003, 8, 20), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.057;
    group.add(rim);

    const mound = new T.Mesh(new T.SphereGeometry(0.056, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), riceMat);
    mound.scale.set(1, 0.62, 1);
    mound.position.y = 0.048;
    group.add(mound);

    const garnish = new T.Mesh(new T.BoxGeometry(0.022, 0.006, 0.016), noriMat);
    garnish.position.set(0, 0.084, 0);
    group.add(garnish);

    for (const s of [-0.006, 0.006]) {
      const stick = new T.Mesh(new T.CylinderGeometry(0.002, 0.0012, 0.145, 6), stickMat);
      stick.rotation.set(0.24, 0, Math.PI * 0.42 + s * 3.0);
      stick.position.set(0.012, 0.070, s);
      group.add(stick);
    }
  } else {
    // Vietnamese Bánh Mì loaf wrapped in parchment cuff
    const crustMat = new T.MeshStandardMaterial({ color: 0xd48e3b, roughness: 0.68 });
    const slashMat = new T.MeshStandardMaterial({ color: 0xf1cc86, roughness: 0.78 });
    const paperMat = new T.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.85 });

    const loaf = new T.Mesh(new T.CapsuleGeometry(0.028, 0.12, 8, 14), crustMat);
    loaf.rotation.x = Math.PI / 2;
    loaf.scale.set(1.0, 1.0, 0.88);
    loaf.position.set(0, 0.032, -0.02);
    group.add(loaf);

    for (const sz of [-0.055, -0.020, 0.015]) {
      const slash = new T.Mesh(new T.BoxGeometry(0.026, 0.006, 0.010), slashMat);
      slash.position.set(0, 0.055, sz);
      slash.rotation.y = 0.35;
      group.add(slash);
    }

    const wrap = new T.Mesh(new T.CylinderGeometry(0.030, 0.029, 0.075, 14), paperMat);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.set(0, 0.031, 0.022);
    group.add(wrap);
  }

  return { group };
}

function createMuzzleFlash(T) {
  const flashGroup = new T.Group();
  flashGroup.name = 'fpv_muzzle_flash';
  flashGroup.visible = false;

  const coreMat = new T.MeshBasicMaterial({
    color: 0xfff3b8,
    transparent: true,
    opacity: 0.95,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  });
  const petalMat = new T.MeshBasicMaterial({
    color: 0xff8c24,
    transparent: true,
    opacity: 0.85,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide
  });

  const core = new T.Mesh(new T.SphereGeometry(0.026, 8, 8), coreMat);
  core.scale.set(1, 1, 1.8);
  flashGroup.add(core);

  const planeGeo = new T.PlaneGeometry(0.14, 0.044);
  for (let i = 0; i < 3; i++) {
    const p = new T.Mesh(planeGeo, petalMat);
    p.rotation.z = (i * Math.PI) / 3;
    flashGroup.add(p);
  }

  const coneGeo = new T.ConeGeometry(0.032, 0.13, 8);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 0.06);
  const cone = new T.Mesh(coneGeo, petalMat);
  flashGroup.add(cone);

  return { group: flashGroup, coreMat, petalMat };
}

export function createFpvViewmodel(T, specialFactory) {
  const overlayScene = new T.Scene();
  overlayScene.name = 'fpv_overlay_scene';

  const overlayCamera = new T.PerspectiveCamera(BASE_FOV, 1, 0.02, 20);
  overlayCamera.position.set(0, 0, 0);
  overlayCamera.lookAt(0, 0, -1);

  // Synced FPV lighting (balanced for AgXToneMapping at exposure 1.06)
  const hemiLight = new T.HemisphereLight(0x88c8f7, 0x6b4532, 0.78);
  const dirLight = new T.DirectionalLight(0xffe8c2, 1.92);
  dirLight.position.set(1.4, 2.2, 1.6);
  dirLight.castShadow = false;
  const fillLight = new T.DirectionalLight(0x7ca8db, 0.52);
  fillLight.position.set(-1.6, 0.4, 1.2);
  fillLight.castShadow = false;

  const fxPointLight = new T.PointLight(0xff9c38, 0, 2.6, 1.8);
  fxPointLight.position.set(0.18, -0.10, -0.45);
  fxPointLight.castShadow = false;

  overlayScene.add(hemiLight, dirLight, fillLight, fxPointLight);

  // Root container driven by procedural bob/sway/equip/landing
  const motionRoot = new T.Group();
  motionRoot.name = 'fpv_motion_root';
  overlayScene.add(motionRoot);

  // Reusable Minecraft arms for each rig (kept distinct per mode so transitions stay clean)
  const handOnlyArm = createMinecraftArm(T, 'right');
  const akRightArm = createMinecraftArm(T, 'right');
  const akLeftArm = createMinecraftArm(T, 'left');
  const lighterArm = createMinecraftArm(T, 'right');
  const foodArm = createMinecraftArm(T, 'right');
  const lamboRightArm = createMinecraftArm(T, 'right');
  const lamboLeftArm = createMinecraftArm(T, 'left');

  const allArms = [
    handOnlyArm,
    akRightArm,
    akLeftArm,
    lighterArm,
    foodArm,
    lamboRightArm,
    lamboLeftArm
  ];

  // ---------------------------------------------------------------------------
  // 1. Empty Hand Rig ('none')
  // ---------------------------------------------------------------------------
  const emptyRig = new T.Group();
  emptyRig.name = 'fpv_rig_none';
  handOnlyArm.root.position.set(0.30, -0.25, -0.34);
  handOnlyArm.root.rotation.set(0.32, -0.44, 0.16);
  emptyRig.add(handOnlyArm.root);
  motionRoot.add(emptyRig);

  // ---------------------------------------------------------------------------
  // 2. AK-47 Rig ('ak47')
  // ---------------------------------------------------------------------------
  const akRig = new T.Group();
  akRig.name = 'fpv_rig_ak47';
  const akProp = specialFactory?.createAK47?.() || { group: new T.Group() };
  const akMount = new T.Group();
  akMount.rotation.y = Math.PI; // Flip +Z barrel -> -Z camera forward
  akMount.add(akProp.group);
  akRig.add(akMount);

  const fallbackAkMuzzle = new T.Object3D();
  fallbackAkMuzzle.position.set(0, 0.094, 0.525);
  akProp.group.add(fallbackAkMuzzle);

  const akFlash = createMuzzleFlash(T);
  akRig.add(akFlash.group);

  // Right arm grips pistol grip (at local 0,0,0) from rear-right
  akRightArm.root.position.set(0.11, -0.14, 0.14);
  akRightArm.root.rotation.set(0.34, -0.34, 0.08);
  akRig.add(akRightArm.root);

  // Left support arm reaches from lower-left to wooden handguard (z ≈ -0.24)
  akLeftArm.root.position.set(-0.20, -0.13, -0.05);
  akLeftArm.root.rotation.set(0.30, 0.72, -0.16);
  akRig.add(akLeftArm.root);

  motionRoot.add(akRig);

  // ---------------------------------------------------------------------------
  // 3. Zippo Lighter Rig ('lighter')
  // ---------------------------------------------------------------------------
  const lighterRig = new T.Group();
  lighterRig.name = 'fpv_rig_lighter';
  const lighterProp = specialFactory?.createLighter?.() || { group: new T.Group() };
  const lighterMount = new T.Group();
  lighterMount.position.set(-0.02, 0.015, -0.045);
  lighterMount.rotation.set(0.08, -0.35, -0.05);
  lighterMount.scale.setScalar(1.25);
  lighterMount.add(lighterProp.group);
  lighterRig.add(lighterMount);

  lighterArm.root.position.set(0.10, -0.14, 0.14);
  lighterArm.root.rotation.set(0.32, -0.28, 0.08);
  lighterRig.add(lighterArm.root);

  motionRoot.add(lighterRig);

  // ---------------------------------------------------------------------------
  // 4. Food / Drink Rig ('bread' | 'rice' | 'tea')
  // ---------------------------------------------------------------------------
  const foodRig = new T.Group();
  foodRig.name = 'fpv_rig_food';
  const foodMount = new T.Group();
  foodMount.position.set(-0.02, -0.01, -0.05);
  foodMount.rotation.set(0.14, -0.45, 0.08);
  foodRig.add(foodMount);

  foodArm.root.position.set(0.11, -0.14, 0.14);
  foodArm.root.rotation.set(0.34, -0.30, 0.08);
  foodRig.add(foodArm.root);

  const foodProps = {};
  let activeFoodKind = '';
  function ensureFoodProp(kind) {
    const k = (kind === 'bread' || kind === 'rice' || kind === 'tea') ? kind : 'bread';
    if (activeFoodKind === k && foodProps[k]) return foodProps[k];
    for (const key of Object.keys(foodProps)) {
      if (foodProps[key]?.group) foodProps[key].group.visible = false;
    }
    if (!foodProps[k]) {
      const created = specialFactory?.createFoodProp?.(k) || buildFallbackFoodProp(T, k);
      foodProps[k] = created;
      if (created?.group) foodMount.add(created.group);
    }
    if (foodProps[k]?.group) foodProps[k].group.visible = true;
    activeFoodKind = k;
    return foodProps[k];
  }
  motionRoot.add(foodRig);

  // ---------------------------------------------------------------------------
  // 5. Lamborghini Cockpit Rig ('lambo')
  // ---------------------------------------------------------------------------
  const lamboRig = new T.Group();
  lamboRig.name = 'fpv_rig_lambo';

  const carbonMat = new T.MeshStandardMaterial({ color: 0x181c24, roughness: 0.36, metalness: 0.42 });
  const alcantaraMat = new T.MeshStandardMaterial({ color: 0x222630, roughness: 0.90, metalness: 0.04 });
  const alloyMat = new T.MeshStandardMaterial({ color: 0xc2cad6, roughness: 0.25, metalness: 0.85 });
  const redMarkerMat = new T.MeshStandardMaterial({ color: 0xe62934, roughness: 0.40 });
  const emblemMat = new T.MeshStandardMaterial({
    color: 0xf4c542,
    emissive: 0x5c4208,
    emissiveIntensity: 0.5,
    roughness: 0.28,
    metalness: 0.85
  });
  const dashBodyMat = new T.MeshStandardMaterial({ color: 0x14171f, roughness: 0.72, metalness: 0.18 });
  const dashPaintMat = new T.MeshPhysicalMaterial({
    color: LAMBO_COLORS.yellow,
    clearcoat: 1.0,
    roughness: 0.18,
    metalness: 0.52
  });
  const dashGlowMat = new T.MeshBasicMaterial({ color: 0x35d6ff });
  const nitroBarMat = new T.MeshBasicMaterial({ color: 0x2088ff });

  // Sleek instrument cowl + glowing digital dash bar at bottom
  const dashGroup = new T.Group();
  dashGroup.position.set(0, -0.34, -0.49);
  lamboRig.add(dashGroup);

  const cowl = new T.Mesh(new T.BoxGeometry(0.66, 0.085, 0.22), dashBodyMat);
  cowl.position.set(0, 0, -0.04);
  cowl.rotation.x = 0.18;
  dashGroup.add(cowl);

  const hoodAccent = new T.Mesh(new T.BoxGeometry(0.95, 0.018, 0.16), dashPaintMat);
  hoodAccent.position.set(0, 0.032, -0.22);
  hoodAccent.rotation.x = 0.08;
  dashGroup.add(hoodAccent);

  const dashScreen = new T.Mesh(new T.BoxGeometry(0.28, 0.044, 0.012), new T.MeshBasicMaterial({ color: 0x09111d }));
  dashScreen.position.set(0, 0.020, 0.07);
  dashScreen.rotation.x = -0.22;
  dashGroup.add(dashScreen);

  const rpmSegments = [];
  for (let i = 0; i < 10; i++) {
    const segMat = new T.MeshBasicMaterial({
      color: i < 6 ? 0x35e0ff : i < 8 ? 0xffb72b : 0xff3b3b
    });
    const seg = new T.Mesh(new T.BoxGeometry(0.020, 0.010, 0.005), segMat);
    seg.position.set(-0.105 + i * 0.023, 0.026, 0.077);
    seg.rotation.x = -0.22;
    dashGroup.add(seg);
    rpmSegments.push({ mesh: seg, mat: segMat, index: i });
  }

  const dashStrip = new T.Mesh(new T.BoxGeometry(0.24, 0.004, 0.004), dashGlowMat);
  dashStrip.position.set(0, 0.008, 0.075);
  dashStrip.rotation.x = -0.22;
  dashGroup.add(dashStrip);

  const nitroLed = new T.Mesh(new T.BoxGeometry(0.16, 0.005, 0.005), nitroBarMat);
  nitroLed.position.set(0, 0.015, 0.076);
  nitroLed.rotation.x = -0.22;
  dashGroup.add(nitroLed);

  // Steering wheel assembly (tilted toward driver)
  const wheelColumn = new T.Group();
  wheelColumn.position.set(0, -0.255, -0.395);
  wheelColumn.rotation.x = -0.36;
  lamboRig.add(wheelColumn);

  const wheelPivot = new T.Group();
  wheelColumn.add(wheelPivot);

  const wheelRadius = 0.145;
  // Upper/side wheel rim arcs + flat bottom sports section
  const topArc = new T.Mesh(new T.TorusGeometry(wheelRadius, 0.016, 10, 28, Math.PI * 1.48), carbonMat);
  topArc.rotation.z = -Math.PI * 0.24;
  wheelPivot.add(topArc);

  const flatBottom = new T.Mesh(new T.BoxGeometry(0.20, 0.028, 0.028), carbonMat);
  flatBottom.position.set(0, -wheelRadius * 0.78, 0);
  wheelPivot.add(flatBottom);

  for (const sx of [-1, 1]) {
    const grip = new T.Mesh(new T.CylinderGeometry(0.019, 0.019, 0.11, 10), alcantaraMat);
    grip.position.set(sx * wheelRadius * 0.96, 0.005, 0);
    grip.rotation.z = sx * -0.08;
    wheelPivot.add(grip);

    const spoke = new T.Mesh(new T.BoxGeometry(0.11, 0.024, 0.016), alloyMat);
    spoke.position.set(sx * 0.075, -0.012, -0.004);
    spoke.rotation.z = sx * -0.10;
    wheelPivot.add(spoke);

    const paddle = new T.Mesh(new T.BoxGeometry(0.024, 0.070, 0.006), alloyMat);
    paddle.position.set(sx * 0.095, 0.012, -0.024);
    paddle.rotation.z = sx * -0.18;
    wheelPivot.add(paddle);
  }
  const lowerSpoke = new T.Mesh(new T.BoxGeometry(0.032, 0.092, 0.016), alloyMat);
  lowerSpoke.position.set(0, -0.068, -0.004);
  wheelPivot.add(lowerSpoke);

  // Red 12-o'clock centering stripe
  const topMarker = new T.Mesh(new T.BoxGeometry(0.018, 0.036, 0.036), redMarkerMat);
  topMarker.position.set(0, wheelRadius, 0);
  wheelPivot.add(topMarker);

  // Center hub + golden shield crest
  const hub = new T.Mesh(new T.CylinderGeometry(0.044, 0.048, 0.028, 6), carbonMat);
  hub.rotation.x = Math.PI / 2;
  wheelPivot.add(hub);

  const crest = new T.Mesh(new T.CylinderGeometry(0.016, 0.010, 0.008, 5), emblemMat);
  crest.rotation.x = Math.PI / 2;
  crest.position.set(0, 0, 0.015);
  wheelPivot.add(crest);

  // Hands gripping 9-and-3 on the steering wheel (rotate with wheelPivot)
  lamboLeftArm.root.position.set(-0.22, -0.07, 0.14);
  lamboLeftArm.root.rotation.set(0.28, 0.34, -0.18);
  wheelPivot.add(lamboLeftArm.root);

  lamboRightArm.root.position.set(0.22, -0.07, 0.14);
  lamboRightArm.root.rotation.set(0.28, -0.34, 0.18);
  wheelPivot.add(lamboRightArm.root);

  motionRoot.add(lamboRig);

  // ---------------------------------------------------------------------------
  // 6. Tank Gunner View Rig ('tank')
  // ---------------------------------------------------------------------------
  const tankRig = new T.Group();
  tankRig.name = 'fpv_rig_tank';

  const tankArmorMat = new T.MeshStandardMaterial({ color: 0x3b482e, roughness: 0.72, metalness: 0.35 });
  const tankDarkMat = new T.MeshStandardMaterial({ color: 0x1e241b, roughness: 0.60, metalness: 0.55 });
  const tankSteelMat = new T.MeshStandardMaterial({ color: 0x2a3034, roughness: 0.45, metalness: 0.75 });
  const reticleGlowMat = new T.MeshBasicMaterial({ color: 0x57ff9a, transparent: true, opacity: 0.55 });

  // Armored gunner viewport perimeter frame (keeps center screen wide open)
  const visorGroup = new T.Group();
  visorGroup.position.set(0, 0, -0.36);
  tankRig.add(visorGroup);

  const topVisor = new T.Mesh(new T.BoxGeometry(0.92, 0.10, 0.06), tankDarkMat);
  topVisor.position.set(0, 0.255, 0);
  topVisor.rotation.x = 0.25;
  visorGroup.add(topVisor);

  const botVisor = new T.Mesh(new T.BoxGeometry(0.92, 0.12, 0.08), tankDarkMat);
  botVisor.position.set(0, -0.265, 0);
  botVisor.rotation.x = -0.20;
  visorGroup.add(botVisor);

  for (const sx of [-1, 1]) {
    const sidePillar = new T.Mesh(new T.BoxGeometry(0.14, 0.56, 0.07), tankDarkMat);
    sidePillar.position.set(sx * 0.45, 0, 0);
    sidePillar.rotation.y = sx * -0.22;
    visorGroup.add(sidePillar);

    // Subtle green rangefinder corner ticks
    const tickH = new T.Mesh(new T.BoxGeometry(0.036, 0.003, 0.002), reticleGlowMat);
    tickH.position.set(sx * 0.14, 0.11, 0.03);
    visorGroup.add(tickH);
    const tickV = new T.Mesh(new T.BoxGeometry(0.003, 0.030, 0.002), reticleGlowMat);
    tickV.position.set(sx * 0.156, 0.096, 0.03);
    visorGroup.add(tickV);
  }

  // 120mm Cannon Barrel extending lower-center (-Z) with recoil slide
  const tankBarrelGroup = new T.Group();
  tankBarrelGroup.position.set(0, -0.235, 0);
  tankRig.add(tankBarrelGroup);

  const breech = new T.Mesh(new T.BoxGeometry(0.19, 0.13, 0.24), tankSteelMat);
  breech.position.set(0, -0.02, -0.34);
  tankBarrelGroup.add(breech);

  const barrelTube = new T.Mesh(new T.CylinderGeometry(0.044, 0.052, 1.24, 16), tankArmorMat);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.set(0, 0, -0.98);
  tankBarrelGroup.add(barrelTube);

  const boreEvac = new T.Mesh(new T.CylinderGeometry(0.068, 0.068, 0.24, 16), tankArmorMat);
  boreEvac.rotation.x = Math.PI / 2;
  boreEvac.position.set(0, 0, -0.84);
  tankBarrelGroup.add(boreEvac);

  const muzzleBrake = new T.Mesh(new T.BoxGeometry(0.115, 0.095, 0.11), tankSteelMat);
  muzzleBrake.position.set(0, 0, -1.61);
  tankBarrelGroup.add(muzzleBrake);

  const tankMuzzleAnchor = new T.Object3D();
  tankMuzzleAnchor.position.set(0, 0, -1.68);
  tankBarrelGroup.add(tankMuzzleAnchor);

  const tankFlash = createMuzzleFlash(T);
  tankFlash.group.position.copy(tankMuzzleAnchor.position);
  tankFlash.group.rotation.y = Math.PI;
  tankFlash.group.scale.setScalar(2.8);
  tankBarrelGroup.add(tankFlash.group);

  motionRoot.add(tankRig);

  // ---------------------------------------------------------------------------
  // Runtime Animation & State
  // ---------------------------------------------------------------------------
  let overlayEnabled = false;
  let activeMode = 'none';
  let activeKey = '';
  let prevFirst = false;

  let equipProgress = 1;
  let adsTarget = false;
  let adsAmount = 0;

  let akShotKick = 0;
  let akFlashTimer = 0;
  let reloadTimer = 0;
  let reloadDuration = 1.4;

  let swingTimer = 0;
  const SWING_DUR = 0.28;

  let eatTimer = 0;
  const EAT_DUR = 0.68;

  let tankRecoil = 0;
  let tankFlashTimer = 0;

  let lighterFlareTimer = 0;
  let prevLighterLit = false;
  let lighterFlickTimer = 0;

  let bobPhase = 0;
  let bobWeight = 0;
  let prevGrounded = true;
  let landDip = 0;
  let jumpDip = 0;
  let steerSmoothed = 0;

  let lookSwayX = 0;
  let lookSwayY = 0;
  let lookTargetX = 0;
  let lookTargetY = 0;

  let cachedSkin = '';
  let cachedUniform = '';
  let cachedTopColor = '';
  let cachedLamboColor = '';

  const tmpPos = new T.Vector3();
  const tmpMuzzle = new T.Vector3();
  const tmpSunDir = new T.Vector3(0.5, 0.8, 0.4);
  const tmpColor = new T.Color();

  function setAspect(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    overlayCamera.aspect = aspect;
    overlayCamera.updateProjectionMatrix();
  }

  function syncLighting(skyFrame, sunDir, envTexture = null, envIntensity = 0) {
    const night = clamp(skyFrame?.night ?? 0, 0, 1);
    const twilight = clamp(skyFrame?.twilight ?? 0, 0, 1);
    const cloudy = clamp(skyFrame?.cloudiness ?? 0, 0, 1);

    overlayScene.environment = envTexture || null;
    overlayScene.environmentIntensity = envTexture ? clamp(envIntensity * 0.88, 0.24, 0.65) : 0;

    hemiLight.color.setHex(0x88c8f7).lerp(tmpColor.setHex(0x284072), night);
    hemiLight.groundColor.setHex(0x6b4532).lerp(tmpColor.setHex(0x161d2e), night);
    hemiLight.intensity = (0.78 + cloudy * 0.14) * (1 - night * 0.36);

    if (sunDir && typeof sunDir.x === 'number') {
      tmpSunDir.set(sunDir.x, sunDir.y, sunDir.z);
      if (tmpSunDir.lengthSq() > 0.0001) tmpSunDir.normalize();
    } else if (skyFrame?.sunDirection) {
      tmpSunDir.copy(skyFrame.sunDirection).normalize();
    }

    // Keep strong readable key-light angle on the viewmodel while tracking sun azimuth/height
    dirLight.position.set(
      1.1 + tmpSunDir.x * 1.1,
      Math.max(0.75, 1.4 + tmpSunDir.y * 1.2),
      1.2 + tmpSunDir.z * 0.9
    );

    if (night > 0.72) {
      dirLight.color.setHex(0x7ca2e8);
      dirLight.intensity = 0.76 * (1 - cloudy * 0.25);
    } else {
      if (skyFrame?.sunColor) {
        dirLight.color.copy(skyFrame.sunColor);
      } else {
        dirLight.color.setHex(0xffe8c2).lerp(tmpColor.setHex(0xff9b54), twilight * 0.8);
      }
      dirLight.intensity = (1.92 - night * 1.15) * (1 - cloudy * 0.32);
    }

    fillLight.intensity = 0.52 - night * 0.16;
  }

  function addLookDelta(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    lookTargetX = clamp(lookTargetX - dx * 0.00032, -0.055, 0.055);
    lookTargetY = clamp(lookTargetY + dy * 0.00032, -0.045, 0.045);
  }

  function setAds(on) {
    adsTarget = !!on;
  }

  function triggerShot() {
    akShotKick = 1.0;
    akFlashTimer = 0.058;
    akFlash.group.rotation.z = Math.random() * Math.PI * 2;
  }

  function triggerReload(sec = 1.4) {
    reloadDuration = Math.max(0.4, Number(sec) || 1.4);
    reloadTimer = reloadDuration;
  }

  function triggerSwing() {
    swingTimer = SWING_DUR;
  }

  function triggerEat() {
    eatTimer = EAT_DUR;
  }

  function triggerTankFire() {
    tankRecoil = 1.0;
    tankFlashTimer = 0.095;
    tankFlash.group.rotation.z = Math.random() * Math.PI * 2;
  }

  function triggerLighterFlare() {
    lighterFlareTimer = 0.38;
    lighterFlickTimer = 0.18;
    lighterProp.triggerFlare?.();
  }

  function resolveMode(state) {
    const veh = state?.vehicle || null;
    if (veh === 'tank') return { mode: 'tank', key: 'tank' };
    if (veh === 'lambo') return { mode: 'lambo', key: 'lambo' };
    if (state?.held === 'ak47') return { mode: 'ak47', key: 'ak47' };
    if (state?.held === 'lighter') return { mode: 'lighter', key: 'lighter' };
    if (state?.foodKind === 'bread' || state?.foodKind === 'rice' || state?.foodKind === 'tea') {
      return { mode: 'food', key: `food:${state.foodKind}` };
    }
    return { mode: 'none', key: 'none' };
  }

  function update(state = {}, dt = 0.016, t = 0) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
    const time = Number.isFinite(t) ? t : 0;

    const first = Boolean(state.first);
    overlayEnabled = first;

    // Update avatar skin & uniform colors when changed
    const av = normalizeAvatar(state.avatar);
    if (av.skin !== cachedSkin || av.uniform !== cachedUniform || av.topColor !== cachedTopColor) {
      cachedSkin = av.skin;
      cachedUniform = av.uniform;
      cachedTopColor = av.topColor;
      for (const arm of allArms) arm.setAppearance(av);
    }

    const { mode, key } = resolveMode(state);
    if (key !== activeKey || (first && !prevFirst)) {
      activeMode = mode;
      activeKey = key;
      equipProgress = 0;
      if (mode !== 'ak47') {
        adsAmount = 0;
        reloadTimer = 0;
      }
      if (mode === 'food') ensureFoodProp(state.foodKind);
    }
    prevFirst = first;

    // Toggle rig visibility
    emptyRig.visible = activeMode === 'none';
    akRig.visible = activeMode === 'ak47';
    lighterRig.visible = activeMode === 'lighter';
    foodRig.visible = activeMode === 'food';
    lamboRig.visible = activeMode === 'lambo';
    tankRig.visible = activeMode === 'tank';

    if (!first) {
      fxPointLight.intensity = 0;
      if (Math.abs(overlayCamera.fov - BASE_FOV) > 0.05) {
        overlayCamera.fov = BASE_FOV;
        overlayCamera.updateProjectionMatrix();
      }
      return;
    }

    // Equip raise easing
    equipProgress = Math.min(1, equipProgress + safeDt / 0.24);
    const equipEase = 1 - Math.pow(1 - equipProgress, 3);
    const equipDrop = (1 - equipEase) * -0.26;

    // Locomotion bobbing & jump/landing suspension
    const speed = Math.max(0, Number(state.speed) || 0);
    const grounded = state.grounded !== false;
    const vy = Number(state.vy) || 0;
    const inVehicle = activeMode === 'lambo' || activeMode === 'tank';

    const targetBobWeight = !inVehicle && grounded ? clamp(speed / 6.5, 0, 1) : 0;
    bobWeight = damp(bobWeight, targetBobWeight, 10, safeDt);
    bobPhase += safeDt * (speed > 5.2 ? 12.2 : 8.6) * (0.25 + bobWeight * 0.95);

    if (!prevGrounded && grounded) {
      landDip = Math.min(0.065, Math.max(0.018, Math.abs(vy) * 0.008));
    }
    prevGrounded = grounded;
    landDip = damp(landDip, 0, 14, safeDt);

    const targetJumpDip = !inVehicle && !grounded ? clamp(-vy * 0.005, -0.04, 0.045) : 0;
    jumpDip = damp(jumpDip, targetJumpDip, 10, safeDt);

    // Look lag sway decay
    lookTargetX = damp(lookTargetX, 0, 11, safeDt);
    lookTargetY = damp(lookTargetY, 0, 11, safeDt);
    lookSwayX = damp(lookSwayX, lookTargetX, 16, safeDt);
    lookSwayY = damp(lookSwayY, lookTargetY, 16, safeDt);

    // ADS smoothing & FOV narrowing (only in AK-47 mode)
    const wantAds = activeMode === 'ak47' && adsTarget && reloadTimer <= 0;
    adsAmount = damp(adsAmount, wantAds ? 1 : 0, 14, safeDt);
    const desiredFov = activeMode === 'ak47' ? BASE_FOV + (ADS_FOV - BASE_FOV) * adsAmount : BASE_FOV;
    if (Math.abs(overlayCamera.fov - desiredFov) > 0.02) {
      overlayCamera.fov = desiredFov;
      overlayCamera.updateProjectionMatrix();
    }

    const adsDamp = 1 - adsAmount * 0.72;
    const idleX = Math.cos(time * 1.6) * 0.003 * adsDamp;
    const idleY = Math.sin(time * 2.3) * 0.004 * adsDamp;
    const walkX = Math.cos(bobPhase * 0.5) * 0.015 * bobWeight * adsDamp;
    const walkY = Math.abs(Math.sin(bobPhase)) * -0.018 * bobWeight * adsDamp;

    motionRoot.position.set(
      (inVehicle ? 0 : idleX + walkX) + lookSwayX * adsDamp,
      (inVehicle ? 0 : idleY + walkY) - landDip + jumpDip + equipDrop + lookSwayY * adsDamp,
      0
    );
    motionRoot.rotation.set(
      lookSwayY * 0.6 * adsDamp,
      -lookSwayX * 0.7 * adsDamp,
      (inVehicle ? 0 : -walkX * 0.8)
    );

    // Decay action timers & dynamic point light
    akShotKick = damp(akShotKick, 0, 22, safeDt);
    akFlashTimer = Math.max(0, akFlashTimer - safeDt);
    tankRecoil = damp(tankRecoil, 0, 8.5, safeDt);
    tankFlashTimer = Math.max(0, tankFlashTimer - safeDt);
    lighterFlareTimer = Math.max(0, lighterFlareTimer - safeDt);
    lighterFlickTimer = Math.max(0, lighterFlickTimer - safeDt);
    swingTimer = Math.max(0, swingTimer - safeDt);
    eatTimer = Math.max(0, eatTimer - safeDt);
    reloadTimer = Math.max(0, reloadTimer - safeDt);

    let lightIntensity = 0;

    // Per-mode procedural animation
    if (activeMode === 'none') {
      let sx = 0, sy = 0, sz = 0, rx = 0, ry = 0, rz = 0;
      if (swingTimer > 0) {
        const u = 1 - swingTimer / SWING_DUR;
        const swingArc = Math.sin(u * Math.PI);
        const snap = Math.sin(Math.min(1, u * 1.35) * Math.PI);
        sx = -0.18 * swingArc;
        sy = 0.04 * Math.sin(u * Math.PI * 2);
        sz = -0.18 * snap;
        rx = -0.58 * snap;
        ry = 0.62 * swingArc;
        rz = 0.45 * swingArc;
      }
      emptyRig.position.set(sx, sy, sz);
      emptyRig.rotation.set(rx, ry, rz);
    } else if (activeMode === 'ak47') {
      // Dynamic muzzle flash attachment (tracks upgraded .glb muzzleAnchor if present)
      const anchor = akProp.muzzleAnchor || fallbackAkMuzzle;
      if (akFlash.group.parent !== anchor) {
        anchor.add(akFlash.group);
        akFlash.group.position.set(0, 0, 0);
      }
      if (akFlashTimer > 0) {
        akFlash.group.visible = true;
        const f = akFlashTimer / 0.058;
        akFlash.group.scale.setScalar(0.75 + f * 0.65);
        akFlash.coreMat.opacity = 0.95 * f;
        akFlash.petalMat.opacity = 0.85 * f;
        lightIntensity = Math.max(lightIntensity, 4.5 * f);
        fxPointLight.color.setHex(0xffb44c);
        akProp.group.getWorldPosition(tmpPos);
        fxPointLight.position.set(tmpPos.x, tmpPos.y + 0.08, tmpPos.z - 0.35);
      } else {
        akFlash.group.visible = false;
      }

      akProp.setRecoil?.(akShotKick);

      // Hipfire -> ADS interpolation
      const hipX = 0.22, hipY = -0.225, hipZ = -0.41;
      const adsX = 0.0, adsY = -0.133, adsZ = -0.32;
      let px = hipX + (adsX - hipX) * adsAmount;
      let py = hipY + (adsY - hipY) * adsAmount;
      let pz = hipZ + (adsZ - hipZ) * adsAmount;
      let rx = 0.015 * (1 - adsAmount);
      let ry = 0.065 * (1 - adsAmount);
      let rz = -0.025 * (1 - adsAmount);

      // Kickback (combined cleanly with akProp.setRecoil on recoilPivot)
      pz += akShotKick * (0.022 - 0.008 * adsAmount);
      rx += akShotKick * (0.028 - 0.010 * adsAmount);
      rz += akShotKick * 0.016 * Math.sin(time * 70);

      // Reload tilt & magazine swap animation
      if (reloadTimer > 0) {
        const u = 1 - reloadTimer / reloadDuration;
        const envelope = Math.sin(u * Math.PI);
        px -= 0.06 * envelope;
        py -= 0.085 * envelope;
        pz += 0.03 * envelope;
        rx -= 0.32 * envelope;
        ry += 0.36 * envelope;
        rz += 0.56 * envelope;

        // Left arm dips down mid-reload to swap mag, then reaches up to rack bolt
        const magDip = u > 0.18 && u < 0.72 ? Math.sin(((u - 0.18) / 0.54) * Math.PI) : 0;
        const rack = u >= 0.72 && u < 0.92 ? Math.sin(((u - 0.72) / 0.20) * Math.PI) : 0;
        akLeftArm.root.position.set(-0.20 - 0.04 * rack, -0.13 - 0.16 * magDip + 0.04 * rack, -0.05 + 0.11 * rack);
        akLeftArm.root.rotation.set(0.30 - 0.45 * magDip, 0.72, -0.16);
      } else {
        akLeftArm.root.position.set(-0.20, -0.13, -0.05);
        akLeftArm.root.rotation.set(0.30, 0.72, -0.16);
      }

      akRig.position.set(px, py, pz);
      akRig.rotation.set(rx, ry, rz);
    } else if (activeMode === 'lighter') {
      const lit = Boolean(state.lighterLit);
      if (lit && !prevLighterLit) lighterFlickTimer = 0.18;
      prevLighterLit = lit;

      lighterProp.setLit?.(lit);
      lighterProp.setActive?.(lit);
      lighterProp.update?.(time, false);

      const flick = lighterFlickTimer > 0 ? Math.sin((1 - lighterFlickTimer / 0.18) * Math.PI) : 0;
      lighterRig.position.set(0.23, -0.22 - flick * 0.018, -0.41 - flick * 0.025);
      lighterRig.rotation.set(0.05 - flick * 0.22, -0.24, 0.06 + flick * 0.12);

      if (lit || lighterFlareTimer > 0) {
        const flareBoost = lighterFlareTimer > 0 ? Math.sin((lighterFlareTimer / 0.38) * Math.PI) * 2.2 : 0;
        const flicker = 0.88 + Math.sin(time * 21.3) * 0.08 + Math.cos(time * 34.7) * 0.05;
        lightIntensity = Math.max(lightIntensity, (lit ? 1.55 : 0.4) * flicker + flareBoost);
        fxPointLight.color.setHex(lighterFlareTimer > 0 ? 0xffbb55 : 0xff8d2e);
        if (lighterProp.flameAnchor) {
          lighterProp.flameAnchor.getWorldPosition(tmpPos);
          fxPointLight.position.copy(tmpPos);
        } else {
          fxPointLight.position.set(0.20, -0.10, -0.45);
        }
      }
    } else if (activeMode === 'food') {
      ensureFoodProp(state.foodKind);
      let px = 0.24, py = -0.22, pz = -0.43;
      let rx = 0.04, ry = -0.22, rz = 0.05;
      if (eatTimer > 0) {
        const u = 1 - eatTimer / EAT_DUR;
        const bring = Math.sin(Math.min(1, u * 1.25) * Math.PI);
        const chew = Math.abs(Math.sin(u * Math.PI * 3.5)) * Math.sin(u * Math.PI);
        px += (0.04 - px) * bring;
        py += (-0.11 - py) * bring - chew * 0.032;
        pz += (-0.27 - pz) * bring + chew * 0.025;
        rx += 0.28 * bring + chew * 0.18;
        ry += 0.22 * bring;
        rz += 0.18 * bring;
      }
      foodRig.position.set(px, py, pz);
      foodRig.rotation.set(rx, ry, rz);
    } else if (activeMode === 'lambo') {
      const steer = clamp(Number(state.steerInput) || 0, -1, 1);
      steerSmoothed = damp(steerSmoothed, steer, 12, safeDt);
      wheelPivot.rotation.z = -steerSmoothed * 0.82;

      const lamboKey = String(state.lamboColor || 'yellow').toLowerCase();
      if (lamboKey !== cachedLamboColor) {
        cachedLamboColor = lamboKey;
        dashPaintMat.color.setHex(LAMBO_COLORS[lamboKey] ?? LAMBO_COLORS.yellow);
      }

      const nitro = Boolean(state.nitro);
      const speedNorm = clamp(speed / 24, 0, 1);
      const litCount = Math.max(1, Math.round(speedNorm * rpmSegments.length));
      for (const seg of rpmSegments) {
        const active = seg.index < litCount;
        if (nitro) {
          seg.mat.color.setHex(seg.index >= 7 ? 0x62f5ff : 0x2ca8ff);
        } else {
          seg.mat.color.setHex(
            active
              ? (seg.index < 6 ? 0x35e0ff : seg.index < 8 ? 0xffb72b : 0xff3b3b)
              : 0x162230
          );
        }
      }
      dashGlowMat.color.setHex(nitro ? 0x5df2ff : 0x35d6ff);
      nitroBarMat.color.setHex(nitro ? 0x70f8ff : 0x10283d);

      // Subtle engine / road vibration
      const vibe = speed > 0.5 ? Math.sin(time * (nitro ? 55 : 34)) * (nitro ? 0.0026 : 0.0012) : Math.sin(time * 22) * 0.0005;
      lamboRig.position.set(0, vibe, nitro ? 0.014 : 0);
      lamboRig.rotation.set(0, 0, -steerSmoothed * 0.018);
    } else if (activeMode === 'tank') {
      const barrelZ = tankRecoil * 0.24;
      tankBarrelGroup.position.set(0, -0.235, barrelZ);

      if (tankFlashTimer > 0) {
        tankFlash.group.visible = true;
        const f = tankFlashTimer / 0.095;
        tankFlash.group.scale.setScalar(2.2 + f * 1.4);
        tankFlash.coreMat.opacity = 0.95 * f;
        tankFlash.petalMat.opacity = 0.85 * f;
        lightIntensity = Math.max(lightIntensity, 5.5 * f);
        fxPointLight.color.setHex(0xffa440);
        fxPointLight.position.set(0, -0.15, -1.35);
      } else {
        tankFlash.group.visible = false;
      }

      const rumble = tankRecoil * 0.015 * Math.sin(time * 62) + (speed > 0.4 ? Math.sin(time * 28) * 0.002 : 0);
      tankRig.position.set(rumble * 0.5, rumble, tankRecoil * 0.018);
    }

    fxPointLight.intensity = lightIntensity;
  }

  function getMuzzleWorldPos(mainCamera, outVec = new T.Vector3()) {
    overlayScene.updateMatrixWorld(true);
    if (activeMode === 'tank') {
      tankMuzzleAnchor.getWorldPosition(tmpMuzzle);
    } else if (activeMode === 'ak47') {
      const anchor = akProp.muzzleAnchor || fallbackAkMuzzle;
      anchor.getWorldPosition(tmpMuzzle);
    } else if (activeMode === 'lighter') {
      if (lighterProp.flameAnchor) lighterProp.flameAnchor.getWorldPosition(tmpMuzzle);
      else tmpMuzzle.set(0.20, -0.10, -0.45);
    } else {
      tmpMuzzle.set(0.22, -0.18, -0.48);
    }

    if (mainCamera) {
      mainCamera.updateMatrixWorld(true);
      if (typeof mainCamera.fov === 'number' && mainCamera.fov > 1) {
        const mainTan = Math.tan(T.MathUtils.degToRad(mainCamera.fov * 0.5));
        const ovTan = Math.tan(T.MathUtils.degToRad(overlayCamera.fov * 0.5));
        if (ovTan > 1e-4) {
          const ratio = mainTan / ovTan;
          tmpMuzzle.x *= ratio;
          tmpMuzzle.y *= ratio;
        }
      }
      tmpMuzzle.applyMatrix4(mainCamera.matrixWorld);
    }
    outVec.copy(tmpMuzzle);
    return outVec;
  }

  function getOverlay() {
    return {
      enabled: overlayEnabled,
      scene: overlayScene,
      camera: overlayCamera
    };
  }

  return {
    setAspect,
    syncLighting,
    addLookDelta,
    update,
    triggerShot,
    triggerReload,
    triggerSwing,
    triggerEat,
    triggerTankFire,
    triggerLighterFlare,
    setAds,
    getMuzzleWorldPos,
    getOverlay
  };
}
