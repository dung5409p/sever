import {FBXLoader} from './vendor/FBXLoader.js';

const MANIFEST_URL = '/assets/mixamo/manifest.json';
const CROSSFADE_DURATION = 0.22;
const RETARGET_FADE_IN_DURATION = 0.25;
const SEAT_HIP_PADDING = 0.076;

const ANIMATION_KEYS = ['idle', 'walk', 'run', 'jump', 'sit', 'wave', 'dance', 'meditate'];
const LOOP_ONCE_CLIPS = new Set(['jump']);
const CLIP_FALLBACKS = {
  idle: [],
  walk: ['idle'],
  run: ['walk', 'idle'],
  jump: ['idle'],
  sit: ['idle'],
  wave: ['idle'],
  dance: ['idle'],
  meditate: ['sit', 'idle']
};

const REQUIRED_BONE_KEYS = [
  'hips',
  'spine2',
  'head',
  'leftarm',
  'leftforearm',
  'rightarm',
  'rightforearm',
  'leftupleg',
  'leftleg',
  'leftfoot',
  'rightupleg',
  'rightleg',
  'rightfoot'
];

function clamp(v, lo, hi){
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t){
  return a + (b - a) * t;
}

function damp(cur, target, lambda, dt){
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}

function smoothstep(x, e0, e1){
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function stripBoneNamespace(name){
  return String(name || '')
    .replace(/^.*:/, '')
    .replace(/^mixamorig\d*_?/i, '')
    .toLowerCase();
}

function findMainHipsBone(root){
  let best = null;
  root?.traverse?.(obj => {
    if(!obj.isBone || stripBoneNamespace(obj.name) !== 'hips') return;
    if(!best || (obj.position.lengthSq() > 0.01 && best.position.lengthSq() <= 0.01)){
      best = obj;
    }
  });
  return best;
}

/**
 * Strip horizontal X/Z root motion on the Hips position track so the
 * Classic student rig remains anchored cleanly to the physics collider.
 */
function stripHorizontalRootMotion(clip){
  for(const track of clip.tracks){
    if(!/hips\.position$/i.test(track.name)) continue;
    const values = track.values;
    if(!values || values.length < 3) continue;
    for(let i = 0; i < values.length; i += 3){
      values[i] = 0;
      values[i + 2] = 0;
    }
  }
  return clip;
}

/**
 * Extract a lightweight, invisible bone-only skeleton hierarchy from an FBX
 * asset, discarding any meshes, geometries, materials, or textures.
 */
function extractBoneTemplate(T, fbx){
  const root = new T.Group();
  root.name = 'mixamo-retarget-skeleton';

  function cloneBonesOnly(src, dstParent){
    for(const child of src.children){
      if(child.isBone){
        const bone = new T.Bone();
        bone.name = child.name;
        bone.position.copy(child.position);
        bone.quaternion.copy(child.quaternion);
        bone.scale.copy(child.scale);
        dstParent.add(bone);
        cloneBonesOnly(child, bone);
      } else if(!child.isMesh && !child.isLight && !child.isCamera){
        cloneBonesOnly(child, dstParent);
      }
    }
  }

  cloneBonesOnly(fbx, root);

  // Dispose any non-bone GPU resources present in the parsed FBX
  fbx.traverse(obj => {
    if(!obj.isMesh) return;
    obj.geometry?.dispose?.();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for(const mat of mats){
      if(!mat) continue;
      for(const key of Object.keys(mat)){
        if(mat[key]?.isTexture) mat[key].dispose();
      }
      mat.dispose?.();
    }
  });

  root.updateMatrixWorld(true);
  const nameMap = new Map();
  const restWorldQInv = {};
  const rawBones = {};

  root.traverse(obj => {
    if(!obj.isBone) return;
    const norm = stripBoneNamespace(obj.name);
    if(norm && !nameMap.has(norm)) nameMap.set(norm, obj.name);
    if(norm && !rawBones[norm]) rawBones[norm] = obj;
  });

  // Resolve spine fallback chain (prefer spine2, fallback to spine1 or spine)
  const resolved = {
    ...rawBones,
    spine2: rawBones.spine2 || rawBones.spine1 || rawBones.spine || null
  };

  for(const key of REQUIRED_BONE_KEYS){
    const bone = resolved[key];
    const q = new T.Quaternion();
    if(bone) bone.getWorldQuaternion(q);
    restWorldQInv[key] = q.invert();
  }

  const hipsBone = findMainHipsBone(root);
  const restHipsY = hipsBone ? Math.abs(hipsBone.position.y) : 100;

  return {root, nameMap, restWorldQInv, restHipsY};
}

/**
 * Clone only the THREE.Bone nodes from the template skeleton for one player instance.
 */
function cloneBoneSkeleton(T, templateRoot){
  const root = new T.Group();
  root.name = 'mixamo-retarget-inst';
  const rawBones = {};

  function copyNode(src, dstParent){
    for(const child of src.children){
      if(!child.isBone) continue;
      const bone = new T.Bone();
      bone.name = child.name;
      bone.position.copy(child.position);
      bone.quaternion.copy(child.quaternion);
      bone.scale.copy(child.scale);
      dstParent.add(bone);
      const norm = stripBoneNamespace(bone.name);
      if(norm && !rawBones[norm]) rawBones[norm] = bone;
      copyNode(child, bone);
    }
  }

  copyNode(templateRoot, root);
  const bones = {};
  for(const key of REQUIRED_BONE_KEYS){
    if(key === 'spine2'){
      bones.spine2 = rawBones.spine2 || rawBones.spine1 || rawBones.spine || null;
    } else {
      bones[key] = rawBones[key] || null;
    }
  }
  return {root, bones};
}

function rebindClipToTemplate(clip, nameMap){
  const cloned = clip.clone();
  for(const track of cloned.tracks){
    const dot = track.name.indexOf('.');
    if(dot <= 0) continue;
    const node = track.name.slice(0, dot);
    const prop = track.name.slice(dot);
    const norm = stripBoneNamespace(node);
    const targetName = nameMap.get(norm);
    if(targetName) track.name = targetName + prop;
  }
  return cloned;
}

function resolveOverrideClip(state){
  if(!state) return null;
  if(state.seated || state.bike) return 'sit';
  const inAir = state.grounded === false || (Math.abs(state.vy ?? 0) > 0.65 && state.grounded !== true);
  if(inAir) return 'jump';
  if(state.emote && ANIMATION_KEYS.includes(state.emote) && !['idle', 'walk', 'run'].includes(state.emote)){
    return state.emote;
  }
  return null;
}

function findBestAvailableAction(actions, desired){
  if(actions[desired]) return {key: desired, action: actions[desired]};
  for(const fallback of (CLIP_FALLBACKS[desired] || ['idle'])){
    if(actions[fallback]) return {key: fallback, action: actions[fallback]};
  }
  const firstKey = Object.keys(actions)[0];
  return firstKey ? {key: firstKey, action: actions[firstKey]} : null;
}

/**
 * Lightweight Mixamo animation retargeter for the Classic THPT Nguyễn Trãi student rig.
 * Fetches `/assets/mixamo/manifest.json` and loads ONLY `manifest.animations` (never `male.fbx`/`female.fbx`),
 * driving the Classic rig via World-Space Bind-Pose Delta Retargeting.
 */
export function createMixamoMotionSystem(T){
  const loader = new FBXLoader();
  const activeInstances = new Set();

  let manifest = {available: false, animations: {}};
  let initialized = false;
  let initPromise = null;
  let loading = false;
  let lastError = null;
  let template = null;

  const clipPromises = new Map();
  const clipCache = new Map();

  // Precomputed Classic rig calibrated rest world quaternions:
  // Mixamo arms extend along +X (Left) / -X (Right) in T-pose, while Classic arms hang along -Y.
  const qRotZPlus90 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI * 0.5);
  const qRotZMinus90 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -Math.PI * 0.5);
  const qId = new T.Quaternion();
  const CLASSIC_REST = {
    hips: qId,
    spine2: qId,
    head: qId,
    leftarm: qRotZPlus90,
    leftforearm: qRotZPlus90,
    rightarm: qRotZMinus90,
    rightforearm: qRotZMinus90,
    leftupleg: qId,
    leftleg: qId,
    leftfoot: qId,
    rightupleg: qId,
    rightleg: qId,
    rightfoot: qId
  };

  // Scratch math objects (reused every frame for zero GC pressure)
  const scratchCurQ = new T.Quaternion();
  const scratchParentInv = new T.Quaternion();
  const scratchLocalQ = new T.Quaternion();
  const worldQ = {};
  for(const key of REQUIRED_BONE_KEYS){
    worldQ[key] = new T.Quaternion();
  }

  function loadFbx(url){
    return new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
  }

  function resolveUrl(entry){
    if(!entry) return null;
    if(typeof entry === 'string') return entry;
    return entry.url || entry.path || null;
  }

  function loadClip(name){
    if(!manifest.animations?.[name]) return Promise.resolve(null);
    if(clipCache.has(name)) return Promise.resolve(clipCache.get(name));
    if(clipPromises.has(name)) return clipPromises.get(name);

    const url = resolveUrl(manifest.animations[name]);
    if(!url) return Promise.resolve(null);

    const promise = loadFbx(url)
      .then(fbx => {
        if(!template && (name === 'idle' || name === 'walk')){
          template = extractBoneTemplate(T, fbx);
        } else {
          // Dispose any unused mesh resources on animation-only FBX loads
          fbx.traverse(obj => {
            if(!obj.isMesh) return;
            obj.geometry?.dispose?.();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for(const mat of mats) mat?.dispose?.();
          });
        }

        const rawClips = Array.isArray(fbx.animations) ? fbx.animations : [];
        if(rawClips.length === 0) return null;
        let best = rawClips[0];
        for(const c of rawClips){
          if((c.tracks?.length || 0) > (best.tracks?.length || 0)) best = c;
        }
        const clip = best.clone();
        clip.name = name;
        stripHorizontalRootMotion(clip);
        clipCache.set(name, clip);

        // Bind newly loaded clip to any active instances already running
        for(const inst of activeInstances){
          if(!inst.disposed) syncInstanceActions(inst);
        }
        return clip;
      })
      .catch(err => {
        lastError = err?.message || String(err);
        clipPromises.delete(name);
        return null;
      });

    clipPromises.set(name, promise);
    return promise;
  }

  function syncInstanceActions(inst){
    if(inst.disposed || !template) return;

    if(!inst.root){
      const {root, bones} = cloneBoneSkeleton(T, template.root);
      inst.root = root;
      inst.bones = bones;
      inst.mixer = new T.AnimationMixer(root);
      inst.actions = {};
    }

    for(const [name, clip] of clipCache){
      if(inst.actions[name]) continue;
      const bound = rebindClipToTemplate(clip, template.nameMap);
      const action = inst.mixer.clipAction(bound);
      if(LOOP_ONCE_CLIPS.has(name)){
        action.setLoop(T.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(T.LoopRepeat, Infinity);
      }
      action.enabled = true;
      action.setEffectiveWeight(0);
      inst.actions[name] = action;
    }

    if(!inst.ready && (inst.actions.idle || inst.actions.walk)){
      inst.ready = true;
      const idleAct = inst.actions.idle || findBestAvailableAction(inst.actions, 'idle')?.action;
      if(idleAct){
        idleAct.reset().setEffectiveWeight(1).play();
      }
      if(inst.actions.walk && inst.actions.walk !== idleAct){
        inst.actions.walk.reset().setEffectiveWeight(0).play();
        inst.actions.walk.paused = true;
      }
      if(inst.actions.run && inst.actions.run !== idleAct){
        inst.actions.run.reset().setEffectiveWeight(0).play();
        inst.actions.run.paused = true;
      }
    }
  }

  async function init(){
    if(initPromise) return initPromise;
    loading = true;
    initPromise = (async () => {
      try{
        const res = await fetch(MANIFEST_URL, {cache: 'no-cache'});
        if(!res.ok){
          manifest = {available: false, animations: {}};
          initialized = true;
          loading = false;
          return {available: false, manifest};
        }
        const data = await res.json();
        const animations = data?.animations && typeof data.animations === 'object' ? data.animations : {};
        const available = Boolean(data?.available && Object.keys(animations).length > 0);
        manifest = {available, animations};

        if(available){
          // Load idle/walk first so the lightweight bone template becomes available ASAP
          await Promise.allSettled([
            animations.idle ? loadClip('idle') : Promise.resolve(null),
            animations.walk ? loadClip('walk') : Promise.resolve(null)
          ]);
          if(!template){
            const firstKey = Object.keys(animations)[0];
            if(firstKey) await loadClip(firstKey);
          }
          // Preload remaining animation clips in background (never male.fbx / female.fbx)
          const remaining = Object.keys(animations).filter(k => k !== 'idle' && k !== 'walk');
          void Promise.allSettled(remaining.map(k => loadClip(k)));
        }

        initialized = true;
        loading = false;
        return {available: isAvailable(), manifest};
      } catch(err){
        lastError = err?.message || String(err);
        manifest = {available: false, animations: {}};
        initialized = true;
        loading = false;
        return {available: false, manifest};
      }
    })();
    return initPromise;
  }

  function isAvailable(){
    return Boolean(manifest.available && Object.keys(manifest.animations || {}).length > 0);
  }

  function createInstance(){
    const inst = {
      ready: false,
      failed: false,
      disposed: false,
      root: null,
      bones: null,
      mixer: null,
      actions: {},
      currentState: 'idle',
      retargetWeight: 0,
      loco: {
        smoothSpeed: 0,
        prevSpeed: 0,
        idleW: 1,
        walkW: 0,
        runW: 0,
        overrideW: 0,
        overrideKey: null,
        overrideAction: null,
        bankZ: 0,
        leanX: 0
      }
    };
    activeInstances.add(inst);

    if(template && (clipCache.has('idle') || clipCache.has('walk'))){
      syncInstanceActions(inst);
    } else {
      void init().then(({available}) => {
        if(inst.disposed) return;
        if(!available){
          inst.failed = true;
          return;
        }
        syncInstanceActions(inst);
      });
    }

    return inst;
  }

  function computeDeltaWorld(key, outQ){
    const bone = this.bones[key];
    if(bone){
      bone.getWorldQuaternion(scratchCurQ);
      outQ.copy(scratchCurQ).multiply(template.restWorldQInv[key]).multiply(CLASSIC_REST[key]);
    } else {
      outQ.copy(CLASSIC_REST[key]);
    }
  }

  function applyJointQuaternion(joint, parentWorldQ, targetWorldQ, weight){
    if(!joint) return;
    scratchParentInv.copy(parentWorldQ).invert();
    scratchLocalQ.copy(scratchParentInv).multiply(targetWorldQ);
    if(weight < 0.999){
      joint.quaternion.slerp(scratchLocalQ, weight);
    } else {
      joint.quaternion.copy(scratchLocalQ);
    }
  }

  function updateAndApply(inst, actor, state = {}){
    if(!inst || inst.disposed || !inst.ready || !inst.mixer || !inst.root || !template) return false;
    if(!actor || !actor.pelvis || !actor.torso || !actor.head) return false;

    const dt = clamp(Number.isFinite(state.dt) ? state.dt : 0.016, 0.001, 0.1);
    const loco = inst.loco;
    const actions = inst.actions;

    // Reset fade-in weight when transitioning from procedural fallback or bike
    if(actor.wasRetargeting === false){
      inst.retargetWeight = 0;
    }
    inst.retargetWeight = Math.min(1, inst.retargetWeight + dt / RETARGET_FADE_IN_DURATION);
    const rw = inst.retargetWeight;

    const overrideDesired = resolveOverrideClip(state);
    const overrideMatch = overrideDesired ? findBestAvailableAction(actions, overrideDesired) : null;

    const grounded = state.grounded !== false;
    const inAir = !grounded || (Math.abs(state.vy ?? 0) > 0.65 && state.grounded !== true);
    const rawSpeed = (overrideDesired || !grounded) ? 0 : Math.max(0, Number(state.speed) || 0);
    loco.smoothSpeed = damp(loco.smoothSpeed, rawSpeed, rawSpeed > loco.smoothSpeed ? 14 : 11, dt);

    const accel = Number.isFinite(state.accel)
      ? clamp(state.accel, -25, 25)
      : clamp((rawSpeed - loco.prevSpeed) / Math.max(dt, 0.008), -25, 25);
    loco.prevSpeed = rawSpeed;
    const turnRate = clamp(Number(state.turnRate) || 0, -6, 6);

    // Non-locomotion overrides (sit / jump / wave / dance / meditate)
    if(overrideMatch){
      const {key, action} = overrideMatch;
      if(action !== loco.overrideAction){
        if(loco.overrideAction) loco.overrideAction.setEffectiveWeight(0);
        action.enabled = true;
        action.paused = false;
        if(LOOP_ONCE_CLIPS.has(key) || key !== loco.overrideKey){
          action.reset();
        }
        action.play();
        loco.overrideAction = action;
        loco.overrideKey = key;
      }
      loco.overrideW = Math.min(1, loco.overrideW + dt / CROSSFADE_DURATION);
    } else {
      loco.overrideW = Math.max(0, loco.overrideW - dt / CROSSFADE_DURATION);
      if(loco.overrideW <= 0.001 && loco.overrideAction){
        loco.overrideAction.setEffectiveWeight(0);
        loco.overrideAction = null;
        loco.overrideKey = null;
      }
    }

    if(loco.overrideAction){
      loco.overrideAction.setEffectiveWeight(loco.overrideW);
    }

    // Continuous Locomotion Blend Tree (idle <-> walk <-> run)
    const locoMix = 1 - loco.overrideW;
    const tWalk = smoothstep(loco.smoothSpeed, 0.15, 2.2);
    const tRun = smoothstep(loco.smoothSpeed, 5.2, 7.2);

    let wRun = tRun;
    let wWalk = tWalk * (1 - tRun);
    let wIdle = 1 - tWalk;

    const idleAct = actions.idle;
    const walkAct = actions.walk || idleAct;
    const runAct = actions.run || walkAct;

    if(!actions.run){
      wWalk += wRun;
      wRun = 0;
    }
    if(!actions.walk){
      wIdle += wWalk;
      wWalk = 0;
    }

    const wSum = (wIdle + wWalk + wRun) || 1;
    wIdle /= wSum;
    wWalk /= wSum;
    wRun /= wSum;

    const walkScale = clamp(loco.smoothSpeed / 2.6, 0.55, 1.45);
    const runScale = clamp(loco.smoothSpeed / 5.8, 0.82, 1.38);

    const walkDur = walkAct?.getClip?.()?.duration || 1;
    const runDur = runAct?.getClip?.()?.duration || 1;

    if(walkAct && walkAct !== idleAct){
      const nextWalkW = wWalk * locoMix;
      if(nextWalkW > 0.002){
        if(loco.walkW <= 0.002){
          walkAct.enabled = true;
          walkAct.paused = false;
          if(runAct && loco.runW > 0.01 && runDur > 0){
            walkAct.time = ((runAct.time % runDur) / runDur) * walkDur;
          }
          walkAct.play();
        }
        walkAct.setEffectiveTimeScale(walkScale);
      } else {
        walkAct.paused = true;
      }
      walkAct.setEffectiveWeight(nextWalkW);
      loco.walkW = nextWalkW;
    }

    if(runAct && runAct !== walkAct && runAct !== idleAct){
      const nextRunW = wRun * locoMix;
      if(nextRunW > 0.002){
        if(loco.runW <= 0.002){
          runAct.enabled = true;
          runAct.paused = false;
          if(walkAct && loco.walkW > 0.01 && walkDur > 0){
            runAct.time = ((walkAct.time % walkDur) / walkDur) * runDur;
          }
          runAct.play();
        }
        runAct.setEffectiveTimeScale(runScale);
      } else {
        runAct.paused = true;
      }
      runAct.setEffectiveWeight(nextRunW);
      loco.runW = nextRunW;
    }

    if(idleAct){
      const nextIdleW = wIdle * locoMix;
      if(nextIdleW > 0.002){
        idleAct.enabled = true;
        idleAct.paused = false;
        if(!idleAct.isRunning()) idleAct.play();
      }
      idleAct.setEffectiveWeight(nextIdleW);
      loco.idleW = nextIdleW;
    }

    inst.currentState = overrideDesired || (wRun > 0.5 ? 'run' : wWalk > 0.3 ? 'walk' : 'idle');

    // Evaluate invisible Mixamo bone skeleton
    inst.mixer.update(dt);
    inst.root.updateMatrixWorld(true);

    // Compute World-Space Bind-Pose Delta target quaternions for every Classic rig bone
    for(const key of REQUIRED_BONE_KEYS){
      computeDeltaWorld.call(inst, key, worldQ[key]);
    }

    // Top-down local quaternion conversion onto Classic rig
    if(rw < 0.999){
      actor.pelvis.quaternion.slerp(worldQ.hips, rw);
    } else {
      actor.pelvis.quaternion.copy(worldQ.hips);
    }

    applyJointQuaternion(actor.torso, worldQ.hips, worldQ.spine2, rw);
    applyJointQuaternion(actor.head, worldQ.spine2, worldQ.head, rw);

    // Upper-body hold mask: leave right arm (arms[0] & elbows[0]) untouched when aiming held item
    const holdRightArm = (state.held === 'ak47' || state.held === 'lighter') && !state.emote && !state.seated;
    if(!holdRightArm){
      applyJointQuaternion(actor.arms?.[0], worldQ.spine2, worldQ.rightarm, rw);
      applyJointQuaternion(actor.elbows?.[0], worldQ.rightarm, worldQ.rightforearm, rw);
    }
    applyJointQuaternion(actor.arms?.[1], worldQ.spine2, worldQ.leftarm, rw);
    applyJointQuaternion(actor.elbows?.[1], worldQ.leftarm, worldQ.leftforearm, rw);

    // Legs & feet
    applyJointQuaternion(actor.hips?.[0], worldQ.hips, worldQ.rightupleg, rw);
    applyJointQuaternion(actor.knees?.[0], worldQ.rightupleg, worldQ.rightleg, rw);
    applyJointQuaternion(actor.feet?.[0], worldQ.rightleg, worldQ.rightfoot, rw);

    applyJointQuaternion(actor.hips?.[1], worldQ.hips, worldQ.leftupleg, rw);
    applyJointQuaternion(actor.knees?.[1], worldQ.leftupleg, worldQ.leftleg, rw);
    applyJointQuaternion(actor.feet?.[1], worldQ.leftleg, worldQ.leftfoot, rw);

    // Vertical hip height delta (or seated anchor) + subtle turn banking / accel lean
    const hipHeight = Number.isFinite(actor.hipHeight) ? actor.hipHeight : 0.69935;
    let targetPelvisY = hipHeight;
    if(state.seated){
      const seatHeight = Number.isFinite(state.seatHeight) ? state.seatHeight : 0.50;
      targetPelvisY = seatHeight + SEAT_HIP_PADDING;
    } else if(inst.bones.hips){
      const curHipsY = inst.bones.hips.position.y;
      const hipsScale = template.restHipsY > 1 ? (hipHeight / template.restHipsY) : 0.007;
      const rawDy = (curHipsY - template.restHipsY) * hipsScale;
      const clampedDy = inAir ? clamp(rawDy, -0.14, 0.20) : clamp(rawDy, -0.45, 0.16);
      targetPelvisY = hipHeight + clampedDy;
    }

    const movingBlend = clamp(loco.smoothSpeed / 4.2, 0, 1);
    const allowLean = !overrideDesired && grounded;
    const targetBankZ = allowLean ? clamp(-turnRate * 0.045 * movingBlend, -0.14, 0.14) : 0;
    const targetLeanX = allowLean ? clamp(accel * 0.006 + smoothstep(loco.smoothSpeed, 4.8, 7.6) * 0.035, -0.10, 0.10) : 0;
    loco.bankZ = damp(loco.bankZ, targetBankZ, 10, dt);
    loco.leanX = damp(loco.leanX, targetLeanX, 10, dt);

    if(rw < 0.999){
      actor.pelvis.position.x = lerp(actor.pelvis.position.x, 0, rw);
      actor.pelvis.position.y = lerp(actor.pelvis.position.y, targetPelvisY, rw);
      if(actor.rig){
        actor.rig.position.y = lerp(actor.rig.position.y, 0, rw);
        actor.rig.rotation.z = lerp(actor.rig.rotation.z, loco.bankZ, rw);
        actor.rig.rotation.x = lerp(actor.rig.rotation.x, loco.leanX, rw);
        actor.rig.scale.set(
          lerp(actor.rig.scale.x, 1, rw),
          lerp(actor.rig.scale.y, 1, rw),
          lerp(actor.rig.scale.z, 1, rw)
        );
      }
    } else {
      actor.pelvis.position.x = 0;
      actor.pelvis.position.y = targetPelvisY;
      if(actor.rig){
        actor.rig.position.y = 0;
        actor.rig.rotation.z = loco.bankZ;
        actor.rig.rotation.x = loco.leanX;
        actor.rig.scale.set(1, 1, 1);
      }
    }

    return true;
  }

  function disposeInstance(inst){
    if(!inst || inst.disposed) return;
    activeInstances.delete(inst);
    inst.disposed = true;
    if(inst.mixer){
      inst.mixer.stopAllAction();
      if(inst.root) inst.mixer.uncacheRoot(inst.root);
    }
    inst.actions = {};
    inst.bones = null;
    inst.root = null;
    inst.mixer = null;
    if(inst.loco){
      inst.loco.overrideAction = null;
      inst.loco.overrideKey = null;
    }
    inst.ready = false;
  }

  function getStatus(){
    return {
      initialized,
      available: isAvailable(),
      loading,
      templateReady: Boolean(template),
      animations: Object.keys(manifest.animations || {}),
      loadedAnimations: [...clipCache.keys()],
      activeInstances: activeInstances.size,
      error: lastError
    };
  }

  return {init, isAvailable, createInstance, updateAndApply, disposeInstance, getStatus};
}
