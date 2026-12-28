// =============================================================================
// STUDENT MODEL - thân người, tóc, quần áo của học sinh, dựng và phủ vải mô phỏng bằng Blender
//   - mỗi bộ đồng phục là MỘT lưới bọc xương, một lần vẽ; màu lấy từ bảng màu theo từng phần
//     (áo, quần, giày, thắt lưng...), nếp vải + bóng khe nằm trong ảnh _n, hoạ tiết trong ảnh _m
//   - da (đầu, cổ, tay) là một lưới nữa, mặt vẽ trên canvas (student-face.js); ngón tay có xương
//   - tóc là từng lọn chồng nhau, mỗi đỉnh nhớ hướng sợi nên vệt sáng chạy ngang mái tóc
//   - xương là các khớp sẵn có của character.js; bốn "vạt" theo đùi giữ tà áo không xuyên chân
//   - kiểu "người thật" (student-real.js) dùng chung mọi thứ ở đây, chỉ khác số đo khớp, lưới đầu tay và tóc
// Bộ nào chưa ai mặc thì chưa tải; trong lúc chờ, nhân vật mặc tạm sơ mi cùng màu.
// =============================================================================
import {createModelBank} from '/model-bank.js';
import {loadPicture} from '/texture-bank.js';
import {chainOnBeforeCompile} from '/campus-shader.js';
import {faceTexture} from '/student-face.js';
import {createRealStudent, BUILD} from '/student-real.js';

// Thứ tự xương trong tệp mô hình, xương cha và vị trí so với cha lúc dựng (thân nam)
const RIG = [
  ['pelvis', '', 0, .69935, 0], ['torso', 'pelvis', 0, 0, 0], ['head', 'torso', 0, .46913, 0],
  ['arm_r', 'torso', -.15652, .34364, 0], ['fore_r', 'arm_r', 0, -.19273, 0], ['hand_r', 'fore_r', 0, -.21534, 0],
  ['arm_l', 'torso', .15652, .34364, 0], ['fore_l', 'arm_l', 0, -.19273, 0], ['hand_l', 'fore_l', 0, -.21534, 0],
  ['thigh_r', 'pelvis', -.065462, 0, 0], ['calf_r', 'thigh_r', 0, -.35372, 0], ['foot_r', 'calf_r', 0, -.29698, 0],
  ['thigh_l', 'pelvis', .065462, 0, 0], ['calf_l', 'thigh_l', 0, -.35372, 0], ['foot_l', 'calf_l', 0, -.29698, 0],
  ['flap_fr', 'pelvis', -.065462, 0, 0], ['flap_fl', 'pelvis', .065462, 0, 0], ['flap_br', 'pelvis', -.065462, 0, 0], ['flap_bl', 'pelvis', .065462, 0, 0],
  ['hair', 'head', 0, .26, -.14],
  ...['r', 'l'].flatMap(k => { const s = k === 'r' ? -1 : 1; return [
    ['fin1_' + k, 'hand_' + k, -.0005 * s, -.0372, 0], ['fin2_' + k, 'fin1_' + k, -.0073 * s, -.0194, 0], ['fin3_' + k, 'fin2_' + k, -.0104 * s, -.0101, 0],
    ['thu1_' + k, 'hand_' + k, .001 * s, -.0100, .0175], ['thu2_' + k, 'thu1_' + k, -.0022 * s, -.0124, .0187]]; }),
  ...['fr', 'fl', 'br', 'bl'].map(k => ['hem_' + k, 'flap_' + k, 0, -.35372, 0])
];
export const BONES = RIG.map(r => r[0]);
// Khung của người thật: vai, cổ, ngón tay theo số đo riêng, các đốt còn lại giữ nguyên
function rigOf(g){
  const b = BUILD[g];
  if(!b) return RIG;
  return RIG.map(([name, parent, x, y, z]) => {
    const s = name.endsWith('_r') ? -1 : 1, part = name.slice(0, -2), put = ([a, h, d]) => [name, parent, a * s, h, d];
    if(name === 'head') return [name, parent, ...b.head];
    if(name === 'hair') return [name, parent, ...b.hair];
    if(part === 'arm') return put([b.shoulder, y, 0]);
    if(part.startsWith('fin')) return put(b.fin[part[3] - 1]);
    if(part.startsWith('thu')) return put(b.thu[part[3] - 1]);
    return [name, parent, x, y, z];
  });
}
const HEAD_SCALE = .94;
// Tư thế lúc dựng: tay dang 22°, chân dang 5°, khuỷu hơi gập 6°
const DEG = Math.PI / 180, ARM = 22 * DEG, LEG = 5 * DEG, BEND = -6 * DEG;
const BIND = {arm_r:[0, 0, -ARM], arm_l:[0, 0, ARM], fore_r:[BEND, 0, 0], fore_l:[BEND, 0, 0], thigh_r:[0, 0, -LEG], thigh_l:[0, 0, LEG]};

export const FITS = ['shirt', 'jacket', 'sport', 'hoodie', 'aodai', 'vest'];
const BARE_ARMS = new Set(['sport']);
const SLOTS = 12;
// Phụ kiện là một lưới nữa, cùng chất liệu với quần áo: tệp và màu từng phần
const EXTRAS = {
  glasses:{file:'glasses', slots:{3:['#161a25', .24], 4:['#dcb868', .26]}},
  cap:{file:'cap', trim:'#f4f5f7', slots:{0:['#24539c', .74], 9:['#fbfaf4', .70]}},
  headphones:{file:'phones', glow:1.6, slots:{2:['#39455a', .82], 3:['#1b2233', .32], 4:['#cfd4dc', .28], 8:['#35d6c5', .35]}},
  backpack:{file:'pack', trim:'#d4a954', slots:{0:['#273242', .86], 2:['#1a212e', .90], 3:['#1a212e', .60], 4:['#d4a954', .30], 8:['#d8483c', .40], 9:['#f4f5f6', .42]}},
  scarf:{file:'scarf', trim:'#f4d58d', slots:{0:['#c4353f', .94], 7:['#f4d58d', .92]}},
  // Đồ của nhân viên trường (school-staff.js), không có trong tủ đồ học sinh
  apron:{file:'apron', trim:'#f6efdc', slots:{0:['#2f5d8a', .86], 2:['#f6efdc', .84]}},
  non:{file:'non', trim:'#b98a4a', slots:{0:['#ead6a4', .70], 10:['#d8607c', .42]}},
  kepi:{file:'kepi', trim:'#e0ae45', slots:{0:['#2c4b80', .80], 1:['#141b2b', .74], 3:['#0c0e12', .15], 4:['#e6b44c', .26], 9:['#e6b44c', .30]}},
  toque:{file:'toque', slots:{0:['#f7f6f1', .86]}}
};
// Quai balo và khăn may vừa áo sơ mi; áo dày hơn thì nới ra bấy nhiêu mét
// Gọng tai nghe hạ xuống sát mái tóc của từng kiểu
const BAND = {short_m:.935, long_m:.855, pony_m:.955, short_f:.85, long_f:.85, pony_f:.965};
const SEWN = new Set(['backpack', 'scarf', 'apron']);      // món mặc trên thân: may lại theo dáng người; còn lại là đồ đội đầu
const PUFF = {shirt:0, jacket:.009, sport:.003, hoodie:.013, vest:.006, aodai:-.002};

// Ánh sáng ngấm qua da: mép tối ngả đỏ thay vì tắt hẳn
export const SKIN_LIGHT = `
  void RE_Direct_Skin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    float d = dot(geometryNormal, directLight.direction);
    const vec3 W = vec3(.46, .20, .13);
    reflectedLight.directDiffuse += max(max(vec3(0.), (vec3(d) + W) / (1. + W)) - max(d, 0.), 0.) * directLight.color * BRDF_Lambert(material.diffuseColor);
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Skin\n`;

let kit = null;
export function studentKit(T){ return kit ??= createStudentKit(T); }

function createStudentKit(T){
  const bank = createModelBank(T), fits = new Map(), sphere = new T.Sphere(new T.Vector3(0, .82, 0), 1.45);

  const picture = file => loadPicture(T, file);
  function noiseTexture(w, h, fill){
    const data = new Uint8Array(w * h * 4);
    for(let y = 0, o = 0; y < h; y++) for(let x = 0; x < w; x++, o += 4){ const c = fill(x, y); for(let k = 0; k < c.length; k++) data[o + k] = Math.max(0, Math.min(255, Math.round(c[k]))); }
    const t = new T.DataTexture(data, w, h);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }

  const FLAT = noiseTexture(1, 1, () => [128, 128, 255, 255]), NONE = noiseTexture(1, 1, () => [0, 0, 0, 255]);
  // Vải dệt: vân chéo rất nhỏ, chỉ thấy khi nhìn gần
  const weave = (() => {
    const h = (x, y) => { const u = ((x + y) % 8) / 8, v = ((x - y + 64) % 8) / 8; return Math.sin(u * Math.PI * 2) * .6 + Math.sin(v * Math.PI * 2) * .4; };
    return noiseTexture(64, 64, (x, y) => [128 + (h(x + 1, y) - h(x - 1 + 64, y)) * 40, 128 + (h(x, y + 1) - h(x, y - 1 + 64)) * 40, 255, 255]);
  })();
  // Sợi tóc: R = sợi mảnh, G = lọn con, B = độ lệch vệt sáng
  const strands = (() => {
    const W = 256, H = 32; let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const waves = n => { const w = Array.from({length:n}, () => [Math.round(2 + rnd() * 70), rnd() * 6.283, .3 + rnd() * .7, Math.round(rnd() * 2 - 1), rnd() * 6.283]); const total = w.reduce((a, b) => a + b[2], 0);
      return (u, v) => w.reduce((a, [f, p, k, q, r]) => a + Math.sin(u * f * 6.2832 + p + .8 * Math.sin(v * 6.2832 * q + r)) * k, 0) / total; };
    const fine = waves(26), clump = (() => { const w = [[3, 1.1, 1], [5, 4.2, .8], [8, 2.4, .7], [13, .6, .5]]; return (u, v) => w.reduce((a, [f, p, k]) => a + Math.sin(u * f * 6.2832 + p + .5 * Math.sin(v * 6.2832 + p)) * k, 0) / 3; })(), shift = waves(9);
    return noiseTexture(W, H, (x, y) => { const u = x / W, v = y / H; return [128 + fine(u, v) * 420, 128 + clump(u, v) * 110, 128 + shift(u, v) * 260, 255]; });
  })();

  // ---------------------------------------------------------------- quần áo
  function loadFit(name){
    if(!fits.has(name)){
      const entry = {name, ready:null, job:null};
      entry.job = Promise.all([bank.load(`student_${name}.glb`), picture(`student_${name}_n.webp`), picture(`student_${name}_m.webp`)]).then(([parts, normal, mask]) => {
        const geometry = parts.get('fit'); geometry.boundingSphere = sphere;
        return entry.ready = {geometry, normal, mask};
      });
      fits.set(name, entry);
    }
    return fits.get(name);
  }

  // Thân nữ: khớp vai vào trong 13,5 mm nên phần áo quanh vai dồn theo, eo thon hơn một chút. Đồ đội đầu giữ nguyên cỡ
  const SLIM = `
          #ifdef USE_SKINNING
          if(uSlim > 0.){
            float ax = abs(position.x), armed = 0., headed = 0.;
            for(int i = 0; i < 4; i++) { if(skinIndex[i] > 2.5 && skinIndex[i] < 8.5) armed += skinWeight[i]; else if(skinIndex[i] > 1.5 && skinIndex[i] < 2.5) headed += skinWeight[i]; }
            float inward = smoothstep(.045, .125, ax) * smoothstep(.86, .985, position.y) * (1. - headed), waist = exp(-pow((position.y - .850) / .085, 2.)) * (1. - armed);
            transformed.x -= sign(position.x) * (.0135 * max(inward - armed, 0.) + ax * .05 * waist) * uSlim;
            transformed.z -= position.z * .035 * waist * uSlim;
          }
          #endif`;
  // Bảng màu: rgb tuyến tính + độ nhám cho từng phần của bộ đồ
  function clothMaterial(){
    const palette = Array.from({length:SLOTS}, () => new T.Vector4(.8, .8, .8, .8));
    const material = new T.MeshPhysicalMaterial({side:T.DoubleSide, shadowSide:T.BackSide, roughness:.8, metalness:0, sheen:.32, sheenRoughness:.75, sheenColor:0xffffff, normalMap:FLAT});
    const u = {uPalette:{value:palette}, uFitMask:{value:NONE}, uTrim:{value:[new T.Color(1, 1, 1), new T.Color(.9, .9, .9)]}, uWeave:{value:weave}, uPuff:{value:0}, uLift:{value:1}, uGlow:{value:0}, uSlim:{value:0}};
    material.userData.fit = u;
    chainOnBeforeCompile(material, 'student-cloth-v10', shader => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aSlot; uniform float uPuff, uLift, uSlim; uniform vec4 uPalette[${SLOTS}]; varying vec4 vCloth; varying float vKind, vClear;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aSlot.x; vClear = aSlot.y / 255.; vCloth = uPalette[int(aSlot.x + .5)]; transformed += normalize(position - vec3(0., .96, -.01)) * uPuff; transformed.y += max(position.y - 1.3621, 0.) * (uLift - 1.);\n' + SLIM);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uFitMask, uWeave; uniform float uGlow; uniform vec3 uTrim[2]; varying vec4 vCloth; varying float vKind, vClear;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 fitMask = texture2D(uFitMask, vNormalMapUv, abs(vKind - 9.) < .5 ? -1.2 : 0.).rgb;
          vec3 fitEdge = clamp((fitMask - .5) / max(fwidth(fitMask), vec3(.02)) * .9 + .5, 0., 1.);
          if(abs(vKind - 9.) > .5) fitEdge.g = fitMask.g;
          fitMask = mix(fitEdge, fitMask, smoothstep(.9, 2.2, max(length(dFdx(vNormalMapUv)), length(dFdy(vNormalMapUv))) * float(textureSize(uFitMask, 0).x)));
          diffuseColor.rgb = mix(mix(mix(vCloth.rgb, abs(vKind - 1.) < .5 ? uTrim[1] : uTrim[0], fitMask.r), vec3(.468, .027, .031), fitMask.g), vec3(.009, .069, .227), fitMask.b);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vCloth.a;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = abs(vKind - 4.) < .5 ? .95 : 0.;\n#ifndef USE_ENVMAP\nmetalnessFactor *= .3;\n#endif')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(abs(vKind - 8.) < .5) totalEmissiveRadiance += vCloth.rgb * uGlow;')
        .replace('#include <normal_fragment_maps>', `
          vec3 fitN = texture2D(normalMap, vNormalMapUv).xyz;
          vec2 fitXY = (fitN.xy * 2. - 1.) * normalScale;
          if(vKind < 2.5) fitXY += (texture2D(uWeave, vNormalMapUv * 46.).xy * 2. - 1.) * .30;
          normal = normalize(tbn * vec3(fitXY, sqrt(max(.04, 1. - dot(fitXY, fitXY)))));`)
        // Lông tơ của vải ăn theo màu vải, vải sẫm không bị bạc
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor *= (.10 + .90 * diffuseColor.rgb) * (abs(vKind - 3.5) < 1. || abs(vKind - 8.) < .5 ? 0. : 1.);')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float fold = mix(fitN.z, max(fitN.z, .93), vClear) * (gl_FrontFacing ? 1. : .55);      // vClear: chỗ cổ áo cũ từng che
          reflectedLight.indirectDiffuse *= fold; reflectedLight.indirectSpecular *= fold; sheenSpecularIndirect *= fold;
          reflectedLight.directDiffuse *= mix(.62, 1., fold);`);
    });
    return material;
  }

  // ---------------------------------------------------------------- da
  const skins = new Map();
  let bodyParts = null, hairParts = null;
  const base = Promise.all([bank.load('student_skin.glb'), bank.load('student_hair.glb')]).then(([skin, hair]) => { bodyParts = skin; hairParts = hair; });
  function joined(list){
    const out = new T.BufferGeometry(), index = [];
    let k = 0;
    for(const g of list){ for(const i of g.index.array) index.push(i + k); k += g.attributes.position.count; }
    for(const name of Object.keys(list[0].attributes)){
      const n = list[0].attributes[name].itemSize, first = list[0].attributes[name], kind = first.isInterleavedBufferAttribute ? first.data.array.constructor : first.array.constructor;
      const data = new kind(k * n); let o = 0;
      for(const g of list){ const a = g.attributes[name], src = a.isInterleavedBufferAttribute ? a.data.array : a.array, step = a.isInterleavedBufferAttribute ? a.data.stride : n;
        for(let i = 0; i < a.count; i++) for(let j = 0; j < n; j++) data[o++] = src[i * step + j]; }
      out.setAttribute(name, new T.BufferAttribute(data, n, first.normalized));
    }
    out.setIndex(index); out.boundingSphere = sphere;
    return out;
  }
  function skinGeometry(female, bare){
    const key = `${female}|${bare}`;
    if(!skins.has(key)) skins.set(key, joined([bodyParts.get(female ? 'head_f' : 'head_m'), bodyParts.get('hands'), ...(bare ? [bodyParts.get('arms')] : [])]));
    return skins.get(key);
  }
  function skinMaterial(){
    const material = new T.MeshStandardMaterial({roughness:.50, metalness:0}), u = {uScalp:{value:new T.Color(0x1b1412)}};
    material.userData.skin = u;
    chainOnBeforeCompile(material, 'student-skin-v2', shader => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aPbr; varying vec3 vSkin;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = vec3(aPbr.xy, dot(position - vec3(0., 1.3706, .004), vec3(0., .867, -.498)));');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uScalp; varying vec3 vSkin;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat wet = clamp((1. - diffuseColor.a) * 2., 0., 1.); diffuseColor.a = 1.; diffuseColor.rgb *= mix(vec3(1.), vec3(1.02, .66, .58), vSkin.y * .55); diffuseColor.rgb = mix(diffuseColor.rgb, uScalp, smoothstep(.050, .085, vSkin.z));')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .07, wet);')
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + SKIN_LIGHT)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          vec3 pocket = pow(vec3(clamp(vSkin.x, .02, 1.)), vec3(.70, 1.08, 1.18));
          reflectedLight.indirectDiffuse *= pocket; reflectedLight.indirectSpecular *= pocket.g; reflectedLight.directDiffuse *= mix(vec3(.55), vec3(1.), pocket);`);
    });
    return material;
  }

  // ---------------------------------------------------------------- tóc
  // Hai vệt sáng theo hướng sợi (Kajiya-Kay): vệt trên trắng, vệt dưới nhuộm màu tóc
  const HAIR_LIGHT = `
    vec3 hairT; float hairShift, hairGrain;
    float hairLobe(vec3 t, vec3 h, float e){ float c = dot(t, h); return smoothstep(-1., 0., c) * pow(max(1. - c * c, 0.), e * .5); }
    void RE_Direct_Hair(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
      float d = dot(geometryNormal, directLight.direction), lit = clamp(d, 0., 1.);
      reflectedLight.directDiffuse += (lit * .72 + clamp((d + .45) / 1.45, 0., 1.) * .28) * directLight.color * BRDF_Lambert(material.diffuseColor);
      vec3 h = normalize(directLight.direction + geometryViewDir);
      float a = hairLobe(normalize(hairT + geometryNormal * (hairShift - .10)), h, 150.), b = hairLobe(normalize(hairT + geometryNormal * (hairShift * 1.6 + .16)), h, 26.);
      reflectedLight.directSpecular += directLight.color * smoothstep(-.10, .45, d) * (vec3(.085) * a * hairGrain + (material.diffuseColor * .95 + .008) * b * (.35 + .65 * hairGrain));
    }
    #undef RE_Direct
    #define RE_Direct RE_Direct_Hair\n`;
  const real = createRealStudent(T, {bank, picture, joined, skinLight:SKIN_LIGHT, sphere});
  function hairMaterial(){
    const material = new T.MeshStandardMaterial({roughness:.62, metalness:0});
    const u = {uStrand:{value:strands}, uCap:{value:0}, uRibbon:{value:new T.Color(0x8c1f2f)}};
    material.userData.hair = u;
    chainOnBeforeCompile(material, 'student-hair-v2', shader => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFlow, aPbr; uniform float uCap; varying vec4 vHair; varying vec3 vFlow; varying vec2 vStrand;')
        .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nvec3 hairFlow = aFlow.xyz;\n#ifdef USE_SKINNING\nhairFlow = vec4(skinMatrix * vec4(hairFlow, 0.)).xyz;\n#endif\nvFlow = normalMatrix * hairFlow; vHair = vec4(aPbr.xyz, aFlow.w * .5 + .5); vStrand = uv * vec2(16., 1.);')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if(uCap > 0.){ vec3 o = position - vec3(0., 1.3706, .004); transformed -= normalize(o) * aPbr.w * .1128 * .90 * smoothstep(-.150, .004, position.y - 1.452 + position.z * .16) * uCap; }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uStrand; uniform vec3 uRibbon; varying vec4 vHair; varying vec3 vFlow; varying vec2 vStrand;')
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_LIGHT)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 strand = texture2D(uStrand, vStrand).rgb, clump = texture2D(uStrand, vStrand * vec2(.31, .5) + vHair.w).rgb;
          vec3 lock = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.35, .5, .15))), .22) * .86;
          diffuseColor.rgb = mix(lock * (.74 + .52 * strand.r) * (.84 + .32 * clump.g) * (.90 + .22 * vHair.w) * mix(.80, 1.12, vHair.y), uRibbon, vHair.z);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 flow = normalize(vFlow - normal * dot(vFlow, normal));
          normal = normalize(normal + cross(flow, normal) * ((strand.r - .5) * .55 + (clump.g - .5) * .50));`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nhairT = flow; hairShift = (strand.b - .5) * .34 + (clump.b - .5) * .20; hairGrain = clamp(strand.r * 1.9 - .32, .10, 1.4) * (1. - vHair.z);')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float gap = clamp(vHair.x, 0., 1.);
          reflectedLight.indirectDiffuse *= gap; reflectedLight.indirectSpecular *= gap * .55; reflectedLight.directDiffuse *= mix(.38, 1., gap); reflectedLight.directSpecular *= gap * gap;`);
    });
    return material;
  }

  // ---------------------------------------------------------------- xương
  // Cây khớp mẫu ở tư thế lúc dựng: ma trận nghịch dùng chung, nữ khác nam nhờ khớp vai của chính mình
  const inverses = new Map();
  function inverseOf(g = ''){
    if(!inverses.has(g)){
      const root = new T.Object3D(), tree = {'':root};
      for(const [name, parent, x, y, z] of rigOf(g)){
        const b = tree[name] = new T.Object3D(); b.position.set(x, y, z); if(name === 'head' && !g) b.scale.setScalar(HEAD_SCALE);
        if(BIND[name]) b.rotation.set(...BIND[name]);
        tree[parent].add(b);
      }
      root.updateMatrixWorld(true);
      inverses.set(g, BONES.map(name => tree[name].matrixWorld.clone().invert()));
    }
    return inverses.get(g);
  }
  // Số đo của một người: g rỗng là kiểu hoạt hình, 'm' / 'f' là người thật
  function build({body, gender}){
    const female = gender === 'female', g = body === 'real' ? (female ? 'f' : 'm') : '', b = BUILD[g];
    // Kiểu hoạt hình đầu to nên cổ hạ thêm hai phân so với lúc dựng, trông gọn hơn
    return b ? {g, female, scale:b.scale, shoulder:b.shoulder, head:b.head, headScale:1, fist:b.fist} : {g, female, scale:1, shoulder:(female ? 1.27 / 1.39 : 1) * .15652, head:[0, .46913 - .022, 0], headScale:HEAD_SCALE, fist:[.020, -.045]};
  }
  // Xương phụ mà cây khớp cũ chưa có: vạt áo, tóc, ngón tay
  function addBones(joints, g = ''){
    for(const [name, parent, x, y, z] of rigOf(g)) if(!joints[name]){
      const b = joints[name] = new T.Bone(); b.name = name; b.position.set(x, y, z); joints[parent].add(b);
    }
    return joints;
  }
  const skeletonOf = (joints, g = '') => new T.Skeleton(BONES.map(name => joints[name]), inverseOf(g));
  // Trọn cây khớp cho người không đi qua createCharacter; xương đòn là khớp phụ như ở character.js
  function buildRig(root, size){
    const joints = {root};
    for(const [name, parent, x, y, z] of rigOf(size.g)){
      const b = joints[name] = new T.Bone(); b.name = name;
      if(name.startsWith('arm_')){
        const c = new T.Object3D(), side = Math.sign(x) * .02982; c.position.set(side, y + .02, 0); joints.torso.add(c);
        b.position.set(Math.sign(x) * size.shoulder - side, -.02, 0); c.add(b);
      }else{
        if(name === 'head'){ b.position.set(...size.head); b.scale.setScalar(size.headScale); }else b.position.set(x, y, z);
        (joints[parent] ?? root).add(b);
      }
    }
    return joints;
  }
  // Nắm tay: 0 là buông tự nhiên, 1 là nắm quanh cán
  const FIST = [-.86, -1.12, -.72];
  // rest: tay người thật lúc buông thì ngón cái khép xuôi cạnh ngón trỏ, không chĩa ngang
  function grip(joints, k, amount, rest = 0){
    const s = k === 'r' ? -1 : 1;
    for(let i = 0; i < 3; i++) joints[`fin${i + 1}_${k}`].rotation.z = s * FIST[i] * amount;
    joints['thu1_' + k].rotation.set(-.10 * amount, -.55 * s * amount, -.34 * s * amount);
    joints['thu2_' + k].rotation.set(-.12 * amount, 0, -.70 * s * amount);
    if(rest){
      const w = Math.max(0, Math.min(1, (amount + .12) / .2, (.85 - amount) / .4)), r = joints['thu1_' + k].rotation;
      r.set(r.x + .43 * w, r.y + .10 * s * w, r.z + .51 * s * w);
    }
  }
  // Vạt trước chỉ đi theo đùi khi đùi đưa lên, vạt sau chỉ theo khi đùi đưa ra sau.
  // Nửa dưới tà áo dài buông thẳng, bị ống chân đẩy tới đâu thì lệch tới đó.
  function flaps(joints){
    for(const k of ['r', 'l']){
      const t = joints['thigh_' + k].rotation, x = t.x, z = t.z * .7, shin = x + joints['calf_' + k].rotation.x, f = Math.min(0, x), b = Math.max(0, x);
      joints['flap_f' + k].rotation.set(f, 0, z); joints['flap_b' + k].rotation.set(b, 0, z);
      joints['hem_f' + k].rotation.x = Math.min(0, shin) - f; joints['hem_b' + k].rotation.x = Math.max(0, shin) - b;
    }
  }

  const identity = new T.Matrix4(), blank = new T.BufferGeometry();
  function skinned(material, skeleton, parent){
    const mesh = new T.SkinnedMesh(blank, material);
    mesh.bind(skeleton, identity); mesh.visible = false;
    mesh.boundingSphere = sphere; mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // own: hình may riêng cho người khác dáng (hoặc hàm sửa hình gốc), vẫn dùng ảnh nếp và ảnh hoạ tiết của món đồ gốc
  function wear(mesh, name, spare = 'shirt', own = null){
    const entry = loadFit(name), u = mesh.material.userData.fit;
    mesh.userData.fit = name;
    const put = fit => {
      if(mesh.userData.fit !== name) return;
      mesh.geometry = typeof own === 'function' ? own(fit.geometry) : own ?? fit.geometry; mesh.visible = true;
      mesh.material.normalMap = fit.normal; u.uFitMask.value = fit.mask;
    };
    if(entry.ready) put(entry.ready);
    else { mesh.visible = false; entry.job.then(put, () => { if(spare && name !== spare) wear(mesh, spare, spare, own); }); }
  }
  function tint(mesh, slot, hex, roughness){
    const c = new T.Color(hex), v = mesh.material.userData.fit.uPalette.value[slot];
    v.set(c.r, c.g, c.b, roughness ?? v.w);
  }
  // Màu của từng phần theo lựa chọn trong tủ đồ: áo, viền áo, quần
  const LOOK = {
    shirt:{top:'#f3f5f8'}, jacket:{top:'#f2f4f7', trim:c => c ? shade(c, -.34) : '#7a1f35'}, sport:{top:'#f3f5f8', own:true, trim:c => c || '#0a63b7', bottom:'#254273'},
    hoodie:{top:'#355c7d', trim:() => '#f1ede2'}, aodai:{top:'#f5f7fb', trim:() => '#cf9f45', bottom:'#f1f4f9'}, vest:{top:'#1f2b48', trim:() => '#e5e9f0'}
  };
  const shade = (hex, k) => '#' + new T.Color(hex).lerp(new T.Color(k < 0 ? 0x000000 : 0xffffff), Math.abs(k)).getHexString();
  function dress(mesh, {uniform, topColor, bottomColor, gender, body}){
    const look = LOOK[uniform] ?? LOOK.shirt, trim = mesh.material.userData.fit.uTrim.value;
    const {g, female} = build({body, gender});
    wear(mesh, FITS.includes(uniform) ? uniform : 'shirt', 'shirt', g ? cut => real.tailor(cut, g, {bare:BARE_ARMS.has(uniform)}) : null); mesh.material.userData.fit.uSlim.value = female && !g ? 1 : 0;
    const put = (slot, hex, rough) => tint(mesh, slot, hex, rough);
    put(0, look.own ? look.top : topColor || look.top, .80); put(1, bottomColor || look.bottom || '#24324d', .82); put(2, '#f3f5f8', .80); put(3, '#2a1d16', .42); put(4, '#d9dce2', .26);
    put(5, '#f3f4f2', .72); put(6, '#f7f7f5', .50); put(7, '#ffffff', .70); put(8, '#f2efe6', .30); put(9, '#fbfaf4', .70); put(10, '#8d1d31', .55); put(11, '#f3f5f8', .80);
    trim[0].set(look.trim?.(topColor) ?? '#e9eaf2'); trim[1].set('#f2f4f7');
  }
  // Phụ kiện: 'none' thì ẩn lưới; mắt kính là hai miếng kính riêng gắn vào khớp đầu
  function dressExtra(mesh, name, {female, uniform, hair = 'short', shape = null, g = ''}){
    const extra = EXTRAS[name], u = mesh.material.userData.fit;
    if(!extra){ mesh.userData.fit = ''; mesh.visible = false; return; }
    wear(mesh, extra.file, '', shape ?? (g ? cut => SEWN.has(name) ? real.tailor(cut, g, {pack:name === 'backpack' ? .020 : 0}) : real.headwear(cut, name, g) : null));
    for(const slot in extra.slots) tint(mesh, Number(slot), ...extra.slots[slot]);
    if(name === 'backpack' && female) tint(mesh, 0, '#2f4b6e', .86);
    if(extra.trim) u.uTrim.value[0].set(extra.trim);
    u.uGlow.value = extra.glow ?? 0; u.uSlim.value = female && !g && !shape ? 1 : 0;
    u.uLift.value = name === 'headphones' && !shape && !g ? BAND[`${hair}_${female ? 'f' : 'm'}`] ?? 1 : 1;
    u.uPuff.value = name === 'backpack' || name === 'scarf' ? PUFF[uniform] ?? 0 : 0;
  }
  let lensShape = null, lensMaterial = null;
  function lenses(head, g = ''){
    if(!lensShape){
      const R = new T.Matrix4().makeRotationFromEuler(new T.Euler(-3 * DEG, 17 * DEG, 0, 'ZYX')), pos = [], nor = [], idx = [], v = new T.Vector3();
      for(const s of [1, -1]){
        const base = pos.length / 3;
        for(let ring = 0; ring < 4; ring++) for(let i = 0; i < 28; i++){
          const a = i / 28 * Math.PI * 2, k = ring / 3, c = Math.cos(a), t = Math.sin(a), x = Math.sign(c) * Math.abs(c) ** .8 * .0572 * k, y = Math.sign(t) * Math.abs(t) ** .8 * .0507 * k;
          v.set(x, y, .0045 * (1 - k * k)).applyMatrix4(R); pos.push((v.x + .0805) * s, v.y + .2130, v.z + .2010);
          v.set(x * 2.2, y * 2.2, 1).normalize().transformDirection(R); nor.push(v.x * s, v.y, v.z);
          if(ring < 3){ const p = base + ring * 28 + i, q = base + ring * 28 + (i + 1) % 28; s > 0 ? idx.push(p, p + 28, q + 28, p, q + 28, q) : idx.push(p, q + 28, p + 28, p, q, q + 28); }
        }
      }
      lensShape = new T.BufferGeometry(); lensShape.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); lensShape.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); lensShape.setIndex(idx);
      lensMaterial = new T.MeshStandardMaterial({color:0xdcecf6, roughness:.04, metalness:0, transparent:true, opacity:.13, depthWrite:false, envMapIntensity:2.2});
    }
    const mesh = new T.Mesh(lensShape, lensMaterial);
    mesh.visible = false; mesh.renderOrder = 2; head.add(mesh);
    if(g) real.seatLens(mesh, g, HEAD_SCALE, [0, 1.16848, 0]);
    return mesh;
  }
  function dressSkin(mesh, {female, face, fit, skin, hair, style, mood, age, beard, g = ''}){
    if(g) return real.dressSkin(mesh, {female, face, bare:BARE_ARMS.has(fit), skin, hair, shaved:style === 'pony' && !female});
    mesh.material.map = faceTexture(T, {skin, hair, female, mood, age, beard}); mesh.material.userData.skin.uScalp.value.set(hair).multiplyScalar(.45);   // da đầu dưới tóc sẫm theo màu tóc
    const put = () => { mesh.geometry = skinGeometry(female, BARE_ARMS.has(fit)); mesh.visible = true; };
    if(bodyParts) put(); else base.then(put);
  }
  function dressHair(mesh, {female, style, color, cap = false, g = ''}){
    if(g) return real.dressHair(mesh, {style:`${style}_${g}`, color, cap});
    mesh.material.color.set(color); mesh.material.userData.hair.uCap.value = cap ? 1 : 0;
    mesh.castShadow = !cap;                      // tóc ép dưới mũ: bóng đổ của mái tóc chưa ép sẽ hằn lên mũ
    const name = mesh.userData.style = `${style}_${female ? 'f' : 'm'}`;
    const put = () => { if(mesh.userData.style !== name) return; const g = hairParts.get(name); if(!g) return; g.boundingSphere = sphere; mesh.geometry = g; mesh.visible = true; };
    if(hairParts) put(); else base.then(put);
  }

  return {T, loadFit, dress, clothMaterial, skinMaterial:g => g ? real.skinMaterial() : skinMaterial(), hairMaterial:g => g ? real.hairMaterial() : hairMaterial(), build, addBones, buildRig, skeletonOf, skinned, wear, tint, dressSkin, dressHair, dressExtra, lenses, grip, flaps,
    ready: avatar => Promise.all([avatar?.body === 'toon' ? base : real.ready(avatar?.gender === 'female' ? 'f' : 'm', avatar?.face), loadFit('shirt').job, FITS.includes(avatar?.uniform) ? loadFit(avatar.uniform).job : null, EXTRAS[avatar?.accessory] ? loadFit(EXTRAS[avatar.accessory].file).job : null]),
    // Người đứng ở cổng phải đủ mũ áo ngay khung hình đầu
    staffReady: () => Promise.all([real.ready('m', 'b'), real.ready('m', 'c'), real.ready('f', 'b'), real.ready('f', 'c'), ...['shirt', 'apron', 'non', 'kepi', 'toque', 'cap'].map(name => loadFit(name).job)])};
}
