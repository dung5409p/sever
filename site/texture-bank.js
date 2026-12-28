// =============================================================================
// TEXTURE BANK - kho texture PBR dùng chung
//   Mỗi ảnh chỉ tải và nằm trên GPU đúng 1 lần, dù bao nhiêu vật liệu dùng tới.
//   Texture có sẵn điểm ảnh tạm màu trung bình ngay từ đầu nên vật liệu không phải
//   biên dịch lại shader khi ảnh thật về (trước đây mỗi vật liệu biên dịch tới 4 lần).
// =============================================================================
import { asset, grab } from '/asset-url.js';

const AVERAGE = {
  asphalt: 0x757470, bark: 0x5c4e41, brick_border: 0x7e4b35, concrete_white: 0xe3dfd1, corrugated: 0xdbd8d6, courtyard_tile: 0xa15f4a,
  floor_tile: 0xddd7c9, grass: 0x4e6d2d, pillar_red: 0xad3c31, plaster_cream: 0xe3bb79, roof_metal: 0xab3f32, sidewalk: 0x9b7460,
  stone_tower: 0xbe9a6d, terrazzo: 0xbab1a1, wood_desk: 0xbf8a4f, wood_varnish: 0xa66b36
};

const asIs = flipY => ({ imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
// Safari đời cũ có createImageBitmap nhưng lờ lệnh lật ảnh đi: thử một ảnh 1×2 rồi mới tin
let flips = null;
const canFlip = () => flips ??= (async () => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 2;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#f00'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#00f'; x.fillRect(0, 1, 1, 1);
  const image = await createImageBitmap(await new Promise(done => c.toBlob(done)), asIs(true));
  x.drawImage(image, 0, 0); image.close();
  return x.getImageData(0, 0, 1, 1).data[2] > 128;
})().catch(() => false);

// Giải mã ảnh ở luồng nền (ImageBitmap): lúc đưa lên GPU không còn đứng hình vì giải nén.
async function decodeImage(T, path, flipY) {
  if (await canFlip()) {
    try {
      const image = await createImageBitmap(await (await grab(path)).blob(), asIs(flipY));
      return { image, flipped: true };
    } catch { /* thử lại bằng thẻ ảnh thường */ }
  }
  const image = await new T.ImageLoader().loadAsync(asset(path));
  try { await image.decode?.(); } catch { /* ảnh vẫn dùng được, chỉ giải mã trễ hơn */ }
  return { image, flipped: false };
}

// Ảnh lẻ của nhân vật, bàn tay, vỏ xe: trả về khi đã giải mã xong. Ai xin cùng một ảnh thì dùng chung một bản
const shared = new Map();
export function loadPicture(T, file, { aniso = 4, color = false, repeat = false } = {}) {
  const key = [file, aniso, color, repeat].join();
  if (!shared.has(key)) { const job = picture(T, file, aniso, color, repeat); shared.set(key, job); job.catch(() => shared.delete(key)); }
  return shared.get(key);
}
async function picture(T, file, aniso, color, repeat) {
  const { image, flipped } = await decodeImage(T, '/assets/textures/' + file, true), t = new T.Texture(image);
  if (color) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = T.RepeatWrapping;
  t.anisotropy = aniso; t.flipY = !flipped; t.needsUpdate = true;
  return t;
}

export function createTextureBank(T, { aniso = 4, base = '/assets/textures/' } = {}) {
  const files = new Map();
  // Ảnh độ nhám chỉ có một kênh xám: giữ một kênh trên GPU thay vì bốn kênh giống nhau
  const chunk = T.ShaderChunk, rough = 'roughnessFactor *= texelRoughness.g;';
  if (chunk.roughnessmap_fragment.includes(rough) && !chunk.roughnessmap_fragment.includes('ROUGH_RED'))
    chunk.roughnessmap_fragment = chunk.roughnessmap_fragment.replace(rough, `#ifdef ROUGH_RED
	roughnessFactor *= texelRoughness.r;
#else
	${rough}
#endif`);
  let pending = 0;
  const waiters = [];
  const settle = () => { if (--pending === 0) for (const w of waiters.splice(0)) w(); };

  function pixel(hex, alpha = 255) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const x = c.getContext('2d');
    x.fillStyle = '#' + hex.toString(16).padStart(6, '0'); x.globalAlpha = alpha / 255; x.fillRect(0, 0, 1, 1);
    return c;
  }

  function fetchInto(f, file) {
    pending++;
    return decodeImage(T, base + file, f.flipY).then(({ image, flipped }) => {
      // Bộ nhớ GPU của điểm ảnh tạm có kích thước cố định nên phải giải phóng trước.
      for (const t of f.variants.values()) t.dispose();
      f.root.image = image; f.freed = false;
      for (const t of f.variants.values()) { if (flipped) t.flipY = false; t.needsUpdate = true; }
    }).catch(error => console.warn('Thiếu texture', file, error)).then(settle);
  }
  // Ảnh đã nằm trên GPU thì bản giải nén trong RAM (4 MB cho mỗi ảnh 1024) là đồ thừa. Trả về số ảnh còn chờ
  function release(renderer) {
    let left = 0;
    for (const f of files.values()) {
      if (f.freed) continue;
      const image = f.root.image;
      if (typeof ImageBitmap === 'undefined' || !(image instanceof ImageBitmap)) continue;
      if ([...f.variants.values()].some(t => renderer.properties.get(t).__version !== t.version)) { left++; continue; }
      image.close(); f.freed = true;
    }
    return left;
  }
  // Máy vừa mất rồi lấy lại GPU: ảnh nào đã bỏ bản RAM thì đặt điểm ảnh tạm rồi tải lại (có sẵn trong bộ nhớ đệm)
  function restore() {
    const jobs = [];
    for (const [file, f] of files) if (f.freed) {
      f.root.image = f.stub(); f.freed = false;
      for (const t of f.variants.values()) { t.flipY = f.flipY; t.needsUpdate = true; }
      jobs.push(fetchInto(f, file));
    }
    return Promise.all(jobs);
  }

  // Trả về texture dùng được ngay; ảnh thật thế chỗ khi giải mã xong.
  function get(file, { color = true, rx = 1, ry = 1, repeat = true, placeholder = 0x808080, alpha = 255, flipY = true, gray = false } = {}) {
    let f = files.get(file);
    if (!f) {
      const root = new T.Texture(pixel(placeholder, alpha));
      root.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
      if (gray) root.format = T.RedFormat;
      root.flipY = flipY;
      root.anisotropy = aniso;
      root.wrapS = root.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
      if (color) root.userData.average = placeholder;
      root.needsUpdate = true;
      f = { root, variants: new Map([['1,1', root]]), stub: () => pixel(placeholder, alpha), flipY, freed: false };
      files.set(file, f);
      fetchInto(f, file);
    }
    const key = `${rx},${ry}`;
    if (!f.variants.has(key)) {
      const t = f.root.clone();
      t.repeat.set(rx, ry);
      // Điểm ảnh gốc đã trả lại máy: bản này dùng chung ảnh đang nằm trên GPU, không được bắt nạp lại
      if (f.freed) t.version++; else t.needsUpdate = true;
      f.variants.set(key, t);
    }
    return f.variants.get(key);
  }

  function apply(material, name, { rx = 1, ry = 1, normalScale = 0.65, roughness = 1, metalness, albedo = true, tint } = {}) {
    if (albedo) {
      material.map = get(`${name}_albedo.webp`, { rx, ry, placeholder: AVERAGE[name] ?? 0x9a9a9a });
      if (tint !== undefined) material.color.setHex(tint);
    }
    material.bumpMap = null;
    material.normalMap = get(`${name}_normal.webp`, { rx, ry, color: false, placeholder: 0x8080ff });
    material.normalScale = new T.Vector2(normalScale, normalScale);
    material.roughnessMap = get(`${name}_roughness.webp`, { rx, ry, color: false, placeholder: 0xc0c0c0, gray: true });
    material.defines = { ...material.defines, ROUGH_RED: '' };
    material.roughness = roughness;
    if (metalness !== undefined) material.metalness = metalness;
    material.needsUpdate = true;
    return material;
  }

  const ready = () => (pending ? new Promise(r => waiters.push(r)) : Promise.resolve());
  return { get, apply, ready, release, restore };
}
