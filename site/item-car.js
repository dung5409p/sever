// =============================================================================
// ITEM CAR - Lamborghini Aventador: thân đo theo ảnh xe thật, khoang lái, cánh gió dựng từ tools/art/supercar
//   sơn metallic phủ bóng | carbon | lưới lục giác | kính khói | LED định vị chữ Y
//   Nửa thân được lưu một lần rồi soi gương lúc tải; bốn bánh quay riêng.
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { createModelBank } from '/model-bank.js';
import { loadPicture } from '/texture-bank.js';

// Màu gốc của sơn: đậm hơn màu tên gọi vì nắng và lớp bóng làm nhạt đi
const COAT = { 0xf5b800: 0xf3bd00, 0xd91e26: 0xa80410, 0x52c41a: 0x2f9a08, 0x1b1f28: 0x12151c, 0xf2f5fa: 0xe4e8ef };
// Lốp trước 255/30 R20, sau 355/25 R21, trục cách nhau 2,70 m: [x tâm, y, z, bán kính, bề rộng, bánh lái]
const HUB = [0.255, 0.3305];                  // bánh mẫu trong GLB: bề rộng, bán kính
const WHEELS = [1, -1].flatMap(s => [[s * 0.8575, 0.3305, 1.200, 0.3305, 0.255, true], [s * 0.8445, 0.3545, -1.500, 0.3545, 0.335, false]]);
const WEAVE = 5 * 15, HOLES = 5 / 0.030, FLAT = 0.66;      // toạ độ ảnh trong GLB trải 5 m; ô lưới rộng 3 cm, dẹt

export function createCarBuilder(T, models) {
  const { forge: F, M } = models;
  const { surface, once } = F;
  let shell = null;

  // Nửa thân -> cả thân
  function whole(g) {
    const out = new T.BufferGeometry(), n = g.attributes.position.count, ix = g.index.array, idx = new Uint32Array(ix.length * 2);
    for (const [name, a] of Object.entries(g.attributes)) {
      const k = name === 'uv' ? 2 : 3, data = new Float32Array(n * 2 * k), get = [(i) => a.getX(i), (i) => a.getY(i), (i) => a.getZ(i)], flip = name === 'position' || name === 'normal';
      for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) { const v = get[c](i); data[i * k + c] = v; data[(n + i) * k + c] = flip && c === 0 ? -v : v; }
      out.setAttribute(name, new T.BufferAttribute(data, k));
    }
    idx.set(ix);
    for (let i = 0; i < ix.length; i += 3) { idx[ix.length + i] = ix[i] + n; idx[ix.length + i + 1] = ix[i + 2] + n; idx[ix.length + i + 2] = ix[i + 1] + n; }
    out.setIndex(new T.BufferAttribute(n * 2 < 65536 ? new Uint16Array(idx) : idx, 1));
    return out;
  }
  const tiled = (g, k) => { const a = g.attributes.uv.array; for (let i = 0; i < a.length; i++) a[i] *= k; return g; };

  // Lưới tản nhiệt lục giác: một ô lặp được, sáng ở gờ, tối ở lỗ
  const honeycomb = () => once('car.honeycomb', () => {
    const W = 128, H = 222, c = F.canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#41444c'; g.fillRect(0, 0, W, H);
    for (const [x, y] of [[0, 0], [W, 0], [W / 2, H / 2], [0, H], [W, H]]) {
      for (const [r, tone] of [[68, '#1b1c20'], [58, '#070809'], [48, '#020203']]) {
        g.fillStyle = tone; g.beginPath();
        for (let i = 0; i < 6; i++) { const a = (i + .5) * Math.PI / 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
        g.fill();
      }
    }
    const t = F.texture(c, { repeat: true });
    return t;
  });

  // Hốc khuất trời thì không soi bóng trời
  const hollow = (s, open) => { s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>\n{ float carOpen = ${open};\nreflectedLight.indirectSpecular *= carOpen;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= carOpen;\n#endif\n}`); };
  // Chi tiết phụ: màu, độ nhám và độ khuất nằm trong đỉnh, cả cụm vẽ một lượt
  const mixed = name => once('m.' + name, () => {
    const m = surface(name, null, { vertexColors: true });
    return chainOnBeforeCompile(m, 'car-mixed-v2', s => {
      s.vertexShader = 'attribute vec4 aPbr;\nvarying vec3 vCarPbr;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvCarPbr = aPbr.xyz;');
      hollow(s, '1.0 - .9 * vCarPbr.z');
      s.fragmentShader = 'varying vec3 vCarPbr;\n' + s.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vCarPbr.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vCarPbr.y;\n#ifndef USE_ENVMAP\nmetalnessFactor *= .3;\n#endif');
    });
  });
  const mats = {
    glass: () => once('m.carglass', () => surface('carglass', null, { physical: true, color: 0x0a0f15, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.76, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1 })),
    lens: () => once('m.lampglass', () => surface('lampglass', null, { physical: true, color: 0xdfe9f2, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false })),
    mesh: () => once('m.carmesh', () => surface('carmesh', null, { map: honeycomb(), roughness: 0.55, metalness: 0.3 })),
    carbon: () => once('m.carcarbon', () => chainOnBeforeCompile(surface('carcarbon', F.maps.carbon(), { physical: true, normal: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.09, vertexColors: true, envMapIntensity: 0.6 }), 'car-carbon-v1', s => hollow(s, 'vColor.r * vColor.r'))),
    trim: () => mixed('car_trim'), room: () => mixed('car_room'),
    decal: () => once('m.cardecal', () => surface('cardecal', null, { map: shell.decal, roughness: 0.34, metalness: 0.1 }))
  };

  const bank = createModelBank(T);
  let job = null;
  // Hình và hai tấm ảnh về đủ mới lắp, nên không có khung nào xe trần trụi
  function load() {
    return job ??= Promise.all([
      bank.load('supercar.glb'),
      loadPicture(T, 'supercar_m.webp', { aniso: 8 }), loadPicture(T, 'supercar_d.webp', { aniso: 8, color: true })
    ]).then(([parts, mask, decal]) => {
      const g = {};
      for (const [name, geo] of parts) g[name.replace('_h', '')] = name.endsWith('_h') ? whole(geo) : geo;
      tiled(g.carbon, WEAVE);
      const holes = g.mesh.attributes.uv.array;
      for (let i = 0; i < holes.length; i += 2) { holes[i] *= HOLES; holes[i + 1] *= HOLES / 1.734 / FLAT; }
      return shell = { g, mask, decal };
    });
  }

  function paintMaterial() {
    const m = new T.MeshPhysicalMaterial({ metalness: 0.16, roughness: 0.30, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.85, aoMap: shell.mask, name: 'car_paint' });
    chainOnBeforeCompile(m, 'car-paint-v4', s => {          // mặt nạ: nửa trên là độ hở trời, tụt về đen ở khe ghép tấm
      s.fragmentShader = s.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat carMask = 2.0 * texture2D(aoMap, vAoMapUv).r, carGap = 1.0 - min(carMask, 1.0);\ndiffuseColor.rgb *= 1.0 - .96 * carGap;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .85, carGap);\nmetalnessFactor *= 1.0 - .75 * carGap;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - carGap;')
        .replace('#include <aomap_fragment>', T.ShaderChunk.aomap_fragment.replace(/float ambientOcclusion =[^;]*;/, 'float ambientOcclusion = clamp(carMask - 1.0, 0.0, 1.0);'));
    });
    return m;
  }

  function build(hex) {
    const group = new T.Group(), chassis = new T.Group(), steer = [], spins = [];
    group.name = 'sports_car';
    group.add(chassis);
    // Đèn của từng xe bật tắt riêng
    const lamp = (name, color, emissive) => surface(name, null, { color, emissive, roughness: 0.25, metalness: 0, emissiveIntensity: 0.4 });
    const front = lamp('car_drl', 0xdde6f0, 0xe8f2ff), rear = lamp('car_tail', 0x5a0a0c, 0xff1a14), beam = lamp('car_beam', 0x0b0e13, 0xf4f8ff);
    beam.roughness = 0.06;
    let paint = null;
    const hubs = WHEELS.map(([x, y, z, r, w, turns]) => {
      const pivot = new T.Group(), spin = new T.Group();
      pivot.position.set(x, y, z);
      pivot.add(once(`car.brake${r}`, () => models.brake(r)).clone(true), spin);
      group.add(pivot);
      if (turns) steer.push(pivot);
      spins.push({ node: spin, r });
      return { spin, side: x > 0 ? 0 : Math.PI, scale: [w / HUB[0], r / HUB[1], r / HUB[1]] };
    });
    function setColor(next) {
      hex = next;
      if (!paint) return;
      paint.color.setHex(COAT[hex] ?? hex);
    }
    function setLamps(on) { front.emissiveIntensity = on ? 5.5 : 1.1; rear.emissiveIntensity = on ? 3.6 : 0.8; beam.emissiveIntensity = on ? 7 : 0; }
    // Lắp thân khi mô hình đã về
    function dressUp() {
      if (paint) return;
      const { g } = shell;
      paint = paintMaterial();
      setColor(hex);
      const add = (name, geo, mat, { cast = false, receive = true, order = 0 } = {}) => { const m = new T.Mesh(geo, mat); m.name = 'car_' + name; m.castShadow = cast; m.receiveShadow = receive; m.renderOrder = order; chassis.add(m); };
      add('body', g.paint, paint, { cast: true }); add('mirrors', g.mirror, paint, { cast: true });
      add('trim', g.trim, mats.trim(), { cast: true }); add('carbon', g.carbon, mats.carbon(), { cast: true }); add('mesh', g.mesh, mats.mesh());
      add('room', g.inside, mats.room()); add('drl', g.white, front, { receive: false }); add('beam', g.eye, beam, { receive: false }); add('tail', g.red, rear, { receive: false });
      add('plate', g.plate, mats.decal()); add('badge', g.badge, mats.decal());
      for (const h of hubs) { const m = new T.Mesh(g.wheel, mats.trim()); m.name = 'car_wheel'; m.rotation.y = h.side; m.scale.set(...h.scale); m.castShadow = m.receiveShadow = true; h.spin.add(m); }
      add('glass', g.glass, mats.glass(), { cast: true, order: 1 }); add('lens', g.lens, mats.lens(), { order: 2 });
    }
    setLamps(false);
    return { group, chassis, steer, spins, setColor, setLamps, dressUp };
  }
  return { build, load };
}
