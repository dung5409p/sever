// =============================================================================
// DỤNG CỤ & MẶT SÂN THỂ THAO
//   Bóng: da ghép múi thật (cắt theo hình học của từng loại bóng), chỉ khâu lõm
//   Lưới cầu lông / bóng chuyền võng nhẹ, viền băng vải, cột có chân đế
//   Trụ rổ khung thép hai ống chéo, bảng kính, lưới rổ đan dây đỏ trắng
//   Vạch sân là hình học nên luôn sắc nét; kích thước khớp luật chơi trong sports.js
// =============================================================================
import { sportCourts } from '/campus-games.js';
import { mulberry, tileNoise, fbm, smooth, mix } from '/item-forge-core.js';

const { PI, sin, cos, abs, hypot, max, min, atan2 } = Math;
const STEEL = { rough: 0.40, metal: 0.75 }, CHROME = { rough: 0.20, metal: 0.95 }, PAINT = { rough: 0.42 }, FOAM = { rough: 0.86 };

export function createSportModels(T, { scene, kit, sign, mats, mobile = false }) {
  const { V, S, forge } = kit, F = forge, cast = !mobile;

  // ===========================================================================
  // BÓNG
  // ===========================================================================
  // u, v của SphereGeometry → điểm trên mặt cầu đơn vị
  const onSphere = (u, v) => { const p = u * 2 * PI, t = (1 - v) * PI, s = sin(t); return [-cos(p) * s, cos(t), sin(p) * s]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => { const l = hypot(...a); return a.map(x => x / l); };

  // Bán kính bóng: hơn cỡ thật chừng một phần ba để đứng xa vẫn thấy
  const radius = { football: 0.165, volleyball: 0.155, basketball: 0.16 };
  function ballMesh(name, r, fn, { size = 640, bump = 2.2, normal = 1, clearcoat = 0 } = {}) {
    const maps = F.bake(size, (u, v) => fn(onSphere(u, v), u, v), { w: size, h: size / 2, bump });
    const m = F.surface(name, maps, { normal, physical: clearcoat > 0, metalness: 0, ...(clearcoat ? { clearcoat, clearcoatRoughness: 0.32 } : {}) });
    m.metalnessMap = null;
    const mesh = new T.Mesh(new T.SphereGeometry(r, 44, 30), m);
    mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }

  function football() {
    // Khối 20 mặt cụt: 12 múi ngũ giác quanh đỉnh, 20 múi lục giác quanh tâm mặt của khối 20 mặt đều
    const g = (1 + Math.sqrt(5)) / 2, vs = [];
    for (const a of [-1, 1]) for (const b of [-g, g]) vs.push(unit([0, a, b]), unit([a, b, 0]), unit([b, 0, a]));
    const near = 0.44, faces = [];
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++)
      if (dot(vs[i], vs[j]) > near && dot(vs[j], vs[k]) > near && dot(vs[i], vs[k]) > near) faces.push(unit([0, 1, 2].map(q => vs[i][q] + vs[j][q] + vs[k][q])));
    const panels = [...vs.map(n => [n, 2.32744, 1]), ...faces.map(n => [n, 2.26728, 0])];
    const dirt = fbm(71, 5, 3), grain = tileNoise(128, 9);
    const black = [0.045, 0.048, 0.058], white = [0.93, 0.93, 0.915], thread = [0.30, 0.30, 0.31];
    return ballMesh('football', radius.football, (p, u, v) => {
      let a = -9, b = -9, pent = 0;
      for (const [n, d, k] of panels) { const q = dot(p, n) / d; if (q > a) { b = a; a = q; pent = k; } else if (q > b) b = q; }
      const gap = (a - b) * 2.3, seam = 1 - smooth(0.004, 0.013, gap), puff = smooth(0, 0.085, gap), wear = smooth(0.52, 0.85, dirt(u * 2, v));
      const base = pent ? black : white, c = F.lerp3(F.lerp3(base, [0.62, 0.55, 0.44], wear * (pent ? 0.10 : 0.22)), thread, seam * 0.85);
      return { c, r: mix(pent ? 0.34 : 0.40, 0.85, max(seam, wear * 0.45)), h: puff * 2.6 + (1 - seam) * 0.8 + grain(u * 2, v) * 0.10 };
    }, { clearcoat: 0.35 });
  }

  function volleyball() {
    // 18 múi: 6 mặt khối lập phương, mỗi mặt 3 dải, hướng dải xoay theo trục
    const yellow = [0.93, 0.70, 0.07], blue = [0.055, 0.19, 0.50], white = [0.93, 0.93, 0.90], dimple = tileNoise(160, 31), dirt = fbm(17, 5, 3);
    return ballMesh('volleyball', radius.volleyball, (p, u, v) => {
      const q = p.map(abs), k = q[0] > q[1] && q[0] > q[2] ? 0 : q[1] > q[2] ? 1 : 2, m = q[k];
      const s = atan2(p[(k + 1) % 3], m) / (PI / 4), t = atan2(p[(k + 2) % 3], m) / (PI / 4), i = min(2, Math.floor((s + 1) * 1.5));
      const d = min(abs(abs(s) - 1 / 3), 1 - max(abs(s), abs(t))), seam = 1 - smooth(0.006, 0.024, d), puff = smooth(0, 0.16, d);
      const c = [yellow, white, blue][p[k] > 0 ? i : 2 - i], wear = smooth(0.55, 0.9, dirt(u * 2, v));
      return { c: F.lerp3(F.lerp3(c, [0.58, 0.50, 0.38], wear * 0.20), [0.17, 0.16, 0.15], seam * 0.7), r: mix(0.50, 0.85, seam), h: puff * 1.5 + (1 - seam) * 0.7 + dimple(u * 2, v) * 0.10 };
    }, {});
  }

  function basketball() {
    // 8 múi: hai đường kinh tuyến vuông góc và hai vòng ôm hai bên
    const pebble = tileNoise(200, 5), pebble2 = tileNoise(310, 6), tone = fbm(88, 4, 3), rim = 0.655;
    return ballMesh('basketball', radius.basketball, (p, u, v) => {
      const d = min(abs(p[0]), abs(p[1]), abs(abs(p[0]) - rim) * 1.15), line = 1 - smooth(0.016, 0.026, d), k = tone(u * 2, v);
      const c = F.lerp3([0.75, 0.355, 0.145], [0.86, 0.455, 0.205], k), wide = 1 - smooth(0.0, 0.075, d), grain = pebble(u * 2, v) * 0.6 + pebble2(u * 2, v) * 0.4;
      return { c: F.lerp3(F.lerp3(c, [0.42, 0.18, 0.07], (1 - grain) * 0.35), [0.035, 0.028, 0.026], line), r: mix(0.62 + (1 - grain) * 0.12, 0.72, line), h: (1 - line) * 1.9 - wide * 0.8 + grain * 0.75 };
    }, { bump: 2.0 });
  }

  // Quả cầu: đế bần bọc da, 16 lông vũ xoè, hai vòng chỉ
  function shuttle() {
    const b = kit.Batch('shuttle'), N = 16, y0 = 0.045, y1 = 0.36, r0 = 0.062, r1 = 0.172;
    b.add(F.lathe([...Array.from({ length: 10 }, (_, i) => { const a = i / 9 * PI / 2; return [0.076 * sin(a), 0.004 - 0.090 * cos(a), 1]; }), [0.076, 0.030], [0.070, 0.050], [0, 0.052]], 30, { axis: 'y' }), 0xf4ecdc, { rough: 0.62 });
    b.add(S.cyl(0.0772, 0.018, 26, 0.0772, true), 0x1c7a4c, { p: [0, 0.026, 0], rough: 0.4 });
    // Một chiếc lông: bản lá cong nhẹ, sống lông nổi, mép vát lệch như lông thật
    const blade = (() => {
      const rows = 7, pos = [], idx = [], L = hypot(y1 - y0, r1 - r0);
      for (let i = 0; i <= rows; i++) {
        const t = i / rows, w = 0.031 * Math.pow(sin(min(1, t * 1.12 + 0.10) * PI * 0.62), 0.75) * (t > 0.86 ? 1 - (t - 0.86) * 2.6 : 1), y = L * (0.42 + 0.58 * t);
        pos.push(-w * 1.05, y - (t > 0.8 ? (t - 0.8) * 0.05 : 0), -0.006, 0, y, 0.002, w * 0.95, y + (t > 0.8 ? (t - 0.8) * 0.03 : 0), -0.004);
        if (i) { const a = (i - 1) * 3, c = i * 3; for (const k of [0, 1]) idx.push(a + k, a + k + 1, c + k, a + k + 1, c + k + 1, c + k); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      return { g: g.toNonIndexed(), L };
    })();
    const lean = Math.atan2(r1 - r0, y1 - y0);
    for (let i = 0; i < N; i++) {
      const a = i * 2 * PI / N, tone = i % 3 === 1 ? 0xf1eee4 : 0xfbfaf5;
      b.at([sin(a) * r0, y0, cos(a) * r0], [0, a, 0], 1, () => b.at(null, [lean, 0.20, 0], 1, () => {
        b.add(blade.g, tone, { rough: 0.72 }).add(blade.g, tone, { rough: 0.72, flip: true });
        b.rod([0, 0, 0], [0, blade.L * 0.97, 0], 0.0032, 0xe9dfc3, { n: 5, r2: 0.0014, rough: 0.5 });
      }));
    }
    for (const t of [0.17, 0.36]) b.add(S.torus(mix(r0, r1, t) + 0.001, 0.0032, 40, 5), 0xffffff, { p: [0, mix(y0, y1, t), 0], r: [PI / 2, 0, 0], rough: 0.8 });
    const g = new T.Group(); g.name = 'shuttle'; g.scale.setScalar(0.5); b.build(g, { cast: true });
    return g;
  }

  // Vợt cầu lông: gốc toạ độ ở lòng bàn tay, cán - thân - mặt vợt chạy dọc trục -y, mặt lưới hướng ±z
  function racket() {
    const b = kit.Batch('racket'), g = new T.Group(), CY = -0.455, RX = 0.104, RY = 0.134, N = 44, GRAPHITE = { rough: 0.30, metal: 0.35 };
    // Đầu vợt vuông vai hơn hình bầu dục thường
    const rim = (k = 1) => Array.from({ length: N }, (_, i) => { const a = i * 2 * PI / N, c = cos(a), s = sin(a), q = Math.pow(Math.pow(abs(c), 2.35) + Math.pow(abs(s), 2.35), -1 / 2.35); return [c * q * RX * k, CY + s * q * RY * k, 0]; });
    b.tube(rim(), 0.0056, 0xc62232, { seg: 88, n: 8, closed: true, rough: 0.26, metal: 0.2 });
    for (const [a0, a1, hex] of [[0.10, 0.36, 0xf5f3ee], [0.64, 0.90, 0xf5f3ee]]) { const all = rim(); b.tube(all.filter((_, i) => i / N >= a0 && i / N <= a1), 0.0062, hex, { seg: 26, n: 8, rough: 0.26, metal: 0.1 }); }
    b.rod([0, CY - RY * -1 + 0.004, 0], [0, -0.115, 0], 0.0040, 0x1c1f26, { n: 9, r2: 0.0044, ...GRAPHITE }).rod([0, CY + RY + 0.022, 0], [0, CY + RY - 0.004, 0], 0.0062, 0xc62232, { n: 9, rough: 0.28 });
    b.cyl(0.0072, 0.034, 0xf5f3ee, 0, -0.112, 0, { n: 12, r2: 0.0118, r: [PI, 0, 0], rough: 0.35 });
    b.cyl(0.0132, 0.165, 0x20304e, 0, -0.018, 0, { n: 8, rough: 0.92 }).cyl(0.0150, 0.014, 0x14181f, 0, 0.069, 0, { n: 8, rough: 0.6 });
    for (let i = 0; i < 9; i++) b.add(S.torus(0.0134, 0.0013, 12, 4), 0x2f4570, { p: [0, -0.090 + i * 0.018, 0], r: [PI / 2 + 0.16, 0, 0], rough: 0.95 });
    b.build(g, { cast: true, raycast: false });
    const shape = new T.Shape(rim(0.985).map(([x, y]) => new T.Vector2(x, y))), sg = new T.ShapeGeometry(shape), p = sg.attributes.position, u = sg.attributes.uv;
    for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 0.026, p.getY(i) / 0.026);
    const strings = new T.Mesh(sg, mats.net); strings.name = 'racket_strings'; strings.userData.noRaycast = true; g.add(strings);
    g.name = 'racket'; g.visible = false;
    return g;
  }

  // ===========================================================================
  // MẶT SÂN: sơn acrylic nhiều màu, vạch là dải hình học
  // ===========================================================================
  const floors = kit.Batch('court_floor'), FLAT = { rough: 0.8 };
  const flat = shape => { const g = new T.ShapeGeometry(shape, 40).toNonIndexed(); g.rotateX(-PI / 2); return g; };
  // Toạ độ (x, z) quanh tâm sân; ShapeGeometry nằm ngang có z = -y
  const rect = (x0, z0, x1, z1, hex, y, [cx, cz]) => floors.add(S.plane(1, 1), hex, { m: new T.Matrix4().makeRotationX(-PI / 2).premultiply(new T.Matrix4().makeScale(x1 - x0, 1, z1 - z0)).premultiply(new T.Matrix4().makeTranslation(cx + (x0 + x1) / 2, y, cz + (z0 + z1) / 2)), ...FLAT });
  const LINE = 0xf4f4ee, W = 0.065;
  const hline = (x0, x1, z, c, w = W) => rect(x0 - w / 2, z - w / 2, x1 + w / 2, z + w / 2, LINE, 0.044, c);
  const vline = (x, z0, z1, c, w = W) => rect(x - w / 2, z0 + w / 2, x + w / 2, z1 - w / 2, LINE, 0.044, c);
  const frame = (x, z0, z1, c) => { hline(-x, x, z0, c); hline(-x, x, z1, c); vline(-x, z0, z1, c); vline(x, z0, z1, c); };
  // Cung vạch: góc đo từ +x sang +z
  function arc(x, z, r, a0, a1, c, w = W) {
    const g = new T.RingGeometry(r - w / 2, r + w / 2, 72, 1, a0, a1 - a0).toNonIndexed().rotateX(PI / 2);
    floors.add(g, LINE, { p: [c[0] + x, 0.044, c[1] + z], flip: true, ...FLAT });
  }
  function disc(x, z, r, a0, a1, hex, y, c) {
    floors.add(new T.CircleGeometry(r, 72, a0, a1 - a0).toNonIndexed().rotateX(PI / 2), hex, { p: [c[0] + x, y, c[1] + z], flip: true, ...FLAT });
  }

  // Vạch sơn thẳng lên mặt nhựa và nền bê tông, đúng như sân thật (không có thảm màu)
  const turned = (c, fn) => floors.at([c[0], 0, c[1]], [0, PI / 2, 0], 1, fn), O = [0, 0];
  // Cầu lông: 6,1 x 13,4 m trên lối nhựa bên trái sân
  const BAD = [sportCourts.badminton.x, sportCourts.badminton.z];
  frame(3.05, -6.7, 6.7, BAD);
  for (const x of [-2.59, 2.59]) vline(x, -6.7, 6.7, BAD);
  for (const s of [-1, 1]) { hline(-3.05, 3.05, s * 1.98, BAD); hline(-3.05, 3.05, s * 5.94, BAD); vline(0, min(s * 1.98, s * 6.7), max(s * 1.98, s * 6.7), BAD); }
  // Bóng chuyền: hai sân 9 x 18 m ở sân sau, lưới chạy bắc - nam
  const VOLS = [[sportCourts.volleyball.x, sportCourts.volleyball.z], [sportCourts.volleyball.x, sportCourts.volleyball.z - 18]];
  for (const c of VOLS) turned(c, () => {
    frame(4.5, -9, 9, O); hline(-4.5, 4.5, 0, O);
    for (const s of [-1, 1]) hline(-4.5, 4.5, s * 3, O);
  });
  // Bóng rổ: vòng 3 điểm bán kính 6,2 m quanh tâm rổ đúng luật tính điểm trong sports.js
  // Cả sân chạy dọc từ trụ rổ về phía dãy A: vạch giữa, vòng tròn giữa, vòng ném phạt hai đầu
  const BSK = [-22, -88.75], HZ = -97.0 - BSK[1], BASE = -9.45, END = 9.45;
  frame(6.7, BASE, END, BSK); hline(-6.7, 6.7, 0, BSK); arc(0, 0, 1.8, 0, 2 * PI, BSK);
  for (const s of [1, -1]) {
    const FT = s * (HZ + 4.2), B0 = s * BASE; // s = 1: đầu có trụ rổ
    for (const x of [-2.45, 2.45]) vline(x, min(B0, FT), max(B0, FT), BSK);
    hline(-2.45, 2.45, FT, BSK); arc(0, FT, 1.8, 0, 2 * PI, BSK);
  }
  arc(0, HZ, 6.2, 0, PI, BSK); for (const x of [-6.2, 6.2]) vline(x, BASE, HZ + 0.02, BSK);
  const G = new T.Group(); G.name = 'zone_sports'; scene.add(G);
  const floorMesh = floors.build(G, { cast: false, material: mats.court });

  // ===========================================================================
  // LƯỚI & CỘT
  // ===========================================================================
  const b = kit.Batch('sport_gear');
  // Lưới căng giữa hai cột, võng xuống ở giữa; tape: bề rộng băng vải trên / dưới
  function net({ x0, x1, z, top, h, cell, sag, material, tape = 0.07, foot = 0, into = G }) {
    const w = x1 - x0, n = 28, cx = (x0 + x1) / 2, dip = x => sag * (1 - Math.pow(2 * (x - cx) / w, 2));
    const g = new T.PlaneGeometry(w, h, n, 4), p = g.attributes.position, u = g.attributes.uv, r = mulberry(Math.round(w * 100));
    const wob = Array.from({ length: n + 1 }, () => (r() - 0.5) * 0.05);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx, k = 0.5 - p.getY(i) / h;
      p.setXYZ(i, x, top - k * h - dip(x) * (1 - k * 0.55), z + wob[i % (n + 1)] * k * (1.4 - k * 0.6)); u.setXY(i, (x - x0) / (cell * 2), k * h / (cell * 2));
    }
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material); mesh.name = 'sport_net'; mesh.userData.noRaycast = true; mesh.receiveShadow = true; into.add(mesh);
    for (let i = 0; i < n; i++) {
      const a = x0 + w * i / n, c = x0 + w * (i + 1) / n, ya = top - dip(a), yc = top - dip(c), tilt = Math.atan2(yc - ya, c - a), L = hypot(c - a, yc - ya) + 0.004;
      b.box(L, tape, 0.016, 0xf6f5ee, (a + c) / 2, (ya + yc) / 2 - tape * 0.35, z, { r: [0, 0, tilt], rough: 0.88 });
      if (foot) { const k = 0.45; b.box(L, foot, 0.012, 0xf0eee4, (a + c) / 2, top - h - (dip(a) + dip(c)) / 2 * k, z + (wob[i] + wob[i + 1]) / 2 * 0.8, { r: [0, 0, tilt * k], rough: 0.9 }); }
    }
    for (const x of [x0, x1]) b.box(0.045, h, 0.014, 0xf6f5ee, x, top - h / 2, z, { rough: 0.88 });
  }
  const dark = mats.net.clone(); dark.color.setHex(0x2a211c); dark.opacity = 1; dark.name = 'net_dark';
  // Cầu lông: lưới sẫm mắt nhỏ, cột sơn xanh lá có đối trọng bánh xe
  const [bx, bz] = BAD;
  net({ x0: bx - 3.02, x1: bx + 3.02, z: bz, top: 1.60, h: 0.74, cell: 0.038, sag: 0.03, material: dark, tape: 0.075 });
  for (const s of [-1, 1]) {
    const x = bx + s * 3.1;
    b.cyl(0.026, 1.62, 0x1c6b48, x, 0.81, bz, { n: 14, ...PAINT }).cyl(0.034, 0.05, 0x16181c, x, 1.625, bz, { n: 14, rough: 0.5 }).cyl(0.036, 0.10, 0x16181c, x, 0.28, bz, { n: 14, rough: 0.5 });
    b.rbox(0.46, 0.13, 0.34, 0.02, 0x1c6b48, x + s * 0.26, 0.115, bz, PAINT).rod([x, 0.72, bz], [x + s * 0.42, 0.18, bz], 0.012, 0x1c6b48, { n: 8, ...PAINT });
    for (const k of [-1, 1]) b.cyl(0.055, 0.035, 0x1b1d20, x + s * 0.50, 0.056, bz + k * 0.14, { r: [PI / 2, 0, 0], n: 16, rough: 0.7 });
    b.tube([[x, 1.60, bz], [x + s * 0.045, 1.50, bz], [x + s * 0.040, 0.95, bz]], 0.004, 0xf0efe8, { seg: 10, n: 5, rough: 0.9 }).rbox(0.05, 0.11, 0.05, 0.01, 0x9aa1a8, x + s * 0.035, 0.90, bz, STEEL);
  }
  // Bóng chuyền: lưới trắng mắt 10 cm buộc vào cột ống thép sơn đỏ đã gỉ, chôn thẳng xuống nền
  for (const [cx, cz] of VOLS) {
    const turn = new T.Group(); turn.position.set(cx, 0, cz); turn.rotation.y = PI / 2; G.add(turn);
    b.at([cx, 0, cz], [0, PI / 2, 0], 1, () => {
      net({ x0: -5.1, x1: 5.1, z: 0, top: 2.35, h: 0.96, cell: 0.10, sag: 0.09, material: mats.net, tape: 0.075, foot: 0.045, into: turn });
      for (const s of [-1, 1]) {
        const x = s * 5.3;
        b.cyl(0.055, 2.55, 0x7c3428, x, 1.275, 0, { n: 14, rough: 0.72, metal: 0.25 }).cyl(0.058, 0.03, 0x4c2119, x, 2.56, 0, { n: 14, rough: 0.8 }).cyl(0.16, 0.04, 0x9b978c, x, 0.03, 0, { n: 14, rough: 0.95 });
        for (const y of [1.42, 2.30]) b.rod([x, y, 0], [s * 5.1, y, 0], 0.006, 0xe9e6da, { n: 5, rough: 0.9 }).add(S.torus(0.058, 0.007, 14, 5), 0xe9e6da, { p: [x, y, 0], r: [PI / 2, 0, 0], rough: 0.9 });
      }
    });
  }

  // ===========================================================================
  // TRỤ RỔ: khung thép sơn trắng, hai ống chéo, bảng kính khung thép, vành có tai móc
  // ===========================================================================
  const HX = -22, HY = 3.05, RZ = -97.0, BZ = RZ - 0.40, CZ = RZ - 1.60, frameHex = 0xe3e4e0, tube = 0xe6e7e3;
  b.rbox(0.92, 0.05, 0.92, 0.01, 0x6f7a86, HX, 0.055, CZ, STEEL);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(0.024, 0.05, 0xc4c9ce, HX + x * 0.37, 0.10, CZ + z * 0.37, { n: 6, ...STEEL });
  b.rbox(0.20, 3.10, 0.20, 0.02, tube, HX, 1.60, CZ, { seg: 2, ...PAINT }).rbox(0.24, 0.05, 0.24, 0.01, 0x3d4650, HX, 3.17, CZ, PAINT);
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; b.add(F.prism([[0, 0], [0.26, 0], [0, 0.34]], 0.012, 0.001), tube, { p: [HX + sin(a) * 0.10, 0.08, CZ + cos(a) * 0.10], r: [0, a - PI / 2, 0], ...PAINT }); }
  for (const x of [-0.34, 0.34]) {
    b.tube([[HX + x * 0.26, 2.42, CZ + 0.05], [HX + x, 2.86, CZ + 0.53], [HX + x, 3.08, BZ - 0.075]], 0.034, tube, { seg: 14, n: 10, ...PAINT });
    b.tube([[HX + x * 0.26, 3.06, CZ + 0.05], [HX + x, 3.62, CZ + 0.53], [HX + x, 3.86, BZ - 0.075]], 0.034, tube, { seg: 14, n: 10, ...PAINT });
    b.rod([HX + x, 2.90, CZ + 0.59], [HX + x, 3.78, CZ + 0.85], 0.016, tube, { n: 7, ...PAINT });
  }
  // Khung bảng 1,85 × 1,12 tâm y 3,48
  const BW = 1.85, BH = 1.12, BY = 3.48;
  for (const s of [-1, 1]) { b.box(BW + 0.06, 0.05, 0.06, frameHex, HX, BY + s * BH / 2, BZ, PAINT).box(0.05, BH + 0.05, 0.06, frameHex, HX + s * BW / 2, BY, BZ, PAINT); b.box(BW, 0.035, 0.03, 0x9aa3ab, HX, BY + s * 0.33, BZ - 0.055, STEEL).box(0.035, BH, 0.03, 0x9aa3ab, HX + s * 0.34, BY, BZ - 0.055, STEEL); }
  b.box(BW, 0.10, 0.075, 0xc9ccc8, HX, BY - BH / 2 - 0.03, BZ, FOAM);
  const mark = (w, h, x, y) => b.box(w, h, 0.004, 0xfafaf5, HX + x, BY + y, BZ + 0.028, { rough: 0.4 });
  mark(BW - 0.05, 0.045, 0, BH / 2 - 0.05); for (const s of [-1, 1]) mark(0.045, BH - 0.09, s * (BW / 2 - 0.05), 0);
  mark(0.59, 0.045, 0, 0.035); mark(0.59, 0.045, 0, -0.385); for (const s of [-1, 1]) mark(0.045, 0.42, s * 0.2725, -0.175);
  const pane = new T.Mesh(new T.BoxGeometry(BW - 0.02, BH - 0.02, 0.012), mats.backboard); pane.position.set(HX, BY, BZ + 0.018); pane.name = 'backboard'; pane.receiveShadow = true; G.add(pane);
  // Vành rổ
  const R = 0.28;
  b.add(S.torus(R, 0.0115, 48, 10), 0xe8521a, { p: [HX, HY, RZ], r: [PI / 2, 0, 0], rough: 0.36, metal: 0.25 });
  b.rbox(0.20, 0.17, 0.024, 0.008, 0xe8521a, HX, HY - 0.045, BZ + 0.040, { rough: 0.4, metal: 0.2 }).rbox(0.13, 0.05, 0.12, 0.008, 0xe8521a, HX, HY - 0.012, BZ + 0.09, { rough: 0.4, metal: 0.2 });
  for (const s of [-1, 1]) b.tube([[HX + s * 0.065, HY - 0.10, BZ + 0.05], [HX + s * 0.13, HY - 0.055, RZ - 0.17], [HX + s * 0.20, HY - 0.006, RZ - 0.195]], 0.0085, 0xe8521a, { seg: 9, n: 6, rough: 0.4, metal: 0.2 });
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) * PI / 6; b.add(S.torus(0.011, 0.0028, 9, 5, PI * 1.5), 0xe8521a, { p: [HX + cos(a) * R, HY - 0.017, RZ + sin(a) * R], r: [0, -a, PI * 0.75], rough: 0.4 }); }

  // Lưới rổ: 12 sợi đan hình thoi, trên trắng dưới đỏ. Gốc toạ độ ở giữa chiều cao để co giãn khi bóng qua rổ.
  const cords = kit.Batch('hoop_net');
  {
    const n = 12, rows = 6, H = 0.45, ring = k => R * (0.985 - 0.40 * Math.pow(k / rows, 0.72)), at = (i, k) => { const a = (i + (k % 2 ? 1 : 0.5)) * 2 * PI / n, r = ring(k) - (k > 0 && k < rows ? 0.006 : 0); return [cos(a) * r, H / 2 - H * k / rows + (k ? 0 : 0.0), sin(a) * r]; };
    for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) {
      const hex = k < 3 ? 0xf3f1ea : 0xc9302b, a = at(i, k);
      for (const j of k % 2 ? [0, 1] : [-1, 0]) {
        const c = at(i + j, k + 1), mid = a.map((q, z) => (q + c[z]) / 2); mid[1] -= 0.004;
        cords.tube([a, mid, c], 0.0042, hex, { seg: 3, n: 5, rough: 0.9 });
      }
      if (k) cords.ball(0.0075, hex, ...a, { a: 6, b: 4, rough: 0.9 });
    }
  }
  const hoopNet = cords.build(null, { cast: false, raycast: false });
  hoopNet.position.set(HX, HY - 0.24, RZ); scene.add(hoopNet);

  // ===========================================================================
  // BIỂN SÂN, GHẾ NGHỈ, XE ĐỰNG BÓNG
  // ===========================================================================
  const cartAt = [-28.0, 0, -97.2];
  b.at(cartAt, [0, 0.18, 0], 1, () => {
    const c = 0xc3c9ce, X = 0.62, Z = 0.36, y0 = 0.30, y1 = 0.98;
    for (const y of [y0, 0.64, y1]) { for (const s of [-1, 1]) b.rod([-X, y, s * Z], [X, y, s * Z], 0.010, c, { n: 7, ...CHROME }).rod([s * X, y, -Z], [s * X, y, Z], 0.010, c, { n: 7, ...CHROME }); }
    for (let i = 0; i <= 8; i++) { const x = -X + i * X / 4; for (const s of [-1, 1]) b.rod([x, y0, s * Z], [x, y1, s * Z], 0.0045, c, { n: 5, ...CHROME }); b.rod([x, y0, -Z], [x, y0, Z], 0.0045, c, { n: 5, ...CHROME }); }
    for (let i = 0; i <= 5; i++) { const z = -Z + i * Z / 2.5; for (const s of [-1, 1]) b.rod([s * X, y0, z], [s * X, y1, z], 0.0045, c, { n: 5, ...CHROME }); }
    for (const x of [-X, X]) for (const z of [-Z, Z]) b.rod([x, 0.10, z], [x, y1, z], 0.013, c, { n: 7, ...CHROME }).cyl(0.045, 0.03, 0x1b1d20, x, 0.05, z, { r: [0, 0, PI / 2], n: 14, rough: 0.7 });
  });
  b.build(G, { cast });

  // Bóng thật dùng trong trò chơi, và vài quả dự trữ cùng vật liệu nằm trong xe
  const balls = { football: football(), volleyball: volleyball(), basketball: basketball() };
  {
    const r = mulberry(12), geo = new T.SphereGeometry(1, 26, 18), q = new T.Quaternion(), e = new T.Euler(), basis = new T.Matrix4().makeRotationY(0.18).setPosition(...cartAt);
    const spare = { volleyball: [], basketball: [] };
    for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 3; i++) {
      const kind = (i + layer) % 2 ? 'volleyball' : 'basketball', rad = radius[kind];
      spare[kind].push(basis.clone().multiply(new T.Matrix4().compose(V(-0.40 + i * 0.40 + (r() - 0.5) * 0.04, 0.48 + layer * 0.30, (r() - 0.5) * 0.28), q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)).clone(), V(rad, rad, rad))));
    }
    for (const [kind, list] of Object.entries(spare)) {
      const m = new T.InstancedMesh(geo, balls[kind].material, list.length); list.forEach((x, i) => m.setMatrixAt(i, x));
      m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); m.name = 'spare_' + kind; G.add(m);
    }
  }
  // Bản gốc nằm ẩn trong cảnh để shader dịch sẵn; người vào sân cầu lông cầm bản sao
  const paddle = racket(); G.add(paddle);
  return { ...balls, radius, shuttle: shuttle(), racket: paddle, hoopNet, group: G, floor: floorMesh };
}
