// =============================================================================
// CAMPUS FITTINGS - chi tiết kiến trúc & nội thất dựng theo ảnh thật của trường
//   unit.*   : hình thật (bàn, ghế, con tiện, cột...) chuẩn hóa về khối 1x1x1 để
//              dùng thẳng với ma trận InstancedMesh sẵn có của scene.js
//   window() : cửa sổ gỗ xanh nhiều cánh, ô kính trong suốt, song sắt, cánh hé mở
//   door()   : cửa 2 cánh pano kính mở vào lớp
//   fan()    : quạt trần quay trên GPU, 1 draw call mỗi tầng
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { mulberry } from '/item-forge-core.js';
import { seatProfile } from '/campus.js';

export function createCampusFittings(T, kit, { wood, steel, green, glass, plaster }) {
  const { forge, V, S, place } = kit;
  const { lathe, mergeGeos, boxUV, side } = forge;
  const rnd = mulberry(1965);
  const merger = kit.Merger();

  const at = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
    return g.translate(x, y, z);
  };
  const bx = (w, h, d, x, y, z, rx, ry, rz) => at(S.box(w, h, d), x, y, z, rx, ry, rz);
  const rb = (w, h, d, r, x, y, z) => at(S.rbox(w, h, d, r), x, y, z);

  // Thớ gỗ chạy dọc cạnh dài của từng tấm, tính theo mét.
  function grain(geo, scale = 0.85) {
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (ay >= ax && ay >= az) u.setXY(i, x * scale, z * scale);
      else if (az >= ax) u.setXY(i, x * scale, y * scale + 0.37);
      else u.setXY(i, z * scale, y * scale + 0.71);
    }
    return geo;
  }
  const unit = (geo, w, h, d) => geo.scale(1 / w, 1 / h, 1 / d);

  // ---------------------------------------------------------------------------
  // NỘI THẤT LỚP HỌC (gốc toạ độ = tâm khối hộp cũ)
  // ---------------------------------------------------------------------------
  const SEAT = seatProfile.teacher.height;
  const deskTop = unit(grain(mergeGeos([
    rb(2.08, 0.030, 0.45, 0.010, 0, 0.015, 0),
    bx(2.02, 0.050, 0.018, 0, -0.022, 0.198),
    bx(1.93, 0.190, 0.014, 0, -0.110, 0.168),
    bx(1.93, 0.014, 0.330, 0, -0.165, 0.005),
    bx(0.014, 0.150, 0.320, -0.50, -0.085, 0.005), bx(0.014, 0.150, 0.320, 0, -0.085, 0.005), bx(0.014, 0.150, 0.320, 0.50, -0.085, 0.005)
  ])), 2.08, 0.06, 0.44);

  const legFrame = (x, h, z0, z1, foot) => [
    bx(0.030, h, 0.030, x, 0, z0), bx(0.030, h, 0.030, x, 0, z1),
    bx(0.030, 0.030, Math.abs(z1 - z0), x, h / 2 - 0.015, (z0 + z1) / 2), bx(0.032, 0.026, foot[1] - foot[0], x, -h / 2 + 0.013, (foot[0] + foot[1]) / 2)
  ];
  const deskLeg = unit(boxUV(mergeGeos([
    ...legFrame(-0.95, 0.70, -0.15, 0.15, [-0.60, 0.21]), ...legFrame(0.95, 0.70, -0.15, 0.15, [-0.60, 0.21]),
    bx(1.88, 0.030, 0.026, 0, -0.18, 0.15), bx(1.88, 0.026, 0.026, 0, 0.12, 0.15)
  ]), 2), 1.94, 0.70, 0.36);
  const benchTop = unit(grain(mergeGeos([
    rb(2.08, 0.030, 0.29, 0.011, 0, 0.010, 0), bx(1.96, 0.034, 0.018, 0, -0.018, 0.105), bx(1.96, 0.034, 0.018, 0, -0.018, -0.105)
  ])), 2.08, 0.05, 0.30);
  const benchLeg = unit(boxUV(mergeGeos([
    ...legFrame(-0.95, 0.44, -0.10, 0.10, [-0.16, 0.16]), ...legFrame(0.95, 0.44, -0.10, 0.10, [-0.16, 0.16]), bx(1.88, 0.026, 0.026, 0, -0.08, 0)
  ]), 2), 1.92, 0.44, 0.24);

  const podium = mergeGeos([bx(1, 0.84, 1, 0, -0.08, 0), bx(1.022, 0.16, 1.022, 0, 0.42, 0)]);

  // Bàn giáo viên: +Z là phía giáo viên ngồi, -Z là mặt pano hướng xuống lớp.
  const teacherDesk = unit(grain(mergeGeos([
    rb(1.34, 0.036, 0.68, 0.012, 0, 0.372, 0),
    bx(0.030, 0.72, 0.58, -0.61, -0.006, 0), bx(0.030, 0.72, 0.58, 0.61, -0.006, 0),
    bx(1.20, 0.52, 0.020, 0, 0.09, -0.26), bx(1.24, 0.05, 0.034, 0, 0.33, -0.275), bx(1.24, 0.05, 0.034, 0, -0.16, -0.275),
    bx(0.05, 0.46, 0.034, -0.595, 0.09, -0.275), bx(0.05, 0.46, 0.034, 0.595, 0.09, -0.275), bx(0.05, 0.46, 0.034, 0, 0.09, -0.275),
    bx(0.42, 0.50, 0.50, 0.39, 0.09, 0.02),
    rb(0.38, 0.13, 0.020, 0.006, 0.39, 0.26, 0.276), rb(0.38, 0.13, 0.020, 0.006, 0.39, 0.115, 0.276), rb(0.38, 0.17, 0.020, 0.006, 0.39, -0.05, 0.276),
    bx(0.10, 0.014, 0.018, 0.39, 0.26, 0.292), bx(0.10, 0.014, 0.018, 0.39, 0.115, 0.292), bx(0.10, 0.014, 0.018, 0.39, -0.05, 0.292)
  ])), 1.28, 0.78, 0.62);

  const chair = unit(grain(mergeGeos([
    rb(0.44, 0.030, 0.43, 0.012, 0, SEAT / 2 - 0.015, 0.01),
    ...[-1, 1].flatMap(s => [
      bx(0.034, SEAT - 0.03, 0.034, s * 0.185, -0.015, 0.18),
      at(S.box(0.036, SEAT + 0.50, 0.036), s * 0.185, 0.245, -0.195, -0.07),
      bx(0.024, 0.030, 0.34, s * 0.185, -0.08, 0)
    ]),
    at(S.rbox(0.36, 0.085, 0.020, 0.008), 0, 0.66, -0.228, -0.07), at(S.rbox(0.36, 0.055, 0.018, 0.007), 0, 0.53, -0.219, -0.07),
    at(S.rbox(0.36, 0.055, 0.018, 0.007), 0, 0.41, -0.211, -0.07), bx(0.36, 0.030, 0.022, 0, 0.17, 0.18)
  ]), 1.6), 0.46, SEAT, 0.46);

  // Khung bảng: nẹp gỗ bốn phía + máng phấn, +Z hướng xuống lớp.
  const boardFrame = unit(grain(mergeGeos([
    bx(3.65, 1.48, 0.030, 0, 0, -0.012),
    rb(3.74, 0.070, 0.085, 0.012, 0, 0.735, 0.022), rb(3.74, 0.070, 0.085, 0.012, 0, -0.735, 0.022),
    rb(0.070, 1.42, 0.085, 0.012, -1.835, 0, 0.022), rb(0.070, 1.42, 0.085, 0.012, 1.835, 0, 0.022),
    bx(3.30, 0.014, 0.110, 0, -0.775, 0.085), bx(3.30, 0.030, 0.012, 0, -0.765, 0.136)
  ])), 3.65, 1.48, 0.06);

  // ---------------------------------------------------------------------------
  // LAN CAN CON TIỆN, CỘT, BẬC THANG
  // ---------------------------------------------------------------------------
  const baluster = unit(boxUV(mergeGeos([
    bx(0.098, 0.045, 0.098, 0, 0.3375, 0), bx(0.098, 0.055, 0.098, 0, -0.3325, 0),
    lathe([[0.034, -0.305, 1], [0.044, -0.290, 1], [0.030, -0.262, 1], [0.050, -0.190, 1], [0.063, -0.110, 1], [0.056, -0.030, 1], [0.034, 0.080, 1],
      [0.027, 0.190, 1], [0.045, 0.262, 1], [0.045, 0.285, 1], [0.034, 0.315, 1]], 8, { axis: 'y', hard: false })
  ]), 1), 0.08, 0.72, 0.08);

  const oct = (w, d, c) => [[-w / 2 + c, -d / 2], [w / 2 - c, -d / 2], [w / 2, -d / 2 + c], [w / 2, d / 2 - c], [w / 2 - c, d / 2], [-w / 2 + c, d / 2], [-w / 2, d / 2 - c], [-w / 2, -d / 2 + c]];
  const post = (w, d, c, h, y) => forge.prism(oct(w, d, c), h, 0).rotateX(-Math.PI / 2).translate(0, y, 0);
  const flat = g => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; };
  const pillar = unit(flat(mergeGeos([
    post(0.42, 0.44, 0.030, 3.60, 0), post(0.50, 0.52, 0.020, 0.34, -1.63), post(0.47, 0.49, 0.024, 0.06, -1.43), post(0.50, 0.52, 0.020, 0.10, 1.48), post(0.47, 0.49, 0.024, 0.05, 1.41)
  ])), 0.42, 3.6, 0.44);

  // Ô phù điêu nâu đỏ hai đầu lan can: mặt ngoài (+Z) khung nổi + hoa tròn, mặt trong chỉ có khung.
  const petals = Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4;
    return at(new T.SphereGeometry(1, 6, 3).scale(0.050, 0.025, 0.015), Math.cos(a) * 0.088, Math.sin(a) * 0.088, 0, 0, 0, a);
  });
  const border = [bx(0.82, 0.075, 0.030, 0, 0.402, 0), bx(0.82, 0.075, 0.030, 0, -0.402, 0), bx(0.075, 0.73, 0.030, -0.372, 0, 0), bx(0.075, 0.73, 0.030, 0.372, 0, 0)];
  const face = [
    ...border, bx(0.50, 0.022, 0.018, 0, 0.255, -0.004), bx(0.50, 0.022, 0.018, 0, -0.255, -0.004), bx(0.022, 0.51, 0.018, -0.25, 0, -0.004), bx(0.022, 0.51, 0.018, 0.25, 0, -0.004),
    at(new T.TorusGeometry(0.165, 0.017, 4, 16), 0, 0, 0), at(new T.SphereGeometry(0.036, 7, 4).scale(1, 1, 0.55), 0, 0, 0.004), ...petals
  ];
  const relief = unit(mergeGeos([
    bx(0.82, 0.88, 0.20, 0, 0, 0), ...face.map(g => at(g, 0, 0, 0.108)), ...border.map(g => at(g, 0, 0, 0.108, 0, Math.PI, 0))
  ]), 0.82, 0.88, 0.22);

  const stairStep = mergeGeos([bx(1, 0.80, 1, 0, -0.10, 0), bx(1, 0.20, 1.075, 0, 0.40, 0)]);

  // Đèn tuýp đôi có chao; u < 0.5 là ống phát sáng, u > 0.5 là vỏ kim loại.
  const setU = (g, u) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u, 0.5); return g; };
  const lampTube = unit(mergeGeos([
    setU(at(S.cyl(0.017, 1.46, 8), 0, -0.022, 0.034, 0, 0, Math.PI / 2), 0.25), setU(at(S.cyl(0.017, 1.46, 8), 0, -0.022, -0.034, 0, 0, Math.PI / 2), 0.25),
    setU(bx(1.55, 0.030, 0.11, 0, 0.016, 0), 0.75), setU(bx(0.030, 0.050, 0.11, -0.755, -0.012, 0), 0.75), setU(bx(0.030, 0.050, 0.11, 0.755, -0.012, 0), 0.75),
    setU(at(S.cyl(0.006, 0.42, 4), -0.60, 0.23, 0), 0.75), setU(at(S.cyl(0.006, 0.42, 4), 0.60, 0.23, 0), 0.75)
  ]), 1.55, 0.06, 0.12);

  // ---------------------------------------------------------------------------
  // CỬA SỔ & CỬA ĐI
  // ---------------------------------------------------------------------------
  const winCache = new Map();
  function leaf(w, h, solid) {
    // 1 cánh, gốc ở bản lề trái, bung ra phía +Z.
    const f = [
      bx(0.048, h, 0.040, 0.024, 0, 0), bx(0.048, h, 0.040, w - 0.024, 0, 0), bx(w - 0.096, 0.052, 0.040, w / 2, h / 2 - 0.026, 0), bx(w - 0.096, 0.060, 0.040, w / 2, -h / 2 + 0.030, 0)
    ];
    const g = [];
    const y0 = solid ? -h / 2 + h * 0.40 : -h / 2 + 0.06, y1 = h / 2 - 0.05, rows = solid ? 3 : Math.max(2, Math.round((y1 - y0) / 0.42));
    for (let i = solid ? 0 : 1; i < rows; i++) f.push(bx(w - 0.096, solid && !i ? 0.060 : 0.026, 0.030, w / 2, y0 + (y1 - y0) * i / rows, 0));
    if (solid) {
      f.push(bx(w - 0.09, y0 + h / 2, 0.016, w / 2, (y0 - h / 2) / 2, 0));
      f.push(at(S.rbox(w - 0.22, (y0 + h / 2) - 0.20, 0.032, 0.012), w / 2, (y0 - h / 2) / 2 + 0.01, 0));
    }
    g.push(at(new T.PlaneGeometry(w - 0.09, y1 - y0), w / 2, (y0 + y1) / 2, 0));
    return { f, g };
  }

  function windowGeo(w, h, variant) {
    const key = `${w.toFixed(2)}|${h.toFixed(2)}|${variant}`;
    if (winCache.has(key)) return winCache.get(key);
    const F = [], G = [];
    const T0 = 0.062, trans = h > 1.3 ? 0.34 : 0;
    F.push(bx(w, T0, 0.13, 0, h / 2 - T0 / 2, 0), bx(w, T0, 0.13, 0, -h / 2 + T0 / 2, 0), bx(T0, h - 2 * T0, 0.13, -w / 2 + T0 / 2, 0, 0), bx(T0, h - 2 * T0, 0.13, w / 2 - T0 / 2, 0, 0));
    const iw = w - 2 * T0, top = h / 2 - T0, low = -h / 2 + T0, mid = trans ? top - trans : top;
    let bays = Math.max(1, Math.round(iw / 1.25));
    const bw = iw / bays;
    if (trans) F.push(bx(iw, 0.050, 0.11, 0, mid, 0));
    for (let b = 0; b < bays; b++) {
      const x0 = -iw / 2 + b * bw;
      if (b) F.push(bx(0.060, h - 2 * T0, 0.12, x0, 0, 0));
      const L = x0 + (b ? 0.030 : 0), R = x0 + bw - (b < bays - 1 ? 0.030 : 0), cw = R - L;
      if (trans) {
        F.push(bx(0.030, trans - 0.03, 0.045, (L + R) / 2, mid + trans / 2, 0));
        G.push(at(new T.PlaneGeometry(cw, trans - 0.03), (L + R) / 2, mid + trans / 2, 0));
      }
      const lh = mid - low - (trans ? 0.026 : 0) - 0.006, ly = (mid - (trans ? 0.026 : 0) + low) / 2, lw = cw / 2 - 0.004;
      for (const s of [0, 1]) {
        const p = leaf(lw, lh, false);
        // Mỗi biến thể mở vài cánh ở góc khác nhau.
        const seed = (b * 2 + s) * 7 + variant * 13;
        const open = variant && seed % 5 < 2 ? [0.42, 1.05, 1.62][seed % 3] : 0;
        const M = new T.Matrix4().makeTranslation(s ? R : L, ly, 0.030).multiply(new T.Matrix4().makeRotationY(s ? Math.PI + open : -open));
        for (const q of p.f) F.push(q.applyMatrix4(M));
        for (const q of p.g) G.push(q.applyMatrix4(M));
      }
      // Song sắt đứng phía trong.
      const n = Math.max(3, Math.round(cw / 0.135));
      for (let i = 1; i < n; i++) F.push(at(new T.CylinderGeometry(0.0075, 0.0075, mid - low, 4, 1, true), L + cw * i / n, (mid + low) / 2, -0.035));
      F.push(bx(cw, 0.022, 0.010, (L + R) / 2, ly, -0.035));
    }
    const out = { frame: grain(mergeGeos(F), 0.8), glass: mergeGeos(G) };
    winCache.set(key, out);
    return out;
  }

  // rotY: hướng ra ngoài trời/hành lang của cửa sổ (local +Z).
  function window(parent, w, h, x, y, z, rotY, { open = true, mat = green } = {}) {
    const variant = open ? 1 + Math.floor(rnd() * 4) : 0;
    const g = windowGeo(w, h, variant), M = place([x, y, z], [0, rotY, 0]);
    merger.add(parent, mat, g.frame, M);
    merger.add(parent, glass, g.glass, M);
  }

  // Cửa đi 2 cánh mở vào trong + khung bao; hướng +Z là phía hành lang.
  const doorCache = new Map();
  function door(parent, w, h, x, y, z, rotY, depth = 0.24, mat = green) {
    const key = `${w}|${h}`;
    if (!doorCache.has(key)) {
      const F = [bx(0.070, h, depth + 0.02, -w / 2 + 0.035, h / 2, 0), bx(0.070, h, depth + 0.02, w / 2 - 0.035, h / 2, 0), bx(w, 0.070, depth + 0.02, 0, h - 0.035, 0)], G = [];
      const lw = w / 2 - 0.075;
      for (const s of [0, 1]) {
        const p = leaf(lw, h - 0.10, true);
        const M = new T.Matrix4().makeTranslation((s ? 1 : -1) * (w / 2 - 0.072), h / 2 - 0.045, -depth / 2 + 0.02)
          .multiply(new T.Matrix4().makeRotationY(s ? Math.PI - 1.50 : 1.50));
        for (const q of p.f) F.push(q.applyMatrix4(M));
        for (const q of p.g) G.push(q.applyMatrix4(M));
        F.push(at(new T.TorusGeometry(0.034, 0.007, 5, 10, Math.PI), lw - 0.05, -0.05, 0.03, 0, 0, -Math.PI / 2).applyMatrix4(M));
      }
      doorCache.set(key, { frame: grain(mergeGeos(F), 0.8), glass: mergeGeos(G) });
    }
    const g = doorCache.get(key), M = place([x, y, z], [0, rotY, 0]);
    merger.add(parent, mat, g.frame, M);
    merger.add(parent, glass, g.glass, M);
  }

  // ---------------------------------------------------------------------------
  // VÒM CUỐN tầng trên cùng, TAY VỊN THÉP, TAY VỊN CẦU THANG, BẢN THANG
  // ---------------------------------------------------------------------------
  function arch(parent, material, w, h, rise, d, x, y, z, rotY) {
    const sh = new T.Shape(), n = 14;
    sh.moveTo(-w / 2, h / 2); sh.lineTo(-w / 2, -h / 2);
    for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1; sh.lineTo(t * (w / 2 - 0.02), -h / 2 + rise * Math.sqrt(1 - t * t * 0.999)); }
    sh.lineTo(w / 2, -h / 2); sh.lineTo(w / 2, h / 2); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
    merger.add(parent, material, g, place([x, y, z], [0, rotY, 0]));
  }

  // Gạch bông gió: lưới vuông + nan chéo, lỗ thông thật nên nắng lọt qua thành bóng hoa văn.
  function breeze(parent, material, w, h, x, y, z, rotY, cell = 0.21) {
    const nx = Math.round(w / cell), ny = Math.round(h / cell), cw = w / nx, ch = h / ny, parts = [], len = Math.hypot(cw, ch), a = Math.atan2(ch, cw);
    for (let i = 0; i <= nx; i++) parts.push(bx(0.034, h, 0.12, -w / 2 + i * cw, 0, 0));
    for (let j = 0; j <= ny; j++) parts.push(bx(w, 0.034, 0.12, 0, -h / 2 + j * ch, 0));
    for (let k = 1 - ny; k < nx; k++) {
      const i0 = Math.max(k, 0), j0 = Math.max(-k, 0), n = Math.min(nx - i0, ny - j0);
      const cx = -w / 2 + (i0 + n / 2) * cw, cy = -h / 2 + (j0 + n / 2) * ch;
      parts.push(bx(n * len, 0.020, 0.050, cx, cy, 0, 0, 0, a), bx(n * len, 0.020, 0.050, -cx, cy, 0, 0, 0, -a));
    }
    merger.add(parent, material, mergeGeos(parts), place([x, y, z], [0, rotY, 0]));
  }

  function rail(parent, len, x, y, z, rotY, { r = 0.026, posts = 0, drop = 0.2 } = {}) {
    const parts = [at(new T.CylinderGeometry(r, r, len, 8), 0, 0, 0, 0, 0, Math.PI / 2)];
    for (let i = 0; i <= posts; i++) parts.push(at(new T.CylinderGeometry(0.014, 0.014, drop, 6, 1, true), -len / 2 + 0.05 + (len - 0.1) * i / Math.max(1, posts), -drop / 2, 0));
    merger.add(parent, steel, mergeGeos(parts), place([x, y, z], [0, rotY, 0]));
  }

  // a, b: hai đầu mép vế thang (toạ độ mặt bậc). Dựng tay vịn + con song.
  function stairRail(parent, a, b, n = 10) {
    const parts = [forge.rod([a[0], a[1] + 0.92, a[2]], [b[0], b[1] + 0.92, b[2]], 0.028, 8).toNonIndexed()];
    parts.push(forge.rod([a[0], a[1] + 0.16, a[2]], [b[0], b[1] + 0.16, b[2]], 0.014, 6).toNonIndexed());
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
      const end = i === 0 || i === n;
      parts.push(at(new T.CylinderGeometry(end ? 0.024 : 0.010, end ? 0.024 : 0.010, end ? 0.98 : 0.78, 6, 1, true), x, y + (end ? 0.45 : 0.54), z));
    }
    merger.add(parent, steel, mergeGeos(parts));
  }

  // Bản bê tông nghiêng đỡ dưới bậc thang.
  function stairSlab(parent, material, a, b, width, thick = 0.13) {
    const A = V(...a), B = V(...b), len = A.distanceTo(B), dir = B.clone().sub(A).normalize();
    const lateral = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(lateral).normalize();
    const M = new T.Matrix4().makeBasis(lateral, up, dir).setPosition((A.x + B.x) / 2, (A.y + B.y) / 2 - thick / 2 - 0.17, (A.z + B.z) / 2);
    merger.add(parent, material, new T.BoxGeometry(width, thick, len + 0.1), M);
  }

  // ---------------------------------------------------------------------------
  // QUẠT TRẦN: cánh quay trong vertex shader
  // ---------------------------------------------------------------------------
  const fanSpin = { value: 0 };
  const fanMat = kit.paintMaterial();
  chainOnBeforeCompile(fanMat, 'fan-spin-v1', shader => {
    shader.uniforms.uFanSpin = fanSpin;
    shader.vertexShader = 'uniform float uFanSpin;\nmat2 fanRot(){float a=uFanSpin;\n#ifdef USE_INSTANCING\na+=instanceMatrix[3].x*1.7+instanceMatrix[3].z;\n#endif\nreturn mat2(cos(a),-sin(a),sin(a),cos(a));}\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.xz=fanRot()*objectNormal.xz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz=fanRot()*transformed.xz;');
  });
  const fans = new Map();
  function fanGeometry() {
    const b = kit.Batch('fan'), body = 0xe6ece6, blade = 0x7fb39a;
    b.cyl(0.013, 0.20, 0xb9c1bd, 0, 0.12, 0, { rough: 0.35, metal: 0.6, n: 8 });
    b.add(lathe([[0, 0.205], [0.052, 0.200], [0.060, 0.172], [0.018, 0.160], [0, 0.160]].reverse(), 14, { axis: 'y' }), body, { rough: 0.4 });
    b.add(lathe([[0, -0.052], [0.060, -0.050], [0.105, -0.030], [0.112, 0.006], [0.098, 0.034], [0.040, 0.050], [0, 0.052]], 18, { axis: 'y' }), body, { rough: 0.35 });
    b.add(new T.TorusGeometry(0.108, 0.006, 5, 22).rotateX(Math.PI / 2), 0xcaa24a, { p: [0, -0.012, 0], rough: 0.3, metal: 0.8 });
    for (let i = 0; i < 3; i++) b.at(null, [0, i * Math.PI * 2 / 3, 0], 1, () => {
      b.box(0.17, 0.006, 0.030, 0xb9c1bd, 0.18, -0.010, 0, { rough: 0.35, metal: 0.6 });
      const sh = new T.Shape(); sh.moveTo(0, -0.045); sh.lineTo(0.62, -0.068); sh.quadraticCurveTo(0.665, 0, 0.62, 0.068); sh.lineTo(0, 0.045); sh.closePath();
      const g = new T.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2 + 0.20);
      b.add(g, blade, { p: [0.20, -0.010, 0], rough: 0.42 });
    });
    return b;
  }
  const fan = (parent, x, y, z) => { if (!fans.has(parent)) fans.set(parent, []); fans.get(parent).push(new T.Matrix4().makeTranslation(x, y, z)); };

  function flush() {
    merger.flush({ cast: m => m !== glass });
    if (fans.size) {
      const g = fanGeometry();
      for (const [parent, list] of fans) g.instanced(list, parent, { cast: false, material: fanMat });
      fans.clear();
    }
  }

  return {
    unit: { deskTop, deskLeg, benchTop, benchLeg, podium, teacherDesk, chair, boardFrame, baluster, pillar, stairStep, lampTube, relief },
    window, door, arch, breeze, rail, stairRail, stairSlab, fan, flush, merger, spin(dt) { fanSpin.value = (fanSpin.value + dt * 9) % 628.318; }
  };
}
