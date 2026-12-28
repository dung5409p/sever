// =============================================================================
// VEHICLES - ô tô, xe ga, xe số đỗ quanh trường, dựng bằng Blender
//   Ba dáng ô tô dùng chung một atlas và một chương trình shader. Kênh alpha của ảnh màu là mặt nạ
//   sơn: chỉ phần tôn nhận màu riêng của từng xe và lớp dầu bóng, còn kính, đèn, nhựa, lốp giữ nguyên.
//   Xe hai bánh dùng vật liệu sơn chung của world-kit, tách vỏ (nhuộm màu) và máy.
//   Biển số vẽ lúc chạy nên mỗi xe một số. Gốc ở mặt đất giữa hai trục, +Z là đầu xe.
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { mulberry } from '/item-forge-core.js';

// Tâm biển số [cao, dọc xe, độ ngửa] và vệt tối dưới gầm [rộng, dài]
const CARS = {
  sedan: { front: [0.5449, 2.1564, -0.018], rear: [0.8720, -2.2361, 0.002], foot: [1.98, 4.62] },
  suv: { front: [0.6216, 2.2480, -0.059], rear: [0.8940, -2.2886, 0.139], foot: [2.10, 4.78] },
  hatch: { front: [0.5450, 1.8095, -0.005], rear: [0.8016, -1.7483, 0.221], foot: [1.84, 3.76] }
};
const BIKES = {
  scooter: { rear: [0.5781, -1.0238, 0.235], foot: [0.62, 2.05] },
  motorbike: { rear: [0.5809, -1.0329, 0.225], foot: [0.60, 2.05] }
};

export function createVehicles(T, { models, textures, kit, mobile = false }) {
  const rnd = mulberry(1717), up = new T.Vector3(0, 1, 0);

  // Ô tô: điện thoại dùng ảnh 1K, bỏ ảnh gồ ghề và lớp dầu bóng
  const flat = { repeat: false, color: false }, orm = textures.get('vehicle_orm.webp', { ...flat, placeholder: 0xff8040 });
  const spec = {
    map: textures.get(mobile ? 'vehicle_albedo_1k.webp' : 'vehicle_albedo.webp', { repeat: false, placeholder: 0xffffff }),
    normalMap: mobile ? null : textures.get('vehicle_normal.webp', { ...flat, placeholder: 0x8080ff }),
    aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1
  };
  const paint = mobile ? new T.MeshStandardMaterial(spec) : new T.MeshPhysicalMaterial({ ...spec, clearcoat: 1, clearcoatRoughness: 0.04 });
  paint.name = 'vehicle';
  chainOnBeforeCompile(paint, 'vehicle-paint-v1', shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
float vehiclePaint = sampledDiffuseColor.a;
diffuseColor.a = opacity;`)
      .replace('#include <color_fragment>', `#ifdef USE_COLOR
diffuseColor.rgb *= mix(vec3(1.0), vColor, vehiclePaint);
#endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= vehiclePaint;
#endif`);
  });

  // Vệt tối dưới gầm: chỗ đường không bao giờ thấy trời, kể cả khi bóng nắng không phủ tới
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = c.getContext('2d'), img = x.createImageData(64, 128), ramp = (v, w) => { const t = Math.min(1, Math.max(0, (1 - v) / w)); return t * t * (3 - 2 * t); };
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) img.data[(j * 64 + i) * 4 + 3] = 235 * ramp(Math.abs(i / 63 * 2 - 1), 0.36) * ramp(Math.abs(j / 127 * 2 - 1), 0.19);
  x.putImageData(img, 0, 0);
  const shadeMap = new T.CanvasTexture(c), shadeOf = opacity => {
    const m = new T.MeshBasicMaterial({ map: shadeMap, color: 0x000000, transparent: true, depthWrite: false, opacity, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.name = 'vehicle_shade'; return m;
  };
  const shade = { car: shadeOf(0.74), bike: shadeOf(0.42) }, quad = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  const pose = (o, lean = 0) => new T.Matrix4().compose(new T.Vector3(o.x, o.y ?? 0, o.z), new T.Quaternion().setFromEuler(new T.Euler(0, o.rotY ?? 0, lean, 'YXZ')), new T.Vector3(1, 1, 1));
  function ground(parent, list, sizes, material) {
    const m = new T.InstancedMesh(quad, material, list.length), q = new T.Quaternion();
    list.forEach((o, i) => { const [w, l] = sizes[o.type].foot; m.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(o.x, (o.y ?? 0) + 0.012, o.z), q.setFromAxisAngle(up, o.rotY ?? 0), new T.Vector3(w, 1, l))); });
    m.name = 'vehicle_shade'; m.renderOrder = 1; m.userData.noRaycast = true; m.computeBoundingSphere();
    parent.add(m);
  }

  // ---------------------------------------------------------------------------
  // BIỂN SỐ: nền trắng chữ đen, chữ hẹp như biển dập thật
  // ---------------------------------------------------------------------------
  const digits = n => String(Math.floor(rnd() * 10 ** n)).padStart(n, '0');
  const narrow = (g, text, cx, cy, px, wide) => {
    g.save(); g.translate(cx, cy); g.scale(0.78, 1);
    kit.fitText(g, text, 0, 0, wide / 0.78, px, { weight: 700, fill: '#14161b' }); g.restore();
  };
  function board(g, W, H, lines) {
    g.fillStyle = '#eceeea'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#1b1d22'; g.lineWidth = Math.max(1, H * 0.028); g.strokeRect(H * 0.05, H * 0.05, W - H * 0.10, H - H * 0.10);
    if (lines.length === 1) narrow(g, lines[0], W / 2, H * 0.53, H * 0.80, W * 0.92);
    else { narrow(g, lines[0], W / 2, H * 0.31, H * 0.42, W * 0.80); narrow(g, lines[1], W / 2, H * 0.71, H * 0.48, W * 0.90); }
  }
  const basis = new T.Matrix4();
  function plate(signs, parent, m, [y, z, tilt], w, h, lines, front) {
    const k = front ? 1 : -1, s = Math.sin(tilt), co = Math.cos(tilt);
    basis.makeBasis(new T.Vector3(k, 0, 0), new T.Vector3(0, co, -k * s), new T.Vector3(0, s, k * co)).setPosition(0, y, z);
    signs.panel('bs_' + lines.join(''), w, h, (g, W, H) => board(g, W, H, lines), parent, m.clone().multiply(basis), undefined, 480);
  }

  // list = [{type, x, z, y, rotY, hex}]; near: bãi xe gọn một chỗ, đứng xa hơn từng ấy mét thì cả bãi đổi sang bản gọn
  function cars(parent, list, { cast = true, signs = null, near = 0 } = {}) {
    const mid = near ? list.reduce((v, o) => v.add(new T.Vector3(o.x, 0, o.z)), new T.Vector3()).divideScalar(list.length) : new T.Vector3();
    const fill = (into, suffix) => {
      for (const type of Object.keys(CARS)) {
        const own = list.filter(o => o.type === type);
        if (own.length) into.add(models.instances('cars.glb', type + suffix, paint, own.map(o => pose({ ...o, x: o.x - mid.x, z: o.z - mid.z })), { cast, colors: own.map(o => new T.Color(o.hex)) }));
      }
      return into;
    };
    if (near && !mobile) { const node = new T.LOD(); node.addLevel(fill(new T.Group(), ''), 0); node.addLevel(fill(new T.Group(), '_far'), near); node.position.copy(mid); parent.add(node); }
    else { const node = near ? new T.Group() : parent; fill(node, mobile ? '_far' : ''); if (near) { node.position.copy(mid); parent.add(node); } }
    ground(parent, list, CARS, shade.car);
    if (signs) for (const o of list) {
      const series = '17A', number = `${digits(3)}.${digits(2)}`, m = pose(o), D = CARS[o.type];
      plate(signs, parent, m, D.front, 0.455, 0.102, [`${series}-${number}`], true);
      plate(signs, parent, m, D.rear, 0.316, o.type === 'sedan' ? 0.128 : 0.153, [series, number], false);
    }
  }

  // Cụm xe hai bánh: đứng gần thấy bản đủ chi tiết, ở xa đổi sang bản gọn, quá `hide` mét (đã khuất sau nhà, dưới mái lán) thì thôi vẽ
  function bikes(parent, list, { cast = false, signs = null, cell = 9, near = 13, hide = 0 } = {}) {
    const groups = new Map();
    for (const o of list) {
      const key = [o.type, Math.floor(o.x / cell), Math.floor(o.z / cell)].join(':');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    for (const own of groups.values()) {
      const mid = own.reduce((v, o) => v.add(new T.Vector3(o.x, 0, o.z)), new T.Vector3()).divideScalar(own.length), type = own[0].type;
      const at = own.map(o => pose({ ...o, x: o.x - mid.x, z: o.z - mid.z }, -(o.lean ?? 0.10))), colors = own.map(o => new T.Color(o.hex));
      const level = suffix => {
        const g = new T.Group();
        g.add(models.instances('bikes.glb', `${type}_paint${suffix}`, kit.paint, at, { cast, painted: true, colors }), models.instances('bikes.glb', `${type}_mech${suffix}`, kit.paint, at, { cast, painted: true }));
        g.children.forEach(m => { m.userData.noRaycast = true; });
        return g;
      };
      const node = mobile && !hide ? level('_far') : new T.LOD();
      if (node.isLOD) { if (!mobile) node.addLevel(level(''), 0); node.addLevel(level('_far'), mobile ? 0 : near); if (hide) node.addLevel(new T.Group(), hide); }
      node.position.copy(mid); parent.add(node);
    }
    if (list.length) ground(parent, list, BIKES, shade.bike);
    if (signs) list.forEach((o, i) => {
      // Hai mươi tám số luân phiên là đủ để không thấy trùng cạnh nhau
      const k = i % 28, r = mulberry(400 + k), d = n => String(Math.floor(r() * 10 ** n)).padStart(n, '0');
      plate(signs, parent, pose(o, -(o.lean ?? 0.10)), BIKES[o.type].rear, 0.182, 0.132, [`17-B${1 + k % 9}`, `${d(3)}.${d(2)}`], false);
    });
  }

  return { cars, bikes, paint };
}
