// =============================================================================
// VILLAGE HOUSES - nhà dân quanh trường, dựng theo ảnh flycam
//   Năm kiểu: nhà ống, biệt thự mái ngói, nhà cấp 4 có hiên, nhà mái Thái, xưởng mái tôn.
//   Skin gom mọi mảng tường / mái của một khu vào 1 draw call mỗi vật liệu; màu đỉnh mang sẵn
//   bóng dưới mái và chân tường, kênh thứ tư là độ ố để shader vẽ vệt mốc chảy dọc.
//   Hệ riêng của mỗi căn: gốc ở chân mặt tiền, +Z nhìn ra ngõ, thân nhà lùi về -Z.
// =============================================================================
import { mulberry } from '/item-forge-core.js';

const { PI, sin, cos, hypot, min, max } = Math;

export function createVillageKit(T, { kit, parts, clear, mobile = false }) {
  const { V, S, forge } = kit, { STEEL, INOX, GLASS, SHADE, LIT, ROOM } = parts;
  const _c = new T.Color(), rgb = hex => _c.setHex(hex).toArray(), shade = (hex, k) => _c.setHex(hex).multiplyScalar(k).getHex();

  // Nhà ở dãy sau (lite): cùng một dáng nhưng cửa, lan can, cục nóng chỉ còn vài mặt phẳng
  let lite = false;
  const flat = (b, w, h, hex, x, y, z, o) => b.add(S.plane(1, 1), hex, { p: [x, y, z], s: [w, h, 1], ...o });
  function pane(b, x, y, z, w, h, frame, o = {}) {
    if (!lite) return parts.pane(b, x, y, z, w, h, frame, o);
    flat(b, w + 0.18, h + 0.18, o.trim ?? frame, x, y, z + 0.035, SHADE); flat(b, w, h, o.tone ?? ROOM[0], x, y, z + 0.075, o.lit ? { rough: 0.5, glow: 1.5 } : GLASS); flat(b, 0.07, h, frame, x, y, z + 0.10, SHADE);
  }
  function railing(b, y, w, z, kind, hex) {
    if (!lite) return parts.railing(b, y, w, z, kind, hex);
    b.box(w, kind === 'iron' ? 0.55 : 0.80, 0.05, kind === 'glass' ? 0x8fa9ae : kind === 'baluster' ? 0xe6e1d4 : kind === 'iron' ? 0x4d5257 : hex, 0, y + 0.44, z, SHADE).box(w, 0.06, 0.09, kind === 'glass' ? 0xd5dade : 0xe9e4d8, 0, y + 0.92, z, SHADE);
  }
  const acUnit = (b, x, y, z) => lite ? b.box(0.80, 0.56, 0.30, 0xdededa, x, y, z + 0.17, SHADE) : parts.acUnit(b, x, y, z);
  function tank(b, x, y, z, up) {
    if (!lite) return parts.tank(b, x, y, z, up);
    up ? b.cyl(0.52, 1.5, 0xd3d8dc, x, y + 1.25, z, { n: 9, ...INOX }) : b.cyl(0.52, 1.5, 0xd3d8dc, x, y + 0.97, z, { r: [0, 0, PI / 2], n: 9, ...INOX });
    b.box(0.95, 0.5, 0.8, 0x6b7278, x, y + 0.25, z, SHADE);
  }

  // ---------------------------------------------------------------------------
  // SKIN: mặt phẳng có UV theo mét + màu đỉnh [r, g, b, ố] + số nhà (để hạ khi che tầm nhìn)
  // ---------------------------------------------------------------------------
  function Skin(name) {
    const pos = [], nor = [], uv = [], clr = [], tag = [], idx = [];
    const a = V(0, 0, 0), b = V(0, 0, 0), n = V(0, 0, 0), q = V(0, 0, 0);
    return {
      tag: 0,
      // pts đi vòng quanh mảng; out: phía nhìn thấy; f(p, i) trả [u, v, sáng, ố]
      poly(M, pts, out, c, f) {
        const W = pts.map(p => V(p[0], p[1], p[2]).applyMatrix4(M)), first = pos.length / 3;
        n.crossVectors(a.subVectors(W[1], W[0]), b.subVectors(W[2], W[0])).normalize();
        const flip = n.dot(q.set(...out).transformDirection(M)) < 0;
        if (flip) n.negate();
        W.forEach((w, i) => {
          const [u, v, k, wear] = f(pts[i], i);
          pos.push(w.x, w.y, w.z); nor.push(n.x, n.y, n.z); uv.push(u, v); clr.push(c[0] * k, c[1] * k, c[2] * k, wear); tag.push(this.tag);
        });
        for (let i = 2; i < W.length; i++) flip ? idx.push(first, first + i, first + i - 1) : idx.push(first, first + i - 1, first + i);
      },
      build(parent, material, { cast = true, raycast = true } = {}) {
        if (!idx.length) return null;
        const g = new T.BufferGeometry();
        for (const [k, arr, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', clr, 4], ['aHouse', tag, 1]]) g.setAttribute(k, new T.Float32BufferAttribute(arr, size));
        g.setIndex(idx);
        const m = new T.Mesh(g, material);
        m.name = name; m.castShadow = cast; m.receiveShadow = true;
        if (!raycast) m.userData.noRaycast = true;
        parent.add(m);
        return m;
      }
    };
  }

  // Tường đứng từ a sang b (a bên trái khi đứng ngoài nhìn vào). eave: bóng của mái đua phía trên.
  function wall(Z, M, ax, az, bx, bz, y0, y1, c, { eave = 0, wet = 0.5, foot = y0 < 0.3 } = {}) {
    const h = y1 - y0, L = hypot(bx - ax, bz - az), out = [-(bz - az), 0, bx - ax];
    const rows = [[y0, foot ? 0.56 : 0.88, foot ? 0.66 : 0.30], [y0 + min(0.5, h * 0.3), 0.97, 0.22], [y1 - min(eave ? 1.1 : 0.95, h * 0.4), 1, eave ? 0.10 : 0.30 + wet * 0.3], [y1, eave ? 1 - 0.50 * eave : 0.94, eave ? 0.14 : 0.42 + wet]];
    for (let i = 0; i < 3; i++) Z.walls.poly(M, [[ax, rows[i][0], az], [bx, rows[i][0], bz], [bx, rows[i + 1][0], bz], [ax, rows[i + 1][0], az]], out, c, (p, j) => [j === 1 || j === 2 ? L : 0, p[1], rows[j < 2 ? i : i + 1][1], rows[j < 2 ? i : i + 1][2]]);
  }
  // Bốn mặt một khối nhà: zf mặt trước, zb mặt sau
  function body(Z, M, cx, w, y0, y1, zf, zb, front, side = front, back = side, o = {}) {
    const l = cx - w / 2, r = cx + w / 2;
    wall(Z, M, l, zf, r, zf, y0, y1, front, o); wall(Z, M, r, zf, r, zb, y0, y1, side, o);
    wall(Z, M, r, zb, l, zb, y0, y1, back, o); wall(Z, M, l, zb, l, zf, y0, y1, side, o);
  }

  // ---------------------------------------------------------------------------
  // MÁI: tấm có bề dày, UV chạy theo diềm (u) và theo dốc (v)
  // ---------------------------------------------------------------------------
  const REP = { tile: [1 / 2.3, 1 / 2.7], ton: [1 / 1.65, 1 / 6] };
  function slab(Z, M, pts, eaveDir, c, kind, { thick = 0.07, wear = 0.55 } = {}) {
    const R = Z[kind], e = V(...eaveDir).normalize(), p0 = V(...pts[0]), n = V(0, 0, 0).crossVectors(V(...pts[1]).sub(p0), V(...pts[2]).sub(p0)).normalize();
    if (n.y < 0) n.negate();
    const up = V(0, 0, 0).crossVectors(n, e).normalize(); if (up.y < 0) up.negate();
    const [ru, rv] = REP[kind], at = p => { const d = V(...p).sub(p0); return [d.dot(e), d.dot(up)]; }, H = max(...pts.map(p => at(p)[1]), 0.01);
    const o = at(pts[0])[1];
    R.poly(M, pts, [0, 1, 0], c, p => { const [u, v] = at(p), t = (v - o) / H; return [u * ru, v * rv, 0.86 + 0.14 * t, wear * (1 - 0.65 * t)]; });
    const low = pts.map(p => [p[0] - n.x * thick, p[1] - n.y * thick, p[2] - n.z * thick]);
    R.poly(M, low, [0, -1, 0], c, p => { const [u, v] = at(p); return [u * ru, v * rv, 0.34, 0.3]; });
    const mid = pts.reduce((s, p) => [s[0] + p[0] / pts.length, 0, s[2] + p[2] / pts.length], [0, 0, 0]);
    pts.forEach((p, i) => {
      const j = (i + 1) % pts.length, q = pts[j];
      R.poly(M, [p, q, low[j], low[i]], [(p[0] + q[0]) / 2 - mid[0], 0.01, (p[2] + q[2]) / 2 - mid[2]], c, (_, k) => [k === 1 || k === 2 ? 0.8 : 0, k < 2 ? 0.02 : 0, 0.62, 0.5]);
    });
  }
  // Ngói bò, riềm, máng nước: thanh tròn trong hệ trục đang mở của batch
  const cap = (b, p, q, r, hex, o = {}) => b.add(forge.rod(p, q, r, lite ? 4 : 7), hex, { rough: 0.78, ...o });

  // Mái hai dốc, nóc chạy dọc trục along
  function gable(Z, M, { cx = 0, cz = 0, w, d, y, rise, over = 0.5, end = 0.35, along = 'x', hex, kind = 'tile', c = null }) {
    const X = along === 'x', P = X ? (u, h, v) => [cx + u, h, cz + v] : (u, h, v) => [cx + v, h, cz + u], dir = X ? [1, 0, 0] : [0, 0, 1], b = Z.b;
    const L = (X ? w : d) / 2, D = (X ? d : w) / 2, s = rise / D, ye = y - over * s, top = y + rise, k0 = rgb(hex), edge = shade(hex, kind === 'tile' ? 0.70 : 0.82);
    for (const k of [1, -1]) {
      slab(Z, M, [P(-L - end, ye, k * (D + over)), P(L + end, ye, k * (D + over)), P(L + end, top, 0), P(-L - end, top, 0)], dir, k0, kind);
      if (c) Z.walls.poly(M, [P(k * L, y, D), P(k * L, y, -D), P(k * L, top, 0)], X ? [k, 0, 0] : [0, 0, k], c, (p, i) => [i ? D : 0, p[1], i === 2 ? 0.62 : 0.72, 0.15]);
      for (const q of [1, -1]) cap(b, P(q * (L + end), ye, k * (D + over)), P(q * (L + end), top, 0), kind === 'tile' ? 0.065 : 0.045, edge);
      cap(b, P(-L - end, ye - 0.05, k * (D + over + 0.03)), P(L + end, ye - 0.05, k * (D + over + 0.03)), 0.055, 0xc9ccc8, { rough: 0.5 });
    }
    cap(b, P(-L - end, top + 0.02, 0), P(L + end, top + 0.02, 0), kind === 'tile' ? 0.115 : 0.09, edge);
  }

  // Mái bốn dốc
  function hip(Z, M, { cx = 0, cz = 0, w, d, y, rise, over = 0.6, hex, kind = 'tile' }) {
    const X = w >= d, P = X ? (u, h, v) => [cx + u, h, cz + v] : (u, h, v) => [cx + v, h, cz + u], long = X ? [1, 0, 0] : [0, 0, 1], cross = X ? [0, 0, 1] : [1, 0, 0], b = Z.b;
    const A = max(w, d) / 2 + over, B = min(w, d) / 2 + over, s = rise / (B - over), ye = y - over * s, top = y + rise, R = max(0.02, A - B), c = rgb(hex), edge = shade(hex, 0.70);
    for (const k of [1, -1]) {
      slab(Z, M, [P(-A, ye, k * B), P(A, ye, k * B), P(R, top, 0), P(-R, top, 0)], long, c, kind);
      slab(Z, M, [P(k * A, ye, -B), P(k * A, ye, B), P(k * R, top, 0)], cross, c, kind);
      for (const q of [1, -1]) cap(b, P(k * A, ye + 0.02, q * B), P(k * R, top + 0.02, 0), 0.085, edge);
      cap(b, P(-A, ye - 0.05, k * (B + 0.03)), P(A, ye - 0.05, k * (B + 0.03)), 0.055, 0xd8d6cc, { rough: 0.5 });
      cap(b, P(k * (A + 0.03), ye - 0.05, -B), P(k * (A + 0.03), ye - 0.05, B), 0.055, 0xd8d6cc, { rough: 0.5 });
    }
    if (R > 0.1) cap(b, P(-R, top + 0.03, 0), P(R, top + 0.03, 0), 0.115, edge);
  }

  // Mái một dốc: cao ở z0 (y0), thấp ở z1 (y1)
  function lean(Z, M, { cx = 0, w, z0, z1, y0, y1, hex, kind = 'ton' }) {
    const h = w / 2;
    slab(Z, M, [[cx - h, y1, z1], [cx + h, y1, z1], [cx + h, y0, z0], [cx - h, y0, z0]], [1, 0, 0], rgb(hex), kind, { thick: 0.05 });
    cap(Z.b, [cx - h, y1 - 0.04, z1 + Math.sign(z1 - z0) * 0.03], [cx + h, y1 - 0.04, z1 + Math.sign(z1 - z0) * 0.03], 0.045, 0xc9ccc8, { rough: 0.5 });
  }

  // Mái vòm tôn nối đầu cong, nóc chạy dọc Z
  function vault(Z, M, { cx = 0, cz = 0, w, d, y, rise, hex, n = 10, over = 0.3 }) {
    const c = rgb(hex), pt = i => { const a = PI * (i / n); return [cx - cos(a) * (w / 2 + over), y + sin(a) * rise]; }, z0 = cz - d / 2 - over, z1 = cz + d / 2 + over, R = Z.ton;
    for (let i = 0, s = 0; i < n; i++) {
      const [x0, a0] = pt(i), [x1, a1] = pt(i + 1), L = hypot(x1 - x0, a1 - a0), nx = -(a1 - a0), ny = x1 - x0;
      for (const [sign, k] of [[1, 1], [-1, 0.34]]) R.poly(M, [[x0, a0 - (k < 1 ? 0.05 : 0), z1], [x1, a1 - (k < 1 ? 0.05 : 0), z1], [x1, a1 - (k < 1 ? 0.05 : 0), z0], [x0, a0 - (k < 1 ? 0.05 : 0), z0]], [nx * sign, ny * sign, 0], c, (p, j) => [(j < 2 ? 0 : d + over * 2) / 1.65, (s + (j === 1 || j === 2 ? L : 0)) / 6, k * (0.9 + 0.1 * sin(PI * i / n)), 0.35]);
      s += L;
    }
    for (const z of [z0, z1]) for (let i = 0; i < n; i++) cap(Z.b, [...pt(i), z], [...pt(i + 1), z], 0.05, shade(hex, 0.82), { rough: 0.5 });
    return pt;
  }

  // ---------------------------------------------------------------------------
  // BẢNG MÀU
  // ---------------------------------------------------------------------------
  const PAINT = [0xf1e3bd, 0xe9cf8d, 0xf0c877, 0xc6ddcb, 0xe6b89c, 0xf3f0e6, 0xb2ccd6, 0xf2d7ae, 0xdcd7c9, 0xe0bd62, 0xa9c8ac, 0xefe5d0, 0xd9a98c, 0xf7ead2];
  const RAW = [0xcbc4b6, 0xbfb8a8, 0xd8cfbb, 0xc6bca8, 0xdccfae, 0xd0c8b8];
  const TILES = [0xb5432b, 0xa53a28, 0xc4553a, 0x8f3526, 0xb84a33, 0x9c4a3a, 0xc9603c];
  const TON = [0xb23a2c, 0x2f7f86, 0x3d7fa8, 0xc9cfd0, 0x3a8a6a, 0xa8392e, 0x9aa4a6, 0x2d6f9c, 0xd0622f];
  const DOOR = [0x6b4022, 0x54331d, 0x7c4c28, 0x3c5f50, 0x35606c];

  const lampBulb = (b, x, y, z) => lite ? b.box(0.13, 0.18, 0.13, 0xfff0cc, x, y, z + 0.07, { glow: 4 }) : b.rbox(0.11, 0.16, 0.09, 0.02, 0x3a4047, x, y + 0.06, z, { rough: 0.5 }).ball(0.07, 0xfff0cc, x, y, z + 0.08, { a: 8, b: 6, glow: 4, rough: 0.3 });
  // Cửa gỗ nhiều cánh có ô kính trên
  function doors(b, x, z, w, h, hex, leaves = 2) {
    b.box(w + 0.16, h + 0.10, 0.08, shade(hex, 0.62), x, h / 2 + 0.02, z + 0.02, { rough: 0.6 });
    if (lite) return void b.box(w, h, 0.05, hex, x, h / 2, z + 0.075, { rough: 0.5 });
    for (let i = 0; i < leaves; i++) {
      const lw = w / leaves, lx = x - w / 2 + (i + 0.5) * lw;
      b.box(lw - 0.03, h - 0.04, 0.05, hex, lx, h / 2, z + 0.075, { rough: 0.5 }).box(lw * 0.62, h * 0.40, 0.03, 0x5a6d74, lx, h * 0.70, z + 0.095, GLASS);
      for (const [y, t] of [[0.30, 0.34], [0.14, 0.10]]) b.box(lw * 0.62, h * t * 0.55, 0.03, shade(hex, 0.80), lx, h * y, z + 0.098, { rough: 0.55 });
    }
  }
  // Cửa xếp sắt / cửa cuốn
  function shutter(b, x, z, w, h, hex, folding) {
    if (lite) return void b.box(w, h, 0.06, hex, x, h / 2, z + 0.05, { rough: 0.5, metal: 0.3 });
    b.box(w + 0.10, 0.24, 0.24, 0x7f8a8e, x, h + 0.12, z + 0.10, STEEL);
    if (folding) { const n = Math.round(w / 0.16); for (let i = 0; i < n; i++) b.box(0.10, h, 0.06, i % 2 ? hex : shade(hex, 0.80), x - w / 2 + (i + 0.5) * w / n, h / 2, z + 0.05 + (i % 2) * 0.035, { rough: 0.45, metal: 0.4, r: [0, i % 2 ? 0.5 : -0.5, 0] }); }
    else for (let i = 0, n = Math.round(h / 0.17); i < n; i++) b.box(w, h / n - 0.012, 0.03, i % 2 ? hex : shade(hex, 0.9), x, (i + 0.5) * h / n, z + 0.05, { rough: 0.45, metal: 0.4, r: [0.12, 0, 0] });
  }

  // ---------------------------------------------------------------------------
  // CÁC KIỂU NHÀ. s = {x, z, rot, w, d, floors, wall, side, roof, ...}; r: bộ số ngẫu nhiên riêng
  // ---------------------------------------------------------------------------
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const win = (b, r, x, y, z, w, h, frame, o = {}) => { const lit = r() < 0.42; pane(b, x, y, z, w, h, frame, { n: w > 1.4 ? 3 : 2, lit, tone: lit ? pick(r, LIT) : pick(r, ROOM), ...o }); };
  // Cửa sổ trên hông và lưng nhà: quay hệ trục rồi vẽ như mặt tiền
  const onSide = (b, k, w, z, fn) => b.at([k * w / 2, 0, z], [0, k * PI / 2, 0], 1, fn);
  const onBack = (b, z, fn) => b.at([0, 0, z], [0, PI, 0], 1, fn);

  // NHÀ ỐNG: mặt tiền sơn màu, hông trát xi măng thô, sân thượng có tum hoặc mái tôn chống nóng
  function tube(Z, M, b, r, s) {
    const { w, d, floors } = s, gh = 3.4, fh = 3.2, H = gh + (floors - 1) * fh, wallHex = s.wall ?? pick(r, PAINT), sideHex = s.side ?? (r() < 0.46 ? wallHex : pick(r, RAW)), front = rgb(wallHex), side = rgb(sideHex), back = rgb(r() < 0.5 ? wallHex : sideHex);
    const frame = pick(r, [0x2b3036, 0xf0ece2, 0x35604f, 0x5a3a22]), trim = r() < 0.5 ? 0xf4f0e6 : shade(wallHex, 0.72), porch = 1.3;
    body(Z, M, 0, w, gh, H, 0, -d, front, side, back);
    body(Z, M, 0, w, 0, gh, -porch, -d, front, side, back, { eave: 0.35 });
    for (const k of [-1, 1]) { body(Z, M, k * (w / 2 - 0.11), 0.22, 0, gh, 0, -porch, front, side, front); }
    b.box(w - 0.04, 0.10, porch, 0xb9b1a2, 0, 0.05, -porch / 2, SHADE).box(w - 0.02, 0.05, porch + 0.02, 0xe6e0d2, 0, gh - 0.02, -porch / 2, SHADE).box(w, 0.30, 0.16, trim, 0, gh - 0.02, 0.05, SHADE);
    if (r() < 0.55) shutter(b, 0, -porch, w - 0.7, 2.6, pick(r, [0x8fa3aa, 0x4f7f8c, 0xb0a48a, 0x6f8f6a]), r() < 0.6); else doors(b, 0, -porch, min(w - 0.9, 2.6), 2.5, pick(r, DOOR), 4);
    lampBulb(b, w / 2 - 0.5, 2.7, 0.02);
    for (let f = 1; f < floors; f++) {
      const y = gh + (f - 1) * fh, bz = 1.0, dw = min(1.7, w * 0.38), k = (f % 2 ? 1 : -1) * (s.x > 0 ? 1 : -1), dx = k * w * 0.20, ww = max(0.8, w - dw - 1.7);
      b.box(w, 0.15, bz + 0.05, 0xe9e4d8, 0, y + 0.03, bz / 2, SHADE);
      railing(b, y + 0.10, w - 0.10, bz - 0.08, pick(r, ['iron', 'iron', 'baluster', 'solid', 'glass']), r() < 0.5 ? 0x2b3036 : wallHex);
      win(b, r, dx, y + 1.28, 0, dw, 2.25, frame, { sill: null }); win(b, r, -k * (w / 2 - ww / 2 - 0.42), y + 1.62, 0, ww, 1.35, frame, { bars: r() < 0.4 });
      b.box(w + 0.06, 0.12, 0.14, trim, 0, y + fh - 0.10, 0.05, SHADE);
      if (r() < 0.6) acUnit(b, -k * w * 0.22, y + 0.55, 0);
      // Hông: ô thoáng nhỏ và viền sàn lộ
      for (const q of [-1, 1]) { onSide(b, q, w, -d * 0.62, () => { b.box(d * 0.74, 0.10, 0.03, shade(sideHex, 0.82), 0, y, 0.01, SHADE); if (r() < 0.5) win(b, r, (r() - 0.5) * d * 0.5, y + 2.0, -0.06, 0.70, 0.60, 0xe9e4d8, { bars: true }); }); }
    }
    onBack(b, -d, () => {
      for (let f = 0; f < floors; f++) { const y = f ? gh + (f - 1) * fh : 0, k = r() < 0.5 ? -1 : 1; win(b, r, k * w * 0.20, y + 1.75, -0.04, 1.15, 1.20, frame, { bars: true }); if (r() < 0.5) acUnit(b, -k * w * 0.24, y + 1.2, 0); }
      b.cyl(0.055, H - 0.2, 0xc9cdcb, w / 2 - 0.25, H / 2, 0.08, { n: 6, rough: 0.6 });
    });
    // Sân thượng
    const pc = front, ph = 0.72, deck = pick(r, [0xb7b0a3, 0xa8674a, 0xa39d90]);
    wall(Z, M, -w / 2, 0, w / 2, 0, H, H + ph, pc); wall(Z, M, w / 2, 0, w / 2, -d, H, H + ph, side); wall(Z, M, w / 2, -d, -w / 2, -d, H, H + ph, back); wall(Z, M, -w / 2, -d, -w / 2, 0, H, H + ph, side);
    for (const [bw, bd, x, z] of [[w + 0.10, 0.20, 0, -0.08], [w + 0.06, 0.18, 0, -d + 0.07], [0.18, d, w / 2 - 0.07, -d / 2], [0.18, d, -w / 2 + 0.07, -d / 2]]) b.box(bw, 0.07, bd, 0xddd7c9, x, H + ph + 0.02, z, SHADE);
    b.box(w - 0.2, 0.03, d - 0.2, deck, 0, H + 0.015, -d / 2, SHADE);
    for (const [bw, bd, x, z] of [[w - 0.24, 0.03, 0, -0.17], [w - 0.24, 0.03, 0, -d + 0.17], [0.03, d - 0.24, w / 2 - 0.17, -d / 2], [0.03, d - 0.24, -w / 2 + 0.17, -d / 2]]) b.box(bw, ph, bd, shade(deck, 0.62), x, H + ph / 2, z, SHADE);
    const hood = s.roof ?? (r() < 0.62 ? 'hood' : 'tum');
    if (hood === 'hood') {
      const L = d * (0.55 + r() * 0.40), z0 = -d + 0.3 + L / 2 - 0.3, hex = pick(r, TON), y = H + 2.55, along = 'z';
      for (const kx of [-1, 1]) for (let i = 0; i <= 3; i++) b.box(0.07, 2.6, 0.07, 0x8d959b, kx * (w / 2 - 0.12), H + 1.3, z0 - L / 2 + 0.2 + (L - 0.4) * i / 3, STEEL);
      if (r() < 0.62) gable(Z, M, { cz: z0, w: w - 0.1, d: L, y, rise: 0.75, over: 0.35, end: 0.4, along, hex, kind: 'ton' });
      else lean(Z, M, { w: w + 0.6, z0: z0 - L / 2 - 0.3, z1: z0 + L / 2 + 0.4, y0: y + 0.65, y1: y + 0.02, hex });
      if (r() < 0.6) body(Z, M, -w * 0.18, w * 0.5, H, H + 2.35, -d + 2.9, -d + 0.2, side, side);
      if (r() < 0.55) tank(b, w * 0.22, H + 0.02, -1.7, r() < 0.5);
      if (r() < 0.6) { const x0 = -w * 0.36; b.rod([x0, H + 1.8, -1.0], [w * 0.36, H + 1.8, -1.0], 0.006, 0x33383d, { n: 3 }); for (let i = 0; i < 4; i++) b.box(0.36, 0.45 + r() * 0.25, 0.012, pick(r, [0xf4f1e8, 0x2f6fc0, 0xd23a2e, 0xe8c9d4, 0x3a4048, 0xe8b32c]), x0 + 0.35 + i * 0.46, H + 1.48, -1.0, { rough: 0.9 }); }
    } else {
      const tw = w * 0.52, tx = w * 0.16;
      body(Z, M, tx, tw, H, H + 2.35, -d * 0.48, -d * 0.48 - 2.9, front, side);
      b.box(tw + 0.5, 0.10, 3.4, 0xd9d3c5, tx, H + 2.40, -d * 0.48 - 1.45, SHADE).box(0.86, 1.95, 0.06, pick(r, DOOR), tx, H + 0.98, -d * 0.48 + 0.03, { rough: 0.5 });
      tank(b, -w * 0.22, H + 0.02, -d * 0.55, r() < 0.5); if (r() < 0.6) tank(b, tx, H + 2.44, -d * 0.48 - 1.4, false);
      if (r() < 0.5) for (let i = 0; i < 5; i++) b.box(0.52, 0.22, 0.34, 0xf1f0ea, -w / 2 + 0.6 + i * 0.68, H + 0.13, -d + 0.45, { rough: 0.85 }).ball(0.24, [0x3f7a30, 0x5d9440, 0x4f8536][i % 3], -w / 2 + 0.6 + i * 0.68, H + 0.42, -d + 0.45, { a: 7, b: 5, rough: 0.95 });
    }
    return { top: H + 3.6, h: H + 1.4 };
  }

  // BIỆT THỰ: mái ngói bốn dốc, hiên có cột, ban công, cửa sổ viền phào
  function villa(Z, M, b, r, s) {
    const { w, d, floors } = s, fh = 3.35, H = floors * fh + 0.45, wallHex = s.wall ?? pick(r, PAINT), c = rgb(wallHex), hex = s.roof ?? pick(r, TILES), frame = pick(r, [0xf4f0e6, 0x5a3a22, 0x2b3036]), trim = 0xf6f2e8, bay = w * 0.46, k = r() < 0.5 ? 1 : -1;
    b.box(w + 0.3, 0.45, d + 0.3, 0xa89f90, 0, 0.225, -d / 2, SHADE);
    body(Z, M, 0, w, 0.45, H, 0, -d, c, c, c, { eave: 0.85, wet: 0.25, foot: true });
    body(Z, M, k * (w / 2 - bay / 2), bay, 0.45, H - 0.15, 1.35, 0, c, c, c, { eave: 0.7, wet: 0.25, foot: true });
    hip(Z, M, { cz: -d / 2, w, d, y: H, rise: min(w, d) * 0.29, over: 0.75, hex });
    gable(Z, M, { cx: k * (w / 2 - bay / 2), cz: 0.2, w: bay, d: 2.4, y: H - 0.15, rise: bay * 0.36, over: 0.5, end: 0.45, along: 'z', hex, c });
    b.box(w + 0.35, 0.16, d + 0.35, trim, 0, H - 0.06, -d / 2, SHADE);
    for (let f = 1; f < floors; f++) b.box(w + 0.10, 0.18, d + 0.10, trim, 0, 0.45 + f * fh - 0.10, -d / 2, SHADE).box(bay + 0.10, 0.18, 1.4, trim, k * (w / 2 - bay / 2), 0.45 + f * fh - 0.10, 0.70, SHADE);
    // Phần còn lại của mặt tiền: hiên trệt có cột, ban công ở trên
    const ox = -k * bay / 2, ow = w - bay;
    b.at([ox, 0, 0], [0, 0, 0], 1, () => {
      b.box(ow, 0.45, 1.35, 0xb0a797, 0, 0.225, 0.675, SHADE).box(ow * 0.62, 0.15, 0.45, 0xbdb4a4, 0, 0.225, 1.55, SHADE).box(ow * 0.62, 0.15, 0.45, 0xbdb4a4, 0, 0.075, 1.95, SHADE);
      for (const q of [-1, 1]) for (let f = 0; f < floors - 1; f++) b.cyl(0.13, fh - 0.2, trim, q * (ow / 2 - 0.2), 0.45 + f * fh + (fh - 0.2) / 2, 1.18, { n: 12, rough: 0.7 }).box(0.36, 0.12, 0.36, trim, q * (ow / 2 - 0.2), 0.52 + f * fh, 1.18, SHADE).box(0.36, 0.12, 0.36, trim, q * (ow / 2 - 0.2), 0.45 + (f + 1) * fh - 0.28, 1.18, SHADE);
      for (let f = 1; f < floors; f++) { const y = 0.45 + f * fh; b.box(ow, 0.16, 1.45, trim, 0, y - 0.09, 0.72, SHADE); railing(b, y, ow - 0.1, 1.36, pick(r, ['baluster', 'iron', 'baluster']), 0x2b3036); win(b, r, 0, y + 1.25, 0, min(1.8, ow - 0.9), 2.3, frame, { sill: null, trim }); }
    });
    b.at([ox, 0.45, 0], [0, 0, 0], 1, () => doors(b, 0, 0, min(2.0, ow - 0.8), 2.45, pick(r, DOOR), 2));
    b.at([k * (w / 2 - bay / 2), 0, 1.35], [0, 0, 0], 1, () => { for (let f = 0; f < floors; f++) win(b, r, 0, 0.45 + f * fh + 1.75, 0, bay * 0.56, 1.6, frame, { trim }); });
    for (const q of [-1, 1]) onSide(b, q, w, -d / 2, () => { for (let f = 0; f < floors; f++) for (const u of [-0.24, 0.24]) if (r() < 0.85) win(b, r, u * d, 0.45 + f * fh + 1.75, 0, 1.15, 1.45, frame, { trim }); b.cyl(0.05, H - 0.6, trim, d / 2 - 0.3, H / 2, 0.06, { n: 6, rough: 0.6 }); });
    onBack(b, -d, () => { for (let f = 0; f < floors; f++) for (const u of [-0.27, 0.05, 0.32]) win(b, r, u * w, 0.45 + f * fh + 1.8, 0, u === 0.05 ? 0.7 : 1.2, u === 0.05 ? 0.7 : 1.4, frame, { bars: r() < 0.5 }); acUnit(b, w * 0.18, fh + 1.2, 0); });
    lampBulb(b, ox, fh - 0.2, 0.03);
    return { top: H + min(w, d) * 0.29 + 0.4, h: H + 0.6 };
  }

  // NHÀ CẤP 4: mái ngói hai dốc dọc mặt tiền, hiên mái tôn, bếp phụ bên hông
  function cottage(Z, M, b, r, s) {
    const { w, d } = s, H = 3.25, wallHex = s.wall ?? pick(r, PAINT), c = rgb(wallHex), hex = s.roof ?? pick(r, TILES), door = pick(r, DOOR), rise = d * 0.36, base = shade(wallHex, 0.55);
    b.box(w + 0.5, 0.30, d + 2.2, 0xaea594, 0, 0.15, -d / 2 + 0.85, SHADE);
    body(Z, M, 0, w, 0.30, H, 0, -d, c, c, c, { eave: 0.8, foot: true });
    gable(Z, M, { cz: -d / 2, w, d, y: H, rise, over: 0.55, end: 0.45, along: 'x', hex, c });
    b.box(w + 0.02, 0.62, 0.03, base, 0, 0.62, 0.005, SHADE);
    // Hiên
    const pz = 1.75, tin = r() < 0.6;
    lean(Z, M, { w: w + 0.7, z0: 0.05, z1: pz + 0.35, y0: H - 0.10, y1: H - 0.62, hex: tin ? pick(r, TON) : hex, kind: tin ? 'ton' : 'tile' });
    for (let i = 0; i <= 4; i++) { const x = -w / 2 + 0.15 + (w - 0.3) * i / 4; b.box(0.16, H - 0.95, 0.16, 0xe9e2d0, x, 0.30 + (H - 0.95) / 2, pz, SHADE).box(0.24, 0.10, 0.24, 0xd2c9b4, x, 0.35, pz, SHADE); }
    b.box(w + 0.3, 0.10, 0.10, 0x6b4a30, 0, H - 0.62, pz, { rough: 0.8 });
    b.at([0, 0.30, 0], [0, 0, 0], 1, () => { doors(b, 0, 0, 2.2, 2.35, door, 4); for (const k of [-1, 1]) { win(b, r, k * w * 0.32, 1.45, 0, 1.35, 1.35, door, { bars: true }); b.box(0.62, 1.30, 0.035, shade(door, 1.12), k * w * 0.32 - 1.0, 1.45, 0.14, { r: [0, 0.35, 0], rough: 0.6 }).box(0.62, 1.30, 0.035, shade(door, 1.12), k * w * 0.32 + 1.0, 1.45, 0.14, { r: [0, -0.35, 0], rough: 0.6 }); } });
    for (const q of [-1, 1]) onSide(b, q, w, -d / 2, () => { win(b, r, 0, 1.85, 0, 1.0, 1.1, door, { bars: true }); for (let i = -1; i <= 1; i++) for (let j = 0; j < 2; j++) b.box(0.16, 0.16, 0.04, 0x4a4238, i * 0.22, H + 0.35 + j * 0.22, 0.01, SHADE); });
    onBack(b, -d, () => { for (const u of [-0.3, 0.3]) win(b, r, u * w, 1.85, 0, 1.1, 1.0, door, { bars: true }); });
    // Bếp
    const k = s.kitchen ?? (r() < 0.5 ? 1 : -1), kw = 3.4, kd = 4.2;
    if (k) {
      const kx = k * (w / 2 + kw / 2 + 0.05), kc = rgb(pick(r, RAW));
      body(Z, M, kx, kw, 0, 2.5, -0.6, -0.6 - kd, kc, kc, kc, { eave: 0.6 });
      gable(Z, M, { cx: kx, cz: -0.6 - kd / 2, w: kw, d: kd, y: 2.5, rise: 0.9, over: 0.35, end: 0.3, along: 'z', hex: r() < 0.5 ? hex : pick(r, TON), kind: r() < 0.5 ? 'tile' : 'ton', c: kc });
      b.at([kx, 0, -0.6], [0, 0, 0], 1, () => { b.box(0.9, 2.0, 0.06, shade(door, 0.8), -0.6, 1.0, 0.03, { rough: 0.7 }); win(b, r, 0.8, 1.45, 0, 0.8, 0.8, 0x6b5a48, { bars: true }); });
      b.box(0.46, 1.1, 0.46, 0x8a5a44, kx + k * 0.9, 3.4, -0.6 - kd * 0.7, { rough: 0.95 }).box(0.60, 0.08, 0.60, 0x6f6a62, kx + k * 0.9, 3.98, -0.6 - kd * 0.7, SHADE);
    }
    lampBulb(b, 1.6, 2.6, 0.03);
    return { top: H + rise + 0.4, h: H + 0.9 };
  }

  // MÁI THÁI: hai tầng, nhiều đầu hồi giao nhau
  function thai(Z, M, b, r, s) {
    const { w, d } = s, fh = 3.4, H = 2 * fh + 0.45, wallHex = s.wall ?? pick(r, PAINT), c = rgb(wallHex), hex = s.roof ?? pick(r, [0x3a5a78, 0x4a4f58, 0xa53a28, 0x8f3526]), frame = pick(r, [0x2b3036, 0x5a3a22, 0xf4f0e6]), trim = 0xf4f0e6, k = r() < 0.5 ? 1 : -1, fw = w * 0.52, fx = k * (w / 2 - fw / 2);
    b.box(w + 0.3, 0.45, d + 0.3, 0x9f978a, 0, 0.225, -d / 2, SHADE);
    body(Z, M, 0, w, 0.45, H, 0, -d, c, c, c, { eave: 0.8, wet: 0.2, foot: true });
    body(Z, M, fx, fw, 0.45, H + 0.1, 1.6, 0, c, c, c, { eave: 0.7, wet: 0.2, foot: true });
    gable(Z, M, { cz: -d / 2, w, d, y: H, rise: d * 0.42, over: 0.7, end: 0.55, along: 'x', hex, c });
    gable(Z, M, { cx: fx, cz: -d * 0.12, w: fw, d: 3.2 + d * 0.24, y: H + 0.1, rise: fw * 0.62, over: 0.55, end: 0.55, along: 'z', hex, c });
    const sx = -k * fw / 2 - k * 0.02, sw = w - fw;
    gable(Z, M, { cx: sx, cz: -0.1, w: sw * 0.72, d: 2.6, y: H, rise: sw * 0.40, over: 0.4, end: 0.35, along: 'z', hex, c });
    b.box(w + 0.10, 0.16, d + 0.10, trim, 0, 0.45 + fh - 0.10, -d / 2, SHADE);
    b.at([sx, 0, 0], [0, 0, 0], 1, () => {
      b.box(sw, 0.45, 1.6, 0xb0a797, 0, 0.225, 0.8, SHADE).box(sw, 0.18, 1.7, trim, 0, 0.45 + fh - 0.09, 0.85, SHADE);
      for (const q of [-1, 1]) b.box(0.28, fh - 0.2, 0.28, trim, q * (sw / 2 - 0.2), 0.45 + (fh - 0.2) / 2, 1.42, SHADE);
      railing(b, 0.45 + fh, sw - 0.1, 1.6, 'glass', 0x2b3036); win(b, r, 0, 0.45 + fh + 1.25, 0, sw * 0.52, 2.3, frame, { sill: null });
    });
    b.at([sx, 0.45, 0], [0, 0, 0], 1, () => doors(b, 0, 0, min(2.2, sw - 0.8), 2.5, pick(r, DOOR), 2));
    b.at([fx, 0, 1.6], [0, 0, 0], 1, () => { for (let f = 0; f < 2; f++) win(b, r, 0, 0.45 + f * fh + 1.75, 0, fw * 0.55, 1.7, frame, { trim }); b.cyl(0.34, 0.05, trim, 0, H + fw * 0.26, 0.03, { r: [PI / 2, 0, 0], n: 18, rough: 0.7 }).cyl(0.25, 0.06, 0x55666e, 0, H + fw * 0.26, 0.04, { r: [PI / 2, 0, 0], n: 18, ...GLASS }); });
    for (const q of [-1, 1]) onSide(b, q, w, -d / 2, () => { for (let f = 0; f < 2; f++) for (const u of [-0.25, 0.25]) win(b, r, u * d, 0.45 + f * fh + 1.75, 0, 1.1, 1.4, frame, { trim }); });
    onBack(b, -d, () => { for (let f = 0; f < 2; f++) for (const u of [-0.28, 0.28]) win(b, r, u * w, 0.45 + f * fh + 1.8, 0, 1.2, 1.35, frame, { bars: true }); acUnit(b, 0, fh + 1.4, 0); });
    return { top: H + d * 0.42 + 0.4, h: H + 0.9 };
  }

  // XƯỞNG: khung thép mái tôn, cửa cuốn, quả cầu thông gió
  function shed(Z, M, b, r, s) {
    const { w, d } = s, H = 4.3, c = rgb(pick(r, RAW)), hex = s.roof ?? pick(r, TON), rise = w * 0.17;
    body(Z, M, 0, w, 0, H, 0, -d, c, c, c, { eave: 0.6 });
    gable(Z, M, { cz: -d / 2, w, d, y: H, rise, over: 0.4, end: 0.35, along: 'z', hex, kind: 'ton', c });
    for (const x of [-w * 0.24, w * 0.24]) shutter(b, x, 0, w * 0.34, 3.0, pick(r, [0x4f7f8c, 0x8fa3aa, 0x9a5a3a]), false);
    for (const q of [-1, 1]) onSide(b, q, w, -d / 2, () => { for (let i = 0, n = Math.floor(d / 3.4); i < n; i++) win(b, r, (i + 0.5) * d / n - d / 2, 3.2, 0, 1.7, 0.75, 0x6f7a80, { sill: null }); });
    for (let i = 0; i < 3; i++) { const z = -d * (0.22 + i * 0.28); b.cyl(0.16, 0.28, 0xb9c0c4, 0, H + rise + 0.14, z, { n: 10, ...STEEL }).ball(0.27, 0xcfd5d8, 0, H + rise + 0.42, z, { a: 12, b: 7, ...INOX }); }
    return { top: H + rise + 0.8, h: H + 0.8 };
  }

  const KIND = { tube, villa, cottage, thai, shed };

  // ---------------------------------------------------------------------------
  // MỘT CĂN: dựng nhà + sân trước (tường thấp, cổng sắt, chậu cây)
  // ---------------------------------------------------------------------------
  function house(Z, spec) {
    const { x, z, rot = 0, kind = 'tube', yard = 0, seed = Math.round((x + 300) * 13 + (z + 300) * 7) } = spec;
    const s = { floors: 2, w: 5, d: 10, ...spec }, r = mulberry(seed), M = new T.Matrix4().makeRotationY(rot).setPosition(x, 0, z), b = Z.b;
    // Độ cao chưa biết trước khi dựng nên đăng ký sau, rồi gán số nhà cho đúng căn
    const id = s.sink === false ? 0 : clear.register({ x, z, rot, w: s.w + (kind === 'cottage' ? 3 : 0.6), z0: -s.d, z1: 1.6, h: 5, top: 8 });
    Z.own(id);
    let size;
    lite = s.lite ?? false;
    b.at([x, 0, z], [0, rot, 0], 1, () => { size = KIND[kind](Z, M, b, r, s); });
    if (id) Object.assign(clear.houses[id - 1], { h: size.h, top: size.top });
    Z.own(0);
    if (yard) {
      const W = s.w + (s.gap ?? 1.2), hw = W / 2, gate = 2.2, gx = (r() - 0.5) * (W - gate - 1), Y = yard + 0.4, cap2 = 0xd8d1c0, hex = pick(r, [0xe9dcc0, 0xcfc6b2, 0xe2c78e, 0xc9d2c4]), cc = rgb(hex), h = 1.25;
      Z.ground(M, -hw, hw, 0.02, Y, pick(r, [0xb9b2a4, 0xa9674c, 0xaaa496]), 0.03);
      const seg = (ax, az, bx, bz) => { const nx = -(bz - az), nz = bx - ax, L = hypot(nx, nz), t = 0.07; wall(Z, M, ax + nx / L * t, az + nz / L * t, bx + nx / L * t, bz + nz / L * t, 0, h, cc, { wet: 0.7 }); wall(Z, M, bx - nx / L * t, bz - nz / L * t, ax - nx / L * t, az - nz / L * t, 0, h, cc, { wet: 0.7 }); };
      b.at([x, 0, z], [0, rot, 0], 1, () => {
        for (const [ax, bx] of [[-hw, gx - gate / 2], [gx + gate / 2, hw]]) if (bx - ax > 0.3) { seg(ax, Y, bx, Y); b.box(bx - ax + 0.06, 0.07, 0.24, cap2, (ax + bx) / 2, h + 0.03, Y, SHADE); }
        for (const k of [-1, 1]) { seg(...(k > 0 ? [hw, Y, hw, 0.1] : [-hw, 0.1, -hw, Y])); b.box(0.24, 0.07, Y, cap2, k * hw, h + 0.03, Y / 2, SHADE); }
        for (const k of [-1, 1]) b.box(0.34, 1.95, 0.34, hex, gx + k * (gate / 2 + 0.12), 0.97, Y, SHADE).box(0.46, 0.09, 0.46, cap2, gx + k * (gate / 2 + 0.12), 1.99, Y, SHADE).ball(0.13, cap2, gx + k * (gate / 2 + 0.12), 2.13, Y, { a: 10, b: 7, rough: 0.8 });
        const iron = pick(r, [0x23483a, 0x2b3036, 0x5a2a22, 0x2a4f6e]);
        if (lite) b.box(gate, 1.35, 0.05, iron, gx, 0.80, Y, STEEL);
        else for (const k of [-1, 1]) b.at([gx + k * gate / 2, 0, Y], [0, k * (r() < 0.4 ? 0.5 : 0), 0], 1, () => { for (let i = 0; i < 7; i++) b.box(0.025, 1.45, 0.025, iron, -k * (0.08 + i * 0.155), 0.82, 0, STEEL); for (const y of [0.16, 0.75, 1.50]) b.box(gate / 2 - 0.05, 0.05, 0.035, iron, -k * gate / 4, y, 0, STEEL); b.box(gate / 2 - 0.08, 0.56, 0.015, shade(iron, 0.9), -k * gate / 4, 0.45, 0, STEEL); });
      });
      if (!mobile && !lite) for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) { const p = V((i % 2 ? 1 : -1) * (hw - 0.45 - r() * 0.3), 0, 0.6 + r() * (Y - 1.2)).applyMatrix4(M); Z.pot(p.x, p.z, 0.20 + r() * 0.08, r); }
    }
    lite = false;
    return { id, M, ...size };
  }

  // Nhà ở chân trời: bốn tường, mái, cửa sổ là các mặt phẳng (~60 tam giác một căn)
  function mini(Z, { x, z, rot, w, d, floors, wall: wallHex, roof, top, r }) {
    const M = new T.Matrix4().makeRotationY(rot).setPosition(x, 0, z), b = Z.b, H = floors * 3.3 + 0.2, c = rgb(wallHex), side = r() < 0.45 ? rgb(pick(r, RAW)) : c, hw = w / 2, hd = d / 2;
    const face = (ax, az, bx, bz, col) => Z.walls.poly(M, [[ax, 0, az], [bx, 0, bz], [bx, H, bz], [ax, H, az]], [az - bz, 0, bx - ax], col, (p, i) => [i === 1 || i === 2 ? 5 : 0, p[1], i < 2 ? 0.66 : 0.98, 0.45]);
    face(-hw, hd, hw, hd, c); face(hw, hd, hw, -hd, side); face(hw, -hd, -hw, -hd, c); face(-hw, -hd, -hw, hd, side);
    const plane = (kind, pts, out, hex, k) => { const [ru, rv] = REP[kind], L = hypot(pts[1][0] - pts[0][0], pts[1][2] - pts[0][2]), h = hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1], pts[2][2] - pts[1][2]); Z[kind].poly(M, pts, out, rgb(hex), (p, i) => [(i === 1 || i === 2 ? L : 0) * ru, i > 1 ? h * rv : 0, k, 0.4]); };
    if (top === 'flat') {
      const deck = pick(r, [0xb7b0a3, 0xa8674a, 0xa39d90]);
      Z.walls.poly(M, [[-hw, H, hd], [hw, H, hd], [hw, H, -hd], [-hw, H, -hd]], [0, 1, 0], rgb(deck), () => [0, 0, 0.9, 0.3]);
      b.at([x, 0, z], [0, rot, 0], 1, () => {
        for (const [bw, bd, px, pz] of [[w, 0.14, 0, hd - 0.07], [w, 0.14, 0, 0.07 - hd], [0.14, d, hw - 0.07, 0], [0.14, d, 0.07 - hw, 0]]) b.box(bw, 0.75, bd, wallHex, px, H + 0.37, pz, SHADE);
        b.box(w * 0.5, 2.3, d * 0.3, wallHex, w * 0.14, H + 1.15, -d * 0.12, SHADE); if (r() < 0.7) b.cyl(0.55, 1.5, 0xd3d8dc, -w * 0.2, H + 1.1, -d * 0.1, { r: [0, 0, PI / 2], n: 7, ...INOX });
      });
      if (r() < 0.6) { const y = H + 2.6, z1 = hd * (r() * 0.8), z0 = -hd; for (const k of [1, -1]) plane('ton', [[k * (hw + 0.2), y, k > 0 ? z1 : z0], [k * (hw + 0.2), y, k > 0 ? z0 : z1], [0, y + 0.8, k > 0 ? z0 : z1], [0, y + 0.8, k > 0 ? z1 : z0]], [k * 0.3, 1, 0], roof, 0.95); }
    } else {
      const X = w >= d, L = (X ? hw : hd) + 0.45, D = (X ? hd : hw) + 0.5, rise = D * (top === 'ton' ? 0.34 : 0.62), y = H - 0.25, P = (u, h, v) => X ? [u, h, v] : [v, h, u];
      for (const k of [1, -1]) {
        plane(top, [P(-L, y, k * D), P(L, y, k * D), P(L, y + rise, 0), P(-L, y + rise, 0)], X ? [0, 1, k * 0.4] : [k * 0.4, 1, 0], roof, k > 0 ? 1 : 0.94);
        Z.walls.poly(M, [P(k * (L - 0.5), H - 0.3, D - 0.5), P(k * (L - 0.5), H - 0.3, 0.5 - D), P(k * (L - 0.5), y + rise * 0.96, 0)], X ? [k, 0, 0] : [0, 0, k], side, (p, i) => [i, p[1], 0.8, 0.3]);
      }
    }
    // Cửa sổ hai mặt dài; đêm sáng đèn lác đác
    b.at([x, 0, z], [0, rot, 0], 1, () => {
      const n = max(1, Math.round(w / 2.6));
      for (const k of [1, -1]) b.at([0, 0, 0], [0, k > 0 ? 0 : PI, 0], 1, () => { for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { const lit = r() < 0.34, door = !f && !i && k > 0, h = door ? 2.1 : 1.35; flat(b, door ? 1.5 : 1.2, h, lit ? pick(r, LIT) : door ? 0x6b4a30 : pick(r, ROOM), -hw + (i + 0.5) * w / n, f * 3.3 + (door ? 1.05 : 1.85), hd + 0.06, lit ? { rough: 0.5, glow: 1.5 } : GLASS); } if (floors > 1) for (let f = 1; f < floors; f++) b.box(w, 0.9, 0.5, f % 2 ? 0xe6e1d4 : wallHex, 0, f * 3.3 + 0.35, hd + 0.25, SHADE); });
    });
    return H;
  }

  return { Skin, wall, body, slab, gable, hip, lean, vault, cap, house, mini, rgb, shade, pick, PAINT, RAW, TILES, TON };
}
