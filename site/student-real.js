// =============================================================================
// HỌC SINH NGƯỜI THẬT - kiểu nhân vật thứ hai, dùng chung khớp, động tác và quần áo với kiểu hoạt hình
//   - khung xương giữ nguyên số đo, cả khung phóng lên SCALE lần; chỉ vai, cổ và ngón tay có số đo riêng
//   - đầu, cổ, tay là lưới người thật (MakeHuman, CC0) trải lại trên ảnh da 1024; chớp mắt và cười
//     là độ dời lưu trong từng đỉnh nên không phải đổi ảnh
//   - quần áo là đồ của kiểu hoạt hình may lại cho vừa người ngay trong máy: không tải thêm gì
//   - tóc là thẻ sợi (dải lụa mang ảnh sợi tóc có khoảng hở), chân tóc nằm trong ảnh mặt nạ của da
// =============================================================================
import {chainOnBeforeCompile} from '/campus-shader.js';

// Số đo do tools/art/human/body.py in ra; fist là tâm nắm tay so với cổ tay (lệch về lòng bàn tay, dọc ngón)
export const BUILD = {
  m:{scale:1.27, shoulder:.14, head:[0, .50271, .01049], fin:[[-.00177, -.08138, -.00651], [-.01125, -.01915, -.00383], [-.01399, -.01223, -.00216]], thu:[[-.00269, -.03137, .02041], [-.01745, -.0092, .01649]], fist:[.031, -.074], hair:[0, .046, -.062]},
  f:{scale:1.19, shoulder:.121, head:[0, .50385, .00331], fin:[[-.00179, -.07259, -.00569], [-.01043, -.01703, -.00342], [-.01266, -.01093, -.00192]], thu:[[-.00264, -.02754, .01817], [-.01597, -.00817, .01465]], fist:[.028, -.066], hair:[0, .046, -.060]}
};
const CROWN = {m:[1.2546, .0022], f:[1.2491, -.0042]};        // tâm sọ (y, z), khớp với scalp.py
const MORPH = .02;                       // độ dời lớn nhất của nét mặt trong real_skin.glb
// Ảnh da vẽ theo màu má trung bình này (tuyến tính); màu da đã chọn nhân theo tỉ lệ
const CHEEK = {m:[.640, .392, .268], f:[.700, .452, .325]};
const TONE = {'#ffd9c3':{m:'#e3b89d', f:'#efc8b1'}, '#d8996f':{m:'#c69370', f:'#d2a17f'}, '#9b614a':{m:'#94644b', f:'#a27157'}};

export function createRealStudent(T, {bank, picture, joined, skinLight, sphere}){
  // ---------------------------------------------------------------- da
  const looks = new Map(), skins = new Map();
  let parts = null;
  const body = bank.load('real_skin.glb').then(p => { parts = p; });
  // Gương mặt a nằm sẵn trong real_skin.glb; b, c là tệp riêng, ai chọn mới tải. Ảnh da dùng chung theo giới
  function look(g, face = 'a'){
    const key = g + face;
    if(!looks.has(key)){
      const entry = {ready:null};
      entry.job = Promise.all([picture(`real_face_${g}.webp`), picture(`real_mask_${g}.webp`), body, face === 'a' ? null : bank.load(`real_head_${key}.glb`)]).then(([face_, mask, , other]) => { face_.colorSpace = T.SRGBColorSpace; return entry.ready = {face:face_, mask, head:other ? other.get('head_' + key) : parts.get('head_' + g)}; });
      looks.set(key, entry);
    }
    return looks.get(key);
  }
  function skinGeometry(g, face, bare, head){
    const key = g + face + bare;
    if(!skins.has(key)){
      const list = [head];
      for(const name of bare ? ['hands_', 'arms_'] : ['hands_']){
        const part = parts.get(name + g), n = part.attributes.position.count;
        for(const a of ['aBlink', 'aSmile']) if(!part.attributes[a]) part.setAttribute(a, new T.BufferAttribute(new Int8Array(n * 4), 4, true));
        list.push(part);
      }
      skins.set(key, joined(list));
    }
    return skins.get(key);
  }
  // Lỗ chân lông: hạt mịn lặp lại, chỉ hiện khi nhìn gần
  const pores = (() => {
    const N = 128, h = new Float32Array(N * N); let seed = 77;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for(let i = 0; i < 900; i++){ const x = rnd() * N, y = rnd() * N, r = 1.1 + rnd() * 1.5, d = .3 + rnd() * .7;
      for(let v = -4; v <= 4; v++) for(let u = -4; u <= 4; u++) h[((Math.floor(y) + v + N) % N) * N + (Math.floor(x) + u + N) % N] -= d * Math.exp(-(u * u + v * v) / (r * r)); }
    const data = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + (x + N) % N];
    for(let y = 0; y < N; y++) for(let x = 0; x < N; x++){ const k = (y * N + x) * 4; data[k] = 128 + Math.max(-127, Math.min(127, (at(x - 1, y) - at(x + 1, y)) * 70)); data[k + 1] = 128 + Math.max(-127, Math.min(127, (at(x, y - 1) - at(x, y + 1)) * 70)); data[k + 2] = 255; data[k + 3] = 255; }
    const t = new T.DataTexture(data, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  })();
  const blank = new T.DataTexture(new Uint8Array([200, 160, 140, 255]), 1, 1); blank.needsUpdate = true;
  const none = new T.DataTexture(new Uint8Array([0, 90, 0, 255]), 1, 1); none.needsUpdate = true;

  function skinMaterial(){
    const material = new T.MeshStandardMaterial({roughness:1, metalness:0, map:blank});
    const u = {uMask:{value:none}, uPores:{value:pores}, uTone:{value:new T.Vector3(1, 1, 1)}, uHair:{value:new T.Color(0x1b1412)}, uBlink:{value:0}, uSmile:{value:0}, uShave:{value:0}};
    material.userData.skin = u;
    chainOnBeforeCompile(material, 'student-real-skin-v5', shader => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aPbr, aBlink, aSmile; uniform float uBlink, uSmile; varying vec3 vSkin; varying float vRise;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSkin = aPbr.xyz; vRise = position.y; transformed += (aBlink.xyz * uBlink + aSmile.xyz * uSmile) * ${MORPH.toFixed(3)};`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uMask, uPores; uniform vec3 uTone, uHair; uniform float uShave; varying vec3 vSkin; varying float vRise;')
        .replace('#include <map_fragment>', `
          vec3 look = texture2D(uMask, vMapUv).rgb; float lash = step(.75, vSkin.z), eye = step(.25, vSkin.z) * (1. - lash), flesh = 1. - max(lash, eye);
          if(lash > .5){ vec2 dx = dFdx(vMapUv) * 1024., dy = dFdy(vMapUv) * 1024.; if(look.r < mix(.42, .20, clamp(.25 * log2(max(dot(dx, dx), dot(dy, dy))), 0., 1.))) discard; }
          diffuseColor.rgb = texture2D(map, vMapUv).rgb;
          diffuseColor.rgb *= mix(vec3(1.), uTone, flesh);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHair * .55, flesh * look.r * .92);
          // Da đầu dưới mái tóc; kiểu cạo hai bên thì chân tóc lún phún, nhạt dần xuống gáy
          float stub = texture2D(uPores, vMapUv * vec2(26., 19.)).x + texture2D(uPores, vMapUv.yx * vec2(37., 41.)).y - 1.;
          float root = smoothstep(.05, .85, look.b + stub * 1.5 * look.b * (1. - look.b));
          float crop = smoothstep(1.200, 1.298, vRise); root *= mix(.96, clamp(mix(.38, .97, crop * crop) + stub * .9 * (1. - .7 * crop), 0., .97), uShave);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHair * .30, flesh * root);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.66, .30, look.g), .07, eye); roughnessFactor = mix(roughnessFactor, .8, max(lash, flesh * max(look.r, look.b)));')
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          { vec2 q = vMapUv * 30.; float near = flesh * (1. - look.b) * (1. - smoothstep(.10, .32, max(length(dFdx(q)), length(dFdy(q))) * 4.));
            if(near > .01){ vec2 d = (texture2D(uPores, q).xy * 2. - 1.) * .28 * near; vec3 e1 = dFdx(-vViewPosition), e2 = dFdy(-vViewPosition); vec2 t1 = dFdx(vMapUv), t2 = dFdy(vMapUv);
              vec3 tx = normalize(e1 * t2.y - e2 * t1.y + 1e-9), ty = normalize(e2 * t1.x - e1 * t2.x + 1e-9); normal = normalize(normal + tx * d.x + ty * d.y); } }`)
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + skinLight)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          vec3 pocket = pow(vec3(clamp(vSkin.x, .02, 1.)), mix(vec3(.62, .98, 1.10), vec3(1.), eye));
          // Đốm sáng trong mắt: ô trời phản chiếu, tối trời thì mờ theo ánh sáng nền
          if(eye > .5){ vec3 r = reflect(-geometryViewDir, normal); float win = smoothstep(.955, .985, dot(r, normalize(vec3(.33, .38, .86)))) + .35 * smoothstep(.975, .992, dot(r, normalize(vec3(-.40, .10, .91))));
            reflectedLight.indirectSpecular += win * .55 * (reflectedLight.indirectDiffuse + reflectedLight.directDiffuse * .6) / max(material.diffuseColor, vec3(.02)) * smoothstep(.10, .45, vSkin.x); }
          reflectedLight.indirectDiffuse *= pocket; reflectedLight.indirectSpecular *= pocket.g; reflectedLight.directDiffuse *= mix(vec3(.60), vec3(1.), pocket);`);
    });
    return material;
  }
  const ratio = (hex, g) => { const c = new T.Color(TONE[hex]?.[g] ?? hex); return [c.r / CHEEK[g][0], c.g / CHEEK[g][1], c.b / CHEEK[g][2]]; };
  function dressSkin(mesh, {female, face = 'a', bare, skin, hair, shaved = false}){
    const g = female ? 'f' : 'm', entry = look(g, face), key = g + face + bare, u = mesh.material.userData.skin;
    u.uTone.value.set(...ratio(skin, g)); u.uHair.value.set(hair); u.uShave.value = shaved ? 1 : 0; mesh.userData.look = key;
    const put = on => { if(mesh.userData.look !== key) return; mesh.geometry = skinGeometry(g, face, bare, on.head); mesh.material.map = on.face; u.uMask.value = on.mask; mesh.visible = true; };
    if(entry.ready) put(entry.ready); else entry.job.then(put);
  }

  // ---------------------------------------------------------------- tóc
  const strands = new T.DataTexture(new Uint8Array([150, 255, 200, 255]), 1, 1); strands.needsUpdate = true;
  let hairParts = null;
  const hair = Promise.all([bank.load('real_hair.glb'), picture('real_hair.webp')]).then(([shapes, sheet]) => { hairParts = shapes; sheet.generateMipmaps = true; return hair.sheet = sheet; });
  // Ba đường sáng qua sợi tóc: mặt ngoài (trắng, lệch về chân), xuyên rồi dội lại (nhuộm màu tóc, lệch về ngọn), và nắng xuyên từ phía sau
  const HAIR_LIGHT = `
    vec3 hairT; float hairShift, hairGrain;
    float hairLobe(vec3 t, vec3 h, float e){ float c = dot(t, h); return smoothstep(-1., 0., c) * pow(max(1. - c * c, 0.), e * .5); }
    void RE_Direct_Strand(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
      float d = dot(geometryNormal, directLight.direction), lit = smoothstep(-.12, .5, d);
      reflectedLight.directDiffuse += (clamp(d, 0., 1.) * .60 + clamp((d + .4) / 1.4, 0., 1.) * .25) * directLight.color * BRDF_Lambert(material.diffuseColor);
      vec3 h = normalize(directLight.direction + geometryViewDir);
      float a = hairLobe(normalize(hairT + geometryNormal * (hairShift - .12)), h, 260.), b = hairLobe(normalize(hairT + geometryNormal * (hairShift * 1.5 + .16)), h, 46.), c = pow(clamp(-dot(geometryViewDir, directLight.direction), 0., 1.), 5.) * (1. - clamp(d, 0., 1.));
      reflectedLight.directSpecular += directLight.color * (lit * (vec3(.046) * a * hairGrain + (material.diffuseColor * .42 + .002) * b * (.25 + .75 * hairGrain)) + material.diffuseColor * c * .35);
    }
    #undef RE_Direct
    #define RE_Direct RE_Direct_Strand\n`;
  // Ảnh sợi: 0 là khe hở, 0.7..1 là sắc độ sợi. Ở xa ảnh thu nhỏ làm sợi mỏng đi nên nâng độ phủ theo cấp ảnh
  function hairMaterial(){
    const material = new T.MeshStandardMaterial({roughness:.72, metalness:0, side:T.DoubleSide, alphaMap:strands, alphaTest:.5, alphaToCoverage:true,
      blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.ZeroFactor, blendSrcAlpha:T.OneFactor, blendDstAlpha:T.OneFactor});   // độ đục cộng dồn: mép sợi không khoét lỗ vào ảnh nền trong suốt
    const u = {uCap:{value:0}, uCrown:{value:new T.Vector4(0, 1.255, .002, .06)}, uRibbon:{value:new T.Color(0x8c1f2f)}};
    material.userData.hair = u;
    chainOnBeforeCompile(material, 'student-real-hair-v5', shader => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFlow, aPbr; uniform float uCap; uniform vec4 uCrown; varying vec4 vHair; varying vec3 vFlow;')
        .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nvec3 hairFlow = aFlow.xyz;\n#ifdef USE_SKINNING\nhairFlow = vec4(skinMatrix * vec4(hairFlow, 0.)).xyz;\n#endif\nvFlow = normalMatrix * hairFlow; vHair = vec4(aPbr.xyz, aFlow.w * .5 + .5);')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if(uCap > 0.){ vec3 o = position - uCrown.xyz; transformed -= normalize(o) * aPbr.w * uCrown.w * .86 * smoothstep(-.014, .012, o.y + o.z * .06) * uCap; }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRibbon; varying vec4 vHair; varying vec3 vFlow;')
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_LIGHT)
        .replace('#include <alphamap_fragment>', `
          float fibre = texture2D(alphaMap, vAlphaMapUv).g;
          float strand = mix(.55, clamp((fibre - .7) / .3, 0., 1.), smoothstep(.64, .74, fibre));   // mép sợi lấy sắc độ trung bình để không bị viền đen
          { vec2 dx = dFdx(vAlphaMapUv) * vec2(768., 1024.), dy = dFdy(vAlphaMapUv) * vec2(768., 1024.); diffuseColor.a *= min(1., fibre * 1.43 * (1. + .16 * max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))))) * smoothstep(-.004, .02, vHair.y - .20 * strand * strand); }
          vec3 lock = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.35, .5, .15))), .35) * .62;
          diffuseColor.rgb = mix(lock * (.45 + 1.15 * strand) * (.92 + .16 * vHair.w) * mix(.85, 1.15, vHair.y), uRibbon, vHair.z);`)
        .replace('#include <normal_fragment_maps>', `
          normal *= faceDirection;                       // thẻ tóc: pháp tuyến theo mái tóc, không theo mặt thẻ
          vec3 flow = normalize(vFlow - normal * dot(vFlow, normal));
          normal = normalize(normal + cross(flow, normal) * (strand - .5) * .40 * (1. - vHair.z));`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nhairT = flow; hairShift = (strand - .5) * .20 + (vHair.w - .5) * .10; hairGrain = clamp(strand * 1.7 - .10, .08, 1.4) * (1. - vHair.z);')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float gap = clamp(vHair.x, 0., 1.);
          reflectedLight.indirectDiffuse *= gap; reflectedLight.indirectSpecular *= gap * .28; reflectedLight.directDiffuse *= mix(.30, 1., gap); reflectedLight.directSpecular *= gap;`);
    });
    return material;
  }
  function dressHair(mesh, {style, color, cap = false}){
    const u = mesh.material.userData.hair; mesh.material.color.set(color); u.uCap.value = cap ? 1 : 0; mesh.castShadow = !cap; u.uCrown.value.set(0, ...CROWN[style.slice(-1)], .06); mesh.userData.style = style;
    const put = () => { if(mesh.userData.style !== style) return; const shape = hairParts.get(style); if(!shape) return; shape.boundingSphere = sphere; mesh.geometry = shape; mesh.material.alphaMap = hair.sheet; mesh.visible = true; };
    if(hairParts) put(); else hair.then(put);
  }

  // ---------------------------------------------------------------- quần áo may lại
  const lerp = (x, table) => { for(let i = 1; i < table.length; i++) if(x <= table[i][0]){ const [a, p] = table[i - 1], [b, q] = table[i]; return p + (q - p) * Math.max(0, (x - a) / (b - a)); } return table[table.length - 1][1]; };
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Bề ngang và bề dày thân áo so với bản hoạt hình, theo độ cao
  const WIDE = {m:[[.60, .93], [.68, .90], [.74, .85], [.80, .82], [.86, .84], [.92, .89], [.98, .93], [1.04, .94]], f:[[.60, .96], [.68, .94], [.74, .86], [.80, .77], [.86, .76], [.92, .80], [.98, .82], [1.04, .82]]};
  const DEEP = {m:[[.60, .95], [.68, .93], [.74, .87], [.80, .81], [.86, .82], [.92, .87], [.98, .92], [1.04, .92], [1.10, .88]], f:[[.60, .98], [.68, .96], [.74, .88], [.80, .78], [.86, .78], [.92, .86], [.98, .90], [1.04, .88], [1.10, .84]]};
  const COLLAR = {m:.82, f:.76}, SLEEVE = {m:.88, f:.80}, TROUSER = {m:.90, f:.88};
  // Cổ bẻ của áo gốc cắt cho đầu to; người thật thì lá cổ dài quá nửa ngực. Rút lá cổ về nếp gấp, giữ nguyên độ hở với thân áo
  const FOLD = [[0, 1.134, -.060], [.036, 1.131, -.045], [.052, 1.125, -.008], [.042, 1.115, .030], [.007, 1.106, .0475]], RIM = [[0, 1.096, -.086], [.047, 1.093, -.066], [.074, 1.088, -.012], [.068, 1.074, .046], [.041, 1.046, .088]];
  function trimCollar(P, index, slot){
    const n = P.count, root = new Int32Array(n), twin = new Int32Array(n), seat = new Map(), find = i => { while(root[i] !== i) i = root[i] = root[root[i]]; return i; };
    for(let i = 0; i < n; i++){ const k = ((Math.round(P.getX(i) * 2e4) + 65536) * 131072 + Math.round(P.getY(i) * 2e4) + 65536) * 131072 + Math.round(P.getZ(i) * 2e4) + 65536; twin[i] = root[i] = seat.get(k) ?? i; if(root[i] === i) seat.set(k, i); }
    for(let t = 0; t < index.count; t += 3){ const a = find(index.getX(t)); root[find(index.getX(t + 1))] = a; root[find(index.getX(t + 2))] = a; }
    const box = new Map();
    for(let i = 0; i < n; i++){ const k = find(i), b = box.get(k) ?? box.set(k, [0, 9, -9, 9]).get(k), y = P.getY(i); b[0] = Math.max(b[0], Math.abs(P.getX(i))); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], y); b[3] = Math.min(b[3], P.getZ(i)); }
    const hit = [...box].find(([, [x, lo, hi, z]]) => x > .084 && x < .097 && lo > 1.035 && lo < 1.062 && hi > 1.13 && hi < 1.152 && z < -.08);
    if(!hit) return;
    const at = (line, u) => { const k = Math.min(3, Math.floor(u * 4)), f = u * 4 - k; return line[k].map((v, a) => v + (line[k + 1][a] - v) * f); };
    const rows = Array.from({length:49}, (_, i) => { const a = at(FOLD, i / 48), b = at(RIM, i / 48); return [a, b.map((v, k) => v - a[k]), i / 48]; });
    const leaf = (u, t) => { const s = u < 0 ? -1 : 1, a = at(FOLD, Math.min(1, Math.abs(u))), b = at(RIM, Math.min(1, Math.abs(u))); return [(a[0] + (b[0] - a[0]) * t) * s, a[1] + (b[1] - a[1]) * t + .010 * Math.sin(Math.PI * t) * (1 - .3 * t), a[2] + (b[2] - a[2]) * t]; };
    // mỗi đỉnh lá cổ nằm ở đâu: u dọc nếp gấp (âm là bên phải), t từ nếp gấp ra mép
    const seatOf = new Map(), bulge = Array.from({length:41}, (_, k) => .010 * Math.sin(Math.PI * (k / 40)) * (1 - .3 * (k / 40)));
    for(let i = 0; i < n; i++) if(find(i) === hit[0]){
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), s = x < 0 ? -1 : 1; let best = 1e9, u = 0, t = 0;
      for(const [a, d, at_] of rows) for(let k = 0; k <= 40; k++){ const v = k / 40, e = (a[0] + d[0] * v - x * s) ** 2 + (a[1] + d[1] * v + bulge[k] - y) ** 2 + (a[2] + d[2] * v - z) ** 2; if(e < best){ best = e; u = at_ * s; t = v; } }
      seatOf.set(i, [u, t, x, y, z]);
    }
    // lá mới là đúng phần trong của lá cũ: tìm điểm cũ ở (u, t rút ngắn) trên cùng mặt lá
    const faces = [[], []];
    for(let t = 0; t < index.count; t += 3){
      const f = [0, 1, 2].map(k => seatOf.get(index.getX(t + k)));
      if(!f[0] || !f[1] || !f[2] || Math.min(f[0][1], f[1][1], f[2][1]) > .93 || Math.max(f[0][1], f[1][1], f[2][1]) < .06) continue;
      const [A, B, C] = f, e = [2, 3, 4].map(k => B[k] - A[k]), g = [2, 3, 4].map(k => C[k] - A[k]), out = (e[1] * g[2] - e[2] * g[1]) * A[2] + (e[2] * g[0] - e[0] * g[2]) * .02 + (e[0] * g[1] - e[1] * g[0]) * (A[4] + .02);
      faces[out > 0 ? 0 : 1].push(f); f.own = [0, 1, 2].map(k => twin[index.getX(t + k)]);
    }
    // thân áo từng nằm dưới lá cổ cũ có bóng khe nướng sẵn trong ảnh: đánh dấu để vật liệu bỏ bóng đó đi
    const old = [...seatOf.values()];
    for(let i = 0; i < n; i++){
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if(y < .97 || y > 1.13 || Math.abs(x) > .14 || seatOf.has(i)) continue;
      let near = 1; for(const q of old) near = Math.min(near, (q[2] - x) ** 2 + (q[3] - y) ** 2 + (q[4] - z) ** 2);
      slot.setY(i, Math.round(255 * smooth(.050, .026, Math.sqrt(near))));
    }
    const move = new Map();
    faces.forEach(side => { for(const f of side) for(const i of f.own){
      const key = i + (side === faces[0] ? 0 : .5); if(move.has(key)) continue;
      const [u, t0, ...own] = seatOf.get(i), t = t0 * (.88 - .22 * Math.abs(u)), from = leaf(u, t0), goal = leaf(u, t).map((v, k) => v + own[k] - from[k]); let best = 1e9, spot = null;
      for(const [A, B, C] of side){
        const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if(Math.abs(d) < 1e-7) continue;
        let a = ((B[1] - C[1]) * (u - C[0]) + (C[0] - B[0]) * (t - C[1])) / d, b = ((C[1] - A[1]) * (u - C[0]) + (A[0] - C[0]) * (t - C[1])) / d, c = 1 - a - b; const miss = -Math.min(a, b, c, 0);
        if(miss * .06 >= best) continue;
        // chân cổ nằm sát sau lá cổ ở cùng (u, t): lấy tam giác thuộc đúng lớp vải của đỉnh
        a = Math.max(0, a); b = Math.max(0, b); c = Math.max(0, c); const w = a + b + c, p = [2, 3, 4].map(k => (A[k] * a + B[k] * b + C[k] * c) / w), cost = miss * .06 + Math.hypot(p[0] - goal[0], p[1] - goal[1], p[2] - goal[2]);
        if(cost < best){ best = cost; spot = p; }
      }
      if(spot) move.set(key, spot);
    } });
    for(const i of seatOf.keys()){ const a = move.get(twin[i]), b = move.get(twin[i] + .5); if(a || b){ const p = a && b ? a.map((v, k) => (v + b[k]) / 2) : a ?? b; P.setXYZ(i, ...p); } }
  }
  const S0 = .15652, ARM = 22 * Math.PI / 180, LEG = 5 * Math.PI / 180, BEND = 6 * Math.PI / 180;
  const tailored = new Map();
  // bare: áo cộc tay, ống tay giữ rộng cho cánh tay thật; pack: ba lô kéo sát vào lưng
  function tailor(source, g, {bare = false, pack = 0} = {}){
    const key = source.uuid + g, sleeve = bare ? SLEEVE[g] * 1.13 : SLEEVE[g];
    if(tailored.has(key)) return tailored.get(key);
    const out = source.clone(), P = out.attributes.position, N0 = out.attributes.normal, J = out.attributes.skinIndex, W = out.attributes.skinWeight, count = P.count, normal = new Float32Array(count * 3), shift = BUILD[g].shoulder - S0;
    const slot = out.attributes.aSlot;
    if(!pack) trimCollar(P, source.index, slot);
    // đoạn xương: gốc, hướng, tỉ lệ bề ngang, độ dời
    const bones = new Array(40).fill(null);
    for(const [s, arm, fore, thigh, calf] of [[-1, 3, 4, 9, 10], [1, 6, 7, 12, 13]]){
      const d = [s * Math.sin(ARM), -Math.cos(ARM), 0], S = [s * S0, 1.04299, 0], E = S.map((v, i) => v + d[i] * .19273), f = [d[0] * Math.cos(BEND), d[1] * Math.cos(BEND), Math.sin(BEND)];
      bones[arm] = [S, d, sleeve, s * shift]; bones[fore] = [E, f, sleeve, s * shift]; bones[fore + 1] = [E, f, sleeve * 1.02, s * shift];
      const l = [s * Math.sin(LEG), -Math.cos(LEG), 0], H = [s * .065462, .69935, 0]; bones[thigh] = bones[calf] = [H, l, TROUSER[g], 0]; bones[thigh + 2] = [H, l, 1, 0];
    }
    for(let i = 0; i < count; i++){
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N0.getX(i), ny = N0.getY(i), nz = N0.getZ(i); let ox = 0, oy = 0, oz = 0, mx = 0, my = 0, mz = 0;
      for(let k = 0; k < 4; k++){
        const w = W.getComponent(i, k); if(!w) continue;
        const b = bones[J.getComponent(i, k)];
        if(b){
          const [o, d, r, dx] = b, t = (x - o[0]) * d[0] + (y - o[1]) * d[1] + (z - o[2]) * d[2], cx = o[0] + d[0] * t, cy = o[1] + d[1] * t, cz = o[2] + d[2] * t, q = nx * d[0] + ny * d[1] + nz * d[2];
          ox += w * (cx + (x - cx) * r + dx); oy += w * (cy + (y - cy) * r); oz += w * (cz + (z - cz) * r);
          mx += w * (d[0] * q + (nx - d[0] * q) / r); my += w * (d[1] * q + (ny - d[1] * q) / r); mz += w * (d[2] * q + (nz - d[2] * q) / r);
        }else{
          const a = Math.abs(x), high = smooth(.98, 1.06, y), edge = COLLAR[g] + (BUILD[g].shoulder / S0 - COLLAR[g]) * smooth(.045, .135, a), sx = lerp(y, WIDE[g]) * (1 - high) + edge * high, sz = lerp(y, DEEP[g]);
          ox += w * x * sx; oy += w * y; oz += w * (z + .004) * sz - w * .004; mx += w * nx / sx; my += w * ny; mz += w * nz / sz;
        }
      }
      if(pack) oz += pack * smooth(-.082, -.112, z);
      const l = Math.hypot(mx, my, mz) || 1, rise = !pack && slot.getX(i) === 9 ? .0032 / l : 0;       // phù hiệu nhô lên khỏi nếp áo đã may lại
      P.setXYZ(i, ox + mx * rise, oy + my * rise, oz + mz * rise); normal[i * 3] = mx / l; normal[i * 3 + 1] = my / l; normal[i * 3 + 2] = mz / l;
    }
    out.setAttribute('normal', new T.BufferAttribute(normal, 3)); out.boundingSphere = sphere; out.boundingBox = null;
    tailored.set(key, out);
    return out;
  }
  // Đồ đội đầu: đưa về đúng cỡ đầu thật; at là điểm mốc trên đồ gốc và chỗ nó nằm trên đầu thật
  const HEADWEAR = {
    glasses:{from:[0, 1.3687, .189], m:[[0, 1.2375, .1085], [.335, .335, .40]], f:[[0, 1.2325, .1000], [.345, .345, .40]]},
    cap:{from:[0, 1.3687, .004], m:[[0, 1.2480, .0132], [.316, .335, .440]], f:[[0, 1.2488, .0120], [.312, .325, .400]]},
    headphones:{from:[0, 1.3687, .004], m:[[0, 1.2370, .002], [.318, .312, .36]], f:[[0, 1.2340, -.004], [.322, .316, .365]]},
    // Mũ của nhân viên trường; quai nón (phần màu 10) ôm theo má và cằm chứ không theo vành nón
    kepi:{from:[0, 1.3687, .004], m:[[0, 1.2500, .0132], [.330, .350, .440]], f:[[0, 1.2500, .0120], [.322, .340, .400]]},
    toque:{from:[0, 1.3687, .004], m:[[0, 1.2430, .0132], [.316, .420, .420]], f:[[0, 1.2430, .0120], [.312, .400, .400]]},
    non:{from:[0, 1.3687, .004], m:[[0, 1.2180, .004], [.46, .46, .46]], f:[[0, 1.2130, 0], [.44, .44, .44]], strap:[10, [0, 1.2130, .012], [.295, .345, .50]]}
  };
  function headwear(source, name, g){
    const key = source.uuid + name + g;
    if(tailored.has(key)) return tailored.get(key);
    const fit = HEADWEAR[name], out = source.clone(), P = out.attributes.position, N0 = out.attributes.normal, normal = new Float32Array(P.count * 3);
    for(let i = 0; i < P.count; i++){
      const [to, k] = fit.strap && out.attributes.aSlot.getX(i) === fit.strap[0] ? fit.strap.slice(1) : fit[g];
      P.setXYZ(i, (P.getX(i) - fit.from[0]) * k[0] + to[0], (P.getY(i) - fit.from[1]) * k[1] + to[1], (P.getZ(i) - fit.from[2]) * k[2] + to[2]);
      const a = N0.getX(i) / k[0], b = N0.getY(i) / k[1], c = N0.getZ(i) / k[2], l = Math.hypot(a, b, c) || 1; normal[i * 3] = a / l; normal[i * 3 + 1] = b / l; normal[i * 3 + 2] = c / l;
    }
    out.setAttribute('normal', new T.BufferAttribute(normal, 3)); out.boundingSphere = sphere;
    tailored.set(key, out);
    return out;
  }

  // Hai miếng kính đi theo gọng: đổi từ hệ đầu hoạt hình sang hệ đầu thật
  function seatLens(mesh, g, scale, joint){
    const {from} = HEADWEAR.glasses, [to, k] = HEADWEAR.glasses[g], b = BUILD[g].head, base = [b[0], b[1] + .69935, b[2]];
    mesh.scale.set(...k.map(v => v * scale)); mesh.position.set(...k.map((v, i) => (joint[i] - from[i]) * v + to[i] - base[i]));
  }

  return {ready:(g, face) => Promise.all([look(g, face).job, hair]), skinMaterial, dressSkin, hairMaterial, dressHair, tailor, headwear, seatLens};
}
