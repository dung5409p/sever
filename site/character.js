import {createAdminBadge} from '/social-tools.js';
import {cohortCode} from '/school.js';
import {seatProfile} from '/campus.js';
import {avatarDefaults, normalizeAvatar, skinTones, hairTones} from '/student.js';
import {createSpecialItemsFactory} from '/special-items.js';
import {studentKit} from '/student-model.js';
import {faceTexture} from '/student-face.js';
import {bodyPoser, TOSS_TIME} from '/body-pose.js';

let specialItemsFactory = null;
function getSpecialFactory(T, provided = null){
  if(provided?.preview) return provided;   // khung xem trước: không dựng xe đạp
  if(provided){
    specialItemsFactory = provided;
    return provided;
  }
  if(!specialItemsFactory) specialItemsFactory = createSpecialItemsFactory(T);
  return specialItemsFactory;
}
function stripBoneNamespace(name){
  return String(name || '')
    .replace(/^.*:/, '')
    .replace(/^mixamorig\d*_?/i, '')
    .toLowerCase();
}

function clamp(v, lo, hi){
  return Math.max(lo, Math.min(hi, v));
}

function damp(cur, target, lambda, dt){
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}

function lerp(a, b, t){
  return a + (b - a) * t;
}

function smoothstep(x, e0, e1){
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Đổi giới tính hay đổi kiểu nhân vật thì phải dựng lại; còn lại chỉ thay đồ
export function sameBuild(actor, avatar){
  const a = normalizeAvatar(avatar);
  return a.gender === actor.outfit?.gender && a.body === actor.outfit?.body;
}

export function getAvatarKey(avatar){
  const a = normalizeAvatar(avatar);
  return `${a.body}|${a.body === 'real' ? a.face : ''}|${a.gender}|${a.uniform}|${a.hair}|${a.skin}|${a.hairColor}|${a.topColor}|${a.bottomColor}|${a.accessory}`;
}

// Body joints from the supplied FBX bind pose, in centimeters, averaged left/right.
// Facial and finger controls are omitted from the game rig.
const bindPose={
  pelvis:[0,98.5,-2.08],head:[0,168.8,-5.19],clavicle:[4.2,150.26,-5.02],
  shoulder:[15.86,146.9,-10.9],elbow:[35.18,128.39,-15.47],hand:[55.70,111.18,-1.24],
  thigh:[9.22,98.88,-2.09],knee:[13.88,49.30,-3.51],ankle:[17.49,8.24,-10.63]
};
const rigScale=.0071;
const length=(a,b)=>Math.hypot(...bindPose[a].map((value,i)=>value-bindPose[b][i]))*rigScale;
const hipHeight=bindPose.pelvis[1]*rigScale;
const thighLength=length('thigh','knee'),shinLength=length('knee','ankle');
const upperArmLength=length('shoulder','elbow'),forearmLength=length('elbow','hand');
const hipPadding=.076;
// Mốc ghế tính từ gốc của thân: thân nhích `forward` ra trước nên mép bàn gần lại chừng đó
const SEAT_SPOTS=Object.fromEntries(Object.entries(seatProfile).map(([kind,s])=>[kind,{height:s.height,table:s.table?[s.table[0]-s.forward,s.table[1]]:null}]));

function applyClassicAppearance(actor, avatar){
  const T = actor._T, kit = actor.kit, a = normalizeAvatar(avatar);
  actor.outfit = a;
  actor.avatarKey = actor.look = getAvatarKey(a);

  const {g} = actor.build, female = a.gender === 'female', skin = skinTones[a.skin] ?? '#ffd9c3', hair = hairTones[a.hairColor] ?? '#3b2f2f', look = {skin, hair, female};
  if(!g){
    actor.faceOpenT = faceTexture(T, look);
    actor.faceBlinkT = faceTexture(T, {...look, mood:'blink'});
    actor.faceHappyT = null;
    actor.faceLook = look;
  }
  kit.dressSkin(actor.meshes.skin, {female, face:a.face, fit:a.uniform, skin, hair, style:a.hair, g});
  if(!g && actor.isBlinking) actor.faceMat.map = actor.faceBlinkT;
  kit.dressHair(actor.meshes.hair, {female, style:a.hair, color:hair, cap:a.accessory === 'cap', g});
  kit.dress(actor.meshes.cloth, a);

  kit.dressExtra(actor.meshes.extra, a.accessory, {female, uniform:a.uniform, hair:a.hair, g});
  actor.lens.visible = a.accessory === 'glasses';
}

// Tách một khớp thành phần xoắn quanh trục chi (y) và phần gập, giữ lại mỗi phần bao nhiêu
let twistQ = null, bendQ = null;
function loosen(q, twist, bend){
  twistQ ??= q.clone(); bendQ ??= q.clone();
  const l = Math.hypot(q.y, q.w) || 1;
  twistQ.set(0, q.y / l, 0, q.w / l);
  bendQ.copy(q).multiply(q.copy(twistQ).invert());
  q.identity().slerp(bendQ, bend);
  bendQ.identity().slerp(twistQ, twist);
  q.multiply(bendQ);
}
const TUCK = [Math.sin(.065), -Math.sin(.065)];
export function restArms(actor, ease){
  for(let i = 0; i < 2; i++){
    const arm = actor.arms[i].quaternion;
    arm.premultiply((bendQ ??= arm.clone()).set(0, 0, TUCK[i], Math.cos(.065)));
    loosen(arm, 1 - .5 * ease, 1);
    loosen(actor.elbows[i].quaternion, 1 - .65 * ease, 1 - .45 * ease);
  }
}

// Ngón tay, vạt áo và nét mặt: chạy sau khi các khớp chính đã vào chỗ
export function settleDetails(actor, dt, {right = 0, left = 0, mood = 'open'} = {}){
  const {kit, joints, grip} = actor;
  grip[0] = damp(grip[0], right, 14, dt); grip[1] = damp(grip[1], left, 14, dt);
  kit.grip(joints, 'r', grip[0], actor.build?.g); kit.grip(joints, 'l', grip[1], actor.build?.g); kit.flaps(joints);
  if(actor.build?.g){
    // Người thật: mí mắt và khoé miệng chuyển động liền mạch
    const u = actor.faceMat.userData.skin;
    u.uBlink.value = damp(u.uBlink.value, mood === 'blink' || actor.isBlinking ? 1 : 0, 34, dt);
    u.uSmile.value = damp(u.uSmile.value, mood === 'happy' ? 1 : mood === 'gentle' ? .5 : .18, 7, dt);
    return;
  }
  const face = mood === 'happy' ? (actor.faceHappyT ??= faceTexture(actor._T, {...actor.faceLook, mood}))
    : mood === 'blink' || actor.isBlinking ? actor.faceBlinkT : actor.faceOpenT;
  if(actor.faceMat.map !== face) actor.faceMat.map = face;
}

export function updateCharacterAppearance(actor, avatar, mixamoSystem = null){
  if(!actor) return;
  applyClassicAppearance(actor, avatar);
  if(actor.mixamo && mixamoSystem?.updateAvatarStyle){
    mixamoSystem.updateAvatarStyle(actor.mixamo, actor.outfit);
  }
}

export function createCharacter(T, player, root, scene, mixamoSystem = null, specialFactory = null, giConfig = null, mixamoMotion = null){
  if(specialFactory && !specialFactory.preview) specialItemsFactory = specialFactory;
  const outfit = normalizeAvatar(player.avatar ?? avatarDefaults);
  const female = outfit.gender === 'female', kit = studentKit(T), build = kit.build(outfit);

  const body = new T.Group();
  scene.add(body);
  const rig = new T.Group();
  const bikeTilt = new T.Group();
  const frame = new T.Group();            // người thật dùng cùng khung xương, phóng lên cho đúng chiều cao
  frame.scale.setScalar(build.scale);
  body.add(bikeTilt);
  bikeTilt.add(frame);
  frame.add(rig);

  function joint(name, parent, x = 0, y = 0, z = 0){
    const bone = new T.Bone();
    bone.name = name; bone.position.set(x, y, z); parent.add(bone);
    return bone;
  }

  const pelvis = joint('pelvis', rig, 0, hipHeight);
  const torso = joint('spine_01', pelvis);
  const head = joint('head', torso, ...build.head);
  head.scale.setScalar(build.headScale);

  // Cây khớp; da, tóc, quần áo, phụ kiện là bốn lưới bọc xương dựng bằng Blender (student-model.js)
  const arms = [], elbows = [], hips = [], knees = [], feet = [], joints = {root:rig, pelvis, torso, head};
  let rightWrist = null;
  for(const side of [-1, 1]){
    const suffix = side < 0 ? '_r' : '_l';
    const shoulderX = build.shoulder;
    const shoulderY = (bindPose.shoulder[1] - bindPose.pelvis[1]) * rigScale;
    const clavicleX = bindPose.clavicle[0] * rigScale;
    const clavicle = joint('clavicle' + suffix, torso, side * clavicleX, shoulderY + .02);
    const shoulder = joint('upperarm' + suffix, clavicle, side * (shoulderX - clavicleX), -.02);
    const elbow = joint('lowerarm' + suffix, shoulder, 0, -upperArmLength);
    const wrist = joint('hand' + suffix, elbow, 0, -forearmLength);
    if(side < 0) rightWrist = wrist;
    arms.push(shoulder); elbows.push(elbow);

    const hip = joint('thigh' + suffix, pelvis, side * bindPose.thigh[0] * rigScale);
    const knee = joint('calf' + suffix, hip, 0, -thighLength);
    const foot = joint('foot' + suffix, knee, 0, -shinLength);
    hips.push(hip); knees.push(knee); feet.push(foot);
    Object.assign(joints, {['arm' + suffix]:shoulder, ['fore' + suffix]:elbow, ['hand' + suffix]:wrist, ['thigh' + suffix]:hip, ['calf' + suffix]:knee, ['foot' + suffix]:foot});
  }
  kit.addBones(joints, build.g);
  const skeleton = kit.skeletonOf(joints, build.g), hairDynamic = joints.hair, faceMat = kit.skinMaterial(build.g);
  const meshes = {cloth:kit.skinned(kit.clothMaterial(), skeleton, rig), skin:kit.skinned(faceMat, skeleton, rig), hair:kit.skinned(kit.hairMaterial(build.g), skeleton, rig), extra:kit.skinned(kit.clothMaterial(), skeleton, rig)}, lens = kit.lenses(head, build.g);

  // --- 5. XE ĐẠP HỌC SINH (khung, nan hoa, giỏ mây dựng ở item-models.js) ---
  const bicycle = getSpecialFactory(T, specialFactory).createBicycle(female);
  const bikeGroup = bicycle.group;
  bikeGroup.visible = false;
  bikeTilt.add(bikeGroup);

  // Overhead Nameplate + Liên Quân / Roblox HP bar
  const label = document.createElement('div');
  label.className = 'nameplate';
  const labelText = document.createElement('span');
  const adminBadge = createAdminBadge(); adminBadge.hidden = true;

  const hpWrap = document.createElement('div');
  hpWrap.className = 'hp-overhead is-full';
  const hpTrail = document.createElement('div');
  hpTrail.className = 'hp-overhead-trail';
  const hpFill = document.createElement('div');
  hpFill.className = 'hp-overhead-fill';
  const hpTicks = document.createElement('div');
  hpTicks.className = 'hp-overhead-ticks';
  hpTicks.append(
    document.createElement('i'),
    document.createElement('i'),
    document.createElement('i'),
    document.createElement('i')
  );
  hpWrap.append(hpTrail, hpFill, hpTicks);
  label.append(labelText, adminBadge, hpWrap);
  root.append(label);

  const startY = player.y ?? 0;
  body.position.set(player.x, startY, player.z);

  const classicHandMount = new T.Group();
  classicHandMount.name = 'classic-right-hand-mount';
  // Giá đồ cầm tay nằm trong nắm tay; khung người thật đã phóng nên giá thu lại cho món đồ đúng cỡ thật
  classicHandMount.position.set(build.fist[0] - .020 / build.scale, build.fist[1] + .023 / build.scale, .012 / build.scale);
  classicHandMount.scale.setScalar(1 / build.scale);
  rightWrist.add(classicHandMount);

  const mixamoHandMount = new T.Group();
  mixamoHandMount.name = 'mixamo-right-hand-mount';
  mixamoHandMount.visible = false;
  bikeTilt.add(mixamoHandMount);

  let mixamo = null;
  if(mixamoSystem){
    mixamo = mixamoSystem.createInstance(outfit);
    mixamo.group.visible = false;
    bikeTilt.add(mixamo.group);
  }
  const mixamoMotionInst = mixamoMotion ? mixamoMotion.createInstance() : null;

  const initHp = Number.isFinite(player.hp) ? player.hp : 100;
  const initMaxHp = Number.isFinite(player.maxHp) ? player.maxHp : 100;
  const avatarKey = getAvatarKey(outfit);

  const actor = {
    _T: T,
    rootEl: root,
    body, bikeTilt, rig, pelvis, torso, head, hairDynamic, hips, knees, feet, arms, elbows,
    hipHeight, wasRetargeting: false,
    kit, build, frame, joints, meshes, grip: [0, 0],
    dispose(){ skeleton.dispose(); for(const k in meshes) meshes[k].material.dispose(); },
    lens,
    classicHandMount, mixamoHandMount, mixamoRightHand: null,
    handSync: {
      inv: new T.Matrix4(),
      rel: new T.Matrix4(),
      scale: new T.Vector3(),
      armLiftQ: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -0.18),
      foreLiftQ: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -0.95)
    },
    props: { ak47: null, lighter: null },
    vehicles: { lambo: null, tank: null },
    lamboColor: null,
    akRecoil: 0,
    riding: false, aimW: 0, waveW: 0, sitW: 0, tossClock: TOSS_TIME, faceTo: null, seatClock: Math.random() * 60, fixedGrip: false,
    tankRecoil: 0,
    faceMat, faceOpenT: null, faceBlinkT: null, faceHappyT: null, blinkTimer: 2.5 + Math.random() * 2.5, isBlinking: false,
    bike:{...bicycle, tilt:bikeTilt, pitch:0},
    mixamo, mixamoMotion: mixamoMotionInst, outfit, avatarKey,
    gait: {
      smoothSpeed: 0,
      prevSpeed: 0,
      moveBlend: 0,
      runBlend: 0,
      bankZ: 0,
      leanX: 0,
      turnRate: 0
    },
    hpState: {
      hp: initHp,
      maxHp: initMaxHp,
      trailHp: initHp,
      holdTimer: 0,
      fullTimer: initHp >= initMaxHp ? 2.0 : 0,
      el: hpWrap,
      fillEl: hpFill,
      trailEl: hpTrail,
      lastFillW: '',
      lastTrailW: '',
      lastColor: ''
    },
    phase:0, yaw:0, prevY:startY, landSquash:0,
    label, labelText, adminBadge, lastTransform: '', look: avatarKey
  };

  const resolvedGI = giConfig?.giVolume ? giConfig : scene?.userData?.campusGIConfig;
  if(resolvedGI?.giVolume?.applyToMaterial){
    const giSeen = new Set();
    const applyGiTree = obj => {
      obj?.traverse?.(child => {
        if(!child.isMesh) return;
        const list = Array.isArray(child.material) ? child.material : [child.material];
        for(const matItem of list){
          if(!matItem || giSeen.has(matItem)) continue;
          giSeen.add(matItem);
          resolvedGI.giVolume.applyToMaterial(matItem, {
            nightUniform: resolvedGI.nightUniform,
            strengthUniform: resolvedGI.strengthUniform,
            isCharacter: true
          });
        }
      });
    };
    applyGiTree(rig);
    applyGiTree(bikeGroup);
  }

  applyClassicAppearance(actor, outfit);
  return actor;
}

function updateOverheadHp(actor, p, dt){
  const hs = actor.hpState;
  if(!hs) return;
  const maxHp = Math.max(1, Number.isFinite(p.maxHp) ? p.maxHp : hs.maxHp || 100);
  const hp = clamp(Number.isFinite(p.hp) ? p.hp : hs.hp, 0, maxHp);

  if(hp < hs.hp){
    hs.holdTimer = 0.22;
    hs.fullTimer = 0;
  } else if(hp > hs.hp){
    if(hs.trailHp < hp) hs.trailHp = hp;
    if(hp < maxHp) hs.fullTimer = 0;
  }
  hs.hp = hp;
  hs.maxHp = maxHp;

  if(hs.trailHp > hp){
    if(hs.holdTimer > 0){
      hs.holdTimer = Math.max(0, hs.holdTimer - dt);
    } else {
      hs.trailHp = Math.max(hp, hs.trailHp - 46 * dt);
    }
  } else {
    hs.trailHp = hp;
  }

  const isFull = hp >= maxHp && hs.trailHp >= maxHp - 0.2;
  if(isFull){
    hs.fullTimer += dt;
    hs.el.classList.toggle('is-full', hs.fullTimer >= 1.2);
  } else {
    hs.fullTimer = 0;
    hs.el.classList.remove('is-full');
  }

  const pct = (hp / maxHp) * 100;
  const trailPct = (hs.trailHp / maxHp) * 100;
  const fillW = pct.toFixed(1) + '%';
  const trailW = trailPct.toFixed(1) + '%';
  const color = pct > 55 ? '#2ecc71' : pct > 25 ? '#f1c40f' : '#e74c3c';

  if(fillW !== hs.lastFillW){
    hs.fillEl.style.width = fillW;
    hs.lastFillW = fillW;
  }
  if(trailW !== hs.lastTrailW){
    hs.trailEl.style.width = trailW;
    hs.lastTrailW = trailW;
  }
  if(color !== hs.lastColor){
    hs.fillEl.style.backgroundColor = color;
    hs.lastColor = color;
  }
}

function resetClassicRigQuaternions(actor){
  actor.rig.rotation.set(0, 0, 0);
  actor.rig.position.set(0, 0, 0);
  actor.joints.hand_r.quaternion.identity();
  actor.joints.hand_l.quaternion.identity();
  actor.riding = false;
  actor.rig.scale.set(1, 1, 1);
  actor.pelvis.position.set(0, hipHeight, 0);
  actor.pelvis.quaternion.identity();
  actor.torso.quaternion.identity();
  actor.head.quaternion.identity();
  for(let i = 0; i < 2; i++){
    actor.arms[i].quaternion.identity();
    actor.elbows[i].quaternion.identity();
    actor.hips[i].quaternion.identity();
    actor.knees[i].quaternion.identity();
    actor.feet[i].quaternion.identity();
  }
  actor.wasRetargeting = false;
}

// Cập nhật dáng đi, chạy, nhảy, tiếp đất, ngồi, đạp xe, xe đặc biệt, vật phẩm cầm tay & chớp mắt
export function updateCharacter(actor, p, {isMe, first, dt, t, camera, projected, findSeat, getSurfaceY, sport = null, posePlayer = null, nightAmt = 0, isNight = nightAmt > 0.25, avatarStyle = 'classic', mixamoSystem = null, mixamoMotion = null, specialFactory = null, T = null, turnRate: extTurnRate, accel: extAccel, viewWidth = 0, viewHeight = 0}){
  const {body, rig, pelvis, torso, head, hairDynamic, hips, knees, feet, arms, elbows, joints, bike, label} = actor;
  const Three = T || actor._T;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
  if(actor.akRecoil > 0) actor.akRecoil = Math.max(0, actor.akRecoil - safeDt * 7.5);
  if(actor.tankRecoil > 0) actor.tankRecoil = Math.max(0, actor.tankRecoil - safeDt * 2.4);

  // Sync live avatar outfit/colors/accessories if changed with same gender
  if(p.avatar){
    const nextKey = getAvatarKey(p.avatar);
    if(nextKey !== actor.avatarKey && sameBuild(actor, p.avatar)){
      updateCharacterAppearance(actor, p.avatar, mixamoSystem);
    }
  }

  const vehicle = p.vehicle ?? (p.bike ? 'bike' : null);
  const onBike = vehicle === 'bike' && !p.seated;
  const onLambo = vehicle === 'lambo' && !p.seated;
  const onTank = vehicle === 'tank' && !p.seated;
  const inClosedVehicle = onLambo || onTank;

  const useMixamo = avatarStyle === 'mixamo' && Boolean(actor.mixamo?.ready && mixamoSystem);
  rig.visible = !useMixamo && !inClosedVehicle;
  if(actor.mixamo) actor.mixamo.group.visible = useMixamo && !inClosedVehicle;

  // Chớp mắt tự nhiên mỗi 3–5 giây (chỉ khi hiển thị nhân vật thủ công)
  if(!useMixamo && !inClosedVehicle){
    actor.blinkTimer -= safeDt;
    if(actor.blinkTimer <= 0){
      actor.isBlinking = !actor.isBlinking;
      actor.blinkTimer = actor.isBlinking ? 0.13 : (2.8 + Math.random() * 2.4);
    }
  }

  const targetY = p.y !== undefined ? p.y : getSurfaceY(p.x, p.z, body.position.y);
  const activeSeat = p.seated ? findSeat(p.x, p.z, targetY) : null;
  const seating = activeSeat ? seatProfile[activeSeat.kind] : null;
  const offsetX = seating ? Math.sin(activeSeat.yaw) * seating.forward : 0;
  const offsetZ = seating ? Math.cos(activeSeat.yaw) * seating.forward : 0;
  const dx = p.x + offsetX - body.position.x, dz = p.z + offsetZ - body.position.z;
  const dist2D = Math.hypot(dx, dz);
  const snap = isMe || seating || dist2D > 5 || Math.abs(targetY - body.position.y) > 2.6;
  const speedBlend = snap ? 1 : 1 - Math.exp(-safeDt * 27);

  body.position.x += dx * speedBlend;
  body.position.z += dz * speedBlend;
  body.position.y += (targetY - body.position.y) * speedBlend;

  const groundY = getSurfaceY(body.position.x, body.position.z, body.position.y);
  const airHeight = Math.max(0, body.position.y - groundY);
  const inAir = !p.seated && (airHeight > 0.08 || (isMe && Math.abs(p.vy ?? 0) > 0.5));
  const vy = isMe ? (p.vy ?? 0) : ((body.position.y - actor.prevY) / Math.max(safeDt, 0.001));

  if(actor.wasInAir && !inAir) actor.landSquash = 1.0;
  actor.wasInAir = inAir;
  actor.prevY = body.position.y;
  if(actor.landSquash > 0) actor.landSquash = Math.max(0, actor.landSquash - safeDt * 6.5);

  const velocity = isMe && p.speed !== undefined ? p.speed : (snap ? 0 : dist2D * speedBlend / Math.max(safeDt, 0.001));
  const moving = velocity > 0.18 && !p.seated;

  const prevYaw = actor.yaw;
  let lamboSteer = 0;
  if(p.seated){
    actor.yaw = activeSeat?.yaw ?? 0;
  } else if(actor.faceTo !== null && !moving){
    // Ném đồ thì quay hẳn về phía ném
    const diff = Math.atan2(Math.sin(actor.faceTo - actor.yaw), Math.cos(actor.faceTo - actor.yaw));
    actor.yaw += diff * Math.min(1, safeDt * 24);
  } else if(moving){
    const desired = isMe && p.facing !== undefined ? p.facing : Math.atan2(dx, dz);
    let diff = desired - actor.yaw;
    while(diff >  Math.PI) diff -= Math.PI * 2;
    while(diff < -Math.PI) diff += Math.PI * 2;
    lamboSteer = clamp(diff * 1.6, -0.45, 0.45);
    const turnGain = onLambo ? 11 : onTank ? 8.5 : 14;
    actor.yaw += diff * Math.min(1, safeDt * turnGain);
  } else if(sport?.yaw !== undefined){
    // Đứng chơi bóng thì quay mặt về phía rổ, lưới hoặc hướng sút
    const diff = Math.atan2(Math.sin(sport.yaw - actor.yaw), Math.cos(sport.yaw - actor.yaw));
    actor.yaw += diff * Math.min(1, safeDt * 13);
  }
  body.rotation.y = actor.yaw;

  let yawDelta = actor.yaw - prevYaw;
  while(yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while(yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  const computedTurnRate = Number.isFinite(extTurnRate) ? extTurnRate : (yawDelta / safeDt);
  const computedAccel = Number.isFinite(extAccel) ? extAccel : ((velocity - actor.gait.prevSpeed) / safeDt);
  actor.gait.prevSpeed = velocity;
  actor.gait.turnRate = damp(actor.gait.turnRate, clamp(computedTurnRate, -6, 6), 12, safeDt);

  bike.group.visible = onBike;
  bike.pitch += (onBike ? clamp(p.wheelie ?? 0, 0, 1) * .47 - bike.pitch : -bike.pitch) * Math.min(1, safeDt * 14);
  const tilt = bike.pitch;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  bike.tilt.rotation.x = -tilt;
  bike.tilt.position.set(0, .30 * (1 - cos) + .54 * sin, .30 * sin - .54 * (1 - cos));
  if(onBike && moving){
    bike.wheels[0].rotation.x += velocity * safeDt * 2.6;
    bike.wheels[1].rotation.x += velocity * safeDt * 2.6;
    bike.crank.rotation.x += velocity * safeDt * 1.1;
  }
  const beamOn = onBike && nightAmt > 0.18;
  bike.headLensMat.emissiveIntensity = beamOn ? 2.8 * nightAmt : 0.08;
  bike.tailLightMat.emissiveIntensity = beamOn ? 1.8 * nightAmt : 0.0;
  bike.headBeam.visible = beamOn;
  if(beamOn) bike.beamMat.opacity = Math.min(0.11, nightAmt * 0.11);

  if(onLambo){
    const color = p.lamboColor || 'yellow';
    if(!actor.vehicles.lambo){
      actor.vehicles.lambo = getSpecialFactory(Three, specialFactory).createLamborghini(color);
      actor.lamboColor = color;
      body.add(actor.vehicles.lambo.group);
    } else if(actor.lamboColor !== color){
      actor.vehicles.lambo.setColor(color);
      actor.lamboColor = color;
    }
    actor.vehicles.lambo.group.visible = true;
    actor.vehicles.lambo.setNitro?.(Boolean(p.nitro));
    actor.vehicles.lambo.setHeadlights?.(p.headlights !== undefined ? p.headlights : null);
    actor.vehicles.lambo.update({
      speed: moving ? velocity : 0,
      steer: lamboSteer,
      dt: safeDt, t, isNight
    });
  } else if(actor.vehicles.lambo){
    actor.vehicles.lambo.setNitro?.(false);
    actor.vehicles.lambo.group.visible = false;
  }

  if(onTank){
    if(!actor.vehicles.tank){
      actor.vehicles.tank = getSpecialFactory(Three, specialFactory).createTank();
      body.add(actor.vehicles.tank.group);
    }
    actor.vehicles.tank.group.visible = true;
    actor.vehicles.tank.setRecoil?.(Math.max(actor.tankRecoil || 0, p.tankRecoil ?? 0));
    actor.vehicles.tank.setHeadlights?.(p.headlights !== undefined ? p.headlights : null);
    actor.vehicles.tank.update({
      speed: moving ? velocity : 0,
      turretYaw: p.turretYaw ?? 0,
      dt: safeDt, t, isNight
    });
  } else if(actor.vehicles.tank){
    actor.vehicles.tank.group.visible = false;
  }

  const emote = p.emote && p.emoteEnd > t * 1000 && !p.seated && !onBike && !inClosedVehicle && !inAir;
  if(inClosedVehicle){
    if(actor.wasRetargeting) resetClassicRigQuaternions(actor);
  } else {
    if(useMixamo){
      if(actor.wasRetargeting) resetClassicRigQuaternions(actor);
      actor.mixamo.group.position.y = p.seated ? Math.max(-0.22, ((seating?.height ?? 0.50) - 0.52) * .5) : onBike ? 0.24 : 0;
      mixamoSystem.updateInstance(actor.mixamo, {
        speed: velocity,
        grounded: !inAir,
        vy,
        seated: Boolean(p.seated),
        bike: onBike,
        emote: emote ? p.emote : null,
        turnRate: actor.gait.turnRate,
        accel: computedAccel,
        dt: safeDt
      });
      if(!actor.mixamoRightHand && actor.mixamo?.root){
        actor.mixamo.root.traverse(obj => {
          if(!actor.mixamoRightHand && obj.isBone && stripBoneNamespace(obj.name) === 'righthand'){
            actor.mixamoRightHand = obj;
          }
        });
      }
      if(p.held === 'lighter' && !emote && !p.seated && !onBike && !(first && isMe) && actor.mixamoRightHand){
        const fore = actor.mixamoRightHand.parent;
        const arm = fore?.parent;
        if(arm?.isBone) arm.quaternion.multiply(actor.handSync.armLiftQ);
        if(fore?.isBone) fore.quaternion.multiply(actor.handSync.foreLiftQ);
      }
    } else {
      const gait = actor.gait;
      const targetSpeed = (p.seated || onBike || inAir || emote) ? 0 : velocity;
      gait.smoothSpeed = damp(gait.smoothSpeed, targetSpeed, targetSpeed > gait.smoothSpeed ? 14 : 11, safeDt);
      gait.moveBlend = clamp((gait.smoothSpeed - 0.12) / 1.4, 0, 1);
      gait.runBlend = smoothstep(gait.smoothSpeed, 5.0, 7.2);

      if(gait.moveBlend > 0.02 && !p.seated && !inAir && !emote){
        const strideFreq = 2.6 + clamp(gait.smoothSpeed, 0, 11) * (gait.runBlend > 0.5 ? 0.92 : 1.05);
        actor.phase += safeDt * strideFreq;
      } else if(onBike && moving){
        actor.phase += Math.min(velocity, 12) * safeDt * 2.8;
      } else {
        actor.phase += safeDt * 2.1;
      }

      // Vật lý tóc đuôi ngựa / tóc dài bồng bềnh
      const targetHairLift = inAir ? clamp(-vy * 0.07 + 0.24, -0.22, 0.60)
        : gait.moveBlend > 0.05 ? lerp(0.14, 0.44, gait.runBlend) * gait.moveBlend + Math.abs(Math.sin(actor.phase)) * 0.15 * gait.moveBlend
        : 0.03 + Math.sin(t * 1.8) * 0.025;
      hairDynamic.rotation.x = damp(hairDynamic.rotation.x, targetHairLift, 11, safeDt);
      hairDynamic.rotation.z = damp(hairDynamic.rotation.z, gait.moveBlend > 0.05 ? Math.sin(actor.phase) * 0.09 * gait.moveBlend : Math.sin(t * 1.3) * 0.025, 11, safeDt);

      if(actor.riding && !onBike) resetClassicRigQuaternions(actor);
      const retargeted = Boolean(
        !onBike &&
        mixamoMotion &&
        actor.mixamoMotion &&
        mixamoMotion.updateAndApply(actor.mixamoMotion, actor, {
          speed: velocity,
          grounded: !inAir,
          vy,
          seated: Boolean(p.seated),
          seatHeight: (seating?.height ?? .50) / actor.build.scale,
          emote: emote ? p.emote : null,
          held: p.held,
          turnRate: actor.gait.turnRate,
          accel: computedAccel,
          dt: safeDt
        })
      );

      if(onBike){
        if(!actor.riding) resetClassicRigQuaternions(actor);
        actor.riding = true;
        actor.fixedGrip = true;
        bodyPoser(Three).ride(actor, {tilt, sway:clamp(velocity / 5, 0, 1), breath:Math.sin(t * 1.8) * .012, look:clamp(actor.gait.turnRate * .10, -.35, .35),
          held:p.held === 'ak47' || p.held === 'lighter' ? p.held : null});
      } else if(retargeted){
        actor.wasRetargeting = true;
        // Động tác lấy từ clip; súng cầm hai tay và vẫy tay thì tay đặt lại bằng IK
        const aiming = p.held === 'ak47' && !emote, poser = bodyPoser(Three);
        actor.fixedGrip = p.held === 'ak47';
        actor.aimW = damp(actor.aimW, aiming ? 1 : 0, 13, safeDt);
        actor.waveW = damp(actor.waveW, emote && p.emote === 'wave' ? 1 : 0, 9, safeDt);
        joints.hand_r.quaternion.identity(); joints.hand_l.quaternion.identity();
        if(actor.build.g && !p.seated && !emote){
          // Clip quay từ người to ngang: học sinh gầy hơn nên tay khép sát thân
          // bớt xoay trong và bớt gập khuỷu khi đứng, đi: lòng bàn tay úp vào đùi thay vì chìa ra trước
          restArms(actor, inAir ? .3 : 1 - .75 * actor.gait.runBlend);
        }
        actor.sitW = p.seated ? damp(actor.sitW, 1, 11, safeDt) : 0;
        if(p.seated) poser.sit(actor, SEAT_SPOTS[activeSeat?.kind] ?? SEAT_SPOTS.outdoor, actor.sitW, {t:t + actor.seatClock, held:p.held === 'lighter' ? p.held : null});
        if(p.seated && p.held === 'lighter') actor.fixedGrip = true;
        if(actor.waveW > .01) poser.wave(actor, t, actor.waveW);
        if(actor.aimW > .01) poser.rifle(actor, actor.aimW);
        if(p.held === 'lighter' && !emote && !p.seated){
          const walkBob = moving ? Math.sin(actor.phase) * 0.065 * gait.moveBlend : Math.sin(t * 2.0) * 0.015;
          const targetArmX = -0.52 + walkBob, targetArmZ = -0.18, targetElbowX = -0.86;
          arms[0].rotation.x = damp(arms[0].rotation.x, targetArmX, 16, safeDt);
          arms[0].rotation.y = damp(arms[0].rotation.y, 0, 16, safeDt);
          arms[0].rotation.z = damp(arms[0].rotation.z, targetArmZ, 16, safeDt);
          elbows[0].rotation.x = damp(elbows[0].rotation.x, targetElbowX, 16, safeDt);
          elbows[0].rotation.y = damp(elbows[0].rotation.y, 0, 16, safeDt);
          elbows[0].rotation.z = damp(elbows[0].rotation.z, 0, 16, safeDt);
        }
      } else {
        if(actor.wasRetargeting) resetClassicRigQuaternions(actor);
        actor.fixedGrip = false;
        // Biomechanical Classic Gait with continuous moveBlend/runBlend and exponential joint damping
        const squashOffset = Math.sin(actor.landSquash * Math.PI) * 0.09;
        rig.scale.set(1 + squashOffset * 0.7, 1 - squashOffset * 0.9, 1 + squashOffset * 0.7);

        // Compute target pose for all joints, then exponentially damp for silky transitions
        let rigY = 0, rigBankZ = 0;
        let pelvisX = 0, pelvisYaw = 0;
        let torsoX = 0, torsoY = 0, torsoZ = 0;
        let headX = 0, headY = 0, headZ = 0;
        const hipX = [0, 0], hipZ = [0, 0], kneeX = [0, 0], footX = [0, 0];
        const armX = [0, 0], armZ = [-0.22, 0.22], elbowX = [-0.10, -0.10];

        if(emote){
          const beat = t * 9;
          for(let i = 0; i < 2; i++){
            const side = i === 0 ? -1 : 1;
            armZ[i] = side * 0.22; elbowX[i] = -0.14;
            if(p.emote === 'dance'){
              const swing = Math.sin(beat + i * Math.PI);
              hipX[i] = swing * 0.35;
              kneeX[i] = 0.2 + Math.max(0, swing) * 0.45;
              armX[i] = -0.85 + swing * 0.62;
              armZ[i] = side * (0.65 + 0.24 * swing);
              elbowX[i] = -0.8;
            } else if(p.emote === 'meditate'){
              hipX[i] = -1.26; hipZ[i] = side * 0.55;
              kneeX[i] = 1.72;
              armX[i] = -0.66; armZ[i] = side * 0.34;
              elbowX[i] = -0.5;
            }
          }
          if(p.emote === 'wave'){
            armX[1] = -2.25;
            armZ[1] = 0.55 + Math.sin(beat) * 0.28;
            elbowX[1] = -0.42 + Math.cos(beat) * 0.2;
            headZ = -0.12;
          } else if(p.emote === 'dance'){
            rigY = Math.abs(Math.sin(beat)) * 0.15;
            torsoZ = Math.sin(beat) * 0.16;
            headZ = -torsoZ * 0.6;
          } else {
            rigY = -hipHeight + .16 + Math.sin(t * 1.8) * .01;
            headX = 0.13;
          }
        } else if(p.seated){
          rigY = (seating?.height ?? .50) / actor.build.scale + hipPadding - hipHeight;
          torsoX = -0.04 + Math.sin(t * 1.8) * 0.015;
          headY = Math.sin(t * 0.9) * 0.10;
          headX = 0.03;
          for(let i = 0; i < 2; i++){
            const s = i === 0 ? -1 : 1;
            hipX[i] = -1.55; kneeX[i] = 1.49;
            armX[i] = -0.42; armZ[i] = s * 0.20; elbowX[i] = -0.45;
          }
        } else if(inAir){
          const rise = clamp(vy / 7.5, -1, 1);
          rigY = 0.02;
          torsoX = 0.10 - rise * 0.10;
          headX = -0.08;
          hipX[0] = -0.62 - rise * 0.20; kneeX[0] = 0.85; footX[0] = 0.18;
          hipX[1] = 0.24 - rise * 0.22;  kneeX[1] = 0.52; footX[1] = 0.25;
          for(let i = 0; i < 2; i++){
            const s = i === 0 ? -1 : 1;
            armX[i] = -0.65 - rise * 0.45; armZ[i] = s * 0.46; elbowX[i] = -0.52;
          }
        } else {
          // Continuous Idle <-> Walk <-> Run biomechanical blend
          const mb = gait.moveBlend;
          const rb = gait.runBlend;
          const stride = lerp(0.52, 0.92, rb);
          const comBob = -Math.cos(actor.phase * 2) * lerp(0.022, 0.056, rb) + lerp(0.0, 0.026, rb);
          const breath = Math.sin(actor.phase) * 0.014;

          rigY = lerp(breath, comBob, mb) - squashOffset * 0.5;
          rigBankZ = clamp(-gait.turnRate * 0.042 * mb, -0.14, 0.14);

          pelvisYaw = Math.sin(actor.phase) * lerp(0.06, 0.11, rb) * mb;
          pelvisX = Math.cos(actor.phase) * lerp(0.018, 0.012, rb) * mb;

          const accelLean = clamp(computedAccel * 0.007, -0.07, 0.08);
          torsoX = lerp(0.05, 0.18, rb) * mb + accelLean * mb;
          torsoY = -pelvisYaw * 1.35;
          torsoZ = Math.sin(actor.phase) * lerp(0.026, 0.052, rb) * mb;

          headX = lerp(Math.sin(actor.phase * 0.5) * 0.025, lerp(-0.02, -0.10, rb), mb);
          headY = lerp(Math.sin(actor.phase * 0.35) * 0.07, -torsoY * 0.35, mb);
          headZ = lerp(Math.sin(actor.phase * 0.28) * 0.03, -torsoZ * 0.65, mb);

          for(let i = 0; i < 2; i++){
            const s = i === 0 ? -1 : 1;
            const ph = actor.phase + i * Math.PI;
            const sn = Math.sin(ph);
            const cs = Math.cos(ph);
            const swingFwd = Math.max(0, sn);
            const pushBack = Math.max(0, -sn);
            const midSwing = Math.max(0, cs);
            const midStance = Math.max(0, -cs);

            const walkHip = -sn * stride + lerp(0.03, 0.08, rb);
            const walkKnee = midSwing * lerp(0.58, 1.24, rb)
              + midStance * lerp(0.14, 0.28, rb)
              + pushBack * lerp(0.16, 0.42, rb);
            const walkFoot = -swingFwd * (0.24 + rb * 0.10) * (1 - midSwing * 0.4)
              + pushBack * (0.34 + rb * 0.22)
              - (walkHip + walkKnee) * 0.15;

            const walkArm = sn * lerp(0.46, 0.92, rb);
            const walkElbow = -lerp(0.24, 0.88, rb) - Math.max(0, -sn) * lerp(0.24, 0.34, rb);

            hipX[i] = lerp(0, walkHip, mb);
            kneeX[i] = lerp(0.04, walkKnee, mb);
            footX[i] = lerp(0, walkFoot, mb);
            armX[i] = lerp(Math.sin(actor.phase + i * Math.PI) * 0.04, walkArm, mb);
            armZ[i] = s * lerp(0.20, lerp(0.22, 0.30, rb), mb);
            elbowX[i] = lerp(-0.10, walkElbow, mb);
          }
        }

        if((p.held === 'ak47' || p.held === 'lighter') && !emote && !p.seated){
          const walkBob = moving ? Math.sin(actor.phase) * 0.065 * gait.moveBlend : Math.sin(t * 2.0) * 0.015;
          armX[0] = (p.held === 'ak47' ? -0.48 : -0.52) + walkBob;
          armZ[0] = p.held === 'ak47' ? -0.14 : -0.18;
          elbowX[0] = p.held === 'ak47' ? -0.88 : -0.86;
        }

        const jLambda = 16;
        rig.position.y = damp(rig.position.y, rigY, jLambda, safeDt);
        rig.rotation.z = damp(rig.rotation.z, rigBankZ, 11, safeDt);
        pelvis.position.x = damp(pelvis.position.x, pelvisX, jLambda, safeDt);
        pelvis.rotation.y = damp(pelvis.rotation.y, pelvisYaw, jLambda, safeDt);
        torso.rotation.x = damp(torso.rotation.x, torsoX, jLambda, safeDt);
        torso.rotation.y = damp(torso.rotation.y, torsoY, jLambda, safeDt);
        torso.rotation.z = damp(torso.rotation.z, torsoZ, jLambda, safeDt);
        head.rotation.x = damp(head.rotation.x, headX, jLambda, safeDt);
        head.rotation.y = damp(head.rotation.y, headY, jLambda, safeDt);
        head.rotation.z = damp(head.rotation.z, headZ, jLambda, safeDt);
        for(let i = 0; i < 2; i++){
          hips[i].rotation.x = damp(hips[i].rotation.x, hipX[i], jLambda, safeDt);
          hips[i].rotation.z = damp(hips[i].rotation.z, hipZ[i], jLambda, safeDt);
          knees[i].rotation.x = damp(knees[i].rotation.x, kneeX[i], jLambda, safeDt);
          feet[i].rotation.x = damp(feet[i].rotation.x, footX[i], jLambda, safeDt);
          arms[i].rotation.x = damp(arms[i].rotation.x, armX[i], jLambda, safeDt);
          arms[i].rotation.z = damp(arms[i].rotation.z, armZ[i], jLambda, safeDt);
          elbows[i].rotation.x = damp(elbows[i].rotation.x, elbowX[i], jLambda, safeDt);
        }
        if(p.seated) bodyPoser(Three).sit(actor, SEAT_SPOTS[activeSeat?.kind] ?? SEAT_SPOTS.outdoor, 1, {t:t + actor.seatClock});
      }
    }
  }

  if(posePlayer && !useMixamo && !inClosedVehicle && !(first && isMe)) posePlayer(actor, emote || inAir ? null : sport, safeDt, clamp(velocity / 1.6, 0, 1));

  if(actor.tossClock < TOSS_TIME){
    actor.tossClock += safeDt;
    if(!useMixamo && !inClosedVehicle && !(first && isMe) && actor.tossClock < TOSS_TIME) bodyPoser(Three).toss(actor, actor.tossClock / TOSS_TIME);
  } else actor.faceTo = null;

  const heldItem = (!inClosedVehicle && !(first && isMe) && (p.held === 'ak47' || p.held === 'lighter')) ? p.held : null;
  if(!useMixamo && !inClosedVehicle && !(first && isMe)){
    const loose = p.seated ? (SEAT_SPOTS[activeSeat?.kind]?.table ? -.20 : .10) : (actor.build.g ? .30 : .05) + actor.gait.runBlend * (actor.build.g ? .25 : .45), busy = onBike || heldItem || actor.sport?.racket?.visible;
    const waving = emote && p.emote === 'wave';
    settleDetails(actor, safeDt, {right: busy ? 1 : waving && actor.wasRetargeting ? -0.35 : loose, left: onBike ? 1 : heldItem === 'ak47' && actor.wasRetargeting ? 0.86 : waving && !actor.wasRetargeting ? -0.35 : loose,
      mood: !emote ? 'open' : p.emote === 'meditate' ? 'blink' : 'happy'});
  }

  // Lazy-create, mount, and update handheld 3D props (ak47, lighter)
  if(actor.props.ak47 && heldItem !== 'ak47') actor.props.ak47.group.visible = false;
  if(actor.props.lighter && heldItem !== 'lighter'){
    actor.props.lighter.setLit?.(false);
    actor.props.lighter.setActive?.(false);
    actor.props.lighter.group.visible = false;
  }
  if(heldItem){
    if(!actor.props[heldItem]){
      const factory = getSpecialFactory(Three, specialFactory);
      actor.props[heldItem] = heldItem === 'ak47' ? factory.createAK47() : factory.createLighter();
    }
    if(useMixamo && !actor.mixamoRightHand && actor.mixamo?.root){
      actor.mixamo.root.traverse(obj => {
        if(!actor.mixamoRightHand && obj.isBone && stripBoneNamespace(obj.name) === 'righthand'){
          actor.mixamoRightHand = obj;
        }
      });
    }
    const usingMixamoMount = useMixamo && Boolean(actor.mixamoRightHand);
    if(usingMixamoMount){
      actor.mixamoRightHand.updateWorldMatrix(true, false);
      actor.handSync.inv.copy(actor.bikeTilt.matrixWorld).invert();
      actor.handSync.rel.multiplyMatrices(actor.handSync.inv, actor.mixamoRightHand.matrixWorld);
      actor.handSync.rel.decompose(actor.mixamoHandMount.position, actor.mixamoHandMount.quaternion, actor.handSync.scale);
      actor.mixamoHandMount.scale.set(1, 1, 1);
      actor.mixamoHandMount.visible = true;
    } else {
      actor.mixamoHandMount.visible = false;
    }
    const fixedGrip = !usingMixamoMount && actor.fixedGrip;
    const targetMount = usingMixamoMount ? actor.mixamoHandMount : fixedGrip ? joints.hand_r : actor.classicHandMount;
    const prop = actor.props[heldItem];
    if(prop.group.parent !== targetMount) targetMount.add(prop.group);
    prop.group.visible = true;
    if(heldItem === 'ak47'){
      if(usingMixamoMount){
        prop.group.position.set(0.024, 0.068, -0.015);
        prop.group.rotation.set(-2.8725, 0.9739, -0.2243);
      } else if(fixedGrip) bodyPoser(Three).seatGun(prop.group, actor.build);
      else {
        prop.group.scale.setScalar(1);
        prop.group.position.set(0, -0.01, 0.02);
        prop.group.rotation.set(-(arms[0].rotation.x + elbows[0].rotation.x), -0.14, 0);
      }
      prop.setRecoil?.(Math.max(actor.akRecoil || 0, p.recoil ?? 0));
      prop.update?.(safeDt);
    } else {
      if(usingMixamoMount){
        actor.mixamoHandMount.quaternion.identity();
        prop.group.position.set(-0.02, -0.015, 0.045);
        prop.group.rotation.set(0.10, -0.25, 0);
      } else if(fixedGrip) bodyPoser(Three).seatUpright(prop.group, .028, actor.build);
      else {
        prop.group.scale.setScalar(1);
        prop.group.position.set(0, 0.0, 0.025);
        prop.group.rotation.set(-(arms[0].rotation.x + elbows[0].rotation.x), 0, 0);
      }
      const lit = p.lighterLit !== false;
      prop.setLit?.(lit);
      prop.setActive?.(lit);
      prop.update?.(t, isNight);
    }
  } else {
    actor.mixamoHandMount.visible = false;
  }

  // Update overhead HP bar
  updateOverheadHp(actor, p, safeDt);

  // GPU-composited nameplate positioning via translate3d
  body.visible = !(first && isMe);
  const labelHeight = onTank
    ? 2.65
    : onLambo
      ? 1.85
      : useMixamo
        ? (p.seated ? (seating?.height ?? 0.50) + 1.15 : (actor.outfit?.gender === 'female' ? 1.85 : 1.91))
        : actor.build.scale * (rig.position.y + pelvis.position.y + head.position.y) + (actor.build.g ? .285 : .61);
  projected.set(body.position.x, body.position.y + labelHeight, body.position.z).project(camera);
  const isHidden = !body.visible || projected.z > 1 || projected.z < -1;
  if(label.hidden !== isHidden) label.hidden = isHidden;
  if(!isHidden){
    const vw = viewWidth || actor.rootEl?.clientWidth || window.innerWidth;
    const vh = viewHeight || actor.rootEl?.clientHeight || window.innerHeight;
    const px = (projected.x * 0.5 + 0.5) * vw;
    const py = (0.5 - projected.y * 0.5) * vh;
    const transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-100%)`;
    if(transform !== actor.lastTransform){
      label.style.transform = transform;
      actor.lastTransform = transform;
    }
  }
  const name = [p.name, p.role === 'guest' ? 'Khách' : p.className, cohortCode(p.entryYear)].filter(Boolean).join(' · ');
  const speech = p.speech ?? '';
  if(label.dataset.speech !== speech) label.dataset.speech = speech;
  actor.adminBadge.hidden = p.admin !== true;
  if(actor.labelText.textContent !== name){ actor.labelText.textContent = name; label.title = name; }
}
