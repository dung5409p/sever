// =============================================================================
// VIEW CLEAR - giữ nhân vật luôn nhìn thấy được ở góc nhìn từ trên
//   Nhà phố chắn đường nhìn: cả căn chìm xuống đất, đi qua rồi thì mọc lại.
//   Tán lá chắn đường nhìn: mòn dần thành khoảng hở quanh nhân vật.
//   Nép sát sau vách: phần bị khuất hiện thành hình bóng lưới chấm xuyên qua vách.
//   Nhà và lá không thêm draw call: chỉ dời đỉnh theo số nhà gắn sẵn trong geometry.
// =============================================================================
import { chainOnBeforeCompile } from '/campus-shader.js';

const MAX = 128;

export function createViewClear(T) {
  const slots = Array.from({ length: MAX / 4 }, () => new T.Vector4());
  const uSink = { value: slots }, uReveal = { value: new T.Vector4() }, uRevealDir = { value: new T.Vector3(0, 1, 0) };
  const houses = [];
  let radius = 0, sunk = 0;

  // Số nhà 0 = không thuộc căn nào, luôn đứng yên.
  const HEAD = `uniform vec4 uSink[${MAX / 4}];
float houseSink(float tag) {
  int i = int(tag + 0.5), k = i & 3;
  vec4 s = uSink[i >> 2];
  return k == 0 ? s.x : k == 1 ? s.y : k == 2 ? s.z : s.w;
}
`;

  // tag: biểu thức GLSL cho số nhà của đỉnh; attribute: khai báo đi kèm nếu cần.
  function sinkable(material, tag = 'aHouse', attribute = 'attribute float aHouse;\n') {
    return chainOnBeforeCompile(material, 'house-sink-v1', shader => {
      shader.uniforms.uSink = uSink;
      shader.vertexShader = HEAD + attribute + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float hs = houseSink(${tag});
  #ifdef USE_INSTANCING
  hs /= length(instanceMatrix[1].xyz);
  #endif
  transformed.y -= hs;
}`);
    });
  }

  // Lá: k = 1 giữ nguyên, 0 = mòn hết; đặt trước phép thử alpha nên viền vẫn là hình lá.
  function revealable(material, worldPos) {
    return chainOnBeforeCompile(material, 'leaf-reveal-v1', shader => {
      Object.assign(shader.uniforms, { uReveal, uRevealDir });
      shader.fragmentShader = 'uniform vec4 uReveal;\nuniform vec3 uRevealDir;\n' + shader.fragmentShader.replace('#include <alphatest_fragment>', `if (uReveal.w > 0.0) {
  vec3 rv = ${worldPos} - uReveal.xyz;
  float ra = dot(rv, uRevealDir);
  diffuseColor.a *= mix(1.0, smoothstep(uReveal.w * 0.62, uReveal.w, length(rv - uRevealDir * ra)), smoothstep(0.2, 0.9, ra));
}
#include <alphatest_fragment>`);
    });
  }

  // Mặt bằng nhà trong hệ riêng: rộng w quanh gốc, sâu từ z0 đến z1 theo hướng rot.
  // h: độ cao bắt đầu chắn tầm nhìn, top: độ cao phải hạ để cả căn khuất hẳn dưới đất.
  function register({ x, z, rot, w, z0, z1, h, top = h + 1 }) {
    if (houses.length >= MAX - 1) return 0;
    houses.push({ x, z, tx: Math.cos(rot), tz: -Math.sin(rot), nx: Math.sin(rot), nz: Math.cos(rot), w: w / 2, z0, z1, h, top, y: 0, v: 0 });
    return houses.length;
  }

  const slab = (p, d, lo, hi) => Math.abs(d) < 1e-5 ? (p > lo && p < hi ? [-1e9, 1e9] : null) : d > 0 ? [(lo - p) / d, (hi - p) / d] : [(hi - p) / d, (lo - p) / d];
  function blocks(H, v, sx, sz) {
    const px = v.x - H.x, pz = v.z - H.z, m = 1.9;
    const a = slab(px * H.tx + pz * H.tz, sx * H.tx + sz * H.tz, -H.w - m, H.w + m); if (!a) return false;
    const b = slab(px * H.nx + pz * H.nz, sx * H.nx + sz * H.nz, H.z0 - 0.4, H.z1 + 0.4); if (!b) return false;
    const near = Math.max(a[0], b[0], 0), far = Math.min(a[1], b[1]);
    return far > near && H.h > v.y - 0.9 + v.slope * near;
  }

  // v = {x, y, z, angle, slope} ở góc nhìn từ trên, null ở góc nhìn thứ nhất.
  function update(dt, v, snap = false) {
    const sx = v ? Math.sin(v.angle) : 0, sz = v ? Math.cos(v.angle) : 0, step = Math.min(dt, 0.05), W = 9;
    sunk = 0;
    houses.forEach((H, i) => {
      const goal = v && blocks(H, v, sx, sz) ? H.top : 0;
      if (snap || !v) { H.y = goal; H.v = 0; }
      else if (H.y !== goal || H.v) {
        H.v += (W * W * (goal - H.y) - 2 * W * H.v) * step; H.y += H.v * step;
        if (Math.abs(goal - H.y) < 0.004 && Math.abs(H.v) < 0.01) { H.y = goal; H.v = 0; }
      }
      if (H.y > sunk) sunk = H.y;
      slots[(i + 1) >> 2].setComponent((i + 1) & 3, H.y);
    });
    radius = v ? (snap ? 2.1 : radius + (2.1 - radius) * Math.min(1, step * 6)) : 0;
    if (!v) { uReveal.value.w = 0; return; }
    uReveal.value.set(v.x, v.y + 0.85, v.z, radius);
    uRevealDir.value.set(sx, v.slope, sz).normalize();
  }

  // Hình bóng chỉ vẽ ở điểm ảnh có vật khác nằm trước; vẽ sau cảnh, trước thân thật nên không đè lên phần đang thấy.
  const uGhost = { value: 0 }, ghostSkin = new T.MeshBasicMaterial({ depthFunc: T.GreaterDepth, depthWrite: false, fog: false });
  ghostSkin.name = 'view_ghost';
  chainOnBeforeCompile(ghostSkin, 'view-ghost-v1', shader => {
    shader.uniforms.uGhost = uGhost;
    shader.fragmentShader = 'uniform float uGhost;\n' + shader.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
{
  // Ma trận Bayer 4x4: các bộ phận chồng nhau vẫn ra cùng một độ đậm
  vec2 gp = floor(mod(gl_FragCoord.xy, 4.0)), gh = floor(gp * 0.5), gl = gp - gh * 2.0;
  float bayer = (4.0 * mod(2.0 * gl.x + 3.0 * gl.y, 4.0) + mod(2.0 * gh.x + 3.0 * gh.y, 4.0) + 0.5) / 16.0;
  if (bayer > uGhost * 0.76) discard;
}`);
  });
  let twins = [], ghostOf = null;
  function dropGhost() { for (const [src, twin, order] of twins) { src.renderOrder = order; twin.parent?.remove(twin); } twins = []; ghostOf = null; }
  // body: gốc nhân vật của mình, null = không vẽ; night làm hình bóng dịu đi
  function ghost(dt, body, show, night = 0) {
    uGhost.value = body ? Math.max(0, Math.min(1, uGhost.value + (show ? 1 : -1) * Math.min(dt, .05) * 6)) : 0;
    if (uGhost.value <= 0) { if (ghostOf) dropGhost(); return; }
    if (ghostOf !== body) {
      dropGhost(); ghostOf = body;
      const skins = []; body.traverse(o => { if (o.isSkinnedMesh && o.material !== ghostSkin) skins.push(o); });
      twins = skins.map(src => {
        const twin = new T.SkinnedMesh(src.geometry, ghostSkin); twin.bind(src.skeleton, src.bindMatrix); twin.name = 'view_ghost'; twin.userData.noRaycast = true;
        twin.position.copy(src.position); twin.quaternion.copy(src.quaternion); twin.scale.copy(src.scale); twin.boundingSphere = src.boundingSphere; twin.renderOrder = 1;
        src.parent.add(twin); const order = src.renderOrder; src.renderOrder = order + 2;
        return [src, twin, order];
      });
    }
    for (const [src, twin] of twins) { twin.geometry = src.geometry; twin.visible = src.visible; twin.skeleton = src.skeleton; }
    ghostSkin.color.setRGB(.022, .105, .34).multiplyScalar(1 - .55 * night);
  }
  // Lưới mẫu vô hình để chương trình của hình bóng được dịch cùng lúc với cả cảnh
  function ghostSample() {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(9, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(9, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(6, 2));
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(12, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(12, 4));
    const bone = new T.Bone(), mesh = new T.SkinnedMesh(g, ghostSkin); mesh.add(bone); mesh.bind(new T.Skeleton([bone])); mesh.visible = false; mesh.userData.noRaycast = true; mesh.name = 'view_ghost';
    return mesh;
  }

  return { sinkable, revealable, register, update, ghost, ghostSample, houses, get sunk() { return sunk; } };   // sunk: căn chìm sâu nhất lúc này
}
