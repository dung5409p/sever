// =============================================================================
// ĐỘNG TÁC HỌC SINH: đi, chạy, nhảy, ngồi, vẫy, múa, thiền
//   clips.bin nén sẵn từ các file Mixamo (tools/art/student/clips.mjs): 18 khớp, 30 khung mỗi giây.
//   Mỗi nhân vật có một bộ khớp giả chạy các đoạn đó; góc lệch so với tư thế gốc được chép sang khung học sinh.
// =============================================================================
import {grab} from '/asset-url.js';

const CLIPS = '/assets/mixamo/clips.bin';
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

// clips.bin -> tư thế gốc và các đoạn động tác. Số liệu lưu chênh lệch giữa hai khung liền nhau nên cộng dồn lại
function readClips(T, buffer){
  const head = new DataView(buffer), size = head.getUint32(4, true);
  if(head.getUint32(0, true) !== 0x3143544E) throw new Error('clips.bin sai định dạng');
  const {bones, clips} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size))), raw = new Int16Array(buffer, 8 + size);
  const made = new Map(), q = new T.Quaternion();
  for(const [name, {frames, duration, at, hip:[low, high]}] of Object.entries(clips)){
    const times = Float32Array.from({length:frames}, (_, f) => Math.min(duration, f / (frames - 1) * duration)), tracks = [];
    let read = at;
    const plane = (out, start, step, scale, shift = 0) => { for(let f = 0, v = 0; f < frames; f++){ v = (v + raw[read++]) << 16 >> 16; out[start + f * step] = v / 32767 * scale + shift; } };
    for(const [bone] of bones){
      const values = new Float32Array(frames * 4);
      for(let k = 0; k < 4; k++) plane(values, k, 4, 1);
      for(let i = 0; i < values.length; i += 4) q.fromArray(values, i).normalize().toArray(values, i);
      tracks.push(new T.QuaternionKeyframeTrack(bone + '.quaternion', times, values));
    }
    const rise = new Float32Array(frames * 3);
    plane(rise, 1, 3, high - low, low);
    tracks.push(new T.VectorKeyframeTrack('hips.position', times, rise));
    made.set(name, new T.AnimationClip(name, duration, tracks));
  }
  return {bones, clips:made};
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

export function createMixamoMotionSystem(T){
  const activeInstances = new Set();

  let initialized = false;
  let initPromise = null;
  let lastError = null;
  let template = null;                 // {bones, parents, drive, restHipsY}
  let clipCache = new Map();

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
  const scratchParentInv = new T.Quaternion();
  const scratchLocalQ = new T.Quaternion();
  const worldQ = {};
  for(const key of REQUIRED_BONE_KEYS){
    worldQ[key] = new T.Quaternion();
  }
  const spin = [];

  // Khớp giả không co giãn nên hướng của mỗi khớp chỉ là tích quaternion từ hông trở ra
  function turnJoints(joints){
    const {parents} = template;
    for(let i = 0; i < joints.length; i++){
      if(parents[i] < 0) spin[i].copy(joints[i].quaternion);
      else spin[i].multiplyQuaternions(spin[parents[i]], joints[i].quaternion);
    }
  }

  function setTemplate(bones){
    template = {bones, parents:bones.map(b => b[1]), restHipsY:Math.abs(bones[0][2][1]), drive:[]};
    for(const _ of bones) spin.push(new T.Quaternion());
    turnJoints(bones.map(b => ({quaternion:new T.Quaternion().fromArray(b[3])})));
    // Góc bù cố định của từng khớp: đảo tư thế gốc Mixamo rồi về tư thế gốc của khung học sinh
    for(const key of REQUIRED_BONE_KEYS){
      const i = bones.findIndex(b => b[0] === key);
      template.drive.push([worldQ[key], i, spin[i].clone().invert().multiply(CLASSIC_REST[key])]);
    }
  }

  function syncInstanceActions(inst){
    if(inst.disposed || !template) return;

    if(!inst.root){
      inst.root = new T.Group();
      inst.joints = template.bones.map(([name, up, position, quaternion]) => {
        const bone = new T.Object3D();
        bone.name = name; bone.position.fromArray(position); bone.quaternion.fromArray(quaternion);
        return bone;
      });
      inst.joints.forEach((bone, i) => (template.parents[i] < 0 ? inst.root : inst.joints[template.parents[i]]).add(bone));
      inst.mixer = new T.AnimationMixer(inst.root);
      inst.actions = {};
    }

    for(const [name, clip] of clipCache){
      if(inst.actions[name]) continue;
      const action = inst.mixer.clipAction(clip);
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

  function init(){
    return initPromise ??= grab(CLIPS).then(res => res.arrayBuffer()).then(buffer => {
      const made = readClips(T, buffer);
      clipCache = made.clips;
      setTemplate(made.bones);
    }).catch(error => {
      lastError = error?.message || String(error);
      console.warn('Thiếu động tác, dùng dáng đi tính sẵn', error);
    }).then(() => { initialized = true; return {available:isAvailable()}; });
  }

  function isAvailable(){
    return Boolean(template);
  }

  function createInstance(){
    const inst = {
      ready: false,
      failed: false,
      disposed: false,
      root: null,
      joints: null,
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

    if(template){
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

    // Advance the hidden joints
    inst.mixer.update(dt);

    // World-space bind-pose delta for every Classic rig bone
    turnJoints(inst.joints);
    for(const [out, i, rest] of template.drive) out.multiplyQuaternions(spin[i], rest);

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
    } else {
      const curHipsY = inst.joints[0].position.y;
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
    inst.joints = null;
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
      loading: Boolean(initPromise) && !initialized,
      loadedAnimations: [...clipCache.keys()],
      activeInstances: activeInstances.size,
      error: lastError
    };
  }

  return {init, isAvailable, createInstance, updateAndApply, disposeInstance, getStatus};
}
