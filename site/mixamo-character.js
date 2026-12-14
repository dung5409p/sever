import {FBXLoader} from './vendor/FBXLoader.js';
import {clone as cloneSkinned} from './vendor/SkeletonUtils.js';
import {avatarDefaults, normalizeAvatar, skinTones, hairTones, uniformAccents} from '/student.js';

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

function classifyPart(meshName, matName){
  const tag = `${meshName || ''} ${matName || ''}`.toLowerCase();
  if(/hair|brow|lash|pony|bangs|tóc/.test(tag)) return 'hair';
  if(/skin|face|head|body|hand|arm|neck|ear|eyelid|mouth/.test(tag) && !/cloth|shirt|jacket|pant|skirt|shoe|boot|top|bottom|suit|uniform/.test(tag)) return 'skin';
  if(/shirt|jacket|coat|sweater|vest|torso|top|blouse|hoodie|uniform|tunic/.test(tag)) return 'top';
  if(/pant|trouser|skirt|short|jean|bottom|leg/.test(tag)) return 'bottom';
  if(/shoe|boot|sneaker|foot|sole/.test(tag)) return 'shoes';
  return 'other';
}

function toCleanStandardMaterial(T, mat, part){
  if(!mat) return mat;
  const isAlphaCutout = Boolean(
    mat.alphaMap ||
    (mat.transparent && (part === 'hair' || /lash|hair|brow/i.test(mat.name || '')))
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
      emissiveIntensity: mat.emissiveIntensity ?? 0,
      roughness: 0.78,
      metalness: 0.04
    });
  } else {
    next.roughness = Math.max(0.68, mat.roughness ?? 0.78);
    next.metalness = Math.min(0.08, mat.metalness ?? 0.04);
  }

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
  next.needsUpdate = true;
  next.userData = {
    ...next.userData,
    mixamoPart: part,
    baseColorHex: next.color ? next.color.getHex() : 0xffffff
  };
  return next;
}

function normalizeCharacterModel(T, rawModel, gender){
  const root = new T.Group();
  root.name = `mixamo-${gender}`;
  root.add(rawModel);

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

function cloneInstanceMaterials(root){
  const buckets = {skin: [], hair: [], top: [], bottom: [], shoes: [], other: []};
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
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });
  return buckets;
}

function buildBoneMountedAccessories(T, root, bones, gender){
  const mounts = {
    headGroup: null,
    spineGroup: null,
    glasses: null,
    cap: null,
    headphones: null,
    backpack: null,
    scarf: null,
    hoodieHood: null,
    scarfMat: null,
    hoodMat: null
  };
  if(!bones.head && !bones.spine2) return mounts;

  root.updateMatrixWorld(true);
  const rootWorldQ = new T.Quaternion();
  root.getWorldQuaternion(rootWorldQ);

  const makeAlignedMount = bone => {
    if(!bone) return null;
    const g = new T.Group();
    const bwScale = new T.Vector3();
    const bwQuat = new T.Quaternion();
    bone.getWorldScale(bwScale);
    bone.getWorldQuaternion(bwQuat);
    const invScale = 1 / (Math.abs(bwScale.y) > 1e-4 ? bwScale.y : 0.01);
    g.scale.setScalar(invScale);
    g.quaternion.copy(bwQuat).invert().multiply(rootWorldQ);
    bone.add(g);
    return g;
  };

  if(bones.head){
    const headMount = makeAlignedMount(bones.head);
    headMount.name = 'mixamo-head-accessories';
    mounts.headGroup = headMount;

    const headWorldPos = new T.Vector3();
    bones.head.getWorldPosition(headWorldPos);
    const headTopY = root.userData.headTopY ?? TARGET_HEIGHT[gender] ?? 1.64;
    const skullH = clamp(headTopY - headWorldPos.y, 0.14, 0.27);
    const eyeY = skullH * 0.44;
    const crownY = skullH - 0.045;

    // 1. Glasses
    const glasses = new T.Group();
    glasses.position.set(0, eyeY, 0.098);
    const frameMat = new T.MeshStandardMaterial({color: 0x1a2030, roughness: 0.32, metalness: 0.55});
    const lensMat = new T.MeshPhysicalMaterial({color: 0x9bdcff, transparent: true, opacity: 0.34, roughness: 0.12, metalness: 0.1});
    for(const sx of [-1, 1]){
      const rim = new T.Mesh(new T.BoxGeometry(0.052, 0.032, 0.008), frameMat);
      rim.position.set(sx * 0.034, 0, 0);
      glasses.add(rim);
      const lens = new T.Mesh(new T.BoxGeometry(0.044, 0.024, 0.005), lensMat);
      lens.position.set(sx * 0.034, 0, 0.002);
      glasses.add(lens);
      const temple = new T.Mesh(new T.BoxGeometry(0.006, 0.007, 0.115), frameMat);
      temple.position.set(sx * 0.060, 0.004, -0.056);
      glasses.add(temple);
    }
    const bridge = new T.Mesh(new T.BoxGeometry(0.022, 0.007, 0.008), frameMat);
    bridge.position.set(0, 0.004, 0);
    glasses.add(bridge);
    glasses.visible = false;
    headMount.add(glasses);
    mounts.glasses = glasses;

    // 2. Baseball Cap
    const cap = new T.Group();
    cap.position.set(0, crownY, -0.008);
    const capMainMat = new T.MeshStandardMaterial({color: 0x24539c, roughness: 0.72});
    const capTrimMat = new T.MeshStandardMaterial({color: 0xf4f6fa, roughness: 0.65});
    const crown = new T.Mesh(new T.SphereGeometry(0.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), capMainMat);
    crown.scale.set(0.95, 0.88, 1.04);
    crown.castShadow = true;
    cap.add(crown);
    const brim = new T.Mesh(new T.CylinderGeometry(0.114, 0.118, 0.012, 16, 1, false, -Math.PI * 0.34, Math.PI * 0.68), capMainMat);
    brim.position.set(0, 0.008, 0.048);
    brim.rotation.x = 0.08;
    cap.add(brim);
    const button = new T.Mesh(new T.SphereGeometry(0.012, 8, 6), capTrimMat);
    button.position.set(0, 0.098, 0);
    cap.add(button);
    cap.visible = false;
    headMount.add(cap);
    mounts.cap = cap;

    // 3. Headphones
    const headphones = new T.Group();
    headphones.position.set(0, eyeY + 0.005, -0.005);
    const bandMat = new T.MeshStandardMaterial({color: 0x1d2536, roughness: 0.42, metalness: 0.35});
    const padMat = new T.MeshStandardMaterial({color: 0x2d3748, roughness: 0.80});
    const accentMat = new T.MeshStandardMaterial({color: 0x35d6c5, emissive: 0x13635c, emissiveIntensity: 0.45, roughness: 0.35});
    const band = new T.Mesh(new T.TorusGeometry(0.112, 0.012, 8, 22, Math.PI), bandMat);
    band.position.y = 0.018;
    headphones.add(band);
    for(const sx of [-1, 1]){
      const cup = new T.Mesh(new T.CylinderGeometry(0.036, 0.036, 0.026, 14), bandMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(sx * 0.106, 0, 0);
      headphones.add(cup);
      const pad = new T.Mesh(new T.CylinderGeometry(0.032, 0.032, 0.014, 14), padMat);
      pad.rotation.z = Math.PI / 2;
      pad.position.set(sx * 0.094, 0, 0);
      headphones.add(pad);
      const ring = new T.Mesh(new T.TorusGeometry(0.025, 0.005, 6, 16), accentMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(sx * 0.120, 0, 0);
      headphones.add(ring);
    }
    headphones.visible = false;
    headMount.add(headphones);
    mounts.headphones = headphones;
  }

  if(bones.spine2){
    const spineMount = makeAlignedMount(bones.spine2);
    spineMount.name = 'mixamo-spine-accessories';
    mounts.spineGroup = spineMount;

    // 4. Backpack
    const backpack = new T.Group();
    backpack.position.set(0, 0.01, -0.145);
    const packMat = new T.MeshStandardMaterial({color: gender === 'female' ? 0x2f4b6e : 0x263244, roughness: 0.82});
    const zipMat = new T.MeshStandardMaterial({color: 0xd4a954, metalness: 0.65, roughness: 0.32});
    const body = new T.Mesh(new T.CapsuleGeometry(0.105, 0.13, 6, 12), packMat);
    body.scale.set(1.12, 1.0, 0.60);
    body.castShadow = true;
    backpack.add(body);
    const pocket = new T.Mesh(new T.BoxGeometry(0.16, 0.11, 0.042), packMat);
    pocket.position.set(0, -0.045, -0.056);
    backpack.add(pocket);
    const zip = new T.Mesh(new T.BoxGeometry(0.14, 0.012, 0.014), zipMat);
    zip.position.set(0, 0.012, -0.075);
    backpack.add(zip);
    for(const sx of [-1, 1]){
      const strap = new T.Mesh(new T.BoxGeometry(0.032, 0.24, 0.022), packMat);
      strap.position.set(sx * 0.078, 0.04, 0.095);
      backpack.add(strap);
    }
    backpack.visible = false;
    spineMount.add(backpack);
    mounts.backpack = backpack;

    // 5. Scarf
    const scarf = new T.Group();
    scarf.position.set(0, 0.165, 0.01);
    const scarfMat = new T.MeshStandardMaterial({color: 0xc4353f, roughness: 0.86});
    const scarfTrimMat = new T.MeshStandardMaterial({color: 0xf4d58d, roughness: 0.78});
    const wrap = new T.Mesh(new T.TorusGeometry(0.082, 0.026, 8, 20), scarfMat);
    wrap.rotation.x = Math.PI / 2;
    scarf.add(wrap);
    const tail = new T.Mesh(new T.BoxGeometry(0.058, 0.19, 0.020), scarfMat);
    tail.position.set(0.038, -0.095, 0.072);
    tail.rotation.set(-0.14, 0, -0.10);
    scarf.add(tail);
    const stripe = new T.Mesh(new T.BoxGeometry(0.060, 0.022, 0.022), scarfTrimMat);
    stripe.position.set(0.046, -0.155, 0.082);
    stripe.rotation.set(-0.14, 0, -0.10);
    scarf.add(stripe);
    scarf.visible = false;
    spineMount.add(scarf);
    mounts.scarf = scarf;
    mounts.scarfMat = scarfMat;

    // Subtle draped hood for Hoodie uniform
    const hoodieHood = new T.Group();
    hoodieHood.position.set(0, 0.14, -0.09);
    const hoodMat = new T.MeshStandardMaterial({color: 0x355c7d, roughness: 0.86});
    const hoodMesh = new T.Mesh(new T.SphereGeometry(0.095, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), hoodMat);
    hoodMesh.rotation.x = -Math.PI * 0.36;
    hoodMesh.scale.set(1.12, 0.85, 1.0);
    hoodieHood.add(hoodMesh);
    hoodieHood.visible = false;
    spineMount.add(hoodieHood);
    mounts.hoodieHood = hoodieHood;
    mounts.hoodMat = hoodMat;
  }

  return mounts;
}

function applyInstanceStyle(T, inst, avatar, baseColor, tintColor){
  if(!inst || inst.disposed || !inst.root) return;
  const a = normalizeAvatar(avatar);
  inst.avatar = a;

  const skinHex = skinTones[a.skin] ?? skinTones.light;
  const hairHex = hairTones[a.hairColor] ?? hairTones.dark;
  const baseTopHex = uniformAccents[a.uniform] ?? uniformAccents.shirt;
  const topHex = a.topColor || baseTopHex;
  const defaultBottomHex = a.uniform === 'sport' ? '#254273' : a.uniform === 'aodai' ? '#eef2f8' : '#222d4b';
  const bottomHex = a.bottomColor || defaultBottomHex;

  const mats = inst.styleMats;
  if(mats){
    for(const mat of mats.skin){
      baseColor.setHex(mat.userData?.baseColorHex ?? 0xffffff);
      if(mat.map) mat.color.copy(baseColor);
      else mat.color.set(skinHex);
    }
    for(const mat of mats.hair){
      baseColor.setHex(mat.userData?.baseColorHex ?? 0xffffff);
      if(mat.map){
        tintColor.set(hairHex);
        mat.color.copy(baseColor).lerp(tintColor, 0.36);
      } else {
        mat.color.set(hairHex);
      }
    }
    for(const mat of mats.top){
      baseColor.setHex(mat.userData?.baseColorHex ?? 0xffffff);
      if(mat.map){
        if(a.topColor){
          tintColor.set(a.topColor);
          mat.color.copy(baseColor).lerp(tintColor, 0.62);
        } else if(a.uniform === 'shirt'){
          mat.color.copy(baseColor);
        } else {
          tintColor.set(baseTopHex);
          mat.color.copy(baseColor).lerp(tintColor, a.uniform === 'aodai' ? 0.34 : 0.50);
        }
      } else {
        mat.color.set(topHex);
      }
    }
    for(const mat of mats.bottom){
      baseColor.setHex(mat.userData?.baseColorHex ?? 0xffffff);
      if(mat.map){
        if(a.bottomColor){
          tintColor.set(a.bottomColor);
          mat.color.copy(baseColor).lerp(tintColor, 0.62);
        } else if(a.uniform === 'sport' || a.uniform === 'aodai'){
          tintColor.set(defaultBottomHex);
          mat.color.copy(baseColor).lerp(tintColor, 0.42);
        } else {
          mat.color.copy(baseColor);
        }
      } else {
        mat.color.set(bottomHex);
      }
    }
  }

  const m = inst.accessories;
  if(m){
    if(m.glasses) m.glasses.visible = a.accessory === 'glasses';
    if(m.cap) m.cap.visible = a.accessory === 'cap';
    if(m.headphones) m.headphones.visible = a.accessory === 'headphones';
    if(m.backpack) m.backpack.visible = a.accessory === 'backpack';
    if(m.scarf) m.scarf.visible = a.accessory === 'scarf';
    if(m.hoodieHood){
      m.hoodieHood.visible = a.uniform === 'hoodie';
      if(m.hoodMat) m.hoodMat.color.set(a.topColor || uniformAccents.hoodie);
    }
  }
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
  const loader = new FBXLoader();
  const scratchBaseColor = new T.Color();
  const scratchTintColor = new T.Color();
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
    if(typeof entry === 'string') return entry;
    return entry.url || entry.path || null;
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
        const res = await fetch(MANIFEST_URL, {cache: 'no-cache'});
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
    inst.styleMats = cloneInstanceMaterials(root);

    const bones = findSkeletonBones(root);
    inst.bones = bones;
    inst.accessories = buildBoneMountedAccessories(T, root, bones, inst.gender);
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

    applyInstanceStyle(T, inst, inst.avatar, scratchBaseColor, scratchTintColor);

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
      applyInstanceStyle(T, inst, normalized, scratchBaseColor, scratchTintColor);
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
        if(!obj.isMesh) return;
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
