// =============================================================================
// THPT NGUYEN TRAI 3D - PURE WEBGL2 3D GAUSSIAN SPLATTING LAYER (Three.js r170)
// - Loads standard 32-byte `.splat` binary files + optional metadata `.json`
//   Layout per splat (32 bytes):
//     float32 x, y, z (12B) | float32 sx, sy, sz (12B)
//     uint8 r, g, b, a (4B) | uint8 q0, q1, q2, q3 (4B, default quatOrder="wxyz")
// - DataTexture indirection + InstancedBufferGeometry billboard quads
// - Exact 2D EWA Jacobian projection for BOTH OrthographicCamera & PerspectiveCamera
// - Async Blob Web Worker 16-bit counting sort (with inline fallback)
// - Depth-integrated (depthTest: true, depthWrite: false) + Shadow Catcher ground
// =============================================================================

const TEX_WIDTH = 2048;

const SPLAT_VERT = /* glsl */ `
attribute float aSplatIndex;

uniform sampler2D uTexPos;
uniform sampler2D uTexCovA;
uniform sampler2D uTexCovB;
uniform sampler2D uTexColor;
uniform float uTexWidth;
uniform float uTexHeight;
uniform vec2 uViewport;
uniform float uIsOrtho;
uniform float uMaxRadius;
uniform float uSplatScale;
uniform float uHybridClip;
uniform vec3 uCoreMin;
uniform vec3 uCoreMax;
uniform float uCoreFade;

varying vec4 vColor;
varying vec2 vLocal;

void main() {
  float idx = aSplatIndex;
  float row = floor(idx / uTexWidth);
  float col = idx - row * uTexWidth;
  vec2 texUv = vec2((col + 0.5) / uTexWidth, (row + 0.5) / uTexHeight);

  vec4 posData = texture2D(uTexPos, texUv);
  vec4 colorData = texture2D(uTexColor, texUv);

  if (colorData.a < 0.004) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vLocal = vec2(0.0);
    return;
  }

  // Smooth Hybrid Core Exclusion Box: in 'hybrid' mode fade out splats inside the
  // interactive 3D campus core [uCoreMin..uCoreMax] (with uCoreFade edge feather) so
  // crisp PBR buildings/courtyard/trees have zero stray 3DGS pokethrough while real
  // scanned outer surroundings blend seamlessly. In 'splat' mode (uHybridClip = 0),
  // the full 3DGS campus renders untouched.
  float hybridFade = 1.0;
  if (uHybridClip > 0.5) {
    vec3 worldPos = (modelMatrix * vec4(posData.xyz, 1.0)).xyz;
    vec3 outside = max(max(uCoreMin - worldPos, worldPos - uCoreMax), vec3(0.0));
    float distOut = length(outside);
    hybridFade = smoothstep(0.0, max(uCoreFade, 0.001), distOut);
    if (hybridFade < 0.004) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      vColor = vec4(0.0);
      vLocal = vec2(0.0);
      return;
    }
  }

  vec4 viewCenter = modelViewMatrix * vec4(posData.xyz, 1.0);

  // Cull splats behind PerspectiveCamera near plane and smoothly fade splats < 1.35m from eyes
  float nearFade = 1.0;
  if (uIsOrtho < 0.5) {
    float camDist = -viewCenter.z;
    if (camDist < 0.35) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      vColor = vec4(0.0);
      vLocal = vec2(0.0);
      return;
    }
    nearFade = smoothstep(0.35, 1.35, camDist);
  }

  vec4 clipCenter = projectionMatrix * viewCenter;
  float clipW = clipCenter.w;
  if (abs(clipW) < 1e-6) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vLocal = vec2(0.0);
    return;
  }

  vec3 ndc = clipCenter.xyz / clipW;
  if (ndc.z < -1.05 || ndc.z > 1.05 || abs(ndc.x) > 1.38 || abs(ndc.y) > 1.38) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vLocal = vec2(0.0);
    return;
  }

  // Symmetric 3D covariance in splat-local space
  vec4 covA = texture2D(uTexCovA, texUv);
  vec4 covB = texture2D(uTexCovB, texUv);
  float scaleSq = uSplatScale * uSplatScale;
  mat3 Vrk = mat3(
    covA.x, covA.y, covA.z,
    covA.y, covA.w, covB.x,
    covA.z, covB.x, covB.y
  ) * scaleSq;

  // Pixel focal factors from projectionMatrix
  float fx = abs(projectionMatrix[0][0]) * uViewport.x * 0.5;
  float fy = abs(projectionMatrix[1][1]) * uViewport.y * 0.5;

  // 2D EWA projection Jacobian rows j0, j1 (exact for both Ortho & Perspective!)
  vec3 j0;
  vec3 j1;
  if (uIsOrtho > 0.5) {
    j0 = vec3(fx, 0.0, 0.0);
    j1 = vec3(0.0, fy, 0.0);
  } else {
    float z = max(-viewCenter.z, 0.05);
    float limX = 1.32 / max(abs(projectionMatrix[0][0]), 1e-4);
    float limY = 1.32 / max(abs(projectionMatrix[1][1]), 1e-4);
    float tx = clamp(viewCenter.x / z, -limX, limX) * z;
    float ty = clamp(viewCenter.y / z, -limY, limY) * z;
    float invZ = 1.0 / z;
    float invZ2 = invZ * invZ;
    j0 = vec3(fx * invZ, 0.0, fx * tx * invZ2);
    j1 = vec3(0.0, fy * invZ, fy * ty * invZ2);
  }

  // Project 3D covariance into 2D screen pixel covariance: cov2d = (J * W) * Vrk * (J * W)^T
  // Note: in GLSL, (rowVec * W) computes W^T * rowVec without needing transpose()
  mat3 W = mat3(modelViewMatrix);
  vec3 t0 = j0 * W;
  vec3 t1 = j1 * W;
  vec3 vt0 = Vrk * t0;
  vec3 vt1 = Vrk * t1;

  // EWA low-pass anti-aliasing filter (+0.3 px^2 on diagonal)
  float a = dot(t0, vt0) + 0.3;
  float b = dot(t0, vt1);
  float c = dot(t1, vt1) + 0.3;

  // Eigen-decomposition of 2x2 symmetric covariance matrix
  float det = a * c - b * b;
  if (det <= 1e-6) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vLocal = vec2(0.0);
    return;
  }

  float mid = 0.5 * (a + c);
  float disc = max(0.0, mid * mid - det);
  float sqrtDisc = sqrt(disc);
  float lambda1 = max(0.0, mid + sqrtDisc);
  float lambda2 = max(0.0, mid - sqrtDisc);

  vec2 majorAxis = (abs(b) > 1e-6)
    ? normalize(vec2(b, lambda1 - a))
    : ((a >= c) ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  vec2 minorAxis = vec2(-majorAxis.y, majorAxis.x);

  // Quad covers +/- 2.83 sigma (exp(-0.5 * 8) ~= 0.018), clamped to uMaxRadius
  float r1 = min(sqrt(lambda1) * 2.828427, uMaxRadius);
  float r2 = min(sqrt(lambda2) * 2.828427, uMaxRadius);

  if (r1 < 0.35 && r2 < 0.35) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vLocal = vec2(0.0);
    return;
  }

  vec2 pxOffset = position.x * r1 * majorAxis + position.y * r2 * minorAxis;
  vec2 ndcOffset = (pxOffset * 2.0) / max(uViewport, vec2(1.0));

  vLocal = position.xy * 2.828427;
  vColor = vec4(colorData.rgb, colorData.a * nearFade * hybridFade);
  gl_Position = vec4(ndc.xy + ndcOffset, ndc.z, 1.0);
}
`;

const SPLAT_FRAG = /* glsl */ `
uniform float uOpacity;
uniform vec3 uColorTint;

varying vec4 vColor;
varying vec2 vLocal;

vec3 srgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 > 8.0) discard;

  float alpha = vColor.a * uOpacity * exp(-0.5 * r2);
  if (alpha < 0.004) discard;

  vec3 linColor = srgbToLinear(clamp(vColor.rgb, 0.0, 1.0)) * uColorTint;
  gl_FragColor = vec4(linColor, alpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Self-contained Blob Web Worker for O(N) 16-bit counting sort (back-to-front)
const SORT_WORKER_SOURCE = `
let positions = null;
let count = 0;
let keys = null;
const BUCKETS = 65536;
const counts = new Uint32Array(BUCKETS);
const offsets = new Uint32Array(BUCKETS);

self.onmessage = function(e) {
  const msg = e.data;
  if (msg.type === 'init') {
    positions = new Float32Array(msg.positions);
    count = msg.count | 0;
    keys = new Float32Array(count);
    return;
  }
  if (msg.type === 'sort') {
    if (!positions || count <= 0) return;
    const kx = msg.kx, ky = msg.ky, kz = msg.kz;
    const out = msg.outBuffer ? new Float32Array(msg.outBuffer) : new Float32Array(count);

    let minD = Infinity;
    let maxD = -Infinity;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const d = kx * positions[i3] + ky * positions[i3 + 1] + kz * positions[i3 + 2];
      keys[i] = d;
      if (d < minD) minD = d;
      if (d > maxD) maxD = d;
    }

    const span = maxD - minD;
    if (!(span > 1e-7)) {
      for (let i = 0; i < count; i++) out[i] = i;
      self.postMessage({ type: 'sorted', id: msg.id, outBuffer: out.buffer }, [out.buffer]);
      return;
    }

    counts.fill(0);
    const invSpan = (BUCKETS - 1) / span;
    for (let i = 0; i < count; i++) {
      let b = ((keys[i] - minD) * invSpan) | 0;
      if (b < 0) b = 0;
      else if (b >= BUCKETS) b = BUCKETS - 1;
      counts[b]++;
    }

    let acc = 0;
    for (let b = 0; b < BUCKETS; b++) {
      offsets[b] = acc;
      acc += counts[b];
    }

    for (let i = 0; i < count; i++) {
      let b = ((keys[i] - minD) * invSpan) | 0;
      if (b < 0) b = 0;
      else if (b >= BUCKETS) b = BUCKETS - 1;
      out[offsets[b]++] = i;
    }

    self.postMessage({ type: 'sorted', id: msg.id, outBuffer: out.buffer }, [out.buffer]);
  }
};
`;

function sortInline(positions, count, kx, ky, kz, out, scratch) {
  const BUCKETS = 65536;
  if (!scratch.counts) {
    scratch.counts = new Uint32Array(BUCKETS);
    scratch.offsets = new Uint32Array(BUCKETS);
  }
  if (!scratch.keys || scratch.keys.length < count) {
    scratch.keys = new Float32Array(count);
  }
  const { counts, offsets, keys } = scratch;

  let minD = Infinity;
  let maxD = -Infinity;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const d = kx * positions[i3] + ky * positions[i3 + 1] + kz * positions[i3 + 2];
    keys[i] = d;
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
  }

  const span = maxD - minD;
  if (!(span > 1e-7)) {
    for (let i = 0; i < count; i++) out[i] = i;
    return;
  }

  counts.fill(0);
  const invSpan = (BUCKETS - 1) / span;
  for (let i = 0; i < count; i++) {
    let b = ((keys[i] - minD) * invSpan) | 0;
    if (b < 0) b = 0;
    else if (b >= BUCKETS) b = BUCKETS - 1;
    counts[b]++;
  }

  let acc = 0;
  for (let b = 0; b < BUCKETS; b++) {
    offsets[b] = acc;
    acc += counts[b];
  }

  for (let i = 0; i < count; i++) {
    let b = ((keys[i] - minD) * invSpan) | 0;
    if (b < 0) b = 0;
    else if (b >= BUCKETS) b = BUCKETS - 1;
    out[offsets[b]++] = i;
  }
}

export function parseSplatBuffer(buffer, quatOrder = 'wxyz') {
  if (!buffer || buffer.byteLength < 32) {
    return null;
  }
  const rawCount = Math.floor(buffer.byteLength / 32);
  const f32 = new Float32Array(buffer, 0, rawCount * 8);
  const u8 = new Uint8Array(buffer, 0, rawCount * 32);
  const isXYZW = String(quatOrder).toLowerCase() === 'xyzw';

  // Count valid splats first (filter NaN/Inf/near-zero alpha)
  let validCount = 0;
  for (let i = 0; i < rawCount; i++) {
    const f = i * 8;
    const b = i * 32;
    const x = f32[f], y = f32[f + 1], z = f32[f + 2];
    const sx = f32[f + 3], sy = f32[f + 4], sz = f32[f + 5];
    const a = u8[b + 27];
    if (
      a > 1 &&
      Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) &&
      Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz)
    ) {
      validCount++;
    }
  }

  if (validCount === 0) return null;

  const texHeight = Math.max(1, Math.ceil(validCount / TEX_WIDTH));
  const texPixels = TEX_WIDTH * texHeight;

  const posData = new Float32Array(texPixels * 4);
  const covAData = new Float32Array(texPixels * 4);
  const covBData = new Float32Array(texPixels * 4);
  const colorData = new Uint8Array(texPixels * 4);
  const sortPositions = new Float32Array(validCount * 3);

  let outIdx = 0;
  for (let i = 0; i < rawCount; i++) {
    const f = i * 8;
    const b = i * 32;
    const x = f32[f], y = f32[f + 1], z = f32[f + 2];
    const rsx = f32[f + 3], rsy = f32[f + 4], rsz = f32[f + 5];
    const a = u8[b + 27];

    if (
      a <= 1 ||
      !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) ||
      !Number.isFinite(rsx) || !Number.isFinite(rsy) || !Number.isFinite(rsz)
    ) {
      continue;
    }

    const sx = Math.max(1e-5, Math.min(40, Math.abs(rsx)));
    const sy = Math.max(1e-5, Math.min(40, Math.abs(rsy)));
    const sz = Math.max(1e-5, Math.min(40, Math.abs(rsz)));

    let qw, qx, qy, qz;
    if (isXYZW) {
      qx = (u8[b + 28] - 128) / 128;
      qy = (u8[b + 29] - 128) / 128;
      qz = (u8[b + 30] - 128) / 128;
      qw = (u8[b + 31] - 128) / 128;
    } else {
      qw = (u8[b + 28] - 128) / 128;
      qx = (u8[b + 29] - 128) / 128;
      qy = (u8[b + 30] - 128) / 128;
      qz = (u8[b + 31] - 128) / 128;
    }
    const qLen = Math.hypot(qw, qx, qy, qz);
    if (qLen > 1e-6) {
      const invQ = 1 / qLen;
      qw *= invQ; qx *= invQ; qy *= invQ; qz *= invQ;
    } else {
      qw = 1; qx = 0; qy = 0; qz = 0;
    }

    // M = R * diag(sx, sy, sz)
    const xx = qx * qx, yy = qy * qy, zz = qz * qz;
    const xy = qx * qy, xz = qx * qz, yz = qy * qz;
    const wx = qw * qx, wy = qw * qy, wz = qw * qz;

    const m00 = (1 - 2 * (yy + zz)) * sx;
    const m01 = (2 * (xy - wz)) * sy;
    const m02 = (2 * (xz + wy)) * sz;
    const m10 = (2 * (xy + wz)) * sx;
    const m11 = (1 - 2 * (xx + zz)) * sy;
    const m12 = (2 * (yz - wx)) * sz;
    const m20 = (2 * (xz - wy)) * sx;
    const m21 = (2 * (yz + wx)) * sy;
    const m22 = (1 - 2 * (xx + yy)) * sz;

    // Symmetric 3D covariance Sigma = M * M^T
    const s0 = m00 * m00 + m01 * m01 + m02 * m02;
    const s1 = m00 * m10 + m01 * m11 + m02 * m12;
    const s2 = m00 * m20 + m01 * m21 + m02 * m22;
    const s3 = m10 * m10 + m11 * m11 + m12 * m12;
    const s4 = m10 * m20 + m11 * m21 + m12 * m22;
    const s5 = m20 * m20 + m21 * m21 + m22 * m22;

    const p4 = outIdx * 4;
    posData[p4] = x;
    posData[p4 + 1] = y;
    posData[p4 + 2] = z;
    posData[p4 + 3] = 1.0;

    covAData[p4] = s0;
    covAData[p4 + 1] = s1;
    covAData[p4 + 2] = s2;
    covAData[p4 + 3] = s3;

    covBData[p4] = s4;
    covBData[p4 + 1] = s5;
    covBData[p4 + 2] = 0;
    covBData[p4 + 3] = 0;

    colorData[p4] = u8[b + 24];
    colorData[p4 + 1] = u8[b + 25];
    colorData[p4 + 2] = u8[b + 26];
    colorData[p4 + 3] = a;

    const p3 = outIdx * 3;
    sortPositions[p3] = x;
    sortPositions[p3 + 1] = y;
    sortPositions[p3 + 2] = z;

    outIdx++;
  }

  return {
    count: validCount,
    texWidth: TEX_WIDTH,
    texHeight,
    posData,
    covAData,
    covBData,
    colorData,
    sortPositions
  };
}

export function createSplatLayer(T, renderer, scene) {
  let mode = 'off';
  let loaded = false;
  let loading = false;
  let splatCount = 0;
  let meta = null;
  let lastError = null;
  let disposed = false;
  let hasUserTransform = false;

  const transformState = {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1
  };
  const lightingTint = new T.Vector3(1, 1, 1);
  const lightingState = { nightFactor: 0, rainFactor: 0, sunsetFactor: 0 };

  function updateLightingTint() {
    const n = lightingState.nightFactor;
    const r = lightingState.rainFactor;
    const s = lightingState.sunsetFactor;
    // Start at neutral daylight linear (1, 1, 1)
    let tr = 1.0, tg = 1.0, tb = 1.0;
    // Golden-hour warm sunset tint (subtle, stays below Bloom threshold)
    if (s > 0) {
      tr = tr + (0.98 - tr) * s;
      tg = tg + (0.72 - tg) * s;
      tb = tb + (0.50 - tb) * s;
    }
    // Overcast rain cool dampening
    if (r > 0) {
      tr *= (1.0 - r * 0.30);
      tg *= (1.0 - r * 0.25);
      tb *= (1.0 - r * 0.16);
    }
    // Night ambient darkening (cool moonlit blue, well below Bloom threshold)
    if (n > 0) {
      tr = tr + (0.14 - tr) * n;
      tg = tg + (0.19 - tg) * n;
      tb = tb + (0.30 - tb) * n;
    }
    lightingTint.set(tr, tg, tb);
    if (splatMat?.uniforms?.uColorTint) {
      splatMat.uniforms.uColorTint.value.copy(lightingTint);
    }
  }

  function setLighting(opts = {}) {
    if (typeof opts.nightFactor === 'number' && Number.isFinite(opts.nightFactor)) {
      lightingState.nightFactor = Math.max(0, Math.min(1, opts.nightFactor));
    }
    if (typeof opts.rainFactor === 'number' && Number.isFinite(opts.rainFactor)) {
      lightingState.rainFactor = Math.max(0, Math.min(1, opts.rainFactor));
    }
    if (typeof opts.sunsetFactor === 'number' && Number.isFinite(opts.sunsetFactor)) {
      lightingState.sunsetFactor = Math.max(0, Math.min(1, opts.sunsetFactor));
    }
    updateLightingTint();
  }

  // Root group holding splat mesh (receives calibration transform)
  const splatRoot = new T.Group();
  splatRoot.name = 'CampusSplatRoot';
  splatRoot.visible = false;
  scene.add(splatRoot);

  // Shadow catcher ground plane on world y=0.012 so characters/bikes cast crisp shadows onto 3DGS courtyard
  const shadowGeo = new T.PlaneGeometry(140, 140);
  const shadowMat = new T.ShadowMaterial({
    opacity: 0.38,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const shadowCatcher = new T.Mesh(shadowGeo, shadowMat);
  shadowCatcher.name = 'CampusSplatShadowCatcher';
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.set(0, 0.012, 8);
  shadowCatcher.receiveShadow = true;
  shadowCatcher.castShadow = false;
  shadowCatcher.renderOrder = 1;
  shadowCatcher.visible = false;
  scene.add(shadowCatcher);

  // GPU resources created on load()
  let splatMesh = null;
  let splatGeo = null;
  let splatMat = null;
  let indexAttr = null;
  let texPos = null;
  let texCovA = null;
  let texCovB = null;
  let texColor = null;

  // Sorting state
  let sortPositions = null;
  let worker = null;
  let workerUrl = null;
  let workerBusy = false;
  let workerPending = null;
  let sortJobId = 0;
  let spareSortBuffer = null;
  let sortDirty = true;
  const inlineScratch = {};

  const lastSortDir = new T.Vector3(0, 0, 0);
  const lastCamPos = new T.Vector3(Infinity, Infinity, Infinity);
  const tmpMV = new T.Matrix4();
  const tmpDir = new T.Vector3();
  const tmpViewport = new T.Vector2();

  function syncVisibility() {
    const active = loaded && mode !== 'off';
    splatRoot.visible = active;
    shadowCatcher.visible = active;
    if (splatMat?.uniforms?.uHybridClip) {
      splatMat.uniforms.uHybridClip.value = (mode === 'hybrid') ? 1.0 : 0.0;
    }
  }

  function applyTransform() {
    splatRoot.position.set(
      transformState.position[0],
      transformState.position[1],
      transformState.position[2]
    );
    splatRoot.rotation.set(
      transformState.rotation[0],
      transformState.rotation[1],
      transformState.rotation[2]
    );
    if (Array.isArray(transformState.scale)) {
      splatRoot.scale.set(
        transformState.scale[0],
        transformState.scale[1],
        transformState.scale[2]
      );
    } else {
      splatRoot.scale.setScalar(transformState.scale);
    }
    splatRoot.updateMatrixWorld(true);
    sortDirty = true;
  }

  function setTransform(t = {}, _fromMeta = false) {
    if (!_fromMeta) hasUserTransform = true;
    if (Array.isArray(t.position) && t.position.length >= 3) {
      transformState.position = [
        Number(t.position[0]) || 0,
        Number(t.position[1]) || 0,
        Number(t.position[2]) || 0
      ];
    }
    if (Array.isArray(t.rotation) && t.rotation.length >= 3) {
      transformState.rotation = [
        Number(t.rotation[0]) || 0,
        Number(t.rotation[1]) || 0,
        Number(t.rotation[2]) || 0
      ];
    }
    if (Array.isArray(t.scale) && t.scale.length >= 3) {
      const sx = Number(t.scale[0]) || 1;
      const sy = Number(t.scale[1]) || 1;
      const sz = Number(t.scale[2]) || 1;
      transformState.scale = (sx === sy && sy === sz) ? sx : [sx, sy, sz];
    } else if (typeof t.scale === 'number' && Number.isFinite(t.scale) && t.scale > 0) {
      transformState.scale = t.scale;
    }
    applyTransform();
  }

  function getTransform() {
    return {
      position: [...transformState.position],
      rotation: [...transformState.rotation],
      scale: Array.isArray(transformState.scale) ? [...transformState.scale] : transformState.scale
    };
  }

  function destroyWorker() {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    if (workerUrl) {
      try { URL.revokeObjectURL(workerUrl); } catch {}
      workerUrl = null;
    }
    workerBusy = false;
    workerPending = null;
    spareSortBuffer = null;
  }

  function destroySplatResources() {
    destroyWorker();
    if (splatMesh) {
      splatRoot.remove(splatMesh);
      splatMesh = null;
    }
    splatGeo?.dispose(); splatGeo = null;
    splatMat?.dispose(); splatMat = null;
    texPos?.dispose(); texPos = null;
    texCovA?.dispose(); texCovA = null;
    texCovB?.dispose(); texCovB = null;
    texColor?.dispose(); texColor = null;
    indexAttr = null;
    sortPositions = null;
    splatCount = 0;
    loaded = false;
    syncVisibility();
  }

  function makeDataTex(data, width, height, type) {
    const tex = new T.DataTexture(data, width, height, T.RGBAFormat, type);
    tex.minFilter = T.NearestFilter;
    tex.magFilter = T.NearestFilter;
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  function initWorker(positions, count) {
    destroyWorker();
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return;
    }
    try {
      const blob = new Blob([SORT_WORKER_SOURCE], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      spareSortBuffer = new ArrayBuffer(count * 4);

      worker.onmessage = (e) => {
        if (disposed || !indexAttr) return;
        const msg = e.data;
        if (msg && msg.type === 'sorted' && msg.outBuffer) {
          const sorted = new Float32Array(msg.outBuffer);
          if (sorted.length === splatCount) {
            indexAttr.array.set(sorted);
            indexAttr.needsUpdate = true;
          }
          spareSortBuffer = msg.outBuffer;
          workerBusy = false;

          if (workerPending) {
            const next = workerPending;
            workerPending = null;
            dispatchSort(next.kx, next.ky, next.kz);
          }
        }
      };

      worker.onerror = () => {
        // Gracefully fall back to inline sorting if worker errors
        destroyWorker();
      };

      const posCopy = positions.slice();
      worker.postMessage({ type: 'init', count, positions: posCopy.buffer }, [posCopy.buffer]);
    } catch {
      destroyWorker();
    }
  }

  function dispatchSort(kx, ky, kz) {
    if (!loaded || splatCount <= 0 || !indexAttr) return;
    if (worker) {
      if (workerBusy) {
        workerPending = { kx, ky, kz };
        return;
      }
      workerBusy = true;
      const id = ++sortJobId;
      if (spareSortBuffer && spareSortBuffer.byteLength === splatCount * 4) {
        const buf = spareSortBuffer;
        spareSortBuffer = null;
        worker.postMessage({ type: 'sort', id, kx, ky, kz, outBuffer: buf }, [buf]);
      } else {
        worker.postMessage({ type: 'sort', id, kx, ky, kz });
      }
    } else if (sortPositions) {
      sortInline(sortPositions, splatCount, kx, ky, kz, indexAttr.array, inlineScratch);
      indexAttr.needsUpdate = true;
    }
  }

  async function load(url, metaUrl) {
    if (disposed) return getStatus();
    loading = true;
    lastError = null;
    meta = null;

    let quatOrder = 'wxyz';
    if (metaUrl) {
      try {
        const metaRes = await fetch(metaUrl);
        if (metaRes.ok) {
          const parsedMeta = await metaRes.json();
          if (parsedMeta && typeof parsedMeta === 'object') {
            meta = parsedMeta;
            if (typeof parsedMeta.quatOrder === 'string') {
              quatOrder = parsedMeta.quatOrder;
            }
          }
        }
      } catch {
        // Missing or unreadable metadata is non-fatal; proceed with defaults
      }
    }

    let buffer = null;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        loading = false;
        loaded = false;
        lastError = 'HTTP ' + res.status;
        syncVisibility();
        return getStatus();
      }
      buffer = await res.arrayBuffer();
    } catch (err) {
      loading = false;
      loaded = false;
      lastError = err?.message || 'fetch failed';
      syncVisibility();
      return getStatus();
    }

    if (disposed) return getStatus();

    const parsed = parseSplatBuffer(buffer, quatOrder);
    if (!parsed || parsed.count === 0) {
      loading = false;
      loaded = false;
      lastError = 'empty or invalid splat buffer';
      syncVisibility();
      return getStatus();
    }

    destroySplatResources();

    splatCount = parsed.count;
    sortPositions = parsed.sortPositions;

    texPos = makeDataTex(parsed.posData, parsed.texWidth, parsed.texHeight, T.FloatType);
    texCovA = makeDataTex(parsed.covAData, parsed.texWidth, parsed.texHeight, T.FloatType);
    texCovB = makeDataTex(parsed.covBData, parsed.texWidth, parsed.texHeight, T.FloatType);
    texColor = makeDataTex(parsed.colorData, parsed.texWidth, parsed.texHeight, T.UnsignedByteType);

    // Base instanced billboard quad [-1, 1]^2
    splatGeo = new T.InstancedBufferGeometry();
    splatGeo.setAttribute('position', new T.BufferAttribute(new Float32Array([
      -1, -1, 0,
       1, -1, 0,
       1,  1, 0,
      -1,  1, 0
    ]), 3));
    splatGeo.setIndex([0, 1, 2, 0, 2, 3]);

    const indices = new Float32Array(splatCount);
    for (let i = 0; i < splatCount; i++) indices[i] = i;
    indexAttr = new T.InstancedBufferAttribute(indices, 1);
    if (T.DynamicDrawUsage !== undefined) {
      indexAttr.setUsage(T.DynamicDrawUsage);
    }
    splatGeo.setAttribute('aSplatIndex', indexAttr);
    splatGeo.instanceCount = splatCount;

    splatMat = new T.ShaderMaterial({
      vertexShader: SPLAT_VERT,
      fragmentShader: SPLAT_FRAG,
      uniforms: {
        uTexPos: { value: texPos },
        uTexCovA: { value: texCovA },
        uTexCovB: { value: texCovB },
        uTexColor: { value: texColor },
        uTexWidth: { value: parsed.texWidth },
        uTexHeight: { value: parsed.texHeight },
        uViewport: { value: new T.Vector2(1280, 720) },
        uIsOrtho: { value: 0 },
        uMaxRadius: { value: 384.0 },
        uSplatScale: { value: 1.0 },
        uHybridClip: { value: (mode === 'hybrid') ? 1.0 : 0.0 },
        uCoreMin: { value: new T.Vector3(-34.0, -2.0, -32.0) },
        uCoreMax: { value: new T.Vector3(36.0, 16.0, 42.0) },
        uCoreFade: { value: 4.0 },
        uOpacity: { value: 1.0 },
        uColorTint: { value: lightingTint.clone() }
      },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: T.NormalBlending,
      side: T.DoubleSide,
      toneMapped: true
    });

    splatMesh = new T.Mesh(splatGeo, splatMat);
    splatMesh.name = 'CampusSplatMesh';
    splatMesh.frustumCulled = false;
    splatMesh.renderOrder = 2;
    splatRoot.add(splatMesh);

    if (meta?.defaultTransform && !hasUserTransform) {
      setTransform(meta.defaultTransform, true);
    } else {
      applyTransform();
    }

    initWorker(sortPositions, splatCount);

    loaded = true;
    loading = false;
    sortDirty = true;
    lastSortDir.set(0, 0, 0);
    lastCamPos.set(Infinity, Infinity, Infinity);
    syncVisibility();

    return getStatus();
  }

  function setMode(nextMode) {
    if (nextMode !== 'off' && nextMode !== 'hybrid' && nextMode !== 'splat') {
      return mode;
    }
    mode = nextMode;
    syncVisibility();
    if (loaded && mode !== 'off') {
      sortDirty = true;
    }
    return mode;
  }

  function getMode() {
    return mode;
  }

  function getStatus() {
    return {
      loaded,
      loading,
      count: splatCount,
      mode,
      meta,
      error: lastError,
      transform: getTransform(),
      sorting: workerBusy
    };
  }

  function update(camera) {
    if (disposed || !loaded || mode === 'off' || !camera || !splatMat) return;

    renderer.getDrawingBufferSize(tmpViewport);
    if (tmpViewport.x > 0 && tmpViewport.y > 0) {
      splatMat.uniforms.uViewport.value.copy(tmpViewport);
      splatMat.uniforms.uMaxRadius.value = Math.min(512.0, Math.max(256.0, Math.max(tmpViewport.x, tmpViewport.y) * 0.35));
    }
    const isOrtho = !!camera.isOrthographicCamera;
    splatMat.uniforms.uIsOrtho.value = isOrtho ? 1.0 : 0.0;

    // Compute modelViewMatrix = camera.matrixWorldInverse * splatRoot.matrixWorld
    // Row 2 (elements[2], [6], [10]) gives local-space viewZ sort axis (back-to-front ascending!)
    tmpMV.multiplyMatrices(camera.matrixWorldInverse, splatRoot.matrixWorld);
    const e = tmpMV.elements;
    const kx = e[2];
    const ky = e[6];
    const kz = e[10];

    const len = Math.hypot(kx, ky, kz);
    if (len < 1e-6) return;
    tmpDir.set(kx / len, ky / len, kz / len);

    const dirDot = tmpDir.dot(lastSortDir);
    const camMovedSq = camera.position.distanceToSquared(lastCamPos);
    const needsSort = sortDirty || dirDot < 0.9993 || (!isOrtho && camMovedSq > 0.35);

    if (needsSort) {
      sortDirty = false;
      lastSortDir.copy(tmpDir);
      lastCamPos.copy(camera.position);
      dispatchSort(kx, ky, kz);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    destroySplatResources();
    scene.remove(splatRoot);
    scene.remove(shadowCatcher);
    shadowGeo.dispose();
    shadowMat.dispose();
  }

  return {
    load,
    setMode,
    getMode,
    setTransform,
    getTransform,
    setLighting,
    getStatus,
    update,
    dispose
  };
}
