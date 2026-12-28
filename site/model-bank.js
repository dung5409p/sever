// =============================================================================
// MODEL BANK - kho mô hình dựng bằng Blender
//   Đọc thẳng GLB nén kiểu KHR_mesh_quantization, không cần kéo cả GLTFLoader vào lúc mở game.
//   mesh() trả về vật thể ngay lập tức với hình tạm đủ thuộc tính, nên shader được biên dịch
//   trong màn chờ; hình thật thế chỗ khi tải xong.
// =============================================================================
import { grab } from '/asset-url.js';

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

// Màu đỉnh lưu theo sRGB để không vỡ dải ở vùng tối
const LINEAR = Uint16Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return Math.round((c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * 65535);
});

export function createModelBank(T, { base = '/assets/models/' } = {}) {
  const files = new Map();
  let pending = 0;
  const waiters = [];

  function parse(buffer) {
    const head = new DataView(buffer);
    if (head.getUint32(0, true) !== 0x46546C67) throw new Error('không phải GLB');
    const size = head.getUint32(12, true);
    const js = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
    const read = index => {
      const a = js.accessors[index], v = js.bufferViews[a.bufferView], A = ARRAYS[a.componentType], n = WIDTH[a.type];
      const step = (v.byteStride || n * A.BYTES_PER_ELEMENT) / A.BYTES_PER_ELEMENT;
      return { a, n, step, raw: new A(buffer, 28 + size + (v.byteOffset || 0) + (a.byteOffset || 0), step * (a.count - 1) + n) };
    };
    // Bỏ phần đệm 4 byte và nhân tỉ lệ một lần, về sau mọi công cụ dùng như hình thường
    const plain = ({ a, n, step, raw }, width = n, scale = 1, shift = [0, 0, 0]) => {
      const k = a.normalized ? scale / FULL[a.componentType] : scale, out = new Float32Array(a.count * width);
      for (let i = 0; i < a.count; i++) for (let j = 0; j < width; j++) out[i * width + j] = raw[i * step + j] * k + (shift[j] ?? 0);
      return new T.BufferAttribute(out, width);
    };
    const packed = ({ a, step, raw }, width) => {
      if (step === width) return new T.BufferAttribute(raw, width, Boolean(a.normalized));
      const whole = new raw.constructor(step * a.count); whole.set(raw);
      return new T.InterleavedBufferAttribute(new T.InterleavedBuffer(whole, step), width, 0, Boolean(a.normalized));
    };

    const parts = new Map();
    for (const node of js.nodes) {
      const prim = js.meshes[node.mesh].primitives[0], g = new T.BufferGeometry(), at = prim.attributes;
      g.setAttribute('position', plain(read(at.POSITION), 3, node.scale?.[0] ?? 1, node.translation));
      g.setAttribute('normal', packed(read(at.NORMAL), 3));
      if (at.TEXCOORD_0 !== undefined) {
        // glTF đặt gốc ảnh ở trên; kho texture của game đặt ở dưới
        const { a, step, raw } = read(at.TEXCOORD_0), out = new Uint16Array(a.count * 2);
        for (let i = 0; i < a.count; i++) { out[i * 2] = raw[i * step]; out[i * 2 + 1] = 65535 - raw[i * step + 1]; }
        g.setAttribute('uv', new T.BufferAttribute(out, 2, true));
      }
      // Cùng kiểu dữ liệu với Batch của world-kit nên dùng chung được chương trình "sơn"
      if (at.COLOR_0 !== undefined) {
        const { a, step, raw } = read(at.COLOR_0), out = new Uint16Array(a.count * 4).fill(65535);
        for (let i = 0; i < a.count; i++) for (let j = 0; j < 3; j++) out[i * 4 + j] = LINEAR[raw[i * step + j]];
        g.setAttribute('color', new T.BufferAttribute(out, 4, true));
      }
      if (at._PBR !== undefined) g.setAttribute('aPbr', packed(read(at._PBR), 4));
      if (at.JOINTS_0 !== undefined) g.setAttribute('skinIndex', packed(read(at.JOINTS_0), 4));
      if (at.WEIGHTS_0 !== undefined) g.setAttribute('skinWeight', packed(read(at.WEIGHTS_0), 4));
      if (at._SLOT !== undefined) g.setAttribute('aSlot', packed(read(at._SLOT), 4));
      if (at._FLOW !== undefined) g.setAttribute('aFlow', packed(read(at._FLOW), 4));
      if (at._BLINK !== undefined) g.setAttribute('aBlink', packed(read(at._BLINK), 4));
      if (at._SMILE !== undefined) g.setAttribute('aSmile', packed(read(at._SMILE), 4));
      g.setIndex(new T.BufferAttribute(read(prim.indices).raw, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      parts.set(node.name, g);
    }
    return parts;
  }

  function load(file) {
    if (!files.has(file)) {
      pending++;
      const job = grab(base + file).then(r => r.arrayBuffer()).then(parse);
      job.catch(error => console.warn('Thiếu mô hình', file, error)).then(() => { if (--pending === 0) for (const w of waiters.splice(0)) w(); });
      files.set(file, job);
    }
    return files.get(file);
  }

  // Tam giác suy biến mang đủ thuộc tính để chương trình shader trùng với hình thật
  function stub(painted) {
    const g = new T.BufferGeometry(), put = (name, n, v = 0) => g.setAttribute(name, new T.BufferAttribute(new Float32Array(3 * n).fill(v), n));
    put('position', 3); put('normal', 3, .577); put('uv', 2);
    if (painted) { put('color', 4, 1); put('aPbr', 4, .5); }
    return g;
  }

  function mesh(file, name, material, { cast = true, receive = true, painted = false } = {}) {
    const m = new T.Mesh(stub(painted), material);
    m.name = name; m.castShadow = cast; m.receiveShadow = receive;
    load(file).then(parts => {
      const g = parts.get(name);
      if (!g) throw new Error(`${file} không có "${name}"`);
      m.geometry.dispose(); m.geometry = g;
    }).catch(() => { /* đã cảnh báo ở load(): cảnh vẫn chạy, chỉ thiếu vật thể này */ });
    return m;
  }

  // Nhiều bản của cùng một hình: ma trận đặt trước, hình tới sau
  function instances(file, name, material, matrices, { cast = true, receive = true, painted = false, colors } = {}) {
    const m = new T.InstancedMesh(stub(painted), material, matrices.length);
    m.name = name; m.castShadow = cast; m.receiveShadow = receive;
    matrices.forEach((x, i) => { m.setMatrixAt(i, x); if (colors) m.setColorAt(i, colors[i]); });
    load(file).then(parts => {
      const g = parts.get(name);
      if (!g) throw new Error(`${file} không có "${name}"`);
      m.geometry.dispose(); m.geometry = g; m.computeBoundingSphere(); m.computeBoundingBox();
    }).catch(() => {});
    return m;
  }

  const ready = () => (pending ? new Promise(r => waiters.push(r)) : Promise.resolve());
  return { load, mesh, instances, ready };
}
