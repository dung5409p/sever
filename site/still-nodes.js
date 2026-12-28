// three.js duyệt mọi vật trong cảnh để tính lại vị trí ở mỗi lượt vẽ, kể cả nhà cửa không bao giờ động đậy.
// Cảnh có hơn hai nghìn vật nên riêng việc đó đã ngốn cỡ một phần năm thời gian CPU của một khung hình.

// Cụm tĩnh: đã có vị trí thì thôi không duyệt vào trong nữa. Cha bị dời, gọi cập nhật ép buộc hoặc thêm bớt con thì vẫn tính lại.
export function holdStill(T, root, moving = new Set()) {
  const walk = T.Object3D.prototype.updateMatrixWorld;
  function rest(force) {
    if (force || this.matrixWorldNeedsUpdate || this.children.length !== this.userData.stillCount) walk.call(this, force);
  }
  return (function freeze(o) {
    if (moving.has(o)) return false;
    o.matrixAutoUpdate = false;
    let all = true;
    for (const child of o.children) all = freeze(child) && all;
    if (all && !o.isSkinnedMesh && !o.isCamera && !o.isLight) { o.userData.stillCount = o.children.length; o.updateMatrixWorld = rest; }
    return all;
  })(root);
}

// Cụm hay bị ẩn (nhân viên ở xa, vật phẩm cất trong kho): chỉ tính vị trí lúc đang hiện
export function restWhileHidden(T, root) {
  const walk = root.updateMatrixWorld;
  root.updateMatrixWorld = function (force) { if (this.visible || force) walk.call(this, force); };
  return root;
}
