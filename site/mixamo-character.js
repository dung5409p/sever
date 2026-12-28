import {FBXLoader} from './vendor/FBXLoader.js';
import {clone as cloneSkinned} from './vendor/SkeletonUtils.js';
import {normalizeAvatar, skinTones, hairTones} from '/student.js';
import {studentKit, SKIN_LIGHT} from '/student-model.js';
import {asset} from '/asset-url.js';
import {chainOnBeforeCompile} from '/campus-shader.js';

const MANIFEST_URL = '/assets/mixamo/manifest.json';
const TARGET_HEIGHT = {male: 1.66, female: 1.60};
const CROSSFADE_DURATION = 0.22;

const ANIMATION_KEYS = ['idle', 'walk', 'run', 'jump', 'sit', 'wave', 'dance', 'meditate'];
const ROOT_MOTION_STRIP_CLIPS = new Set(['idle', 'walk', 'run', 'jump', 'dance', 'wave', 'sit', 'meditate']);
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

function clamp(v, lo, hi){
  return Math.max(lo, Math.min(hi, v));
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

function findSkeletonBones(root){
  const bones = {head: null, spine2: null, spine1: null, spine: null, rightHand: null};
  root?.traverse?.(obj => {
    if(!obj.isBone) return;
    const norm = stripBoneNamespace(obj.name);
    if(!bones.head && norm === 'head') bones.head = obj;
    else if(!bones.spine2 && norm === 'spine2') bones.spine2 = obj;
    else if(!bones.spine1 && norm === 'spine1') bones.spine1 = obj;
    else if(!bones.spine && norm === 'spine') bones.spine = obj;
    else if(!bones.rightHand && norm === 'righthand') bones.rightHand = obj;
  });
  return {
    head: bones.head,
    spine2: bones.spine2 || bones.spine1 || bones.spine,
    rightHand: bones.rightHand
  };
}

/**
 * Strip horizontal root-motion (X/Z translation on the Hips track) so the
 * character remains anchored cleanly to the physics controller's world position.
 */
function stripHorizontalRootMotion(clip){
  for(const track of clip.tracks){
    if(!/hips\.position$/i.test(track.name)) continue;
    const values = track.values;
    if(!values || values.length < 3) continue;
    const baseX = Math.abs(values[0]) < 2 ? values[0] : 0;
    const baseZ = Math.abs(values[2]) < 2 ? values[2] : 0;
    for(let i = 0; i < values.length; i += 3){
      values[i] = baseX;
      values[i + 2] = baseZ;
    }
  }
  return clip;
}

/**
 * Remap animation track node names to match the target character's bone names
 * (e.g. `mixamorig:Hips` vs `mixamorig2Hips` vs `Hips`) and scale Hips.position
 * to match the target character's skeleton proportions.
 */
function rebindClipToSkeleton(clip, root, targetHipsY = 0){
  const exactNames = new Set();
  const normalizedMap = new Map();
  root.traverse(obj => {
    if(!obj.name) return;
    exactNames.add(obj.name);
    const norm = stripBoneNamespace(obj.name);
    if(norm && !normalizedMap.has(norm)) normalizedMap.set(norm, obj.name);
  });

  const sourceHipsY = Number(clip.userData?.sourceHipsY) || 0;
  const hipsScale = (sourceHipsY > 1 && targetHipsY > 1) ? (targetHipsY / sourceHipsY) : 1;

  const cloned = clip.clone();
  for(const track of cloned.tracks){
    const dot = track.name.indexOf('.');
    if(dot <= 0) continue;
    const node = track.name.slice(0, dot);
    const prop = track.name.slice(dot);
    if(!exactNames.has(node)){
      const matched = normalizedMap.get(stripBoneNamespace(node));
      if(matched) track.name = matched + prop;
    }
    if(hipsScale !== 1 && /hips\.position$/i.test(track.name)){
      const values = track.values;
      for(let i = 0; i < values.length; i++){
        values[i] *= hipsScale;
      }
    }
  }
  return cloned;
}

// Tên lưới nói rõ hơn tên chất liệu: có mẫu dùng chung một chất liệu cho cả da, áo lẫn giày
function classifyPart(meshName, matName){
  for(const tag of [meshName, matName].map(name => String(name || '').toLowerCase())){
    if(/lash/.test(tag)) return 'lash';
    if(/^eyes?$|eyeball/.test(tag)) return 'eyes';
    if(/hair|brow|pony|bangs|tóc/.test(tag)) return 'hair';
    if(/shoe|boot|sneaker|sole/.test(tag)) return 'shoes';
    if(/shirt|jacket|coat|sweater|vest|torso|top|blouse|hoodie|uniform|tunic/.test(tag)) return 'top';
    if(/pant|trouser|skirt|short|jean|bottom/.test(tag)) return 'bottom';
    if(/skin|face|head|body|hand|arm|neck|ear|eyelid|mouth/.test(tag)) return 'skin';
  }
  return 'other';
}
const ROUGH = {skin: .54, eyes: .12, lash: .8, hair: .56, top: .86, bottom: .84, shoes: .62};

function toCleanStandardMaterial(T, mat, part){
  if(!mat) return mat;
  const isAlphaCutout = Boolean(
    mat.alphaMap ||
    (mat.transparent && (part === 'hair' || part === 'lash' || /lash|hair|brow/i.test(mat.name || '')))
  );

  let next = mat;
  if(!mat.isMeshStandardMaterial){
    next = new T.MeshStandardMaterial({
      name: mat.name || '',
      color: mat.color ? mat.color.clone() : new T.Color(0xffffff),
      map: mat.map || null,
      normalMap: mat.normalMap || null,
      normalScale: mat.normalScale ? mat.normalScale.clone() : new T.Vector2(1, 1),
      aoMap: mat.aoMap || null,
      alphaMap: mat.alphaMap || null,
      bumpMap: mat.bumpMap || null,
      bumpScale: mat.bumpScale ?? 1,
      emissive: mat.emissive ? mat.emissive.clone() : new T.Color(0x000000),
      emissiveIntensity: mat.emissiveIntensity ?? 0
    });
  }
  next.roughness = ROUGH[part] ?? .78;
  next.metalness = 0;
  if(next.map) next.color.set(0xffffff);   // FBX để màu xám cạnh ảnh, nhân vào là cả người tối đi

  // Mixamo FBXs sometimes tag opaque meshes with transparent:true or opacity:0,
  // while hair/eyelash cards use alphaMap. Cutout alphaTest avoids sorting glitches.
  next.transparent = false;
  next.depthWrite = true;
  next.opacity = 1;
  if(isAlphaCutout){
    next.alphaTest = 0.45;
    next.side = T.DoubleSide;
  } else {
    next.alphaTest = 0;
    next.side = mat.side ?? T.FrontSide;
  }

  if(next.map && next.map.colorSpace !== T.SRGBColorSpace){
    next.map.colorSpace = T.SRGBColorSpace;
    next.map.needsUpdate = true;
  }
  for(const map of [next.map, next.normalMap]) if(map) map.anisotropy = 4;
  next.needsUpdate = true;
  next.userData = {...next.userData, mixamoPart: part};
  return next;
}

function normalizeCharacterModel(T, rawModel, gender){
  const root = new T.Group();
  root.name = `mixamo-${gender}`;
  root.add(rawModel);
  pinHair(rawModel);

  rawModel.traverse(obj => {
    if(!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;

    if(obj.isSkinnedMesh && obj.skeleton){
      obj.skeleton.pose();
    }

    if(Array.isArray(obj.material)){
      obj.material = obj.material.map(m => toCleanStandardMaterial(T, m, classifyPart(obj.name, m?.name)));
    } else if(obj.material){
      obj.material = toCleanStandardMaterial(T, obj.material, classifyPart(obj.name, obj.material.name));
    }
  });

  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  const size = new T.Vector3();
  const center = new T.Vector3();
  box.getSize(size);

  const desiredHeight = TARGET_HEIGHT[gender] ?? TARGET_HEIGHT.male;
  if(size.y > 0.001 && Number.isFinite(size.y)){
    const scale = desiredHeight / size.y;
    rawModel.scale.multiplyScalar(scale);
  }

  root.updateMatrixWorld(true);
  const scaledBox = new T.Box3().setFromObject(root);
  scaledBox.getCenter(center);
  if(Number.isFinite(scaledBox.min.y)){
    rawModel.position.x -= center.x;
    rawModel.position.z -= center.z;
    rawModel.position.y -= scaledBox.min.y;
  }
  root.updateMatrixWorld(true);
  root.userData.headTopY = Number.isFinite(scaledBox.max.y) ? scaledBox.max.y : desiredHeight;
  return root;
}

function cloneInstanceMaterials(T, root){
  const buckets = {skin: [], hair: [], top: [], bottom: [], other: []};
  const matCache = new Map();
  root.traverse(obj => {
    if(!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = mats.map(mat => {
      if(!mat) return mat;
      let cloned = matCache.get(mat);
      if(!cloned){
        cloned = mat.clone();
        cloned.userData = {...mat.userData};
        matCache.set(mat, cloned);
        const part = cloned.userData?.mixamoPart || classifyPart(obj.name, cloned.name);
        (buckets[part] || buckets.other).push(cloned);
        finishMaterial(T, cloned, part, obj.geometry);
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });
  return buckets;
}

// Hai mẫu Mixamo đeo đúng bộ phụ kiện của học sinh thường, đặt lại cho khít từng người.
// Mỗi chỗ đeo là một lưới gắn vào xương đầu hoặc xương ngực.
const WORN_ON = {glasses: 'head', cap: 'head', headphones: 'head', backpack: 'spine', scarf: 'spine'};
// Điểm gốc trên học sinh thường, tỉ lệ, chỗ đặt theo xương của mẫu (mét)
const EYES = [0, 1.3687, .189], CROWN = [0, 1.3687, .004], BACK = [0, 1.08, 0], NECK = [0, 1.09, 0];
const GEAR_FIT = {
  male: {glasses: [EYES, [.43, .43, .50], [0, .0735, .1035]], cap: [CROWN, [.425, .43, .50], [0, .078, .012]], headphones: [CROWN, [.405, .40, .45], [0, .073, .006]],
    backpack: [BACK, [1.10, 1.22, 1.15], [0, .115, -.012]], scarf: [NECK, [1.16, 1.05, 1.20], [.002, .165, .012]]},
  female: {glasses: [EYES, [.42, .42, .62], [0, .081, .1365]], cap: [CROWN, [.385, .40, .50], [0, .086, .040]], headphones: [CROWN, [.375, .375, .45], [0, .073, .018]],
    backpack: [BACK, [.92, 1.12, .92], [0, .105, -.005]], scarf: [NECK, [1, 1, 1.05], [0, .150, .002]]}
};
const seated = new Map();
function seatGear(name, gender){
  const [from, size, to] = GEAR_FIT[gender][name], key = `${gender}_${name}`;
  return shape => {
    if(!seated.has(key)) seated.set(key, shape.clone().translate(-from[0], -from[1], -from[2]).scale(...size).translate(...to));
    return seated.get(key);
  };
}
// Lòng mũ lưỡi trai (tâm, bán kính, đường vành) và chỗ đặt mắt kính, tính theo xương đầu
const HEAD_FIT = {
  male: {cap: {c: [0, .1263, .0010], r: [.0888, .0765, .1030], rim: [.1062, -.1462]}, lens: {at: [0, -.0126, .0090], k: [.4042, .4042, .4700]}},
  female: {cap: {c: [0, .1300, .0110], r: [.0805, .0712, .1030], rim: [.1121, -.1360]}, lens: {at: [0, -.0031, .0193], k: [.3948, .3948, .5828]}}
};

function mountGear(T, kit, root, bones, gender){
  const gear = {head: null, spine: null, lens: null, hair: []};
  root.updateMatrixWorld(true);
  const upright = root.getWorldQuaternion(new T.Quaternion());
  for(const [place, bone] of [['head', bones.head], ['spine', bones.spine2]]){
    if(!bone) continue;
    // Trục của chỗ đeo trùng trục thân người, một đơn vị là một mét
    const mount = new T.Group(), size = bone.getWorldScale(new T.Vector3()).y;
    mount.name = `mixamo-${place}-gear`;
    mount.scale.setScalar(1 / (Math.abs(size) > 1e-4 ? size : .01));
    mount.quaternion.copy(bone.getWorldQuaternion(new T.Quaternion())).invert().multiply(upright);
    bone.add(mount);
    const mesh = gear[place] = new T.Mesh(new T.BufferGeometry(), kit.clothMaterial());
    mesh.visible = false; mesh.castShadow = mesh.receiveShadow = true;
    mount.add(mesh);
    if(place === 'head'){
      const {at, k} = HEAD_FIT[gender].lens, holder = new T.Group();
      holder.position.set(...at); holder.scale.set(...k); mount.add(holder);
      gear.lens = kit.lenses(holder);
    }
  }
  return gear;
}

// Tóc bị mũ ép xuống: đỉnh nào nằm ngoài lòng mũ thì kéo vào trong
function pressedHair(T, mesh, mount, {c, r, rim}){
  const at = mesh.skeleton.bones.findIndex(bone => stripBoneNamespace(bone.name) === 'head');
  if(at < 0) return mesh.geometry;
  mount.updateMatrix();
  const to = mount.matrix.clone().invert().multiply(mesh.skeleton.boneInverses[at]).multiply(mesh.bindMatrix), back = to.clone().invert();
  const g = mesh.geometry.clone(), P = g.attributes.position, v = new T.Vector3();
  for(let i = 0; i < P.count; i++){
    v.fromBufferAttribute(P, i).applyMatrix4(to);
    const w = smoothstep(v.y - (rim[0] + rim[1] * v.z), -.012, .006);
    if(w <= 0) continue;
    const up = Math.max(0, v.y - c[1]) / r[1], out = Math.hypot(v.x / r[0], up, (v.z - c[2]) / r[2]);
    if(out <= .92) continue;
    const pull = 1 + (.92 / out - 1) * w;
    v.x *= pull; v.z = c[2] + (v.z - c[2]) * pull; if(up > 0) v.y = c[1] + (v.y - c[1]) * pull;
    v.applyMatrix4(back); P.setXYZ(i, v.x, v.y, v.z);
  }
  P.needsUpdate = true;
  return g;
}

// Tóc dính hẳn vào xương đầu; trọng số thừa của tệp FBX từng kéo vài sợi thành gai
function pinHair(root){
  root.traverse(obj => {
    if(!obj.isSkinnedMesh || !/hair/i.test(obj.name)) return;
    const at = obj.skeleton.bones.findIndex(bone => stripBoneNamespace(bone.name) === 'head'), {skinIndex, skinWeight} = obj.geometry.attributes;
    if(at < 0) return;
    for(let i = 0; i < skinIndex.count; i++){ skinIndex.setXYZW(i, at, 0, 0, 0); skinWeight.setXYZW(i, 1, 0, 0, 0); }
    skinIndex.needsUpdate = skinWeight.needsUpdate = true;
  });
}

// Độ sáng trung bình của phần ảnh mà một món đồ dùng tới, để nhuộm trắng ra trắng, đậm ra đậm
const lumaCache = new WeakMap();
function meanLuma(map, geometry){
  if(lumaCache.has(geometry)) return lumaCache.get(geometry);
  const image = map.image, uv = geometry.attributes.uv;
  if(!image?.width || image.complete === false || !uv) return 0;
  const n = 128, canvas = document.createElement('canvas'), g = canvas.getContext('2d', {willReadFrequently: true});
  canvas.width = canvas.height = n; g.drawImage(image, 0, 0, n, n);
  const data = g.getImageData(0, 0, n, n).data, step = Math.max(1, Math.floor(uv.count / 1500));
  let sum = 0, total = 0;
  for(let i = 0; i < uv.count; i += step){
    const x = Math.floor((uv.getX(i) % 1 + 1) % 1 * n), y = Math.floor((1 - (uv.getY(i) % 1 + 1) % 1) * n) % n, k = (y * n + x) * 4;
    if(data[k + 3] < 128) continue;
    sum += .2126 * (data[k] / 255) ** 2.2 + .7152 * (data[k + 1] / 255) ** 2.2 + .0722 * (data[k + 2] / 255) ** 2.2; total++;
  }
  const mean = Math.max(.004, total ? sum / total : .2);
  lumaCache.set(geometry, mean);
  return mean;
}

// Nhuộm: giữ nếp vải, đường may của ảnh gốc, chỉ thay màu
function finishMaterial(T, material, part, geometry){
  if(part === 'skin'){
    chainOnBeforeCompile(material, 'mixamo-skin-v1', shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN_LIGHT);
    });
    return;
  }
  if(!material.map || !['top', 'bottom', 'hair'].includes(part)) return;
  const u = {uDye: {value: new T.Vector4(1, 1, 1, 0)}, uDyeMean: {value: .2}};
  material.userData.dye = u; material.userData.dyeShape = geometry;
  chainOnBeforeCompile(material, 'mixamo-dye-v1', shader => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uDye; uniform float uDyeMean;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dyeLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)) / uDyeMean;
        diffuseColor.rgb = mix(diffuseColor.rgb, uDye.rgb * clamp(pow(max(dyeLuma, 0.), .55), .10, 1.30), uDye.a);`);
  });
}

function dye(material, hex, amount, again){
  const u = material.userData?.dye;
  if(!u){ if(!material.map) material.color.set(hex); return; }
  const mean = meanLuma(material.map, material.userData.dyeShape);
  // Ảnh trong tệp FBX giải nén sau hình: chưa có thì chờ ảnh rồi nhuộm lại
  if(!mean) material.map.image?.addEventListener?.('load', again, {once: true});
  u.uDyeMean.value = mean || .2;
  scratch.set(hex); u.uDye.value.set(scratch.r, scratch.g, scratch.b, amount);
}
let scratch = null;

const TOPS = {shirt: '#f3f5f8', jacket: '#7a1f35', sport: '#0a63b7', hoodie: '#355c7d', aodai: '#f5f7fb', vest: '#1f2b48'};

function applyInstanceStyle(T, inst, avatar, kit){
  if(!inst || inst.disposed || !inst.root) return;
  const a = normalizeAvatar(avatar), female = inst.gender === 'female';
  inst.avatar = a; scratch ??= new T.Color();
  const again = () => applyInstanceStyle(T, inst, inst.avatar, kit);

  const mats = inst.styleMats;
  if(mats){
    // Ảnh da có sẵn tông sáng: các tông khác nhân theo tỉ lệ
    const light = new T.Color(skinTones.light), tone = new T.Color(skinTones[a.skin] ?? skinTones.light);
    for(const mat of mats.skin) mat.color.setRGB(tone.r / light.r, tone.g / light.g, tone.b / light.b);
    for(const mat of mats.hair) dye(mat, hairTones[a.hairColor] ?? hairTones.dark, .92, again);
    for(const mat of mats.top) dye(mat, a.topColor || TOPS[a.uniform] || TOPS.shirt, 1, again);
    // Quần jean của mẫu nữ vốn đã xanh đậm, chỉ nhuộm khi người chơi chọn màu
    const plain = a.bottomColor || (a.uniform === 'sport' ? '#254273' : a.uniform === 'aodai' ? '#f1f4f9' : '');
    for(const mat of mats.bottom) dye(mat, plain || '#24324d', plain || !female ? 1 : 0, again);
  }

  const gear = inst.accessories;
  if(!gear) return;
  for(const place of ['head', 'spine']) if(gear[place]){
    const name = WORN_ON[a.accessory] === place ? a.accessory : 'none';
    kit.dressExtra(gear[place], name, {female, uniform: 'shirt', shape: name === 'none' ? null : seatGear(name, inst.gender)});
  }
  if(gear.lens) gear.lens.visible = a.accessory === 'glasses';
  for(const h of gear.hair) h.mesh.geometry = a.accessory === 'cap' ? h.pressed ??= pressedHair(T, h.mesh, gear.head.parent, HEAD_FIT[inst.gender].cap) : h.loose;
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
 * Self-hosted Three.js r170 Mixamo FBX character and animation engine.
 * Loads `/assets/mixamo/manifest.json` lazily and falls back cleanly when
 * no Mixamo assets are present yet.
 */
export function createMixamoCharacterSystem(T, giConfig = null){
  const loader = new FBXLoader(), kit = studentKit(T);
  const activeInstances = new Set();
  const giState = {
    giVolume: giConfig?.giVolume || null,
    nightUniform: giConfig?.nightUniform || null,
    strengthUniform: giConfig?.strengthUniform || null
  };
  let manifest = {available: false, characters: {}, animations: {}};
  let initialized = false;
  let initPromise = null;
  let loading = false;
  let lastError = null;

  const characterPromises = new Map();
  const characterCache = new Map();
  const clipPromises = new Map();
  const clipCache = new Map();

  function loadFbx(url){
    return new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
  }

  function resolveUrl(entry){
    if(!entry) return null;
    const url = typeof entry === 'string' ? entry : entry.url || entry.path;
    return url ? asset(url) : null;
  }

  function resolveGenderKey(gender){
    const chars = manifest.characters || {};
    if(gender && chars[gender]) return gender;
    if(chars.male) return 'male';
    if(chars.female) return 'female';
    const keys = Object.keys(chars);
    return keys[0] || null;
  }

  function loadCharacterBase(gender){
    const key = resolveGenderKey(gender);
    if(!key) return Promise.resolve(null);
    if(characterCache.has(key)) return Promise.resolve(characterCache.get(key));
    if(characterPromises.has(key)) return characterPromises.get(key);

    const url = resolveUrl(manifest.characters[key]);
    if(!url) return Promise.resolve(null);

    const promise = loadFbx(url)
      .then(raw => {
        const normalized = normalizeCharacterModel(T, raw, key);
        characterCache.set(key, normalized);
        return normalized;
      })
      .catch(err => {
        lastError = err?.message || String(err);
        characterPromises.delete(key);
        return null;
      });

    characterPromises.set(key, promise);
    return promise;
  }

  function loadClip(name){
    if(!manifest.animations?.[name]) return Promise.resolve(null);
    if(clipCache.has(name)) return Promise.resolve(clipCache.get(name));
    if(clipPromises.has(name)) return clipPromises.get(name);

    const url = resolveUrl(manifest.animations[name]);
    if(!url) return Promise.resolve(null);

    const promise = loadFbx(url)
      .then(fbx => {
        const rawClips = Array.isArray(fbx.animations) ? fbx.animations : [];
        if(rawClips.length === 0) return null;
        let best = rawClips[0];
        for(const c of rawClips){
          if((c.tracks?.length || 0) > (best.tracks?.length || 0)) best = c;
        }
        const clip = best.clone();
        clip.name = name;
        const sourceHips = findMainHipsBone(fbx);
        clip.userData = {sourceHipsY: sourceHips ? Math.abs(sourceHips.position.y) : 0};
        if(ROOT_MOTION_STRIP_CLIPS.has(name)) stripHorizontalRootMotion(clip);
        clipCache.set(name, clip);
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

  async function init(){
    if(initPromise) return initPromise;
    loading = true;
    initPromise = (async () => {
      try{
        const res = await fetch(asset(MANIFEST_URL));
        if(!res.ok){
          manifest = {available: false, characters: {}, animations: {}};
          initialized = true;
          loading = false;
          return {available: false, manifest};
        }
        const data = await res.json();
        const characters = data?.characters && typeof data.characters === 'object' ? data.characters : {};
        const animations = data?.animations && typeof data.animations === 'object' ? data.animations : {};
        const hasCharacter = Object.keys(characters).length > 0;
        const available = Boolean(data?.available && hasCharacter);
        manifest = {available, characters, animations};

        if(available){
          void Promise.allSettled(Object.keys(animations).map(k => loadClip(k)));
        }

        initialized = true;
        loading = false;
        return {available: isAvailable(), manifest};
      } catch(err){
        lastError = err?.message || String(err);
        manifest = {available: false, characters: {}, animations: {}};
        initialized = true;
        loading = false;
        return {available: false, manifest};
      }
    })();
    return initPromise;
  }

  function isAvailable(){
    return Boolean(manifest.available && Object.keys(manifest.characters || {}).length > 0);
  }

  function applyGIToRoot(root){
    const gi = giState.giVolume;
    if(!gi?.applyToMaterial || !root) return;
    const seen = new Set();
    root.traverse(obj => {
      if(!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for(const mat of mats){
        if(!mat || seen.has(mat)) continue;
        seen.add(mat);
        gi.applyToMaterial(mat, {
          nightUniform: giState.nightUniform,
          strengthUniform: giState.strengthUniform,
          isCharacter: true
        });
      }
    });
  }

  function setGIVolume(giVolume, { nightUniform, strengthUniform } = {}){
    giState.giVolume = giVolume || null;
    if(nightUniform !== undefined) giState.nightUniform = nightUniform;
    if(strengthUniform !== undefined) giState.strengthUniform = strengthUniform;
    for(const inst of activeInstances){
      if(inst.root) applyGIToRoot(inst.root);
    }
  }

  function populateInstance(inst, baseModel, clips){
    if(inst.disposed || !baseModel) return;
    const root = cloneSkinned(baseModel);
    root.userData.headTopY = baseModel.userData?.headTopY;
    inst.styleMats = cloneInstanceMaterials(T, root);

    const bones = findSkeletonBones(root);
    inst.bones = bones;
    inst.accessories = mountGear(T, kit, root, bones, inst.gender);
    root.traverse(obj => { if(obj.isSkinnedMesh && /hair/i.test(obj.name)) inst.accessories.hair.push({mesh: obj, loose: obj.geometry, pressed: null}); });
    inst.root = root;
    applyGIToRoot(root);

    const targetHips = findMainHipsBone(root);
    const targetHipsY = targetHips ? Math.abs(targetHips.position.y) : 0;

    const mixer = new T.AnimationMixer(root);
    const actions = {};
    for(const [name, clip] of clips){
      if(!clip) continue;
      const bound = rebindClipToSkeleton(clip, root, targetHipsY);
      const action = mixer.clipAction(bound);
      if(LOOP_ONCE_CLIPS.has(name)){
        action.setLoop(T.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(T.LoopRepeat, Infinity);
      }
      action.enabled = true;
      action.setEffectiveWeight(0);
      actions[name] = action;
    }

    inst.mixer = mixer;
    inst.actions = actions;
    inst.group.add(root);
    inst.ready = true;

    applyInstanceStyle(T, inst, inst.avatar, kit);

    // Start concurrent locomotion clips (idle at weight 1, walk/run ready at weight 0)
    const idleAct = actions.idle || findBestAvailableAction(actions, 'idle')?.action;
    if(idleAct){
      idleAct.reset().setEffectiveWeight(1).play();
      inst.activeAction = idleAct;
      inst.currentState = 'idle';
    }
    if(actions.walk){
      actions.walk.reset().setEffectiveWeight(0).play();
      actions.walk.paused = true;
    }
    if(actions.run){
      actions.run.reset().setEffectiveWeight(0).play();
      actions.run.paused = true;
    }
  }

  function createInstance(avatar = {}){
    const normalized = normalizeAvatar(avatar);
    const gender = resolveGenderKey(normalized.gender);
    const inst = {
      group: new T.Group(),
      ready: false,
      failed: false,
      disposed: false,
      gender,
      avatar: normalized,
      root: null,
      mixer: null,
      actions: {},
      styleMats: null,
      bones: null,
      accessories: null,
      activeAction: null,
      currentState: null,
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
      },
      whenReady: null
    };
    inst.group.name = `mixamo-player-${gender || 'none'}`;
    activeInstances.add(inst);

    const cachedModel = gender ? characterCache.get(gender) : null;
    const animKeys = Object.keys(manifest.animations || {});
    const allClipsCached = animKeys.every(k => clipCache.has(k));

    if(isAvailable() && cachedModel && allClipsCached){
      const clips = animKeys.map(k => [k, clipCache.get(k)]);
      populateInstance(inst, cachedModel, clips);
      inst.whenReady = Promise.resolve(inst);
      return inst;
    }

    inst.whenReady = (async () => {
      const {available} = await init();
      if(!available || inst.disposed){
        inst.failed = !available;
        return inst;
      }
      const targetGender = resolveGenderKey(inst.avatar.gender);
      inst.gender = targetGender;
      const [baseModel, ...clipEntries] = await Promise.all([
        loadCharacterBase(targetGender),
        ...Object.keys(manifest.animations || {}).map(async k => [k, await loadClip(k)])
      ]);
      if(!baseModel || inst.disposed){
        inst.failed = !baseModel;
        return inst;
      }
      populateInstance(inst, baseModel, clipEntries);
      return inst;
    })();

    return inst;
  }

  function updateAvatarStyle(inst, avatar){
    if(!inst || inst.disposed) return;
    const normalized = normalizeAvatar(avatar);
    inst.avatar = normalized;
    if(inst.ready && inst.root){
      applyInstanceStyle(T, inst, normalized, kit);
    }
  }

  function updateInstance(inst, state = {}){
    if(!inst || inst.disposed || !inst.ready || !inst.mixer || !inst.root) return;
    const dt = clamp(Number(state.dt) || 0.016, 0, 0.1);
    const loco = inst.loco;
    const actions = inst.actions;

    const overrideDesired = resolveOverrideClip(state);
    const overrideMatch = overrideDesired ? findBestAvailableAction(actions, overrideDesired) : null;

    const grounded = state.grounded !== false;
    const rawSpeed = (overrideDesired || !grounded) ? 0 : Math.max(0, Number(state.speed) || 0);
    loco.smoothSpeed = damp(loco.smoothSpeed, rawSpeed, rawSpeed > loco.smoothSpeed ? 14 : 11, dt);

    const accel = Number.isFinite(state.accel)
      ? clamp(state.accel, -25, 25)
      : clamp((rawSpeed - loco.prevSpeed) / Math.max(dt, 0.008), -25, 25);
    loco.prevSpeed = rawSpeed;
    const turnRate = clamp(Number(state.turnRate) || 0, -6, 6);

    // Handle non-locomotion overrides (sit / jump / wave / dance / meditate)
    if(overrideMatch){
      const {key, action} = overrideMatch;
      if(action !== loco.overrideAction){
        if(loco.overrideAction){
          loco.overrideAction.setEffectiveWeight(0);
        }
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

    // Continuous Locomotion Blend Tree (idle / walk / run)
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

    // Phase-synchronize walk & run without calling action.reset()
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

    // Procedural turn banking & acceleration lean on inst.root
    const movingBlend = clamp(loco.smoothSpeed / 4.2, 0, 1);
    const allowLean = !overrideDesired && grounded;
    const targetBankZ = allowLean ? clamp(-turnRate * 0.045 * movingBlend, -0.14, 0.14) : 0;
    const targetLeanX = allowLean ? clamp(accel * 0.0075 + smoothstep(loco.smoothSpeed, 4.8, 7.6) * 0.045, -0.14, 0.14) : 0;
    loco.bankZ = damp(loco.bankZ, targetBankZ, 10, dt);
    loco.leanX = damp(loco.leanX, targetLeanX, 10, dt);
    inst.root.rotation.z = loco.bankZ;
    inst.root.rotation.x = loco.leanX;

    inst.mixer.update(dt);
  }

  function disposeInstance(inst){
    if(!inst || inst.disposed) return;
    activeInstances.delete(inst);
    inst.disposed = true;
    if(inst.mixer){
      inst.mixer.stopAllAction();
      if(inst.root) inst.mixer.uncacheRoot(inst.root);
    }
    if(inst.root){
      inst.root.traverse(obj => {
        if(!obj.isMesh || obj === inst.accessories?.lens) return;   // mắt kính dùng chung chất liệu với mọi người
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for(const m of mats) m?.dispose?.();
      });
      inst.group.remove(inst.root);
    }
    inst.actions = {};
    inst.styleMats = null;
    inst.bones = null;
    inst.accessories = null;
    inst.activeAction = null;
    inst.root = null;
    inst.mixer = null;
    inst.ready = false;
  }

  function getStatus(){
    return {
      initialized,
      available: isAvailable(),
      loading,
      characters: Object.keys(manifest.characters || {}),
      animations: Object.keys(manifest.animations || {}),
      loadedCharacters: [...characterCache.keys()],
      loadedAnimations: [...clipCache.keys()],
      error: lastError
    };
  }

  return {init, isAvailable, createInstance, updateAvatarStyle, updateInstance, disposeInstance, getStatus, setGIVolume};
}
