// =============================================================================
// FPV HAND - bàn tay góc nhìn thứ nhất: một lưới liền khối nặn bằng Blender, gập khớp theo vật cầm
//   - từng ngón tự khép tới khi chạm vật (trụ elip hoặc quả cầu nằm ở gốc tọa độ),
//     ngón cái tự tìm tư thế để đầu ngón đặt đúng điểm cho trước mà không xuyên vật và ngón khác
//   - gập bằng dual quaternion đúng một lần lúc dựng, nên khi chơi chỉ là lưới tĩnh
//   - phần thịt tì vào vật được ép phẳng, chỗ sát vật và kẽ ngón tối lại
// Hệ trục (tay phải): lòng bàn tay hướng -X, ngón chỉ -Z, ngón cái phía +Y, cẳng tay ra +Z.
// =============================================================================
import { createModelBank } from '/model-bank.js';
import { loadPicture } from '/texture-bank.js';
import { chainOnBeforeCompile } from '/campus-shader.js';
import { SKIN_LIGHT } from '/student-model.js';
import { SANS } from '/type.js';
import { inSteps } from '/item-forge-core.js';

// Khớp lúc nặn: gốc, hướng xương, hướng mu tay, chiều dài, bán kính hai đầu (mỗi ngón ba đốt, ngón cái sau cùng)
const BIND = [
  [[.0004, .0262, -.0862], [-.2250, .1356, -.9649], [.9744, .0313, -.2228], .0400, .0102, .0089],
  [[-.0086, .0316, -.1248], [-.5150, .1193, -.8488], [.8572, .0717, -.5100], .0245, .0089, .0079],
  [[-.0212, .0345, -.1456], [-.6561, .1050, -.7474], [.7547, .0913, -.6497], .0200, .0079, .0068],
  [[.0028, .0068, -.0902], [-.2079, .0341, -.9776], [.9781, .0073, -.2078], .0440, .0104, .0091],
  [[-.0063, .0083, -.1332], [-.5000, .0302, -.8655], [.8660, .0174, -.4997], .0275, .0091, .0081],
  [[-.0201, .0091, -.1570], [-.6428, .0267, -.7656], [.7660, .0224, -.6424], .0208, .0081, .0070],
  [[.0012, -.0128, -.0862], [-.2419, -.0930, -.9658], [.9703, -.0232, -.2408], .0405, .0099, .0087],
  [[-.0086, -.0166, -.1253], [-.5446, -.0804, -.8348], [.8387, -.0522, -.5421], .0255, .0087, .0077],
  [[-.0225, -.0186, -.1466], [-.6820, -.0701, -.7280], [.7314, -.0654, -.6789], .0203, .0077, .0067],
  [[-.0026, -.0308, -.0778], [-.2756, -.2326, -.9327], [.9613, -.0667, -.2674], .0318, .0088, .0077],
  [[-.0114, -.0382, -.1075], [-.5878, -.1957, -.7850], [.8090, -.1422, -.5703], .0192, .0077, .0068],
  [[-.0227, -.0420, -.1225], [-.7193, -.1681, -.6740], [.6947, -.1740, -.6980], .0180, .0068, .0060],
  [[-.0062, .0185, -.0135], [-.3993, .5691, -.7188], [-.0344, .7742, .6320], .0435, .0142, .0112],
  [[-.0236, .0433, -.0448], [-.4705, .3704, -.8009], [-.1247, .8706, .4759], .0325, .0112, .0102],
  [[-.0389, .0553, -.0708], [-.4990, .2196, -.8383], [-.1882, .9168, .3522], .0240, .0102, .0083]
].map(([a, d, n, L, r0, r1]) => ({ a, d, n, L, r0, r1 }));

const DEG = Math.PI / 180, { sin, cos, abs, hypot, max, min, sqrt } = Math;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const unit = v => { const l = hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const clamp = (v, a, b) => max(a, min(b, v)), soft = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Xoay v quanh trục đơn vị k
const turn = (v, k, a) => { const c = cos(a), s = sin(a), x = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
// Khung xương [ngang, mu, dọc]
const frame = (d, n) => { d = unit(d); n = unit(go(n, d, -dot(n, d))); return [cross(n, d), n, d]; };
const spin = (f, axis, a) => { const k = f[axis]; return f.map((v, i) => (i === axis ? v : turn(v, k, a))); };

// Khoảng cách tới mặt vật cầm và hướng ra ngoài
function solid({ rx, rz, ball = false, up = 9 }) {
  if (ball) return p => { const l = hypot(...p) || 1e-6; return [l - rx, p[0] / l, p[1] / l, p[2] / l]; };
  return p => {
    const x = p[0], z = p[2], k0 = hypot(x / rx, z / rz), gx = x / (rx * rx), gz = z / (rz * rz), k1 = hypot(gx, gz) || 1e-6;
    // Quá hai đầu vật thì ngón không còn gì để chạm
    return [k0 * (k0 - 1) / k1 + max(0, abs(p[1]) - up), gx / k1, 0, gz / k1];
  };
}

function closeDigit(i, wrist, gap, { spread = 0, open, reach = [78, 100, 72], squash = .0008 }) {
  const out = [];
  let P = [wrist[0] + BIND[i * 3].a[0], wrist[1] + BIND[i * 3].a[1], wrist[2] + BIND[i * 3].a[2]];
  let f = [[0, 1, 0], [1, 0, 0], [0, 0, -1]].map(v => turn(v, [1, 0, 0], spread * DEG)), last = 0;
  f = frame(f[2], f[1]);
  for (let j = 0; j < 3; j++) {
    const b = BIND[i * 3 + j], fixed = open?.[j];
    let a = fixed ?? (j ? 0 : -30), best = a;
    const top = j === 2 ? min(reach[2], last * .72 + 14) : reach[j];
    for (; fixed === undefined && a <= top; a += 1.5) {
      const d = spin(f, 0, a * DEG)[2];
      let free = true;
      for (let t = j ? .2 : .45; t <= 1.01 && free; t += .2) {
        const q = go(P, d, b.L * t), r = b.r0 + (b.r1 - b.r0) * t;
        if (gap(q)[0] < r * .96 - squash) free = false;
        // Không đâm vào lòng bàn tay của chính mình
        if (q[2] > wrist[2] - .080 && q[0] > wrist[0] - .0125 - r) free = false;
      }
      if (!free) break;
      best = a;
    }
    f = spin(f, 0, best * DEG); last = best;
    out.push({ a: P, f, L: b.L, r0: b.r0, r1: b.r1 });
    P = go(P, f[2], b.L);
  }
  return out;
}

// Đoạn thẳng tới điểm: khoảng cách và vị trí
function toSegment(p, a, d, L) {
  const v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], t = clamp(dot(v, d), 0, L);
  return [hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t), t];
}

const THUMB = BIND.slice(12), THUMB_F = THUMB.map(b => frame(b.d, b.n));
const REL = [1, 2].map(j => THUMB_F[j].map(v => THUMB_F[j - 1].map(k => dot(k, v))));      // khung sau tính trong khung trước
const LIMIT = [[-46, 46], [-44, 44], [-48, 48], [-24, 62], [-22, 78]], EASE = [34, 30, 34, 24, 24];
function thumbChain(wrist, q) {
  let f = THUMB_F[0], P = go(wrist, THUMB[0].a, 1);
  f = spin(spin(spin(f, 2, q[2] * DEG), 1, q[1] * DEG), 0, q[0] * DEG);
  const out = [];
  for (let j = 0; j < 3; j++) {
    if (j) { const g = REL[j - 1].map(v => [0, 1, 2].map(i => f[0][i] * v[0] + f[1][i] * v[1] + f[2][i] * v[2])); f = spin(g, 0, q[2 + j] * DEG); }
    const b = THUMB[j];
    out.push({ a: P, f, L: b.L, r0: b.r0, r1: b.r1 });
    P = go(P, f[2], b.L);
  }
  return out;
}
function placeThumb(wrist, gap, shape, digits, { at = [100, .046], lift = 0, press = 1 }) {
  // Điểm đặt đầu ngón: góc quanh vật (0 = phía lòng bàn tay, 90 = phía người chơi) và độ cao
  const c = cos(at[0] * DEG), s = sin(at[0] * DEG);
  let N, Q;
  if (shape.ball) { const y = at[1] / shape.rx, h = sqrt(max(0, 1 - y * y)); N = [c * h, y, s * h]; Q = N.map(v => v * (shape.rx + THUMB[2].r1 * .9 + lift)); }
  else { N = unit([c / shape.rx, 0, s / shape.rz]); Q = go([shape.rx * c, at[1], shape.rz * s], N, THUMB[2].r1 * .9 + lift); }
  const cost = q => {
    const ch = thumbChain(wrist, q), e = go(ch[2].a, ch[2].f[2], ch[2].L);
    let sum = ((e[0] - Q[0]) ** 2 + (e[1] - Q[1]) ** 2 + (e[2] - Q[2]) ** 2) / 9e-6 * press + (1 - dot(ch[2].f[1], N)) * 2.4;
    for (let i = 0; i < 5; i++) sum += (q[i] / EASE[i]) ** 2 * .55;
    // Ngón cái nằm dọc theo mặt vật chứ không chỉ chạm bằng đầu ngón
    sum += ((gap(ch[2].a)[0] - ch[2].r0 * .95 - lift) / .0055) ** 2 * .7 + (max(0, gap(ch[1].a)[0] - ch[1].r0 - lift) / .016) ** 2 * .5;
    for (let j = 0; j < 3; j++) for (let t = j ? .1 : .55; t <= 1.01; t += .3) {
      const p = go(ch[j].a, ch[j].f[2], ch[j].L * t), r = ch[j].r0 + (ch[j].r1 - ch[j].r0) * t, g = r * .93 - gap(p)[0];
      if (g > 0) sum += (g / .0011) ** 2;
      if (j) for (const d of digits) for (const b of d) {
        const [m, u] = toSegment(p, b.a, b.f[2], b.L), o = (r + b.r0 + (b.r1 - b.r0) * u / b.L) * .95 - m;
        if (o > 0) sum += (o / .0013) ** 2;
      }
    }
    return sum;
  };
  let best = null;
  for (const start of [[0, 0, 0, 10, 10], [-20, 20, 25, 5, 0], [15, -20, -20, 20, 25]]) {
    let q = start, v = cost(q);
    for (let step = 16; step > .4; step *= .5) for (let pass = 0; pass < 7; pass++) {
      let moved = false;
      for (let i = 0; i < 5; i++) for (const k of [-step, step]) {
        const n = q.slice(); n[i] = clamp(n[i] + k, ...LIMIT[i]);
        const w = cost(n); if (w < v) { v = w; q = n; moved = true; }
      }
      if (!moved) break;
    }
    if (!best || v < best.v) best = { v, q };
  }
  return thumbChain(wrist, best.q);
}

/** Dáng tay quanh vật ở gốc tọa độ. shape: {rx, rz, ball, up}; pose: {seat, sink, spread[4], open[4], thumb, forearm} */
export function solveGrip(shape, pose = {}) {
  const r = (shape.rx + shape.rz) / 2, gap = solid(shape), { spread = [1.5, .3, -.8, -2.4], open = [], thumb = {}, forearm = [0, 0, 1] } = pose;
  const wrist = [shape.rx + .0146 - (pose.sink ?? 0), pose.lift ?? .0015, pose.seat ?? .0905 - .0055 - .016 * soft(.016, .055, r)];
  const digits = [0, 1, 2, 3].map(i => closeDigit(i, wrist, gap, { spread: spread[i], open: open[i], reach: pose.reach }));
  const thumbBones = thumb.fold ? thumbChain(wrist, thumb.fold) : placeThumb(wrist, gap, shape, digits, thumb);
  // Cẳng tay: xoay ít nhất để trục +Z trùng hướng đã cho, cổ tay không gập quá 58 độ
  let d = unit(forearm); const bend = Math.acos(clamp(d[2], -1, 1)), most = 58 * DEG;
  if (bend > most) { const k = sin(most) / (hypot(d[0], d[1]) || 1); d = [d[0] * k, d[1] * k, cos(most)]; }
  const axis = hypot(d[0], d[1]) > 1e-5 ? unit([-d[1], d[0], 0]) : [0, 1, 0], angle = min(bend, most), arm = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => turn(v, axis, angle));
  return { shape, gap, wrist, arm, dir: d, bones: [...digits.flat(), ...thumbBones] };
}

// Phép biến đổi cứng của từng xương dưới dạng dual quaternion: cẳng tay, bàn tay, 15 đốt
function transforms({ wrist, arm, bones }) {
  const make = (R, from, to) => {
    const [m0, m1, m2] = R, t = [0, 1, 2].map(i => to[i] - (m0[i] * from[0] + m1[i] * from[1] + m2[i] * from[2]));      // R theo cột
    const tr = m0[0] + m1[1] + m2[2];
    let x, y, z, w;
    if (tr > 0) { const s = sqrt(tr + 1) * 2; w = s / 4; x = (m1[2] - m2[1]) / s; y = (m2[0] - m0[2]) / s; z = (m0[1] - m1[0]) / s; }
    else if (m0[0] > m1[1] && m0[0] > m2[2]) { const s = sqrt(1 + m0[0] - m1[1] - m2[2]) * 2; w = (m1[2] - m2[1]) / s; x = s / 4; y = (m1[0] + m0[1]) / s; z = (m2[0] + m0[2]) / s; }
    else if (m1[1] > m2[2]) { const s = sqrt(1 + m1[1] - m0[0] - m2[2]) * 2; w = (m2[0] - m0[2]) / s; x = (m1[0] + m0[1]) / s; y = s / 4; z = (m2[1] + m1[2]) / s; }
    else { const s = sqrt(1 + m2[2] - m0[0] - m1[1]) * 2; w = (m0[1] - m1[0]) / s; x = (m2[0] + m0[2]) / s; y = (m2[1] + m1[2]) / s; z = s / 4; }
    if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    return [x, y, z, w, .5 * (t[0] * w + t[1] * z - t[2] * y), .5 * (-t[0] * z + t[1] * w + t[2] * x), .5 * (t[0] * y - t[1] * x + t[2] * w), .5 * (-t[0] * x - t[1] * y - t[2] * z)];
  };
  const id = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return [make(arm, [0, 0, 0], wrist), make(id, [0, 0, 0], wrist), ...bones.map((b, i) => {
    const o = frame(BIND[i].d, BIND[i].n);
    // R = khung mới * khung cũ chuyển vị
    const R = id.map((_, c) => [0, 1, 2].map(r => b.f[0][r] * o[0][c] + b.f[1][r] * o[1][c] + b.f[2][r] * o[2][c]));
    return make(R, BIND[i].a, b.a);
  })];
}

const raw = a => (a.isInterleavedBufferAttribute ? { array: a.data.array, step: a.data.stride } : { array: a.array, step: a.itemSize });

/** Lưới tay đã gập. mirror: tay trái. cut: chỉ số tam giác bắt đầu nằm dưới tay áo xếp sau cùng. */
export function bendHand(T, source, grip, { mirror = false, cuff = .05 } = {}) {
  const { position, normal, uv, skinIndex, skinWeight } = source.attributes, n = position.count, Q = transforms(grip), { gap, bones, wrist } = grip;
  const P = position.array, N = raw(normal), J = raw(skinIndex), W = raw(skinWeight);
  const outP = new Float32Array(n * 3), outN = new Float32Array(n * 3), shade = new Float32Array(n * 4), m = mirror ? -1 : 1, q = new Float64Array(8);
  for (let i = 0; i < n; i++) {
    q.fill(0);
    let own = 1, most = 0;
    for (let k = 0; k < 4; k++) {
      const w = W.array[i * W.step + k] / 255; if (!w) continue;
      const id = J.array[i * J.step + k], b = Q[id], s = q[0] * b[0] + q[1] * b[1] + q[2] * b[2] + q[3] * b[3] < 0 ? -w : w;
      for (let c = 0; c < 8; c++) q[c] += b[c] * s;
      if (w > most) { most = w; own = id; }
    }
    const l = 1 / hypot(q[0], q[1], q[2], q[3]);
    for (let c = 0; c < 8; c++) q[c] *= l;
    const [x, y, z, w, dx, dy, dz, dw] = q;
    const rot = (a, b, c) => { const ux = 2 * (y * c - z * b), uy = 2 * (z * a - x * c), uz = 2 * (x * b - y * a); return [a + w * ux + y * uz - z * uy, b + w * uy + z * ux - x * uz, c + w * uz + x * uy - y * ux]; };
    const p = rot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    p[0] += 2 * (w * dx - x * dw + y * dz - z * dy); p[1] += 2 * (w * dy - y * dw + z * dx - x * dz); p[2] += 2 * (w * dz - z * dw + x * dy - y * dx);
    const s = N.step, nr = unit(rot(N.array[i * s] / 127, N.array[i * s + 1] / 127, N.array[i * s + 2] / 127));
    // Thịt chạm vật thì bẹt ra theo mặt vật
    const [g, gx, gy, gz] = gap(p), lift = .0003 - g;
    if (lift > 0 && lift < .012) { p[0] += gx * lift; p[1] += gy * lift; p[2] += gz * lift; }
    // Tối dần ở chỗ hướng vào vật và các ngón bên cạnh
    const face = -(nr[0] * gx + nr[1] * gy + nr[2] * gz);
    let open = 1 - .62 * soft(-.25, .75, face) * (1 - soft(0, .022, g)), hide = 0;
    for (let k = 0; k < 15; k++) {
      if (own - 2 === k || (own > 1 && own - 2 === k + 1 && (k + 1) % 3) || (own > 1 && own - 1 === k && k % 3)) continue;
      if (own < 2 && (k % 3 === 0 || k > 11)) continue;
      const b = bones[k], v = [p[0] - b.a[0], p[1] - b.a[1], p[2] - b.a[2]], t = clamp(dot(v, b.f[2]), 0, b.L), r = b.r0 + (b.r1 - b.r0) * t / b.L;
      const e = go(b.a, b.f[2], t), f = [e[0] - p[0], e[1] - p[1], e[2] - p[2]], d2 = dot(f, f) || 1e-9;
      hide += max(0, dot(nr, f) / sqrt(d2) + .15) * min(1, r * r / d2);
    }
    open *= 1 - .58 * min(1, hide * .75);
    outP[i * 3] = p[0] * m; outP[i * 3 + 1] = p[1]; outP[i * 3 + 2] = p[2];
    outN[i * 3] = nr[0] * m; outN[i * 3 + 1] = nr[1]; outN[i * 3 + 2] = nr[2];
    shade[i * 4] = open; shade[i * 4 + 1] = soft(cuff + .001, cuff + .014, P[i * 3 + 2]);
  }
  // Tam giác nằm sâu trong tay áo xếp cuối để bộ đồ dài tay khỏi vẽ
  const src = source.index.array, count = src.length / 3, near = [], deep = [];
  for (let t = 0; t < count; t++) {
    const a = src[t * 3], b = src[t * 3 + 1], c = src[t * 3 + 2];
    (min(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]) > cuff + .010 ? deep : near).push(a, mirror ? c : b, mirror ? b : c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(outP, 3)); g.setAttribute('normal', new T.BufferAttribute(outN, 3)); g.setAttribute('uv', uv); g.setAttribute('aHand', new T.BufferAttribute(shade, 4));
  g.setIndex(new T.BufferAttribute(Uint16Array.from([...near, ...deep]), 1));
  g.userData.covered = near.length;
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- vật liệu da
// hand_n: xy pháp tuyến + bóng khe; hand_m: R = chỗ ửng hồng, G = móng (trên .85 là viền trắng), B = nếp nhăn
export function skinMaterial(T, flat, none, grain = flat) {
  const material = new T.MeshPhysicalMaterial({ name: 'fpv_skin', color: 0xffd9c3, roughness: .50, metalness: 0, specularIntensity: .8, normalMap: flat });
  const u = { uHandMask: { value: none }, uGrain: { value: grain }, uTuck: { value: 0 } };
  material.userData.hand = u;
  chainOnBeforeCompile(material, 'fpv-hand-v3', shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aHand; uniform float uTuck; varying float vNook;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNook = aHand.x; transformed -= objectNormal * aHand.y * uTuck;');      // da dưới tay áo co vào để không lòi qua vải
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uHandMask, uGrain; varying float vNook;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 handMask = texture2D(uHandMask, vNormalMapUv).rgb;
        vec3 pores = texture2D(uGrain, vNormalMapUv * 58.).xyz; float mottle = texture2D(uGrain, vNormalMapUv * 3.7).a - .5;
        float nail = smoothstep(.22, .52, handMask.g), rim = smoothstep(.82, .94, handMask.g);
        diffuseColor.rgb *= mix(vec3(1.), vec3(1.05, .70, .62), handMask.r * .62 * (1. - nail));
        diffuseColor.rgb *= mix(vec3(1.), vec3(.80, .52, .44), handMask.b * .75);
        diffuseColor.rgb *= 1. + (mottle * vec3(.06, .15, .16) + (pores.z - .59) * vec3(.05, .09, .10)) * (1. - nail);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.04, .80, .78) + vec3(.035, .022, .024), nail);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(.90, .84, .78), .62), rim);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness - .06 * handMask.r + .16 * handMask.b + mottle * .12, .24, nail);')
      .replace('#include <normal_fragment_maps>', `
        vec3 handN = texture2D(normalMap, vNormalMapUv).xyz;
        vec2 handXY = (handN.xy * 2. - 1.) * normalScale + (pores.xy * 2. - 1.) * .15 * (1. - nail);
        normal = normalize(tbn * vec3(handXY, sqrt(max(.04, 1. - dot(handXY, handXY)))));`)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN_LIGHT)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        vec3 nook = pow(vec3(clamp(handN.z * vNook, .02, 1.)), vec3(.66, 1.06, 1.16));
        reflectedLight.indirectDiffuse *= nook; reflectedLight.indirectSpecular *= nook.g; reflectedLight.directDiffuse *= mix(vec3(.42), vec3(1.), nook); reflectedLight.directSpecular *= nook.g;`);
  });
  return material;
}

// ---------------------------------------------------------------- vật liệu vải
// sleeve_*_n: trải phẳng theo (vòng quanh, dọc tay): xy pháp tuyến + bóng nếp gấp; bo tay và hai sọc tính thẳng từ uv
export function clothMaterial(T, name, flat, weave) {
  const material = new T.MeshPhysicalMaterial({ name: 'fpv_' + name, color: 0xf3f5f8, roughness: .82, metalness: 0, sheen: .34, sheenRoughness: .72, sheenColor: 0xffffff, normalMap: flat, side: T.DoubleSide });
  const u = { uWeave: { value: weave }, uWeaveSize: { value: new T.Vector3(32, 40, .30) }, uTrim: { value: new T.Color(0x7a1f35) }, uBand: { value: new T.Vector3(0, 0, 0) } };
  material.userData.sleeve = u;
  chainOnBeforeCompile(material, 'fpv-sleeve-v1', shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPbr; varying vec2 vSewn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSewn = aPbr.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uWeave; uniform vec3 uWeaveSize, uTrim, uBand; varying vec2 vSewn;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float button = step(.5, vSewn.y), fw = fwidth(vNormalMapUv.y) + 1e-5, fu = fwidth(abs(vNormalMapUv.x - .5)) + 1e-5;
        float band = uBand.y * (1. - smoothstep(uBand.x - fw, uBand.x + fw, vNormalMapUv.y));
        band = max(band, uBand.z * smoothstep(-fu, fu, .0185 - abs(abs(vNormalMapUv.x - .5) - .040)));
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, uTrim, band * (1. - button)), vec3(.80, .78, .73) * vSewn.x, button);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .28, button);')
      .replace('#include <normal_fragment_maps>', `
        vec3 foldN = texture2D(normalMap, vNormalMapUv).xyz;
        vec2 foldXY = foldN.xy * 2. - 1. + (texture2D(uWeave, vNormalMapUv * uWeaveSize.xy).xy * 2. - 1.) * uWeaveSize.z;
        if (button < .5) normal = normalize(tbn * vec3(foldXY, sqrt(max(.04, 1. - dot(foldXY, foldXY)))));`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor *= (.10 + .90 * diffuseColor.rgb) * (1. - button);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float fold = mix(foldN.z, 1., button) * (gl_FrontFacing ? 1. : .45);
        reflectedLight.indirectDiffuse *= fold; reflectedLight.indirectSpecular *= fold; sheenSpecularIndirect *= fold; reflectedLight.directDiffuse *= mix(.46, 1., fold);`);
  });
  return material;
}

// ---------------------------------------------------------------- ghép cánh tay
const STYLES = {
  shirt: { weave: [32, 40, .30] }, knit: { weave: [24, 27, .55], cuff: .2023 }, slim: { weave: [46, 57, .16] }
};
export function createArms(T, forge) {
  const bank = createModelBank(T), arms = [], shared = new Map(), sleeves = new Map(), hands = [];
  const tile = (w, h, fill, repeat, when = job => job()) => {
    const data = new Uint8Array(w * h * 4), t = new T.DataTexture(data, w, h);
    if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; }
    when(inSteps(function* () {
      for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) fill(x, y).forEach((v, k) => { data[(y * w + x) * 4 + k] = v; }); yield; }
      t.needsUpdate = true;
    }), [t]);
    return t;
  };
  const flat = tile(1, 1, () => [128, 128, 255, 255]), none = tile(1, 1, () => [0, 0, 0, 255]);
  const thread = (x, y) => sin((((x + y) % 8) / 8) * Math.PI * 2) * .6 + sin((((x - y + 64) % 8) / 8) * Math.PI * 2) * .4;
  const weave = tile(64, 64, (x, y) => [128 + (thread(x + 1, y) - thread(x + 63, y)) * 40, 128 + (thread(x, y + 1) - thread(x, y + 63)) * 40, 255, 255], true);
  // Vân da: ô đa giác nhỏ như da thật (xy pháp tuyến, z độ cao), a là đốm màu loang nhẹ
  const pores = () => {
    const S = 128, C = 22, pts = Array.from({ length: C * C }, (_, i) => { const r = k => { const v = sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }; return [(i % C + .15 + r(1) * .7) / C, (Math.floor(i / C) + .15 + r(2) * .7) / C, r(3)]; });
    const high = new Float32Array(S * S), spot = new Float32Array(S * S), at = (a, x, y) => a[((y + S) % S) * S + (x + S) % S];
    let ready = false;
    const relief = () => { ready = true; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + .5) / S, v = (y + .5) / S, cx = Math.floor(u * C), cy = Math.floor(v * C);
      let a = 9, b = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = pts[((cy + j + C) % C) * C + (cx + i + C) % C]; let dx = abs(p[0] - u), dy = abs(p[1] - v); dx = min(dx, 1 - dx); dy = min(dy, 1 - dy); const d = hypot(dx, dy) * C; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      high[y * S + x] = soft(0, .42, b - a);
      const w = (kx, ky, o) => sin((kx * u + ky * v) * Math.PI * 2 + o);
      spot[y * S + x] = .5 + .13 * (w(2, 1, .3) + w(-1, 3, 1.7) + w(3, -2, 4.1) * .8 + w(5, 4, 2.2) * .5 + w(-4, 6, .9) * .45);
    } };
    return tile(S, S, (x, y) => (ready || relief(), [128 + (at(high, x - 1, y) - at(high, x + 1, y)) * 110, 128 + (at(high, x, y - 1) - at(high, x, y + 1)) * 110, 255 * at(high, x, y), 255 * clamp(at(spot, x, y), 0, 1)].map(Math.round)), true, forge.later);
  };
  const picture = (file, repeat = false) => loadPicture(T, file, { aniso: 8, repeat });

  const skin = skinMaterial(T, flat, none, pores()), cloth = {};
  for (const name in STYLES) { const m = cloth[name] = clothMaterial(T, name, flat, weave); m.userData.sleeve.uWeaveSize.value.set(...STYLES[name].weave); }
  const stub = extra => { const g = new T.BufferGeometry(), put = (name, n, v = 0) => g.setAttribute(name, new T.BufferAttribute(new Float32Array(3 * n).fill(v), n)); put('position', 3); put('normal', 3, .577); put('uv', 2); put(extra, 4, 1); return g; };
  const bareStub = stub('aHand'), clothStub = stub('aPbr');

  let source = null, look = { style: 'shirt', top: '#f3f5f8', trim: '#7a1f35', bands: false };
  Promise.all([bank.load('hand.glb'), picture('hand_n.webp'), picture('hand_m.webp')]).then(([parts, n, m]) => {
    skin.normalMap = n; skin.userData.hand.uHandMask.value = m; source = parts.get('hand');
    for (const make of hands.splice(0)) make();
    dressAll();
  }).catch(error => console.warn('Thiếu bàn tay góc nhìn thứ nhất', error));
  function wantSleeve(style) {
    if (!sleeves.has(style)) {
      sleeves.set(style, null);
      Promise.all([bank.load('sleeves.glb'), picture(`sleeve_${style}_n.webp`, true)]).then(([parts, n]) => { cloth[style].normalMap = n; sleeves.set(style, parts.get(style)); dressAll(); }).catch(error => console.warn('Thiếu tay áo', style, error));
    }
    return sleeves.get(style);
  }

  function dressAll() {
    const bare = look.style === 'bare', g = bare ? null : wantSleeve(look.style);
    if (!bare && !g && arms.some(a => a.sleeve.visible)) return;      // áo mới chưa tải xong: giữ tay áo cũ
    skin.userData.hand.uTuck.value = g ? .0055 : 0;
    for (const a of arms) {
      a.sleeve.visible = Boolean(g);
      if (g) { a.sleeve.geometry = g; a.sleeve.material = cloth[look.style]; }
      const hand = a.hand.geometry; a.hand.visible = hand !== bareStub;
      if (hand !== bareStub) hand.setDrawRange(0, g ? hand.userData.covered : hand.index.count);
    }
  }

  // Đồng hồ điện tử đeo cổ tay trái, chạy giờ thật của máy
  let face = null, shown = '';
  function tick() {
    if (!face) return;
    const d = new Date(), two = v => String(v).padStart(2, '0'), text = `${two(d.getHours())}:${two(d.getMinutes())}`;
    if (text === shown) return;
    shown = text;
    const { g, tex } = face, W = 256, H = 144;
    const back = g.createLinearGradient(0, 0, 0, H); back.addColorStop(0, '#aeb99f'); back.addColorStop(1, '#8f9b82');
    g.fillStyle = back; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(20,26,18,.10)'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    // Chữ số bảy đoạn
    const seg = [[1, 0], [0, 1], [2, 1], [1, 2], [0, 3], [2, 3], [1, 4]], on = ['1110111', '0010010', '1011101', '1011011', '0111010', '1101011', '1101111', '1010010', '1111111', '1111011'];
    const digit = (c, x, y, w, h, k) => { for (let i = 0; i < 7; i++) { g.fillStyle = on[c][i] === '1' ? '#171c16' : 'rgba(23,28,22,.09)'; const [sx, sy] = seg[i], hor = sy % 2 === 0; g.beginPath(); if (hor) { const yy = y + (sy / 4) * h; g.roundRect(x + k * .7, yy - k / 2, w - k * 1.4, k, k / 2.4); } else { const xx = x + (sx / 2) * w; g.roundRect(xx - k / 2, y + (sy === 1 ? 0 : h / 2) + k * .7, k, h / 2 - k * 1.4, k / 2.4); } g.fill(); } };
    [text[0], text[1], text[3], text[4]].forEach((c, i) => digit(Number(c), 22 + i * 52 + (i > 1 ? 22 : 0), 56, 36, 70, 10));
    g.fillStyle = '#171c16'; g.fillRect(130, 76, 9, 9); g.fillRect(130, 102, 9, 9);
    g.font = '800 23px ' + SANS; g.fillText(['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getDay()], 20, 32); g.textAlign = 'right'; g.fillText(`${d.getDate()}-${d.getMonth() + 1}`, 236, 32);
    g.fillRect(16, 40, 224, 2.5);
    tex.needsUpdate = true;
  }
  const shapeOnce = (key, make) => { if (!shared.has(key)) shared.set(key, make()); return shared.get(key); };
  function watch(side) {
    const { Kit, rbox, loft, cyl, once, surface, canvas, texture, M } = forge, z = .0300, K = Kit('fpv_watch', 30), X = .0186;
    const resin = once('fpv.resin', () => surface('resin', null, { color: 0x15181d, roughness: .52, metalness: 0 })), line = once('fpv.watchline', () => surface('watchline', null, { color: 0x2f6fd0, roughness: .4, metalness: 0 }));
    // Dây ôm theo tiết diện cổ tay, dày dần về phía mặt đồng hồ
    const strap = [];
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, near = Math.exp(-(((a > Math.PI ? a - Math.PI * 2 : a) / .85) ** 2)); strap.push({ p: [(cos(a) * (.0201 + .0006 * near)) * side, sin(a) * .0276, z], w: .0021 + .0016 * near, h: .0166 + .0070 * near, n: 5 }); }
    K.add(resin, loft(strap.map(s => ({ ...s })), 12, { up: [0, 0, 1], caps: false }));
    K.add(resin, rbox(.0082, .0350, .0345, .0036, 3), side * (X + .0034), 0, z); K.add(resin, rbox(.0030, .0300, .0290, .0014, 2), side * (X + .0080), 0, z);
    K.add(line, rbox(.0006, .0252, .0216, .0003, 1), side * (X + .0096), 0, z);
    for (const [y, dz] of [[.0178, .0085], [.0178, -.0085], [-.0178, .0085], [-.0178, -.0085]]) K.add(M.chrome(), rbox(.0028, .0030, .0052, .0010, 1), side * (X + .0040), y, z + dz);
    // Khóa cài phía lòng cổ tay
    K.add(M.chrome(), rbox(.0022, .0125, .0205, .0009, 1), side * -.0222, -.004, z); K.add(resin, rbox(.0030, .0085, .0150, .0009, 1), side * -.0222, -.004, z); K.add(resin, rbox(.0034, .0050, .0200, .0010, 1), side * -.0216, .013, z);
    const body = K.build({ cast: true, receive: true });
    if (!face) { const c = canvas(256, 144), tex = texture(c, { repeat: false }); face = { g: c.getContext('2d'), tex, mat: surface('watchface', null, { physical: true, color: 0xffffff, map: tex, roughness: .55, metalness: 0, clearcoat: 1, clearcoatRoughness: .04 }) }; tick(); }
    // Đọc xuôi khi co tay trái trước ngực: 12 giờ về phía ngón út, chữ chạy từ khuỷu ra bàn tay
    const plate = new T.Mesh(new T.PlaneGeometry(.0208, .0117), face.mat), y = new T.Vector3(0, -1, 0), n = new T.Vector3(side, 0, 0);
    plate.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(y, n), y, n)); plate.position.set(side * (X + .01005), 0, z);
    body.add(plate);
    return body;
  }

  const place = (grip, side) => {
    const [x, y, z] = grip.arm, w = grip.wrist, s = side;      // side = -1: khung đối xứng qua mặt phẳng YZ
    return new T.Matrix4().set(x[0], s * y[0], s * z[0], s * w[0], s * x[1], y[1], z[1], w[1], s * x[2], y[2], z[2], w[2], 0, 0, 0, 1);
  };

  /** hand: 'right' | 'left'. shape: vật cầm ở gốc toạ độ; pose: xem solveGrip, thêm watch. */
  function createArm(hand, shape, { watch: worn = false, ...pose } = {}) {
    const left = hand === 'left', root = new T.Group(), side = new T.Group(), fore = new T.Group();
    root.name = 'fpv_hand_' + hand;
    if (left) side.scale.x = -1;
    const key = JSON.stringify([shape, pose]), grip = shapeOnce('grip' + key, () => solveGrip(shape, pose));
    const mesh = new T.Mesh(bareStub, skin), sleeve = new T.Mesh(clothStub, cloth.shirt);
    mesh.name = 'fpv_skin'; sleeve.name = 'fpv_sleeve';
    mesh.castShadow = mesh.receiveShadow = sleeve.castShadow = sleeve.receiveShadow = true;
    fore.applyMatrix4(place(grip, 1)); sleeve.position.z = worn ? .013 : 0; sleeve.visible = false;
    fore.add(sleeve); side.add(mesh, fore); root.add(side);
    if (worn) { const w = watch(left ? -1 : 1); w.applyMatrix4(place(grip, left ? -1 : 1)); root.add(w); }
    const make = () => { mesh.geometry = shapeOnce('hand' + key + worn, () => bendHand(T, source, grip, { cuff: worn ? .063 : .050 })); };
    if (source) make(); else hands.push(make);
    const arm = { root, hand: mesh, sleeve, watch: worn };
    arms.push(arm); dressAll();
    return arm;
  }

  function dress({ tone, style, top, trim, bands }) {
    look = { style, top, trim, bands };
    skin.color.set(tone);
    if (style !== 'bare') { const u = cloth[style].userData.sleeve; cloth[style].color.set(top); u.uTrim.value.set(trim || '#ffffff'); u.uBand.value.set(STYLES[style].cuff ?? 0, trim ? 1 : 0, bands ? 1 : 0); }
    dressAll();
  }
  return { createArm, dress, tick, skin, cloth };
}
