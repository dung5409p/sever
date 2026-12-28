// =============================================================================
// Biên dịch shader song song trước khung hình đầu.
// GPU driver dịch chương trình ở luồng nền; luồng chính chỉ đứng hình khi hỏi kết quả quá sớm.
// Vì vậy: đặt hàng chương trình → chờ cờ COMPLETION_STATUS → rồi mới vẽ.
// Khung đầu chỉ chờ những gì máy quay đang thấy (`view`); phần còn lại nạp rải rác, mỗi khung một chút.
// =============================================================================
export function createWarmup(T, renderer, { onProgress, budget = () => 24, limit = 90000 } = {}) {
  const parallel = !!renderer.extensions?.has?.('KHR_parallel_shader_compile');
  let state = 'idle', startedAt = 0, done = 0, textures = [], opened = new Set(), round = 0, shown = 0;
  let view = [], need = new Set(), known = new Set(), settled = false;
  let sent = new WeakMap();                // ảnh → phiên bản đã đưa lên GPU
  // Dịch nền mỗi lúc vài chương trình thôi, để món người chơi vừa rút ra không phải xếp sau cả trăm món khác
  const lanes = Math.max(2, Math.min(6, (globalThis.navigator?.hardwareConcurrency ?? 8) >> 2));
  // Việc nặng làm bằng CPU (vẽ vân vật liệu, bảng đèn đêm): {job(hạn chót) → false khi còn dở, uses}
  let paints = [], opening = true, patient = false, drawn = 0;
  let orders = null;                       // các mẻ đặt hàng chương trình còn dở

  const list = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
  const drawable = o => o.isMesh || o.isPoints || o.isLine || o.isSprite;
  function texturesOf(o, add) {
    for (const m of list(o)) {
      for (const k in m) if (m[k]?.isTexture) add(m[k]);
      if (m.uniforms) for (const k in m.uniforms) if (m.uniforms[k].value?.isTexture) add(m.uniforms[k].value);
    }
  }

  // ---- Chốt chặn lúc vẽ: vật nào chương trình chưa dịch xong thì chưa vẽ, khung hình không đứng chờ cả hàng đợi ----
  const passes = new Map();                // cảnh → cách đặt hàng cho một vật trong cảnh đó
  let late = new Map(), lateCasts = new Set(), tried = new WeakSet(), casts = new Map(), casting = new WeakSet();
  const open = p => opened.has(p) || (p.isReady() && !!opened.add(p));
  if (parallel) {
    const draw = renderer.renderBufferDirect, props = renderer.properties;
    renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (!scene) {                        // lượt vẽ bóng đổ
        if (!casting.has(object) && passes.size) {
          const kind = castKind(object), p = kind && casts.get(kind.key);
          if (kind && !p && !tried.has(object)) { lateCasts.add(object); return; }
          if (p && !open(p)) return;
          casting.add(object);
        }
      } else if (passes.has(scene) && !scene.overrideMaterial) {
        const p = props.get(material).currentProgram;
        if (p ? !open(p) : !tried.has(material)) { if (!p) late.set(object, passes.get(scene)); return; }
      }
      draw(camera, scene, geometry, material, object, group);
    };
  }
  // Gọi sau khi vẽ xong khung hình: đặt hàng cho những vật vừa bị bỏ qua
  function flush(ms = 8) {
    const end = performance.now() + ms;
    for (const [o, compile] of late) {
      late.delete(o);
      for (const m of list(o)) tried.add(m);
      try { compile(o); } catch (error) { console.warn('Dịch shader', error); }
      if (performance.now() > end) return;
    }
    for (const o of lateCasts) {
      lateCasts.delete(o); tried.add(o);
      orderCasts([o]);
      if (performance.now() > end) return;
    }
  }

  const flip = { [T.FrontSide]: T.BackSide, [T.BackSide]: T.FrontSide, [T.DoubleSide]: T.DoubleSide };
  function castKind(o) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!o.isMesh || !m) return null;
    const cut = !o.customDepthMaterial && m.alphaTest > 0 && (m.map || m.alphaMap) ? m : null;
    const side = m.shadowSide ?? flip[m.side];
    return { cut, side, key: [o.customDepthMaterial?.uuid ?? 'depth', side, cut?.uuid ?? '', !!o.isInstancedMesh, !!o.instanceColor, !!o.isSkinnedMesh, !!o.geometry.attributes.color, !!o.geometry.morphAttributes?.position].join() };
  }

  // Bóng đổ dùng vật liệu độ sâu riêng: đổi tạm vật liệu của từng loại lưới rồi đặt hàng.
  // part: chỉ một nhánh vừa dựng thêm (kể cả đang ẩn); bỏ trống thì lấy mọi thứ đang hiện trong cảnh
  function compileShadows(scene, camera, part = null) {
    if (!renderer.shadowMap.enabled) return;
    lastScene = scene; lastCamera = camera;
    const found = [], visit = o => { if (o.isMesh && o.castShadow) found.push(o); };
    part ? part.traverse(visit) : scene.traverseVisible(visit);
    orderCasts(found);
  }
  let lastScene = null, lastCamera = null;
  function orderCasts(objects) {
    const scene = lastScene, camera = lastCamera;
    if (!scene) return;
    const kinds = new Map();
    for (const o of objects) {
      const kind = castKind(o);
      if (!kind || kinds.has(kind.key) || casts.has(kind.key)) continue;
      const { key, cut, side } = kind;
      const d = o.customDepthMaterial ?? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
      if (cut) { d.map = cut.map; d.alphaMap = cut.alphaMap; d.alphaTest = cut.alphaTest; }
      kinds.set(key, [o, d, side]);
    }
    // Lượt vẽ bóng thật chạy với cảnh rỗng (không sương mù, không môi trường)
    const { fog, environment } = scene;
    scene.fog = null; scene.environment = null;
    for (const [key, [o, d, side]] of kinds) {
      const keep = o.material, kids = o.children;
      d.side = side;                       // nhiều loại lưới chung một vật liệu độ sâu: mặt nào phải đặt ngay trước khi dịch
      o.material = d; o.children = [];
      try { renderer.compile(o, camera, scene); } finally { o.material = keep; o.children = kids; }
      const p = renderer.properties.get(d).currentProgram;
      if (p) casts.set(key, p);
    }
    scene.fog = fog; scene.environment = environment;
  }

  // Gom texture đã có ảnh để đưa lên GPU từng ít một
  function gather(objects) {
    const found = new Set(textures);
    const add = v => { if (!v.isRenderTargetTexture && !v.isDepthTexture && v.image && v.version > 0 && sent.get(v) !== v.version) found.add(v); };
    for (const o of objects) texturesOf(o, add);
    textures = [...found];
  }
  function upload() { const t = textures.pop(); sent.set(t, t.version); renderer.initTexture(t); }
  const tree = root => { const all = []; root.traverse(o => { if (drawable(o)) all.push(o); }); return all; };

  // Phần ngoài khung hình đầu và đang ẩn (nội thất, vật phẩm, hiệu ứng): sau khi vào game, mỗi khung một việc nhỏ
  let hidden = null, turn = 0;
  const key = (o, m) => [m.uuid, !!o.isInstancedMesh, !!o.instanceColor, !!o.isSkinnedMesh, o.receiveShadow].join();
  function trickle(scene, compileObject, ms = 3) {
    if (!hidden) {
      const seen = new Set(), near = [], far = [], all = tree(scene), lit = new Set();
      scene.traverseVisible(o => lit.add(o));
      for (const o of view) for (const m of list(o)) seen.add(key(o, m));
      for (const on of [true, false]) for (const o of all) if (lit.has(o) === on) for (const m of list(o)) if (!seen.has(key(o, m))) { seen.add(key(o, m)); (on ? near : far).push([o]); }
      hidden = parallel ? [...far, ...near.reverse()] : [];       // lấy từ cuối: vật đang hiện trước, vật ẩn sau
      gather(all);
      // Ảnh của vật đang hiện (biển hiệu, bóng, hố cát) vẽ trước ảnh của đồ còn cất trong kho
      const seenNow = new Set();
      for (const o of lit) if (drawable(o)) texturesOf(o, t => seenNow.add(t));
      const wanted = p => Array.isArray(p.uses) && p.uses.some(t => seenNow.has(t));
      paints = [...paints.filter(wanted), ...paints.filter(p => !wanted(p))];
    }
    let queued = 0;
    if (hidden.length) for (const p of renderer.info.programs) if (!opened.has(p) && !p.isReady()) queued++;
    const [o, compile = compileObject] = queued < lanes ? hidden.pop() ?? [] : [];
    if (o && o.parent) try { compile(o); } catch { hidden = []; }
    // Đặt hàng shader và nạp ảnh đi song song, mỗi khung mỗi thứ một ít
    turn = 1 - turn;
    if (paints.length && (turn || !textures.length)) return void paint(performance.now() + ms);
    if (textures.length) return upload();
    if (o) return;
    // Dịch xong thì đọc luôn bảng biến của chương trình, để lần vẽ đầu không phải dừng lại hỏi
    const p = parallel && renderer.info.programs?.find(q => !opened.has(q) && q.isReady());
    if (p) { p.getUniforms(); opened.add(p); }
  }
  // Vật vừa dựng thêm lúc rảnh: xếp vào cùng hàng đợi để dịch nền và nạp texture trước khi ai đó dùng tới.
  // compile: cách dịch riêng, cho vật không nằm trong cảnh chính (lớp tay cầm góc nhìn thứ nhất)
  function add(root, compile) {
    const seen = new Set(), all = tree(root);
    for (const o of all) for (const m of list(o)) if (!seen.has(key(o, m))) { seen.add(key(o, m)); if (parallel) hidden?.push([o, compile]); }
    gather(all);
  }

  // Trả true khi các việc được chọn đã xong; hết hạn thì để dành cho nhịp sau
  function paint(end, pick = () => true) {
    let left = false;
    for (const p of paints.filter(pick)) {
      if (performance.now() > end) return false;
      let over = true;
      try { over = p.job(end) !== false; } catch (error) { console.warn('Vẽ texture', error); }
      if (over) { paints.splice(paints.indexOf(p), 1); drawn++; } else left = true;
    }
    return !left;
  }
  // Ảnh không thấy trong cảnh (vật liệu giữ riêng) thì coi như cần ngay cho chắc
  const urgent = ({ uses }) => typeof uses === 'function' ? uses() : !uses || uses.some(t => need.has(t) || !known.has(t));
  function finish() { state = 'done'; textures = []; opening = false; onProgress?.(1); }

  return {
    trickle, add, compileShadows, flush,
    // Cảnh được chốt chặn canh giữ, và cách dịch một vật trong đó
    guard(scene, compile) { passes.set(scene, compile); },
    // Vẽ ảnh, tính bảng sáng bằng CPU: dồn vào lúc GPU đang dịch shader. Đã vào game thì làm ngay, trừ khi đang dựng sẵn trong kho.
    // uses: các texture việc này vẽ, hoặc hàm cho biết khung hình đầu có cần tới không
    later(job, uses) { if (opening || patient) paints.push({ job, uses }); else job(Infinity); },
    stock(work) { patient = true; try { return work(); } finally { patient = false; } },
    // Món được lấy ra dùng mà ảnh chưa vẽ xong thì vẽ nốt ngay
    hurry(root) {
      if (patient || opening || !paints.length) return;
      const own = new Set();
      root.traverseVisible(o => texturesOf(o, t => own.add(t)));
      paint(Infinity, ({ uses }) => Array.isArray(uses) && uses.some(t => own.has(t)));
    },
    get done() { return state === 'done'; },
    // Nền đã nạp hết, từ đây khung hình chỉ còn việc vẽ
    get idle() { return state === 'done' && !!hidden && !hidden.length && !textures.length && !paints.length; },
    // objects: vật nằm trong khung hình đầu. order(): nơi gọi renderer.compile cho từng cảnh / lượt vẽ
    begin(scene, objects, order) {
      state = 'busy'; startedAt = performance.now(); shown = 0; settled = false;
      view = objects; need = new Set(); known = new Set();
      for (const o of objects) texturesOf(o, t => need.add(t));
      for (const o of tree(scene)) texturesOf(o, t => known.add(t));
      const simple = () => { paint(Infinity, urgent); finish(); };
      if (!parallel) return simple();
      // Đặt hàng xong GPU bận 1-2 giây, gọi thêm lệnh nào cũng phải đứng chờ: poll() lo phần việc CPU trước
      orders = order(); gather(view);
      // Nhịp riêng bằng hẹn giờ: requestAnimationFrame bị trình duyệt hoãn khi GPU đang bận dịch
      const turn = ++round, tick = () => { if (turn === round && !this.poll(budget())) setTimeout(tick, 0); };
      setTimeout(tick, 0);
    },
    // Mỗi khung chỉ làm việc trong hạn `ms` mili giây rồi trả luồng chính cho trang
    poll(ms = 24) {
      if (state !== 'busy') return state === 'done';
      if (orders) {                         // đặt từng mẻ, giữa hai mẻ trang vẫn nhận phím và cú chạm
        const stop = performance.now() + ms;
        try { do { if (orders.next().done) orders = null; } while (orders && performance.now() < stop); }
        catch (error) { console.warn('Bỏ qua bước dịch shader trước', error); orders = null; round++; paint(Infinity, urgent); finish(); return true; }
        if (orders) return false;
      }
      const end = performance.now() + ms, programs = renderer.info.programs ?? [], clean = paint(end, urgent);
      // Ảnh vẽ xong hoặc giải mã xong muộn thì gom thêm một lượt, khỏi dồn vào khung hình đầu
      if (clean && !settled) { settled = true; gather(view); }
      while (clean && textures.length && performance.now() < end) { upload(); done++; }
      // Chỉ mở chương trình khi TẤT CẢ đã dịch xong: hỏi sớm một cái là phải chờ cả hàng đợi
      let ready = 0;
      for (const p of programs) if (p.isReady()) ready++;
      if (ready === programs.length) for (const p of programs) {
        if (performance.now() > end) break;
        if (!opened.has(p)) { p.getUniforms(); opened.add(p); }
      }
      const waiting = paints.filter(urgent).length;
      const total = programs.length * 2 + textures.length + done + waiting + drawn, got = ready + opened.size + done + drawn;
      onProgress?.(shown = Math.max(shown, Math.min(.99, got / Math.max(1, total))));
      if (clean && !textures.length && opened.size >= programs.length) finish();
      else if (performance.now() - startedAt > limit) { paint(Infinity, urgent); finish(); }
      return state === 'done';
    },
    // Quay về bộ shader đã dịch từ trước: khỏi chờ
    skip() { round++; orders = null; state = 'done'; textures = []; hidden = null; },
    reset() { round++; orders = null; state = 'idle'; done = 0; textures = []; hidden = null; opened = new Set(); sent = new WeakMap(); late = new Map(); lateCasts = new Set(); tried = new WeakSet(); casts = new Map(); casting = new WeakSet(); }
  };
}
