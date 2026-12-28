// =============================================================================
// THPT NGUYEN TRAI 3D - FIRST-PERSON VIEWMODEL & COCKPIT OVERLAY (Three.js r170)
// Renders in a depth-cleared overlay pass via postfx.render(camera, overlay).
// Hình khối nằm ở fpv-rigs.js (tay, buồng lái, khoang pháo thủ) và item-models.js;
// file này lo tư thế, chuyển động và ánh sáng cho từng chế độ:
//   none | ak47 (ADS, thay đạn) | lighter | food | racket | ball (hai tay ôm bóng) | lambo | tank
// =============================================================================

import { normalizeAvatar } from '/student.js';
import { LAMBO_COLORS } from '/special-items.js';
import { createItemModels } from '/item-models.js';
import { createFpvRigs } from '/fpv-rigs.js';
import { createMuzzleFlash } from '/item-fx.js';
import { track } from '/sport-pose.js';

const BASE_FOV = 58;
const ADS_FOV = 45;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function damp(cur, target, lambda, dt) {
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}

const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Vợt trong tay phải: [thời điểm, x, y, z, xoay x, xoay y, xoay z]
const RACKET_REST = [0.205, -0.205, -0.44, -0.50, 0.30, 0.26];
const RACKET_HIGH = [[0, 0.24, 0.03, -0.40, 0.10, 0.15, -0.10], [0.16, 0.12, 0.04, -0.54, -0.85, 0.25, 0.35], [0.42, -0.08, -0.15, -0.50, -0.82, 0.32, 0.98], [1, ...RACKET_REST]];
const RACKET_LOW = [[0, 0.25, -0.19, -0.42, -1.15, -0.15, -0.60], [0.20, 0.14, -0.10, -0.54, -1.10, 0.10, -0.05], [0.48, 0.00, 0.05, -0.50, -0.35, 0.50, 0.75], [1, ...RACKET_REST]];
// Hai tay đẩy bóng chuyền: tâm bóng ảo trước mặt
const VOLLEY_HIGH = [[0, 0, 0.03, -0.62], [0.18, 0, 0.12, -0.68], [0.5, 0, -0.26, -0.62], [1, 0, -0.85, -0.58]];
const VOLLEY_LOW = [[0, 0, -0.44, -0.60], [0.24, 0, -0.13, -0.68], [0.55, 0, -0.36, -0.62], [1, 0, -0.85, -0.58]];

// Vung tay ném: [phần thời gian, x, y, z, xoay x, xoay y, xoay z] cộng thêm vào tư thế đang cầm
const TOSS = [[0, 0, 0, 0, 0, 0, 0], [0.24, 0.045, 0.060, 0.130, 0.50, -0.12, -0.18], [0.44, -0.050, 0.095, -0.200, -0.62, 0.10, 0.12], [0.66, -0.080, -0.170, -0.120, -0.50, 0.05, 0.10], [1, 0, 0, 0, 0, 0, 0]];
const TOSS_DUR = 0.46;

export function createFpvViewmodel(T, specialFactory, { racket = null } = {}) {
  const overlayScene = new T.Scene();
  overlayScene.name = 'fpv_overlay_scene';

  const overlayCamera = new T.PerspectiveCamera(BASE_FOV, 1, 0.02, 20);
  overlayCamera.position.set(0, 0, 0);
  overlayCamera.lookAt(0, 0, -1);

  // Bản sao các đèn của cảnh, syncLighting chỉnh lại mỗi khung
  const hemiLight = new T.HemisphereLight(0xc4d8ea, 0x8d7256, 0.34);
  const dirLight = new T.DirectionalLight(0xfff4e7, 3.4);
  dirLight.target.position.set(0.05, -0.15, -0.40);
  dirLight.position.set(1.4, 2.2, 1.6);
  Object.assign(dirLight.shadow.camera, { left: -0.46, right: 0.46, top: 0.46, bottom: -0.46, near: 0.3, far: 2.2 });
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.bias = -0.0006;
  dirLight.shadow.normalBias = 0.0012;
  const fillLight = new T.DirectionalLight(0xa9bfd2, 0.24);
  fillLight.position.set(-1.6, 0.4, 1.2);
  fillLight.castShadow = false;

  const fxPointLight = new T.PointLight(0xff9c38, 0, 2.6, 1.8);
  fxPointLight.position.set(0.18, -0.10, -0.45);
  fxPointLight.castShadow = false;

  overlayScene.add(hemiLight, dirLight, dirLight.target, fillLight, fxPointLight);

  // Root container driven by procedural bob/sway/equip/landing
  const motionRoot = new T.Group();
  motionRoot.name = 'fpv_motion_root';
  overlayScene.add(motionRoot);

  const rigs = createFpvRigs(T, specialFactory?.models || createItemModels(T));
  // Hệ trục bàn tay -> rig: đỡ vật từ bên dưới (trục vật nằm dọc hướng nhìn).
  const cradle = (root, sign) => root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(
    new T.Vector3(0, -sign, 0), new T.Vector3(0, 0, -1), new T.Vector3(sign, 0, 0)));

  // ---------------------------------------------------------------------------
  // 1. Tay không ('none')
  // ---------------------------------------------------------------------------
  const emptyRig = new T.Group();
  emptyRig.name = 'fpv_rig_none';
  // Bàn tay buông lỏng: các ngón cong dần về phía ngón út
  const bareHand = rigs.createHand('right', { rx: 0.0005, rz: 0.0005, up: 0.0001, spread: [3, 1, -1.5, -4], open: [[16, 26, 14], [24, 32, 18], [30, 36, 20], [34, 38, 22]], thumb: { fold: [-6, 6, 4, 12, 10] }, forearm: [0.16, -0.20, 1] });
  bareHand.root.position.set(0.178, -0.142, -0.46);
  bareHand.root.rotation.set(0.20, 0.42, 0.80);
  emptyRig.add(bareHand.root);
  motionRoot.add(emptyRig);

  // ---------------------------------------------------------------------------
  // 2. Súng trường ('ak47')
  // ---------------------------------------------------------------------------
  const akRig = new T.Group();
  akRig.name = 'fpv_rig_ak47';
  const akProp = specialFactory?.createAK47?.() || { group: new T.Group() };
  const akMount = new T.Group();
  akMount.rotation.y = Math.PI; // Nòng +Z -> hướng nhìn -Z
  akMount.add(akProp.group);
  akRig.add(akMount);
  const fallbackAkMuzzle = new T.Object3D();
  fallbackAkMuzzle.position.set(0, 0.094, 0.525);
  akProp.group.add(fallbackAkMuzzle);
  const akFlash = createMuzzleFlash(T);
  (akProp.muzzleAnchor || fallbackAkMuzzle).add(akFlash.group);

  // Ngón trỏ đặt sẵn trong vòng cò, ngón cái vắt qua bên kia tay cầm
  const gripHand = rigs.createHand('right', { rx: 0.0150, rz: 0.0200, forearm: [0.30, -0.42, 1], spread: [14, 0.3, -0.8, -2.4], open: [[6, 44, 25]], thumb: { at: [160, 0.034], lift: 0.004 } });
  gripHand.root.position.set(0, 0.010, 0.012);
  gripHand.root.rotation.x = -0.25;
  akRig.add(gripHand.root);
  const guardHand = rigs.createHand('left', { rx: 0.0225, rz: 0.0215, forearm: [0.62, -0.85, 0.42], watch: true });
  cradle(guardHand.root, -1);
  const guardRest = new T.Vector3(0, 0.083, -0.232);
  guardHand.root.position.copy(guardRest);
  akRig.add(guardHand.root);
  motionRoot.add(akRig);

  // ---------------------------------------------------------------------------
  // 3. Bật lửa ('lighter')
  // ---------------------------------------------------------------------------
  const lighterRig = new T.Group();
  lighterRig.name = 'fpv_rig_lighter';
  const lighterProp = specialFactory?.createLighter?.() || { group: new T.Group() };
  const lighterMount = new T.Group();
  lighterMount.scale.setScalar(1.35);
  lighterMount.add(lighterProp.group);
  lighterRig.add(lighterMount);
  const lighterHand = rigs.createHand('right', { rx: 0.0350, rz: 0.0125, forearm: [0.20, -0.75, 0.85], thumb: { at: [78, 0.050] } });
  lighterHand.root.position.set(0.001, 0.016, 0);
  lighterRig.add(lighterHand.root);
  motionRoot.add(lighterRig);

  // ---------------------------------------------------------------------------
  // 4. Đồ ăn ('bread' | 'rice' | 'tea')
  // ---------------------------------------------------------------------------
  const foodRig = new T.Group();
  foodRig.name = 'fpv_rig_food';
  motionRoot.add(foodRig);
  const FOOD_POSE = {
    bread: { hand: { rx: 0.0455, rz: 0.0470, forearm: [0.62, -0.95, 0.50] }, cradle: true, at: [0.004, 0.0395, 0.072], prop: { r: [0, Math.PI, 0] }, rig: { p: [0.165, -0.165, -0.42], r: [0.30, 0.42, 0.10] } },
    rice: { hand: { rx: 0.0600, rz: 0.0560, forearm: [0.42, -0.70, 0.80] }, at: [0.004, 0.026, 0], tilt: [0, 0, -0.32], prop: { r: [0, 0.35, 0] }, rig: { p: [0.120, -0.190, -0.40], r: [0.34, 0, 0] } },
    tea: { hand: { rx: 0.0360, rz: 0.0360, forearm: [0.32, -0.62, 0.95], thumb: { at: [122, 0.040] } }, at: [0, 0.052, 0], prop: { r: [0, -0.9, 0] }, rig: { p: [0.165, -0.215, -0.40], r: [0.08, 0, 0.03] } }
  };
  const foodSets = {};
  let food = null;
  function ensureFoodProp(kind) {
    const k = FOOD_POSE[kind] ? kind : 'bread';
    if (!foodSets[k]) {
      const pose = FOOD_POSE[k], set = new T.Group(), prop = specialFactory?.createFoodProp?.(k)?.group || new T.Group();
      prop.rotation.set(...pose.prop.r);
      set.add(prop);
      const h = rigs.createHand('right', pose.hand);
      if (pose.cradle) cradle(h.root, 1);
      if (pose.tilt) h.root.rotation.set(...pose.tilt);
      h.root.position.set(...pose.at);
      set.add(h.root);
      foodRig.add(set);
      foodSets[k] = { set, pose };
    }
    for (const key of Object.keys(foodSets)) foodSets[key].set.visible = key === k;
    food = foodSets[k];
    return food;
  }

  // ---------------------------------------------------------------------------
  // Thể thao: vợt cầu lông, hai tay ôm bóng rổ / bóng chuyền (quả bóng thật nằm trong cảnh)
  // ---------------------------------------------------------------------------
  const racketRig = new T.Group();
  racketRig.name = 'fpv_rig_racket';
  if (racket) { const r = racket.clone(); r.visible = r.matrixAutoUpdate = true; r.rotation.z = Math.PI; racketRig.add(r); }
  const racketHand = rigs.createHand('right', { rx: 0.0148, rz: 0.0148, forearm: [0.36, -0.72, 0.80], thumb: { at: [138, 0.036] } });
  racketHand.root.position.y = 0.012;
  racketRig.add(racketHand.root);
  motionRoot.add(racketRig);

  const ballRig = new T.Group();
  ballRig.name = 'fpv_rig_ball';
  // Khối chỉ ghi độ sâu: che phần ngón tay nằm khuất sau quả bóng
  const ballMask = new T.Mesh(new T.SphereGeometry(1, 32, 20), new T.MeshBasicMaterial({ colorWrite: false }));
  ballMask.renderOrder = -5;
  ballRig.add(ballMask);
  const ballHands = ['right', 'left'].map(side => {
    const h = rigs.createHand(side, { rx: 0.240, rz: 0.240, ball: true, forearm: [0.30, -0.78, 0.66], spread: [9, 2, -4, -11], thumb: { at: [-1, 0.104] } });
    ballRig.add(h.root);
    return h.root;
  });
  // Bàn tay úp trên đỉnh bóng lúc dẫn, và tay trái nâng quả cầu lúc chờ giao
  const dribbleHand = rigs.createHand('right', { rx: 0.240, rz: 0.240, ball: true, forearm: [-0.55, -0.25, 0.80], spread: [9, 2, -4, -11], thumb: { at: [-1, 0.104] } }).root;
  dribbleHand.rotation.z = Math.PI / 2;
  const serveHand = rigs.createHand('left', { rx: 0.076, rz: 0.072, forearm: [0.42, -0.74, 0.74] }).root;
  ballRig.add(dribbleHand, serveHand);
  motionRoot.add(ballRig);

  // ---------------------------------------------------------------------------
  // 5. Buồng lái siêu xe ('lambo') + 6. khoang pháo thủ ('tank')
  // ---------------------------------------------------------------------------
  const cockpit = rigs.createCockpit(LAMBO_COLORS.yellow);
  const lamboRig = cockpit.rig;
  motionRoot.add(lamboRig);

  const gunner = rigs.createGunnerView();
  const tankRig = gunner.rig, tankBarrelGroup = gunner.barrel, tankMuzzleAnchor = gunner.muzzle;
  const tankFlash = createMuzzleFlash(T);
  tankFlash.group.position.copy(tankMuzzleAnchor.position);
  tankFlash.group.rotation.y = Math.PI;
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

  let tossTimer = 0;
  let eatTimer = 0;
  const EAT_DUR = 0.68;

  let wasReloading = false;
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
  const toView = new T.Quaternion();
  const skyTurn = new T.Euler();

  // Điện thoại cầm dọc: khung hình hẹp, đồ cầm bên phải phải dồn vào giữa, lùi ra và nhấc lên khỏi hàng nút
  let narrow = 0;
  function setAspect(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    overlayCamera.aspect = aspect;
    narrow = clamp((1.25 - aspect) / 0.8, 0, 1);
    // Khe quan sát pháo thủ co giãn theo tỉ lệ màn hình
    gunner.frame.scale.x = clamp(aspect / 1.78, 0.42, 1.5);
    overlayCamera.updateProjectionMatrix();
  }

  // Mang ánh sáng của cảnh vào lớp tay cầm: cùng mặt trời, bầu trời, ảnh môi trường, xoay theo hướng nhìn.
  // shade: 0 ngoài nắng .. 1 trong bóng râm; bounce: ánh hắt tại chỗ đang đứng (gi-volume.js)
  function syncLighting({ sun, hemi, fill, eyes, environment = null, environmentIntensity = 0, shade = 0, bounce = null }) {
    toView.setFromRotationMatrix(eyes.matrixWorldInverse);
    overlayScene.environment = environment;
    overlayScene.environmentIntensity = environment ? environmentIntensity * (bounce ? bounce.r * 0.3 + bounce.g * 0.59 + bounce.b * 0.11 : 1) : 0;
    // Three.js đảo dấu từng góc trước khi dựng ma trận xoay ảnh môi trường
    skyTurn.setFromRotationMatrix(eyes.matrixWorld);
    overlayScene.environmentRotation.set(-skyTurn.x, -skyTurn.y, -skyTurn.z);

    hemiLight.color.copy(hemi.color);
    hemiLight.groundColor.copy(hemi.groundColor);
    if (bounce) { hemiLight.color.multiply(bounce); hemiLight.groundColor.multiply(bounce); }
    hemiLight.intensity = hemi.intensity;
    hemiLight.position.set(0, 1, 0).applyQuaternion(toView);

    // Kéo nắng nhích về phía mắt một chút để nhìn ngược nắng tay vẫn có khối
    tmpPos.subVectors(sun.position, sun.target.position).normalize().applyQuaternion(toView);
    tmpPos.set(tmpPos.x + 0.06, tmpPos.y + 0.16, tmpPos.z + 0.32).normalize();
    dirLight.position.copy(dirLight.target.position).addScaledVector(tmpPos, 1.2);
    dirLight.color.copy(sun.color);
    dirLight.intensity = sun.intensity * (1 - 0.95 * shade);

    fillLight.color.copy(fill.color);
    fillLight.intensity = fill.intensity + 0.05 + sun.intensity * 0.05;
  }

  // Bóng tay đổ lên súng, súng đổ lên tay (mức đồ họa cao)
  function setShadows(on) { dirLight.castShadow = on; }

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

  function triggerToss() {
    tossTimer = TOSS_DUR;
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
    const play = state?.sport;
    if (play?.racket) return { mode: 'racket', key: 'racket' };
    if (play && state.ball && (play.kind === 'aim' || play.kind === 'hold' || play.kind === 'dribble')) return { mode: 'ball', key: play.kind };
    if (play?.kind === 'volley' && play.k !== null) return { mode: 'ball', key: 'volley' };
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
      rigs.setAppearance(av);
    }

    rigs.tick();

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
    racketRig.visible = activeMode === 'racket';
    const serving = activeMode === 'racket' && state.sport.kind === 'hold' && Boolean(state.ball);
    ballRig.visible = activeMode === 'ball' || serving;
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
    const desiredFov = activeMode === 'ak47' ? BASE_FOV + (ADS_FOV - BASE_FOV) * adsAmount : activeMode === 'ball' || activeMode === 'racket' ? state.fov || BASE_FOV : BASE_FOV;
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

    if (narrow > 0 && !inVehicle && activeMode !== 'ball') {
      const k = narrow * (1 - adsAmount);
      motionRoot.position.x -= 0.120 * k; motionRoot.position.y += 0.052 * k; motionRoot.position.z -= 0.115 * k;
    }

    if (tossTimer > 0) {
      const [x, y, z, rx, ry, rz] = track(1 - tossTimer / TOSS_DUR, TOSS);
      motionRoot.position.x += x; motionRoot.position.y += y; motionRoot.position.z += z;
      motionRoot.rotation.x += rx * 0.45; motionRoot.rotation.y += ry; motionRoot.rotation.z += rz;
      tossTimer = Math.max(0, tossTimer - safeDt);
    }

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
    } else if (activeMode === 'racket') {
      const s = state.sport, [px, py, pz, rx, ry, rz] = s.k === null || s.k === undefined ? RACKET_REST : track(s.k, s.high ? RACKET_HIGH : RACKET_LOW);
      racketRig.position.set(px, py, pz);
      racketRig.rotation.set(rx, ry, rz);
      if (serving) {
        // Tay trái đỡ đế cầu ngay tại chỗ quả cầu thật trong cảnh
        ballRig.position.set(state.ball.x - motionRoot.position.x, state.ball.y - motionRoot.position.y, state.ball.z);
        for (const h of [...ballHands, dribbleHand]) h.visible = false;
        serveHand.visible = true; serveHand.position.y = -0.012; ballMask.scale.setScalar(0.074);
      }
    } else if (activeMode === 'ball') {
      // Bám theo quả bóng trong cảnh nên bỏ nhịp lắc của tay
      const s = state.sport, r = s.r ?? 0.28, dribble = s.kind === 'dribble', hit = s.kind === 'volley';
      motionRoot.position.set(0, 0, 0); motionRoot.rotation.set(0, 0, 0);
      if (hit) ballRig.position.set(...track(s.k, s.high ? VOLLEY_HIGH : VOLLEY_LOW));
      else ballRig.position.copy(state.ball);
      ballMask.visible = !hit; ballMask.scale.setScalar(r * 0.985);
      for (const h of ballHands) { h.visible = !dribble; h.scale.setScalar(r / 0.24); }
      serveHand.visible = false; dribbleHand.visible = dribble;
      // Bóng rơi quá tầm thì tay dừng lại chờ bóng nảy lên
      if (dribble) dribbleHand.position.y = Math.max(0, (s.floor ?? 0) + 0.74 - s.ball.y);
    } else if (activeMode === 'ak47') {
      if (akFlashTimer > 0) {
        akFlash.group.visible = true;
        const f = akFlashTimer / 0.058;
        akFlash.group.scale.setScalar(0.70 + f * 0.55);
        akFlash.coreMat.opacity = 0.95 * f;
        akFlash.petalMat.opacity = 0.85 * f;
        lightIntensity = Math.max(lightIntensity, 0.62 * f);
        fxPointLight.color.setHex(0xffb44c);
        akProp.group.getWorldPosition(tmpPos);
        fxPointLight.position.set(tmpPos.x, tmpPos.y + 0.08, tmpPos.z - 0.35);
      } else {
        akFlash.group.visible = false;
      }

      akProp.setRecoil?.(akShotKick);

      // Hipfire -> ADS interpolation
      const hipX = 0.150, hipY = -0.205, hipZ = -0.36;
      const adsX = 0.0, adsY = -0.1405, adsZ = -0.25;
      let px = hipX + (adsX - hipX) * adsAmount;
      let py = hipY + (adsY - hipY) * adsAmount;
      let pz = hipZ + (adsZ - hipZ) * adsAmount;
      let rx = 0.015 * (1 - adsAmount);
      let ry = 0.050 * (1 - adsAmount);
      let rz = -0.025 * (1 - adsAmount);

      // Kickback (combined cleanly with akProp.setRecoil on recoilPivot)
      pz += akShotKick * (0.022 - 0.008 * adsAmount);
      rx += akShotKick * (0.028 - 0.010 * adsAmount);
      rz += akShotKick * 0.016 * Math.sin(time * 70);

      // Reload tilt & magazine swap animation
      if (reloadTimer > 0) {
        const u = 1 - reloadTimer / reloadDuration;
        const envelope = Math.sin(u * Math.PI);
        // Nâng súng, nghiêng thân để lộ ổ băng đạn trong lúc thay
        px -= 0.045 * envelope;
        py += 0.050 * envelope;
        pz -= 0.030 * envelope;
        rx += 0.16 * envelope;
        ry += 0.30 * envelope;
        rz -= 0.42 * envelope;

        // Tay trái: rời ốp tay -> rút băng đạn -> lắp băng mới -> kéo khóa nòng
        akProp.setReload?.(u);
        const reach = ease(0.04, 0.17, u) * (1 - ease(0.93, 1.0, u));
        const pull = ease(0.17, 0.34, u) * (1 - ease(0.48, 0.64, u));
        const rack = ease(0.66, 0.75, u) * (1 - ease(0.92, 0.99, u));
        const slide = u > 0.74 && u < 0.94 ? Math.sin(((u - 0.74) / 0.20) * Math.PI) : 0;
        guardHand.root.position.set(
          guardRest.x - 0.012 * reach - 0.030 * rack,
          guardRest.y - 0.125 * reach - 0.240 * pull + 0.160 * rack,
          guardRest.z + 0.100 * reach + 0.030 * pull + (0.050 + 0.052 * slide) * rack
        );
      } else if (wasReloading) {
        akProp.setReload?.(0);
        guardHand.root.position.copy(guardRest);
      }
      wasReloading = reloadTimer > 0;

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
      lighterRig.position.set(0.155, -0.175 - flick * 0.016, -0.40 - flick * 0.020);
      lighterRig.rotation.set(0.10 - flick * 0.20, -0.30, 0.05 + flick * 0.12);

      if (lit || lighterFlareTimer > 0) {
        const flareBoost = lighterFlareTimer > 0 ? Math.sin((lighterFlareTimer / 0.38) * Math.PI) * 2.2 : 0;
        const flicker = 0.88 + Math.sin(time * 21.3) * 0.08 + Math.cos(time * 34.7) * 0.05;
        lightIntensity = Math.max(lightIntensity, ((lit ? 1.55 : 0.4) * flicker + flareBoost) * 0.046);
        fxPointLight.color.setHex(lighterFlareTimer > 0 ? 0xffbb55 : 0xff8d2e);
        if (lighterProp.flameAnchor) {
          // Nguồn sáng lùi khỏi ngọn lửa một chút để tay không bị cháy sáng
          lighterProp.flameAnchor.getWorldPosition(tmpPos);
          fxPointLight.position.set(tmpPos.x - 0.01, tmpPos.y + 0.035, tmpPos.z + 0.05);
        } else {
          fxPointLight.position.set(0.20, -0.10, -0.45);
        }
      }
    } else if (activeMode === 'food') {
      const { p, r } = ensureFoodProp(state.foodKind).pose.rig;
      let [px, py, pz] = p, [rx, ry, rz] = r;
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
      cockpit.wheel.rotation.z = -steerSmoothed * 0.82;

      const lamboKey = String(state.lamboColor || 'yellow').toLowerCase();
      if (lamboKey !== cachedLamboColor) {
        cachedLamboColor = lamboKey;
        cockpit.paint.color.setHex(LAMBO_COLORS[lamboKey] ?? LAMBO_COLORS.yellow);
      }

      const nitro = Boolean(state.nitro);
      const kmh = Math.round(speed * 3.6), gear = (kmh % 26) / 26;
      cockpit.drawCluster(kmh, clamp(kmh < 1 ? 0.10 + Math.sin(time * 3) * 0.01 : 0.34 + gear * 0.52 + (nitro ? 0.14 : 0), 0, 1), nitro);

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
        tankFlash.group.scale.setScalar(2.4 + f * 1.8);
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
      camera: overlayCamera,
      shadows: dirLight.castShadow
    };
  }

  return {
    setAspect,
    syncLighting,
    setShadows,
    addLookDelta,
    update,
    triggerShot,
    triggerReload,
    triggerSwing,
    triggerToss,
    triggerEat,
    triggerTankFire,
    triggerLighterFlare,
    setAds,
    getMuzzleWorldPos,
    prepareFood: ensureFoodProp,
    // Ảnh gương chiếu hậu (null: không vẽ gương)
    setRearView(texture) { const g = cockpit.glass; if (texture) g.material.map = texture; g.visible = !!texture; },
    getOverlay
  };
}
