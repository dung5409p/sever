// =============================================================================
// ITEM MODELS - thiết kế mới toàn bộ vật phẩm (dựng bằng ITEM FORGE, đơn vị mét)
//   rifle()   lighter()   flame()   tank()   brake()   bicycle()
//   breadProp()  riceProp()  teaProp()   logbook()  kindling()
// Mỗi model gom theo vật liệu nên chỉ tốn vài draw call dù chi tiết dày.
// =============================================================================
import { schoolYear } from '/school.js';
import { createForge, mulberry, fbm, mix } from '/item-forge-core.js';
import { createBeam } from '/item-fx.js';
import { SANS } from '/type.js';

const PI = Math.PI;

export function createItemModels(T, options) {
  const F = createForge(T, options);
  const { Kit, rbox, lathe, cyl, pipe, side, prism, smoothShape, loft, tube, rod, torus, ball, surface, maps, once } = F;

  // --- Vật liệu dùng chung (tạo khi cần, chia sẻ giữa mọi instance) -----------
  const M = {
    wood: () => once('m.wood', () => surface('wood', maps.wood(), { physical: true, normal: 0.7, clearcoat: 0.55, clearcoatRoughness: 0.22 })),
    blued: () => once('m.blued', () => surface('blued', maps.steel(), { color: 0x565c66, normal: 0.45, roughness: 0.85, envMapIntensity: 1.5 })),
    receiver: () => once('m.receiver', () => surface('receiver', maps.steel(), { color: 0x6b7079, normal: 0.45, roughness: 0.85, envMapIntensity: 1.5 })),
    magazine: () => once('m.magazine', () => surface('magazine', maps.steel(), { color: 0x474c55, normal: 0.55, envMapIntensity: 1.3 })),
    bright: () => once('m.bright', () => surface('bright', maps.brushed(), { color: 0xc3c9d1, normal: 0.4 })),
    chrome: () => once('m.chrome', () => surface('chrome', maps.brushed(), { color: 0xe9edf2, roughness: 0.55, normal: 0.2, envMapIntensity: 1.25 })),
    brass: () => once('m.brass', () => surface('brass', maps.brushed(), { color: 0xe8c06c, normal: 0.35, envMapIntensity: 1.35 })),
    dark: () => once('m.dark', () => surface('dark', null, { color: 0x0b0c0e, roughness: 0.9, metalness: 0.1 })),
    camo: () => once('m.camo', () => surface('camo', maps.camo(), { normal: 0.6 })),
    gun: () => once('m.gun', () => surface('gun', maps.steel(), { color: 0x4e5356, normal: 0.6, envMapIntensity: 1.2 })),
    rubber: () => once('m.rubber', () => surface('rubber', maps.rubber(), { metalness: 0 })),
    track: () => once('m.track', () => surface('track', maps.steel(), { color: 0x5b5147, normal: 1, roughness: 1.25, metalness: 0.8 })),
    leather: () => once('m.leather', () => surface('leather', maps.leather(), { color: 0x3a2417, metalness: 0 })),
    blackLeather: () => once('m.bleather', () => surface('bleather', maps.leather(), { color: 0x1a1b1e, metalness: 0 })),
    paper: () => once('m.paper', () => surface('paper', maps.grain(), { color: 0xf3ead6, metalness: 0, side: T.DoubleSide })),
    bark: () => once('m.bark', () => surface('bark', maps.wood(), { color: 0xa39a8c, metalness: 0, roughness: 2.2, normal: 1.6 })),
    crust: () => once('m.crust', () => surface('crust', maps.crust(), { physical: true, metalness: 0, normal: 0.9, clearcoat: 0.18, clearcoatRoughness: 0.5 })),
    crumb: () => once('m.crumb', () => surface('crumb', maps.grain(), { color: 0xf7e6bd, metalness: 0, normal: 1.2 })),
    porcelain: () => once('m.porcelain', () => surface('porcelain', null, { physical: true, color: 0xf7f8f6, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 }))
  };
  const plain = (name, color, extra = {}) => once('p.' + name, () => surface(name, null, { color, roughness: 0.6, metalness: 0, ...extra }));

  // Dựng một lần, các bản sau chỉ clone node (dùng chung geometry + vật liệu).
  const proto = (key, make) => once('proto.' + key, make).clone(true);
  const swapMaterial = (root, name, mat) => root.traverse(o => { if (o.isMesh && o.material.name === name) o.material = mat; });

  // ===========================================================================
  // 1. SÚNG TRƯỜNG - báng gỗ ép, hộp khóa nòng dập, băng đạn cong có gân
  //    Tay cầm tại gốc tọa độ, nòng hướng +Z, đường ngắm y = 0.135
  // ===========================================================================
  function rifle() {
    const group = proto('rifle', () => buildRifle().group);
    return { group, bolt: group.getObjectByName('rifle_bolt'), mag: group.getObjectByName('rifle_magazine'), muzzle: [0, 0.0935, 0.532], sightY: 0.1355 };
  }
  function buildRifle() {
    const wood = M.wood(), steel = M.blued(), rec = M.receiver(), dark = M.dark();
    const K = Kit('rifle', 9);
    const woodUV = { keepUV: true };

    K.add(wood, loft([
      { p: [0, 0.083, -0.054], w: 0.029, h: 0.038, n: 3.6 }, { p: [0, 0.081, -0.080], w: 0.033, h: 0.045, n: 3.2 },
      { p: [0, 0.071, -0.140], w: 0.035, h: 0.055, n: 2.9 }, { p: [0, 0.053, -0.220], w: 0.037, h: 0.078, n: 2.8 },
      { p: [0, 0.036, -0.300], w: 0.040, h: 0.104, n: 2.9 }, { p: [0, 0.031, -0.329], w: 0.040, h: 0.113, n: 3.0 }
    ], 28, { refine: 4, uv: [0.35, 3.6] }), 0, 0, 0, 0, 0, 0, woodUV);
    K.add(steel, loft([
      { p: [0, 0.031, -0.329], w: 0.0415, h: 0.115, n: 3.0 }, { p: [0, 0.031, -0.334], w: 0.0415, h: 0.115, n: 3.0 },
      { p: [0, 0.031, -0.337], w: 0.037, h: 0.110, n: 3.0 }
    ], 28));
    K.add(wood, loft([
      { p: [0, 0.056, 0.004], w: 0.024, h: 0.034, n: 3 }, { p: [0, 0.036, 0.002], w: 0.026, h: 0.035, n: 2.6 },
      { p: [0, 0.004, -0.006], w: 0.031, h: 0.041, n: 2.3 }, { p: [0, -0.030, -0.017], w: 0.030, h: 0.039, n: 2.4 },
      { p: [0, -0.052, -0.025], w: 0.031, h: 0.042, n: 2.6 }, { p: [0, -0.058, -0.027], w: 0.026, h: 0.036, n: 2.6 }
    ], 24, { up: [0, 0, 1], refine: 4, uv: [0.4, 5] }), 0, 0, 0, 0, 0, 0, woodUV);

    // Hộp khóa nòng + gờ + đinh tán
    K.add(rec, rbox(0.032, 0.050, 0.236, 0.0035), 0, 0.080, 0.052);
    K.mirror(rec, rbox(0.003, 0.005, 0.232, 0.0014), 0.0163, 0.1025, 0.052);
    K.mirror(rec, side(smoothShape([[0.088, 0.060], [0.140, 0.060], [0.146, 0.070], [0.140, 0.081], [0.088, 0.081], [0.082, 0.070]]), 0.003, 0.0013), 0.0162, 0, 0);
    for (const [z, y] of [[-0.052, 0.094], [-0.052, 0.066], [-0.030, 0.066], [0.030, 0.063], [0.060, 0.063], [0.158, 0.066], [0.158, 0.090], [0.150, 0.078]]) {
      K.mirror(steel, ball(0.0027, 10, 8), 0.0158, y, z);
    }
    K.add(steel, side([[-0.026, 0.092], [-0.012, 0.0985], [0.060, 0.0975], [0.094, 0.0945], [0.094, 0.0905], [0.058, 0.0915], [-0.014, 0.087]], 0.0028, 0.0009), -0.0178, 0, 0);
    K.add(steel, cyl(0.0062, 0.005, 18, 'x', 0.001), -0.0182, 0.0925, -0.018);
    K.add(steel, rbox(0.004, 0.009, 0.006, 0.0015), -0.0205, 0.0925, 0.088);

    // Nắp hộp khóa nòng có gân ngang
    K.add(steel, loft([
      { p: [0, 0.106, -0.063], w: 0.022, h: 0.026, n: 2.4 }, { p: [0, 0.107, -0.058], w: 0.0295, h: 0.036, n: 2.5 },
      { p: [0, 0.107, 0.148], w: 0.0295, h: 0.036, n: 2.5 }
    ], 28));
    for (let i = 0; i < 9; i++) {
      K.add(steel, loft([
        { p: [0, 0.1072, -0.0022], w: 0.0292, h: 0.0358, n: 2.5 }, { p: [0, 0.1072, -0.0011], w: 0.0308, h: 0.0376, n: 2.5 },
        { p: [0, 0.1072, 0.0011], w: 0.0308, h: 0.0376, n: 2.5 }, { p: [0, 0.1072, 0.0022], w: 0.0292, h: 0.0358, n: 2.5 }
      ], 24, { caps: false }), 0, 0, -0.046 + i * 0.0148 + (i > 3 ? 0.066 : 0));
    }
    K.add(dark, rbox(0.004, 0.015, 0.078, 0.001), -0.0138, 0.1025, 0.052);

    // Bệ thước ngắm sau + thước ngắm
    K.add(steel, side([[0.146, 0.086], [0.146, 0.122], [0.158, 0.127], [0.178, 0.126], [0.206, 0.112], [0.206, 0.086]], 0.026, 0.002));
    K.add(steel, rbox(0.015, 0.0035, 0.052, 0.001), 0, 0.1285, 0.176, 0.10);
    K.mirror(steel, rbox(0.0048, 0.009, 0.004, 0.0008), 0.0046, 0.1325, 0.151);
    K.add(steel, rbox(0.019, 0.006, 0.007, 0.0015), 0, 0.1300, 0.186);

    // Ốp tay + ống dẫn khí
    K.add(wood, loft([
      { p: [0, 0.086, 0.176], w: 0.036, h: 0.034, n: 3.2 }, { p: [0, 0.084, 0.190], w: 0.041, h: 0.039, n: 2.9 },
      { p: [0, 0.082, 0.235], w: 0.045, h: 0.041, n: 2.6 }, { p: [0, 0.084, 0.290], w: 0.040, h: 0.036, n: 2.8 },
      { p: [0, 0.085, 0.311], w: 0.037, h: 0.033, n: 3.0 }
    ], 28, { refine: 4, uv: [0.35, 4] }), 0, 0, 0, 0, 0, 0, woodUV);
    K.add(wood, loft([
      { p: [0, 0.117, 0.206], w: 0.027, h: 0.022, n: 2.6 }, { p: [0, 0.118, 0.216], w: 0.031, h: 0.026, n: 2.4 },
      { p: [0, 0.118, 0.292], w: 0.031, h: 0.026, n: 2.4 }, { p: [0, 0.117, 0.303], w: 0.027, h: 0.022, n: 2.6 }
    ], 24, { refine: 3, uv: [0.35, 4] }), 0, 0, 0, 0, 0, 0, woodUV);
    K.mirror(dark, rbox(0.003, 0.006, 0.030, 0.0014), 0.0165, 0.1035, 0.232);
    K.mirror(dark, rbox(0.003, 0.006, 0.030, 0.0014), 0.0165, 0.1035, 0.274);
    K.add(steel, loft([{ p: [0, 0.093, 0.309], w: 0.040, h: 0.050, n: 4 }, { p: [0, 0.093, 0.322], w: 0.040, h: 0.050, n: 4 }], 24));
    K.add(steel, cyl(0.0102, 0.052, 20, 'z', 0.001), 0, 0.118, 0.326);
    K.add(steel, side([[0.334, 0.083], [0.334, 0.128], [0.352, 0.130], [0.372, 0.106], [0.376, 0.083]], 0.019, 0.003));

    // Nòng, que thông, đầu ruồi, bù giật vát
    K.add(steel, lathe([[0, 0.300], [0.0100, 0.300], [0.0100, 0.374], [0.0086, 0.380], [0.0082, 0.492], [0, 0.492]], 24), 0, 0.0935, 0);
    K.add(rec, rod([0, 0.0785, 0.31], [0, 0.0785, 0.492], 0.0019, 8));
    K.add(rec, cyl(0.0028, 0.008, 10, 'z', 0.001), 0, 0.0785, 0.494);
    K.add(steel, pipe(0.0125, 0.0082, 0.034, 24), 0, 0.0935, 0.463);
    K.add(steel, side([[0.449, 0.096], [0.452, 0.114], [0.458, 0.119], [0.470, 0.119], [0.476, 0.096]], 0.015, 0.002));
    for (const s of [-1, 1]) K.add(steel, side([[0.456, 0], [0.4575, 0.0215], [0.462, 0.025], [0.467, 0.0215], [0.4695, 0]], 0.0024, 0.0009), s * 0.0072, 0.117, 0, 0, 0, s * 0.07);
    K.add(rec, cyl(0.0011, 0.019, 8, 'y'), 0, 0.1255, 0.463);
    K.add(steel, pipe(0.0118, 0.0062, 0.030, 24), 0, 0.0935, 0.505);
    K.add(steel, side([[0.518, 0.0835], [0.534, 0.0835], [0.529, 0.089], [0.520, 0.093]], 0.015, 0.003));
    K.add(dark, cyl(0.0064, 0.002, 18), 0, 0.0935, 0.514);

    // Vòng cò, cò, chốt băng, khuyên dây đeo
    K.add(steel, tube([[0, 0.055, 0.020], [0, 0.030, 0.024], [0, 0.024, 0.040], [0, 0.025, 0.064], [0, 0.034, 0.076], [0, 0.055, 0.078]], 0.0022, 32, 8), 0, 0, 0, 0, 0, 0, { scale: [2.2, 1, 1] });
    K.add(rec, tube([[0, 0.056, 0.044], [0, 0.046, 0.047], [0, 0.036, 0.043], [0, 0.031, 0.048]], 0.0025, 16, 8));
    K.add(steel, rbox(0.011, 0.024, 0.005, 0.0015), 0, 0.044, 0.082, -0.18);
    K.add(rec, torus(0.0085, 0.0013, 20, 6), 0.0205, 0.047, -0.262, 0, PI / 2, 0);
    K.add(rec, torus(0.0085, 0.0013, 20, 6), 0.0175, 0.090, 0.357, 0, PI / 2, 0);

    const group = K.build();
    group.name = 'rifle';

    // Khóa nòng (lùi theo nhịp bắn)
    const B = Kit('rifle_bolt', 12);
    B.add(M.bright(), rbox(0.0062, 0.013, 0.080, 0.0018), -0.0132, 0.1030, 0.062);
    B.add(M.bright(), rod([-0.015, 0.1035, 0.060], [-0.036, 0.1050, 0.056], 0.0036, 12, 0.0044));
    B.add(M.bright(), ball(0.0052, 14, 10), -0.0365, 0.1050, 0.056);
    const bolt = B.build();
    group.add(bolt);

    // Băng đạn cong tách riêng để làm động tác thay đạn
    const G = Kit('rifle_magazine', 10);
    const magAt = (t, off = 0) => {
      const a = 0.06 + t * 0.62, y = 0.058 - t * 0.176, z = 0.111 + t * t * 0.066 + t * 0.012;
      return [0, y + Math.sin(a) * off, z + Math.cos(a) * off];
    };
    const strip = (w, h, off, t0 = 0, t1 = 1, n = 5) => loft(
      Array.from({ length: 12 }, (_, i) => { const t = mix(t0, t1, i / 11); return { p: magAt(t, off), w, h, n }; }), 24, { up: [0, 0, 1] });
    G.add(M.magazine(), strip(0.0245, 0.062, 0));
    for (const off of [-0.022, -0.008, 0.008, 0.022]) G.add(M.magazine(), strip(0.0275, 0.0055, off, 0.14, 0.95, 2.4));
    G.add(M.magazine(), strip(0.0275, 0.0050, 0.0295, 0.06, 0.98, 3));
    G.add(M.magazine(), strip(0.0290, 0.0665, 0, 0.965, 1.02, 5));
    const mag = G.build();
    mag.name = 'rifle_magazine';
    group.add(mag);

    return { group, bolt, mag, muzzle: [0, 0.0935, 0.532], sightY: 0.1355 };
  }

  // ===========================================================================
  // 2. NGỌN LỬA - shader billboard: lõi xanh, thân vàng cam, mép lay động
  // ===========================================================================
  function flame() {
    const uniforms = { uTime: { value: 0 }, uPower: { value: 1 }, uSeed: { value: Math.random() * 50 } };
    const mat = new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
      blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 c = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 upV = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          float s = length(upV);
          upV /= max(s, 1e-5);
          vec3 toEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-c);
          vec3 rt = cross(upV, toEye);
          rt = length(rt) > 1e-3 ? normalize(rt) : vec3(1.0, 0.0, 0.0);
          gl_Position = projectionMatrix * vec4(c + (rt * position.x + upV * position.y) * s, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform float uTime, uPower, uSeed;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float n(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float y = vUv.y;
          float t = uTime + uSeed;
          float sway = (n(vec2(t * 1.9, y * 2.2 - t * 2.6)) - 0.5) * 0.42 * y * y;
          float x = (vUv.x - 0.5) * 2.0 + sway;
          float lick = n(vec2(x * 2.4 + 4.0, y * 3.4 - t * 4.6));
          float hgt = 0.80 + 0.14 * n(vec2(t * 3.1, 1.7));
          float yy = clamp(y / hgt, 0.0, 1.0);
          float w = 0.50 * pow(yy + 0.02, 0.42) * pow(1.0 - yy, 0.78) * 1.72;
          float d = abs(x) / max(w * (0.90 + lick * 0.22), 1e-3);
          float body = smoothstep(1.0, 0.45, d) * smoothstep(1.0, 0.86, yy);
          float core = smoothstep(0.72, 0.0, d) * smoothstep(0.98, 0.35, yy);
          float blue = smoothstep(0.34, 0.02, y) * smoothstep(1.0, 0.30, d);
          float hole = smoothstep(0.34, 0.05, y) * smoothstep(0.55, 0.0, d);
          vec3 col = mix(vec3(1.0, 0.16, 0.01), vec3(1.0, 0.46, 0.06), body) * body * 1.35;
          col += vec3(1.0, 0.74, 0.30) * core * 1.55 * (1.0 - hole * 0.85);
          col = mix(col, vec3(0.06, 0.24, 1.0) * 0.9, blue * 0.75);
          float glow = exp(-length(vec2(x * 1.25, (y - 0.40) * 1.6)) * 3.6) * 0.22 * smoothstep(0.0, 0.22, y);
          col += vec3(1.0, 0.36, 0.06) * glow;
          float edge = smoothstep(1.0, 0.72, abs(vUv.x - 0.5) * 2.0) * smoothstep(1.0, 0.90, y) * smoothstep(0.0, 0.03, y);
          float alpha = clamp(body * 0.55 + core * 0.35 - hole * 0.45, 0.0, 0.9);
          gl_FragColor = vec4(col * uPower * edge, alpha * edge);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const geo = once('flame.geo', () => { const g = new T.PlaneGeometry(0.052, 0.066); g.translate(0, 0.030, 0); return g; });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = 'flame';
    mesh.renderOrder = 6;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.noRaycast = true;
    return { mesh, uniforms };
  }

  // ===========================================================================
  // 3. BẬT LỬA - vỏ đồng khắc huy hiệu trường, nắp bản lề, lồng gió đục lỗ
  // ===========================================================================
  const LW = 0.050, LD = 0.0175, LH = 0.052;
  function crestMat() {
    return once('m.crest', () => {
      const c = F.canvas(256, 256), g = c.getContext('2d');
      g.translate(128, 128);
      g.strokeStyle = g.fillStyle = 'rgba(46,24,4,0.92)';
      for (let i = 0; i < 48; i++) {
        g.save(); g.rotate(i / 48 * PI * 2); g.lineWidth = i % 2 ? 1.2 : 2.6;
        g.beginPath(); g.moveTo(0, -74); g.lineTo(0, i % 2 ? -104 : -118); g.stroke(); g.restore();
      }
      g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 68, 0, PI * 2); g.stroke();
      g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 61, 0, PI * 2); g.stroke();
      g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 7 : 17, a = -PI / 2 + i * PI / 5; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, -34 + Math.sin(a) * r); }
      g.closePath(); g.fill();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 52px Georgia, serif'; g.fillText('NT', 0, 13);
      g.font = '700 15px Georgia, serif'; g.fillText('1965', 0, 46);
      return new T.MeshStandardMaterial({ map: F.texture(c, { repeat: false }), transparent: true, metalness: 0.55, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -2, name: 'crest' });
    });
  }
  function lighter() {
    const group = proto('lighter', () => buildLighter().group);
    return { group, lid: group.getObjectByName('lighter_lid_pivot'), wheel: group.getObjectByName('lighter_wheel'), flameAt: [-0.0045, LH + 0.0165, 0] };
  }
  function buildLighter() {
    const brass = M.brass(), chrome = M.chrome(), dark = M.dark();
    const group = new T.Group();
    group.name = 'lighter';
    const K = Kit('lighter_body', 18);
    K.add(brass, rbox(LW, LH, LD, 0.0032, 4), 0, LH / 2, 0);
    K.add(chrome, rbox(LW * 0.94, 0.0060, LD * 0.86, 0.0018, 2), 0, LH + 0.0012, 0);
    // Lồng gió đục lỗ
    const holes = [];
    for (const [hx, hy] of [[-0.0062, 0.0112], [0, 0.0112], [0.0062, 0.0112], [-0.0062, 0.0054], [0, 0.0054], [0.0062, 0.0054]]) {
      const h = new T.Path(); h.absarc(hx, hy, 0.0017, 0, PI * 2, true); holes.push(h);
    }
    const wall = prism([[-0.0098, 0], [0.0098, 0], [0.0098, 0.0148], [0.0084, 0.0162], [-0.0084, 0.0162], [-0.0098, 0.0148]], 0.0010, 0.0002, { holes, curve: 14 });
    for (const s of [-1, 1]) K.add(chrome, wall, -0.0045, LH + 0.003, s * 0.0060);
    for (const s of [-1, 1]) K.add(chrome, lathe([[0.0060, 0], [0.0065, 0], [0.0065, 0.0156], [0.0060, 0.0156], [0.0060, 0]], 14, { axis: 'y', arc: PI, start: s > 0 ? 0 : PI }), -0.0045 + s * 0.0097, LH + 0.003, 0);
    K.add(dark, rbox(0.018, 0.001, 0.010, 0.0004), -0.0045, LH + 0.0046, 0);
    K.add(plain('wick', 0xe9dfc8, { roughness: 1 }), cyl(0.0019, 0.012, 10, 'y', 0.0006), -0.0045, LH + 0.0100, 0);
    K.add(dark, cyl(0.0021, 0.0034, 10, 'y', 0.0008), -0.0045, LH + 0.0160, 0);
    // Má giữ bánh đá, cần gạt nắp
    for (const s of [-1, 1]) K.add(chrome, rbox(0.0088, 0.0118, 0.0012, 0.0005), 0.0112, LH + 0.0082, s * 0.0043);
    K.add(chrome, tube([[-0.0180, LH + 0.003, 0], [-0.0186, LH + 0.009, 0], [-0.0170, LH + 0.014, 0], [-0.0150, LH + 0.0152, 0]], 0.0013, 14, 8));
    K.add(brass, cyl(0.0024, LD * 0.92, 14, 'z', 0.0005), -LW / 2 - 0.0008, LH, 0);
    const body = K.build();
    group.add(body);
    for (const s of [1, -1]) {
      const crest = new T.Mesh(once('crest.geo', () => new T.PlaneGeometry(0.036, 0.036)), crestMat());
      crest.position.set(0, LH * 0.48, s * (LD / 2 + 0.0002));
      if (s < 0) crest.rotation.y = PI;
      group.add(crest);
    }

    // Bánh đá có răng
    const W = Kit('lighter_wheel', 30);
    W.add(M.bright(), cyl(0.0050, 0.0066, 26, 'z', 0.0006));
    for (let i = 0; i < 30; i++) { const a = i / 30 * PI * 2; W.add(M.bright(), rbox(0.0009, 0.0008, 0.0062, 0.0002, 1), Math.cos(a) * 0.0051, Math.sin(a) * 0.0051, 0, 0, 0, a); }
    const wheel = W.build();
    wheel.position.set(0.0112, LH + 0.0118, 0);
    group.add(wheel);

    const lid = new T.Group();
    lid.name = 'lighter_lid_pivot';
    lid.position.set(-LW / 2 - 0.0008, LH, 0);
    const L = Kit('lighter_lid', 18);
    L.add(brass, rbox(LW, 0.0235, LD, 0.0032, 4), LW / 2 + 0.0008, 0.0119, 0);
    L.add(chrome, rbox(LW * 0.90, 0.0010, LD * 0.78, 0.0004, 1), LW / 2 + 0.0008, 0.0002, 0);
    lid.add(L.build());
    group.add(lid);
    return { group, lid, wheel, flameAt: [-0.0045, LH + 0.0165, 0] };
  }

  // ===========================================================================
  // 4. XE TĂNG - thân hàn vát, giáp phản ứng nổ, tháp đúc, xích từng mắt chạy thật
  // ===========================================================================
  function starDecal() {
    return once('m.star', () => {
      const c = F.canvas(256, 256), g = c.getContext('2d');
      const star = (r, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? r * 0.40 : r, a = -PI / 2 + i * PI / 5; g[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * q, 134 + Math.sin(a) * q); } g.closePath(); g.fill(); };
      star(120, '#f3e9c6'); star(102, '#c8202b');
      const id = g.getImageData(0, 0, 256, 256), rnd = mulberry(4), noise = fbm(71, 12, 3);
      for (let i = 0; i < id.data.length; i += 4) { const x = (i / 4) % 256, y = (i / 1024) | 0; if (noise(x / 256, y / 256) > 0.66 || rnd() > 0.985) id.data[i + 3] *= 0.25; }
      g.putImageData(id, 0, 0);
      return new T.MeshStandardMaterial({ map: F.texture(c, { repeat: false }), transparent: true, roughness: 0.75, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, name: 'star' });
    });
  }
  function numberDecal() {
    return once('m.number', () => {
      const c = F.canvas(256, 128), g = c.getContext('2d');
      g.fillStyle = '#efe8d2'; g.font = '900 108px ' + SANS; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('843', 128, 70);
      return new T.MeshStandardMaterial({ map: F.texture(c, { repeat: false }), transparent: true, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, name: 'number' });
    });
  }

  function tank() {
    const kit = once('proto.tank', buildTank);
    const headMat = kit.headMat.clone(), tailMat = kit.tailMat.clone();
    const hull = kit.hull.clone(true), turretVis = kit.turretVis.clone(true), barrel = kit.barrel.clone(true);
    swapMaterial(hull, 'tank_head', headMat);
    swapMaterial(hull, 'tank_tail', tailMat);
    const antennas = [];
    turretVis.traverse(o => { if (o.name === 'tank_antenna') antennas.push(o); });
    const { LINKS, trackLen, pitch, samples, pts, roadZ, ROAD_R, SPR_R } = kit;
    const inst = (geo, mat, n) => { const im = new T.InstancedMesh(geo, mat, n); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; hull.add(im); return im; };
    const links = inst(kit.linkGeo, M.track(), LINKS * 2), tyres = inst(kit.tyreGeo, M.rubber(), 12), dishes = inst(kit.dishGeo, kit.camoDS, 12), sprockets = inst(kit.sprGeo, M.gun(), 4);
    links.name = 'tank_track';
    const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = F.V(0, 0, 0), one = F.V(1, 1, 1);
    let travel = 0;
    function layoutTracks() {
      let i = 0;
      for (const s of [-1, 1]) for (let k = 0; k < LINKS; k++) {
        const u = (((k * pitch + travel) / trackLen) % 1 + 1) % 1 * samples;
        const a = pts[Math.floor(u) % samples], b = pts[(Math.floor(u) + 1) % samples], f = u % 1;
        const dz = b.z - a.z, dy = b.y - a.y;
        // Mặt răng dẫn hướng quay vào trong vòng xích
        e.set(Math.atan2(dy, -dz), PI, 0, 'YXZ'); q.setFromEuler(e);
        m4.compose(v.set(s * 1.05, a.y + dy * f, a.z + dz * f), q, one);
        links.setMatrixAt(i++, m4);
      }
      links.instanceMatrix.needsUpdate = true;
      i = 0;
      for (const s of [-1, 1]) for (const z of roadZ) {
        q.setFromEuler(e.set(travel / ROAD_R, 0, 0, 'XYZ')); m4.compose(v.set(s * 1.05, 0.345, z), q, one);
        tyres.setMatrixAt(i, m4); dishes.setMatrixAt(i++, m4);
      }
      tyres.instanceMatrix.needsUpdate = dishes.instanceMatrix.needsUpdate = true;
      i = 0;
      for (const s of [-1, 1]) for (const z of [1.95, -1.95]) { q.setFromEuler(e.set(travel / SPR_R, 0, 0, 'XYZ')); m4.compose(v.set(s * 1.05, 0.50, z), q, one); sprockets.setMatrixAt(i++, m4); }
      sprockets.instanceMatrix.needsUpdate = true;
    }
    layoutTracks();
    return {
      hull, turretVis, barrel, antennas, headMat, tailMat,
      turretAt: [0, 1.03, 0.10], barrelAt: [0, 0.245, 0.90], muzzle: [0, 0, 2.52],
      drive(dist) { if (Math.abs(dist) > 1e-5) { travel = (travel + dist) % (trackLen * 1000); layoutTracks(); } }
    };
  }

  function buildTank() {
    const camo = M.camo(), gun = M.gun(), rubber = M.rubber(), dark = M.dark(), wood = M.bark();
    const headMat = new T.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe6ae, emissiveIntensity: 0.35, roughness: 0.12, name: 'tank_head' });
    const tailMat = new T.MeshStandardMaterial({ color: 0x8f1519, emissive: 0xff2020, emissiveIntensity: 0.25, roughness: 0.25, name: 'tank_tail' });
    const glass = plain('optic', 0x1a2c3a, { roughness: 0.05, metalness: 0.6, envMapIntensity: 2 });
    const CS = 0.36;
    const at = (deg) => deg * PI / 180;

    const H = Kit('tank_hull', CS);
    H.add(camo, side([[2.24, 0.62], [1.50, 1.00], [-2.02, 1.00], [-2.22, 0.80], [-2.04, 0.36], [1.78, 0.36]], 1.56, 0.018));
    H.add(camo, rbox(2.62, 0.075, 4.10, 0.02), 0, 0.985, -0.10);
    // Chắn bùn trước / sau
    for (const s of [-1, 1]) {
      H.add(camo, side([[1.92, 1.022], [2.20, 0.93], [2.34, 0.78], [2.31, 0.77], [2.17, 0.90], [1.92, 0.985]], 0.52, 0.008), s * 1.05, 0, 0);
      H.add(camo, side([[-2.12, 1.02], [-2.34, 0.90], [-2.36, 0.72], [-2.32, 0.72], [-2.30, 0.88], [-2.12, 0.985]], 0.52, 0.008), s * 1.05, 0, 0);
      H.add(rubber, rbox(0.50, 0.16, 0.022, 0.006), s * 1.05, 0.69, 2.335, -0.15);
      H.add(rubber, rbox(0.50, 0.18, 0.022, 0.006), s * 1.05, 0.64, -2.345);
      // Giáp hông 6 tấm + bu lông + diềm cao su
      for (let i = 0; i < 6; i++) {
        const z = 1.62 - i * 0.665;
        H.add(camo, rbox(0.045, 0.34, 0.640, 0.010), s * 1.325, 0.835, z, 0, 0, s * -0.03);
        H.add(rubber, rbox(0.020, 0.17, 0.640, 0.006), s * 1.326, 0.600, z);
        for (const bz of [-0.25, 0.25]) for (const by of [0.72, 0.95]) H.add(gun, cyl(0.016, 0.016, 6, 'x', 0.003), s * 1.352, by, z + bz);
        if (i < 3) for (const by of [0.765, 0.905]) for (const bz of [-0.16, 0.16]) H.add(camo, rbox(0.070, 0.120, 0.295, 0.012), s * 1.375, by, z + bz);
      }
      // Hộp đồ, xẻng, cáp kéo
      H.add(camo, rbox(0.42, 0.17, 0.86, 0.02), s * 1.04, 1.10, -0.42);
      H.add(gun, rbox(0.03, 0.05, 0.02, 0.004), s * 1.255, 1.12, -0.20);
      H.add(gun, rbox(0.03, 0.05, 0.02, 0.004), s * 1.255, 1.12, -0.64);
      H.add(camo, rbox(0.40, 0.15, 0.60, 0.02), s * 1.04, 1.09, -1.24);
      H.add(gun, tube([[s * 0.95, 1.03, 1.35], [s * 1.16, 1.035, 1.10], [s * 1.18, 1.035, 0.40], [s * 1.10, 1.035, 0.12], [s * 0.93, 1.035, 0.28], [s * 0.90, 1.035, 1.0]], 0.017, 60, 8));
      // Đèn pha + lồng bảo vệ
      H.add(camo, cyl(0.082, 0.12, 22, 'z', 0.012), s * 0.80, 1.075, 1.60);
      H.add(headMat, lathe([[0.070, 0], [0.045, 0.008], [0, 0.012]], 22, { hard: false }), s * 0.80, 1.075, 1.658);
      for (const gx of [-0.055, 0, 0.055]) H.add(gun, tube([[s * 0.80 + gx, 0.975, 1.66], [s * 0.80 + gx, 1.03, 1.735], [s * 0.80 + gx, 1.13, 1.735], [s * 0.80 + gx, 1.185, 1.62]], 0.008, 18, 6));
      H.add(gun, tube([[s * 0.80 - 0.09, 1.08, 1.60], [s * 0.80 - 0.07, 1.08, 1.725], [s * 0.80 + 0.07, 1.08, 1.725], [s * 0.80 + 0.09, 1.08, 1.60]], 0.008, 18, 6));
      // Móc kéo
      H.add(gun, torus(0.060, 0.018, 20, 8, PI * 1.4), s * 0.52, 0.56, 2.20, 0, PI / 2, 0);
      H.add(gun, torus(0.060, 0.018, 20, 8, PI * 1.4), s * 0.52, 0.56, -2.18, 0, PI / 2, 0);
      // Đèn hậu + thùng dầu phụ
      H.add(gun, rbox(0.17, 0.085, 0.05, 0.012), s * 0.70, 0.90, -2.20);
      H.add(tailMat, rbox(0.125, 0.050, 0.02, 0.008), s * 0.70, 0.90, -2.232);
      H.add(camo, lathe([[0, -0.42], [0.17, -0.42], [0.195, -0.40], [0.195, -0.15], [0.205, -0.14], [0.205, -0.12], [0.195, -0.11], [0.195, 0.11], [0.205, 0.12], [0.205, 0.14], [0.195, 0.15], [0.195, 0.40], [0.17, 0.42], [0, 0.42]], 26, { axis: 'x' }), s * 0.50, 1.06, -2.42);
      H.add(gun, torus(0.203, 0.009, 28, 6), s * 0.30, 1.06, -2.42, 0, PI / 2, 0);
      H.add(gun, torus(0.203, 0.009, 28, 6), s * 0.70, 1.06, -2.42, 0, PI / 2, 0);
    }
    // Gỗ chống lầy buộc sau xe
    H.add(wood, loft([{ p: [-0.98, 0.70, -2.40], w: 0.17, h: 0.17 }, { p: [0, 0.705, -2.41], w: 0.185, h: 0.18 }, { p: [0.98, 0.70, -2.40], w: 0.165, h: 0.17 }], 16, { refine: 3, uv: [0.5, 1.2] }), 0, 0, 0, 0, 0, 0, { keepUV: true });
    for (const x of [-0.55, 0.55]) H.add(gun, torus(0.094, 0.010, 20, 6), x, 0.703, -2.405, 0, PI / 2, 0);
    // Giáp phản ứng nổ mặt trước (nghiêng theo tấm giáp)
    const slope = Math.atan2(1.00 - 0.62, 2.24 - 1.50);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
      const t = 0.29 + r * 0.42;
      H.add(camo, rbox(0.222, 0.070, 0.300, 0.012), -0.585 + i * 0.234, mix(0.62, 1.00, t) + 0.036, mix(2.24, 1.50, t) + 0.018, slope);
    }
    // Cửa lái + kính tiềm vọng
    H.add(camo, cyl(0.235, 0.05, 28, 'y', 0.015), 0, 1.045, 1.20);
    H.add(gun, rbox(0.13, 0.022, 0.035, 0.006), 0, 1.078, 1.13);
    for (const x of [-0.15, 0, 0.15]) { H.add(gun, rbox(0.115, 0.055, 0.060, 0.010), x, 1.045, 1.475 - Math.abs(x) * 0.15); H.add(glass, rbox(0.090, 0.030, 0.008, 0.002), x, 1.048, 1.508 - Math.abs(x) * 0.15); }
    // Nắp máy + lưới tản nhiệt + ống xả
    H.add(camo, rbox(1.42, 0.045, 1.02, 0.014), 0, 1.035, -1.50);
    for (const s of [-1, 1]) { H.add(dark, rbox(0.52, 0.012, 0.62, 0.004), s * 0.34, 1.060, -1.60); for (let i = 0; i < 11; i++) H.add(gun, rbox(0.52, 0.030, 0.018, 0.005), s * 0.34, 1.066, -1.32 - i * 0.056, 0.5); }
    for (const [x, z] of [[-0.62, -1.08], [0.62, -1.08], [0, -1.08], [-0.62, -1.92], [0.62, -1.92]]) H.add(gun, cyl(0.022, 0.018, 6, 'y', 0.003), x, 1.062, z);
    H.add(gun, rbox(0.09, 0.15, 0.46, 0.02), -1.33, 1.02, -1.62);
    for (let i = 0; i < 5; i++) H.add(dark, rbox(0.02, 0.10, 0.035, 0.004), -1.372, 1.02, -1.46 - i * 0.08);
    const hull = H.build();

    // Xích + bánh: InstancedMesh, cập nhật ma trận khi xe chạy
    const path = new T.CatmullRomCurve3([[1.55, 0.035], [0.5, 0.035], [-0.6, 0.035], [-1.55, 0.035], [-1.98, 0.20], [-2.235, 0.50], [-2.05, 0.775], [-1.2, 0.815], [0, 0.790], [1.2, 0.815], [2.05, 0.775], [2.235, 0.50], [1.98, 0.20]].map(([z, y]) => F.V(0, y, z)), true, 'centripetal');
    path.arcLengthDivisions = 400;
    const LINKS = 78, trackLen = path.getLength(), pitch = trackLen / LINKS;
    const linkKit = Kit('tank_link', 5);
    linkKit.add(M.track(), rbox(0.430, 0.034, pitch * 0.86, 0.010, 1));
    linkKit.add(M.track(), rbox(0.400, 0.026, 0.022, 0.006, 1), 0, -0.026, 0);
    linkKit.add(M.track(), rbox(0.045, 0.060, 0.045, 0.012, 1), 0, 0.040, 0);
    for (const s of [-1, 1]) linkKit.add(M.track(), cyl(0.017, 0.060, 8, 'x', 0.003), s * 0.200, 0, pitch * 0.46);
    const linkGeo = linkKit.build().children[0].geometry;

    const roadZ = [1.52, 0.92, 0.32, -0.28, -0.88, -1.48], ROAD_R = 0.285, SPR_R = 0.245;
    const tyreGeo = F.mergeGeos([-0.085, 0.085].map(x => { const g = lathe([[0.205, -0.060], [0.270, -0.060], [ROAD_R, -0.046], [ROAD_R, 0.046], [0.270, 0.060], [0.205, 0.060]], 30, { axis: 'x' }); g.translate(x, 0, 0); return F.boxUV(g, 2.5); }));
    const dishKit = Kit('tank_dish', CS * 3);
    const dishPts = [[0.212, 0.02], [0.212, 0.140], [0.207, 0.140], [0.170, 0.095], [0.115, 0.078], [0.070, 0.100], [0.060, 0.118], [0, 0.120]];
    dishKit.add(camo, lathe(dishPts, 30, { axis: 'x' }));
    dishKit.add(camo, lathe(dishPts.map(p => [p[0], -p[1]]).reverse(), 30, { axis: 'x' }));
    for (const s of [-1, 1]) { for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; dishKit.add(camo, cyl(0.013, 0.022, 6, 'x', 0.003), s * 0.094, Math.cos(a) * 0.092, Math.sin(a) * 0.092); } dishKit.add(camo, cyl(0.050, 0.030, 18, 'x', 0.008), s * 0.128, 0, 0); }
    const dishGeo = dishKit.build().children[0].geometry;
    const camoDS = once('m.camoDS', () => { const m = camo.clone(); m.side = T.DoubleSide; m.name = 'camoDS'; return m; });
    const sprKit = Kit('tank_sprocket', 4);
    for (const s of [-1, 1]) {
      sprKit.add(gun, cyl(0.205, 0.035, 30, 'x', 0.008), s * 0.105, 0, 0);
      for (let i = 0; i < 13; i++) { const a = i / 13 * PI * 2; sprKit.add(gun, rbox(0.032, 0.060, 0.042, 0.008, 1), s * 0.105, Math.cos(a) * 0.222, -Math.sin(a) * 0.222, a); }
    }
    sprKit.add(gun, cyl(0.105, 0.30, 22, 'x', 0.02));
    const sprGeo = sprKit.build().children[0].geometry;

    const samples = 400, pts = path.getSpacedPoints(samples);

    // Tháp pháo đúc + giáp nêm
    const U = Kit('tank_turret', CS);
    U.add(camo, cyl(0.80, 0.10, 44, 'y', 0.02), 0, 0.03, 0);
    U.add(camo, loft([
      { p: [0, 0.050, -0.02], w: 1.52, h: 1.74, n: 2.6 }, { p: [0, 0.140, -0.02], w: 1.66, h: 1.90, n: 2.6 }, { p: [0, 0.250, -0.03], w: 1.60, h: 1.84, n: 2.6 },
      { p: [0, 0.345, -0.05], w: 1.42, h: 1.66, n: 2.6 }, { p: [0, 0.400, -0.07], w: 1.20, h: 1.42, n: 2.6 }, { p: [0, 0.420, -0.08], w: 0.90, h: 1.10, n: 2.6 }, { p: [0, 0.426, -0.08], w: 0.40, h: 0.60, n: 2.6 }
    ], 44, { up: [0, 0, 1], refine: 4 }));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const a = at(16 + i * 27) * s, R = 0.93 - i * 0.035;
        U.add(camo, side([[0.17, 0.03], [0.20, 0.09], [-0.10, 0.325], [-0.17, 0.30], [-0.13, 0.01]], 0.37, 0.012), Math.sin(a) * R, 0.055, Math.cos(a) * R - 0.03, 0, a, 0);
      }
      // Ống phóng khói
      for (let i = 0; i < 4; i++) { const a = at(62 + i * 9) * s; U.add(gun, pipe(0.040, 0.030, 0.17, 16), Math.sin(a) * 0.90, 0.33 - i * 0.012, Math.cos(a) * 0.90 - 0.04, -0.45, a, 0); }
      U.add(camo, rbox(0.17, 0.26, 0.74, 0.03), s * 0.80, 0.21, -0.40, 0, s * 0.20, 0);
      U.add(gun, rbox(0.012, 0.05, 0.035, 0.005), s * 0.905, 0.25, -0.24, 0, s * 0.20, 0);
      U.add(gun, rbox(0.012, 0.05, 0.035, 0.005), s * 0.865, 0.25, -0.52, 0, s * 0.20, 0);
    }
    // Giỏ đồ sau tháp
    U.add(camo, rbox(1.10, 0.25, 0.34, 0.035), 0, 0.23, -1.00);
    for (const y of [0.12, 0.24, 0.36]) U.add(gun, tube([[-0.62, y, -0.90], [-0.62, y, -1.24], [0.62, y, -1.24], [0.62, y, -0.90]], 0.010, 40, 6));
    for (let i = 0; i < 7; i++) U.add(gun, rod([-0.60 + i * 0.20, 0.12, -1.24], [-0.60 + i * 0.20, 0.36, -1.24], 0.008, 6));
    U.add(plain('tarp', 0x5a5638, { roughness: 0.95 }), loft([{ p: [-0.44, 0.40, -1.10], w: 0.13, h: 0.12 }, { p: [0, 0.41, -1.11], w: 0.16, h: 0.14 }, { p: [0.44, 0.40, -1.10], w: 0.13, h: 0.12 }], 16, { refine: 4 }));
    const roof = (m, g, x = 0, y = 0, z = 0, ...rot) => U.add(m, g, x, y - 0.075, z, ...rot);
    // Cửa trưởng xe + súng máy phòng không
    roof(camo, cyl(0.27, 0.13, 34, 'y', 0.02), -0.34, 0.53, -0.20);
    roof(camo, cyl(0.21, 0.04, 30, 'y', 0.012), -0.34, 0.61, -0.20);
    roof(gun, rbox(0.11, 0.022, 0.03, 0.006), -0.34, 0.638, -0.28);
    for (let i = 0; i < 6; i++) { const a = -0.9 + i * 0.36; roof(gun, rbox(0.085, 0.055, 0.030, 0.007), -0.34 + Math.sin(a) * 0.262, 0.545, -0.20 + Math.cos(a) * 0.262, 0, a, 0); roof(glass, rbox(0.066, 0.030, 0.006, 0.002), -0.34 + Math.sin(a) * 0.280, 0.548, -0.20 + Math.cos(a) * 0.280, 0, a, 0); }
    roof(camo, cyl(0.22, 0.05, 30, 'y', 0.014), 0.36, 0.505, -0.16);
    roof(gun, rbox(0.10, 0.020, 0.03, 0.006), 0.36, 0.538, -0.24);
    roof(gun, rod([-0.34, 0.60, 0.05], [-0.34, 0.76, 0.05], 0.022, 10));
    roof(gun, rbox(0.060, 0.085, 0.40, 0.012), -0.34, 0.795, 0.02);
    roof(gun, lathe([[0, 0.20], [0.024, 0.20], [0.024, 0.46], [0.014, 0.47], [0.012, 0.92], [0.020, 0.93], [0.022, 1.02], [0, 1.02]], 16), -0.34, 0.805, 0);
    for (let i = 0; i < 7; i++) roof(gun, torus(0.0245, 0.0045, 14, 6), -0.34, 0.805, 0.24 + i * 0.032);
    roof(camo, rbox(0.11, 0.13, 0.19, 0.012), -0.435, 0.785, 0.06);
    roof(gun, rod([-0.38, 0.79, -0.20], [-0.38, 0.72, -0.24], 0.012, 8)); roof(gun, rod([-0.30, 0.79, -0.20], [-0.30, 0.72, -0.24], 0.012, 8));
    // Kính ngắm pháo thủ
    roof(camo, rbox(0.23, 0.19, 0.27, 0.025), 0.33, 0.555, 0.40);
    roof(glass, rbox(0.150, 0.095, 0.010, 0.004), 0.33, 0.565, 0.537);
    roof(gun, rbox(0.21, 0.018, 0.10, 0.006), 0.33, 0.650, 0.545, 0.2);
    const turretVis = U.build();

    for (const s of [-1, 1]) {
      const A = Kit('tank_antenna', 6);
      A.add(gun, cyl(0.030, 0.05, 14, 'y', 0.008), 0, 0.025, 0);
      A.add(gun, lathe(Array.from({ length: 9 }, (_, i) => [i % 2 ? 0.014 : 0.021, 0.05 + i * 0.010]), 12, { axis: 'y', hard: false }));
      A.add(gun, rod([0, 0.13, 0], [0, 1.15, 0], 0.0065, 6, 0.0025));
      const ant = A.build({ cast: false });
      ant.position.set(s * 0.52, 0.42, -0.66);
      turretVis.add(ant);
    }
    for (const s of [-1, 1]) {
      const star = new T.Mesh(once('star.geo', () => new T.PlaneGeometry(0.30, 0.30)), starDecal());
      star.position.set(s * 0.892, 0.225, -0.385); star.rotation.y = s * (PI / 2 + 0.20) ; turretVis.add(star);
      const num = new T.Mesh(once('num.geo', () => new T.PlaneGeometry(0.44, 0.22)), numberDecal());
      num.position.set(s * 1.352, 0.86, -1.03); num.rotation.y = s * PI / 2; hull.add(num);
    }

    // Pháo chính: áo giáp nhiệt, bầu hút khói, loa đầu nòng
    const P = Kit('tank_barrel', CS * 1.6);
    P.add(camo, side([[-0.20, -0.16], [-0.20, 0.17], [0.06, 0.14], [0.22, 0.085], [0.22, -0.085], [0.06, -0.14]], 0.44, 0.03));
    P.add(camo, lathe([[0, 0.10], [0.105, 0.10], [0.105, 0.34], [0.088, 0.38], [0.086, 0.78], [0.093, 0.79], [0.093, 0.82], [0.086, 0.83], [0.086, 1.02], [0.120, 1.07], [0.120, 1.42], [0.086, 1.47], [0.084, 1.86], [0.090, 1.87], [0.090, 1.90], [0.080, 1.91], [0.076, 2.36], [0.088, 2.38], [0.088, 2.47], [0.050, 2.47], [0.050, 2.30], [0, 2.30]], 30));
    P.add(dark, cyl(0.050, 0.01, 24), 0, 0, 2.32);
    P.add(gun, rbox(0.045, 0.045, 0.07, 0.010), 0, 0.100, 2.41);
    for (const z of [0.36, 0.80, 1.05, 1.44, 1.885]) P.add(gun, torus(z > 1 && z < 1.5 ? 0.112 : 0.090, 0.005, 28, 6), 0, 0, z);
    P.add(gun, pipe(0.022, 0.012, 0.32, 14), 0.155, 0.02, 0.24);
    const barrel = P.build();

    return { hull, turretVis, barrel, headMat, tailMat, camoDS, linkGeo, tyreGeo, dishGeo, sprGeo, LINKS, trackLen, pitch, samples, pts, roadZ, ROAD_R, SPR_R };
  }

  // ===========================================================================
  // 5. PHANH XE THỂ THAO - đĩa khoét lỗ, kẹp phanh đỏ (mâm và lốp nằm trong supercar.glb)
  // ===========================================================================
  function brake(R = 0.308) {
    const fixed = new T.Group(), r = R * 0.735, D = Kit('car_brake', 8);
    D.add(M.bright(), pipe(r * 0.80, r * 0.36, 0.028, 48, 'x'));
    for (let i = 0; i < 36; i++) { const a = i / 36 * PI * 2, q = r * (0.48 + (i % 3) * 0.12); D.add(M.dark(), cyl(0.0042, 0.030, 6, 'x'), 0, Math.cos(a) * q, Math.sin(a) * q); }
    D.add(once('m.caliper', () => surface('caliper', null, { physical: true, color: 0xd3121c, metalness: 0.2, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 })),
      side(smoothShape([[-0.055, r * 0.56], [0.055, r * 0.56], [0.082, r * 0.70], [0.066, r * 0.86], [-0.066, r * 0.86], [-0.082, r * 0.70]]), 0.075, 0.008), 0, 0, 0, PI / 2 * 0.9);
    fixed.add(D.build({ cast: false }));
    return fixed;
  }

  // ===========================================================================
  // 6. XE ĐẠP HỌC SINH - khung sơn metallic, nan hoa đan chéo, giỏ mây
  //    Mốc yên, tay nắm, trục giữa được body-pose.js dùng để đặt tay chân: đổi ở đây thì đổi cả ở đó
  // ===========================================================================
  function bicycle(female = false) {
    const group = proto('bike' + Boolean(female), () => buildBicycle(Boolean(female)));
    const find = n => { const out = []; group.traverse(o => { if (o.name === n) out.push(o); }); return out; };
    const headLensMat = new T.MeshStandardMaterial({ color: 0xfff9e2, emissive: 0xffe9a8, emissiveIntensity: 0.1, roughness: 0.1 });
    const tailLightMat = new T.MeshStandardMaterial({ color: 0xc81a22, emissive: 0xff2424, emissiveIntensity: 0, roughness: 0.2 });
    swapMaterial(group, 'bike_lens', headLensMat);
    swapMaterial(group, 'bike_tail', tailLightMat);
    const beam = createBeam(T, { color: 0xfff0b8, radius: 0.85, length: 4.2, tilt: 0.16 });
    beam.mesh.position.set(0, 0.62, 0.54);
    group.add(beam.mesh);
    return { group, wheels: find('bike_wheel_pivot'), crank: find('bike_crank_pivot')[0], pedals: find('bike_pedal_pivot'), headLensMat, tailLightMat, headBeam: beam.mesh, beamMat: beam.material };
  }
  function buildBicycle(female) {
    const paint = once('m.bikepaint' + female, () => surface('bikepaint', null, { physical: true, color: female ? 0x17958a : 0x1f5fc4, metalness: 0.45, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 }));
    const chrome = M.chrome(), rubber = M.rubber(), black = M.blackLeather();
    const cream = plain('bikecream', 0xf4ecd8, { roughness: 0.35 });
    const wicker = once('m.wicker', () => surface('wicker', maps.grain(), { color: 0xb98546, metalness: 0 }));
    const lens = new T.MeshStandardMaterial({ color: 0xfff9e2, emissive: 0xffe9a8, emissiveIntensity: 0.1, roughness: 0.1, name: 'bike_lens' });
    const tail = new T.MeshStandardMaterial({ color: 0xc81a22, emissive: 0xff2424, emissiveIntensity: 0, roughness: 0.2, name: 'bike_tail' });
    const group = new T.Group();
    group.name = 'bicycle';
    const Rw = 0.30;
    const spokeGeo = once('bike.spokes', () => {
      const parts = [];
      for (let i = 0; i < 32; i++) {
        const a = i / 32 * PI * 2, s = i % 2 ? 1 : -1, off = (i % 4 < 2 ? 1 : -1) * 1.15;
        parts.push(F.boxUV(rod([s * 0.026, Math.cos(a + off) * 0.021, Math.sin(a + off) * 0.021], [s * 0.003, Math.cos(a) * 0.268, Math.sin(a) * 0.268], 0.0011, 4), 6));
      }
      return F.mergeGeos(parts);
    });
    for (const z of [0.54, -0.54]) {
      const K = Kit('bike_wheel', 6);
      K.add(rubber, torus(Rw, 0.024, 56, 12), 0, 0, 0, 0, PI / 2, 0);
      K.add(cream, torus(Rw - 0.006, 0.0215, 56, 10), 0, 0, 0, 0, PI / 2, 0, { scale: [1, 1, 1.04] });
      K.add(chrome, lathe([[0.262, -0.013], [0.279, -0.015], [0.279, 0.015], [0.262, 0.013], [0.262, -0.013]], 56, { axis: 'x' }));
      K.add(chrome, lathe([[0, -0.045], [0.008, -0.045], [0.008, -0.032], [0.024, -0.030], [0.024, -0.024], [0.013, -0.020], [0.013, 0.020], [0.024, 0.024], [0.024, 0.030], [0.008, 0.032], [0.008, 0.045], [0, 0.045]], 18, { axis: 'x' }));
      K.add(chrome, spokeGeo, 0, 0, 0, 0, 0, 0, { keepUV: true });
      K.add(tail, rbox(0.012, 0.018, 0.045, 0.004), 0, 0.17, 0);
      const g = new T.Group();
      g.name = 'bike_wheel_pivot';
      g.position.set(0, Rw, z);
      g.add(K.build());
      group.add(g);
    }

    const K = Kit('bike_frame', 5);
    const join = (a, b, r, m = paint, r2) => K.add(m, rod(a, b, r, 14, r2));
    if (female) {
      K.add(paint, tube([[0, 0.700, 0.408], [0, 0.545, 0.300], [0, 0.440, 0.100], [0, 0.420, -0.100]], 0.0175, 36, 12));
      K.add(paint, tube([[0, 0.655, 0.418], [0, 0.460, 0.290], [0, 0.330, 0.090], [0, 0.300, -0.060]], 0.0195, 36, 12));
    } else {
      join([0, 0.655, -0.190], [0, 0.735, 0.398], 0.0165);
      join([0, 0.300, -0.060], [0, 0.690, 0.413], 0.0190);
    }
    join([0, 0.300, -0.060], [0, 0.680, -0.196], 0.0170);
    join([0, 0.655, 0.420], [0, 0.765, 0.394], 0.0225);
    join([0, 0.680, -0.196], [0, 0.755, -0.212], 0.0125, chrome);
    K.add(paint, cyl(0.028, 0.078, 20, 'x', 0.004), 0, 0.300, -0.060);
    for (const s of [-1, 1]) {
      join([s * 0.030, 0.300, -0.075], [s * 0.046, 0.300, -0.540], 0.0085);
      join([s * 0.016, 0.655, -0.192], [s * 0.046, 0.300, -0.540], 0.0075);
      K.add(paint, tube([[s * 0.034, 0.655, 0.428], [s * 0.044, 0.540, 0.462], [s * 0.046, 0.400, 0.500], [s * 0.046, 0.300, 0.540]], 0.0105, 24, 10));
      K.add(chrome, cyl(0.0085, 0.012, 6, 'x', 0.002), s * 0.056, 0.300, 0.540);
      K.add(chrome, cyl(0.0085, 0.012, 6, 'x', 0.002), s * 0.056, 0.300, -0.540);
      // Tay lái chim én + tay phanh + tay nắm
      K.add(chrome, tube([[0, 0.905, 0.392], [s * 0.060, 0.924, 0.404], [s * 0.150, 0.936, 0.392], [s * 0.206, 0.931, 0.354], [s * 0.2235, 0.920, 0.324], [s * 0.2300, 0.900, 0.262], [s * 0.2362, 0.8804, 0.202]], 0.0105, 40, 10));
      K.add(black, loft([{ p: [s * 0.2235, 0.9200, 0.3240], w: 0.030, h: 0.030 }, { p: [s * 0.2268, 0.9095, 0.2920], w: 0.033, h: 0.033 }, { p: [s * 0.2325, 0.8920, 0.2375], w: 0.032, h: 0.032 }, { p: [s * 0.2365, 0.8795, 0.1990], w: 0.036, h: 0.036 }], 16, { refine: 3 }));
      K.add(chrome, tube([[s * 0.186, 0.920, 0.386], [s * 0.232, 0.906, 0.358], [s * 0.259, 0.884, 0.286]], 0.0045, 18, 6));
      K.add(black, tube([[s * 0.182, 0.922, 0.390], [s * 0.110, 0.952, 0.462], [s * 0.020, 0.826, 0.476], [s * 0.014, 0.650, 0.455]], 0.0032, 30, 6));
      // Đế baga
      join([s * 0.060, 0.635, -0.360], [s * 0.050, 0.310, -0.540], 0.0052, chrome);
      K.add(chrome, tube([[s * 0.022, 0.640, -0.215], [s * 0.066, 0.640, -0.300], [s * 0.070, 0.640, -0.560], [s * 0.050, 0.640, -0.690], [0, 0.640, -0.715]], 0.0055, 30, 8));
    }
    for (let i = 0; i < 4; i++) K.add(chrome, rod([-0.068, 0.640, -0.34 - i * 0.095], [0.068, 0.640, -0.34 - i * 0.095], 0.0042, 8));
    K.add(chrome, rod([-0.024, 0.644, -0.29], [-0.024, 0.644, -0.70], 0.0042, 8)); K.add(chrome, rod([0.024, 0.644, -0.29], [0.024, 0.644, -0.70], 0.0042, 8));
    join([0, 0.755, 0.396], [0, 0.912, 0.390], 0.0115, chrome);
    K.add(chrome, rbox(0.040, 0.030, 0.045, 0.010), 0, 0.908, 0.392);
    // Chắn bùn ôm bánh
    for (const [z, start, arc] of [[0.54, -3.05, 2.35], [-0.54, -3.30, 2.85]]) {
      const g = lathe([[Rw + 0.034, -0.029], [Rw + 0.043, -0.020], [Rw + 0.046, 0], [Rw + 0.043, 0.020], [Rw + 0.034, 0.029]], 40, { axis: 'x', hard: false, arc, start });
      const g2 = lathe([[Rw + 0.032, 0.029], [Rw + 0.041, 0.020], [Rw + 0.044, 0], [Rw + 0.041, -0.020], [Rw + 0.032, -0.029]], 40, { axis: 'x', hard: false, arc, start });
      K.add(paint, F.mergeGeos([g, g2]), 0, Rw, z);
    }
    // Yên da lò xo
    K.add(M.leather(), loft([
      { p: [0, 0.772, -0.330], w: 0.150, h: 0.030, n: 2.4 }, { p: [0, 0.785, -0.300], w: 0.185, h: 0.055, n: 2.3 }, { p: [0, 0.784, -0.240], w: 0.150, h: 0.056, n: 2.2 },
      { p: [0, 0.782, -0.170], w: 0.075, h: 0.046, n: 2.1 }, { p: [0, 0.780, -0.090], w: 0.046, h: 0.038, n: 2 }, { p: [0, 0.774, -0.060], w: 0.022, h: 0.020, n: 2 }
    ], 24, { refine: 4 }));
    for (const s of [-1, 1]) K.add(chrome, tube(Array.from({ length: 25 }, (_, i) => [s * 0.052 + Math.cos(i * 1.05) * 0.013, 0.728 + i * 0.0014, -0.285 + Math.sin(i * 1.05) * 0.013]), 0.0028, 70, 5));
    // Giò đạp, đĩa, xích, hộp xích
    K.add(chrome, pipe(0.080, 0.062, 0.006, 40, 'x'), 0.048, 0.300, -0.060);
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; K.add(chrome, rod([0.048, 0.300, -0.060], [0.048, 0.300 + Math.cos(a) * 0.066, -0.060 + Math.sin(a) * 0.066], 0.006, 6)); }
    for (let i = 0; i < 28; i++) { const a = i / 28 * PI * 2; K.add(chrome, rbox(0.004, 0.008, 0.008, 0.0015, 1), 0.048, 0.300 + Math.cos(a) * 0.082, -0.060 + Math.sin(a) * 0.082, -a); }
    K.add(M.gun(), pipe(0.036, 0.018, 0.006, 24, 'x'), 0.048, 0.300, -0.540);
    K.add(M.gun(), rod([0.048, 0.3815, -0.060], [0.048, 0.3355, -0.540], 0.0042, 6)); K.add(M.gun(), rod([0.048, 0.2185, -0.060], [0.048, 0.2645, -0.540], 0.0042, 6));
    K.add(paint, side(smoothShape([[0.035, 0.300], [0.020, 0.385], [-0.060, 0.412], [-0.300, 0.386], [-0.545, 0.352], [-0.560, 0.338], [-0.300, 0.362], [-0.070, 0.388], [0.008, 0.362], [0.022, 0.300]]), 0.016, 0.003), 0.062, 0, 0);
    // Đèn trước, chuông, đèn hậu, chân chống
    K.add(chrome, lathe([[0, -0.045], [0.020, -0.042], [0.036, -0.020], [0.042, 0.016], [0.045, 0.020], [0.042, 0.024]], 26, { hard: false }), 0, 0.620, 0.500);
    K.add(lens, lathe([[0.041, 0], [0.024, 0.009], [0, 0.012]], 26, { hard: false }), 0, 0.620, 0.523);
    K.add(chrome, lathe([[0.024, 0], [0.024, 0.006], [0.018, 0.017], [0, 0.021]], 22, { axis: 'y', hard: false }), 0.090, 0.937, 0.402);
    K.add(tail, lathe([[0.026, 0], [0.018, 0.009], [0, 0.012]], 18, { hard: false }), 0, 0.600, -0.725, 0, PI, 0);
    K.add(chrome, cyl(0.028, 0.012, 20, 'z', 0.003), 0, 0.600, -0.718);
    join([-0.050, 0.285, -0.500], [-0.115, 0.185, -0.420], 0.0065, chrome);
    // Giỏ mây đan
    const bz = 0.575, by0 = 0.655, by1 = 0.850;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, y = mix(by0, by1, t), w = mix(0.105, 0.150, t), d = mix(0.070, 0.100, t);
      K.add(wicker, tube(Array.from({ length: 20 }, (_, k) => { const a = k / 20 * PI * 2, c = Math.cos(a), q2 = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 0.62) * w, y + (k % 2 ? 0.003 : -0.003), bz + Math.sign(q2) * Math.pow(Math.abs(q2), 0.62) * d]; }), i === 8 ? 0.0082 : 0.0050, 60, 6, true));
    }
    for (let k = 0; k < 22; k++) { const a = k / 22 * PI * 2, c = Math.cos(a), q2 = Math.sin(a), px = Math.sign(c) * Math.pow(Math.abs(c), 0.62), pz = Math.sign(q2) * Math.pow(Math.abs(q2), 0.62); K.add(wicker, rod([px * 0.105, by0, bz + pz * 0.070], [px * 0.150, by1, bz + pz * 0.100], 0.0036, 5)); }
    K.add(wicker, loft([{ p: [0, by0 - 0.004, bz], w: 0.210, h: 0.140, n: 3.2 }, { p: [0, by0 + 0.004, bz], w: 0.210, h: 0.140, n: 3.2 }], 28, { up: [0, 0, 1] }));
    group.add(K.build());

    // Giò quay, bàn đạp xoay tự do ở đầu giò
    const crank = new T.Group();
    crank.name = 'bike_crank_pivot';
    crank.position.set(0, 0.300, -0.060);
    const C = Kit('bike_crank', 6);
    for (const s of [-1, 1]) {
      C.add(chrome, rod([s * 0.056, 0, 0], [s * 0.064, -s * 0.125, 0], 0.0085, 10, 0.0070));
      C.add(chrome, rod([s * 0.060, -s * 0.125, 0], [s * 0.155, -s * 0.125, 0], 0.0045, 8));
      const pedal = new T.Group(), D = Kit('bike_pedal', 6);
      pedal.name = 'bike_pedal_pivot';
      pedal.position.set(s * 0.112, -s * 0.125, 0);
      for (const z of [-0.024, 0.024]) { D.add(black, rbox(0.085, 0.020, 0.014, 0.004), 0, 0, z); D.add(tail, rbox(0.030, 0.010, 0.003, 0.001), 0, 0, z + Math.sign(z) * 0.0075); }
      D.add(black, rbox(0.016, 0.018, 0.050, 0.004), 0, 0, 0);
      for (const x of [-0.036, 0.036]) D.add(black, rbox(0.010, 0.016, 0.050, 0.003), x, 0, 0);
      pedal.add(D.build());
      crank.add(pedal);
    }
    crank.add(C.build());
    group.add(crank);
    return group;
  }

  // ===========================================================================
  // 7. ĐỒ ĂN CĂNG TIN
  // ===========================================================================
  function leafShape(l, w) { return smoothShape([[0, 0], [w, l * 0.30], [w * 0.75, l * 0.70], [0, l], [-w * 0.75, l * 0.70], [-w, l * 0.30]]); }
  const veg = {
    leaf: () => plain('leaf', 0x3f8f2c, { roughness: 0.55, side: T.DoubleSide }),
    lettuce: () => plain('lettuce', 0x7cb83a, { roughness: 0.5, side: T.DoubleSide }),
    skin: () => plain('cucskin', 0x2f6b24, { roughness: 0.4 }),
    cuc: () => plain('cucflesh', 0xcfe3a0, { roughness: 0.35 }),
    carrot: () => plain('carrot', 0xf07a1c, { roughness: 0.42 }),
    radish: () => plain('radish', 0xf5f1e4, { roughness: 0.4 }),
    chili: () => plain('chili', 0xd4181c, { roughness: 0.25 }),
    meat: () => plain('porkroll', 0xe7b59a, { roughness: 0.45 }),
    char: () => plain('char', 0x9c4a26, { roughness: 0.4 }),
    pate: () => plain('pate', 0x86512f, { roughness: 0.6 })
  };
  function sprig(K, x, y, z, s, rnd) {
    K.add(veg.leaf(), rod([x, y, z], [x + (rnd() - 0.5) * 0.02 * s, y + 0.018 * s, z + (rnd() - 0.5) * 0.02 * s], 0.0007 * s, 5));
    const g = once('leaf.geo', () => { const q = new T.ShapeGeometry(leafShape(0.013, 0.0048), 3); return q; });
    for (let i = 0; i < 7; i++) K.add(veg.leaf(), g, x + (rnd() - 0.5) * 0.012 * s, y + rnd() * 0.012 * s, z + (rnd() - 0.5) * 0.012 * s, -0.9 + rnd() * 0.9, rnd() * PI * 2, rnd() - 0.5, { scale: [s, s, s] });
  }

  // Bánh mì kẹp chả: vỏ giòn, nhân đầy, bọc giấy buộc chun
  const breadProp = () => proto('breadProp', buildBreadProp);
  function buildBreadProp() {
    const K = Kit('banhmi', 14), rnd = mulberry(12), keep = { keepUV: true }, L = 0.118;
    const half = (h, w) => [-1, -0.93, -0.78, -0.45, 0, 0.45, 0.78, 0.93, 1].map((t, i) => {
      const k = [0.10, 0.52, 0.82, 0.97, 1, 0.97, 0.82, 0.52, 0.10][i];
      return { p: [0, 0, t * L], w: w * k, h: h * Math.pow(k, 0.8), n: 2.15 };
    });
    K.add(M.crust(), loft(half(0.040, 0.076), 30, { refine: 4, uv: [1, 4] }), 0.002, 0.0205, 0, 0, 0, PI, keep);
    K.add(M.crust(), loft(half(0.044, 0.072), 30, { refine: 4, uv: [1, 4] }), -0.010, 0.0600, 0, 0, 0, 0.40, keep);
    K.add(M.crumb(), loft(half(0.012, 0.071), 24, { refine: 3 }), 0.003, 0.0375, 0);
    K.add(M.crumb(), loft(half(0.012, 0.067), 24, { refine: 3 }), -0.003, 0.0480, 0, 0, 0, 0.40);
    // Đường rạch nướng
    for (let i = -2; i <= 2; i++) K.add(M.crumb(), loft([{ p: [-0.022, 0, -0.012], w: 0.002, h: 0.002 }, { p: [0, 0.0065, 0], w: 0.011, h: 0.007 }, { p: [0.022, 0, 0.012], w: 0.002, h: 0.002 }], 10, { refine: 4 }), -0.018, 0.0775 - Math.abs(i) * 0.0016, i * 0.037, 0, 0, 0.35);
    K.add(veg.pate(), loft(half(0.006, 0.064), 18, { refine: 2 }), 0.006, 0.0432, 0);
    for (let i = 0; i < 7; i++) { const z = -0.088 + i * 0.0290; K.add(veg.meat(), cyl(0.0235, 0.0042, 24, 'y', 0.001), 0.0180, 0.0478 + (i % 2) * 0.0022, z, 0, 0, 0.16); K.add(veg.char(), torus(0.0232, 0.0014, 24, 6), 0.0180, 0.0478 + (i % 2) * 0.0022, z, PI / 2, 0, 0.16); }
    for (let i = 0; i < 5; i++) { const z = -0.012 + i * 0.024; K.add(veg.cuc(), cyl(0.0140, 0.0028, 20, 'y'), 0.0300, 0.0535, z, 0.25, 0, 0.32); K.add(veg.skin(), torus(0.0138, 0.0016, 20, 6), 0.0300, 0.0535, z, PI / 2 + 0.25, 0, 0.32); }
    for (let i = 0; i < 34; i++) K.add(i % 3 ? veg.carrot() : veg.radish(), rbox(0.0026, 0.0026, 0.030, 0.0009, 1), 0.027 + rnd() * 0.014, 0.0530 + rnd() * 0.0070, -0.006 + rnd() * 0.096, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 1.5, 0);
    for (let i = 0; i < 6; i++) {
      const z = 0.000 + i * 0.019;
      K.add(veg.lettuce(), loft([{ p: [0.010, 0.0460, z - 0.013], w: 0.004, h: 0.0012 }, { p: [0.030, 0.0450 + (i % 2) * 0.004, z - 0.006], w: 0.028, h: 0.0016 }, { p: [0.036, 0.0490 - (i % 2) * 0.004, z + 0.004], w: 0.026, h: 0.0016 }, { p: [0.022, 0.0465, z + 0.014], w: 0.006, h: 0.0012 }], 10, { refine: 3 }));
    }
    for (let i = 0; i < 6; i++) sprig(K, 0.034 + rnd() * 0.008, 0.050, 0.004 + i * 0.0165, 0.95, rnd);
    for (let i = 0; i < 6; i++) K.add(veg.chili(), torus(0.0036, 0.0013, 12, 6), 0.036 + rnd() * 0.004, 0.0595, 0.000 + i * 0.0165, 1.2 + rnd(), rnd() * 3, 0);
    // Giấy gói in chữ + dây chun
    const printed = once('m.wrap', () => {
      const c = F.canvas(1024, 384), g = c.getContext('2d'); g.fillStyle = '#f6efde'; g.fillRect(0, 0, 1024, 384);
      g.fillStyle = '#c4272d'; for (const y of [0, 14, 356, 370]) g.fillRect(0, y, 1024, 7);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 4; i++) {
        g.save(); g.translate(128 + i * 256, 192); g.rotate(PI / 2);
        g.fillStyle = '#c4272d'; g.font = '900 60px "Times New Roman", serif'; g.fillText('BÁNH MÌ', 0, -22);
        g.font = 'italic 700 27px "Times New Roman", serif'; g.fillStyle = '#2c5a3c'; g.fillText('Căng tin Nguyễn Trãi', 0, 34);
        g.fillStyle = '#c4272d'; g.fillRect(-150, 62, 300, 3); g.restore();
      }
      const m = surface('wrap', maps.grain(), { metalness: 0, side: T.DoubleSide, normal: 0.45 }); m.map = F.texture(c); return m;
    });
    K.add(printed, loft([
      { p: [-0.003, 0.0385, -0.124], w: 0.060, h: 0.060, n: 2.4 }, { p: [-0.002, 0.0400, -0.112], w: 0.078, h: 0.078, n: 2.3 }, { p: [0, 0.0405, -0.075], w: 0.092, h: 0.090, n: 2.3 },
      { p: [0.001, 0.0405, -0.035], w: 0.097, h: 0.093, n: 2.25 }, { p: [0.002, 0.0405, -0.018], w: 0.101, h: 0.097, n: 2.25 }
    ], 36, { refine: 4, caps: false, uv: [1, 8.5] }), 0, 0.003, 0, 0, 0, 0, keep);
    K.add(plain('band', 0xd23a2e, { roughness: 0.5 }), torus(0.0470, 0.0016, 48, 6), 0, 0.0435, -0.060, 0, 0, 0, { scale: [1.02, 1, 1] });
    return K.build();
  }

  // Cơm gà: bát men lam, hạt cơm thật, gà da giòn xếp quạt, đũa sơn mài
  const riceProp = () => proto('riceProp', buildRiceProp);
  function buildRiceProp() {
    const group = new T.Group(), K = Kit('comga', 12), rnd = mulberry(77), keep = { keepUV: true };
    const glaze = once('m.glaze', () => {
      const c = F.canvas(1024, 256), g = c.getContext('2d'); g.fillStyle = '#f6f7f4'; g.fillRect(0, 0, 1024, 256);
      g.strokeStyle = g.fillStyle = '#1e4a9c'; g.lineWidth = 7; g.strokeRect(-10, 22, 1044, 2); g.lineWidth = 3; g.strokeRect(-10, 40, 1044, 1); g.strokeRect(-10, 214, 1044, 1); g.lineWidth = 8; g.strokeRect(-10, 232, 1044, 1);
      for (let i = 0; i < 8; i++) {
        const x = 64 + i * 128; g.lineWidth = 3.4;
        for (let p = 0; p < 8; p++) { g.save(); g.translate(x, 127); g.rotate(p * PI / 4); g.beginPath(); g.ellipse(0, -21, 8, 18, 0, 0, PI * 2); p % 2 ? g.stroke() : g.fill(); g.restore(); }
        g.beginPath(); g.arc(x, 127, 7, 0, PI * 2); g.fillStyle = '#f6f7f4'; g.fill(); g.stroke(); g.fillStyle = '#1e4a9c';
        g.beginPath(); g.moveTo(x + 40, 127); g.bezierCurveTo(x + 52, 80, x + 76, 80, x + 64, 127); g.bezierCurveTo(x + 52, 174, x + 76, 174, x + 88, 127); g.stroke();
      }
      const m = surface('glaze', null, { physical: true, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 }); m.map = F.texture(c); return m;
    });
    const por = M.porcelain();
    K.add(por, lathe([[0.026, 0], [0.032, 0], [0.033, 0.002], [0.032, 0.009], [0.030, 0.010]], 44, { axis: 'y' }));
    K.add(glaze, lathe([[0.030, 0.010], [0.046, 0.0155], [0.060, 0.027], [0.0700, 0.043], [0.0755, 0.060], [0.0765, 0.066]], 56, { axis: 'y', hard: false }), 0, 0, 0, 0, 0, 0, keep);
    K.add(once('m.rim', () => surface('rim', null, { color: 0x1e4a9c, roughness: 0.18, metalness: 0.1 })), torus(0.0755, 0.0014, 64, 8), 0, 0.0662, 0, PI / 2, 0, 0);
    K.add(por, lathe([[0.0745, 0.0662], [0.0715, 0.052], [0.060, 0.032], [0.040, 0.020], [0, 0.017]], 44, { axis: 'y', hard: false }));
    const riceMat = once('m.rice', () => surface('rice', null, { physical: true, color: 0xfff1cc, roughness: 0.42, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4 }));
    K.add(riceMat, lathe([[0.0690, 0.053], [0.055, 0.064], [0.034, 0.0725], [0, 0.076]], 36, { axis: 'y', hard: false }));
    // Gà xé lát, da vàng giòn
    const skin = once('m.skin', () => surface('skin', maps.crust(), { physical: true, metalness: 0, color: 0xffc27a, normal: 1.4, clearcoat: 0.75, clearcoatRoughness: 0.18 }));
    const flesh = once('m.flesh', () => surface('flesh', maps.grain(), { color: 0xf4e2c4, metalness: 0 }));
    for (let i = 0; i < 7; i++) {
      const a = -0.55 + i * 0.17, x = -0.036 + i * 0.0100, z = 0.010 - Math.sin(i * 0.5) * 0.006;
      K.add(flesh, loft([{ p: [0, 0, -0.026], w: 0.0062, h: 0.010, n: 3 }, { p: [0, 0.004, 0], w: 0.0078, h: 0.017, n: 3 }, { p: [0, 0, 0.028], w: 0.0060, h: 0.009, n: 3 }], 14, { refine: 3 }), x, 0.0800, z, 0, a * 0.5, -0.45);
      K.add(skin, loft([{ p: [0, 0.0045, -0.0275], w: 0.0070, h: 0.0040, n: 2.4 }, { p: [0, 0.0128, 0], w: 0.0088, h: 0.0052, n: 2.4 }, { p: [0, 0.0045, 0.0295], w: 0.0068, h: 0.0040, n: 2.4 }], 12, { refine: 3, uv: [0.3, 8] }), x, 0.0800, z, 0, a * 0.5, -0.45, keep);
    }
    for (let i = 0; i < 5; i++) { const x = 0.036 + (i % 2) * 0.005, z = -0.030 + i * 0.0105; K.add(veg.cuc(), cyl(0.0132, 0.0026, 22, 'y'), x, 0.0745 + i * 0.0014, z, 0.35, 0, -0.38); K.add(veg.skin(), torus(0.0130, 0.0015, 22, 6), x, 0.0745 + i * 0.0014, z, PI / 2 + 0.35, 0, -0.38); }
    const tomato = plain('tomato', 0xdd2f1f, { roughness: 0.2, side: T.DoubleSide });
    for (const [x, z, r] of [[0.018, -0.040, 0.3], [0.002, -0.047, -0.4]]) K.add(tomato, lathe([[0, -0.013], [0.010, -0.009], [0.014, 0], [0.010, 0.009], [0, 0.013]], 20, { axis: 'y', hard: false, arc: PI }), x, 0.0755, z, 0.3, r, 0.5);
    for (let i = 0; i < 6; i++) sprig(K, -0.010 + (rnd() - 0.5) * 0.030, 0.0885, 0.004 + (rnd() - 0.5) * 0.030, 1.1, rnd);
    for (let i = 0; i < 16; i++) K.add(veg.char(), torus(0.0024 + rnd() * 0.0014, 0.0007, 10, 5, PI * 1.5), -0.010 + (rnd() - 0.5) * 0.070, 0.0815 + rnd() * 0.008, 0.002 + (rnd() - 0.5) * 0.050, rnd() * 3, rnd() * 3, 0);
    for (let i = 0; i < 4; i++) K.add(veg.chili(), torus(0.0034, 0.0012, 12, 6), 0.020 + rnd() * 0.012, 0.0800, 0.018 + rnd() * 0.018, PI / 2 + (rnd() - 0.5), 0, 0);
    // Đũa sơn mài đầu khảm
    const lacquer = plain('lacquer', 0x3a0f0c, { roughness: 0.16 }), gold = once('m.capgold', () => surface('capgold', null, { color: 0xe0ae3f, metalness: 1, roughness: 0.2 }));
    for (const [z0, z1] of [[0.036, 0.050], [0.046, 0.066]]) {
      K.add(lacquer, rod([-0.098, 0.0765, z0], [0.112, 0.0800, z1], 0.0019, 10, 0.0032));
      K.add(gold, rod([0.112, 0.0800, z1], [0.122, 0.0802, z1 + (z1 - z0) * 0.048], 0.0034, 10, 0.0036));
    }
    group.add(K.build());
    const grain = once('grain.geo', () => { const g = new T.SphereGeometry(1, 6, 5); g.scale(0.00125, 0.00125, 0.0036); return g; });
    const N = 420, im = new T.InstancedMesh(grain, riceMat, N), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = F.V(1, 1, 1);
    for (let i = 0; i < N; i++) {
      const r = Math.sqrt(rnd()) * 0.0665, a = rnd() * PI * 2, y = 0.0762 - Math.pow(r / 0.069, 2) * 0.0222;
      m4.compose(F.V(Math.cos(a) * r, y + rnd() * 0.0014, Math.sin(a) * r), q.setFromEuler(e.set((rnd() - 0.5) * 1.1, rnd() * PI * 2, rnd() * 2)), one); im.setMatrixAt(i, m4);
    }
    im.receiveShadow = true; im.castShadow = false; group.add(im);
    return group;
  }

  // Trà đào cam sả: ly trong, đá viên, đào lát, sả cây, ống hút, đai giấy logo
  const teaProp = () => proto('teaProp', buildTeaProp);
  function buildTeaProp() {
    const group = new T.Group(), K = Kit('tradao', 12), rnd = mulberry(5), keep = { keepUV: true };
    const profile = t => mix(0.0290, 0.0405, t), H = 0.118;
    const glass = once('m.cup', () => surface('cup', null, { physical: true, color: 0xcfe0e6, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.13, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, depthWrite: false }));
    const tea = once('m.tea', () => surface('tea', null, { physical: true, color: 0xb8420a, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.80, emissive: 0xb03a00, emissiveIntensity: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.05 }));
    const ice = once('m.ice', () => surface('ice', null, { physical: true, color: 0xf4fbff, roughness: 0.10, metalness: 0, transparent: true, opacity: 0.50, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 }));
    const peach = once('m.peach', () => surface('peach', maps.grain(), { color: 0xffa838, metalness: 0, emissive: 0x7a3000, emissiveIntensity: 0.18 })), peachSkin = plain('peachskin', 0xd84a2a, { roughness: 0.5 });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * PI * 2 + 0.3, y = 0.086 + (i % 3) * 0.0085, r = 0.018 + (i % 2) * 0.006;
      const arc = [{ p: [-0.013, 0.000, 0], w: 0.002, h: 0.003 }, { p: [-0.008, 0.006, 0], w: 0.007, h: 0.007 }, { p: [0, 0.0085, 0], w: 0.0085, h: 0.0085 }, { p: [0.008, 0.006, 0], w: 0.007, h: 0.007 }, { p: [0.013, 0, 0], w: 0.002, h: 0.003 }];
      K.add(peach, loft(arc, 12, { refine: 3 }), Math.cos(a) * r, y, Math.sin(a) * r, 0.5 * Math.sin(i), a, 0.6);
      K.add(peachSkin, tube([[-0.0125, 0.0014, 0], [-0.008, 0.0088, 0], [0, 0.0122, 0], [0.008, 0.0088, 0], [0.0125, 0.0014, 0]], 0.0018, 16, 6), Math.cos(a) * r, y, Math.sin(a) * r, 0.5 * Math.sin(i), a, 0.6);
    }
    const straw = once('m.straw', () => { const c = F.canvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#fbfbf6'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d8232e'; for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(64, i * 32 + 32); g.lineTo(64, i * 32 + 48); g.lineTo(0, i * 32 + 16); g.fill(); } const m = surface('straw', null, { roughness: 0.35, metalness: 0 }); m.map = F.texture(c); m.map.repeat.set(1, 7); return m; });
    K.add(straw, rod([0.004, 0.020, 0.006], [0.024, 0.182, -0.012], 0.0036, 16), 0, 0, 0, 0, 0, 0, keep);
    for (const [x, z, t] of [[-0.018, 0.010, 0.16], [-0.012, 0.016, 0.148]]) { K.add(plain('lemongrass', 0xd9dfa2, { roughness: 0.5 }), rod([x * 0.4, 0.03, z * 0.4], [x, t, z], 0.0036, 10, 0.0024)); K.add(veg.lettuce(), rod([x, t, z], [x * 1.25, t + 0.022, z * 1.25], 0.0024, 8, 0.0008)); }
    for (let i = 0; i < 4; i++) sprig(K, -0.004 + rnd() * 0.012, 0.113, -0.014 + rnd() * 0.012, 1.5, rnd);
    const sleeve = once('m.sleeve', () => {
      const c = F.canvas(1024, 256), g = c.getContext('2d'); g.fillStyle = '#b98a57'; g.fillRect(0, 0, 1024, 256);
      const n = fbm(88, 40, 2), id = g.getImageData(0, 0, 1024, 256); for (let i = 0; i < id.data.length; i += 4) { const k = 0.90 + n(((i / 4) % 1024) / 1024 * 4, ((i / 4096) | 0) / 256) * 0.2; id.data[i] *= k; id.data[i + 1] *= k; id.data[i + 2] *= k; } g.putImageData(id, 0, 0);
      g.fillStyle = '#17443a'; g.fillRect(0, 0, 1024, 12); g.fillRect(0, 244, 1024, 12); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const x of [256, 768]) { g.beginPath(); g.arc(x - 118, 128, 52, 0, PI * 2); g.fill(); g.fillStyle = '#f5e7c8'; g.font = '900 52px "Times New Roman", serif'; g.fillText('NT', x - 118, 132); g.fillStyle = '#17443a'; g.font = '900 58px "Times New Roman", serif'; g.fillText('TRÀ ĐÀO', x + 68, 108); g.font = '700 30px "Times New Roman", serif'; g.fillText('CAM SẢ · 60 NĂM', x + 68, 160); }
      const m = surface('sleeve', maps.grain(), { metalness: 0 }); m.map = F.texture(c); return m;
    });
    const wrapPts = [0.24, 0.62].map(t => [profile(t) + 0.0012, t * H]);
    K.add(sleeve, lathe(wrapPts, 48, { axis: 'y', hard: false }), 0, 0, 0, 0, 0, 0, keep);
    group.add(K.build());

    const I = Kit('ice', 10);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.006 + (i % 3) * 0.0075; I.add(ice, rbox(0.0170, 0.0165, 0.0170, 0.0035, 2), Math.cos(a) * r, 0.080 + i * 0.0036, Math.sin(a) * r, i * 1.1, i * 0.7, i * 0.4); }
    const iceG = I.build(); iceG.children.forEach(m => { m.renderOrder = 1; }); group.add(iceG);
    const liquid = new T.Mesh(lathe([[0, 0.006], [profile(0.05) - 0.002, 0.006], [profile(0.80) - 0.0022, H * 0.80], [0, H * 0.80]], 40, { axis: 'y' }), tea); liquid.renderOrder = 2; group.add(liquid);
    const cup = new T.Mesh(lathe([[0, 0.001], [0.0270, 0], [0.0290, 0.002], [0.0405, H], [0.0420, H + 0.0012], [0.0415, H + 0.0030], [0.0395, H + 0.0020], [0.0278, 0.0045], [0, 0.0045]], 48, { axis: 'y' }), glass); cup.renderOrder = 3; group.add(cup);
    // Giọt nước đọng ngoài thành ly
    const drops = new T.InstancedMesh(once('drop.geo', () => new T.SphereGeometry(0.0011, 6, 5)), glass, 110), m4 = new T.Matrix4();
    for (let i = 0; i < 110; i++) { const t = rnd() < 0.55 ? 0.64 + rnd() * 0.30 : 0.03 + rnd() * 0.20, a = rnd() * PI * 2, s = 0.5 + rnd(); m4.makeScale(s, s * 1.3, s); m4.setPosition(Math.cos(a) * (profile(t) + 0.0002), t * H, Math.sin(a) * (profile(t) + 0.0002)); drops.setMatrixAt(i, m4); }
    drops.renderOrder = 4; group.add(drops);
    return group;
  }

  // ===========================================================================
  // 8. VẬT PHẨM SĂN TÌM: sổ đầu bài & bó giấy nhóm lửa
  // ===========================================================================
  const logbook = () => proto('logbook', buildLogbook);
  function buildLogbook() {
    const K = Kit('sodaubai', 6), W = 0.21, H = 0.29, D = 0.034;
    const cloth = once('m.cloth', () => surface('cloth', maps.leather(), { color: 0x8c1d22, metalness: 0, normal: 0.35 })), gold = once('m.capgold', () => surface('capgold', null, { color: 0xe0ae3f, metalness: 1, roughness: 0.2 }));
    K.add(cloth, rbox(W, H, 0.0042, 0.0016), 0, H / 2, D / 2); K.add(cloth, rbox(W, H, 0.0042, 0.0016), 0, H / 2, -D / 2);
    K.add(cloth, loft([{ p: [-W / 2, 0.0005, 0], w: D + 0.004, h: 0.014, n: 2.4 }, { p: [-W / 2, H - 0.0005, 0], w: D + 0.004, h: 0.014, n: 2.4 }], 20, { up: [1, 0, 0] }));
    const pages = once('m.pages', () => { const c = F.canvas(64, 256), g = c.getContext('2d'); for (let x = 0; x < 64; x++) { const k = 212 + ((x * 37) % 9) * 4; g.fillStyle = `rgb(${k},${k - 8},${k - 30})`; g.fillRect(x, 0, 1, 256); } const m = surface('pages', null, { roughness: 0.9, metalness: 0 }); m.map = F.texture(c); return m; });
    K.add(pages, rbox(W - 0.010, H - 0.012, D - 0.003, 0.002), -0.001, H / 2, 0);
    for (const s of [-1, 1]) for (const [x, y] of [[W / 2 - 0.012, 0.012], [W / 2 - 0.012, H - 0.012]]) K.add(gold, prism([[-0.012, -0.012], [0.012, -0.012], [0.012, 0.012], [0.004, 0.012], [-0.012, -0.004]].map(p => [p[0], y > H / 2 ? p[1] : -p[1]]), 0.0060, 0.0010), x, y, s * D / 2);
    K.add(once('m.ribbon', () => surface('ribbon', null, { color: 0xe8b52a, roughness: 0.5, metalness: 0, side: T.DoubleSide })), tube([[0.02, H - 0.004, 0], [0.022, 0.02, 0.002], [0.026, -0.018, 0.012]], 0.0022, 20, 5), 0, 0, 0, 0, 0, 0, { scale: [2.4, 1, 0.5] });
    const g = K.build(); g.name = 'logbook';
    const label = once('m.booklabel', () => {
      const c = F.canvas(512, 704), x = c.getContext('2d'); x.strokeStyle = '#efc65a'; x.fillStyle = '#efc65a'; x.textAlign = 'center';
      x.lineWidth = 7; x.strokeRect(34, 34, 444, 636); x.lineWidth = 2.5; x.strokeRect(48, 48, 416, 608);
      x.font = '700 24px "Times New Roman", serif'; x.fillText('TRƯỜNG THPT NGUYỄN TRÃI', 256, 108); x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 18 : 45, a = -PI / 2 + i * PI / 5; x[i ? 'lineTo' : 'moveTo'](256 + Math.cos(a) * r, 196 + Math.sin(a) * r); } x.fill();
      x.font = '900 82px "Times New Roman", serif'; x.fillText('SỔ', 256, 336); x.fillText('ĐẦU BÀI', 256, 430);
      x.fillStyle = '#f7efd8'; x.fillRect(116, 486, 280, 112); x.fillStyle = '#23344f'; x.font = '700 30px "Times New Roman", serif'; x.fillText('LỚP 12A2', 256, 532); x.font = '400 23px "Times New Roman", serif'; x.fillText('Năm học ' + schoolYear(undefined, ' – '), 256, 574);
      return new T.MeshStandardMaterial({ map: F.texture(c, { repeat: false }), transparent: true, roughness: 0.42, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, name: 'booklabel' });
    });
    const cover = new T.Mesh(once('cover.geo', () => new T.PlaneGeometry(0.196, 0.270)), label); cover.position.set(0.002, H / 2, D / 2 + 0.0024); g.add(cover);
    return g;
  }
  const kindling = () => proto('kindling', buildKindling);
  function buildKindling() {
    const K = Kit('giaynhomlua', 5), rnd = mulberry(31), keep = { keepUV: true };
    const news = once('m.news', () => {
      const c = F.canvas(512, 512), g = c.getContext('2d'); g.fillStyle = '#e9e0c8'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#3f3a31'; g.font = '900 52px "Times New Roman", serif'; g.fillText('BÁO TƯỜNG', 20, 52); g.fillText('KHỐI 12', 290, 312);
      g.font = '9px "Times New Roman", serif'; const words = 'thi đua dạy tốt học tốt chào mừng ngày nhà giáo việt nam lớp em trường xưa mái ngói sân nắng phượng hồng tiếng trống tan trường bạn bè thầy cô'.split(' ');
      for (let col = 0; col < 4; col++) for (let y = 76; y < 508; y += 10) { if (col > 1 && y > 262 && y < 326) continue; let line = ''; while (g.measureText(line).width < 96) line += words[Math.floor(rnd() * words.length)] + ' '; g.fillText(line, 18 + col * 124, y, 108); }
      g.fillStyle = '#8f8570'; g.fillRect(140, 180, 110, 84); g.fillStyle = '#5f5747'; g.fillRect(150, 214, 90, 40);
      const m = surface('news', maps.grain(), { metalness: 0, side: T.DoubleSide, normal: 0.6 }); m.map = F.texture(c); return m;
    });
    for (let i = 0; i < 9; i++) {
      const a = i / 8 * PI * 2, r = i === 8 ? 0 : 0.036, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.20 + rnd() * 0.07, w = 0.030 + rnd() * 0.012, lean = 0.10;
      K.add(news, loft([{ p: [x * 1.25, 0.002, z * 1.25], w: w * 1.15, h: w * 0.95, n: 2 }, { p: [x * 0.9, h * 0.45, z * 0.9], w, h: w * 0.85, n: 2.6 }, { p: [x * 1.2 + (rnd() - 0.5) * lean * 0.2, h, z * 1.2 + (rnd() - 0.5) * lean * 0.2], w: w * 1.3, h: w * 1.1, n: 1.7 }], 13, { up: [0, 0, 1], refine: 3, uv: [0.55, 4.6] }), 0, 0, 0, 0, 0, 0, keep);
    }
    // Củi khô kẹp giữa các cuộn báo
    for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2 + 0.4, r = 0.047; K.add(M.bark(), rod([Math.cos(a) * r, 0.006, Math.sin(a) * r], [Math.cos(a) * r * 1.25 + (rnd() - 0.5) * 0.03, 0.24 + rnd() * 0.07, Math.sin(a) * r * 1.25 + (rnd() - 0.5) * 0.03], 0.0060, 7, 0.0038)); }
    const twine = once('m.twine', () => surface('twine', maps.grain(), { color: 0xa9793f, metalness: 0 }));
    for (const y of [0.092, 0.0975, 0.103]) K.add(twine, torus(0.0535, 0.0032, 40, 6), 0, y, 0, PI / 2, 0, 0);
    K.add(twine, tube([[0.05, 0.098, 0.018], [0.072, 0.112, 0.026], [0.070, 0.088, 0.034], [0.054, 0.096, 0.020], [0.076, 0.074, 0.014], [0.082, 0.050, 0.016]], 0.0028, 40, 6));
    const g = K.build(); g.name = 'kindling';
    return g;
  }

  return { forge: F, M, rifle, flame, lighter, tank, brake, bicycle, breadProp, riceProp, teaProp, logbook, kindling };
}
