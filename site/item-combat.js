// =============================================================================
// THPT NGUYEN TRAI 3D - POOLED ITEM COMBAT & SANDBOX FX ENGINE (Three.js r170)
// Zero-churn pooled visual effects & ballistics for AK-47, Tank, Lamborghini,
// Zippo Lighter, and Food/Drink items + SSE remote playback.
// =============================================================================

const MAX_TRACERS = 24;
const MAX_CASINGS = 28;
const MAX_DECALS = 40;
const DECAL_LIFETIME = 8.0;
const DECAL_FADE_START = 6.5;
const MAX_PARTICLES = 150;
const MAX_SHELLS = 8;
const MAX_EXPLOSIONS = 6;
const AK_MAX_RANGE = 90;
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

export function createItemCombat(T, scene, { triggerAudio, onHit, onExplosion } = {}) {
  const emitAudio = typeof triggerAudio === 'function' ? triggerAudio : () => {};
  const notifyHit = typeof onHit === 'function' ? onHit : () => {};
  const notifyExplosion = typeof onExplosion === 'function' ? onExplosion : null;

  const combatGroup = new T.Group();
  combatGroup.name = 'item_combat_fx';
  combatGroup.userData.noRaycast = true;
  scene.add(combatGroup);

  // Reusable scratch math objects (zero per-frame GC churn)
  const raycaster = new T.Raycaster();
  const tmpOrig = new T.Vector3();
  const tmpDir = new T.Vector3();
  const tmpMuzzle = new T.Vector3();
  const tmpHit = new T.Vector3();
  const tmpNormal = new T.Vector3();
  const tmpRight = new T.Vector3();
  const tmpUp = new T.Vector3(0, 1, 0);
  const tmpZ = new T.Vector3(0, 0, 1);
  const tmpVecA = new T.Vector3();
  const tmpVecB = new T.Vector3();
  const tmpBox = new T.Box3();
  const tmpQuat = new T.Quaternion();
  const normMatrix = new T.Matrix3();

  let shakeAmp = 0;
  let shakeClock = 0;

  function addShake(amount) {
    shakeAmp = Math.min(0.45, Math.max(shakeAmp, amount));
  }

  // ---------------------------------------------------------------------------
  // 1. Pooled Muzzle Flash (light + additive flash quad)
  // ---------------------------------------------------------------------------
  const muzzleLight = new T.PointLight(0xffb84d, 0, 9.5, 1.8);
  muzzleLight.userData.noRaycast = true;
  combatGroup.add(muzzleLight);

  const muzzleFlashMat = new T.MeshBasicMaterial({
    color: 0xffe48f,
    transparent: true,
    opacity: 0.9,
    blending: T.AdditiveBlending,
    depthWrite: false
  });
  const muzzleFlashMesh = new T.Mesh(new T.OctahedronGeometry(0.095, 0), muzzleFlashMat);
  muzzleFlashMesh.visible = false;
  muzzleFlashMesh.userData.noRaycast = true;
  combatGroup.add(muzzleFlashMesh);
  let muzzleFlashTimer = 0;

  function triggerMuzzleFlash(pos, intensity = 3.2) {
    muzzleLight.position.copy(pos);
    muzzleLight.intensity = intensity;
    muzzleFlashMesh.position.copy(pos);
    muzzleFlashMesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    muzzleFlashMesh.scale.setScalar(0.85 + Math.random() * 0.45);
    muzzleFlashMesh.visible = true;
    muzzleFlashTimer = 0.055;
  }

  // ---------------------------------------------------------------------------
  // 2. Pooled Tracer Beams (fast golden beam from muzzlePos -> hitPoint)
  // ---------------------------------------------------------------------------
  const tracerGeo = new T.CylinderGeometry(0.011, 0.016, 1, 6, 1, true);
  tracerGeo.rotateX(Math.PI / 2); // align cylinder axis along +Z
  const tracerPool = [];
  for (let i = 0; i < MAX_TRACERS; i++) {
    const mat = new T.MeshBasicMaterial({
      color: 0xffd56a,
      transparent: true,
      opacity: 0.9,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new T.Mesh(tracerGeo, mat);
    mesh.visible = false;
    mesh.userData.noRaycast = true;
    combatGroup.add(mesh);
    tracerPool.push({ mesh, mat, active: false, age: 0, life: 0.085 });
  }
  let tracerCursor = 0;

  function spawnTracer(startPos, endPos) {
    const slot = tracerPool[tracerCursor];
    tracerCursor = (tracerCursor + 1) % MAX_TRACERS;
    tmpVecA.subVectors(endPos, startPos);
    const len = tmpVecA.length();
    if (len < 0.05) return;
    slot.active = true;
    slot.age = 0;
    slot.life = 0.085;
    slot.mat.opacity = 0.92;
    slot.mesh.position.copy(startPos).addScaledVector(tmpVecA, 0.5);
    slot.mesh.lookAt(endPos);
    slot.mesh.scale.set(1, 1, len);
    slot.mesh.visible = true;
  }

  // ---------------------------------------------------------------------------
  // 3. Pooled Spinning Brass Casings (gravity + ground bounce)
  // ---------------------------------------------------------------------------
  const casingGeo = new T.CylinderGeometry(0.007, 0.007, 0.028, 7);
  const casingMat = new T.MeshStandardMaterial({
    color: 0xd9a83e,
    metalness: 0.88,
    roughness: 0.25
  });
  const casingPool = [];
  for (let i = 0; i < MAX_CASINGS; i++) {
    const mesh = new T.Mesh(casingGeo, casingMat);
    mesh.visible = false;
    mesh.userData.noRaycast = true;
    combatGroup.add(mesh);
    casingPool.push({
      mesh,
      active: false,
      age: 0,
      life: 1.5,
      vel: new T.Vector3(),
      spin: new T.Vector3(),
      bounces: 0
    });
  }
  let casingCursor = 0;

  function spawnCasing(ejectPos, rightVec, forwardVec) {
    const c = casingPool[casingCursor];
    casingCursor = (casingCursor + 1) % MAX_CASINGS;
    c.active = true;
    c.age = 0;
    c.life = 1.45;
    c.bounces = 0;
    c.mesh.position.copy(ejectPos);
    c.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    c.mesh.scale.setScalar(1);
    c.mesh.visible = true;
    const ejectSpeed = 2.4 + Math.random() * 1.1;
    c.vel.copy(rightVec).multiplyScalar(ejectSpeed)
      .addScaledVector(tmpUp, 1.8 + Math.random() * 0.9)
      .addScaledVector(forwardVec, -0.4 + Math.random() * 0.6);
    c.spin.set(14 + Math.random() * 12, 18 + Math.random() * 12, 12 + Math.random() * 10);
  }

  // ---------------------------------------------------------------------------
  // 4. Pooled Bullet Scorch Decals (capped at 40, auto-fade after 8s)
  // ---------------------------------------------------------------------------
  const decalGeo = new T.CircleGeometry(0.068, 10);
  const decalPool = [];
  for (let i = 0; i < MAX_DECALS; i++) {
    const mat = new T.MeshBasicMaterial({
      color: 0x17181c,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: T.DoubleSide
    });
    const mesh = new T.Mesh(decalGeo, mat);
    mesh.visible = false;
    mesh.userData.noRaycast = true;
    combatGroup.add(mesh);
    decalPool.push({ mesh, mat, active: false, age: 0 });
  }
  let decalCursor = 0;

  function spawnDecal(point, normal) {
    const d = decalPool[decalCursor];
    decalCursor = (decalCursor + 1) % MAX_DECALS;
    d.active = true;
    d.age = 0;
    d.mat.opacity = 0.78;
    const n = tmpVecB.copy(normal).normalize();
    if (n.lengthSq() < 0.1) n.set(0, 1, 0);
    d.mesh.position.copy(point).addScaledVector(n, 0.008);
    tmpQuat.setFromUnitVectors(tmpZ, n);
    d.mesh.quaternion.copy(tmpQuat);
    d.mesh.rotateZ(Math.random() * Math.PI * 2);
    const s = 0.8 + Math.random() * 0.5;
    d.mesh.scale.set(s, s, 1);
    d.mesh.visible = true;
  }

  // ---------------------------------------------------------------------------
  // 5. Pooled Particles (sparks, smoke, flames, crumbs)
  // ---------------------------------------------------------------------------
  const sparkGeo = new T.BoxGeometry(0.026, 0.026, 0.075);
  const smokeGeo = new T.IcosahedronGeometry(0.18, 1);
  const crumbGeo = new T.BoxGeometry(0.036, 0.036, 0.036);
  const particlePool = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const mat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      depthWrite: false
    });
    const mesh = new T.Mesh(sparkGeo, mat);
    mesh.visible = false;
    mesh.userData.noRaycast = true;
    combatGroup.add(mesh);
    particlePool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      life: 0.4,
      vel: new T.Vector3(),
      gravity: 0,
      drag: 0,
      startScale: 1,
      endScale: 0.2,
      startOpacity: 1,
      kind: 'spark'
    });
  }
  let particleCursor = 0;

  function spawnParticle({
    pos, vel, color = 0xffcc4d, life = 0.35, gravity = 9.0, drag = 1.5,
    startScale = 1, endScale = 0.15, startOpacity = 0.95, kind = 'spark', additive = false
  }) {
    const p = particlePool[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.gravity = gravity;
    p.drag = drag;
    p.startScale = startScale;
    p.endScale = endScale;
    p.startOpacity = startOpacity;
    p.kind = kind;
    p.vel.copy(vel);

    const targetGeo = kind === 'smoke' ? smokeGeo : kind === 'crumb' ? crumbGeo : sparkGeo;
    if (p.mesh.geometry !== targetGeo) p.mesh.geometry = targetGeo;
    p.mat.color.setHex(color);
    p.mat.opacity = startOpacity;
    p.mat.blending = additive ? T.AdditiveBlending : T.NormalBlending;
    p.mesh.position.copy(pos);
    p.mesh.scale.setScalar(startScale);
    p.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    p.mesh.visible = true;
  }

  // ---------------------------------------------------------------------------
  // 6. Pooled Tank Shells & Explosions
  // ---------------------------------------------------------------------------
  const shellGeo = new T.CapsuleGeometry(0.068, 0.24, 4, 8);
  shellGeo.rotateX(Math.PI / 2);
  const shellPool = [];
  for (let i = 0; i < MAX_SHELLS; i++) {
    const group = new T.Group();
    group.visible = false;
    group.userData.noRaycast = true;
    const body = new T.Mesh(
      shellGeo,
      new T.MeshBasicMaterial({ color: 0xffb733 })
    );
    const glow = new T.Mesh(
      new T.SphereGeometry(0.14, 8, 8),
      new T.MeshBasicMaterial({
        color: 0xff6b1a,
        transparent: true,
        opacity: 0.72,
        blending: T.AdditiveBlending,
        depthWrite: false
      })
    );
    glow.position.z = -0.14;
    group.add(body, glow);
    combatGroup.add(group);
    shellPool.push({
      group,
      active: false,
      age: 0,
      trailTimer: 0,
      pos: new T.Vector3(),
      vel: new T.Vector3(),
      shooterId: null,
      remote: false
    });
  }
  let shellCursor = 0;

  const fireballGeo = new T.IcosahedronGeometry(1.0, 2);
  const shockGeo = new T.RingGeometry(0.68, 1.0, 28);
  shockGeo.rotateX(-Math.PI / 2);
  const explosionPool = [];
  for (let i = 0; i < MAX_EXPLOSIONS; i++) {
    const group = new T.Group();
    group.visible = false;
    group.userData.noRaycast = true;
    const fireMat = new T.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.95,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const fireball = new T.Mesh(fireballGeo, fireMat);
    const coreMat = new T.MeshBasicMaterial({
      color: 0xfff2a6,
      transparent: true,
      opacity: 0.95,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const core = new T.Mesh(fireballGeo, coreMat);
    const shockMat = new T.MeshBasicMaterial({
      color: 0xffc070,
      transparent: true,
      opacity: 0.85,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide
    });
    const shock = new T.Mesh(shockGeo, shockMat);
    const light = new T.PointLight(0xff8c2b, 0, 18, 1.6);
    group.add(fireball, core, shock, light);
    combatGroup.add(group);
    explosionPool.push({
      group,
      fireball,
      fireMat,
      core,
      coreMat,
      shock,
      shockMat,
      light,
      active: false,
      age: 0,
      life: 0.68
    });
  }
  let explosionCursor = 0;

  function detonateShell(impactPos, shooterId, remote) {
    const ex = explosionPool[explosionCursor];
    explosionCursor = (explosionCursor + 1) % MAX_EXPLOSIONS;
    ex.active = true;
    ex.age = 0;
    ex.life = 0.68;
    ex.group.position.copy(impactPos);
    ex.fireball.scale.setScalar(0.35);
    ex.core.scale.setScalar(0.25);
    ex.shock.scale.setScalar(0.4);
    ex.shock.position.y = 0.06;
    ex.fireMat.opacity = 0.95;
    ex.coreMat.opacity = 0.95;
    ex.shockMat.opacity = 0.85;
    ex.light.intensity = 6.5;
    ex.group.visible = true;

    // Billowing smoke cloud
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      tmpVecA.set(Math.cos(ang) * spd, 2.2 + Math.random() * 4.2, Math.sin(ang) * spd);
      tmpVecB.copy(impactPos).addScaledVector(tmpUp, 0.25);
      spawnParticle({
        pos: tmpVecB,
        vel: tmpVecA,
        color: i % 3 === 0 ? 0x525866 : 0x3b3f47,
        life: 0.85 + Math.random() * 0.55,
        gravity: -1.2,
        drag: 2.2,
        startScale: 1.1 + Math.random() * 0.7,
        endScale: 3.4 + Math.random() * 1.4,
        startOpacity: 0.65,
        kind: 'smoke',
        additive: false
      });
    }

    // Hot explosion sparks
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 8.5;
      tmpVecA.set(Math.cos(ang) * spd, 3.0 + Math.random() * 7.5, Math.sin(ang) * spd);
      tmpVecB.copy(impactPos).addScaledVector(tmpUp, 0.2);
      spawnParticle({
        pos: tmpVecB,
        vel: tmpVecA,
        color: i % 2 === 0 ? 0xffb733 : 0xff6b1a,
        life: 0.42 + Math.random() * 0.35,
        gravity: 14,
        drag: 0.9,
        startScale: 1.4,
        endScale: 0.25,
        startOpacity: 1.0,
        kind: 'spark',
        additive: true
      });
    }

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
  // Raycast Helper against worldMeshes with lazy AABB broad-phase cache
  // ---------------------------------------------------------------------------
  const worldRaycastEntries = [];
  const hitScratch = [];
  let cachedWorldVersion = undefined;
  let pendingWorldVersion = undefined;
  let cachedWorldMeshesRef = null;
  let cachedWorldLength = -1;
  let cachedFirstMesh = null;
  let cachedLastMesh = null;

  function ensureWorldRaycastCache(worldMeshes, worldVersion = pendingWorldVersion) {
    if (!Array.isArray(worldMeshes) || worldMeshes.length === 0) {
      worldRaycastEntries.length = 0;
      cachedWorldMeshesRef = worldMeshes || null;
      cachedWorldLength = 0;
      cachedFirstMesh = null;
      cachedLastMesh = null;
      if (worldVersion !== undefined) cachedWorldVersion = worldVersion;
      return;
    }

    const len = worldMeshes.length;
    const first = worldMeshes[0] ?? null;
    const last = worldMeshes[len - 1] ?? null;
    const versionChanged = worldVersion !== undefined && worldVersion !== cachedWorldVersion;
    const arrayChanged = worldMeshes !== cachedWorldMeshesRef ||
      len !== cachedWorldLength ||
      first !== cachedFirstMesh ||
      last !== cachedLastMesh;

    if (!versionChanged && !arrayChanged) return;

    cachedWorldMeshesRef = worldMeshes;
    cachedWorldLength = len;
    cachedFirstMesh = first;
    cachedLastMesh = last;
    if (worldVersion !== undefined) cachedWorldVersion = worldVersion;

    let entryIdx = 0;
    for (let i = 0; i < len; i++) {
      const mesh = worldMeshes[i];
      if (!mesh || !mesh.isMesh || mesh.isSprite || mesh.isPoints || mesh.isLine) continue;
      if (mesh.userData?.noRaycast || mesh.userData?.isSky || mesh.userData?.isWater) continue;
      if (mesh.name && SKIP_NAME_RE.test(mesh.name)) continue;

      let entry = worldRaycastEntries[entryIdx];
      if (!entry) {
        entry = { mesh, box: new T.Box3() };
        worldRaycastEntries.push(entry);
      } else {
        entry.mesh = mesh;
      }
      mesh.updateWorldMatrix(true, false);
      entry.box.setFromObject(mesh);
      entryIdx++;
    }
    worldRaycastEntries.length = entryIdx;
  }

  function raycastWorld(orig, dir, maxDist, worldMeshes) {
    if (!Array.isArray(worldMeshes) || worldMeshes.length === 0) return null;
    ensureWorldRaycastCache(worldMeshes);
    if (worldRaycastEntries.length === 0) return null;

    raycaster.set(orig, dir);
    raycaster.near = 0.05;
    raycaster.far = maxDist;

    let closest = null;
    let closestDist = maxDist;
    for (let i = 0; i < worldRaycastEntries.length; i++) {
      const entry = worldRaycastEntries[i];
      if (!raycaster.ray.intersectsBox(entry.box)) continue;
      if (!isRaycastableMesh(entry.mesh, combatGroup)) continue;
      hitScratch.length = 0;
      raycaster.intersectObject(entry.mesh, false, hitScratch);
      for (let j = 0; j < hitScratch.length; j++) {
        const h = hitScratch[j];
        if (h.distance < closestDist) {
          closestDist = h.distance;
          closest = h;
          raycaster.far = closestDist;
        }
      }
    }
    return closest;
  }

  // ---------------------------------------------------------------------------
  // Public API Methods
  // ---------------------------------------------------------------------------
  function fireAK47({ origin, dir, muzzlePos, shooterId, worldMeshes, playersMap, remote = false } = {}) {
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
    tmpHit.copy(tmpOrig).addScaledVector(tmpDir, AK_MAX_RANGE);
    tmpNormal.copy(tmpDir).negate();

    // 1. World mesh raycast
    const worldHit = raycastWorld(tmpOrig, tmpDir, AK_MAX_RANGE, worldMeshes);
    if (worldHit) {
      hit = true;
      bestDist = worldHit.distance;
      tmpHit.copy(worldHit.point);
      if (worldHit.face?.normal) {
        normMatrix.getNormalMatrix(worldHit.object.matrixWorld);
        tmpNormal.copy(worldHit.face.normal).applyMatrix3(normMatrix).normalize();
      }
    }

    // 2. Player bounding box raycast (excluding shooterId)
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
            tmpHit.copy(hitBoxPt);
            tmpNormal.copy(tmpDir).negate();
          }
        }
      }
    }

    // Visual effects: tracer + muzzle flash + spinning brass casing
    spawnTracer(tmpMuzzle, tmpHit);
    triggerMuzzleFlash(tmpMuzzle, 3.0);

    tmpRight.crossVectors(tmpDir, tmpUp);
    if (tmpRight.lengthSq() < 1e-4) tmpRight.set(1, 0, 0);
    else tmpRight.normalize();
    tmpVecB.copy(tmpMuzzle).addScaledVector(tmpDir, -0.26).addScaledVector(tmpRight, 0.08);
    spawnCasing(tmpVecB, tmpRight, tmpDir);

    if (hit) {
      // Impact sparks burst
      const sparkCount = hitIsPlayer ? 8 : 6;
      for (let i = 0; i < sparkCount; i++) {
        tmpVecA.copy(tmpNormal)
          .multiplyScalar(2.4 + Math.random() * 2.5)
          .addScaledVector(tmpRight, (Math.random() - 0.5) * 3.8)
          .addScaledVector(tmpUp, 0.8 + Math.random() * 2.4);
        spawnParticle({
          pos: tmpHit,
          vel: tmpVecA,
          color: hitIsPlayer ? 0xff7a33 : (i % 2 === 0 ? 0xffe073 : 0xff9a2e),
          life: 0.22 + Math.random() * 0.14,
          gravity: 12,
          drag: 1.2,
          startScale: 0.85,
          endScale: 0.15,
          startOpacity: 1.0,
          kind: 'spark',
          additive: true
        });
      }
      if (!hitIsPlayer) {
        spawnDecal(tmpHit, tmpNormal);
      }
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

  function fireTankShell({ origin, dir, shooterId, remote = false } = {}) {
    const s = shellPool[shellCursor];
    shellCursor = (shellCursor + 1) % MAX_SHELLS;
    toVec3(origin, s.pos, 0, 1.8, 0);
    toVec3(dir, tmpDir, 0, 0, 1);
    if (tmpDir.lengthSq() < 1e-6) tmpDir.set(0, 0, 1);
    tmpDir.normalize();
    s.vel.copy(tmpDir).multiplyScalar(TANK_SPEED);
    s.active = true;
    s.age = 0;
    s.trailTimer = 0;
    s.shooterId = shooterId ?? null;
    s.remote = !!remote;
    s.group.position.copy(s.pos);
    tmpVecA.copy(s.pos).add(s.vel);
    s.group.lookAt(tmpVecA);
    s.group.visible = true;

    triggerMuzzleFlash(s.pos, 5.0);
    if (!remote) addShake(0.11);
  }

  function emitNitroFlame(pos, yaw = 0) {
    toVec3(pos, tmpOrig);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const sideX of [-0.38, 0.38]) {
      const wx = tmpOrig.x + sideX * cos - 2.18 * sin;
      const wy = tmpOrig.y + 0.34;
      const wz = tmpOrig.z - sideX * sin - 2.18 * cos;
      tmpVecB.set(wx, wy, wz);
      for (let i = 0; i < 2; i++) {
        const backSpd = 5.5 + Math.random() * 4.5;
        tmpVecA.set(
          -sin * backSpd + (Math.random() - 0.5) * 0.9,
          0.15 + (Math.random() - 0.5) * 0.45,
          -cos * backSpd + (Math.random() - 0.5) * 0.9
        );
        spawnParticle({
          pos: tmpVecB,
          vel: tmpVecA,
          color: i === 0 ? 0x38bdf8 : 0xff7a1a,
          life: 0.16 + Math.random() * 0.11,
          gravity: -0.6,
          drag: 2.5,
          startScale: 1.55,
          endScale: 0.25,
          startOpacity: 0.95,
          kind: 'spark',
          additive: true
        });
      }
    }
  }

  function emitDriftSmoke(pos, yaw = 0) {
    toVec3(pos, tmpOrig);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const sideX of [-0.86, 0.86]) {
      const wx = tmpOrig.x + sideX * cos - 1.34 * sin;
      const wy = tmpOrig.y + 0.12;
      const wz = tmpOrig.z - sideX * sin - 1.34 * cos;
      tmpVecB.set(wx, wy, wz);
      tmpVecA.set(
        -sin * 1.4 + (Math.random() - 0.5) * 1.4,
        0.7 + Math.random() * 0.9,
        -cos * 1.4 + (Math.random() - 0.5) * 1.4
      );
      spawnParticle({
        pos: tmpVecB,
        vel: tmpVecA,
        color: 0xdbe2ec,
        life: 0.45 + Math.random() * 0.3,
        gravity: -0.8,
        drag: 2.0,
        startScale: 0.75,
        endScale: 2.25,
        startOpacity: 0.48,
        kind: 'smoke',
        additive: false
      });
    }
  }

  function emitLighterSparks(pos) {
    toVec3(pos, tmpOrig);
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.9 + Math.random() * 2.1;
      tmpVecA.set(Math.cos(ang) * spd, 1.6 + Math.random() * 2.2, Math.sin(ang) * spd);
      spawnParticle({
        pos: tmpOrig,
        vel: tmpVecA,
        color: i % 3 === 0 ? 0xfff3b0 : (i % 2 === 0 ? 0xffd166 : 0xff9f1c),
        life: 0.32 + Math.random() * 0.22,
        gravity: 9.5,
        drag: 1.0,
        startScale: 0.75,
        endScale: 0.12,
        startOpacity: 1.0,
        kind: 'spark',
        additive: true
      });
    }
  }

  function emitEatCrumbs(pos, kind = 'bread') {
    toVec3(pos, tmpOrig);
    const palette = kind === 'tea'
      ? [0x7dd3fc, 0xfbbf24, 0xbae6fd]
      : kind === 'rice'
        ? [0xfaf8f0, 0xe6b85c, 0x84cc16]
        : [0xe0a958, 0xc98838, 0xf3d19c];
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.3;
      tmpVecA.set(Math.cos(ang) * spd, 0.9 + Math.random() * 1.4, Math.sin(ang) * spd);
      spawnParticle({
        pos: tmpOrig,
        vel: tmpVecA,
        color: palette[i % palette.length],
        life: 0.34 + Math.random() * 0.2,
        gravity: 9.8,
        drag: 1.0,
        startScale: 0.95,
        endScale: 0.35,
        startOpacity: 0.95,
        kind: 'crumb',
        additive: false
      });
    }
  }

  function playRemoteFx(fx, playersMap, worldMeshes) {
    if (!fx || !fx.kind) return;
    const pInfo = fx.id && playersMap ? getPlayerPosAndVehicle(playersMap.get(fx.id)) : null;
    const fxYaw = pInfo?.yaw ?? 0;
    const fxPosX = pInfo?.x ?? 0;
    const fxPosY = pInfo?.y ?? 0;
    const fxPosZ = pInfo?.z ?? 0;

    if (fx.kind === 'ak_shot') {
      const o = toVec3(fx.origin, tmpVecA, fxPosX, fxPosY + 1.38, fxPosZ).clone();
      const d = toVec3(fx.dir, tmpVecB, Math.sin(fxYaw), 0, Math.cos(fxYaw)).clone();
      const m = fx.pos ? toVec3(fx.pos, new T.Vector3()) : o.clone().addScaledVector(d, 0.65);
      fireAK47({ origin: o, dir: d, muzzlePos: m, shooterId: fx.id, worldMeshes, playersMap, remote: true });
      emitAudio('ak_shot');
      return;
    }

    if (fx.kind === 'tank_fire') {
      const o = toVec3(fx.origin, tmpVecA, fxPosX, fxPosY + 1.65, fxPosZ).clone();
      const d = toVec3(fx.dir, tmpVecB, Math.sin(fxYaw), 0, Math.cos(fxYaw)).clone();
      fireTankShell({ origin: o, dir: d, shooterId: fx.id, remote: true });
      emitAudio('tank_fire');
      return;
    }

    if (fx.kind === 'lighter_flick') {
      const p = toVec3(fx.pos, tmpVecA, fxPosX, fxPosY + 1.15, fxPosZ);
      emitLighterSparks(p);
      emitAudio('lighter_flick');
      return;
    }

    if (fx.kind === 'lambo_horn') {
      emitAudio('lambo_horn');
      return;
    }

    if (fx.kind === 'lambo_nitro') {
      const p = toVec3(fx.pos, tmpVecA, fxPosX, fxPosY, fxPosZ);
      let yaw = fxYaw;
      if (fx.dir) {
        const d = toVec3(fx.dir, tmpVecB);
        if (d.x * d.x + d.z * d.z > 1e-4) yaw = Math.atan2(d.x, d.z);
      }
      emitNitroFlame(p, yaw);
      emitAudio('lambo_nitro');
    }
  }

  function update(dt, t, worldMeshes, getGroundY, worldVersion) {
    if (worldVersion !== undefined) pendingWorldVersion = worldVersion;
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0.016));
    shakeClock = Number.isFinite(t) ? t : shakeClock + safeDt;
    shakeAmp = Math.max(0, shakeAmp * Math.exp(-9.5 * safeDt) - safeDt * 0.02);

    // Muzzle flash fade
    if (muzzleFlashTimer > 0) {
      muzzleFlashTimer -= safeDt;
      if (muzzleFlashTimer <= 0) {
        muzzleLight.intensity = 0;
        muzzleFlashMesh.visible = false;
      } else {
        const k = muzzleFlashTimer / 0.055;
        muzzleLight.intensity = 3.2 * k;
        muzzleFlashMat.opacity = 0.9 * k;
      }
    }

    // Tracers
    for (let i = 0; i < tracerPool.length; i++) {
      const tr = tracerPool[i];
      if (!tr.active) continue;
      tr.age += safeDt;
      if (tr.age >= tr.life) {
        tr.active = false;
        tr.mesh.visible = false;
      } else {
        tr.mat.opacity = 0.92 * (1 - tr.age / tr.life);
      }
    }

    // Brass casings
    for (let i = 0; i < casingPool.length; i++) {
      const c = casingPool[i];
      if (!c.active) continue;
      c.age += safeDt;
      if (c.age >= c.life) {
        c.active = false;
        c.mesh.visible = false;
        continue;
      }
      c.vel.y -= 14.5 * safeDt;
      c.mesh.position.addScaledVector(c.vel, safeDt);
      c.mesh.rotation.x += c.spin.x * safeDt;
      c.mesh.rotation.y += c.spin.y * safeDt;
      c.mesh.rotation.z += c.spin.z * safeDt;

      const gy = (typeof getGroundY === 'function' ? getGroundY(c.mesh.position.x, c.mesh.position.z, c.mesh.position.y) : 0) + 0.012;
      if (c.mesh.position.y <= gy) {
        c.mesh.position.y = gy;
        if (c.bounces < 2 && Math.abs(c.vel.y) > 0.65) {
          c.vel.y = Math.abs(c.vel.y) * 0.42;
          c.vel.x *= 0.55;
          c.vel.z *= 0.55;
          c.spin.multiplyScalar(0.5);
          c.bounces++;
        } else {
          c.vel.set(0, 0, 0);
          c.spin.set(0, 0, 0);
        }
      }
      if (c.age > c.life - 0.3) {
        c.mesh.scale.setScalar(Math.max(0.01, (c.life - c.age) / 0.3));
      }
    }

    // Bullet scorch decals (auto-fade after 8s)
    for (let i = 0; i < decalPool.length; i++) {
      const d = decalPool[i];
      if (!d.active) continue;
      d.age += safeDt;
      if (d.age >= DECAL_LIFETIME) {
        d.active = false;
        d.mesh.visible = false;
      } else if (d.age > DECAL_FADE_START) {
        const k = 1 - (d.age - DECAL_FADE_START) / (DECAL_LIFETIME - DECAL_FADE_START);
        d.mat.opacity = 0.78 * Math.max(0, k);
      }
    }

    // Particles
    for (let i = 0; i < particlePool.length; i++) {
      const p = particlePool[i];
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const k = p.age / p.life;
      p.vel.y -= p.gravity * safeDt;
      if (p.drag > 0) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * safeDt));
      p.mesh.position.addScaledVector(p.vel, safeDt);
      const scale = p.startScale + (p.endScale - p.startScale) * k;
      p.mesh.scale.setScalar(Math.max(0.01, scale));
      p.mat.opacity = p.startOpacity * (1 - k);
    }

    // Tank shells (ballistic arc + swept raycast/ground collision)
    for (let i = 0; i < shellPool.length; i++) {
      const s = shellPool[i];
      if (!s.active) continue;
      s.age += safeDt;
      if (s.age > 4.5 || Math.abs(s.pos.x) > 260 || Math.abs(s.pos.z) > 260) {
        s.active = false;
        s.group.visible = false;
        continue;
      }

      tmpOrig.copy(s.pos);
      s.vel.y -= TANK_GRAVITY * safeDt;
      tmpVecA.copy(s.pos).addScaledVector(s.vel, safeDt);
      tmpVecB.subVectors(tmpVecA, tmpOrig);
      const segLen = tmpVecB.length();

      let hitPos = null;
      if (segLen > 1e-4) {
        tmpDir.copy(tmpVecB).divideScalar(segLen);
        const wHit = raycastWorld(tmpOrig, tmpDir, segLen, worldMeshes);
        if (wHit) {
          hitPos = tmpHit.copy(wHit.point);
        }
      }

      const gy = typeof getGroundY === 'function' ? getGroundY(tmpVecA.x, tmpVecA.z, tmpVecA.y) : 0;
      if (!hitPos && tmpVecA.y <= gy) {
        hitPos = tmpHit.set(tmpVecA.x, gy + 0.04, tmpVecA.z);
      }

      if (hitPos) {
        s.active = false;
        s.group.visible = false;
        detonateShell(hitPos, s.shooterId, s.remote);
        continue;
      }

      s.pos.copy(tmpVecA);
      s.group.position.copy(s.pos);
      tmpVecB.copy(s.pos).add(s.vel);
      s.group.lookAt(tmpVecB);

      s.trailTimer += safeDt;
      if (s.trailTimer >= 0.032) {
        s.trailTimer = 0;
        tmpVecB.set((Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6);
        spawnParticle({
          pos: s.pos,
          vel: tmpVecB,
          color: 0xcbd5e1,
          life: 0.42,
          gravity: -0.6,
          drag: 1.8,
          startScale: 0.55,
          endScale: 1.85,
          startOpacity: 0.52,
          kind: 'smoke',
          additive: false
        });
      }
    }

    // Tank explosions
    for (let i = 0; i < explosionPool.length; i++) {
      const ex = explosionPool[i];
      if (!ex.active) continue;
      ex.age += safeDt;
      if (ex.age >= ex.life) {
        ex.active = false;
        ex.group.visible = false;
        ex.light.intensity = 0;
        continue;
      }
      const k = ex.age / ex.life;
      const fireScale = 0.4 + Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5) * 2.55;
      ex.fireball.scale.setScalar(fireScale);
      ex.fireMat.opacity = 0.92 * Math.pow(1 - k, 1.35);

      const coreScale = 0.25 + (1 - Math.min(1, k * 1.8)) * 1.35;
      ex.core.scale.setScalar(Math.max(0.01, coreScale));
      ex.coreMat.opacity = Math.max(0, 0.95 * (1 - k * 1.8));

      const shockScale = 0.5 + k * 5.6;
      ex.shock.scale.setScalar(shockScale);
      ex.shockMat.opacity = 0.85 * (1 - k);
      ex.light.intensity = 6.5 * Math.pow(1 - k, 1.8);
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
    update,
    getShakeOffset
  };
}
