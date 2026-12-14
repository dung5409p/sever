import {createAdminBadge} from '/social-tools.js';
import {cohortCode} from '/school.js';
import {seatProfile} from '/campus.js';
import {avatarDefaults, skinTones, hairTones, uniformAccents} from '/student.js';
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

  // Warm skin base with soft chin/jaw shading
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 256, 128);
  const chinGrad = ctx.createLinearGradient(0, 84, 0, 128);
  chinGrad.addColorStop(0, 'rgba(112,56,48,0)');
  chinGrad.addColorStop(1, 'rgba(112,56,48,0.14)');
  ctx.fillStyle = chinGrad;
  ctx.fillRect(0, 84, 256, 44);

  // Expressive eyes, eyebrows, blush
  for(const cx of [112, 144]){
    const side = cx < 128 ? -1 : 1;
    // Eyebrow
    ctx.strokeStyle = hairHex;
    ctx.lineWidth = female ? 2.6 : 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 8, 56 + (female ? 1 : 0));
    ctx.quadraticCurveTo(cx, 52.5, cx + 8, 55.5);
    ctx.stroke();

    // Soft cheek blush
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
      // Sclera
      ctx.fillStyle = '#fffaf4';
      ctx.beginPath(); ctx.ellipse(cx, 69, 7.6, female ? 7.8 : 6.8, 0, 0, Math.PI * 2); ctx.fill();
      // Iris gradient
      const iris = ctx.createRadialGradient(cx, 70, 1, cx, 69, 6.2);
      iris.addColorStop(0, '#2a1b24');
      iris.addColorStop(0.55, '#4c3234');
      iris.addColorStop(1, '#7c5442');
      ctx.fillStyle = iris;
      ctx.beginPath(); ctx.ellipse(cx, 69.5, 5.5, female ? 6.4 : 5.6, 0, 0, Math.PI * 2); ctx.fill();
      // Pupil
      ctx.fillStyle = '#1b1118';
      ctx.beginPath(); ctx.arc(cx, 70, 2.7, 0, Math.PI * 2); ctx.fill();
      // Upper lash line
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
      // Eye specular catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx - 2.2, 66.5, 2.0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,244,230,0.75)';
      ctx.beginPath(); ctx.arc(cx + 2.4, 72.5, 1.0, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Subtle nose bridge shadow
  ctx.fillStyle = 'rgba(116,60,52,0.34)';
  ctx.beginPath(); ctx.ellipse(128, 78, 1.8, 2.6, 0, 0, Math.PI * 2); ctx.fill();

  // Warm gentle smile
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
function getTorsoTexture(T, uniform){
  const key = `pbr_torso_v2|${uniform}`;
  if(texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');

  // Nền vải cotton trắng tinh khôi #F3F5F8 + sợi vải mịn
  ctx.fillStyle = '#f3f5f8'; ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(130,145,165,0.035)';
  for(let y = 0; y < 512; y += 4) ctx.fillRect(0, y, 512, 1);
  for(let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1, 512);

  // Đổ bóng nếp áo mềm ở hai bên sườn & chân áo
  for(const sx of [128, 384]){
    const sg = ctx.createLinearGradient(sx - 44, 0, sx + 44, 0);
    sg.addColorStop(0, 'rgba(148,158,174,0)');
    sg.addColorStop(0.5, 'rgba(148,158,174,0.24)');
    sg.addColorStop(1, 'rgba(148,158,174,0)');
    ctx.fillStyle = sg; ctx.fillRect(sx - 44, 40, 88, 472);
  }
  const hemG = ctx.createLinearGradient(0, 435, 0, 512);
  hemG.addColorStop(0, 'rgba(148,158,174,0)');
  hemG.addColorStop(1, 'rgba(148,158,174,0.34)');
  ctx.fillStyle = hemG; ctx.fillRect(0, 435, 512, 77);

  const cx = 256;
  if(uniform === 'jacket'){
    // ÁO KHOÁC MÙA ĐÔNG THPT NGUYỄN TRÃI (Thân TRẮNG, khóa kéo đỏ đô, cổ đứng đỏ đô, 2 túi chéo đỏ đô, bo gấu đỏ đô)
    ctx.fillStyle = '#7a1f35'; ctx.fillRect(0, 0, 512, 66);
    ctx.fillStyle = '#7a1f35'; ctx.fillRect(cx - 12, 48, 24, 464);
    ctx.strokeStyle = '#4e1120'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx, 54); ctx.lineTo(cx, 512); ctx.stroke();
    ctx.fillStyle = '#e5e9f1';
    for(let y = 84; y < 475; y += 18) ctx.fillRect(cx - 2.5, y, 5, 6);
    ctx.fillStyle = '#e5e9f0';
    ctx.beginPath(); ctx.moveTo(cx - 12, 66); ctx.lineTo(cx - 52, 66); ctx.lineTo(cx - 12, 134); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 12, 66); ctx.lineTo(cx + 52, 66); ctx.lineTo(cx + 12, 134); ctx.fill();
    for(const side of [-1, 1]){
      ctx.save();
      ctx.translate(cx + side * 64, 360);
      ctx.rotate(side * 0.28);
      ctx.fillStyle = '#7a1f35'; ctx.fillRect(-8, -46, 16, 92);
      ctx.strokeStyle = '#4e1220'; ctx.lineWidth = 2; ctx.strokeRect(-8, -46, 16, 92);
      ctx.restore();
    }
    ctx.fillStyle = '#7a1f35'; ctx.fillRect(0, 474, 512, 38);
    drawSchoolLogo(ctx, cx + 58, 194, 54);
  } else if(uniform === 'sport'){
    // ÁO THỂ DỤC (Thân TRẮNG, cổ & cầu vai raglan XANH #0A63B7)
    ctx.fillStyle = '#0a63b7'; ctx.fillRect(0, 0, 512, 108);
    ctx.beginPath(); ctx.moveTo(cx - 52, 104); ctx.lineTo(cx - 175, 195); ctx.lineTo(cx - 175, 0); ctx.lineTo(cx - 52, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 52, 104); ctx.lineTo(cx + 175, 195); ctx.lineTo(cx + 175, 0); ctx.lineTo(cx + 52, 0); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 12, 92, 24, 102);
    ctx.strokeStyle = '#0a63b7'; ctx.lineWidth = 4; ctx.strokeRect(cx - 12, 92, 24, 102);
    ctx.fillStyle = '#084b8c';
    ctx.beginPath(); ctx.arc(cx, 128, 5, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, 164, 5, 0, Math.PI*2); ctx.fill();
    drawSchoolLogo(ctx, cx + 58, 200, 52);
  } else {
    // SƠ MI TRẮNG HỌC SINH (Ve cổ bẻ, nẹp cúc giữa, hàng cúc + túi ngực gắn Logo 1965)
    ctx.fillStyle = '#e4e9f1'; ctx.fillRect(cx - 12, 56, 24, 456);
    ctx.strokeStyle = '#9aa4b2'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - 12, 64); ctx.lineTo(cx - 12, 512); ctx.moveTo(cx + 12, 64); ctx.lineTo(cx + 12, 512); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#828ea0'; ctx.lineWidth = 2.2;
    for(const by of [140, 224, 308, 392, 468]){
      ctx.beginPath(); ctx.arc(cx, by, 5.8, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#dde3ee';
    ctx.beginPath(); ctx.moveTo(cx, 102); ctx.lineTo(cx - 60, 50); ctx.lineTo(cx - 50, 134); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, 102); ctx.lineTo(cx + 60, 50); ctx.lineTo(cx + 50, 134); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#9aa4b2'; ctx.lineWidth = 2.5;
    ctx.strokeRect(cx + 28, 164, 60, 64);
    drawSchoolLogo(ctx, cx + 58, 196, 52);
  }

  const tex = crispTexture(T, c);
  texCache.set(key, tex);
  return tex;
}

function getSleeveTexture(T, uniform){
  const key = `pbr_sleeve_v2|${uniform}`;
  if(texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if(uniform === 'sport'){
    ctx.fillStyle = '#0a63b7'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#f2f4f7'; ctx.fillRect(0, 224, 256, 16);
  } else if(uniform === 'jacket'){
    ctx.fillStyle = '#f2f4f7'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#7a1f35';
    for(const cx of [64, 192]){
      ctx.fillRect(cx - 20, 0, 11, 256);
      ctx.fillRect(cx - 5,  0,  9, 256);
      ctx.fillRect(cx + 8,  0, 11, 256);
    }
    ctx.fillStyle = '#7a1f35'; ctx.fillRect(0, 226, 256, 30);
  } else {
    ctx.fillStyle = '#f3f5f8'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#dfe4ee'; ctx.fillRect(0, 224, 256, 32);
    ctx.strokeStyle = '#9aa4b2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 224); ctx.lineTo(256, 224); ctx.stroke();
  }
  const tex = crispTexture(T, c);
  texCache.set(key, tex);
  return tex;
}

function getPantsTexture(T){
  const key = 'pbr_pants_navy_v2';
  if(texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1f2647'; ctx.fillRect(0, 0, 256, 256);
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

export function createCharacter(T, player, root, scene, mixamoSystem = null, specialFactory = null){
  if(specialFactory) specialItemsFactory = specialFactory;
  const outfit = player.avatar ?? avatarDefaults;
  const skinHex = skinTones[outfit.skin] ?? '#ffd9c3';
  const hairHex = hairTones[outfit.hairColor] ?? '#3b2f2f';
  const female = outfit.gender === 'female';
  const uniform = outfit.uniform ?? 'shirt';
  const isSport = uniform === 'sport';
  const isJacket = uniform === 'jacket';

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
  const torsoMat   = new T.MeshPhysicalMaterial({map:getTorsoTexture(T, uniform), roughness:0.80, sheen:0.35, sheenRoughness:0.78, sheenColor:0xf8fafc});
  const sleeveMat  = new T.MeshPhysicalMaterial({map:getSleeveTexture(T, uniform), roughness:0.80, sheen:0.30, sheenRoughness:0.78});
  const pantsMat   = new T.MeshPhysicalMaterial({color:isSport ? 0xffffff : 0x24324d, map:isSport ? getPantsTexture(T) : null, roughness:0.82, sheen:0.25, sheenRoughness:0.82});
  const shoeMat    = new T.MeshStandardMaterial({color:0xf4f6f9, roughness:0.44});
  const shadeMat   = new T.MeshStandardMaterial({color:0x9aa4b2, roughness:0.54});
  const soleMat    = new T.MeshStandardMaterial({color:0x222736, roughness:0.82});
  const accentMat  = new T.MeshStandardMaterial({color:uniformAccents[uniform] ?? '#e9eaf2', roughness:0.65});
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

  // Subtle school backpack (cặp sách học sinh) on the back
  const backpack = new T.Group();
  backpack.position.set(0, .23, -.165);
  torso.add(backpack);
  const packMain = addM(new T.CapsuleGeometry(.105, .13, 6, 12), packMat, 0, 0, 0, backpack);
  packMain.scale.set(1.12, 1.0, .62);
  const packPocket = addM(new T.BoxGeometry(.16, .11, .04), packMat, 0, -.045, -.058, backpack, false);
  packPocket.position.z = -.056;
  addM(new T.BoxGeometry(.14, .012, .014), packZipMat, 0, .012, -.074, backpack, false);

  addM(new T.CapsuleGeometry(.045, .035, 6, 12), skinMat, 0, .45, 0, torso);
  if(isSport || isJacket){
    const collar = addM(new T.TorusGeometry(.068, .014, 8, 20), accentMat, 0, .423, .007, torso, false);
    collar.rotation.x = Math.PI / 2;
  } else {
    const collarGeo = new T.BoxGeometry(.054, .057, .021);
    for(const side of [-1, 1]){
      const collar = addM(collarGeo, whiteMat, side * .034, .398, .071, torso, false);
      collar.rotation.set(.29, side * .19, side * .40);
    }
  }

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
  if(female || outfit.hair === 'long' || outfit.hair === 'pony'){
    for(const side of [-1, 1]){
      const lock = addM(sideLock, hairMat, side * .204, .265, .066, head, false);
      lock.rotation.z = side * .09;
      lock.scale.set(side, female && outfit.hair === 'short' ? .68 : 1, 1);
    }
    if(outfit.hair === 'long'){
      hairDynamic.position.set(0, .192, -.172);
      addM(longGeo, hairMat, 0, 0, 0, hairDynamic);
    } else if(outfit.hair === 'pony'){
      hairDynamic.position.set(female ? .068 : .031, female ? .376 : .341, -.215);
      const tie = addM(new T.TorusGeometry(.046, .010, 8, 16), accentMat, 0, -.013, -.018, hairDynamic, false);
      tie.rotation.x = .51;
      addM(ponyGeo, hairMat, 0, -.016, -.017, hairDynamic);
    }
  }

  const arms = [], elbows = [], hips = [], knees = [];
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
    addM(new T.SphereGeometry(.038, 12, 10), forearmMat, 0, 0, 0, elbow, false);
    addM(forearmGeo, forearmMat, 0, -forearmLength * .5, 0, elbow);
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
    hips.push(hip); knees.push(knee);
  }

  // --- 5. XE ĐẠP HỌC SINH 3D CHI TIẾT (KHUNG, NAN HOA, GIỎ XE, ĐÈN PHA BAN ĐÊM) ---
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

  // Mudguards (chắn bùn trước & sau)
  for(const zPos of [0.54, -0.54]){
    const guard = new T.Mesh(new T.TorusGeometry(0.335, 0.018, 6, 14, Math.PI * 0.72), metalMat);
    guard.rotation.y = Math.PI / 2;
    guard.rotation.z = zPos > 0 ? Math.PI * 0.14 : Math.PI * 0.14;
    guard.position.set(0, 0.30, zPos);
    bikeGroup.add(guard);
  }

  // Multi-tube frame (top tube, down tube, seat tube, forks, stays)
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
  addTube([0, 0.62, -0.18], [0, 0.74,  0.40], 0.020); // Top tube
  addTube([0, 0.30, -0.06], [0, 0.70,  0.41], 0.022); // Down tube
  addTube([0, 0.30, -0.06], [0, 0.66, -0.18], 0.021); // Seat tube
  addTube([0, 0.66, -0.18], [0, 0.76, -0.21], 0.014, metalMat); // Seatpost
  // Chainstays & seatstays
  for(const sx of [-0.042, 0.042]){
    addTube([sx, 0.30, -0.06], [sx, 0.30, -0.54], 0.012);
    addTube([sx, 0.60, -0.16], [sx, 0.30, -0.54], 0.011);
    addTube([sx, 0.68,  0.42], [sx, 0.30,  0.54], 0.013); // Front fork blades
  }
  // Head tube & handlebar stem
  addTube([0, 0.64, 0.43], [0, 0.87, 0.38], 0.020, metalMat);
  // Handlebars + rubber grips
  const bar = addM(new T.CylinderGeometry(0.015, 0.015, 0.50, 10), metalMat, 0, 0.87, 0.38, bikeGroup);
  bar.rotation.z = Math.PI / 2;
  for(const sx of [-0.22, 0.22]){
    const grip = addM(new T.CylinderGeometry(0.020, 0.020, 0.11, 8), gripMat, sx, 0.87, 0.38, bikeGroup, false);
    grip.rotation.z = Math.PI / 2;
  }
  // Saddle & rear carrier rack
  const saddle = addM(new T.CapsuleGeometry(0.056, 0.13, 6, 12), soleMat, 0, 0.77, -0.21, bikeGroup);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.15, 1.0, 0.55);
  addM(new T.BoxGeometry(0.16, 0.022, 0.34), metalMat, 0, 0.64, -0.52, bikeGroup, false); // Rear rack
  addM(new T.BoxGeometry(0.045, 0.032, 0.022), tailLightMat, 0, 0.635, -0.70, bikeGroup, false);

  // Front basket (giỏ xe đạp học sinh)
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

  // Headlight housing + night volumetric beam cone
  const lampBody = addM(new T.CylinderGeometry(0.036, 0.028, 0.08, 10), metalMat, 0, 0.61, 0.50, bikeGroup, false);
  lampBody.rotation.x = Math.PI / 2;
  const lampLens = addM(new T.CircleGeometry(0.034, 12), headLensMat, 0, 0.61, 0.542, bikeGroup, false);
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

  // Crankset disc
  const crank = addM(new T.CylinderGeometry(0.075, 0.075, 0.014, 14), metalMat, 0.038, 0.30, -0.06, bikeGroup, false);
  crank.rotation.z = Math.PI / 2;

  bikeGroup.visible = false;
  bikeTilt.add(bikeGroup);

  const label = document.createElement('div');
  label.className = 'nameplate';
  const labelText = document.createElement('span');
  const adminBadge = createAdminBadge(); adminBadge.hidden = true;
  label.append(labelText, adminBadge); root.append(label);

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

  return {
    _T: T,
    body, bikeTilt, rig, torso, head, hairDynamic, hips, knees, arms, elbows,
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
    mixamo, outfit,
    phase:0, yaw:0, prevY:startY, landSquash:0,
    label, labelText, adminBadge, look:JSON.stringify(outfit)
  };
}

// Cập nhật dáng đi, chạy, nhảy, tiếp đất, ngồi, đạp xe, xe đặc biệt, vật phẩm cầm tay & chớp mắt
export function updateCharacter(actor, p, {isMe, first, dt, t, camera, projected, findSeat, getSurfaceY, nightAmt = 0, isNight = nightAmt > 0.25, avatarStyle = 'mixamo', mixamoSystem = null, specialFactory = null, T = null}){
  const {body, rig, torso, head, hairDynamic, hips, knees, arms, elbows, bike, label} = actor;
  const Three = T || actor._T;
  if(actor.akRecoil > 0) actor.akRecoil = Math.max(0, actor.akRecoil - dt * 7.5);
  if(actor.tankRecoil > 0) actor.tankRecoil = Math.max(0, actor.tankRecoil - dt * 2.4);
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
    actor.blinkTimer -= dt;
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
  const speedBlend = snap ? 1 : 1 - Math.exp(-dt * 27);

  body.position.x += dx * speedBlend;
  body.position.z += dz * speedBlend;
  body.position.y += (targetY - body.position.y) * speedBlend;

  const groundY = getSurfaceY(body.position.x, body.position.z, body.position.y);
  const airHeight = Math.max(0, body.position.y - groundY);
  const inAir = !p.seated && (airHeight > 0.08 || (isMe && Math.abs(p.vy ?? 0) > 0.5));
  const vy = isMe ? (p.vy ?? 0) : ((body.position.y - actor.prevY) / Math.max(dt, 0.001));

  if(actor.wasInAir && !inAir) actor.landSquash = 1.0;
  actor.wasInAir = inAir;
  actor.prevY = body.position.y;
  if(actor.landSquash > 0) actor.landSquash = Math.max(0, actor.landSquash - dt * 6.5);

  const velocity = isMe && p.speed !== undefined ? p.speed : (snap ? 0 : dist2D * speedBlend / Math.max(dt, 0.001));
  const moving = velocity > 0.18 && !p.seated;
  const running = velocity > 5.8;

  let lamboSteer = 0;
  if(p.seated){
    actor.yaw = activeSeat?.yaw ?? 0;
  } else if(moving){
    const desired = isMe && p.facing !== undefined ? p.facing : Math.atan2(dx, dz);
    let diff = desired - actor.yaw;
    while(diff >  Math.PI) diff -= Math.PI * 2;
    while(diff < -Math.PI) diff += Math.PI * 2;
    lamboSteer = Math.max(-0.45, Math.min(0.45, diff * 1.6));
    const turnRate = onLambo ? 11 : onTank ? 8.5 : 14;
    actor.yaw += diff * Math.min(1, dt * turnRate);
  }
  body.rotation.y = actor.yaw;

  bike.group.visible = onBike;
  bike.pitch += (onBike ? Math.min(1, Math.max(0, p.wheelie ?? 0)) * .47 - bike.pitch : -bike.pitch) * Math.min(1, dt * 14);
  const tilt = bike.pitch;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  // Pivot at the rear hub so the rear tire remains on the ground.
  bike.tilt.rotation.x = -tilt;
  bike.tilt.position.set(0, .30 * (1 - cos) + .54 * sin, .30 * sin - .54 * (1 - cos));
  if(onBike && moving){
    bike.wheels[0].rotation.x += velocity * dt * 2.6;
    bike.wheels[1].rotation.x += velocity * dt * 2.6;
  }
  // Bike headlight & taillight at dusk/night
  const beamOn = onBike && nightAmt > 0.18;
  bike.headLensMat.emissiveIntensity = beamOn ? 2.8 * nightAmt : 0.08;
  bike.tailLightMat.emissiveIntensity = beamOn ? 1.8 * nightAmt : 0.0;
  bike.headBeam.visible = beamOn;
  if(beamOn) bike.beamMat.opacity = Math.min(0.24, nightAmt * 0.24);

  // Lazy-create & update Lamborghini supercar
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
      dt, t, isNight
    });
  } else if(actor.vehicles.lambo){
    actor.vehicles.lambo.setNitro?.(false);
    actor.vehicles.lambo.group.visible = false;
  }

  // Lazy-create & update Main Battle Tank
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
      dt, t, isNight
    });
  } else if(actor.vehicles.tank){
    actor.vehicles.tank.group.visible = false;
  }

  const emote = p.emote && p.emoteEnd > t * 1000 && !p.seated && !onBike && !inClosedVehicle && !inAir;
  if(!inClosedVehicle){
    if(useMixamo){
      actor.mixamo.group.position.y = p.seated ? Math.max(-0.22, (seating?.height ?? 0.50) - 0.52) : onBike ? 0.24 : 0;
      mixamoSystem.updateInstance(actor.mixamo, {
        speed: velocity,
        grounded: !inAir,
        vy,
        seated: Boolean(p.seated),
        bike: onBike,
        emote: emote ? p.emote : null,
        dt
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
  if(moving) actor.phase += Math.min(velocity, 12) * dt * (running ? 2.65 : 3.05);
  else actor.phase += dt * 2.2;

  const squashOffset = Math.sin(actor.landSquash * Math.PI) * 0.09;

  // Vật lý tóc đuôi ngựa / tóc dài bồng bềnh nảy theo bước chân
  const targetHairLift = inAir ? Math.max(-0.22, Math.min(0.60, -vy * 0.07 + 0.24))
    : moving ? (running ? 0.42 : 0.16) + Math.abs(Math.sin(actor.phase)) * 0.15 : 0.03 + Math.sin(t * 1.8) * 0.025;
  hairDynamic.rotation.x += (targetHairLift - hairDynamic.rotation.x) * Math.min(1, dt * 10);
  hairDynamic.rotation.z = moving ? Math.sin(actor.phase) * 0.09 : Math.sin(t * 1.3) * 0.025;

  // Nhún squash-and-stretch nhẹ khi nhảy tiếp đất
  rig.scale.set(1 + squashOffset * 0.7, 1 - squashOffset * 0.9, 1 + squashOffset * 0.7);

  for(const hip of hips) hip.rotation.z = 0;
  head.rotation.z = 0;
  if(emote){
    const beat = t * 9;
    rig.position.y = 0;
    torso.rotation.x = torso.rotation.z = 0;
    head.rotation.x = head.rotation.y = 0;
    for(let i = 0; i < 2; i++){
      const side = i === 0 ? -1 : 1;
      hips[i].rotation.x = knees[i].rotation.x = 0;
      arms[i].rotation.x = 0; arms[i].rotation.z = side * 0.22; elbows[i].rotation.x = -0.14;
      if(p.emote === 'dance'){
        const swing = Math.sin(beat + i * Math.PI);
        hips[i].rotation.x = swing * 0.35;
        knees[i].rotation.x = 0.2 + Math.max(0, swing) * 0.45;
        arms[i].rotation.x = -0.85 + swing * 0.62;
        arms[i].rotation.z = side * (0.65 + 0.24 * swing);
        elbows[i].rotation.x = -0.8;
      }
      if(p.emote === 'meditate'){
        hips[i].rotation.x = -1.26; hips[i].rotation.z = side * 0.55;
        knees[i].rotation.x = 1.72;
        arms[i].rotation.x = -0.66; arms[i].rotation.z = side * 0.34;
        elbows[i].rotation.x = -0.5;
      }
    }
    if(p.emote === 'wave'){
      arms[1].rotation.x = -2.25;
      arms[1].rotation.z = 0.55 + Math.sin(beat) * 0.28;
      elbows[1].rotation.x = -0.42 + Math.cos(beat) * 0.2;
      head.rotation.z = -0.12;
    } else if(p.emote === 'dance'){
      rig.position.y = Math.abs(Math.sin(beat)) * 0.15;
      torso.rotation.z = Math.sin(beat) * 0.16;
      head.rotation.z = -torso.rotation.z * 0.6;
    } else {
      rig.position.y = -hipHeight + .16 + Math.sin(t * 1.8) * .01;
      head.rotation.x = 0.13;
    }
  } else if(p.seated){
    rig.position.y = (seating?.height ?? .50) + hipPadding - hipHeight;
    torso.rotation.x = -0.04 + Math.sin(t * 1.8) * 0.015;
    torso.rotation.z = 0;
    head.rotation.y  = Math.sin(t * 0.9) * 0.10;
    head.rotation.x  = 0.03;
    head.rotation.z  = 0;
    for(let i = 0; i < 2; i++){
      const s = i === 0 ? -1 : 1;
      hips[i].rotation.x   = -1.55;
      knees[i].rotation.x  =  1.49;
      arms[i].rotation.x   = -0.42;
      arms[i].rotation.z   =  s * 0.20;
      elbows[i].rotation.x = -0.45;
    }
  } else if(onBike){
    rig.position.y = .72 - hipHeight;
    torso.rotation.x = .24 + tilt * .28;
    torso.rotation.z = 0;
    head.rotation.x = -.18 + tilt * .41;
    head.rotation.y  = 0;
    for(let i = 0; i < 2; i++){
      const s = i === 0 ? -1 : 1;
      const ped = moving ? Math.sin(actor.phase * 1.1 + i * Math.PI) : (i ? 0.3 : -0.3);
      hips[i].rotation.x   = -1.22 + ped * 0.27;
      knees[i].rotation.x  =  1.68 - ped * 0.28;
      arms[i].rotation.x   = -1.02;
      arms[i].rotation.z   =  s * 0.18;
      elbows[i].rotation.x = -0.22;
    }
  } else if(inAir){
    const rise = Math.max(-1, Math.min(1, vy / 7.5));
    rig.position.y = 0.02;
    torso.rotation.x = 0.10 - rise * 0.10;
    torso.rotation.z = 0;
    head.rotation.x  = -0.08;
    head.rotation.y  = 0;
    hips[0].rotation.x   = -0.62 - rise * 0.20;
    knees[0].rotation.x  =  0.85;
    hips[1].rotation.x   =  0.24 - rise * 0.22;
    knees[1].rotation.x  =  0.52;
    for(let i = 0; i < 2; i++){
      const s = i === 0 ? -1 : 1;
      arms[i].rotation.x   = -0.65 - rise * 0.45;
      arms[i].rotation.z   =  s * 0.46;
      elbows[i].rotation.x = -0.52;
    }
  } else if(moving){
    const stride = running ? 0.88 : 0.54;
    const bounce = Math.abs(Math.sin(actor.phase)) * (running ? 0.095 : 0.048);
    rig.position.y = bounce - squashOffset * 0.5;
    torso.rotation.x = (running ? 0.18 : 0.06);
    torso.rotation.z = Math.sin(actor.phase) * (running ? 0.065 : 0.032);
    head.rotation.x  = running ? -0.10 : -0.02;
    head.rotation.z  = -Math.sin(actor.phase) * (running ? 0.05 : 0.025);
    head.rotation.y  = 0;
    for(let i = 0; i < 2; i++){
      const s = i === 0 ? -1 : 1;
      const ph = actor.phase + i * Math.PI;
      const swing = Math.sin(ph);
      const lift  = Math.max(0, Math.cos(ph));
      hips[i].rotation.x   = -swing * stride;
      knees[i].rotation.x  = Math.max(0, swing) * (running ? 0.88 : 0.36) + lift * (running ? 0.42 : 0.18);
      arms[i].rotation.x   =  swing * (running ? 0.96 : 0.52);
      arms[i].rotation.z   =  s * (running ? 0.30 : 0.22);
      elbows[i].rotation.x = -(running ? 0.95 : 0.28) - Math.max(0, -swing) * 0.28;
    }
  } else {
    const breath = Math.sin(actor.phase) * 0.015;
    rig.position.y = breath;
    torso.rotation.x = 0;
    torso.rotation.z = 0;
    head.rotation.x  = Math.sin(actor.phase * 0.5) * 0.03;
    head.rotation.y  = Math.sin(actor.phase * 0.35) * 0.08;
    head.rotation.z  = Math.sin(actor.phase * 0.28) * 0.035;
    for(let i = 0; i < 2; i++){
      const s = i === 0 ? -1 : 1;
      hips[i].rotation.x   = 0;
      knees[i].rotation.x  = 0;
      arms[i].rotation.x   = Math.sin(actor.phase + i * Math.PI) * 0.04;
      arms[i].rotation.z   =  s * 0.22;
      elbows[i].rotation.x = -0.10;
    }
  }
    if((p.held === 'ak47' || p.held === 'lighter') && !emote && !p.seated && !onBike){
      const walkBob = moving ? Math.sin(actor.phase) * 0.065 : Math.sin(t * 2.0) * 0.015;
      arms[0].rotation.x = (p.held === 'ak47' ? -0.48 : -0.52) + walkBob;
      arms[0].rotation.z = p.held === 'ak47' ? -0.14 : -0.18;
      elbows[0].rotation.x = p.held === 'ak47' ? -0.88 : -0.86;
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
      actor.bikeTilt.updateMatrixWorld(true);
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
      prop.update?.(dt);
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

  body.visible = !(first && isMe);
  const labelHeight = onTank
    ? 2.65
    : onLambo
      ? 1.85
      : useMixamo
        ? (p.seated ? (seating?.height ?? 0.50) + 1.15 : (actor.outfit?.gender === 'female' ? 1.85 : 1.91))
        : (rig.position.y + hipHeight + head.position.y + .61);
  projected.set(body.position.x, body.position.y + labelHeight, body.position.z).project(camera);
  label.hidden = !body.visible || projected.z > 1 || projected.z < -1;
  label.style.left = (projected.x * 0.5 + 0.5) * 100 + '%';
  label.style.top  = (0.5 - projected.y * 0.5) * 100 + '%';
  const name = [p.name, p.role === 'guest' ? 'Khách' : p.className, cohortCode(p.entryYear)].filter(Boolean).join(' · ');
  const speech = p.speech ?? '';
  if(label.dataset.speech !== speech) label.dataset.speech = speech;
  actor.adminBadge.hidden = p.admin !== true;
  if(actor.labelText.textContent !== name){ actor.labelText.textContent = name; label.title = name; }
}
