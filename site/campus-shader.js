// World-space PBR finish: weathering, micro-relief, 4-step height parallax,
// 3D irradiance volume GI, and planar rain puddle reflections.
const profiles = {
  plaster:  { scale: 24, relief: 0.0050, wet: 0.56, puddle: 0 },
  concrete: { scale: 23, relief: 0.0058, wet: 0.78, puddle: 0.75 },
  paving:   { scale: 30, relief: 0.0044, wet: 1.00, puddle: 1.00 },
  asphalt:  { scale: 34, relief: 0.0038, wet: 0.96, puddle: 0.90 },
  roof:     { scale: 17, relief: 0.0048, wet: 0.67, puddle: 0 },
  wood:     { scale: 19, relief: 0.0026, wet: 0,    puddle: 0 },
  stone:    { scale: 36, relief: 0.0034, wet: 0.52, puddle: 0.35 },
  glazed:   { scale: 32, relief: 0.0011, wet: 0,    puddle: 0 },
  green:    { scale: 11, relief: 0.0062, wet: 0.31, puddle: 0 }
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
float campusRipple(vec2 pos, float t){
  vec2 cell = floor(pos), q = fract(pos) - 0.5;
  float seed = campusHash(cell);
  float age = fract(t * 1.35 + seed);
  float r = length(q);
  float ring = sin((r - age * 0.44) * 46.0) * exp(-abs(r - age * 0.44) * 18.0)
    * (1.0 - age) * (1.0 - smoothstep(0.28, 0.48, r));
  return ring;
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
  if (!ud.__chainedCompileKeys) ud.__chainedCompileKeys = new Set();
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

  return {
    apply(material, kind) {
      const profile = profiles[kind];
      if (!profile || !material) return;

      chainOnBeforeCompile(material, 'campus-surface-v4-' + kind, shader => {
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
float campusPuddle = 0.0;
vec2 campusRippleSlope = vec2(0.0);
if (campusStrength > 0.001) {
  vec3 n = abs(normalize(cross(dFdx(vCampusWorld), dFdy(vCampusWorld))));
  vec2 p = n.y > 0.65 ? vCampusWorld.xz : (n.z > n.x ? vCampusWorld.xy : vCampusWorld.zy);
  float distanceToEye = distance(cameraPosition, vCampusWorld);
  float nearDetail = 1.0 - smoothstep(13.0, 70.0, distanceToEye);
  float mineral = campusNoise(p * ${kind === 'wood' ? 'vec2(1.2, 8.5)' : '1.7'});
  float variation = campusNoise(p * 0.31 + vec2(8.23, 2.06));
  float grain = campusLite ? mineral : campusNoise(p * ${kind === 'wood' ? 'vec2(4.1, 58.0)' : profile.scale.toFixed(1)});
  float mediumGrain = campusLite ? variation : campusNoise(p * 7.4);
  float wetMask = smoothstep(0.41, 0.70, variation * 0.74 + mineral * 0.26);
  float wet = campusRain * ${profile.wet.toFixed(2)} * mix(0.20, 1.0, wetMask);
  ${profile.puddle > 0 ? `if (campusRain > 0.01 && n.y > 0.72 && vCampusWorld.y < 0.25) {
    float pField = campusNoise(vCampusWorld.xz * 0.14 + vec2(3.1, 7.4)) * 0.65 + campusNoise(vCampusWorld.xz * 0.42) * 0.35;
    campusPuddle = smoothstep(0.56, 0.74, pField) * campusRain * ${profile.puddle.toFixed(2)};
  }` : ''}
  float grime = 0.0;
  ${kind === 'plaster' ? `float floorLine = mod(max(0.0, vCampusWorld.y), 3.6);
  float drips = campusLite ? mineral * 0.29 : smoothstep(0.55, 0.82, campusNoise(p * vec2(13.0, 1.45))) *
    smoothstep(0.35, 0.72, campusNoise(p * vec2(2.4, 0.95)));
  grime = (1.0 - smoothstep(0.02, 0.74, floorLine)) * (0.10 + 0.28 * wetMask) + drips * 0.15;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.90, 0.70), grime * campusStrength);` : ''}
  ${kind === 'roof' ? 'grime = wetMask * 0.20 + mineral * 0.09;' : ''}
  ${kind === 'paving' || kind === 'concrete' ? 'grime = 0.065 * wetMask * (1.0 + mediumGrain);' : ''}
  ${kind === 'wood' ? 'mineral = 0.55 * mineral + 0.45 * grain;' : ''}
  ${kind === 'green' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.85, 0.72), campusStrength * 0.14);' : ''}
  float tint = 1.0 + (variation - 0.5) * 0.28 + (mineral - 0.5) * 0.18 + (grain - 0.5) * 0.18 * nearDetail - grime * 0.33;
  diffuseColor.rgb *= mix(1.0, tint * (1.0 - wet * 0.32 - campusPuddle * 0.14), campusStrength);
  roughnessFactor = clamp(roughnessFactor + (mediumGrain - 0.5) * 0.16 * campusStrength, 0.08, 1.0);
  roughnessFactor = mix(roughnessFactor, 0.18 + grain * 0.12, wet * campusStrength);
  roughnessFactor = mix(roughnessFactor, 0.045, campusPuddle * campusStrength);
  float puddleRipple = 0.0;
  if (!campusLite && campusPuddle > 0.05 && nearDetail > 0.05) {
    float r0 = campusRipple(vCampusWorld.xz * 2.1, campusTime);
    float rx = campusRipple((vCampusWorld.xz + vec2(0.02, 0.0)) * 2.1, campusTime);
    float rz = campusRipple((vCampusWorld.xz + vec2(0.0, 0.02)) * 2.1, campusTime);
    campusRippleSlope = vec2(rx - r0, rz - r0) * (10.0 * campusPuddle * nearDetail);
    puddleRipple = r0 * 0.0024 * campusPuddle * nearDetail;
  }
  campusHeight += (grain * 0.57 + mediumGrain * 0.25 + mineral * 0.18) * ${profile.relief.toFixed(5)} * nearDetail * campusStrength * (1.0 - wet * 0.68) * (1.0 - campusPuddle * 0.92) + puddleRipple;
  campusShade = 1.0 - clamp((grime * 0.40 + (1.0 - mineral) * 0.10) * campusStrength, 0.0, 0.28);
}`;

        const puddleReflectChunk = profile.puddle > 0 ? /* glsl */`
if (uHasPuddleMirror > 0.5 && campusStrength > 0.001) {
  vec4 puddleClip = uPuddleMirrorVP * vec4(vCampusWorld, 1.0);
  vec2 puddleUv = puddleClip.xy / max(abs(puddleClip.w), 1e-4) * 0.5 + 0.5;
  puddleUv += campusRippleSlope * 0.028;
  float pEdge = min(min(puddleUv.x, puddleUv.y), min(1.0 - puddleUv.x, 1.0 - puddleUv.y));
  vec4 pMirror = texture2D(uPuddleMirrorMap, clamp(puddleUv, vec2(0.002), vec2(0.998)));
  float pValid = smoothstep(0.004, 0.06, pEdge) * step(0.001, puddleClip.w);
  float pNoV = clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
  float pFresnel = mix(0.26, 0.96, 0.04 + 0.96 * pow(1.0 - pNoV, 4.0));
  float pMask = smoothstep(0.01, 0.28, campusPuddle) * pValid * pFresnel * campusStrength;
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, pMirror.rgb, clamp(pMask * 0.85, 0.0, 0.92));
}` : '';

        const aoAndGiChunk = /* glsl */`
#include <aomap_fragment>
reflectedLight.indirectDiffuse *= campusShade;
if (uCampusHasGI > 0.5 && campusStrength > 0.001) {
  vec3 cGiUvw = clamp((vCampusWorld - uCampusGiMin) * uCampusGiInvSize, vec3(0.002), vec3(0.998));
  vec4 cGiDay = texture(uCampusGiDay, cGiUvw);
  vec4 cGiNight = texture(uCampusGiNight, cGiUvw);
  vec3 cDayIrr = cGiDay.rgb * 2.0;
  vec3 cNightIrr = cGiNight.rgb * 2.0;
  vec3 cGiCol = mix(cDayIrr, cNightIrr, clamp(campusNight, 0.0, 1.0));
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), cGiCol, campusStrength * 0.85);
  float cNightGlow = cGiNight.a * clamp(campusNight, 0.0, 1.0) * campusStrength;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * cNightIrr * cNightGlow * 0.22;
}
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
      rain.value += ((weather === 'rain' ? 1 : 0) - rain.value) * Math.min(1, dt * (weather === 'rain' ? 1.15 : 0.31));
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

    getRainUniform() {
      return rain;
    },

    getNightUniform() {
      return night;
    }
  };
}
