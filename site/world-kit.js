// =============================================================================
// WORLD KIT - nền dựng cảnh quanh trường
//   worldUV    : UV theo mét thật ngoài đời -> vân tường/sàn không bao giờ bị kéo giãn
//   paint      : 1 vật liệu sơn duy nhất, màu + độ nhám + kim loại + phát sáng nằm ở đỉnh
//   Batch      : gom hàng trăm chi tiết vào đúng 1 draw call
//   SignAtlas  : mọi biển chữ dùng chung 1 texture, ăn sáng như vật thật
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';
import { SANS } from '/type.js';
import { weldAs, weldOf, weldLike, indexArray } from '/weld.js';

const UV_SLOTS = ['MAP', 'NORMALMAP', 'BUMPMAP', 'ROUGHNESSMAP', 'METALNESSMAP'];
const UV_NAMES = { MAP: 'vMapUv', NORMALMAP: 'vNormalMapUv', BUMPMAP: 'vBumpMapUv', ROUGHNESSMAP: 'vRoughnessMapUv', METALNESSMAP: 'vMetalnessMapUv' };

// u, v: số lần lặp trên 1 mét của mặt đứng; floor: trên mặt nằm ngang.
export function worldUV(material, { u = 0.4, v = u, floor = u } = {}) {
  const tile = { value: { x: u, y: v, z: floor } };
  return chainOnBeforeCompile(material, 'world-uv-v1', shader => {
    shader.uniforms.uWorldTile = tile;
    shader.vertexShader = 'uniform vec3 uWorldTile;\n' + shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
{
  mat4 wuM = modelMatrix;
  #ifdef USE_INSTANCING
  wuM = modelMatrix * instanceMatrix;
  #endif
  vec3 wuP = (wuM * vec4(position, 1.0)).xyz;
  vec3 wuN = mat3(wuM) * normal;
  vec3 wuA = abs(wuN);
  vec2 wuV = wuA.y > max(wuA.x, wuA.z)
    ? wuP.xz * uWorldTile.z
    : (wuA.x > wuA.z ? vec2(-sign(wuN.x) * wuP.z, wuP.y) : vec2(sign(wuN.z) * wuP.x, wuP.y)) * uWorldTile.xy;
${UV_SLOTS.map(s => `  #ifdef USE_${s}\n  ${UV_NAMES[s]} = wuV;\n  #endif`).join('\n')}
}`);
  });
}

export function createWorldKit(T, forge, { night = { value: 0 }, finish = null, clear = null } = {}) {
  const { V } = forge;

  // ---------------------------------------------------------------------------
  // SƠN: MeshStandard + thuộc tính đỉnh aPbr = (nhám, kim loại, phát sáng ban đêm)
  // ---------------------------------------------------------------------------
  function paintMaterial(params = {}) {
    const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...params });
    mat.name = 'world_paint';
    // Lớp hoàn thiện chung (GI, phong hóa) phải gắn trước để giữ đúng thứ tự chèn mã.
    finish?.(mat);
    chainOnBeforeCompile(mat, 'world-paint-v3', shader => {
      shader.uniforms.uPaintNight = night;
      shader.vertexShader = 'attribute vec4 aPbr;\nvarying vec3 vPbr;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvPbr = aPbr.xyz;');
      shader.fragmentShader = 'varying vec3 vPbr;\nuniform float uPaintNight;\n' + shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;')
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vPbr.y;
#ifndef USE_ENVMAP
metalnessFactor *= .26;      // mức Nhẹ không có gì để phản chiếu, kim loại nguyên chất sẽ đen thui
#endif`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vPbr.z * 4.0 * uPaintNight;');
    });
    clear?.sinkable(mat, 'aPbr.w * 255.0', '');
    return mat;
  }
  const paint = paintMaterial();

  const _q = new T.Quaternion(), _e = new T.Euler(), _c = new T.Color(), _n = new T.Matrix3();
  const place = (p, r, s) => {
    const sc = s === undefined ? V(1, 1, 1) : typeof s === 'number' ? V(s, s, s) : V(...s);
    return new T.Matrix4().compose(p ? V(...p) : V(0, 0, 0), _q.setFromEuler(r ? _e.set(...r) : _e.set(0, 0, 0)), sc);
  };

  const cache = new Map();
  const shape = (key, make) => {
    if (!cache.has(key)) { const g = make(); cache.set(key, g.index ? g.toNonIndexed() : g); }
    return cache.get(key);
  };
  // Hộp là hình gặp nhiều nhất: chép từ một khuôn rồi chỉnh kích thước, khỏi dựng và dò đỉnh trùng lại từ đầu
  const mold = new T.BoxGeometry(2, 2, 2).toNonIndexed(), moldWeld = weldOf(mold, [[mold.attributes.position.array, 3], [mold.attributes.normal.array, 3], [mold.attributes.uv.array, 2]]);
  function box(w, h, d) {
    if (!(w > 0 && h > 0 && d > 0)) return new T.BoxGeometry(w, h, d);
    const g = new T.BufferGeometry(), sign = mold.attributes.position.array, at = new Float32Array(sign.length), x = w / 2, y = h / 2, z = d / 2;
    for (let i = 0; i < at.length; i += 3) { at[i] = sign[i] * x; at[i + 1] = sign[i + 1] * y; at[i + 2] = sign[i + 2] * z; }
    g.setAttribute('position', new T.BufferAttribute(at, 3)); g.setAttribute('normal', mold.attributes.normal); g.setAttribute('uv', mold.attributes.uv); g.groups = mold.groups;
    weldAs(g, moldWeld);
    return g;
  }
  const S = {
    box: (w, h, d) => shape(`b${w},${h},${d}`, () => box(w, h, d)),
    rbox: (w, h, d, r = 0.02, seg = 1) => shape(`r${w},${h},${d},${r},${seg}`, () => forge.rbox(w, h, d, r, seg)),
    cyl: (r, h, n = 10, r2 = r, open = false) => shape(`c${r},${h},${n},${r2},${open}`, () => new T.CylinderGeometry(r2, r, h, n, 1, open)),
    ball: (r, a = 12, b = 8) => shape(`s${r},${a},${b}`, () => new T.SphereGeometry(r, a, b)),
    cone: (r, h, n = 10) => shape(`k${r},${h},${n}`, () => new T.ConeGeometry(r, h, n)),
    torus: (R, r, a = 20, b = 6, arc = Math.PI * 2) => shape(`t${R},${r},${a},${b},${arc}`, () => new T.TorusGeometry(R, r, b, a, arc)),
    plane: (w, h) => shape(`p${w},${h}`, () => new T.PlaneGeometry(w, h))
  };

  // Mảng số trần của một thuộc tính đỉnh; kiểu nén hoặc đan xen thì bung ra trước
  const plain = (a, n) => {
    if (a.array instanceof Float32Array && a.itemSize === n && !a.isInterleavedBufferAttribute) return a.array;
    const out = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) out[i * n + j] = a.getComponent(i, j);
    return out;
  };

  // Gom chi tiết: mỗi lần add nhận geometry + màu; build() trả về 1 mesh duy nhất.
  function Batch(name = 'batch') {
    const parts = [];
    let count = 0, stack = [new T.Matrix4()];
    const top = () => stack[stack.length - 1];
    const b = {
      name,
      tag: 0, // số nhà (view-clear.js), 0 = vật đứng yên
      // shade(x, y, z, nx, ny, nz, màu tuyến tính, u, v): tô riêng từng đỉnh, trả về [r, g, b]
      add(geo, hex, { p, r, s, m, rough = 0.72, metal = 0, glow = 0, flip = false, shade = null } = {}) {
        const mat = new T.Matrix4().multiplyMatrices(top(), m || place(p, r, s));
        parts.push({ g: geo, mat, c: _c.setHex(hex).toArray(), rough, metal, glow, flip, shade, tag: b.tag });
        count += geo.index?.count ?? geo.attributes.position.count;
        return b;
      },
      box: (w, h, d, hex, x = 0, y = 0, z = 0, o = {}) => b.add(S.box(w, h, d), hex, { p: [x, y, z], ...o }),
      rbox: (w, h, d, rad, hex, x = 0, y = 0, z = 0, o = {}) => b.add(S.rbox(w, h, d, rad, o.seg ?? 1), hex, { p: [x, y, z], ...o }),
      cyl: (rad, h, hex, x = 0, y = 0, z = 0, o = {}) => b.add(S.cyl(rad, h, o.n ?? 10, o.r2 ?? rad), hex, { p: [x, y, z], ...o }),
      ball: (rad, hex, x = 0, y = 0, z = 0, o = {}) => b.add(S.ball(rad, o.a ?? 12, o.b ?? 8), hex, { p: [x, y, z], ...o }),
      rod(a, c, rad, hex, o = {}) { return b.add(forge.rod(a, c, rad, o.n ?? 6, o.r2 ?? rad), hex, o); },
      tube(pts, rad, hex, o = {}) { return b.add(forge.tube(pts, rad, o.seg ?? pts.length * 5, o.n ?? 6, o.closed ?? false), hex, o); },
      at(p, r, s, fn) {
        stack.push(new T.Matrix4().multiplyMatrices(top(), place(p, r, s)));
        fn(b); stack.pop();
        return b;
      },
      get empty() { return !parts.length; },
      get tris() { return count / 3; },
      geometry() {
        // Mỗi hình góp vào chỉ tính những đỉnh khác nhau, tam giác trỏ tới bằng chỉ mục
        let total = 0;
        const all = parts.map(part => {
          const at = part.g.attributes, P = plain(at.position, 3), N = plain(at.normal, 3), U = at.uv ? plain(at.uv, 2) : null;
          const W = weldOf(part.g, U ? [[P, 3], [N, 3], [U, 2]] : [[P, 3], [N, 3]]);
          total += W.vertices;
          return { ...part, P, N, U, W };
        });
        const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
        const col = new Uint16Array(total * 4), pbr = new Uint8Array(total * 4), index = indexArray(count, total);
        let o = 0, t = 0;
        for (const { P, N, U, W: { first, vertices: n, index: ix, count: corners }, mat, c, rough, metal, glow, flip, shade, tag } of all) {
          const [a0, a1, a2, , a4, a5, a6, , a8, a9, a10, , a12, a13, a14] = mat.elements, [b0, b1, b2, b3, b4, b5, b6, b7, b8] = _n.getNormalMatrix(mat).elements;
          // Ma trận lật gương phải đảo chiều tam giác để không mất mặt; flip = mặt trong của tấm mỏng.
          const swap = mat.determinant() < 0 !== flip, s = flip ? -1 : 1;
          const p0 = Math.round(rough * 255), p1 = Math.round(metal * 255), p2 = Math.round(Math.min(1, glow / 4) * 255);
          for (let i = 0; i < corners; i += 3) {
            index[t + i] = o + ix[swap ? i + 2 : i]; index[t + i + 1] = o + ix[i + 1]; index[t + i + 2] = o + ix[swap ? i : i + 2];
          }
          for (let i = 0; i < n; i++) {
            const j = first ? first[i] : i, k = o + i, k3 = k * 3, k4 = k * 4, j3 = j * 3;
            const x = P[j3], y = P[j3 + 1], z = P[j3 + 2], u = N[j3], v = N[j3 + 1], w = N[j3 + 2];
            pos[k3] = a0 * x + a4 * y + a8 * z + a12; pos[k3 + 1] = a1 * x + a5 * y + a9 * z + a13; pos[k3 + 2] = a2 * x + a6 * y + a10 * z + a14;
            let nx = b0 * u + b3 * v + b6 * w, ny = b1 * u + b4 * v + b7 * w, nz = b2 * u + b5 * v + b8 * w;
            const f = s / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
            nor[k3] = nx *= f; nor[k3 + 1] = ny *= f; nor[k3 + 2] = nz *= f;
            if (U) { uv[k * 2] = U[j * 2]; uv[k * 2 + 1] = U[j * 2 + 1]; }
            // Màu tuyến tính cần 16 bit, 8 bit sẽ bệt thành bậc ở vùng tối.
            const q = shade ? shade(pos[k3], pos[k3 + 1], pos[k3 + 2], nx, ny, nz, c, U ? U[j * 2] : 0, U ? U[j * 2 + 1] : 0) : c;
            col[k4] = q[0] * 65535; col[k4 + 1] = q[1] * 65535; col[k4 + 2] = q[2] * 65535; col[k4 + 3] = 65535;
            pbr[k4] = p0; pbr[k4 + 1] = p1; pbr[k4 + 2] = p2; pbr[k4 + 3] = tag;
          }
          o += n; t += corners;
        }
        const out = new T.BufferGeometry();
        out.setAttribute('position', new T.BufferAttribute(pos, 3));
        out.setAttribute('normal', new T.BufferAttribute(nor, 3));
        out.setAttribute('uv', new T.BufferAttribute(uv, 2));
        out.setAttribute('color', new T.BufferAttribute(col, 4, true));
        out.setAttribute('aPbr', new T.BufferAttribute(pbr, 4, true));
        out.setIndex(new T.BufferAttribute(index, 1));
        return out;
      },
      build(parent, { cast = true, receive = true, material = paint, raycast = true } = {}) {
        if (!parts.length) return null;
        const mesh = new T.Mesh(b.geometry(), material);
        mesh.name = name; mesh.castShadow = cast; mesh.receiveShadow = receive;
        if (!raycast) mesh.userData.noRaycast = true;
        parent?.add(mesh);
        return mesh;
      },
      instanced(matrices, parent, { cast = true, receive = true, material = paint, colors = null, raycast = false } = {}) {
        const im = new T.InstancedMesh(b.geometry(), material, matrices.length);
        matrices.forEach((m, i) => im.setMatrixAt(i, m));
        if (colors) colors.forEach((c, i) => im.setColorAt(i, _c.setHex(c)));
        im.name = name; im.castShadow = cast; im.receiveShadow = receive;
        im.computeBoundingSphere();
        if (!raycast) im.userData.noRaycast = true;
        parent?.add(im);
        return im;
      }
    };
    return b;
  }

  // Gom geometry có texture riêng (gỗ, vữa, kính...) theo từng cặp cha + vật liệu.
  function Merger() {
    const bins = new Map();
    return {
      tag: 0,
      add(parent, material, geo, p, r, s) {
        const g = geo.clone(), at = geo.attributes;
        weldLike(g, geo, [[at.position.array, 3], [at.normal.array, 3], ...(at.uv ? [[at.uv.array, 2]] : []), ...(at.aHouse ? [[at.aHouse.array, 1]] : [])]);
        if (this.tag) g.setAttribute('aHouse', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(this.tag), 1));
        g.applyMatrix4(p?.isMatrix4 ? p : place(p, r, s));
        if (!bins.has(parent)) bins.set(parent, new Map());
        const m = bins.get(parent);
        if (!m.has(material)) m.set(material, []);
        m.get(material).push(g);
      },
      flush({ cast = () => true, receive = true } = {}) {
        const out = [];
        for (const [parent, m] of bins) for (const [material, geos] of m) {
          const mesh = new T.Mesh(forge.packGeos(geos), material);
          mesh.castShadow = cast(material) && !material.transparent; mesh.receiveShadow = receive;
          parent.add(mesh); out.push(mesh);
        }
        bins.clear();
        return out;
      }
    };
  }

  // Gộp mọi mesh tĩnh rời rạc của một nhóm theo vật liệu; cell > 0 thì chia ô để còn cắt theo khung nhìn.
  function flatten(root, { skip = new Set(), cell = 0 } = {}) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), bins = new Map(), at = V(0, 0, 0), m = new T.Matrix4();
    const walk = o => {
      for (const c of o.children) {
        if (skip.has(c)) continue;
        const ok = c.isMesh && !c.isInstancedMesh && !c.isSkinnedMesh && c.visible && !c.children.length && !Array.isArray(c.material) && !c.material.transparent && !c.geometry.attributes.color;
        if (!ok) { walk(c); continue; }
        m.multiplyMatrices(inv, c.matrixWorld);
        if (m.determinant() <= 0) continue;
        at.setFromMatrixPosition(m);
        const key = [c.material.uuid, c.castShadow, c.receiveShadow, c.userData.noRaycast ? 1 : 0, cell ? `${Math.floor(at.x / cell)}:${Math.floor(at.z / cell)}` : ''].join('|');
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push({ c, m: m.clone() });
      }
    };
    walk(root);
    let saved = 0;
    for (const list of bins.values()) {
      if (list.length < 2) continue;
      const first = list[0].c, mesh = new T.Mesh(forge.packGeos(list.map(({ c, m }) => c.geometry.clone().applyMatrix4(m))), first.material);
      mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.name = 'flat_' + (first.material.name || root.name || 'static');
      if (first.userData.noRaycast) mesh.userData.noRaycast = true;
      for (const { c } of list) c.removeFromParent();
      root.add(mesh); saved += list.length - 1;
    }
    return saved;
  }

  // ---------------------------------------------------------------------------
  // BIỂN CHỮ: đóng gói theo hàng vào atlas, vẽ 1 lần khi tất cả đã đăng ký
  // ---------------------------------------------------------------------------
  function SignAtlas({ size = 2048, glow = 0.16, rough = 0.42, aniso = 8 } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = 4;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let x = 2, y = 2, row = 0;
    const map = new T.Texture(canvas), waiting = [], drawn = [];
    // Chưa vẽ nét nào thì cắt tấm vừa đủ số hàng đã xếp: phần trống bên dưới cũng tốn bộ nhớ như phần có chữ
    let rows = 0;
    const crop = () => {
      const need = Math.min(size, Math.ceil((y + row + 2) / 64) * 64);
      if (need <= rows) return;
      waiting.unshift(...drawn.splice(0)); if (rows) map.dispose();      // hiếm: biển thêm sau khi đã vẽ, phải nới tấm và vẽ lại
      canvas.height = rows = need;
      ctx.fillStyle = '#777'; ctx.fillRect(0, 0, size, rows);
      map.repeat.y = size / rows; map.offset.y = 1 - size / rows;
    };
    // Chỉ xếp ô ngay; nét chữ vẽ sau, một lượt cho cả tấm
    const paintAll = (end = Infinity) => {
      crop();
      while (waiting.length) { const job = waiting.shift(); job(); drawn.push(job); if (performance.now() > end && waiting.length) return false; }
      map.needsUpdate = true;
      return true;
    };
    map.colorSpace = T.SRGBColorSpace; map.anisotropy = aniso;
    const material = new T.MeshStandardMaterial({ map, roughness: rough, metalness: 0.04, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow });
    material.name = 'sign_atlas';
    clear?.sinkable(material);
    const seen = new Map();
    // draw(ctx, w, h) vẽ trong khung (0,0)-(w,h); trả về ô UV.
    function cell(key, w, h, draw) {
      if (seen.has(key)) return seen.get(key);
      if (x + w + 2 > size) { x = 2; y += row + 4; row = 0; }
      if (y + h + 2 > size) throw new Error('SignAtlas đầy: ' + key);
      const left = x, top = y;
      waiting.push(() => { ctx.save(); ctx.beginPath(); ctx.rect(left, top, w, h); ctx.clip(); ctx.translate(left, top); draw(ctx, w, h); ctx.restore(); });
      if (waiting.length === 1) forge.later(paintAll, [map]);
      const uv = [(x + 1) / size, 1 - (y + h - 1) / size, (x + w - 1) / size, 1 - (y + 1) / size];
      x += w + 4; row = Math.max(row, h);
      seen.set(key, uv);
      return uv;
    }
    function quad(uv, w, h) {
      const g = new T.PlaneGeometry(w, h).toNonIndexed(), a = g.attributes.uv;
      for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + (uv[2] - uv[0]) * a.getX(i), uv[1] + (uv[3] - uv[1]) * a.getY(i));
      return g;
    }
    return { cell, quad, material, map };
  }

  // Chữ tự co cho vừa khung, luôn dùng phông có đủ dấu tiếng Việt.
  function fitText(ctx, text, cx, cy, maxW, px, { weight = 700, family = SANS, fill, stroke, lineWidth = 0, align = 'center' } = {}) {
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    // Đo ở một cỡ chữ chung: mỗi cỡ mới là một lần trình duyệt phải dựng lại phông
    ctx.font = `${weight} 100px ${family}`;
    const wide = ctx.measureText(text).width * px / 100, size = wide > maxW ? Math.max(6, px * maxW / wide * 0.985) : px;
    ctx.font = `${weight} ${size}px ${family}`;
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.lineJoin = 'round'; ctx.strokeText(text, cx, cy); }
    if (fill) { ctx.fillStyle = fill; ctx.fillText(text, cx, cy); }
    return size;
  }

  return { T, forge, V, S, place, paint, paintMaterial, Batch, Merger, flatten, SignAtlas, fitText };
}
