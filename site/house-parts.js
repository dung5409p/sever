// =============================================================================
// HOUSE PARTS - chi tiết mặt tiền dùng chung cho nhà phố và nhà trong làng
//   cửa sổ khung nhôm / song sắt, lan can ban công, cục nóng, mái bạt, bể nước inox
//   Gốc ở chân nhà, +Z nhìn ra ngoài; rnd là bộ số ngẫu nhiên của nơi gọi.
// =============================================================================
const { PI } = Math;

export function createHouseParts(T, { kit, props, rnd }) {
  const { S, forge } = kit, { lathe } = forge, pick = a => a[Math.floor(rnd() * a.length)];
  const STEEL = { rough: 0.38, metal: 0.72 }, INOX = { rough: 0.20, metal: 0.95 }, GLASS = { rough: 0.06, metal: 0.82 }, SHADE = { rough: 0.9 };
  // ---- Cấu kiện mặt tiền: gốc tại chân nhà, +Z nhìn ra phố ------------------
  const ROOM = [0x62757f, 0x586b76, 0x6d808a, 0x74868c], LIT = [0xf4dfae, 0xf0e4c6, 0xe8d2a0];
  // lit, tone: cho sẵn thì không rút số ngẫu nhiên chung, giữ nguyên cách bày cả dãy phố
  function pane(b, x, y, z, w, h, frame, { n = 2, sill = 0xe9e4d8, bars = false, trim = null, lit = rnd() < 0.34, tone = null, night = 0 } = {}) { // night: kính sẫm ban ngày, tối đến thì sáng đèn trong nhà
    if (trim !== null) b.box(w + 0.26, h + 0.26, 0.09, trim, x, y, z + 0.045, SHADE);
    b.box(w, h, 0.02, tone ?? (lit ? pick(LIT) : pick(ROOM)), x, y, z + 0.10, lit ? { rough: 0.5, glow: 1.5 } : night ? { ...GLASS, glow: night } : GLASS);
    b.box(w + 0.07, 0.055, 0.07, frame, x, y + h / 2, z + 0.115).box(w + 0.07, 0.055, 0.07, frame, x, y - h / 2, z + 0.115);
    for (let i = 0; i <= n; i++) b.box(i % n ? 0.045 : 0.06, h, 0.065, frame, x - w / 2 + w * i / n, y, z + 0.115);
    if (h > 1.5) b.box(w, 0.045, 0.06, frame, x, y + h * 0.24, z + 0.115);
    if (sill !== null) b.box(w + 0.24, 0.07, 0.22, sill, x, y - h / 2 - 0.06, z + 0.13, SHADE);
    if (bars) for (let i = 1; i < 8; i++) b.box(0.014, h, 0.014, 0x3a4148, x - w / 2 + w * i / 8, y, z + 0.17, STEEL);
  }
  function railing(b, y, w, z, kind, hex) {
    if (kind === 'glass') { b.box(w - 0.06, 0.78, 0.014, 0x7f9ea6, 0, y + 0.48, z, { rough: 0.05, metal: 0.4 }).box(w, 0.045, 0.06, 0xd5dade, 0, y + 0.92, z, INOX); for (let i = 0; i <= 3; i++) b.box(0.035, 0.90, 0.035, 0xd5dade, -w / 2 + 0.03 + (w - 0.06) * i / 3, y + 0.46, z, INOX); }
    else if (kind === 'iron') { b.box(w, 0.045, 0.05, hex, 0, y + 0.94, z, STEEL).box(w, 0.03, 0.03, hex, 0, y + 0.14, z, STEEL).box(w, 0.025, 0.025, hex, 0, y + 0.74, z, STEEL); const n = Math.round(w / 0.17); for (let i = 0; i <= n; i++) b.box(0.018, 0.82, 0.018, hex, -w / 2 + w * i / n, y + 0.53, z, STEEL); for (let i = 0; i < n; i += 2) b.add(S.torus(0.060, 0.007, 12, 4), hex, { p: [-w / 2 + w * (i + 1) / n, y + 0.84, z], ...STEEL }); }
    else if (kind === 'baluster') { b.box(w, 0.10, 0.20, 0xf4f0e6, 0, y + 0.92, z, SHADE).box(w, 0.08, 0.18, 0xf4f0e6, 0, y + 0.08, z, SHADE); const n = Math.round(w / 0.24), g = props.geo('town_bal', () => lathe([[0.032, 0], [0.034, 0.05, 1], [0.062, 0.20, 1], [0.054, 0.32, 1], [0.028, 0.46, 1], [0.040, 0.60, 1], [0.034, 0.74]], 8, { axis: 'y', hard: false })); for (let i = 0; i < n; i++) b.add(g, 0xf4f0e6, { p: [-w / 2 + (i + 0.5) * w / n, y + 0.12, z], ...SHADE }); }
    else { b.box(w, 0.80, 0.12, hex, 0, y + 0.42, z, SHADE).box(w + 0.04, 0.06, 0.18, 0xe9e4d8, 0, y + 0.85, z, SHADE); for (let i = 0; i < 5; i++) b.box(w * 0.94, 0.02, 0.02, 0xcfc8b8, 0, y + 0.16 + i * 0.13, z + 0.065, SHADE); }
  }
  function acUnit(b, x, y, z) {
    b.rbox(0.80, 0.56, 0.30, 0.02, 0xe6e6e0, x, y, z + 0.17, { rough: 0.45 }).cyl(0.215, 0.02, 0x2b2f33, x - 0.10, y, z + 0.322, { r: [PI / 2, 0, 0], n: 18, rough: 0.7 });
    for (let i = 0; i < 3; i++) b.add(S.torus(0.075 + i * 0.062, 0.006, 16, 3), 0xc9ccca, { p: [x - 0.10, y, z + 0.335], ...STEEL });
    b.box(0.70, 0.03, 0.34, 0x8d9296, x, y - 0.30, z + 0.17, STEEL);
  }
  function awning(b, y, w, z, c1, c2, out = 1.35) {
    const n = Math.max(4, Math.round(w / 0.42)), s = w / n, drop = 0.42, L = Math.hypot(out, drop), a = Math.atan2(drop, out);
    for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * s, c = i % 2 ? c2 : c1; b.box(s + 0.002, 0.018, L, c, x, y - drop / 2, z + out / 2, { r: [a, 0, 0], rough: 0.8 }).box(s + 0.002, 0.20, 0.012, c, x, y - drop - 0.10, z + out, { rough: 0.8 }); }
    for (const k of [-1, 1]) b.rod([k * (w / 2 - 0.05), y - 0.75, z + 0.03], [k * (w / 2 - 0.05), y - drop - 0.02, z + out - 0.05], 0.014, 0x9aa1a7, { n: 5, ...STEEL });
  }
  function tank(b, x, y, z, up = false) {
    const r = 0.52, L = 1.35;
    if (up) { b.cyl(r, L, 0xd3d8dc, x, y + 0.55 + L / 2, z, { n: 18, ...INOX }).add(S.ball(r, 18, 8), 0xd3d8dc, { p: [x, y + 0.55 + L, z], s: [1, 0.36, 1], ...INOX }); for (let i = 0; i < 4; i++) b.add(S.torus(r + 0.004, 0.012, 20, 4), 0xb7bdc2, { p: [x, y + 0.75 + i * 0.32, z], r: [PI / 2, 0, 0], ...INOX }); }
    else { b.cyl(r, L, 0xd3d8dc, x, y + 0.45 + r, z, { r: [0, 0, PI / 2], n: 18, ...INOX }); for (const k of [-1, 1]) b.add(S.ball(r, 16, 9), 0xd3d8dc, { p: [x + k * L / 2, y + 0.45 + r, z], s: [0.36, 1, 1], ...INOX }); for (let i = 0; i < 4; i++) b.add(S.torus(r + 0.004, 0.012, 20, 4), 0xb7bdc2, { p: [x - 0.48 + i * 0.32, y + 0.45 + r, z], r: [0, PI / 2, 0], ...INOX }); }
    for (const kx of [-0.45, 0.45]) for (const kz of [-0.38, 0.38]) b.box(0.05, 0.62, 0.05, 0x5d656c, x + kx, y + 0.31, z + kz, STEEL);
  }

  return { pane, railing, acUnit, awning, tank, STEEL, INOX, GLASS, SHADE, ROOM, LIT };
}
