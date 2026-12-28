// =============================================================================
// DÒ TIA ĐẠN TRONG CẢNH TĨNH
// Lưới của trường được gộp theo vật liệu nên một lưới có thể chứa cả trăm nghìn tam giác.
// Các khối dựng liền nhau nằm liền nhau trong bộ đệm, vì thế cây hộp bao xếp thẳng theo thứ tự có sẵn:
// dựng chỉ tốn một lượt đọc đỉnh, không phải sắp xếp gì.
// =============================================================================
const LEAF = 16, FAN = 8;

export function createRayWorld(T) {
  const trees = new WeakMap(), entries = [];
  const inv = new T.Matrix4(), m4 = new T.Matrix4(), box = new T.Box3(), sph = new T.Sphere(), v = new T.Vector3();
  const o = new Float64Array(3), d = new Float64Array(3), id = new Float64Array(3), n3 = new Float64Array(3);
  const stack = new Int32Array(512);
  const hit = { distance: 0, point: new T.Vector3(), normal: new T.Vector3(), object: null, vertex: 0, instance: -1 };
  let corner = 0;
  let source = null, count = -1, queue = [];

  // Tọa độ gọn (x,y,z liền nhau) kể cả khi bộ đệm gốc bị nén hoặc xen kẽ
  function positions(attr) {
    if (!attr.isInterleavedBufferAttribute && attr.itemSize === 3 && attr.array instanceof Float32Array) return attr.array;
    const out = new Float32Array(attr.count * 3);
    for (let i = 0; i < attr.count; i++) { out[i * 3] = attr.getX(i); out[i * 3 + 1] = attr.getY(i); out[i * 3 + 2] = attr.getZ(i); }
    return out;
  }
  function treeOf(g) {
    const stamp = g.attributes.position.version + (g.index?.version ?? 0), had = trees.get(g);
    if (had && had.stamp === stamp) return had;
    const p = positions(g.attributes.position), ix = g.index?.array ?? null, tris = Math.floor((ix ? ix.length : p.length / 3) / 3), levels = [];
    let n = Math.ceil(tris / LEAF), b = new Float32Array(n * 6);
    for (let c = 0; c < n; c++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let k = c * LEAF * 3, e = Math.min(tris, (c + 1) * LEAF) * 3; k < e; k++) {
        const q = (ix ? ix[k] : k) * 3, x = p[q], y = p[q + 1], z = p[q + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      b[c * 6] = x0; b[c * 6 + 1] = y0; b[c * 6 + 2] = z0; b[c * 6 + 3] = x1; b[c * 6 + 4] = y1; b[c * 6 + 5] = z1;
    }
    levels.push(b);
    while (n > FAN) {
      const m = Math.ceil(n / FAN), up = new Float32Array(m * 6);
      for (let c = 0; c < m; c++) for (let a = 0; a < 3; a++) {
        let lo = Infinity, hi = -Infinity;
        for (let k = c * FAN, e = Math.min(n, (c + 1) * FAN); k < e; k++) { if (b[k * 6 + a] < lo) lo = b[k * 6 + a]; if (b[k * 6 + 3 + a] > hi) hi = b[k * 6 + 3 + a]; }
        up[c * 6 + a] = lo; up[c * 6 + 3 + a] = hi;
      }
      levels.push(b = up); n = m;
    }
    const tree = { stamp, p, ix, tris, levels };
    trees.set(g, tree);
    return tree;
  }

  const near = (b, i, far) => {
    let t0 = 0, t1 = far;
    for (let a = 0; a < 3; a++) {
      let s = (b[i + a] - o[a]) * id[a], e = (b[i + 3 + a] - o[a]) * id[a];
      if (s > e) { const q = s; s = e; e = q; }
      if (s > t0) t0 = s; if (e < t1) t1 = e;
      if (t0 > t1) return false;
    }
    return true;
  };

  // Tia đã ở hệ của lưới; tham số t giữ nguyên đơn vị mét của cảnh. side: 0 mặt trước, 1 mặt sau, 2 cả hai
  function castTree(g, side, from, far) {
    const { p, ix, tris, levels } = treeOf(g), first = Math.floor(g.drawRange.start / 3), last = Math.min(tris, g.drawRange.count === Infinity ? tris : first + g.drawRange.count / 3);
    let best = far, found = false, top = 0;
    const roof = levels.length - 1;
    for (let c = levels[roof].length / 6 - 1; c >= 0; c--) { stack[top++] = roof; stack[top++] = c; }
    while (top) {
      const c = stack[--top], l = stack[--top];
      if (!near(levels[l], c * 6, best)) continue;
      if (l) { for (let k = Math.min(levels[l - 1].length / 6, (c + 1) * FAN) - 1; k >= c * FAN; k--) { stack[top++] = l - 1; stack[top++] = k; } continue; }
      for (let t = Math.max(first, c * LEAF), e = Math.min(last, (c + 1) * LEAF); t < e; t++) {
        const i0 = (ix ? ix[t * 3] : t * 3) * 3, i1 = (ix ? ix[t * 3 + 1] : t * 3 + 1) * 3, i2 = (ix ? ix[t * 3 + 2] : t * 3 + 2) * 3;
        const ax = p[i0], ay = p[i0 + 1], az = p[i0 + 2], ux = p[i1] - ax, uy = p[i1 + 1] - ay, uz = p[i1 + 2] - az, wx = p[i2] - ax, wy = p[i2 + 1] - ay, wz = p[i2 + 2] - az;
        const hx = d[1] * wz - d[2] * wy, hy = d[2] * wx - d[0] * wz, hz = d[0] * wy - d[1] * wx, det = ux * hx + uy * hy + uz * hz;
        if (side === 0 ? det <= 0 : side === 1 ? det >= 0 : det === 0) continue;
        const f = 1 / det, sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = f * (sx * hx + sy * hy + sz * hz);
        if (u < 0 || u > 1) continue;
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, w = f * (d[0] * qx + d[1] * qy + d[2] * qz);
        if (w < 0 || u + w > 1) continue;
        const dist = f * (wx * qx + wy * qy + wz * qz);
        if (dist < from || dist >= best) continue;
        best = dist; found = true; corner = i0 / 3; n3[0] = uy * wz - uz * wy; n3[1] = uz * wx - ux * wz; n3[2] = ux * wy - uy * wx;
      }
    }
    return found ? best : -1;
  }
  function toLocal(ray, matrix) {
    const e = inv.copy(matrix).invert().elements, { origin: q, direction: r } = ray;
    for (let a = 0; a < 3; a++) { o[a] = e[a] * q.x + e[a + 4] * q.y + e[a + 8] * q.z + e[a + 12]; d[a] = e[a] * r.x + e[a + 4] * r.y + e[a + 8] * r.z; id[a] = 1 / (d[a] || 1e-12); }
  }
  // Pháp tuyến về hệ cảnh = chuyển vị của ma trận nghịch đảo nhân pháp tuyến gốc
  function keep(ray, dist, object, instance = -1) {
    const e = inv.elements;
    hit.distance = dist; hit.object = object; hit.vertex = corner; hit.instance = instance;
    hit.point.copy(ray.origin).addScaledVector(ray.direction, dist);
    hit.normal.set(e[0] * n3[0] + e[1] * n3[1] + e[2] * n3[2], e[4] * n3[0] + e[5] * n3[1] + e[6] * n3[2], e[8] * n3[0] + e[9] * n3[1] + e[10] * n3[2]).normalize();
    if (hit.normal.dot(ray.direction) > 0) hit.normal.negate();
  }

  // Lưới nhiều bản sao: giữ sẵn quả cầu bao của từng bản để loại nhanh.
  // Tính cho đủ mọi bản, vì count có thể đang bị rút ngắn lúc nhà cất bớt tầng
  function balls(mesh) {
    mesh.geometry.boundingSphere ?? mesh.geometry.computeBoundingSphere();
    const all = mesh.instanceMatrix.count, out = new Float32Array(all * 4);
    for (let i = 0; i < all; i++) { mesh.getMatrixAt(i, m4); sph.copy(mesh.geometry.boundingSphere).applyMatrix4(m4.premultiply(mesh.matrixWorld)); out.set([sph.center.x, sph.center.y, sph.center.z, sph.radius], i * 4); }
    return out;
  }

  // Cổng trường và rào bãi xe có thể trượt: hộp bao tính lại khi ma trận của lưới đổi
  const SPOT = [0, 2, 5, 8, 10, 12, 13, 14];
  function refresh(e) {
    const m = e.mesh.matrixWorld.elements;
    let same = e.at !== null;
    for (let i = 0; same && i < 8; i++) same = e.at[i] === m[SPOT[i]];
    if (same) return;
    e.at ??= new Float64Array(8);
    for (let i = 0; i < 8; i++) e.at[i] = m[SPOT[i]];
    const shown = e.mesh.count;
    if (e.mesh.isInstancedMesh) e.mesh.count = e.mesh.instanceMatrix.count;
    e.box.copy(box.setFromObject(e.mesh));
    e.balls = e.mesh.isInstancedMesh ? balls(e.mesh) : null;
    if (e.balls) e.mesh.count = shown;
  }
  function sync(meshes, skip) {
    if (meshes === source && meshes.length === count) return;
    entries.length = 0;
    for (const mesh of meshes) if (mesh?.isMesh && !skip(mesh)) { mesh.updateWorldMatrix(true, false); entries.push({ mesh, at: null, box: new T.Box3(), balls: null }); }
    queue = entries.slice();
    source = meshes; count = meshes.length;
  }

  function cast(ray, from, far, usable) {
    let best = far, found = false;
    const { origin: q, direction: r } = ray;
    for (const e of entries) {
      refresh(e);
      if (!ray.intersectBox(e.box, v) || !(e.box.containsPoint(q) || v.distanceTo(q) < best) || !usable(e.mesh)) continue;
      const m = e.mesh, mat = Array.isArray(m.material) ? m.material[0] : m.material, side = mat?.side ?? 0;
      if (!e.balls) {
        toLocal(ray, m.matrixWorld);
        const t = castTree(m.geometry, side, from, best);
        if (t >= 0) { best = t; found = true; keep(ray, t, m); }
        continue;
      }
      for (let i = 0, b = e.balls, n = Math.min(b.length, m.count * 4); i < n; i += 4) {
        const x = b[i] - q.x, y = b[i + 1] - q.y, z = b[i + 2] - q.z, along = x * r.x + y * r.y + z * r.z, rad = b[i + 3];
        if (along < -rad || along - rad > best || x * x + y * y + z * z - along * along > rad * rad) continue;
        m.getMatrixAt(i / 4, m4); m4.premultiply(m.matrixWorld);
        toLocal(ray, m4);
        const t = castTree(m.geometry, side, from, best);
        if (t >= 0) { best = t; found = true; keep(ray, t, m, i / 4); }
      }
    }
    return found ? hit : null;
  }

  return {
    sync, cast,
    get ready() { return entries.length > 0 && !queue.length; },
    // Dựng dần cây hộp bao lúc rảnh, để phát súng đầu tiên cũng không giật
    prepare(budget = 1.5) { const end = performance.now() + budget; while (queue.length && performance.now() < end) { const e = queue.pop(); treeOf(e.mesh.geometry); refresh(e); } return !queue.length; }
  };
}
