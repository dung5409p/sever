// =============================================================================
// VẬT PHẨM NÉM RA NGOÀI
//   plan    người ném tính đường bay thật: trọng lực, nảy theo mặt chạm, trượt nốt rồi nằm yên
//   add     món đang rơi của mình hay của bạn khác; mọi máy vẽ lại đúng đường bay người ném gửi lên
//   update  bay, nảy, vòng đếm ngược dưới đất, nhấp nháy 2 giây cuối rồi biến mất
//   Luật nằm ở máy chủ (server/index.js): món rơi sống đúng `left` mili giây, không ai nhặt thì xóa hẳn.
//   Một chặng bay: [giây, x, y, z, vx, vy, vz, hãm]. hãm > 0 là trượt trên mặt trong từng ấy giây.
//   Chặng cuối là chỗ nằm: [giây, x, y, z, nx, ny, nz, -1], n là pháp tuyến của mặt đỡ.
// =============================================================================
import {restWhileHidden} from '/still-nodes.js';
const G = 9.8, STEP = .05, HOLD = .20, BLINK = 2.1, LEAVE = .24, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = u => u * u * (3 - 2 * u);

// scale: cỡ khi nằm dưới đất (to hơn thật một chút cho dễ thấy); turn: tư thế nằm; spin: vòng quay mỗi giây; flat: xoay ngang thay vì lộn nhào
// size: kích thước thật cho món có thân xe tải về muộn, chưa đo được lúc dựng
const KIND = {
  bread:   { scale: 1.6,  turn: [0, Math.PI / 2, 0], spin: 1.9, sound: 'drop_soft' },
  rice:    { scale: 1.45, turn: [0, 0, 0], spin: .8, flat: true, sound: 'drop_box' },
  tea:     { scale: 1.5,  turn: [0, 0, 0], spin: 1.5, sound: 'drop_box' },
  ak47:    { scale: 1.15, turn: [0, 0, Math.PI / 2], spin: 1.2, flat: true, sound: 'drop_metal' },
  lighter: { scale: 3.0,  turn: [Math.PI / 2, 0, 0], spin: 2.6, sound: 'drop_click' },
  lambo:   { scale: .19,  turn: [0, 0, 0], spin: .9, flat: true, sound: 'drop_metal', size: [2.03, 1.14, 4.78] },
  tank:    { scale: .15,  turn: [0, 0, 0], spin: .7, flat: true, sound: 'drop_metal' }
};

export function createItemDrops(T, scene, factory, { cast, ground, free, triggerAudio = () => {} }) {
  const root = new T.Group(); root.name = 'item_drops'; root.userData.noRaycast = true; root.matrixAutoUpdate = false; scene.add(root);
  const live = new Map(), pools = {}, gone = [], v = () => new T.Vector3();
  const A = v(), B = v(), N = v(), P = v(), S = v(), V = v(), HAND = v(), AXIS = v(), UP = new T.Vector3(0, 1, 0), Q = new T.Quaternion(), R = new T.Quaternion();

  // Vòng dưới đất: nền sẫm mờ cho nổi cả lúc nắng gắt, cung sáng ngắn dần theo thời gian còn lại
  const ringGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const ringMaterial = () => new T.ShaderMaterial({
    uniforms: { uLeft: { value: 1 }, uK: { value: 0 }, uTime: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vP; uniform float uLeft, uK, uTime;
      void main(){
        float r = length(vP), w = fwidth(r) * 1.2, a = atan(vP.x, vP.y) / 6.2831853; a = a < 0. ? a + 1. : a;
        float band = smoothstep(.80 - w, .80 + w, r) * (1. - smoothstep(.93 - w, .93 + w, r));
        float edge = smoothstep(.76 - w, .76 + w, r) * (1. - smoothstep(.975 - w, .975 + w, r));
        float on = band * (1. - smoothstep(uLeft - .004, uLeft + .004, a));
        float pulse = uLeft < .3 ? .72 + .28 * sin(uTime * 12.) : 1.;
        vec3 glow = mix(vec3(1., .20, .10), vec3(1., .74, .24), smoothstep(.20, .34, uLeft));
        float pool = (1. - smoothstep(.05, .76, r)) * .20;
        gl_FragColor = vec4(mix(vec3(.020, .030, .055), glow * 1.35, max(on * pulse, step(r, .76) * .85)), max(edge * .50, max(on * .96, pool)) * uK);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });

  // Mỗi món: trục xoay đặt đúng tâm khối trong tư thế nằm, h là nửa chiều cao để vừa chạm mặt đất
  function build(item) {
    const kind = KIND[item], made = { ak47: factory.createAK47, lighter: factory.createLighter, lambo: () => factory.createLamborghini('yellow'), tank: factory.createTank }[item]?.() ?? factory.createFoodProp(item);
    const node = new T.Group(), body = new T.Group(), pose = new T.Group(), ring = new T.Mesh(ringGeo, ringMaterial());
    pose.rotation.set(...kind.turn); pose.add(made.group); body.add(pose); node.add(body);
    made.setLit?.(false); made.setHeadlights?.(false); made.setNitro?.(false);
    for (let i = 0; i < 40 && item === 'lighter'; i++) made.update(0);
    if (item === 'lambo' || item === 'tank') made.update({ dt: .016, t: 0 });
    node.updateMatrixWorld(true);
    // Chỉ đo phần nhìn thấy: luồng đèn pha, lửa nitro đang tắt mà tính vào thì tâm lệch hẳn
    const box = new T.Box3(), part = new T.Box3();
    (function grow(o) { if (!o.visible) return; if (o.isMesh) box.union(part.setFromObject(o, true)); else o.children.forEach(grow); })(pose);
    if (kind.size) { box.min.set(-kind.size[0] / 2, 0, -kind.size[2] / 2); box.max.set(kind.size[0] / 2, kind.size[1], kind.size[2] / 2); }
    const c = box.getCenter(v()), size = box.getSize(v());
    pose.position.copy(c).negate();
    node.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.noRaycast = true; } });
    ring.renderOrder = 3; ring.userData.noRaycast = true; ring.scale.setScalar(clamp(Math.max(size.x, size.z) * kind.scale * 1.42, .62, 1.3));
    node.visible = ring.visible = false; root.add(restWhileHidden(T, node), restWhileHidden(T, ring));
    return { item, made, node, body, ring, h: size.y / 2 * kind.scale, half: size.multiplyScalar(kind.scale / 2).clone() };
  }
  const take = item => (pools[item] ??= []).pop() ?? build(item);
  const measure = {};
  const heightOf = item => { if (!measure[item]) { const m = take(item); measure[item] = m.h; pools[item].push(m); } return measure[item]; };
  function store(d) {
    d.model.node.visible = d.model.ring.visible = false;
    if (pools[d.item].length < 3) pools[d.item].push(d.model);
    else { root.remove(d.model.node, d.model.ring); d.model.ring.material.dispose(); }
  }

  // ---------------------------------------------------------------------------
  // Đường bay
  // ---------------------------------------------------------------------------
  // Cây dò tia chưa dựng xong (vài giây đầu) thì dùng lưới đi lại của nhân vật thay thế
  function touch(from, dir, far) {
    const hit = cast(from, dir, far);
    if (hit !== undefined) return hit && { d: hit.distance, n: N.copy(hit.normal) };
    B.copy(from).addScaledVector(dir, far);
    const floor = ground(B.x, B.z, from.y);
    if (B.y < floor && from.y >= floor) return { d: far * (from.y - floor) / Math.max(1e-6, from.y - B.y), n: N.copy(UP) };
    return free(B.x, B.z, from.y) ? null : { d: 0, n: N.set(-dir.x, 0, -dir.z).normalize() };
  }
  const leg = (t, p, u, stop) => [t, p.x, p.y, p.z, u.x, u.y, u.z, stop].map(x => Math.round(x * 1000) / 1000);

  // chest: giữa ngực người ném, from: chỗ bàn tay buông, vel: vận tốc lúc buông (đều là Vector3)
  function plan(item, chest, from, vel) {
    const h = heightOf(item), p = P.copy(from), u = V.copy(vel), legs = [];
    // Đứng sát tường: tay không được thò qua bên kia
    let len = A.subVectors(p, chest).length();
    if (len > .01) { const wall = touch(chest, A.divideScalar(len), len + h); if (wall && wall.d < len + h) p.copy(chest).addScaledVector(A, Math.max(0, wall.d - h - .03)); }
    legs.push(leg(0, p, u, 0));
    let t = 0, n = null;
    for (let hits = 0; t < 5.6 && hits < 7;) {
      S.copy(u).multiplyScalar(STEP); S.y -= .5 * G * STEP * STEP;
      const L = S.length(); S.divideScalar(L);
      const hit = touch(p, S, L + h * 1.8), facing = hit ? Math.max(.18, -S.dot(hit.n)) : 1, go = hit ? hit.d - h / facing : L;
      if (!hit || go >= L) { p.addScaledVector(S, L); u.y -= G * STEP; t += STEP; continue; }
      const dt = STEP * clamp(go / L, 0, 1);
      p.addScaledVector(u, dt); p.y -= .5 * G * dt * dt; u.y -= G * dt; t += dt; hits++;
      n = hit.n.clone();
      const into = u.dot(n), flat = n.y > .55;
      u.addScaledVector(n, -into);                       // phần trượt dọc mặt
      if (flat && (-into < 3.1 || hits === 7)) { u.multiplyScalar(.62); break; }
      u.multiplyScalar(flat ? .60 : .78).addScaledVector(n, -into * (flat ? .34 : .30));
      legs.push(leg(t, p, u, 0)); n = null;
    }
    if (!n) { n = UP.clone(); p.y = Math.max(p.y, ground(p.x, p.z, p.y) + h); u.set(0, 0, 0); }
    // Trượt nốt một đoạn ngắn, dừng trước chướng ngại và không trượt khỏi mép bàn, bậc thềm
    const speed = Math.min(1.7, u.length()), stop = speed * .22;
    if (speed > .15) {
      u.setLength(speed); A.copy(u).normalize();
      let reach = speed * stop / 2;
      const wall = touch(p, A, reach + h + .02); if (wall) reach = Math.max(0, wall.d - h - .02);
      B.copy(p).addScaledVector(A, reach).addScaledVector(n, .02);
      const under = touch(B.clone(), S.copy(n).negate(), h + .07);
      if (reach > .012 && under) { const dur = 2 * reach / speed; legs.push(leg(t, p, u, dur)); p.addScaledVector(A, reach); t += dur; }
    }
    legs.push(leg(t, p, n, -1));
    return legs;
  }

  // Góc lộn còn lại tới lúc nằm yên: mỗi lần nảy quay chậm đi, cuối cùng luôn về đúng tư thế nằm
  function spins(legs, rate) {
    const out = [0]; let w = rate * TAU * Math.pow(.55, legs.length - 2);
    const speeds = [];
    for (let i = legs.length - 2; i >= 0; i--) { speeds[i] = legs[i][7] > 0 ? 0 : w; if (legs[i][7] <= 0) w /= .55; }
    for (let i = legs.length - 2; i >= 0; i--) out.unshift(out[0] + speeds[i] * (legs[i + 1][0] - legs[i][0]));
    return { left: out, speeds };
  }

  const settled = d => d.legs.at(-1);
  // Độ cao tâm món ở từng lần chạm sàn (chạm tường thì bỏ qua): lúc lộn nhào không được cắm xuống dưới mức này
  const contacts = legs => legs.map((g, i) => {
    if (!i) return null;
    const b = legs[i - 1], falling = b[7] > 0 || b[5] - G * (g[0] - b[0]) < 0;
    return falling && (g[7] !== 0 || g[5] >= 0) ? g[2] : null;
  });
  function add({ id, key, by, item, color, legs, age = 0, left = 10000, life = 10000 }) {
    if (!KIND[item] || !Array.isArray(legs) || legs.length < 2 || gone.includes(id)) return null;
    const mine = key ? [...live.values()].find(d => d.key === key) : null, now = performance.now();
    if (mine) {
      // Món mình vừa ném: giữ nguyên hình đang bay, chỉ nhận số hiệu và giờ xóa của máy chủ
      if (!mine.id) { live.delete(mine.key); mine.id = id; live.set(id, mine); }
      mine.until = now + left; mine.life = life; return mine;
    }
    if (id && live.has(id)) return live.get(id);
    const model = take(item), first = legs[0], end = legs.at(-1);
    measure[item] ??= model.h;
    const turn = spins(legs, KIND[item].spin), dir = Math.atan2(first[4], first[6]);
    const d = { id, key, by, item, legs, model, turn, life, floors: contacts(legs), at: now - age + HOLD * 1000, until: now + left, heard: 0, yaw: dir, phase: 'fly', released: false, hand: v(), normal: new T.Quaternion().setFromUnitVectors(UP, N.set(end[4], end[5], end[6]).normalize()) };
    if (item === 'lambo') model.made.setColor?.(color || 'yellow');
    model.ring.position.set(end[1], end[2], end[3]).addScaledVector(N, .012 - model.h); model.ring.quaternion.copy(d.normal); model.ring.material.uniforms.uK.value = 0;
    if (now - d.at > end[0] * 1000) { d.heard = legs.length; d.released = true; }
    live.set(id ?? key, d);
    return d;
  }

  // reason.by có thì món bay về tay người nhặt, không thì tan tại chỗ
  function remove(id, by = null) {
    const d = live.get(id);
    if (id && !gone.includes(id)) { gone.push(id); if (gone.length > 160) gone.shift(); }
    if (!d || d.phase === 'taken' || d.phase === 'leave') return;
    d.phase = by ? 'taken' : 'leave'; d.taker = by; d.changed = performance.now(); d.from = d.model.node.position.clone();
  }

  function pose(d, s) {
    const { legs, model } = d, kind = KIND[d.item], last = legs.length - 1;
    let k = 0; while (k < last && legs[k + 1][0] <= s) k++;
    const g = legs[k], dt = Math.max(0, s - g[0]), node = model.node;
    if (k === last) { node.position.set(g[1], g[2], g[3]); node.quaternion.copy(d.normal).multiply(Q.setFromAxisAngle(UP, d.yaw)); return k; }
    const m = g[7] > 0 ? dt - dt * dt / (2 * g[7]) : dt, angle = d.turn.left[k] - d.turn.speeds[k] * dt;
    node.position.set(g[1] + g[4] * m, g[2] + g[5] * m - (g[7] > 0 ? 0 : .5 * G * dt * dt), g[3] + g[6] * m);
    // Nghiêng dần theo mặt đỡ ở chặng cuối
    const u = clamp(dt / Math.max(.01, legs[k + 1][0] - g[0]), 0, 1), tilt = kind.flat ? Math.sin(angle * 1.7) * .20 * Math.min(1, angle) : -angle;
    Q.setFromAxisAngle(UP, d.yaw); node.quaternion.identity();
    if (k >= last - 1) node.quaternion.slerp(d.normal, u);
    node.quaternion.multiply(Q).multiply(R.setFromAxisAngle(AXIS.set(1, 0, 0), tilt));
    if (kind.flat) node.quaternion.multiply(R.setFromAxisAngle(UP, angle));
    // Khối đang nghiêng thì nhấc lên cho góc dưới vừa chạm nền chứ không cắm xuống
    const { half } = model, reach = kind.flat ? Math.max(half.x, half.z) : half.z, tall = Math.abs(Math.cos(tilt)) * half.y + Math.abs(Math.sin(tilt)) * reach - half.y;
    const c0 = d.floors[k], c1 = d.floors[k + 1], base = c0 === null ? c1 === null || u < .5 ? null : c1 : c1 === null ? u < .5 ? c0 : null : c0 + (c1 - c0) * u * u;
    if (base !== null) node.position.y = Math.max(node.position.y, base + tall);
    return k;
  }

  // people: nhân vật đang có trong cảnh; focus: chỗ người chơi đang đứng, để tiếng rơi xa thì nhỏ
  function update(t, { people, focus }) {
    if (!live.size) return;
    const now = performance.now();
    for (const [id, d] of live) {
      const { model } = d, node = model.node, kind = KIND[d.item], s = (now - d.at) / 1000, left = (d.until - now) / 1000, land = settled(d)[0];
      const actor = people.get(d.phase === 'taken' ? d.taker : d.by), wrist = actor?.body.visible ? actor.joints?.hand_r : null;
      if (d.phase === 'taken') {
        const u = clamp((now - d.changed) / 1000 / LEAVE, 0, 1);
        if (u >= 1) { live.delete(id); store(d); continue; }
        if (wrist) wrist.getWorldPosition(HAND); else if (actor) HAND.copy(actor.body.position).setY(actor.body.position.y + 1.15); else HAND.copy(d.from).setY(d.from.y + .8);
        node.position.lerpVectors(d.from, HAND, ease(u)); node.position.y += Math.sin(u * Math.PI) * .25;
        node.scale.setScalar(kind.scale * (1 - .75 * u)); model.ring.material.uniforms.uK.value = 1 - u;
        continue;
      }
      if (d.phase === 'fly' && left <= 0) { d.phase = 'leave'; d.changed = now; if (d.id) remove(d.id); }
      if (d.phase === 'leave') {
        const u = clamp((now - d.changed) / 1000 / LEAVE, 0, 1);
        if (u >= 1) { live.delete(id); store(d); continue; }
        node.visible = true; node.scale.setScalar(kind.scale * (1 - ease(u))); model.ring.material.uniforms.uK.value = 1 - u;
        continue;
      }
      if (s < 0) {
        // Đang vung tay: món nằm trong bàn tay (súng, bật lửa đã có sẵn trên tay thì khỏi vẽ thêm)
        const held = d.item === 'ak47' || d.item === 'lighter';
        node.visible = Boolean(wrist) && !held;
        if (wrist) { wrist.getWorldPosition(HAND); d.hand.copy(HAND); d.gripped = true; node.position.copy(HAND); node.quaternion.setFromAxisAngle(UP, d.yaw); node.scale.setScalar(Math.min(1, kind.scale)); }
        continue;
      }
      node.visible = left > BLINK || (left * (left < 1 ? 8 : 5)) % 1 < .66;
      const k = pose(d, s), grow = ease(clamp(s / .45, 0, 1));
      if (!d.released && d.gripped) { const u = clamp(s / .14, 0, 1); node.position.lerpVectors(d.hand, S.copy(node.position), ease(u)); if (u >= 1) d.released = true; }
      node.scale.setScalar(Math.min(1, kind.scale) + (kind.scale - Math.min(1, kind.scale)) * grow);
      if (k > d.heard) {
        d.heard = k;
        const g = d.legs[k - 1], fall = g[7] > 0 ? 0 : Math.abs(g[5] - G * (d.legs[k][0] - g[0])), far = focus ? node.position.distanceTo(focus) : 0;
        const level = clamp(fall / 5.5, .12, 1) * clamp(1.15 - far / 24, 0, 1);
        if (fall > .5 && level > .03) triggerAudio(kind.sound, level);
      }
      const ring = model.ring, uniforms = ring.material.uniforms;
      ring.visible = s > land * .6;
      uniforms.uTime.value = t; uniforms.uLeft.value = clamp(d.id ? left * 1000 / d.life : 1, 0, 1);
      uniforms.uK.value = clamp((s - land * .6) / .3, 0, 1) * clamp(left / .3, 0, 1);
    }
  }

  return {
    plan, add, remove, update,
    // Bỏ hẳn, không hiệu ứng: máy chủ từ chối cú ném
    cancel(key) { for (const [id, d] of live) if (d.key === key) { live.delete(id); store(d); } },
    // Danh sách đang sống ở máy chủ tại thời điểm `asked`: thêm món chưa thấy, bỏ món đã hết
    sync(list, asked) {
      const known = new Set(list.map(d => d.id));
      for (const d of list) if (!live.has(d.id)) add(d);
      for (const d of [...live.values()]) if (d.id && !known.has(d.id) && d.at < asked - 400 && d.phase === 'fly') remove(d.id);
    },
    // Món nằm gần nhất trong tầm với
    near(me) {
      let best = null, reach = 1.55; const now = performance.now();
      for (const d of live.values()) {
        const g = settled(d), s = (now - d.at) / 1000, left = (d.until - now) / 1000;
        if (!d.id || d.phase !== 'fly' || s < g[0] || left < .25 || g[2] - me.y > 1.9 || me.y - g[2] > 1.1) continue;
        const r = Math.hypot(g[1] - me.x, g[3] - me.z);
        if (r < reach) { reach = r; best = { id: d.id, item: d.item, left: Math.ceil(left) }; }
      }
      return best;
    },
    // Dựng sẵn lúc rảnh để cú ném đầu tiên không khựng; trả về các khối cần dịch shader
    prepare(item) { const m = take(item); measure[item] ??= m.h; pools[item].push(m); return [m.node, m.ring]; },
    get count() { return live.size; }
  };
}
