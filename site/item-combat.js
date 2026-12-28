// =============================================================================
// THPT NGUYỄN TRÃI 3D - ĐẠN ĐẠO VÀ HIỆU ỨNG CỦA VẬT PHẨM
//   Luật chơi (dò tia, trúng người, đạn rơi theo trọng lực, bán kính nổ) nằm ở đây;
//   phần nhìn (khói, lửa, tia lửa, vết đạn, vỏ đạn, mảnh vỡ) giao cho combat-fx.js.
// =============================================================================

import { createGlow } from '/glow-lights.js';
import { createRayWorld } from '/ray-world.js';
import { createCombatFx } from '/combat-fx.js';

const MAX_SHELLS = 8;
const AK_MAX_RANGE = 90;
const TRACER_SPEED = 420;
const TRACER_LENGTH = 8.5;
const TANK_SPEED = 48;
const TANK_GRAVITY = 12;

const SKIP_NAME_RE = /sky|water|sprite|cloud|star|sun|moon|fountain|spray|ring|focus/i;

function isRaycastableMesh(obj, combatRoot) {
  if (!obj || !obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) return false;
  if (obj.userData?.noRaycast || obj.userData?.isSky || obj.userData?.isWater) return false;
  if (obj.name && SKIP_NAME_RE.test(obj.name)) return false;
  let cur = obj;
  while (cur) {
    if (cur === combatRoot || !cur.visible) return false;
    if (cur.userData?.noRaycast || cur.userData?.isSky || cur.userData?.isWater) return false;
    cur = cur.parent;
  }
  return true;
}

function toVec3(input, out, fallbackX = 0, fallbackY = 0, fallbackZ = 0) {
  if (Array.isArray(input) && input.length >= 3) {
    const x = Number(input[0]), y = Number(input[1]), z = Number(input[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return out.set(x, y, z);
    }
  } else if (input && typeof input === 'object') {
    const x = Number(input.x), y = Number(input.y), z = Number(input.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return out.set(x, y, z);
    }
  }
  return out.set(fallbackX, fallbackY, fallbackZ);
}

function getPlayerPosAndVehicle(entry) {
  if (!entry) return null;
  if (entry.body?.position) {
    const veh = entry.vehicles?.tank?.group?.visible
      ? 'tank'
      : entry.vehicles?.lambo?.group?.visible
        ? 'lambo'
        : null;
    return {
      x: entry.body.position.x,
      y: entry.body.position.y,
      z: entry.body.position.z,
      yaw: entry.body.rotation?.y ?? entry.yaw ?? 0,
      vehicle: entry.vehicle ?? veh
    };
  }
  if (entry.position) {
    return {
      x: entry.position.x,
      y: entry.position.y,
      z: entry.position.z,
      yaw: entry.rotation?.y ?? entry.yaw ?? entry.facing ?? 0,
      vehicle: entry.vehicle ?? null
    };
  }
  if (Number.isFinite(entry.x) && Number.isFinite(entry.z)) {
    return {
      x: entry.x,
      y: Number.isFinite(entry.y) ? entry.y : 0,
      z: entry.z,
      yaw: entry.facing ?? entry.yaw ?? 0,
      vehicle: entry.vehicle ?? (entry.bike ? 'bike' : null)
    };
  }
  return null;
}

export function createItemCombat(T, scene, { textures, mobile = false, triggerAudio, onHit, onExplosion } = {}) {
  const emitAudio = typeof triggerAudio === 'function' ? triggerAudio : () => {};
  const notifyHit = typeof onHit === 'function' ? onHit : () => {};
  const notifyExplosion = typeof onExplosion === 'function' ? onExplosion : null;

  const combatGroup = new T.Group();
  combatGroup.name = 'item_combat_fx';
  combatGroup.userData.noRaycast = true;
  scene.add(combatGroup);
  const fx = createCombatFx(T, combatGroup, { textures, mobile });

  const raycaster = new T.Raycaster();
  const tmpOrig = new T.Vector3();
  const tmpDir = new T.Vector3();
  const tmpMuzzle = new T.Vector3();
  const tmpHit = new T.Vector3();
  const tmpNormal = new T.Vector3();
  const tmpRight = new T.Vector3();
  const UP = new T.Vector3(0, 1, 0);
  const AHEAD = new T.Vector3(0, 0, 1);
  const tmpVecA = new T.Vector3();
  const tmpVecB = new T.Vector3();
  const tmpBox = new T.Box3();
  const rnd = (a, b) => a + Math.random() * (b - a);

  let shakeAmp = 0;
  let shakeClock = 0;
  let groundOf = () => 0;

  function addShake(amount) {
    shakeAmp = Math.min(0.45, Math.max(shakeAmp, amount));
  }

  // ---------------------------------------------------------------------------
  // 1. Ánh sáng chớp nòng và vụ nổ hắt lên tường, nền, cây
  // ---------------------------------------------------------------------------
  const muzzleLight = createGlow(T, { color: 0xffb060, range: 13, core: 0.35, sudden: true, weight: 3 });
  combatGroup.add(muzzleLight);
  let muzzlePeak = 0, muzzleSpan = 1, muzzleLeft = 0;

  function lightMuzzle(pos, peak, span) {
    muzzleLight.position.copy(pos);
    muzzlePeak = peak; muzzleSpan = muzzleLeft = span;
    muzzleLight.intensity = peak;
  }

  const blasts = Array.from({ length: 3 }, () => {
    const light = createGlow(T, { color: 0xff9238, range: 34, core: 3.2, sudden: true, weight: 2 });
    combatGroup.add(light);
    return { light, age: 9 };
  });
  let blastAt = 0;

  // ---------------------------------------------------------------------------
  // 2. Vệt đạn bay và các cú chạm đến đúng lúc đạn tới nơi
  // ---------------------------------------------------------------------------
  const tracers = [];
  const landing = [];
  const beams = [];
  const dustTint = new T.Color(), sample = new T.Color();

  function spawnTracer(from, to) {
    const reach = from.distanceTo(to);
    if (reach < 1.2) return;
    if (tracers.length > 23) tracers.shift();
    tracers.push({ from: from.clone(), dir: to.clone().sub(from).divideScalar(reach), reach, gone: 0, a: new T.Vector3(), b: new T.Vector3() });
  }

  // Bụi bắn ra mang màu của chính bề mặt trúng đạn; kim loại thì tóe lửa
  function surfaceOf(hit) {
    const mesh = hit.object, m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, g = mesh.geometry.attributes;
    dustTint.set(0xc9c2b4);
    if (m.color) dustTint.copy(m.color);
    const known = m.map?.userData?.average;
    if (known !== undefined) dustTint.multiply(sample.setHex(known));
    else if (m.map) dustTint.multiplyScalar(.6);
    if (m.vertexColors && g.color) dustTint.multiply(sample.fromBufferAttribute(g.color, hit.vertex));
    if (mesh.instanceColor && hit.instance >= 0) { mesh.getColorAt(hit.instance, sample); dustTint.multiply(sample); }
    // Bột vụn luôn nhạt màu hơn khối đặc
    dustTint.lerp(sample.setRGB(.72, .70, .66), .30);
    const pbr = g.pbr;
    const metal = pbr ? pbr.getY(hit.vertex) > .5 : /^(vehicle|cast_bronze|tower_gold)/.test(m.name) || (!m.map && (m.metalness ?? 0) > .4);
    return { dust: dustTint.getHex(), metal };
  }

  // ---------------------------------------------------------------------------
  // 3. Đạn pháo xe tăng
  // ---------------------------------------------------------------------------
  // Đầu đạn khí động, đai dẫn đồng, đáy cháy sáng
  const shellShape = [[0, -.21], [.042, -.21], [.046, -.19], [.046, -.12], [.050, -.118], [.050, -.085], [.046, -.083], [.046, .02], [.040, .10], [.026, .19], [.010, .25], [0, .262]];
  const shellGeo = new T.LatheGeometry(shellShape.map(([x, y]) => new T.Vector2(x * 1.35, y * 1.35)), 18).rotateX(Math.PI / 2);
  const shellMat = new T.MeshStandardMaterial({ name: 'tank_shell', color: 0x5d625a, metalness: .75, roughness: .38 });
  const shells = Array.from({ length: MAX_SHELLS }, () => {
    const mesh = new T.Mesh(shellGeo, shellMat);
    mesh.name = 'tank_shell'; mesh.visible = false; mesh.castShadow = false; mesh.userData.noRaycast = true;
    combatGroup.add(mesh);
    return { mesh, active: false, age: 0, trail: 0, pos: new T.Vector3(), vel: new T.Vector3(), a: new T.Vector3(), b: new T.Vector3(), shooterId: null, remote: false };
  });
  let shellCursor = 0;

  function detonateShell(impactPos, normal, shooterId, remote) {
    const ground = groundOf(impactPos.x, impactPos.z, impactPos.y);
    fx.explode(impactPos, normal, ground);
    const b = blasts[blastAt]; blastAt = (blastAt + 1) % blasts.length;
    b.light.position.copy(impactPos).addScaledVector(normal, 1.0);
    b.light.position.y = Math.max(b.light.position.y, ground + 1.5);
    b.age = 0;

    emitAudio('tank_boom');
    addShake(remote ? 0.14 : 0.28);
    notifyHit({
      kind: 'tank',
      hit: true,
      hitPoint: impactPos.clone(),
      shooterId: shooterId ?? null,
      remote: !!remote
    });
    if (notifyExplosion) {
      notifyExplosion({
        pos: { x: impactPos.x, y: impactPos.y, z: impactPos.z },
        radius: 5.5,
        shooterId: shooterId ?? null,
        remote: !!remote
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Dò tia đạn vào khối tĩnh của trường (ray-world.js)
  // ---------------------------------------------------------------------------
  const rayWorld = createRayWorld(T);
  const skipMesh = m => m.isSprite || m.isPoints || m.isLine || m.userData?.noRaycast || m.userData?.isSky || m.userData?.isWater || (m.name && SKIP_NAME_RE.test(m.name));
  const solidNow = m => isRaycastableMesh(m, combatGroup);
  function raycastWorld(orig, dir, maxDist, worldMeshes) {
    if (!Array.isArray(worldMeshes) || worldMeshes.length === 0) return null;
    rayWorld.sync(worldMeshes, skipMesh);
    raycaster.set(orig, dir);
    return rayWorld.cast(raycaster.ray, 0.05, maxDist, solidNow);
  }

  // ---------------------------------------------------------------------------
  // Hàm cho bên ngoài gọi
  // ---------------------------------------------------------------------------
  // inHand: phát súng của chính mình ở góc nhìn thứ nhất, chớp nòng do lớp tay cầm vẽ
  function fireAK47({ origin, dir, muzzlePos, shooterId, worldMeshes, playersMap, remote = false, inHand = false } = {}) {
    toVec3(origin, tmpOrig, 0, 1.5, 0);
    toVec3(dir, tmpDir, 0, 0, 1);
    if (tmpDir.lengthSq() < 1e-6) tmpDir.set(0, 0, 1);
    tmpDir.normalize();
    if (muzzlePos) {
      toVec3(muzzlePos, tmpMuzzle);
    } else {
      tmpMuzzle.copy(tmpOrig).addScaledVector(tmpDir, 0.65);
    }

    let bestDist = AK_MAX_RANGE;
    let hit = false;
    let hitPlayerId = null;
    let hitIsPlayer = false;
    let surface = null;
    tmpHit.copy(tmpOrig).addScaledVector(tmpDir, AK_MAX_RANGE);
    tmpNormal.copy(tmpDir).negate();

    // 1. Khối tĩnh của trường
    const worldHit = raycastWorld(tmpOrig, tmpDir, AK_MAX_RANGE, worldMeshes);
    if (worldHit) {
      hit = true;
      bestDist = worldHit.distance;
      tmpHit.copy(worldHit.point);
      tmpNormal.copy(worldHit.normal);
      surface = surfaceOf(worldHit);
    }

    // 2. Hộp bao của người chơi khác (trừ người bắn)
    if (playersMap && typeof playersMap.entries === 'function') {
      raycaster.set(tmpOrig, tmpDir);
      for (const [pid, entry] of playersMap.entries()) {
        if (shooterId && pid === shooterId) continue;
        const info = getPlayerPosAndVehicle(entry);
        if (!info) continue;
        if (info.vehicle === 'tank') {
          tmpBox.min.set(info.x - 1.45, info.y, info.z - 2.45);
          tmpBox.max.set(info.x + 1.45, info.y + 2.15, info.z + 2.45);
        } else if (info.vehicle === 'lambo') {
          tmpBox.min.set(info.x - 1.1, info.y, info.z - 2.2);
          tmpBox.max.set(info.x + 1.1, info.y + 1.25, info.z + 2.2);
        } else {
          tmpBox.min.set(info.x - 0.38, info.y, info.z - 0.38);
          tmpBox.max.set(info.x + 0.38, info.y + 1.82, info.z + 0.38);
        }
        const hitBoxPt = raycaster.ray.intersectBox(tmpBox, tmpVecA);
        if (hitBoxPt) {
          const d = tmpOrig.distanceTo(hitBoxPt);
          if (d < bestDist && d <= AK_MAX_RANGE) {
            bestDist = d;
            hit = true;
            hitIsPlayer = true;
            hitPlayerId = pid;
            surface = { flesh: true };
            tmpHit.copy(hitBoxPt);
            tmpNormal.copy(tmpDir).negate();
          }
        }
      }
    }

    // Phần nhìn: chớp nòng, vệt đạn, vỏ đạn văng
    spawnTracer(tmpMuzzle, tmpHit);
    fx.muzzle(tmpMuzzle, tmpDir, { scale: 1.35, fire: !inHand });
    lightMuzzle(tmpMuzzle, 15, 0.06);

    tmpRight.crossVectors(tmpDir, UP);
    if (tmpRight.lengthSq() < 1e-4) tmpRight.set(1, 0, 0);
    else tmpRight.normalize();
    tmpVecB.copy(tmpMuzzle).addScaledVector(tmpDir, inHand ? -0.34 : -0.55).addScaledVector(tmpRight, 0.05);
    tmpVecA.copy(tmpRight).multiplyScalar(rnd(2.0, 3.1)).addScaledVector(UP, rnd(1.6, 2.5)).addScaledVector(tmpDir, rnd(-0.7, 0.2));
    fx.casing(tmpVecB, tmpVecA);

    if (hit) {
      landing.push({ wait: tmpMuzzle.distanceTo(tmpHit) / TRACER_SPEED, point: tmpHit.clone(), normal: tmpNormal.clone(), surface });
      if (!remote) {
        if (hitPlayerId) emitAudio('hitmarker');
        notifyHit({
          kind: 'ak47',
          hit: true,
          hitPoint: tmpHit.clone(),
          hitPlayerId,
          distance: bestDist
        });
      }
    }

    if (!remote) addShake(0.022);

    return {
      hit,
      hitPoint: tmpHit.clone(),
      hitPlayerId,
      distance: bestDist
    };
  }

  function fireTankShell({ origin, dir, shooterId, remote = false, inHand = false } = {}) {
    const s = shells[shellCursor];
    shellCursor = (shellCursor + 1) % MAX_SHELLS;
    toVec3(origin, s.pos, 0, 1.8, 0);
    toVec3(dir, tmpDir, 0, 0, 1);
    if (tmpDir.lengthSq() < 1e-6) tmpDir.set(0, 0, 1);
    tmpDir.normalize();
    s.vel.copy(tmpDir).multiplyScalar(TANK_SPEED);
    s.active = true;
    s.age = 0;
    s.trail = 0;
    s.shooterId = shooterId ?? null;
    s.remote = !!remote;
    s.mesh.position.copy(s.pos);
    s.mesh.quaternion.setFromUnitVectors(AHEAD, tmpDir);
    s.mesh.visible = true;

    fx.cannon(s.pos, tmpDir, groundOf(s.pos.x, s.pos.z, s.pos.y), !inHand);
    tmpVecA.copy(s.pos).addScaledVector(tmpDir, 0.4);
    lightMuzzle(tmpVecA, 90, 0.12);
    if (!remote) addShake(0.11);
  }

  function emitNitroFlame(pos, yaw = 0) {
    toVec3(pos, tmpOrig);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const sideX of [-0.17, 0.17]) {
      tmpVecB.set(tmpOrig.x + sideX * cos - 2.6 * sin, tmpOrig.y + 0.34, tmpOrig.z - sideX * sin - 2.6 * cos);
      const back = rnd(3, 5.5);
      tmpVecA.set(-sin * back + rnd(-.3, .3), rnd(.1, .5), -cos * back + rnd(-.3, .3));
      fx.puff(tmpVecB, tmpVecA, { size: .10, grow: 5.2, life: rnd(.35, .6), a: .20, heat: .35, color: 0xbfc6d2, drag: 3 });
      const s = rnd(7, 12);
      tmpVecA.set(-sin * s + rnd(-1.2, 1.2), rnd(-.2, 1.4), -cos * s + rnd(-1.2, 1.2));
      fx.spark(tmpVecB, tmpVecA, { life: rnd(.12, .3), size: .006, color: Math.random() < .5 ? 0x7fc4ff : 0xffa040, gain: 4, grav: 5, floor: tmpOrig.y });
    }
  }

  // Khói lốp: hai bánh sau, sà thấp rồi bốc lên chậm. Rải đều dọc quãng xe vừa trượt qua
  const slide = { x: 0, z: 0, at: -9 };
  function emitDriftSmoke(pos, yaw = 0) {
    toVec3(pos, tmpOrig);
    let bx = slide.x - tmpOrig.x, bz = slide.z - tmpOrig.z;
    const gone = Math.hypot(bx, bz);
    if (shakeClock - slide.at > .25 || gone > 5) bx = bz = 0;
    const n = bx || bz ? Math.min(mobile ? 2 : 4, Math.max(1, Math.round(gone / .4))) : 2;
    slide.x = tmpOrig.x; slide.z = tmpOrig.z; slide.at = shakeClock;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const sideX of [-0.86, 0.86]) {
      for (let i = 0; i < n; i++) {
        const k = (i + Math.random() * .6) / n;
        tmpVecB.set(tmpOrig.x + sideX * cos - 1.34 * sin + bx * k, tmpOrig.y + 0.16, tmpOrig.z - sideX * sin - 1.34 * cos + bz * k);
        tmpVecA.set(-sin * rnd(.6, 2.2) + rnd(-1, 1) + sideX * cos * .8, rnd(.15, .7), -cos * rnd(.6, 2.2) + rnd(-1, 1) - sideX * sin * .8);
        fx.puff(tmpVecB, tmpVecA, { size: rnd(.26, .40), grow: rnd(3.6, 5), life: rnd(.9, 1.7), a: .30, fadeIn: .12, color: 0xe6e5e2, drag: 1.7, grav: -.45 });
      }
    }
  }

  function emitLighterSparks(pos) {
    toVec3(pos, tmpOrig);
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rnd(.2, 1.0);
      tmpVecA.set(Math.cos(ang) * spd, rnd(.5, 1.7), Math.sin(ang) * spd);
      fx.spark(tmpOrig, tmpVecA, { life: rnd(.12, .32), size: .0018, long: .007, grav: 7, drag: 2.4, color: i % 3 ? 0xff9f3a : 0xffd890, gain: 4 });
    }
  }

  function emitEatCrumbs(pos, kind = 'bread') {
    toVec3(pos, tmpOrig);
    const tea = kind === 'tea';
    const palette = tea
      ? [0xc98a3a, 0xe2b26a, 0xd89c4c]
      : kind === 'rice'
        ? [0xf6f1e4, 0xefe6d2, 0x7da33a]
        : [0xd8a05a, 0xb9782f, 0xf0dcb4];
    for (let i = 0; i < 11; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rnd(.25, 1.1);
      tmpVecA.set(Math.cos(ang) * spd, rnd(.5, 1.6), Math.sin(ang) * spd);
      fx.chip(tmpOrig, tmpVecA, { size: tea ? rnd(.003, .006) : rnd(.004, .010), life: rnd(.7, 1.2), color: palette[i % 3], bounce: tea ? 0 : .22, spin: 10 });
    }
  }

  function playRemoteFx(event, playersMap, worldMeshes) {
    if (!event || !event.kind) return;
    const pInfo = event.id && playersMap ? getPlayerPosAndVehicle(playersMap.get(event.id)) : null;
    const fxYaw = pInfo?.yaw ?? 0;
    const fxPosX = pInfo?.x ?? 0;
    const fxPosY = pInfo?.y ?? 0;
    const fxPosZ = pInfo?.z ?? 0;

    if (event.kind === 'ak_shot') {
      const o = toVec3(event.origin, tmpVecA, fxPosX, fxPosY + 1.38, fxPosZ).clone();
      const d = toVec3(event.dir, tmpVecB, Math.sin(fxYaw), 0, Math.cos(fxYaw)).clone();
      const m = event.pos ? toVec3(event.pos, new T.Vector3()) : o.clone().addScaledVector(d, 0.65);
      fireAK47({ origin: o, dir: d, muzzlePos: m, shooterId: event.id, worldMeshes, playersMap, remote: true });
      emitAudio('ak_shot');
      return;
    }

    if (event.kind === 'tank_fire') {
      const o = toVec3(event.origin, tmpVecA, fxPosX, fxPosY + 1.65, fxPosZ).clone();
      const d = toVec3(event.dir, tmpVecB, Math.sin(fxYaw), 0, Math.cos(fxYaw)).clone();
      fireTankShell({ origin: o, dir: d, shooterId: event.id, remote: true });
      emitAudio('tank_fire');
      return;
    }

    if (event.kind === 'lighter_flick') {
      const p = toVec3(event.pos, tmpVecA, fxPosX, fxPosY + 1.15, fxPosZ);
      emitLighterSparks(p);
      emitAudio('lighter_flick');
      return;
    }

    if (event.kind === 'lambo_horn') {
      emitAudio('lambo_horn');
      return;
    }

    if (event.kind === 'lambo_nitro') {
      const p = toVec3(event.pos, tmpVecA, fxPosX, fxPosY, fxPosZ);
      let yaw = fxYaw;
      if (event.dir) {
        const d = toVec3(event.dir, tmpVecB);
        if (d.x * d.x + d.z * d.z > 1e-4) yaw = Math.atan2(d.x, d.z);
      }
      emitNitroFlame(p, yaw);
      emitAudio('lambo_nitro');
    }
  }

  // camera: để xếp khói theo chiều sâu; sky: nắng và độ tối của trời để khói sáng đúng cảnh
  function update(dt, t, worldMeshes, getGroundY, { camera, sky } = {}) {
    if (typeof getGroundY === 'function') groundOf = getGroundY;
    if (worldMeshes?.length) { rayWorld.sync(worldMeshes, skipMesh); rayWorld.prepare(1.2); }
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0.016));
    shakeClock = Number.isFinite(t) ? t : shakeClock + safeDt;
    shakeAmp = Math.max(0, shakeAmp * Math.exp(-9.5 * safeDt) - safeDt * 0.02);

    if (muzzleLeft > 0) {
      muzzleLeft -= safeDt;
      muzzleLight.intensity = muzzleLeft > 0 ? muzzlePeak * muzzleLeft / muzzleSpan : 0;
    }
    for (const b of blasts) {
      if (b.age > 1.5) { b.light.intensity = 0; continue; }
      b.age += safeDt;
      // Chớp trắng một nhịp, rồi quả cầu lửa cháy dịu dần và chập chờn
      const u = b.age;
      b.light.intensity = 520 * Math.exp(-u * 26) + 190 * Math.exp(-u * 3.4) * (1 - Math.min(1, u / 1.5)) * (.86 + .14 * Math.sin(u * 61) * Math.sin(u * 23));
    }

    beams.length = 0;
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i], tail = Math.max(0, tr.gone - TRACER_LENGTH);
      tr.gone += TRACER_SPEED * safeDt;
      if (tail >= tr.reach) { tracers.splice(i, 1); continue; }
      tr.a.copy(tr.from).addScaledVector(tr.dir, tail);
      tr.b.copy(tr.from).addScaledVector(tr.dir, Math.min(tr.reach, tr.gone));
      beams.push({ a: tr.a, b: tr.b, width: .016, r: 3.4, g: 1.75, bl: .52, alpha: .95 });
    }
    for (let i = landing.length - 1; i >= 0; i--) {
      const l = landing[i];
      if ((l.wait -= safeDt) > 0) continue;
      landing.splice(i, 1);
      fx.impact(l.point, l.normal, l.surface ?? {});
    }

    // Đạn pháo: rơi theo trọng lực, quét tia từng đoạn bay
    for (const s of shells) {
      if (!s.active) continue;
      s.age += safeDt;
      if (s.age > 4.5 || Math.abs(s.pos.x) > 260 || Math.abs(s.pos.z) > 260) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }

      tmpOrig.copy(s.pos);
      s.vel.y -= TANK_GRAVITY * safeDt;
      tmpVecA.copy(s.pos).addScaledVector(s.vel, safeDt);
      tmpVecB.subVectors(tmpVecA, tmpOrig);
      const segLen = tmpVecB.length();

      let hitPos = null;
      tmpNormal.copy(UP);
      if (segLen > 1e-4) {
        tmpDir.copy(tmpVecB).divideScalar(segLen);
        const wHit = raycastWorld(tmpOrig, tmpDir, segLen, worldMeshes);
        if (wHit) {
          hitPos = tmpHit.copy(wHit.point);
          tmpNormal.copy(wHit.normal);
        }
      }

      const gy = groundOf(tmpVecA.x, tmpVecA.z, tmpVecA.y);
      if (!hitPos && tmpVecA.y <= gy) hitPos = tmpHit.set(tmpVecA.x, gy + 0.01, tmpVecA.z);

      if (hitPos) {
        s.active = false;
        s.mesh.visible = false;
        detonateShell(hitPos, tmpNormal, s.shooterId, s.remote);
        continue;
      }

      s.trail += segLen;
      while (s.trail > .42) {
        s.trail -= .42;
        tmpVecB.copy(tmpVecA).addScaledVector(tmpDir, -s.trail - .3);
        fx.puff(tmpVecB, { x: rnd(-.25, .25), y: rnd(.05, .4), z: rnd(-.25, .25) }, { size: rnd(.07, .11), grow: rnd(3.2, 4.6), life: rnd(.5, .95), a: .42, color: 0xd6d3cc, drag: 1.8 });
      }
      s.pos.copy(tmpVecA);
      s.mesh.position.copy(s.pos);
      s.mesh.quaternion.setFromUnitVectors(AHEAD, tmpDir);
      s.a.copy(s.pos).addScaledVector(tmpDir, -2.1);
      s.b.copy(s.pos).addScaledVector(tmpDir, -.24);
      beams.push({ a: s.a, b: s.b, width: .055, r: 3.6, g: 1.5, bl: .36, alpha: .9 });
      fx.glow(s.b, { size: .34, life: Math.max(.02, safeDt * 1.2), color: 0xff9a40, gain: 1.2 });
    }

    if (camera) {
      if (sky) fx.light(sky);
      fx.update(safeDt, camera, groundOf, beams);
    }
  }

  function getShakeOffset(outVec) {
    const out = outVec || new T.Vector3();
    if (shakeAmp < 0.0005) {
      return out.set(0, 0, 0);
    }
    const ox = Math.sin(shakeClock * 57.3) * shakeAmp;
    const oy = Math.cos(shakeClock * 71.1) * shakeAmp * 0.72;
    const oz = Math.sin(shakeClock * 43.7 + 1.4) * shakeAmp * 0.55;
    return out.set(ox, oy, oz);
  }

  return {
    fireAK47,
    fireTankShell,
    emitNitroFlame,
    emitDriftSmoke,
    emitLighterSparks,
    emitEatCrumbs,
    playRemoteFx,
    // Có khối tĩnh nào chắn trên đoạn thẳng này không; null khi cây dò tia chưa dựng xong
    // Chạm gần nhất trên một đoạn thẳng: {distance, point, normal}, null nếu trống, undefined khi cây dò tia chưa dựng xong
    cast(from, dir, far) { if (!rayWorld.ready) return undefined; raycaster.set(from, dir); return rayWorld.cast(raycaster.ray, 1e-4, far, solidNow); },
    blocked(from, dir, far) { if (!rayWorld.ready) return null; raycaster.set(from, dir); return Boolean(rayWorld.cast(raycaster.ray, 0.05, far, solidNow)); },
    update,
    getShakeOffset
  };
}
