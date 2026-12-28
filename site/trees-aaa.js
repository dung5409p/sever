// =============================================================================
// TREES AAA - cây xanh sân trường dựng thủ tục, mỗi cây một dáng riêng
//   Thân + cành thật (loft có bạnh gốc), tán ghép từ thẻ lá trong flora_atlas
//   Toàn bộ lá của một khu vực là đúng 1 draw call, toàn bộ thân cành 1 draw call
//   Lá: normal cầu theo tán + normal từng chiếc lá, xuyên sáng ngược nắng, gió 3 tầng
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { mulberry } from '/item-forge-core.js';

const { PI, cos, sin } = Math;
// Ô trong atlas: [cột, hàng, rộng]
const CELL = {
  broad: [0, 0, 1], broadLight: [1, 0, 1], phuong: [2, 0, 1], phuongRed: [3, 0, 1], cypress: [0, 1, 1], cypress2: [1, 1, 1], hedge: [2, 1, 1], pink: [3, 1, 1],
  white: [0, 2, 1], palm: [1, 2, 2], bamboo: [3, 2, 1], bang: [0, 3, 1], yellow: [1, 3, 1], grass: [2, 3, 1], daisy: [3, 3, 1]
};

export function createFlora(T, kit, { textures, bark, windTime, sunDir, sunColor, night, clear = null, mobile = false } = {}) {
  const { V, forge } = kit;
  const many = n => Math.max(2, Math.round(n * (mobile ? 0.5 : 1)));

  // ---------------------------------------------------------------------------
  // VẬT LIỆU LÁ
  // ---------------------------------------------------------------------------
  const leafMat = new T.MeshStandardMaterial({
    map: textures.get(mobile ? 'flora_atlas_1k.webp' : 'flora_atlas.webp', { repeat: false, alpha: 0, placeholder: 0x4a6b2c }),
    normalMap: mobile ? null : textures.get('flora_normal.webp', { repeat: false, color: false, placeholder: 0x8080ff }),
    normalScale: new T.Vector2(0.85, 0.85),
    vertexColors: true, alphaTest: 0.42, alphaToCoverage: true, side: T.DoubleSide, roughness: 0.62, metalness: 0
  });
  leafMat.name = 'flora_leaf';
  leafMat.userData.lampWrap = .82;
  // aLeaf.z = số nhà + pha gió (0..1)
  chainOnBeforeCompile(leafMat, 'flora-leaf-v6', shader => {
    Object.assign(shader.uniforms, { uWind: windTime, uSunDir: sunDir, uSunCol: sunColor, uLeafNight: night });
    shader.vertexShader = `uniform float uWind;
attribute vec4 aLeaf; // đung đưa theo thân, rung đầu lá, pha, độ thoáng
varying vec3 vLeafW;
varying float vLeafAO;
` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 lw = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float gust = 0.35 + 0.65 * (0.5 + 0.5 * sin(uWind * 0.62 + lw.x * 0.05 + lw.z * 0.07)) * (0.6 + 0.4 * sin(uWind * 0.23 + lw.z * 0.03));
  float lp = fract(aLeaf.z), ph = lp * 6.2832;
  float big = sin(uWind * 1.15 + lw.x * 0.11 + lw.z * 0.09);
  float mid = sin(uWind * 2.3 + ph) + 0.5 * sin(uWind * 3.7 + ph * 1.7);
  transformed.xz += vec2(0.075, 0.045) * big * aLeaf.x * gust;
  transformed.y += 0.030 * mid * aLeaf.x * gust;
  transformed += normal * (sin(uWind * (5.0 + lp * 3.0) + ph * 3.0) * 0.022 * aLeaf.y * gust);
}`).replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vLeafW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vLeafAO = aLeaf.w;`);
    // Lá là tấm 2 mặt nhưng phải nhận sáng như một khối tán: bỏ lật normal ở mặt sau.
    const straight = T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0');
    shader.fragmentShader = `uniform vec3 uSunDir, uSunCol;
uniform float uLeafNight;
varying vec3 vLeafW;
varying float vLeafAO;
` + shader.fragmentShader
      .replace('#include <normal_fragment_begin>', straight)
      // Mip nhỏ làm alpha bị trung bình hóa khiến cây ở xa trụi lá: bù lại theo cấp mip.
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
{
  vec2 lt = vMapUv * vec2(textureSize(map, 0));
  float lod = 0.5 * log2(max(dot(dFdx(lt), dFdx(lt)), dot(dFdy(lt), dFdy(lt))) + 1e-6);
  diffuseColor.a *= 1.0 + max(0.0, lod) * 0.30;
}
#endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= mix(0.42, 1.12, vLeafAO);
reflectedLight.indirectSpecular *= vLeafAO * 0.30; // nhìn ngược nắng, bóng trời lướt trên lá làm tán bạc trắng
reflectedLight.directDiffuse *= mix(0.50, 0.88, vLeafAO);
reflectedLight.directSpecular *= 0.20;
{
  vec3 lv = normalize(vLeafW - cameraPosition);
  float day = (1.0 - uLeafNight) * smoothstep(-0.02, 0.20, uSunDir.y);
  float back = pow(clamp(dot(lv, uSunDir), 0.0, 1.0), 3.0) * 0.85 + 0.10;
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.08, 1.22, 0.42) * uSunCol * back * day * vLeafAO * vLeafAO * 0.52;
  // Đêm: tán lá hứng ánh trời, không chìm thành mảng đen
  totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.30, 0.60, 0.10))), 0.45) * vec3(0.10, 0.155, 0.21) * uLeafNight * vLeafAO;
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, vec3(0.30, 0.60, 0.10))) * vec3(0.76, 1.0, 1.08), uLeafNight * 0.40);
}`);
  });

  clear?.sinkable(leafMat, 'floor(aLeaf.z)', '');
  clear?.revealable(leafMat, 'vLeafW');

  // ---------------------------------------------------------------------------
  // LEAF FIELD: gom mọi thẻ lá vào 1 geometry
  // ---------------------------------------------------------------------------
  function Field(name) {
    const pos = [], nor = [], uv = [], col = [], leaf = [], idx = [];
    const side = V(0, 0, 0), p = V(0, 0, 0), n = V(0, 0, 0), out = V(0, 0, 0);
    const f = {
      tag: 0,
      get count() { return idx.length / 3; },
      // base: gốc cuống; up: hướng mọc; face: mặt lá; center: tâm tán để lấy normal cầu.
      card(cell, base, up, face, size, { w = 1, bend = 0.16, rows = 2, tint = [1, 1, 1], ao = 1, sway = 1, phase = 0, center = null, round = 0.72, lift = 0.25, cup = 0 } = {}) {
        const [c, r, span] = CELL[cell], pad = 0.0035;
        side.crossVectors(up, face).normalize();
        n.crossVectors(side, up).normalize();
        const cols = cup ? 2 : 1, first = pos.length / 3, landscape = span === 2;
        for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
          const t = i / rows, q = j / cols - 0.5;
          p.copy(base).addScaledVector(up, t * size).addScaledVector(side, q * size * w).addScaledVector(n, -bend * size * t * t - cup * size * Math.abs(q) * 2);
          pos.push(p.x, p.y, p.z);
          if (center) { out.subVectors(p, center); out.y += lift * size; out.normalize(); } else out.set(0, 1, 0);
          const flip = out.dot(n) < 0 ? -1 : 1;
          out.multiplyScalar(round).addScaledVector(n, (1 - round) * flip).normalize();
          nor.push(out.x, out.y, out.z);
          // Ô ngang (tàu cau) có cuống ở mép trái, ô thường có cuống ở đáy.
          if (landscape) uv.push((c + pad * 4 + t * (span - pad * 8)) / 4, 1 - (r + 0.5 + q * (1 - pad * 8)) / 4);
          else uv.push((c + 0.5 + q * (1 - pad * 8)) / 4, 1 - (r + 1 - pad * 4 - t * (1 - pad * 8)) / 4);
          col.push(tint[0], tint[1], tint[2]);
          leaf.push(sway, 0.25 + t * 0.75, phase + f.tag, ao);
        }
        const k = cols + 1;
        for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = first + i * k + j; idx.push(a, a + 1, a + k, a + k, a + 1, a + k + 1); }
      },
      // Tàu lá dài: hai nửa gập xuống quanh sống lá, uốn theo đường P.
      strip(cell, P, sideDir, width, { droop = 0.42, tint = [1, 1, 1], phase = 0 } = {}) {
        const [c, r, span] = CELL[cell], last = P.length - 1, dir = V(0, 0, 0), fc = V(0, 0, 0);
        for (const k of [1, -1]) {
          const first = pos.length / 3;
          P.forEach((q, i) => {
            const t = i / last, spine = 0.385 + 0.235 * t * t, reach = (k > 0 ? spine : 1 - spine) * width;
            dir.subVectors(P[Math.min(last, i + 1)], P[Math.max(0, i - 1)]).normalize();
            fc.crossVectors(sideDir, dir).normalize(); if (fc.y < 0) fc.negate();
            for (const e of [0, 1]) {
              p.copy(q).addScaledVector(sideDir, k * e * reach).addScaledVector(fc, -droop * e * reach);
              out.copy(fc).addScaledVector(sideDir, k * droop * 0.8).normalize();
              pos.push(p.x, p.y, p.z); nor.push(out.x, out.y, out.z); col.push(...tint); leaf.push(0.5 + 0.5 * t, 0.2 + 0.8 * e, phase + f.tag, 0.62 + 0.38 * t);
              uv.push((c + 0.015 + t * (span - 0.03)) / 4, 1 - (r + 0.012 + (spine - k * e * (k > 0 ? spine : 1 - spine)) * 0.976) / 4);
            }
          });
          for (let i = 0; i < last; i++) { const a = first + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
        }
      },
      build(parent, { cast = true } = {}) {
        if (!idx.length) return null;
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        g.setAttribute('aLeaf', new T.Float32BufferAttribute(leaf, 4));
        g.setIndex(idx);
        const m = new T.Mesh(g, leafMat);
        m.name = name; m.castShadow = cast; m.receiveShadow = true; m.userData.noRaycast = true;
        parent.add(m);
        return m;
      }
    };
    return f;
  }

  const near = Field('flora_near'), far = Field('flora_far');
  const wood = kit.Merger(), paint = kit.Batch('flora_paint');
  const NEAR = new T.Group(), FAR = new T.Group();
  NEAR.name = 'flora_near'; FAR.name = 'flora_far';

  // ---------------------------------------------------------------------------
  // CÀNH
  // ---------------------------------------------------------------------------
  function limb(group, pts, r0, r1, radial = 6, refine = 2) {
    const n = pts.length - 1;
    const g = forge.loft(pts.map((q, i) => { const r = r0 + (r1 - r0) * Math.pow(i / n, 0.8); return { p: q, w: r * 2, h: r * 2 }; }), radial, { refine, caps: false, uv: [Math.max(1, Math.round(r0 * 9)), 0.8], up: [0.13, 0.05, 1] });
    wood.add(group, bark, g);
  }
  // Thân có bạnh gốc, hơi nghiêng tự nhiên.
  function trunk(group, x, y, z, H, r, lean, radial = 10) {
    const at = t => [x + lean[0] * t * t, y + H * t, z + lean[1] * t * t];
    const g = forge.loft([
      { p: at(-0.04), w: r * 3.3, h: r * 3.0 }, { p: at(0.05), w: r * 2.55, h: r * 2.4 }, { p: at(0.20), w: r * 2.05, h: r * 2.0 },
      { p: at(0.60), w: r * 1.80, h: r * 1.80 }, { p: at(1.0), w: r * 1.55, h: r * 1.55 }
    ], radial, { refine: 2, caps: false, uv: [Math.max(2, Math.round(r * 9)), 0.8], up: [0.13, 0.05, 1] });
    // Múi gồ ở gốc
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const h = (P.getY(i) - y) / H; if (h > 0.28) continue;
      const a = Math.atan2(P.getZ(i) - z, P.getX(i) - x), k = 1 + 0.16 * Math.max(0, 1 - h / 0.28) * sin(a * 5 + x);
      P.setX(i, x + (P.getX(i) - x) * k); P.setZ(i, z + (P.getZ(i) - z) * k);
    }
    g.computeVertexNormals();
    wood.add(group, bark, g);
    return at(1);
  }

  const jitter = (rnd, k) => (rnd() - 0.5) * 2 * k;
  function tintOf(rnd, k = 1) {
    const l = 0.80 + rnd() * 0.34, w = rnd();
    return [l * (0.92 + w * 0.22) * k, l * k, l * (0.98 - w * 0.22) * k];
  }

  // Cụm lá quanh một đầu cành. flat = 0 (xòe đều) .. 1 (nằm ngang theo tầng)
  function cluster(F, cells, at, dir, n, size, { rnd, spread = 0.35, flat = 0.4, center, radius, sway = 1, tintK = 1 }) {
    const up = V(0, 0, 0), face = V(0, 0, 0), base = V(0, 0, 0), d = V(...dir).normalize();
    for (let i = 0; i < n; i++) {
      const a = rnd() * PI * 2, e = jitter(rnd, 1);
      up.set(cos(a), 0.10 + (1 - flat) * (0.25 + 0.7 * rnd()) + flat * 0.12 * e, sin(a)).addScaledVector(d, 0.85).normalize();
      face.set(jitter(rnd, 0.7 * (1 - flat) + 0.25), 1, jitter(rnd, 0.7 * (1 - flat) + 0.25));
      if (rnd() > flat) face.set(cos(a + PI / 2 + jitter(rnd, 0.9)), jitter(rnd, 0.6) + 0.25, sin(a + PI / 2 + jitter(rnd, 0.9)));
      face.normalize();
      base.set(at[0] + jitter(rnd, spread), at[1] + jitter(rnd, spread * 0.6), at[2] + jitter(rnd, spread)).addScaledVector(up, -size * 0.22);
      const s = size * (0.80 + rnd() * 0.42);
      const deep = base.clone().addScaledVector(up, s * 0.6).distanceTo(center) / radius;
      const ao = Math.max(0.12, Math.min(1, (deep - 0.25) * 1.45)) * (base.y < center.y ? 0.78 : 1);
      F.card(cells[Math.floor(rnd() * cells.length)], base, up, face, s, { tint: tintOf(rnd, tintK), ao, sway: sway * (0.6 + deep * 0.5), phase: rnd(), center, bend: 0.10 + rnd() * 0.16 });
    }
  }

  // ---------------------------------------------------------------------------
  // CÁC LOÀI
  // ---------------------------------------------------------------------------
  // Phượng vĩ: thân chẻ sớm, cành vươn ngang, tán dẹt rất rộng, chùm hoa đỏ trên đỉnh.
  function phuong(x, z, s = 1, seed = 1, { F = near, G = NEAR, bloom = 0.58 } = {}) {
    const rnd = mulberry(seed * 977 + 13), H = 1.95 * s, top = trunk(G, x, 0.1, z, H, 0.185 * s, [jitter(rnd, 0.28), jitter(rnd, 0.28)]);
    const center = V(x, H + 1.35 * s, z), R = 3.15 * s, limbs = 6, a0 = rnd() * 6;
    for (let i = 0; i < limbs; i++) {
      const a = a0 + i * PI * 2 / limbs + jitter(rnd, 0.22), L = (0.82 + rnd() * 0.28) * s, up = 1 + jitter(rnd, 0.12);
      const P = t => [top[0] + cos(a + t * 0.25) * L * (0.2 * t + 2.15 * t * t * 0.55 + t * 0.95), top[1] - 0.12 * s + (2.05 * t - 0.72 * t * t) * s * up, top[2] + sin(a + t * 0.25) * L * (0.2 * t + 2.15 * t * t * 0.55 + t * 0.95)];
      limb(G, [P(0), P(0.25), P(0.5), P(0.75), P(1)], 0.095 * s, 0.026 * s, 6, 2);
      for (const [t, len] of [[0.46, 0.95], [0.70, 1.05], [1, 0.75]]) for (const k of [-1, 1]) {
        const q = P(t), b = a + k * (0.62 + rnd() * 0.4), l = len * s * (0.8 + rnd() * 0.4), e = [q[0] + cos(b) * l, q[1] + (0.34 + rnd() * 0.22) * s, q[2] + sin(b) * l];
        limb(G, [q, [q[0] + cos(b) * l * 0.5, q[1] + 0.12 * s, q[2] + sin(b) * l * 0.5], e], 0.036 * s, 0.011 * s, 4, 1);
        const dir = [cos(b), 0.35, sin(b)];
        cluster(F, ['phuong'], e, dir, many(5), 1.12 * s, { rnd, spread: 0.36 * s, flat: 0.72, center, radius: R });
        cluster(F, rnd() < bloom ? ['phuongRed'] : ['phuong', 'phuongRed', 'phuong'], [e[0], e[1] + 0.16 * s, e[2]], dir, many(3), 1.05 * s, { rnd, spread: 0.30 * s, flat: 0.62, center, radius: R });
      }
      cluster(F, ['phuong'], P(0.62), [cos(a), 0.8, sin(a)], many(4), 1.10 * s, { rnd, spread: 0.42 * s, flat: 0.7, center, radius: R });
    }
    cluster(F, ['phuong', 'phuong', 'phuongRed'], [top[0], H + 1.45 * s, top[2]], [0, 1, 0], many(12), 1.15 * s, { rnd, spread: 0.75 * s, flat: 0.7, center, radius: R });
  }

  // Bàng: thân thẳng, cành mọc vòng thành từng tầng ngang.
  function bang(x, z, s = 1, seed = 1, { F = near, G = NEAR } = {}) {
    const rnd = mulberry(seed * 1291 + 7), H = 4.6 * s, lean = [jitter(rnd, 0.18), jitter(rnd, 0.18)];
    trunk(G, x, 0.1, z, H, 0.165 * s, lean);
    const center = V(x + lean[0] * 0.7, 3.75 * s, z + lean[1] * 0.7), R = 2.65 * s;
    [[2.35, 2.25, 6], [3.30, 1.85, 6], [4.10, 1.30, 5], [4.70, 0.70, 4]].forEach(([h, L, n], tier) => {
      const a0 = rnd() * 6, t = Math.min(1, h * s / H), cx = x + lean[0] * t * t, cz = z + lean[1] * t * t;
      for (let i = 0; i < n; i++) {
        const a = a0 + i * PI * 2 / n + jitter(rnd, 0.16), l = L * s * (0.86 + rnd() * 0.28), y0 = h * s + 0.1;
        const P = q => [cx + cos(a) * l * q, y0 + (0.10 + 0.34 * q * q) * s, cz + sin(a) * l * q];
        limb(G, [[cx, y0 - 0.05, cz], P(0.4), P(0.75), P(1)], (0.062 - tier * 0.009) * s, 0.014 * s, 5, 1);
        for (const [q, m] of [[0.45, 3], [0.74, 5], [1, 6]]) cluster(F, rnd() < 0.10 ? ['bang', 'yellow'] : ['bang'], P(q), [cos(a), 0.55, sin(a)], many(m), 0.92 * s, { rnd, spread: 0.30 * s, flat: 0.62, center, radius: R });
      }
    });
    cluster(F, ['bang'], [center.x, 5.0 * s, center.z], [0, 1, 0], many(8), 0.95 * s, { rnd, spread: 0.35 * s, flat: 0.3, center, radius: R });
  }

  // Cây tán tròn (xà cừ, bằng lăng). lod < 1 cho cây ở xa.
  function broad(x, z, s = 1, seed = 1, { F = near, G = NEAR, lod = 1, light = false, y = 0, tall = 1 } = {}) {
    const rnd = mulberry(seed * 733 + 5), H = 2.25 * s * tall, top = trunk(G, x, y + (lod < 1 ? 0 : 0.1), z, H, 0.17 * s, [jitter(rnd, 0.3), jitter(rnd, 0.3)], lod < 1 ? 7 : 10);
    // Cây cao sân sau: cành mọc rải dọc nửa trên thân, tán thuôn và thưa thay vì xoè như nấm
    const spire = tall > 1.5, n = lod < 1 ? 5 : 7, a0 = rnd() * 6;
    const center = V(top[0], y + H * (spire ? 0.92 : 1) + (spire ? 0.6 : 1.55) * s, top[2]), R = (spire ? 2.7 : 2.05) * s;
    const cells = light ? ['broadLight', 'broadLight', 'hedge'] : ['broad', 'broad', 'broadLight'];
    const size = (lod < 1 ? 1.55 : 1.02) * s;
    for (let i = 0; i <= n; i++) {
      const lead = i === n, up = spire && !lead ? 0.54 + 0.42 * i / (n - 1) : 1, a = a0 + i * (spire ? 2.4 : PI * 2 / n) + jitter(rnd, 0.25);
      const out = lead ? 0.15 : spire ? 1.30 - 0.55 * (up - 0.54) / 0.42 + rnd() * 0.35 : 0.95 + rnd() * 0.35, rise = lead ? (spire ? 2.1 : 2.35) : spire ? 0.75 + rnd() * 0.5 : 1.05 + rnd() * 0.75;
      const O = [x + (top[0] - x) * up, top[1] - H * (1 - up), z + (top[2] - z) * up];
      const E = [O[0] + cos(a) * out * s, O[1] + rise * s, O[2] + sin(a) * out * s];
      limb(G, [[O[0], O[1] - 0.18 * s, O[2]], [O[0] + cos(a) * out * 0.42 * s, O[1] + rise * 0.38 * s, O[2] + sin(a) * out * 0.42 * s], E], 0.080 * s, 0.026 * s, lod < 1 ? 4 : 6, lod < 1 ? 1 : 2);
      const subs = lod < 1 ? 2 : 4;
      for (let k = 0; k < subs; k++) {
        const b = a + (k / subs) * PI * 2 + jitter(rnd, 0.5), l = (0.62 + rnd() * 0.34) * s, q = [E[0] + cos(b) * l, E[1] + (0.05 + rnd() * 0.55) * s, E[2] + sin(b) * l];
        if (lod >= 1) limb(G, [E, [(E[0] + q[0]) / 2, (E[1] + q[1]) / 2 + 0.06 * s, (E[2] + q[2]) / 2], q], 0.027 * s, 0.009 * s, 4, 1);
        const d = [q[0] - center.x, q[1] - center.y + 0.3 * s, q[2] - center.z];
        cluster(F, cells, q, d, lod < 1 ? many(5) : many(7), size, { rnd, spread: 0.38 * s, flat: 0.32, center, radius: R });
      }
      cluster(F, cells, E, [cos(a), 0.6, sin(a)], lod < 1 ? many(2) : many(4), size, { rnd, spread: 0.3 * s, flat: 0.3, center, radius: R });
    }
  }

  // Cây cắt tỉa hình nấm cạnh sân khấu.
  function dome(x, z, s = 1, seed = 1) {
    const rnd = mulberry(seed * 389 + 3), H = 1.95 * s, top = trunk(NEAR, x, 0.1, z, H, 0.135 * s, [jitter(rnd, 0.12), jitter(rnd, 0.12)]);
    const c = V(top[0], H + 0.42 * s, top[2]), RX = 1.72 * s, RY = 1.02 * s, up = V(0, 0, 0), face = V(0, 0, 0), base = V(0, 0, 0);
    for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.3; limb(NEAR, [[top[0], top[1] - 0.1, top[2]], [top[0] + cos(a) * 0.5 * s, H + 0.35 * s, top[2] + sin(a) * 0.5 * s], [top[0] + cos(a) * 1.15 * s, H + 0.52 * s, top[2] + sin(a) * 1.15 * s]], 0.055 * s, 0.016 * s, 5, 1); }
    paint.add(kit.S.ball(1, 16, 10), 0x2f4a22, { p: [c.x, c.y + 0.24 * s, c.z], s: [RX * 0.70, RY * 0.46, RX * 0.70], rough: 1 });
    // Tán dưới: lá úp xuống, tối dần về phía thân
    const under = many(120);
    for (let i = 0; i < under; i++) {
      const q = Math.sqrt((i + 0.5) / under), a = i * 2.39996, ca = cos(a), sa = sin(a), sz = (0.52 + rnd() * 0.22) * s;
      up.set(ca, -0.22 + jitter(rnd, 0.25), sa).normalize(); face.set(ca * 0.25, -1, sa * 0.25).normalize();
      base.set(c.x + ca * q * RX * 0.90, c.y - (0.02 + 0.10 * (1 - q)) * s + jitter(rnd, 0.05), c.z + sa * q * RX * 0.90).addScaledVector(up, -sz * 0.6);
      near.card(i % 2 ? 'hedge' : 'broad', base, up, face, sz, { tint: tintOf(rnd, 0.92), ao: 0.34 + 0.34 * q, sway: 0.4, phase: rnd(), center: V(c.x, c.y + 0.5 * s, c.z), bend: 0.1 });
    }
    const n = many(320);
    for (let i = 0; i < n; i++) {
      const v = 1 - (i + 0.5) / n * 1.28, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - Math.min(1, v * v)));
      face.set(cos(a) * r / RX, v / RY, sin(a) * r / RX).normalize();
      base.set(c.x + cos(a) * r * RX, c.y + Math.max(-0.10, v) * RY, c.z + sin(a) * r * RX);
      up.set(-sin(a) * jitter(rnd, 1), 0.7 + rnd(), cos(a) * jitter(rnd, 1)).addScaledVector(face, 0.55 + rnd() * 0.5).normalize();
      const sz = (0.50 + rnd() * 0.24) * s;
      base.addScaledVector(up, -sz * 0.5);
      near.card(i % 3 ? 'hedge' : 'broad', base, up, face, sz, { tint: tintOf(rnd, 0.95), ao: v < 0 ? 0.45 : 0.72 + rnd() * 0.28, sway: 0.5, phase: rnd(), center: c, bend: 0.12 });
    }
  }

  // Tùng tháp: nón dày, ngọn nhọn.
  function cypress(x, y, z, H = 3.4, R = 0.72, seed = 1) {
    const rnd = mulberry(seed * 211 + 9), up = V(0, 0, 0), face = V(0, 0, 0), base = V(0, 0, 0), c = V(x, y + H * 0.42, z);
    const radius = t => R * Math.pow(1 - t, 0.72) * (0.72 + 0.28 * Math.min(1, t * 7));
    wood.add(NEAR, bark, new T.CylinderGeometry(0.05, 0.07, 0.5, 7).translate(x, y + 0.22, z));
    paint.add(forge.lathe([[0, H * 0.05], [radius(0.05) * 0.72, H * 0.07], [radius(0.3) * 0.70, H * 0.3], [radius(0.6) * 0.66, H * 0.6], [0, H * 0.93]], 12, { axis: 'y', hard: false }), 0x203417, { p: [x, y, z], rough: 1 });
    const n = many(Math.round(130 + 150 * H / 3.4));
    for (let i = 0; i < n; i++) {
      const t = Math.pow((i + rnd() * 0.8) / n, 1.12), a = i * 2.39996 + jitter(rnd, 0.3), r = radius(t);
      const sz = (0.50 - 0.20 * t + rnd() * 0.12) * (0.42 + R * 0.72) * (H / 3.4) ** 0.35;
      face.set(cos(a), 0.12, sin(a)).normalize();
      up.set(cos(a) * 0.20, 1, sin(a) * 0.20).addScaledVector(V(-sin(a), 0, cos(a)), jitter(rnd, 0.22)).normalize();
      base.set(x + cos(a) * r * 0.80, y + H * (0.03 + t * 0.90) - sz * 0.10, z + sin(a) * r * 0.80);
      near.card(rnd() < 0.5 ? 'cypress' : 'cypress2', base, up, face, sz, { tint: tintOf(rnd, 0.92).map(k => k * 0.74), ao: 0.55 + rnd() * 0.45, sway: t * 0.7, phase: rnd(), center: V(x, base.y, z), lift: 0.4, round: 0.62, bend: -0.10 });
    }
    near.card('cypress', V(x, y + H * 0.84, z), V(0, 1, 0), V(1, 0, 0.3).normalize(), 0.42 * (0.4 + R * 0.7), { w: 0.5, tint: [0.74, 0.74, 0.74], sway: 1, phase: 0.3, center: c });
    near.card('cypress2', V(x, y + H * 0.84, z), V(0, 1, 0), V(-0.3, 0, 1).normalize(), 0.42 * (0.4 + R * 0.7), { w: 0.5, tint: [0.74, 0.74, 0.74], sway: 1, phase: 0.3, center: c });
  }

  // Bụi cây / hoa: khối elip bọc thẻ lá.
  function bush(x, y, z, [rx, ry, rz], cells, { n = 26, size = 0.42, seed = 1, F = near, core = 0x2f4a22, top = 0.15, sway = 0.35 } = {}) {
    const rnd = mulberry(seed * 517 + 21), c = V(x, y, z), up = V(0, 0, 0), face = V(0, 0, 0), base = V(0, 0, 0);
    if (core !== null) paint.add(kit.S.ball(1, 9, 6), core, { p: [x, y - ry * 0.14, z], s: [rx * 0.56, ry * 0.60, rz * 0.56], rough: 1 });
    const outer = many(n), count = outer + Math.round(outer * 0.6);
    for (let i = 0; i < count; i++) {
      const deep = i >= outer, k = deep ? (i - outer + 0.5) / (count - outer) : (i + 0.5) / outer, q = deep ? 0.66 : 1;
      const v = 1 - k * (1 + 0.55), a = i * 2.39996 + jitter(rnd, 0.25), r = Math.sqrt(Math.max(0.02, 1 - v * v));
      face.set(cos(a) * r / rx, v / ry + top, sin(a) * r / rz).normalize();
      up.set(jitter(rnd, 0.7), 0.75, jitter(rnd, 0.7)).addScaledVector(face, 0.85).normalize();
      const s = size * (0.78 + rnd() * 0.45);
      base.set(x + cos(a) * r * rx * q, y + v * ry * q, z + sin(a) * r * rz * q).addScaledVector(up, -s * 0.45);
      F.card(cells[deep ? cells.length - 1 : Math.floor(rnd() * cells.length)], base, up, face, s, { tint: tintOf(rnd), ao: (0.45 + 0.55 * Math.max(0, Math.min(1, v + 0.55))) * (deep ? 0.62 : 1), sway, phase: rnd(), center: c });
    }
  }
  // Hàng rào cây cắt phẳng dọc một đoạn thẳng.
  function hedge(a, b, h, w, cells = ['hedge', 'broad'], { y = 0, seed = 1, size = 0.40, per = 26, F = near } = {}) {
    const rnd = mulberry(seed * 149 + 2), dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, n = many(Math.round(L * per));
    paint.add(kit.S.box(1, 1, 1), 0x263c1c, { p: [(a[0] + b[0]) / 2, y + h * 0.44, (a[1] + b[1]) / 2], r: [0, Math.atan2(-uz, ux), 0], s: [L * 0.98, h * 0.80, w * 0.72], rough: 1 });
    const up = V(0, 0, 0), face = V(0, 0, 0), base = V(0, 0, 0), c = V(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const t = rnd(), q = rnd(), side = q < 0.42 ? 0 : q < 0.71 ? 1 : -1;
      const px = a[0] + dx * t, pz = a[1] + dz * t, off = side ? side * w * 0.42 : jitter(rnd, w * 0.42), ly = side ? h * (0.12 + rnd() * 0.80) : h * 0.92;
      face.set(-uz * side, side ? 0.25 : 1, ux * side).normalize();
      up.set(jitter(rnd, 0.8), 0.9, jitter(rnd, 0.8)).addScaledVector(face, 0.7).normalize();
      const s = size * (0.8 + rnd() * 0.4);
      base.set(px - uz * off, y + ly, pz + ux * off).addScaledVector(up, -s * 0.45);
      c.set(px, y + h * 0.3, pz);
      F.card(cells[Math.floor(rnd() * cells.length)], base, up, face, s, { tint: tintOf(rnd), ao: side ? 0.35 + ly / h * 0.6 : 1, sway: 0.18, phase: rnd(), center: c });
    }
  }

  // Cau vua: thân xám bụng phình, bẹ xanh, 15 tàu lá rủ.
  function royalPalm(x, z, H = 6.8, seed = 1) {
    const rnd = mulberry(seed * 87 + 4);
    paint.add(forge.lathe([[0.30, 0, 1], [0.265, 0.18, 1], [0.205, 0.8, 1], [0.215, H * 0.35, 1], [0.225, H * 0.55, 1], [0.165, H * 0.86, 1], [0.135, H, 1]], 14, { axis: 'y', hard: false }), 0xb3aea0, { p: [x, 0.02, z], rough: 0.88 });
    for (let i = 0; i < 24; i++) { const t = (i + 0.6) / 24; paint.add(kit.S.torus(0.216 - 0.055 * t, 0.0065, 14, 4), 0x8b8678, { p: [x, H * t, z], r: [PI / 2, 0, 0], rough: 0.95 }); }
    paint.add(forge.lathe([[0.135, 0, 1], [0.150, 0.10, 1], [0.125, 0.75, 1], [0.060, 1.18, 1], [0.0, 1.22]], 14, { axis: 'y', hard: false }), 0x6f9a48, { p: [x, H, z], rough: 0.5 });
    for (let i = 0; i < 15; i++) {
      const a = i * 2.39996, L = 2.45 + rnd() * 0.4, seg = 6, P = [];
      let e = 1.18 - (i / 15) * 1.30, q = V(x + cos(a) * 0.05, H + 1.02, z + sin(a) * 0.05);
      for (let j = 0; j <= seg; j++) { P.push(q); q = q.clone().add(V(cos(a) * cos(e), sin(e), sin(a) * cos(e)).multiplyScalar(L / seg)); e -= 0.27 + j * 0.05; }
      near.strip('palm', P, V(-sin(a), 0, cos(a)), 1.05, { tint: tintOf(rnd, 1.05), phase: rnd() });
    }
    paint.rod([x, H + 1.15, z], [x + 0.03, H + 2.0, z], 0.02, 0x86a94e, { r2: 0.004 });
  }

  // Khóm tre ven ruộng. ink: batch nhận thân tre
  function bamboo(x, z, s = 1, seed = 1, F = far, ink = paint) {
    const rnd = mulberry(seed * 61 + 3), c = V(x, 3.2 * s, z);
    for (let i = 0; i < 7; i++) {
      const a = rnd() * 6.28, L = (0.5 + rnd() * 0.9) * s, H = (4.2 + rnd() * 1.6) * s, bx = x + jitter(rnd, 0.35), bz = z + jitter(rnd, 0.35);
      const P = t => [bx + cos(a) * L * t * t * 1.5, H * (t - 0.12 * t * t), bz + sin(a) * L * t * t * 1.5];
      ink.tube([P(0), P(0.35), P(0.7), P(1)], 0.034 * s, 0x7d9a45, { seg: 5, n: 5, rough: 0.6 });
      for (const t of [0.45, 0.62, 0.78, 0.92, 1]) cluster(F, ['bamboo'], P(t), [cos(a), 0.3, sin(a)], 2, 1.35 * s, { rnd, spread: 0.3 * s, flat: 0.35, center: c, radius: 2.4 * s });
    }
  }

  // Bụi cỏ + hoa dại: thẻ chéo cắm đất.
  function tuft(x, y, z, size, { cell = 'grass', seed = 1, F = near, cards = 3 } = {}) {
    const rnd = mulberry(seed * 41 + 1), up = V(0, 1, 0);
    for (let i = 0; i < cards; i++) {
      const a = rnd() * PI + i * PI / cards;
      up.set(jitter(rnd, 0.16), 1, jitter(rnd, 0.16)).normalize();
      F.card(cell, V(x + jitter(rnd, size * 0.2), y - size * 0.06, z + jitter(rnd, size * 0.2)), up, V(cos(a), 0, sin(a)), size * (0.85 + rnd() * 0.3), { w: 1.15, tint: tintOf(rnd, 1.05), ao: 0.85, sway: 0.12, phase: rnd(), center: null, round: 0.8, rows: 1 });
    }
  }

  // Chậu cây: chậu đất nung / men xanh.
  function pot(x, y, z, r, cells, { seed = 1, h = 1, size = 0.34, n = 20, glaze = 0xa4552f, bushScale = 1.15 } = {}) {
    const H = 0.95 * r * 1.5 * h;
    paint.add(forge.lathe([[0, 0.0], [r * 0.62, 0.0, 1], [r * 0.70, H * 0.08, 1], [r * 0.95, H * 0.72, 1], [r * 0.98, H * 0.84, 1], [r * 1.10, H * 0.88], [r * 1.10, H], [r * 0.92, H], [r * 0.88, H * 0.88], [0, H * 0.88]], 18, { axis: 'y' }), glaze, { p: [x, y, z], rough: glaze === 0xa4552f ? 0.85 : 0.22 });
    paint.add(kit.S.cyl(r * 0.90, 0.02, 14), 0x3b2c20, { p: [x, y + H * 0.90, z], rough: 1 });
    bush(x, y + H * 0.95 + r * bushScale * 0.72, z, [r * bushScale, r * bushScale * 0.92, r * bushScale], cells, { n, size, seed });
    return H;
  }

  // Hoa giấy uốn thế trong chậu đá bát giác.
  function bonsai(x, y, z, { s = 1, seed = 1, cells = ['pink', 'white', 'pink', 'broadLight'], stone = 0x5d6b66 } = {}) {
    const rnd = mulberry(seed * 313 + 5), R = 0.40 * s, H = 0.48 * s;
    const body = forge.lathe([[0, 0.055 * s], [R * 0.60, 0.055 * s], [R * 0.66, 0.085 * s], [R * 0.97, H * 0.78], [R, H * 0.84], [R * 1.13, H * 0.87], [R * 1.13, H], [R * 0.96, H], [R * 0.93, H * 0.90], [0, H * 0.90]], 8, { axis: 'y' }).toNonIndexed();
    body.computeVertexNormals();
    paint.add(body, stone, { p: [x, y, z], rough: 0.46 }).add(kit.S.cyl(R * 0.92, 0.02, 8), 0x3b2c20, { p: [x, y + H * 0.905, z], rough: 1 });
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * PI / 4, m = R * 0.80 * cos(PI / 8), tilt = -0.30;
      paint.at([x + sin(a) * m, y + H * 0.45, z + cos(a) * m], [0, a, 0], s, () => {
        paint.box(0.17, 0.17, 0.010, 0x47544f, 0, 0, 0.012, { r: [-tilt, 0, 0], rough: 0.5 }).box(0.105, 0.105, 0.014, 0xb39a52, 0, 0, 0.014, { r: [-tilt, 0, PI / 4], rough: 0.5 }).box(0.060, 0.060, 0.018, 0x47544f, 0, 0, 0.014, { r: [-tilt, 0, PI / 4], rough: 0.5 });
      });
      if (i % 2) paint.box(0.11 * s, 0.06 * s, 0.07 * s, stone, x + sin(a) * R * 0.58, y + 0.03 * s, z + cos(a) * R * 0.58, { r: [0, a, 0], rough: 0.5 });
    }
    const at = (px, py, pz) => [x + px * s, y + H * 0.88 + py * s, z + pz * s];
    limb(NEAR, [at(0, 0, 0), at(0.075, 0.17, 0.02), at(-0.045, 0.36, 0.045), at(0.03, 0.56, -0.02), at(0, 0.74, 0)], 0.062 * s, 0.030 * s, 8, 2);
    for (const [px, py, pz, r] of [[0.34, 0.80, 0.06, 0.25], [-0.32, 0.86, 0.10, 0.25], [0.05, 0.84, -0.32, 0.24], [0.02, 0.82, 0.34, 0.24], [0, 1.12, 0, 0.30]]) {
      limb(NEAR, [at(0, 0.60, 0), at(px * 0.5, 0.70 + (py - 0.8) * 0.4, pz * 0.5), at(px, py, pz)], 0.026 * s, 0.010 * s, 5, 1);
      bush(...at(px, py + 0.06, pz), [r * s, r * 0.78 * s, r * s], cells, { n: 30, size: 0.23 * s, seed: Math.floor(rnd() * 900), core: null });
    }
  }

  // Bồn cây vuông xây gạch, đất và cỏ hoa bên trong.
  function planter(x, z, { half = 0.78, seed = 1, brick, cap } = {}) {
    const t = 0.13, y = 0.17;
    for (const k of [-1, 1]) {
      wood.add(NEAR, brick, new T.BoxGeometry(half * 2, 0.34, t).translate(x, y, z + k * (half - t / 2)));
      wood.add(NEAR, brick, new T.BoxGeometry(t, 0.34, half * 2 - t * 2).translate(x + k * (half - t / 2), y, z));
      wood.add(NEAR, cap, new T.BoxGeometry(half * 2 + 0.05, 0.045, t + 0.05).translate(x, 0.36, z + k * (half - t / 2)));
      wood.add(NEAR, cap, new T.BoxGeometry(t + 0.05, 0.045, half * 2 - t * 2 - 0.05).translate(x + k * (half - t / 2), 0.36, z));
    }
    paint.box(half * 2 - t * 2, 0.02, half * 2 - t * 2, 0x46352a, x, 0.27, z, { rough: 1 });
    const rnd = mulberry(seed * 19 + 77);
    for (let i = 0; i < many(12); i++) {
      const a = i * 2.4 + jitter(rnd, 0.3), r = (0.34 + rnd() * 0.22) * half / 0.78;
      tuft(x + cos(a) * r, 0.27, z + sin(a) * r, 0.30 + rnd() * 0.10, { seed: seed * 40 + i, cell: rnd() < 0.24 ? 'daisy' : 'grass', cards: 2 });
    }
  }

  // Lô cây riêng của từng khu ngoài trường: lá và thân tách theo khu để cắt theo khung nhìn
  const plots = [];
  function plot(name, { cast = false } = {}) { const p = { F: Field('leaf_' + name), G: new T.Group(), cast }; p.G.name = 'trees_' + name; plots.push(p); return p; }

  function build(scene) {
    scene.add(NEAR, FAR);
    near.build(NEAR, { cast: true });
    far.build(FAR, { cast: false });
    for (const { F, G, cast } of plots) { scene.add(G); F.build(G, { cast }); }
    wood.flush();
    for (const g of [FAR, ...plots.filter(p => !p.cast).map(p => p.G)]) for (const m of g.children) m.castShadow = false;
    paint.build(NEAR, { cast: true });
    return { near: NEAR, far: FAR, cards: near.count / 4 + far.count / 4 };
  }

  return { phuong, bang, broad, dome, cypress, bush, hedge, royalPalm, bamboo, tuft, pot, bonsai, planter, plot, build, leafMat, NEAR, FAR, far, near, paint };
}
