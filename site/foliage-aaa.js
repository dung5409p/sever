// =============================================================================
// AAA Foliage Shading (Spherical Transferred Normals + Backlit SSS),
// 1-Draw-Call Instanced 3D Grass, and 1-Draw-Call Campus Ground Decals
// Zero-bundler ES Module for Three.js r170 WebGL2
// =============================================================================

/**
 * Safely chain an onBeforeCompile hook onto any Three.js material without
 * clobbering existing hooks (e.g. leafCardMat's wind sway or campus-shader).
 */
function chainOnBeforeCompile(material, keySuffix, compileFn) {
  if (!material) return material;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => {
    const base = typeof prevKey === 'function' ? prevKey.call(material) : '';
    if (!base) return keySuffix;
    return base.includes(keySuffix) ? base : `${base}|${keySuffix}`;
  };
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') {
      prevCompile.call(material, shader, renderer);
    }
    compileFn(shader, renderer);
  };
  material.needsUpdate = true;
  return material;
}

function toUniformRef(T, val, fallbackFactory) {
  if (val && typeof val === 'object' && 'value' in val) return val;
  return { value: val !== undefined && val !== null ? val : fallbackFactory(T) };
}

function createRng(seed = 202511) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Upgrade foliage materials (both alpha-tested leaf cards and organic canopy blobs)
 * with Spherical Transferred Normals and Backlit Subsurface Scattering (SSS),
 * while safely preserving any existing vertex wind sway on leafCardMat.
 */
export function upgradeFoliageMaterial(
  T,
  material,
  { windTime, sunDir, sunColor, nightFactor, isLeafCard = true } = {}
) {
  if (!material) return material;

  const uWind = toUniformRef(T, windTime, () => 0);
  const uSunDir = toUniformRef(T, sunDir, () => new T.Vector3(0.45, 0.72, 0.52).normalize());
  const uSunColor = toUniformRef(T, sunColor, () => new T.Color(0xfff1d0));
  const uNight = toUniformRef(T, nightFactor, () => 0);

  material.userData = material.userData || {};
  material.userData.foliageAAAUniforms = {
    windTime: uWind,
    sunDir: uSunDir,
    sunColor: uSunColor,
    nightFactor: uNight
  };

  const key = isLeafCard ? 'foliage-aaa-card-v1' : 'foliage-aaa-blob-v1';

  return chainOnBeforeCompile(material, key, shader => {
    shader.uniforms.uFoliageWindTime = uWind;
    shader.uniforms.uFoliageSunDir = uSunDir;
    shader.uniforms.uFoliageSunColor = uSunColor;
    shader.uniforms.uFoliageNight = uNight;

    const hasExistingWind = shader.vertexShader.includes('uWindTime');

    let vs = `
uniform float uFoliageWindTime;
varying vec3 vFoliageWorldPos;
varying vec3 vFoliageSphereWorldN;
` + shader.vertexShader;

    if (!hasExistingWind) {
      vs = vs.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 foliageBaseLocal = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
foliageBaseLocal = instanceMatrix * foliageBaseLocal;
#endif
vec3 foliageBaseWorld = (modelMatrix * foliageBaseLocal).xyz;
float foliageSway = sin(uFoliageWindTime * 1.65 + foliageBaseWorld.x * 0.42 + foliageBaseWorld.z * 0.36) * ${isLeafCard ? '0.075' : '0.028'}
                  + cos(uFoliageWindTime * 2.85 + foliageBaseWorld.y * 0.85) * ${isLeafCard ? '0.025' : '0.012'};
float foliageMask = ${isLeafCard ? 'uv.y' : 'clamp(position.y * 0.5 + 0.5, 0.0, 1.0)'};
transformed.x += foliageSway * foliageMask;
transformed.z += foliageSway * 0.55 * foliageMask;`
      );
    }

    const localSphereExpr = isLeafCard
      ? 'normalize(vec3(position.x * 1.35, position.y * 1.35 + 0.36, 0.52))'
      : 'normalize(position + vec3(0.0, 0.24, 0.0))';

    vs = vs.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
vec4 foliageWLocal = vec4(transformed, 1.0);
vec3 foliageLocalSphere = ${localSphereExpr};
mat3 foliageInstMat3 = mat3(1.0);
#ifdef USE_INSTANCING
foliageWLocal = instanceMatrix * foliageWLocal;
foliageInstMat3 = mat3(instanceMatrix);
#endif
vFoliageWorldPos = (modelMatrix * foliageWLocal).xyz;
vec3 foliageWorldSphere = normalize(mat3(modelMatrix) * (foliageInstMat3 * foliageLocalSphere));
vFoliageSphereWorldN = normalize(mix(foliageWorldSphere, vec3(0.0, 1.0, 0.0), ${isLeafCard ? '0.38' : '0.26'}));`
    );

    shader.vertexShader = vs;

    const normalBlendWeight = isLeafCard ? '0.72' : '0.52';
    const sssStrength = isLeafCard ? '1.15' : '0.78';

    let fs = `
uniform vec3 uFoliageSunDir;
uniform vec3 uFoliageSunColor;
uniform float uFoliageNight;
varying vec3 vFoliageWorldPos;
varying vec3 vFoliageSphereWorldN;
` + shader.fragmentShader;

    fs = fs.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
vec3 foliageViewSphereN = normalize((viewMatrix * vec4(normalize(vFoliageSphereWorldN), 0.0)).xyz);
normal = normalize(mix(normal, foliageViewSphereN, ${normalBlendWeight}));`
    );

    fs = fs.replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
vec3 fViewDirW = normalize(cameraPosition - vFoliageWorldPos);
vec3 fSunDirW = normalize(uFoliageSunDir);
float fSssBack = pow(clamp(dot(-fViewDirW, fSunDirW), 0.0, 1.0), 3.0);
float fSssWrap = clamp(dot(normalize(vFoliageSphereWorldN), fSunDirW) * 0.5 + 0.5, 0.0, 1.0);
float fSssDay = (1.0 - clamp(uFoliageNight, 0.0, 1.0)) * smoothstep(-0.04, 0.22, fSunDirW.y);
vec3 fSssAlbedo = mix(diffuseColor.rgb * vec3(0.88, 1.38, 0.34), vec3(0.48, 0.85, 0.20), 0.30);
totalEmissiveRadiance += fSssAlbedo * uFoliageSunColor * (fSssBack * 0.88 + fSssWrap * 0.14 * (0.35 + 0.65 * fSssBack)) * fSssDay * ${sssStrength};`
    );

    shader.fragmentShader = fs;
  });
}

// =============================================================================
// 1-Draw-Call Instanced 3D Grass Tufts (Curved Tapered Blades + Wind + Fade + SSS)
// =============================================================================

function buildGrassTuftGeometry(T) {
  // 3 crossed curved tapered blades per tuft, 4 height segments each (24 triangles total)
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const bladeAngles = [0.0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  const bladeTilts = [0.18, 0.24, 0.16];
  const bladeHeights = [1.0, 0.86, 0.94];
  const bladeWidths = [0.044, 0.038, 0.040];
  const segments = 4;

  let vOffset = 0;
  for (let b = 0; b < 3; b++) {
    const ang = bladeAngles[b];
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const px = -sa;
    const pz = ca;
    const hMax = bladeHeights[b];
    const wBase = bladeWidths[b];
    const lean = bladeTilts[b];
    const ox = ca * 0.035;
    const oz = sa * 0.035;

    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const w = wBase * (1.0 - t * 0.92);
      const y = t * hMax;
      const arch = t * t * lean;
      const cx = ox + ca * arch;
      const cz = oz + sa * arch;

      // Subtle root-to-tip ambient occlusion & sunlit tip tint
      const shade = 0.44 + 0.68 * Math.pow(t, 0.72);
      const tipWarm = t * 0.14;

      // Upward-biased curved blade normal for soft volumetric turf shading
      const ny = 0.72 + 0.22 * t;
      const nx = ca * 0.55;
      const nz = sa * 0.55;
      const nLen = Math.hypot(nx, ny, nz) || 1;

      positions.push(cx - px * w, y, cz - pz * w);
      positions.push(cx + px * w, y, cz + pz * w);
      normals.push(nx / nLen, ny / nLen, nz / nLen, nx / nLen, ny / nLen, nz / nLen);
      uvs.push(0, t, 1, t);
      colors.push(shade + tipWarm, shade + tipWarm * 0.65, shade * 0.88, shade + tipWarm, shade + tipWarm * 0.65, shade * 0.88);
    }

    for (let s = 0; s < segments; s++) {
      const i0 = vOffset + s * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      indices.push(i0, i1, i2, i1, i3, i2);
    }
    vOffset += (segments + 1) * 2;
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function isWalkwayOrPavedArea(x, z) {
  // Inside main terracotta brick yard (except inside planters, which are placed explicitly)
  if (x >= -25.35 && x <= 25.35 && z >= -18.75 && z <= 25.25) return true;
  // Buildings footprints
  if (x >= -26.5 && x <= 26.5 && z >= -29.0 && z <= -19.2) return true; // main building
  if (x >= -34.8 && x <= -25.2 && z >= -22.5 && z <= 22.0) return true; // left wing
  if (x >= 25.2 && x <= 34.8 && z >= -22.5 && z <= 22.0) return true;  // right wing
  if (x >= 37.6 && x <= 47.2 && z >= -46.8 && z <= -15.2) return true; // rear right building
  // Canteen & rear paved sports courts
  if (x >= -24.5 && x <= 24.5 && z >= -40.8 && z <= -29.0) return true;
  if (x >= -36.0 && x <= 40.0 && z >= -65.5 && z <= -42.5) return true;
  // Main gate road / apron & parking shed
  if (x >= -15.4 && x <= 12.0 && z >= 24.5 && z <= 48.0) return true;
  if (x >= 34.0 && x <= 64.5 && z >= -20.0 && z <= 38.5) return true;
  return false;
}

export function createCampusGrass(
  T,
  scene,
  { windTime, sunDir, sunColor, nightFactor, yardTrees = [], backTrees = [] } = {}
) {
  const rng = createRng(7042);
  const placements = [];

  // 1) Tree planter soil tufts (inside 1.18x1.18m soil bed at y=0.35, outside trunk)
  for (const [tx, tz] of yardTrees) {
    const isBig = Math.abs(tx + 21.3) < 0.2;
    const minR = isBig ? 0.36 : 0.30;
    const count = isBig ? 54 : 46;
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = minR + rng() * (0.54 - minR);
      placements.push({
        x: tx + Math.cos(a) * r,
        y: 0.35,
        z: tz + Math.sin(a) * r,
        s: 0.24 + rng() * 0.18,
        h: 0.72 + rng() * 0.55,
        tint: 0.82 + rng() * 0.36
      });
    }
  }

  // 2) Back trees: tufts inside planter soil + grass edge along rear tree line
  for (const [tx, tz] of backTrees) {
    for (let i = 0; i < 42; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.28 + rng() * 0.27;
      placements.push({
        x: tx + Math.cos(a) * r,
        y: 0.35,
        z: tz + Math.sin(a) * r,
        s: 0.24 + rng() * 0.16,
        h: 0.70 + rng() * 0.50,
        tint: 0.80 + rng() * 0.36
      });
    }
    for (let i = 0; i < 20; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.78 + rng() * 0.38;
      const px = tx + Math.cos(a) * r;
      const pz = tz + Math.sin(a) * r;
      if (pz < -42.45) continue;
      placements.push({
        x: px,
        y: 0.015,
        z: pz,
        s: 0.26 + rng() * 0.18,
        h: 0.75 + rng() * 0.50,
        tint: 0.76 + rng() * 0.38
      });
    }
  }

  // 3) Fountain planter ring (0, 16.5), soil ring r in [4.06, 4.66] at y = 0.25
  for (let i = 0; i < 280; i++) {
    const a = rng() * Math.PI * 2;
    const r = 4.06 + rng() * 0.60;
    const fx = Math.cos(a) * r;
    const fz = 16.5 + Math.sin(a) * r;
    // Skip bougainvillea pot at local (0, 4.42)
    if (Math.hypot(fx, fz - 20.92) < 0.55) continue;
    placements.push({
      x: fx,
      y: 0.245,
      z: fz,
      s: 0.24 + rng() * 0.17,
      h: 0.70 + rng() * 0.52,
      tint: 0.86 + rng() * 0.34
    });
  }

  // 4) Football field perimeter (field centered at x=-51, z=3, 22x38 => x in [-62,-40], z in [-16,22])
  // West sideline strip (x in [-63.4, -62.05], z in [-17.0, 23.0])
  for (let i = 0; i < 260; i++) {
    placements.push({
      x: -63.4 + rng() * 1.35,
      y: 0.01,
      z: -17.0 + rng() * 40.0,
      s: 0.28 + rng() * 0.20,
      h: 0.78 + rng() * 0.56,
      tint: 0.78 + rng() * 0.38
    });
  }
  // East sideline strip outside blue shed & goals
  for (let i = 0; i < 180; i++) {
    const gz = -17.0 + rng() * 40.0;
    if (gz > -13.0 && gz < 19.0) continue; // skip blue spectator shed x in [-38.3, -34.1]
    placements.push({
      x: -39.95 + rng() * 1.35,
      y: 0.01,
      z: gz,
      s: 0.28 + rng() * 0.20,
      h: 0.76 + rng() * 0.54,
      tint: 0.78 + rng() * 0.36
    });
  }
  // North & South football goal-line exterior strips
  for (let i = 0; i < 260; i++) {
    const north = i < 130;
    const gx = -62.4 + rng() * 22.8;
    const gz = north ? (-17.5 + rng() * 1.4) : (22.1 + rng() * 1.5);
    placements.push({
      x: gx,
      y: 0.01,
      z: gz,
      s: 0.28 + rng() * 0.20,
      h: 0.78 + rng() * 0.54,
      tint: 0.78 + rng() * 0.38
    });
  }

  // 5) Front gate garden strips (z in [30.2, 37.0], left & right of gate apron)
  for (let i = 0; i < 480; i++) {
    const leftSide = i < 260;
    const gx = leftSide ? (-34.0 + rng() * 18.2) : (12.4 + rng() * 19.6);
    const gz = 30.2 + rng() * 6.8;
    if (isWalkwayOrPavedArea(gx, gz)) continue;
    placements.push({
      x: gx,
      y: 0.01,
      z: gz,
      s: 0.26 + rng() * 0.19,
      h: 0.76 + rng() * 0.54,
      tint: 0.80 + rng() * 0.38
    });
  }

  // 6) Outer campus field/fence lush turf clusters (west & north borders)
  for (let i = 0; i < 360; i++) {
    const west = i < 200;
    const gx = west ? (-65.2 + rng() * 1.8) : (-64.0 + rng() * 27.0);
    const gz = west ? (-58.0 + rng() * 94.0) : (-65.2 + rng() * 3.4);
    if (isWalkwayOrPavedArea(gx, gz)) continue;
    placements.push({
      x: gx,
      y: 0.01,
      z: gz,
      s: 0.30 + rng() * 0.22,
      h: 0.82 + rng() * 0.60,
      tint: 0.75 + rng() * 0.42
    });
  }

  const geo = buildGrassTuftGeometry(T);
  const uWind = toUniformRef(T, windTime, () => 0);
  const uSunDir = toUniformRef(T, sunDir, () => new T.Vector3(0.45, 0.72, 0.52).normalize());
  const uSunColor = toUniformRef(T, sunColor, () => new T.Color(0xfff1d0));
  const uNight = toUniformRef(T, nightFactor, () => 0);

  const grassMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.0,
    side: T.DoubleSide
  });

  chainOnBeforeCompile(grassMat, 'campus-grass-aaa-v1', shader => {
    shader.uniforms.uGrassWindTime = uWind;
    shader.uniforms.uGrassSunDir = uSunDir;
    shader.uniforms.uGrassSunColor = uSunColor;
    shader.uniforms.uGrassNight = uNight;

    shader.vertexShader = `
uniform float uGrassWindTime;
varying vec3 vGrassWorldPos;
varying float vGrassHeightT;
` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vec4 gWorldBase = vec4(0.0, 0.0, 0.0, 1.0);
#ifdef USE_INSTANCING
gWorldBase = instanceMatrix * gWorldBase;
#endif
gWorldBase = modelMatrix * gWorldBase;
float gDist = distance(cameraPosition, gWorldBase.xyz);
float gFade = 1.0 - smoothstep(48.0, 64.0, gDist);
transformed.y *= gFade;
transformed.xz *= mix(0.25, 1.0, gFade);
if (gFade < 0.015) {
  transformed.y -= 8.0;
}
float tipT = uv.y;
vGrassHeightT = tipT;
float windPhase = uGrassWindTime * 2.15 + gWorldBase.x * 0.34 + gWorldBase.z * 0.28;
float gust = sin(uGrassWindTime * 0.85 + gWorldBase.x * 0.09 - gWorldBase.z * 0.07) * 0.5 + 0.5;
float sway = (sin(windPhase) * 0.085 + cos(windPhase * 1.7 + 0.6) * 0.032) * (0.65 + 0.75 * gust);
transformed.x += sway * (tipT * tipT) * gFade;
transformed.z += sway * 0.52 * (tipT * tipT) * gFade;`
    ).replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
vec4 gWorldCur = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
gWorldCur = instanceMatrix * gWorldCur;
#endif
vGrassWorldPos = (modelMatrix * gWorldCur).xyz;`
    );

    shader.fragmentShader = `
uniform vec3 uGrassSunDir;
uniform vec3 uGrassSunColor;
uniform float uGrassNight;
varying vec3 vGrassWorldPos;
varying float vGrassHeightT;
` + shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
vec3 gUpView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
normal = normalize(mix(normal, gUpView, 0.62));`
    ).replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
vec3 gViewDir = normalize(cameraPosition - vGrassWorldPos);
vec3 gSunDir = normalize(uGrassSunDir);
float gBack = pow(clamp(dot(-gViewDir, gSunDir), 0.0, 1.0), 3.0);
float gDay = (1.0 - clamp(uGrassNight, 0.0, 1.0)) * smoothstep(-0.04, 0.22, gSunDir.y);
vec3 gSssCol = diffuseColor.rgb * vec3(1.05, 1.35, 0.40) * uGrassSunColor;
totalEmissiveRadiance += gSssCol * gBack * (0.28 + 0.72 * vGrassHeightT) * gDay * 0.92;`
    );
  });

  const mesh = new T.InstancedMesh(geo, grassMat, placements.length);
  mesh.name = 'campus-aaa-grass';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;

  const dummyPos = new T.Vector3();
  const dummyQuat = new T.Quaternion();
  const dummyScl = new T.Vector3();
  const dummyMat = new T.Matrix4();
  const yAxis = new T.Vector3(0, 1, 0);
  const col = new T.Color();

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummyPos.set(p.x, p.y, p.z);
    dummyQuat.setFromAxisAngle(yAxis, rng() * Math.PI * 2);
    dummyScl.set(p.s, p.h, p.s);
    dummyMat.compose(dummyPos, dummyQuat, dummyScl);
    mesh.setMatrixAt(i, dummyMat);

    // Rich tropical turf & clover variation (lush emerald to warm sun-kissed olive)
    const hueMix = rng();
    col.setRGB(
      (0.24 + hueMix * 0.12) * p.tint,
      (0.46 + (1.0 - hueMix * 0.35) * 0.14) * p.tint,
      (0.14 + hueMix * 0.06) * p.tint
    );
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  scene.add(mesh);

  return {
    mesh,
    count: placements.length,
    setVisible(visible) {
      mesh.visible = !!visible;
    }
  };
}

// =============================================================================
// 1-Draw-Call Campus Ground Decals (Moss, Fallen Leaves, Gate & Yard Wear)
// =============================================================================

function createDecalAtlasTexture(T) {
  const S = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const rng = createRng(99173);

  // Tile 0 (0, 0): Organic moss & damp soil edge stain
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, H, H);
    ctx.clip();
    const cx = H * 0.5;
    const cy = H * 0.5;
    for (let i = 0; i < 42; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 0.7) * 76;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const r = 18 + rng() * 36;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const moss = i % 3 !== 0;
      g.addColorStop(0, moss ? 'rgba(54, 78, 36, 0.34)' : 'rgba(48, 44, 34, 0.28)');
      g.addColorStop(1, 'rgba(54, 78, 36, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Tile 1 (256, 0): Scattered fallen tropical leaves under courtyard trees
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(H, 0, H, H);
    ctx.clip();
    const cx = H + H * 0.5;
    const cy = H * 0.5;
    const leafCols = [
      'rgba(156, 114, 46, 0.84)',
      'rgba(128, 92, 38, 0.82)',
      'rgba(104, 118, 44, 0.78)',
      'rgba(176, 134, 58, 0.80)'
    ];
    for (let i = 0; i < 34; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 0.62) * 96;
      const lx = cx + Math.cos(a) * d;
      const ly = cy + Math.sin(a) * d;
      const len = 7 + rng() * 10;
      const wid = len * (0.36 + rng() * 0.14);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rng() * Math.PI * 2);
      ctx.fillStyle = leafCols[i % leafCols.length];
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.quadraticCurveTo(0, -wid, len, 0);
      ctx.quadraticCurveTo(0, wid, -len, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Tile 2 (0, 256): Soft courtyard & gate foot/tire dust wear breakup
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, H, H, H);
    ctx.clip();
    const cx = H * 0.5;
    const cy = H + H * 0.5;
    for (let i = 0; i < 28; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * 68;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const r = 24 + rng() * 44;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const warm = i % 2 === 0;
      g.addColorStop(0, warm ? 'rgba(134, 114, 94, 0.22)' : 'rgba(72, 62, 54, 0.20)');
      g.addColorStop(1, 'rgba(100, 90, 80, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Tile 3 (256, 256): Building plinth dampness / rain-splash patina
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(H, H, H, H);
    ctx.clip();
    const cx = H + H * 0.5;
    const cy = H + H * 0.5;
    for (let i = 0; i < 30; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * 72;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const r = 20 + rng() * 40;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(42, 48, 40, 0.26)' : 'rgba(64, 60, 50, 0.20)');
      g.addColorStop(1, 'rgba(42, 48, 40, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.ClampToEdgeWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createCampusDecals(T, scene, { yardTrees = [], backTrees = [] } = {}) {
  const rng = createRng(41093);
  const decals = [];

  const groundYFor = (x, z) => {
    const onMainYard = x >= -25.0 && x <= 25.0 && z >= -18.55 && z <= 24.95;
    if (onMainYard) return 0.036 + rng() * 0.007;
    const onBackYard = x >= -35.0 && x <= 39.0 && z >= -65.5 && z <= -37.5;
    if (onBackYard) return 0.024 + rng() * 0.006;
    return 0.013 + rng() * 0.006;
  };

  // 1) Fallen leaves & moss rings around courtyard trees
  for (const [tx, tz] of yardTrees) {
    // 4 fallen-leaf patches + 2 moss/damp patches around planter perimeter
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + rng() * 0.7;
      const r = 1.05 + rng() * 1.35;
      const dx = tx + Math.cos(a) * r;
      const dz = tz + Math.sin(a) * r;
      const isMoss = k % 3 === 0;
      decals.push({
        x: dx,
        y: groundYFor(dx, dz),
        z: dz,
        sx: isMoss ? (1.2 + rng() * 0.7) : (1.5 + rng() * 1.0),
        sz: isMoss ? (1.2 + rng() * 0.7) : (1.5 + rng() * 1.0),
        rotY: rng() * Math.PI * 2,
        tile: isMoss ? 0 : 1,
        opacity: isMoss ? 0.65 : 0.78
      });
    }
  }

  // 2) Fallen leaves & damp soil around rear trees
  for (const [tx, tz] of backTrees) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rng() * 0.8;
      const r = 0.95 + rng() * 1.15;
      const dx = tx + Math.cos(a) * r;
      const dz = tz + Math.sin(a) * r;
      const isMoss = k % 2 === 0;
      decals.push({
        x: dx,
        y: groundYFor(dx, dz),
        z: dz,
        sx: 1.2 + rng() * 0.85,
        sz: 1.2 + rng() * 0.85,
        rotY: rng() * Math.PI * 2,
        tile: isMoss ? 0 : 1,
        opacity: isMoss ? 0.68 : 0.74
      });
    }
  }

  // 3) Organic dampness / rain-splash patina along building plinths & fountain base
  const plinthPoints = [
    [-22, -19.2], [-14, -19.2], [-4, -19.2], [4, -19.2], [14, -19.2], [22, -19.2],
    [-24.8, -12], [-24.8, -3], [-24.8, 6], [-24.8, 15],
    [24.8, -12], [24.8, -3], [24.8, 6], [24.8, 15],
    [-19, -33.8], [-9, -34.2], [9, -34.2], [19, -33.8],
    [37.4, -39], [37.4, -30], [37.4, -22]
  ];
  for (const [px, pz] of plinthPoints) {
    const dx = px + (rng() - 0.5) * 1.4;
    const dz = pz + (rng() - 0.5) * 0.9;
    decals.push({
      x: dx,
      y: groundYFor(dx, dz),
      z: dz,
      sx: 1.8 + rng() * 1.4,
      sz: 1.4 + rng() * 0.9,
      rotY: rng() * Math.PI * 2,
      tile: rng() < 0.55 ? 3 : 0,
      opacity: 0.62
    });
  }

  // Fountain outer ring subtle damp moss
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rng() * 0.25;
    const r = 5.15 + rng() * 0.45;
    const dx = Math.cos(a) * r;
    const dz = 16.5 + Math.sin(a) * r;
    decals.push({
      x: dx,
      y: groundYFor(dx, dz),
      z: dz,
      sx: 1.15 + rng() * 0.55,
      sz: 1.15 + rng() * 0.55,
      rotY: rng() * Math.PI * 2,
      tile: i % 3 === 0 ? 0 : 3,
      opacity: 0.58
    });
  }

  // 4) Gentle courtyard & main gate traffic wear breakup
  for (let i = 0; i < 36; i++) {
    const atGate = i < 14;
    const dx = atGate ? (-7.5 + rng() * 15.0) : (-18.0 + rng() * 36.0);
    const dz = atGate ? (26.0 + rng() * 13.5) : (-12.0 + rng() * 34.0);
    // Avoid overlapping the central 60-nam yard text emblem
    if (!atGate && Math.abs(dx) < 13.0 && dz > -10.5 && dz < 4.5) continue;
    decals.push({
      x: dx,
      y: groundYFor(dx, dz),
      z: dz,
      sx: 2.2 + rng() * 2.1,
      sz: 2.0 + rng() * 1.9,
      rotY: rng() * Math.PI * 2,
      tile: 2,
      opacity: 0.56
    });
  }

  const geo = new T.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);

  const uvOffsets = new Float32Array(decals.length * 4);
  for (let i = 0; i < decals.length; i++) {
    const d = decals[i];
    const colIdx = d.tile % 2;
    const rowIdx = Math.floor(d.tile / 2);
    uvOffsets[i * 4 + 0] = colIdx * 0.5;
    uvOffsets[i * 4 + 1] = (1 - rowIdx) * 0.5; // flip Y for CanvasTexture UV
    uvOffsets[i * 4 + 2] = 0.5;
    uvOffsets[i * 4 + 3] = d.opacity;
  }
  geo.setAttribute('aDecalAtlas', new T.InstancedBufferAttribute(uvOffsets, 4));

  const atlasTex = createDecalAtlasTexture(T);
  const decalMat = new T.MeshStandardMaterial({
    map: atlasTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    roughness: 0.92,
    metalness: 0.0,
    alphaTest: 0.015
  });

  chainOnBeforeCompile(decalMat, 'campus-decals-atlas-v1', shader => {
    shader.vertexShader = `
attribute vec4 aDecalAtlas;
varying vec4 vDecalAtlas;
` + shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
vDecalAtlas = aDecalAtlas;`
    );

    shader.fragmentShader = `
varying vec4 vDecalAtlas;
` + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
vec2 decalUv = vMapUv * vDecalAtlas.z + vDecalAtlas.xy;
vec4 sampledDiffuseColor = texture2D(map, decalUv);
diffuseColor *= sampledDiffuseColor;
diffuseColor.a *= vDecalAtlas.w;
#endif`
    );
  });

  const mesh = new T.InstancedMesh(geo, decalMat, decals.length);
  mesh.name = 'campus-aaa-decals';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 1;

  const dummyPos = new T.Vector3();
  const dummyQuat = new T.Quaternion();
  const dummyScl = new T.Vector3();
  const dummyMat = new T.Matrix4();
  const yAxis = new T.Vector3(0, 1, 0);

  for (let i = 0; i < decals.length; i++) {
    const d = decals[i];
    dummyPos.set(d.x, d.y, d.z);
    dummyQuat.setFromAxisAngle(yAxis, d.rotY);
    dummyScl.set(d.sx, 1, d.sz);
    dummyMat.compose(dummyPos, dummyQuat, dummyScl);
    mesh.setMatrixAt(i, dummyMat);
  }
  mesh.instanceMatrix.needsUpdate = true;

  scene.add(mesh);

  return {
    mesh,
    count: decals.length,
    setVisible(visible) {
      mesh.visible = !!visible;
    }
  };
}
