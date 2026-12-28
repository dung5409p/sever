// =============================================================================
// FPV RIGS - buồng lái siêu xe, khoang pháo thủ và cánh tay cho góc nhìn thứ nhất
//   createHand : bàn tay thật (fpv-hand.js) khép quanh vật nằm ở gốc tọa độ, trục vật dọc theo Y,
//                nên đặt root đúng vào trục vật cầm là tay ôm khớp vật đó.
// =============================================================================
import { avatarDefaults, skinTones, normalizeAvatar } from '/student.js';
import { SANS } from '/type.js';
import { createArms } from '/fpv-hand.js';

const PI = Math.PI;

const validHex = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '');
function shadeHex(hex, amt) {
  const h = validHex(hex);
  if (!h) return hex;
  const n = parseInt(h.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(c + (amt >= 0 ? (255 - c) * amt : c * amt))));
  return '#' + ((1 << 24) | (f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).slice(1);
}
// Tay áo theo từng bộ đồng phục, cùng màu với bộ đồ của nhân vật (student-model.js)
function sleeveOf(uniform, topColor = '') {
  const c = validHex(topColor);
  if (uniform === 'jacket') return { style: 'knit', top: c || '#f2f4f7', trim: c ? shadeHex(c, -0.34) : '#7a1f35', bands: true };
  if (uniform === 'hoodie') return { style: 'knit', top: c || '#355c7d' };
  if (uniform === 'aodai') return { style: 'slim', top: c || '#f5f7fb' };
  if (uniform === 'sport') return { style: 'bare', top: '#ffffff' };
  return { style: 'shirt', top: uniform === 'vest' ? '#f3f5f8' : c || '#f3f5f8' };
}

export function createFpvRigs(T, models) {
  const { forge: F, M } = models;
  const { Kit, V, rbox, lathe, cyl, pipe, side, prism, smoothShape, loft, tube, rod, torus, ball, surface, maps, once } = F;
  const plain = (name, color, extra = {}) => once('fpv.' + name, () => surface(name, null, { color, roughness: 0.6, metalness: 0, ...extra }));

  const arms = createArms(T, { ...F, M });
  function setAppearance(avatar) {
    const a = normalizeAvatar(avatar);
    arms.dress({ tone: skinTones[a.skin] || skinTones[avatarDefaults.skin] || '#ffd9c3', ...sleeveOf(a.uniform, a.topColor) });
  }
  // rx, rz: nửa bề ngang (phía lòng bàn tay) và nửa bề sâu của vật; ball: vật là quả cầu bán kính rx; up: nửa chiều dài vật
  const createHand = (hand, { rx = 0.018, rz = 0.018, ball: round = false, up = 9, ...pose } = {}) => arms.createArm(hand, { rx, rz, ball: round, up }, pose);

  // ===========================================================================
  // BUỒNG LÁI SIÊU XE
  // ===========================================================================
  function createCockpit(paintHex) {
    const rig = new T.Group();
    rig.name = 'fpv_rig_lambo';
    const suede = once('fpv.suede', () => surface('suede', maps.leather(), { color: 0x24272e, metalness: 0, normal: 0.5, roughness: 1.35 }));
    const carbon = once('m.carbon', () => surface('carbon', maps.carbon(), { physical: true, normal: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 }));
    const alloy = M.chrome();
    const paint = surface('dash_paint', null, { physical: true, color: paintHex, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
    const stitch = plain('stitch', 0xd6a52c, { roughness: 0.7 });

    const D = Kit('dash', 7), C = Kit('dash_carbon', 26);
    // Táp-lô liền khối bo cong + chỉ khâu
    D.add(suede, side([[-0.30, -0.10], [-0.34, 0.015], [-0.22, 0.060], [-0.05, 0.052], [0.02, 0.020], [0.03, -0.10]], 1.70, 0.012, { seg: 3 }), 0, -0.268, -0.50);
    D.add(stitch, rod([-0.80, 0, 0], [0.80, 0, 0], 0.0011, 5), 0, -0.2125, -0.560);
    D.add(paint, side([[-0.10, 0], [-0.06, 0.020], [0.05, 0.020], [0.08, 0]], 1.60, 0.006), 0, -0.232, -0.80);
    // Nắp che cụm đồng hồ
    C.add(carbon, loft(Array.from({ length: 25 }, (_, i) => { const a = PI * (i / 24); return { p: [Math.cos(a) * 0.158, -0.205 + Math.sin(a) * 0.100, -0.550], w: 0.009, h: 0.110, n: 4 }; }), 12, { up: [0, 0, 1] }));
    D.add(M.dark(), prism(smoothShape([[-0.160, -0.04], [-0.158, 0.03], [-0.09, 0.076], [0, 0.088], [0.09, 0.076], [0.158, 0.03], [0.160, -0.04]]), 0.006, 0.001), 0, -0.205, -0.572, 0, 0, 0, { scale: [0.96, 1, 1] });
    // Cửa gió tuabin
    for (const x of [-0.345, 0.345, 0.475]) {
      D.add(alloy, torus(0.037, 0.0038, 34, 8), x, -0.240, -0.466, -0.25);
      D.add(M.dark(), cyl(0.034, 0.01, 26), x, -0.241, -0.478, -0.25);
      for (let k = 0; k < 7; k++) { const a = k / 7 * PI * 2; D.add(alloy, rbox(0.005, 0.030, 0.003, 0.001, 1), x - Math.sin(a) * 0.018, -0.240 + Math.cos(a) * 0.018, -0.470, 0, 0, a); }
    }
    // Cụm điều khiển trung tâm
    C.add(carbon, side([[-0.07, -0.16], [-0.06, 0.03], [0.02, -0.01], [0.10, -0.16]], 0.15, 0.010), 0.300, -0.335, -0.430);
    for (let i = 0; i < 4; i++) D.add(alloy, rbox(0.022, 0.009, 0.020, 0.003), 0.250 + i * 0.033, -0.330, -0.412, 0.55);
    D.add(plain('startcap', 0xc21820, { roughness: 0.25 }), rbox(0.036, 0.012, 0.030, 0.005), 0.300, -0.352, -0.372, 0.75);
    // Trụ A + viền trần + gương chiếu hậu
    for (const s of [-1, 1]) D.add(suede, loft([{ p: [s * 0.665, -0.27, -0.64], w: 0.050, h: 0.060, n: 3 }, { p: [s * 0.535, 0.06, -0.54], w: 0.042, h: 0.046, n: 3 }, { p: [s * 0.405, 0.300, -0.42], w: 0.040, h: 0.046, n: 3 }], 14, { refine: 4, up: [0, 0, 1] }));
    D.add(suede, side([[-0.44, 0.232], [-0.42, 0.262], [-0.05, 0.300], [-0.05, 0.270]], 1.40, 0.008), 0, 0, 0);
    C.add(carbon, rbox(0.180, 0.048, 0.020, 0.009), 0, 0.196, -0.450, 0.12);
    D.add(once('fpv.mirror', () => surface('mirror', null, { color: 0x59626b, roughness: 0.10, metalness: 1, envMapIntensity: 1.4 })), rbox(0.167, 0.037, 0.004, 0.0018), 0, 0.196, -0.4385, 0.12);
    D.add(M.dark(), rod([0, 0.214, -0.46], [0, 0.262, -0.44], 0.005, 8));
    rig.add(D.build({ cast: false, receive: false }), C.build({ cast: false, receive: false }));
    // Mặt gương thật: ảnh phía sau xe do rear-mirror.js vẽ; máy yếu thì để trống, thấy lớp kim loại bên dưới
    const glass = new T.Mesh(new T.PlaneGeometry(0.163, 0.0335), new T.MeshBasicMaterial({ name: 'rear_glass', color: 0xd6dde2, map: F.texture(F.canvas(2, 2), { repeat: false }) }));
    glass.position.set(0, 0.1963, -0.4361); glass.rotation.x = 0.12; glass.visible = false;
    rig.add(glass);

    // Màn hình đồng hồ số vẽ bằng canvas, chỉ vẽ lại khi số liệu đổi
    const c = F.canvas(512, 256), g = c.getContext('2d'), tex = F.texture(c, { repeat: false });
    const screen = new T.Mesh(new T.PlaneGeometry(0.262, 0.131), new T.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: true, color: new T.Color(1.15, 1.15, 1.15) }));
    screen.position.set(0, -0.178, -0.5665);
    rig.add(screen);
    let last = '';
    function drawCluster(kmh, rpm, nitro) {
      const key = `${kmh}|${Math.round(rpm * 40)}|${nitro}`;
      if (key === last) return;
      last = key;
      g.clearRect(0, 0, 512, 256);
      g.lineCap = 'butt';
      const cx = 256, cy = 196, a0 = PI * 1.02, a1 = PI * 1.98, accent = nitro ? '#5df2ff' : '#ffb21e';
      for (let i = 0; i < 48; i++) {
        const t = i / 47, a = a0 + (a1 - a0) * t, lit = t <= rpm;
        g.strokeStyle = lit ? (t > 0.82 ? '#ff3b30' : nitro ? '#5df2ff' : t > 0.6 ? '#ffb21e' : '#e9f4ff') : 'rgba(120,150,180,0.22)';
        g.lineWidth = 8; g.beginPath(); g.moveTo(cx + Math.cos(a) * 150, cy + Math.sin(a) * 150); g.lineTo(cx + Math.cos(a) * 178, cy + Math.sin(a) * 178); g.stroke();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
      g.font = 'italic 900 92px ' + SANS; g.fillText(String(kmh), cx, cy - 58);
      g.font = '700 21px ' + SANS; g.fillStyle = '#9fb6cc'; g.fillText('KM/H', cx, cy - 2);
      g.fillStyle = accent; g.font = '900 24px ' + SANS; g.fillText(nitro ? 'NITRO' : 'SPORT', cx, cy + 32);
      g.fillStyle = '#e9f4ff'; g.font = '900 44px ' + SANS; g.fillText(kmh < 1 ? 'N' : String(Math.min(7, 1 + Math.floor(kmh / 26))), 62, 214);
      g.font = '700 16px ' + SANS; g.fillStyle = '#9fb6cc'; g.fillText('SỐ', 62, 180); g.fillText('NT-1965', 452, 180);
      g.strokeStyle = accent; g.lineWidth = 5; g.beginPath(); g.moveTo(414, 212); g.lineTo(490, 212); g.stroke();
      tex.needsUpdate = true;
    }
    drawCluster(0, 0.08, false);

    // Vô lăng đáy phẳng: vành loft bọc da lộn, nan hợp kim, lẫy số carbon
    const column = new T.Group();
    column.position.set(0, -0.222, -0.418);
    column.rotation.x = -0.36;
    rig.add(column);
    const wheel = new T.Group();
    column.add(wheel);
    const W = Kit('steering', 22), R = 0.152, rim = [];
    for (let i = 0; i < 40; i++) { const a = i / 40 * PI * 2 + PI / 2, y = Math.max(Math.sin(a) * R, -R * 0.76); rim.push([Math.cos(a) * R * (y <= -R * 0.75 ? 1.0 : 1), y, 0]); }
    const rimPart = (from, to, mat, r) => W.add(mat, tube(Array.from({ length: to - from + 1 }, (_, k) => rim[(from + k) % 40]), r, (to - from) * 3, 14));
    rimPart(0, 40, suede, 0.0150);
    rimPart(37, 43, carbon, 0.0156);
    rimPart(16, 24, carbon, 0.0156);
    W.add(plain('marker', 0xf2b61c, { roughness: 0.45 }), torus(0.0160, 0.0022, 20, 8), 0, R, 0, 0, PI / 2, 0, { scale: [1, 1, 4] });
    for (const s of [-1, 1]) {
      W.add(alloy, loft([{ p: [s * 0.034, 0.004, 0.004], w: 0.012, h: 0.042, n: 4 }, { p: [s * 0.085, 0.006, 0.003], w: 0.010, h: 0.026, n: 4 }, { p: [s * 0.144, 0.004, 0], w: 0.010, h: 0.032, n: 4 }], 14, { refine: 4 }));
      W.add(carbon, side([[-0.004, -0.052], [-0.004, 0.058], [0.002, 0.064], [0.002, -0.052]], 0.046, 0.0015), s * 0.108, 0.010, -0.030, 0, 0, s * -0.10);
      for (const [y, col] of [[0.018, 0xc21820], [-0.012, 0x2f7de0]]) W.add(plain('btn' + col, col, { roughness: 0.3 }), cyl(0.0068, 0.008, 18, 'z', 0.0015), s * 0.060, y, 0.012);
    }
    W.add(alloy, loft([{ p: [0, -0.030, 0.004], w: 0.050, h: 0.012, n: 4 }, { p: [0, -0.112, 0.001], w: 0.030, h: 0.011, n: 4 }], 14, { up: [0, 0, 1], refine: 2 }));
    W.add(suede, prism(smoothShape([[-0.050, 0.022], [-0.034, 0.040], [0.034, 0.040], [0.050, 0.022], [0.036, -0.030], [0, -0.048], [-0.036, -0.030]]), 0.030, 0.007, { seg: 4 }), 0, 0, 0.004);
    W.add(once('m.capgold', () => surface('capgold', null, { color: 0xe0ae3f, metalness: 1, roughness: 0.2 })), prism([[-0.0125, 0.015], [0.0125, 0.015], [0.0125, 0], [0, -0.018], [-0.0125, 0]], 0.004, 0.001), 0, 0.002, 0.021);
    wheel.add(W.build({ cast: false, receive: false }));
    for (const hand of ['left', 'right']) {
      const s = hand === 'left' ? -1 : 1;
      const h = createHand(hand, { rx: 0.0155, rz: 0.0155, forearm: [0.30, -0.62, 0.95], thumb: { at: [118, 0.066] }, watch: hand === 'left' });
      h.root.position.set(s * R * 0.995, 0.012, 0);
      h.root.rotation.set(0.05, 0, s * -0.06);
      wheel.add(h.root);
    }
    return { rig, wheel, paint, drawCluster, glass };
  }

  // ===========================================================================
  // KHOANG PHÁO THỦ XE TĂNG
  // ===========================================================================
  function createGunnerView() {
    const rig = new T.Group();
    rig.name = 'fpv_rig_tank';
    const frame = new T.Group();
    frame.position.set(0, 0, -0.36);
    rig.add(frame);
    const steel = once('fpv.visor', () => surface('visor', maps.steel(), { color: 0x4b5347, normal: 0.9, roughness: 1.15 })), rubber = M.rubber(), gun = M.gun();
    const round = (w, h, r, cw = false) => { const p = new T.Path(); p.moveTo(-w + r, -h); p.lineTo(w - r, -h); p.quadraticCurveTo(w, -h, w, -h + r); p.lineTo(w, h - r); p.quadraticCurveTo(w, h, w - r, h); p.lineTo(-w + r, h); p.quadraticCurveTo(-w, h, -w, h - r); p.lineTo(-w, -h + r); p.quadraticCurveTo(-w, -h, -w + r, -h); return p; };
    const K = Kit('visor', 5);
    K.add(steel, prism([[-1.5, -1.0], [1.5, -1.0], [1.5, 1.0], [-1.5, 1.0]], 0.030, 0.004, { holes: [round(0.338, 0.176, 0.050)], curve: 12 }), 0, 0, -0.012);
    // Gioăng cao su quanh khe quan sát
    const ring = [];
    for (const p of round(0.340, 0.178, 0.050).getSpacedPoints(90).slice(0, -1)) ring.push([p.x, p.y, 0.006]);
    K.add(rubber, tube(ring, 0.0085, 240, 10, true));
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { K.add(gun, cyl(0.0062, 0.006, 6, 'z', 0.0015), -0.300 + i * 0.075, s * 0.199, 0.006); }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) K.add(gun, cyl(0.0062, 0.006, 6, 'z', 0.0015), s * 0.362, -0.110 + i * 0.073, 0.006);
    // Hộp điều khiển + tay quay hai bên
    for (const s of [-1, 1]) {
      K.add(steel, rbox(0.090, 0.060, 0.040, 0.008), s * 0.300, -0.214, 0.018);
      for (let i = 0; i < 3; i++) K.add(plain('lamp' + i, [0xd8372c, 0xe9a92b, 0x3fbf5b][i], { roughness: 0.25, emissive: [0xd8372c, 0xe9a92b, 0x3fbf5b][i], emissiveIntensity: 0.9 }), ball(0.0045, 12, 8), s * 0.300 - 0.024 + i * 0.024, -0.198, 0.040);
    }
    frame.add(K.build({ cast: false, receive: false }));
    const glow = new T.MeshBasicMaterial({ color: 0x57ff9a, transparent: true, opacity: 0.62, depthWrite: false });
    const line = (x, y, w, h) => { const m = new T.Mesh(once('fpv.quad', () => new T.PlaneGeometry(1, 1)), glow); m.scale.set(w, h, 1); m.position.set(x, y, 0.004); frame.add(m); };
    for (const s of [-1, 1]) {
      line(s * 0.150, 0.110, 0.036, 0.0016); line(s * 0.168, 0.098, 0.0016, 0.026); line(s * 0.150, -0.060, 0.036, 0.0016); line(s * 0.168, -0.048, 0.0016, 0.026);
      for (let i = 1; i <= 4; i++) line(s * i * 0.024, 0, 0.0012, i % 2 ? 0.006 : 0.011);
    }

    const barrel = new T.Group();
    rig.add(barrel);
    const B = Kit('fpv_cannon', 1.2), camo = M.camo();
    B.add(camo, lathe([[0.056, 0.24], [0.056, 0.66], [0.050, 0.68], [0.050, 0.78], [0.070, 0.81], [0.070, 1.02], [0.050, 1.05], [0.046, 1.52], [0.056, 1.54], [0.056, 1.64], [0.032, 1.64], [0.032, 1.50], [0, 1.50]], 34), 0, 0, 0, 0, PI);
    for (const z of [0.70, 0.80, 1.035]) B.add(gun, torus(z > 0.75 ? 0.066 : 0.054, 0.004, 30, 6), 0, 0, -z);
    B.add(camo, side([[-0.40, -0.075], [-0.42, 0.070], [-0.16, 0.085], [-0.10, -0.080]], 0.20, 0.012), 0, -0.012, 0);
    B.add(gun, rbox(0.024, 0.024, 0.040, 0.005), 0, 0.062, -1.59);
    barrel.add(B.build({ cast: false, receive: false }));
    const muzzle = new T.Object3D();
    muzzle.position.set(0, 0, -1.68);
    barrel.add(muzzle);
    return { rig, frame, barrel, muzzle };
  }

  return { createHand, createCockpit, createGunnerView, setAppearance, tick: arms.tick };
}
