// =============================================================================
// CAMPUS LANDMARKS - Tháp Tri thức và đài phun nước hoa sen
//   Dựng theo ảnh khánh thành 10/2025: thân tháp 12 cuốn sách phủ đồng nhũ xếp xoắn,
//   bảng đá đen khắc danh ngôn, hộp đồng hồ 4 mặt; bể tròn ốp gạch trắng, sen trắng
//   giữa bể, bồn hoa viền gạch đứng chừa 4 lối vào.
// =============================================================================
import { mulberry } from '/item-forge-core.js';
import { SANS } from '/type.js';

const { PI, sin, cos } = Math;

const QUOTES = [
  ['THIÊN TÀI LÀ 1% CẢM HỨNG', 'VÀ 99% MỒ HÔI', 'EDISON'], ['HỌC MÀ KHÔNG SUY NGHĨ', 'THÌ VÔ ÍCH', 'KHỔNG TỬ'],
  ['MỘT CHỮ NHÂN LÀ CHỮ TƯƠNG SINH', 'MỘT CHỮ HÒA...', 'NGUYỄN TRÃI'], ['HIỀN TÀI LÀ', 'NGUYÊN KHÍ QUỐC GIA', 'THÂN NHÂN TRUNG'],
  ['TIÊN HỌC LỄ', 'HẬU HỌC VĂN'], ['HỌC, HỌC NỮA,', 'HỌC MÃI', 'V.I. LÊNIN'], ['ĐI MỘT NGÀY ĐÀNG', 'HỌC MỘT SÀNG KHÔN'],
  ['KHÔNG THẦY', 'ĐỐ MÀY LÀM NÊN'], ['UỐNG NƯỚC NHỚ NGUỒN', 'TÔN SƯ TRỌNG ĐẠO'], ['RÈN ĐỨC LUYỆN TÀI', 'VÌ NGÀY MAI LẬP NGHIỆP'],
  ['TRƯỜNG THPT NGUYỄN TRÃI', 'CHUẨN QUỐC GIA'], ['60 NĂM', '1965 - 2025']
];

// ---------------------------------------------------------------------------
// THÁP TRI THỨC (gốc đặt tại chân bệ, tâm đồng hồ y = 6.72)
// ---------------------------------------------------------------------------
export function createClockTower(T, { scene, kit, mats, signage, x = 0, z = 9.6 }) {
  const { S, forge } = kit, { prism, lathe } = forge, M = kit.Merger(), b = kit.Batch('clock_tower');
  const g = new T.Group(); g.name = 'clock_tower'; g.position.set(x, 0, z); scene.add(g);
  const DARK = 0x14171b, GOLD = { rough: 0.34, metal: 0.88 };
  const frustum = (w0, w1, h) => { const q = new T.CylinderGeometry(w1 * Math.SQRT1_2, w0 * Math.SQRT1_2, h, 4, 1).toNonIndexed(); q.rotateY(PI / 4); q.computeVertexNormals(); return forge.boxUV(q, 0.8); };

  // Bệ granite đen 3 cấp, mặt trước và sau khắc tên tháp
  const slab = (w, h, d, y, r = 0.02) => M.add(g, mats.jet, forge.boxUV(forge.rbox(w, h, d, r, 2), 0.7), [0, y, 0]);
  slab(2.94, 0.26, 2.94, 0.13, 0.03); slab(2.30, 0.68, 2.30, 0.60); slab(2.52, 0.13, 2.52, 1.005, 0.035);
  for (const k of [1, -1]) {
    signage.panel('thap_ten', 2.10, 0.56, (c, W, H) => {
      c.fillStyle = '#121519'; c.fillRect(0, 0, W, H);
      const f = c.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#ffe9a6'); f.addColorStop(0.5, '#e2b04a'); f.addColorStop(1, '#c48a2c');
      kit.fitText(c, 'THÁP TRI THỨC', W / 2, H * 0.40, W * 0.90, H * 0.50, { weight: 900, fill: f });
      kit.fitText(c, 'HOÀN THÀNH THÁNG 10/2025', W / 2, H * 0.80, W * 0.78, H * 0.19, { weight: 700, fill: f });
    }, g, [0, 0.62, k * 1.152], [0, k > 0 ? 0 : PI, 0], 300);
    // Bia đá trắng ghi công, dựng nghiêng trước bệ
    b.at([0, 0.27, k * 1.36], [0, k > 0 ? 0 : PI, 0], 1, () => b.rbox(1.70, 0.40, 0.035, 0.008, 0xeeece4, 0, 0.185, 0, { r: [-0.42, 0, 0], rough: 0.22 }).box(1.74, 0.03, 0.20, 0xd8d3c6, 0, 0.012, 0.02, { rough: 0.35 }));
    signage.panel('thap_bia', 1.62, 0.36, (c, W, H) => {
      c.fillStyle = '#f0eee6'; c.fillRect(0, 0, W, H);
      kit.fitText(c, 'CÔNG TRÌNH KỶ NIỆM 60 NĂM THÀNH LẬP TRƯỜNG', W / 2, H * 0.17, W * 0.94, H * 0.17, { weight: 800, fill: '#22262c' });
      kit.fitText(c, 'Ghi nhận tấm lòng của các thế hệ thầy cô giáo và cựu học sinh', W / 2, H * 0.36, W * 0.92, H * 0.12, { weight: 600, fill: '#3a4048' });
      c.fillStyle = '#7d8289';
      for (let q = 0; q < 2; q++) for (let i = 0; i < 5; i++) c.fillRect(W * (0.07 + q * 0.46), H * (0.50 + i * 0.095), W * (0.40 - ((i * 7 + q * 3) % 5) * 0.022), H * 0.035);
    }, g, [0, 0.462, k * (1.36 + 0.019)], [k > 0 ? -0.42 : 0.42, k > 0 ? 0 : PI, 0], 420);
  }

  // Sách: bìa trên, bìa dưới, ruột giấy có rãnh, gáy tròn
  const R = 0.62, L = 0.84, H = 0.352, Y0 = 1.07;
  const outline = (r, l, n = 18) => [...Array.from({ length: n + 1 }, (_, i) => { const a = PI / 2 + i * PI / n; return [cos(a) * r, sin(a) * r]; }), [l, -r], [l, r]];
  const flatBook = (r, l, h, bevel = 0.004) => prism(outline(r, l), h, bevel, { seg: 1 }).rotateX(-PI / 2);
  const cover = forge.boxUV(flatBook(R + 0.012, L, 0.040), 1.1), leafA = forge.boxUV(flatBook(R - 0.028, L - 0.045, 0.019, 0), 1.1), leafB = forge.boxUV(flatBook(R - 0.040, L - 0.058, 0.019, 0), 1.1);
  const spine = forge.boxUV(prism([...outline(R + 0.012, 0).slice(0, 19), ...outline(R - 0.05, 0).slice(0, 19).reverse()], H - 0.012, 0.004, { seg: 1 }).rotateX(-PI / 2), 1.1);
  const turns = [0.16, -0.05, -0.32, -0.62, -1.05, -1.62, -2.24, -2.88, -3.55, -4.35, -5.20, -5.98];
  turns.forEach((turn, i) => {
    const y = Y0 + i * H, rot = -PI / 2 + turn, mat = i % 3 === 1 ? mats.goldDark : mats.gold;
    const at = (geo, m, dy) => M.add(g, m, geo, [0, y + dy, 0], [0, rot, 0]);
    at(cover, mat, 0.022); at(cover, mat, H - 0.022); at(spine, mat, H / 2);
    for (let k = 0; k < 14; k++) at(k % 2 ? leafB : leafA, mats.gold, 0.052 + k * 0.0191);
    // Bảng đá đen ở mép sách
    b.at([0, y + H / 2, 0], [0, rot, 0], 1, () => b.rbox(0.030, H - 0.075, R * 1.86, 0.004, DARK, L - 0.012, 0, 0, { rough: 0.16, metal: 0.1 }));
    const q = QUOTES[i], px = L + 0.0045;
    signage.panel('sach' + i, R * 1.80, H - 0.095, (c, W, h) => {
      c.fillStyle = '#12161b'; c.fillRect(0, 0, W, h); c.strokeStyle = 'rgba(224,184,101,.75)'; c.lineWidth = Math.max(1.5, h * 0.02); c.strokeRect(h * 0.06, h * 0.06, W - h * 0.12, h * 0.88);
      kit.fitText(c, q[0], W / 2, h * (q[2] ? 0.27 : 0.33), W * 0.90, h * 0.27, { weight: 800, fill: '#ffe2a0' });
      kit.fitText(c, q[1], W / 2, h * (q[2] ? 0.54 : 0.67), W * 0.90, h * 0.27, { weight: 800, fill: '#ffe2a0' });
      if (q[2]) kit.fitText(c, q[2], W * 0.93, h * 0.80, W * 0.5, h * 0.17, { weight: 600, fill: '#d9b468', align: 'right' });
    }, g, [cos(rot) * px, y + H / 2, -sin(rot) * px], [0, rot + PI / 2, 0], 430);
  });

  // Hộp đồng hồ: khung đồng nhũ vuông thành, 4 mặt đen thụt sâu, mũ nón cụt bên trên
  const cy = 6.72, A = 2.22, F = 0.25, h2 = A / 2, bar = (w, h, d, px, py, pz) => M.add(g, mats.gold, forge.boxUV(forge.rbox(w, h, d, 0.014, 1), 1.0), [px, py, pz]);
  M.add(g, mats.goldDark, frustum(1.42, A - 0.02, 0.34), [0, cy - h2 - 0.168, 0]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(F, A, F, sx * (h2 - F / 2), cy, sz * (h2 - F / 2));
  for (const sy of [-1, 1]) for (const k of [-1, 1]) { bar(A - F * 2 + 0.01, F, F, 0, cy + sy * (h2 - F / 2), k * (h2 - F / 2)); bar(F, F, A - F * 2 + 0.01, k * (h2 - F / 2), cy + sy * (h2 - F / 2), 0); }
  b.box(A - 0.20, A - 0.06, A - 0.20, 0x171b22, 0, cy, 0, { rough: 0.30, metal: 0.15 });
  M.add(g, mats.goldDark, forge.boxUV(new T.BoxGeometry(1.50, 0.22, 1.50), 1), [0, cy + h2 + 0.11, 0]);
  M.add(g, mats.gold, frustum(1.92, 2.34, 0.26), [0, cy + h2 + 0.35, 0]);
  M.add(g, mats.gold, forge.boxUV(forge.rbox(2.38, 0.07, 2.38, 0.015, 1), 1), [0, cy + h2 + 0.515, 0]);

  const dialMap = dialTexture(T, signage.atlas.map.anisotropy);
  const dialMat = new T.MeshStandardMaterial({ map: dialMap, emissive: 0xffe4a8, emissiveMap: dialMap, emissiveIntensity: 0.06, roughness: 0.28 });
  const bezel = lathe([[0.692, 0], [0.692, 0.040], [0.712, 0.066, 1], [0.742, 0.078, 1], [0.772, 0.066, 1], [0.788, 0.040], [0.812, 0.040], [0.820, 0.026], [0.820, 0]].reverse(), 72, { axis: 'z', hard: false });
  const hand = { rough: 0.35, metal: 0.55 }, hands = [];
  // Kim giờ đầu bích, kim phút lá liễu, kim giây có đối trọng
  const shape = {
    h: () => kit.Batch('hand_h').add(prism([[-0.022, -0.10], [0.022, -0.10], [0.016, 0.20], [0.062, 0.27], [0.050, 0.315], [0.014, 0.33], [0, 0.42], [-0.014, 0.33], [-0.050, 0.315], [-0.062, 0.27], [-0.016, 0.20]], 0.012, 0.002, { seg: 1 }), 0x10222c, hand),
    m: () => kit.Batch('hand_m').add(prism([[-0.020, -0.13], [0.020, -0.13], [0.012, 0.10], [0.032, 0.30], [0.010, 0.56], [0, 0.60], [-0.010, 0.56], [-0.032, 0.30], [-0.012, 0.10]], 0.011, 0.002, { seg: 1 }), 0x10222c, hand),
    s: () => kit.Batch('hand_s').add(prism([[-0.012, -0.20], [0.012, -0.20], [0.0035, 0.60], [-0.0035, 0.60]], 0.008, 0.001, { seg: 1 }), 0xc3221d, { rough: 0.4 }).add(S.torus(0.030, 0.008, 18, 6), 0xc3221d, { p: [0, -0.17, 0], rough: 0.4 })
  };
  for (const rot of [0, PI, PI / 2, -PI / 2]) {
    const nx = sin(rot), nz = cos(rot), d = h2 - 0.096;
    M.add(g, dialMat, new T.CircleGeometry(0.70, 64), [nx * d, cy, nz * d], [0, rot, 0]);
    M.add(g, mats.gold, bezel, [nx * (d - 0.012), cy, nz * (d - 0.012)], [0, rot, 0]);
    b.at([nx * d, cy, nz * d], [0, rot, 0], 1, () => { for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(S.ball(0.030, 12, 8), 0xb99258, { p: [u * 0.76, v * 0.76, 0], s: [1, 1, 0.6], ...GOLD }); b.add(S.ball(0.045, 14, 10), 0xc79f61, { p: [0, 0, 0.064], s: [1, 1, 0.6], ...GOLD }); });
    const face = new T.Group(); face.position.set(nx * d, cy, nz * d); face.rotation.y = rot; g.add(face);
    const pivot = (k, depth) => { const p = new T.Group(); p.position.z = depth; shape[k]().build(p, { cast: false, raycast: false }); face.add(p); return p; };
    hands.push({ hPivot: pivot('h', 0.026), mPivot: pivot('m', 0.042), sPivot: pivot('s', 0.055) });
  }
  M.flush(); b.build(g, { cast: true });
  return { group: g, clockDialMat: dialMat, clockHands: hands };
}

function dialTexture(T, aniso) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true }), m = S / 2, r = S / 2;
  const g = x.createRadialGradient(m, m, r * 0.1, m, m, r); g.addColorStop(0, '#fffaea'); g.addColorStop(0.78, '#f5e9c8'); g.addColorStop(1, '#dcc68f');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const ring = (q, w, col = '#17323b') => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(m, m, r * q, 0, 7); x.stroke(); };
  ring(0.965, 7); ring(0.885, 3); ring(0.585, 3); ring(0.565, 1.5, '#b08a4a');
  x.strokeStyle = '#17323b';
  for (let i = 0; i < 60; i++) { const a = i * PI / 30, big = i % 5 === 0; x.lineWidth = big ? 11 : 4; x.beginPath(); x.moveTo(m + sin(a) * r * 0.895, m - cos(a) * r * 0.895); x.lineTo(m + sin(a) * r * 0.955, m - cos(a) * r * 0.955); x.stroke(); }
  x.fillStyle = '#17323b'; x.textAlign = 'center'; x.textBaseline = 'middle';
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => {
    x.save(); x.translate(m + sin(i * PI / 6) * r * 0.735, m - cos(i * PI / 6) * r * 0.735); x.rotate(i * PI / 6); x.scale(t.length > 3 ? 0.72 : 0.86, 1.25);
    x.font = `700 ${Math.round(S * 0.098)}px Georgia, "Times New Roman", serif`; x.fillText(t, 0, 0); x.restore();
  });
  // Biểu trưng 60 năm
  x.font = `900 ${Math.round(S * 0.17)}px ${SANS}`; x.lineWidth = 10;
  x.fillStyle = '#c9282b'; x.fillText('6', m - S * 0.050, m - S * 0.015); x.fillStyle = '#1b7f74'; x.fillText('0', m + S * 0.050, m - S * 0.015);
  x.fillStyle = '#1d4f8f'; x.font = `800 ${Math.round(S * 0.031)}px ${SANS}`; x.fillText('THPT NGUYỄN TRÃI', m, m + S * 0.100); x.fillText('1965 - 2025', m, m - S * 0.125);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = aniso || 8;
  // Mặt tròn dùng UV của CircleGeometry nên góc vuông ngoài viền không lộ ra
  return t;
}

// ---------------------------------------------------------------------------
// ĐÀI PHUN NƯỚC (tâm bể tại x, z; mặt nước y = 0.52)
// ---------------------------------------------------------------------------
export function createFountain(T, { scene, kit, mats, flora, x = 0, z = 16.5 }) {
  const { S, V, forge } = kit, { lathe } = forge, M = kit.Merger(), b = kit.Batch('fountain'), rnd = mulberry(1650);
  const g = new T.Group(); g.name = 'fountain'; g.position.set(x, 0, z); scene.add(g);
  const spin = (geo, r, k) => { const u = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * Math.round(2 * PI * r * k), p.getY(i) * k + Math.hypot(p.getX(i), p.getZ(i)) * k); return geo; };

  // Thành bể đá rửa hồng, mặt ốp gạch trắng, lòng bể gạch men
  M.add(g, mats.pink, spin(lathe([[4.02, 0], [4.02, 0.055], [3.97, 0.090, 1], [3.93, 0.120], [3.93, 0.420], [3.965, 0.455, 1], [4.01, 0.470], [4.03, 0.485]], 96, { axis: 'y' }), 4, 1.2));
  M.add(g, mats.whiteTile, spin(lathe([[4.03, 0.485], [4.045, 0.500, 1], [4.050, 0.525, 1], [4.040, 0.550, 1], [4.015, 0.562], [3.715, 0.562], [3.695, 0.552, 1], [3.690, 0.535], [3.690, 0.10]], 96, { axis: 'y' }), 4, 3.2));

  // Bồn hoa: gạch đứng từng viên, chừa 4 lối ở 4 hướng
  const GAP = 0.135, ro = 4.80, soil = 0x46352a, brick = [0xa8502f, 0xb75a36, 0x9c4527, 0xc0653f, 0xad5531], tone = () => brick[Math.floor(rnd() * brick.length)];
  for (let q = 0; q < 4; q++) {
    const a0 = q * PI / 2 + GAP, a1 = (q + 1) * PI / 2 - GAP, n = Math.round((a1 - a0) * ro / 0.116);
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; b.rbox(0.104, 0.245 + rnd() * 0.006, 0.075, 0.006, tone(), cos(a) * ro, 0.120, sin(a) * ro, { r: [0, PI / 2 - a, 0], rough: 0.88 }); }
    b.add(new T.RingGeometry(ro - 0.045, ro + 0.03, 36, 1, a0, a1 - a0).rotateX(PI / 2), 0x8f8377, { p: [0, 0.205, 0], rough: 1, flip: true });
    for (const a of [a0, a1]) for (let k = 0; k < 6; k++) { const r = 4.09 + k * 0.118; b.rbox(0.104, 0.245 + rnd() * 0.006, 0.075, 0.006, tone(), cos(a) * r, 0.120, sin(a) * r, { r: [0, -a, 0], rough: 0.88 }); }
    const ring = new T.RingGeometry(3.98, ro, 36, 1, a0, a1 - a0).rotateX(PI / 2);
    b.add(ring, soil, { p: [0, 0.165, 0], rough: 1, flip: true });
    // Hàng cây ngâu cắt thấp, điểm hoa
    const m = 15;
    for (let i = 0; i < m; i++) {
      const a = a0 + 0.055 + (a1 - a0 - 0.11) * (i + 0.5) / m, r = 4.40 + sin(i * 2.3) * 0.03;
      if (Math.abs(a - (a0 + a1) / 2) < 0.10) continue;
      flora.bush(x + cos(a) * r, 0.36 + (i % 3) * 0.015, z + sin(a) * r, [0.31, 0.24, 0.31], i % 5 === 2 ? ['white', 'broadLight', 'hedge'] : i % 7 === 4 ? ['pink', 'broadLight', 'hedge'] : ['broadLight', 'broadLight', 'hedge'], { n: 20, size: 0.25, seed: 200 + q * 20 + i });
    }
    const c = (a0 + a1) / 2;
    flora.cypress(x + cos(c) * 4.40, 0.16, z + sin(c) * 4.40, 1.95 + (q % 2) * 0.12, 0.42, 40 + q);
  }

  // Hoa sen trắng: 3 lớp cánh cong, đài sen vàng
  const petal = (len, wid, rise, open, curl) => {
    const nu = 7, nv = 10, geo = new T.PlaneGeometry(1, 1, nu, nv), P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const t = P.getY(i) + 0.5, q = P.getX(i) * 2, w = wid * Math.pow(sin(Math.min(1, t * 0.94 + 0.06) * PI), 0.62) * (1 - 0.25 * t);
      const out = open * len * (t - curl * t * t * t), up = rise * len * Math.pow(t, 1.35), cup = 0.34 * wid * q * q;
      P.setXYZ(i, q * w * 0.5, up + cup * 0.55, out - cup * 0.75);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const glaze = { rough: 0.20 }, layers = [[10, petal(1.12, 0.56, 0.42, 0.98, 0.12), 0.24, 0.56, 0xf2f1ec, 0], [9, petal(0.92, 0.48, 0.70, 0.72, 0.18), 0.17, 0.62, 0xf8f6f1, 0.33], [7, petal(0.68, 0.38, 0.92, 0.42, 0.25), 0.10, 0.70, 0xfdfbf6, 0.62]];
  for (const [n, geo, r, y, hex, off] of layers) for (let i = 0; i < n; i++) { const a = (i + off) / n * PI * 2, o = { p: [sin(a) * r, y, cos(a) * r], r: [0, a, 0], ...glaze }; b.add(geo, hex, o).add(geo, 0xe9e2dc, { ...o, flip: true }); }
  b.add(lathe([[0.10, 0], [0.12, 0.06, 1], [0.17, 0.16, 1], [0.185, 0.19, 1], [0.165, 0.205, 1], [0, 0.205]], 22, { axis: 'y' }), 0xd9b04a, { p: [0, 0.92, 0], rough: 0.4, metal: 0.2 });
  for (let i = 0; i < 10; i++) { const a = i * 2.39996, r = 0.045 * Math.sqrt(i); b.cyl(0.011, 0.012, 0x8d6a22, cos(a) * r, 1.128, sin(a) * r, { n: 7 }); }
  b.add(lathe([[0.46, 0], [0.42, 0.12, 1], [0.24, 0.24, 1], [0.16, 0.36, 1]], 26, { axis: 'y', hard: false }), 0xe9e6de, { p: [0, 0.34, 0], ...glaze });
  // Vòng ống phun và đèn âm nước
  b.add(S.torus(2.32, 0.020, 72, 6), 0x9aa3ab, { p: [0, 0.505, 0], r: [PI / 2, 0, 0], rough: 0.3, metal: 0.85 });
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * PI / 4; b.cyl(0.075, 0.03, 0x4b5258, cos(a) * 3.10, 0.528, sin(a) * 3.10, { n: 14, rough: 0.35, metal: 0.7 }).cyl(0.058, 0.006, 0xaef2ee, cos(a) * 3.10, 0.546, sin(a) * 3.10, { n: 14, glow: 3.4, rough: 0.1 }); }

  const waterMat = new T.MeshStandardMaterial({ color: 0x4b9b95, roughness: 0.22, metalness: 0.06 });
  const water = new T.Mesh(new T.CircleGeometry(3.76, 72), waterMat);
  water.rotation.x = -PI / 2; water.position.y = 0.52; water.receiveShadow = true; g.add(water);
  M.flush(); b.build(g, { cast: true });

  // Chậu đá bát giác trồng hoa giấy uốn thế trước bể
  flora.bonsai(x, 0, z + 5.02, { s: 1, seed: 7 });
  return { group: g, water, waterMat };
}
