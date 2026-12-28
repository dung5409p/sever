// =============================================================================
// GƯƠNG CHIẾU HẬU — cảnh sau lưng người lái vẽ vào một khung nhỏ, ba khung hình một lần.
// Dùng lại đúng shader và bóng đổ của lượt vẽ chính nên không phải biên dịch thêm gì.
// =============================================================================
export function createRearMirror(T, renderer, scene, { width = 512, height = 116, every = 3 } = {}) {
  const target = new T.WebGLRenderTarget(width, height, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: true });
  target.texture.name = 'rear_mirror';
  // Ảnh trong gương lật trái phải so với máy quay nhìn về sau
  target.texture.wrapS = T.ClampToEdgeWrapping; target.texture.repeat.x = -1; target.texture.offset.x = 1;
  const back = new T.PerspectiveCamera(14, width / height, .4, 170), look = new T.Vector3();
  let wait = 0;
  return {
    texture: target.texture,
    // around(work): nơi gọi tạm cất những thứ chỉ đúng với máy quay chính (vũng nước soi bóng, màn mưa)
    update(eyes, around = work => work()) {
      if (wait-- > 0) return;
      wait = every - 1;
      eyes.getWorldDirection(look);
      back.position.copy(eyes.position).addScaledVector(look, -.5);
      look.y = look.y * .15 + .035;
      back.lookAt(back.position.x - look.x, back.position.y + look.y, back.position.z - look.z);
      back.updateMatrixWorld();
      const kept = { target: renderer.getRenderTarget(), auto: renderer.shadowMap.autoUpdate, need: renderer.shadowMap.needsUpdate, clear: renderer.autoClear };
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
      renderer.autoClear = true;
      try { around(() => { renderer.setRenderTarget(target); renderer.render(scene, back); }); }
      finally { renderer.setRenderTarget(kept.target); renderer.shadowMap.autoUpdate = kept.auto; renderer.shadowMap.needsUpdate = kept.need; renderer.autoClear = kept.clear; }
    },
    dispose() { target.dispose(); }
  };
}
