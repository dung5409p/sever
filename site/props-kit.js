// =============================================================================
// PROPS KIT - đồ vật đời thường quanh trường, vẽ thẳng vào Batch của world-kit
//   xe đạp mini (ô tô, xe máy nằm ở vehicles.js; bảo vệ, người bán hàng nằm ở school-staff.js)
//   đồ ăn trên quầy · cột đèn, ô che, thùng rác, cọc biển báo
//   Quy ước: gốc ở mặt đất, +Z là phía trước, +Y hướng lên.
// =============================================================================
import { mulberry } from '/item-forge-core.js';

export function createProps(T, kit) {
  const { forge, S } = kit, { lathe, loft } = forge;
  const { PI, sin, cos, min, max } = Math;
  const CHROME = { rough: 0.20, metal: 0.95 }, STEEL = { rough: 0.38, metal: 0.80 }, BLACK = { rough: 0.55 }, RUBBER = { rough: 0.92 };
  const once = new Map();
  const geo = (key, make) => { if (!once.has(key)) { const g = make(); once.set(key, g.index ? g.toNonIndexed() : g); } return once.get(key); };
  const AX = [0, PI / 2, 0]; // đưa trục Z của torus về trục X

  // ---------------------------------------------------------------------------
  // XE ĐẠP. body = phần sơn (để trắng rồi nhuộm theo instance), mech = phần kim loại, lốp, yên
  // ---------------------------------------------------------------------------
  function spoked(b, y, z, R, tyre, seg = 18) {
    b.add(S.torus(R - tyre, tyre, seg, 5), 0x17181b, { p: [0, y, z], r: AX, ...RUBBER });
    b.add(S.torus(R - tyre * 2.1, tyre * 0.42, seg, 3), 0xd4d9de, { p: [0, y, z], r: AX, ...CHROME });
    b.add(S.cyl(0.020, 0.09, 8), 0xaab1b8, { p: [0, y, z], r: [0, 0, PI / 2], ...CHROME });
    for (let i = 0; i < 6; i++) b.box(0.0035, (R - tyre * 2) * 2, 0.0035, 0xc4cad0, 0, y, z, { r: [i * PI / 6, 0, 0], ...CHROME });
  }

  function bicycle(body, mech) {
    const W = 0xffffff, G = { rough: 0.30, metal: 0.15 }, y = 0.31;
    body.tube([[0, 0.64, 0.355], [0, 0.43, 0.18], [0, 0.29, -0.05]], 0.018, W, { seg: 6, n: 6, ...G }).tube([[0, 0.76, 0.33], [0, 0.55, 0.13], [0, 0.47, -0.12]], 0.014, W, { seg: 6, n: 5, ...G });
    body.rod([0, 0.27, -0.045], [0, 0.69, -0.205], 0.017, W, G).rod([0, 0.57, 0.378], [0, 0.86, 0.300], 0.019, W, G);
    for (const k of [-1, 1]) body.rod([k * 0.035, 0.285, -0.06], [k * 0.055, y, -0.50], 0.009, W, G).rod([k * 0.025, 0.62, -0.18], [k * 0.055, y, -0.50], 0.008, W, G).rod([k * 0.045, 0.59, 0.372], [k * 0.050, y, 0.52], 0.011, W, G);
    for (const [z, a] of [[-0.50, 0.15], [0.52, 0.55]]) body.add(S.torus(0.338, 0.020, 12, 4, 2.5), W, { p: [0, y, z], r: [0, PI / 2, 0], m: new T.Matrix4().makeTranslation(0, y, z).multiply(new T.Matrix4().makeRotationX(-a)).multiply(new T.Matrix4().makeRotationY(-PI / 2)).multiply(new T.Matrix4().makeScale(1, 1, 1.5)), ...G });
    body.rbox(0.014, 0.075, 0.44, 0.006, W, 0.062, 0.305, -0.27, G);

    spoked(mech, y, -0.50, 0.32, 0.018); spoked(mech, y, 0.52, 0.32, 0.018);
    mech.tube([[-0.27, 0.965, 0.13], [-0.215, 0.985, 0.225], [-0.05, 0.93, 0.292], [0.05, 0.93, 0.292], [0.215, 0.985, 0.225], [0.27, 0.965, 0.13]], 0.011, 0xd4d9de, { seg: 12, n: 6, ...CHROME }).rod([0, 0.84, 0.305], [0, 0.94, 0.290], 0.014, 0xd4d9de, CHROME);
    for (const k of [-1, 1]) {
      mech.rod([k * 0.262, 0.968, 0.145], [k * 0.285, 0.960, 0.035], 0.016, 0x24262a, BLACK).rod([k * 0.05, 0.31, -0.02 + k * 0.10], [k * 0.13, 0.31, -0.02 + k * 0.10], 0.010, 0x23262b, BLACK);
      mech.rod([0, 0.28, -0.05], [k * 0.055, 0.31, -0.02 + k * 0.10], 0.009, 0xc4cad0, CHROME).rod([k * 0.055, y, -0.50], [k * 0.07, 0.62, -0.66], 0.006, 0x9ea5ad, STEEL);
    }
    mech.rod([0, 0.66, -0.195], [0, 0.78, -0.24], 0.012, 0xd4d9de, CHROME).add(S.ball(1, 9, 6), 0x2c2320, { p: [0, 0.805, -0.27], s: [0.095, 0.040, 0.140], rough: 0.6 }).add(S.ball(1, 7, 5), 0x2c2320, { p: [0, 0.810, -0.155], s: [0.036, 0.028, 0.085], rough: 0.6 });
    for (const x of [-0.055, 0, 0.055]) mech.box(0.010, 0.010, 0.34, 0x9ea5ad, x, 0.625, -0.53, STEEL);
    // Giỏ xe
    mech.at([0, 0.80, 0.50], [0.10, 0, 0], 1, () => {
      const c = 0xc9ced3, o = { ...STEEL };
      for (const [h, w, d] of [[-0.105, 0.23, 0.17], [0.0, 0.27, 0.205], [0.105, 0.31, 0.24]]) mech.box(w, 0.008, 0.008, c, 0, h, d / 2, o).box(w, 0.008, 0.008, c, 0, h, -d / 2, o).box(0.008, 0.008, d, c, w / 2, h, 0, o).box(0.008, 0.008, d, c, -w / 2, h, 0, o);
      for (let i = 0; i < 6; i++) for (const k of [-1, 1]) mech.box(0.005, 0.215, 0.005, c, (i / 5 - 0.5) * 0.27, 0, k * 0.103, { r: [k * 0.16, 0, 0], ...o });
      for (let i = 0; i < 3; i++) for (const k of [-1, 1]) mech.box(0.005, 0.215, 0.005, c, k * 0.135, 0, (i / 2 - 0.5) * 0.15, { r: [0, 0, -k * 0.18], ...o });
      mech.box(0.23, 0.006, 0.17, 0xb4babf, 0, -0.106, 0, o);
    });
    mech.rod([0.05, 0.30, -0.44], [0.15, 0.015, -0.56], 0.009, 0x9ea5ad, STEEL).add(S.ball(0.030, 7, 5), 0xfff1c9, { p: [0, 0.70, 0.415], s: [1, 1, 0.8], rough: 0.2 }).box(0.045, 0.035, 0.012, 0xc42a20, 0, 0.555, -0.835, { rough: 0.3 });
  }

  // Dãy xe đạp dựng chân chống: list = [{x, z, rotY, hex, lean}], đúng 2 draw call.
  function rack(parent, list, { cast = false } = {}) {
    if (!list.length) return;
    const body = kit.Batch('bicycle_paint'), mech = kit.Batch('bicycle_mech');
    bicycle(body, mech);
    const m = list.map(o => new T.Matrix4().compose(new T.Vector3(o.x, o.y ?? 0.01, o.z), new T.Quaternion().setFromEuler(new T.Euler(0, o.rotY ?? 0, -(o.lean ?? 0.10), 'YXZ')), new T.Vector3(1, 1, 1)));
    body.instanced(m, parent, { cast, colors: list.map(o => o.hex) });
    mech.instanced(m, parent, { cast });
  }

  // ---------------------------------------------------------------------------
  // ĐỒ ĂN TRÊN QUẦY (bản nhẹ, bản chi tiết nằm ở item-models khi cầm tay)
  // ---------------------------------------------------------------------------
  const rnd = mulberry(88);
  function banhMi(b, x, y, z, rot = 0, s = 1) {
    b.at([x, y, z], [0, rot, 0], s, () => {
      const half = geo('bread', () => loft([-1, -0.86, -0.5, 0, 0.5, 0.86, 1].map(t => ({ p: [0, 0, t * 0.115], w: 0.072 * Math.sqrt(Math.max(0.03, 1 - t * t)), h: 0.050 * Math.sqrt(Math.max(0.03, 1 - t * t)), n: 2.2 })), 12, { caps: false }));
      b.add(half, 0xc98537, { p: [0, 0.028, 0], rough: 0.55 }).add(half, 0xb9702a, { p: [-0.006, 0.055, 0], s: [0.94, 0.9, 0.97], r: [0, 0, 0.20], rough: 0.5 });
      for (let i = 0; i < 3; i++) b.box(0.052, 0.004, 0.010, 0xe9bd74, -0.012, 0.077, -0.055 + i * 0.052, { r: [0, 0.55, 0.14] });
      b.box(0.022, 0.012, 0.185, 0x6ea33c, 0.034, 0.045, 0).box(0.018, 0.010, 0.165, 0xc8574a, 0.036, 0.036, 0).box(0.012, 0.010, 0.150, 0xe88a2e, 0.040, 0.050, 0);
    });
  }
  function comGa(b, x, y, z, rot = 0) {
    b.at([x, y, z], [0, rot, 0], 1, () => {
      b.add(geo('plate', () => lathe([[0, 0.006], [0.070, 0.004, 1], [0.118, 0.020, 1], [0.122, 0.024], [0.114, 0.022, 1], [0.070, 0.011, 1], [0, 0.011]], 20, { axis: 'y', hard: false })), 0xf5f3ec, { rough: 0.18 });
      b.add(S.torus(0.119, 0.0022, 20, 3), 0x2b5fa8, { p: [0, 0.024, 0], r: [PI / 2, 0, 0] });
      b.add(S.ball(1, 12, 7), 0xf6e7b4, { p: [-0.030, 0.012, -0.010], s: [0.060, 0.042, 0.058], rough: 0.9 });
      b.add(geo('leg_meat', () => loft([{ p: [0, 0, 0], w: 0.014, h: 0.014 }, { p: [0.022, 0.006, 0], w: 0.040, h: 0.034 }, { p: [0.052, 0.008, 0], w: 0.052, h: 0.040 }, { p: [0.080, 0.004, 0], w: 0.020, h: 0.018 }], 9, { refine: 2 })), 0xb9601f, { p: [0.012, 0.030, 0.020], r: [0, 0.5, 0], rough: 0.28 });
      b.rod([0.004, 0.030, 0.022], [-0.018, 0.034, 0.034], 0.006, 0xf3ead6, { n: 6 });
      for (let i = 0; i < 4; i++) b.cyl(0.018, 0.005, i % 2 ? 0xcfe3a2 : 0x86b552, 0.038 - i * 0.022, 0.020 + i * 0.002, -0.066 + i * 0.004, { n: 10, r: [0.5, 0, 0], rough: 0.4 });
      b.cyl(0.018, 0.005, 0xd9402f, 0.066, 0.020, -0.040, { n: 9, r: [0.4, 0, 0.2], rough: 0.3 });
    });
  }
  function traDao(b, x, y, z) {
    b.at([x, y, z], [0, rnd() * 6, 0], 1, () => {
      b.add(geo('cup', () => lathe([[0, 0], [0.030, 0], [0.042, 0.118, 1], [0.044, 0.120]], 16, { axis: 'y' })), 0xe08a2c, { rough: 0.08 }).add(geo('cuplid', () => lathe([[0.045, 0], [0.045, 0.006], [0.036, 0.024, 1], [0.012, 0.036, 1], [0, 0.036]], 16, { axis: 'y', hard: false })), 0xf5e9d2, { p: [0, 0.120, 0], rough: 0.12 });
      b.rod([0.006, 0.05, 0], [0.018, 0.215, 0.006], 0.0045, 0xd8452f, { n: 6 }).add(geo('sleeve', () => new T.CylinderGeometry(0.0400, 0.0355, 0.045, 16, 1, true)), 0xf8efdc, { p: [0, 0.060, 0], rough: 0.8 });
      b.box(0.028, 0.020, 0.002, 0x2f7d4f, 0, 0.060, 0.0385);
    });
  }

  // ---------------------------------------------------------------------------
  // CỘT ĐÈN & ĐỒ PHỐ
  // ---------------------------------------------------------------------------
  const IRON = { rough: 0.46, metal: 0.55 };
  // Cột đèn vườn gang đúc 1 bóng cầu; trả về vị trí tâm bóng.
  function gardenLamp(b, { H = 4.55, hex = 0x1f2a26 } = {}) {
    b.add(geo('lamp_base', () => lathe([[0.170, 0], [0.170, 0.05], [0.150, 0.09, 1], [0.130, 0.12, 1], [0.128, 0.40, 1], [0.108, 0.46, 1], [0.082, 0.50, 1], [0.074, 0.56, 1], [0.088, 0.60, 1], [0.074, 0.64, 1], [0.060, 0.68, 1]], 16, { axis: 'y', hard: false })), hex, IRON);
    b.add(geo('lamp_shaft', () => { const g = new T.CylinderGeometry(0.040, 0.058, 1, 10, 1, true); return g; }), hex, { p: [0, 0.66 + (H - 1.24) / 2, 0], s: [1, H - 1.24, 1], ...IRON });
    b.add(geo('lamp_neck', () => lathe([[0.040, 0, 1], [0.064, 0.03, 1], [0.064, 0.06, 1], [0.040, 0.10, 1], [0.040, 0.20, 1], [0.090, 0.27, 1], [0.110, 0.31, 1], [0.110, 0.335, 1], [0, 0.335]], 14, { axis: 'y', hard: false })), hex, { p: [0, H - 0.60, 0], ...IRON });
    b.add(geo('lamp_cap', () => lathe([[0.255, 0], [0.262, 0.018, 1], [0.170, 0.100, 1], [0.060, 0.150, 1], [0.028, 0.190, 1], [0.030, 0.225, 1], [0, 0.255]], 18, { axis: 'y', hard: false })), hex, { p: [0, H + 0.150, 0], ...IRON });
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; b.tube([[cos(a) * 0.095, H - 0.265, sin(a) * 0.095], [cos(a) * 0.235, H - 0.05, sin(a) * 0.235], [cos(a) * 0.215, H + 0.165, sin(a) * 0.215]], 0.0085, hex, { seg: 7, n: 4, ...IRON }); }
    for (const k of [-1, 1]) b.tube([[k * 0.05, H - 0.95, 0], [k * 0.22, H - 0.88, 0], [k * 0.26, H - 0.76, 0], [k * 0.17, H - 0.74, 0]], 0.010, hex, { seg: 9, n: 5, ...IRON });
    return [0, H, 0];
  }
  // Cột đèn cổ điển 5 bóng cầu trước cổng.
  function fiveGlobeLamp(b, globe, hex = 0x1b2623) {
    b.add(geo('five_base', () => lathe([[0.330, 0], [0.330, 0.08], [0.290, 0.13, 1], [0.235, 0.17, 1], [0.215, 0.24, 1], [0.215, 0.62, 1], [0.240, 0.67, 1], [0.190, 0.74, 1], [0.130, 0.82, 1], [0.115, 0.92, 1], [0.150, 0.98, 1], [0.110, 1.05, 1], [0.092, 1.16, 1], [0.078, 3.70, 1], [0.120, 3.78, 1], [0.120, 3.86, 1], [0.070, 3.95, 1], [0.085, 4.20, 1], [0.150, 4.26, 1], [0.150, 4.34, 1], [0.050, 4.44, 1], [0.050, 4.60, 1], [0.105, 4.68, 1], [0.105, 4.71]], 18, { axis: 'y', hard: false })), hex, IRON);
    for (let i = 0; i < 10; i++) { const a = i * PI / 5; b.box(0.012, 2.35, 0.012, 0x2a3834, cos(a) * 0.088, 2.42, sin(a) * 0.088, { r: [0, -a, 0], ...IRON }); }
    globe([0, 4.92, 0], 0.235);
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2 + PI / 4, c = cos(a), s = sin(a), q = (r, y) => [c * r, y, s * r];
      b.tube([q(0.06, 4.02), q(0.26, 3.86), q(0.46, 3.92), q(0.56, 4.10), q(0.56, 4.26)], 0.024, hex, { seg: 14, n: 7, ...IRON }).tube([q(0.16, 4.18), q(0.34, 4.16), q(0.40, 4.02), q(0.31, 3.97)], 0.013, hex, { seg: 9, n: 5, ...IRON });
      b.add(geo('five_cup', () => lathe([[0.024, 0, 1], [0.060, 0.03, 1], [0.105, 0.10, 1], [0.110, 0.13], [0, 0.13]], 14, { axis: 'y', hard: false })), hex, { p: q(0.56, 4.25), ...IRON });
      globe(q(0.56, 4.54), 0.205);
    }
  }
  // Ô che nắng 8 múi 2 màu
  function parasol(b, c1 = 0xc23a2c, c2 = 0xf4ead6, { R = 1.55, H = 2.45 } = {}) {
    for (let i = 0; i < 8; i++) {
      const a0 = i * PI / 4, a1 = a0 + PI / 4, am = (a0 + a1) / 2, col = i % 2 ? c2 : c1;
      const top = [0, H + 0.42, 0], P = (a, r, y) => [cos(a) * r, y, sin(a) * r];
      const pos = [], tri = (p, q, r) => pos.push(...p, ...q, ...r);
      const m0 = P(a0, R * 0.52, H + 0.30), m1 = P(a1, R * 0.52, H + 0.30), e0 = P(a0, R, H), e1 = P(a1, R, H), em = P(am, R * 0.955, H + 0.045), mm = P(am, R * 0.51, H + 0.275), v0 = P(a0, R, H - 0.13), v1 = P(a1, R, H - 0.13), vm = P(am, R * 0.955, H - 0.115);
      tri(top, m1, mm); tri(top, mm, m0); tri(m0, mm, em); tri(m0, em, e0); tri(mm, m1, e1); tri(mm, e1, em); tri(e0, em, vm); tri(e0, vm, v0); tri(em, e1, v1); tri(em, v1, vm);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      b.add(g, col, { rough: 0.85 }).add(g, new T.Color(col).multiplyScalar(0.72).getHex(), { rough: 0.9, flip: true });
      b.rod([cos(a0) * 0.05, H - 0.02, sin(a0) * 0.05], P(a0, R * 0.72, H + 0.19), 0.007, 0xb8bec4, { n: 4, ...STEEL }).rod(P(a0, 0.03, H + 0.40), P(a0, R * 0.985, H + 0.004), 0.007, 0xb8bec4, { n: 4, ...STEEL });
    }
    b.cyl(0.024, H + 0.44, 0xd4d9de, 0, (H + 0.44) / 2, 0, { n: 10, ...CHROME }).add(S.ball(0.034, 9, 6), 0xc23a2c, { p: [0, H + 0.46, 0], rough: 0.3 });
  }
  // Thùng rác nhựa hai bánh, nắp lật; mặt trước nằm ở z = 0,20 để dán nhãn phẳng (BIN_FACE)
  const BIN_FACE = 0.205;
  function bin(b, hex = 0x2e8b57) {
    const tone = k => new T.Color(hex).multiplyScalar(k).getHex(), PLASTIC = { rough: 0.46 };
    // Khối vuông bo góc xếp theo chiều cao, rồi đẩy từng tầng cho mặt trước thẳng đứng ở z = front
    const tub = (rows, front) => {
      const g = loft(rows.map(([y, w, d]) => ({ p: [0, y, 0], w, h: d, n: 7 })), 36, { up: [0, 0, 1] }), P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i); let k = 0; while (k < rows.length - 2 && y > rows[k + 1][0]) k++;
        const [y0, , d0] = rows[k], [y1, , d1] = rows[k + 1], t = max(0, min(1, (y - y0) / (y1 - y0)));
        P.setZ(i, P.getZ(i) + front - (d0 + (d1 - d0) * t) / 2);
      }
      return g;
    };
    b.add(geo('bin_body', () => tub([[0.050, 0.350, 0.290], [0.075, 0.372, 0.308], [0.640, 0.430, 0.372]], 0.200)), hex, PLASTIC);
    b.add(geo('bin_rim', () => tub([[0.628, 0.436, 0.378], [0.636, 0.468, 0.410], [0.670, 0.468, 0.410], [0.680, 0.452, 0.394]], 0.216)), tone(0.72), PLASTIC);
    for (const x of [-0.125, 0, 0.125]) for (const k of [-1, 1]) b.rbox(0.012, 0.46, 0.020, 0.005, tone(0.86), k * 0.199, 0.34, x * 0.9 + 0.022, { r: [0, 0, -k * 0.050], ...PLASTIC });
    // Mũ chụp: mặt trước vát phẳng, miệng thùng có khung, cánh lật thụt vào trong
    b.add(geo('bin_hood', () => forge.side([[-0.182, 0.672], [0.206, 0.672], [0.206, 0.704], [0.104, 0.930], [0.066, 0.956], [-0.124, 0.956], [-0.182, 0.905]], 0.448, 0.012, { seg: 2 })), hex, PLASTIC);
    b.at([0, 0.817, 0.155], [-0.4240, 0, 0], 1, () => {
      for (const k of [-1, 1]) b.rbox(0.024, 0.186, 0.022, 0.006, tone(0.66), k * 0.164, 0, 0.004, PLASTIC).rbox(0.352, 0.024, 0.022, 0.006, tone(0.66), 0, k * 0.081, 0.004, PLASTIC);
      b.box(0.310, 0.144, 0.003, 0x0d1012, 0, 0, 0.0015, { rough: 0.9 });
      b.at([0, 0.066, 0.0125], [0.052, 0, 0], 1, () => b.rbox(0.294, 0.120, 0.006, 0.0025, tone(0.86), 0, -0.060, 0, PLASTIC).rbox(0.104, 0.013, 0.012, 0.004, tone(1.22), 0, -0.099, 0.006, PLASTIC));
    });
    // Tay đẩy, bánh sau, chân trước
    b.rod([-0.16, 0.725, -0.235], [0.16, 0.725, -0.235], 0.013, tone(0.72), { n: 8, ...PLASTIC }); for (const k of [-1, 1]) b.rod([k * 0.16, 0.725, -0.235], [k * 0.16, 0.700, -0.176], 0.012, tone(0.72), { n: 6, ...PLASTIC });
    b.rod([-0.19, 0.062, -0.122], [0.19, 0.062, -0.122], 0.009, 0x8d9296, { n: 6, ...STEEL });
    for (const k of [-1, 1]) b.cyl(0.062, 0.034, 0x1b1d20, k * 0.196, 0.062, -0.122, { r: [0, 0, PI / 2], n: 18, ...RUBBER }).cyl(0.030, 0.038, 0xb9bec3, k * 0.196, 0.062, -0.122, { r: [0, 0, PI / 2], n: 12, rough: 0.4 }).rbox(0.050, 0.052, 0.050, 0.010, 0x22262a, k * 0.130, 0.026, 0.150, BLACK);
  }
  // Cọc biển báo: draw = vẽ mặt biển qua signage.panel
  function signPost(b, h = 2.35, hex = 0xd9dde0) { b.cyl(0.032, h, hex, 0, h / 2, 0, { n: 10, rough: 0.45, metal: 0.3 }); for (let i = 0; i < 4; i++) b.cyl(0.033, 0.22, i % 2 ? 0xf4f4f0 : 0xc6261c, 0, 0.45 + i * 0.22, 0, { n: 10, rough: 0.45 }); }

  return { rack, banhMi, comGa, traDao, gardenLamp, fiveGlobeLamp, parasol, bin, BIN_FACE, signPost, CHROME, STEEL, BLACK, IRON, geo };
}
