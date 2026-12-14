// 3D Irradiance Volume (48 x 12 x 48 RGBA Data3DTexture) baked deterministically
// from campus layout data in <35ms for Day & Night bounced indirect illumination.
import { classrooms, floorSlabs, yardTrees, backTrees } from '/campus.js';
import { chainOnBeforeCompile } from '/campus-shader.js';

const NX = 48;
const NY = 12;
const NZ = 48;

const MIN_X = -68;
const MIN_Y = 0;
const MIN_Z = -68;
const SIZE_X = 136; // [-68 .. 68]
const SIZE_Y = 18;  // [0 .. 18]
const SIZE_Z = 122; // [-68 .. 54]
const FLOOR_H = 3.6;

// Night courtyard lamps, Clock Tower, Fountain, Gate, and rear sport court pools
const GOLDEN_POOLS = [
  // Courtyard lamps (matching atmosphere.js yardLampSpots)
  { x: -21.8, y: 4.0, z:  29.0, r: 12.0, w: 1.00 },
  { x:  21.8, y: 4.0, z:  29.0, r: 12.0, w: 1.00 },
  { x: -21.8, y: 4.0, z:  22.0, r: 12.0, w: 1.00 },
  { x:  21.8, y: 4.0, z:  22.0, r: 12.0, w: 1.00 },
  { x: -21.8, y: 4.0, z:   3.0, r: 12.5, w: 1.00 },
  { x:  21.8, y: 4.0, z:   3.0, r: 12.5, w: 1.00 },
  { x: -21.8, y: 4.0, z: -13.5, r: 12.0, w: 1.00 },
  { x:  21.8, y: 4.0, z: -13.5, r: 12.0, w: 1.00 },
  { x: -11.0, y: 4.0, z: -38.5, r: 12.0, w: 0.95 },
  { x:  11.0, y: 4.0, z: -38.5, r: 12.0, w: 0.95 },
  { x: -16.5, y: 4.0, z: -63.0, r: 12.5, w: 0.90 },
  { x:  -3.5, y: 4.0, z: -63.0, r: 13.0, w: 0.90 },
  { x:  22.0, y: 4.0, z: -63.0, r: 13.0, w: 0.90 },
  // Gate lamps & Gate plaza (0, 29) + Gate arch (0, 38)
  { x: -15.5, y: 4.2, z:  40.8, r:  9.5, w: 1.00 },
  { x:  12.2, y: 4.2, z:  40.8, r:  9.5, w: 1.00 },
  { x:   0.0, y: 2.2, z:  29.0, r: 11.5, w: 1.25 },
  { x:   0.0, y: 4.0, z:  38.0, r: 10.5, w: 1.20 },
  // Clock Tower (0, 11.8) & (0, 9.6) and Fountain (0, 16.5)
  { x:   0.0, y: 4.8, z:   9.6, r: 10.0, w: 1.20 },
  { x:   0.0, y: 2.4, z:  11.8, r:  9.5, w: 1.20 },
  { x:   0.0, y: 1.8, z:  16.5, r:  9.5, w: 1.15 }
];

const STADIUM_POOLS = [
  { x: -62.4, y: 8.5, z: -14.0, r: 14.0, w: 0.85 },
  { x: -62.4, y: 8.5, z:  20.0, r: 14.0, w: 0.85 },
  { x: -39.6, y: 8.5, z: -14.0, r: 14.0, w: 0.85 },
  { x: -39.6, y: 8.5, z:  20.0, r: 14.0, w: 0.85 }
];

const ROOF_FOOTPRINTS = [
  { x1: -26.8, x2:  26.8, z1: -29.4, z2: -19.0, maxY: 4 * FLOOR_H + 0.4 },
  { x1: -35.2, x2: -24.8, z1: -22.4, z2:  22.2, maxY: 3 * FLOOR_H + 0.4 },
  { x1:  24.8, x2:  35.2, z1: -22.4, z2:  22.2, maxY: 3 * FLOOR_H + 0.4 },
  { x1:  37.2, x2:  47.6, z1: -47.2, z2: -15.0, maxY: 4 * FLOOR_H + 0.4 }
];

function smoothstep(e0, e1, x) {
  let t = (x - e0) / (e1 - e0);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function bakeVolumes() {
  const count = NX * NY * NZ;
  const dayData = new Uint8Array(count * 4);
  const nightData = new Uint8Array(count * 4);

  const allTrees = [...yardTrees, ...backTrees];
  const treeCount = allTrees.length;
  const treeX = new Float32Array(treeCount);
  const treeZ = new Float32Array(treeCount);
  for (let i = 0; i < treeCount; i++) {
    treeX[i] = allTrees[i][0];
    treeZ[i] = allTrees[i][1];
  }

  // Precompute corridor rects from floorSlabs
  const corridorRects = [];
  const seenCorr = new Set();
  for (let i = 0; i < floorSlabs.length; i++) {
    const s = floorSlabs[i];
    const w = s.x2 - s.x1;
    const d = s.z2 - s.z1;
    if (w > 3.0 && d > 3.0 && !(s.building === 'right' && s.z1 >= -21 && s.z2 <= -15)) continue;
    const key = `${s.building}|${s.x1}|${s.x2}|${s.z1}|${s.z2}`;
    if (!seenCorr.has(key)) {
      seenCorr.add(key);
      const maxFloor = (s.building === 'main' || s.building === 'rear') ? 4 : 3;
      const minFloor = (s.building === 'right' && w > 4) ? 1 : 0;
      corridorRects.push({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2, minY: minFloor * FLOOR_H - 0.1, maxY: maxFloor * FLOOR_H + 0.15 });
    }
  }

  // Pre-group classrooms by floor
  const roomsByFloor = [[], [], [], []];
  for (let i = 0; i < classrooms.length; i++) {
    const rm = classrooms[i];
    if (rm.floor >= 0 && rm.floor < 4) roomsByFloor[rm.floor].push(rm);
  }

  // Precompute vertical slice constants and bitmasks once outside XZ loop
  const wyArr = new Float32Array(NY);
  const fIdxArr = new Uint8Array(NY);
  const hFallYard = new Float32Array(NY);
  const hFallGrass = new Float32Array(NY);
  const hFallConc = new Float32Array(NY);
  const canopyV = new Float32Array(NY);
  const skyHArr = new Float32Array(NY);
  const altGlowArr = new Float32Array(NY);
  for (let iy = 0; iy < NY; iy++) {
    const wy = MIN_Y + ((iy + 0.5) / NY) * SIZE_Y;
    wyArr[iy] = wy;
    fIdxArr[iy] = Math.min(3, Math.max(0, Math.floor(wy / FLOOR_H)));
    hFallYard[iy] = Math.exp(-wy * 0.23);
    hFallGrass[iy] = Math.exp(-wy * 0.26);
    hFallConc[iy] = Math.exp(-wy * 0.28);
    canopyV[iy] = wy < 8.8 ? smoothstep(8.8, 4.6, wy) : 0;
    skyHArr[iy] = wy > 6.5 ? smoothstep(6.5, 16.0, wy) * 0.65 : 0;
    altGlowArr[iy] = smoothstep(0.0, 16.0, wy);
  }

  // Precompute 12-bit vertical bitmasks for floorSlabs, roofs, and corridors
  const slabEntries = floorSlabs.map(s => {
    let mask = 0;
    const minY = s.y - FLOOR_H - 0.25;
    for (let iy = 0; iy < NY; iy++) {
      if (wyArr[iy] < s.y && wyArr[iy] >= minY) mask |= (1 << iy);
    }
    return { x1: s.x1 - 0.6, x2: s.x2 + 0.6, z1: s.z1 - 0.6, z2: s.z2 + 0.6, mask };
  });

  const roofEntries = ROOF_FOOTPRINTS.map(rf => {
    let mask = 0;
    for (let iy = 0; iy < NY; iy++) {
      if (wyArr[iy] < rf.maxY) mask |= (1 << iy);
    }
    return { x1: rf.x1, x2: rf.x2, z1: rf.z1, z2: rf.z2, mask, maxY: rf.maxY };
  });

  const corrEntries = corridorRects.map(c => {
    let mask = 0;
    for (let iy = 0; iy < NY; iy++) {
      if (wyArr[iy] >= c.minY && wyArr[iy] <= c.maxY) mask |= (1 << iy);
    }
    return { x1: c.x1, x2: c.x2, z1: c.z1, z2: c.z2, mask };
  });

  // Preallocate zero-GC per-column scratch buffers
  const colRooms = [null, null, null, null];
  const colWallDist = new Float32Array(4);
  const colCorrProx = new Float32Array(NY);
  const goldIdx = new Uint8Array(GOLDEN_POOLS.length);
  const goldD2 = new Float64Array(GOLDEN_POOLS.length);
  const stadIdx = new Uint8Array(STADIUM_POOLS.length);
  const stadD2 = new Float64Array(STADIUM_POOLS.length);

  for (let iz = 0; iz < NZ; iz++) {
    const wz = MIN_Z + ((iz + 0.5) / NZ) * SIZE_Z;
    for (let ix = 0; ix < NX; ix++) {
      const wx = MIN_X + ((ix + 0.5) / NX) * SIZE_X;

      const inYard = wx >= -25.4 && wx <= 25.4 && wz >= -18.8 && wz <= 25.2;
      const inTurf = wx >= -62.5 && wx <= -39.5 && wz >= -16.5 && wz <= 22.5;
      const inRice = wx < -65.5 || wx > 65.5 || wz < -66.0 || wz > 50.0;

      // Tree canopy ambient factor (yardTrees & backTrees)
      let treeShade = 0;
      for (let t = 0; t < treeCount; t++) {
        const dx = wx - treeX[t];
        const dz = wz - treeZ[t];
        const d2 = dx * dx + dz * dz;
        if (d2 < 29.16) {
          const w = 1 - Math.sqrt(d2) / 5.4;
          if (w > treeShade) treeShade = w;
        }
      }

      // Classroom membership per floor
      let anyRoom = false;
      for (let f = 0; f < 4; f++) {
        colRooms[f] = null;
        const list = roomsByFloor[f];
        for (let i = 0; i < list.length; i++) {
          const rm = list[i];
          if (wx >= rm.x1 - 0.15 && wx <= rm.x2 + 0.15 && wz >= rm.z1 - 0.15 && wz <= rm.z2 + 0.15) {
            colRooms[f] = rm;
            colWallDist[f] = rm.orient === 'X'
              ? Math.min(Math.abs(wz - rm.z1), Math.abs(rm.z2 - wz))
              : Math.min(Math.abs(wx - rm.x1), Math.abs(rm.x2 - wx));
            anyRoom = true;
            break;
          }
        }
      }

      // Precompute underEave vertical bitmask & buildingRoofY for this XZ column
      let underEaveMask = 0;
      let buildingRoofY = -1;
      for (let i = 0; i < roofEntries.length; i++) {
        const rf = roofEntries[i];
        if (wx >= rf.x1 && wx <= rf.x2 && wz >= rf.z1 && wz <= rf.z2) {
          underEaveMask |= rf.mask;
          if (rf.maxY > buildingRoofY) buildingRoofY = rf.maxY;
        }
      }
      for (let i = 0; i < slabEntries.length; i++) {
        const s = slabEntries[i];
        if (wx >= s.x1 && wx <= s.x2 && wz >= s.z1 && wz <= s.z2) {
          underEaveMask |= s.mask;
        }
      }

      // Precompute corridor proximity across NY slices (zero allocation)
      colCorrProx.fill(0);
      let hasCorr = false;
      for (let i = 0; i < corrEntries.length; i++) {
        const c = corrEntries[i];
        const dx = wx < c.x1 ? c.x1 - wx : wx > c.x2 ? wx - c.x2 : 0;
        const dz = wz < c.z1 ? c.z1 - wz : wz > c.z2 ? wz - c.z2 : 0;
        const d2 = dx * dx + dz * dz;
        if (d2 < 4.84) {
          const p = 1 - smoothstep(0.0, 2.2, Math.sqrt(d2));
          if (p > 0.001) {
            hasCorr = true;
            const m = c.mask;
            for (let iy = 0; iy < NY; iy++) {
              if ((m & (1 << iy)) !== 0 && p > colCorrProx[iy]) colCorrProx[iy] = p;
            }
          }
        }
      }

      // Filter active night pools once per XZ column
      let goldCount = 0;
      for (let i = 0; i < GOLDEN_POOLS.length; i++) {
        const lp = GOLDEN_POOLS[i];
        const dx = wx - lp.x, dz = wz - lp.z;
        const d2xz = dx * dx + dz * dz;
        if (d2xz < lp.r * lp.r) {
          goldIdx[goldCount] = i;
          goldD2[goldCount] = d2xz;
          goldCount++;
        }
      }

      let stadCount = 0;
      for (let i = 0; i < STADIUM_POOLS.length; i++) {
        const sp = STADIUM_POOLS[i];
        const dx = wx - sp.x, dz = wz - sp.z;
        const d2xz = dx * dx + dz * dz;
        if (d2xz < sp.r * sp.r) {
          stadIdx[stadCount] = i;
          stadD2[stadCount] = d2xz;
          stadCount++;
        }
      }

      const baseColIdx = (iz * NY * NX + ix) * 4;
      const strideY = NX * 4;
      const nightRoofCap = buildingRoofY > 0 ? buildingRoofY : 14.8;

      for (let iy = 0; iy < NY; iy++) {
        const wy = wyArr[iy];
        const fIdx = fIdxArr[iy];
        const rm = anyRoom ? colRooms[fIdx] : null;
        const insideRoom = rm !== null && wy >= rm.y - 0.1 && wy < rm.y + FLOOR_H - 0.05;
        const corrProx = hasCorr ? colCorrProx[iy] : 0;
        const underEave = (underEaveMask & (1 << iy)) !== 0;

        // --- DAY IRRADIANCE ---
        let dr = 0.98, dg = 1.00, db = 1.04, da = 1.0;

        if (inYard) {
          const hf = hFallYard[iy];
          dr += 0.30 * hf;
          dg += 0.01 * hf;
          db -= 0.15 * hf;
        } else if (inTurf || inRice) {
          const hf = hFallGrass[iy];
          dr -= 0.08 * hf;
          dg += 0.12 * hf;
          db -= 0.10 * hf;
        } else {
          const hf = hFallConc[iy];
          dr += 0.06 * hf;
          dg += 0.04 * hf;
          db -= 0.01 * hf;
        }

        if (treeShade > 0.01 && canopyV[iy] > 0) {
          const canopyW = treeShade * canopyV[iy];
          const cw9 = canopyW * 0.90;
          dr += (0.56 - dr) * cw9;
          dg += (0.88 - dg) * cw9;
          db += (0.62 - db) * cw9;
          da += (0.54 - da) * canopyW;
        }

        if (insideRoom) {
          const spill = smoothstep(3.0, 0.2, colWallDist[fIdx]);
          const s58 = spill * 0.58;
          dr = 0.86 + (0.96 - 0.86) * s58;
          dg = 0.78 + (1.00 - 0.78) * s58;
          db = 0.65 + (1.08 - 0.65) * s58;
          da = 0.24 + 0.32 * spill;
        } else if (underEave || corrProx > 0.05) {
          const w = underEave ? (corrProx > 0.68 ? corrProx : 0.68) : corrProx * 0.72;
          dr += (0.79 - dr) * w;
          dg += (0.73 - dg) * w;
          db += (0.61 - db) * w;
          da += (0.38 - da) * w;
        } else if (skyHArr[iy] > 0) {
          const sh = skyHArr[iy];
          dr += (1.00 - dr) * sh;
          dg += (1.01 - dg) * sh;
          db += (1.04 - db) * sh;
        }

        // --- NIGHT IRRADIANCE ---
        const ag = altGlowArr[iy];
        let nr = 0.35 + (0.44 - 0.35) * ag;
        let ng = 0.47 + (0.57 - 0.47) * ag;
        let nb = 0.77 + (0.86 - 0.77) * ag;
        let na = 0.0;

        if (insideRoom) {
          const ceilFactor = smoothstep(0.0, 3.2, wy - rm.y);
          const intensity = 0.92 + 0.08 * ceilFactor;
          nr = 1.38 * intensity;
          ng = 1.08 * intensity;
          nb = 0.72 * intensity;
          na = 0.95;
        } else {
          if (corrProx > 0.02 && wy < nightRoofCap) {
            const cw = corrProx * 0.92;
            nr += (1.18 - nr) * cw;
            ng += (0.87 - ng) * cw;
            nb += (0.52 - nb) * cw;
            if (cw * 0.76 > na) na = cw * 0.76;
          }

          if (goldCount > 0) {
            let goldAccum = 0;
            for (let i = 0; i < goldCount; i++) {
              const lp = GOLDEN_POOLS[goldIdx[i]];
              const dy = (wy - lp.y) * 0.80;
              const d2 = goldD2[i] + dy * dy;
              const r2 = lp.r * lp.r;
              if (d2 < r2) {
                const atten = 1 - Math.sqrt(d2) / lp.r;
                goldAccum += atten * atten * lp.w;
              }
            }
            if (goldAccum > 0.005) {
              const gw = goldAccum > 1 ? 1 : goldAccum;
              const extra = goldAccum - 0.6;
              const boost = 1 + 0.28 * (extra < 0 ? 0 : extra > 1 ? 1 : extra);
              nr += (1.34 * boost - nr) * gw;
              ng += (0.99 * boost - ng) * gw;
              nb += (0.54 * boost - nb) * gw;
              if (gw * 0.92 > na) na = gw * 0.92;
            }
          }

          if (stadCount > 0) {
            let stadAccum = 0;
            for (let i = 0; i < stadCount; i++) {
              const sp = STADIUM_POOLS[stadIdx[i]];
              const dy = (wy - sp.y) * 0.7;
              const d2 = stadD2[i] + dy * dy;
              const r2 = sp.r * sp.r;
              if (d2 < r2) {
                const atten = 1 - Math.sqrt(d2) / sp.r;
                stadAccum += atten * atten * sp.w;
              }
            }
            if (stadAccum > 0.005) {
              const sw = (stadAccum > 1 ? 1 : stadAccum) * 0.8;
              nr += (0.82 - nr) * sw;
              ng += (0.96 - ng) * sw;
              nb += (1.16 - nb) * sw;
              const sa = (stadAccum > 1 ? 1 : stadAccum) * 0.68;
              if (sa > na) na = sa;
            }
          }
        }

        const idx = baseColIdx + iy * strideY;
        const rD = dr * 127.5; dayData[idx]     = rD < 0 ? 0 : rD > 255 ? 255 : (rD + 0.5) | 0;
        const gD = dg * 127.5; dayData[idx + 1] = gD < 0 ? 0 : gD > 255 ? 255 : (gD + 0.5) | 0;
        const bD = db * 127.5; dayData[idx + 2] = bD < 0 ? 0 : bD > 255 ? 255 : (bD + 0.5) | 0;
        const aD = da * 255;   dayData[idx + 3] = aD < 0 ? 0 : aD > 255 ? 255 : (aD + 0.5) | 0;

        const rN = nr * 127.5; nightData[idx]     = rN < 0 ? 0 : rN > 255 ? 255 : (rN + 0.5) | 0;
        const gN = ng * 127.5; nightData[idx + 1] = gN < 0 ? 0 : gN > 255 ? 255 : (gN + 0.5) | 0;
        const bN = nb * 127.5; nightData[idx + 2] = bN < 0 ? 0 : bN > 255 ? 255 : (bN + 0.5) | 0;
        const aN = na * 255;   nightData[idx + 3] = aN < 0 ? 0 : aN > 255 ? 255 : (aN + 0.5) | 0;
      }
    }
  }

  return { dayData, nightData };
}

function createVolumeTexture(T, data) {
  const tex = new T.Data3DTexture(data, NX, NY, NZ);
  tex.format = T.RGBAFormat;
  tex.type = T.UnsignedByteType;
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.wrapS = T.ClampToEdgeWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
  tex.wrapR = T.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const GI_FRAGMENT_PARS = /* glsl */`
uniform highp sampler3D uGiDay;
uniform highp sampler3D uGiNight;
uniform vec3 uGiMin;
uniform vec3 uGiInvSize;
uniform float uGiNightFactor;
uniform float uGiStrength;
uniform float uGiIsChar;
varying vec3 vGiWorldPos;
`;

export function createGIVolume(T) {
  const { dayData, nightData } = bakeVolumes();
  const dayTex = createVolumeTexture(T, dayData);
  const nightTex = createVolumeTexture(T, nightData);
  const min = new T.Vector3(MIN_X, MIN_Y, MIN_Z);
  const invSize = new T.Vector3(1 / SIZE_X, 1 / SIZE_Y, 1 / SIZE_Z);

  function toUniform(val, fallback) {
    if (val && typeof val === 'object' && 'value' in val) return val;
    return { value: typeof val === 'number' ? val : fallback };
  }

  function applyToMaterial(material, { nightUniform, strengthUniform, isCharacter = false } = {}) {
    if (!material || material.isMeshBasicMaterial || material.isShaderMaterial ||
        material.isPointsMaterial || material.isLineBasicMaterial) {
      return material;
    }
    const uNight = toUniform(nightUniform, 0);
    const uStrength = toUniform(strengthUniform, 1);
    const uIsChar = { value: isCharacter ? 1.0 : 0.0 };
    const key = isCharacter ? 'gi-volume-char' : 'gi-volume-prop';

    return chainOnBeforeCompile(material, key, shader => {
      shader.uniforms.uGiDay = { value: dayTex };
      shader.uniforms.uGiNight = { value: nightTex };
      shader.uniforms.uGiMin = { value: min };
      shader.uniforms.uGiInvSize = { value: invSize };
      shader.uniforms.uGiNightFactor = uNight;
      shader.uniforms.uGiStrength = uStrength;
      shader.uniforms.uGiIsChar = uIsChar;

      if (!shader.vertexShader.includes('varying vec3 vGiWorldPos;')) {
        shader.vertexShader = 'varying vec3 vGiWorldPos;\n' + shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 giLocalPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
giLocalPos = instanceMatrix * giLocalPos;
#endif
vGiWorldPos = (modelMatrix * giLocalPos).xyz;`
        );
      }

      if (!shader.fragmentShader.includes('varying vec3 vGiWorldPos;')) {
        shader.fragmentShader = GI_FRAGMENT_PARS + '\n' + shader.fragmentShader.replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
if (uGiStrength > 0.001) {
  vec3 giUvw = clamp((vGiWorldPos - uGiMin) * uGiInvSize, vec3(0.002), vec3(0.998));
  vec4 giDay = texture(uGiDay, giUvw);
  vec4 giNight = texture(uGiNight, giUvw);
  vec3 giDayIrr = giDay.rgb * 2.0;
  vec3 giNightIrr = giNight.rgb * 2.0;
  float giN = clamp(uGiNightFactor, 0.0, 1.0);
  float giS = clamp(uGiStrength, 0.0, 1.0);
  vec3 giColor = mix(giDayIrr, giNightIrr, giN);
  float charBoost = mix(1.0, 1.12, uGiIsChar);
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), giColor * charBoost, giS);
  float nightGlow = giNight.a * giN * giS;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * giNightIrr * nightGlow * mix(0.16, 0.24, uGiIsChar);
}`
        );
      }
    });
  }

  return {
    dayTex,
    nightTex,
    min,
    invSize,
    applyToMaterial
  };
}
