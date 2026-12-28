// =============================================================================
// COMBAT FX — khói, lửa, tia lửa, vụ nổ, vết đạn, vỏ đạn, mảnh vỡ
//   · Mọi hạt mềm nằm trong đúng một lượt vẽ, hoà trộn nhân sẵn alpha: khói che sau, lửa cộng sáng.
//   · Vụ nổ là dải 64 khung nướng từ mô phỏng chất lưu 3D (tools/art/fx/boom.py): R nhiệt, G sáng khói, B độ đặc.
//   · Vết đạn, vết cháy là decal có pháp tuyến, ăn ánh nắng và ánh đèn như mặt tường quanh nó.
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { createMuzzleFlash } from '/item-fx.js';

export const SPARK = 0, PUFF = 1, BOOM = 2, GLOW = 3, RING = 4, STREAK = 5;

const VERT = /* glsl */`
attribute vec4 iPos;  // tâm + bán kính (m)
attribute vec4 iVel;  // vệt: hướng kéo dài; vòng sóng: pháp tuyến; hạt mềm: x = kéo về phía mắt (m), y = độ cao nền, z = 1 nếu tan dần khi chạm nền, w < 0 = lật gương
attribute vec4 iCol;
attribute vec4 iFx;   // loại, khung, góc xoay, độ nóng
uniform float uHalf;  // nửa chiều cao khung hình (điểm ảnh)
varying vec2 vQ;
varying vec4 vCol;
varying vec4 vFx;
varying float vAbove;
void main(){
  vAbove = 1.; vQ = position.xy; vCol = iCol; vFx = iFx;
  float kind = iFx.x, size = iPos.w;
  vec4 c = viewMatrix * vec4(iPos.xyz, 1.);
  bool persp = projectionMatrix[2][3] < -.5;
  if (kind > 3.5 && kind < 4.5) {
    vec3 n = normalize(iVel.xyz), a = normalize(cross(abs(n.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), n)), b = cross(n, a);
    c = viewMatrix * vec4(iPos.xyz + (a * vQ.x + b * vQ.y) * size, 1.);
  } else if (kind < .5 || kind > 4.5) {
    // Vệt dài theo hướng bay; ở xa vẫn giữ bề rộng tối thiểu để không nhấp nháy
    vec3 v = mat3(viewMatrix) * iVel.xyz;
    vec2 d = v.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0., 1.);
    float w = max(size, (persp ? -c.z : 1.) * .95 / (projectionMatrix[1][1] * uHalf));
    vCol.a *= mix(1., size / w, .45);
    c.xyz += v * vQ.y; c.xy += vec2(-d.y, d.x) * vQ.x * w + d * vQ.y * w;
  } else {
    float s = sin(iFx.z), o = cos(iFx.z), pull = iVel.x;
    vec2 off = mat2(o, s, -s, o) * vec2(iVel.w < 0. ? -vQ.x : vQ.x, vQ.y) * size;
    if (iVel.z > .5) vAbove = (iPos.y + off.x * viewMatrix[1][0] + off.y * viewMatrix[1][1] - iVel.y) / size;
    // Kéo tấm khói về phía mắt một chút để không bị tường và nền cắt ngang
    if (persp) { float k = max(.4, 1. - pull / max(length(c.xyz), .01)); c.xyz *= k; c.xy += off * k; }
    else { c.xy += off; c.z += pull; }
  }
  gl_Position = projectionMatrix * c;
}`;

const FRAG = /* glsl */`
uniform sampler2D uBoom, uPuff;
uniform vec3 uAmb, uSun;
varying vec2 vQ;
varying vec4 vCol;
varying vec4 vFx;
varying float vAbove;
vec3 heatRamp(float e){ return vec3(1.9 * pow(e, .85), .80 * pow(e, 1.22), .15 * pow(e, 2.1)) * smoothstep(.0, .22, e); }
vec3 boomAt(float f, vec2 uv){
  f = clamp(floor(f), 0., 63.);
  vec2 cell = vec2(mod(f, 8.), 7. - floor(f / 8.));
  return textureLod(uBoom, (cell + clamp(uv, .004, .996)) / 8., 0.).rgb;
}
void main(){
  float kind = vFx.x, r = length(vQ);
  vec3 rgb = vec3(0.); float a = 0.;
  if (kind < .5) {
    float w = 1. - abs(vQ.x), t = vQ.y * .5 + .5;
    rgb = vCol.rgb * vCol.a * w * w * smoothstep(0., .25, t) * mix(.35, 1., t) * smoothstep(1., .86, t);
  } else if (kind < 1.5) {
    vec2 uv = vQ * .5 + .5, cell = vec2(mod(vFx.y, 2.), floor(vFx.y / 2.));
    vec3 s = texture2D(uPuff, (cell + clamp(uv, .004, .996)) * .5).rgb;
    a = smoothstep(0., 1., s.b * 1.15) * vCol.a;
    rgb = (vCol.rgb * (uAmb * (.45 + .75 * s.g) + uSun * s.g * s.g) + heatRamp(vFx.w) * s.g) * a;
  } else if (kind < 2.5) {
    vec2 uv = vQ * .5 + .5; float f = vFx.y, k = fract(f);
    vec3 s = mix(boomAt(f, uv), boomAt(f + 1., uv), k);
    float heat = s.r * s.r * 5.;
    a = s.b * vCol.a;
    rgb = vCol.rgb * (uAmb * (.35 + .85 * s.g) + uSun * s.g * s.g) * a + heatRamp(heat) * vFx.w * vCol.a;
  } else if (kind < 3.5) {
    float g = max(0., 1. - r); rgb = vCol.rgb * vCol.a * g * g * (1. + 2.5 * g * g);
  } else if (kind < 4.5) {
    float d = (r - .82) / .16, g = exp(-d * d * 3.) * smoothstep(1., .92, r);
    a = g * vCol.a * .55; rgb = vCol.rgb * (uAmb + uSun * .8) * a + heatRamp(vFx.w) * g * vCol.a;
  } else {
    float w = 1. - abs(vQ.x), t = vQ.y * .5 + .5; w *= w;
    rgb = (vCol.rgb * w + vec3(1.6, 1.35, .9) * pow(w, 5.)) * vCol.a * t * t * smoothstep(1., .93, t);
  }
  // Khói tan dần sát nền thay vì bị mặt đất cắt ngang
  float soil = smoothstep(0., .36, vAbove); rgb *= soil; a *= soil;
  if (a + max(rgb.r, max(rgb.g, rgb.b)) < .002) discard;
  gl_FragColor = vec4(rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rand = (a, b) => a + Math.random() * (b - a);

export function createCombatFx(T, scene, { textures, dress = m => m, mobile = false } = {}) {
  const MAX = mobile ? 200 : 460;
  const root = new T.Group();
  root.name = 'combat_fx';
  root.userData.noRaycast = true;
  scene.add(root);

  // ---------------------------------------------------------------------------
  // 1. Hạt mềm
  // ---------------------------------------------------------------------------
  const data = file => textures.get(file, { color: false, repeat: false, placeholder: 0x000000 });
  const uniforms = { uBoom: { value: data(mobile ? 'fx_boom_1k.webp' : 'fx_boom.webp') }, uPuff: { value: data('fx_puffs.webp') }, uAmb: { value: new T.Vector3(.6, .66, .74) }, uSun: { value: new T.Vector3(.8, .75, .66) }, uHalf: { value: 450 } };
  // Dải khung chỉ đọc mip 0: không để các ô cạnh nhau loang sang nhau
  uniforms.uBoom.value.minFilter = T.LinearFilter; uniforms.uBoom.value.generateMipmaps = false;
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = ['iPos', 'iVel', 'iCol', 'iFx'].map(n => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(T.DynamicDrawUsage); geo.setAttribute(n, a); return a; });
  geo.instanceCount = 0;
  const soft = new T.Mesh(geo, new T.ShaderMaterial({ name: 'combat_soft', uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true }));
  soft.frustumCulled = false; soft.renderOrder = 9; soft.visible = false; soft.userData.noRaycast = true;
  const port = new T.Vector4();
  soft.onBeforeRender = r => { uniforms.uHalf.value = Math.max(60, r.getCurrentViewport(port).w / 2); soft.material.uniformsNeedUpdate = true; };
  root.add(soft);

  const live = [], spare = [];
  function emit(kind, p, v, o = {}) {
    if (live.length >= MAX) { const weak = live.findIndex(q => q.kind !== BOOM); spare.push(...live.splice(Math.max(0, weak), 1)); }
    const q = spare.pop() ?? {};
    Object.assign(q, { kind, x: p.x, y: p.y, z: p.z, vx: v?.x ?? 0, vy: v?.y ?? 0, vz: v?.z ?? 0, age: -(o.delay ?? 0), life: .4, size: .1, grow: 1, grav: 0, drag: 0, r: 1, g: 1, b: 1, a: 1, frame: 0, rot: 0, spin: 0, heat: 0, long: 0, fadeIn: 0, power: 1.4, floor: null, flip: 1, base: null, pull: 0, soil: null }, o);
    if (o.color !== undefined) { const c = o.color; q.r = (c >> 16 & 255) / 255; q.g = (c >> 8 & 255) / 255; q.b = (c & 255) / 255; q.r *= q.r; q.g *= q.g; q.b *= q.b; }
    if (o.gain) { q.r *= o.gain; q.g *= o.gain; q.b *= o.gain; }
    live.push(q);
    return q;
  }

  let sunSide = 1;
  const spark = (p, v, o) => emit(SPARK, p, v, { life: .3, size: .007, long: .020, grav: 11, drag: 1.4, color: 0xffb45a, gain: 5, ...o });
  const puff = (p, v, o) => emit(PUFF, p, v, { life: .9, size: .2, grow: 2.6, drag: 2.4, grav: -.35, frame: Math.floor(Math.random() * 4), rot: rand(-.7, .7), spin: rand(-.5, .5), color: 0xdcd8d0, a: .55, fadeIn: .05, flip: sunSide, ...o });
  const glow = (p, o) => emit(GLOW, p, null, { life: .09, size: .6, grow: 1.2, color: 0xffb050, gain: 2.5, power: 1, ...o });
  const ring = (p, n, o) => emit(RING, p, null, { life: .42, size: .5, grow: 7, color: 0xd8cfc0, a: .8, power: 1.6, vx: 0, vy: 0, vz: 0, nx: n.x, ny: n.y, nz: n.z, ...o });

  // ---------------------------------------------------------------------------
  // 2. Vết đạn, vết cháy
  // ---------------------------------------------------------------------------
  const HOLES = mobile ? 24 : 56, BURNS = 6, up = new T.Vector3(0, 0, 1), m4 = new T.Matrix4(), q4 = new T.Quaternion(), twist = new T.Quaternion(), s3 = new T.Vector3(), p3 = new T.Vector3(), n3 = new T.Vector3();
  const plate = new T.PlaneGeometry(2, 2), tile = new T.InstancedBufferAttribute(new Float32Array((HOLES + BURNS) * 4), 4).setUsage(T.DynamicDrawUsage);
  plate.setAttribute('aTile', tile);
  const decalMat = new T.MeshStandardMaterial({
    name: 'combat_decal', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: .92, metalness: 0,
    map: textures.get('fx_decals.webp', { repeat: false, alpha: 0, placeholder: 0x808080 }), normalMap: textures.get('fx_decals_normal.webp', { repeat: false, color: false, placeholder: 0x8080ff })
  });
  chainOnBeforeCompile(decalMat, 'combat-decal-v1', shader => {
    // aTile: góc ô, bề rộng ô, độ đậm
    shader.vertexShader = 'attribute vec4 aTile;\nvarying float vFade;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vNormalMapUv = aTile.xy + uv * vec2(aTile.z, aTile.z * 2.);\nvFade = aTile.w;');
    shader.fragmentShader = 'varying float vFade;\n' + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;');
  });
  dress(decalMat);
  const decals = new T.InstancedMesh(plate, decalMat, HOLES + BURNS);
  decals.name = 'combat_decals'; decals.frustumCulled = false; decals.receiveShadow = true; decals.renderOrder = 2; decals.userData.noRaycast = true; decals.visible = false;
  const hidden = new T.Matrix4().makeScale(0, 0, 0);
  const marks = Array.from({ length: HOLES + BURNS }, (_, i) => { decals.setMatrixAt(i, hidden); return { on: false, age: 0, life: 1 }; });
  root.add(decals);
  let holeAt = 0, burnAt = 0;
  function mark(i, point, normal, size, uv, life, strength) {
    n3.copy(normal).normalize();
    q4.setFromUnitVectors(up, n3).multiply(twist.setFromAxisAngle(up, Math.random() * Math.PI * 2));
    decals.setMatrixAt(i, m4.compose(p3.copy(point).addScaledVector(n3, .004 + .0006 * (i % 7)), q4, s3.set(size, size, 1)));
    decals.instanceMatrix.needsUpdate = true; decals.visible = true;
    tile.setXYZW(i, ...uv, strength); tile.needsUpdate = true;
    Object.assign(marks[i], { on: true, age: 0, life, strength });
  }
  function hole(point, normal) {
    const k = Math.floor(Math.random() * 4);
    mark(holeAt, point, normal, rand(.115, .165), [.5 + (k % 2) * .25, (k >> 1) * .5, .25], 14, 1);
    holeAt = (holeAt + 1) % HOLES;
  }
  function scorch(point, normal, size = 2.4) { mark(HOLES + burnAt, point, normal, size, [0, 0, .5], 26, .92); burnAt = (burnAt + 1) % BURNS; }

  // ---------------------------------------------------------------------------
  // 3. Vỏ đạn đồng và mảnh vỡ (khối đặc, có trọng lực, nảy nền)
  // ---------------------------------------------------------------------------
  function solids(name, geometry, material, count, cast) {
    const mesh = new T.InstancedMesh(geometry, dress(material), count);
    mesh.name = name; mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = false; mesh.userData.noRaycast = true; mesh.visible = false;
    for (let i = 0; i < count; i++) { mesh.setMatrixAt(i, hidden); mesh.setColorAt(i, new T.Color(1, 1, 1)); }
    root.add(mesh);
    const items = Array.from({ length: count }, () => ({ on: false, p: new T.Vector3(), v: new T.Vector3(), r: new T.Euler(), w: new T.Vector3(), size: 1, age: 0, life: 1, hops: 0 }));
    let at = 0;
    return {
      mesh, items,
      add(p, v, { size = 1, life = 1.4, color, spin = 16, bounce = .42 } = {}) {
        const it = items[at];
        it.on = true; it.p.copy(p); it.v.copy(v); it.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); it.w.set(rand(-spin, spin), rand(-spin, spin), rand(-spin, spin)); it.size = size; it.age = 0; it.life = life; it.hops = 0; it.bounce = bounce;
        if (color !== undefined) { mesh.setColorAt(at, tint.setHex(color)); mesh.instanceColor.needsUpdate = true; }
        at = (at + 1) % count; mesh.visible = true;
      },
      step(dt, groundAt, rest) {
        if (!mesh.visible) return;
        let any = false;
        items.forEach((it, i) => {
          if (!it.on) return;
          it.age += dt;
          if (it.age >= it.life) { it.on = false; mesh.setMatrixAt(i, hidden); return; }
          any = true;
          it.v.y -= 14.5 * dt; it.p.addScaledVector(it.v, dt);
          it.r.x += it.w.x * dt; it.r.y += it.w.y * dt; it.r.z += it.w.z * dt;
          const gy = groundAt(it.p.x, it.p.z, it.p.y) + rest * it.size;
          if (it.p.y <= gy) {
            it.p.y = gy;
            if (it.hops < 3 && Math.abs(it.v.y) > .55) { it.v.y = Math.abs(it.v.y) * it.bounce; it.v.x *= .55; it.v.z *= .55; it.w.multiplyScalar(.5); it.hops++; }
            else { it.v.set(0, 0, 0); it.w.set(0, 0, 0); }
          }
          const k = it.size * Math.min(1, (it.life - it.age) / .25);
          mesh.setMatrixAt(i, m4.compose(it.p, q4.setFromEuler(it.r), s3.set(k, k, k)));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (!any) mesh.visible = false;
      }
    };
  }
  const tint = new T.Color();
  // Vỏ 7,62×39: vành, rãnh móc, thân thuôn, vai và cổ
  const brass = new T.LatheGeometry([[0, 0], [5.0, 0], [5.6, .4], [5.6, 1.4], [4.8, 1.9], [4.8, 2.9], [5.65, 3.6], [5.05, 30.5], [4.25, 33.2], [4.25, 38.6], [3.85, 38.6], [3.85, 33], [0, 32]].map(([x, y]) => new T.Vector2(x * .00125, (y - 19) * .00125)), mobile ? 8 : 14);
  const casings = solids('combat_casings', brass, new T.MeshStandardMaterial({ name: 'casing_brass', color: 0xc99a3a, metalness: .92, roughness: .24 }), mobile ? 14 : 32, false);
  const rock = new T.DodecahedronGeometry(1, 0);
  { const p = rock.attributes.position, seen = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, rand(.55, 1.15)); const f = seen.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .72, p.getZ(i) * f); } rock.computeVertexNormals(); }
  const chips = solids('combat_chips', rock, new T.MeshStandardMaterial({ name: 'combat_chip', color: 0xffffff, roughness: .92, metalness: 0 }), mobile ? 30 : 90, false);

  // ---------------------------------------------------------------------------
  // 4. Chớp nòng ngoài cảnh
  // ---------------------------------------------------------------------------
  const flashes = Array.from({ length: mobile ? 2 : 4 }, () => { const f = createMuzzleFlash(T); root.add(f.group); return { ...f, t: 0 }; });
  let flashAt = 0;
  function flash(pos, dir, scale = 1) {
    const f = flashes[flashAt]; flashAt = (flashAt + 1) % flashes.length;
    f.group.position.copy(pos); f.group.quaternion.setFromUnitVectors(up, n3.copy(dir).normalize()).multiply(twist.setFromAxisAngle(up, Math.random() * 6.283));
    f.group.visible = true; f.t = 1; f.scale = scale;
  }

  // ---------------------------------------------------------------------------
  // 5. Các bài dựng sẵn
  // ---------------------------------------------------------------------------
  const vA = new T.Vector3(), vB = new T.Vector3(), side = new T.Vector3(), other = new T.Vector3();
  const frameOf = n => { side.set(Math.abs(n.y) > .9 ? 1 : 0, Math.abs(n.y) > .9 ? 0 : 1, 0).cross(n).normalize(); other.crossVectors(n, side); };

  function impact(point, normal, { dust = 0xb9ac98, metal = false, flesh = false } = {}) {
    frameOf(normal);
    const cone = (lo, hi, wide) => vA.copy(normal).multiplyScalar(rand(lo, hi)).addScaledVector(side, rand(-wide, wide)).addScaledVector(other, rand(-wide, wide));
    const n = metal ? 12 : flesh ? 8 : 6;
    for (let i = 0; i < n; i++) spark(point, cone(1.6, 6.5, metal ? 5 : 3.4), { life: rand(.12, .34), color: flesh ? 0xff7a33 : i % 2 ? 0xffd98a : 0xff9a3c, gain: metal ? 7 : 4.5 });
    glow(vB.copy(point).addScaledVector(normal, .03), { size: metal ? .34 : .22, life: .06, gain: metal ? 3 : 1.8, pull: 1 });
    if (flesh) return;
    hole(point, normal);
    if (!metal) for (let i = 0; i < 3; i++) puff(vB.copy(point).addScaledVector(normal, .04), cone(i ? .5 : 1.8, i ? 1.3 : 2.8, .5), { size: rand(.06, .10), grow: rand(4.2, 5.8), life: rand(.55, .95), a: .55, color: dust, drag: 4.2, grav: .12 });
    for (let i = 0; i < (metal ? 1 : 4); i++) chips.add(vB.copy(point).addScaledVector(normal, .03), cone(1.2, 3.8, 1.7), { size: rand(.005, .013), life: rand(.7, 1.3), color: metal ? 0x6c7278 : dust });
  }

  function muzzle(pos, dir, { scale = 1, smoke = 1, fire = true } = {}) {
    if (fire) { flash(pos, dir, scale); glow(pos, { size: .50 * scale, life: .055, color: 0xffa443, gain: .75, pull: .25 }); }
    for (let i = 0; i < Math.round(2 * smoke); i++) puff(vB.copy(pos).addScaledVector(dir, .10 + i * .12), vA.copy(dir).multiplyScalar(rand(1.2, 2.6) * scale).add(other.set(rand(-.2, .2), rand(.1, .4), rand(-.2, .2))), { size: .045 * scale, grow: 5.5, life: rand(.35, .6), a: .26, heat: .10, drag: 3.6 });
  }

  // Nòng pháo tăng: lưỡi lửa, khói cuộn hai bên, bụi hắt dưới đất
  function cannon(pos, dir, groundY, fire = true) {
    if (fire) flash(pos, dir, 5.2);
    glow(pos, { size: fire ? 2.6 : 1.1, life: .10, color: 0xffa040, gain: fire ? 1.1 : .45, pull: fire ? 1.2 : .2 });
    for (let i = 0; i < 12; i++) puff(vB.copy(pos).addScaledVector(dir, i * .13), vA.copy(dir).multiplyScalar(rand(2, 9) * (i % 3 ? 1 : .4)).add(other.set(rand(-1.6, 1.6), rand(-.1, 1.4), rand(-1.6, 1.6))), { size: rand(.16, .30), grow: rand(3.6, 5), life: rand(1.0, 2.0), a: .62, heat: i < 5 ? .55 : .1, drag: 3.2, color: 0xd9d4ca });
    for (let i = 0; i < 9; i++) spark(pos, vA.copy(dir).multiplyScalar(rand(8, 22)).add(other.set(rand(-3, 3), rand(-1, 4), rand(-3, 3))), { life: rand(.25, .5), size: .011 });
    if (pos.y - groundY < 3) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; puff(vB.set(pos.x + Math.cos(a) * .7, groundY + .12, pos.z + Math.sin(a) * .7), vA.set(Math.cos(a) * rand(2, 4.4), rand(.1, .6), Math.sin(a) * rand(2, 4.4)), { size: .20, grow: 4.4, life: rand(.8, 1.4), a: .30, color: 0xb8a891, drag: 3 }); }
  }

  function explode(point, normal, groundY) {
    const c = vB.copy(point).addScaledVector(normal, .15), base = Math.min(c.y, Math.max(groundY, c.y - 1.2));
    // Trong ô khung hình, nền đất nằm dưới tâm một khoảng 0,85 bán kính
    const S = 3.5;
    emit(BOOM, { x: c.x, y: base + S * .8, z: c.z }, null, { life: 2.7, size: S, grow: 1.16, base, color: 0x5f5850, a: 1, heat: 2.0, flip: sunSide });
    glow({ x: c.x, y: base + 1.1, z: c.z }, { size: 5.2, life: .13, color: 0xffa850, gain: 1.5, pull: 3 });
    ring({ x: c.x, y: base + .10, z: c.z }, { x: 0, y: 1, z: 0 }, { size: .9, grow: 6.4, life: .38, heat: .05 });
    for (let i = 0; i < (mobile ? 20 : 44); i++) {
      const a = Math.random() * 6.283, e = rand(.08, 1.35), s = rand(7, 24);
      spark({ x: c.x, y: base + .5, z: c.z }, vA.set(Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s * .8, Math.sin(a) * Math.cos(e) * s), { life: rand(.5, 1.25), size: rand(.012, .024), long: .026, color: i % 3 ? 0xff9a3c : 0xffdf9c, gain: 6, drag: 1.1, floor: groundY });
    }
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + rand(-.2, .2), s = rand(4.5, 9); puff({ x: c.x + Math.cos(a) * .8, y: base + .22, z: c.z + Math.sin(a) * .8 }, vA.set(Math.cos(a) * s, rand(.2, 1.1), Math.sin(a) * s), { size: rand(.34, .55), grow: rand(3.6, 4.8), life: rand(1.1, 2.1), a: .44, color: 0xa99a86, drag: 3.1 }); }
    // Vài sợi khói kéo theo mảnh vỡ
    for (let i = 0; i < 5; i++) { const a = Math.random() * 6.283, e = rand(.5, 1.2), s = rand(6, 10); for (let k = 0; k < 5; k++) puff({ x: c.x, y: base + .6, z: c.z }, vA.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(s * (1 - k * .15)), { size: .13 - k * .012, grow: 4, life: 1.5, a: .5, color: 0x77716a, drag: 2.1, grav: 2.2, heat: k ? 0 : .5 }); }
    for (let i = 0; i < (mobile ? 12 : 34); i++) { const a = Math.random() * 6.283, s = rand(2, 9); chips.add({ x: c.x + rand(-.3, .3), y: base + .3, z: c.z + rand(-.3, .3) }, vA.set(Math.cos(a) * s, rand(3.5, 11), Math.sin(a) * s), { size: rand(.025, .085), life: rand(1.6, 3), color: [0x6d655c, 0x8c8478, 0x4a4540, 0x8a4a38][i % 4], bounce: .35 }); }
    // Khói đen còn đọng lại, bốc chậm rồi tan
    for (let i = 0; i < 7; i++) puff({ x: c.x + rand(-1, 1), y: base + rand(.6, 1.8), z: c.z + rand(-1, 1) }, vA.set(rand(-.5, .5), rand(.5, 1.1), rand(-.5, .5)), { delay: rand(.35, .9), size: rand(.9, 1.3), grow: rand(2.0, 2.7), life: rand(3, 4.6), a: .50, fadeIn: .5, color: 0x4d4843, drag: .7, grav: -.12, spin: rand(-.25, .25) });
    scorch(vB.copy(point), normal, rand(2.2, 2.8));
  }

  // ---------------------------------------------------------------------------
  // 6. Mỗi khung
  // ---------------------------------------------------------------------------
  const order = [], sunDir = new T.Vector3(-1, 1, 0);
  function light({ night = 0, cloudiness = 0, sunColor = null, lampOn = 0, sunDirection = null } = {}) {
    if (sunDirection) sunDir.copy(sunDirection);
    const day = 1 - night, dim = 1 - .75 * cloudiness;
    uniforms.uAmb.value.set(.50 * day + .055 * night + .17 * lampOn, .58 * day + .070 * night + .13 * lampOn, .70 * day + .115 * night + .08 * lampOn);
    const s = sunColor ?? { r: 1, g: .93, b: .80 };
    uniforms.uSun.value.set(s.r, s.g, s.b).multiplyScalar(1.05 * day * dim + .05 * night);
  }

  // beams: vệt đạn đang bay của khung này [{a, b, width, color, alpha}]
  function update(dt, camera, groundAt, beams = []) {
    let n = 0;
    for (const q of live) {
      q.age += dt;
      if (q.age >= q.life) { spare.push(q); continue; }
      live[n++] = q;
      if (q.age < 0) continue;
      q.vy -= q.grav * dt;
      const k = Math.max(0, 1 - q.drag * dt);
      q.vx *= k; q.vy *= k; q.vz *= k;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.spin * dt;
      if (q.soil === null && (q.kind === PUFF || q.kind === BOOM)) q.soil = groundAt(q.x, q.z, q.y + .3);
      if (q.floor !== null && q.y < q.floor + .02) { q.y = q.floor + .02; q.vy = Math.abs(q.vy) * .35; q.vx *= .6; q.vz *= .6; }
    }
    live.length = n;
    order.length = 0;
    const e = camera.matrixWorldInverse.elements;
    // Khói nướng sẵn nắng từ bên trái: nắng thật ở bên phải thì lật ô ảnh
    sunSide = e[0] * sunDir.x + e[4] * sunDir.y + e[8] * sunDir.z > 0 ? -1 : 1;
    for (const q of live) if (q.age >= 0) { q.depth = e[2] * q.x + e[6] * q.y + e[10] * q.z; order.push(q); }
    order.sort((a, b) => a.depth - b.depth);
    const [P, V, C, F] = attr.map(a => a.array);
    let i = 0;
    const put = (x, y, z, s, a, b, c, d, r, g, bl, al, k, f, ro, h) => { const o = i * 4; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = s; V[o] = a; V[o + 1] = b; V[o + 2] = c; V[o + 3] = d; C[o] = r; C[o + 1] = g; C[o + 2] = bl; C[o + 3] = al; F[o] = k; F[o + 1] = f; F[o + 2] = ro; F[o + 3] = h; i++; };
    for (const q of order) {
      if (i >= MAX) break;
      const u = q.age / q.life, out = 1 - u, ease = 1 - (1 - u) * (1 - u), s = q.size * (1 + (q.grow - 1) * (q.kind === BOOM ? u : ease));
      let a = q.a * (q.kind === BOOM ? Math.min(1, out / .5) : out ** q.power);
      if (q.fadeIn) a *= Math.min(1, q.age / q.fadeIn);
      if (q.kind === SPARK) put(q.x, q.y, q.z, q.size * (.5 + .5 * out), q.vx * q.long, q.vy * q.long, q.vz * q.long, 0, q.r, q.g, q.b, a, SPARK, 0, 0, 0);
      else if (q.kind === RING) put(q.x, q.y, q.z, s, q.nx, q.ny, q.nz, 0, q.r, q.g, q.b, a, RING, 0, 0, q.heat * out);
      // Vụ nổ: đầu chạy đúng nhịp mô phỏng, về sau chậm dần cho khói đọng lại
      else put(q.x, q.base === null ? q.y : q.base + s * .80, q.z, s, q.pull || Math.min(s * .45, 1.4), q.soil ?? 0, q.soil === null ? 0 : 1, q.flip, q.r, q.g, q.b, a, q.kind, q.kind === BOOM ? Math.min(62.98, 63 * (1 - (1 - u) ** 1.64)) : q.frame, q.rot, q.kind === BOOM ? q.heat : q.heat * Math.max(0, 1 - u * 5));
    }
    for (const b of beams) { if (i >= MAX) break; put((b.a.x + b.b.x) / 2, (b.a.y + b.b.y) / 2, (b.a.z + b.b.z) / 2, b.width, (b.b.x - b.a.x) / 2, (b.b.y - b.a.y) / 2, (b.b.z - b.a.z) / 2, 0, b.r, b.g, b.bl, b.alpha, STREAK, 0, 0, 0); }
    geo.instanceCount = i; soft.visible = i > 0;
    if (i) for (const a of attr) { a.clearUpdateRanges(); a.addUpdateRange(0, i * 4); a.needsUpdate = true; }

    casings.step(dt, groundAt, .006); chips.step(dt, groundAt, .5);

    let any = false, touched = false;
    marks.forEach((m, k) => {
      if (!m.on) return;
      m.age += dt;
      if (m.age >= m.life) { m.on = false; decals.setMatrixAt(k, hidden); decals.instanceMatrix.needsUpdate = true; return; }
      any = true;
      const f = m.strength * Math.min(1, (m.life - m.age) / 3);
      if (f !== tile.getW(k)) { tile.setW(k, f); touched = true; }
    });
    if (touched) tile.needsUpdate = true;
    decals.visible = any;

    for (const f of flashes) if (f.t > 0) {
      f.t -= dt / .055;
      f.group.visible = f.t > 0;
      if (f.t > 0) { f.group.scale.setScalar(f.scale * (1.0 + .5 * f.t)); f.coreMat.opacity = .95 * f.t; f.petalMat.opacity = .85 * f.t; }
    }
  }

  return { root, spark, puff, glow, ring, hole, scorch, impact, muzzle, cannon, explode, light, update, casing: (p, v) => casings.add(p, v, { life: 2.2 }), chip: (p, v, o) => chips.add(p, v, o) };
}
