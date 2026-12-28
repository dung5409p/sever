// =============================================================================
// CAMPUS GROUNDS - mọi thứ ngoài các dãy nhà, chia theo khu để cắt theo khung nhìn
//   cổng + cổng xếp + hàng rào + phòng bảo vệ + vỉa hè, mặt đường
//   sân khấu, hộp thư confession, ghế đá, căng tin, mái tôn, lán xe, sân bóng
//   Bố cục và va chạm lấy nguyên từ campus.js, ở đây chỉ lo phần nhìn.
// =============================================================================
import {
  stalls, canteenTables, canteen as CAFE, vault, benches, seatProfile, parkingGate, gate as GATE, stage as STAGE, fenceZ, walls, turf, pitch as PITCH, sheds, kiosk, mailSpot, streetLamps
} from '/campus.js';
import { chainOnBeforeCompile } from '/campus-shader.js';
import { mulberry } from '/item-forge-core.js';
import { SANS } from '/type.js';
import { schoolYear } from '/school.js';

const { PI, sin, cos, min, floor } = Math;

// ---------------------------------------------------------------------------
// VẢI CỜ: sóng chạy từ cán ra mép, normal tính theo đạo hàm sóng nên nếp vải ăn sáng thật.
// Hình phẳng nằm trong mặt XY, cán ở x = 0.
// ---------------------------------------------------------------------------
export function createFlagCloth(T, time) {
  const material = (params = {}, amp = 1) => {
    const m = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.80, metalness: 0, ...params });
    const uAmp = { value: amp };
    return chainOnBeforeCompile(m, 'flag-cloth-v2', shader => {
      shader.uniforms.uFlagTime = time; shader.uniforms.uFlagAmp = uAmp;
      shader.vertexShader = 'uniform float uFlagTime, uFlagAmp;\n' + shader.vertexShader
        .replace('#include <beginnormal_vertex>', `float fgPh = modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.9;
#ifdef USE_INSTANCING
fgPh += instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
#endif
float fgL = max(position.x, 0.0), fgT = uv.x;
float fgA = fgT * 6.5 - uFlagTime * 5.2 + fgPh, fgB = fgT * 12.0 - uFlagTime * 8.4 + uv.y * 2.4 + fgPh * 1.3;
float fgGust = 0.72 + 0.28 * sin(uFlagTime * 0.9 + fgPh);
float fgW = (sin(fgA) * 0.115 + sin(fgB) * 0.034) * fgL * uFlagAmp * fgGust;
float fgD = (cos(fgA) * 0.115 * 6.5 + cos(fgB) * 0.034 * 12.0) * fgT * uFlagAmp * fgGust + (sin(fgA) * 0.115 + sin(fgB) * 0.034) * uFlagAmp * fgGust;
float fgYaw = sin(uFlagTime * 1.3 + fgPh * 1.9) * 0.22;
float fgC = cos(fgYaw), fgS = sin(fgYaw);
vec3 objectNormal = normalize(vec3(-fgD, 0.10 * fgT, 1.0));
objectNormal = vec3(objectNormal.x * fgC + objectNormal.z * fgS, objectNormal.y, -objectNormal.x * fgS + objectNormal.z * fgC);`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position.x * (1.0 - 0.06 * uFlagAmp * fgT), position.y - fgL * fgT * (0.10 + 0.05 * sin(fgA * 0.5)), position.z + fgW);
transformed = vec3(transformed.x * fgC + transformed.z * fgS, transformed.y, -transformed.x * fgS + transformed.z * fgC);`);
    });
  };
  const geometry = (w, h, nx = 14, ny = 4) => new T.PlaneGeometry(w, h, nx, ny).translate(w / 2, 0, 0);
  const plain = material();
  // list = [[x, y, z, màu], ...]: cả hàng cờ là 1 draw call
  function row(parent, w, h, list, { nx = 8, ny = 3, cast = true, map = null } = {}) {
    const im = new T.InstancedMesh(geometry(w, h, nx, ny), map ? material({ map }) : plain, list.length), c = new T.Color();
    list.forEach(([x, y, z, hex], i) => { im.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y, z)); im.setColorAt(i, c.setHex(hex)); });
    im.castShadow = cast; im.receiveShadow = false; im.computeBoundingSphere(); im.boundingSphere.radius += w; im.userData.noRaycast = true;
    parent.add(im);
    return im;
  }
  return { material, geometry, row };
}

// ---------------------------------------------------------------------------
// BẢNG LED: chữ vẽ 1 lần, cuộn bằng uniform; mỗi texel là 1 bóng LED tròn khi nhìn gần.
// ---------------------------------------------------------------------------
export function createLedMaterial(T, time, message, { rows = 44, cols = 476, speed = 62 } = {}) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const font = `900 ${Math.round(rows * 0.80)}px ${SANS}`;
  ctx.font = font;
  canvas.width = Math.min(8192, Math.ceil(ctx.measureText(message).width)); canvas.height = rows;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, rows);
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ff2a1a';
  ctx.fillText(message, 0, rows * 0.54);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace; map.wrapS = T.RepeatWrapping; map.anisotropy = 8;
  const m = new T.MeshStandardMaterial({ color: 0x0b0809, roughness: 0.66, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.65 });
  chainOnBeforeCompile(m, 'led-matrix-v1', shader => {
    shader.uniforms.uLedT = time;
    shader.fragmentShader = 'uniform float uLedT;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `{
  vec2 ledN = vec2(${cols.toFixed(1)}, ${rows.toFixed(1)}), texN = vec2(textureSize(emissiveMap, 0));
  vec2 c = vEmissiveMapUv * ledN;
  vec2 flat_ = vec2(c.x + uLedT * ${speed.toFixed(1)}, c.y) / texN;
  vec2 cell = vec2(floor(c.x) + 0.5 + floor(uLedT * ${speed.toFixed(1)}), floor(c.y) + 0.5) / texN;
  vec3 lit = textureGrad(emissiveMap, cell, dFdx(flat_), dFdy(flat_)).rgb;
  float px = max(length(dFdx(c)), length(dFdy(c)));
  float bulb = smoothstep(0.47, 0.26, length(fract(c) - 0.5));
  float k = mix(bulb * 2.3, 1.05, smoothstep(0.25, 0.80, px));
  diffuseColor.rgb += vec3(0.055, 0.030, 0.028) * bulb * (1.0 - smoothstep(0.25, 0.8, px));
  totalEmissiveRadiance *= lit * k * 2.6;
}`);
  });
  return m;
}

export async function createCampusGrounds(T, { scene, kit, fit, props, vehicles, tools, mats, signage, sign, flora, cloth, flagTime, glass, mobile = false, rest = async () => {} }) {
  const { V, S, place, forge } = kit, { lathe, prism, side } = forge;
  const { put, box, mat4, wallRun } = tools;
  const M = kit.Merger(), rnd = mulberry(6006), cast = !mobile;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const zones = new Map();
  // Mỗi khu: 1 nhóm + 1 mẻ chi tiết sơn.
  // dx, dz: chỗ đặt cả khu; chi tiết bên trong giữ tọa độ của bản dựng gốc
  const zone = (name, dx = 0, dz = 0) => {
    if (!zones.has(name)) { const g = new T.Group(); g.name = 'zone_' + name; g.position.set(dx, 0, dz); scene.add(g); zones.set(name, { g, b: kit.Batch('zone_' + name), dx, dz }); }
    return zones.get(name);
  };
  const CHROME = { rough: 0.20, metal: 0.95 }, STEEL = { rough: 0.40, metal: 0.75 }, PAINT = { rough: 0.42 }, CLOTH = { rough: 0.92 };

  // UV theo mét cho khối tiện tròn (worldUV chỉ hợp mặt phẳng).
  function roundUV(g, r, k = 0.42) {
    const u = g.attributes.uv, p = g.attributes.position, n = Math.max(1, Math.round(2 * PI * r * k));
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * n, p.getY(i) * k);
    return g;
  }
  // Tấm tôn từ 2 điểm nóc A, B xuống mép mái E (dưới A). Sóng chạy dọc theo dốc.
  // Mái thấp nằm nhóm riêng: góc nhìn từ trên cất tấm lợp đi khi nhân vật đứng khuất phía dưới, xà gồ giữ nguyên
  const roofs = [];
  const roof = (parent, box, lo, hi) => { const group = new T.Group(); group.name = 'low_roof'; parent.add(group); roofs.push({ group, box, lo, hi }); return group; };
  function sheet(parent, material, A, B, E, thick = 0.035) {
    let a = V(...A), b = V(...B); const e = V(...E);
    let X = b.clone().sub(a), Z = e.clone().sub(a);
    const w = X.length(), L = Z.length(); X.divideScalar(w); Z.divideScalar(L);
    let Y = Z.clone().cross(X);
    if (Y.y < 0) { X.negate(); Y.negate(); }
    const c = a.clone().add(b).multiplyScalar(0.5).addScaledVector(Z, L / 2);
    const g = new T.BoxGeometry(w, thick, L).toNonIndexed(), u = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * 0.78 + 0.13, p.getZ(i) * 0.46);
    M.add(parent, material, g, new T.Matrix4().makeBasis(X, Y, Z).setPosition(c));
  }
  // Rèm/vải xếp ly: mặt sóng sin, mép dưới có thể lượn vòng cung.
  function pleat(w, h, { period = 0.24, amp = 0.045, seg = 6, scallop = 0, arcs = 1 } = {}) {
    const n = Math.round(w / period) * seg, rows = scallop ? 5 : 1, g = new T.PlaneGeometry(w, h, n, rows), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), t = 0.5 - p.getY(i) / h, a = (x / w + 0.5) * n / seg * 2 * PI;
      const cut = scallop ? h * (1 - scallop * (1 - Math.abs(sin((x / w + 0.5) * PI * arcs)))) : h;
      p.setXYZ(i, x + sin(a * 2) * amp * 0.25, h / 2 - t * cut, sin(a) * amp * (0.75 + 0.25 * t) + sin(a * 0.37 + 1) * amp * 0.5);
    }
    g.computeVertexNormals();
    return g;
  }
  const starShape = (r, k = 0.382) => Array.from({ length: 10 }, (_, i) => { const q = i % 2 ? r * k : r, a = PI / 2 + i * PI / 5; return [cos(a) * q, sin(a) * q]; });
  // Giàn thép vuông có thanh chéo giữa a và b (trục bất kỳ).
  function truss(b, a, c, s = 0.22, n = 10, hex = 0xb4bbc2) {
    const A = V(...a), B = V(...c), d = B.clone().sub(A).normalize(), u = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), r = d.clone().cross(u).normalize(); u.copy(r).cross(d).normalize();
    const at = (t, i) => { const [x, y] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4]; return A.clone().lerp(B, t).addScaledVector(r, x * s / 2).addScaledVector(u, y * s / 2).toArray(); };
    for (let i = 0; i < 4; i++) { b.rod(at(0, i), at(1, i), 0.018, hex, { n: 6, ...STEEL }); for (let k = 0; k < n; k++) b.rod(at(k / n, i + (k % 2)), at((k + 1) / n, i + ((k + 1) % 2)), 0.008, hex, { n: 4, ...STEEL }); }
  }

  // ===========================================================================
  // 1. HÀNG RÀO, TƯỜNG BAO
  // ===========================================================================
  const fence = zone('fence'), POST = 2.25;
  const postGeo = forge.mergeGeos([S.box(0.44, POST, 0.44).clone().translate(0, POST / 2, 0), S.box(0.54, 0.34, 0.54).clone().translate(0, 0.17, 0), S.box(0.50, 0.07, 0.50).clone().translate(0, 1.96, 0),
    S.box(0.26, 1.05, 0.475).clone().translate(0, 1.22, 0), S.box(0.475, 1.05, 0.26).clone().translate(0, 1.22, 0)]);
  const capGeo = (() => { const g = lathe([[0.43, 0], [0.43, 0.075], [0.36, 0.105], [0.36, 0.145], [0.045, 0.31], [0, 0.32]], 4, { axis: 'y' }).toNonIndexed(); g.rotateY(PI / 4); g.computeVertexNormals(); return g; })();
  const barGeo = forge.mergeGeos([S.box(0.018, 1.34, 0.018).clone().translate(0, 0.67, 0), new T.ConeGeometry(0.026, 0.13, 4).toNonIndexed().translate(0, 1.42, 0), S.box(0.030, 0.022, 0.030).clone().translate(0, 1.345, 0)]);
  const post = (g, x, z, h = 1) => { put(g, postGeo, mats.wall, mat4(x, 0, z, 1, h, 1)); put(g, capGeo, mats.concrete, mat4(x, POST * h, z, 1, 1, 1)); };
  function fenceRun(x1, x2, z, along = 'x') {
    const L = x2 - x1, n = Math.max(1, Math.round(L / 3.7)), step = L / n, cx = (x1 + x2) / 2, g = fence.g, X = along === 'x';
    const bar = (m, h, d, y, o) => (X ? box(g, m, L, h, d, cx, y, z, o) : box(g, m, d, h, L, z, y, cx, o));
    bar(mats.wall, 0.62, 0.24, 0.31); bar(mats.plinth, 0.20, 0.30, 0.10); bar(mats.concrete, 0.07, 0.34, 0.655);
    for (const [y, h] of [[0.80, 0.040], [1.72, 0.030], [1.92, 0.040]]) bar(mats.iron, h, 0.030, y, { cast: y > 1.8 });
    for (let i = 0; i <= n; i++) X ? post(g, x1 + i * step, z) : post(g, z, x1 + i * step);
    for (let i = 0; i < n; i++) {
      const a = x1 + i * step + 0.25, w = step - 0.5, k = Math.round(w / 0.135);
      for (let j = 0; j <= k; j++) put(g, barGeo, mats.iron, X ? mat4(a + w * j / k, 0.69, z, 1, 1, 1) : mat4(z, 0.69, a + w * j / k, 1, 1, 1), j % 2 === 0 && cast);
    }
  }
  fenceRun(-52, GATE.left, fenceZ); fenceRun(GATE.right, 33, fenceZ); fenceRun(33, parkingGate.left - 0.1, fenceZ); fenceRun(parkingGate.right + 0.1, 79, fenceZ);
  // Hai cánh gà dẫn từ mặt đường vào cổng
  await rest();
  for (const x of [GATE.left, GATE.right]) fenceRun(GATE.z + 0.9, fenceZ, x, 'z');
  // Tường kín phía sau và hai bên
  function solidWall(axis, at, a, b, inner) {
    const L = b - a, c = (a + b) / 2, g = fence.g;
    const w = (m, len, h, t, u, y, off = 0) => axis === 'x' ? box(g, m, len, h, t, u, y, at + off) : box(g, m, t, h, len, at + off, y, u);
    w(mats.wall, L, 2.22, 0.24, c, 1.11); w(mats.plinth, L, 0.36, 0.32, c, 0.18); w(mats.concrete, L, 0.09, 0.40, c, 2.26);
    const n = Math.round(L / 4.4);
    for (let i = 0; i <= n; i++) { w(mats.wall, 0.44, 2.30, 0.42, a + L * i / n, 1.15, inner * 0.02); w(mats.concrete, 0.54, 0.10, 0.54, a + L * i / n, 2.35); }
  }
  await rest();
  for (const w of walls) solidWall(...w);
  await rest();
  for (const [a, b, s] of [[-51.2, -40.5, 1], [-40.0, -27.5, 2], [13.0, 31.5, 3], [41.5, 64.4, 4]]) flora.hedge([a, 37.42], [b, 37.42], 0.62, 0.34, ['hedge', 'broadLight', 'hedge'], { seed: 70 + s, size: 0.34, per: 20 });

  // Dải cỏ có bó vỉa sát hàng rào mặt tiền, và cỏ dại mọc chân tường bao
  function lawn(x1, x2, z1, z2, seed) {
    const g = fence.g, w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, r = mulberry(seed), t = 0.12;
    box(g, mats.lawn, w - t, 0.07, d - t, cx, 0.035, cz, { cast: false });
    for (const z of [z1, z2]) box(g, mats.concrete, w + t, 0.13, t, cx, 0.065, z);
    for (const x of [x1, x2]) box(g, mats.concrete, t, 0.13, d - t, x, 0.065, cz);
    const nx = Math.round(w / 0.62), nz = Math.round(d / 0.62);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x1 + (i + 0.15 + r() * 0.7) * w / nx, z = z1 + (j + 0.15 + r() * 0.7) * d / nz, clump = 0.5 + 0.5 * sin(x * 1.7 + seed) * cos(z * 2.3 + x * 0.6);
      flora.tuft(x, 0.065, z, 0.13 + clump * 0.13 + r() * 0.05, { seed: seed * 997 + i * 31 + j, cell: clump > 0.55 && r() < 0.30 ? 'daisy' : 'grass', cards: 2 });
    }
  }
  lawn(-34.4, -16.4, 33.3, 36.95, 11); lawn(13.0, 33.2, 33.3, 36.95, 12);
  await rest();
  for (const [x, z, k] of [[-32.6, 34.4, 0.62], [-26.6, 34.9, 0.55], [-20.9, 34.6, 0.58], [15.2, 34.7, 0.60], [19.6, 35.1, 0.52], [24.4, 34.6, 0.64], [29.6, 34.9, 0.56]]) flora.bush(x, 0.05 + k * 0.72, z, [k, k * 0.86, k], x < 0 ? ['hedge', 'broadLight', 'pink'] : ['hedge', 'pink', 'broadLight'], { n: 46, size: 0.34, seed: Math.round(x * 7 + 900) });
  await rest();
  {
    const r = mulberry(404);
    await rest();
    for (let i = 0; i < 520; i++) {
      const side = i % walls.length, [axis, at, a, b, inner] = walls[side], u = r(), along = a + (b - a) * r();
      if (sin(along * 0.9) + sin(along * 0.37 + side) < 0.25) continue;
      const off = at + inner * (0.42 + u * u * 0.42), x = axis === 'x' ? along : off, z = axis === 'x' ? off : along;
      flora.tuft(x, 0.0, z, 0.16 + r() * 0.20, { seed: 7000 + i, F: flora.far, cell: r() < 0.16 ? 'daisy' : 'grass', cards: 2 });
    }
  }

  // ===========================================================================
  // 2. CỔNG CHÍNH
  // ===========================================================================
  const gate = zone('gate', 0, GATE.z - 38), g = gate.b, G = gate.g;
  function column(x, r, y0, y1, base) {
    const prof = base ? [[r * 1.20, y0], [r * 1.20, y0 + 0.24], [r * 1.12, y0 + 0.30, 1], [r * 1.05, y0 + 0.36, 1], [r, y0 + 0.44, 1], [r, y1 - 0.40, 1], [r * 1.06, y1 - 0.36], [r * 1.06, y1 - 0.24], [r, y1 - 0.20], [r, y1]] : [[r, y0], [r, y1 - 0.08], [r * 0.93, y1], [0, y1]];
    M.add(G, mats.gateRound, roundUV(lathe(prof, 44, { axis: 'y' }), r), [x, 0, 38]);
  }
  column(-6.3, 0.66, 0, 4.66, true); column(6.3, 0.66, 0, 4.66, true); column(-6.3, 0.60, 5.56, 6.36, false);
  g.add(S.torus(0.40, 0.055, 28, 8), 0xf3efe2, { p: [-6.3, 6.40, 38], r: [PI / 2, 0, 0], ...PAINT });
  M.add(G, mats.globe, new T.SphereGeometry(0.44, 32, 22), [-6.3, 6.82, 38]);
  // Trụ vuông đầu trái, dầm ngang vát chéo đầu phải
  box(G, mats.gateCream, 1.34, 4.66, 1.24, -14.82, 2.33, 38); box(G, mats.plinth, 1.46, 0.34, 1.36, -14.82, 0.17, 38);
  box(G, mats.gateYellow, 0.90, 3.30, 1.27, -14.82, 2.35, 38);
  const beam = new T.Shape([[-15.62, 4.62], [9.45, 4.62], [10.25, 5.58], [-15.62, 5.58]].map(p => new T.Vector2(...p)));
  M.add(G, mats.gateCream, new T.ExtrudeGeometry(beam, { depth: 1.34, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelOffset: -0.025, bevelSegments: 2 }), [0, 0, 37.33]);
  box(G, mats.concrete, 25.4, 0.07, 1.30, -2.75, 5.61, 38);
  await rest();
  for (let i = 0; i < 9; i++) g.cyl(0.085, 0.03, 0xfff0cf, -13.2 + i * 2.55, 4.612, 38, { n: 16, glow: 3.6, rough: 0.3 }).add(S.torus(0.095, 0.012, 18, 5), 0xd9dcdf, { p: [-13.2 + i * 2.55, 4.612, 38], r: [PI / 2, 0, 0], ...STEEL });
  // Bảng LED hai mặt
  const gateLedMat = createLedMaterial(T, flagTime, '   ★   TRƯỜNG THPT NGUYỄN TRÃI — VŨ THƯ   ★   CHÀO MỪNG NĂM HỌC MỚI ' + schoolYear() + '   ★   TỰ HÀO TRUYỀN THỐNG 60 NĂM');
  for (const k of [-1, 1]) {
    await rest();
    const z = 38 + k * 0.76;
    g.rbox(9.46, 1.04, 0.20, 0.02, 0x17181c, 0.2, 5.10, z, { rough: 0.5, metal: 0.3 });
    for (const y of [4.60, 5.60]) g.box(9.50, 0.05, 0.05, 0xb01f1a, 0.2, y, z + k * 0.10, PAINT);
    for (const x of [-4.55, 4.95]) g.box(0.05, 1.04, 0.05, 0xb01f1a, x, 5.10, z + k * 0.10, PAINT);
    const led = new T.Mesh(new T.PlaneGeometry(9.36, 0.90), gateLedMat);
    led.position.set(0.2, 5.10, z + k * 0.104); if (k < 0) led.rotation.y = PI;
    G.add(led);
    for (const x of [-3.4, 0.2, 3.8]) g.rod([x, 4.58, z], [x, 4.44, 38 + k * 0.62], 0.016, 0x2b2e33, { n: 5, ...STEEL });
  }
  // 19 lá cờ hội
  const FLAG = [0x7cc24a, 0xd42a26, 0xe8557e, 0x7b46a8, 0x9bd35a, 0xc9262c, 0xe77aa6, 0xf0b81e, 0x5a3fa0, 0x8a4fc0, 0xd42a26, 0xf0b81e, 0x7fc8d8, 0xe26fae, 0x7b46a8, 0xa9dd9a, 0xd42a26, 0x9ad4e4, 0xf0b81e];
  const flags = [];
  for (let i = 0; i < 19; i++) {
    await rest();
    const x = -14.9 + i * 1.34;
    if (Math.abs(x + 6.3) < 0.55) continue;
    g.rod([x, 5.60, 38], [x, 7.22, 38], 0.016, 0xd9dde2, { n: 7, ...CHROME }).add(S.ball(0.030, 8, 6), 0xd8a93a, { p: [x, 7.24, 38], ...CHROME });
    flags.push([x + 0.014, 6.82, 38, FLAG[i]]);
  }
  cloth.row(G, 0.52, 0.74, flags);

  // Khung cổng đi bộ màu kem vắt qua nóc phòng bảo vệ
  box(G, mats.gateCream, 7.30, 0.32, 0.46, -10.62, 3.80, 38.05); box(G, mats.gateCream, 0.36, 3.66, 0.46, -7.18, 1.83, 38.05);
  await rest();
  for (const x of [-12.7, -10.3]) box(G, mats.gateYellow, 0.22, 0.50, 0.30, x, 3.39, 38.05);
  // Đèn tường soi chỗ bác bảo vệ đứng (nguồn sáng khai trong atmosphere.js)
  g.at([-7.18, 2.40, 37.82], [0, PI, 0], 1, () => {
    g.add(lathe([[0, 0], [0.075, 0], [0.070, 0.022, 1], [0.030, 0.034, 1], [0, 0.034]], 20, { axis: 'z', hard: false }), 0x1f2a26, { p: [0, 0.02, 0], rough: 0.46, metal: 0.55 });
    g.tube([[0, 0.02, 0.03], [0, 0.05, 0.13], [0, 0.13, 0.20], [0, 0.15, 0.25]], 0.011, 0x1f2a26, { seg: 14, n: 7, rough: 0.46, metal: 0.55 });
    g.add(lathe([[0, 0.150], [0.030, 0.146, 1], [0.110, 0.095, 1], [0.128, 0.070], [0.122, 0.066]], 24, { axis: 'y', hard: false }), 0x1f2a26, { p: [0, 0, 0.27], rough: 0.46, metal: 0.55 }).add(S.ball(0.078, 18, 12), 0xffe9b8, { p: [0, 0.030, 0.27], glow: 4, rough: 0.2 });
  });
  // Cánh cửa đi bộ mở vào trong
  g.at([-9.16, 0, 37.7], [0, 1.30, 0], 1, () => {
    for (const [w, h, x, y] of [[1.0, 0.05, 0.5, 0.14], [1.0, 0.05, 0.5, 1.92], [0.05, 1.82, 0.02, 1.03], [0.05, 1.82, 0.98, 1.03]]) g.box(w, h, 0.04, 0x2b4a41, x, y, 0, STEEL);
    for (let i = 1; i < 8; i++) g.box(0.018, 1.78, 0.018, 0x2b4a41, i * 0.123, 1.03, 0, STEEL);
  });

  // ---- Phòng bảo vệ: tường, cửa thật, nhìn thấy đồ đạc bên trong ----
  const gh = { y: 0, h: 3.02, outer: mats.gateCream, inner: mats.room, t: 0.2, sill: 1.04, head: 2.26, skirt: false };
  wallRun(G, { ...gh, axis: 'x', at: 39.25, a: -13.7, b: -9.3, out: 1, wins: [{ c: -12.5, w: 1.45 }, { c: -10.45, w: 1.45 }], shade: true, open: true });
  wallRun(G, { ...gh, axis: 'x', at: 35.95, a: -13.7, b: -9.3, out: -1, wins: [{ c: -12.65, w: 1.40 }], door: { c: -10.55, w: 1.20, h: 2.26 } });
  wallRun(G, { ...gh, axis: 'z', at: -9.4, a: 36.05, b: 39.15, out: 1, wins: [{ c: 37.55, w: 1.55 }], shade: true, open: true });
  wallRun(G, { ...gh, axis: 'z', at: -13.6, a: 36.05, b: 39.15, out: -1 });
  box(G, mats.plinth, 4.52, 0.22, 3.62, -11.5, 0.02, 37.6); box(G, mats.tile, 4.1, 0.04, 3.2, -11.5, 0.125, 37.6, { cast: false });
  box(G, mats.concrete, 5.0, 0.16, 4.1, -11.5, 3.10, 37.6); box(G, mats.room, 4.1, 0.03, 3.2, -11.5, 3.0, 37.6, { cast: false });
  await rest();
  for (const k of [-1, 1]) { box(G, mats.gateCream, 5.0, 0.20, 0.12, -11.5, 3.27, 37.6 + k * 1.99); box(G, mats.gateCream, 0.12, 0.20, 3.86, -11.5 + k * 2.44, 3.27, 37.6); }
  sign('PHÒNG BẢO VỆ', 2.0, 0.34, -10.95, 2.62, 35.82, G, '#254a6b', '#fff5d1', PI);
  sign('XE XUỐNG DẮT MÁY · XUẤT TRÌNH THẺ', 1.9, 0.26, -11.48, 0.62, 39.37, G, '#a5231c', '#fff3c9', 0);
  fit.fan(G, -11.5, 2.80, 37.6);
  put(G, fit.unit.lampTube, mats.lamp, mat4(-11.5, 2.62, 38.6, 1.55, 0.06, 0.12), false);
  put(G, fit.unit.teacherDesk, mats.wood, mat4(-10.65, 0.535, 38.62, 1.28, 0.78, 0.62, PI), cast);
  put(G, fit.unit.chair, mats.wood, mat4(-10.65, 0.405, 38.02, 0.46, 0.52, 0.46, 0), cast);
  g.at([-10.65, 0.927, 38.62], [0, 0, 0], 1, () => {
    g.box(0.24, 0.022, 0.31, 0x7f1f24, -0.30, 0.012, 0, { r: [0, 0.2, 0], rough: 0.5 }).rbox(0.19, 0.055, 0.21, 0.02, 0xc9c4b5, 0.38, 0.028, 0.04, { rough: 0.35 }).rbox(0.21, 0.035, 0.055, 0.016, 0xc9c4b5, 0.38, 0.078, 0.02, { rough: 0.35 });
    g.add(lathe([[0, 0], [0.055, 0], [0.060, 0.02], [0.058, 0.20], [0.040, 0.235], [0.045, 0.26], [0, 0.27]], 16, { axis: 'y' }), 0x9c2f27, { p: [0.06, 0, 0.12], rough: 0.25 });
    for (let i = 0; i < 3; i++) g.cyl(0.022, 0.045, 0xf4f2ea, 0.02 + i * 0.055, 0.023, -0.03, { n: 10, r2: 0.028, rough: 0.2 });
  });
  g.rbox(0.72, 0.52, 0.06, 0.01, 0x8a5a2e, -13.47, 1.75, 37.4, { r: [0, PI / 2, 0], rough: 0.5 });
  await rest();
  for (let i = 0; i < 18; i++) g.box(0.012, 0.055, 0.022, i % 3 ? 0xd1a63f : 0xc4c9ce, -13.425, 1.90 - Math.floor(i / 6) * 0.15, 37.14 + (i % 6) * 0.105, CHROME);
  g.add(S.cyl(0.16, 0.04, 22), 0x274f86, { p: [-13.46, 2.45, 38.3], r: [0, 0, PI / 2], rough: 0.35 }).add(S.cyl(0.138, 0.004, 22), 0xfbfaf4, { p: [-13.437, 2.45, 38.3], r: [0, 0, PI / 2] });

  // ---- Cổng xếp inox: khung vòm trượt + nan chéo co giãn thật theo độ mở ----
  const BAYS = 14, SPAN = 5.40, LINK = Math.hypot(SPAN / BAYS, 0.56), gateParts = {};
  await rest();
  {
    const f = kit.Batch('gate_frame'), l = kit.Batch('gate_link'), h = kit.Batch('gate_head'), inox = { rough: 0.17, metal: 0.96 }, c = 0xd6dbe0;
    f.tube([[0, 0.10, -0.21], [0, 1.16, -0.21], [0, 1.40, -0.16], [0, 1.49, 0], [0, 1.40, 0.16], [0, 1.16, 0.21], [0, 0.10, 0.21]], 0.019, c, { seg: 18, n: 7, ...inox });
    f.tube([[0, 1.02, -0.20], [0, 1.22, -0.10], [0, 1.29, 0], [0, 1.22, 0.10], [0, 1.02, 0.20]], 0.009, c, { seg: 10, n: 5, ...inox }).add(S.ball(0.030, 9, 7), 0xd8a93a, { p: [0, 1.525, 0], ...CHROME });
    await rest();
    for (const y of [0.24, 0.80, 1.02]) f.rod([0, y, -0.21], [0, y, 0.21], 0.011, c, { n: 6, ...inox });
    await rest();
    for (const z of [-0.21, 0.21]) f.cyl(0.050, 0.026, 0x23262b, 0, 0.055, z, { r: [PI / 2, 0, 0], n: 12, rough: 0.6 }).box(0.036, 0.08, 0.040, 0x8d949b, 0, 0.115, z, STEEL);
    l.box(LINK, 0.030, 0.007, c, 0, 0, 0, inox); for (const x of [-0.5, 0, 0.5]) l.cyl(0.014, 0.022, 0xaeb5bc, x * LINK * 0.97, 0, 0, { r: [PI / 2, 0, 0], n: 8, ...STEEL });
    h.rbox(0.34, 1.34, 0.56, 0.04, 0xcfd5da, 0, 0.74, 0, { seg: 2, ...inox }).rbox(0.36, 0.30, 0.58, 0.03, 0x22262c, 0, 0.18, 0, { rough: 0.5 });
    await rest();
    for (let i = 0; i < 6; i++) h.box(0.346, 0.075, 0.562, i % 2 ? 0x17181b : 0xf2c12e, 0, 0.42 + i * 0.075, 0, { rough: 0.4 });
    h.box(0.020, 0.26, 0.42, 0x101215, 0.172, 1.14, 0, { rough: 0.2 }); for (let i = 0; i < 3; i++) h.box(0.006, 0.030, 0.30 - i * 0.07, 0xff4a2a, 0.184, 1.21 - i * 0.07, 0, { glow: 3 });
    h.cyl(0.048, 0.09, 0xff8a1e, 0, 1.455, 0, { n: 14, rough: 0.15, glow: 3.2 }).cyl(0.060, 0.025, 0x23262b, 0, 1.415, 0, { n: 14 });
    const blank = n => Array.from({ length: n }, () => new T.Matrix4());
    Object.assign(gateParts, { frame: f.instanced(blank((BAYS + 1) * 2), G, { cast }), link: l.instanced(blank(BAYS * 16), G, { cast: false }), head: h.instanced(blank(2), G, { cast }) });
  }
  let gateK = -1;
  // k = 1: đóng kín, k = 0.17: thu gọn sát trụ.
  function setGate(k) {
    if (Math.abs(k - gateK) < 1e-4) return;
    gateK = k;
    const bw = SPAN / BAYS * k, rise = Math.sqrt(LINK * LINK - bw * bw), ang = Math.atan2(rise, bw), m = new T.Matrix4(), r = new T.Matrix4();
    let nf = 0, nl = 0;
    for (const s of [-1, 1]) {
      const x0 = s * 5.56, dir = -s;
      for (let i = 0; i <= BAYS; i++) gateParts.frame.setMatrixAt(nf++, m.makeTranslation(x0 + dir * i * bw, 0, 38));
      for (let i = 0; i < BAYS; i++) for (const z of [-0.185, 0.185]) for (const row of [0, 1]) for (const d of [-1, 1]) {
        r.makeRotationZ(d * ang); m.makeTranslation(x0 + dir * (i + 0.5) * bw, 0.13 + rise * (row + 0.5) * 0.97, 38 + z + d * 0.007).multiply(r);
        gateParts.link.setMatrixAt(nl++, m);
      }
      gateParts.head.setMatrixAt(s < 0 ? 0 : 1, m.makeTranslation(x0 + dir * (SPAN * k + 0.02), 0, 38).multiply(r.makeRotationY(s < 0 ? 0 : PI)));
    }
    for (const p of Object.values(gateParts)) { p.instanceMatrix.needsUpdate = true; p.computeBoundingSphere(); }
  }
  setGate(0.17);
  await rest();
  for (const z of [37.79, 38.21]) g.box(11.2, 0.014, 0.036, 0x9aa1a8, 0, 0.027, z, STEEL);

  // ---- Cổng trượt lán xe ----
  const parkingPanel = new T.Group(); parkingPanel.name = 'parking_panel'; scene.add(parkingPanel);
  await rest();
  {
    const b = kit.Batch('parking_panel'), w = parkingGate.right - parkingGate.left, c = 0x2c4b43;
    await rest();
    for (const [y, h] of [[0.16, 0.10], [0.74, 0.06], [1.66, 0.05], [1.86, 0.07]]) b.box(w, h, 0.065, c, 0, y, 0, STEEL);
    await rest();
    for (const x of [-w / 2 + 0.035, 0, w / 2 - 0.035]) b.box(0.07, 1.76, 0.065, c, x, 1.0, 0, STEEL);
    b.box(w - 0.1, 0.50, 0.014, 0x355b51, 0, 0.45, 0, STEEL);
    const n = Math.round(w / 0.15);
    await rest();
    for (let i = 1; i < n; i++) { const x = -w / 2 + w * i / n; b.box(0.020, 1.10, 0.020, c, x, 1.31, 0, STEEL).add(S.cone(0.026, 0.12, 4), 0xd0a23a, { p: [x, 1.93, 0], ...CHROME }); }
    await rest();
    for (let i = 0; i < 6; i++) for (const k of [-1, 1]) b.rod([-w / 2 + 0.05 + i * (w - 0.1) / 6, k > 0 ? 0.22 : 0.69, 0.012], [-w / 2 + 0.05 + (i + 1) * (w - 0.1) / 6, k > 0 ? 0.69 : 0.22, 0.012], 0.009, 0x46705f, { n: 4, ...STEEL });
    await rest();
    for (const x of [-w * 0.40, w * 0.40]) b.cyl(0.075, 0.05, 0x1f2226, x, 0.075, 0, { r: [PI / 2, 0, 0], n: 16, rough: 0.5 });
    b.tube([[-w * 0.43, 0.94, 0.03], [-w * 0.43, 0.96, 0.10], [-w * 0.43, 1.22, 0.10], [-w * 0.43, 1.24, 0.03]], 0.013, 0xd8dde2, { seg: 10, n: 6, ...CHROME });
    b.build(parkingPanel, { cast: true });
    sign('CỔNG LÁN XE', 1.30, 0.26, 0, 1.18, 0.045, parkingPanel, '#254a6b', '#fff5d1', 0); sign('CỔNG LÁN XE', 1.30, 0.26, 0, 1.18, -0.045, parkingPanel, '#254a6b', '#fff5d1', PI);
  }
  await rest();
  for (const x of [parkingGate.left, parkingGate.right]) post(fence.g, x, fenceZ, 0.98);
  fence.b.box(parkingGate.right - parkingGate.left + parkingGate.slide, 0.022, 0.045, 0x9aa1a8, (parkingGate.left + parkingGate.right + parkingGate.slide) / 2, 0.022, parkingGate.z, STEEL);

  // ---- Đèn cột 5 bóng ----
  await rest();
  for (const [x, z] of streetLamps) fence.b.at([x, 0, z], [0, 0, 0], 1, () => props.fiveGlobeLamp(fence.b, (p, r) => M.add(fence.g, mats.globe, new T.SphereGeometry(r, 20, 14), [x + p[0], p[1], z + p[2]])));
  // Banner 60 năm treo trên hàng rào
  signage.panel('banner60', 4.6, 1.42, (c, W, H) => {
    const s = c.createLinearGradient(0, 0, W, H); s.addColorStop(0, '#f6fbff'); s.addColorStop(1, '#bfe0f4'); c.fillStyle = s; c.fillRect(0, 0, W, H);
    c.fillStyle = '#1d4f8f'; c.fillRect(0, H * 0.80, W, H * 0.20);
    kit.fitText(c, 'TRƯỜNG THPT NGUYỄN TRÃI', W * 0.5, H * 0.905, W * 0.86, H * 0.13, { weight: 800, fill: '#fff' });
    kit.fitText(c, '60', W * 0.17, H * 0.45, W * 0.30, H * 0.62, { weight: 900, fill: '#c9282b' });
    kit.fitText(c, 'NĂM', W * 0.31, H * 0.62, W * 0.12, H * 0.16, { weight: 900, fill: '#1d4f8f' });
    kit.fitText(c, 'Chào mừng kỷ niệm', W * 0.68, H * 0.20, W * 0.56, H * 0.17, { weight: 700, family: 'Georgia, serif', fill: '#a3262c' });
    kit.fitText(c, 'THÀNH LẬP TRƯỜNG', W * 0.68, H * 0.41, W * 0.58, H * 0.17, { weight: 900, fill: '#1d4f8f' });
    kit.fitText(c, '1965 - 2025', W * 0.68, H * 0.62, W * 0.50, H * 0.17, { weight: 800, fill: '#c9282b' });
  }, fence.g, [-20.0, 1.52, 38.09], [0, 0, 0], 230);
  fence.b.box(4.66, 1.48, 0.02, 0xd8dde2, -20.0, 1.52, 38.06, { rough: 0.6 });

  // Vỉa hè, bó vỉa, vạch sơn, hố ga
  const road = zone('road'), rb = road.b, R = road.g;
  for (const [a, b] of [[-109, -15.4], [11.3, 39.7], [45.0, 79]]) {
    await rest();
    box(R, mats.sidewalk, b - a, 0.05, 3.55, (a + b) / 2, 0.028, 40.35, { cast: false });
    const n = Math.round((b - a) / 1.0);
    for (let i = 0; i < n; i++) box(R, mats.concrete, (b - a) / n - 0.014, 0.10, 0.20, a + (b - a) * (i + 0.5) / n, 0.025, 42.22, { cast: false });
  }
  box(R, mats.sidewalk, 230, 0.16, 3.0, 0, 0.06, 55.1, { cast: false }); for (let i = 0; i < 150; i++) box(R, mats.concrete, 1.486, 0.18, 0.20, -112 + i * 1.5, 0.065, 53.55, { cast: false });
  const LINE = { rough: 0.7 };
  await rest();
  for (let x = -110; x <= 110; x += 6) if (Math.abs(x) > 5) rb.box(3.0, 0.008, 0.14, 0xf0e9d2, x, 0.025, 47.9, LINE);
  await rest();
  for (const z of [42.55, 53.2]) for (const k of [-1, 1]) rb.box(100, 0.008, 0.13, 0xf1efe6, k * 60, 0.025, z, LINE);
  await rest();
  for (let i = 0; i < 12; i++) rb.box(4.2, 0.008, 0.46, 0xf4f2ea, 0, 0.026, 42.9 + i * 0.90, LINE);
  await rest();
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) rb.box(0.22, 0.014, 10.3, 0xf2c94a, s * (17 + i * 0.62), 0.026, 47.9, LINE);
  await rest();
  for (const [x, z] of [[-30, 45.2], [24, 50.6], [52, 45.4], [-8.5, 50.8]]) rb.cyl(0.36, 0.012, 0x4b4e50, x, 0.024, z, { n: 24, ...STEEL }).add(S.torus(0.31, 0.012, 24, 4), 0x36393b, { p: [x, 0.028, z], r: [PI / 2, 0, 0], ...STEEL }).add(S.torus(0.17, 0.010, 18, 4), 0x36393b, { p: [x, 0.028, z], r: [PI / 2, 0, 0], ...STEEL });
  await rest();
  for (let x = -60; x <= 60; x += 15) if (Math.abs(x) > 12) { rb.box(0.70, 0.012, 0.32, 0x3a3d3f, x, 0.024, 42.46, STEEL); for (let i = 0; i < 6; i++) rb.box(0.035, 0.010, 0.26, 0x15171a, x - 0.27 + i * 0.108, 0.029, 42.46); }
  // Biển báo khu vực trường học
  await rest();
  for (const [x, rot] of [[-27.5, PI / 2], [27.5, -PI / 2]]) rb.at([x, 0, 41.75], [0, rot, 0], 1, () => {
    props.signPost(rb, 2.75);
    const tri = (r, d, hex, z) => rb.add(prism([[0, r], [r * 0.866, -r / 2], [-r * 0.866, -r / 2]], d, 0.004), hex, { p: [0, 2.45, z], ...PAINT });
    tri(0.44, 0.016, 0xc6261c, 0.040); tri(0.36, 0.010, 0xf6d23c, 0.052);
    for (const [k, s] of [[-0.075, 1], [0.085, 0.82]]) { rb.add(S.ball(0.036, 8, 6), 0x15181c, { p: [k, 2.42 + 0.165 * s, 0.062], s: [s, s, 0.3] }).box(0.060 * s, 0.13 * s, 0.006, 0x15181c, k, 2.42 + 0.06 * s, 0.061).rod([k, 2.42, 0.061], [k + 0.05 * s, 2.29, 0.061], 0.012, 0x15181c, { n: 4 }).rod([k, 2.42, 0.061], [k - 0.045 * s, 2.29, 0.061], 0.012, 0x15181c, { n: 4 }); }
    rb.rbox(0.84, 0.30, 0.020, 0.01, 0xf4f3ec, 0, 1.82, 0.040);
  });
  signage.panel('truonghoc', 0.80, 0.26, (c, W, H) => { c.fillStyle = '#1f4f9a'; c.fillRect(0, 0, W, H); kit.fitText(c, 'TRƯỜNG HỌC · ĐI CHẬM', W / 2, H * 0.54, W * 0.9, H * 0.52, { weight: 800, fill: '#fff' }); }, R, [-27.449, 1.82, 41.75], [0, PI / 2, 0], 260);
  signage.panel('truonghoc', 0.80, 0.26, null, R, [27.449, 1.82, 41.75], [0, -PI / 2, 0], 260);
  // Xe đỗ sát lề trước cổng
  vehicles.cars(R, [[-28.0, 'hatch', 0xb8231f], [-22.6, 'suv', 0x1f252e], [-17.0, 'sedan', 0xe8edf2]].map(([x, type, hex]) => ({ type, hex, x, y: 0.02, z: 43.45, rotY: PI / 2 })), { signs: signage, cast: !mobile });

  // ===========================================================================
  // 3. SÂN KHẤU LỄ ĐÀI
  // ===========================================================================
  const SX = STAGE.x, SZ = STAGE.back + 19.35, stage = zone('stage', SX, SZ), s = stage.b, St = stage.g;
  await rest();
  {
    // Bục lát gạch đỏ, năm bậc trải hết bề ngang phía trước
    const front = STAGE.front - SZ, W = STAGE.half * 2, rise = STAGE.h / (STAGE.steps + 1);
    box(St, mats.stageTile, W + 0.2, STAGE.h, front + 19.35, 0, STAGE.h / 2, (front - 19.35) / 2);
    await rest();
    for (let i = 0; i < STAGE.steps; i++) {
      const h = rise * (i + 1), z = front + STAGE.step * (STAGE.steps - i - 0.5);
      box(St, mats.stageTile, W, h, STAGE.step + (i ? 0 : 0.01), 0, h / 2, z);
      s.box(W + 0.02, 0.030, 0.035, 0x7d2f24, 0, h - 0.012, z + STAGE.step / 2 - 0.012, { rough: 0.55 });
    }
    s.box(W + 0.22, 0.030, 0.035, 0x7d2f24, 0, STAGE.h - 0.012, front + 0.004, { rough: 0.55 });
  }
  // Giàn đèn + phông nhung
  await rest();
  for (const k of [-1, 1]) truss(s, [k * 6.12, 0.72, -19.28], [k * 6.12, 5.42, -19.28], 0.24, 13);
  truss(s, [-6.12, 5.30, -19.28], [6.12, 5.30, -19.28], 0.24, 30);
  M.add(St, mats.velvetGold, pleat(11.6, 3.95, { period: 0.27, amp: 0.055 }), [0, 2.70, -19.16]);
  await rest();
  for (const k of [-1, 1]) M.add(St, mats.velvetRed, pleat(1.15, 4.10, { period: 0.16, amp: 0.065 }), [k * 5.35, 2.77, -19.02]);
  M.add(St, mats.velvetRed, pleat(11.9, 0.82, { period: 0.20, amp: 0.05, scallop: 0.42, arcs: 9 }), [0, 4.42, -18.94]);
  s.box(11.95, 0.045, 0.05, 0xe2b03a, 0, 4.81, -18.92, { rough: 0.35, metal: 0.6 });
  await rest();
  for (let i = 0; i <= 118; i++) { const t = i / 118, y = 4.83 - 0.82 * (1 - 0.42 * (1 - Math.abs(sin(t * PI * 9)))); s.box(0.030, 0.085, 0.012, 0xe8bb45, -5.93 + t * 11.86, y - 0.030, -18.93, { rough: 0.5, metal: 0.4 }); }
  // Quốc kỳ + sao vàng dập nổi
  M.add(St, mats.velvetRed, new T.BoxGeometry(3.05, 2.03, 0.035), [-3.30, 2.85, -18.98]);
  await rest();
  for (const [w, h, x, y] of [[3.13, 0.04, -3.30, 3.875], [3.13, 0.04, -3.30, 1.825], [0.04, 2.05, -4.845, 2.85], [0.04, 2.05, -1.755, 2.85]]) s.box(w, h, 0.055, 0xd9b25a, x, y, -18.97, { rough: 0.3, metal: 0.8 });
  s.add(prism(starShape(0.60), 0.05, 0.010), 0xffd21c, { p: [-3.30, 2.80, -18.945], rough: 0.35, metal: 0.15 });
  signage.letters('DẠY TỐT - HỌC TỐT', 5.5, 0.66, 1.56, 3.24, -19.03, St, '#c11f1c');
  signage.letters('RÈN ĐỨC LUYỆN TÀI · VÌ NGÀY MAI LẬP NGHIỆP', 5.5, 0.30, 1.56, 2.62, -19.03, St, '#a81a18');
  sign('NƯỚC CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 12.1, 0.72, 0, 5.36, -19.08, St, '#c41d1d', '#ffed6e', 0);
  // Đèn sân khấu
  await rest();
  for (let i = 0; i < 7; i++) { const x = -5.1 + i * 1.7; s.at([x, 5.02, -18.90], [0.62, 0, 0], 1, () => s.add(S.cyl(0.085, 0.24, 14, 0.105), 0x1c1e22, { r: [PI, 0, 0], rough: 0.5 }).cyl(0.080, 0.012, 0xfff2d0, 0, -0.122, 0, { n: 14, glow: 4, rough: 0.2 }).box(0.23, 0.02, 0.03, 0x2b2e33, 0, 0.03, 0, STEEL)); s.rod([x, 5.04, -18.92], [x, 5.22, -19.16], 0.010, 0x2b2e33, { n: 4, ...STEEL }); }
  // Bục phát biểu
  s.at([0, 0.72, -17.1], [0, 0, 0], 1, () => {
    s.add(side([[-0.20, 0], [0.20, 0], [0.24, 1.02], [0.20, 1.06], [-0.24, 1.18], [-0.24, 1.02]], 0.62, 0.012, { seg: 1 }), 0x6e3a1c, { rough: 0.34 });
    s.rbox(0.78, 0.07, 0.56, 0.012, 0x522a14, 0, 0.035, 0, { rough: 0.35 }).add(S.box(0.74, 0.030, 0.56), 0x7d4522, { p: [0, 1.135, 0.0], r: [0.25, 0, 0], rough: 0.30 });
    s.box(0.50, 0.66, 0.014, 0x84502a, 0, 0.54, 0.232, { r: [-0.038, 0, 0], rough: 0.32 }).add(S.cyl(0.155, 0.018, 28), 0xc41d1d, { p: [0, 0.62, 0.248], r: [PI / 2 - 0.038, 0, 0], rough: 0.4 }).add(S.torus(0.158, 0.012, 28, 6), 0xd9b25a, { p: [0, 0.62, 0.252], r: [-0.038, 0, 0], ...CHROME }).add(prism(starShape(0.105), 0.016, 0.003), 0xffd21c, { p: [0, 0.615, 0.262], r: [-0.038, 0, 0], rough: 0.35 });
    for (const k of [-1, 1]) s.tube([[k * 0.11, 1.10, -0.10], [k * 0.10, 1.30, -0.10], [k * 0.07, 1.42, -0.16], [k * 0.05, 1.46, -0.24]], 0.0065, 0x1c1e22, { seg: 10, n: 6 }).add(S.ball(1, 10, 8), 0x101113, { p: [k * 0.048, 1.462, -0.262], s: [0.020, 0.020, 0.034], rough: 0.9 });
    s.box(0.21, 0.004, 0.297, 0xfbfaf3, -0.10, 1.155, -0.02, { r: [0.25, 0, 0] }).box(0.21, 0.004, 0.297, 0xf4f2e6, 0.13, 1.155, -0.02, { r: [0.25, 0.08, 0] });
  });
  await rest();
  for (let i = 0; i < 9; i++) flora.pot(SX - 0.42 + (i % 9) * 0.105, 1.80 - 0.72 + 0.10, SZ - 16.79 - (i % 2) * 0.03, 0.035, [['pink', 'white', 'yellow'][i % 3]], { seed: 300 + i, size: 0.15, n: 5, h: 0.6, glaze: 0x6e3a1c });
  // Loa đứng hai bên
  await rest();
  for (const k of [-1, 1]) s.at([k * 6.45, 0.72, -18.45], [0, -k * 0.35, 0], 1, () => {
    for (const [y, h] of [[0.40, 0.78], [1.10, 0.58]]) {
      s.rbox(0.52, h, 0.46, 0.02, 0x17181b, 0, y, 0, { rough: 0.75 }).box(0.47, h - 0.05, 0.012, 0x24262a, 0, y, 0.232, { rough: 0.9 });
      s.add(S.torus(0.165, 0.022, 26, 6), 0x34373c, { p: [0, y - (y > 1 ? 0.06 : 0.10), 0.240] }).add(S.cone(0.150, 0.05, 24), 0x101113, { p: [0, y - (y > 1 ? 0.06 : 0.10), 0.222], r: [-PI / 2, 0, 0], rough: 0.85 }).add(S.ball(0.050, 12, 8), 0x2a2d31, { p: [0, y - (y > 1 ? 0.06 : 0.10), 0.232], s: [1, 1, 0.5], rough: 0.4 });
      s.rbox(0.30, 0.10, 0.02, 0.01, 0x0f1012, 0, y + h / 2 - 0.10, 0.238, { rough: 0.6 });
    }
  });
  // Hoa chân phông
  await rest();
  for (let i = 0; i < 13; i++) if (Math.abs(i - 6) > 0) flora.pot(SX - 5.4 + i * 0.9, 0.72, SZ - 18.62, 0.17, i % 2 ? ['pink', 'white', 'pink'] : ['yellow', 'broadLight', 'yellow'], { seed: 320 + i, size: 0.30, n: 15, glaze: i % 2 ? 0xe9e4d6 : 0xa4552f });

  // ===========================================================================
  // 4. HỘP THƯ CONFESSION, GHẾ ĐÁ, THÙNG RÁC
  // ===========================================================================
  const yard = zone('yard'), y = yard.b, Y = yard.g;
  await rest();
  {
    const mx = 3.2, mz = mailSpot.z - 4.0, mail = zone('mail', mx, mz), y = mail.b, Y = mail.g;
    const W = 0x7a4a25, wood = { rough: 0.42 };
    await rest();
    for (const z of [2.85, 5.15]) y.box(0.11, 2.30, 0.11, W, 25.12, 1.15, z, wood).box(0.22, 0.10, 0.22, 0x55301a, 25.12, 0.05, z, wood).rod([25.12, 1.90, z], [24.62, 2.27, z], 0.028, W, { n: 6, ...wood });
    y.box(0.05, 1.34, 2.20, 0x1f5b45, 25.13, 1.36, 4.0, { rough: 0.95 }); for (const [h, yy] of [[0.08, 2.04], [0.08, 0.68]]) y.box(0.10, h, 2.30, W, 25.10, yy, 4.0, wood);
    // Mái ngói nhỏ
    await rest();
    for (const k of [-1, 1]) y.at([24.98 + k * 0.40, 2.42, 4.0], [0, 0, -k * 0.42], 1, () => { y.box(0.92, 0.035, 2.90, 0x9c3a28, 0, 0, 0, { rough: 0.7 }); for (let i = 0; i < 15; i++) y.cyl(0.040, 0.93, 0xb5482f, 0, 0.022, -1.36 + i * 0.194, { r: [0, 0, PI / 2], n: 7, rough: 0.7 }); });
    y.cyl(0.055, 2.94, 0x8f3322, 24.98, 2.615, 4.0, { r: [PI / 2, 0, 0], n: 8, rough: 0.7 });
    sign('CONFESSION · ĐOÀN TRƯỜNG', 2.1, 0.30, 25.04, 2.18, 4.0, Y, '#224637', '#ffefad', -PI / 2);
    // Giấy tâm sự ghim trên bảng nỉ
    await rest();
    for (let i = 0; i < 22; i++) {
      const side_ = i % 2 ? 1 : -1, z = 4.0 + side_ * (0.50 + rnd() * 0.46), yy = 0.90 + rnd() * 0.98, c = pick([0xfdf3a8, 0xf9c6d2, 0xbfe6f2, 0xd6f0c0, 0xfffdf6, 0xf6d7a8]), w = 0.15 + rnd() * 0.05;
      y.box(0.004, w, w, c, 25.098 - i * 0.0006, yy, z, { r: [(rnd() - 0.5) * 0.35, 0, 0] }).add(S.ball(0.011, 6, 5), pick([0xd23a2e, 0x2f6fc0, 0xe8b32c]), { p: [25.090, yy + w * 0.38, z], rough: 0.25 });
      for (let k = 0; k < 3; k++) y.box(0.002, 0.007, w * (0.45 + rnd() * 0.25), 0x6c7682, 25.094 - i * 0.0006, yy + 0.02 - k * 0.030, z);
    }
    // Thùng thư đỏ nắp vòm
    y.add(prism([[-0.27, 0], [0.27, 0], [0.27, 0.52], ...Array.from({ length: 9 }, (_, i) => { const a = i * PI / 8; return [cos(a) * 0.27, 0.52 + sin(a) * 0.20]; }), [-0.27, 0.52]], 0.40, 0.018), 0xc0291f, { p: [24.78, 0.86, 4.0], r: [0, -PI / 2, 0], rough: 0.26, metal: 0.1 });
    y.box(0.10, 0.86, 0.10, 0x33373c, 24.80, 0.43, 4.0, STEEL).box(0.42, 0.04, 0.42, 0x33373c, 24.80, 0.02, 4.0, STEEL).rbox(0.030, 0.035, 0.32, 0.008, 0x15171a, 24.570, 1.40, 4.0, { rough: 0.4 }).rbox(0.045, 0.012, 0.36, 0.005, 0xd8dde2, 24.560, 1.428, 4.0, CHROME);
    y.box(0.010, 0.13, 0.20, 0xfffaf0, 24.556, 1.445, 4.02, { r: [0.12, 0, 0.35] }).add(prism([[0, -0.075], [0.075, 0.005], [0.066, 0.052], [0.036, 0.066], [0, 0.042], [-0.036, 0.066], [-0.066, 0.052], [-0.075, 0.005]], 0.008, 0.002), 0xfff4ea, { p: [24.572, 1.20, 4.0], r: [0, -PI / 2, 0], rough: 0.4 });
    sign('HỘP THƯ (E)', 0.44, 0.13, 24.570, 1.00, 4.0, Y, '#8f2019', '#fff4cc', -PI / 2, { frame: false, density: 420 });
    await rest();
    for (const z of [2.62, 5.38]) flora.pot(25.0 + mx, 0, z + mz, 0.21, ['pink', 'hedge', 'white'], { seed: 340 + z, size: 0.30, n: 18, glaze: 0x2d5f6b });
  }
  // Ghế granito hội phụ huynh tặng
  await rest();
  {
    const H = seatProfile.outdoor.height, bench = benches.filter(b => b.kind === 'outdoor');
    const slab = side([[-0.25, 0], [0.265, 0], [0.285, 0.022], [0.265, 0.055], [-0.25, 0.055]], 1.92, 0.010, { seg: 2 });
    const backG = side([[-0.045, 0], [0.045, 0], [0.035, 0.40], [0.012, 0.445], [-0.012, 0.445], [-0.035, 0.40]], 1.86, 0.010, { seg: 2 });
    const legG = side([[-0.20, 0], [0.22, 0], [0.19, 0.15], [0.10, 0.33], [0.09, 0.62], [0.20, 0.83], [0.24, 1], [-0.24, 1], [-0.20, 0.83], [-0.13, 0.58], [-0.14, 0.29]].map(([z, u]) => [z, u * (H - 0.055)]), 0.13, 0.010, { seg: 1 });
    const seatGeo = forge.mergeGeos([slab.translate(0, H - 0.055, 0.01), backG.rotateX(-0.12).translate(0, H + 0.02, -0.235), ...[-0.68, 0.68].map(x => legG.clone().translate(x, 0, 0)),
      ...[-0.86, 0.86].map(x => S.box(0.07, 0.10, 0.10).clone().translate(x, H + 0.04, -0.235))]);
    bench.forEach((b, i) => {
      put(Y, seatGeo, mats.bench, mat4(b.x, b.y, b.z, 1, 1, 1, b.yaw));
      const c = cos(b.yaw), q = sin(b.yaw), off = -0.196;
      signage.panel('ghe' + i % 3, 1.30, 0.26, (cx, W, h) => { cx.fillStyle = '#cbbfa8'; cx.fillRect(0, 0, W, h); kit.fitText(cx, ['HỘI CHA MẸ HỌC SINH', 'KHÓA 1997 - 2000', 'KHÓA 2009 - 2012'][i % 3], W / 2, h * 0.32, W * 0.92, h * 0.40, { weight: 800, fill: '#7a1d18' }); kit.fitText(cx, 'KÍNH TẶNG', W / 2, h * 0.76, W * 0.8, h * 0.32, { weight: 700, fill: '#7a1d18' }); },
        Y, [b.x + q * off, H + 0.255, b.z + c * off], [-0.10 * c, b.yaw, 0.10 * q * 0], 260);
    });
  }
  for (const [x, z, c] of [[-25.2, 6.2, 0x2e8b57], [22.4, 5.8, 0x2e8b57], [-25.2, -17.4, 0xd08a22], [22.4, -26.4, 0x2e8b57], [-8.4, 22.6, 0x2e8b57], [-22.4, -79.4, 0xd08a22], [28.6, -86.0, 0x2e8b57], [-26.4, -124.0, 0xd08a22], [48.4, -89.8, 0x2e8b57]]) {
    await rest();
    const yaw = x < 0 ? PI / 2 : -PI / 2, recycle = c !== 0x2e8b57, name = recycle ? 'RÁC TÁI CHẾ' : 'RÁC HỮU CƠ', ink = recycle ? '#b3650c' : '#1d6b41';
    y.at([x, 0, z], [0, yaw, 0], 1, () => props.bin(y, c));
    signage.panel(recycle ? 'racTaiChe' : 'racHuuCo', 0.25, 0.30, (k, W, H) => {
      k.fillStyle = '#f7f5ec'; k.fillRect(0, 0, W, H); k.strokeStyle = ink; k.lineWidth = W * 0.035; k.strokeRect(W * 0.045, W * 0.045, W * 0.91, H - W * 0.09);
      k.save(); k.translate(W / 2, H * 0.40); k.fillStyle = k.strokeStyle = ink; k.lineJoin = 'round'; k.lineCap = 'round';
      if (recycle) for (let i = 0; i < 3; i++) {         // ba mũi tên nối đuôi nhau
        k.rotate(PI * 2 / 3); k.lineWidth = W * 0.075; k.beginPath(); k.moveTo(-W * 0.125, W * 0.165); k.lineTo(W * 0.085, W * 0.165); k.stroke();
        k.beginPath(); k.moveTo(W * 0.075, W * 0.075); k.lineTo(W * 0.215, W * 0.165); k.lineTo(W * 0.075, W * 0.255); k.closePath(); k.fill();
      } else {                                          // chiếc lá có gân
        k.rotate(-0.62); k.beginPath(); k.moveTo(-W * 0.27, 0); k.quadraticCurveTo(-W * 0.03, -W * 0.25, W * 0.27, 0); k.quadraticCurveTo(-W * 0.03, W * 0.25, -W * 0.27, 0); k.fill();
        k.strokeStyle = '#f7f5ec'; k.lineWidth = W * 0.020; k.beginPath(); k.moveTo(-W * 0.25, 0); k.lineTo(W * 0.19, 0); for (const u of [-0.12, 0, 0.11]) for (const s of [-1, 1]) { k.moveTo(W * (u - 0.03), 0); k.lineTo(W * (u + 0.06), s * W * 0.085); } k.stroke();
      }
      k.restore(); kit.fitText(k, name, W / 2, H * 0.845, W * 0.80, H * 0.125, { weight: 900, fill: ink });
    }, Y, [x + sin(yaw) * props.BIN_FACE, 0.365, z + cos(yaw) * props.BIN_FACE], [0, yaw, 0], 520);
  }

  // ===========================================================================
  // 5. CĂNG TIN: nhà mở 3 ô bán hàng, bếp và kệ nhìn thấy bên trong
  // ===========================================================================
  const canteen = zone('canteen', CAFE.x, CAFE.z), c = canteen.b, C = canteen.g, stallsHere = stalls.map(q => ({ ...q, x: q.x - CAFE.x, z: q.z - CAFE.z, counterZ: q.counterZ - CAFE.z }));
  await rest();
  {
    const wall = { y: 0, outer: mats.wall, inner: mats.room, skirt: false, ledge: false };
    wallRun(C, { ...wall, axis: 'x', at: -33.50, a: -9.2, b: 9.2, out: -1, h: 3.02, glazed: false, sill: 0.96, head: 2.46, wins: stallsHere.map(q => ({ c: q.x, w: 4.10 })) });
    await rest();
    for (const k of [-1, 1]) wallRun(C, { ...wall, axis: 'z', at: k * 9.08, a: -33.38, b: -29.95, out: k, h: 3.20 });
    wallRun(C, { ...wall, axis: 'x', at: -30.05, a: -9.0, b: 9.0, out: 1, h: 3.50 });
    box(C, mats.tile, 18.0, 0.06, 3.4, 0, 0.0, -31.75, { cast: false }); box(C, mats.plinth, 18.5, 0.30, 0.06, 0, 0.15, -33.645);
    // Mái tôn hai tông, xà gồ, thanh chống
    const top = 3.92, low = 2.98, z0 = -29.4, z1 = -35.75;
    const cover = roof(C, [CAFE.x - 10.4, CAFE.x + 10.4, CAFE.z + z1, CAFE.z + z0], low, top + 0.1);
    sheet(cover, mats.tonMaroon, [-10.4, top, z0], [1.05, top, z0], [-10.4, low, z1]); sheet(cover, mats.tonRed, [1.0, top + 0.03, z0], [10.4, top + 0.03, z0], [1.0, low + 0.03, z1]);
    const slope = z => top + (low - top) * (z - z0) / (z1 - z0) - 0.05;
    await rest();
    for (const z of [-30.2, -31.8, -33.4, -34.6, -35.6]) c.box(20.6, 0.08, 0.06, 0x5b6167, 0, slope(z) - 0.03, z, STEEL);
    await rest();
    for (let i = 0; i < 7; i++) { const x = -10.2 + i * 3.4; c.rod([x, slope(-35.55) - 0.08, -35.55], [x, slope(-29.5) - 0.08, -29.5], 0.030, 0x5b6167, { n: 6, ...STEEL }); }
    // Thanh chống bắt vào trụ tường, chừa bảng thực đơn và ô bán hàng
    await rest();
    for (const x of [-8.62, -3.85, -2.15, 2.15, 3.85, 8.62]) c.rod([x, 2.16, -33.66], [x, slope(-35.3) - 0.09, -35.3], 0.022, 0x5b6167, { n: 6, ...STEEL }).box(0.10, 0.24, 0.03, 0x5b6167, x, 2.16, -33.64, STEEL);
    c.tube([[-10.45, low - 0.03, z1 - 0.06], [0, low - 0.03, z1 - 0.06], [10.45, low - 0.03, z1 - 0.06]], 0.055, 0xc9ced2, { seg: 4, n: 8, ...STEEL });
    // Bảng hiệu trên mái
    sign('CĂNG TIN TRƯỜNG THPT NGUYỄN TRÃI', 9.2, 0.72, 0, 3.72, -34.95, C, '#a5231c', '#ffe98a', PI, { style: 'letters' });
    await rest();
    for (const x of [-3.8, 0, 3.8]) c.rod([x, 3.36, -34.90], [x, slope(-34.0), -33.6], 0.018, 0x5b6167, { n: 5, ...STEEL }).rod([x, 3.36, -34.92], [x, slope(-34.95), -34.92], 0.018, 0x5b6167, { n: 5, ...STEEL });
    await rest();
    for (let i = 0; i < 40; i++) { const x = -9.9 + i * 0.508, sag = 0.10 * Math.abs(sin(i * PI / 5)); c.add(S.ball(0.030, 7, 5), pick([0xffd27a, 0xff8f6b, 0x9fe0a0, 0x8fc8ff]), { p: [x, low - 0.16 - sag, z1 - 0.02], glow: 4, rough: 0.2 }); if (i) c.rod([x - 0.508, low - 0.13 - 0.10 * Math.abs(sin((i - 1) * PI / 5)), z1 - 0.02], [x, low - 0.13 - sag, z1 - 0.02], 0.004, 0x23262b, { n: 3 }); }

    const tileC = [0x3f8a63, 0xc56a35, 0x3f7fa6];
    stallsHere.forEach((q, i) => c.at([q.x, 0, q.counterZ], [0, 0, 0], 1, () => {
      // Quầy ốp gạch, mặt đá, chân gỗ
      c.box(3.94, 0.90, 0.80, 0xefe7d6, 0, 0.51, -0.06, PAINT).box(3.98, 0.10, 0.84, 0x4a3324, 0, 0.05, -0.06, { rough: 0.6 });
      for (let a = 0; a < 26; a++) for (let r = 0; r < 5; r++) c.box(0.144, 0.144, 0.012, (a + r) % 2 ? tileC[i] : 0xf6f1e4, -1.875 + a * 0.15, 0.20 + r * 0.15, -0.465, { rough: 0.18 });
      c.rbox(4.10, 0.055, 1.06, 0.018, 0x6f655c, 0, 1.012, -0.08, { rough: 0.16 });
      // Tủ kính bày hàng
      const cx = -0.92, y0 = 1.04, w = 1.90, h = 0.62, d = 0.52, zc = -0.18;
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.box(0.026, h, 0.026, 0xd6dbe0, cx + x * w / 2, y0 + h / 2, zc + z * d / 2, CHROME);
      for (const yy of [y0 + 0.012, y0 + 0.30, y0 + h]) for (const z of [-1, 1]) c.box(w, 0.022, 0.022, 0xd6dbe0, cx, yy, zc + z * d / 2, CHROME);
      c.box(w - 0.02, 0.012, d - 0.02, 0xe6eaed, cx, y0 + 0.300, zc, { rough: 0.25, metal: 0.3 }).box(w, 0.016, d, 0xe6eaed, cx, y0 + h + 0.006, zc, { rough: 0.25, metal: 0.3 }).box(w - 0.1, 0.020, 0.030, 0xfff3d2, cx, y0 + h - 0.020, zc - 0.10, { glow: 3.4 });
      for (const [gw, gh, x, yy, z, r] of [[w, h, cx, y0 + h / 2, zc - d / 2, PI], [d, h, cx - w / 2, y0 + h / 2, zc, -PI / 2], [d, h, cx + w / 2, y0 + h / 2, zc, PI / 2]]) M.add(C, glass, new T.PlaneGeometry(gw, gh), [q.x + x, yy, q.counterZ + z], [0, r, 0]);
      const row = (n, yy, fn) => { for (let k = 0; k < n; k++) for (const z of [-0.12, 0.10]) fn(cx - w / 2 + w * (k + 0.5) / n, yy, zc + z); };
      if (i === 0) { row(7, y0 + 0.024, (x, yy, z) => props.banhMi(c, x, yy, z, (rnd() - 0.5) * 0.3)); row(7, y0 + 0.308, (x, yy, z) => props.banhMi(c, x, yy, z, PI / 2 + (rnd() - 0.5) * 0.3, 0.92)); }
      if (i === 1) { row(5, y0 + 0.024, (x, yy, z) => props.comGa(c, x + (z > zc ? 0.05 : 0), yy, z, rnd() * 6)); row(5, y0 + 0.308, (x, yy, z) => props.comGa(c, x, yy, z, rnd() * 6)); }
      if (i === 2) { row(9, y0 + 0.024, (x, yy, z) => props.traDao(c, x, yy, z)); row(9, y0 + 0.308, (x, yy, z) => props.traDao(c, x, yy, z)); }
      // Đồ trên quầy phía khách
      const X = 0.62;
      if (i === 0) {
        c.rbox(0.62, 0.05, 0.34, 0.01, 0xb07a42, X, 1.065, -0.22, { rough: 0.5 }); for (let k = 0; k < 3; k++) props.banhMi(c, X - 0.18 + k * 0.18, 1.09, -0.22, 0.12);
        for (let k = 0; k < 4; k++) c.cyl(0.028, 0.15, [0xc9321f, 0x3a1d12, 0xe8b32c, 0xe9e2cf][k], X + 0.52 + k * 0.075, 1.115, -0.20, { n: 10, rough: 0.2 }).add(S.cone(0.016, 0.05, 8), k === 2 ? 0xf5f0e2 : 0xc9321f, { p: [X + 0.52 + k * 0.075, 1.215, -0.20] });
      } else if (i === 1) {
        c.cyl(0.19, 0.24, 0xc9ced3, X + 0.10, 1.16, -0.12, { n: 22, ...CHROME }).cyl(0.195, 0.02, 0xdde2e6, X + 0.10, 1.29, -0.12, { n: 22, ...CHROME }).add(S.ball(0.024, 8, 6), 0x23262b, { p: [X + 0.10, 1.315, -0.12] });
        props.comGa(c, X + 0.50, 1.04, -0.30, 0.4); props.comGa(c, X + 0.80, 1.04, -0.24, 1.7);
        c.cyl(0.045, 0.13, 0x8a5a2e, X + 1.06, 1.105, -0.30, { n: 10 }); for (let k = 0; k < 7; k++) c.rod([X + 1.04 + (k % 3) * 0.018, 1.10, -0.31 + (k % 2) * 0.02], [X + 1.02 + (k % 4) * 0.026, 1.30, -0.32 + (k % 3) * 0.02], 0.004, 0xd9b26a, { n: 4 });
      } else {
        for (const [k, hex] of [[0, 0xd97f22], [1, 0xc8502a]]) { const x = X + 0.33 + k * 0.38; c.cyl(0.155, 0.36, hex, x, 1.33, -0.10, { n: 32, rough: 0.07 }).cyl(0.162, 0.034, 0xd6dbe0, x, 1.525, -0.10, { n: 32, ...CHROME }).cyl(0.030, 0.026, 0xd6dbe0, x, 1.553, -0.10, { n: 16, ...CHROME }).cyl(0.160, 0.018, 0xd6dbe0, x, 1.152, -0.10, { n: 32, ...CHROME }).cyl(0.120, 0.10, 0x8a5a2e, x, 1.092, -0.10, { n: 24, rough: 0.5 }).rod([x, 1.19, -0.25], [x, 1.19, -0.31], 0.012, 0xd6dbe0, { n: 6, ...CHROME }).box(0.012, 0.045, 0.012, 0xd6dbe0, x, 1.215, -0.30, CHROME); }
        for (let k = 0; k < 3; k++) props.traDao(c, X - 0.21 + k * 0.11, 1.04, -0.36 + (k % 2) * 0.09); c.cyl(0.042, 0.34, 0xf4f1e6, X + 1.15, 1.21, -0.05, { n: 14, rough: 0.4 });
      }
      c.rbox(0.13, 0.075, 0.22, 0.01, 0xf3f0e6, 1.72, 1.075, -0.30, { rough: 0.6 }).box(0.07, 0.03, 0.10, 0xffffff, 1.72, 1.125, -0.30);
      // Kệ hàng phía sau
      for (let r = 0; r < 4; r++) {
        const sy = 0.55 + r * 0.46; c.box(3.3, 0.028, 0.32, 0x9a6431, -0.2, sy, 3.12, { rough: 0.5 });
        for (let x = -1.76; x < 1.34;) {
          const t = Math.floor(rnd() * 4), wd = t === 0 ? 0.075 : t === 1 ? 0.13 : t === 2 ? 0.17 : 0.085, col = pick([0xd23a2e, 0x2f6fc0, 0xe8b32c, 0x3a8f55, 0xe77aa6, 0xf0ece0, 0x7b46a8, 0xe07a2a]);
          if (rnd() > 0.12) { if (t === 0) c.cyl(0.031, 0.21, col, x + wd / 2, sy + 0.119, 3.06, { n: 9, rough: 0.12 }).cyl(0.013, 0.05, 0xf0ece0, x + wd / 2, sy + 0.248, 3.06, { n: 7 }); else if (t === 1) c.rbox(0.12, 0.17, 0.075, 0.015, col, x + wd / 2, sy + 0.10, 3.04, { rough: 0.3 }).box(0.08, 0.05, 0.002, 0xfff6dd, x + wd / 2, sy + 0.11, 3.001); else if (t === 2) c.box(0.16, 0.12, 0.20, col, x + wd / 2, sy + 0.075, 3.08, { rough: 0.55 }).box(0.11, 0.05, 0.002, 0xfff6dd, x + wd / 2, sy + 0.08, 2.978); else c.cyl(0.036, 0.115, col, x + wd / 2, sy + 0.072, 3.05, { n: 10, ...STEEL }); }
          x += wd + 0.012;
        }
      }
      for (const x of [-1.86, 1.46]) c.box(0.03, 2.05, 0.32, 0x9a6431, x, 1.05, 3.12, { rough: 0.5 });
      // Đèn thả
      for (const x of [-1.0, 1.0]) c.rod([x, 2.62, 0.55], [x, 3.25, 0.55], 0.006, 0x23262b, { n: 4 }).add(lathe([[0.028, 0.13], [0.040, 0.10, 1], [0.170, 0, 1], [0.176, 0]].reverse(), 18, { axis: 'y', hard: false }), 0x2f6d57, { p: [x, 2.50, 0.55], rough: 0.35 }).add(S.ball(0.050, 10, 8), 0xffe2a4, { p: [x, 2.52, 0.55], glow: 4, rough: 0.2 });
    }));
    // Tủ mát, bếp ga giữa các quầy
    await rest();
    for (const x of [-3.0, 3.0]) c.at([x, 0.03, -30.55], [0, PI, 0], 1, () => {
      c.rbox(0.92, 1.96, 0.62, 0.03, 0xd9282c, 0, 0.98, 0, { rough: 0.3 }).box(0.78, 1.52, 0.02, 0x10151b, 0, 0.98, 0.302, { rough: 0.1 }).box(0.80, 0.03, 0.03, 0xfff6e0, 0, 1.72, 0.30, { glow: 3 });
      for (let r = 0; r < 4; r++) for (let k = 0; k < 8; k++) c.cyl(0.032, 0.22, [0xc9321f, 0x2f8f4a, 0xe07a1e, 0x2b6fc0][(k >> 1) % 4], -0.32 + k * 0.092, 0.38 + r * 0.37, 0.330, { n: 8, rough: 0.1, glow: 0.5 }).cyl(0.012, 0.03, 0xf4f1e6, -0.32 + k * 0.092, 0.50 + r * 0.37, 0.330, { n: 6 });
      c.box(0.03, 0.70, 0.04, 0xd6dbe0, 0.40, 1.0, 0.335, CHROME).box(0.86, 0.20, 0.012, 0xffffff, 0, 1.84, 0.308, { rough: 0.4 });
    });
    signage.panel('tumat', 0.80, 0.16, (x, W, H) => { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); kit.fitText(x, 'NƯỚC MÁT', W / 2, H * 0.55, W * 0.9, H * 0.7, { weight: 900, fill: '#d9282c' }); }, C, [-3.0, 1.87, -30.866], [0, PI, 0]);
    signage.panel('tumat', 0.80, 0.16, null, C, [3.0, 1.87, -30.866], [0, PI, 0]);
    await rest();
    for (const [k, text, ink] of [[0, 'TRÀ ĐÀO', '#b85a12'], [1, 'TRÀ CHANH', '#a23a18']]) signage.panel('binh' + k, 0.17, 0.10, (x, W, H) => {
      x.fillStyle = '#fff8e6'; x.fillRect(0, 0, W, H); x.strokeStyle = ink; x.lineWidth = H * 0.05; x.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H * 0.84); kit.fitText(x, text, W / 2, H * 0.53, W * 0.78, H * 0.42, { weight: 900, fill: ink });
    }, C, [stallsHere[2].x + 0.95 + k * 0.38, 1.40, stallsHere[2].counterZ - 0.262], [0, PI, 0], 700);
    // Tên quầy + bảng thực đơn phấn
    stallsHere.forEach(q => sign(q.name, 2.5, 0.36, q.x, 2.70, -33.66, C, '#284a3c', '#ffefba', PI));
    const menu = (key, x, title, rows) => {
      signage.panel(key, 1.34, 1.30, (k, W, H) => {
        k.fillStyle = '#20352c'; k.fillRect(0, 0, W, H); kit.fitText(k, title, W / 2, H * 0.12, W * 0.9, H * 0.13, { weight: 900, fill: '#ffd97a' }); k.fillStyle = '#e9efe6'; k.fillRect(W * 0.08, H * 0.215, W * 0.84, 2);
        rows.forEach(([n, p], j) => { const yy = H * (0.31 + j * 0.135); kit.fitText(k, n, W * 0.07, yy, W * 0.54, H * 0.086, { weight: 700, fill: '#eef3ea', align: 'left' }); kit.fitText(k, p, W * 0.94, yy, W * 0.25, H * 0.086, { weight: 800, fill: '#ffb27a', align: 'right' }); });
      }, C, [x, 1.72, -33.668], [0, PI, 0], 175);
      c.box(1.44, 1.40, 0.03, 0x7a4a25, x, 1.72, -33.645, { rough: 0.45 });
    };
    menu('menu0', -3.0, 'THỰC ĐƠN SÁNG', [['Bánh mì pate', '10.000'], ['Bánh mì trứng', '15.000'], ['Xôi ruốc', '10.000'], ['Bánh bao', '12.000'], ['Sữa đậu nành', '7.000']]);
    menu('menu1', 3.0, 'THỰC ĐƠN TRƯA', [['Cơm gà', '20.000'], ['Cơm rang', '25.000'], ['Trà đào', '8.000'], ['Nước chanh', '8.000'], ['Kem que', '5.000']]);
    // Bàn ăn + ô che
    const [, TABLE] = seatProfile.canteen.table, sunk = TABLE - 0.97;
    canteenTables.forEach(([x, z], i) => c.at([x - CAFE.x, 0, z - CAFE.z], [0, 0, 0], 1, () => {
      const H = seatProfile.canteen.height;
      c.rbox(2.60, 0.045, 1.02, 0.018, 0xb98448, 0, TABLE - 0.022, 0, { rough: 0.32 }); for (const k of [-0.34, 0, 0.34]) c.box(2.56, 0.006, 0.006, 0x6b4320, 0, TABLE + 0.0005, k);
      c.box(2.30, 0.05, 0.05, 0x3a4048, 0, TABLE - 0.075, -0.36, STEEL).box(2.30, 0.05, 0.05, 0x3a4048, 0, TABLE - 0.075, 0.36, STEEL);
      for (const k of [-1.05, 1.05]) c.rod([k, 0.02, -0.46], [k, TABLE - 0.09, 0.36], 0.022, 0x3a4048, { n: 7, ...STEEL }).rod([k, 0.02, 0.46], [k, TABLE - 0.09, -0.36], 0.022, 0x3a4048, { n: 7, ...STEEL }).box(0.05, 0.04, 1.02, 0x3a4048, k, 0.02, 0, STEEL);
      for (const dz of [-0.95, 0.95]) { for (const k of [-0.115, 0, 0.115]) c.rbox(2.50, 0.032, 0.105, 0.010, 0xa8733a, 0, H - 0.016, dz + k, { rough: 0.36 }); for (const k of [-1.0, 1.0]) c.rod([k, 0.01, dz - 0.16], [k, H - 0.03, dz - 0.11], 0.017, 0x3a4048, { n: 6, ...STEEL }).rod([k, 0.01, dz + 0.16], [k, H - 0.03, dz + 0.11], 0.017, 0x3a4048, { n: 6, ...STEEL }).box(0.035, 0.03, 0.27, 0x3a4048, k, H - 0.045, dz, STEEL); }
      props.parasol(c, [0xc23a2c, 0x2f7f9e, 0x2f7f9e, 0xc23a2c][i], 0xf6ecd8, { R: 1.72, H: 2.42 });
      c.cyl(0.05, 0.13, 0x8a5a2e, 0.32, 1.035 + sunk, 0.10, { n: 10 }); for (let k = 0; k < 8; k++) c.rod([0.31 + (k % 3) * 0.014, 1.03 + sunk, 0.09 + (k % 2) * 0.02], [0.29 + (k % 4) * 0.022, 1.22 + sunk, 0.07 + (k % 3) * 0.03], 0.004, 0xd9b26a, { n: 4 });
      c.rbox(0.13, 0.08, 0.24, 0.012, 0x3f8a63, -0.42, 1.011 + sunk, 0.06, { rough: 0.4 }).box(0.06, 0.04, 0.10, 0xffffff, -0.42, 1.065 + sunk, 0.06);
      for (const [k, hex] of [[0, 0xc9321f], [1, 0x3a1d12]]) c.cyl(0.026, 0.14, hex, 0.52 + k * 0.07, 1.040 + sunk, -0.06, { n: 9, rough: 0.2 }).cyl(0.012, 0.035, 0xf4f1e6, 0.52 + k * 0.07, 1.127 + sunk, -0.06, { n: 7 });
      if (i % 2 === 0) { props.comGa(c, -0.85, 0.972 + sunk, 0.24, 0.6); props.traDao(c, -0.60, 0.972 + sunk, 0.32); } else props.banhMi(c, 0.95, 0.972 + sunk, -0.24, 0.8);
    }));
  }

  // Mái vòm tôn đỏ trùm khu căng tin, cạnh nhà học bộ môn
  await rest();
  {
    const { x1, x2, z1, z2, eave, rise } = vault, dome = zone('vault'), d = dome.b, cx = (x1 + x2) / 2, half = (x2 - x1) / 2, N = 14;
    const cover = roof(dome.g, [x1, x2, z1, z2], eave, eave + rise), P = t => { const a = PI * t; return [cx - cos(a) * half, eave + sin(a) * rise]; };
    await rest();
    for (let i = 0; i < N; i++) { const [xa, ya] = P(i / N), [xb, yb] = P((i + 1) / N), up = ya > yb; sheet(cover, mats.tonRed, up ? [xa, ya, z1 - 0.4] : [xb, yb, z1 - 0.4], up ? [xa, ya, z2 + 0.4] : [xb, yb, z2 + 0.4], up ? [xb, yb, z1 - 0.4] : [xa, ya, z1 - 0.4]); }
    await rest();
    for (let k = 0; k <= 4; k++) {
      const z = z1 + 0.4 + k * (z2 - z1 - 0.8) / 4;
      for (const x of [x1 + 0.3, x2 - 0.3]) {
        const h = eave - 0.05;
        d.cyl(0.10, h, 0x8d959c, x, h / 2, z, { n: 12, ...STEEL }).box(0.34, 0.03, 0.34, 0x6d757d, x, 0.015, z, STEEL);
      }
      for (let i = 0; i < N; i++) { const [xa, ya] = P(i / N), [xb, yb] = P((i + 1) / N); d.rod([xa, ya - 0.08, z], [xb, yb - 0.08, z], 0.045, 0x7b848b, { n: 6, ...STEEL }); if (i % 2 === 0 && i > 0) d.rod([xa, ya - 0.08, z], [xa, eave, z], 0.018, 0x7b848b, { n: 5, ...STEEL }); }
      d.rod([x1, eave, z], [x2, eave, z], 0.040, 0x7b848b, { n: 6, ...STEEL });
    }
    await rest();
    for (let i = 1; i < N; i++) { const [x, y] = P(i / N); d.box(0.06, 0.06, z2 - z1 + 0.6, 0x69717a, x, y - 0.05, (z1 + z2) / 2, STEEL); }
    await rest();
    for (const x of [x1, x2]) d.tube([[x, eave - 0.06, z1 - 0.4], [x, eave - 0.06, (z1 + z2) / 2], [x, eave - 0.06, z2 + 0.4]], 0.07, 0xc9ced2, { seg: 4, n: 8, ...STEEL });
  }

  // ===========================================================================
  // 6. SÂN CỎ NHÂN TẠO CẠNH TRƯỜNG: ba sân mini, lưới chắn bóng, đèn cao áp
  // ===========================================================================
  await rest();
  {
    const R = zone('turf'), tb = R.b, { x1, x2, z1, z2 } = turf, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, H = 5.2;
    box(R.g, mats.turfDark, x2 - x1, 0.05, z2 - z1, cx, -0.008, cz, { cast: false });
    const run = (ax, az, bx2, bz, up = 0) => {
      const L = Math.hypot(bx2 - ax, bz - az), n = Math.round(L / 6), at = t => [ax + (bx2 - ax) * t, az + (bz - az) * t];
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); tb.cyl(0.045, H - up, 0x6f7a80, x, (H + up) / 2, z, { n: 8, ...STEEL }); }
      for (const y of [up + 0.05, H]) tb.rod([...at(0).slice(0, 1), y, at(0)[1]], [at(1)[0], y, at(1)[1]], 0.018, 0x7f8a90, { n: 5, ...STEEL });
      netPanel(R.g, [ax, H, az], [bx2, H, bz], [bx2, up + 0.05, bz], [ax, up + 0.05, az], { nx: 2, ny: 1, sag: 0, cell: 0.55 });
      if (!up) for (const y of [0.45, 0.9]) tb.box(Math.abs(bx2 - ax) || 0.05, 0.42, Math.abs(bz - az) || 0.05, y > 0.5 ? 0x2f7a68 : 0x2a6b5c, (ax + bx2) / 2, y - 0.2, (az + bz) / 2, { rough: 0.7 });
    };
    run(x1 - 0.2, z1 - 0.2, x2, z1 - 0.2); run(x1 - 0.2, z2 + 0.2, x2, z2 + 0.2); run(x1 - 0.2, z1 - 0.2, x1 - 0.2, z2 + 0.2);
    run(x2 + 0.16, z1, x2 + 0.16, -24, 2.35); run(x2 + 0.16, -18, x2 + 0.16, z2, 2.35);
    await rest();
    for (const x of [x1 + 0.7, x2 - 0.5]) for (const z of [z1 + 0.6, (turf.pitches[0] + turf.pitches[1]) / 2, (turf.pitches[1] + turf.pitches[2]) / 2, z2 - 0.6]) tb.at([x, 0, z], [0, x < cx ? PI / 2 : -PI / 2, 0], 1, () => {
      tb.add(S.cyl(0.15, 10.3, 14, 0.075), 0xaab2b9, { p: [0, 5.15, 0], ...STEEL }).cyl(0.24, 0.05, 0x8d949b, 0, 0.03, 0, { n: 14, ...STEEL }).rbox(0.20, 0.46, 0.12, 0.01, 0x5f676e, 0, 1.25, 0.16, STEEL);
      tb.box(2.3, 0.09, 0.09, 0x8d949b, 0, 10.10, 0.05, STEEL).box(1.7, 0.07, 0.07, 0x8d949b, 0, 10.62, 0.05, STEEL).box(0.07, 0.66, 0.07, 0x8d949b, 0, 10.38, 0.03, STEEL);
      for (const [xx, yy] of [[-0.95, 10.14], [-0.32, 10.14], [0.32, 10.14], [0.95, 10.14], [-0.62, 10.66], [0.62, 10.66]]) tb.at([xx, yy, 0.16], [0.62, 0, 0], 1, () => tb.rbox(0.46, 0.34, 0.13, 0.03, 0x3c4248, 0, 0, 0, STEEL).box(0.40, 0.28, 0.012, 0xf6fbff, 0, 0, 0.068, { glow: 4, rough: 0.08 }));
    });
    // Giá bóng + biển ở lối vào từ phía trường
    tb.at([x2 - 0.45, 0, PITCH.z], [0, PI / 2, 0], 1, () => {
      for (const x of [-0.62, 0.62]) for (const z of [-0.16, 0.16]) tb.cyl(0.020, 1.30, 0x2f5674, x, 0.65, z, { n: 8, ...PAINT });
      for (const yb of [0.34, 0.80]) { for (const z of [-0.13, 0.13]) tb.rod([-0.62, yb, z], [0.62, yb, z], 0.014, 0x2f5674, { n: 6, ...PAINT }); for (let i = 0; i < 4; i++) football(tb, -0.45 + i * 0.30, yb + 0.095, 0, 0.125, i + yb); }
    });
    sign('ĐẶT BÓNG (E)', 1.45, 0.38, x2 - 0.55, 1.55, PITCH.z, R.g, '#1e5b3a', '#fff6d1', -PI / 2, { both: true });
  }

  // ===========================================================================
  // 7. MỘT SÂN MINI: vạch kẻ, khung thành có lưới thật. Trục dọc sân là z của nhóm, cả nhóm xoay ngang
  // ===========================================================================
  turf.pitches.forEach((pz, n) => {
    const Z = zone('pitch' + n, turf.cx, pz), f = Z.b, F = Z.g, W = turf.W, L = turf.L, W2 = W / 2 - 0.6, L2 = L / 2 - 0.6;
    F.rotation.y = PI / 2;
    for (let i = 0; i < 14; i++) if (i % 2) box(F, mats.turfLight, W, 0.05, L / 14 + 0.002, 0, 0.010, -L / 2 + (i + 0.5) * L / 14, { cast: false }); else box(F, mats.turfDark, W, 0.05, L / 14 + 0.002, 0, 0.009, -L / 2 + (i + 0.5) * L / 14, { cast: false });
    const N = { rough: 0.95 }, w = 0.11, yy = 0.038, line = (sx, sz, x, z) => f.box(sx, 0.006, sz, 0xf5f7f2, x, yy, z, N);
    line(W2 * 2 + w, w, 0, -L2); line(W2 * 2 + w, w, 0, L2); line(w, L2 * 2, -W2, 0); line(w, L2 * 2, W2, 0); line(W2 * 2, w, 0, 0);
    const arc = (r, x, z, a0, a1, k = 40) => { for (let i = 0; i < k; i++) { const a = a0 + (a1 - a0) * (i + 0.5) / k; f.box(r * (a1 - a0) / k + 0.02, 0.006, w, 0xf5f7f2, x + cos(a) * r, yy, z + sin(a) * r, { r: [0, -a + PI / 2, 0], ...N }); } };
    arc(3.0, 0, 0, 0, 2 * PI, 40); f.cyl(0.16, 0.006, 0xf5f7f2, 0, yy, 0, { n: 16, ...N });
    for (const k of [-1, 1]) {
      line(12.0, w, 0, k * (L2 - 6.0)); line(w, 6.0, -6.0, k * (L2 - 3.0)); line(w, 6.0, 6.0, k * (L2 - 3.0)); f.cyl(0.12, 0.006, 0xf5f7f2, 0, yy, k * (L2 - 7.6), { n: 14, ...N });
      for (const q of [-1, 1]) { arc(0.8, q * W2, k * L2, k > 0 ? (q > 0 ? PI : -PI / 2) : (q > 0 ? PI / 2 : 0), k > 0 ? (q > 0 ? 1.5 * PI : 0) : (q > 0 ? PI : PI / 2), 9); f.cyl(0.016, 1.5, 0xf2c12e, q * W2, 0.75, k * L2, { n: 7, ...PAINT }); }
      // Khung thành
      const gz = k * (L / 2 - 0.35), d = k, x1 = PITCH.goal, x0 = -x1, H = 2.5, back = gz + d * 1.25, topB = gz + d * 0.55, o = { rough: 0.28, metal: 0.15 }, P = 0.055;
      f.cyl(P, H, 0xf8fafb, x0, H / 2, gz, { n: 12, ...o }).cyl(P, H, 0xf8fafb, x1, H / 2, gz, { n: 12, ...o }).add(S.cyl(P, x1 - x0 + P * 2, 12), 0xf8fafb, { p: [0, H, gz], r: [0, 0, PI / 2], ...o });
      for (const x of [x0, x1]) f.rod([x, H, gz], [x, H - 0.06, topB], 0.026, 0xe6eaee, { n: 7, ...o }).rod([x, H - 0.06, topB], [x, 0.04, back], 0.026, 0xe6eaee, { n: 7, ...o }).rod([x, 0.04, gz], [x, 0.04, back], 0.026, 0xe6eaee, { n: 7, ...o });
      f.rod([x0, H - 0.06, topB], [x1, H - 0.06, topB], 0.022, 0xe6eaee, { n: 7, ...o }).rod([x0, 0.04, back], [x1, 0.04, back], 0.026, 0xe6eaee, { n: 7, ...o });
      netPanel(F, [x0, H - 0.06, topB], [x1, H - 0.06, topB], [x1, 0.05, back], [x0, 0.05, back], { nx: 16, ny: 6, sag: 0.13 * d });
      netPanel(F, [x0, H, gz], [x1, H, gz], [x1, H - 0.06, topB], [x0, H - 0.06, topB], { nx: 12, ny: 2, sag: -0.05, up: true });
      for (const x of [x0, x1]) netPanel(F, [x, H, gz], [x, H - 0.06, topB], [x, 0.05, back], [x, 0.05, gz], { nx: 3, ny: 6, sag: 0 });
    }
  });
  // Quả bóng nhẹ cho đồ bày: cầu trắng + 12 mảnh ngũ giác đen
  function football(b, x, y0, z, r, spin = 0) {
    const t = (1 + Math.sqrt(5)) / 2, q = new T.Quaternion().setFromEuler(new T.Euler(spin * 2.1, spin * 1.3, 0)), n = V(0, 0, 0);
    b.add(S.ball(r, 16, 11), 0xf6f7f4, { p: [x, y0, z], rough: 0.35 });
    for (const [i, j] of [[1, t], [-1, t], [1, -t], [-1, -t]]) for (const v of [[0, i, j], [i, j, 0], [j, 0, i]]) {
      n.set(...v).normalize().applyQuaternion(q);
      b.add(props.geo('penta', () => new T.CircleGeometry(1, 5)), 0x1d2229, { m: new T.Matrix4().compose(V(x, y0, z).addScaledVector(n, r * 0.965), new T.Quaternion().setFromUnitVectors(V(0, 0, 1), n), V(r * 0.40, r * 0.40, 1)), rough: 0.35 });
    }
  }
  // Mảnh lưới 4 góc, võng ở giữa; UV theo mắt lưới 12 cm.
  function netPanel(parent, p00, p10, p11, p01, { nx = 8, ny = 5, sag = 0.1, cell = 0.24 } = {}) {
    const a = V(...p00), c1 = V(...p10), d = V(...p11), e = V(...p01), n = c1.clone().sub(a).cross(e.clone().sub(a)).normalize();
    const g2 = new T.PlaneGeometry(1, 1, nx, ny), P = g2.attributes.position, U = g2.attributes.uv, w = a.distanceTo(c1), h = a.distanceTo(e), q = V(0, 0, 0), r = V(0, 0, 0);
    for (let i = 0; i < P.count; i++) {
      const u = U.getX(i), v = 1 - U.getY(i);
      q.copy(a).lerp(c1, u); r.copy(e).lerp(d, u); q.lerp(r, v).addScaledVector(n, sag * Math.pow(sin(u * PI), 0.6) * sin(v * PI));
      P.setXYZ(i, q.x, q.y, q.z); U.setXY(i, u * w / cell, v * h / cell);
    }
    g2.computeVertexNormals();
    M.add(parent, mats.net, g2);
  }

  // ===========================================================================
  // 8. LÁN XE: mười sáu dãy mái hai dốc fibro xi măng, hai dãy gần cổng lợp tôn đỏ
  // ===========================================================================
  const park = zone('park'), p = park.b, Pk = park.g;
  await rest();
  {
    const { x1, x2, depth, rows } = sheds, cx = (x1 + x2) / 2, W = x2 - x1, half = depth / 2, ridge = 2.95, eave = 2.35, grey = rows.filter(r => !r.red), red = rows.filter(r => r.red);
    const PAINTS = { bicycle: [0x2a6fb8, 0xc73d3d, 0x2e8554, 0x333844, 0xe58fb0, 0x5bb3c7, 0xf0ece2, 0x7a5fa8], scooter: [0xe9e6df, 0xc02c2c, 0x2b2f36, 0x3a6ea5, 0xd9b9a0, 0x4f8f7d], motorbike: [0x1f2329, 0xb01f1f, 0x23406e, 0x8d949b, 0x2f5a3a] };
    const cycles = [], bikes = [], skip = mobile ? 0.60 : 0.14;
    await rest();
    for (const [list, mat] of [[grey, mats.fibro], [red, mats.tonRed]]) {
      const cover = roof(Pk, [x1, x2, list[0].z - half, list.at(-1).z + half], eave, ridge);
      for (const { z } of list) for (const k of [-1, 1]) sheet(cover, mat, [x1 - 0.3, ridge, z], [x2 + 0.3, ridge, z], [x1 - 0.3, eave, z + k * (half + 0.25)], 0.05);
    }
    rows.forEach(({ z, len }, n) => {
      const yAt = d => ridge - (ridge - eave) * Math.abs(d) / (half + 0.25) - 0.07;
      p.box(W + 0.7, 0.05, 0.34, n < grey.length ? 0x8c8b86 : 0x8f3428, cx, ridge + 0.03, z, { rough: 0.95 });
      for (const d of [-half, -half / 2, half / 2, half]) p.box(W + 0.4, 0.07, 0.05, 0x6b5a4a, cx, yAt(d) - 0.01, z + d, { rough: 0.85 });
      for (let i = 0; i <= 6; i++) {
        const x = x1 + 0.25 + (W - 0.5) * i / 6;
        for (const d of [-half + 0.25, half - 0.25]) p.box(0.13, yAt(d) - 0.03, 0.13, 0xb9b4a6, x, (yAt(d) - 0.03) / 2, z + d, { rough: 0.9 });
        for (const k of [-1, 1]) p.rod([x, yAt(0) - 0.05, z], [x, yAt(half) - 0.05, z + k * half], 0.032, 0x6b5a4a, { n: 5, rough: 0.85 });
        p.rod([x, eave - 0.10, z - half + 0.2], [x, eave - 0.10, z + half - 0.2], 0.030, 0x6b5a4a, { n: 5, rough: 0.85 });
      }
      box(Pk, mats.concrete, W, 0.05, depth - 0.3, cx, 0.012, z, { cast: false });
      if (n % 3 === 1) put(Pk, fit.unit.lampTube, mats.lamp, mat4(x1 + 5, 2.06, z, 1.55, 0.06, 0.12), false);
      // Hai hàng xe quay đầu vào nhau, dồn về đầu dãy sát đường nội bộ
      const type = n % 3 === 0 ? 'bicycle' : n % 3 === 1 ? 'scooter' : 'motorbike', step = type === 'bicycle' ? 0.68 : 0.80;
      for (let x = x1 + 1.6; x < x1 + 1.0 + len; x += step) for (const k of [-1, 1]) if (rnd() > skip)
        (type === 'bicycle' ? cycles : bikes).push({ type, x: x + (rnd() - 0.5) * 0.10, z: z + k * 0.86 + (rnd() - 0.5) * 0.10, rotY: (k > 0 ? 0 : PI) + (rnd() - 0.5) * 0.10, lean: 0.11 + rnd() * 0.03, hex: pick(PAINTS[type]) });
    });
    // Đứng ở sân trường thì lán xe khuất hẳn sau dãy B, C: chia cụm để xe ở xa khỏi phải vẽ
    const FAR = 42, thirds = [[], [], []]; for (const o of cycles) thirds[min(2, floor((o.z - rows[0].z + depth) / (rows.at(-1).z - rows[0].z + 2 * depth) * 3))].push(o);
    await rest();
    for (const own of thirds) if (own.length) {
      const node = new T.LOD(), g = new T.Group(), cz = own.reduce((s, o) => s + o.z, 0) / own.length, mx = own.reduce((s, o) => s + o.x, 0) / own.length;
      props.rack(g, own.map(o => ({ ...o, x: o.x - mx, z: o.z - cz }))); node.addLevel(g, 0); node.addLevel(new T.Group(), FAR + 6); node.position.set(mx, 0, cz); Pk.add(node);
    }
    vehicles.bikes(Pk, bikes, { signs: signage, hide: FAR });
    await rest();
    for (const [n, i] of [['KHỐI 10', 3], ['KHỐI 11', 8], ['KHỐI 12', 13]]) sign(n, 1.5, 0.40, x1 - 0.25, 2.62, rows[i].z, Pk, '#1f4f9a', '#fff6d8', -PI / 2, { style: 'hang', both: true });
  }
  // Chòi trông xe
  p.at([kiosk.x, 0, kiosk.z], [0, 0, 0], 1, () => {
    p.rbox(0.62, 0.98, 1.24, 0.02, 0x2f6a8c, -0.30, 0.49, 0, PAINT).rbox(0.74, 0.05, 1.34, 0.015, 0xc79a5a, -0.30, 1.0, 0, { rough: 0.35 });
    for (const z of [-0.60, 0.60]) for (const x of [-0.60, 0.60]) p.box(0.06, 2.42, 0.06, 0xe6e2d6, x, 1.21, z, PAINT);
    p.box(0.05, 0.96, 1.18, 0x2f6a8c, 0.60, 0.50, 0, PAINT); for (const z of [-0.60, 0.60]) p.box(1.18, 0.96, 0.05, 0x2f6a8c, 0, 0.50, z, PAINT);
    p.add(props.geo('pyr', () => { const q = lathe([[1.18, 0], [1.20, 0.05], [0.10, 0.50], [0, 0.52]], 4, { axis: 'y' }).toNonIndexed(); q.rotateY(PI / 4); q.computeVertexNormals(); return q; }), 0xb23a2a, { p: [0, 2.40, 0], rough: 0.55 });
    p.add(props.geo('pyrin', () => { const q = new T.PlaneGeometry(1.60, 1.60).rotateX(PI / 2); return q; }), 0xe9e4d6, { p: [0, 2.395, 0] }).add(S.ball(0.07, 10, 8), 0xffe9b8, { p: [0, 2.28, 0], glow: 4 });
    p.rbox(0.26, 0.015, 0.36, 0.005, 0x7f1f24, -0.36, 1.033, 0.26, { rough: 0.5 }).rbox(0.10, 0.22, 0.16, 0.015, 0x24272c, -0.40, 1.135, -0.32, { rough: 0.4 }).box(0.004, 0.12, 0.12, 0x5fd08a, -0.452, 1.16, -0.32, { glow: 2.4 });
    for (let i = 0; i < 6; i++) p.box(0.004, 0.06, 0.035, i % 2 ? 0xf2c12e : 0xd42a26, -0.32 + (i % 3) * 0.05, 1.045 + i * 0.002, 0.02, { r: [0, 0.3 * i, PI / 2] });
  });
  sign('LẤY / GỬI XE (E)', 1.55, 0.34, kiosk.x - 0.70, 2.16, kiosk.z, Pk, '#224c6b', '#ffea8a', -PI / 2);


  M.flush({ cast: m => cast && m !== mats.globe && m !== mats.net });
  await rest();
  for (const { g: grp, b: bat } of zones.values()) bat.build(grp, { cast });
  scene.traverse(o => { if (o.isMesh && o.material === mats.net) { o.userData.noRaycast = true; o.castShadow = false; } });
  return { setGate, parkingPanel, gateLedMat, zones, roofs };
}
