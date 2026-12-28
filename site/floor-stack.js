// =============================================================================
// GỘP CÁC TẦNG CỦA MỘT TÒA NHÀ
// Tầng nào cũng dùng chung một bộ vật liệu, nên mỗi vật liệu chỉ cần một lưới cho cả tòa, xếp từ tầng trệt lên.
// Cắt mái hay cất tầng che khuất nhân vật luôn bỏ từ trên xuống: chỉ việc vẽ phần đầu của lưới.
// =============================================================================
import { indexArray, weldGeometry } from '/weld.js';

const still = o => o.isMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.children.length && !o.geometry.morphAttributes.position;
const plain = m => m.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-6);
const shapeOf = g => Object.keys(g.attributes).sort().map(k => { const a = g.attributes[k]; return [k, a.itemSize, a.normalized, a.array.constructor.name, !!a.isInterleavedBufferAttribute].join(':'); }).join();

// Nhiều lưới nhân bản dùng chung một hình thì cứ đổi lưới là phải khai lại toàn bộ bộ đệm đỉnh.
// Mỗi lưới một vỏ hình riêng, ruột vẫn là bộ đệm chung: không tốn thêm bộ nhớ.
export function ownShells(T, root) {
  const taken = new Set();
  root.traverse(o => { if (o.isInstancedMesh) weldGeometry(T, o.geometry); });      // hình mẫu nhẹ đi thì bản sao nào cũng nhẹ theo
  root.traverse(o => {
    if (!o.isInstancedMesh) return;
    const g = o.geometry;
    if (!taken.has(g)) { taken.add(g); return; }
    if (g.morphAttributes.position || g.groups.length && Array.isArray(o.material)) return;      // hình hộp nào cũng có sẵn nhóm mặt, một vật liệu thì không dùng tới
    const shell = new T.BufferGeometry();
    for (const k in g.attributes) shell.setAttribute(k, g.attributes[k]);
    shell.setIndex(g.index); shell.setDrawRange(g.drawRange.start, g.drawRange.count);
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!g.boundingBox) g.computeBoundingBox();
    shell.boundingSphere = g.boundingSphere.clone(); shell.boundingBox = g.boundingBox.clone();
    o.geometry = shell;
  });
}

export function stackFloors(T, layers, scene, moving = new Set()) {
  const stacks = {};

  function joinInstances(parts, total) {
    const [first] = parts, mesh = new T.InstancedMesh(first.o.geometry, first.o.material, total);
    let at = 0;
    for (const { o } of parts) { mesh.instanceMatrix.array.set(o.instanceMatrix.array.subarray(0, o.count * 16), at * 16); at += o.count; }
    mesh.computeBoundingSphere(); mesh.computeBoundingBox();
    return mesh;
  }
  function joinGeometry(parts, corners) {
    const [first] = parts, g = new T.BufferGeometry(), total = parts.reduce((n, { o }) => n + o.geometry.attributes.position.count, 0);
    for (const [k, a] of Object.entries(first.o.geometry.attributes)) {
      const array = new a.array.constructor(total * a.itemSize);
      let at = 0;
      for (const { o } of parts) { const b = o.geometry.attributes[k]; array.set(b.array.subarray(0, b.count * b.itemSize), at); at += b.count * b.itemSize; }
      g.setAttribute(k, new T.BufferAttribute(array, a.itemSize, a.normalized));
    }
    if (first.o.geometry.index) {
      const index = indexArray(corners, total);
      let at = 0, base = 0;
      for (const { o } of parts) { const ix = o.geometry.index; for (let i = 0; i < ix.count; i++) index[at + i] = base + ix.array[i]; at += ix.count; base += o.geometry.attributes.position.count; }
      g.setIndex(new T.BufferAttribute(index, 1));
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
    return new T.Mesh(g, first.o.material);
  }

  for (const [name, { floors }] of Object.entries(layers)) {
    const kinds = new Map(), group = new T.Group(), pieces = [];
    group.name = 'stack_' + name;
    floors.forEach((floor, f) => {
      floor.updateMatrixWorld(true);
      for (const o of floor.children) {
        if (!still(o) || moving.has(o) || !plain(o.matrixWorld)) continue;
        const g = o.geometry, sized = o.isInstancedMesh ? !o.instanceColor : !/true$/.test(shapeOf(g)) && g.drawRange.count === Infinity;
        if (!sized) continue;
        const key = [o.material.uuid, o.isInstancedMesh ? g.uuid : shapeOf(g) + (g.index ? '#' : ''), o.castShadow, o.receiveShadow, o.renderOrder, o.layers.mask, o.customDepthMaterial?.uuid, !!o.userData.noRaycast].join('|');
        if (!kinds.has(key)) kinds.set(key, []);
        kinds.get(key).push({ o, f, n: o.isInstancedMesh ? o.count : g.index?.count ?? g.attributes.position.count });
      }
    });
    for (const parts of kinds.values()) {
      if (parts.length < 2) continue;
      const { o } = parts[0], total = parts.reduce((s, p) => s + p.n, 0);
      const mesh = o.isInstancedMesh ? joinInstances(parts, total) : joinGeometry(parts, total);
      mesh.name = (o.name || o.material.name || 'part').replace(/\d+$/, '');
      for (const k of ['castShadow', 'receiveShadow', 'renderOrder']) mesh[k] = o[k];
      mesh.layers.mask = o.layers.mask;
      if (o.customDepthMaterial) mesh.customDepthMaterial = o.customDepthMaterial;
      Object.assign(mesh.userData, o.userData);
      // ends[k]: vẽ tới đâu khi còn k tầng
      const ends = [0];
      for (let f = 0; f < floors.length; f++) ends.push(ends[f] + parts.reduce((s, p) => s + (p.f === f ? p.n : 0), 0));
      for (const p of parts) p.o.removeFromParent();
      group.add(mesh); pieces.push({ mesh, ends });
    }
    scene.add(group);
    let kept = floors.length, before = kept;
    const show = k => {
      if (k === kept) return;
      kept = k;
      for (const { mesh, ends } of pieces) {
        mesh.visible = ends[k] > 0;
        if (mesh.isInstancedMesh) mesh.count = ends[k]; else mesh.geometry.setDrawRange(0, ends[k]);
      }
    };
    stacks[name] = {
      show,
      // Dùng như một nhóm bình thường khi cần mở hết các tầng rồi trả lại (bản đồ che mưa)
      get visible() { return kept === floors.length; },
      set visible(on) { if (on) { before = kept; show(floors.length); } else show(before); }
    };
  }
  return stacks;
}
