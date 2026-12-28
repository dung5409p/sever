// =============================================================================
// THPT NGUYEN TRAI 3D - AAA WEBGL2 POST-PROCESSING PIPELINE (Three.js r170)
// Passes:
//   1. Main Scene -> HDR HalfFloat Color + DepthTexture (4x MSAA on Ultra w/ auto-fallback)
//   2. 5-Tap Depth-Min-Diff GTAO Horizon Occlusion + 8-Step Screen-Space Contact Shadows
//      + 2-Pass Depth-Aware Bilateral Blur (supports Orthographic & Perspective)
//   3. 5-Mip Dual-Kawase Pyramid Bloom (1/2 -> 1/4 -> 1/8 -> 1/16 -> 1/32, Karis Extract)
//   4. 1/4-Res Volumetric Sun Shafts (God Rays) + Tent Blur
//   5. Composite: GTAO Multi-Bounce Albedo + Contact Shadows + Height-Based Aerial
//      Perspective (Rayleigh + Mie) + Bloom + God Rays + Exact Three.js r170 AgX
//   6. FXAA 3.11 Edge Anti-Aliasing to Screen + Depth-Cleared FPV Overlay
// =============================================================================

import { CAMPUS_GRADE_GLSL } from '/color-grade.js';

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 1: 5-Tap Depth-Min-Diff GTAO + 8-Step Screen-Space Contact Shadows
// Output: .r = GTAO visibility, .g = Contact Shadow visibility
// -----------------------------------------------------------------------------
const SSAO_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tDepth;
uniform sampler2D tSunShadow;
uniform mat4 uSunShadowMatrix;
uniform float uHasSunShadow;
uniform mat4 uInvProj;
uniform mat4 uProj;
uniform vec2 uResolution;
uniform vec2 uDepthTexel;
uniform vec3 uSunViewDir;
uniform float uIsOrtho;
uniform float uRadius;
uniform float uBias;
uniform float uIntensity;
uniform float uContactShadows;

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

// How much of this view-space point the sun actually reaches: contact shadows must not darken ground that is already in shade
float sunReach(vec3 vp) {
  if (uHasSunShadow < 0.5) return 1.0;
  vec4 c = uSunShadowMatrix * vec4(vp, 1.0);
  vec3 s = c.xyz / c.w;
  if (s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998 || s.z > 1.0) return 1.0;
  vec2 t = 1.25 / vec2(textureSize(tSunShadow, 0));
  float z = s.z - 0.0005;
  return 0.25 * (step(z, unpackRGBAToDepth(texture2D(tSunShadow, s.xy + vec2(t.x, t.y))))
    + step(z, unpackRGBAToDepth(texture2D(tSunShadow, s.xy + vec2(-t.x, t.y))))
    + step(z, unpackRGBAToDepth(texture2D(tSunShadow, s.xy + vec2(t.x, -t.y))))
    + step(z, unpackRGBAToDepth(texture2D(tSunShadow, s.xy - t))));
}

// 5-tap depth-min-diff normal reconstruction (zero haloing on pillar/railing edges)
vec3 getViewNormalMinDiff(vec2 uv, vec3 P) {
  vec2 dx = vec2(uDepthTexel.x, 0.0);
  vec2 dy = vec2(0.0, uDepthTexel.y);
  vec2 uvL = clamp(uv - dx, vec2(0.0005), vec2(0.9995));
  vec2 uvR = clamp(uv + dx, vec2(0.0005), vec2(0.9995));
  vec2 uvD = clamp(uv - dy, vec2(0.0005), vec2(0.9995));
  vec2 uvU = clamp(uv + dy, vec2(0.0005), vec2(0.9995));

  vec3 pL = getViewPos(uvL, texture2D(tDepth, uvL).r);
  vec3 pR = getViewPos(uvR, texture2D(tDepth, uvR).r);
  vec3 pD = getViewPos(uvD, texture2D(tDepth, uvD).r);
  vec3 pU = getViewPos(uvU, texture2D(tDepth, uvU).r);

  vec3 dL = P - pL;
  vec3 dR = pR - P;
  vec3 dD = P - pD;
  vec3 dU = pU - P;

  vec3 hDeriv = (abs(dL.z) < abs(dR.z)) ? dL : dR;
  vec3 vDeriv = (abs(dD.z) < abs(dU.z)) ? dD : dU;

  vec3 n = cross(hDeriv, vDeriv);
  float len = length(n);
  return (len > 1e-6) ? (n / len) : vec3(0.0, 0.0, 1.0);
}

float integrateGtaoArc(float h1, float h2, float n) {
  float a = -cos(2.0 * h1 - n) + cos(n) + 2.0 * h1 * sin(n);
  float b = -cos(2.0 * h2 - n) + cos(n) + 2.0 * h2 * sin(n);
  return 0.25 * (a + b);
}

void main() {
  float depth = texture2D(tDepth, vUv).r;
  float isSky = step(0.99985, depth);

  vec3 P = getViewPos(vUv, depth);
  vec3 N = getViewNormalMinDiff(vUv, P);
  vec3 V = (uIsOrtho > 0.5) ? vec3(0.0, 0.0, 1.0) : normalize(-P);

  float worldR = uRadius * (uIsOrtho > 0.5 ? 1.15 : 0.90);
  float viewDist = max(-P.z, 0.25);
  vec2 projScale = vec2(abs(uProj[0][0]), abs(uProj[1][1])) * 0.5;
  vec2 uvRadius = (uIsOrtho > 0.5)
    ? (worldR * projScale)
    : ((worldR / viewDist) * projScale);

  vec2 minUv = vec2(3.0) / uResolution;
  vec2 maxUv = vec2(38.0) / uResolution;
  uvRadius = clamp(uvRadius, minUv, maxUv);

  float noise0 = ign(gl_FragCoord.xy);
  float noise1 = ign(gl_FragCoord.xy + vec2(17.3, 41.7));
  float rotAngle = noise0 * 3.14159265;
  float normalBias = uBias * (uIsOrtho > 0.5 ? 0.55 : clamp(viewDist * 0.018, 0.25, 1.2));
  vec3 PBiased = P + N * normalBias;

  const int SLICES = 4;
  const int STEPS = 2;
  const float PI = 3.14159265359;
  const float HALF_PI = 1.57079632679;

  float visibilitySum = 0.0;

  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + noise1 * 0.85) * (PI / float(SLICES)) + rotAngle;
    vec2 omega = vec2(cos(phi), sin(phi));

    vec3 dirVec = vec3(omega.x, omega.y, 0.0);
    vec3 planeCross = cross(dirVec, V);
    float planeLen = length(planeCross);
    vec3 planeN = (planeLen > 1e-5) ? (planeCross / planeLen) : vec3(0.0, 1.0, 0.0);
    vec3 tangent = cross(V, planeN);

    vec3 projN = N - planeN * dot(N, planeN);
    float projNLen = length(projN);
    vec3 projNNorm = (projNLen > 1e-5) ? (projN / projNLen) : V;

    float cosN = clamp(dot(projNNorm, V), -1.0, 1.0);
    float sinN = dot(projNNorm, tangent);
    float nAngle = (abs(sinN) + abs(cosN) > 1e-5)
      ? clamp(atan(sinN, cosN), -HALF_PI * 0.98, HALF_PI * 0.98)
      : 0.0;

    float horizonCos1 = cos(clamp(nAngle + HALF_PI, 0.0, PI));
    float horizonCos2 = cos(clamp(HALF_PI - nAngle, 0.0, PI));

    for (int j = 0; j < STEPS; j++) {
      float stepFrac = (float(j) + 0.35 + noise0 * 0.5) / float(STEPS);
      vec2 offset = omega * (stepFrac * stepFrac) * uvRadius;

      // Positive slice direction (+omega)
      vec2 uv1 = vUv + offset;
      float in1 = step(0.001, uv1.x) * step(uv1.x, 0.999) * step(0.001, uv1.y) * step(uv1.y, 0.999);
      vec2 uv1Safe = clamp(uv1, vec2(0.001), vec2(0.999));
      float d1 = texture2D(tDepth, uv1Safe).r;
      float geo1 = step(d1, 0.99985);
      vec3 v1 = getViewPos(uv1Safe, d1) - PBiased;
      float dist1 = length(v1);
      float falloff1 = smoothstep(worldR, worldR * 0.22, dist1) * in1 * geo1;
      float c1 = dot(v1 / max(dist1, 1e-4), V);
      horizonCos1 = max(horizonCos1, mix(horizonCos1, c1, falloff1));

      // Negative slice direction (-omega)
      vec2 uv2 = vUv - offset;
      float in2 = step(0.001, uv2.x) * step(uv2.x, 0.999) * step(0.001, uv2.y) * step(uv2.y, 0.999);
      vec2 uv2Safe = clamp(uv2, vec2(0.001), vec2(0.999));
      float d2 = texture2D(tDepth, uv2Safe).r;
      float geo2 = step(d2, 0.99985);
      vec3 v2 = getViewPos(uv2Safe, d2) - PBiased;
      float dist2 = length(v2);
      float falloff2 = smoothstep(worldR, worldR * 0.22, dist2) * in2 * geo2;
      float c2 = dot(v2 / max(dist2, 1e-4), V);
      horizonCos2 = max(horizonCos2, mix(horizonCos2, c2, falloff2));
    }

    float h1 = clamp(acos(clamp(horizonCos1, -1.0, 1.0)), 0.0, nAngle + HALF_PI);
    float h2 = clamp(-acos(clamp(horizonCos2, -1.0, 1.0)), nAngle - HALF_PI, 0.0);
    visibilitySum += projNLen * integrateGtaoArc(h1, h2, nAngle);
  }

  float aoRaw = clamp(visibilitySum / float(SLICES), 0.0, 1.0);
  float ao = 1.0 - clamp((1.0 - aoRaw) * uIntensity, 0.0, 0.88);

  // 8-Step Screen-Space Contact Shadows along uSunViewDir, only where the sun reaches
  float csDistFade = (uIsOrtho > 0.5) ? 1.0 : (1.0 - smoothstep(42.0, 95.0, viewDist));
  float sunFacing = smoothstep(-0.08, 0.18, dot(N, uSunViewDir));
  float contactWeight = uContactShadows * sunFacing * csDistFade * (1.0 - isSky);
  if (contactWeight > 0.004) contactWeight *= sunReach(P + N * 0.05);
  float contactOcc = 0.0;
  if (contactWeight > 0.004) {
    float rayLen = (uIsOrtho > 0.5) ? 0.88 : clamp(0.45 + viewDist * 0.015, 0.35, 1.15);
    vec3 rayStep = uSunViewDir * (rayLen / 8.0);
    float thickness = (uIsOrtho > 0.5) ? 0.55 : clamp(0.18 + viewDist * 0.014, 0.16, 0.72);
    float startBias = (uIsOrtho > 0.5) ? 0.045 : clamp(0.02 + viewDist * 0.0012, 0.02, 0.08);
    vec3 rayOrigin = P + N * startBias;
    for (int i = 0; i < 8; i++) {
      vec3 rayP = rayOrigin + rayStep * (float(i) + 0.35 + noise1 * 0.65);
      vec4 clipRay = uProj * vec4(rayP, 1.0);
      float invW = 1.0 / (abs(clipRay.w) > 1e-6 ? clipRay.w : 1.0);
      vec2 rUv = clipRay.xy * invW * 0.5 + 0.5;
      float inB = step(0.001, rUv.x) * step(rUv.x, 0.999) * step(0.001, rUv.y) * step(rUv.y, 0.999);
      vec2 rUvSafe = clamp(rUv, vec2(0.001), vec2(0.999));
      float sD = texture2D(tDepth, rUvSafe).r;
      float isGeoS = step(sD, 0.99985);
      vec3 sampleP = getViewPos(rUvSafe, sD);
      float depthDiff = sampleP.z - rayP.z;
      float hit = smoothstep(0.015, 0.055, depthDiff) * (1.0 - smoothstep(thickness * 0.55, thickness, depthDiff));
      contactOcc = max(contactOcc, hit * inB * isGeoS);
    }
  }
  float contactShadow = 1.0 - clamp(contactOcc * contactWeight * 0.72, 0.0, 0.72);

  float distFade = (uIsOrtho > 0.5) ? 1.0 : (1.0 - smoothstep(78.0, 170.0, viewDist));
  ao = mix(1.0, ao, distFade * (1.0 - isSky));

  gl_FragColor = vec4(ao, contactShadow, ao, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 2: Separable Depth-Aware Bilateral Blur for GTAO (.r) & Contact Shadows (.g)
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
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip;
  float w = view.w;
  float z = view.z / (abs(w) > 1e-6 ? w : 1.0);
  return mix(z, -1e4, step(0.99985, d));
}

void main() {
  vec2 centerVal = texture2D(tAO, vUv).rg;
  float centerZ = getViewZ(vUv);
  float isSky = step(centerZ, -5e3);

  float weights[5];
  weights[0] = 0.227027;
  weights[1] = 0.1945946;
  weights[2] = 0.1216216;
  weights[3] = 0.054054;
  weights[4] = 0.016216;

  float aoSum = centerVal.r * weights[0];
  float wSum = weights[0];
  float csSum = centerVal.g * weights[0];
  float cwSum = weights[0];

  for (int i = 1; i <= 4; i++) {
    vec2 off = uTexelStep * float(i);
    float csTapScale = (i == 1) ? 0.85 : 0.18;

    vec2 uvP = clamp(vUv + off, vec2(0.001), vec2(0.999));
    float zP = getViewZ(uvP);
    float dzP = abs(zP - centerZ);
    float wP = weights[i] * exp(-dzP * dzP * uSharpness);
    vec2 sP = texture2D(tAO, uvP).rg;
    aoSum += sP.r * wP;
    wSum += wP;
    csSum += sP.g * (wP * csTapScale);
    cwSum += wP * csTapScale;

    vec2 uvN = clamp(vUv - off, vec2(0.001), vec2(0.999));
    float zN = getViewZ(uvN);
    float dzN = abs(zN - centerZ);
    float wN = weights[i] * exp(-dzN * dzN * uSharpness);
    vec2 sN = texture2D(tAO, uvN).rg;
    aoSum += sN.r * wN;
    wSum += wN;
    csSum += sN.g * (wN * csTapScale);
    cwSum += wN * csTapScale;
  }

  float blurredAO = mix(clamp(aoSum / max(wSum, 1e-5), 0.0, 1.0), 1.0, isSky);
  float blurredCS = mix(clamp(csSum / max(cwSum, 1e-5), 0.0, 1.0), 1.0, isSky);
  gl_FragColor = vec4(blurredAO, blurredCS, blurredAO, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 3A: Selective Bloom Bright-Pass Extract (4-tap Karis-weighted downsample)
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
  vec3 c0 = texture2D(tColor, clamp(vUv + vec2(-h.x, -h.y), vec2(0.001), vec2(0.999))).rgb;
  vec3 c1 = texture2D(tColor, clamp(vUv + vec2( h.x, -h.y), vec2(0.001), vec2(0.999))).rgb;
  vec3 c2 = texture2D(tColor, clamp(vUv + vec2(-h.x,  h.y), vec2(0.001), vec2(0.999))).rgb;
  vec3 c3 = texture2D(tColor, clamp(vUv + vec2( h.x,  h.y), vec2(0.001), vec2(0.999))).rgb;

  float w0 = 1.0 / (1.0 + luma(max(c0, vec3(0.0))));
  float w1 = 1.0 / (1.0 + luma(max(c1, vec3(0.0))));
  float w2 = 1.0 / (1.0 + luma(max(c2, vec3(0.0))));
  float w3 = 1.0 / (1.0 + luma(max(c3, vec3(0.0))));

  vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 1e-4);
  gl_FragColor = vec4(extractBright(avg), 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 3B: Dual-Kawase Pyramid Downsample (5-tap cross-box filter)
// -----------------------------------------------------------------------------
const BLOOM_KAWASE_DOWN_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uHalfPixel;

varying vec2 vUv;

void main() {
  vec3 sum = texture2D(tInput, vUv).rgb * 4.0;
  sum += texture2D(tInput, clamp(vUv - uHalfPixel, vec2(0.001), vec2(0.999))).rgb;
  sum += texture2D(tInput, clamp(vUv + uHalfPixel, vec2(0.001), vec2(0.999))).rgb;
  sum += texture2D(tInput, clamp(vUv + vec2(uHalfPixel.x, -uHalfPixel.y), vec2(0.001), vec2(0.999))).rgb;
  sum += texture2D(tInput, clamp(vUv - vec2(uHalfPixel.x, -uHalfPixel.y), vec2(0.001), vec2(0.999))).rgb;
  gl_FragColor = vec4(max(sum * 0.125, vec3(0.0)), 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 3C: Dual-Kawase Pyramid Upsample (8-tap tent filter + mip accumulate)
// -----------------------------------------------------------------------------
const BLOOM_KAWASE_UP_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform sampler2D tAdd;
uniform vec2 uHalfPixel;
uniform float uScatter;

varying vec2 vUv;

void main() {
  vec3 sum = vec3(0.0);
  sum += texture2D(tInput, clamp(vUv + vec2(-uHalfPixel.x * 2.0, 0.0), vec2(0.001), vec2(0.999))).rgb;
  sum += texture2D(tInput, clamp(vUv + vec2( uHalfPixel.x * 2.0, 0.0), vec2(0.001), vec2(0.999))).rgb;
  sum += texture2D(tInput, clamp(vUv + vec2(0.0, -uHalfPixel.y * 2.0), vec2(0.001), vec2(0.999))).rgb;
  sum += texture2D(tInput, clamp(vUv + vec2(0.0,  uHalfPixel.y * 2.0), vec2(0.001), vec2(0.999))).rgb;

  sum += texture2D(tInput, clamp(vUv + vec2(-uHalfPixel.x,  uHalfPixel.y), vec2(0.001), vec2(0.999))).rgb * 2.0;
  sum += texture2D(tInput, clamp(vUv + vec2( uHalfPixel.x,  uHalfPixel.y), vec2(0.001), vec2(0.999))).rgb * 2.0;
  sum += texture2D(tInput, clamp(vUv + vec2(-uHalfPixel.x, -uHalfPixel.y), vec2(0.001), vec2(0.999))).rgb * 2.0;
  sum += texture2D(tInput, clamp(vUv + vec2( uHalfPixel.x, -uHalfPixel.y), vec2(0.001), vec2(0.999))).rgb * 2.0;

  vec3 upsampled = max(sum * (1.0 / 12.0), vec3(0.0));
  vec3 baseMip = max(texture2D(tAdd, vUv).rgb, vec3(0.0));
  gl_FragColor = vec4(baseMip + upsampled * uScatter, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 4A: 1/4-Res Volumetric Sun Shafts (God Rays radial depth raymarch)
// -----------------------------------------------------------------------------
const GOD_RAYS_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uSunScreenPos;
uniform vec3 uSunColor;

varying vec2 vUv;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  const int SAMPLES = 16;
  vec2 toSun = uSunScreenPos - vUv;
  float distToSun = length(toSun);
  vec2 rayDir = toSun / max(distToSun, 1e-5);
  float maxRayDist = min(distToSun, 0.72);
  vec2 stepUv = rayDir * (maxRayDist / float(SAMPLES));

  float jitter = ign(gl_FragCoord.xy);
  vec2 uv = vUv + stepUv * jitter;
  float illumDecay = 1.0;
  float shafts = 0.0;

  for (int i = 0; i < SAMPLES; i++) {
    vec2 sUv = clamp(uv, vec2(0.001), vec2(0.999));
    float inBounds = step(0.001, uv.x) * step(uv.x, 0.999) * step(0.001, uv.y) * step(uv.y, 0.999);
    float d = texture2D(tDepth, sUv).r;
    float isSky = step(0.99985, d);
    shafts += isSky * inBounds * illumDecay;
    illumDecay *= 0.91;
    uv += stepUv;
  }

  shafts /= float(SAMPLES);
  float sunHalo = exp(-distToSun * 1.85) * 0.85 + 0.15 / (1.0 + distToSun * distToSun * 4.5);
  vec3 rayColor = max(uSunColor, vec3(0.0)) * shafts * sunHalo;
  gl_FragColor = vec4(rayColor, 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 4B: 1/4-Res God Rays Soft Tent Filter
// -----------------------------------------------------------------------------
const GOD_RAYS_BLUR_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexelSize;

varying vec2 vUv;

void main() {
  vec2 o = uTexelSize * 1.15;
  vec3 c = texture2D(tInput, vUv).rgb * 0.28;
  c += texture2D(tInput, clamp(vUv + vec2(-o.x, -o.y), vec2(0.001), vec2(0.999))).rgb * 0.18;
  c += texture2D(tInput, clamp(vUv + vec2( o.x, -o.y), vec2(0.001), vec2(0.999))).rgb * 0.18;
  c += texture2D(tInput, clamp(vUv + vec2(-o.x,  o.y), vec2(0.001), vec2(0.999))).rgb * 0.18;
  c += texture2D(tInput, clamp(vUv + vec2( o.x,  o.y), vec2(0.001), vec2(0.999))).rgb * 0.18;
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}
`;

// -----------------------------------------------------------------------------
// Pass 5: Composite + Multi-Bounce GTAO + Contact Shadows + Aerial Perspective
//         + Dual-Kawase Bloom + God Rays + Exact Three.js r170 AgX -> sRGB
// Stores perceptual luma in alpha channel for fast FXAA pass
// -----------------------------------------------------------------------------
const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform sampler2D tGodRays;
uniform mat4 uInvProj;
uniform mat4 uCamWorldMatrix;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uIsOrtho;
uniform float uExposure;
uniform float uAoStrength;
uniform float uContactShadowStrength;
uniform float uBloomStrength;
uniform float uGodRayStrength;
uniform float uAerialPerspective;
uniform float uNightFactor;
uniform float uTwilightFactor;
uniform float uRainFactor;

varying vec2 vUv;

${CAMPUS_GRADE_GLSL}
// Jimenez et al. 2016 Multi-Bounce Albedo approximation for GTAO
vec3 gtaoMultiBounce(float visibility, vec3 albedo) {
  vec3 a =  2.0404 * albedo - 0.3324;
  vec3 b = -4.7951 * albedo + 0.6417;
  vec3 c =  2.7552 * albedo + 0.6903;
  return max(vec3(visibility), ((visibility * a + b) * visibility + c) * visibility);
}

vec3 getViewPos(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip;
  float w = view.w;
  return view.xyz / (abs(w) > 1e-6 ? w : 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec3 color = max(texture2D(tColor, vUv).rgb, vec3(0.0));
  float depth = texture2D(tDepth, vUv).r;
  vec2 aoSample = texture2D(tAO, vUv).rg;
  vec3 bloomSample = max(texture2D(tBloom, vUv).rgb, vec3(0.0));
  vec3 godRaySample = max(texture2D(tGodRays, vUv).rgb, vec3(0.0));
  // Bầu trời không ghi độ sâu nên đúng bằng 1; ngưỡng thấp hơn sẽ cắt sương thành một vạch giữa cánh đồng
  float skyMask = step(0.999999, depth);

  float cLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float emissiveProtect = smoothstep(0.85, 2.2, cLuma);

  // 1. GTAO + Multi-Bounce Albedo on geometry
  if (uAoStrength > 0.001 && skyMask < 0.5) {
    float effAo = mix(1.0, aoSample.r, uAoStrength * (1.0 - emissiveProtect * 0.75));
    vec3 bounceAlbedo = clamp(color / max(1.0, max(color.r, max(color.g, color.b))), 0.0, 1.0);
    color *= gtaoMultiBounce(effAo, bounceAlbedo);
  }

  // 2. Screen-Space Contact Shadows on geometry
  if (uContactShadowStrength > 0.001 && skyMask < 0.5) {
    float effCs = mix(1.0, aoSample.g, uContactShadowStrength * (1.0 - emissiveProtect * 0.85));
    color *= effCs;
  }

  // 3. Height-Based Atmospheric Aerial Perspective (Rayleigh + Mie forward scatter)
  if (uAerialPerspective > 0.5 && skyMask < 0.5) {
    vec3 viewPos = getViewPos(vUv, depth);
    vec3 worldPos = (uCamWorldMatrix * vec4(viewPos, 1.0)).xyz;
    vec3 camPos = uCamWorldMatrix[3].xyz;
    vec3 toFrag = worldPos - camPos;
    float dist = length(toFrag);
    vec3 rayDir = toFrag / max(dist, 1e-4);

    // Trời quang: dãy lớp trong sân giữ nguyên màu, chỉ phố xa mới phủ sương
    float startDist = (uIsOrtho > 0.5) ? 42.0 : mix(mix(40.0, 24.0, uTwilightFactor), 18.0, uRainFactor);
    float aerialDist = max(0.0, dist - startDist);
    float altitude = max(0.0, worldPos.y);
    float heightFalloff = exp(-altitude * 0.045);
    float baseDensity = mix(0.00115, 0.0036, uRainFactor) * (1.0 - 0.35 * uNightFactor);
    float fogAmt = 1.0 - exp(-aerialDist * baseDensity * heightFalloff);
    fogAmt = clamp(fogAmt, 0.0, mix(0.30, 0.52, uRainFactor));

    float sunAlign = max(0.0, dot(rayDir, uSunDir));
    vec3 dayRayleigh = mix(vec3(0.50, 0.66, 0.84), vec3(0.78, 0.52, 0.46), uTwilightFactor * 0.80);
    vec3 nightRayleigh = vec3(0.032, 0.052, 0.105);
    vec3 rainHaze = mix(vec3(0.335, 0.385, 0.425), vec3(0.038, 0.055, 0.095), uNightFactor);
    vec3 rayleighCol = mix(mix(dayRayleigh, nightRayleigh, uNightFactor), rainHaze, uRainFactor * 0.85);

    float miePhase = pow(sunAlign, 6.0) * 0.45 + pow(sunAlign, 24.0) * 0.55;
    vec3 mieCol = uSunColor * mix(1.0, 1.35, uTwilightFactor) * (1.0 - uNightFactor * 0.85) * (1.0 - uRainFactor * 0.80);
    vec3 aerialColor = rayleighCol + mieCol * miePhase * 0.65;

    color = mix(color, aerialColor, fogAmt * (1.0 - emissiveProtect * 0.5));
  }

  // 4. Additive 5-Mip Dual-Kawase Bloom
  if (uBloomStrength > 0.001) {
    float nightBoost = 1.0 + uNightFactor * 0.48;
    color += bloomSample * (uBloomStrength * 0.36 * nightBoost);
  }

  // 5. Additive Volumetric Sun Shafts (God Rays)
  if (uGodRayStrength > 0.001) {
    color += godRaySample * uGodRayStrength;
  }

  // 6. Campus grade (AgX + punchy look, shared with FPV overlay)
  vec3 mapped = campusToneMap(color * uExposure);

  // Subtle cinema polish without crushing AgX saturation
  float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  float satBoost = mix(1.02, 0.94, uRainFactor * 0.70);
  mapped = mix(vec3(lum), mapped, satBoost);

  vec3 dayShadowTint = vec3(1.0, 0.998, 1.0);
  vec3 dayHiTint     = vec3(1.018, 1.004, 0.982);
  vec3 nightShadowTint = vec3(0.92, 0.96, 1.06);
  vec3 nightHiTint     = vec3(1.03, 0.995, 0.95);
  vec3 shTint = mix(dayShadowTint, nightShadowTint, uNightFactor);
  vec3 hiTint = mix(dayHiTint, nightHiTint, uNightFactor);
  mapped *= mix(shTint, hiTint, smoothstep(0.15, 0.78, lum));
  mapped = mix(mapped, mapped * vec3(0.95, 0.98, 1.04), uRainFactor * 0.28);

  // Subtle natural vignette
  vec2 centered = (vUv - 0.5) * vec2(1.12, 1.0);
  float vig = smoothstep(0.44, 1.06, length(centered));
  float vigStrength = mix(0.11, 0.20, max(uNightFactor, uRainFactor * 0.6));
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

  float subpixAvg = (1.0 / 12.0) * (2.0 * subpixNSWE + lumaNW + lumaNE + lumaSW + lumaSE);
  float subpixA = clamp(abs(subpixAvg - lumaM) * subpixRcpRange, 0.0, 1.0);
  float subpixB = (-2.0 * subpixA + 3.0) * subpixA * subpixA;
  float subpixOffset = subpixB * subpixB * 0.55;

  finalOffset = max(finalOffset, subpixOffset);

  vec2 finalUv = vUv;
  if (isHorz) finalUv.y += finalOffset * stepLen;
  else        finalUv.x += finalOffset * stepLen;

  vec3 finalRgb = texture2D(tInput, clamp(finalUv, vec2(0.0), vec2(1.0))).rgb;
  vec3 aaRgb = mix(center.rgb, finalRgb, doFxaa);

  // Contrast-adaptive sharpening: bù độ mềm của FXAA, tự giảm ở cạnh tương phản cao
  vec3 cN = texture2D(tInput, vUv + vec2(0.0,  uTexelSize.y)).rgb;
  vec3 cS = texture2D(tInput, vUv + vec2(0.0, -uTexelSize.y)).rgb;
  vec3 cE = texture2D(tInput, vUv + vec2( uTexelSize.x, 0.0)).rgb;
  vec3 cW = texture2D(tInput, vUv + vec2(-uTexelSize.x, 0.0)).rgb;
  vec3 mn = min(aaRgb, min(min(cN, cS), min(cE, cW)));
  vec3 mx = max(aaRgb, max(max(cN, cS), max(cE, cW)));
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
  vec3 wSharp = -amp * 0.155;
  vec3 sharp = (aaRgb + (cN + cS + cE + cW) * wSharp) / (1.0 + 4.0 * wSharp);
  gl_FragColor = vec4(clamp(mix(aaRgb, sharp, 1.0 - doFxaa * 0.65), 0.0, 1.0), 1.0);
}
`;

function smoothstepJS(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createPostFX(T, renderer, scene) {
  const isWebGL2 = !!renderer?.capabilities?.isWebGL2;
  const hasHalfFloat = isWebGL2 && (
    renderer.extensions?.has?.('EXT_color_buffer_float') ||
    renderer.extensions?.has?.('EXT_color_buffer_half_float')
  );
  const hdrType = hasHalfFloat ? T.HalfFloatType : T.UnsignedByteType;
  const glCtx = renderer.getContext?.();
  const maxSamples = (isWebGL2 && hasHalfFloat && glCtx) ? (glCtx.getParameter(glCtx.MAX_SAMPLES) || 0) : 0;
  let msaaSupported = isWebGL2 && hasHalfFloat && maxSamples >= 4;

  const config = {
    enabled: false,
    ultra: false,
    aoStrength: 0.55,
    bloomStrength: 0.28,
    contactShadows: true,
    sunShadow: null,
    godRays: true,
    aerialPerspective: true,
    nightFactor: 0.0,
    rainFactor: 0.0,
    twilightFactor: 0.0,
    sunDir: new T.Vector3(0.68, 0.56, 0.48).normalize(),
    sunColor: new T.Color(0xfff4e7)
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
    tSunShadow: { value: null },
    uSunShadowMatrix: { value: new T.Matrix4() },
    uHasSunShadow: { value: 0 },
    uInvProj: { value: new T.Matrix4() },
    uProj: { value: new T.Matrix4() },
    uResolution: { value: new T.Vector2(1, 1) },
    uDepthTexel: { value: new T.Vector2(1, 1) },
    uSunViewDir: { value: new T.Vector3(0.5, 0.7, 0.5).normalize() },
    uIsOrtho: { value: 0 },
    uRadius: { value: 0.90 },
    uBias: { value: 0.032 },
    uIntensity: { value: 1.0 },
    uContactShadows: { value: 1.0 }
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

  const bloomDownMat = makeShader(BLOOM_KAWASE_DOWN_FRAG, {
    tInput: { value: null },
    uHalfPixel: { value: new T.Vector2(1, 1) }
  });

  const bloomUpMat = makeShader(BLOOM_KAWASE_UP_FRAG, {
    tInput: { value: null },
    tAdd: { value: null },
    uHalfPixel: { value: new T.Vector2(1, 1) },
    uScatter: { value: 0.72 }
  });

  const godRaysMat = makeShader(GOD_RAYS_FRAG, {
    tDepth: { value: null },
    uSunScreenPos: { value: new T.Vector2(0.5, 0.5) },
    uSunColor: { value: new T.Color(0xfff4e7) }
  });

  const godRaysBlurMat = makeShader(GOD_RAYS_BLUR_FRAG, {
    tInput: { value: null },
    uTexelSize: { value: new T.Vector2(1, 1) }
  });

  const compositeMat = makeShader(COMPOSITE_FRAG, {
    tColor: { value: null },
    tDepth: { value: null },
    tAO: { value: null },
    tBloom: { value: null },
    tGodRays: { value: null },
    uInvProj: { value: new T.Matrix4() },
    uCamWorldMatrix: { value: new T.Matrix4() },
    uSunDir: { value: new T.Vector3(0.68, 0.56, 0.48).normalize() },
    uSunColor: { value: new T.Color(0xfff4e7) },
    uIsOrtho: { value: 0 },
    uExposure: { value: 1.06 },
    uAoStrength: { value: config.aoStrength },
    uContactShadowStrength: { value: 1.0 },
    uBloomStrength: { value: config.bloomStrength },
    uGodRayStrength: { value: 0.0 },
    uAerialPerspective: { value: 1.0 },
    uNightFactor: { value: 0.0 },
    uTwilightFactor: { value: 0.0 },
    uRainFactor: { value: 0.0 }
  });

  const fxaaMat = makeShader(FXAA_FRAG, {
    tInput: { value: null },
    uTexelSize: { value: new T.Vector2(1, 1) }
  });

  const BLOOM_MIPS = 5;
  let sceneRT = null;
  let aoRT = null;
  let aoBlurRT = null;
  const bloomDownRTs = new Array(BLOOM_MIPS).fill(null);
  const bloomUpRTs = new Array(BLOOM_MIPS - 1).fill(null);
  let godRaysRT1 = null;
  let godRaysRT2 = null;
  let gradeRT = null;

  let curW = 0;
  let curH = 0;
  let curMsaa = false;
  let disposed = false;

  // Pre-allocated scratch objects for zero-GC render()
  const tmpSize = new T.Vector2();
  const tmpVec3 = new T.Vector3();
  const tmpCamFwd = new T.Vector3();
  const tmpVec4 = new T.Vector4();
  const tmpSunScreen = new T.Vector2(0.5, 0.5);
  const tmpSunViewDir = new T.Vector3(0.5, 0.7, 0.5).normalize();

  function disposeTargets() {
    if (sceneRT) {
      sceneRT.depthTexture?.dispose?.();
      sceneRT.dispose();
      sceneRT = null;
    }
    aoRT?.dispose(); aoRT = null;
    aoBlurRT?.dispose(); aoBlurRT = null;
    for (let i = 0; i < bloomDownRTs.length; i++) {
      bloomDownRTs[i]?.dispose();
      bloomDownRTs[i] = null;
    }
    for (let i = 0; i < bloomUpRTs.length; i++) {
      bloomUpRTs[i]?.dispose();
      bloomUpRTs[i] = null;
    }
    godRaysRT1?.dispose(); godRaysRT1 = null;
    godRaysRT2?.dispose(); godRaysRT2 = null;
    gradeRT?.dispose(); gradeRT = null;
  }

  function createSceneTarget(bw, bh, samples) {
    // Fresh DepthTexture on every resize avoids Three.js r170 stale depthTexture.image bug
    const depthTex = new T.DepthTexture(bw, bh);
    depthTex.format = T.DepthFormat;
    depthTex.type = T.UnsignedIntType;
    depthTex.minFilter = T.NearestFilter;
    depthTex.magFilter = T.NearestFilter;

    return new T.WebGLRenderTarget(bw, bh, {
      type: hdrType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping,
      wrapT: T.ClampToEdgeWrapping,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
      samples,
      generateMipmaps: false
    });
  }

  function allocateTargets(bw, bh) {
    bw = Math.max(2, Math.round(bw));
    bh = Math.max(2, Math.round(bh));
    const wantMsaa = !!(config.ultra && msaaSupported);
    if (bw === curW && bh === curH && wantMsaa === curMsaa && sceneRT) return;

    disposeTargets();
    curW = bw;
    curH = bh;

    const prevTarget = renderer.getRenderTarget?.() ?? null;
    let useSamples = wantMsaa ? Math.min(4, maxSamples) : 0;
    sceneRT = createSceneTarget(bw, bh, useSamples);

    if (useSamples > 0 && glCtx) {
      let ok = false;
      try {
        while (glCtx.getError() !== glCtx.NO_ERROR) {}
        renderer.setRenderTarget(sceneRT);
        const status = glCtx.checkFramebufferStatus(glCtx.FRAMEBUFFER);
        const err = glCtx.getError();
        ok = (status === glCtx.FRAMEBUFFER_COMPLETE) && (err === glCtx.NO_ERROR);
      } catch {
        ok = false;
      } finally {
        renderer.setRenderTarget(prevTarget);
      }
      if (!ok) {
        sceneRT.depthTexture?.dispose?.();
        sceneRT.dispose();
        msaaSupported = false;
        useSamples = 0;
        sceneRT = createSceneTarget(bw, bh, 0);
      }
    }
    curMsaa = useSamples > 0;

    const halfW = Math.max(2, Math.floor(bw * 0.5));
    const halfH = Math.max(2, Math.floor(bh * 0.5));
    const quarterW = Math.max(2, Math.floor(bw * 0.25));
    const quarterH = Math.max(2, Math.floor(bh * 0.25));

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
    let mw = halfW;
    let mh = halfH;
    for (let i = 0; i < BLOOM_MIPS; i++) {
      bloomDownRTs[i] = new T.WebGLRenderTarget(mw, mh, bloomOpts);
      if (i < BLOOM_MIPS - 1) {
        bloomUpRTs[i] = new T.WebGLRenderTarget(mw, mh, bloomOpts);
      }
      mw = Math.max(2, Math.floor(mw * 0.5));
      mh = Math.max(2, Math.floor(mh * 0.5));
    }

    godRaysRT1 = new T.WebGLRenderTarget(quarterW, quarterH, bloomOpts);
    godRaysRT2 = new T.WebGLRenderTarget(quarterW, quarterH, bloomOpts);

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
    godRaysBlurMat.uniforms.uTexelSize.value.set(1 / quarterW, 1 / quarterH);
    fxaaMat.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
  }

  function resize(w, h, pixelRatio = 1) {
    if (disposed || !w || !h) return;
    const pr = Math.max(0.25, pixelRatio || 1);
    allocateTargets(Math.round(w * pr), Math.round(h * pr));
  }

  function setConfig(next = {}) {
    if (next.enabled !== undefined) config.enabled = !!next.enabled;
    if (next.ultra !== undefined) config.ultra = !!next.ultra;
    if (typeof next.aoStrength === 'number' && Number.isFinite(next.aoStrength)) {
      config.aoStrength = Math.max(0, Math.min(1.5, next.aoStrength));
    }
    if (typeof next.bloomStrength === 'number' && Number.isFinite(next.bloomStrength)) {
      config.bloomStrength = Math.max(0, Math.min(2.0, next.bloomStrength));
    }
    if (next.contactShadows !== undefined) config.contactShadows = !!next.contactShadows;
    if (next.sunShadow !== undefined) config.sunShadow = next.sunShadow; // LightShadow of the sun, or null
    if (next.godRays !== undefined) config.godRays = !!next.godRays;
    if (next.aerialPerspective !== undefined) config.aerialPerspective = !!next.aerialPerspective;
    if (typeof next.nightFactor === 'number' && Number.isFinite(next.nightFactor)) {
      config.nightFactor = Math.max(0, Math.min(1, next.nightFactor));
    }
    if (typeof next.rainFactor === 'number' && Number.isFinite(next.rainFactor)) {
      config.rainFactor = Math.max(0, Math.min(1, next.rainFactor));
    }
    if (typeof next.twilightFactor === 'number' && Number.isFinite(next.twilightFactor)) {
      config.twilightFactor = Math.max(0, Math.min(1, next.twilightFactor));
    }
    if (next.sunDir && typeof next.sunDir.x === 'number' && typeof next.sunDir.y === 'number' && typeof next.sunDir.z === 'number') {
      const lenSq = next.sunDir.x * next.sunDir.x + next.sunDir.y * next.sunDir.y + next.sunDir.z * next.sunDir.z;
      if (Number.isFinite(lenSq) && lenSq > 1e-8) {
        config.sunDir.set(next.sunDir.x, next.sunDir.y, next.sunDir.z).normalize();
      }
    }
    if (next.sunColor !== undefined && next.sunColor !== null) {
      if (next.sunColor.isColor) config.sunColor.copy(next.sunColor);
      else if (typeof next.sunColor.r === 'number') config.sunColor.setRGB(next.sunColor.r, next.sunColor.g, next.sunColor.b);
      else config.sunColor.set(next.sunColor);
    }
  }

  function drawPass(material, target) {
    fsMesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
  }

  // Đặt hàng chương trình cho các vật trong khung hình đầu và từng lượt hậu kỳ, đúng khung đích mà lúc vẽ sẽ dùng
  function compile(camera, objects, passes = true) {
    const screen = renderer.getRenderTarget(), post = config.enabled && isWebGL2;
    if (post) {
      renderer.getDrawingBufferSize(tmpSize);
      if (tmpSize.x > 1 && tmpSize.y > 1) allocateTargets(tmpSize.x, tmpSize.y);
    }
    const target = post && sceneRT ? sceneRT : screen;
    renderer.setRenderTarget(target);
    scene.traverse = fn => objects.forEach(fn);
    try { renderer.compile(scene, camera); } finally { delete scene.traverse; }
    if (passes && post && sceneRT) {
      const shadows = renderer.shadowMap.enabled;
      renderer.shadowMap.enabled = false;
      for (const material of [ssaoMat, ssaoBlurMat, bloomExtractMat, bloomDownMat, bloomUpMat, godRaysMat, godRaysBlurMat, compositeMat]) {
        fsMesh.material = material; renderer.compile(fsScene, fsCam);
      }
      renderer.setRenderTarget(screen);
      fsMesh.material = fxaaMat; renderer.compile(fsScene, fsCam);
      renderer.shadowMap.enabled = shadows;
    }
    renderer.setRenderTarget(target);
    return () => renderer.setRenderTarget(screen);
  }

  // Chạy một việc đặt hàng shader với đúng khung đích của cảnh
  function inSceneTarget(work) {
    const screen = renderer.getRenderTarget();
    if (config.enabled && sceneRT) renderer.setRenderTarget(sceneRT);
    try { work(); } finally { renderer.setRenderTarget(screen); }
  }

  // Dịch nền cho một vật đang ẩn, không chờ kết quả
  function compileObject(object, camera) {
    const kids = object.children;
    object.children = [];
    try { inSceneTarget(() => renderer.compile(object, camera, scene)); } finally { object.children = kids; }
  }

  // Lớp tay cầm vẽ sau cùng trên bộ đệm sâu trống; bản đồ bóng riêng của nó vẽ lại mỗi khung vì tay luôn chuyển động
  function drawOverlay(overlay, target, shadows) {
    if (!overlay?.enabled || !overlay.scene || !overlay.camera) return;
    renderer.setRenderTarget(target);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.shadowMap.enabled = shadows;
    if (shadows && overlay.shadows) renderer.shadowMap.needsUpdate = true;
    renderer.render(overlay.scene, overlay.camera);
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
      drawOverlay(overlay, prevTarget, prevShadowEnabled);
      // three luôn tạo context có kênh alpha: mép lá, mép lúa (alphaToCoverage) để lại alpha lẻ
      // và trình duyệt cộng thêm nền trang vào đó thành viền trắng. Xóa riêng kênh alpha về 1.
      if (gl && !prevTarget) { gl.colorMask(false, false, false, true); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true); }
      renderer.shadowMap.enabled = prevShadowEnabled;
      renderer.autoClear = prevAutoClear;
      return;
    }

    // Ensure targets match current drawing buffer size and Ultra MSAA state
    renderer.getDrawingBufferSize(tmpSize);
    if (tmpSize.x < 2 || tmpSize.y < 2) return;
    const wantMsaa = !!(config.ultra && msaaSupported);
    if (tmpSize.x !== curW || tmpSize.y !== curH || wantMsaa !== curMsaa || !sceneRT) {
      allocateTargets(tmpSize.x, tmpSize.y);
    }

    // 1. Render main 3D scene into color + depth target (4x MSAA on Ultra when supported)
    renderer.autoClear = true;
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    // Disable shadow map updates during fullscreen post-processing passes
    renderer.shadowMap.enabled = false;
    renderer.autoClear = false;

    const isOrtho = camera.isOrthographicCamera ? 1.0 : 0.0;
    const sunElev = smoothstepJS(0.01, 0.16, config.sunDir.y);
    const nightFade = 1.0 - smoothstepJS(0.25, 0.72, config.nightFactor);

    // 2. GTAO + Screen-Space Contact Shadows + 2-Pass Bilateral Blur
    const doAO = config.aoStrength > 0.005;
    const contactShadowWeight = config.contactShadows ? (sunElev * nightFade * (1.0 - config.rainFactor * 0.94)) : 0.0;
    const doContactShadows = contactShadowWeight > 0.02;

    if (doAO || doContactShadows) {
      tmpSunViewDir.copy(config.sunDir).transformDirection(camera.matrixWorldInverse).normalize();
      ssaoMat.uniforms.tDepth.value = sceneRT.depthTexture;
      ssaoMat.uniforms.uProj.value.copy(camera.projectionMatrix);
      ssaoMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      ssaoMat.uniforms.uSunViewDir.value.copy(tmpSunViewDir);
      ssaoMat.uniforms.uIsOrtho.value = isOrtho;
      ssaoMat.uniforms.uIntensity.value = doAO ? 1.05 : 0.0;
      ssaoMat.uniforms.uContactShadows.value = doContactShadows ? contactShadowWeight : 0.0;
      const sunMap = prevShadowEnabled && config.sunShadow?.map?.texture;
      ssaoMat.uniforms.uHasSunShadow.value = sunMap ? 1 : 0;
      ssaoMat.uniforms.tSunShadow.value = sunMap || null;
      if (sunMap) ssaoMat.uniforms.uSunShadowMatrix.value.multiplyMatrices(config.sunShadow.matrix, camera.matrixWorld);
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

    // 3. 5-Mip Dual-Kawase Pyramid Bloom (1/2 -> 1/4 -> 1/8 -> 1/16 -> 1/32 -> back to 1/2)
    const doBloom = config.bloomStrength > 0.005;
    if (doBloom) {
      const baseThresh = hasHalfFloat ? 1.04 : 0.80;
      const nightThresh = hasHalfFloat ? 0.62 : 0.58;
      bloomExtractMat.uniforms.tColor.value = sceneRT.texture;
      bloomExtractMat.uniforms.uThreshold.value = baseThresh + (nightThresh - baseThresh) * config.nightFactor;
      bloomExtractMat.uniforms.uKnee.value = hasHalfFloat ? 0.52 : 0.35;
      drawPass(bloomExtractMat, bloomDownRTs[0]);

      // Downsample pyramid: 0 -> 1 -> 2 -> 3 -> 4
      for (let i = 0; i < BLOOM_MIPS - 1; i++) {
        const src = bloomDownRTs[i];
        const dst = bloomDownRTs[i + 1];
        bloomDownMat.uniforms.tInput.value = src.texture;
        bloomDownMat.uniforms.uHalfPixel.value.set(1 / src.width, 1 / src.height);
        drawPass(bloomDownMat, dst);
      }

      // Upsample pyramid: (4 + 3) -> up[3] -> ... -> up[0]
      let prevTex = bloomDownRTs[BLOOM_MIPS - 1].texture;
      let prevW = bloomDownRTs[BLOOM_MIPS - 1].width;
      let prevH = bloomDownRTs[BLOOM_MIPS - 1].height;
      for (let i = BLOOM_MIPS - 2; i >= 0; i--) {
        const addRT = bloomDownRTs[i];
        const outRT = bloomUpRTs[i];
        bloomUpMat.uniforms.tInput.value = prevTex;
        bloomUpMat.uniforms.tAdd.value = addRT.texture;
        bloomUpMat.uniforms.uHalfPixel.value.set(0.5 / prevW, 0.5 / prevH);
        bloomUpMat.uniforms.uScatter.value = config.ultra ? 0.76 : 0.68;
        drawPass(bloomUpMat, outRT);
        prevTex = outRT.texture;
        prevW = outRT.width;
        prevH = outRT.height;
      }
    }

    // 4. 1/4-Res Volumetric Sun Shafts (God Rays)
    camera.getWorldDirection(tmpCamFwd);
    tmpVec3.copy(camera.position).addScaledVector(config.sunDir, 200.0);
    tmpVec4.set(tmpVec3.x, tmpVec3.y, tmpVec3.z, 1.0)
      .applyMatrix4(camera.matrixWorldInverse)
      .applyMatrix4(camera.projectionMatrix);
    const clipW = tmpVec4.w;
    if (clipW > 1e-4) {
      tmpSunScreen.set((tmpVec4.x / clipW) * 0.5 + 0.5, (tmpVec4.y / clipW) * 0.5 + 0.5);
    }
    const sunFacing = tmpCamFwd.dot(config.sunDir);
    const facingFade = isOrtho > 0.5 ? 0.36 : smoothstepJS(-0.12, 0.32, sunFacing);
    const screenDist = Math.hypot(tmpSunScreen.x - 0.5, tmpSunScreen.y - 0.5);
    const edgeFade = 1.0 - smoothstepJS(0.85, 2.2, screenDist);
    const rainFade = 1.0 - config.rainFactor;
    const godRayStrength = (config.godRays && clipW > 1e-4)
      ? (0.34 * sunElev * nightFade * rainFade * facingFade * edgeFade * (1.0 + config.twilightFactor * 0.45))
      : 0.0;

    if (godRayStrength > 0.004) {
      godRaysMat.uniforms.tDepth.value = sceneRT.depthTexture;
      godRaysMat.uniforms.uSunScreenPos.value.copy(tmpSunScreen);
      godRaysMat.uniforms.uSunColor.value.copy(config.sunColor);
      drawPass(godRaysMat, godRaysRT1);

      godRaysBlurMat.uniforms.tInput.value = godRaysRT1.texture;
      drawPass(godRaysBlurMat, godRaysRT2);
    }

    // 5. Composite + Multi-Bounce GTAO + Contact Shadows + Aerial Perspective + AgX -> gradeRT
    compositeMat.uniforms.tColor.value = sceneRT.texture;
    compositeMat.uniforms.tDepth.value = sceneRT.depthTexture;
    compositeMat.uniforms.tAO.value = aoRT.texture;
    compositeMat.uniforms.tBloom.value = bloomUpRTs[0].texture;
    compositeMat.uniforms.tGodRays.value = godRaysRT2.texture;
    compositeMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    compositeMat.uniforms.uCamWorldMatrix.value.copy(camera.matrixWorld);
    compositeMat.uniforms.uSunDir.value.copy(config.sunDir);
    compositeMat.uniforms.uSunColor.value.copy(config.sunColor);
    compositeMat.uniforms.uIsOrtho.value = isOrtho;
    compositeMat.uniforms.uExposure.value = renderer.toneMappingExposure ?? 1.06;
    compositeMat.uniforms.uAoStrength.value = doAO ? config.aoStrength : 0.0;
    compositeMat.uniforms.uContactShadowStrength.value = doContactShadows ? 1.0 : 0.0;
    compositeMat.uniforms.uBloomStrength.value = doBloom ? config.bloomStrength : 0.0;
    compositeMat.uniforms.uGodRayStrength.value = godRayStrength > 0.004 ? godRayStrength : 0.0;
    compositeMat.uniforms.uAerialPerspective.value = config.aerialPerspective ? 1.0 : 0.0;
    compositeMat.uniforms.uNightFactor.value = config.nightFactor;
    compositeMat.uniforms.uTwilightFactor.value = config.twilightFactor;
    compositeMat.uniforms.uRainFactor.value = config.rainFactor;
    drawPass(compositeMat, gradeRT);

    // 6. FXAA -> screen
    fxaaMat.uniforms.tInput.value = gradeRT.texture;
    drawPass(fxaaMat, prevTarget);

    // 7. Depth-cleared FPV Viewmodel Overlay (AgX-matched via renderer.toneMapping)
    drawOverlay(overlay, prevTarget, prevShadowEnabled);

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
    bloomDownMat.dispose();
    bloomUpMat.dispose();
    godRaysMat.dispose();
    godRaysBlurMat.dispose();
    compositeMat.dispose();
    fxaaMat.dispose();
  }

  return {
    render,
    compile,
    compileObject,
    inSceneTarget,
    resize,
    setConfig,
    dispose
  };
}
