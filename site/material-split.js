// =============================================================================
// TÁCH BIẾN THỂ VẬT LIỆU
// three.js giữ một chương trình đang dùng cho mỗi vật liệu. Nếu cùng một vật liệu phủ cả lưới thường
// lẫn lưới nhân bản, nó phải dựng lại khoá chương trình ở mỗi lần đổi qua lại, vài trăm lần mỗi khung.
// Ở đây mỗi loại lưới nhận một "bóng" của vật liệu gốc: bóng thừa kế mọi thuộc tính qua prototype,
// nên đổi màu, đổi độ sáng ở bản gốc thì các bóng đổi theo.
// =============================================================================
const kindOf = o => o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : o.isSkinnedMesh ? 3 : 0;

export function createMaterialSplitter(T) {
  const twins = new WeakMap(), depth = [1, 2].map(() => {
    const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    // Lượt bóng đổ gán ảnh của từng vật vào đây dù không cắt theo ảnh: bỏ qua để chỉ có đúng một chương trình
    for (const k of ['map', 'alphaMap']) Object.defineProperty(d, k, { get: () => null, set() {} });
    return d;
  });

  function twin(mat, kind) {
    if (!twins.has(mat)) twins.set(mat, []);
    const list = twins.get(mat);
    // id lệch một phần lẻ: vẫn đứng cạnh bản gốc khi three.js sắp thứ tự vẽ
    return list[kind] ??= Object.defineProperty(Object.create(mat), 'id', { value: mat.id + kind / 8 });
  }

  function split(root) {
    const users = new Map(), meshes = [];
    root.traverse(o => {
      if (!o.isMesh || !o.material) return;
      meshes.push(o);
      for (const m of [].concat(o.material)) users.set(m, (users.get(m) ?? 0) | 1 << kindOf(o));
    });
    for (const o of meshes) {
      const kind = kindOf(o);
      const pick = m => { const mask = users.get(m), base = 31 - Math.clz32(mask & -mask); return mask & (mask - 1) && kind !== base ? twin(m, kind) : m; };
      o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material);
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      // Lượt bóng đổ cũng vậy: lưới nhân bản dùng vật liệu độ sâu riêng (trừ lá cắt theo ảnh, three.js tự tách)
      if (o.isInstancedMesh && o.castShadow && !o.customDepthMaterial && !(m.alphaTest > 0 && (m.map || m.alphaMap))) o.customDepthMaterial = depth[kind - 1];
      // Kính, lưới, lá rụng chỉ có một lớp: vẽ một lượt thay vì hai lượt mặt sau, mặt trước
      for (const g of [].concat(o.material)) if (g.transparent && g.side === T.DoubleSide) g.forceSinglePass = true;
    }
  }
  return { split };
}
