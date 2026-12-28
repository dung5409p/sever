// =============================================================================
// MƯA RÀO — hạt mưa, tia bắn và nước nhỏ mái hiên, tất cả chạy trên GPU (3 draw call).
// Bản đồ che mưa: chụp một lần từ trên xuống, mỗi điểm lưu độ cao mặt trên cùng. Nhờ nó mưa
// không lọt vào hành lang, tia bắn nằm đúng trên mái, xe, ghế; mặt sân dưới mái thì khô.
// =============================================================================
const COVER_GLSL = /* glsl */`
uniform sampler2D uCover; uniform vec4 uCoverRect; uniform float uHasCover;
float coverAt(vec2 xz){
  vec2 c = vec2(xz.x - uCoverRect.x, uCoverRect.y - xz.y) * uCoverRect.zw;
  if (uHasCover < .5 || c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1.) return 0.;
  return textureLod(uCover, c, 0.).r;
}`;

const COMMON_GLSL = /* glsl */`
uniform float uTime, uAmount, uViewH, uLampOn;
uniform vec3 uEye, uFocus, uWind, uLampColor;
uniform vec4 uLamp[8];
${COVER_GLSL}
varying vec2 vP; varying float vA, vK, vSeed; varying vec3 vGlow;
const vec4 GONE = vec4(2., 2., 2., 1.);
vec3 lampGlow(vec3 p){
  float g = 0.;
  if (uLampOn > .01) for (int i = 0; i < 8; i++) { vec3 d = p - uLamp[i].xyz; g += uLamp[i].w / (1. + dot(d, d) * .55); }
  return uLampColor * g * uLampOn;
}
float pixelSize(float depth){ return 2. * (isOrthographic ? 1. : max(.05, depth)) / (projectionMatrix[1][1] * uViewH); }
// Vệt nước: trải quad dọc theo hướng rơi, không bao giờ mảnh hơn một điểm ảnh
vec4 streak(vec3 p, vec3 axis, float len, float width, out float thin){
  vec4 mv = viewMatrix * vec4(p, 1.);
  vec3 av = mat3(viewMatrix) * axis, side = cross(av, isOrthographic ? vec3(0., 0., 1.) : normalize(-mv.xyz));
  side /= max(length(side), 1e-3);
  float w = max(width, pixelSize(-mv.z) * 1.2);
  thin = width / w;
  mv.xyz += av * (position.y * len) + side * (position.x * w);
  return projectionMatrix * mv;
}
// Tia bắn: quad đứng quay mặt về máy quay, chân đặt đúng mặt nước
vec4 crown(vec3 p, float size, out float thin){
  vec4 mv = viewMatrix * vec4(p, 1.);
  vec3 up = mat3(viewMatrix) * vec3(0., 1., 0.);
  float px = pixelSize(-mv.z);
  thin = smoothstep(1.2, 4.5, size / px);
  mv.xyz += vec3(1., 0., 0.) * (position.x * 2. * size) + normalize(up + vec3(0., .35, 0.)) * ((position.y + .5) * size * 1.25);
  return projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */`
uniform vec3 uSky;
varying vec2 vP; varying float vA, vK, vSeed; varying vec3 vGlow;
void main(){
  float a;
  if (vK < 0.) {
    float x = vP.x * 2.;
    a = (1. - x * x) * smoothstep(-.5, .10, vP.y) * smoothstep(.5, .30, vP.y);
  } else {
    // Vương miện nước: sáu giọt văng theo quỹ đạo ném, chân là vòng sóng loang
    vec2 p = vec2(vP.x * 2., vP.y + .5); a = 0.;
    for (int i = 0; i < 6; i++) {
      float f = float(i), r = fract(sin(f * 12.9898 + vSeed * 78.233) * 43758.5453);
      vec2 q = vec2((f / 5. * 2. - 1.) * (.50 + .45 * r) * vK, (1.55 + 1.05 * r) * vK - (2.0 + .6 * r) * vK * vK);
      a += smoothstep(.115, .035, length((p - q) * vec2(1., .82)));
    }
    a += smoothstep(.13, .0, abs(p.y - .03)) * smoothstep(.20, .0, abs(abs(p.x) - vK * .9)) * .55;
    a = min(a, 1.) * (1. - vK * vK);
  }
  gl_FragColor = vec4(uSky + vGlow, a * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createRain(T, {mobile = false, lamps = []} = {}) {
  const SIZE = mobile ? 512 : 1024, RECT = {minX: -72, maxX: 72, minZ: -80, maxZ: 64};
  const group = new T.Group(); group.name = 'rain'; group.visible = false;
  const U = {
    uTime: {value: 0}, uAmount: {value: 0}, uViewH: {value: 1080}, uLampOn: {value: 0}, uLampColor: {value: new T.Color(1.0, .72, .38)},
    uEye: {value: new T.Vector3()}, uFocus: {value: new T.Vector3()}, uWind: {value: new T.Vector3(-1.5, 0, .55)},
    uLamp: {value: Array.from({length: 8}, () => new T.Vector4(0, -99, 0, 0))},
    uSky: {value: new T.Color(.62, .67, .72)},
    uCover: {value: null}, uCoverRect: {value: new T.Vector4(RECT.minX, RECT.maxZ, 1 / (RECT.maxX - RECT.minX), 1 / (RECT.maxZ - RECT.minZ))}, uHasCover: {value: 0}
  };
  const materials = [];
  const layer = (vertex, own = {}) => {
    const m = new T.ShaderMaterial({uniforms: {...U, ...own}, vertexShader: COMMON_GLSL + vertex, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: T.DoubleSide});
    materials.push(m); return m;
  };
  const quad = new T.PlaneGeometry(1, 1);
  const instanced = (count, fill, itemSize = 4) => {
    const g = new T.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    const seed = new Float32Array(count * itemSize); fill(seed);
    g.setAttribute('aSeed', new T.InstancedBufferAttribute(seed, itemSize)); g.instanceCount = count;
    return g;
  };
  const noise = a => { for (let i = 0; i < a.length; i++) a[i] = Math.random(); };
  const add = (geometry, material, order) => {
    const m = new T.Mesh(geometry, material); m.frustumCulled = false; m.renderOrder = order; m.userData.noRaycast = true; m.matrixAutoUpdate = false; group.add(m); return m;
  };

  // --- Hạt mưa: hai hộp lặp vô tận quanh máy quay, hộp gần rõ nét, hộp xa thành màn ---
  const FALL = /* glsl */`
attribute vec4 aSeed; uniform vec3 uBox; uniform vec3 uDrop;
void main(){
  float speed = mix(8.2, 11.5, aSeed.w), pick = fract(aSeed.x * 91.7 + aSeed.z * 37.3);
  vec3 vel = vec3(uWind.x, -speed, uWind.z);
  vec3 p = uEye + mod(aSeed.xyz * uBox + vel * uTime - uEye + uBox * .5, uBox) - uBox * .5;
  vP = position.xy; vK = -1.; vSeed = 0.; vGlow = vec3(0.); vA = 0.; gl_Position = GONE;
  if (pick > uAmount || p.y < coverAt(p.xz) + .04) return;
  float thin; gl_Position = streak(p, normalize(vel), uDrop.x * mix(.7, 1.35, pick), uDrop.y, thin);
  vec2 q = abs(p.xz - uEye.xz) / uBox.xz;
  vA = uDrop.z * thin * (1. - smoothstep(.34, .5, max(q.x, q.y))) * (isOrthographic ? 1. : smoothstep(1.4, 4.2, distance(p, cameraPosition)));
  vGlow = lampGlow(p) * 1.5;
}`;
  const near = add(instanced(mobile ? 700 : 2400, noise), layer(FALL, {uBox: {value: new T.Vector3(17, 13, 17)}, uDrop: {value: new T.Vector3(.34, .0042, .52)}}), 1020);
  const far = add(instanced(mobile ? 1300 : 5600, noise), layer(FALL, {uBox: {value: new T.Vector3(58, 26, 58)}, uDrop: {value: new T.Vector3(.62, .010, .30)}}), 1019);

  // --- Tia bắn trên mặt trên cùng của mọi thứ ---
  const SPLASH = /* glsl */`
attribute vec4 aSeed; uniform float uRange;
void main(){
  float life = mix(.17, .32, aSeed.w), clock = uTime / life + aSeed.x * 37., id = floor(clock);
  vP = position.xy; vK = fract(clock); vSeed = fract(id * .137 + aSeed.y); vGlow = vec3(0.); vA = 0.; gl_Position = GONE;
  if (aSeed.z > uAmount) return;
  vec2 h = fract(sin(vec2(dot(vec2(id, aSeed.y * 311.7), vec2(12.9898, 78.233)), dot(vec2(id, aSeed.z * 174.3), vec2(39.346, 11.135)))) * 43758.5453);
  vec2 xz = uFocus.xz + mod(h * uRange - uFocus.xz + uRange * .5, uRange) - uRange * .5;
  vec3 p = vec3(xz.x, coverAt(xz) + .02, xz.y);
  float thin; gl_Position = crown(p, .050 + .045 * vSeed, thin);
  vA = .62 * thin; vGlow = lampGlow(p + vec3(0., .3, 0.)) * 1.3;
}`;
  const splash = add(instanced(mobile ? 420 : 2200, noise), layer(SPLASH, {uRange: {value: mobile ? 18 : 30}}), 1018);

  // --- Nước nhỏ từ mép mái: rơi tự do, chạm đất thì vỡ ---
  const DRIP = /* glsl */`
attribute vec4 aSeed; // x, z, mép mái, mặt dưới
uniform float uWet;
void main(){
  float r = fract(sin(dot(aSeed.xy, vec2(12.9898, 78.233))) * 43758.5453), period = mix(.55, 2.3, r * r) / max(uWet, .15);
  float clock = uTime / period + r * 17., s = fract(clock) * period, high = aSeed.z - aSeed.w, land = sqrt(2. * high / 9.8);
  vec3 p = vec3(aSeed.x, aSeed.z - 4.9 * s * s, aSeed.y);
  vP = position.xy; vSeed = fract(floor(clock) * .173 + r); vK = -1.; vGlow = vec3(0.); vA = 0.; gl_Position = GONE;
  if (uWet < .04 || distance(p.xz, uFocus.xz) > 34.) return;
  float thin;
  if (s < land) { gl_Position = streak(p, vec3(0., -1., 0.), clamp(9.8 * s * .030, .022, .24), .0065, thin); vA = .78 * thin; }
  else if (s < land + .26) { vK = (s - land) / .26; p.y = aSeed.w + .02; gl_Position = crown(p, .085, thin); vA = .72 * thin; }
  else return;
  vA *= min(1., uWet * 1.6); vGlow = lampGlow(p) * 1.5;
}`;
  const wet = {value: 0};
  let drip = null;
  function placeDrips(edges) {
    const limit = mobile ? 700 : 2600, step = Math.max(1, edges.length / limit), pick = [];
    for (let i = 0; i < edges.length; i += step) pick.push(edges[Math.floor(i)]);
    if (!pick.length) return;
    drip = add(instanced(pick.length, a => pick.forEach((e, i) => a.set(e, i * 4))), layer(DRIP, {uWet: wet}), 1021);
    drip.visible = group.visible;
  }

  // --- Bản đồ che mưa ---
  let target = null;
  function bake(renderer, scene, meshes, open = []) {
    if (target || !renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return;
    target = new T.WebGLRenderTarget(SIZE, SIZE, {type: T.HalfFloatType, format: T.RGBAFormat, colorSpace: T.NoColorSpace, depthBuffer: true, generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter});
    const w = (RECT.maxX - RECT.minX) / 2, d = (RECT.maxZ - RECT.minZ) / 2, eye = new T.OrthographicCamera(-w, w, d, -d, 1, 80);
    eye.position.set((RECT.minX + RECT.maxX) / 2, 60, (RECT.minZ + RECT.maxZ) / 2); eye.up.set(0, 0, -1); eye.lookAt(eye.position.x, 0, eye.position.z); eye.updateMatrixWorld();
    const height = new T.ShaderMaterial({side: T.DoubleSide,
      vertexShader: 'varying float vH;\nvoid main(){ vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n p = modelMatrix * p; vH = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'varying float vH;\nvoid main(){ gl_FragColor = vec4(vH, 0., 0., 1.); }'});
    const LAYER = 29, shown = open.map(o => o.visible), keep = {bg: scene.background, over: scene.overrideMaterial, rt: renderer.getRenderTarget(), auto: renderer.shadowMap.autoUpdate, need: renderer.shadowMap.needsUpdate, alpha: renderer.getClearAlpha(), color: renderer.getClearColor(new T.Color())};
    for (const m of meshes) m.layers.enable(LAYER);
    eye.layers.set(LAYER);
    try {
      open.forEach(o => { o.visible = true; });
      scene.background = null; scene.overrideMaterial = height; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
      renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, eye);
    } finally {
      open.forEach((o, i) => { o.visible = shown[i]; });
      scene.background = keep.bg; scene.overrideMaterial = keep.over; renderer.shadowMap.autoUpdate = keep.auto; renderer.shadowMap.needsUpdate = keep.need;
      renderer.setRenderTarget(keep.rt); renderer.setClearColor(keep.color, keep.alpha);
      for (const m of meshes) m.layers.disable(LAYER);
      height.dispose();
    }
    U.uCover.value = target.texture; U.uHasCover.value = 1;
    if (!drip) findEdges(renderer);
  }
  // Mất ngữ cảnh GPU: bản đồ chỉ nằm trên card nên phải nướng lại
  function forget() { target?.dispose(); target = null; U.uHasCover.value = 0; }
  // Đọc ngược bản đồ, tìm chỗ mép mái cao hơn mặt dưới từ 1.9 m trở lên
  async function findEdges(renderer) {
    const raw = new Uint16Array(SIZE * SIZE * 4);
    try { await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE, raw); } catch { return; }
    const at = (x, y) => T.DataUtils.fromHalfFloat(raw[(y * SIZE + x) * 4]), sx = (RECT.maxX - RECT.minX) / SIZE, sz = (RECT.maxZ - RECT.minZ) / SIZE, edges = [];
    for (let y = 3; y < SIZE - 3; y++) for (let x = 3 + y % 2; x < SIZE - 3; x += 2) {
      const h = at(x, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const roof = at(x + dx * 2, y + dy * 2);
        if (roof < 2.1 || roof - h < 1.9 || at(x + dx * 3, y + dy * 3) < roof - .35) continue;
        edges.push([RECT.minX + (x + .5 + dx * .7) * sx, RECT.maxZ - (y + .5 + dy * .7) * sz, roof - .06, Math.max(0, h)]);
        break;
      }
    }
    // Trộn thứ tự để khi chọn thưa không ra hàng lối
    for (let i = edges.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [edges[i], edges[k]] = [edges[k], edges[i]]; }
    placeDrips(edges);
  }

  const day = new T.Color(.60, .645, .69), dark = new T.Color(.030, .040, .058), buffer = new T.Vector2();
  let lampAt = -1;
  function update({t, dt, amount, damp, camera, focus, night = 0, lampOn = 0, renderer}) {
    const on = amount > .02 || damp > .04;
    group.visible = on;
    if (!on) return;
    near.visible = far.visible = splash.visible = amount > .02;
    if (drip) drip.visible = damp > .04;
    U.uTime.value = t % 900; U.uAmount.value = amount; wet.value = damp; U.uLampOn.value = lampOn;
    U.uSky.value.copy(day).lerp(dark, night);
    U.uViewH.value = renderer.getDrawingBufferSize(buffer).y;
    U.uFocus.value.copy(focus);
    // Máy quay trực giao đứng rất xa: hộp mưa phải bao quanh người chơi
    if (camera.isOrthographicCamera) U.uEye.value.set(focus.x, focus.y + 5, focus.z); else U.uEye.value.copy(camera.position);
    if (lampOn > .01 && t - lampAt > .4 || t < lampAt) {
      lampAt = t;
      const by = lamps.map(l => [l, (l[0] - focus.x) ** 2 + (l[2] - focus.z) ** 2]).sort((a, b) => a[1] - b[1]);
      U.uLamp.value.forEach((v, i) => { const l = by[i]?.[0]; if (l) v.set(l[0], l[1], l[2], l[3] ?? 1); else v.set(0, -99, 0, 0); });
    }
  }
  function dispose() { target?.dispose(); quad.dispose(); for (const o of group.children) o.geometry.dispose(); for (const m of materials) m.dispose(); }

  return {group, update, bake, forget, dispose, cover: {map: U.uCover, rect: U.uCoverRect, has: U.uHasCover}, get baked() { return !!target; }};
}
