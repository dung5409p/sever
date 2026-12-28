// World-space PBR finish: weathering, micro-relief, 4-step height parallax,
// 3D irradiance volume GI, and planar rain puddle reflections.
//   scale : số hạt trên 1 mét · relief : độ nổi (m) · tone : độ loang màu của mảng 3 m, mảng 60 cm và hạt mịn
const profiles = {
  plaster:  { scale: 44, relief: 0.0030, wet: 0.56, puddle: 0,    tone: [0.15, 0.09, 0.17] },
  concrete: { scale: 40, relief: 0.0036, wet: 0.78, puddle: 0.75, tone: [0.26, 0.15, 0.18] },
  paving:   { scale: 38, relief: 0.0036, wet: 1.00, puddle: 1.00, tone: [0.28, 0.18, 0.18] },
  asphalt:  { scale: 46, relief: 0.0030, wet: 0.96, puddle: 0.90, tone: [0.28, 0.18, 0.18] },
  roof:     { scale: 24, relief: 0.0038, wet: 0.67, puddle: 0,    tone: [0.28, 0.18, 0.16] },
  wood:     { scale: 19, relief: 0.0026, wet: 0,    puddle: 0,    tone: [0.28, 0.18, 0.18] },
  stone:    { scale: 48, relief: 0.0026, wet: 0.52, puddle: 0.35, tone: [0.26, 0.15, 0.18] },
  glazed:   { scale: 36, relief: 0.0005, wet: 0.50, puddle: 0,    tone: [0.16, 0.05, 0.035] },
  green:    { scale: 15, relief: 0.0052, wet: 0.31, puddle: 0,    tone: [0.28, 0.18, 0.18] }
};

const commonGLSL = /* glsl */`
varying vec3 vCampusWorld;
uniform float campusRain, campusStrength, campusTime, campusNight, campusUltra;
uniform bool campusLite;
uniform highp sampler3D uCampusGiDay;
uniform highp sampler3D uCampusGiNight;
uniform vec3 uCampusGiMin;
uniform vec3 uCampusGiInvSize;
uniform float uCampusHasGI;
uniform sampler2D uPuddleMirrorMap;
uniform mat4 uPuddleMirrorVP;
uniform float uHasPuddleMirror;
uniform sampler2D uRainCover;
uniform vec4 uRainCoverRect;
uniform float uRainHasCover;

float campusHash(vec2 p){
  p = fract(p * vec2(0.1031, 0.1379));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}
float campusNoise(vec2 p){
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(campusHash(cell), campusHash(cell + vec2(1.0, 0.0)), f.x),
    mix(campusHash(cell + vec2(0.0, 1.0)), campusHash(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
// Hai lớp xoay lệch nhau: hạt tự nhiên, nhìn sát không lộ ô vuông của lưới nhiễu
float campusSpeck(vec2 p){
  return campusNoise(mat2(0.80, 0.60, -0.60, 0.80) * p) * 0.56 + campusNoise(mat2(0.47, -0.88, 0.88, 0.47) * p * 2.13 + 5.3) * 0.44;
}
float campusRipple(vec2 pos, float t){
  vec2 cell = floor(pos), q = fract(pos) - 0.5;
  float seed = campusHash(cell);
  float age = fract(t * 1.35 + seed);
  float r = length(q);
  float ring = sin((r - age * 0.44) * 46.0) * exp(-abs(r - age * 0.44) * 18.0)
    * (1.0 - age) * (1.0 - smoothstep(0.28, 0.48, r));
  return ring;
}
// 1 = hứng mưa trực tiếp, 0 = nằm dưới mái. Mép ướt loang lổ theo nhiễu, không cắt thẳng.
float campusExposure(vec3 w){
  if (uRainHasCover < 0.5) return step(w.y, 0.25);
  vec2 c = vec2(w.x - uRainCoverRect.x, uRainCoverRect.y - w.z) * uRainCoverRect.zw;
  if (campusLite) return step(texture2D(uRainCover, c).r, w.y + 0.40);
  vec2 k = uRainCoverRect.zw;
  c += (vec2(campusNoise(w.xz * 2.7), campusNoise(w.zx * 2.7 + 9.0)) - 0.5) * 0.9 * k;
  vec4 top = vec4(texture2D(uRainCover, c + vec2(0.34, 0.12) * k).r, texture2D(uRainCover, c + vec2(-0.12, 0.34) * k).r,
    texture2D(uRainCover, c + vec2(-0.34, -0.12) * k).r, texture2D(uRainCover, c + vec2(0.12, -0.34) * k).r);
  return dot(smoothstep(vec4(w.y + 0.62), vec4(w.y + 0.34), top), vec4(0.25));
}
vec3 campusRelief(vec3 normal, vec3 eye, float height){
  vec3 dx = dFdx(eye), dy = dFdy(eye);
  vec3 a = cross(dy, normal), b = cross(normal, dx);
  float det = dot(dx, a);
  vec3 gradient = sign(det) * (dFdx(height) * a + dFdy(height) * b);
  return normalize(max(abs(det), 1e-8) * normal - gradient);
}
`;

// Chain multiple onBeforeCompile + customProgramCacheKey hooks without overwriting each other.
export function chainOnBeforeCompile(material, keySuffix, compileFn) {
  if (!material || typeof compileFn !== 'function') return material;
  const ud = material.userData || (material.userData = {});
  // Vật liệu clone() chỉ mang theo bản JSON của userData, không mang onBeforeCompile: coi như chưa nối gì
  if (!(ud.__chainedCompileKeys instanceof Set)) ud.__chainedCompileKeys = new Set();
  if (keySuffix && ud.__chainedCompileKeys.has(keySuffix)) return material;
  if (keySuffix) ud.__chainedCompileKeys.add(keySuffix);

  const proto = Object.getPrototypeOf(material);
  const protoCompile = proto && proto.onBeforeCompile;
  const protoKeyFn = proto && proto.customProgramCacheKey;

  const hasOwnCompile = typeof material.onBeforeCompile === 'function' && material.onBeforeCompile !== protoCompile;
  const hasOwnKeyFn = typeof material.customProgramCacheKey === 'function' && material.customProgramCacheKey !== protoKeyFn;

  const prevCompile = hasOwnCompile ? material.onBeforeCompile : null;
  const prevKeyFn = hasOwnKeyFn ? material.customProgramCacheKey : null;
  const fallbackPrevKey = (!prevKeyFn && prevCompile) ? prevCompile.toString() : '';

  material.customProgramCacheKey = function () {
    const base = prevKeyFn ? prevKeyFn.call(this) : fallbackPrevKey;
    if (!keySuffix) return base;
    return base ? `${base}|${keySuffix}` : String(keySuffix);
  };

  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) {
      prevCompile.call(this, shader, renderer);
    }
    compileFn.call(this, shader, renderer);
  };

  material.needsUpdate = true;
  return material;
}

export function createCampusShader() {
  const rain = { value: 0 };
  const strength = { value: 0 };
  const lite = { value: false };
  const time = { value: 0 };
  const night = { value: 0 };
  const ultra = { value: 0 };

  const giDayTex = { value: null };
  const giNightTex = { value: null };
  const giMin = { value: { x: -68, y: 0, z: -68 } };
  const giInvSize = { value: { x: 1 / 136, y: 1 / 18, z: 1 / 122 } };
  const hasGI = { value: 0 };

  const puddleMirrorMap = { value: null };
  const puddleMirrorVP = {
    value: {
      elements: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    }
  };
  const hasPuddleMirror = { value: 0 };
  let cover = { map: { value: null }, rect: { value: { x: 0, y: 0, z: 1, w: 1 } }, has: { value: 0 } };

  return {
    apply(material, kind) {
      const profile = profiles[kind];
      if (!profile || !material) return;

      chainOnBeforeCompile(material, 'campus-surface-v8-' + kind, shader => {
        shader.uniforms.campusRain = rain;
        shader.uniforms.campusStrength = strength;
        shader.uniforms.campusLite = lite;
        shader.uniforms.campusTime = time;
        shader.uniforms.campusNight = night;
        shader.uniforms.campusUltra = ultra;
        shader.uniforms.uCampusGiDay = giDayTex;
        shader.uniforms.uCampusGiNight = giNightTex;
        shader.uniforms.uCampusGiMin = giMin;
        shader.uniforms.uCampusGiInvSize = giInvSize;
        shader.uniforms.uCampusHasGI = hasGI;
        shader.uniforms.uPuddleMirrorMap = puddleMirrorMap;
        shader.uniforms.uPuddleMirrorVP = puddleMirrorVP;
        shader.uniforms.uHasPuddleMirror = hasPuddleMirror;
        shader.uniforms.uRainCover = cover.map;
        shader.uniforms.uRainCoverRect = cover.rect;
        shader.uniforms.uRainHasCover = cover.has;

        if (!shader.vertexShader.includes('varying vec3 vCampusWorld;')) {
          shader.vertexShader = 'varying vec3 vCampusWorld;\n' + shader.vertexShader.replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
vec4 campusLocal = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
campusLocal = instanceMatrix * campusLocal;
#endif
vCampusWorld = (modelMatrix * campusLocal).xyz;`
          );
        }

        const hasParallax = kind === 'paving' || kind === 'concrete';
        const parallaxScale = kind === 'paving' ? '0.022' : '0.015';
        const parallaxChunk = hasParallax ? /* glsl */`
float campusParallaxHeight = 0.0;
#ifdef USE_MAP
  vec2 campusMapDx = dFdx(vMapUv);
  vec2 campusMapDy = dFdy(vMapUv);
  vec3 campusViewDx = dFdx(-vViewPosition);
  vec3 campusViewDy = dFdy(-vViewPosition);
  vec2 campusParallaxUv = vMapUv;
  if (!campusLite && campusStrength > 0.001) {
    float pDist = distance(cameraPosition, vCampusWorld);
    float pFade = (1.0 - smoothstep(10.0, 16.0, pDist)) * campusStrength;
    float detUV = campusMapDx.x * campusMapDy.y - campusMapDy.x * campusMapDx.y;
    if (pFade > 0.001 && abs(detUV) > 1e-8) {
      vec3 pVdir = normalize(vViewPosition);
      vec3 pT = (campusViewDx * campusMapDy.y - campusViewDy * campusMapDx.y) / detUV;
      vec3 pB = (campusViewDy * campusMapDx.x - campusViewDx * campusMapDy.x) / detUV;
      float tLen = length(pT);
      float bLen = length(pB);
      if (tLen > 1e-6 && bLen > 1e-6) {
        vec2 viewUV = vec2(dot(pVdir, pT / tLen), dot(pVdir, pB / bLen));
        float pAmp = ${parallaxScale} * pFade * mix(0.82, 1.0, campusUltra);
        vec2 stepUv = -viewUV * (pAmp * 0.25);
        vec2 rayUv = vMapUv;
        float layerDepth = 0.0;
        float prevH = 0.5;
        float curH = 0.5;
        for (int i = 0; i < 4; i++) {
          vec3 cSamp = textureGrad(map, rayUv, campusMapDx, campusMapDy).rgb;
          float luma = dot(cSamp, vec3(0.299, 0.587, 0.114));
          curH = clamp(1.0 - luma * 1.25, 0.0, 1.0);
          if (curH > layerDepth) {
            prevH = curH;
            rayUv += stepUv;
            layerDepth += 0.25;
          }
        }
        float afterH = curH - layerDepth;
        float beforeH = prevH - (layerDepth - 0.25);
        float wP = clamp(afterH / (afterH - beforeH + 1e-5), 0.0, 1.0);
        campusParallaxUv = mix(rayUv, rayUv - stepUv, wP);
        campusParallaxHeight = (1.0 - curH) * ${profile.relief.toFixed(5)} * pFade * 1.65;
      }
    }
  }
  vec4 sampledDiffuseColor = textureGrad(map, campusParallaxUv, campusMapDx, campusMapDy);
  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = sRGBTransferEOTF(sampledDiffuseColor);
  #endif
  diffuseColor *= sampledDiffuseColor;
#endif` : `#include <map_fragment>`;

        const detail = /* glsl */`
#include <roughnessmap_fragment>
float campusHeight = ${hasParallax ? 'campusParallaxHeight' : '0.0'};
float campusShade = 1.0;
float campusPuddle = 0.0, campusWet = 0.0;
vec2 campusRippleSlope = vec2(0.0);
if (campusStrength > 0.001) {
  vec3 facing = normalize(cross(dFdx(vCampusWorld), dFdy(vCampusWorld))), n = abs(facing);
  // Ngưỡng lệch khỏi 45 độ: mặt vát đúng 45 độ mà so ngang nhau thì mỗi điểm ảnh chọn một hướng, thành lấm tấm
  vec2 p = n.y > 0.65 ? vCampusWorld.xz : (n.z * 1.09 > n.x ? vCampusWorld.xy : vCampusWorld.zy);
  ${kind === 'wood' ? `#if defined(USE_MAP) || defined(USE_NORMALMAP)
  {
    // Thớ mịn phải chạy cùng chiều với thớ trong ảnh (trục U), bàn xoay hướng nào cũng vậy
    #ifdef USE_MAP
      vec2 alongX = dFdx(vMapUv), alongY = dFdy(vMapUv);
    #else
      vec2 alongX = dFdx(vNormalMapUv), alongY = dFdy(vNormalMapUv);
    #endif
    vec2 px = dFdx(p), py = dFdy(p);
    if (abs(alongX.x * py.y - alongY.x * px.y) < abs(alongY.x * px.x - alongX.x * py.x)) p = p.yx;
  }
  #endif` : ''}
  vec2 turned = ${kind === 'wood' ? 'p' : 'mat2(0.80, 0.60, -0.60, 0.80) * p'};
  float distanceToEye = distance(cameraPosition, vCampusWorld);
  float nearDetail = 1.0 - smoothstep(13.0, 70.0, distanceToEye);
  float mineral = campusNoise(turned * ${kind === 'wood' ? 'vec2(1.2, 8.5)' : '1.7'});
  float variation = campusNoise(turned * 0.31 + vec2(8.23, 2.06));
  ${kind === 'wood' ? 'float grain = campusLite ? mineral : campusNoise(p * vec2(4.1, 58.0));' : `// Hạt nhỏ hơn điểm ảnh thì tan dần, không nhấp nháy khi đi lại
  float grain = campusLite ? mineral : mix(campusSpeck(p * ${profile.scale.toFixed(1)}), 0.5, smoothstep(0.30, 1.10, length(fwidth(p)) * ${profile.scale.toFixed(1)}));`}
  float mediumGrain = campusLite ? variation : campusNoise(turned * 7.4);
  float wetMask = smoothstep(0.41, 0.70, variation * 0.74 + mineral * 0.26);
  float wet = 0.0;
  ${profile.wet > 0 ? `if (campusRain > 0.01) {
    // Tường đứng hứng mưa theo khoảng trống trước mặt nó, không theo mái ngay trên đầu
    float soak = campusRain * campusExposure(vCampusWorld + vec3(facing.x, 0.0, facing.z) * (0.38 * (1.0 - n.y)));
    wet = soak * ${profile.wet.toFixed(2)} * mix(0.74, 1.0, wetMask) * mix(0.40 + 0.45 * wetMask, 1.0, smoothstep(0.3, 0.7, n.y));
    campusWet = wet;
    ${profile.puddle > 0 ? `if (n.y > 0.72 && vCampusWorld.y < 0.25) {
      // Nước đọng chỗ trũng, len theo mạch gạch trước rồi mới tràn lên mặt viên
      float joint = smoothstep(0.17, 0.06, dot(diffuseColor.rgb, vec3(0.333)));
      float pField = campusNoise(vCampusWorld.xz * 0.14 + vec2(3.1, 7.4)) * 0.52 + campusNoise(vCampusWorld.xz * 0.42) * 0.31 + campusNoise(vCampusWorld.xz * 1.37 + 5.7) * 0.17;
      pField += joint * 0.045 + (mediumGrain - 0.5) * 0.035 - (1.0 - campusRain) * 0.17 - ${((1 - profile.puddle) * 0.05).toFixed(3)};
      float shore = 0.024 + min(0.05, length(fwidth(vCampusWorld.xz)) * 0.5);
      campusPuddle = smoothstep(0.597 - shore, 0.597 + shore, pField) * smoothstep(0.35, 0.9, soak / max(campusRain, 0.01));
    }` : ''}
  }` : ''}
  float grime = 0.0;
  ${kind === 'plaster' ? `float floorLine = mod(max(0.0, vCampusWorld.y), 3.6);
  float drips = campusLite ? mineral * 0.29 : smoothstep(0.55, 0.82, campusNoise(p * vec2(13.0, 1.45))) *
    smoothstep(0.35, 0.72, campusNoise(p * vec2(2.4, 0.95)));
  grime = (1.0 - smoothstep(0.02, 0.74, floorLine)) * (0.10 + 0.28 * wetMask) + drips * 0.055;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.92, 0.88, 0.80), grime * campusStrength);` : ''}
  ${kind === 'roof' ? 'grime = wetMask * 0.20 + mineral * 0.09;' : ''}
  ${kind === 'paving' || kind === 'concrete' ? 'grime = 0.065 * wetMask * (1.0 + mediumGrain);' : ''}
  ${kind === 'wood' ? 'mineral = 0.55 * mineral + 0.45 * grain;' : ''}
  ${kind === 'green' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.85, 0.72), campusStrength * 0.14);' : ''}
  float tint = 1.0 + (variation - 0.5) * ${profile.tone[0].toFixed(3)} + (mineral - 0.5) * ${profile.tone[1].toFixed(3)} + (grain - 0.5) * ${profile.tone[2].toFixed(3)} * nearDetail - grime * 0.33;
  diffuseColor.rgb *= mix(1.0, tint * (1.0 - wet * 0.44 - campusPuddle * 0.16), campusStrength);
  // Vật liệu ngấm nước thì đậm màu hơn chứ không chỉ tối đi
  float dry = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = max(mix(vec3(dry), diffuseColor.rgb, 1.0 + 0.05 * wet * campusStrength), vec3(0.0));
  roughnessFactor = clamp(roughnessFactor + (mediumGrain - 0.5) * 0.16 * campusStrength, 0.08, 1.0);
  roughnessFactor = mix(roughnessFactor, 0.18 + grain * 0.12, wet * campusStrength);
  roughnessFactor = mix(roughnessFactor, 0.045, campusPuddle * campusStrength);
  float puddleRipple = 0.0;
  // Vòng sóng nhỏ hơn hai điểm ảnh thì bỏ, để xa không bị lấm tấm
  float rippleFade = campusLite ? 0.0 : (1.0 - smoothstep(0.010, 0.034, length(fwidth(vCampusWorld.xz)))) * campusPuddle * min(1.0, campusRain * 1.4);
  if (rippleFade > 0.02) {
    vec2 rp = vCampusWorld.xz * 2.1, rq = vCampusWorld.zx * 3.3 + 4.7;
    float r0 = campusRipple(rp, campusTime) + campusRipple(rq, campusTime * 1.18) * 0.7;
    float rx = campusRipple(rp + vec2(0.042, 0.0), campusTime) + campusRipple(rq + vec2(0.0, 0.066), campusTime * 1.18) * 0.7;
    float rz = campusRipple(rp + vec2(0.0, 0.042), campusTime) + campusRipple(rq + vec2(0.066, 0.0), campusTime * 1.18) * 0.7;
    campusRippleSlope = vec2(rx - r0, rz - r0) * (10.0 * rippleFade);
    puddleRipple = r0 * 0.0024 * rippleFade;
  }
  campusHeight += (grain * 0.57 + mediumGrain * 0.25 + mineral * 0.18) * ${profile.relief.toFixed(5)} * nearDetail * campusStrength * (1.0 - wet * 0.68) * (1.0 - campusPuddle * 0.92) + puddleRipple;
  campusShade = 1.0 - clamp((grime * 0.40 + (1.0 - mineral) * 0.10) * campusStrength, 0.0, 0.28);
}`;

        // Nước đọng soi rõ; màng nước trên gạch nhám soi nhoè và kéo dọc
        const puddleReflectChunk = profile.puddle > 0 ? /* glsl */`
if (uHasPuddleMirror > 0.5 && campusWet > 0.01 && vCampusWorld.y < 0.25) {
  vec4 puddleClip = uPuddleMirrorVP * vec4(vCampusWorld, 1.0);
  vec2 puddleUv = puddleClip.xy / max(abs(puddleClip.w), 1e-4) * 0.5 + 0.5 + campusRippleSlope * 0.0042;
  float pEdge = min(min(puddleUv.x, puddleUv.y), min(1.0 - puddleUv.x, 1.0 - puddleUv.y));
  float pool = smoothstep(0.02, 0.60, campusPuddle), pLod = mix(3.3, 0.0, pool), pReach = mix(0.034, 0.0, pool);
  vec2 pUv = clamp(puddleUv, vec2(0.003), vec2(0.997));
  vec3 pMirror = textureLod(uPuddleMirrorMap, pUv, pLod).rgb;
  if (pool < 0.98) pMirror = pMirror * 0.40 + 0.30 * (textureLod(uPuddleMirrorMap, clamp(pUv + vec2(0.0, pReach), vec2(0.003), vec2(0.997)), pLod + 0.7).rgb + textureLod(uPuddleMirrorMap, clamp(pUv - vec2(0.0, pReach), vec2(0.003), vec2(0.997)), pLod + 0.7).rgb);
  vec3 pUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float pNoV = clamp(dot(normalize(mix(geometryNormal, pUp, 0.55 + 0.35 * pool)), normalize(geometryViewDir)), 0.0, 1.0);
  float pF = 0.035 + 0.965 * pow(1.0 - pNoV, 5.0);
  pF = mix(0.05 + pF * 0.62, max(pF, 0.20), pool);
  float pMask = smoothstep(0.0, 0.05, pEdge) * step(0.001, puddleClip.w) * campusStrength * min(1.0, campusWet * 1.15);
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, pMirror * pF, pMask);
  reflectedLight.indirectDiffuse *= 1.0 - pF * pMask;
  reflectedLight.directDiffuse *= 1.0 - pF * pMask;
}` : '';

        const aoAndGiChunk = /* glsl */`
#include <aomap_fragment>
reflectedLight.indirectDiffuse *= campusShade;
if (uCampusHasGI > 0.5 && campusStrength > 0.001) {
  vec3 cGiRaw = (vCampusWorld - uCampusGiMin) * uCampusGiInvSize;
  vec3 cGiUvw = clamp(cGiRaw, vec3(0.002), vec3(0.998));
  // Ngoài khối ánh hắt: chuyển dần về trời thoáng, đèn sân bóng không loang theo rìa ra tận cánh đồng
  float cGiOpen = smoothstep(0.0, 9.0, length(max(abs(cGiRaw.xz - 0.5) - 0.5, 0.0) / uCampusGiInvSize.xz));
  vec4 cGiDay = texture(uCampusGiDay, cGiUvw);
  vec4 cGiNight = texture(uCampusGiNight, cGiUvw);
  vec3 cDayIrr = mix(cGiDay.rgb * 2.0, vec3(0.97, 1.03, 1.0), cGiOpen);
  vec3 cNightIrr = mix(cGiNight.rgb * 2.0, vec3(0.38, 0.50, 0.80), cGiOpen);
  vec3 cGiCol = mix(cDayIrr, cNightIrr, clamp(campusNight, 0.0, 1.0));
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), cGiCol, campusStrength * 0.85);
  float cNightGlow = cGiNight.a * (1.0 - cGiOpen) * clamp(campusNight, 0.0, 1.0) * campusStrength;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * cNightIrr * cNightGlow * 0.10;
}
${kind === 'roof' ? `if (campusNight > 0.01) {
  // Trong tối mắt gần như mù màu đỏ: ngói dưới trăng ngả xám xanh chứ không đen kịt
  float cRed = clamp((diffuseColor.r - diffuseColor.b) * 4.0, 0.0, 1.0), cGrey = dot(diffuseColor.rgb, vec3(0.45, 0.35, 0.20));
  float cUp = clamp(inverseTransformDirection(normal, viewMatrix).y, 0.0, 1.0);
  float cMoon = reflectedLight.directDiffuse.b / max(diffuseColor.b, 0.012);
  reflectedLight.indirectDiffuse += vec3(0.46, 0.66, 1.0) * (cGrey * cRed * campusNight * cUp * (0.055 + 1.2 * cMoon));
}` : ''}
${puddleReflectChunk}`;

        let frag = shader.fragmentShader;
        if (!frag.includes('varying vec3 vCampusWorld;')) {
          frag = commonGLSL + '\n' + frag;
        }
        if (hasParallax) {
          frag = frag.replace('#include <map_fragment>', parallaxChunk);
        }
        frag = frag
          .replace('#include <roughnessmap_fragment>', detail)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (campusStrength > 0.001 && !campusLite) normal = campusRelief(normal, -vViewPosition, campusHeight);`)
          .replace('#include <aomap_fragment>', aoAndGiChunk);
        shader.fragmentShader = frag;
      });
    },

    update(enabled, quality, weather, dt, mobileLite = false, t = 0, nightFactor = 0) {
      lite.value = Boolean(mobileLite);
      time.value = t;
      night.value = Math.max(0, Math.min(1, Number(nightFactor) || 0));
      ultra.value = quality === 'ultra' ? 1 : 0;
      strength.value = enabled ? ((quality === 'ultra' || quality === 'high') ? 1.0 : 0.72) : 0;
      rain.value += ((weather === 'rain' ? 1 : 0) - rain.value) * Math.min(1, dt * (weather === 'rain' ? 0.62 : 0.20));
    },

    setGIVolume(gi) {
      if (gi && gi.dayTex && gi.nightTex) {
        giDayTex.value = gi.dayTex;
        giNightTex.value = gi.nightTex;
        if (gi.min) giMin.value = gi.min;
        if (gi.invSize) giInvSize.value = gi.invSize;
        hasGI.value = 1;
      } else {
        giDayTex.value = null;
        giNightTex.value = null;
        hasGI.value = 0;
      }
    },

    setPuddleMirror(mirror) {
      if (mirror && mirror.active && mirror.map && mirror.viewProjection) {
        puddleMirrorMap.value = mirror.map;
        if (puddleMirrorVP.value && puddleMirrorVP.value.elements && mirror.viewProjection.elements) {
          puddleMirrorVP.value.elements.set(mirror.viewProjection.elements);
        } else {
          puddleMirrorVP.value = mirror.viewProjection;
        }
        hasPuddleMirror.value = 1;
      } else {
        // Setting null causes Three.js r170 to bind its internal 1x1 empty texture,
        // preventing WebGL2 FBO feedback loops during mirror capture.
        puddleMirrorMap.value = null;
        hasPuddleMirror.value = 0;
      }
    },

    // Gọi trước khi dịch shader: vật liệu giữ thẳng tham chiếu tới ba uniform này
    setRainCover(next) {
      cover = next;
    },

    getRainUniform() {
      return rain;
    },

    getNightUniform() {
      return night;
    }
  };
}
