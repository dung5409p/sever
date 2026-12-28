// =============================================================================
// DÁNG CHƠI THỂ THAO
//   Phủ lên dáng đi đứng có sẵn: dẫn bóng, lấy đà, ném rổ, sút, thủ thế và đánh cầu / đệm / đập bóng
//   Tay tìm tới bóng bằng IK hai đoạn, chân trùng gối mà bàn chân vẫn sát đất, đầu nhìn theo bóng
//   Chỉ là hình ảnh: đường bóng và luật chơi vẫn nằm ở sports.js và máy chủ
// =============================================================================
const { abs, acos, atan2, cos, hypot, max, min, sin, PI } = Math;
const clamp = (v, a, b) => max(a, min(b, v));

// Mốc động tác: [thời điểm 0..1, ...giá trị]; nội suy mềm giữa hai mốc
export function track(k, keys) {
  if (k <= keys[0][0]) return keys[0].slice(1);
  for (let i = 1; i < keys.length; i++) {
    if (k > keys[i][0]) continue;
    const a = keys[i - 1], b = keys[i], u = (k - a[0]) / (b[0] - a[0]), s = u * u * (3 - 2 * u);
    return a.slice(1).map((v, j) => v + (b[j + 1] - v) * s);
  }
  return keys.at(-1).slice(1);
}

// Toạ độ theo thân người: x âm là bên phải, z dương là phía trước. Cột cuối của vợt là góc gập cổ tay.
const RACKET = {
  ready: [-0.27, 1.00, 0.30, 0.95],
  high: [[0, -0.36, 1.37, 0.12, 0.35], [0.16, -0.27, 1.30, 0.33, 0.10], [0.42, -0.08, 0.84, 0.39, 0.15], [1, -0.27, 1.00, 0.30, 0.95]],
  low: [[0, -0.36, 0.76, 0.24, -0.35], [0.20, -0.25, 1.02, 0.37, 0.45], [0.45, -0.20, 1.28, 0.33, 0.95], [1, -0.27, 1.00, 0.30, 0.95]]
};
const VOLLEY = {
  ready: [0.13, 0.90, 0.34, 0.075],
  high: [[0, 0.27, 1.36, 0.18, 0], [0.18, 0.19, 1.37, 0.30, -0.05], [0.45, 0.22, 1.10, 0.36, 0.03], [1, 0.13, 0.90, 0.34, 0.075]],
  low: [[0, 0.045, 0.83, 0.37, 0.095], [0.24, 0.045, 1.05, 0.39, 0.02], [0.5, 0.06, 1.00, 0.37, 0.03], [1, 0.13, 0.90, 0.34, 0.075]]
};

export function createSportPoser(T, racketModel) {
  let K = 1, KY = 1;      // tầm với: người thật cao hơn nhưng bóng vẫn bay đúng chỗ cũ, nên độ cao chỉ nâng một phần
  const P = new T.Vector3(), POLE = new T.Vector3(), N = new T.Vector3(), H = new T.Vector3(), B = new T.Vector3(), X = new T.Vector3(1, 0, 0);
  const from = new T.Matrix4(), to = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler();

  const turn = (joint, x, y, z, w) => { if (joint) joint.quaternion.slerp(Q.setFromEuler(E.set(x, y, z)), w); };

  // Đưa cổ tay thứ i (0 phải, 1 trái) tới điểm cho trước, khuỷu chúc xuống và hơi mở ra ngoài
  function reach(actor, i, x, y, z, w) {
    const upper = actor.arms[i], fore = actor.elbows[i], a = -fore.position.y, b = fore.userData.span ??= -fore.children.find(c => c.isBone).position.y;
    P.set(x, y, z).applyMatrix4(actor.body.matrixWorld); upper.parent.worldToLocal(P).sub(upper.position);
    const L = clamp(P.length(), abs(a - b) + 0.03, a + b - 0.003); P.normalize();
    const bend = acos(clamp((L * L - a * a - b * b) / (2 * a * b), -1, 1)), hy = (-a - b * cos(bend)) / L, hz = b * sin(bend) / L;
    POLE.set(i ? 0.6 : -0.6, -1, -0.35); POLE.addScaledVector(P, -POLE.dot(P)).normalize(); N.crossVectors(P, POLE);
    to.makeBasis(N, P, POLE); from.makeBasis(X, H.set(0, hy, hz), B.set(0, -hz, hy)).transpose();
    upper.quaternion.slerp(Q.setFromRotationMatrix(to.multiply(from)), w);
    turn(fore, -bend, 0, 0, w);
  }
  const body = (actor, i, x, y, z, w) => reach(actor, i, x * K, y * KY, z * K, w);
  // Trùng gối một đoạn `drop` mét; drop âm là nhón gót bật lên
  function stance(actor, drop, spread, w) {
    const a = -actor.knees[0].position.y, b = -actor.feet[0].position.y, hop = max(0, -drop), L = min(a + b - max(0, drop), a + b - 0.002);
    const knee = acos(clamp((L * L - a * a - b * b) / (2 * a * b), -1, 1)), hip = acos(clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1));
    for (let i = 0; i < 2; i++) {
      turn(actor.hips[i], -hip, 0, (i ? 1 : -1) * spread, w); turn(actor.knees[i], knee, 0, 0, w); turn(actor.feet[i], hip - knee + hop * 7, 0, (i ? -1 : 1) * spread, w);
    }
    actor.pelvis.position.y += (actor.hipHeight - drop - actor.pelvis.position.y) * w;
  }
  function lookAt(actor, at, w) {
    P.set(at.x, at.y, at.z); actor.torso.worldToLocal(P).sub(actor.head.position); P.y -= actor.build?.g ? 0.036 : 0.22;
    turn(actor.head, clamp(-atan2(P.y, max(0.2, hypot(P.x, P.z))), -0.55, 0.5), clamp(atan2(P.x, P.z), -0.95, 0.95), 0, w);
  }

  const shapes = {
    dribble(actor, p, w, legs) {
      stance(actor, 0.045, 0.10, legs); turn(actor.torso, 0.16, 0.10, 0, w * 0.8);
      turn(actor.arms[1], -0.30, 0, 0.50, w * 0.8); turn(actor.elbows[1], -0.85, 0, 0, w * 0.8);
      return () => { const b = local(actor, p.ball); reach(actor, 0, b.x, max(0.80, b.y + p.r + 0.015 * K), b.z - 0.03 * K, w); lookAt(actor, p.look, w * 0.7); };
    },
    // Giữ bóng hai tay trước ngực, càng nhiều lực càng trùng gối
    aim(actor, p, w, legs) {
      stance(actor, 0.03 + 0.085 * p.power, 0.10, legs); turn(actor.torso, 0.07 + p.power * 0.06, 0, 0, w * 0.85);
      return () => { const b = local(actor, p.ball), x = b.x, y = b.y, z = b.z; for (const i of [0, 1]) reach(actor, i, x + (i ? 1 : -1) * p.r * 0.88, y - 0.05 * K, z - 0.09 * K, w); lookAt(actor, p.look, w * 0.8); };
    },
    hold(actor, p, w, legs) {
      stance(actor, 0.02, 0.08, legs);
      return () => { const b = local(actor, p.ball), x = b.x, y = b.y, z = b.z; if (p.racket) { reach(actor, 1, x + 0.015, y - 0.035, z - 0.015, w); body(actor, 0, ...RACKET.ready.slice(0, 3), w); wrist(actor, 0.95); } else for (const i of [0, 1]) reach(actor, i, x + (i ? 1 : -1) * p.r * 0.86, y - 0.06 * K, z - 0.08 * K, w); lookAt(actor, p.look, w * 0.6); };
    },
    shoot(actor, p, w, legs) {
      const [y, z, lift, on] = track(p.k, [[0, 1.30, 0.30, 0.02, 1], [0.22, 1.42, 0.24, -0.075, 1], [0.5, 1.37, 0.26, 0, 1], [1, 1.0, 0.24, 0.0, 0]]);
      stance(actor, lift, 0.09, legs * on); turn(actor.torso, -0.05, 0, 0, w * on);
      return () => { body(actor, 0, -0.27, y, z, w * on); body(actor, 1, 0.27, y - 0.05 - p.k * 0.12, z - 0.02, w * on); lookAt(actor, p.look, w * 0.85); };
    },
    kick(actor, p, w) {
      const [hip, knee, lean, on] = track(p.k, [[0, -0.55, 0.75, -0.05, 1], [0.15, -1.42, 0.06, -0.24, 1], [0.42, -0.95, 0.22, -0.12, 1], [1, 0, 0.05, 0, 0]]), v = w * on;
      stance(actor, 0.022, 0.05, v); turn(actor.hips[0], hip, 0, -0.04, v); turn(actor.knees[0], knee, 0, 0, v); turn(actor.feet[0], 0.45, 0, 0, v);
      turn(actor.torso, lean, 0.22, 0, v); turn(actor.arms[1], -0.95, 0, 0.55, v); turn(actor.elbows[1], -0.45, 0, 0, v); turn(actor.arms[0], 0.70, 0, -0.55, v); turn(actor.elbows[0], -0.40, 0, 0, v);
      return () => lookAt(actor, p.look, w * 0.8);
    },
    racket(actor, p, w, legs) {
      const [x, y, z, cock] = p.k === null ? RACKET.ready : track(p.k, p.high ? RACKET.high : RACKET.low), swing = p.k === null ? 0 : sin(PI * min(1, p.k * 1.6));
      stance(actor, 0.055 - (p.high ? 0.09 : 0) * swing, 0.13, legs); turn(actor.torso, 0.13 + swing * (p.high ? 0.12 : -0.10), 0.18 - swing * 0.45, 0, w * 0.85);
      return () => { body(actor, 0, x, y, z, w); body(actor, 1, 0.27, 0.98 + swing * 0.10, 0.26 - swing * 0.12, w * 0.85); wrist(actor, cock); lookAt(actor, p.look, w * 0.85); };
    },
    volley(actor, p, w, legs) {
      const [x, y, z, drop] = p.k === null ? VOLLEY.ready : track(p.k, p.high ? VOLLEY.high : VOLLEY.low);
      stance(actor, drop, 0.13, legs); turn(actor.torso, 0.16 - (p.high && p.k !== null ? 0.12 * sin(PI * p.k) : 0), 0, 0, w * 0.85);
      return () => { body(actor, 0, -x, y, z, w); body(actor, 1, x, y, z, w); lookAt(actor, p.look, w * 0.85); };
    }
  };
  const L = new T.Vector3(), local = (actor, at) => actor.body.worldToLocal(L.set(at.x, at.y, at.z));
  const wrist = (actor, cock) => { actor.sport.racket?.rotation.set(-cock, 0, 0); };

  // pose: mô tả từ sports.poseOf(), null khi không chơi
  return function apply(actor, pose, dt, moving) {
    const s = actor.sport ??= { w: 0, last: null, racket: null };
    if (!pose && !s.last) return;
    if (pose) s.last = pose;
    const p = s.last, quick = p.k !== undefined && p.k !== null;
    s.w = pose ? min(1, s.w + dt * (quick ? 18 : 7)) : max(0, s.w - dt * 6);
    const armed = Boolean(pose?.racket); K = actor.build?.scale ?? 1; KY = 1 + (K - 1) * 0.62;
    if (armed && !s.racket && racketModel) { s.racket = racketModel.clone(); s.racket.visible = s.racket.matrixAutoUpdate = true; actor.classicHandMount.add(s.racket); }
    if (s.racket) s.racket.visible = armed;
    if (!actor.wasRetargeting) actor.pelvis.position.y = actor.hipHeight;
    if (s.w <= 0) { s.last = null; if (!actor.wasRetargeting) for (const j of [...actor.arms, ...actor.elbows]) j.rotation.y = 0; return; }
    const w = s.w * s.w * (3 - 2 * s.w), hands = shapes[p.kind](actor, p, w * (1 - 0.25 * moving), w * (1 - moving));
    // Thân, chân đặt xong mới biết vai ở đâu để tay với tới bóng
    actor.body.updateMatrixWorld(true);
    hands();
  };
}
