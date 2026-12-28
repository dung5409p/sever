// =============================================================================
// TRƯỜNG ÁNH ĐÈN ĐÊM — nướng mọi bóng đèn cố định của trường và dãy phố vào một khối 3D.
// Mỗi ô lưu véc-tơ rọi sáng tổng (xyz) và thông lượng vô hướng (a), nên mặt gạch, tường, lá, xe,
// nhân vật đều nhận sáng đúng màu và đúng hướng chỉ với một lần đọc texture, không tốn thêm đèn nào.
// =============================================================================
import {classrooms, staircases, buildings, FLOOR_H} from '/campus.js';
import {chainOnBeforeCompile} from '/campus-shader.js';
import {inSteps} from '/item-forge-core.js';

const NX = 216, NY = 7, NZ = 208;
const MIN_X = -114, MIN_Z = -150, SPAN_X = 228, SPAN_Z = 216, TOP = 12.25; // trường, dãy phố và ngõ quanh trường
const UNIT = 24;      // cường độ 1 = cột đèn vườn cao 4,55 m rọi mặt sân vừa đủ đọc chữ
const COOL_EDGE = -53;   // đèn cao áp trắng của sân cỏ; sân sau cũng dùng đèn pha trắng

const FIELD_GLSL = /* glsl */`
uniform highp sampler3D uLampField;
uniform float uLampFieldOn;
uniform mat4 uLampFrame;
vec4 lampFieldAt(vec3 w){
  vec2 off = max(abs(w.xz - vec2(${(MIN_X + SPAN_X / 2).toFixed(1)}, ${(MIN_Z + SPAN_Z / 2).toFixed(1)})) - vec2(${(SPAN_X / 2).toFixed(1)}, ${(SPAN_Z / 2).toFixed(1)}), 0.);
  float inside = max(0., 1. - dot(off, off) * .012); // ra khỏi khối thì tắt dần, không kéo dài ô rìa ra khắp cánh đồng
  return inside * texture(uLampField, vec3((w.x + ${(-MIN_X).toFixed(1)}) / ${SPAN_X.toFixed(1)}, (sqrt(clamp(w.y, 0., ${TOP}) / ${TOP}) * ${(NY - 1).toFixed(1)} + .5) / ${NY.toFixed(1)}, (w.z + ${(-MIN_Z).toFixed(1)}) / ${SPAN_Z.toFixed(1)}));
}`;

// Lớp học: khối 3D quá thô để tách trong với ngoài bức tường, nên bốn bóng tuýp của mỗi phòng tính thẳng từ mặt bằng.
// Toạ độ phòng = (dọc dãy nhà tính từ giữa phòng, cao so với sàn, ngang dãy nhà)
const ROOM = {tubeZ: 1.55, tubeY: 2.90, tubeHalf: .74};
const roomGlsl = () => {
  const n = v => v.toFixed(2), houses = Object.entries(buildings).map(([id, B]) => {
    const X = B.axis === 'X', ground = classrooms.filter(r => r.building === id && r.floor === 0), all = classrooms.filter(r => r.building === id), [x1, x2, z1, z2] = B.box;
    // mỗi phòng: tâm dọc, nửa dài, tâm ngang, nửa ngang; mặt nạ tầng nào là phòng học có bàn ghế
    const chain = f => ground.map((r, i) => i === ground.length - 1 ? f(r) : `u < ${n(((X ? r.x2 : r.z2) + (X ? ground[i + 1].x1 : ground[i + 1].z1)) / 2)} ? ${f(r)}`).join(' : ');
    const desks = r => n(all.filter(o => o.kind === 'class' && o.cx === r.cx && o.cz === r.cz).reduce((m, o) => m + 2 ** o.floor, 0));
    return `if (w.x > ${n(x1)} && w.x < ${n(x2)} && w.z > ${n(z1)} && w.z < ${n(z2)} && w.y < ${n(B.floors * FLOOR_H)}) { along = ${X}; float u = ${X ? 'w.x' : 'w.z'}; r = ${chain(r => X ? `vec4(${n(r.cx)}, ${n(r.len / 2)}, ${n(r.cz)}, ${n((r.z2 - r.z1) / 2)})` : `vec4(${n(r.cz)}, ${n(r.len / 2)}, ${n(r.cx)}, ${n((r.x2 - r.x1) / 2)})`)}; rows = ${chain(desks)}; }`;
  });
  return `
bool lampRoom(vec3 w, out vec3 p, out bool along, out vec2 size, out float desk) {
  vec4 r = vec4(9999., 0., 0., 0.); float rows = 0., level = max(0., floor(w.y / ${n(FLOOR_H)}));
  p = vec3(99., 0., 0.); along = false; desk = 0.; size = vec2(0.);
  ${houses.join('\n  else ')}
  if (r.y == 0.) return false;
  p = vec3((along ? w.x : w.z) - r.x, w.y - level * ${n(FLOOR_H)}, (along ? w.z : w.x) - r.z);
  size = r.yw; desk = mod(floor(rows / exp2(level) + .001), 2.);
  return abs(p.x) < r.y && abs(p.z) < r.w;
}`;
};
const ROOM_LIGHT = /* glsl */`
  vec3 roomP; bool roomX;
  vec2 roomS; float roomDesk;
  if (lampRoom(lampP + lampN * .24, roomP, roomX, roomS, roomDesk)) {
    vec3 roomN = roomX ? lampN : lampN.zyx, roomTint = vec3(1., .945, .84) * uLampFieldOn * smoothstep(0., .34, min(roomS.x - abs(roomP.x), roomS.y - abs(roomP.z)));
    roomP -= roomN * .24;
    // Bóng mềm dưới gầm hai dãy bàn ghế: số hàng và bước hàng tính như registerRoom trong campus.js
    float deskL = roomS.x * 2., deskN = min(6., floor((deskL - 3.3) / 1.22) + 1.), deskT = min(1.30, (deskL - 3.36) / (deskN - 1.));
    float deskS = (roomX ? roomP.x : -roomP.x) + roomS.x - (deskL - 2.30 - deskT * (deskN - 1.)) + .23, deskX = deskS - clamp(floor(deskS / deskT + .5), 0., deskN - 1.) * deskT;
    float roomTube = deskL < 5. ? 0. : min(2.6, deskL * .25);
    float deskK = roomDesk * (1. - smoothstep(.16, .74, abs(deskX))) * (1. - smoothstep(.78, 1.38, abs(abs(roomP.z) - 1.68))) * smoothstep(.70, .36, roomP.y);
    float roomE = (.17 - .04 * roomN.y) * (1. - .55 * deskK);
    #ifdef STANDARD
      vec3 roomR = lampR * (vec4(reflect(-geometryViewDir, geometryNormal), 0.) * viewMatrix).xyz;
      roomR = roomX ? roomR : roomR.zyx;
    #endif
    for (int i = 0; i < 4; i++) {
      vec3 tube = vec3((i & 1) == 0 ? -roomTube : roomTube, ${ROOM.tubeY.toFixed(2)}, i < 2 ? ${(-ROOM.tubeZ).toFixed(2)} : ${ROOM.tubeZ.toFixed(2)}) - roomP;
      vec3 c = vec3(clamp(0., tube.x - ${ROOM.tubeHalf.toFixed(2)}, tube.x + ${ROOM.tubeHalf.toFixed(2)}), tube.yz);
      float d2 = dot(c, c), inv = inversesqrt(d2 + 1e-4), fall = smoothstep(-.04, .5, c.y * inv) / (d2 + .6);
      roomE += (1.45 - .85 * deskK) * max(dot(roomN, c), 0.) * inv * fall;
      #ifdef STANDARD
        // Điểm trên ống đèn gần tia phản xạ nhất: vệt sáng kéo dài đúng hình bóng tuýp trên gạch và mặt bàn
        vec3 e = tube - vec3(${ROOM.tubeHalf.toFixed(2)}, 0., 0.);
        e.x += clamp((dot(roomR, e) * roomR.x - e.x) / (1.001 - roomR.x * roomR.x), 0., ${(ROOM.tubeHalf * 2).toFixed(2)});
        vec3 roomL = normalize((viewMatrix * vec4((roomX ? e : e.zyx) * lampR, 0.)).xyz);
        reflectedLight.directSpecular += roomTint * (2.8 - 2.2 * deskK) * fall * saturate(dot(geometryNormal, roomL)) * BRDF_GGX(roomL, geometryViewDir, geometryNormal, material);
      #endif
    }
    reflectedLight.directDiffuse += diffuseColor.rgb * roomTint * roomE;
  }`;

// wrap: phần ánh sáng ôm qua mặt khuất; lá cây tán xạ nên cần nhiều hơn tường gạch
const applyGlsl = (glow, wrap) => /* glsl */`#include <aomap_fragment>
if (uLampFieldOn > .004${glow ? ' || uGlowCol[0].w > 0.' : ''}) {
  mat3 lampR = mat3(uLampFrame);
  vec3 lampN = normalize(lampR * (vec4(normal, 0.) * viewMatrix).xyz);
  vec3 lampP = (uLampFrame * vec4(cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz, 1.)).xyz;
  if (uLampFieldOn > .004) {
  vec4 lampE = lampFieldAt(lampP + lampN * .40);
  vec3 lampTint = mix(vec3(1., .765, .475), vec3(.78, .90, 1.), max(smoothstep(${(COOL_EDGE + 2).toFixed(1)}, ${(COOL_EDGE - 2).toFixed(1)}, lampP.x), .75 * smoothstep(-84., -94., lampP.z) * smoothstep(30., 24., lampP.x))) * uLampFieldOn;
  float lampFacing = dot(lampN, lampE.xyz);
  reflectedLight.directDiffuse += diffuseColor.rgb * lampTint * mix(max(lampFacing, 0.), max(0., .5 * (lampE.w + lampFacing)), ${wrap.toFixed(2)});
  #ifdef STANDARD
    vec3 lampL = normalize((viewMatrix * vec4((lampE.xyz + vec3(0., 1e-4, 0.)) * lampR, 0.)).xyz);
    reflectedLight.directSpecular += lampTint * min(1.6, length(lampE.xyz)) * 1.9 * saturate(dot(geometryNormal, lampL)) * BRDF_GGX(lampL, geometryViewDir, geometryNormal, material);
  #endif${ROOM_LIGHT}
  }${glow?.body ?? ''}
}`;

// glow: nhóm đèn động (glow-lights.js) dùng chung điểm chèn, để mỗi vật liệu chỉ phải nối một lần
export function createLampField(T, {lamps = [], glow = null, later = job => job()} = {}) {
  const uField = {value: null}, uOn = {value: 0}, uFrame = {value: new T.Matrix4()};

  // Khối nhà chặn sáng: gộp các lớp học liền kề; lồng cầu thang để hở và có đèn riêng từng tầng
  const blocks = [];
  for (const r of classrooms) {
    const b = blocks.find(b => b.id === r.building && r.x1 < b.x2 + .6 && r.x2 > b.x1 - .6 && r.z1 < b.z2 + .6 && r.z2 > b.z1 - .6);
    if (!b) { blocks.push({id: r.building, x1: r.x1, x2: r.x2, z1: r.z1, z2: r.z2, top: (r.floor + 1) * FLOOR_H}); continue; }
    b.x1 = Math.min(b.x1, r.x1); b.x2 = Math.max(b.x2, r.x2); b.z1 = Math.min(b.z1, r.z1); b.z2 = Math.max(b.z2, r.z2); b.top = Math.max(b.top, (r.floor + 1) * FLOOR_H);
  }
  lamps = [...lamps, ...staircases.flatMap(s => Array.from({length: s.floors}, (_, f) => ({x: (s.x1 + s.x2) / 2, y: f * FLOOR_H + 3.0, z: (s.z1 + s.z2) / 2, power: .15})))];
  // Đoạn thẳng a→b có xuyên khối nào không (cắt lát từng trục)
  const blocked = (near, ax, ay, az, bx, by, bz) => {
    const ix = 1 / (bx - ax || 1e-7), iy = 1 / (by - ay || 1e-7), iz = 1 / (bz - az || 1e-7);
    for (const b of near) {
      const xa = (b.x1 + .15 - ax) * ix, xb = (b.x2 - .15 - ax) * ix, za = (b.z1 + .15 - az) * iz, zb = (b.z2 - .15 - az) * iz;
      let t0 = Math.max(0, Math.min(xa, xb), Math.min(za, zb)), t1 = Math.min(1, Math.max(xa, xb), Math.max(za, zb));
      if (t0 >= t1) continue;
      const ya = (-1 - ay) * iy, yb = (b.top - ay) * iy;
      t0 = Math.max(t0, Math.min(ya, yb)); t1 = Math.min(t1, Math.max(ya, yb));
      if (t0 < t1) return true;
    }
    return false;
  };

  function* bake() {
    const n = NX * NY * NZ, field = new Float32Array(n * 4), px = new Float32Array(n), pz = new Float32Array(n), dead = new Uint8Array(n);
    const ys = Array.from({length: NY}, (_, i) => TOP * (i / (NY - 1)) ** 2);
    for (let z = 0, o = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++, o++) {
      let wx = MIN_X + (x + .5) / NX * SPAN_X, wz = MIN_Z + (z + .5) / NZ * SPAN_Z;
      // Ô lọt vào trong tường thì lấy sáng của mặt ngoài gần nhất, tránh sọc tối dọc chân nhà
      for (const b of blocks) if (ys[y] < b.top && wx > b.x1 && wx < b.x2 && wz > b.z1 && wz < b.z2) {
        const d = [wx - b.x1, b.x2 - wx, wz - b.z1, b.z2 - wz], k = d.indexOf(Math.min(...d));
        if (d[k] > 1.4) dead[o] = 1; else if (k === 0) wx = b.x1 - .1; else if (k === 1) wx = b.x2 + .1; else if (k === 2) wz = b.z1 - .1; else wz = b.z2 + .1;
      }
      px[o] = wx; pz[o] = wz;
    }
    for (const lamp of lamps) {
      const {x, y, z, power = 1, aim = null, spread = 1} = lamp, reach = 24 * Math.sqrt(power), I = power * UNIT;
      const x0 = Math.max(0, Math.floor((x - reach - MIN_X) / SPAN_X * NX)), x1 = Math.min(NX - 1, Math.ceil((x + reach - MIN_X) / SPAN_X * NX));
      const z0 = Math.max(0, Math.floor((z - reach - MIN_Z) / SPAN_Z * NZ)), z1 = Math.min(NZ - 1, Math.ceil((z + reach - MIN_Z) / SPAN_Z * NZ));
      const al = aim ? Math.hypot(...aim) : 1, near = blocks.filter(b => b.x2 > x - reach && b.x1 < x + reach && b.z2 > z - reach && b.z1 < z + reach);
      for (let k = z0; k <= z1; k++) for (let j = 0; j < NY; j++) for (let i = x0; i <= x1; i++) {
        const o = (k * NY + j) * NX + i;
        if (dead[o]) continue;
        const dx = x - px[o], dy = y - ys[j], dz = z - pz[o], d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2);
        if (d > reach) continue;
        let e = I / (d2 + 6) * (1 - (d / reach) ** 4) ** 2; // +6: bóng đèn to, lá sát đèn không cháy trắng
        if (aim) e *= Math.max(0, -(dx * aim[0] + dy * aim[1] + dz * aim[2]) / (d * al)) ** spread;
        if (e < .004 || blocked(near, px[o], ys[j], pz[o], x, y, z)) continue;
        const f = e / Math.max(d, .01);
        field[o * 4] += dx * f; field[o * 4 + 1] += dy * f; field[o * 4 + 2] += dz * f; field[o * 4 + 3] += e;
      }
      yield;
    }
    const half = new Uint16Array(n * 4);
    for (let i = 0; i < half.length; i++) half[i] = field[i] ? T.DataUtils.toHalfFloat(field[i]) : 0;
    const tex = new T.Data3DTexture(half, NX, NY, NZ);
    tex.format = T.RGBAFormat; tex.type = T.HalfFloatType; tex.minFilter = tex.magFilter = T.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = T.ClampToEdgeWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
    uField.value = tex;
  }
  later(inSteps(bake), () => uOn.value > 0);      // ban ngày chưa bật đèn thì để tính sau cũng được

  function apply(material) {
    if (!material || !(material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial || material.isMeshToonMaterial)) return material;
    const wrap = material.userData.lampWrap ?? .32;
    return chainOnBeforeCompile(material, 'lamp-field-v5-' + wrap, shader => {
      shader.uniforms.uLampField = uField; shader.uniforms.uLampFieldOn = uOn; shader.uniforms.uLampFrame = uFrame; Object.assign(shader.uniforms, glow?.uniforms);
      shader.fragmentShader = FIELD_GLSL + roomGlsl() + (glow?.head ?? '') + '\n' + shader.fragmentShader.replace('#include <aomap_fragment>', applyGlsl(glow, wrap));
    });
  }
  function applyTree(root) { root?.traverse?.(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) apply(m); }); }

  // Lớp vẽ riêng (tay và vật phẩm góc nhìn thứ nhất) có hệ trục gắn vào mắt: mượn ma trận máy quay thật để tra đúng chỗ
  function inEyeSpace(overlay, eyes) {
    applyTree(overlay);
    overlay.onBeforeRender = () => uFrame.value.copy(eyes.matrixWorld);
    overlay.onAfterRender = () => uFrame.value.identity();
  }

  return {apply, applyTree, inEyeSpace, setOn(k) { uOn.value = k; }, uniforms: {uLampField: uField, uLampFieldOn: uOn}};
}
