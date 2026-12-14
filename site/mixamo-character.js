import {FBXLoader} from './vendor/FBXLoader.js';
import {clone as cloneSkinned} from './vendor/SkeletonUtils.js';

const MANIFEST_URL = '/assets/mixamo/manifest.json';
const TARGET_HEIGHT = {male: 1.66, female: 1.60};
const CROSSFADE_DURATION = 0.22;

const SKIN_TONES = {light: '#ffd9c3', warm: '#d8996f', deep: '#9b614a'};
const HAIR_TONES = {dark: '#3b2f2f', brown: '#674634', black: '#252635'};
const UNIFORM_ACCENTS = {shirt: '#eef2f8', jacket: '#7a1f35', sport: '#0a63b7'};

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
  if(/shirt|jacket|coat|sweater|vest|torso|top|blouse|hoodie|uniform/.test(tag)) return 'top';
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
  return root;
}

function applyAvatarStyle(T, root, avatar){
  if(!avatar || !root) return;
  const skinHex = SKIN_TONES[avatar.skin] ?? SKIN_TONES.light;
  const hairHex = HAIR_TONES[avatar.hairColor] ?? HAIR_TONES.dark;
  const topHex = UNIFORM_ACCENTS[avatar.uniform] ?? UNIFORM_ACCENTS.shirt;
  const bottomHex = avatar.uniform === 'sport' ? '#254273' : '#222d4b';

  root.traverse(obj => {
    if(!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map(mat => {
      if(!mat) return mat;
      const cloned = mat.clone();
      const part = cloned.userData?.mixamoPart || classifyPart(obj.name, cloned.name);
      // Preserve authentic Mixamo character textures cleanly when diffuse map is present.
      if(cloned.map){
        if(cloned.userData?.baseColorHex !== undefined){
          cloned.color.setHex(cloned.userData.baseColorHex);
        }
        return cloned;
      }
      if(part === 'skin'){
        cloned.color.set(skinHex);
      } else if(part === 'hair'){
        cloned.color.set(hairHex);
      } else if(part === 'top'){
        cloned.color.set(topHex);
      } else if(part === 'bottom'){
        cloned.color.set(bottomHex);
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });
}

function resolveDesiredClip(state){
  if(!state) return 'idle';
  if(state.seated) return 'sit';
  if(state.bike) return 'sit';
  const inAir = state.grounded === false || (Math.abs(state.vy ?? 0) > 0.65 && state.grounded !== true);
  if(inAir) return 'jump';
  if(state.emote && ANIMATION_KEYS.includes(state.emote)) return state.emote;
  const speed = state.speed ?? 0;
  if(speed > 5.2) return 'run';
  if(speed > 0.25) return 'walk';
  return 'idle';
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
export function createMixamoCharacterSystem(T){
  const loader = new FBXLoader();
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
          // Preload lightweight animation clips in background without blocking init()
          // on downloading both 28–59 MB character meshes upfront.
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

  function populateInstance(inst, baseModel, clips){
    if(inst.disposed || !baseModel) return;
    const root = cloneSkinned(baseModel);
    applyAvatarStyle(T, root, inst.avatar);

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
      actions[name] = action;
    }

    inst.root = root;
    inst.mixer = mixer;
    inst.actions = actions;
    inst.group.add(root);
    inst.ready = true;

    const initial = findBestAvailableAction(actions, 'idle');
    if(initial){
      initial.action.reset().setEffectiveWeight(1).play();
      inst.activeAction = initial.action;
      inst.currentState = initial.key;
    }
  }

  function createInstance(avatar = {}){
    const gender = resolveGenderKey(avatar?.gender || 'male');
    const inst = {
      group: new T.Group(),
      ready: false,
      failed: false,
      disposed: false,
      gender,
      avatar: {...avatar},
      root: null,
      mixer: null,
      actions: {},
      activeAction: null,
      currentState: null,
      whenReady: null
    };
    inst.group.name = `mixamo-player-${gender || 'none'}`;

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
      const targetGender = resolveGenderKey(avatar?.gender || 'male');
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

  function updateInstance(inst, state = {}){
    if(!inst || inst.disposed || !inst.ready || !inst.mixer) return;
    const dt = clamp(Number(state.dt) || 0.016, 0, 0.1);
    const desired = resolveDesiredClip(state);
    const match = findBestAvailableAction(inst.actions, desired);

    if(match){
      const {key, action} = match;
      let timeScale = 1.0;
      if(key === 'walk') timeScale = clamp((state.speed ?? 3.2) / 3.2, 0.7, 1.5);
      else if(key === 'run') timeScale = clamp((state.speed ?? 6.8) / 6.8, 0.8, 1.4);

      if(action !== inst.activeAction){
        action.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).play();
        if(inst.activeAction){
          inst.activeAction.crossFadeTo(action, CROSSFADE_DURATION, false);
        }
        inst.activeAction = action;
        inst.currentState = key;
      } else {
        action.setEffectiveTimeScale(timeScale);
      }
    }

    inst.mixer.update(dt);
  }

  function disposeInstance(inst){
    if(!inst || inst.disposed) return;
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

  return {init, isAvailable, createInstance, updateInstance, disposeInstance, getStatus};
}
