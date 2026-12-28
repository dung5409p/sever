// =============================================================================
// CAMPUS COUNTRY - xóm làng, ruộng lúa quanh trường, dựng theo ảnh flycam
//   Bắc : bãi cỏ có các khuôn mộ, đường nhỏ, đầm sen, xóm xa; tây bắc là lùm cây rậm sau tường sân sau
//   Mỗi khu vẽ theo tọa độ riêng rồi đặt vào cảnh bằng độ dời (ox, oz) của khu
//   Đông: xóm nhà ống san sát, ao làng   Tây: bể bơi, nhà thi đấu mái vòm   Nam: các dãy nhà sau phố
//   Trong ~130 m là nhà dựng từng căn; ngoài đó là nhà khối + cây dạng ảnh đứng quay về mắt,
//   tất cả chìm dần vào màu trời ở chân trời.
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { skyLightGLSL } from '/real-sky.js';
import { mulberry } from '/item-forge-core.js';
import { createVillageKit } from '/village-houses.js';

const { PI, sin, cos, abs, hypot, min, max, floor, round, atan2 } = Math;

export async function createCountry(T, { scene, kit, parts, flora, signage, clear, textures, surface, sky, realWater, windTime, sunDir, sunColor, night, bark, waterBase, mobile = false, rest = async () => {} }) {
  const { V, S, forge } = kit, { STEEL, INOX, GLASS, SHADE } = parts;
  const vk = createVillageKit(T, { kit, parts, clear, mobile }), { rgb, shade, pick } = vk;
  const G = new T.Group(); G.name = 'country'; scene.add(G);
  const lamps = [], WHITE = [1, 1, 1];

  // ---------------------------------------------------------------------------
  // SƯƠNG XA: vật ngoài ~95 m ngả dần sang đúng màu trời ở hướng đó
  // ---------------------------------------------------------------------------
  const hazeU = { uHazeReal: { value: 1 }, uHazeFlat: { value: scene.fog.color } };
  const haze = material => chainOnBeforeCompile(material, 'country-haze-v1', shader => {
    Object.assign(shader.uniforms, sky, hazeU);
    shader.fragmentShader = `${skyLightGLSL}uniform float uHazeReal;\nuniform vec3 uHazeFlat;\n` + shader.fragmentShader.replace('#include <opaque_fragment>', `if (!isOrthographic) {
  float hzD = max(0.0, length(vViewPosition) - 95.0) / 152.0;
  if (hzD > 0.0) outgoingLight = mix(outgoingLight, mix(uHazeFlat, hazeSky(normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz)), uHazeReal), 1.0 - exp(-hzD * hzD));
}
#include <opaque_fragment>`);
  });

  // ---------------------------------------------------------------------------
  // VẬT LIỆU
  // ---------------------------------------------------------------------------
  const paint = haze(kit.paintMaterial());
  // Tường nhà dân: kênh alpha của màu đỉnh là độ ố, vệt mốc chảy dọc theo nước mưa
  const wallMat = clear.sinkable(surface('village_wall', 'plaster', { u: .40 }, { tex: 'plaster_cream', normalScale: .5, albedo: false }, { vertexColors: true }));
  chainOnBeforeCompile(wallMat, 'village-wear-v1', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  // Mặt nằm (sân, ngõ) loang thành đám; mặt đứng chảy thành vệt
  bool vwFlat = abs(normalize(cross(dFdx(vCampusWorld), dFdy(vCampusWorld))).y) > 0.7;
  float vwX = vCampusWorld.x + vCampusWorld.z, vwKeep = 1.0 - smoothstep(0.03, 0.12, fwidth(vwX));
  float vwBlot = campusNoise(vCampusWorld.xz * 0.55 + vCampusWorld.y * 0.8);
  float vwRun = vwFlat ? campusNoise(vCampusWorld.xz * 1.9 + 7.1) * 0.6 + campusNoise(vCampusWorld.zx * 5.3) * 0.4
    : campusNoise(vec2(vwX * 2.9, vCampusWorld.y * 0.20)) * 0.62 + mix(0.5, campusNoise(vec2(vwX * 9.1, vCampusWorld.y * 0.45 + 3.7)), vwKeep) * 0.38;
  float vwK = smoothstep(0.74 - 0.44 * vColor.a, 1.12 - 0.44 * vColor.a, vwRun * 0.72 + vwBlot * 0.40) * min(1.0, vColor.a * 1.3);
  diffuseColor.rgb *= mix(vec3(1.0), vwFlat ? vec3(0.62, 0.60, 0.54) : vec3(0.56, 0.56, 0.50), vwK);
}`);
  });
  haze(wallMat);
  const roofWear = m => haze(chainOnBeforeCompile(m, 'village-roof-v1', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  float rwK = campusNoise(vCampusWorld.xz * 0.62 + vCampusWorld.y * 0.31) * 0.6 + campusNoise(vCampusWorld.xz * 2.3 + 4.1) * 0.4;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.56, 0.60, 0.50), smoothstep(0.42, 0.80, rwK) * vColor.a);
}`);
  }));
  const tileMat = roofWear(clear.sinkable(surface('village_tile', 'roof', null, { tex: 'roof_tile', normalScale: 1.0 }, { vertexColors: true })));
  const tonMat = roofWear(clear.sinkable(surface('village_ton', 'roof', null, { tex: 'corrugated', normalScale: .9, metalness: .12 }, { vertexColors: true })));
  const turfMat = haze(surface('country_turf', 'green', { u: .30 }, { tex: 'grass', normalScale: .8 }, { vertexColors: true }));
  // Ruộng nhìn từ trên: ảnh khóm lúa 3,2 m, màu đỉnh đổi theo đợt lúa
  const paddyMat = haze(new T.MeshStandardMaterial({
    map: textures.get('paddy_albedo.webp', { placeholder: 0x3d5122 }), normalMap: mobile ? null : textures.get('paddy_normal.webp', { color: false, placeholder: 0x8080ff }),
    normalScale: new T.Vector2(.8, .8), vertexColors: true, roughness: .86
  }));
  paddyMat.name = 'country_paddy';

  const cropMap = textures.get('crops.webp', { alpha: 0, placeholder: 0x4a6b2c });
  cropMap.wrapT = T.ClampToEdgeWrapping;
  const cropMat = new T.MeshStandardMaterial({ map: cropMap, vertexColors: true, alphaTest: .40, alphaToCoverage: true, side: T.DoubleSide, roughness: .66 });
  cropMat.name = 'country_crop';
  const straight = T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0');
  // Mip nhỏ làm alpha bị trung bình hóa khiến lá ở xa trụi dần: bù lại theo cấp mip
  const keepAlpha = `#include <map_fragment>
#ifdef USE_MAP
{
  vec2 kaT = vMapUv * vec2(textureSize(map, 0));
  float kaL = 0.5 * log2(max(dot(dFdx(kaT), dFdx(kaT)), dot(dFdy(kaT), dFdy(kaT))) + 1e-6);
  diffuseColor.a *= 1.0 + max(0.0, kaL) * 0.30;
}
#endif`;
  chainOnBeforeCompile(cropMat, 'country-crop-v1', shader => {
    Object.assign(shader.uniforms, { uWind: windTime, uSunDir: sunDir, uSunCol: sunColor, uLeafNight: night });
    shader.vertexShader = `uniform float uWind;\nattribute vec2 aSway;\nvarying vec3 vCropW;\nvarying float vCropRoll;\n` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{
  // Sóng lúa: từng đợt gió lăn qua cánh đồng
  vec3 cw = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float roll = sin(uWind * 1.35 - cw.x * 0.21 - cw.z * 0.12) * (0.5 + 0.5 * sin(uWind * 0.41 + cw.x * 0.045 + cw.z * 0.06));
  transformed.xz += vec2(0.105, 0.055) * (roll + 0.26 * sin(uWind * 4.1 + aSway.y * 6.2832 + cw.x * 1.7)) * aSway.x;
  vCropW = cw; vCropRoll = roll * aSway.x;
}`);
    shader.fragmentShader = `uniform vec3 uSunDir, uSunCol;\nuniform float uLeafNight;\nvarying vec3 vCropW;\nvarying float vCropRoll;\n` + shader.fragmentShader
      .replace('#include <normal_fragment_begin>', straight).replace('#include <map_fragment>', keepAlpha)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{
  float day = (1.0 - uLeafNight) * smoothstep(-0.02, 0.20, uSunDir.y);
  float back = pow(clamp(dot(normalize(vCropW - cameraPosition), uSunDir), 0.0, 1.0), 3.0) * 0.8 + 0.10;
  reflectedLight.directDiffuse *= 0.86 + 0.16 * vCropRoll;
  reflectedLight.directSpecular *= 0.12; reflectedLight.indirectSpecular *= 0.18;
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.08, 1.20, 0.42) * uSunCol * back * day * 0.34;
  // Dưới trăng mắt gần như không còn thấy màu: bớt xanh, ngả lam
  vec3 dim = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.30, 0.60, 0.10))), 0.55);
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, vec3(0.30, 0.60, 0.10))) * vec3(0.72, 1.0, 1.12), uLeafNight * 0.55);
  totalEmissiveRadiance += dim * vec3(0.045, 0.075, 0.115) * uLeafNight;
}`);
  });
  haze(cropMat);
  haze(flora.leafMat); haze(bark);

  // ---------------------------------------------------------------------------
  // CROPS: hàng lúa, tàu chuối, lá sen, bèo, lau; ô ảnh trong crops.webp
  // ---------------------------------------------------------------------------
  function Crops(name) {
    const pos = [], nor = [], uv = [], col = [], sway = [], idx = [], d = V(0, 0, 0), fc = V(0, 0, 0);
    const vert = (x, y, z, nx, ny, nz, u, v, c, s, ph) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, 1 - v / 1024); col.push(c[0], c[1], c[2]); sway.push(s, ph); return pos.length / 3 - 1; };
    const quad = (a, b, c, e) => idx.push(a, b, c, a, c, e);
    return {
      // Một hàng lúa; ripe = 1 lấy dải lúa chín, wob: độ ngoằn ngoèo để không thành ô caro
      row(x0, z0, x1, z1, y, h, { ripe = 0, tint = WHITE, u0 = 0, sway: sw = 1, seg = 1.7, wob = .3 } = {}) {
        const L = hypot(x1 - x0, z1 - z0), n = max(1, round(L / seg)), lo = ripe * 256 + 254, hi = ripe * 256 + 5, nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
        let p = null;
        for (let i = 0; i <= n; i++) {
          const t = i / n, X = x0 + (x1 - x0) * t, Z = z0 + (z1 - z0) * t, u = u0 + t * L / 2.4, j = i === 0 || i === n ? 0 : wob * (sin(X * 1.9 + Z * 2.7 + u0 * 9) + sin(X * .83 - Z * 1.37 + u0 * 5)) * .5, x = X + nx * j, z = Z + nz * j, k = h * (1 + .13 * sin(X * 1.3 + Z * 2.1));
          const q = [vert(x, y, z, 0, 1, 0, u, lo, tint, 0, u), vert(x + nx * j * .4, y + k, z + nz * j * .4, 0, 1, 0, u, hi, tint, sw, u)];
          if (p) quad(p[0], q[0], q[1], p[1]);
          p = q;
        }
      },
      // Tàu chuối: hai nửa gập quanh sống lá
      frond(P, side, width, { droop = .35, tint = WHITE, ph = 0 } = {}) {
        const last = P.length - 1;
        for (const k of [1, -1]) {
          let p = null;
          P.forEach((q, i) => {
            const t = i / last;
            d.subVectors(P[min(last, i + 1)], P[max(0, i - 1)]).normalize(); fc.crossVectors(side, d).normalize(); if (fc.y < 0) fc.negate();
            const e = q.clone().addScaledVector(side, k * width / 2).addScaledVector(fc, -droop * width / 2), n = fc.clone().addScaledVector(side, k * droop).normalize(), u = .004 + t * .992;
            const w = [vert(q.x, q.y, q.z, n.x, n.y, n.z, u, 640, tint, t * .8, ph), vert(e.x, e.y, e.z, n.x, n.y, n.z, u, 640 + k * 122, tint, t, ph)];
            if (p) quad(p[0], w[0], w[1], p[1]);
            p = w;
          });
        }
      },
      // Lá nằm trên mặt nước (0 sen non, 1 sen già, 2 bèo tây)
      pad(x, y, z, r, cell, turn = 0, tilt = 0, tint = WHITE) {
        const c = cos(turn) * r, s = sin(turn) * r, k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => vert(x + i * c - j * s, y + i * tilt * r, z + i * s + j * c, tilt * .5, 1, 0, (cell + .5 + i * .494) / 4, 896 + j * 126, tint, .08, x));
        quad(k[0], k[3], k[2], k[1]);
      },
      // Bụi lau: hai thẻ chéo
      reed(x, y, z, size, turn = 0, tint = WHITE) {
        for (const a of [turn, turn + PI / 2]) { const c = cos(a) * size / 2, s = sin(a) * size / 2; quad(vert(x - c, y, z - s, 0, 1, 0, .752, 1022, tint, 0, x), vert(x + c, y, z + s, 0, 1, 0, .998, 1022, tint, 0, x), vert(x + c, y + size, z + s, 0, 1, 0, .998, 770, tint, 1.3, x), vert(x - c, y + size, z - s, 0, 1, 0, .752, 770, tint, 1.3, x)); }
      },
      build(parent) {
        if (!idx.length) return;
        const g = new T.BufferGeometry();
        for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['aSway', sway, 2]]) g.setAttribute(k, new T.Float32BufferAttribute(a, n));
        g.setIndex(idx);
        const m = new T.Mesh(g, cropMat); m.name = name; m.receiveShadow = true; m.userData.noRaycast = true; parent.add(m);
      }
    };
  }

  // ---------------------------------------------------------------------------
  // KHU: mỗi khu một bộ mesh riêng để cắt theo khung nhìn
  // ---------------------------------------------------------------------------
  const sectors = [], idM = new T.Matrix4();
  function sector(name, lift = 0, ox = 0, oz = 0) {
    const plot = flora.plot(name), root = new T.Group(); root.name = 'country_' + name; root.position.set(ox, 0, oz); plot.G.position.set(ox, 0, oz); G.add(root);
    const Z = { name, root, ox, oz, G: plot.G, leaf: plot.F, b: kit.Batch('country_' + name), walls: vk.Skin('wall_' + name), tile: vk.Skin('tile_' + name), ton: vk.Skin('ton_' + name), turf: vk.Skin('turf_' + name), paddy: vk.Skin('paddy_' + name), crop: Crops('crop_' + name) };
    Z.own = id => { Z.b.tag = Z.walls.tag = Z.tile.tag = Z.ton.tag = Z.leaf.tag = id; };
    // Sân, ngõ bê tông: cùng vật liệu với tường nên không tốn thêm lượt vẽ
    Z.ground = (M, x0, x1, z0, z1, hex, y = .03, wear = .34) => Z.walls.poly(M, [[x0, y + lift, z1], [x1, y + lift, z1], [x1, y + lift, z0], [x0, y + lift, z0]], [0, 1, 0], rgb(hex), () => [0, 0, 1, wear]);
    Z.grass = (x0, x1, z0, z1, y = 0, tint = [1, 1, 1, 1]) => Z.turf.poly(idM, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], tint, () => [0, 0, 1, 1]);
    Z.pot = (x, z, r, rng) => {
      Z.b.add(forge.lathe([[0, 0], [r * .62, 0], [r * .95, r * 1.1], [r * 1.08, r * 1.2], [r * .9, r * 1.32], [0, r * 1.2]], 11, { axis: 'y' }), pick(rng, [0xa4552f, 0x8c8a82, 0x2d5f6b, 0xb5b0a4]), { p: [x, lift, z], rough: .7 });
      flora.bush(x, lift + r * 2.1, z, [r * 1.15, r * 1.1, r * 1.15], pick(rng, [['hedge'], ['broadLight'], ['pink', 'hedge'], ['yellow', 'hedge']]), { F: Z.leaf, core: null, n: 11, size: r * 1.6, seed: floor(rng() * 9999) });
    };
    sectors.push(Z);
    return Z;
  }

  // ---------------------------------------------------------------------------
  // CÂY CỐI, CON VẬT, ĐỒ ĐỒNG ÁNG
  // ---------------------------------------------------------------------------
  let seedTree = 5000;
  const tree = (Z, x, z, s = 1, light = seedTree % 3 === 0) => flora.broad(x, z, s * 1.12, ++seedTree, { F: Z.leaf, G: Z.G, lod: .5, light });
  const bamboo = (Z, x, z, s = 1) => { for (let i = 0; i < 3; i++) flora.bamboo(x + cos(i * 2.1) * .9 * s, z + sin(i * 2.1) * .7 * s, s * (.9 + i * .09), ++seedTree, Z.leaf, Z.b); };
  const shrub = (Z, x, z, r, cells = ['broad', 'hedge'], n = 15) => flora.bush(x, r * .62, z, [r, r * .82, r], cells, { F: Z.leaf, core: null, n, size: r * 1.05, seed: ++seedTree });

  function banana(Z, x, z, s = 1) {
    const r = mulberry(++seedTree * 71), n = 2 + floor(r() * 2.6);
    for (let k = 0; k < n; k++) {
      const px = x + (k ? (r() - .5) * 2.0 * s : 0), pz = z + (k ? (r() - .5) * 1.8 * s : 0), H = (k ? 1.1 + r() * 1.1 : 2.3 + r() * .5) * s, lean = (r() - .5) * .22, l = .82 + r() * .3;
      Z.b.add(forge.lathe([[.15 * s, 0], [.135 * s, H * .3, 1], [.10 * s, H * .8, 1], [.05 * s, H * 1.02]], 8, { axis: 'y', hard: false }), pick(r, [0x7c8a45, 0x8a8748, 0x6f8040]), { p: [px, 0, pz], r: [0, 0, lean], rough: .6 });
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4 + r() * .6, L = (1.45 + r() * .75) * s * (k ? .78 : 1), P = [];
        let e = 1.28 - i / 8 * 1.0, q = V(px - sin(lean) * H, H * .97, pz);
        for (let j = 0; j <= 6; j++) { P.push(q); q = q.clone().add(V(cos(a) * cos(e), sin(e), sin(a) * cos(e)).multiplyScalar(L / 6)); e -= .15 + j * .055; }
        Z.crop.frond(P, V(-sin(a), 0, cos(a)), .56 * s, { droop: .22 + r() * .3, tint: [l, l * (.94 + r() * .1), l * .9], ph: r() });
      }
    }
  }
  // Cau: thân mảnh nhiều đốt, tán lá nhỏ trên cao
  function areca(Z, x, z, H = 7) {
    const r = mulberry(++seedTree * 37), dx = (r() - .5) * .5, top = [x + dx, H, z];
    Z.b.add(forge.loft([{ p: [x, 0, z], w: .24, h: .24 }, { p: [x, .5, z], w: .17, h: .17 }, { p: [x + dx * .4, H * .55, z], w: .14, h: .14 }, { p: top, w: .12, h: .12 }], 7, { refine: 2, caps: false, up: [0, 0, 1] }), 0x9b9484, { rough: .9 }).add(forge.lathe([[.06, 0], [.085, .12, 1], [.07, .7, 1], [.03, .95]], 8, { axis: 'y', hard: false }), 0x7f9f4c, { p: top, rough: .5 });
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + r(), L = 1.5 + r() * .45, P = [];
      let e = 1.15 - i / 9 * 1.15, q = V(top[0], H + .85, z);
      for (let j = 0; j <= 5; j++) { P.push(q); q = q.clone().add(V(cos(a) * cos(e), sin(e), sin(a) * cos(e)).multiplyScalar(L / 5)); e -= .26 + j * .05; }
      Z.leaf.strip('palm', P, V(-sin(a), 0, cos(a)), .72, { tint: [.92, .98, .85], phase: r() });
    }
  }

  function buffalo(Z, x, z, rot, graze = true) {
    const H = 0x4a4644, D = 0x2c2a29, o = { rough: .88 }, hy = graze ? .52 : 1.28, hz = graze ? 1.52 : 1.62;
    Z.b.at([x, 0, z], [0, rot, 0], 1, b => {
      b.add(forge.loft([{ p: [0, 1.02, -1.12], w: .16, h: .24 }, { p: [0, 1.05, -.98], w: .52, h: .56 }, { p: [0, 1.03, -.60], w: .74, h: .78 }, { p: [0, .96, 0], w: .88, h: .94 }, { p: [0, 1.00, .50], w: .76, h: .86 }, { p: [0, 1.08, .82], w: .52, h: .64 }, { p: [0, (1.08 + hy) / 2 + .10, (.82 + hz) / 2], w: .34, h: .44 }, { p: [0, hy + .06, hz - .10], w: .30, h: .34 }], 14, { refine: 2 }), H, o);
      b.add(forge.loft([{ p: [0, hy + .16, hz - .16], w: .26, h: .24 }, { p: [0, hy + .06, hz + .02], w: .30, h: .28 }, { p: [0, hy - .10, hz + .22], w: .20, h: .20 }, { p: [0, hy - .20, hz + .34], w: .19, h: .16 }, { p: [0, hy - .24, hz + .38], w: .10, h: .08 }], 12, { refine: 2 }), H, o);
      for (const k of [-1, 1]) {
        b.tube([[k * .10, hy + .24, hz - .14], [k * .34, hy + .30, hz - .24], [k * .50, hy + .40, hz - .46], [k * .44, hy + .52, hz - .66]], .042, D, { seg: 9, n: 7, rough: .5 });
        b.add(S.ball(.10, 8, 6), H, { p: [k * .27, hy + .12, hz - .12], s: [1.5, .5, .8], ...o });
        for (const [lz, w] of [[.52, .20], [-.80, .24]]) b.add(forge.loft([{ p: [k * .24, .92, lz], w, h: w * 1.5 }, { p: [k * .25, .52, lz - .02], w: w * .66, h: w * .8 }, { p: [k * .25, .10, lz], w: .11, h: .13 }, { p: [k * .25, 0, lz + .02], w: .15, h: .17 }], 9, { refine: 1, up: [0, 0, 1] }), H, o);
      }
      b.tube([[0, 1.12, -1.14], [0, .92, -1.26], [.03, .55, -1.24]], .022, D, { seg: 6, n: 5, ...o });
    });
  }
  function egret(Z, x, z, rot, y = 0) {
    const W = 0xf7f7f2, L = 0x26282a;
    Z.b.at([x, y, z], [0, rot, 0], 1, b => {
      b.add(S.ball(.13, 9, 7), W, { p: [0, .46, 0], s: [.8, .85, 1.7], r: [-.35, 0, 0], rough: .8 }).tube([[0, .52, .16], [0, .66, .25], [0, .80, .17], [0, .90, .24]], .026, W, { seg: 8, n: 6, rough: .8 }).add(S.cone(.018, .15, 5), 0xe0a02c, { p: [0, .895, .345], r: [PI / 2, 0, 0], rough: .5 });
      for (const k of [-.035, .035]) b.rod([k, 0, .02], [k, .38, 0], .009, L, { n: 4 });
    });
  }
  function duck(Z, x, z, rot, hex = 0xf3f0e6) {
    Z.b.at([x, .05, z], [0, rot, 0], 1, b => b.add(S.ball(.13, 9, 6), hex, { p: [0, .06, 0], s: [.85, .7, 1.45], rough: .8 }).add(S.ball(.062, 8, 6), hex === 0xf3f0e6 ? hex : 0x2d5a3c, { p: [0, .25, .15], rough: .7 }).rod([0, .10, .12], [0, .23, .145], .032, hex, { n: 6 }).box(.05, .018, .075, 0xe6a52e, 0, .24, .225, { rough: .5 }));
  }
  function strawStack(Z, x, z, s = 1) {
    const prof = [], lay = 9; for (let i = 0; i <= lay; i++) { const t = i / lay, q = (1.55 + .22 * sin(t * PI * .9)) * (1 - t ** 3.1) + .10, y = t * 3.0; prof.push([q, y, 1]); if (i < lay) prof.push([q - .11, y + .015, 1]); }
    Z.b.add(forge.lathe([...prof, [0, 3.06]], 15, { axis: 'y', hard: false }), 0xb0935a, { p: [x, 0, z], s: [s, s, s], rough: 1 }).rod([x, 2.7 * s, z], [x + .06, 3.6 * s, z], .035, 0x7a5a36, { n: 5 });
    const r = mulberry(++seedTree);
    for (let i = 0; i < 60; i++) { const a = i * 2.4, h = r() * 2.1, q = (h < 1.3 ? 1.72 : 1.42) * s; Z.b.box(.035, .4 + r() * .5, .02, pick(r, [0xcdb06c, 0xa3834a, 0xd6bd80, 0x94784a]), x + cos(a) * q, h * s + .25, z + sin(a) * q, { r: [sin(a) * .3, -a, cos(a) * .3], rough: 1 }); }
  }
  // Đèn nằm trong tầm lưới sáng của lamp-field.js mới được ghi lại
  const light = (Z, L) => { const x = L.x + Z.ox, z = L.z + Z.oz; if (x > -112 && x < 112 && z > -148 && z < 64) lamps.push({ ...L, x, z }); };
  // Cột bê tông: đèn ngõ và dây điện
  function pole(Z, x, z, arm = 0, h = 6.4) {
    Z.b.add(S.cyl(.13, h, 9, .085), 0xb4b1a8, { p: [x, h / 2, z], rough: .9 }).box(.9, .07, .07, 0x6d757c, x, h - .35, z, STEEL).box(.28, .38, .18, 0xa9b0b2, x, 2.6, z + .17, STEEL);
    if (!arm) return;
    Z.b.rod([x, h - .8, z], [x + arm * .95, h - .55, z], .022, 0x8d959b, { n: 5, ...STEEL }).box(.42, .06, .16, 0x3a4047, x + arm * 1.1, h - .53, z, STEEL).rbox(.34, .09, .14, .03, 0xfff1cf, x + arm * 1.1, h - .60, z, { glow: 4, rough: .3 });
    light(Z, { x: x + arm * 1.1, y: h - .75, z, power: .62 });
  }
  const wire = (Z, a, c, sag = .5) => { const P = []; for (let i = 0; i <= 6; i++) { const t = i / 6; P.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t]); } Z.b.tube(P, .014, 0x1b1d20, { seg: 7, n: 3 }); };

  // Ngõ bê tông thẳng theo trục, có mép và khe co giãn
  function lane(Z, x0, x1, z0, z1, y = .03, hex = 0xb6b0a3) {
    Z.ground(idM, x0, x1, z0, z1, hex, y, .42);
    const X = x1 - x0 > z1 - z0, a = X ? x0 : z0, b = X ? x1 : z1, w = X ? z1 - z0 : x1 - x0, m = X ? (z0 + z1) / 2 : (x0 + x1) / 2;
    for (let t = a + 4; t < b; t += 4) Z.b.add(S.plane(1, 1), 0x7d786d, { p: X ? [t, y + .035, m] : [m, y + .035, t], r: [-PI / 2, 0, 0], s: X ? [.035, w, 1] : [w, .035, 1], ...SHADE });
  }
  // Bờ ruộng: hình thang phủ cỏ
  function bund(Z, x0, z0, x1, z1, w = .55, h = .24, hex = null) {
    const L = hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / L, nz = (x1 - x0) / L, c = hex ?? [1.05, .98, .9], a = w / 2, f = w / 2 + h * 1.1, P = (e, q, y) => [e ? x1 + nx * q : x0 + nx * q, y, e ? z1 + nz * q : z0 + nz * q], lit = k => () => [0, 0, k, 1];
    Z.turf.poly(idM, [P(0, -a, h), P(1, -a, h), P(1, a, h), P(0, a, h)], [0, 1, 0], c, lit(1));
    for (const k of [-1, 1]) Z.turf.poly(idM, [P(0, k * f, -.04), P(1, k * f, -.04), P(1, k * a, h), P(0, k * a, h)], [nx * k, .6, nz * k], c, lit(.95));
  }

  // Dãy nhà liền kề chạy dọc một trục; at: mặt tiền
  function row(Z, { from, to, at, rot, seed, lite = false, sink = false, kinds = ['tube'], width = [4.4, 6.4], depth = [9.5, 12], floors = [2, 3, 3, 4], yard = 0, alley = .07 }) {
    const r = mulberry(seed), X = abs(cos(rot)) > .5, out = [];
    for (let c = from, i = 0; c < to - width[0]; i++) {
      const kind = pick(r, kinds), tube = kind === 'tube', w = tube ? width[0] + r() * (width[1] - width[0]) : kind === 'cottage' ? 8.4 + r() * 1.8 : kind === 'shed' ? 9 + r() * 3 : 8 + r() * 2.2, room = w + (tube ? .04 : 2.6);
      if (c + room > to + .8) break;
      const p = c + room / 2;
      vk.house(Z, { kind, w, d: tube ? depth[0] + r() * (depth[1] - depth[0]) : 7.4 + r() * 1.6, floors: tube ? pick(r, floors) : 2, rot, yard, gap: room - w, seed: seed * 131 + i * 17, lite, sink, ...(X ? { x: p, z: at } : { x: at, z: p }) });
      out.push([p, room]); c += room;
      if (r() < alley) c += 2.4;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // PHÍA BẮC: dải cây sau tường, ngõ, mương, ruộng
  // ---------------------------------------------------------------------------
  const NZ = -80, N1 = sector('n1', 0, 0, NZ), N2 = sector('n2', 0, 0, NZ), NE = sector('ne', 0, 0, NZ);
  const side = x => x < -20 ? N1 : N2;
  await rest();
  {
    // Đúng như flycam: sau tường là bãi cỏ có các khuôn mộ gia đình xây tường thấp, đường bê tông nhỏ chạy ngang, xa hơn là đồng cỏ
    const r = mulberry(7301), ROAD = -101;
    lane(N1, -136, -20, ROAD - 1.1, ROAD + 1.1, .04, 0xcfc8b8); lane(N2, -20, 136, ROAD - 1.1, ROAD + 1.1, .04, 0xcfc8b8);
    lane(N2, 10.4, 12.4, -190, ROAD - 1.1, .05, 0xc6bfae);
    await rest();
    [-126, -98, -70, -42, -14, 14, 42, 70, 98, 126].forEach((x, i, a) => { pole(side(x), x, ROAD + 1.9, i % 2); const n = a[i + 1]; if (n) for (const k of [-.4, 0, .4]) wire(side(x), [x + k, 6.1, ROAD + 1.9], [n + k, 6.1, ROAD + 1.9]); });
    const SHRINE = [0xb2392c, 0xb2392c, 0x2f6fa8, 0xd9a43a, 0x8f2f25, 0x3f7f8c], STONE = [0xb9b5aa, 0xd8d3c6, 0x9fa9aa, 0xc7bfae];
    // Một ngôi mộ: bệ hai cấp, thân, bia và am nhỏ mái cong
    const tomb = (b, x, z, rot, k) => b.at([x, 0, z], [0, rot, 0], 1, () => {
      const c = STONE[k % 4], h = SHRINE[k % 6];
      b.box(1.35, .22, 2.3, c, 0, .11, 0, SHADE).box(1.05, .34, 1.9, STONE[(k + 1) % 4], 0, .38, .05, SHADE).box(.78, .10, 1.5, h, 0, .60, .10, { rough: .6 });
      b.box(.86, .92, .34, c, 0, .90, -.86, SHADE).box(.52, .56, .03, 0x2b2d30, 0, .94, -.68, { rough: .3 });
      if (k % 3) b.add(forge.prism([[-.66, 0], [.66, 0], [.42, .26], [0, .34], [-.42, .26]], .74, .02, { seg: 1 }), h, { p: [0, 1.36, -.86], rough: .7 }).box(.16, .16, .16, 0xe2c26a, 0, 1.76, -.86, { rough: .5 });
      b.cyl(.09, .14, 0xe9e4d8, 0, .72, .55, { n: 8, rough: .5 });
    });
    // Khuôn mộ gia đình: tường thấp quét vôi quanh, chừa lối vào phía nam
    const plotAt = (x, z, w, d, k) => {
      const Z = side(x), c = [0xaeb3b0, 0x8fa9b5, 0xd6d1c4, 0xa9a598][k % 4];
      Z.ground(idM, x - w / 2, x + w / 2, z - d / 2, z + d / 2, k % 3 ? 0x9a9682 : 0xb3ad9f, .02, .6);
      for (const [ww, dd, px, pz] of [[w, .18, x, z - d / 2], [.18, d, x - w / 2, z], [.18, d, x + w / 2, z], [w / 2 - .8, .18, x - w / 4 - .4, z + d / 2], [w / 2 - .8, .18, x + w / 4 + .4, z + d / 2]]) Z.b.box(ww, .72, dd, c, px, .36, pz, SHADE).box(ww + .06, .06, dd + .06, 0xd9d4c8, px, .75, pz, SHADE);
      for (const q of [-.8, .8]) Z.b.box(.30, 1.15, .30, c, x + q, .575, z + d / 2, SHADE).box(.38, .10, .38, SHRINE[k % 6], x + q, 1.20, z + d / 2, SHADE);
      const nx = max(1, floor((w - 1) / 2.3)), nz = max(1, floor((d - 1) / 3.4));
      for (let a = 0; a < nx; a++) for (let e = 0; e < nz; e++) if (r() < .82) tomb(Z.b, x + (a - (nx - 1) / 2) * 2.25, z - .3 + (e - (nz - 1) / 2) * 3.2, 0, k * 3 + a + e * 2);
    };
    await rest();
    [[-34, -80, 10, 8], [-20, -83, 8, 7], [-7.5, -80.5, 9, 8], [6, -85, 7, 6], [20, -81, 11, 8], [33.5, -86, 8, 8], [46, -80, 9, 7], [-49, -88, 9, 8], [-62, -92, 8, 7], [58, -90, 9, 8],
      [-28, -111, 12, 9], [-6, -117, 9, 8], [24, -112, 10, 9], [40, -121, 9, 8], [-46, -122, 11, 8], [-66, -112, 9, 8], [2, -134, 10, 9], [-24, -138, 9, 8], [30, -140, 11, 9], [-58, -143, 9, 9], [18, -156, 9, 8], [-36, -160, 10, 8]].forEach(([x, z, w, d], k) => plotAt(x, z, w, d, k));
    // Mộ lẻ rải trên bãi cỏ
    await rest();
    for (let i = 0; i < (mobile ? 26 : 58); i++) { const x = -76 + r() * 132, z = -76 - r() * 92; if (abs(z - ROAD) < 4 || abs(x - 11.4) < 2.6) continue; tomb(side(x).b, x, z, (r() - .5) * .5, i); }
    // Khoảnh sân bê tông trắng và lối nhỏ ở góc tây bắc
    lane(N1, -47, -35.5, -76.4, -68.8, .05, 0xdedad0); lane(N1, -49.4, -47, ROAD, -70, .05, 0xd3cdbf);
    await rest();
    for (const [w, d, x, z] of [[11.7, .2, -41.2, -76.5], [.2, 7.6, -35.4, -72.6]]) N1.b.box(w, 1.5, d, 0x9aa09c, x, .75, z, SHADE);

    // Bụi rậm và cây sát tường sau
    await rest();
    for (const [x, z, s] of [[-31, -69.4, 1.1], [-22, -71, 1.2], [-9, -69.6, 1.0], [3, -71, 1.15], [15, -69.8, 1.05], [28, -71, 1.2], [41, -69.8, 1.1], [51, -71.6, 1.25]]) tree(side(x), x, z, s);
    await rest();
    for (let i = 0; i < 40; i++) { const x = -52 + i * 2.75 + sin(i * 7) * .9; shrub(side(x), x, -67.4 - (i * 7 % 5) * .75, .62 + (i * 5 % 4) * .17, i % 6 ? ['broad', 'hedge'] : ['yellow', 'hedge'], 13); }
    await rest();
    for (let i = 0; i < 46; i++) { const x = -78 + r() * 150, z = -75 - r() * 80; if (abs(z - ROAD) < 3 || abs(x - 11.4) < 2.4) continue; shrub(side(x), x, z, .45 + r() * .5, ['broad', 'hedge'], 9); }
    await rest();
    for (const [x, z, s] of [[-14, -92, 1.0], [38, -97, 1.15], [-54, -104, 1.2], [14.6, -122, 1.1], [-15, -128, 1.05], [50, -131, 1.2], [-70, -128, 1.25], [9, -148, 1.1], [44, -156, 1.2], [-46, -152, 1.1], [66, -104, 1.2], [70, -84, 1.2]]) tree(side(x), x, z, s);
    await rest();
    for (const [x, z, s] of [[-56, -72, 1.2], [56, -74, 1.1]]) bamboo(side(x), x, z, s);
    await rest();
    for (const [x, z, s] of [[-26, -72.6, 1.0], [22, -72.4, 1.05], [46, -72.8, 1.0]]) banana(side(x), x, z, s);
    buffalo(N1, -31, -95, 1.3); buffalo(N2, 27, -128, .7, false); buffalo(N2, 30, -131, 2.0); buffalo(N1, -52, -132, 2.4);
    await rest();
    for (const [x, z, a] of [[-33, -92, .4], [-28.5, -96.5, 2.2], [24.5, -126, 3], [31, -126, .2], [-49, -130, 1.1]]) egret(side(x), x, z, a, .02);
  }

  // ---- Đầm sen Tây Bắc ----------------------------------------------------------
  function pond(Z, cx, cz, hx, hz, kind = 1) {
    const w = new T.Mesh(new T.PlaneGeometry(hx * 2, hz * 2), waterBase); w.rotation.x = -PI / 2; w.position.set(cx, .053, cz); w.userData.noRaycast = true; Z.root.add(w);
    realWater.add(w, kind, { half: [hx, hz], reach: 60, plane: 'ground' });
    for (const k of [-1, 1]) { bund(Z, cx - hx - .5, cz + k * (hz + .25), cx + hx + .5, cz + k * (hz + .25), 1.1, .30); bund(Z, cx + k * (hx + .25), cz - hz, cx + k * (hx + .25), cz + hz, 1.1, .30); }
  }
  // Cánh sen dọc trục x: gốc nhạt, đầu hồng; a0 -> a1 là độ ngẩng từ cuống ra chót
  const petals = new Map();
  function petal(L, W, a0, a1) {
    const key = [L, W, a0, a1].join();
    if (!petals.has(key)) {
      const n = mobile ? 3 : 5, P = [], U = [], I = []; let px = .010, py = 0;
      for (let i = 0; i <= n; i++) {
        const u = i / n, a = a0 + (a1 - a0) * u, w = i === n ? 0 : W * sin(PI * (.10 + .90 * u) ** 1.15) ** .75, cup = w * .42;
        P.push(px - sin(a) * cup, py + cos(a) * cup, -w, px, py, 0, px - sin(a) * cup, py + cos(a) * cup, w); U.push(0, u, .5, u, 1, u);
        if (i < n) { px += cos(a) * L / n; py += sin(a) * L / n; const o = i * 3; I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); petals.set(key, g.toNonIndexed());
    }
    return petals.get(key);
  }
  function lotusFlower(b, x, y, z, k, turn, open, white) {
    const tip = white ? [.90, .74, .74] : [.72, .115, .26], base = white ? [.90, .88, .80] : [.88, .66, .68], blush = (px, py, pz, nx, ny, nz, c, u, v) => { const t = max(0, min(1, (v - .15) / .85)) ** 1.5, vein = 1 - .06 * abs(sin(u * 28)); return [0, 1, 2].map(i => (base[i] + (tip[i] - base[i]) * t) * vein); };
    b.at([x, y, z], [.10 * sin(turn * 3), turn, .10 * cos(turn * 5)], k, () => {
      for (const [n, L, W, a0, a1, off] of open ? [[8, .205, .060, .10, .85, 0], [8, .190, .056, .42, 1.25, .4], [6, .150, .046, .85, 1.55, .1]] : [[6, .190, .054, 1.02, 1.80, 0], [5, .180, .046, 1.15, 1.86, .5]])
        for (let i = 0; i < n; i++) for (const flip of [false, true]) b.add(petal(L, W, a0, a1), 0xffffff, { r: [0, (i + off) / n * 2 * PI, 0], flip, rough: .55, shade: blush });
      if (open) b.add(forge.lathe([[.016, 0], [.030, .046], [.034, .056, 1], [.028, .060], [0, .058]], 12, { axis: 'y' }), 0xb9bf4e, { rough: .7 }).add(forge.lathe([[.030, .004], [.056, .040], [.060, .046], [.044, .030], [.030, .010]], 16, { axis: 'y' }), 0xe5a92a, { rough: .8 });
    });
  }
  function lotus(Z, x0, x1, z0, z1, n, seed, bloom = .12, fine = false) {
    const r = mulberry(seed);
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), up = r() < .38, y = up ? .22 + r() * .40 : .068 + r() * .014, q = .26 + r() * .24;
      Z.crop.pad(x, y, z, q, r() < .16 ? 1 : 0, r() * 6.28, up ? (r() - .5) * .5 : 0, [.92 + r() * .2, .95 + r() * .15, .9]);
      if (up) Z.b.rod([x, 0, z], [x, y, z], .010, 0x5d7a3a, { n: 3 });
      if (fine && r() < bloom) { const h = .30 + r() * .34; Z.b.rod([x + .2, 0, z], [x + .2, h, z], .009, 0x5d7a3a, { n: 5 }); lotusFlower(Z.b, x + .2, h, z, .92 + r() * .30, r() * 6.28, r() < .68, r() < .3); continue; }
      if (!fine && r() < bloom) { const h = .45 + r() * .30, open = r() < .6; Z.b.rod([x + .2, 0, z], [x + .2, h, z], .010, 0x5d7a3a, { n: 3 }).add(forge.lathe(open ? [[0, 0], [.06, .01], [.15, .07], [.17, .17], [.13, .10], [.05, .04], [0, .05]] : [[0, 0], [.05, .03], [.065, .09], [.03, .17], [0, .19]], 9, { axis: 'y', hard: false }), r() < .7 ? 0xe88fae : 0xf6dbe4, { p: [x + .2, h, z], rough: .6 }); if (open) Z.b.cyl(.035, .05, 0xe3c54a, x + .2, h + .07, z, { n: 7 }); }
    }
  }
  const reeds = (Z, pts, seed) => { const r = mulberry(seed); for (const [x, z, n] of pts) for (let i = 0; i < n; i++) { const l = .50 + r() * .16; Z.crop.reed(x + (r() - .5) * 3.4, .04, z + (r() - .5) * 1.6, 1.2 + r() * .9, r() * 3, [l, l * 1.02, l * .84]); } };
  await rest();
  {
    const Z = N1; pond(Z, -106, -101, 22, 13);
    await rest();
    lotus(Z, -127, -98, -113, -90, mobile ? 90 : 210, 77); lotus(Z, -95, -86, -97, -89, mobile ? 16 : 40, 78);
    reeds(Z, [[-127, -89, 5], [-85.5, -112, 5], [-100, -113.4, 4], [-112, -88.8, 4]], 79);
    // Chòi trông sen trên cọc
    Z.b.at([-92, 0, -92.5], [0, .2, 0], 1, b => { for (const kx of [-1.4, 1.4]) for (const kz of [-1.1, 1.1]) b.rod([kx, 0, kz], [kx, 2.7, kz], .05, 0x7a5a36, { n: 6 }); b.box(3.2, .10, 2.6, 0x9a7446, 0, .75, 0, { rough: .9 }).box(1.0, .08, 4.6, 0x8c683e, .4, .55, 3.4, { rough: .9 }); for (const k of [-1, 1]) { b.box(3.9, .12, 1.95, 0xb59250, 0, 3.02, k * .80, { r: [k * .52, 0, 0], rough: 1 }).box(3.0, .05, .05, 0x7a5a36, 0, 1.45, k * 1.1); } b.rod([-2.0, 3.50, 0], [2.0, 3.50, 0], .09, 0xa07f42, { n: 6 }); });
    await rest();
    row(Z, { from: -128, to: -82, at: -119.6, rot: 0, seed: 21, lite: true, kinds: ['cottage', 'villa', 'cottage', 'thai'], yard: 2.6 });
    await rest();
    row(Z, { from: -132, to: -84, at: -146, rot: 0, seed: 22, lite: true, kinds: ['cottage', 'tube', 'villa'], yard: 2.2 });
    lane(Z, -134, -81, -143.2, -141);
    await rest();
    for (const [x, z, s] of [[-131, -92, 1.2], [-131, -108, 1.3], [-84, -118.5, 1.1], [-101, -132, 1.25], [-117, -133, 1.1], [-88, -134, 1.2], [-126, -160, 1.3], [-108, -159, 1.2], [-90, -160, 1.1]]) tree(Z, x, z, s);
    await rest();
    for (const [x, z] of [[-122, -131], [-96, -133], [-112, -160]]) areca(Z, x, z, 6 + (abs(x) % 3)); banana(Z, -92, -131, 1.2); banana(Z, -128, -131, 1.1); bamboo(Z, -83, -88, 1.2); bamboo(Z, -133, -120, 1.3);
  }

  // ---- Xóm Đông Bắc bên kia mương ------------------------------------------------
  await rest();
  {
    const Z = NE, L1 = 60;
    lane(Z, L1 - 1.3, L1 + 1.3, -176, -83.6, .05); lane(Z, L1 + 1.3, 136, -119, -116.6, .04);
    const H = (x, z, rot, kind, w, d, o = {}) => vk.house(Z, { x, z, rot, kind, w, d, floors: 2, yard: 2.4, gap: 2.2, sink: false, ...o });
    H(56, -91, PI / 2, 'cottage', 9, 7, { roof: 0xb5432b, kitchen: 1 }); H(56, -103.5, PI / 2, 'villa', 8.6, 8, { wall: 0xe9cf8d }); H(56, -128, PI / 2, 'thai', 9, 8, { lite: true }); H(56, -140.5, PI / 2, 'cottage', 9, 7, { lite: true }); H(56, -153, PI / 2, 'villa', 8.4, 8, { lite: true }); H(56, -166, PI / 2, 'cottage', 9, 7, { lite: true });
    H(64, -91.5, -PI / 2, 'thai', 9.4, 8.4, { wall: 0xf3f0e6, roof: 0x3a5a78 }); H(64, -104, -PI / 2, 'cottage', 9, 7, { roof: 0x9c4a3a });
    await rest();
    row(Z, { from: 77, to: 134, at: -87.5, rot: 0, seed: 31, kinds: ['villa', 'cottage', 'tube', 'thai'], yard: 2.4 });
    await rest();
    row(Z, { from: 66, to: 134, at: -122.4, rot: 0, seed: 32, lite: true, kinds: ['cottage', 'villa', 'tube', 'thai', 'cottage'], yard: 2.4 });
    await rest();
    row(Z, { from: 76, to: 134, at: -113.4, rot: PI, seed: 33, lite: true, kinds: ['villa', 'tube', 'cottage'], yard: 2.2 });
    await rest();
    row(Z, { from: 66, to: 134, at: -148, rot: 0, seed: 34, lite: true, kinds: ['cottage', 'tube', 'thai'], yard: 2.0 });
    await rest();
    for (const [x, z, s] of [[47, -97, 1.3], [47.5, -112, 1.2], [73, -99, 1.25], [74.5, -84.8, .95], [99, -101, 1.2], [118, -101.5, 1.3], [86, -101, 1.05], [46, -134, 1.2], [47, -148, 1.3], [70, -136, 1.2], [92, -137, 1.3], [114, -136, 1.15], [130, -137, 1.25], [80, -163, 1.3], [103, -163, 1.2], [124, -162, 1.3]]) tree(Z, x, z, s);
    await rest();
    for (const [x, z, h] of [[69.5, -97.6, 7.4], [70.6, -98.6, 6.6], [109, -100.5, 7.8], [50, -120, 7], [84, -137, 7.6], [122, -138, 7]]) areca(Z, x, z, h);
    await rest();
    for (const [x, z, s] of [[48.5, -87, 1.2], [73, -108, 1.15], [107, -99.5, 1.2], [49, -160, 1.2], [128, -99.6, 1.1]]) banana(Z, x, z, s);
    bamboo(Z, 45.5, -122, 1.35); bamboo(Z, 134, -108, 1.3); strawStack(Z, 49.5, -92.5, .9);
    await rest();
    for (const x of [82, 104, 126]) pole(Z, x, -115.8, 0); pole(Z, 62.2, -86, -1); pole(Z, 62.2, -112, -1); pole(Z, 62.2, -138, -1);
  }

  // ---------------------------------------------------------------------------
  // PHÍA TÂY: nhà thi đấu mái vòm, bể bơi, xóm ven phố
  // ---------------------------------------------------------------------------
  await rest();
  {
    const Z = sector('w1', 0, -44, -20), Y = sector('w2', 0, -44, -20);
    lane(Z, -73.8, -71.2, -76, -22); lane(Y, -73.8, -71.2, -22, 58);
    await rest();
    for (const z of [-58, -30, -4, 22]) pole(z < -22 ? Z : Y, -70.6, z, -1);
    await rest();
    for (const [a, b] of [[-58, -30], [-30, -4], [-4, 22]]) for (const k of [-.3, .3]) wire(a < -22 ? Z : Y, [-70.6 + k, 6.1, a], [-70.6 + k, 6.1, b]);
    await rest();
    [[-68.6, -63, 1.1], [-68.8, -50, 1.25], [-68.4, -41, 1.0], [-68.8, -22, 1.2], [-68.5, -12, 1.05], [-68.7, 6, 1.25], [-68.5, 16, 1.0], [-68.8, 29, 1.15]].forEach(([x, z, s]) => tree(z < -22 ? Z : Y, x, z, s));
    await rest();
    [[-68.6, -56], [-68.5, -33], [-68.6, -2], [-68.6, 23]].forEach(([x, z], i) => banana(z < -22 ? Z : Y, x, z, 1 + i * .04));
    await rest();
    for (let i = 0; i < 22; i++) { const z = -64 + i * 4.6; shrub(z < -22 ? Z : Y, -67.8 - (i * 3 % 4) * .35, z, .5 + (i % 3) * .14, i % 4 ? ['broad', 'hedge'] : ['pink', 'hedge'], 12); }

    // Nhà thi đấu: khung vòm tôn trắng, tường bao, dải kính trên cao
    const gx = -92, gz = -44, w = 25, d = 36, H = 7.2, M = new T.Matrix4().makeTranslation(gx, 0, gz), cream = rgb(0xf1e6c8), white = rgb(0xf3f0e6);
    Z.ground(idM, -108, -73.8, -66, -22, 0xb5afa3, .015, .45);
    Z.b.at([gx, 0, gz], [0, 0, 0], 1, b => {
      vk.wall(Z, M, -w / 2, d / 2, w / 2, d / 2, 0, H, cream, { wet: .2 }); vk.wall(Z, M, w / 2, d / 2, w / 2, -d / 2, 0, H, cream, { eave: .7 }); vk.wall(Z, M, w / 2, -d / 2, -w / 2, -d / 2, 0, H, cream, { wet: .2 }); vk.wall(Z, M, -w / 2, -d / 2, -w / 2, d / 2, 0, H, cream, { eave: .7 });
      const arc = vk.vault(Z, M, { w, d, y: H, rise: 4.2, hex: 0xe9ecec, n: 14, over: .5 });
      for (const k of [1, -1]) {
        const ring = []; for (let i = 0; i <= 14; i++) { const [px, py] = arc(i); ring.push([px * (w / (w + 1)), py - .06, k * (d / 2 - .02)]); }
        Z.walls.poly(M, ring, [0, 0, k], white, p => [p[0], p[1], .94, .22]);
        b.box(w + .3, .30, .30, 0xc0392b, 0, H, k * (d / 2 + .02), SHADE);
        for (let i = -3; i <= 3; i++) b.box(.12, 3.9 - abs(i) * .62, .10, 0xd8d3c6, i * 2.9, H + (3.9 - abs(i) * .62) / 2, k * (d / 2 + .03), SHADE);
        b.at([0, 0, k * d / 2], [0, k > 0 ? 0 : PI, 0], 1, () => { for (const q of [-7.4, 7.4]) for (let i = 0; i < 3; i++) parts.pane(b, q + (i - 1) * 2.1, 5.3, 0, 1.9, 1.5, 0xe9ecec, { n: 2, sill: null, lit: false, tone: 0x5f7680, night: 4 }); b.box(5.2, 3.3, .10, 0x4a5a62, 0, 1.65, .05, { ...GLASS, glow: 4 }); for (let i = 0; i <= 4; i++) b.box(.09, 3.3, .14, 0xd5dade, -2.6 + i * 1.3, 1.65, .10, INOX); b.box(6.6, .22, 2.4, 0xe9e4d8, 0, 3.55, 1.1, SHADE); for (const q of [-3, 3]) b.cyl(.12, 3.45, 0xd8d3c6, q, 1.72, 2.05, { n: 10 }); b.box(7.4, .15, 3.0, 0xb7b0a3, 0, .08, 1.4, SHADE); });
      }
      for (const k of [1, -1]) b.at([k * w / 2, 0, 0], [0, k * PI / 2, 0], 1, () => {
        for (let i = 0; i <= 6; i++) if (!(k > 0 && i === 3)) b.box(.55, H, .34, 0xc0392b, -d / 2 + .3 + (d - .6) * i / 6, H / 2, .10, SHADE);
        for (let i = 0; i < 6; i++) { const q = -d / 2 + .3 + (d - .6) * (i + .5) / 6; parts.pane(b, q, 5.5, 0, 4.6, 1.5, 0xe9ecec, { n: 4, sill: null, lit: false, tone: 0x5f7680, night: 4 }); if (!(k > 0 && (i === 2 || i === 3))) parts.pane(b, q, 2.2, 0, 3.0, 1.6, 0xe9ecec, { n: 3, lit: false, tone: 0x54666f, night: 3 }); }
      });
      // Cửa chính nhìn sang sân bóng của trường
      b.at([w / 2, 0, 0], [0, PI / 2, 0], 1, () => { b.box(7.6, 3.2, .12, 0x4a5a62, 0, 1.6, .06, { ...GLASS, glow: 4 }); for (let i = 0; i <= 6; i++) b.box(.09, 3.2, .16, 0xd5dade, -3.8 + i * 1.266, 1.6, .12, INOX); b.box(9.6, .24, 2.8, 0xf1ece0, 0, 3.6, 1.3, SHADE); for (const q of [-4.4, 4.4]) b.cyl(.15, 3.5, 0xf1ece0, q, 1.75, 2.4, { n: 12 }); for (let i = 0; i < 3; i++) b.box(9 - i * .5, .15, 1.0, 0xb7b0a3, 0, .075 + i * .0, 2.0 + i * .4, SHADE); });
      for (let i = 0; i < 4; i++) { const z = -d / 2 + 4.5 + i * 9; b.cyl(.36, .42, 0xc9cfd1, 0, H + 4.35, z, { n: 12, ...STEEL }).add(S.ball(.56, 14, 7), 0xd9dee0, { p: [0, H + 4.68, z], s: [1, .75, 1], ...INOX }); }
    });
    signage.sign('NHÀ THI ĐẤU ĐA NĂNG', 11, 1.25, gx + w / 2 + .36, 4.45, gz, Z.G, '#b3201f', '#ffe98a', PI / 2, { density: 64 });
    // Khoảnh cây cảnh trước nhà thi đấu
    await rest();
    for (const z of [-60, -53, -35, -28]) { Z.b.box(1.7, .34, 1.7, 0xb0a797, -76.8, .17, z, SHADE); tree(Z, -76.8, z, .72, true); }
    tree(Z, -110, -62, 1.3); tree(Z, -110, -50, 1.2); tree(Z, -110.5, -37, 1.35); tree(Z, -110, -26, 1.15); areca(Z, -108.6, -56, 7.5); areca(Z, -108.8, -31, 7.8);

    // Bể bơi 25 m, bể trẻ em có ống trượt
    const px = -97, pz = -4;
    Y.ground(idM, -109.5, -73.8, -21.5, 14, 0xd9cdb4, .015, .22);
    const poolBase = waterBase.clone(); poolBase.name = 'country_pool'; poolBase.color.setHex(0x5cc4d6); poolBase.map = null; // mức Nhẹ không chạy shader nước
    const basin = (cx, cz, hx, hz) => {
      const m = new T.Mesh(new T.PlaneGeometry(hx * 2, hz * 2), poolBase); m.rotation.x = -PI / 2; m.position.set(cx, .053, cz); m.userData.noRaycast = true; Y.root.add(m); realWater.add(m, 2, { half: [hx, hz], reach: 60, plane: 'ground' });
      for (const k of [-1, 1]) Y.b.box(hx * 2 + 1.0, .16, .5, 0xe8edee, cx, .08, cz + k * (hz + .25), { rough: .4 }).box(.5, .16, hz * 2, 0xe8edee, cx + k * (hx + .25), .08, cz, { rough: .4 }).box(hx * 2, .06, .06, 0x2f7fb0, cx, .13, cz + k * (hz + .03), { rough: .4 }).box(.06, .06, hz * 2, 0x2f7fb0, cx + k * (hx + .03), .13, cz, { rough: .4 });
    };
    basin(px, pz, 6.25, 12.5); basin(-82.5, -11, 4, 6);
    await rest();
    for (const q of [-3.75, -1.25, 1.25, 3.75]) for (let i = 0; i < 20; i++) Y.b.rod([px + q, .075, pz - 12.4 + i * 1.24], [px + q, .075, pz - 12.4 + (i + 1) * 1.24], .055, i < 3 || i > 16 ? 0xd2372c : i % 2 ? 0x2468b0 : 0xf4f1e8, { n: 5, rough: .5 });
    await rest();
    for (let i = 0; i < 5; i++) Y.b.box(.55, .5, .6, 0xf4f1e8, px - 5 + i * 2.5, .33, pz + 13.0, { r: [-.12, 0, 0], rough: .5 });
    await rest();
    for (const [x, z] of [[px + 6.6, pz - 9], [px - 6.6, pz + 9]]) for (const k of [-.24, .24]) Y.b.tube([[x, .1, z + k], [x, .85, z + k], [x - Math.sign(x - px) * .5, .9, z + k], [x - Math.sign(x - px) * .6, .1, z + k]], .022, 0xdfe4e8, { seg: 12, n: 6, ...INOX });
    Y.b.tube([[-78.4, 3.4, -13], [-80, 3.1, -14.6], [-82.4, 2.5, -14.8], [-84, 1.9, -13], [-83.4, 1.2, -11], [-82.4, .5, -10.2]], .34, 0xf2b233, { seg: 30, n: 11, rough: .35 }).box(1.5, .10, 1.5, 0x2f7fb0, -77.7, 3.0, -12.6, { rough: .5 }); for (const kx of [-.65, .65]) for (const kz of [-.65, .65]) Y.b.rod([-77.7 + kx, 0, -12.6 + kz], [-77.7 + kx, 4.0, -12.6 + kz], .05, 0xe9ecec, { n: 7 }); for (let i = 0; i < 9; i++) Y.b.box(.9, .06, .26, 0xe9ecec, -77.7, .33 + i * .33, -9.6 - i * .26, { rough: .5 }); Y.b.add(S.cone(1.35, .9, 4), 0xd2372c, { p: [-77.7, 4.4, -12.6], r: [0, PI / 4, 0], rough: .7 });
    await rest();
    [[-88, -18, 0xd2372c], [-88, -13.5, 0x2468b0], [-88, 1.5, 0xe39a24], [-88, 6, 0x2f8f63], [-84, 3.6, 0xd2372c], [-80, 1, 0x2468b0], [-80, 6.5, 0xe39a24], [-105.6, -14, 0x2f8f63], [-105.6, -2, 0xd2372c], [-105.6, 5, 0x2468b0]].forEach(([x, z, hex], i) => {
      Y.b.cyl(.03, 2.4, 0xe9ecec, x, 1.2, z, { n: 7 }); for (let k = 0; k < 8; k++) Y.b.add(new T.ConeGeometry(1.45, .5, 1, 1, true, k * PI / 4, PI / 4).toNonIndexed(), k % 2 ? 0xf6f2e8 : hex, { p: [x, 2.42, z], rough: .85 }).add(new T.ConeGeometry(1.45, .5, 1, 1, true, k * PI / 4, PI / 4).toNonIndexed(), k % 2 ? 0xe6e2d8 : hex, { p: [x, 2.42, z], rough: .85, flip: true });
      for (const q of [-.75, .75]) Y.b.box(.62, .07, 1.35, i % 2 ? 0xf4f1e8 : 0x7fc4d6, x + q, .34, z + .1, { rough: .6 }).box(.62, .07, .62, i % 2 ? 0xf4f1e8 : 0x7fc4d6, x + q, .56, z - .80, { r: [.85, 0, 0], rough: .6 }).box(.5, .28, .06, 0xb9c0c4, x + q, .16, z + .6, STEEL).box(.5, .28, .06, 0xb9c0c4, x + q, .16, z - .4, STEEL);
    });
    await rest();
    for (const [x, z, a] of [[-104.6, -20.4, PI / 4], [-88.6, -20.4, -PI / 4], [-104.6, 11.8, PI * .75], [-88.6, 9.6, -PI * .75], [-76.0, -5.0, -PI / 2]]) {
      const c = cos(a), s = sin(a); // cột đèn pha chiếu xuống mặt bể
      Y.b.cyl(.06, 5.6, 0xdfe4e8, x, 2.8, z, { n: 9, ...STEEL }).box(.16, .10, .16, 0xb0a797, x, .05, z, SHADE);
      Y.b.at([x, 5.55, z], [0, a, 0], 1, b => { b.box(1.1, .06, .06, 0xb9c0c4, 0, 0, 0, STEEL); for (const q of [-.36, .36]) b.box(.40, .26, .10, 0x3a4047, q, .10, .10, { r: [.62, 0, 0], ...STEEL }).box(.34, .20, .02, 0xeef6ff, q, .062, .158, { r: [.62, 0, 0], rough: .2, glow: 4 }); });
      light(Y, { x: x + s * .5, y: 5.6, z: z + c * .5, power: 1.05, aim: [s * .75, -1, c * .75], spread: .6 });
    }
    // Dãy thay đồ mái tôn xanh, hàng rào quanh bể
    const bz = 19.6, BM = new T.Matrix4().makeRotationY(PI).setPosition(-91, 0, bz - 5);
    Y.b.at([-91, 0, bz - 5], [0, PI, 0], 1, b => { vk.body(Y, BM, 0, 26, 0, 3.3, 0, -5, cream, cream, cream, { eave: .6 }); vk.lean(Y, BM, { w: 27, z0: -5.4, z1: 1.7, y0: 4.3, y1: 3.2, hex: 0x2f7f9c }); for (let i = 0; i < 8; i++) { const q = -11.4 + i * 3.26; b.box(1.0, 2.1, .06, i % 2 ? 0x2f7fb0 : 0xd2577a, q, 1.05, .04, { rough: .5 }).box(1.3, .5, .05, 0x6f838b, q, 2.62, .03, GLASS); } for (let i = 0; i <= 6; i++) b.cyl(.07, 3.2, 0xe9ecec, -13 + i * 4.33, 1.6, 1.45, { n: 8 }); });
    signage.sign('BỂ BƠI', 4.4, 1.0, -91, 3.98, bz - 6.95, Y.G, '#1d6fa5', '#ffffff', PI, { density: 64 });
    await rest();
    for (let z = -21; z <= 13.6; z += 2.3) Y.b.rod([-74.4, 0, z], [-74.4, 1.9, z], .028, 0x2f7f86, { n: 5, ...STEEL }); for (const y of [.25, 1.0, 1.82]) Y.b.box(.035, .035, 34.8, 0x2f7f86, -74.4, y, -3.7, STEEL); for (let z = -21; z < 13.4; z += .29) Y.b.box(.014, 1.55, .014, 0x3a8f96, -74.4, 1.03, z, STEEL);
    await rest();
    [[-107.8, -19], [-107.8, -8], [-107.8, 11.6], [-87.8, 11.4], [-77, 10.4], [-76.6, -19.8]].forEach(([x, z], i) => (i % 2 ? areca(Y, x, z, 6.4 + i * .2) : tree(Y, x, z, .85, true)));

    // Nhà ven phố phía tây trường và xóm sau bể bơi
    await rest();
    row(Y, { from: -160, to: -75, at: 57.4, rot: 0, seed: 42, lite: true, floors: [2, 3, 3, 4] }); row(Y, { from: -112, to: -75, at: 26, rot: PI, seed: 48, lite: true, kinds: ['tube', 'villa', 'cottage'], yard: 2 });
    lane(Y, -115.6, -113.2, -22, 44); lane(Z, -115.6, -113.2, -76, -22);
    await rest();
    row(Z, { from: -72, to: -24, at: -119, rot: PI / 2, seed: 43, lite: true, kinds: ['villa', 'tube', 'cottage', 'thai'], yard: 2.6 });
    await rest();
    row(Y, { from: -20, to: 24, at: -119, rot: PI / 2, seed: 44, lite: true, kinds: ['tube', 'villa', 'tube', 'cottage'], yard: 2.4 });
    await rest();
    for (const [x, z, s] of [[-111.6, 22, 1.2], [-134, -60, 1.3], [-133, -30, 1.25], [-135, 2, 1.3], [-133, 20, 1.2], [-112, 5, 1.1]]) tree(z < -22 ? Z : Y, x, z, s);
    banana(Y, -112, 14, 1.2); banana(Z, -130, -45, 1.2); bamboo(Z, -133, -74, 1.4);
  }

  // ---------------------------------------------------------------------------
  // PHÍA ĐÔNG: xóm nhà ống, ao làng
  // ---------------------------------------------------------------------------
  await rest();
  {
    const Z = sector('e1', 0, 14), Y = sector('e2', 0, 14), at = z => z < -9 ? Z : Y;
    lane(Z, 70.6, 73.2, -76, -9, .03); lane(Y, 70.6, 73.2, -9, 39, .03);
    Z.ground(idM, 73.2, 119, -66, -8.4, 0xa39a88, 0, .7);
    lane(Z, 102.2, 104.6, -76, -8.4, .04); lane(Y, 73.2, 119, -8.4, -6, .04); lane(Y, 73.2, 119, 26, 28.2, .04);
    await rest();
    [-60, -34, -8, 18].forEach((z, i, a) => { pole(at(z), 70.1, z, 1); if (a[i + 1] !== undefined) for (const k of [-.3, .3]) wire(at(z), [70.1 + k, 6.1, z], [70.1 + k, 6.1, a[i + 1]]); });
    await rest();
    row(Z, { from: -64, to: -9.6, at: 76.6, rot: -PI / 2, seed: 51, yard: 2.4, floors: [2, 3, 3, 2, 4], depth: [9, 11.6], kinds: ['tube', 'tube', 'tube', 'villa'] });
    await rest();
    row(Z, { from: -64, to: -9.6, at: 100.6, rot: PI / 2, seed: 52, lite: true, depth: [9, 11], floors: [1, 2, 3, 3], kinds: ['tube', 'tube', 'cottage'], yard: 1.2 });
    await rest();
    row(Z, { from: -70, to: -9.6, at: 107, rot: -PI / 2, seed: 53, lite: true, yard: 1.8, kinds: ['tube', 'villa', 'tube', 'thai'] });
    await rest();
    row(Z, { from: -72, to: -12, at: 136, rot: PI / 2, seed: 54, lite: true, yard: 1.8, kinds: ['tube', 'villa', 'tube', 'cottage'] });
    await rest();
    row(Y, { from: 74.6, to: 116, at: 37.4, rot: 0, seed: 55, floors: [2, 3, 2, 3, 1], depth: [7.6, 9] });
    await rest();
    row(Y, { from: 118, to: 162, at: 37.4, rot: 0, seed: 56, lite: true });
    await rest();
    row(Y, { from: -4, to: 26, at: 120.5, rot: -PI / 2, seed: 57, lite: true, yard: 2.6, kinds: ['villa', 'thai', 'cottage'] });
    // Dải giữa tường rào và ngõ
    await rest();
    for (const [x, z, s] of [[68.4, -57, 1.15], [68.6, -45, 1.25], [68.3, -27, 1.05], [68.5, -14, 1.2], [68.4, 4, 1.25], [68.5, 13, 1.0], [68.6, 28, 1.2]]) tree(at(z), x, z, s);
    await rest();
    for (const [x, z, s] of [[68.5, -51, 1.05], [68.4, -36, 1.15], [68.5, -20, 1], [68.4, 21, 1.1], [68.6, 33.5, 1]]) banana(at(z), x, z, s);
    await rest();
    for (let i = 0; i < 21; i++) { const z = -63 + i * 4.7; shrub(at(z), 67.6 + (i * 3 % 4) * .35, z, .48 + (i % 3) * .14, i % 4 ? ['broad', 'hedge'] : ['yellow', 'hedge'], 12); }
    // Ao làng: bờ kè, bèo, sen, cầu ao, cây quanh bờ
    await rest();
    pond(Y, 95, 10, 17, 14);
    await rest();
    lotus(Y, 100, 110.5, 12, 22.5, mobile ? 40 : 95, 88); lotus(Y, 79, 85, -3, 3, mobile ? 10 : 24, 89);
    await rest();
    for (let i = 0; i < 60; i++) { const r = mulberry(900 + i); Y.crop.pad(79 + r() * 6 + (i % 3) * 2, .075, 19 + r() * 4.4, .2 + r() * .16, 2, r() * 6, (r() - .5) * .3); }
    reeds(Y, [[78.6, 14, 5], [111, 0, 5], [96, 23.4, 4], [104, -3.4, 4], [84, 23.4, 5]], 90);
    Y.b.at([77.4, 0, 6], [0, PI / 2, 0], 1, b => { b.box(1.5, .10, 3.4, 0x9a8a6c, 0, .42, 1.6, { rough: .95 }); for (const kx of [-.6, .6]) for (const kz of [.4, 3.0]) b.rod([kx, -.1, kz], [kx, .42, kz], .06, 0x7a6a50, { n: 6 }); });
    await rest();
    [[88, 6, .4], [88.8, 6.5, .7], [89.4, 5.4, .3], [90.6, 6.4, .6], [91, 5.2, .5], [98, -1, 2.6], [98.8, -1.6, 2.4]].forEach(([x, z, a], i) => duck(Y, x, z, a, i % 4 === 1 ? 0x8a7a62 : 0xf3f0e6));
    await rest();
    for (const [x, z, s] of [[77, -3.6, 1.15], [87, -4.6, 1.0], [101, -4.8, 1.25], [113, 2, 1.2], [113.2, 14, 1.1], [112, 24.6, 1.25], [92, 25, 1.0], [77, 24.4, 1.2], [76, 15.5, .95]]) tree(Y, x, z, s);
    areca(Y, 82.5, -4.4, 7.6); areca(Y, 106.5, 24.9, 7.2); areca(Y, 108, 25, 6.4); banana(Y, 76, 9.5, 1.15); banana(Y, 113, 8, 1.2); bamboo(Y, 113.4, 20, 1.25);
    await rest();
    for (const [x, z, s] of [[89, -68, 1.3], [119, -68, 1.2], [122, -40, 1.2], [122, -22, 1.25], [89.2, -7.2, .8], [138, 8, 1.3], [139, -38, 1.3]]) tree(at(z), x, z, s);
    areca(Z, 88.8, -30, 9); areca(Z, 89, -48, 9.5); banana(Z, 121.5, -56, 1.2);
  }

  // ---------------------------------------------------------------------------
  // SÁT TƯỜNG TRƯỜNG: khu nhà dân nam sân cỏ, ruộng tây bắc, vườn đông bắc
  // ---------------------------------------------------------------------------
  await rest();
  {
    const Z = sector('sw');
    Z.ground(idM, -110, -52.5, 11.2, 39, 0xa39a88, .012, .7);
    await rest();
    row(Z, { from: -109.4, to: -52.8, at: 37.4, rot: 0, seed: 41, kinds: ['tube'], depth: [9, 12], floors: [2, 2, 3, 1, 3] });
    await rest();
    row(Z, { from: -109.4, to: -52.8, at: 12.4, rot: PI, seed: 46, lite: true, kinds: ['tube', 'tube', 'villa'], depth: [8, 10], floors: [1, 2, 2, 3] });

    // Sau tường tây của sân sau: lùm cây rậm rồi tới bãi cỏ có vài khuôn mộ; sát lưới sân cỏ là hàng cau
    const W = sector('nw'), r = mulberry(6101);
    await rest();
    for (let i = 0; i < (mobile ? 20 : 36); i++) { const x = -44.6 - (i % 5) * 6.2 - r() * 2.6, z = -91 - (i * 7.3 % 56) + r() * 2; flora.broad(x, z, 1.15 + r() * .45, 6200 + i, { F: W.leaf, G: W.G, lod: .5, light: i % 3 === 0, tall: 1.2 + r() * .5 }); }
    await rest();
    for (let i = 0; i < 58; i++) { const x = -42.8 - r() * 32, z = -89 - r() * 58; shrub(W, x, z, .75 + r() * .75, i % 5 ? ['broad', 'hedge'] : ['broadLight', 'hedge'], 14); }
    await rest();
    for (const [x, z, s] of [[-47, -98, 1.2], [-62, -119, 1.3], [-50, -139, 1.25]]) bamboo(W, x, z, s);
    await rest();
    for (const [x, z, s] of [[-44, -108, 1.1], [-58, -92, 1.05], [-45, -129, 1.15], [-72, -104, 1.1]]) banana(W, x, z, s);
    await rest();
    for (let i = 0; i < 9; i++) areca(W, -105 + i * 5.7, -87.4 - (i % 2) * .7, 7.2 + (i * 5 % 4) * .4);
    await rest();
    for (const [x, z, s] of [[-84, -112, 1.2], [-97, -98, 1.15], [-110, -116, 1.3], [-92, -138, 1.25], [-112, -142, 1.2], [-115, -92, 1.15]]) tree(W, x, z, s);
    await rest();
    for (let i = 0; i < 24; i++) shrub(W, -80 - r() * 36, -92 - r() * 58, .4 + r() * .45, ['broad', 'hedge'], 9);
    lane(W, -118, -78, -127.2, -125.2, .04, 0xcfc8b8);
    await rest();
    for (const [x, z, w, d, c] of [[-90, -104, 9, 8, 0x8fa9b5], [-104, -107, 8, 7, 0xaeb3b0], [-86, -120, 8, 7, 0xd6d1c4], [-102, -134, 10, 8, 0xaeb3b0], [-84, -145, 9, 7, 0x8fa9b5]]) {
      W.ground(idM, x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0x9a9682, .02, .6);
      for (const [ww, dd, px, pz] of [[w, .18, x, z - d / 2], [.18, d, x - w / 2, z], [.18, d, x + w / 2, z], [w, .18, x, z + d / 2]]) W.b.box(ww, .72, dd, c, px, .36, pz, SHADE);
      for (const q of [-2.2, 0, 2.2]) W.b.box(1.3, .22, 2.3, 0xc7bfae, x + q, .11, z, SHADE).box(1.0, .38, 1.9, 0xd8d3c6, x + q, .40, z, SHADE).box(.86, 1.3, .36, 0xb9b5aa, x + q, .65, z - .9, SHADE).box(1.2, .22, .7, q ? 0xb2392c : 0x2f6fa8, x + q, 1.40, z - .9, { rough: .7 });
    }
    buffalo(W, -98, -120, 1.2);

    // Vườn cây và mấy nếp nhà phía sau lán xe
    const N = sector('ne0'), H = (x, z, rot, kind, w, d, o = {}) => vk.house(N, { x, z, rot, kind, w, d, floors: 2, yard: 2.2, gap: 2.2, sink: false, ...o });
    N.grass(56.6, 98, -155, -106.2, .012, [1.9, 1.0, 1.7]);
    H(72, -118, PI, 'cottage', 9, 7, { roof: 0xb5432b }); H(86, -121, PI, 'villa', 8.6, 8, { wall: 0xe9cf8d }); H(88, -140, -PI / 2, 'thai', 9, 8, { lite: true }); H(74, -143, 0, 'cottage', 9, 7, { lite: true });
    await rest();
    for (const [x, z, s] of [[59.5, -112, 1.25], [59.2, -124, 1.35], [60, -137, 1.2], [59.4, -149, 1.3], [66, -130, 1.15], [80, -109, 1.2], [94, -110, 1.25], [96, -131, 1.2], [79, -131, 1.1]]) tree(N, x, z, s);
    await rest();
    for (const [x, z, s] of [[63, -118, 1.1], [64.5, -143, 1.15], [82, -148, 1.1]]) banana(N, x, z, s);
    areca(N, 66.4, -111, 7.2); areca(N, 81, -115, 6.6); bamboo(N, 63.6, -152, 1.2);
    await rest();
    for (let i = 0; i < 16; i++) shrub(N, 58 + (i % 3) * .5, -108 - i * 2.9, .5 + (i % 4) * .13, i % 4 ? ['broad', 'hedge'] : ['yellow', 'hedge'], 12);
  }

  // ---------------------------------------------------------------------------
  // PHÍA NAM: hai lớp nhà sau dãy phố
  // ---------------------------------------------------------------------------
  [-108, -36, 36].forEach((x0, i) => {
    const Z = sector('s' + i, .03), x1 = x0 + 72, o = { from: x0 + .4, to: x1 - .4, lite: true };
    Z.ground(idM, x0, x1, 72.6, 121, 0xa39a88, .012, .75); lane(Z, x0, x1, 73.6, 76, .03); lane(Z, x0, x1, 101.8, 104.2, .03);
    row(Z, { ...o, at: 77.6, rot: PI, seed: 61 + i, depth: [9, 11], floors: [1, 2, 3, 3, 4, 2], alley: .12 });
    row(Z, { ...o, at: 100.6, rot: 0, seed: 71 + i, depth: [9, 10.8], floors: [2, 3, 3, 4, 1], alley: .12, kinds: ['tube', 'tube', 'tube', 'villa'] });
    row(Z, { ...o, at: 106.8, rot: PI, seed: 81 + i, yard: 2, kinds: ['villa', 'tube', 'cottage', 'thai', 'tube'], alley: .1 });
    for (let k = 0; k < 6; k++) { const x = x0 + 6 + k * 12 + sin(k * 5 + i) * 3; tree(Z, x, 89.2 + sin(k * 3) * .8, .95 + (k % 3) * .15); if (k % 2) areca(Z, x + 3, 89.4, 8 + (k % 3)); else tree(Z, x + 5, 119.5, 1.2); }
    pole(Z, x0 + 18, 73.2, 1); pole(Z, x0 + 50, 73.2, 1);
  });

  // ---------------------------------------------------------------------------
  // CHÂN TRỜI: nhà khối theo tám hướng, cây là ảnh đứng
  // ---------------------------------------------------------------------------
  const CZ = -50;      // tâm vòng chân trời: giữa khuôn viên
  const wedge = Array.from({ length: 8 }, (_, i) => ({ b: kit.Batch('far_' + i), walls: vk.Skin('farwall_' + i), tile: vk.Skin('fartile_' + i), ton: vk.Skin('farton_' + i) }));
  const wedgeOf = (x, z) => wedge[floor((atan2(z - CZ, x) / (2 * PI) + 1) * 8) % 8];
  const trees = [];
  // kind 0-3 cây lẻ 9,4 m, 4-5 rặng cây 26 x 13 m
  const plant = (x, z, kind, s, r) => { const l = .80 + r() * .32; trees.push({ x, z, kind, w: (kind < 4 ? 9.4 : 26) * s, h: (kind < 4 ? 9.4 : 13) * s * (.92 + r() * .16), c: [l * (.95 + r() * .14), l, l * (.86 + r() * .16)] }); };
  await rest();
  {
    const r = mulberry(2604), STEP = 15.5, inside = (x, z) => x > -181 && x < 155 && z > -258 && z < 124;
    const lump = (x, z) => .5 + .25 * sin(x * .021 + 1.3) + .25 * sin(z * .027 - x * .011 + .4);
    await rest();
    for (let gx = -300; gx <= 300; gx += STEP) for (let gz = CZ - 300; gz <= CZ + 300; gz += STEP) {
      const x = gx + (r() - .5) * 6, z = gz + (r() - .5) * 6, R = hypot(x, z - CZ);
      if (inside(x, z) || R > 296 || (abs(z - 46.5) < 13 && abs(x) > 116)) continue;
      const a = atan2(z - CZ, x), north = max(0, -sin(a)), dense = (.62 - .60 * north ** 1.4 - .20 * max(0, -cos(a))) * (.55 + .9 * lump(x, z)) + (R > 225 && north > .5 ? .30 : 0);
      if (r() < dense) {
        const tube = r() < .55, w = tube ? 4.6 + r() * 2 : 8 + r() * 3.4, d = tube ? 10 + r() * 3 : 7 + r() * 2, q = r(), top = tube ? (q < .5 ? 'flat' : q < .78 ? 'tile' : 'ton') : q < .72 ? 'tile' : 'ton';
        for (let k = 0, n = tube && r() < .7 ? 2 : 1; k < n; k++) vk.mini(wedgeOf(x, z), { x: x + k * (w + .1), z, rot: round(r() * 4) * PI / 2 + (r() - .5) * .2, w, d, floors: tube ? 2 + floor(r() * 3) : 1 + floor(r() * 2), wall: pick(r, vk.PAINT), roof: pick(r, top === 'tile' ? vk.TILES : vk.TON), top, r });
        if (r() < .75) plant(x + (r() - .5) * 13, z + 7.8 * (r() < .5 ? 1 : -1), r() < .62 ? floor(r() * 2) : 2 + floor(r() * 2), .72 + r() * .4, r);
      } else if (r() < .20 + .42 * (1 - north) + (R > 230 ? .25 : 0)) for (let k = 0, n = 1 + floor(r() * 2.4); k < n; k++) plant(x + (r() - .5) * 11, z + (r() - .5) * 11, r() < .60 ? floor(r() * 2) : 2 + floor(r() * 2), .78 + r() * .5, r);
    }
    // Vành cây khép kín chân trời
    await rest();
    for (const [R, n, s] of [[262, 58, .92], [288, 78, 1.08], [306, 88, 1.28]]) for (let i = 0; i < n; i++) { const a = (i + r() * .7) / n * PI * 2, x = cos(a) * R, z = sin(a) * R + CZ; if (abs(z - 46.5) < 9) continue; plant(x + (r() - .5) * 9, z + (r() - .5) * 9, 4 + floor(r() * 2), s * (.86 + r() * .3), r); }
    // Đường phố kéo dài về hai phía
    await rest();
    for (const k of [1, -1]) wedgeOf(k * 240, 46).walls.poly(idM, [[k * 160, .02, 53.5], [k * 330, .02, 53.5], [k * 330, .02, 39.5], [k * 160, .02, 39.5]], [0, 1, 0], rgb(0x56585a), () => [0, 0, 1, .2]);

    // Mốc xa: tháp chuông nhà thờ, cột viễn thông, bể nước, cột điện cao thế
    const b = kit.Batch('far_marks'), beam = (p, q, w, hex, o = SHADE) => b.add(forge.rod(p, q, w, 4), hex, o);
    b.at([150, 0, -290], [0, -.5, 0], 1, () => {
      for (const k of [-1, 1]) { b.box(6, 22, 6, 0xe6d6a8, k * 9, 11, 0, SHADE).box(6.8, .8, 6.8, 0xf4f0e6, k * 9, 14, 0, SHADE).box(6.8, .9, 6.8, 0xf4f0e6, k * 9, 22, 0, SHADE).box(2.2, 4, 6.3, 0x4b4a45, k * 9, 18, 0, SHADE).box(4.2, 5, 4.2, 0xe6d6a8, k * 9, 24.8, 0, SHADE).add(S.cone(3.6, 8, 8), 0x8f3526, { p: [k * 9, 31.2, 0], rough: .8 }).box(.3, 2.6, .3, 0xf4f0e6, k * 9, 36.2, 0).box(1.4, .3, .3, 0xf4f0e6, k * 9, 36.4, 0); }
      b.box(12.4, 15, 5, 0xe6d6a8, 0, 7.5, .4, SHADE).add(forge.prism([[-7, 0], [7, 0], [0, 7]], 5, .02, { seg: 1 }), 0xefe2bb, { p: [0, 15, .4] }).box(14, 12, 34, 0xe0cf9f, 0, 6, -19, SHADE).add(forge.prism([[-8, 0], [8, 0], [0, 6.4]], 35, .02, { seg: 1 }), 0x9c3f30, { p: [0, 12, -19] }).cyl(2.2, .3, 0x5a6d74, 0, 12, 3.0, { r: [PI / 2, 0, 0], n: 18, ...GLASS }).box(3, 6, .3, 0x4a3424, 0, 3, 3.0);
    });
    const mast = (x, z, H) => { const n = 11, P = (i, k) => { const q = 2.3 * (1 - i / n) + .45, a = k * PI / 2 + PI / 4; return [x + cos(a) * q, H * i / n, z + sin(a) * q]; }; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const hex = (i >> 1) % 2 ? 0xe9e9e4 : 0xc0392b; beam(P(i, k), P(i + 1, k), .13, hex); beam(P(i, k), P(i, k + 1), .08, hex); beam(P(i, k), P(i + 1, k + 1), .07, hex); } for (let k = 0; k < 3; k++) b.box(.5, 2.2, .3, 0xe9ecec, x + cos(k * 2.1) * 1.1, H - 3, z + sin(k * 2.1) * 1.1, { r: [0, -k * 2.1 + PI / 2, 0] }); b.rod([x, H, z], [x, H + 4, z], .07, 0xc0392b, { n: 4 }).ball(.34, 0xff3a28, x, H + 4.1, z, { a: 8, b: 6, glow: 4 }); };
    mast(-168, -276, 44); mast(206, 96, 40);
    b.at([-226, 0, -38], [0, 0, 0], 1, () => { for (let k = 0; k < 6; k++) b.rod([cos(k * PI / 3) * 3.4, 0, sin(k * PI / 3) * 3.4], [cos(k * PI / 3) * 2.4, 19, sin(k * PI / 3) * 2.4], .34, 0xc4bfb2, { n: 6 }); b.add(forge.lathe([[0, 0], [2.6, .3], [4.6, 2.8], [4.6, 6.2], [3.2, 7.8], [0, 8.4]], 20, { axis: 'y' }), 0xd8d4c8, { p: [0, 18.6, 0], rough: .8 }); });
    const pylon = (x, z) => { const c = 0x8d959b, P = (h, q, k) => { const a = k * PI / 2 + PI / 4; return [x + cos(a) * q, h, z + sin(a) * q]; }, lv = [[0, 3.6], [8, 2.6], [16, 1.7], [23, 1.1], [32, .5]]; for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) { beam(P(...lv[i], k), P(...lv[i + 1], k), .15, c); beam(P(...lv[i], k), P(...lv[i + 1], k + 1), .09, c); } for (const [h, w] of [[21, 7], [25.5, 5.6], [30, 4.4]]) for (const k of [-1, 1]) { beam([x, h + 1.1, z], [x + k * w, h, z], .13, c); beam([x, h - .5, z], [x + k * w, h, z], .11, c); b.cyl(.13, 1.6, 0x7a4a34, x + k * w, h - .9, z, { n: 6 }); } };
    const line = [[-262, -240], [-168, -262], [-74, -278], [20, -286], [114, -280], [208, -262]];
    line.forEach(([x, z], i) => { pylon(x, z); const n = line[i + 1]; if (!n) return; for (const [h, w] of [[19.4, 7], [23.9, 5.6]]) for (const k of [-1, 1]) { const P = []; for (let j = 0; j <= 8; j++) { const t = j / 8; P.push([x + k * w + (n[0] - x) * t, h - 3.4 * 4 * t * (1 - t), z + (n[1] - z) * t]); } b.tube(P, .055, 0x3a3f45, { seg: 9, n: 3 }); } });
    b.build(G, { cast: false, material: paint, raycast: false });
  }

  // Cây dạng ảnh: 1 lượt vẽ cho mọi cây xa, tự quay quanh trục đứng về phía mắt
  await rest();
  {
    const CELLS = [[0, 0, 256], [256, 0, 256], [512, 0, 256], [768, 0, 256], [0, 256, 512], [512, 256, 512]], quad = new T.PlaneGeometry(1, 1).translate(0, .5, 0);
    const mat = new T.MeshStandardMaterial({ map: textures.get('tree_far.webp', { repeat: false, alpha: 0, placeholder: 0x405a2c }), alphaTest: .42, alphaToCoverage: true, roughness: 1, metalness: 0 });
    mat.name = 'country_tree_far';
    chainOnBeforeCompile(mat, 'country-tree-far-v1', shader => {
      Object.assign(shader.uniforms, { uSunDir: sunDir, uSunCol: sunColor, uLeafNight: night });
      shader.vertexShader = 'attribute vec4 aCell;\n' + shader.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aCell.xy + uv * aCell.zw;')
        .replace('#include <beginnormal_vertex>', `vec3 tfEye = isOrthographic ? vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) : cameraPosition - instanceMatrix[3].xyz;
vec2 tfD = normalize(tfEye.xz + vec2(1e-4, 0.0));
vec3 tfR = vec3(tfD.y, 0.0, -tfD.x);
vec3 objectNormal = normalize(tfR * position.x * 1.5 + vec3(tfD.x, 0.0, tfD.y) * 0.55 + vec3(0.0, 0.35 + position.y * 0.75, 0.0));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(tfR.x * position.x, position.y, tfR.z * position.x);')
        // Ma trận chỉ giãn rộng/cao: normal đã ở hệ thế giới nên bỏ phép giãn của instance
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * objectNormal;');
      shader.fragmentShader = 'uniform vec3 uSunDir, uSunCol;\nuniform float uLeafNight;\n' + shader.fragmentShader.replace('#include <normal_fragment_begin>', straight).replace('#include <map_fragment>', keepAlpha)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.directDiffuse *= 0.80; reflectedLight.directSpecular *= 0.0; reflectedLight.indirectSpecular *= 0.10;
totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.08, 1.20, 0.42) * uSunCol * 0.05 * (1.0 - uLeafNight) + vec3(0.10, 0.155, 0.21) * uLeafNight);`);
    });
    haze(mat);
    const im = new T.InstancedMesh(quad, mat, trees.length), cell = new Float32Array(trees.length * 4), m = new T.Matrix4(), c = new T.Color(), q0 = new T.Quaternion();
    trees.forEach((t, i) => {
      const [cx, cy, cw] = CELLS[t.kind], pad = 1.5;
      cell.set([(cx + pad) / 1024, 1 - (cy + 256 - pad) / 512, (cw - pad * 2) / 1024, (256 - pad * 2) / 512], i * 4);
      im.setMatrixAt(i, m.compose(V(t.x, -.12, t.z), q0, V(t.w, t.h, t.w))); im.setColorAt(i, c.setRGB(...t.c));
    });
    quad.setAttribute('aCell', new T.InstancedBufferAttribute(cell, 4));
    im.name = 'country_trees_far'; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.userData.noRaycast = true;
    G.add(im);
  }

  // Đàn cò bay vòng trên ruộng: mọi chuyển động nằm trong vertex shader
  const flock = (() => {
    const g = new T.BufferGeometry(), W = [[0, 0, .10], [0, 0, -.16], [.42, 0, .02], [.42, 0, -.17], [.86, 0, -.16]], P = [], F = [];
    for (const k of [1, -1]) { const v = ([x, y, z]) => [x * k, y, z]; for (const [a, b, c] of [[0, 1, 2], [1, 3, 2], [2, 3, 4]]) for (const i of [a, b, c]) { P.push(...v(W[i])); F.push(W[i][0] / .86); } }
    for (const [a, b, c] of [[[0, .05, .34], [-.055, 0, 0], [.055, 0, 0]], [[0, .02, -.34], [.055, 0, 0], [-.055, 0, 0]], [[0, .05, .34], [0, -.05, 0], [0, .06, 0]], [[0, .02, -.34], [0, .06, 0], [0, -.05, 0]]]) { P.push(...a, ...b, ...c); F.push(0, 0, 0); }
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aTip', new T.Float32BufferAttribute(F, 1));
    const mat = new T.MeshStandardMaterial({ color: 0xf6f6f0, roughness: .9, side: T.DoubleSide }); mat.name = 'country_flock';
    chainOnBeforeCompile(mat, 'country-flock-v1', shader => {
      shader.uniforms.uWind = windTime;
      shader.vertexShader = 'uniform float uWind;\nattribute float aTip;\nattribute vec4 aBird;\n' + shader.vertexShader.replace('#include <begin_vertex>', `float flA = uWind * 5.2 / aBird.y + aBird.x, flF = sin(uWind * (6.6 + aBird.x * 0.13) + aBird.x * 9.0);
float flGlide = smoothstep(-0.2, 0.7, sin(uWind * 0.6 + aBird.x * 2.0));
vec3 transformed = position; transformed.y += aTip * (0.10 + 0.42 * flF * flGlide + 0.06 * aTip);
{
  float r = flA + 1.5708; // hướng bay tiếp tuyến với vòng tròn
  vec3 q = vec3(transformed.x, transformed.y, transformed.z); q.y += q.x * 0.22;
  vec2 f = vec2(-sin(flA), cos(flA));
  transformed = vec3(f.y * q.x + f.x * q.z, q.y, -f.x * q.x + f.y * q.z);
  transformed += vec3(cos(flA) * aBird.y, aBird.z + sin(uWind * 0.35 + aBird.x) * 1.4, sin(flA) * aBird.y * 0.62);
}`);
    });
    haze(mat);
    const n = mobile ? 7 : 15, im = new T.InstancedMesh(g, mat, n), r = mulberry(12), at = new Float32Array(n * 4), m = new T.Matrix4();
    for (let i = 0; i < n; i++) { const flockB = i > n * .6; at.set([(flockB ? 2.4 : 0) + i * .075 + r() * .06, (flockB ? 34 : 46) + (i % 3) * 1.7, (flockB ? 13 : 17) + r() * 2.5, 0], i * 4); im.setMatrixAt(i, m.makeTranslation(-22, 0, -190)); }
    g.setAttribute('aBird', new T.InstancedBufferAttribute(at, 4));
    im.name = 'country_flock'; im.frustumCulled = false; im.userData.noRaycast = true; G.add(im);
    return im;
  })();

  // ---------------------------------------------------------------------------
  // GHÉP
  // ---------------------------------------------------------------------------
  const quiet = { cast: false, raycast: false };
  for (const Z of sectors) {
    await rest();
    Z.b.build(Z.root, { ...quiet, material: paint });
    // Khối nhà đổ bóng (vài nghìn tam giác), chi tiết nhỏ thì không
    Z.walls.build(Z.root, wallMat, { cast: !mobile, raycast: false }); Z.tile.build(Z.root, tileMat, { cast: !mobile, raycast: false }); Z.ton.build(Z.root, tonMat, { cast: !mobile, raycast: false });
    Z.turf.build(Z.root, turfMat, quiet); Z.paddy.build(Z.root, paddyMat, quiet); Z.crop.build(Z.root);
  }
  for (const Z of wedge) { await rest(); Z.b.build(G, { ...quiet, material: paint }); Z.walls.build(G, wallMat, quiet); Z.tile.build(G, tileMat, quiet); Z.ton.build(G, tonMat, quiet); }

  return {
    group: G, lamps, haze,
    // real: trời thật đang bật; ngược lại sương lấy màu sương của cảnh
    update(real, nightAmt) { hazeU.uHazeReal.value = real ? 1 : 0; flock.visible = nightAmt < .35; }
  };
}

// Nền đồng ruộng tới tận chân trời: sát trường là cỏ, ra xa chia thửa nhiều màu theo mùa lúa.
export function countryGround(material) {
  return chainOnBeforeCompile(material, 'country-ground-v1', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 cgP = vCampusWorld.xz;
  float cgK = smoothstep(0.0, 9.0, max(max(-179.0 - cgP.x, cgP.x - 153.0), max(-cgP.y - 255.0, cgP.y - 121.0)));
  if (cgK > 0.0) {
    vec2 cgQ = mat2(0.985, 0.174, -0.174, 0.985) * cgP / vec2(29.0, 47.0), cgI = floor(cgQ), cgF = abs(fract(cgQ) - 0.5) * vec2(29.0, 47.0);
    float cgH = campusHash(cgI + 3.7), cgN = campusNoise(cgP * 0.35) * 0.5 + campusNoise(cgP * vec2(0.09, 1.1)) * 0.5;
    vec3 cgC = cgH < 0.30 ? vec3(0.095, 0.200, 0.032) : cgH < 0.55 ? vec3(0.150, 0.255, 0.045) : cgH < 0.74 ? vec3(0.270, 0.245, 0.050) : cgH < 0.86 ? vec3(0.330, 0.235, 0.060) : vec3(0.150, 0.118, 0.062);
    float cgE = 1.0 - smoothstep(0.35, 0.95, min(14.5 - cgF.x, 23.5 - cgF.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(cgC * (0.80 + 0.42 * cgN), vec3(0.120, 0.150, 0.050), cgE), cgK);
  }
}`);
  });
}
