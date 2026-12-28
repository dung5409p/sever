// =============================================================================
// ITEM FORGE CORE - bộ dựng hình & vật liệu PBR thủ tục cho toàn bộ vật phẩm
//   Kit        : gom geometry theo vật liệu -> mỗi vật liệu đúng 1 draw call
//   shapes     : rbox / lathe / side / loft / tube / ring (có bevel, normal chuẩn)
//   surfaces   : gỗ ép, thép xước, sơn quân sự, vỏ bánh, carbon, da, giấy...
//   creased()  : dựng lại normal theo góc gãy cho model import thiếu normal
// =============================================================================

import { weldOf, indexArray } from '/weld.js';

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Nhiễu giá trị tuần hoàn (tileable) dùng cho mọi texture sinh bằng code.
export function tileNoise(cells, seed) {
  const rnd = mulberry(seed);
  const cell = Float32Array.from({ length: cells * cells }, rnd);
  // Lưới chép thêm hai hàng, hai cột vòng lại: hàm này chạy hàng triệu lần lúc tải nên không chia dư nữa
  const W = cells + 2, grid = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) grid[j * W + i] = cell[(j % cells) * cells + i % cells];
  return (u, v) => {
    const x = (u - Math.floor(u)) * cells, y = (v - Math.floor(v)) * cells;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), i = y0 * W + x0, j = i + W;
    const a = grid[i] + (grid[i + 1] - grid[i]) * sx, b = grid[j] + (grid[j + 1] - grid[j]) * sx;
    return a + (b - a) * (fy * fy * (3 - 2 * fy));
  };
}

export function fbm(seed, base = 4, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, i) => tileNoise(base << i, seed + i * 101));
  return (u, v) => {
    let sum = 0, amp = 0.5, norm = 0;
    for (const n of layers) { sum += n(u, v) * amp; norm += amp; amp *= 0.5; }
    return sum / norm;
  };
}

const clamp01 = v => Math.max(0, Math.min(1, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Việc nặng viết thành generator: mỗi lượt chạy tới hạn `end` rồi nghỉ, trả false khi còn dở
export const inSteps = make => {
  let work = null;
  return (end = Infinity) => {
    work ??= make();
    while (!work.next().done) if (performance.now() > end) return false;
    return true;
  };
};

// later(việc, các texture việc đó tô): hoãn việc tô texture nặng tới lúc nơi gọi rảnh; mặc định làm ngay
export function createForge(T, { later = job => job() } = {}) {
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // ---------------------------------------------------------------------------
  // GEOMETRY
  // ---------------------------------------------------------------------------
  function mergeGeos(list) {
    let count = 0;
    const flat = list.map(g => (g.index ? g.toNonIndexed() : g));
    for (const g of flat) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const house = flat.some(g => g.attributes.aHouse) ? new Float32Array(count) : null;
    let o = 0;
    for (const g of flat) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array.subarray(0, n * 3), o * 3);
      nor.set(g.attributes.normal.array.subarray(0, n * 3), o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, n * 2), o * 2);
      if (g.attributes.aHouse) house.set(g.attributes.aHouse.array, o);
      o += n;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    if (house) out.setAttribute('aHouse', new T.BufferAttribute(house, 1));
    return out;
  }

  // Như mergeGeos nhưng cho lưới đã xong hẳn, chỉ còn đem vẽ: đỉnh trùng khít gộp làm một, tam giác dùng chỉ mục
  function packGeos(list) {
    let total = 0, count = 0;
    const all = list.map(g => {
      const at = g.attributes, P = at.position.array, N = at.normal.array, U = at.uv?.array, H = at.aHouse?.array;
      const W = weldOf(g, [[P, 3], [N, 3], ...(U ? [[U, 2]] : []), ...(H ? [[H, 1]] : [])]);
      total += W.vertices; count += W.count;
      return { P, N, U, H, W };
    });
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    const house = all.some(a => a.H) ? new Float32Array(total) : null, index = indexArray(count, total);
    let o = 0, t = 0;
    for (const { P, N, U, H, W: { first, vertices: n, index: ix, count: corners } } of all) {
      for (let i = 0; i < corners; i++) index[t + i] = o + ix[i];
      for (let i = 0; i < n; i++) {
        const j = first ? first[i] : i, k = o + i;
        pos[k * 3] = P[j * 3]; pos[k * 3 + 1] = P[j * 3 + 1]; pos[k * 3 + 2] = P[j * 3 + 2];
        nor[k * 3] = N[j * 3]; nor[k * 3 + 1] = N[j * 3 + 1]; nor[k * 3 + 2] = N[j * 3 + 2];
        if (U) { uv[k * 2] = U[j * 2]; uv[k * 2 + 1] = U[j * 2 + 1]; }
        if (H) house[k] = H[j];
      }
      o += n; t += corners;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    if (house) out.setAttribute('aHouse', new T.BufferAttribute(house, 1));
    out.setIndex(new T.BufferAttribute(index, 1));
    return out;
  }

  // UV hộp theo mét thật -> mật độ vân đồng đều trên mọi chi tiết.
  function boxUV(geo, scale = 4) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const uv = new Float32Array((p.length / 3) * 2);
    for (let i = 0, k = 0; i < p.length; i += 9, k += 6) {
      const nx = Math.abs(n[i] + n[i + 3] + n[i + 6]);
      const ny = Math.abs(n[i + 1] + n[i + 4] + n[i + 7]);
      const nz = Math.abs(n[i + 2] + n[i + 5] + n[i + 8]);
      for (let v = 0; v < 3; v++) {
        const x = p[i + v * 3], y = p[i + v * 3 + 1], z = p[i + v * 3 + 2];
        const a = nx >= ny && nx >= nz ? z : ny >= nz ? z : x;
        const b = nx >= ny && nx >= nz ? y : ny >= nz ? x : y;
        uv[k + v * 2] = a * scale; uv[k + v * 2 + 1] = b * scale;
      }
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    return g;
  }

  // Hộp bo cạnh: highlight chạy theo mép, không còn cạnh dao như BoxGeometry.
  function rbox(w, h, d, r = 0.1, seg = 2) {
    const radius = Math.min(r, w / 2, h / 2, d / 2) * 0.999;
    const n = seg * 2 + 1;
    const g = new T.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed();
    const pos = g.attributes.position.array, nor = g.attributes.normal.array;
    const bx = w / 2 - radius, by = h / 2 - radius, bz = d / 2 - radius, half = 0.5 / n;
    const v = V(0, 0, 0);
    for (let i = 0; i < pos.length; i += 3) {
      const sx = Math.sign(pos[i]), sy = Math.sign(pos[i + 1]), sz = Math.sign(pos[i + 2]);
      v.set(pos[i] - sx * half, pos[i + 1] - sy * half, pos[i + 2] - sz * half).normalize();
      pos[i] = bx * sx + v.x * radius; pos[i + 1] = by * sy + v.y * radius; pos[i + 2] = bz * sz + v.z * radius;
      nor[i] = v.x; nor[i + 1] = v.y; nor[i + 2] = v.z;
    }
    return g;
  }

  // Khối tiện quanh trục. pts = [[bán kính, vị trí dọc trục], ...]; hard = cạnh sắc.
  function lathe(pts, seg = 24, { axis = 'z', hard = true, arc = Math.PI * 2, start = 0 } = {}) {
    const prof = [];
    pts.forEach((p, i) => {
      const q = new T.Vector2(Math.max(0, p[0]), p[1]);
      prof.push(q);
      if (hard && i > 0 && i < pts.length - 1 && !p[2]) prof.push(q.clone());
    });
    const g = new T.LatheGeometry(prof, seg, start, arc);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    else if (axis === 'x') g.rotateZ(-Math.PI / 2);
    return g;
  }

  const cyl = (r, len, seg = 20, axis = 'z', bevel = 0) => {
    const h = len / 2, b = Math.min(bevel, r * 0.8, h * 0.9);
    return b > 0
      ? lathe([[0, -h], [r - b, -h], [r, -h + b], [r, h - b], [r - b, h], [0, h]], seg, { axis })
      : lathe([[0, -h], [r, -h], [r, h], [0, h]], seg, { axis });
  };

  const pipe = (ro, ri, len, seg = 24, axis = 'z') => {
    const h = len / 2, b = (ro - ri) * 0.18;
    return lathe([[ri, h], [ri, -h], [ro - b, -h], [ro, -h + b], [ro, h - b], [ro - b, h], [ri, h]], seg, { axis });
  };

  // Biên dạng nhìn từ hông: pts = [[z, y], ...], đùn theo X và bo mép.
  function side(pts, width, bevel = 0.002, { holes = [], seg = 2, curve = 10 } = {}) {
    const shape = pts instanceof T.Shape ? pts : new T.Shape(pts.map(p => new T.Vector2(p[0], p[1])));
    for (const h of holes) shape.holes.push(h instanceof T.Path ? h : new T.Path(h.map(p => new T.Vector2(p[0], p[1]))));
    const depth = Math.max(0.0001, width - bevel * 2);
    const g = new T.ExtrudeGeometry(shape, {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: curve
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(-Math.PI / 2);
    return g;
  }

  // Đùn một biên dạng [x, y] dọc trục Z.
  function prism(pts, depth, bevel = 0.002, opts = {}) {
    const g = side(pts, depth, bevel, opts);
    g.rotateY(Math.PI / 2);
    return g;
  }

  function smoothShape(pts, closed = true, div = 6) {
    const c = new T.CatmullRomCurve3(pts.map(p => V(p[0], p[1], 0)), closed, 'catmullrom', 0.5);
    return new T.Shape(c.getPoints(pts.length * div).slice(0, closed ? -1 : undefined).map(p => new T.Vector2(p.x, p.y)));
  }

  // Loft siêu-elip dọc đường tâm. st = {p:[x,y,z], w, h, n?, flat?} (w ngang, h đứng, n độ vuông).
  function loft(stations, radial = 20, { up = [0, 1, 0], caps = true, uv = [1, 1], refine = 1 } = {}) {
    let st = stations.map(s => ({ p: V(...s.p), w: s.w, h: s.h, n: s.n ?? 2, tilt: s.tilt ?? 0 }));
    if (refine > 1) {
      const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      const out = [];
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)];
        for (let k = 0; k < refine; k++) {
          const t = k / refine;
          out.push({
            p: V(cat(a.p.x, b.p.x, c.p.x, d.p.x, t), cat(a.p.y, b.p.y, c.p.y, d.p.y, t), cat(a.p.z, b.p.z, c.p.z, d.p.z, t)),
            w: Math.max(1e-5, cat(a.w, b.w, c.w, d.w, t)), h: Math.max(1e-5, cat(a.h, b.h, c.h, d.h, t)),
            n: mix(b.n, c.n, t), tilt: mix(b.tilt, c.tilt, t)
          });
        }
      }
      out.push(st[st.length - 1]);
      st = out;
    }
    const upV = V(...up), pos = [], uvs = [], idx = [];
    const ring = radial + 1;
    let len = 0;
    const tan = V(0, 0, 0), sx = V(0, 0, 0), sy = V(0, 0, 0);
    st.forEach((s, i) => {
      const prev = st[Math.max(0, i - 1)], next = st[Math.min(st.length - 1, i + 1)];
      tan.subVectors(next.p, prev.p).normalize();
      sx.crossVectors(upV, tan);
      if (sx.lengthSq() < 1e-6) sx.set(1, 0, 0); else sx.normalize();
      sy.crossVectors(tan, sx).normalize();
      if (i) len += s.p.distanceTo(prev.p);
      for (let k = 0; k <= radial; k++) {
        const a = (k / radial) * Math.PI * 2 + s.tilt;
        const c = Math.cos(a), q = Math.sin(a), e = 2 / s.n;
        const x = Math.sign(c) * Math.pow(Math.abs(c), e) * s.w * 0.5;
        const y = Math.sign(q) * Math.pow(Math.abs(q), e) * s.h * 0.5;
        pos.push(s.p.x + sx.x * x + sy.x * y, s.p.y + sx.y * x + sy.y * y, s.p.z + sx.z * x + sy.z * y);
        uvs.push((k / radial) * uv[0], len * uv[1]);
      }
    });
    for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < radial; k++) {
      const a = i * ring + k, b = a + ring;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Hàn đường nối u=0/u=1 để không lộ vệt sáng.
    const nn = g.attributes.normal;
    for (let i = 0; i < st.length; i++) {
      const a = i * ring, b = a + radial;
      tan.set(nn.getX(a) + nn.getX(b), nn.getY(a) + nn.getY(b), nn.getZ(a) + nn.getZ(b)).normalize();
      nn.setXYZ(a, tan.x, tan.y, tan.z); nn.setXYZ(b, tan.x, tan.y, tan.z);
    }
    if (!caps) return g;
    const cap = (i, flip) => {
      const cp = [], cn = [], cu = [], s = st[i], o = i * ring;
      const nb = st[flip ? 1 : st.length - 2];
      const dir = V(0, 0, 0).subVectors(s.p, nb.p).normalize();
      for (let k = 0; k < radial; k++) {
        const a = o + (flip ? k + 1 : k), b = o + (flip ? k : k + 1);
        cp.push(s.p.x, s.p.y, s.p.z, pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]);
        for (let q = 0; q < 3; q++) { cn.push(dir.x, dir.y, dir.z); cu.push(0.5, 0.5); }
      }
      const c = new T.BufferGeometry();
      c.setAttribute('position', new T.Float32BufferAttribute(cp, 3));
      c.setAttribute('normal', new T.Float32BufferAttribute(cn, 3));
      c.setAttribute('uv', new T.Float32BufferAttribute(cu, 2));
      return c;
    };
    return mergeGeos([g, cap(0, true), cap(st.length - 1, false)]);
  }

  function tube(points, r, seg = 24, radial = 8, closed = false) {
    const c = new T.CatmullRomCurve3(points.map(p => V(...p)), closed, 'centripetal');
    return new T.TubeGeometry(c, seg, r, radial, closed);
  }

  // Thanh thẳng nối 2 điểm.
  function rod(a, b, r, radial = 10, r2 = r) {
    const A = V(...a), B = V(...b), len = A.distanceTo(B);
    const g = new T.CylinderGeometry(r2, r, len, radial, 1);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    return g;
  }

  const torus = (R, r, seg = 40, radial = 10, arc = Math.PI * 2) => new T.TorusGeometry(R, r, radial, seg, arc);
  const ball = (r, w = 20, h = 14) => new T.SphereGeometry(r, w, h);

  // Dựng lại normal: gộp đỉnh trùng vị trí, chỉ làm mượt khi góc giữa 2 mặt < crease.
  function creased(geo, angleDeg = 38) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const p = g.attributes.position.array, tri = p.length / 9;
    const fn = new Float32Array(tri * 3), area = new Float32Array(tri * 3);
    const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
    let span = 0;
    for (let i = 0; i < p.length; i++) span = Math.max(span, Math.abs(p[i]));
    const q = 20000 / Math.max(span, 1e-6), buckets = new Map();
    for (let t = 0; t < tri; t++) {
      a.fromArray(p, t * 9); b.fromArray(p, t * 9 + 3).sub(a); c.fromArray(p, t * 9 + 6).sub(a);
      b.cross(c); area.set([b.x, b.y, b.z], t * 3); b.normalize(); fn.set([b.x, b.y, b.z], t * 3);
      for (let v = 0; v < 3; v++) {
        const o = t * 9 + v * 3;
        const key = `${Math.round(p[o] * q)},${Math.round(p[o + 1] * q)},${Math.round(p[o + 2] * q)}`;
        const list = buckets.get(key);
        if (list) list.push(t); else buckets.set(key, [t]);
      }
    }
    const lim = Math.cos((angleDeg * Math.PI) / 180), out = new Float32Array(p.length);
    for (let t = 0; t < tri; t++) for (let v = 0; v < 3; v++) {
      const o = t * 9 + v * 3;
      const key = `${Math.round(p[o] * q)},${Math.round(p[o + 1] * q)},${Math.round(p[o + 2] * q)}`;
      let x = 0, y = 0, z = 0;
      for (const f of buckets.get(key)) {
        if (fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2] < lim) continue;
        x += area[f * 3]; y += area[f * 3 + 1]; z += area[f * 3 + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
    }
    g.setAttribute('normal', new T.BufferAttribute(out, 3));
    return g;
  }

  // ---------------------------------------------------------------------------
  // KIT: gom chi tiết theo vật liệu
  // ---------------------------------------------------------------------------
  function Kit(name, uvScale = 4) {
    const bins = new Map();
    const kit = {
      add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, { keepUV = false, scale = null } = {}) {
        const g = geo.clone();
        if (scale) g.scale(...scale);
        if (rx) g.rotateX(rx);
        if (ry) g.rotateY(ry);
        if (rz) g.rotateZ(rz);
        if (x || y || z) g.translate(x, y, z);
        if (!bins.has(mat)) bins.set(mat, []);
        bins.get(mat).push(keepUV ? g : boxUV(g, uvScale));
        return kit;
      },
      mirror(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, opt) {
        kit.add(mat, geo, x, y, z, rx, ry, rz, opt);
        kit.add(mat, geo, -x, y, z, rx, -ry, -rz, opt);
        return kit;
      },
      build({ cast = true, receive = true } = {}) {
        const group = new T.Group();
        group.name = name;
        for (const [mat, geos] of bins) {
          const m = new T.Mesh(mergeGeos(geos), mat);
          m.name = `${name}_${mat.name || 'part'}`;
          m.castShadow = cast && !mat.transparent;
          m.receiveShadow = receive;
          group.add(m);
        }
        bins.clear();
        return group;
      }
    };
    return kit;
  }

  // ---------------------------------------------------------------------------
  // SURFACES: texture sinh một lần, dùng lại cho mọi instance
  // ---------------------------------------------------------------------------
  const cache = new Map();
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    // Vẽ bằng CPU: texture đưa thẳng lên WebGL, không phải đọc ngược từ GPU
    c.getContext('2d', { willReadFrequently: true });
    return c;
  }
  function texture(c, { color = true, repeat = true, aniso = 8, wait = false } = {}) {
    const t = new T.Texture(c);
    if (!wait) t.needsUpdate = true;
    t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = aniso;
    return t;
  }

  // Tô từng pixel: fn(u, v) -> {c:[r,g,b] 0..1, h cao độ, r roughness, m metalness}
  function bake(size, fn, { bump = 2, w = size, h = size, repeat = true } = {}) {
    const col = canvas(w, h), orm = canvas(w, h), nrm = canvas(w, h);
    const out = { map: texture(col, { repeat, wait: true }), ormMap: texture(orm, { color: false, repeat, wait: true }), normalMap: texture(nrm, { color: false, repeat, wait: true }) };
    later(inSteps(function* () { yield* fill(col, orm, nrm, w, h, fn, bump); for (const k in out) out[k].needsUpdate = true; }), Object.values(out));
    return out;
  }
  function* fill(col, orm, nrm, w, h, fn, bump) {
    const cx = col.getContext('2d'), ox = orm.getContext('2d'), nx = nrm.getContext('2d');
    const ci = cx.createImageData(w, h), oi = ox.createImageData(w, h), ni = nx.createImageData(w, h);
    const H = new Float32Array(w * h);
    const tint = y => { for (let x = 0; x < w; x++) {
      const s = fn(x / w, 1 - y / h, x, y), i = (y * w + x) * 4;
      ci.data[i] = clamp01(s.c[0]) * 255; ci.data[i + 1] = clamp01(s.c[1]) * 255; ci.data[i + 2] = clamp01(s.c[2]) * 255; ci.data[i + 3] = 255;
      oi.data[i] = clamp01(s.ao ?? 1) * 255; oi.data[i + 1] = clamp01(s.r ?? 0.5) * 255; oi.data[i + 2] = clamp01(s.m ?? 0) * 255; oi.data[i + 3] = 255;
      H[y * w + x] = s.h ?? 0;
    } };
    for (let y = 0; y < h; y++) { tint(y); yield; }
    const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
    const relief = y => { for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * bump, dy = (at(x, y + 1) - at(x, y - 1)) * bump;
      const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      ni.data[i] = (dx / l * 0.5 + 0.5) * 255; ni.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; ni.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; ni.data[i + 3] = 255;
    } };
    for (let y = 0; y < h; y++) { relief(y); if (y % 8 === 7) yield; }
    cx.putImageData(ci, 0, 0); ox.putImageData(oi, 0, 0); nx.putImageData(ni, 0, 0);
  }

  function surface(name, maps, { physical = false, normal = 1, ...params } = {}) {
    const M = physical ? T.MeshPhysicalMaterial : T.MeshStandardMaterial;
    const mat = new M({
      roughness: 1, metalness: 1, ...(maps ? { map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.ormMap, metalnessMap: maps.ormMap } : {}), ...params
    });
    if (maps) mat.normalScale = new T.Vector2(normal, normal);
    mat.name = name;
    return mat;
  }

  const rgb = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

  const maps = {
    // Gỗ ép nhiều lớp phủ sơn bóng
    wood: () => once('wood', () => {
      const warp = fbm(11, 3, 4), fine = fbm(29, 24, 3), big = fbm(5, 2, 3);
      const dark = rgb(0x3d1a0b), mid = rgb(0x7a3a18), light = rgb(0xa85c2b);
      // Thớ gỗ chạy dọc trục v (dọc báng), lớp ván ép mảnh và lệch nhịp
      return bake(256, (v, u) => {
        const g = v * 22 + warp(u, v) * 2.6;
        const line = Math.pow(0.5 + 0.5 * Math.sin(g * Math.PI * 2), 1.6);
        const pore = fine(u * 0.5, v * 4);
        const t = clamp01(line * 0.34 + pore * 0.55 + big(u, v) * 0.5 - 0.26);
        const c = t < 0.5 ? lerp3(dark, mid, t * 2) : lerp3(mid, light, (t - 0.5) * 2);
        const nick = smooth(0.80, 0.86, fine(u * 1.7 + 0.3, v * 1.3));
        return { c: lerp3(c, dark, nick * 0.5), h: line * 0.35 + pore * 0.5 - nick * 0.6, r: 0.34 + pore * 0.20 + nick * 0.3, m: 0 };
      }, { bump: 1.6 });
    }),
    // Thép nhuộm đen, mép và vết xước lộ kim loại
    steel: () => once('steel', () => {
      const a = fbm(41, 6, 4), b = fbm(77, 32, 2), rnd = mulberry(9);
      const lines = Array.from({ length: 26 }, () => ({ x: rnd(), y: rnd(), a: (rnd() - 0.5) * 0.9, l: 0.03 + rnd() * 0.12, s: 0.3 + rnd() * 0.7 }));
      return bake(256, (u, v) => {
        let sc = 0;
        for (const l of lines) {
          const dx = ((u - l.x + 1.5) % 1) - 0.5, dy = ((v - l.y + 1.5) % 1) - 0.5;
          const al = dx * Math.cos(l.a) + dy * Math.sin(l.a), ac = Math.abs(-dx * Math.sin(l.a) + dy * Math.cos(l.a));
          if (Math.abs(al) < l.l && ac < 0.0024) sc = Math.max(sc, l.s * (1 - Math.abs(al) / l.l));
        }
        const wear = smooth(0.62, 0.78, a(u, v)) * 0.35 + sc * 0.7;
        const base = 0.80 + b(u, v) * 0.18;
        return { c: [base + wear * 0.5, base + wear * 0.5, base + wear * 0.52], h: b(u, v) * 0.25 - sc * 0.6, r: 0.40 + a(u, v) * 0.22 - wear * 0.25, m: 0.86 + wear * 0.14 };
      }, { bump: 1.1 });
    }),
    // Kim loại đánh xước dọc (đồng, crôm)
    brushed: () => once('brushed', () => {
      const s = tileNoise(128, 17), big = fbm(23, 3, 4), grime = fbm(61, 8, 3);
      return bake(256, (u, v) => {
        const streak = s(u * 0.06, v) * 0.6 + s(u * 0.13 + 0.4, v * 1.0 + 0.31) * 0.4;
        const g = smooth(0.62, 0.90, grime(u, v));
        const k = 0.94 + streak * 0.06 - g * 0.05;
        return { c: [k, k, k], h: streak * 0.22, r: 0.20 + streak * 0.10 + g * 0.14 + big(u, v) * 0.08, m: 1 };
      }, { bump: 0.7 });
    }),
    // Sơn ngụy trang xe thiết giáp: 3 tông + bụi + tróc mép
    camo: () => once('camo', () => {
      const a = fbm(131, 3, 4), b = fbm(177, 4, 4), chip = fbm(211, 20, 3), dust = fbm(241, 5, 5), gr = fbm(19, 64, 2);
      const green = rgb(0x4d5c33), dark = rgb(0x2a3322), tan = rgb(0x8d7b51), metal = rgb(0x6e6f6c);
      return bake(512, (u, v) => {
        let c = green;
        c = lerp3(c, dark, smooth(0.515, 0.535, a(u, v)));
        c = lerp3(c, tan, smooth(0.585, 0.600, b(u, v)));
        const d = smooth(0.45, 0.85, dust(u, v)), ch = smooth(0.735, 0.75, chip(u, v));
        c = lerp3(c, rgb(0xa08f6c), d * 0.28);
        c = lerp3(c, metal, ch * 0.75);
        const k = 0.90 + gr(u, v) * 0.18;
        return { c: [c[0] * k, c[1] * k, c[2] * k], h: gr(u, v) * 0.4 - ch * 0.5, r: 0.66 + d * 0.22 - ch * 0.25, m: 0.12 + ch * 0.6 };
      }, { bump: 1.2 });
    }),
    // Cao su / xích dính bụi đất
    rubber: () => once('rubber', () => {
      const a = fbm(301, 6, 4), g = fbm(331, 48, 2);
      return bake(256, (u, v) => {
        const d = smooth(0.42, 0.8, a(u, v));
        return { c: lerp3([0.075, 0.077, 0.082], [0.27, 0.235, 0.19], d * 0.55), h: g(u, v), r: 0.80 + d * 0.16, m: 0 };
      }, { bump: 1.4 });
    }),
    // Vải carbon 2x2 twill
    carbon: () => once('carbon', () => bake(128, (u, v) => {
      const n = 8, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
      const over = ((i + j) % 4 + 4) % 4 < 2, f = over ? x - i : y - j;
      const k = 0.045 + Math.sin(f * Math.PI) * (over ? 0.075 : 0.045);
      return { c: [k, k * 1.02, k * 1.08], h: Math.sin(f * Math.PI) * 0.5, r: 0.34, m: 0.35 };
    }, { bump: 1.2 })),
    // Vỏ bánh mì nướng: nâu mặt trên, vàng hai bên, đốm bột
    crust: () => once('crust', () => {
      const a = fbm(401, 5, 5), b = fbm(433, 26, 3), c0 = fbm(467, 60, 2);
      const pale = rgb(0xe9bd74), gold = rgb(0xcf8a37), brown = rgb(0x8d4a17), burnt = rgb(0x58290d);
      return bake(384, (u, v) => {
        const top = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
        const bakeAmt = clamp01(top * 0.75 + (a(u, v) - 0.5) * 0.9 + 0.12);
        let c = bakeAmt < 0.45 ? lerp3(pale, gold, bakeAmt / 0.45) : lerp3(gold, brown, (bakeAmt - 0.45) / 0.55);
        c = lerp3(c, burnt, smooth(0.70, 0.86, b(u, v)) * top * 0.55);
        const flour = smooth(0.64, 0.76, c0(u, v)) * smooth(0.45, 0.62, a(u + 0.4, v)) * 0.35;
        c = lerp3(c, [0.97, 0.93, 0.84], flour);
        return { c, h: b(u, v) * 0.8 + c0(u, v) * 0.35, r: 0.50 + (1 - top) * 0.22 + flour * 0.3, m: 0 };
      }, { bump: 2.6 });
    }),
    // Ruột bánh / vải / giấy: hạt mịn
    grain: () => once('grain', () => {
      const a = fbm(503, 20, 4), b = fbm(541, 90, 2);
      return bake(256, (u, v) => { const k = 0.86 + a(u, v) * 0.16; return { c: [k, k, k], h: a(u, v) * 0.7 + b(u, v) * 0.5, r: 0.82 + b(u, v) * 0.15, m: 0 }; }, { bump: 1.8 });
    }),
    // Da / nhựa sần tay cầm
    leather: () => once('leather', () => {
      const a = fbm(601, 40, 2), b = fbm(631, 12, 3);
      return bake(256, (u, v) => {
        const k = 0.80 + b(u, v) * 0.25, cell = Math.abs(a(u, v) - 0.5) * 2;
        return { c: [k, k, k], h: cell, r: 0.58 + cell * 0.25, m: 0 };
      }, { bump: 1.8 });
    })
  };

  return {
    T, V, later, mergeGeos, packGeos, boxUV, rbox, lathe, cyl, pipe, side, prism, smoothShape, loft, tube, rod, torus, ball, creased,
    Kit, canvas, texture, bake, surface, maps, once, rgb, lerp3
  };
}
