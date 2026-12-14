import {createAdminBadge} from '/social-tools.js';
import {cohortCode} from '/school.js';
import {seatProfile} from '/campus.js';
import {avatarDefaults, normalizeAvatar, skinTones, hairTones, uniformAccents} from '/student.js';
import {createSpecialItemsFactory} from '/special-items.js';

const texCache = new Map();
let specialItemsFactory = null;
function getSpecialFactory(T, provided = null){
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

function validHex(v){
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '';
}

function shadeHex(hex, amt){
  const h = validHex(hex);
  if(!h) return hex;
  const n = parseInt(h.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(c + (amt >= 0 ? (255 - c) * amt : c * amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

export function getAvatarKey(avatar){
  const a = normalizeAvatar(avatar);
  return `${a.gender}|${a.uniform}|${a.hair}|${a.skin}|${a.hairColor}|${a.topColor}|${a.bottomColor}|${a.accessory}`;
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
const footHeight=hipHeight-thighLength-shinLength;
const hipPadding=.076;

function drawSchoolLogo(ctx, x, y, size){
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#f4f6f9';
  ctx.fillRect(-size*0.5, -size*0.5, size, size);
  ctx.strokeStyle = '#15478a';
  ctx.lineWidth = Math.max(1.5, size * 0.08);
  ctx.strokeRect(-size*0.5, -size*0.5, size, size);
  ctx.beginPath();
  ctx.arc(-size*0.04, size*0.08, size*0.33, 0.25*Math.PI, 1.32*Math.PI);
  ctx.strokeStyle = '#1455a6'; ctx.lineWidth = size*0.14; ctx.stroke();
  ctx.beginPath();
  ctx.arc(-size*0.04, size*0.08, size*0.24, 0.22*Math.PI, 1.25*Math.PI);
  ctx.strokeStyle = '#b92632'; ctx.lineWidth = size*0.10; ctx.stroke();
  ctx.fillStyle = '#b92632';
  ctx.font = `900 ${Math.round(size*0.26)}px Arial, system-ui, sans-serif`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('1965', -size*0.44, -size*0.42, size*0.46);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1455a6'; ctx.lineWidth = Math.max(1, size*0.055);
  ctx.beginPath();
  ctx.moveTo(-size*0.08, -size*0.18);
  ctx.lineTo( size*0.42, -size*0.22);
  ctx.quadraticCurveTo(size*0.35, size*0.22, -size*0.08, size*0.16);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c4242f';
  ctx.beginPath(); ctx.arc(size*0.24, -size*0.08, size*0.06, 0, Math.PI*2); ctx.fill();
  ctx.restore();
}

function crispTexture(T, canvas){
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

function getFaceTexture(T, skinHex, hairHex, female, blink = false){
  const key = ['pbr-face-v2', skinHex, hairHex, female, blink].join('|');
  if(texCache.has(key)) return texCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 256, 128);
  const chinGrad = ctx.createLinearGradient(0, 84, 0, 128);
  chinGrad.addColorStop(0, 'rgba(112,56,48,0)');
  chinGrad.addColorStop(1, 'rgba(112,56,48,0.14)');
  ctx.fillStyle = chinGrad;
  ctx.fillRect(0, 84, 256, 44);

  for(const cx of [112, 144]){
    const side = cx < 128 ? -1 : 1;
    ctx.strokeStyle = hairHex;
    ctx.lineWidth = female ? 2.6 : 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 8, 56 + (female ? 1 : 0));
    ctx.quadraticCurveTo(cx, 52.5, cx + 8, 55.5);
    ctx.stroke();

    const blush = ctx.createRadialGradient(cx + side * 6, 82, 1, cx + side * 6, 82, 11);
    blush.addColorStop(0, female ? 'rgba(232,115,126,0.42)' : 'rgba(218,108,118,0.24)');
    blush.addColorStop(1, 'rgba(232,115,126,0)');
    ctx.fillStyle = blush;
    ctx.beginPath(); ctx.ellipse(cx + side * 6, 82, 11, 6.5, 0, 0, Math.PI * 2); ctx.fill();

    if(blink){
      ctx.strokeStyle = '#33222b';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(cx - 7, 70);
      ctx.quadraticCurveTo(cx, 74.5, cx + 7, 70);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#fffaf4';
      ctx.beginPath(); ctx.ellipse(cx, 69, 7.6, female ? 7.8 : 6.8, 0, 0, Math.PI * 2); ctx.fill();
      const iris = ctx.createRadialGradient(cx, 70, 1, cx, 69, 6.2);
      iris.addColorStop(0, '#2a1b24');
      iris.addColorStop(0.55, '#4c3234');
      iris.addColorStop(1, '#7c5442');
      ctx.fillStyle = iris;
      ctx.beginPath(); ctx.ellipse(cx, 69.5, 5.5, female ? 6.4 : 5.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b1118';
      ctx.beginPath(); ctx.arc(cx, 70, 2.7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#251720';
      ctx.lineWidth = female ? 3.2 : 2.6;
      ctx.beginPath();
      ctx.arc(cx, 70.5, 7.8, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      if(female){
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx + side * 6.8, 66);
        ctx.lineTo(cx + side * 9.8, 63.8);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx - 2.2, 66.5, 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,244,230,0.75)';
      ctx.beginPath(); ctx.arc(cx + 2.4, 72.5, 1.0, 0, Math.PI * 2); ctx.fill();
    }
  }

  ctx.fillStyle = 'rgba(116,60,52,0.34)';
  ctx.beginPath(); ctx.ellipse(128, 78, 1.8, 2.6, 0, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = female ? '#b85f6a' : '#964e55';
  ctx.lineWidth = 2.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(121.5, 88.5);
  ctx.quadraticCurveTo(128, 93.8, 134.5, 88.5);
  ctx.stroke();
  if(female){
    ctx.fillStyle = 'rgba(222,126,132,0.34)';
    ctx.beginPath(); ctx.ellipse(128, 91.5, 4.5, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  }

  const texture = crispTexture(T, canvas);
  texCache.set(key, texture);
  return texture;
}

// Texture thân áo học sinh (LatheGeometry rotateY(Math.PI) => mặt trước +Z nằm tại x = 256)
function getTorsoTexture(T, uniform, topColor = ''){
  const tc = validHex(topColor);
  const key = `pbr_torso_v3|${uniform}|${tc}`;
  if(texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');

  const isColoredBase = uniform === 'hoodie' || uniform === 'aodai' || (uniform === 'shirt' && tc);
  const baseFill = uniform === 'hoodie'
    ? (tc || '#355c7d')
    : uniform === 'aodai'
      ? (tc || '#f5f7fb')
      : uniform === 'shirt'
        ? (tc || '#f3f5f8')
        : uniform === 'jacket'
          ? (tc || '#f3f5f8')
          : '#f3f5f8';

  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = isColoredBase ? 'rgba(255,255,255,0.035)' : 'rgba(130,145,165,0.035)';
  for(let y = 0; y < 512; y += 4) ctx.fillRect(0, y, 512, 1);
  for(let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1, 512);

  for(const sx of [128, 384]){
    const sg = ctx.createLinearGradient(sx - 44, 0, sx + 44, 0);
    sg.addColorStop(0, 'rgba(20,28,44,0)');
    sg.addColorStop(0.5, isColoredBase ? 'rgba(16,24,40,0.18)' : 'rgba(148,158,174,0.24)');
    sg.addColorStop(1, 'rgba(20,28,44,0)');
    ctx.fillStyle = sg; ctx.fillRect(sx - 44, 40, 88, 472);
  }
  const hemG = ctx.createLinearGradient(0, 435, 0, 512);
  hemG.addColorStop(0, 'rgba(20,28,44,0)');
  hemG.addColorStop(1, isColoredBase ? 'rgba(16,24,40,0.22)' : 'rgba(148,158,174,0.34)');
  ctx.fillStyle = hemG; ctx.fillRect(0, 435, 512, 77);

  const cx = 256;
  if(uniform === 'jacket'){
    const trim = tc ? shadeHex(tc, -0.34) : '#7a1f35';
    const trimDark = shadeHex(trim, -0.35);
    ctx.fillStyle = trim; ctx.fillRect(0, 0, 512, 66);
    ctx.fillStyle = trim; ctx.fillRect(cx - 12, 48, 24, 464);
    ctx.strokeStyle = trimDark; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx, 54); ctx.lineTo(cx, 512); ctx.stroke();
    ctx.fillStyle = '#e5e9f1';
    for(let y = 84; y < 475; y += 18) ctx.fillRect(cx - 2.5, y, 5, 6);
    ctx.fillStyle = shadeHex(baseFill, -0.07);
    ctx.beginPath(); ctx.moveTo(cx - 12, 66); ctx.lineTo(cx - 52, 66); ctx.lineTo(cx - 12, 134); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 12, 66); ctx.lineTo(cx + 52, 66); ctx.lineTo(cx + 12, 134); ctx.fill();
    for(const side of [-1, 1]){
      ctx.save();
      ctx.translate(cx + side * 64, 360);
      ctx.rotate(side * 0.28);
      ctx.fillStyle = trim; ctx.fillRect(-8, -46, 16, 92);
      ctx.strokeStyle = trimDark; ctx.lineWidth = 2; ctx.strokeRect(-8, -46, 16, 92);
      ctx.restore();
    }
    ctx.fillStyle = trim; ctx.fillRect(0, 474, 512, 38);
    drawSchoolLogo(ctx, cx + 58, 194, 54);
  } else if(uniform === 'sport'){
    const sportCol = tc || '#0a63b7';
    const sportDark = shadeHex(sportCol, -0.24);
    ctx.fillStyle = sportCol; ctx.fillRect(0, 0, 512, 108);
    ctx.beginPath(); ctx.moveTo(cx - 52, 104); ctx.lineTo(cx - 175, 195); ctx.lineTo(cx - 175, 0); ctx.lineTo(cx - 52, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 52, 104); ctx.lineTo(cx + 175, 195); ctx.lineTo(cx + 175, 0); ctx.lineTo(cx + 52, 0); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 12, 92, 24, 102);
    ctx.strokeStyle = sportCol; ctx.lineWidth = 4; ctx.strokeRect(cx - 12, 92, 24, 102);
    ctx.fillStyle = sportDark;
    ctx.beginPath(); ctx.arc(cx, 128, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, 164, 5, 0, Math.PI * 2); ctx.fill();
    drawSchoolLogo(ctx, cx + 58, 200, 52);
  } else if(uniform === 'hoodie'){
    const rib = shadeHex(baseFill, -0.26);
    const pocketFill = shadeHex(baseFill, -0.14);
    const lineShade = shadeHex(baseFill, -0.38);
    // Ribbed collar & hem
    ctx.fillStyle = rib; ctx.fillRect(0, 0, 512, 58);
    ctx.fillRect(0, 466, 512, 46);
    // Kangaroo front pocket
    ctx.fillStyle = pocketFill;
    ctx.beginPath();
    ctx.moveTo(cx - 86, 444);
    ctx.lineTo(cx - 64, 316);
    ctx.lineTo(cx + 64, 316);
    ctx.lineTo(cx + 86, 444);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = lineShade; ctx.lineWidth = 3; ctx.stroke();
    // Drawstrings
    ctx.strokeStyle = '#f2f4f8'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - 20, 62); ctx.lineTo(cx - 24, 184); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 20, 62); ctx.lineTo(cx + 24, 184); ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(cx - 27, 178, 6, 12);
    ctx.fillRect(cx + 21, 178, 6, 12);
    drawSchoolLogo(ctx, cx + 56, 176, 48);
  } else if(uniform === 'aodai'){
    const aoTrim = shadeHex(baseFill, -0.18);
    const gold = '#d4a954';
    // Mandarin collar trim
    ctx.fillStyle = aoTrim; ctx.fillRect(0, 0, 512, 54);
    ctx.fillStyle = gold; ctx.fillRect(0, 50, 512, 5);
    // Diagonal traditional placket across chest to side slit
    ctx.strokeStyle = aoTrim; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.quadraticCurveTo(cx + 56, 118, cx + 76, 200);
    ctx.lineTo(cx + 76, 512);
    ctx.stroke();
    // Pearl/gold buttons along curve
    ctx.fillStyle = gold;
    for(const [bx, by] of [[cx + 12, 74], [cx + 42, 108], [cx + 66, 148], [cx + 74, 192]]){
      ctx.beginPath(); ctx.arc(bx, by, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    // Delicate lotus motif / school emblem
    drawSchoolLogo(ctx, cx - 54, 188, 42);
  } else if(uniform === 'vest'){
    const vestColor = tc || '#1f2b48';
    const vestShade = shadeHex(vestColor, -0.28);
    // Knit sweater vest texture over crisp white collared shirt V-neck
    ctx.fillStyle = vestColor;
    ctx.fillRect(0, 62, 512, 450);
    // Subtle vertical rib knit lines
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for(let x = 0; x < 512; x += 8) ctx.fillRect(x, 62, 2, 450);
    // White collared shirt V-opening on front
    ctx.fillStyle = '#f5f7fa';
    ctx.beginPath();
    ctx.moveTo(cx - 58, 0);
    ctx.lineTo(cx + 58, 0);
    ctx.lineTo(cx + 48, 86);
    ctx.lineTo(cx, 205);
    ctx.lineTo(cx - 48, 86);
    ctx.closePath();
    ctx.fill();
    // V-neck ribbed trim
    ctx.strokeStyle = vestShade; ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 50, 74);
    ctx.lineTo(cx, 206);
    ctx.lineTo(cx + 50, 74);
    ctx.stroke();
    ctx.strokeStyle = '#e5e9f0'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 54, 72);
    ctx.lineTo(cx, 212);
    ctx.lineTo(cx + 54, 72);
    ctx.stroke();
    // Tie
    ctx.fillStyle = '#8d1d31';
    ctx.beginPath();
    ctx.moveTo(cx - 9, 76);
    ctx.lineTo(cx + 9, 76);
    ctx.lineTo(cx + 12, 165);
    ctx.lineTo(cx, 198);
    ctx.lineTo(cx - 12, 165);
    ctx.closePath();
    ctx.fill();
    // Ribbed vest hem
    ctx.fillStyle = vestShade; ctx.fillRect(0, 468, 512, 44);
    drawSchoolLogo(ctx, cx + 62, 224, 48);
  } else {
    // SƠ MI TRẮNG HỌC SINH
    const placket = shadeHex(baseFill, -0.07);
    const lineCol = shadeHex(baseFill, -0.30);
    ctx.fillStyle = placket; ctx.fillRect(cx - 12, 56, 24, 456);
    ctx.strokeStyle = lineCol; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - 12, 64); ctx.lineTo(cx - 12, 512); ctx.moveTo(cx + 12, 64); ctx.lineTo(cx + 12, 512); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#828ea0'; ctx.lineWidth = 2.2;
    for(const by of [140, 224, 308, 392, 468]){
      ctx.beginPath(); ctx.arc(cx, by, 5.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = shadeHex(baseFill, -0.10);
    ctx.beginPath(); ctx.moveTo(cx, 102); ctx.lineTo(cx - 60, 50); ctx.lineTo(cx - 50, 134); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, 102); ctx.lineTo(cx + 60, 50); ctx.lineTo(cx + 50, 134); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lineCol; ctx.lineWidth = 2.5;
    ctx.strokeRect(cx + 28, 164, 60, 64);
    drawSchoolLogo(ctx, cx + 58, 196, 52);
  }

  const tex = crispTexture(T, c);
  texCache.set(key, tex);
  return tex;
}

function getSleeveTexture(T, uniform, topColor = ''){
  const tc = validHex(topColor);
  const key = `pbr_sleeve_v3|${uniform}|${tc}`;
  if(texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if(uniform === 'sport'){
    ctx.fillStyle = tc || '#0a63b7'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#f2f4f7'; ctx.fillRect(0, 224, 256, 16);
  } else if(uniform === 'jacket'){
    const base = tc || '#f2f4f7';
    const trim = tc ? '#f2f4f7' : '#7a1f35';
    const cuff = tc ? shadeHex(tc, -0.32) : '#7a1f35';
    ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = trim;
    for(const cx of [64, 192]){
      ctx.fillRect(cx - 20, 0, 11, 256);
      ctx.fillRect(cx - 5,  0,  9, 256);
      ctx.fillRect(cx + 8,  0, 11, 256);
    }
    ctx.fillStyle = cuff; ctx.fillRect(0, 226, 256, 30);
  } else if(uniform === 'hoodie'){
    const col = tc || '#355c7d';
    ctx.fillStyle = col; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = shadeHex(col, -0.26); ctx.fillRect(0, 222, 256, 34);
  } else if(uniform === 'aodai'){
    const col = tc || '#f5f7fb';
    ctx.fillStyle = col; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = shadeHex(col, -0.14); ctx.fillRect(0, 232, 256, 24);
    ctx.fillStyle = '#d4a954'; ctx.fillRect(0, 230, 256, 3);
  } else if(uniform === 'vest'){
    const cuff = tc || '#1f2b48';
    ctx.fillStyle = '#f3f5f8'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = cuff; ctx.fillRect(0, 226, 256, 30);
  } else {
    const col = tc || '#f3f5f8';
    ctx.fillStyle = col; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = shadeHex(col, -0.10); ctx.fillRect(0, 224, 256, 32);
    ctx.strokeStyle = shadeHex(col, -0.28); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 224); ctx.lineTo(256, 224); ctx.stroke();
  }
  const tex = crispTexture(T, c);
  texCache.set(key, tex);
  return tex;
}

function getPantsTexture(T, bottomColor = ''){
  const bc = validHex(bottomColor);
  const key = `pbr_pants_sport_v3|${bc}`;
  if(texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bc || '#1f2647'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(154,164,178,0.12)'; ctx.fillRect(118, 0, 20, 256);
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(56,  0, 14, 256);
  ctx.fillRect(186, 0, 14, 256);
  const tex = crispTexture(T, c);
  texCache.set(key, tex);
  return tex;
}

let sharedGeos;
function getSharedGeos(T){
  if(sharedGeos) return sharedGeos;
  const profile = points => new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)), 24);
  const torsoGeo = profile([
    [.012,.024],[.168,.026],[.184,.056],[.166,.150],[.174,.268],
    [.183,.340],[.164,.384],[.114,.409],[.064,.424],[.039,.427]
  ]);
  torsoGeo.scale(1, 1, .77);
  torsoGeo.rotateY(Math.PI);

  const headGeo = new T.SphereGeometry(1, 24, 18);
  const pos = headGeo.attributes.position;
  for(let i = 0; i < pos.count; i++){
    const y = pos.getY(i), jaw = 1 - .23 * Math.max(0, -y) ** 1.4;
    pos.setXYZ(i, pos.getX(i) * .228 * jaw, y * .247, pos.getZ(i) * .218 * (.93 + .07 * jaw));
  }
  headGeo.rotateY(-Math.PI / 2);
  headGeo.computeVertexNormals();

  function hairCap(female){
    const points = [], colors = [], indices = [];
    const rings = 12, sides = 28;
    for(let r = 0; r <= rings; r++){
      for(let i = 0; i <= sides; i++){
        const phi = (i / sides * 2 - 1) * Math.PI;
        const front = Math.abs(phi) / Math.PI;
        const fringe = female ? 1.04 - .17 * Math.cos(phi * 2) + .15 * Math.sin(phi * 2.4) : 1.03 + .14 * Math.sin(phi * 1.35 + .3) + .10 * Math.sin(phi * 2);
        const blend = T.MathUtils.smoothstep(front, .19, .56);
        const edge = T.MathUtils.lerp(fringe, female ? 2.35 : 2.27, blend);
        const u = r / rings, theta = .001 + u * (edge - .001), ring = Math.sin(theta);
        const groove = .0045 * Math.cos(phi * 12 + u * 4) * ring;
        const volume = 1 + .046 * Math.sin(phi * 2 + theta) * ring;
        points.push(
          (.246 + groove) * Math.sin(phi) * ring * volume,
          .272 * Math.cos(theta) + .015 + .014 * Math.sin(phi) * ring,
          (.240 + groove) * Math.cos(phi) * ring - .012
        );
        const shade = .84 + .13 * Math.sin(u * Math.PI) + .028 * Math.cos(phi * 12 + u * 4);
        colors.push(shade, shade, shade);
        if(r < rings && i < sides){
          const a = r * (sides + 1) + i, b = a + sides + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function sweptLock(points, radius, depth){
    const curve = new T.CubicBezierCurve3(...points.map(p => new T.Vector3(...p)));
    const steps = 12, sides = 10;
    const geo = new T.TubeGeometry(curve, steps, 1, sides, false);
    const pos = geo.attributes.position;
    for(let row = 0; row <= steps; row++){
      const t = row / steps, center = curve.getPointAt(t);
      const thickness = radius * (.09 + .91 * Math.sin(Math.PI * t) ** .58) * (1.16 - .44 * t);
      for(let i = 0; i <= sides; i++){
        const j = row * (sides + 1) + i;
        pos.setXYZ(
          j,
          center.x + (pos.getX(j) - center.x) * thickness,
          center.y + (pos.getY(j) - center.y) * thickness,
          center.z + (pos.getZ(j) - center.z) * thickness * depth
        );
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  const fringeMale   = sweptLock([[-.20,.36,.13],[-.12,.51,.22],[.10,.44,.235],[.203,.31,.137]], .064, .65);
  const fringeFemale = sweptLock([[-.215,.284,.142],[-.171,.428,.253],[-.032,.501,.248],[.098,.443,.206]], .062, .64);
  const sideLock     = sweptLock([[0,.07,-.035],[.015,-.008,.021],[.008,-.084,.035],[-.025,-.13,.021]], .047, .79);
  const ponyGeo      = sweptLock([[0,0,0],[.048,-.01,-.155],[.079,-.19,-.178],[.027,-.273,-.118]], .089, .91);
  const longGeo      = sweptLock([[0,.06,0],[0,-.081,-.036],[.008,-.21,-.018],[0,-.281,.011]], .167, .49);
  const limb = (radius, len) => new T.CapsuleGeometry(radius, len - 2 * radius + .058, 6, 14);
  sharedGeos = {
    torsoGeo, headGeo,
    upperArmGeo: limb(.045, upperArmLength),
    forearmGeo:  limb(.036, forearmLength),
    thighGeo:    limb(.060, thighLength),
    shinGeo:     limb(.049, shinLength),
    capMale:     hairCap(false),
    capFemale:   hairCap(true),
    fringeMale, fringeFemale, sideLock, ponyGeo, longGeo
  };
  return sharedGeos;
}

function applyClassicAppearance(actor, avatar){
  const T = actor._T;
  const a = normalizeAvatar(avatar);
  actor.outfit = a;
  const key = getAvatarKey(a);
  actor.avatarKey = key;
  actor.look = key;

  const female = a.gender === 'female';
  const uniform = a.uniform;
  const isSport = uniform === 'sport';
  const isJacket = uniform === 'jacket';
  const isHoodie = uniform === 'hoodie';
  const isAodai = uniform === 'aodai';
  const isVest = uniform === 'vest';

  const skinHex = skinTones[a.skin] ?? '#ffd9c3';
  const hairHex = hairTones[a.hairColor] ?? '#3b2f2f';
  const baseAccent = uniformAccents[uniform] ?? '#e9eaf2';
  const accentHex = a.topColor || baseAccent;
  const defaultBottom = isSport ? '#254273' : isAodai ? '#eef2f8' : '#24324d';
  const bottomHex = a.bottomColor || defaultBottom;

  const m = actor.mats;
  m.skinMat.color.set(skinHex);
  actor.faceOpenT = getFaceTexture(T, skinHex, hairHex, female, false);
  actor.faceBlinkT = getFaceTexture(T, skinHex, hairHex, female, true);
  m.faceMat.map = actor.isBlinking ? actor.faceBlinkT : actor.faceOpenT;
  m.faceMat.needsUpdate = true;

  m.hairMat.color.set(hairHex);
  m.capMat.color.set(hairHex);
  m.accentMat.color.set(accentHex);

  m.torsoMat.map = getTorsoTexture(T, uniform, a.topColor);
  m.torsoMat.needsUpdate = true;
  m.sleeveMat.map = getSleeveTexture(T, uniform, a.topColor);
  m.sleeveMat.needsUpdate = true;

  if(isSport){
    m.pantsMat.map = getPantsTexture(T, a.bottomColor);
    m.pantsMat.color.setHex(0xffffff);
  } else {
    m.pantsMat.map = null;
    m.pantsMat.color.set(bottomHex);
  }
  m.pantsMat.needsUpdate = true;

  // Forearm sleeve vs bare sport forearm
  for(const mesh of actor.forearmMeshes){
    mesh.material = isSport ? m.skinMat : m.sleeveMat;
  }

  // Collar & 3D outfit layers
  const g = actor.garmentParts;
  g.roundCollar.visible = isSport || isJacket;
  g.shirtCollars.visible = !isSport && !isJacket && !isHoodie && !isAodai;
  g.mandarinCollar.visible = isAodai;
  g.hoodieHood.visible = isHoodie;
  if(g.hoodieHoodMat) g.hoodieHoodMat.color.set(a.topColor || uniformAccents.hoodie);
  g.aodaiPanels.visible = isAodai;
  if(g.aodaiMat) g.aodaiMat.color.set(a.topColor || '#f5f7fb');
  g.vestTie.visible = isVest;

  // Hair variations
  const showSides = female || a.hair === 'long' || a.hair === 'pony';
  for(const lock of actor.hairParts.sideLocks){
    lock.visible = showSides;
    const s = lock.userData.sideSign || 1;
    lock.scale.set(s, female && a.hair === 'short' ? 0.68 : 1, 1);
  }
  actor.hairParts.longMesh.visible = a.hair === 'long';
  actor.hairParts.ponyGroup.visible = a.hair === 'pony';

  // 3D Accessories
  const acc = actor.accessories;
  acc.glasses.visible = a.accessory === 'glasses';
  acc.cap.visible = a.accessory === 'cap';
  acc.headphones.visible = a.accessory === 'headphones';
  acc.backpack.visible = a.accessory === 'backpack';
  acc.scarf.visible = a.accessory === 'scarf';
}

export function updateCharacterAppearance(actor, avatar, mixamoSystem = null){
  if(!actor) return;
  applyClassicAppearance(actor, avatar);
  if(actor.mixamo && mixamoSystem?.updateAvatarStyle){
    mixamoSystem.updateAvatarStyle(actor.mixamo, actor.outfit);
  }
}

export function createCharacter(T, player, root, scene, mixamoSystem = null, specialFactory = null, giConfig = null, mixamoMotion = null){
  if(specialFactory) specialItemsFactory = specialFactory;
  const outfit = normalizeAvatar(player.avatar ?? avatarDefaults);
  const skinHex = skinTones[outfit.skin] ?? '#ffd9c3';
  const hairHex = hairTones[outfit.hairColor] ?? '#3b2f2f';
  const female = outfit.gender === 'female';
  const uniform = outfit.uniform ?? 'shirt';
  const isSport = uniform === 'sport';

  const {
    torsoGeo, headGeo, upperArmGeo, forearmGeo, thighGeo, shinGeo,
    capMale, capFemale, fringeMale, fringeFemale, sideLock, ponyGeo, longGeo
  } = getSharedGeos(T);

  const skinMat    = new T.MeshPhysicalMaterial({color:skinHex, roughness:0.58, sheen:0.26, sheenRoughness:0.68, sheenColor:0xffd4c2});
  const faceOpenT  = getFaceTexture(T, skinHex, hairHex, female, false);
  const faceBlinkT = getFaceTexture(T, skinHex, hairHex, female, true);
  const faceMat    = new T.MeshPhysicalMaterial({map:faceOpenT, roughness:0.56, sheen:0.22, sheenRoughness:0.70, sheenColor:0xffd4c2});
  const hairMat    = new T.MeshPhysicalMaterial({color:hairHex, roughness:0.48, clearcoat:0.22, clearcoatRoughness:0.46});
  const capMat     = new T.MeshPhysicalMaterial({color:hairHex, roughness:0.48, clearcoat:0.22, clearcoatRoughness:0.46, vertexColors:true});
  const torsoMat   = new T.MeshPhysicalMaterial({map:getTorsoTexture(T, uniform, outfit.topColor), roughness:0.80, sheen:0.35, sheenRoughness:0.78, sheenColor:0xf8fafc});
  const sleeveMat  = new T.MeshPhysicalMaterial({map:getSleeveTexture(T, uniform, outfit.topColor), roughness:0.80, sheen:0.30, sheenRoughness:0.78});
  const pantsMat   = new T.MeshPhysicalMaterial({color:isSport ? 0xffffff : 0x24324d, map:isSport ? getPantsTexture(T, outfit.bottomColor) : null, roughness:0.82, sheen:0.25, sheenRoughness:0.82});
  const shoeMat    = new T.MeshStandardMaterial({color:0xf4f6f9, roughness:0.44});
  const shadeMat   = new T.MeshStandardMaterial({color:0x9aa4b2, roughness:0.54});
  const soleMat    = new T.MeshStandardMaterial({color:0x222736, roughness:0.82});
  const accentMat  = new T.MeshStandardMaterial({color:outfit.topColor || uniformAccents[uniform] || '#e9eaf2', roughness:0.65});
  const whiteMat   = new T.MeshStandardMaterial({color:0xf5f7fa, roughness:0.50});
  const metalMat   = new T.MeshPhysicalMaterial({color:0xd8dfe6, metalness:0.88, roughness:0.18, clearcoat:0.4});
  const packMat    = new T.MeshStandardMaterial({color:female ? 0x2f4b6e : 0x273242, roughness:0.84});
  const packZipMat = new T.MeshStandardMaterial({color:0xd4a954, metalness:0.65, roughness:0.32});

  const body = new T.Group();
  scene.add(body);
  const rig = new T.Group();
  const bikeTilt = new T.Group();
  body.add(bikeTilt);
  bikeTilt.add(rig);

  function addM(geo, material, x, y, z, parent, shadow = true){
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m); return m;
  }

  function joint(name, parent, x = 0, y = 0, z = 0){
    const bone = new T.Bone();
    bone.name = name; bone.position.set(x, y, z); parent.add(bone);
    return bone;
  }

  const pelvis = joint('pelvis', rig, 0, hipHeight);
  const torso = joint('spine_01', pelvis);
  const shirt = addM(torsoGeo, torsoMat, 0, 0, 0, torso);
  if(female) shirt.scale.x = .94;
  const waist = addM(new T.SphereGeometry(.153, 20, 12), pantsMat, 0, .032, 0, torso);
  waist.scale.set(1, .49, .74);

  // Backpack accessory (cặp sách học sinh) on the back
  const backpack = new T.Group();
  backpack.position.set(0, .23, -.165);
  torso.add(backpack);
  const packMain = addM(new T.CapsuleGeometry(.105, .13, 6, 12), packMat, 0, 0, 0, backpack);
  packMain.scale.set(1.12, 1.0, .62);
  const packPocket = addM(new T.BoxGeometry(.16, .11, .04), packMat, 0, -.045, -.058, backpack, false);
  packPocket.position.z = -.056;
  addM(new T.BoxGeometry(.14, .012, .014), packZipMat, 0, .012, -.074, backpack, false);
  for(const sx of [-1, 1]){
    addM(new T.BoxGeometry(.032, .25, .020), packMat, sx * .095, .05, .12, backpack, false);
  }

  // Scarf accessory
  const scarf = new T.Group();
  scarf.position.set(0, .422, .01);
  torso.add(scarf);
  const scarfMat = new T.MeshStandardMaterial({color:0xc4353f, roughness:0.86});
  const scarfTrimMat = new T.MeshStandardMaterial({color:0xf4d58d, roughness:0.78});
  const scarfRing = addM(new T.TorusGeometry(.084, .026, 8, 20), scarfMat, 0, 0, 0, scarf, false);
  scarfRing.rotation.x = Math.PI / 2;
  const scarfTail = addM(new T.BoxGeometry(.058, .20, .022), scarfMat, .042, -.10, .118, scarf, false);
  scarfTail.rotation.set(-.14, 0, -.10);
  const scarfStripe = addM(new T.BoxGeometry(.060, .022, .024), scarfTrimMat, .050, -.165, .128, scarf, false);
  scarfStripe.rotation.set(-.14, 0, -.10);

  // Neck + collars + 3D outfit parts
  addM(new T.CapsuleGeometry(.045, .035, 6, 12), skinMat, 0, .45, 0, torso);

  const roundCollar = addM(new T.TorusGeometry(.068, .014, 8, 20), accentMat, 0, .423, .007, torso, false);
  roundCollar.rotation.x = Math.PI / 2;

  const shirtCollars = new T.Group();
  torso.add(shirtCollars);
  const collarGeo = new T.BoxGeometry(.054, .057, .021);
  for(const side of [-1, 1]){
    const collar = addM(collarGeo, whiteMat, side * .034, .398, .071, shirtCollars, false);
    collar.rotation.set(.29, side * .19, side * .40);
  }

  const mandarinCollar = addM(new T.CylinderGeometry(.066, .070, .042, 16, 1, true), accentMat, 0, .432, .005, torso, false);
  mandarinCollar.material.side = T.DoubleSide;

  // Hoodie draped hood behind neck
  const hoodieHood = new T.Group();
  hoodieHood.position.set(0, .385, -.098);
  torso.add(hoodieHood);
  const hoodieHoodMat = new T.MeshStandardMaterial({color:uniformAccents.hoodie, roughness:0.84});
  const hoodMesh = addM(new T.SphereGeometry(.108, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), hoodieHoodMat, 0, 0, 0, hoodieHood);
  hoodMesh.rotation.x = -Math.PI * 0.38;
  hoodMesh.scale.set(1.12, 0.88, 1.0);

  // Áo dài flowing lower tunic panels (front & back tà áo)
  const aodaiPanels = new T.Group();
  torso.add(aodaiPanels);
  const aodaiMat = new T.MeshPhysicalMaterial({color:0xf5f7fb, roughness:0.64, sheen:0.35, sheenColor:0xffffff, side:T.DoubleSide});
  const frontPanel = addM(new T.BoxGeometry(.25, .36, .024), aodaiMat, 0, -.15, .102, aodaiPanels);
  frontPanel.rotation.x = -0.06;
  const backPanel = addM(new T.BoxGeometry(.26, .37, .024), aodaiMat, 0, -.155, -.102, aodaiPanels);
  backPanel.rotation.x = 0.06;

  // Vest layered tie
  const vestTie = new T.Group();
  torso.add(vestTie);
  const tieMat = new T.MeshStandardMaterial({color:0x8d1d31, roughness:0.65});
  const tieKnot = addM(new T.BoxGeometry(.032, .032, .022), tieMat, 0, .376, .122, vestTie, false);
  tieKnot.rotation.z = Math.PI / 4;
  addM(new T.BoxGeometry(.030, .145, .016), tieMat, 0, .295, .135, vestTie, false);

  const head = joint('head', torso, 0, (bindPose.head[1] - bindPose.pelvis[1]) * rigScale - .03);
  head.scale.setScalar(.94);
  addM(headGeo, faceMat, 0, .25, 0, head);
  const earGeo = new T.SphereGeometry(.037, 14, 10);
  for(const side of [-1, 1]){
    const ear = addM(earGeo, skinMat, side * .219, .232, -.008, head, false);
    ear.scale.set(.61, 1.02, .73);
  }
  addM(female ? capFemale : capMale, capMat, 0, .25, 0, head);
  addM(female ? fringeFemale : fringeMale, hairMat, 0, 0, 0, head, false);

  const hairDynamic = new T.Group();
  head.add(hairDynamic);
  const sideLocks = [];
  for(const side of [-1, 1]){
    const lock = addM(sideLock, hairMat, side * .204, .265, .066, head, false);
    lock.rotation.z = side * .09;
    lock.userData.sideSign = side;
    sideLocks.push(lock);
  }
  const longGroup = new T.Group();
  longGroup.position.set(0, .192, -.172);
  hairDynamic.add(longGroup);
  const longMesh = addM(longGeo, hairMat, 0, 0, 0, longGroup);

  const ponyGroup = new T.Group();
  ponyGroup.position.set(female ? .068 : .031, female ? .376 : .341, -.215);
  hairDynamic.add(ponyGroup);
  const tie = addM(new T.TorusGeometry(.046, .010, 8, 16), accentMat, 0, -.013, -.018, ponyGroup, false);
  tie.rotation.x = .51;
  addM(ponyGeo, hairMat, 0, -.016, -.017, ponyGroup);

  // Head 3D accessories (glasses, baseball cap, headphones)
  const glasses = new T.Group();
  glasses.position.set(0, .268, .212);
  head.add(glasses);
  const glassesFrameMat = new T.MeshStandardMaterial({color:0x1a2030, roughness:0.32, metalness:0.55});
  const lensMat = new T.MeshPhysicalMaterial({color:0x9bdcff, transparent:true, opacity:0.34, roughness:0.12});
  for(const sx of [-1, 1]){
    addM(new T.BoxGeometry(.088, .054, .014), glassesFrameMat, sx * .062, 0, 0, glasses, false);
    addM(new T.BoxGeometry(.074, .040, .008), lensMat, sx * .062, 0, .004, glasses, false);
    addM(new T.BoxGeometry(.010, .012, .20), glassesFrameMat, sx * .108, .008, -.10, glasses, false);
  }
  addM(new T.BoxGeometry(.038, .012, .014), glassesFrameMat, 0, .006, 0, glasses, false);

  const cap = new T.Group();
  cap.position.set(0, .385, -.008);
  head.add(cap);
  const capBodyMat = new T.MeshStandardMaterial({color:0x24539c, roughness:0.72});
  const capCrown = addM(new T.SphereGeometry(.248, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), capBodyMat, 0, 0, 0, cap);
  capCrown.scale.set(0.98, 0.88, 1.04);
  const capBrim = addM(new T.CylinderGeometry(.252, .258, .022, 16, 1, false, -Math.PI * 0.34, Math.PI * 0.68), capBodyMat, 0, .018, .095, cap, false);
  capBrim.rotation.x = 0.08;
  addM(new T.SphereGeometry(.024, 8, 6), whiteMat, 0, .218, 0, cap, false);

  const headphones = new T.Group();
  headphones.position.set(0, .248, -.008);
  head.add(headphones);
  const hpBandMat = new T.MeshStandardMaterial({color:0x1d2536, roughness:0.42, metalness:0.35});
  const hpPadMat = new T.MeshStandardMaterial({color:0x2d3748, roughness:0.80});
  const hpAccentMat = new T.MeshStandardMaterial({color:0x35d6c5, emissive:0x13635c, emissiveIntensity:0.45, roughness:0.35});
  addM(new T.TorusGeometry(.252, .024, 8, 22, Math.PI), hpBandMat, 0, .042, 0, headphones, false);
  for(const sx of [-1, 1]){
    const cup = addM(new T.CylinderGeometry(.078, .078, .052, 14), hpBandMat, sx * .248, -.01, 0, headphones, false);
    cup.rotation.z = Math.PI / 2;
    const pad = addM(new T.CylinderGeometry(.070, .070, .028, 14), hpPadMat, sx * .224, -.01, 0, headphones, false);
    pad.rotation.z = Math.PI / 2;
    const ring = addM(new T.TorusGeometry(.054, .010, 6, 16), hpAccentMat, sx * .276, -.01, 0, headphones, false);
    ring.rotation.y = Math.PI / 2;
  }

  const arms = [], elbows = [], hips = [], knees = [], feet = [], forearmMeshes = [];
  let rightWrist = null;
  for(const side of [-1, 1]){
    const suffix = side < 0 ? '_r' : '_l';
    const shoulderX = (female ? 1.27 : 1.39) * bindPose.shoulder[0] * rigScale;
    const shoulderY = (bindPose.shoulder[1] - bindPose.pelvis[1]) * rigScale;
    const clavicleX = bindPose.clavicle[0] * rigScale;
    const clavicle = joint('clavicle' + suffix, torso, side * clavicleX, shoulderY + .02);
    const shoulder = joint('upperarm' + suffix, clavicle, side * (shoulderX - clavicleX), -.02);
    addM(new T.SphereGeometry(.052, 14, 10), sleeveMat, 0, 0, 0, shoulder);
    addM(upperArmGeo, sleeveMat, 0, -upperArmLength * .5, 0, shoulder);
    const elbow = joint('lowerarm' + suffix, shoulder, 0, -upperArmLength);
    const forearmMat = isSport ? skinMat : sleeveMat;
    const elbowCap = addM(new T.SphereGeometry(.038, 12, 10), forearmMat, 0, 0, 0, elbow, false);
    const foreMesh = addM(forearmGeo, forearmMat, 0, -forearmLength * .5, 0, elbow);
    forearmMeshes.push(elbowCap, foreMesh);
    const wrist = joint('hand' + suffix, elbow, 0, -forearmLength);
    if(side < 0) rightWrist = wrist;
    const hand = addM(new T.SphereGeometry(.037, 12, 10), skinMat, 0, -.014, .007, wrist, false);
    hand.scale.set(.93, 1.15, .84);
    arms.push(shoulder); elbows.push(elbow);

    const hip = joint('thigh' + suffix, pelvis, side * bindPose.thigh[0] * rigScale);
    addM(thighGeo, pantsMat, 0, -thighLength * .5, 0, hip);
    const knee = joint('calf' + suffix, hip, 0, -thighLength);
    addM(new T.SphereGeometry(.049, 12, 10), pantsMat, 0, 0, 0, knee, false);
    addM(shinGeo, pantsMat, 0, -shinLength * .5, 0, knee);
    const foot = joint('foot' + suffix, knee, 0, -shinLength);
    const shoeUpper = addM(new T.CapsuleGeometry(.064, .095, 8, 14), shoeMat, 0, .012, .042, foot);
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.scale.set(.96, 1.04, .70);
    const toeCap = addM(new T.SphereGeometry(.051, 12, 10), shadeMat, 0, 0, .096, foot, false);
    toeCap.scale.set(1, .45, .76);
    const outsole = addM(new T.CapsuleGeometry(.066, .102, 8, 14), soleMat, 0, .025 - footHeight, .042, foot);
    outsole.rotation.x = Math.PI / 2;
    outsole.scale.set(1.03, 1, .39);
    hips.push(hip); knees.push(knee); feet.push(foot);
  }

  // --- 5. XE ĐẠP HỌC SINH 3D CHI TIẾT ---
  const bikeGroup = new T.Group();
  const frameMat = new T.MeshPhysicalMaterial({color:female ? 0x2d8a84 : 0x256cc2, metalness:0.55, roughness:0.26, clearcoat:0.75, clearcoatRoughness:0.18});
  const tireMat  = new T.MeshStandardMaterial({color:0x1b1f26, roughness:0.88});
  const basketMat = new T.MeshStandardMaterial({color:0x303945, metalness:0.60, roughness:0.42});
  const gripMat  = new T.MeshStandardMaterial({color:0x242830, roughness:0.90});
  const headLensMat = new T.MeshStandardMaterial({color:0xfff9e2, emissive:0xffe9a8, emissiveIntensity:0.1, roughness:0.15});
  const tailLightMat = new T.MeshStandardMaterial({color:0xb81e24, emissive:0xff2828, emissiveIntensity:0.0, roughness:0.25});

  function buildWheel(zPos){
    const wg = new T.Group();
    wg.position.set(0, 0.30, zPos);
    const tire = new T.Mesh(new T.TorusGeometry(0.30, 0.036, 10, 24), tireMat);
    tire.rotation.y = Math.PI / 2; tire.castShadow = true; wg.add(tire);
    const rim = new T.Mesh(new T.TorusGeometry(0.268, 0.014, 8, 22), metalMat);
    rim.rotation.y = Math.PI / 2; wg.add(rim);
    const hub = new T.Mesh(new T.CylinderGeometry(0.026, 0.026, 0.075, 10), metalMat);
    hub.rotation.z = Math.PI / 2; wg.add(hub);
    const spokeGeo = new T.CylinderGeometry(0.0045, 0.0045, 0.52, 4);
    for(let s = 0; s < 6; s++){
      const sp = new T.Mesh(spokeGeo, metalMat);
      sp.rotation.x = s * Math.PI / 6;
      wg.add(sp);
    }
    bikeGroup.add(wg);
    return wg;
  }
  const wFront = buildWheel( 0.54);
  const wBack  = buildWheel(-0.54);

  for(const zPos of [0.54, -0.54]){
    const guard = new T.Mesh(new T.TorusGeometry(0.335, 0.018, 6, 14, Math.PI * 0.72), metalMat);
    guard.rotation.y = Math.PI / 2;
    guard.rotation.z = Math.PI * 0.14;
    guard.position.set(0, 0.30, zPos);
    bikeGroup.add(guard);
  }

  const addTube = (p1, p2, r, m = frameMat) => {
    const a = new T.Vector3(...p1), b = new T.Vector3(...p2);
    const len = a.distanceTo(b);
    const cyl = new T.Mesh(new T.CylinderGeometry(r, r, len, 8), m);
    cyl.position.copy(a).add(b).multiplyScalar(0.5);
    cyl.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    cyl.castShadow = true;
    bikeGroup.add(cyl);
    return cyl;
  };
  addTube([0, 0.62, -0.18], [0, 0.74,  0.40], 0.020);
  addTube([0, 0.30, -0.06], [0, 0.70,  0.41], 0.022);
  addTube([0, 0.30, -0.06], [0, 0.66, -0.18], 0.021);
  addTube([0, 0.66, -0.18], [0, 0.76, -0.21], 0.014, metalMat);
  for(const sx of [-0.042, 0.042]){
    addTube([sx, 0.30, -0.06], [sx, 0.30, -0.54], 0.012);
    addTube([sx, 0.60, -0.16], [sx, 0.30, -0.54], 0.011);
    addTube([sx, 0.68,  0.42], [sx, 0.30,  0.54], 0.013);
  }
  addTube([0, 0.64, 0.43], [0, 0.87, 0.38], 0.020, metalMat);
  const bar = addM(new T.CylinderGeometry(0.015, 0.015, 0.50, 10), metalMat, 0, 0.87, 0.38, bikeGroup);
  bar.rotation.z = Math.PI / 2;
  for(const sx of [-0.22, 0.22]){
    const grip = addM(new T.CylinderGeometry(0.020, 0.020, 0.11, 8), gripMat, sx, 0.87, 0.38, bikeGroup, false);
    grip.rotation.z = Math.PI / 2;
  }
  const saddle = addM(new T.CapsuleGeometry(0.056, 0.13, 6, 12), soleMat, 0, 0.77, -0.21, bikeGroup);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.15, 1.0, 0.55);
  addM(new T.BoxGeometry(0.16, 0.022, 0.34), metalMat, 0, 0.64, -0.52, bikeGroup, false);
  addM(new T.BoxGeometry(0.045, 0.032, 0.022), tailLightMat, 0, 0.635, -0.70, bikeGroup, false);

  const basket = new T.Group();
  basket.position.set(0, 0.72, 0.56);
  bikeGroup.add(basket);
  addM(new T.BoxGeometry(0.26, 0.016, 0.20), basketMat, 0, -0.09, 0, basket, false);
  for(const by of [-0.02, 0.06]){
    addM(new T.BoxGeometry(0.28, 0.012, 0.012), basketMat, 0, by,  0.10, basket, false);
    addM(new T.BoxGeometry(0.28, 0.012, 0.012), basketMat, 0, by, -0.10, basket, false);
    addM(new T.BoxGeometry(0.012, 0.012, 0.20), basketMat, -0.14, by, 0, basket, false);
    addM(new T.BoxGeometry(0.012, 0.012, 0.20), basketMat,  0.14, by, 0, basket, false);
  }
  for(const bx of [-0.14, -0.05, 0.05, 0.14]){
    addM(new T.BoxGeometry(0.010, 0.18, 0.010), basketMat, bx, -0.01,  0.10, basket, false);
    addM(new T.BoxGeometry(0.010, 0.18, 0.010), basketMat, bx, -0.01, -0.10, basket, false);
  }

  const lampBody = addM(new T.CylinderGeometry(0.036, 0.028, 0.08, 10), metalMat, 0, 0.61, 0.50, bikeGroup, false);
  lampBody.rotation.x = Math.PI / 2;
  addM(new T.CircleGeometry(0.034, 12), headLensMat, 0, 0.61, 0.542, bikeGroup, false);
  const beamGeo = new T.ConeGeometry(0.85, 4.2, 16, 1, true);
  beamGeo.translate(0, -2.1, 0);
  beamGeo.rotateX(-Math.PI / 2 + 0.16);
  const beamMat = new T.MeshBasicMaterial({
    color:0xfff0b8, transparent:true, opacity:0.0,
    blending:T.AdditiveBlending, depthWrite:false, side:T.DoubleSide
  });
  const headBeam = new T.Mesh(beamGeo, beamMat);
  headBeam.position.set(0, 0.61, 0.55);
  headBeam.visible = false;
  bikeGroup.add(headBeam);

  const crank = addM(new T.CylinderGeometry(0.075, 0.075, 0.014, 14), metalMat, 0.038, 0.30, -0.06, bikeGroup, false);
  crank.rotation.z = Math.PI / 2;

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
  classicHandMount.position.set(0, -0.022, 0.012);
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
    forearmMeshes,
    mats: {skinMat, faceMat, hairMat, capMat, torsoMat, sleeveMat, pantsMat, accentMat},
    garmentParts: {roundCollar, shirtCollars, mandarinCollar, hoodieHood, hoodieHoodMat, aodaiPanels, aodaiMat, vestTie},
    hairParts: {sideLocks, longMesh, ponyGroup},
    accessories: {glasses, cap, headphones, backpack, scarf},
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
    tankRecoil: 0,
    faceMat, faceOpenT, faceBlinkT, blinkTimer: 2.5 + Math.random() * 2.5, isBlinking: false,
    bike:{group:bikeGroup, wheels:[wFront, wBack], tilt:bikeTilt, pitch:0, headLensMat, tailLightMat, headBeam, beamMat},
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
  actor.rig.position.y = 0;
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
export function updateCharacter(actor, p, {isMe, first, dt, t, camera, projected, findSeat, getSurfaceY, nightAmt = 0, isNight = nightAmt > 0.25, avatarStyle = 'classic', mixamoSystem = null, mixamoMotion = null, specialFactory = null, T = null, turnRate: extTurnRate, accel: extAccel, viewWidth = 0, viewHeight = 0}){
  const {body, rig, pelvis, torso, head, hairDynamic, hips, knees, feet, arms, elbows, bike, label} = actor;
  const Three = T || actor._T;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
  if(actor.akRecoil > 0) actor.akRecoil = Math.max(0, actor.akRecoil - safeDt * 7.5);
  if(actor.tankRecoil > 0) actor.tankRecoil = Math.max(0, actor.tankRecoil - safeDt * 2.4);

  // Sync live avatar outfit/colors/accessories if changed with same gender
  if(p.avatar){
    const nextKey = getAvatarKey(p.avatar);
    if(nextKey !== actor.avatarKey && (p.avatar.gender || 'male') === actor.outfit?.gender){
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
      actor.faceMat.map = actor.isBlinking ? actor.faceBlinkT : actor.faceOpenT;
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
  } else if(moving){
    const desired = isMe && p.facing !== undefined ? p.facing : Math.atan2(dx, dz);
    let diff = desired - actor.yaw;
    while(diff >  Math.PI) diff -= Math.PI * 2;
    while(diff < -Math.PI) diff += Math.PI * 2;
    lamboSteer = clamp(diff * 1.6, -0.45, 0.45);
    const turnGain = onLambo ? 11 : onTank ? 8.5 : 14;
    actor.yaw += diff * Math.min(1, safeDt * turnGain);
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
  }
  const beamOn = onBike && nightAmt > 0.18;
  bike.headLensMat.emissiveIntensity = beamOn ? 2.8 * nightAmt : 0.08;
  bike.tailLightMat.emissiveIntensity = beamOn ? 1.8 * nightAmt : 0.0;
  bike.headBeam.visible = beamOn;
  if(beamOn) bike.beamMat.opacity = Math.min(0.24, nightAmt * 0.24);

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
      actor.mixamo.group.position.y = p.seated ? Math.max(-0.22, (seating?.height ?? 0.50) - 0.52) : onBike ? 0.24 : 0;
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

      const retargeted = Boolean(
        !onBike &&
        mixamoMotion &&
        actor.mixamoMotion &&
        mixamoMotion.updateAndApply(actor.mixamoMotion, actor, {
          speed: velocity,
          grounded: !inAir,
          vy,
          seated: Boolean(p.seated),
          seatHeight: seating?.height,
          emote: emote ? p.emote : null,
          held: p.held,
          turnRate: actor.gait.turnRate,
          accel: computedAccel,
          dt: safeDt
        })
      );

      if(retargeted){
        actor.wasRetargeting = true;
        if((p.held === 'ak47' || p.held === 'lighter') && !emote && !p.seated){
          const walkBob = moving ? Math.sin(actor.phase) * 0.065 * gait.moveBlend : Math.sin(t * 2.0) * 0.015;
          const targetArmX = (p.held === 'ak47' ? -0.48 : -0.52) + walkBob;
          const targetArmZ = p.held === 'ak47' ? -0.14 : -0.18;
          const targetElbowX = p.held === 'ak47' ? -0.88 : -0.86;
          arms[0].rotation.x = damp(arms[0].rotation.x, targetArmX, 16, safeDt);
          arms[0].rotation.y = damp(arms[0].rotation.y, 0, 16, safeDt);
          arms[0].rotation.z = damp(arms[0].rotation.z, targetArmZ, 16, safeDt);
          elbows[0].rotation.x = damp(elbows[0].rotation.x, targetElbowX, 16, safeDt);
          elbows[0].rotation.y = damp(elbows[0].rotation.y, 0, 16, safeDt);
          elbows[0].rotation.z = damp(elbows[0].rotation.z, 0, 16, safeDt);
        }
      } else {
        if(actor.wasRetargeting) resetClassicRigQuaternions(actor);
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
          rigY = (seating?.height ?? .50) + hipPadding - hipHeight;
          torsoX = -0.04 + Math.sin(t * 1.8) * 0.015;
          headY = Math.sin(t * 0.9) * 0.10;
          headX = 0.03;
          for(let i = 0; i < 2; i++){
            const s = i === 0 ? -1 : 1;
            hipX[i] = -1.55; kneeX[i] = 1.49;
            armX[i] = -0.42; armZ[i] = s * 0.20; elbowX[i] = -0.45;
          }
        } else if(onBike){
          rigY = .72 - hipHeight;
          torsoX = .24 + tilt * .28;
          headX = -.18 + tilt * .41;
          for(let i = 0; i < 2; i++){
            const s = i === 0 ? -1 : 1;
            const ped = moving ? Math.sin(actor.phase * 1.1 + i * Math.PI) : (i ? 0.3 : -0.3);
            hipX[i] = -1.22 + ped * 0.27;
            kneeX[i] = 1.68 - ped * 0.28;
            footX[i] = 0.18 - ped * 0.16;
            armX[i] = -1.02; armZ[i] = s * 0.18; elbowX[i] = -0.22;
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

        if((p.held === 'ak47' || p.held === 'lighter') && !emote && !p.seated && !onBike){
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
      }
    }
  }

  // Lazy-create, mount, and update handheld 3D props (ak47, lighter)
  const heldItem = (!inClosedVehicle && !(first && isMe) && (p.held === 'ak47' || p.held === 'lighter')) ? p.held : null;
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
    const targetMount = usingMixamoMount ? actor.mixamoHandMount : actor.classicHandMount;
    const prop = actor.props[heldItem];
    if(prop.group.parent !== targetMount) targetMount.add(prop.group);
    prop.group.visible = true;
    if(heldItem === 'ak47'){
      if(usingMixamoMount){
        prop.group.position.set(0.024, 0.068, -0.015);
        prop.group.rotation.set(-2.8725, 0.9739, -0.2243);
      } else {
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
      } else {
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
        : (rig.position.y + pelvis.position.y + head.position.y + .61);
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
