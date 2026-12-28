// =============================================================================
// ITEM FX - hiệu ứng ánh sáng cho vật phẩm: chùm đèn, lửa nitro, khói pháo, chớp nòng
// Texture mềm sinh một lần; mọi vật liệu cộng sáng đều depthWrite=false.
// =============================================================================

const cache = new WeakMap();
function bag(T) {
  if (!cache.has(T)) cache.set(T, {});
  return cache.get(T);
}
function memo(T, key, make) {
  const b = bag(T);
  return b[key] || (b[key] = make());
}

function radialTexture(T, stops, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), h = size / 2;
  const r = g.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, col] of stops) r.addColorStop(o, col);
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

// Chùm đèn pha trong không khí: đậm ở gốc, mềm ở mép nón, rực lên khi nhìn thẳng vào đèn và tan trước khi chạm đất.
export function createBeam(T, { color = 0xeaf4ff, radius = 0.4, length = 4, tilt = 0.04, height = 0.5 } = {}) {
  const geo = memo(T, `beam${radius}|${length}|${tilt}`, () => {
    const g = new T.ConeGeometry(radius, length, 40, 10, true);
    g.translate(0, -length / 2, 0);
    g.rotateX(-Math.PI / 2 + tilt);
    return g;
  });
  const uniforms = { uColor: { value: new T.Color(color) }, uK: { value: 0 }, uHeight: { value: height } };
  const material = new T.ShaderMaterial({
    name: 'beam', uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true, blending: T.AdditiveBlending,
    vertexShader: `uniform float uHeight; varying vec3 vN, vV, vA; varying vec2 vK;
      void main(){
        vec4 v = modelViewMatrix * vec4(position, 1.);
        vN = normalMatrix * normal; vV = -v.xyz; vA = normalMatrix * vec3(0., 0., 1.); vK = vec2(1. - uv.y, position.y + uHeight);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uK; varying vec3 vN, vV, vA; varying vec2 vK;
      void main(){
        vec3 V = normalize(vV);
        float edge = abs(dot(normalize(vN), V)), t = vK.x, toward = max(dot(V, normalize(vA)), 0.);
        float a = uK * edge * edge * edge * exp(-3.2 * t) * (1. - t) * smoothstep(.0, .42, vK.y) * (.55 + 1.9 * toward * toward * toward * toward);
        #ifdef TONE_MAPPING
        a = min(1., a * 2.4);      // vẽ thẳng ra màn hình: cộng sáng sau khi đã mã hoá màu nên cần đậm hơn
        #endif
        gl_FragColor = vec4(uColor * 1.5, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  // Nơi dùng chỉnh độ đậm qua material.opacity như mọi vật liệu khác
  Object.defineProperty(material, 'opacity', { get: () => uniforms.uK.value, set(v) { uniforms.uK.value = v; } });
  material.opacity = 0;
  const mesh = new T.Mesh(geo, material);
  mesh.name = 'beam';
  mesh.visible = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.noRaycast = true;
  return { mesh, material };
}

// Lửa nitro: lõi trắng xanh, vân sốc chạy dọc luồng xả, đuôi tan vào không khí.
export function createJet(T, { length = 0.95, radius = 0.075 } = {}) {
  const uniforms = { uTime: { value: 0 }, uPower: { value: 1 } };
  const geo = memo(T, `jet${length}|${radius}`, () => {
    const g = new T.CylinderGeometry(radius * 0.25, radius, length, 20, 12, true);
    g.translate(0, length / 2, 0);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vFace;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.xy *= 1.0 + sin(uv.y * 26.0 - uTime * 42.0) * 0.10 * uv.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying float vFace;
      uniform float uTime, uPower;
      void main() {
        float y = vUv.y;
        float shock = 0.62 + 0.38 * pow(abs(sin(y * 15.0 - uTime * 9.0)), 3.0);
        float body = pow(clamp(vFace, 0.0, 1.0), 1.4) * pow(clamp(1.0 - y, 0.0, 1.0), 1.35) * smoothstep(0.0, 0.04, y + 0.02);
        vec3 col = mix(vec3(0.42, 0.76, 1.0) * 1.35, vec3(0.06, 0.26, 1.0) * 1.25, smoothstep(0.0, 0.32, y));
        col = mix(col, vec3(1.0, 0.30, 0.06) * 1.1, smoothstep(0.42, 0.95, y));
        gl_FragColor = vec4(col * body * shock * uPower, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(geo, material);
  mesh.name = 'jet';
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.noRaycast = true;
  return { mesh, uniforms };
}

// Chớp lửa đầu nòng: lõi nóng + 5 cánh sao + quầng, hướng +Z. set(f) với f 1 -> 0.
export function createMuzzleFlash(T) {
  const star = memo(T, 'flashStar', () => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.translate(128, 128);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) {
      g.save();
      g.rotate((i / 10) * Math.PI * 2 + (i % 2) * 0.1);
      const l = i % 2 ? 66 : 122, w = i % 2 ? 11 : 15;
      const k = g.createLinearGradient(0, 0, l, 0);
      k.addColorStop(0, 'rgba(255,236,180,0.95)'); k.addColorStop(0.35, 'rgba(255,168,60,0.60)'); k.addColorStop(1, 'rgba(255,80,10,0)');
      g.fillStyle = k;
      g.beginPath(); g.moveTo(0, -w); g.quadraticCurveTo(l * 0.4, -w * 0.5, l, 0); g.quadraticCurveTo(l * 0.4, w * 0.5, 0, w); g.fill();
      g.restore();
    }
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 74);
    r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.3, 'rgba(255,214,120,0.75)'); r.addColorStop(1, 'rgba(255,110,20,0)');
    g.fillStyle = r; g.fillRect(-128, -128, 256, 256);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  });
  const tongue = memo(T, 'flashTongue', () => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    for (const [w, l, col] of [[30, 250, '255,96,16'], [21, 205, '255,170,64'], [11, 150, '255,246,214']]) {
      const k = g.createLinearGradient(0, 0, l, 0);
      k.addColorStop(0, `rgba(${col},0.95)`); k.addColorStop(0.55, `rgba(${col},0.55)`); k.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = k; g.beginPath(); g.moveTo(0, 32 - w * 0.4); g.quadraticCurveTo(l * 0.32, 32 - w, l, 32); g.quadraticCurveTo(l * 0.32, 32 + w, 0, 32 + w * 0.4); g.fill();
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  });
  const params = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide };
  const coreMat = new T.MeshBasicMaterial({ map: star, color: new T.Color(1.7, 1.25, 0.85), ...params });
  const petalMat = new T.MeshBasicMaterial({ map: tongue, color: new T.Color(1.6, 1.1, 0.7), ...params });
  const group = new T.Group();
  group.name = 'muzzle_flash';
  group.visible = false;
  const face = new T.Mesh(memo(T, 'flashFace', () => new T.PlaneGeometry(0.20, 0.20)), coreMat);
  face.position.z = 0.012;
  group.add(face);
  const blade = memo(T, 'flashBlade', () => { const g = new T.PlaneGeometry(0.24, 0.075); g.translate(0.115, 0, 0); g.rotateY(-Math.PI / 2); return g; });
  for (let i = 0; i < 3; i++) {
    const b = new T.Mesh(blade, petalMat);
    b.rotation.z = (i * Math.PI) / 3;
    group.add(b);
  }
  group.traverse(o => { o.castShadow = o.receiveShadow = false; o.userData.noRaycast = true; });
  return { group, coreMat, petalMat };
}

// Khói pháo hiệu + giấy màu: sprite khói mềm thay cho khối cầu.
export function createPuffPool(T) {
  const smoke = memo(T, 'smoke', () => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 46; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 34, r = 12 + rnd() * 20, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
      const k = g.createRadialGradient(x, y - r * 0.25, 0, x, y, r), v = 176 + Math.round((1 - y / 128) * 74);
      k.addColorStop(0, `rgba(${v},${v},${v},0.26)`); k.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = k; g.fillRect(0, 0, 128, 128);
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  });
  const puffGroup = new T.Group();
  puffGroup.name = 'tank_puff_pool';
  puffGroup.visible = false;
  const palette = [0xff4d6d, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xf72585, 0xffffff];
  const confetti = memo(T, 'confetti', () => new T.PlaneGeometry(0.075, 0.05));
  const puffParticles = [];
  const push = (kind, mesh, mat, spin) => {
    mesh.userData.noRaycast = true;
    puffGroup.add(mesh);
    puffParticles.push({ kind, mesh, mat, vx: 0, vy: 0, vz: 0, spin });
  };
  for (let i = 0; i < 14; i++) {
    const mat = new T.SpriteMaterial({ map: smoke, color: 0xe9e4da, transparent: true, opacity: 0, depthWrite: false, rotation: Math.random() * 6.28 });
    push('smoke', new T.Sprite(mat), mat, (Math.random() - 0.5) * 3);
  }
  for (let i = 0; i < 24; i++) {
    const mat = new T.MeshBasicMaterial({ color: palette[i % palette.length], transparent: true, opacity: 0, side: T.DoubleSide });
    push('confetti', new T.Mesh(confetti, mat), mat, (Math.random() - 0.5) * 14);
  }
  return { puffGroup, puffParticles };
}

export function glowSprite(T, color = 0xffa040, size = 0.3) {
  const map = memo(T, 'glow', () => radialTexture(T, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.42)'], [0.6, 'rgba(255,255,255,0.09)'], [1, 'rgba(255,255,255,0)']]));
  const material = new T.SpriteMaterial({ map, color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
  const sprite = new T.Sprite(material);
  sprite.scale.setScalar(size);
  sprite.userData.noRaycast = true;
  return { sprite, material };
}

// Khói nhang: mỗi que một dải mềm luôn quay mặt về camera, uốn lượn và tan dần. 1 draw call.
export function createWisps(T, tips, { height = 1.4, color = 0xe9edf2 } = {}) {
  const SEG = 34, n = tips.length, geo = new T.BufferGeometry();
  const base = new Float32Array(n * (SEG + 1) * 2 * 3), info = new Float32Array(n * (SEG + 1) * 2 * 3), index = [];
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j <= SEG; j++) for (const side of [-1, 1]) {
    base.set(tips[i], k * 3); info.set([j / SEG, side, i * 1.7 + .4], k * 3);
    if (j < SEG && side < 0) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    k++;
  }
  geo.setAttribute('position', new T.BufferAttribute(base, 3)); geo.setAttribute('info', new T.BufferAttribute(info, 3)); geo.setIndex(index);
  geo.boundingSphere = new T.Sphere(new T.Vector3(tips[0][0], tips[0][1] + height / 2, tips[0][2]), height);
  const uniforms = { uTime: { value: 0 }, uK: { value: 0 }, uLight: { value: 1 }, uH: { value: height }, uColor: { value: new T.Color(color) } };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: true,
    vertexShader: `attribute vec3 info; uniform float uTime, uH; varying vec3 vI;
      void main(){
        float t = info.x, s = info.z, y = t * uH, rise = uTime * .55;
        vec3 p = position + vec3(0., y, 0.);
        float sway = t * t;
        p.x += (sin(y * 4.2 - rise * 3.1 + s * 5.) * .055 + sin(y * 9.7 - rise * 5.3 + s * 11.) * .022 + sin(uTime * .31 + s) * .16) * sway;
        p.z += (cos(y * 3.7 - rise * 2.7 + s * 3.) * .050 + cos(uTime * .23 + s * 2.) * .10) * sway;
        vec4 w = modelMatrix * vec4(p, 1.);
        vec3 side = normalize(cross(vec3(0., 1., 0.), cameraPosition - w.xyz));
        w.xyz += side * info.y * mix(.0035, .085, pow(t, .85)) * (1. + .45 * sin(y * 7.3 - rise * 4. + s * 7.));
        vI = info; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uTime, uK, uLight; uniform vec3 uColor; varying vec3 vI;
      void main(){
        float x = vI.y, t = vI.x, y = t * 5. - uTime * .7;
        float edge = 1. - x * x;
        float strand = .55 + .45 * sin(x * 5. + sin(y * 2.3 + vI.z * 3.) * 2.2 + y * 1.4);
        float a = edge * edge * strand * (1. - smoothstep(.25, 1., t)) * smoothstep(0., .02, t) * mix(.55, .26, t);
        gl_FragColor = vec4(uColor * uLight, a * uK);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(geo, material);
  mesh.name = 'incense_smoke'; mesh.userData.noRaycast = true; mesh.visible = false; mesh.renderOrder = 4;
  return { mesh, uniforms, update(strength, time, light = 1) { mesh.visible = strength > .01; uniforms.uK.value = strength; uniforms.uTime.value = time; uniforms.uLight.value = light; } };
}
