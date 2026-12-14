// =============================================================================
// THPT NGUYEN TRAI 3D - ZERO-DEPENDENCY WEBGL2 POST-PROCESSING (Three.js r170)
// Passes:
//   1. Main Scene -> HDR/LDR Color + DepthTexture render target
//   2. Horizon/Alchemy SSAO (supports BOTH OrthographicCamera & PerspectiveCamera)
//      + 2-pass depth-aware bilateral blur
//   3. Selective Soft-Knee Bloom (1/4-res extract + multi-radius separable blur)
//   4. Composite + ACES Filmic Tone Mapping + Filmic Color Grading + Vignette
//   5. FXAA 3.11 edge anti-aliasing to screen
// =============================================================================

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 1: View-Space Horizon/Alchemy SSAO (Orthographic + Perspective safe)
// -----------------------------------------------------------------------------
const SSAO_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 uInvProj;
uniform mat4 uProj;
uniform vec2 uResolution;
uniform vec2 uDepthTexel;
uniform float uIsOrtho;
uniform float uRadius;
uniform float uBias;
uniform float uIntensity;

varying vec2 vUv;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 getViewPos(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip;
  float w = view.w;
  return view.xyz / (abs(w) > 1e-6 ? w : 1.0);
}

vec3 getViewNormal(vec2 uv, vec3 P) {
  vec2 tx = uDepthTexel;
  vec2 uvL = max(uv - vec2(tx.x, 0.0), vec2(0.0));
  vec2 uvR = min(uv + vec2(tx.x, 0.0), vec2(1.0));
  vec2 uvD = max(uv - vec2(0.0, tx.y), vec2(0.0));
  vec2 uvU = min(uv + vec2(0.0, tx.y), vec2(1.0));

  vec3 pL = getViewPos(uvL, texture2D(tDepth, uvL).r);
  vec3 pR = getViewPos(uvR, texture2D(tDepth, uvR).r);
  vec3 pD = getViewPos(uvD, texture2D(tDepth, uvD).r);
  vec3 pU = getViewPos(uvU, texture2D(tDepth, uvU).r);

  vec3 dPdx = (abs(pR.z - P.z) < abs(P.z - pL.z)) ? (pR - P) : (P - pL);
  vec3 dPdy = (abs(pU.z - P.z) < abs(P.z - pD.z)) ? (pU - P) : (P - pD);
  vec3 n = cross(dPdx, dPdy);
  float len = length(n);
  return (len > 1e-6) ? (n / len) : vec3(0.0, 0.0, 1.0);
}

void main() {
  float depth = texture2D(tDepth, vUv).r;
  float isSky = step(0.99985, depth);

  vec3 P = getViewPos(vUv, depth);
  vec3 N = getViewNormal(vUv, P);

  // Convert world radius (meters) into UV radius for both Ortho and Perspective
  float worldR = uRadius * (uIsOrtho > 0.5 ? 1.15 : 0.85);
  float viewDist = max(-P.z, 0.25);
  vec2 projScale = vec2(abs(uProj[0][0]), abs(uProj[1][1])) * 0.5;
  vec2 uvRadius = (uIsOrtho > 0.5)
    ? (worldR * projScale)
    : ((worldR / viewDist) * projScale);

  // Clamp pixel radius to prevent cache thrashing close-up or subpixel collapse far away
  vec2 minUv = vec2(2.5) / uResolution;
  vec2 maxUv = vec2(34.0) / uResolution;
  uvRadius = clamp(uvRadius, minUv, maxUv);

  float noiseAngle = ign(gl_FragCoord.xy) * 6.28318530718;
  float beta = uBias * (uIsOrtho > 0.5 ? 1.35 : clamp(viewDist * 0.032, 0.35, 2.2));

  const int SAMPLES = 12;
  const float GOLDEN_ANGLE = 2.39996322973;

  float occ = 0.0;
  float weightSum = 0.0;

  for (int i = 0; i < SAMPLES; i++) {
    float fi = float(i) + 0.5;
    float frac = fi / float(SAMPLES);
    float r = sqrt(frac);
    float theta = fi * GOLDEN_ANGLE + noiseAngle;

    vec2 offset = vec2(cos(theta), sin(theta)) * r * uvRadius;
    vec2 sUv = vUv + offset;
    float inBounds = step(0.001, sUv.x) * step(sUv.x, 0.999) * step(0.001, sUv.y) * step(sUv.y, 0.999);
    vec2 sUvSafe = clamp(sUv, vec2(0.001), vec2(0.999));

    float sDepth = texture2D(tDepth, sUvSafe).r;
    float isGeo = step(sDepth, 0.99985);

    vec3 Q = getViewPos(sUvSafe, sDepth);
    vec3 v = Q - P;
    float vv = dot(v, v);
    float dist = sqrt(vv + 1e-5);
    float vn = dot(v, N);

    // Horizon cosine with grazing-angle bias and smooth distance falloff (no halos!)
    float falloff = clamp(1.0 - dist / worldR, 0.0, 1.0);
    falloff = falloff * falloff;
    float cosH = clamp((vn - beta) / max(dist, 1e-4), 0.0, 1.0);

    occ += cosH * falloff * inBounds * isGeo;
    weightSum += inBounds;
  }

  float ao = 1.0 - clamp((occ / max(weightSum, 1.0)) * 2.25 * uIntensity, 0.0, 0.88);
  // Subtle distance fade in Perspective so very distant fogged scenery stays clean
  float distFade = (uIsOrtho > 0.5) ? 1.0 : (1.0 - smoothstep(75.0, 165.0, viewDist));
  ao = mix(1.0, ao, distFade * (1.0 - isSky));

  // Store AO in RGB for bilateral blur
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 2: Separable Depth-Aware Bilateral Blur for SSAO
// -----------------------------------------------------------------------------
const SSAO_BLUR_FRAG = /* glsl */ `
uniform sampler2D tAO;
uniform sampler2D tDepth;
uniform mat4 uInvProj;
uniform vec2 uTexelStep;
uniform float uSharpness;

varying vec2 vUv;

float getViewZ(vec2 uv) {
  float d = texture2D(tDepth, uv).r;
  if (d >= 0.99985) return -1e4;
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip;
  float w = view.w;
  return view.z / (abs(w) > 1e-6 ? w : 1.0);
}

void main() {
  float centerAO = texture2D(tAO, vUv).r;
  float centerZ = getViewZ(vUv);
  float isSky = step(centerZ, -5e3);

  float weights[5];
  weights[0] = 0.227027;
  weights[1] = 0.1945946;
  weights[2] = 0.1216216;
  weights[3] = 0.054054;
  weights[4] = 0.016216;

  float aoSum = centerAO * weights[0];
  float wSum = weights[0];

  for (int i = 1; i <= 4; i++) {
    vec2 off = uTexelStep * float(i);

    vec2 uvP = clamp(vUv + off, vec2(0.001), vec2(0.999));
    float zP = getViewZ(uvP);
    float dzP = abs(zP - centerZ);
    float wP = weights[i] * exp(-dzP * dzP * uSharpness);
    aoSum += texture2D(tAO, uvP).r * wP;
    wSum += wP;

    vec2 uvN = clamp(vUv - off, vec2(0.001), vec2(0.999));
    float zN = getViewZ(uvN);
    float dzN = abs(zN - centerZ);
    float wN = weights[i] * exp(-dzN * dzN * uSharpness);
    aoSum += texture2D(tAO, uvN).r * wN;
    wSum += wN;
  }

  float blurred = mix(clamp(aoSum / max(wSum, 1e-5), 0.0, 1.0), 1.0, isSky);
  gl_FragColor = vec4(blurred, blurred, blurred, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 3: Selective Bloom Bright-Pass Extract (4-tap Karis-weighted downsample)
// -----------------------------------------------------------------------------
const BLOOM_EXTRACT_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;
uniform float uMaxLuma;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 extractBright(vec3 c) {
  // Guard against NaN/Inf in HDR buffer
  c = max(c, vec3(0.0));
  c = min(c, vec3(uMaxLuma));
  float br = max(max(c.r, c.g), c.b);
  float rq = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  rq = (rq * rq) / max(4.0 * uKnee, 1e-4);
  float contrib = max(rq, br - uThreshold) / max(br, 1e-4);
  return c * max(contrib, 0.0);
}

void main() {
  vec2 h = uTexelSize * 0.5;
  vec3 c0 = texture2D(tColor, vUv + vec2(-h.x, -h.y)).rgb;
  vec3 c1 = texture2D(tColor, vUv + vec2( h.x, -h.y)).rgb;
  vec3 c2 = texture2D(tColor, vUv + vec2(-h.x,  h.y)).rgb;
  vec3 c3 = texture2D(tColor, vUv + vec2( h.x,  h.y)).rgb;

  // Karis average suppresses single-pixel specular fireflies
  float w0 = 1.0 / (1.0 + luma(max(c0, vec3(0.0))));
  float w1 = 1.0 / (1.0 + luma(max(c1, vec3(0.0))));
  float w2 = 1.0 / (1.0 + luma(max(c2, vec3(0.0))));
  float w3 = 1.0 / (1.0 + luma(max(c3, vec3(0.0))));

  vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 1e-4);
  gl_FragColor = vec4(extractBright(avg), 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 4: Separable 9-Tap Gaussian Blur for Bloom
// -----------------------------------------------------------------------------
const BLOOM_BLUR_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uDirection;

varying vec2 vUv;

void main() {
  vec3 sum = texture2D(tInput, vUv).rgb * 0.22702703;
  sum += texture2D(tInput, clamp(vUv + uDirection * 1.38461538, vec2(0.001), vec2(0.999))).rgb * 0.31621622;
  sum += texture2D(tInput, clamp(vUv - uDirection * 1.38461538, vec2(0.001), vec2(0.999))).rgb * 0.31621622;
  sum += texture2D(tInput, clamp(vUv + uDirection * 3.23076923, vec2(0.001), vec2(0.999))).rgb * 0.07027027;
  sum += texture2D(tInput, clamp(vUv - uDirection * 3.23076923, vec2(0.001), vec2(0.999))).rgb * 0.07027027;
  gl_FragColor = vec4(max(sum, vec3(0.0)), 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 5: Composite + ACES Filmic Tone Mapping + Color Grading + Vignette -> sRGB
// Stores perceptual luma in alpha channel for fast FXAA pass
// -----------------------------------------------------------------------------
const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform float uExposure;
uniform float uAoStrength;
uniform float uBloomStrength;
uniform float uNightFactor;
uniform float uRainFactor;

varying vec2 vUv;

// Three.js r170 ACESFilmicToneMapping (Stephen Hill fit)
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}

vec3 ACESFilmic(vec3 color) {
  const mat3 ACESInputMat = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  const mat3 ACESOutputMat = mat3(
    vec3( 1.60475, -0.10208, -0.00327),
    vec3(-0.53108,  1.10813, -0.07276),
    vec3(-0.07367, -0.00605,  1.07602)
  );
  color *= uExposure / 0.6;
  color = ACESInputMat * color;
  color = RRTAndODTFit(color);
  color = ACESOutputMat * color;
  return clamp(color, 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec3 color = max(texture2D(tColor, vUv).rgb, vec3(0.0));
  float depth = texture2D(tDepth, vUv).r;
  float aoSample = texture2D(tAO, vUv).r;
  vec3 bloomSample = max(texture2D(tBloom, vUv).rgb, vec3(0.0));
  float skyMask = step(0.99985, depth);

  // Apply SSAO only to geometry (preserve sky & emissive highlights)
  if (uAoStrength > 0.001 && skyMask < 0.5) {
    float cLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    // Emissive lamps / clock / bright highlights resist AO darkening
    float emissiveProtect = smoothstep(0.85, 2.2, cLuma);
    float effAo = mix(1.0, aoSample, uAoStrength * (1.0 - emissiveProtect * 0.75));
    // Slight warm-tinted ambient bounce in occluded crevices so shadows look rich, not muddy grey
    vec3 aoTint = mix(vec3(0.86, 0.88, 0.95), vec3(1.0), effAo);
    color *= mix(vec3(effAo), aoTint * effAo, 0.35);
  }

  // Additive selective bloom
  if (uBloomStrength > 0.001) {
    float nightBoost = 1.0 + uNightFactor * 0.48;
    color += bloomSample * uBloomStrength * nightBoost;
  }

  // ACES Filmic tone mapping
  vec3 mapped = ACESFilmic(color);

  // Subtle filmic color grading (authentic sunlit warmth in day, rich deep blue at night, cool cinema in rain)
  float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  // Gentle saturation & contrast polish
  float satBoost = mix(1.05, 0.94, uRainFactor * 0.75);
  mapped = mix(vec3(lum), mapped, satBoost);
  // Subtle split-tone shadows / highlights
  vec3 dayShadowTint = vec3(0.97, 0.99, 1.03);
  vec3 dayHiTint     = vec3(1.02, 1.005, 0.985);
  vec3 nightShadowTint = vec3(0.90, 0.95, 1.08);
  vec3 nightHiTint     = vec3(1.04, 0.99, 0.94);
  vec3 shTint = mix(dayShadowTint, nightShadowTint, uNightFactor);
  vec3 hiTint = mix(dayHiTint, nightHiTint, uNightFactor);
  mapped *= mix(shTint, hiTint, smoothstep(0.15, 0.78, lum));
  // Mild rain atmospheric cool veil
  mapped = mix(mapped, mapped * vec3(0.95, 0.98, 1.04), uRainFactor * 0.32);

  // Subtle natural vignette
  vec2 centered = (vUv - 0.5) * vec2(1.12, 1.0);
  float vig = smoothstep(0.42, 1.05, length(centered));
  float vigStrength = mix(0.13, 0.22, max(uNightFactor, uRainFactor * 0.6));
  mapped *= (1.0 - vig * vigStrength);

  // Encode to sRGB and store perceptual luma in alpha for FXAA
  vec3 srgb = linearToSRGB(clamp(mapped, 0.0, 1.0));
  float fxaaLuma = dot(srgb, vec3(0.299, 0.587, 0.114));
  gl_FragColor = vec4(srgb, fxaaLuma);
}
`;

// -----------------------------------------------------------------------------
// Pass 6: FXAA 3.11 Console/Quality Edge Anti-Aliasing (reads sRGB + luma in .a)
// -----------------------------------------------------------------------------
const FXAA_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexelSize;

varying vec2 vUv;

void main() {
  vec4 center = texture2D(tInput, vUv);
  float lumaM = center.a;

  float lumaN = texture2D(tInput, vUv + vec2( 0.0,  uTexelSize.y)).a;
  float lumaS = texture2D(tInput, vUv + vec2( 0.0, -uTexelSize.y)).a;
  float lumaE = texture2D(tInput, vUv + vec2( uTexelSize.x,  0.0)).a;
  float lumaW = texture2D(tInput, vUv + vec2(-uTexelSize.x,  0.0)).a;

  float lumaMin = min(lumaM, min(min(lumaN, lumaS), min(lumaE, lumaW)));
  float lumaMax = max(lumaM, max(max(lumaN, lumaS), max(lumaE, lumaW)));
  float lumaRange = lumaMax - lumaMin;
  float doFxaa = step(max(0.0312, lumaMax * 0.125), lumaRange);

  float lumaNW = texture2D(tInput, vUv + vec2(-uTexelSize.x,  uTexelSize.y)).a;
  float lumaNE = texture2D(tInput, vUv + vec2( uTexelSize.x,  uTexelSize.y)).a;
  float lumaSW = texture2D(tInput, vUv + vec2(-uTexelSize.x, -uTexelSize.y)).a;
  float lumaSE = texture2D(tInput, vUv + vec2( uTexelSize.x, -uTexelSize.y)).a;

  float lumaNS = lumaN + lumaS;
  float lumaWE = lumaW + lumaE;
  float subpixRcpRange = 1.0 / max(lumaRange, 1e-5);
  float subpixNSWE = lumaNS + lumaWE;

  float edgeHorz = abs(-2.0 * lumaW + lumaNW + lumaSW) + abs(-2.0 * lumaM + lumaNS) * 2.0 + abs(-2.0 * lumaE + lumaNE + lumaSE);
  float edgeVert = abs(-2.0 * lumaN + lumaNW + lumaNE) + abs(-2.0 * lumaM + lumaWE) * 2.0 + abs(-2.0 * lumaS + lumaSW + lumaSE);
  bool isHorz = edgeHorz >= edgeVert;

  float luma1 = isHorz ? lumaS : lumaW;
  float luma2 = isHorz ? lumaN : lumaE;
  float grad1 = abs(luma1 - lumaM);
  float grad2 = abs(luma2 - lumaM);
  bool is1Steepest = grad1 >= grad2;
  float gradScaled = 0.25 * max(grad1, grad2);

  float stepLen = isHorz ? uTexelSize.y : uTexelSize.x;
  float lumaLocalAvg = 0.0;
  if (is1Steepest) {
    stepLen = -stepLen;
    lumaLocalAvg = 0.5 * (luma1 + lumaM);
  } else {
    lumaLocalAvg = 0.5 * (luma2 + lumaM);
  }

  vec2 currentUv = vUv;
  if (isHorz) currentUv.y += stepLen * 0.5;
  else        currentUv.x += stepLen * 0.5;

  vec2 offset = isHorz ? vec2(uTexelSize.x, 0.0) : vec2(0.0, uTexelSize.y);
  vec2 uv1 = currentUv - offset;
  vec2 uv2 = currentUv + offset;

  float lumaEnd1 = texture2D(tInput, uv1).a - lumaLocalAvg;
  float lumaEnd2 = texture2D(tInput, uv2).a - lumaLocalAvg;
  bool reached1 = abs(lumaEnd1) >= gradScaled;
  bool reached2 = abs(lumaEnd2) >= gradScaled;

  if (!reached1) uv1 -= offset;
  if (!reached2) uv2 += offset;

  // Fixed-iteration unconditional texture2D sampling avoids D3D11 HLSL X3595 warnings
  for (int i = 0; i < 4; i++) {
    float mul = (i == 0) ? 1.5 : (i == 1 ? 2.0 : 2.5);
    float sampleEnd1 = texture2D(tInput, clamp(uv1, vec2(0.0), vec2(1.0))).a - lumaLocalAvg;
    float sampleEnd2 = texture2D(tInput, clamp(uv2, vec2(0.0), vec2(1.0))).a - lumaLocalAvg;
    if (!reached1) {
      lumaEnd1 = sampleEnd1;
      reached1 = abs(lumaEnd1) >= gradScaled;
    }
    if (!reached2) {
      lumaEnd2 = sampleEnd2;
      reached2 = abs(lumaEnd2) >= gradScaled;
    }
    if (!reached1) uv1 -= offset * mul;
    if (!reached2) uv2 += offset * mul;
  }

  float dist1 = isHorz ? (vUv.x - uv1.x) : (vUv.y - uv1.y);
  float dist2 = isHorz ? (uv2.x - vUv.x) : (uv2.y - vUv.y);
  bool isDir1 = dist1 < dist2;
  float distFinal = min(dist1, dist2);
  float edgeThick = max(dist1 + dist2, 1e-5);
  float pixelOffset = -distFinal / edgeThick + 0.5;

  bool isLumaCenterSmaller = lumaM < lumaLocalAvg;
  bool correctVariation = ((isDir1 ? lumaEnd1 : lumaEnd2) < 0.0) != isLumaCenterSmaller;
  float finalOffset = correctVariation ? pixelOffset : 0.0;

  // Sub-pixel aliasing filter (mild so textures stay crisp)
  float subpixAvg = (1.0 / 12.0) * (2.0 * subpixNSWE + lumaNW + lumaNE + lumaSW + lumaSE);
  float subpixA = clamp(abs(subpixAvg - lumaM) * subpixRcpRange, 0.0, 1.0);
  float subpixB = (-2.0 * subpixA + 3.0) * subpixA * subpixA;
  float subpixOffset = subpixB * subpixB * 0.55;

  finalOffset = max(finalOffset, subpixOffset);

  vec2 finalUv = vUv;
  if (isHorz) finalUv.y += finalOffset * stepLen;
  else        finalUv.x += finalOffset * stepLen;

  vec3 finalRgb = texture2D(tInput, clamp(finalUv, vec2(0.0), vec2(1.0))).rgb;
  gl_FragColor = vec4(mix(center.rgb, finalRgb, doFxaa), 1.0);
}
`;

export function createPostFX(T, renderer, scene) {
  const isWebGL2 = !!renderer?.capabilities?.isWebGL2;
  const hasHalfFloat = isWebGL2 && (
    renderer.extensions?.has?.('EXT_color_buffer_float') ||
    renderer.extensions?.has?.('EXT_color_buffer_half_float')
  );
  const hdrType = hasHalfFloat ? T.HalfFloatType : T.UnsignedByteType;

  const config = {
    enabled: false,
    aoStrength: 0.55,
    bloomStrength: 0.28,
    nightFactor: 0.0,
    rainFactor: 0.0
  };

  // Single fullscreen triangle (faster & seam-free vs 2-triangle quad)
  const fsGeo = new T.BufferGeometry();
  fsGeo.setAttribute('position', new T.BufferAttribute(new Float32Array([
    -1, -1, 0,
     3, -1, 0,
    -1,  3, 0
  ]), 3));
  fsGeo.setAttribute('uv', new T.BufferAttribute(new Float32Array([
    0, 0,
    2, 0,
    0, 2
  ]), 2));

  const fsCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsScene = new T.Scene();
  const fsMesh = new T.Mesh(fsGeo, null);
  fsMesh.frustumCulled = false;
  fsScene.add(fsMesh);

  function makeShader(fragmentShader, uniforms) {
    return new T.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
  }

  const ssaoMat = makeShader(SSAO_FRAG, {
    tDepth: { value: null },
    uInvProj: { value: new T.Matrix4() },
    uProj: { value: new T.Matrix4() },
    uResolution: { value: new T.Vector2(1, 1) },
    uDepthTexel: { value: new T.Vector2(1, 1) },
    uIsOrtho: { value: 0 },
    uRadius: { value: 0.85 },
    uBias: { value: 0.032 },
    uIntensity: { value: 1.0 }
  });

  const ssaoBlurMat = makeShader(SSAO_BLUR_FRAG, {
    tAO: { value: null },
    tDepth: { value: null },
    uInvProj: { value: new T.Matrix4() },
    uTexelStep: { value: new T.Vector2(1, 0) },
    uSharpness: { value: 6.5 }
  });

  const bloomExtractMat = makeShader(BLOOM_EXTRACT_FRAG, {
    tColor: { value: null },
    uTexelSize: { value: new T.Vector2(1, 1) },
    uThreshold: { value: hasHalfFloat ? 1.02 : 0.82 },
    uKnee: { value: 0.5 },
    uMaxLuma: { value: 8.0 }
  });

  const bloomBlurMat = makeShader(BLOOM_BLUR_FRAG, {
    tInput: { value: null },
    uDirection: { value: new T.Vector2(1, 0) }
  });

  const compositeMat = makeShader(COMPOSITE_FRAG, {
    tColor: { value: null },
    tDepth: { value: null },
    tAO: { value: null },
    tBloom: { value: null },
    uExposure: { value: 1.05 },
    uAoStrength: { value: config.aoStrength },
    uBloomStrength: { value: config.bloomStrength },
    uNightFactor: { value: 0.0 },
    uRainFactor: { value: 0.0 }
  });

  const fxaaMat = makeShader(FXAA_FRAG, {
    tInput: { value: null },
    uTexelSize: { value: new T.Vector2(1, 1) }
  });

  let sceneRT = null;
  let aoRT = null;
  let aoBlurRT = null;
  let bloomRT1 = null;
  let bloomRT2 = null;
  let gradeRT = null;

  let curW = 0;
  let curH = 0;
  let disposed = false;
  const tmpSize = new T.Vector2();

  function disposeTargets() {
    if (sceneRT) {
      sceneRT.depthTexture?.dispose?.();
      sceneRT.dispose();
      sceneRT = null;
    }
    aoRT?.dispose(); aoRT = null;
    aoBlurRT?.dispose(); aoBlurRT = null;
    bloomRT1?.dispose(); bloomRT1 = null;
    bloomRT2?.dispose(); bloomRT2 = null;
    gradeRT?.dispose(); gradeRT = null;
  }

  function allocateTargets(bw, bh) {
    bw = Math.max(2, Math.round(bw));
    bh = Math.max(2, Math.round(bh));
    if (bw === curW && bh === curH && sceneRT) return;

    disposeTargets();
    curW = bw;
    curH = bh;

    const halfW = Math.max(2, Math.floor(bw * 0.5));
    const halfH = Math.max(2, Math.floor(bh * 0.5));
    const quarterW = Math.max(2, Math.floor(bw * 0.25));
    const quarterH = Math.max(2, Math.floor(bh * 0.25));

    // Fresh DepthTexture on every resize avoids Three.js r170 stale depthTexture.image bug
    const depthTex = new T.DepthTexture(bw, bh);
    depthTex.format = T.DepthFormat;
    depthTex.type = T.UnsignedIntType;
    depthTex.minFilter = T.NearestFilter;
    depthTex.magFilter = T.NearestFilter;

    sceneRT = new T.WebGLRenderTarget(bw, bh, {
      type: hdrType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping,
      wrapT: T.ClampToEdgeWrapping,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
      generateMipmaps: false
    });

    const aoOpts = {
      type: T.UnsignedByteType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping,
      wrapT: T.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    };
    aoRT = new T.WebGLRenderTarget(halfW, halfH, aoOpts);
    aoBlurRT = new T.WebGLRenderTarget(halfW, halfH, aoOpts);

    const bloomOpts = {
      type: hdrType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping,
      wrapT: T.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    };
    bloomRT1 = new T.WebGLRenderTarget(quarterW, quarterH, bloomOpts);
    bloomRT2 = new T.WebGLRenderTarget(quarterW, quarterH, bloomOpts);

    gradeRT = new T.WebGLRenderTarget(bw, bh, {
      type: T.UnsignedByteType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping,
      wrapT: T.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    });

    ssaoMat.uniforms.uResolution.value.set(halfW, halfH);
    ssaoMat.uniforms.uDepthTexel.value.set(1 / bw, 1 / bh);
    bloomExtractMat.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
    fxaaMat.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
  }

  function resize(w, h, pixelRatio = 1) {
    if (disposed || !w || !h) return;
    const pr = Math.max(0.25, pixelRatio || 1);
    allocateTargets(Math.round(w * pr), Math.round(h * pr));
  }

  function setConfig(next = {}) {
    if (next.enabled !== undefined) config.enabled = !!next.enabled;
    if (typeof next.aoStrength === 'number' && Number.isFinite(next.aoStrength)) {
      config.aoStrength = Math.max(0, Math.min(1.5, next.aoStrength));
    }
    if (typeof next.bloomStrength === 'number' && Number.isFinite(next.bloomStrength)) {
      config.bloomStrength = Math.max(0, Math.min(2.0, next.bloomStrength));
    }
    if (typeof next.nightFactor === 'number' && Number.isFinite(next.nightFactor)) {
      config.nightFactor = Math.max(0, Math.min(1, next.nightFactor));
    }
    if (typeof next.rainFactor === 'number' && Number.isFinite(next.rainFactor)) {
      config.rainFactor = Math.max(0, Math.min(1, next.rainFactor));
    }
  }

  function drawPass(material, target) {
    fsMesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
  }

  function render(camera, overlay = null) {
    if (disposed || !camera) return;
    const gl = renderer.getContext?.();
    if (gl && gl.isContextLost?.()) return;

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevShadowEnabled = renderer.shadowMap.enabled;

    if (!config.enabled || !isWebGL2) {
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = true;
      renderer.render(scene, camera);
      if (overlay && overlay.enabled && overlay.scene && overlay.camera) {
        renderer.setRenderTarget(prevTarget);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(overlay.scene, overlay.camera);
      }
      renderer.shadowMap.enabled = prevShadowEnabled;
      renderer.autoClear = prevAutoClear;
      return;
    }

    // Ensure targets match current drawing buffer size even if resize() wasn't called yet
    renderer.getDrawingBufferSize(tmpSize);
    if (tmpSize.x < 2 || tmpSize.y < 2) return;
    if (tmpSize.x !== curW || tmpSize.y !== curH || !sceneRT) {
      allocateTargets(tmpSize.x, tmpSize.y);
    }

    // 1. Render main 3D scene into color + depth target
    renderer.autoClear = true;
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    // Disable shadow map updates during fullscreen post-processing passes
    renderer.shadowMap.enabled = false;
    renderer.autoClear = false;

    // 2. SSAO + 2-pass bilateral blur
    const doAO = config.aoStrength > 0.005;
    if (doAO) {
      const isOrtho = camera.isOrthographicCamera ? 1.0 : 0.0;
      ssaoMat.uniforms.tDepth.value = sceneRT.depthTexture;
      ssaoMat.uniforms.uProj.value.copy(camera.projectionMatrix);
      ssaoMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      ssaoMat.uniforms.uIsOrtho.value = isOrtho;
      drawPass(ssaoMat, aoRT);

      const invHalfW = 1 / aoRT.width;
      const invHalfH = 1 / aoRT.height;
      ssaoBlurMat.uniforms.tDepth.value = sceneRT.depthTexture;
      ssaoBlurMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      ssaoBlurMat.uniforms.uSharpness.value = isOrtho > 0.5 ? 5.0 : 7.0;

      // Horizontal blur: aoRT -> aoBlurRT
      ssaoBlurMat.uniforms.tAO.value = aoRT.texture;
      ssaoBlurMat.uniforms.uTexelStep.value.set(invHalfW, 0);
      drawPass(ssaoBlurMat, aoBlurRT);

      // Vertical blur: aoBlurRT -> aoRT
      ssaoBlurMat.uniforms.tAO.value = aoBlurRT.texture;
      ssaoBlurMat.uniforms.uTexelStep.value.set(0, invHalfH);
      drawPass(ssaoBlurMat, aoRT);
    }

    // 3. Selective Bloom (extract + 2-stage separable Gaussian blur)
    const doBloom = config.bloomStrength > 0.005;
    if (doBloom) {
      const baseThresh = hasHalfFloat ? 1.04 : 0.80;
      const nightThresh = hasHalfFloat ? 0.62 : 0.58;
      bloomExtractMat.uniforms.tColor.value = sceneRT.texture;
      bloomExtractMat.uniforms.uThreshold.value = baseThresh + (nightThresh - baseThresh) * config.nightFactor;
      bloomExtractMat.uniforms.uKnee.value = hasHalfFloat ? 0.52 : 0.35;
      drawPass(bloomExtractMat, bloomRT1);

      const invBW = 1 / bloomRT1.width;
      const invBH = 1 / bloomRT1.height;

      // Tight glow blur H + V
      bloomBlurMat.uniforms.tInput.value = bloomRT1.texture;
      bloomBlurMat.uniforms.uDirection.value.set(invBW, 0);
      drawPass(bloomBlurMat, bloomRT2);

      bloomBlurMat.uniforms.tInput.value = bloomRT2.texture;
      bloomBlurMat.uniforms.uDirection.value.set(0, invBH);
      drawPass(bloomBlurMat, bloomRT1);

      // Soft wide halo blur H + V
      bloomBlurMat.uniforms.tInput.value = bloomRT1.texture;
      bloomBlurMat.uniforms.uDirection.value.set(invBW * 2.0, 0);
      drawPass(bloomBlurMat, bloomRT2);

      bloomBlurMat.uniforms.tInput.value = bloomRT2.texture;
      bloomBlurMat.uniforms.uDirection.value.set(0, invBH * 2.0);
      drawPass(bloomBlurMat, bloomRT1);
    }

    // 4. Composite + ACES Filmic + Color Grading + Vignette -> gradeRT (sRGB + luma in .a)
    compositeMat.uniforms.tColor.value = sceneRT.texture;
    compositeMat.uniforms.tDepth.value = sceneRT.depthTexture;
    compositeMat.uniforms.tAO.value = aoRT.texture;
    compositeMat.uniforms.tBloom.value = bloomRT1.texture;
    compositeMat.uniforms.uExposure.value = renderer.toneMappingExposure ?? 1.05;
    compositeMat.uniforms.uAoStrength.value = doAO ? config.aoStrength : 0.0;
    compositeMat.uniforms.uBloomStrength.value = doBloom ? config.bloomStrength : 0.0;
    compositeMat.uniforms.uNightFactor.value = config.nightFactor;
    compositeMat.uniforms.uRainFactor.value = config.rainFactor;
    drawPass(compositeMat, gradeRT);

    // 5. FXAA -> screen
    fxaaMat.uniforms.tInput.value = gradeRT.texture;
    drawPass(fxaaMat, prevTarget);

    if (overlay && overlay.enabled && overlay.scene && overlay.camera) {
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay.scene, overlay.camera);
    }

    renderer.shadowMap.enabled = prevShadowEnabled;
    renderer.autoClear = prevAutoClear;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    disposeTargets();
    fsGeo.dispose();
    ssaoMat.dispose();
    ssaoBlurMat.dispose();
    bloomExtractMat.dispose();
    bloomBlurMat.dispose();
    compositeMat.dispose();
    fxaaMat.dispose();
  }

  return {
    render,
    resize,
    setConfig,
    dispose
  };
}
