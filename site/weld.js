// =============================================================================
// HÀN ĐỈNH TRÙNG
// Hình dựng bằng code là "súp" tam giác: mỗi góc một đỉnh riêng dù trùng khít với góc bên cạnh, nên GPU
// phải tính lại cùng một đỉnh ba bốn lần. Ở đây đỉnh giống nhau từng bit chỉ giữ một bản, tam giác trỏ vào.
// Thứ tự tam giác và thứ tự góc giữ nguyên: ảnh vẽ ra y hệt, chỉ nhẹ hơn.
// =============================================================================
let table = new Int32Array(0);

// streams: [mảng số, số thành phần mỗi đỉnh]; n đỉnh → {first: đỉnh gốc của từng đỉnh còn giữ, index}
export function weldStreams(streams, n) {
  // Đọc thẳng bit thô: 4 byte một lần khi vừa khít, còn lại từng byte
  const lanes = streams.map(([a, k]) => {
    const bytes = k * a.BYTES_PER_ELEMENT, wide = bytes % 4 === 0 && a.byteOffset % 4 === 0;
    return wide ? [new Uint32Array(a.buffer, a.byteOffset, n * bytes / 4), bytes / 4] : [new Uint8Array(a.buffer, a.byteOffset, n * bytes), bytes];
  });
  let cap = 16; while (cap < n * 2) cap <<= 1;
  if (table.length < cap) table = new Int32Array(cap);
  table.fill(-1, 0, cap);
  const mask = cap - 1, first = new Uint32Array(n), index = new Uint32Array(n), L = lanes.length;
  let kept = 0;
  for (let i = 0; i < n; i++) {
    let h = 0x811c9dc5;
    for (let l = 0; l < L; l++) { const b = lanes[l][0], k = lanes[l][1]; for (let q = i * k, e = q + k; q < e; q++) h = Math.imul(h ^ b[q], 0x01000193) ^ (h >>> 13); }
    h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13;
    let s = h & mask, c;
    probe: while ((c = table[s]) >= 0) {
      const f = first[c];
      for (let l = 0; l < L; l++) { const b = lanes[l][0], k = lanes[l][1]; for (let q = i * k, r = f * k, e = q + k; q < e; q++, r++) if (b[q] !== b[r]) { s = (s + 1) & mask; continue probe; } }
      break;
    }
    if (c < 0) { table[s] = c = kept; first[kept++] = i; }
    index[i] = c;
  }
  if (table.length > 1 << 20) table = new Int32Array(0);         // hình lớn hiếm khi gặp: không giữ bảng to lại
  return { first: first.slice(0, kept), index };
}

export const indexArray = (n, vertices) => vertices <= 65535 ? new Uint16Array(n) : new Uint32Array(n);

// Hình đã dựng xong, thuộc tính kiểu gì cũng được: hàn tại chỗ. Trả về số đỉnh bớt được
export function weldGeometry(T, g) {
  const names = Object.keys(g.attributes), n = g.attributes.position?.count ?? 0;
  if (g.index || n < 12 || n % 3 || g.groups.length || Object.keys(g.morphAttributes).length) return 0;
  for (const k of names) { const a = g.attributes[k]; if (a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.count !== n) return 0; }
  const { first, index } = weldStreams(names.map(k => [g.attributes[k].array, g.attributes[k].itemSize]), n), m = first.length;
  if (m > n * .8) return 0;
  for (const k of names) {
    const a = g.attributes[k], s = a.itemSize, out = new a.array.constructor(m * s);
    for (let i = 0; i < m; i++) for (let j = 0, f = first[i] * s; j < s; j++) out[i * s + j] = a.array[f + j];
    g.setAttribute(k, new T.BufferAttribute(out, s, a.normalized));
  }
  const ix = indexArray(n, m); ix.set(index);
  g.setIndex(new T.BufferAttribute(ix, 1));
  return n - m;
}

// Một hình góp vào khối lớn: đỉnh nào phải tính, tam giác trỏ vào đâu. Hình có sẵn chỉ mục thì dùng luôn
const known = new WeakMap();
export function weldOf(g, streams) {
  const n = g.attributes.position.count;
  if (g.index) return { first: null, vertices: n, index: g.index.array, count: g.index.count };
  let w = known.get(g);
  if (!w || w.count !== n) { const { first, index } = weldStreams(streams, n); known.set(g, w = { first, vertices: first.length, index, count: n }); }
  return w;
}
// Bản sao của một hình mẫu (dời chỗ, xoay) vẫn trùng đỉnh y như hình mẫu: khỏi dò lại
export function weldLike(copy, g, streams) { if (!g.index) known.set(copy, weldOf(g, streams)); }
export function weldAs(g, weld) { known.set(g, weld); }
