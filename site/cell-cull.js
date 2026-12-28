// =============================================================================
// CHỈ VẼ PHẦN ĐANG THẤY CỦA CÁC LƯỚI GỘP
// Cả trường gộp theo vật liệu để ít lệnh vẽ, nhưng vì thế một lưới trải khắp sân: máy quay thấy một góc
// là GPU phải tính đỉnh của cả trường. Với điện thoại đây là phần nặng nhất.
//   Lưới gộp : chia thành khúc 64 tam giác liền nhau, mỗi khúc một hộp bao; chỉ gửi những khúc chạm khung nhìn.
//   Lưới chung : nhiều lưới tĩnh cùng vật liệu gửi chung một lệnh, lưới gốc vẫn ở chỗ cũ để va chạm và ẩn hiện.
//   Lưới nhân bản : mỗi khung chỉ nạp các bản sao chạm khung nhìn (hoặc chạm vùng bóng đổ).
// Lựa một lần cho khung nhìn rộng hơn khung thật một chút rồi dùng lại nhiều khung hình liền, tới khi máy quay
// ra khỏi vùng đã lựa mới lựa lại: đi bộ thì vài chục khung mới tính một lần.
// Thứ tự vẽ giữ nguyên, phần bị bỏ nằm ngoài màn hình: ảnh ra giống hệt.
// =============================================================================
import { indexArray } from '/weld.js';

const CHUNK = 64, FAN = 8, WORTH = 512, GAP = CHUNK * 2 * 3;
const WIDE = 1.16, PAN = 1.1, BACK = 1.5, LENSES = 8;       // mắt nhìn rộng thêm 16% và lùi 1,5 m; máy quay từ trên cao rộng thêm 10%
const PLAIN = new Set(['position', 'normal', 'uv', 'color', 'aPbr', 'aHouse']);

export function createCellCull(T, renderer, scene, { sun: sunNow = () => null, sink = () => 0 } = {}) {
  const gl = renderer.getContext();
  let multi = gl.getExtension('WEBGL_multi_draw'), pending = null, on = true;
  renderer.domElement.addEventListener('webglcontextrestored', () => { multi = gl.getExtension('WEBGL_multi_draw'); });

  // ---- Khung nhìn: 6 mặt phẳng, mỗi mặt 4 số, phía trong là dương. k > 1 thì nới đều ra bốn phía ----
  const pv = new T.Matrix4(), mvp = new T.Matrix4(), casts = new Float64Array(24);
  function cut(m, out, k = 1, unit = false) {
    const e = m.elements;
    for (let i = 0; i < 6; i++) {
      const r = i >> 1, s = i & 1 ? -1 : 1, o = i * 4;
      let a = k * e[3] + s * e[r], b = k * e[7] + s * e[4 + r], c = k * e[11] + s * e[8 + r], d = k * e[15] + s * e[12 + r];
      if (unit) { const l = 1 / (Math.hypot(a, b, c) || 1); a *= l; b *= l; c *= l; d *= l; }
      out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = d;
    }
    return out;
  }

  // ---- Vùng đã lựa của từng máy quay: còn dùng được khi cả 8 góc khung nhìn thật vẫn nằm trong ----
  const lenses = new WeakMap(), corner = new T.Matrix4(), shift = new T.Matrix4();
  let lensCount = 0, zones = 0;
  function holds(l, inverse) {
    const e = corner.multiplyMatrices(l.clip, inverse).elements, k = l.k * .99999;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? 1 : -1, y = i & 2 ? 1 : -1, z = i & 4 ? 1 : -1, w = k * (e[3] * x + e[7] * y + e[11] * z + e[15]);
      if (!(w >= 0 && Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) <= w && Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) <= w && Math.abs(e[2] * x + e[6] * y + e[10] * z + e[14]) <= w)) return false;
    }
    return true;
  }
  function lensOf(camera, fresh = false) {
    let l = lenses.get(camera);
    if (!l) lenses.set(camera, l = { slot: lensCount++, zone: 0, k: 1, at: -1, clip: new T.Matrix4(), planes: new Float64Array(24), ball: new Float64Array(24) });
    const frame = renderer.info.render.frame;
    if (l.at === frame && !fresh) return l;
    l.at = frame;
    if (l.zone && holds(l, pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert())) return l;
    const flat = camera.projectionMatrix.elements[15] === 1;
    l.k = flat ? PAN : WIDE; l.zone = ++zones;
    l.clip.copy(camera.projectionMatrix); if (!flat) l.clip.multiply(shift.makeTranslation(0, 0, -BACK)); l.clip.multiply(camera.matrixWorldInverse);
    cut(l.clip, l.planes, l.k); cut(l.clip, l.ball, l.k, true);
    return l;
  }

  // ---- Lưới gộp ----
  const books = new WeakMap(), worlds = new WeakSet();
  function bookOf(g, least = WORTH) {
    const stamp = g.attributes.position.version + (g.index?.version ?? 0) * 1e4, had = books.get(g);
    if (had && had.stamp === stamp) return had;
    const at = g.attributes.position, ix = g.index?.array ?? null, corners = ix ? g.index.count : at.count, tris = Math.floor(corners / 3);
    const book = { stamp, chunks: null, groups: null, corners, pad: 0, tagged: false };
    books.set(g, book);
    if (tris < least || at.isInterleavedBufferAttribute || !(at.array instanceof Float32Array)) return book;
    const p = at.array, n = Math.ceil(tris / CHUNK), b = new Float32Array(n * 6), m = Math.ceil(n / FAN), up = new Float32Array(m * 6);
    for (let c = 0; c < n; c++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let k = c * CHUNK * 3, e = Math.min(tris, (c + 1) * CHUNK) * 3; k < e; k++) {
        const q = (ix ? ix[k] : k) * 3, x = p[q], y = p[q + 1], z = p[q + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const o = c * 6; b[o] = x0; b[o + 1] = y0; b[o + 2] = z0; b[o + 3] = x1; b[o + 4] = y1; b[o + 5] = z1;
    }
    for (let c = 0; c < m; c++) for (let a = 0; a < 3; a++) {
      let lo = Infinity, hi = -Infinity;
      for (let k = c * FAN, e = Math.min(n, (c + 1) * FAN); k < e; k++) { if (b[k * 6 + a] < lo) lo = b[k * 6 + a]; if (b[k * 6 + 3 + a] > hi) hi = b[k * 6 + 3 + a]; }
      up[c * 6 + a] = lo; up[c * 6 + 3 + a] = hi;
    }
    book.chunks = b; book.groups = up;
    // Lá, lúa, cờ đung đưa trong shader: nới hộp ra cho đủ chỗ. Nhà phố có số nhà thì có thể chìm xuống đất
    book.pad = Object.keys(g.attributes).some(k => !PLAIN.has(k)) ? .8 : .02;
    const tag = g.attributes.aHouse ?? g.attributes.aPbr;
    if (tag) { const k = tag.itemSize, a = tag.array; for (let i = k - 1; i < a.length && !book.tagged; i += k) if (a[i]) book.tagged = true; }
    return book;
  }

  // 0 ở ngoài, 1 chạm mép, 2 nằm trọn bên trong
  function side(P, b, o, pad, low) {
    const x0 = b[o] - pad, y0 = b[o + 1] - pad - low, z0 = b[o + 2] - pad, x1 = b[o + 3] + pad, y1 = b[o + 4] + pad, z1 = b[o + 5] + pad;
    let all = 2;
    for (let i = 0; i < 24; i += 4) {
      const A = P[i], B = P[i + 1], C = P[i + 2], D = P[i + 3];
      if (A * (A > 0 ? x1 : x0) + B * (B > 0 ? y1 : y0) + C * (C > 0 ? z1 : z0) + D < 0) return 0;
      if (all === 2 && A * (A > 0 ? x0 : x1) + B * (B > 0 ? y0 : y1) + C * (C > 0 ? z0 : z1) + D < 0) all = 1;
    }
    return all;
  }

  let starts = new Int32Array(512), counts = new Int32Array(512), runs = 0, kept = 0, wall = 0;
  function push(a, z) {
    if (runs > wall && a - (starts[runs - 1] + counts[runs - 1]) <= GAP) { kept += z - starts[runs - 1] - counts[runs - 1]; counts[runs - 1] = z - starts[runs - 1]; return; }
    if (runs === starts.length) { const s = new Int32Array(runs * 2), c = new Int32Array(runs * 2); s.set(starts); c.set(counts); starts = s; counts = c; }
    starts[runs] = a; counts[runs++] = z - a; kept += z - a;
  }
  function select(book, P, from, to, low) {
    const { chunks, groups, pad } = book, span = CHUNK * 3, n = chunks.length / 6;
    for (let c = Math.floor(from / (FAN * span)), m = groups.length / 6; c < m; c++) {
      const a = c * FAN * span; if (a >= to) break;
      if (a + FAN * span <= from) continue;
      const s = side(P, groups, c * 6, pad, low);
      if (!s) continue;
      if (s === 2) { push(Math.max(from, a), Math.min(to, a + FAN * span)); continue; }
      for (let k = c * FAN, e = Math.min(n, k + FAN); k < e; k++) {
        const q = k * span, z = Math.min(to, q + span);
        if (z > from && q < to && side(P, chunks, k * 6, pad, low)) push(Math.max(from, q), z);
      }
    }
  }

  // Mỗi lưới nhớ phần đã lựa cho từng máy quay
  const picks = new WeakMap(), spare = [];
  function pickOf(object, geometry, book, lens, a, end, spans = null) {
    let mine = picks.get(object);
    if (!mine) picks.set(object, mine = []);
    const slot = lens.slot, e = object.matrixWorld.elements, low = book.tagged ? Math.ceil(sink() * 2) / 2 : 0;
    let p = slot < LENSES ? mine[slot] : spare[0];
    if (p && slot < LENSES && p.zone === lens.zone && p.book === book && p.a === a && p.end === end && p.low === low) {
      const m = p.m; let same = true;
      for (let i = 0; i < 16; i++) if (m[i] !== e[i]) { same = false; break; }
      if (same) return p;
    }
    if (!p) { p = { m: new Float64Array(16), starts: new Int32Array(16), counts: new Int32Array(16), offsets: new Int32Array(16), runs: 0, kept: 0 }; if (slot < LENSES) mine[slot] = p; else spare[0] = p; }
    p.zone = lens.zone; p.book = book; p.a = a; p.end = end; p.low = low;
    for (let i = 0; i < 16; i++) p.m[i] = e[i];
    runs = 0; kept = 0; wall = 0;
    if (spans) for (let i = 0; i < spans.length; i += 2) { wall = runs; select(book, lens.planes, spans[i], spans[i + 1], low); }      // khoảng hở giữa hai đoạn là lưới đang ẩn: không được nối qua
    else if (still(object.matrixWorld)) select(book, lens.planes, a, end, low);
    else select(book, cut(mvp.multiplyMatrices(lens.clip, object.matrixWorld), casts, lens.k), a, end, low);
    if (p.starts.length < runs) { p.starts = new Int32Array(runs * 2); p.counts = new Int32Array(runs * 2); p.offsets = new Int32Array(runs * 2); }
    const size = geometry.index?.array.BYTES_PER_ELEMENT ?? 1;
    for (let i = 0; i < runs; i++) { p.starts[i] = starts[i]; p.counts[i] = counts[i]; p.offsets[i] = starts[i] * size; }
    p.runs = runs; p.kept = kept;
    return p;
  }

  // Nhiều khúc rời nhau vẫn gửi trong một lệnh; máy không có WEBGL_multi_draw thì gửi lần lượt
  const rawElements = gl.drawElements, rawArrays = gl.drawArrays;
  gl.drawElements = function (mode, count, type, offset) {
    const p = pending;
    if (!p) return rawElements.call(gl, mode, count, type, offset);
    if (multi) return multi.multiDrawElementsWEBGL(mode, p.counts, 0, type, p.offsets, 0, p.runs);
    for (let i = 0; i < p.runs; i++) rawElements.call(gl, mode, p.counts[i], type, p.offsets[i]);
  };
  gl.drawArrays = function (mode, first, count) {
    const p = pending;
    if (!p) return rawArrays.call(gl, mode, first, count);
    if (multi) return multi.multiDrawArraysWEBGL(mode, p.starts, 0, p.counts, 0, p.runs);
    for (let i = 0; i < p.runs; i++) rawArrays.call(gl, mode, p.starts[i], p.counts[i]);
  };

  const still = m => { const e = m.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };
  const draw = renderer.renderBufferDirect;
  renderer.renderBufferDirect = (camera, from, geometry, material, object, group) => {
    const club = clubs.get(object), book = club ? bookOf(geometry, 1) : on && !group && worlds.has(object) ? bookOf(geometry) : null;
    if (!book?.chunks) return draw(camera, from, geometry, material, object, group);
    const range = geometry.drawRange, a = range.start, n = range.count, lens = lensOf(camera);
    const p = club ? pickOf(object, geometry, book, lens, club.turn, -1, club.spans) : pickOf(object, geometry, book, lens, a, Math.min(book.corners, a + n));
    if (!p.runs) return;
    if (p.runs === 1) { range.start = p.starts[0]; range.count = p.counts[0]; }
    else pending = p;
    const info = renderer.info.render, before = info.triangles;
    try { draw(camera, from, geometry, material, object, group); }
    finally { if (pending) { info.triangles = Math.min(info.triangles, before + p.kept / 3); pending = null; } range.start = a; range.count = n; }
  };

  // ---- Lưới chung ----
  const clubs = new Map(), away = new T.Sphere(new T.Vector3(), -Infinity);       // hình cầu mà khung nhìn nào cũng coi là ở ngoài
  const quiet = T.Object3D.prototype;
  const stampOf = m => { let n = m.shape.index ? m.shape.index.version : 0; for (const a of m.streams) n += a.version; return n; };
  function clubKey(o) {
    const g = o.geometry, m = o.material, at = g.attributes;
    if (o.isInstancedMesh || g.groups.length || g.isInstancedBufferGeometry || m.transparent || m.transmission || !m.depthWrite || !m.depthTest || m.isShaderMaterial) return null;
    if (o.onBeforeRender !== quiet.onBeforeRender || o.onAfterRender !== quiet.onAfterRender || o.onBeforeShadow !== quiet.onBeforeShadow) return null;
    if (!(at.position?.array instanceof Float32Array) || at.position.count > 40000 || !still(o.matrixWorld)) return null;      // lưới có vị trí riêng mà dời đỉnh thì lệch vài điểm ảnh: để nguyên
    for (let q = o.parent; q; q = q.parent) if (q.isGroup && q.renderOrder) return null;
    const kinds = [];
    for (const k in at) { const a = at[k]; if (a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute) return null; kinds.push([k, a.itemSize, a.normalized, a.array.constructor.name].join(':')); }
    return [m.uuid, o.castShadow, o.receiveShadow, o.renderOrder, o.layers.mask, o.customDepthMaterial?.uuid, o.customDistanceMaterial?.uuid, kinds.sort().join()].join('|');
  }
  function found(list) {
    const [first] = list, g = new T.BufferGeometry(), members = [];
    let verts = 0, corners = 0;
    for (const o of list) { const s = o.geometry; members.push({ o, shape: s, material: o.material, streams: Object.values(s.attributes), base: verts, from: corners, size: s.index?.count ?? s.attributes.position.count, at: Float64Array.from(o.matrixWorld.elements), stamp: 0, state: -1, start: 0, end: 0 }); verts += s.attributes.position.count; corners += members.at(-1).size; }
    for (const [k, a] of Object.entries(first.geometry.attributes)) {
      const array = new a.array.constructor(verts * a.itemSize);
      for (const { o, base } of members) {
        const b = o.geometry.attributes[k], from = base * a.itemSize, n = b.count * a.itemSize;
        array.set(b.array.length === n ? b.array : b.array.subarray(0, n), from);
        if (b.array.length === n && !b.version) b.array = array.subarray(from, from + n);      // lưới gốc dùng chung bộ nhớ với lưới chung
      }
      g.setAttribute(k, new T.BufferAttribute(array, a.itemSize, a.normalized));
    }
    const index = indexArray(corners, verts);
    for (const m of members) { const ix = m.shape.index?.array; for (let i = 0; i < m.size; i++) index[m.from + i] = m.base + (ix ? ix[i] : i); }
    g.setIndex(new T.BufferAttribute(index, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    const mesh = new T.Mesh(g, first.material);
    mesh.name = 'club_' + (first.material.name || first.name || 'plain'); mesh.userData.noRaycast = true; mesh.raycast = () => {}; mesh.visible = false;
    for (const k of ['castShadow', 'receiveShadow', 'renderOrder', 'customDepthMaterial', 'customDistanceMaterial']) if (first[k] !== undefined) mesh[k] = first[k];
    mesh.layers.mask = first.layers.mask; mesh.matrixAutoUpdate = false;
    for (const m of members) m.stamp = stampOf(m);
    clubs.set(mesh, { mesh, members, spans: [], turn: 0 });
    return mesh;
  }
  // Mỗi khung hỏi từng lưới gốc: còn đứng yên, còn đúng vật liệu, còn hiện không. Khác đi thì nó tự vẽ lấy như thường
  function same(m, mesh) {
    const o = m.o;
    if (o.material !== m.material || o.geometry !== m.shape || o.castShadow !== mesh.castShadow || o.receiveShadow !== mesh.receiveShadow || o.layers.mask !== mesh.layers.mask || o.renderOrder !== mesh.renderOrder || m.material.transparent) return false;
    const e = o.matrixWorld.elements, at = m.at;
    for (let i = 0; i < 16; i++) if (at[i] !== e[i]) return false;
    return stampOf(m) === m.stamp;
  }
  function rollCall() {
    for (const club of clubs.values()) {
      let moved = false;
      for (const m of club.members) {
        const state = !on || !same(m, club.mesh) ? 2 : shown(m.o) ? 1 : 0, r = m.shape.drawRange;
        const start = state === 1 ? m.from + r.start : 0, end = state === 1 ? m.from + Math.min(m.size, r.start + r.count) : 0;
        if (state === m.state && start === m.start && end === m.end) continue;
        if (state === 2) delete m.o.boundingSphere; else m.o.boundingSphere = away;
        m.state = state; m.start = start; m.end = end; moved = true;
      }
      if (!moved) continue;
      const spans = club.spans = []; club.turn++;
      for (const { start, end } of club.members) if (end > start) { if (spans.length && spans[spans.length - 1] === start) spans[spans.length - 1] = end; else spans.push(start, end); }
      club.mesh.visible = spans.length > 0;
    }
  }

  // ---- Lưới nhân bản ----
  const herds = [], m4 = new T.Matrix4(), sph = new T.Sphere(), swapped = [];
  function ballsOf(h) {
    const o = h.mesh, g = o.geometry, all = h.full.count;
    if (!g.boundingSphere) g.computeBoundingSphere();
    h.shape = g; h.version = h.full.version;
    const out = h.balls = new Float32Array(all * 4);
    for (let i = 0; i < all; i++) {
      sph.copy(g.boundingSphere).applyMatrix4(m4.fromArray(h.full.array, i * 16).premultiply(o.matrixWorld));
      if (i) h.all.union(sph); else h.all.copy(sph);
      out[i * 4] = sph.center.x; out[i * 4 + 1] = sph.center.y; out[i * 4 + 2] = sph.center.z; out[i * 4 + 3] = sph.radius + .05;
    }
  }
  const touches = (P, x, y, z, r) => { for (let i = 0; i < 24; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] < -r) return false; return true; };
  const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };

  // Mỗi máy quay (mắt, gương, ảnh phản chiếu) giữ một bản rút gọn riêng để khỏi nạp đi nạp lại trong cùng khung hình.
  // Khung có vẽ lại bóng đổ thì cần thêm các bản sao đứng trong vùng bóng: giữ bản thứ hai
  function viewOf(h, key) {
    let v = h.views[key];
    if (v) return v;
    const copy = a => { const b = new T.InstancedBufferAttribute(new a.array.constructor(a.array.length), a.itemSize, a.normalized, a.meshPerAttribute); b.setUsage(T.DynamicDrawUsage); return b; };
    return h.views[key] = { n: 0, held: 0, eye: 0, sun: 0, low: 0, limit: -1, version: -1, shape: null, ids: new Int32Array(h.full.count).fill(-1), streams: h.streams.map(s => ({ ...s, to: copy(s.from) })) };
  }
  let loaded = false;
  function pack(h, v, eye, sunBox, low, limit) {
    const { center: c, radius } = h.all, wide = radius + .1 + low, ids = v.ids, b = h.balls;
    if (!touches(eye, c.x, c.y, c.z, wide) && !(sunBox && touches(sunBox, c.x, c.y, c.z, wide))) return -1;     // cả đàn ngoài khung
    let n = 0, same = true;
    for (let i = 0, q = 0; i < limit; i++, q += 4) {
      const r = b[q + 3] + low;
      if (!touches(eye, b[q], b[q + 1], b[q + 2], r) && !(sunBox && touches(sunBox, b[q], b[q + 1], b[q + 2], r))) continue;
      if (ids[n] !== i) { ids[n] = i; same = false; }
      n++;
    }
    if (!same || v.held < n) {
      for (const { from, to } of v.streams) {
        const s = from.itemSize, A = from.array, B = to.array;
        for (let i = 0; i < n; i++) for (let j = 0, a = ids[i] * s, z = i * s; j < s; j++) B[z + j] = A[a + j];
        to.clearUpdateRanges(); if (n) to.addUpdateRange(0, n * s); to.needsUpdate = true;
      }
      v.held = n; loaded = true;
    }
    return n;
  }
  function gather(camera) {
    if (!on || !herds.length) return;
    const lens = lensOf(camera, true), whole = camera.userData.role === 'main', slot = whole ? 0 : lens.slot + 1;
    if (!whole && lens.slot >= LENSES) return;
    const map = renderer.shadowMap, sun = sunNow(), shade = sun && map.enabled && (map.autoUpdate || map.needsUpdate);
    let sunLens = null;
    if (shade) { sun.shadow.updateMatrices(sun); sunLens = lensOf(sun.shadow.camera, true); }
    const deep = Math.ceil(sink() * 2) / 2;
    for (const h of herds) {
      const o = h.mesh;
      if (!shown(o) || !o.count) continue;
      const both = sunLens && o.castShadow, v = viewOf(h, both ? slot + LENSES * 2 : slot), low = h.tagged ? deep : 0, limit = Math.min(o.count, h.full.count);
      if (v.eye !== lens.zone || both && v.sun !== sunLens.zone || v.low !== low || v.limit !== limit || v.version !== h.full.version || v.shape !== o.geometry) {
        if (h.shape !== o.geometry || h.version !== h.full.version) ballsOf(h);
        if (v.version !== h.full.version || v.shape !== o.geometry) v.ids.fill(-1);
        v.eye = lens.zone; v.sun = both ? sunLens.zone : 0; v.low = low; v.limit = limit; v.version = h.full.version; v.shape = o.geometry;
        v.n = pack(h, v, lens.ball, both ? sunLens.ball : null, low, limit);
      }
      if (v.n < 0) continue;                                   // three.js cũng sẽ bỏ
      swapped.push(h, o.count, v); o.count = v.n;
      if (!v.n && !o.children.length) { o.visible = false; continue; }
      for (const { put, to } of v.streams) put(to);
    }
    // three.js chỉ nạp bản sao một lần cho mỗi số khung, mà khung vừa vẽ bóng đổ đã xài mất số của khung kế tiếp:
    // không sang số mới thì khung này vẽ bằng danh sách cũ, thiếu cột và lan can trong một nháy mắt
    if (loaded) { loaded = false; renderer.info.render.frame++; }
  }
  function giveBack() {
    for (let i = 0; i < swapped.length; i += 3) { const h = swapped[i]; h.mesh.count = swapped[i + 1]; if (!swapped[i + 2].n && !h.mesh.children.length) h.mesh.visible = true; for (const { put, from } of h.streams) put(from); }
    swapped.length = 0;
  }
  const hadBefore = scene.onBeforeRender, hadAfter = scene.onAfterRender;
  scene.onBeforeRender = function (r, s, camera, target) { hadBefore.call(this, r, s, camera, target); giveBack(); rollCall(); gather(camera); };
  scene.onAfterRender = function (r, s, camera) { giveBack(); hadAfter.call(this, r, s, camera); };

  function herd(o) {
    const g = o.geometry, tris = (g.index?.count ?? g.attributes.position.count) / 3;
    if (o.count < 4 || o.morphTexture) return false;
    if (tris * o.count < 3000 && tris > 1) return false;         // lưới đang chờ mô hình tải về chỉ có 1 tam giác: cứ nhận
    const streams = [{ from: o.instanceMatrix, put: a => { o.instanceMatrix = a; } }];
    if (o.instanceColor) streams.push({ from: o.instanceColor, put: a => { o.instanceColor = a; } });
    for (const [k, a] of Object.entries(g.attributes)) if (a.isInstancedBufferAttribute) { if (a.meshPerAttribute !== 1 || a.count < o.count) return false; streams.push({ from: a, put: x => { o.geometry.attributes[k] = x; } }); }
    herds.push({ mesh: o, full: o.instanceMatrix, streams, views: {}, balls: null, all: new T.Sphere(), shape: null, version: -1, tagged: Boolean(g.attributes.aHouse) });
    return true;
  }

  const waiting = new Map();
  return {
    // Nhận mọi lưới tĩnh đang có trong cảnh. moving: những thứ tự đổi hình hoặc tự nạp lại bản sao
    adopt(root, moving = new Set()) {
      const walk = o => {
        if (moving.has(o) || o.isSkinnedMesh || o.userData.noCull) return;
        if (o.isMesh && o.frustumCulled && !Array.isArray(o.material) && !Object.keys(o.geometry.morphAttributes).length) {
          if (o.isInstancedMesh) herd(o); else if (!o.geometry.isInstancedBufferGeometry) {
            worlds.add(o);
            const key = clubKey(o);
            if (key) { if (!waiting.has(key)) waiting.set(key, []); waiting.get(key).push(o); }
          }
        }
        for (const c of o.children) walk(c);
      };
      walk(root);
    },
    // Tính sẵn chỗ đứng của các bản sao lúc còn màn chờ; hộp bao của lưới gộp thì lưới nào vẽ tới mới tính
    *prepare() {
      for (const h of herds) { ballsOf(h); yield; }
      for (const list of waiting.values()) if (list.length > 1) { scene.add(found(list)); yield; }
      waiting.clear();
    },
    get stats() { return { herds: herds.length, copies: herds.reduce((s, h) => s + h.full.count, 0), multi: Boolean(multi), clubs: clubs.size, members: [...clubs.values()].reduce((s, c) => s + c.members.length, 0) }; },
    get enabled() { return on; }, set enabled(v) { on = Boolean(v); }
  };
}
