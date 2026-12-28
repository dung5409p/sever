// =============================================================================
// THPT NGUYEN TRAI 3D - SPECIAL ITEMS (Three.js r170)
// Toàn bộ hình khối nằm ở item-models.js / item-car.js; file này lo hành vi:
//   - createAK47()              : +Z nòng, tay cầm ở gốc, muzzleAnchor, setRecoil(v), setReload(u)
//   - createLighter()           : đáy y=0, flameAnchor, light, setLit(bool), triggerFlare()
//   - createLamborghini(color)  : ~4.4m, bánh ở y=0, +Z, setNitro / setHeadlights / setColor
//   - createTank()              : xích ở y=0, +Z, turretGroup, muzzleAnchor, triggerPuff, setRecoil
//   - createBicycle(female)     : xe đạp học sinh (wheels, crank, đèn, chùm sáng)
//   - createFoodProp(kind)      : 'bread' | 'rice' | 'tea'
//   - createHuntProp(kind)      : 'lighter' | 'paper' | 'book'
// =============================================================================

import { createItemModels } from '/item-models.js';
import { createCarBuilder } from '/item-car.js';
import { createBeam, createJet, createPuffPool } from '/item-fx.js';
import { createGlow } from '/glow-lights.js';

export const LAMBO_COLORS = {
  yellow: 0xf5b800,
  red: 0xd91e26,
  green: 0x52c41a,
  black: 0x1b1f28,
  white: 0xf2f5fa
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function wrapAngle(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function resolveLamboColor(name) {
  return LAMBO_COLORS[String(name || 'yellow').toLowerCase()] ?? LAMBO_COLORS.yellow;
}

export function createSpecialItemsFactory(T, options) {
  const models = createItemModels(T, options);
  const cars = createCarBuilder(T, models);

  // ---------------------------------------------------------------------------
  // Thân xe là mô hình tải về; các vật phẩm khác dựng trực tiếp nên có mặt ngay
  // ---------------------------------------------------------------------------
  const modelStatus = { ak47: 'ready', tank: 'ready', lambo: 'idle', lighter: 'ready', bread: 'ready', rice: 'ready', tea: 'ready' };
  let preloadPromise = null;
  const getModelStatus = () => ({ ...modelStatus });
  function preloadModels() {
    if (preloadPromise) return preloadPromise;
    if (typeof window === 'undefined') return Promise.resolve(getModelStatus());
    modelStatus.lambo = 'loading';
    preloadPromise = cars.load().then(() => { modelStatus.lambo = 'ready'; }, error => { modelStatus.lambo = 'error'; console.warn('[items] thiếu thân xe', error); }).then(getModelStatus);
    return preloadPromise;
  }

  // Vật liệu của mọi vật phẩm đều đi qua đây để nhận ánh đèn trường và đèn động của cảnh
  let dress = null, ready = null;
  const spare = {};
  const finish = made => { dress?.(made.group); return made; };
  const take = (kind, make) => {
    const kept = spare[kind];
    if (!kept) return finish(make());
    delete spare[kind];
    kept.group.removeFromParent();
    ready?.(kept.group);
    return kept;
  };

  // ---------------------------------------------------------------------------
  // 1. Súng trường
  // ---------------------------------------------------------------------------
  function createAK47() {
    const group = new T.Group();
    group.name = 'special_ak47';
    const recoilPivot = new T.Group();
    recoilPivot.name = 'ak47_recoil_pivot';
    group.add(recoilPivot);
    const gun = models.rifle();
    recoilPivot.add(gun.group);

    const muzzleAnchor = new T.Object3D();
    muzzleAnchor.name = 'ak47_muzzle_anchor';
    muzzleAnchor.position.set(...gun.muzzle);
    recoilPivot.add(muzzleAnchor);

    let recoil = 0, lastSet = 0, rack = 0;
    function pose() {
      recoilPivot.position.set(0, 0.012 * recoil, -0.055 * recoil);
      recoilPivot.rotation.x = -0.13 * recoil;
      gun.bolt.position.z = -0.052 * Math.max(rack, Math.sin(Math.min(1, recoil) * Math.PI));
    }
    function setRecoil(v = 0) {
      recoil = clamp(Number(v) || 0, 0, 1);
      lastSet = now();
      pose();
    }
    // u: 0 -> 1 trọn chu kỳ thay đạn: tháo băng, lắp băng, kéo khóa nòng.
    function setReload(u = 0) {
      const out = ramp(0.16, 0.34, u) * (1 - ramp(0.48, 0.64, u));
      gun.mag.position.set(0, -0.26 * out, 0.035 * out);
      gun.mag.rotation.x = 0.55 * out;
      gun.mag.visible = out < 0.985;
      rack = u > 0.74 && u < 0.94 ? Math.sin(((u - 0.74) / 0.20) * Math.PI) : 0;
      pose();
    }
    function update(dt = 0.016) {
      if (recoil <= 0.0005 || now() - lastSet <= 20) return;
      recoil *= Math.exp(-clamp(dt, 0, 0.1) * 18);
      if (recoil < 0.001) recoil = 0;
      pose();
    }
    group.userData.muzzleAnchor = muzzleAnchor;
    group.userData.setRecoil = setRecoil;
    return { group, muzzleAnchor, setRecoil, setReload, update };
  }

  // ---------------------------------------------------------------------------
  // 2. Bật lửa
  // ---------------------------------------------------------------------------
  function createLighter() {
    const group = new T.Group();
    group.name = 'special_lighter';
    const zip = models.lighter();
    group.add(zip.group);

    const flameAnchor = new T.Object3D();
    flameAnchor.name = 'lighter_flame_anchor';
    flameAnchor.position.set(...zip.flameAt);
    group.add(flameAnchor);
    const fire = models.flame();
    flameAnchor.add(fire.mesh);

    const light = createGlow(T, { color: 0xff9636, range: 9, core: 0.16 });
    light.position.set(zip.flameAt[0], zip.flameAt[1] + 0.05, 0.08);
    group.add(light);

    let active = true, open = 1, flare = 0, grow = 1;
    const spark = turn => { flare = 1; zip.wheel.rotation.z -= Math.PI * turn; };
    function setLit(flag) {
      const next = !!flag;
      if (next && !active) { spark(0.7); grow = 0; }
      active = next;
      fire.mesh.visible = active;
      if (!active) light.intensity = 0;
    }
    function update(t = 0, isNight = false) {
      open += ((active ? 1 : 0) - open) * 0.22;
      zip.lid.rotation.z = 2.05 * open;
      flare = flare > 0.005 ? flare * 0.88 : 0;
      if (!active) { light.intensity = 0; return; }
      grow += (1 - grow) * 0.16;
      const flicker = 0.88 + Math.sin(t * 17.3) * 0.065 + Math.sin(t * 29.7 + 1.1) * 0.045 + Math.cos(t * 43.1 + 0.4) * 0.03;
      const size = grow * (1 + flare * 0.55);
      fire.uniforms.uTime.value = t;
      fire.uniforms.uPower.value = (isNight ? 1.25 : 1) * (0.92 + flicker * 0.1) * (1 + flare * 0.5);
      fire.mesh.scale.set(size * 0.86, size * 0.80, size);
      light.intensity = (isNight ? 2.25 : 0.95) * flicker * grow * (1 + flare * 0.5);
    }
    group.userData.flameAnchor = flameAnchor;
    group.userData.setLit = setLit;
    return { group, light, flameAnchor, setLit, setActive: setLit, triggerFlare: () => spark(0.65), update };
  }

  // ---------------------------------------------------------------------------
  // 3. Siêu xe
  // ---------------------------------------------------------------------------
  function createLamborghini(colorName = 'yellow') {
    const group = new T.Group();
    group.name = 'special_lamborghini';
    const car = cars.build(resolveLamboColor(colorName));
    group.add(car.group);
    void preloadModels().then(() => { if (modelStatus.lambo === 'ready') { car.dressUp(); dress?.(group); } });

    const headLight = createGlow(T, { color: 0xe6f0ff, range: 34, core: 9, aim: [0, -0.085, 1], cone: 0.80 });
    headLight.position.set(0, 0.52, 2.42);
    group.add(headLight);
    const beams = [-0.70, 0.70].map(x => {
      const b = createBeam(T, { color: 0xdfeeff, radius: 0.62, length: 4.6, tilt: 0.05 });
      b.mesh.position.set(x, 0.59, 1.93);
      group.add(b.mesh);
      return b;
    });
    const nitroGroup = new T.Group();
    nitroGroup.name = 'lambo_nitro_flames';
    nitroGroup.visible = false;
    const jets = [-0.092, 0.092].map(x => {          // một ống xả rộng ở giữa, lửa phun ra hai phía
      const j = createJet(T, { length: 1.05, radius: 0.050 });
      j.mesh.position.set(x, 0.313, -2.34);
      nitroGroup.add(j.mesh);
      return j;
    });
    group.add(nitroGroup);

    let nitroOn = false, headlights = null, lean = 0, pitch = 0, prevSpeed = 0;
    const setColor = name => car.setColor(resolveLamboColor(name));
    const setNitro = flag => { nitroOn = !!flag; nitroGroup.visible = nitroOn; };
    const setHeadlights = flag => { headlights = flag === null || flag === undefined ? null : !!flag; };

    function update({ speed = 0, steer = 0, dt = 0.016, t = 0, isNight = false } = {}) {
      const step = clamp(dt, 0, 0.1), turn = clamp(steer, -0.48, 0.48), ease = Math.min(1, step * 12);
      for (const w of car.spins) w.node.rotation.x += (speed * step) / w.r;
      for (const p of car.steer) p.rotation.y += (turn - p.rotation.y) * ease;
      // Thân xe nghiêng khi vào cua, chúi / bốc đầu nhẹ theo gia tốc
      const accel = step > 0 ? clamp((speed - prevSpeed) / Math.max(step, 0.008), -20, 20) : 0;
      prevSpeed = speed;
      lean += (turn * Math.min(1, Math.abs(speed) / 9) * 0.055 - lean) * Math.min(1, step * 6);
      pitch += (accel * -0.0011 - pitch) * Math.min(1, step * 5);
      car.chassis.rotation.set(pitch, 0, lean);
      car.chassis.position.y = Math.sin(t * 28) * 0.0014;

      const on = headlights !== null ? headlights : Boolean(isNight);
      car.setLamps(on);
      headLight.intensity = on ? 95 : 0;
      for (const b of beams) { b.mesh.visible = on; b.material.opacity = isNight ? 0.075 : 0.02; }
      if (nitroOn) for (let i = 0; i < jets.length; i++) {
        jets[i].uniforms.uTime.value = t + i * 0.37;
        jets[i].uniforms.uPower.value = isNight ? 1.5 : 1.15;
        jets[i].mesh.scale.set(1, 1, 0.92 + Math.sin(t * 47 + i * 1.9) * 0.16);
      }
    }
    return { group, setColor, setNitro, setHeadlights, update };
  }

  // ---------------------------------------------------------------------------
  // 4. Xe tăng
  // ---------------------------------------------------------------------------
  function createTank() {
    const group = new T.Group();
    group.name = 'special_tank';
    const kit = models.tank();
    const suspension = new T.Group();
    group.add(suspension);
    suspension.add(kit.hull);

    const turretGroup = new T.Group();
    turretGroup.name = 'tank_turret';
    turretGroup.position.set(...kit.turretAt);
    turretGroup.add(kit.turretVis);
    suspension.add(turretGroup);

    const barrelPivot = new T.Group();
    barrelPivot.name = 'tank_barrel_pivot';
    barrelPivot.position.set(...kit.barrelAt);
    barrelPivot.add(kit.barrel);
    turretGroup.add(barrelPivot);

    const muzzleAnchor = new T.Object3D();
    muzzleAnchor.name = 'tank_muzzle_anchor';
    muzzleAnchor.position.set(...kit.muzzle);
    barrelPivot.add(muzzleAnchor);
    const { puffGroup, puffParticles } = createPuffPool(T);
    puffGroup.position.set(...kit.muzzle);
    barrelPivot.add(puffGroup);

    const headLight = createGlow(T, { color: 0xffe9bd, range: 30, core: 9, aim: [0, -0.16, 1], cone: 0.76 });
    headLight.position.set(0, 1.10, 2.40);
    group.add(headLight);
    const beams = [-0.80, 0.80].map(x => {
      const b = createBeam(T, { color: 0xffedc4, radius: 0.55, length: 4.2, tilt: 0.09 });
      b.mesh.position.set(x, 1.075, 1.68);
      group.add(b.mesh);
      return b;
    });

    const PUFF_DURATION = 1.15;
    let recoil = 0, lastSet = 0, headlights = null, puffTime = -1;
    const pose = () => { barrelPivot.position.z = kit.barrelAt[2] - 0.30 * recoil; };
    function setRecoil(v = 0) { recoil = clamp(Number(v) || 0, 0, 1); lastSet = now(); pose(); }
    function setHeadlights(flag) { headlights = flag === null || flag === undefined ? null : !!flag; }

    function triggerPuff() {
      puffTime = 0;
      puffGroup.visible = true;
      setRecoil(0.95);
      for (const p of puffParticles) {
        p.mesh.position.set(0, 0, 0);
        const wide = p.kind === 'smoke' ? 1.5 : 3.6;
        p.vx = (Math.random() - 0.5) * wide;
        p.vy = p.kind === 'smoke' ? 0.15 + Math.random() * 0.9 : 0.9 + Math.random() * 2.6;
        p.vz = p.kind === 'smoke' ? 0.6 + Math.random() * 4.4 : 2.0 + Math.random() * 3.2;
        p.mesh.scale.setScalar(p.kind === 'smoke' ? 0.4 : 1);
        if (p.kind !== 'smoke') p.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      }
    }
    function stepPuff(step) {
      puffTime += step;
      const u = Math.min(1, puffTime / PUFF_DURATION);
      if (u >= 1) { puffTime = -1; puffGroup.visible = false; return; }
      const drag = Math.exp(-step * 2.6);
      for (const p of puffParticles) {
        const smoke = p.kind === 'smoke';
        p.vx *= drag; p.vz *= drag;
        p.vy += (smoke ? 0.35 : -4.8) * step;
        p.mesh.position.x += p.vx * step; p.mesh.position.y += p.vy * step; p.mesh.position.z += p.vz * step;
        if (smoke) {
          p.mesh.scale.setScalar(0.4 + Math.sqrt(u) * 1.75);
          p.mat.rotation += p.spin * 0.25 * step;
          p.mat.opacity = (1 - u) * (1 - u) * 0.80;
        } else {
          p.mesh.rotation.x += p.spin * step; p.mesh.rotation.y += p.spin * 0.7 * step;
          p.mat.opacity = 1 - u * u;
        }
      }
    }

    function update({ speed = 0, turretYaw, dt = 0.016, t = 0, isNight = false } = {}) {
      const step = clamp(dt, 0, 0.1);
      kit.drive(speed * step);
      if (turretYaw !== undefined && turretYaw !== null) {
        turretGroup.rotation.y += wrapAngle(turretYaw - turretGroup.rotation.y) * Math.min(1, step * 10);
      }
      const sway = Math.min(0.22, Math.abs(speed) * 0.02), rough = Math.min(1, Math.abs(speed) / 6);
      kit.antennas.forEach((ant, i) => {
        const phase = t * 5.2 + i * 1.7;
        ant.rotation.x = -sway + Math.sin(phase) * 0.045;
        ant.rotation.z = Math.cos(phase * 0.83) * 0.040;
      });
      // Giật thân khi bắn + rung theo địa hình; xích vẫn bám đất
      suspension.rotation.x = -recoil * 0.022 + Math.sin(t * 6.1) * 0.0035 * rough;

      const on = headlights !== null ? headlights : Boolean(isNight);
      kit.headMat.emissiveIntensity = on ? 4.0 : 0.35;
      kit.tailMat.emissiveIntensity = on ? 2.6 : 0.25;
      headLight.intensity = on ? 80 : 0;
      for (const b of beams) { b.mesh.visible = on; b.material.opacity = isNight ? 0.07 : 0.02; }
      if (puffTime >= 0) stepPuff(step);
      if (recoil > 0.0005 && now() - lastSet > 20) {
        recoil *= Math.exp(-step * 9.5);
        if (recoil < 0.001) recoil = 0;
        pose();
      }
    }
    group.userData.turret = turretGroup;
    group.userData.muzzleAnchor = muzzleAnchor;
    group.userData.setRecoil = setRecoil;
    return { group, turretGroup, muzzleAnchor, triggerPuff, setRecoil, setHeadlights, update };
  }

  // ---------------------------------------------------------------------------
  // 5. Đồ ăn, vật phẩm săn tìm, xe đạp
  // ---------------------------------------------------------------------------
  const wrapProp = (name, model) => {
    const group = new T.Group();
    group.name = name;
    group.add(model);
    return group;
  };
  function createFoodProp(kind = 'bread') {
    const safeKind = kind === 'tea' || kind === 'rice' ? kind : 'bread';
    return { group: wrapProp(`special_food_${safeKind}`, models[`${safeKind}Prop`]()), kind: safeKind };
  }
  function createHuntProp(kind = 'book') {
    if (kind === 'lighter') {
      // Nắp mở, lửa cháy: nhìn từ xa vẫn biết là bật lửa
      const zip = models.lighter(), fire = models.flame(), group = wrapProp('hunt_lighter', zip.group);
      zip.lid.rotation.z = 2.05; fire.mesh.position.set(...zip.flameAt); zip.group.add(fire.mesh);
      return { group, kind, update: t => { fire.uniforms.uTime.value = t; } };
    }
    const safeKind = kind === 'paper' ? 'paper' : 'book';
    return { group: wrapProp(`hunt_${safeKind}`, safeKind === 'paper' ? models.kindling() : models.logbook()), kind: safeKind };
  }

  return {
    preloadModels, getModelStatus, models,
    createAK47: () => take('ak47', createAK47),
    createLighter: () => take('lighter', createLighter),
    createLamborghini(color) { const kept = Boolean(spare.lambo), car = take('lambo', () => createLamborghini(color)); if (kept) car.setColor(color); return car; },
    createTank: () => take('tank', createTank),
    createBicycle: models.bicycle,
    createFoodProp: kind => finish(createFoodProp(kind)),
    createHuntProp: kind => finish(createHuntProp(kind)),
    // fn: chạy cho mọi món vừa dựng; onTake: món dựng sẵn vừa được lấy ra dùng
    setDress(fn, onTake) { dress = fn; ready = onTake; },
    // Dựng sẵn một món để dành; ai lấy ra trước thì dùng luôn món này
    stock(kind) { spare[kind] ??= finish({ ak47: createAK47, lighter: createLighter, lambo: createLamborghini, tank: createTank }[kind]()); return spare[kind].group; },
    LAMBO_COLORS
  };
}
