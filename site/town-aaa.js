// =============================================================================
// TOWN - phố trước cổng trường (xóm làng, đồng ruộng xung quanh nằm ở campus-country.js)
//   Dãy nhà ống dựng từng căn: cửa hàng tầng trệt nhìn thấy bên trong, ban công, cục nóng,
//   mái hiên, bể nước inox, biển hiệu; cột điện + dây võng; xe máy, ô tô, cây hè phố.
//   Thân nhà là 1 InstancedMesh, chi tiết gom theo ô 40 m để cắt theo khung nhìn.
// =============================================================================
import { mulberry } from '/item-forge-core.js';
import { createHouseParts } from '/house-parts.js';

const { PI, sin, cos, abs } = Math;

const SHOPS = [
  ['TẠP HÓA CÔ LAN', '#c9282b', '#ffe98a', 'goods'], ['PHOTOCOPY · IN MÀU', '#1d4f8f', '#ffffff', 'glass'], ['TRÀ SỮA MÂY', '#2f7d67', '#fff3d2', 'cafe'], ['NHÀ SÁCH TRI THỨC', '#1b5fa8', '#ffe27a', 'goods'],
  ['SỬA XE BÁC TÂM', '#f0b81e', '#20242a', 'shutter'], ['PHỞ BÒ NAM ĐỊNH', '#b3201f', '#ffeb9a', 'food'], ['NHÀ THUỐC AN KHANG', '#1c8a5a', '#ffffff', 'glass'], ['CẮT TÓC NAM NỮ', '#20242a', '#f3d37a', 'glass'],
  ['VĂN PHÒNG PHẨM', '#245fa5', '#fff3c4', 'goods'], ['CAFE GÓC PHỐ', '#4a2f22', '#ffe2b0', 'cafe'], ['ĐIỆN THOẠI HOÀNG', '#d8431f', '#ffffff', 'glass'], ['BÚN CHẢ HÀ NỘI', '#8f221b', '#ffe98a', 'food'],
  ['THỜI TRANG TEEN', '#c43d78', '#ffffff', 'glass'], ['ĐẠI LÝ GAS', '#1d4f8f', '#ffe27a', 'shutter'], ['BÁNH KEM NGỌC', '#e27aa0', '#ffffff', 'glass'], ['GIẶT LÀ 24H', '#2a8fb8', '#ffffff', 'glass'],
  ['XE ĐẠP ĐIỆN', '#1f7a3f', '#fff3a8', 'goods'], ['TIỆM NET HẢI', '#2b2f3a', '#7fe0ff', 'glass'], ['CƠM BÌNH DÂN', '#b0441f', '#fff0b8', 'food'], ['HOA TƯƠI', '#3a7d44', '#ffe0ec', 'goods']
];

export async function createTown(T, { scene, kit, props, vehicles, flora, signage, clear, mats, mobile = false, rest = async () => {} }) {
  const { V, S, forge } = kit, { lathe } = forge, rnd = mulberry(1975), M = kit.Merger();
  const G = new T.Group(); G.name = 'town'; scene.add(G);
  const pick = a => a[Math.floor(rnd() * a.length)], rand = (a, b) => a + rnd() * (b - a);
  const parts = createHouseParts(T, { kit, props, rnd }), { pane, railing, acUnit, awning, tank, STEEL, INOX, GLASS, SHADE, ROOM, LIT } = parts;

  // Chi tiết gom theo ô để cắt theo khung nhìn
  const cells = new Map();
  const cell = (x, z) => { const k = `${Math.floor(x / 40)}:${Math.floor(z / 40)}`; if (!cells.has(k)) cells.set(k, kit.Batch('town_' + k)); return cells.get(k); };
  const bodies = [], gables = [], tmp = new T.Matrix4();
  const world = (x, z, rot) => new T.Matrix4().makeRotationY(rot).setPosition(x, 0, z);
  const body = (W, w, h, d, px, py, pz, hex) => bodies.push([W.clone().multiply(tmp.compose(V(px, py, pz), new T.Quaternion(), V(w, h, d))), hex, house]);
  const gable = (W, w, h, d, py, pz, hex, turn = 0) => gables.push([W.clone().multiply(new T.Matrix4().compose(V(0, py, pz), new T.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(w, h, d))), hex, house]);
  // Mọi thứ thêm vào giữa hai lần gọi thuộc về căn nhà id, để cả căn cùng hạ xuống khi chắn tầm nhìn.
  let house = 0;
  const own = (b, id) => { house = b.tag = M.tag = flora.far.tag = id; signage.house(id, G); };

  function plant(W, x, y, z, r, kind) { const q = V(x, y, z).applyMatrix4(W); flora.bush(q.x, q.y, q.z, [r, r * 0.85, r], kind, { F: flora.far, n: mobile ? 5 : 9, size: r * 1.35, seed: Math.floor(rnd() * 9999), core: null }); }

  // ---- Tầng trệt -------------------------------------------------------------
  function shopfront(b, W0, w, h, kind, accent) {
    const iw = w - 0.44, back = -2.9;
    b.box(iw + 0.30, 0.10, 3.4, 0xb9b1a4, 0, 0.05, -1.25, SHADE).box(iw, h, 0.03, 0xe6ddca, 0, h / 2, back, { rough: 0.9, glow: 0.5 }).box(iw, 0.03, 3, 0xd9d4c8, 0, h - 0.02, -1.45, SHADE).box(iw * 0.7, 0.05, 0.10, 0xfff3d6, 0, h - 0.07, -1.3, { glow: 4, rough: 0.3 });
    if (kind === 'shutter') { const o = rnd() < 0.5 ? 0.55 : 0; for (let i = 0; i < 15; i++) { const y = h - 0.10 - i * (h - o * h) / 15; b.box(iw, (h - o * h) / 15 - 0.015, 0.03, i % 2 ? 0x9fb0b6 : 0xa9babf, 0, y - 0.08, -0.12, { r: [0.10, 0, 0], ...STEEL }); } b.box(iw, 0.26, 0.30, 0x7f8c92, 0, h - 0.10, -0.16, STEEL); if (!o) return; }
    if (kind === 'glass') {
      M.add(G, mats.glass, new T.PlaneGeometry(iw, h - 0.62), W0.clone().multiply(tmp.makeTranslation(0, (h - 0.62) / 2 + 0.1, -0.18)));
      for (let r = 0; r < 3; r++) { b.box(iw - 0.5, 0.03, 0.36, 0xe9e4d8, 0, 0.80 + r * 0.58, back + 0.25); for (let q = -iw / 2 + 0.4; q < iw / 2 - 0.4; q += rand(0.22, 0.42)) b.box(rand(0.14, 0.26), rand(0.18, 0.40), 0.20, pick([accent, 0xf4f1e8, 0x2b3036, 0xe8b32c, 0x7fb3c4]), q, 1.00 + r * 0.58, back + 0.26, { rough: 0.45 }); }
      b.box(iw * 0.34, 0.9, 0.02, pick([0xe77aa6, 0x2f6fc0, 0xe8b32c, 0x3a8f55]), iw * 0.26, 1.35, -0.21, { rough: 0.5 });
      for (let i = 0; i <= 4; i++) b.box(0.05, h - 0.5, 0.06, 0xc9ced2, -iw / 2 + iw * i / 4, (h - 0.5) / 2, -0.18, INOX); b.box(iw, 0.06, 0.07, 0xc9ced2, 0, h - 0.52, -0.18, INOX);
      b.box(iw * 0.5, 0.95, 0.5, accent, 0, 0.55, -1.7, { rough: 0.4 }).box(iw * 0.5, 0.05, 0.6, 0xf4f1e8, 0, 1.05, -1.7); return;
    }
    if (kind === 'goods') for (let r = 0; r < 4; r++) { b.box(iw - 0.3, 0.03, 0.42, 0xb7bcc0, 0, 0.45 + r * 0.55, back + 0.3, STEEL); for (let x = -iw / 2 + 0.3; x < iw / 2 - 0.3; x += rand(0.15, 0.30)) b.box(rand(0.12, 0.22), rand(0.16, 0.36), 0.24, pick([0xd23a2e, 0x2f6fc0, 0xe8b32c, 0x3a8f55, 0xe77aa6, 0xf0ece0, 0x7b46a8, 0xe07a2a]), x, 0.60 + r * 0.55, back + 0.32, { rough: 0.5 }); }
    if (kind === 'goods') for (const k of [-1, 1]) { b.box(0.75, 0.55, 0.5, 0x8a5a2e, k * (iw / 2 - 0.55), 0.38, 0.15); for (let i = 0; i < 6; i++) b.ball(0.10, pick([0xe07a2a, 0xd23a2e, 0x7fae3a, 0xe8b32c]), k * (iw / 2 - 0.55) - 0.24 + (i % 3) * 0.24, 0.72, 0.04 + Math.floor(i / 3) * 0.22, { a: 8, b: 6 }); }
    if (kind === 'food' || kind === 'cafe') {
      const table = (x, z, c) => { b.cyl(0.30, 0.03, kind === 'cafe' ? 0x6b4a30 : 0xc9ced2, x, 0.62, z, { n: 14, rough: 0.35, metal: kind === 'cafe' ? 0 : 0.8 }).cyl(0.03, 0.60, 0x3a4048, x, 0.31, z, { n: 6, ...STEEL }); for (let i = 0; i < 3; i++) { const a = i * 2.1 + x; b.add(lathe([[0.15, 0], [0.11, 0.30], [0, 0.31]], 8, { axis: 'y' }), c, { p: [x + cos(a) * 0.55, 0.03, z + sin(a) * 0.55], rough: 0.4 }); } };
      for (let i = 0; i < Math.floor(iw / 1.6); i++) { const x = -iw / 2 + 0.8 + i * 1.6; table(x, -1.3, kind === 'cafe' ? 0x3b2a20 : 0xc9282b); table(x + 0.2, 1.35, kind === 'cafe' ? 0x7a5a3a : pick([0xc9282b, 0x2468b0])); }
      b.box(iw * 0.6, 1.05, 0.5, accent, iw * 0.12, 0.6, back + 0.6).box(iw * 0.62, 0.05, 0.6, 0xe9e4d8, iw * 0.12, 1.14, back + 0.6);
    }
  }

  // ---- Lưng nhà và sân thượng: góc nhìn từ trên luôn thấy phía này -------------
  const lamps = [];
  function backWall(b, r, { w, d, H, gh, fh, floors, wall, frame }) {
    const from = a => a[Math.floor(r() * a.length)], band = new T.Color(wall).multiplyScalar(0.78).getHex();
    b.at([0, 0, -d], [0, PI, 0], 1, () => {
      for (let f = 0; f < floors; f++) {
        const y = f ? gh + (f - 1) * fh : 0.1, side = r() < 0.5 ? -1 : 1, on = r() < 0.52, wet = r() < 0.4;
        if (f) b.box(w + 0.03, 0.12, 0.05, band, 0, y, 0.01, SHADE);
        pane(b, side * w * 0.20, y + 1.72, -0.06, 1.25, 1.30, frame, { n: 2, bars: true, lit: on, tone: on ? from(LIT) : from(ROOM) });
        b.box(1.62, 0.07, 0.46, 0xe4ded0, side * w * 0.20, y + 2.56, 0.20, { r: [0.08, 0, 0], ...SHADE });
        b.box(0.62, 0.50, 0.05, 0xe9e4d8, -side * w * 0.26, y + 2.18, 0.02, SHADE).box(0.50, 0.38, 0.03, wet ? 0xdfeef2 : 0x7d8f97, -side * w * 0.26, y + 2.18, 0.045, wet ? { rough: 0.5, glow: 1.2 } : { rough: 0.35 });
        for (let i = 0; i < 3; i++) b.box(0.50, 0.018, 0.03, 0xcfd5d6, -side * w * 0.26, y + 2.07 + i * 0.11, 0.065, { rough: 0.5 });
        if (r() < 0.5) acUnit(b, -side * w * 0.24, y + 1.05, 0);
      }
      const px = w / 2 - 0.26;
      b.cyl(0.055, H - 0.2, 0xc9cdcb, px, H / 2, 0.08, { n: 7, rough: 0.6 }).cyl(0.035, H - 0.2, 0xb8bdbb, px - 0.15, H / 2, 0.06, { n: 6, rough: 0.6 });
      for (let y = 1.2; y < H; y += 2.4) b.box(0.32, 0.05, 0.05, 0x9aa1a4, px - 0.07, y, 0.09, STEEL);
    });
  }
  const DECK = [0xb7b0a3, 0xa8674a, 0xa8674a, 0x8d9d8b, 0xbdb6a8], UMBRELLA = [0xd2372c, 0x2468b0, 0xe39a24, 0x2f8f63];
  const petal = i => props.geo('town_umb' + i, () => new T.ConeGeometry(1.15, 0.46, 1, 1, true, i * PI / 4, PI / 4).toNonIndexed());
  function terrace(b, r, W, { w, d, H, deck }) {
    const from = a => a[Math.floor(r() * a.length)], line = new T.Color(deck).multiplyScalar(0.72).getHex(), y = H + 0.027, hx = w * 0.16, hw = w * 0.52, back = -d * 0.55 - 1.45, edge = -d + 0.20;
    const strip = (sx, sz, x, z) => b.add(S.plane(1, 1), line, { p: [x, y, z], r: [-PI / 2, 0, 0], s: [sx, sz, 1], ...SHADE });
    for (let x = -w / 2 + 0.62; x < w / 2 - 0.3; x += 0.62) strip(0.022, d - 0.3, x, -d / 2);
    for (let z = -0.6; z > -d + 0.3; z -= 0.62) strip(w - 0.3, 0.022, 0, z);
    const bush = (x, h, z, q, kind) => { const p = V(x, H + h, z).applyMatrix4(W); flora.bush(p.x, p.y, p.z, [q, q * 0.9, q], kind, { F: flora.far, n: mobile ? 4 : 8, size: q * 1.4, seed: Math.floor(r() * 9999), core: null }); };
    const crate = (x, z, kind, turn = 0) => { b.box(0.56, 0.24, 0.36, 0xf1f0ea, x, H + 0.14, z, { r: [0, turn, 0], rough: 0.85 }).box(0.48, 0.02, 0.28, 0x3d2c1f, x, H + 0.262, z, { r: [0, turn, 0], ...SHADE }); bush(x, 0.38, z, 0.24, kind); };
    // Tum: cửa ra sân thượng, ô thoáng và bóng đèn tường
    b.at([hx, H, back], [0, PI, 0], 1, () => {
      const dx = hw * 0.20, on = r() < 0.6;
      b.box(1.02, 2.06, 0.08, 0xe9e4d8, dx, 1.03, 0.01, SHADE).box(0.86, 1.96, 0.06, from([0x5d7f8e, 0x6b4527, 0x3f6b57]), dx, 0.99, 0.045, { rough: 0.5 }).ball(0.028, 0xd5dade, dx - 0.33, 1.0, 0.10, { a: 8, b: 6, ...INOX });
      b.box(0.70, 0.62, 0.07, 0xe9e4d8, -hw * 0.24, 1.52, 0.01, SHADE).box(0.58, 0.50, 0.05, on ? from(LIT) : from(ROOM), -hw * 0.24, 1.52, 0.04, on ? { rough: 0.5, glow: 1.6 } : GLASS).box(0.03, 0.50, 0.05, 0xe9e4d8, -hw * 0.24, 1.52, 0.06, SHADE);
      b.rbox(0.13, 0.20, 0.10, 0.02, 0x3a4047, dx - 0.70, 1.92, 0.05, { rough: 0.5 }).ball(0.085, 0xfff0cc, dx - 0.70, 1.86, 0.15, { a: 12, b: 8, glow: 4, rough: 0.3 });
      const p = V(hx - (dx - 0.70), H + 1.95, back - 0.45).applyMatrix4(W); lamps.push({ x: p.x, y: p.y, z: p.z, power: 0.20 });
    });
    // Phía sau tum: bàn trà dưới dù, vườn thùng xốp hoặc máy nước nóng mặt trời
    const deep = back - edge, mz = edge + deep * 0.46, kind = r();
    if (deep > 1.9 && kind < 0.42) {
      const a = from(UMBRELLA), x = -w * 0.10;
      b.cyl(0.42, 0.035, 0xe9e4d8, x, H + 0.60, mz, { n: 18, rough: 0.4 }).cyl(0.028, 2.15, 0xcfd4d8, x, H + 1.08, mz, { n: 8, ...STEEL }).cyl(0.24, 0.07, 0x7f868b, x, H + 0.06, mz, { n: 14, rough: 0.8 });
      for (let i = 0; i < 8; i++) b.add(petal(i), i % 2 ? 0xf6f2e8 : a, { p: [x, H + 2.18, mz], rough: 0.8 }).add(petal(i), i % 2 ? 0xf6f2e8 : a, { p: [x, H + 2.18, mz], rough: 0.8, flip: true });
      for (const [cx, cz] of [[-0.82, 0.12], [0.80, -0.20], [0.10, 0.84]]) b.add(lathe([[0.17, 0], [0.14, 0.40], [0.15, 0.43], [0, 0.44]], 12, { axis: 'y' }), a, { p: [x + cx, H + 0.03, mz + cz], rough: 0.45 });
      b.cyl(0.05, 0.11, 0x8a4a2c, x + 0.10, H + 0.67, mz + 0.08, { n: 10, rough: 0.3 }).cyl(0.03, 0.05, 0xf4f1e8, x - 0.12, H + 0.64, mz + 0.10, { n: 8 }).cyl(0.03, 0.05, 0xf4f1e8, x - 0.02, H + 0.64, mz - 0.16, { n: 8 });
    } else if (kind < 0.74) {
      b.at([w * 0.12, H, mz], [0, PI, 0], 1, () => {
        for (let i = 0; i < 14; i++) b.rod([-0.78 + i * 0.12, 0.34, 0.62], [-0.78 + i * 0.12, 1.16, -0.36], 0.030, 0x14213a, { n: 6, rough: 0.12, metal: 0.55 });
        b.cyl(0.21, 1.95, 0xdfe4e8, 0, 1.33, -0.46, { r: [0, 0, PI / 2], n: 20, ...INOX }).box(1.80, 0.06, 0.10, 0xb7bdc2, 0, 0.32, 0.65, STEEL);
        for (const k of [-0.82, 0.82]) b.rod([k, 0, -0.46], [k, 1.16, -0.46], 0.022, 0x9aa1a7, { n: 5, ...STEEL }).rod([k, 0.02, 0.62], [k, 0.34, 0.62], 0.022, 0x9aa1a7, { n: 5, ...STEEL }).rod([k, 0.10, 0.60], [k, 0.62, -0.46], 0.016, 0x9aa1a7, { n: 5, ...STEEL });
      });
    } else { for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) crate(-w * 0.18 + i * 0.72, mz - 0.35 + j * 0.75, from([['broadLight'], ['hedge'], ['broadLight', 'hedge']])); }
    // Chậu và thùng xốp dọc lan can sau, giàn đèn dây ở vài nhà
    for (let x = -w / 2 + 0.55, i = 0; x < w / 2 - 0.4; x += 0.62 + r() * 0.5, i++) if (r() < 0.72) crate(x, edge + 0.30, from([['broadLight'], ['hedge'], ['pink', 'hedge'], ['white', 'hedge'], ['broadLight']]), (r() - 0.5) * 0.16);
    if (r() < 0.45) {
      const z0 = edge + 0.12, z1 = back - 0.10, x0 = -w / 2 + 0.16, x1 = w / 2 - 0.16, posts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      for (const [x, z] of posts) b.rod([x, H, z], [x, H + 2.25, z], 0.020, 0x5d656c, { n: 6, ...STEEL });
      for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) {
        const [ax, az] = posts[p], [cx, cz] = posts[q], n = Math.max(4, Math.round(Math.hypot(cx - ax, cz - az) / 0.52)), at = t => [ax + (cx - ax) * t, H + 2.22 - 0.30 * 4 * t * (1 - t), az + (cz - az) * t];
        for (let i = 0; i < n; i++) { b.rod(at(i / n), at((i + 1) / n), 0.005, 0x1d2024, { n: 3 }); if (i) { const c = at(i / n); b.ball(0.038, 0xffdf9e, c[0], c[1] - 0.05, c[2], { a: 7, b: 5, glow: 4, rough: 0.3 }); } }
      }
      const p = V(0, H + 1.9, (z0 + z1) / 2).applyMatrix4(W); lamps.push({ x: p.x, y: p.y, z: p.z, power: 0.16 });
    }
    // Sân trước tum: chảo thu sóng, hai cục nóng
    if (r() < 0.5) { const x = w * 0.30, z = -d * 0.55 + 2.1; b.rod([x, H, z], [x, H + 0.62, z], 0.028, 0x8d959b, { n: 6, ...STEEL }).add(props.geo('town_dish', () => lathe([[0, 0], [0.20, 0.028, 1], [0.36, 0.095, 1], [0.43, 0.145], [0.425, 0.155], [0.35, 0.110, 1], [0.19, 0.040, 1], [0, 0.012]], 22, { axis: 'z' })), 0xd8dcdd, { p: [x, H + 0.78, z], r: [-0.75, 0.5, 0], rough: 0.5 }).rod([x, H + 0.78, z], [x + 0.18, H + 1.10, z + 0.34], 0.010, 0x8d959b, { n: 4, ...STEEL }); }
    if (r() < 0.6) for (let i = 0; i < 1 + r() * 2; i++) b.at([hx - hw / 2 - 0.02, H + 0.36, -d * 0.55 + 0.55 - i * 1.05], [0, -PI / 2, 0], 1, () => acUnit(b, 0, 0, 0));
  }

  // ---- Nhà ống mặt phố -------------------------------------------------------
  const WALLS = [0xf3ecdc, 0xe9d9a8, 0xf1cf86, 0xbfdccb, 0xe9b9a2, 0xf6f4ee, 0xa9c8d6, 0xf0cfa0, 0xd9d6cd, 0xe6c25c, 0x9cc4a8, 0xf3e6cf];
  function townHouse(x, z, rot, { w, floors, d, wall, style, shop }) {
    const near = abs(x) < 74, r = mulberry(4000 + Math.round((x + 200) * 10)), deck = near ? DECK[Math.floor(r() * DECK.length)] : 0xb4aea2;
    const W = world(x, z, rot), b = cell(x, z), gh = 3.55, fh = 3.25, H = gh + (floors - 1) * fh, id = clear.register({ x, z, rot, w, z0: -d, z1: 1.35, h: H + 1.5, top: H + 3.9 }), frame = style === 'modern' ? 0x2b3036 : style === 'classic' ? 0xf4f0e6 : 0x35604f;
    // Nền móng còn lại khi nhà hạ xuống
    b.at([x, 0, z], [0, rot, 0], 1, () => {
      b.box(w - 0.06, 0.05, d, 0xc4bcae, 0, 0.055, -d / 2, SHADE);
      for (const k of [-1, 1]) b.box(0.14, 0.22, d - 0.06, 0xa89f90, k * (w / 2 - 0.10), 0.11, -d / 2, SHADE);
      for (const q of [0.10, d * 0.45, d - 0.10]) b.box(w - 0.30, 0.22, 0.14, 0xa89f90, 0, 0.11, -q, SHADE);
    });
    own(b, id);
    body(W, w, H - gh + 0.02, d, 0, gh + (H - gh) / 2, -d / 2, wall); body(W, w, gh, d - 3, 0, gh / 2, -d / 2 - 1.5, wall);
    for (const k of [-1, 1]) body(W, 0.20, gh, 3, k * (w / 2 - 0.10), gh / 2, -1.5, wall);
    b.at([x, 0, z], [0, rot, 0], 1, () => {
      const accent = pick([0x9c5a34, 0x3f7f77, 0x7a8790, 0xb98a4a, 0x8a4038]);
      shopfront(b, W, w, gh - 0.35, shop?.[3] ?? 'shutter', accent);
      b.box(w, 0.36, 0.30, style === 'modern' ? 0x3a4047 : 0xe9e4d8, 0, gh - 0.16, 0.05, SHADE);
      for (let f = 1; f < floors; f++) {
        const y = gh + (f - 1) * fh, set = f === floors - 1 && rnd() < 0.35, bz = 0.95;
        if (!set) {
          b.box(w, 0.17, bz + 0.1, style === 'old' ? 0xcfc8b8 : 0xf0ece2, 0, y + 0.02, bz / 2, SHADE);
          railing(b, y + 0.10, w - 0.10, bz - 0.08, style === 'modern' ? pick(['glass', 'iron']) : style === 'classic' ? pick(['baluster', 'iron']) : pick(['iron', 'solid']), style === 'old' ? wall : 0x2b3036);
          for (const k of [-1, 1]) b.box(0.05, 0.86, bz - 0.1, style === 'classic' ? 0xf4f0e6 : 0x596168, k * (w / 2 - 0.06), y + 0.52, bz / 2 - 0.05, SHADE);
        }
        const dw = Math.min(1.7, w * 0.36), dx = (rnd() < 0.5 ? -1 : 1) * w * 0.20, ww = Math.max(0.9, w - dw - 1.7);
        pane(b, dx, y + 1.30, 0, dw, 2.30, frame, { n: 2, sill: null, trim: style === 'classic' ? 0xf4f0e6 : null });
        pane(b, -Math.sign(dx) * (w / 2 - ww / 2 - 0.45), y + 1.62, 0, ww, 1.45, frame, { n: ww > 1.5 ? 3 : 2, bars: style === 'old', trim: style === 'classic' ? 0xf4f0e6 : null });
        if (style === 'modern' && rnd() < 0.7) { const lx = Math.sign(dx) * (w / 2 - 0.28); for (let i = 0; i < 4; i++) b.box(0.05, fh - 0.35, 0.12, 0x9a6431, lx - i * 0.12 * Math.sign(dx), y + fh / 2, 0.90, { rough: 0.5 }); }
        if (style === 'classic') b.box(w + 0.10, 0.14, 0.22, 0xf4f0e6, 0, y + fh - 0.10, 0.08, SHADE).box(w + 0.02, 0.06, 0.14, 0xf4f0e6, 0, y + fh - 0.22, 0.06, SHADE);
        if (rnd() < 0.62) acUnit(b, -Math.sign(dx) * rand(0.1, w * 0.25), y + (set ? 2.7 : 0.48), 0);
        if (!set && !mobile) for (let i = 0; i < 2 + rnd() * 3; i++) { const px = rand(-w / 2 + 0.3, w / 2 - 0.3); b.add(lathe([[0.09, 0], [0.14, 0.24], [0.15, 0.25], [0, 0.25]], 9, { axis: 'y' }), pick([0xa4552f, 0xe9e4d6, 0x2d5f6b]), { p: [px, y + 0.10, bz - 0.28] }); plant(W, px, y + 0.52, bz - 0.28, 0.20, pick([['hedge'], ['broadLight'], ['pink', 'hedge'], ['white', 'hedge']])); }
      }
      if (style === 'old' || rnd() < 0.32) awning(b, gh - 0.42, w - 0.12, 0.08, pick([0xc23a2c, 0x2468b0, 0x2f7d57, 0xe07a2a]), 0xf4efe2);
      // Mái: sân thượng + tum + bể nước, hoặc mái tôn/ngói dốc
      if (style === 'old' && floors < 3) { gable(W, w + 0.5, 1.35, d + 0.7, H, -d / 2, pick([0xa5452f, 0x8d3b2a, 0x5f7c8a])); }
      else {
        const p = style === 'classic' ? 0xf4f0e6 : wall;
        b.box(w, 0.75, 0.14, p, 0, H + 0.36, -0.07, SHADE).box(w + 0.12, 0.09, 0.28, 0xf0ece2, 0, H + 0.76, -0.05, SHADE); for (const k of [-1, 1]) b.box(0.14, 0.75, d, p, k * (w / 2 - 0.07), H + 0.36, -d / 2, SHADE); b.box(w, 0.75, 0.14, p, 0, H + 0.36, -d + 0.07, SHADE).box(w - 0.2, 0.03, d - 0.2, deck, 0, H + 0.01, -d / 2, SHADE);
        if (near) terrace(b, r, W, { w, d, H, deck });
        if (style === 'classic') { b.add(forge.prism([[-0.9, 0], [0.9, 0], [0.9, 0.12], [0, 0.62], [-0.9, 0.12]], 0.16, 0.01, { seg: 1 }), 0xf4f0e6, { p: [0, H + 0.80, -0.05], ...SHADE }); for (const k of [-1, 1]) b.add(S.ball(0.14, 10, 8), 0xf4f0e6, { p: [k * (w / 2 - 0.16), H + 0.95, -0.07], ...SHADE }); }
        body(W, w * 0.52, 2.35, 2.9, w * 0.16, H + 1.17, -d * 0.55, wall); b.box(w * 0.52 + 0.5, 0.08, 3.4, pick([0x3b7f9c, 0x9c3f30, 0x7b858b]), w * 0.16, H + 2.40, -d * 0.55, { r: [0.07, 0, 0], ...STEEL });
        tank(b, -w * 0.20, H + 0.02, -d * 0.45, rnd() < 0.4);
        if (rnd() < 0.5) { b.rod([-w * 0.32, H, -1.4], [-w * 0.32, H + 2.6, -1.4], 0.018, 0x9aa1a7, { n: 5, ...STEEL }); for (let i = 0; i < 6; i++) b.box(0.9 - i * 0.10, 0.012, 0.012, 0x9aa1a7, -w * 0.32, H + 2.5, -1.7 + i * 0.12, STEEL); b.box(0.012, 0.012, 0.8, 0x9aa1a7, -w * 0.32, H + 2.5, -1.4, STEEL); }
        if (rnd() < 0.4 && !mobile) { const lx = [-w * 0.38, w * 0.10]; b.rod([lx[0], H + 1.7, -1.9], [lx[1], H + 1.7, -1.9], 0.006, 0x33383d, { n: 3 }); for (const q of lx) b.rod([q, H, -1.9], [q, H + 1.75, -1.9], 0.015, 0x8d9296, { n: 4, ...STEEL }); for (let i = 0; i < 4; i++) b.box(0.34, rand(0.45, 0.70), 0.012, pick([0xf4f1e8, 0x2f6fc0, 0xd23a2e, 0xe8c9d4, 0x3a4048]), lx[0] + 0.28 + i * 0.44, H + 1.40, -1.9, { r: [0.05, 0, 0] }); }
      }
      if (near) backWall(b, r, { w, d, H, gh, fh, floors, wall, frame });
      // Ống thoát nước, công tơ điện
      b.cyl(0.045, H - 0.3, 0xcfd3d2, w / 2 - 0.12, H / 2, 0.06, { n: 7, rough: 0.6 }).box(0.30, 0.42, 0.14, 0xb9c0c2, -w / 2 + 0.24, 2.65, 0.10, STEEL);
    });
    if (shop) {
      const nx = sin(rot), nz = cos(rot), sw = Math.round((w - 0.5) * 2) / 2;
      const out = floors > 1 ? 1.07 : 0.24, top = floors > 1 ? gh + 0.36 : gh + 0.02;
      signage.sign(shop[0], sw, 0.70, x + nx * out, top, z + nz * out, G, shop[1], shop[2], rot, { density: 128 });
      if (floors > 2 && rnd() < 0.55) {
        const lx = (rnd() < 0.5 ? -1 : 1) * (w / 2 - 0.10), px = x + cos(rot) * lx + nx * 1.35, pz = z - sin(rot) * lx + nz * 1.35;
        signage.sign(shop[0].split(' ').slice(0, 2).join(' '), 0.95, 0.42, px, gh + 1.55, pz, G, shop[1], shop[2], rot + PI / 2, { both: true, density: 150 });
      }
    }
    own(b, 0);
    return id;
  }

  // Dãy nhà liền kề đối diện cổng
  let cursor = -108, shopI = 0; const order = SHOPS.map((s, i) => [s, (i * 7) % SHOPS.length]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
  const fronts = [];
  while (cursor < 106) {
    const alley = Math.abs(cursor + 40) < 2.6 || Math.abs(cursor - 38) < 2.6;
    if (alley) { cursor += 4.4; continue; }
    const w = rand(4.2, 6.2), near = Math.abs(cursor + w / 2) < 74, floors = pick([1, 2, 3, 3, 3, 4, 4, 2]), style = floors === 1 ? 'old' : pick(['modern', 'classic', 'old', 'modern']);
    const shop = near || rnd() < 0.5 ? order[shopI++ % order.length] : null, x = cursor + w / 2, z = 57.1 + (rnd() < 0.3 ? 0.5 : 0);
    const id = townHouse(x, z, PI, { w: w - 0.03, floors, d: rand(10, 14), wall: pick(WALLS), style, shop });
    fronts.push([x, z, w, shop?.[3], id]);
    cursor += w;
  }

  const instances = (list, geo, material, cast) => { const im = new T.InstancedMesh(geo, material, list.length), c = new T.Color(); im.geometry.setAttribute('aHouse', new T.InstancedBufferAttribute(new Float32Array(list.map(l => l[2])), 1)); list.forEach(([m, hex], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c.setHex(hex)); }); im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); G.add(im); return im; };
  instances(bodies, new T.BoxGeometry(1, 1, 1), mats.townWall, false);
  // Lăng trụ mái dốc hai đầu hồi, nóc chạy dọc trục Z
  const prismGeo = (() => { const P = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0, 1, 0.5], [-0.5, 0, -0.5], [0.5, 0, -0.5], [0, 1, -0.5]], F = [[0, 1, 2], [4, 3, 5], [1, 4, 5], [1, 5, 2], [3, 0, 2], [3, 2, 5], [3, 4, 1], [3, 1, 0]]; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(F.flat().flatMap(i => P[i]), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(F.length * 6).fill(0), 2)); g.computeVertexNormals(); return g; })();
  instances(gables, prismGeo, mats.townRoof, false);

  // ---- Cột điện, dây cáp, đèn đường -------------------------------------------
  const poles = [-104, -78, -52, -26, 0.8, 26, 52, 78, 104], PZ = 54.35, wires = kit.Batch('town_wires');
  const hang = (a, c, sag, r, hex = 0x17191c) => { const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t]); } wires.tube(pts, r, hex, { seg: 10, n: 4, rough: 0.7 }); };
  poles.forEach((x, i) => {
    const b = cell(x, PZ), conc = { rough: 0.9 };
    b.add(S.cyl(0.19, 9.2, 12, 0.115), 0xb4b1a8, { p: [x, 4.6, PZ], ...conc }).box(1.9, 0.10, 0.10, 0x6d757c, x, 8.55, PZ, STEEL).box(1.4, 0.08, 0.08, 0x6d757c, x, 7.75, PZ, STEEL);
    for (const k of [-0.85, -0.3, 0.3, 0.85]) b.add(lathe([[0.02, 0], [0.045, 0.02, 1], [0.030, 0.05, 1], [0.050, 0.075, 1], [0.030, 0.105, 1], [0.022, 0.14]], 9, { axis: 'y', hard: false }), 0x7a4a34, { p: [x + k, 8.60, PZ], rough: 0.25 });
    b.box(0.42, 0.55, 0.26, 0xa9b0b2, x, 2.7, PZ - 0.24, STEEL).box(0.30, 0.20, 0.02, 0xf2c12e, x, 2.76, PZ - 0.375).add(forge.prism([[0, 0.09], [0.08, -0.06], [-0.08, -0.06]], 0.006, 0.001, { seg: 1 }), 0xc6261c, { p: [x, 2.76, PZ - 0.389], r: [0, PI, 0] });
    b.tube([[x, 8.0, PZ], [x, 8.9, PZ - 0.6], [x, 9.15, PZ - 1.9]], 0.032, 0x8d959b, { seg: 9, n: 6, ...STEEL }).rbox(0.24, 0.09, 0.62, 0.03, 0x3a4047, x, 9.13, PZ - 2.15, STEEL).box(0.17, 0.02, 0.46, 0xfff1cf, x, 9.08, PZ - 2.15, { glow: 4, rough: 0.2 });
    if (i % 3 === 1) { b.box(1.25, 1.05, 0.85, 0x7f8a8c, x, 6.2, PZ - 0.62, STEEL); for (let k = 0; k < 9; k++) b.box(0.03, 0.85, 0.12, 0x717b7d, x - 0.52 + k * 0.13, 6.2, PZ - 1.09, STEEL); for (const k of [-0.35, 0, 0.35]) b.add(lathe([[0.03, 0], [0.07, 0.03, 1], [0.04, 0.08, 1], [0.07, 0.12, 1], [0.04, 0.17, 1], [0.02, 0.24]], 9, { axis: 'y', hard: false }), 0x7a4a34, { p: [x + k, 6.72, PZ - 0.62], rough: 0.25 }); }
    for (let k = 0; k < 5; k++) b.add(S.torus(0.16 + k * 0.012, 0.012, 16, 4), 0x191b1e, { p: [x, 6.95 - k * 0.09, PZ + 0.20], r: [0.2, 0, 0.2 * k], rough: 0.7 });
    const nx = poles[i + 1]; if (nx === undefined) return;
    for (const k of [-0.85, -0.3, 0.3, 0.85]) hang([x + k, 8.74, PZ], [nx + k, 8.74, PZ], 0.55, 0.011);
    for (let k = 0; k < 6; k++) hang([x, 7.72 - k * 0.11, PZ + (k % 2) * 0.09], [nx, 7.72 - k * 0.11, PZ + (k % 2) * 0.09], 0.62 + (k % 3) * 0.16, 0.017 + (k % 3) * 0.007);
  });
  await rest();
  for (const [x, z, w, , id] of fronts) { wires.tag = id; const q = poles.reduce((a, c) => Math.abs(c - x) < Math.abs(a - x) ? c : a, 0); hang([q, 7.25, PZ + 0.05], [x + w * 0.35, 3.05, z - 0.12], 0.35, 0.008); }
  wires.build(G, { cast: false, raycast: false });

  // ---- Đồ hè phố ---------------------------------------------------------------
  const PAINTS = [0xe9e6df, 0xc02c2c, 0x2b2f36, 0x3a6ea5, 0xd9b9a0, 0x4f8f7d, 0x1f2329, 0x8d949b], parked = [];
  await rest();
  for (const [x, z, w, kind] of fronts) { if (!kind || rnd() < 0.30 || kind === 'cafe' || kind === 'food') continue; const n = 1 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) parked.push({ type: rnd() < 0.6 ? 'scooter' : 'motorbike', x: x - w * 0.30 + i * 0.75, z: z - 1.45 + rand(-0.1, 0.1), y: 0.14, rotY: PI + rand(-0.2, 0.2), lean: 0.12, hex: pick(PAINTS) }); }
  vehicles.bikes(G, parked, { signs: signage, cell: 40 });
  vehicles.cars(G, [[-61, 'sedan', 0x1f3a2c], [-34, 'hatch', 0xd8a21f], [-28.6, 'sedan', 0x7d1f24], [-12.5, 'suv', 0xd9dcde], [14, 'sedan', 0x23406e], [31, 'suv', 0x7f8a92], [36.2, 'hatch', 0xe9ebea], [58, 'sedan', 0xc9ccd0]].map(([x, type, hex]) => ({ type, hex, x, y: 0.02, z: 52.35, rotY: -PI / 2 })), { signs: signage, cast: !mobile });
  // Cây hè phố trồng trong ô đất viền gạch
  for (let i = 0, x = -98; x < 100; x += 13, i++) {
    await rest();
    if (poles.some(p => Math.abs(p - x) < 2.2) || Math.abs(x) < 6) continue;
    const b = cell(x, PZ); b.box(1.15, 0.05, 1.15, 0x4a3a2c, x, 0.135, 54.9, SHADE); for (const k of [-1, 1]) b.box(1.30, 0.10, 0.10, 0xa9a397, x, 0.15, 54.9 + k * 0.62, SHADE).box(0.10, 0.10, 1.30, 0xa9a397, x + k * 0.62, 0.15, 54.9, SHADE);
    flora.broad(x, 54.9, rand(0.72, 0.92), 700 + i, { F: flora.far, G: flora.FAR, lod: 0.6, light: i % 2 === 0, y: 0.12 });
  }
  // Xe đẩy bán hàng rong (người bán đứng sau xe nằm ở school-staff.js)
  //   mặt quầy cao 0,955 m; tủ kính thấp hơn cằm người bán để khách nhìn thấy mặt nhau
  const cart = cell(-9, 55), CART = [-8.6, 0.14, 55.0], RED = 0xc4262a, CREAM = 0xf6ecd4;
  const onCart = (x, y, z) => [CART[0] - x, CART[1] + y, CART[2] - z];
  cart.at(CART, [0, PI, 0], 1, () => {
    // Thùng xe, nẹp chân, cánh tủ phía người bán
    cart.rbox(1.50, 0.50, 0.68, 0.018, RED, 0, 0.665, 0, { rough: 0.32 }).box(1.52, 0.035, 0.70, 0x2a2d31, 0, 0.425, 0, STEEL).box(1.515, 0.022, 0.695, CREAM, 0, 0.485, 0, { rough: 0.4 }).box(1.515, 0.022, 0.695, CREAM, 0, 0.875, 0, { rough: 0.4 });
    cart.rbox(1.62, 0.034, 0.82, 0.012, 0xd9dee2, 0, 0.938, 0, INOX);
    for (const x of [-0.36, 0.36]) cart.rbox(0.66, 0.34, 0.014, 0.006, 0xd8373a, x, 0.68, -0.343, { rough: 0.32 }).rbox(0.12, 0.018, 0.022, 0.006, 0xd9dee2, x, 0.79, -0.356, INOX);
    for (const k of [-1, 1]) for (let i = 0; i < 4; i++) cart.box(0.012, 0.010, 0.34, 0x8e1b1f, k * 0.752, 0.60 + i * 0.045, 0, { rough: 0.5 });
    // Tủ kính: khung inox, khay bánh mì, nóc bày thêm vài ổ
    const cx = 0.20, w = 1.02, h = 0.255, y0 = 0.955, zc = 0.185, d = 0.36;
    for (const x of [-1, 1]) for (const z of [-1, 1]) cart.box(0.018, h, 0.018, 0xd9dee2, cx + x * w / 2, y0 + h / 2, zc + z * d / 2, INOX);
    for (const y of [y0 + 0.010, y0 + h]) for (const z of [-1, 1]) cart.box(w + 0.018, 0.018, 0.018, 0xd9dee2, cx, y, zc + z * d / 2, INOX);
    for (const y of [y0 + 0.010, y0 + h]) for (const x of [-1, 1]) cart.box(0.018, 0.018, d, 0xd9dee2, cx + x * w / 2, y, zc, INOX);
    cart.box(w - 0.02, 0.008, d - 0.02, 0xeef1f2, cx, y0 + 0.014, zc, { rough: 0.3, metal: 0.4 }).box(w - 0.10, 0.012, 0.020, 0xfff0c9, cx, y0 + h - 0.014, zc - 0.12, { glow: 3.2, rough: 0.4 });
    for (let i = 0; i < 7; i++) props.banhMi(cart, cx - 0.42 + i * 0.14, y0 + 0.020, zc + 0.01 + (i % 2) * 0.02, 0.10 - (i % 3) * 0.08, 0.98);
    for (let i = 0; i < 3; i++) props.banhMi(cart, cx + 0.17 + i * 0.13, y0 + h + 0.010, zc, PI / 2 + 0.12 - i * 0.1, 0.92);
    // Bếp than nướng, hũ đồ chua, chai tương, cốc trà đá
    cart.rbox(0.30, 0.10, 0.26, 0.012, 0x3a3f45, -0.56, 1.005, -0.10, { rough: 0.6, metal: 0.4 }).box(0.26, 0.012, 0.22, 0xd4501c, -0.56, 1.050, -0.10, { rough: 0.9, glow: 2.2 }); for (let i = 0; i < 8; i++) cart.box(0.006, 0.006, 0.25, 0xb9bfc4, -0.676 + i * 0.033, 1.062, -0.10, STEEL); props.banhMi(cart, -0.56, 1.066, -0.10, 0.5, 0.95);
    [0xc9321f, 0x3a1d12, 0xe8b32c].forEach((hex, i) => cart.cyl(0.026, 0.140, hex, -0.70 + i * 0.072, 1.025, 0.235, { n: 12, rough: 0.2 }).add(S.cone(0.015, 0.045, 8), i === 2 ? 0xf5f0e2 : 0xc9321f, { p: [-0.70 + i * 0.072, 1.117, 0.235] }));
    for (let i = 0; i < 2; i++) cart.cyl(0.048, 0.110, i ? 0xe9b44a : 0xd98a5a, -0.435, 1.010, 0.245 - i * 0.115, { n: 14, rough: 0.12 }).cyl(0.050, 0.018, 0xb23a2c, -0.435, 1.074, 0.245 - i * 0.115, { n: 14, rough: 0.4 });
    for (let i = 0; i < 4; i++) props.traDao(cart, 0.46 + (i % 2) * 0.115, 0.955, -0.12 - (i >> 1) * 0.12);
    // Cột, mái bạt sọc có diềm bán nguyệt, bóng đèn dây
    for (const x of [-0.73, 0.73]) for (const z of [-0.33, 0.33]) cart.rod([x, 0.95, z], [x, 2.30 - z * 0.12, z], 0.013, 0xd9dee2, { n: 8, ...INOX });
    for (const z of [-0.33, 0.33]) cart.rod([-0.80, 2.27 - z * 0.12, z], [0.80, 2.27 - z * 0.12, z], 0.010, 0xd9dee2, { n: 6, ...INOX });
    for (let i = 0; i < 8; i++) {
      const x = -0.735 + i * 0.21, col = i % 2 ? CREAM : RED, o = { rough: 0.85 };
      cart.box(0.21, 0.014, 1.06, col, x, 2.322, 0.02, { r: [0.12, 0, 0], ...o });
      cart.box(0.21, 0.075, 0.010, col, x, 2.226, 0.545, o).add(S.cyl(0.105, 0.010, 18), col, { p: [x, 2.190, 0.545], r: [PI / 2, 0, 0], s: [1, 1, 0.62], ...o });
      cart.box(0.21, 0.060, 0.010, col, x, 2.356, -0.505, o);
    }
    cart.tube([[-0.73, 2.22, 0.30], [-0.20, 2.13, 0.10], [0.20, 2.13, 0.05], [0.73, 2.22, -0.10]], 0.004, 0x23262b, { seg: 14, n: 4 });
    for (const [x, y, z] of [[-0.20, 2.13, 0.10], [0.26, 2.135, 0.045]]) cart.cyl(0.014, 0.040, 0x23262b, x, y - 0.020, z, { n: 8 }).add(S.ball(0.034, 10, 8), 0xffe2a4, { p: [x, y - 0.066, z], glow: 4, rough: 0.2 });
    // Tay đẩy ở đầu xe, chân chống, bánh xe nan hoa
    cart.tube([[0.74, 0.80, -0.27], [0.90, 0.86, -0.27], [0.95, 0.875, -0.22], [0.95, 0.875, 0.22], [0.90, 0.86, 0.27], [0.74, 0.80, 0.27]], 0.014, 0xd9dee2, { seg: 22, n: 8, ...INOX }).rod([0.95, 0.875, -0.17], [0.95, 0.875, 0.17], 0.019, 0x23262b, { n: 10, rough: 0.8 });
    for (const z of [-0.27, 0.27]) cart.rod([0.66, 0.42, z], [0.69, 0.01, z], 0.014, 0x3a3f45, { n: 6, ...STEEL });
    for (const x of [-0.46]) for (const k of [-1, 1]) {
      const z = k * 0.385;
      cart.add(S.torus(0.262, 0.022, 32, 8), 0x17181b, { p: [x, 0.284, z], rough: 0.92 }).add(S.torus(0.232, 0.010, 28, 5), 0xc9ced3, { p: [x, 0.284, z], ...INOX }).cyl(0.030, 0.075, 0xaab1b8, x, 0.284, z, { r: [PI / 2, 0, 0], n: 12, ...INOX });
      for (let i = 0; i < 8; i++) cart.box(0.0045, 0.46, 0.0045, 0xc4cad0, x, 0.284, z + (i % 2 ? 0.010 : -0.010), { r: [0, 0, i * PI / 8], ...INOX });
    }
    cart.rod([-0.46, 0.284, -0.36], [-0.46, 0.284, 0.36], 0.014, 0x3a3f45, { n: 6, ...STEEL }).box(0.05, 0.16, 0.64, 0x3a3f45, -0.46, 0.355, 0, STEEL);
    // Bảng giá treo ở cột
    cart.rbox(0.30, 0.38, 0.012, 0.004, 0x6b4320, -0.615, 1.665, 0.352, { rough: 0.6 }).rod([-0.70, 1.855, 0.350], [-0.615, 1.93, 0.340], 0.003, 0x23262b, { n: 3 }).rod([-0.53, 1.855, 0.350], [-0.615, 1.93, 0.340], 0.003, 0x23262b, { n: 3 });
  });
  lamps.push({ x: CART[0], y: 2.20, z: CART[2] - 0.06, power: 0.085 });
  // Tủ kính nhận vật liệu kính thật như cửa sổ nhà phố
  await rest();
  for (const [w, h, x, y, z, r] of [[1.02, 0.255, 0.20, 1.0825, 0.365, PI], [0.36, 0.255, -0.31, 1.0825, 0.185, PI / 2], [0.36, 0.255, 0.71, 1.0825, 0.185, -PI / 2]]) M.add(G, mats.glass, new T.PlaneGeometry(w, h), onCart(x, y, z), [0, r, 0]);
  signage.panel('xeBanhMi', 1.40, 0.325, (k, W, H) => {
    k.fillStyle = '#c4262a'; k.fillRect(0, 0, W, H); k.strokeStyle = '#f7dc8b'; k.lineWidth = H * 0.026; k.strokeRect(H * 0.06, H * 0.06, W - H * 0.12, H * 0.88);
    kit.fitText(k, 'BÁNH MÌ CÔ BA', W / 2, H * 0.40, W * 0.86, H * 0.46, { weight: 900, fill: '#ffe489' }); kit.fitText(k, 'NÓNG GIÒN · XÔI RUỐC · TRÀ ĐÁ', W / 2, H * 0.775, W * 0.80, H * 0.185, { weight: 800, fill: '#fff7e2' });
  }, G, onCart(0, 0.68, 0.3425), [0, PI, 0], 520);
  signage.panel('giaXeBanhMi', 0.27, 0.35, (k, W, H) => {
    k.fillStyle = '#20352c'; k.fillRect(0, 0, W, H); kit.fitText(k, 'BẢNG GIÁ', W / 2, H * 0.12, W * 0.8, H * 0.12, { weight: 900, fill: '#ffd97a' });
    [['Bánh mì trứng', '15k'], ['Bánh mì pate', '12k'], ['Xôi ruốc', '10k'], ['Trà đào', '8k'], ['Trà đá', '3k']].forEach(([n, p], j) => { const y = H * (0.29 + j * 0.15); kit.fitText(k, n, W * 0.07, y, W * 0.62, H * 0.088, { weight: 700, fill: '#eef3ea', align: 'left' }); kit.fitText(k, p, W * 0.93, y, W * 0.22, H * 0.088, { weight: 800, fill: '#ffb27a', align: 'right' }); });
  }, G, onCart(-0.615, 1.665, 0.3595), [0, PI, 0], 640);

  M.flush();
  await rest();
  for (const b of cells.values()) { await rest(); b.build(G, { cast: false }); }
  return { group: G, lamps, parts, walls: mats.townWall, roofs: mats.townRoof };
}
