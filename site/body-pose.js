// =============================================================================
// DÁNG TAY CHÂN BÁM ĐỒ VẬT
//   ride   ngồi yên xe đạp, tay nắm tay lái, bàn chân đi theo bàn đạp (tay phải rảnh thì cầm súng, bật lửa)
//   rifle  cầm súng hai tay: tay phải ở tay cầm, tay trái đỡ ốp tay, thân xoay nghiêng
//   wave   giơ tay vẫy bên cạnh đầu, không che mặt
//   sit    ngồi ghế: hai bàn chân chạm sàn, tay để trên bàn trước mặt hoặc trên đùi
//   toss   vung tay phải ném đồ: đưa ra sau tai, vụt lên trước, buông tay rồi hạ xuống theo đà
//   place  đặt một bàn tay vào điểm bất kỳ: chống lên quầy, đưa lên vành mũ chào (nhân viên trường dùng)
//   Tay và chân tính bằng IK hai đoạn trong hệ toạ độ của thân, nên bốc đầu, nhún, cúi người vẫn khớp.
//   Mốc xe đạp lấy theo bicycle(), mốc súng theo rifle() trong item-models.js: đổi ở đó thì đổi cả ở đây.
//   Người thật là cùng khung xương phóng lên `scale` lần: đồ vật giữ cỡ thật nên mốc của chúng chia cho scale.
// =============================================================================
const { abs, acos, asin, cos, max, min, sin } = Math;
const clamp = (v, a, b) => max(a, min(b, v));

const BIKE = {
  hip: [0, 0.872, -0.214],                       // khớp hông khi ngồi trên yên
  grip: [0.230, 0.901, 0.264], axis: [-0.013, 0.0405, 0.125],   // giữa tay nắm bên trái, hướng từ đuôi ra đầu tay nắm
  axle: [0.300, -0.060], pedal: [0.112, 0.125]   // trục giữa (y, z), bàn đạp (lệch ngang, bán kính giò)
};
const GUN = { grip: [0, -0.005, -0.009], axis: [0, 0.965, 0.262], guard: [0, 0.078, 0.205] };
// Tâm nắm tay so với cổ tay (lệch về phía lòng bàn tay, dọc ngón), đế giày và ức bàn chân so với cổ chân
const FIST = [0.020, -0.045], SOLE = 0.0486, BALL = 0.055, LEAN = 0.50, CHEST = 0.34364, PAD = 0.076, TOON = { scale: 1, fist: FIST };

// Cú ném: [phần thời gian, bàn tay so với điểm giữa hai vai (x, y, z), cổ tay gập tới, thân xoay]
const TOSS = [[0, -0.21, -0.30, 0.16, 1.0, 0], [0.13, -0.30, 0.13, -0.10, -0.75, -0.34], [0.33, -0.19, 0.29, 0.29, 0.35, 0.16], [0.52, -0.02, -0.02, 0.41, 1.30, 0.34], [0.78, -0.10, -0.34, 0.24, 1.10, 0.10], [1, -0.20, -0.38, 0.10, 0.9, 0]];
export const TOSS_TIME = 0.62;

let shared = null;
export const bodyPoser = T => shared ??= createBodyPoser(T);

function createBodyPoser(T) {
  const v = () => new T.Vector3(), m = () => new T.Matrix4(), q = () => new T.Quaternion();
  const P = v(), POLE = v(), N = v(), H = v(), B = v(), X = v(), Y = v(), Z = v(), C = v(), G = v(), RIGHT = new T.Vector3(1, 0, 0), UP = new T.Vector3(0, 1, 0);
  const root = m(), seat = m(), trunk = m(), chest = m(), inv = m(), from = m(), to = m(), Q = q(), R = q(), D = q(), seatQ = q(), armQ = q(), E = new T.Euler();

  // Đưa đầu đoạn dưới tới P (hệ của khớp cha); side = -1 khuỷu tay, +1 đầu gối; POLE là hướng khuỷu / gối chỉ ra
  function limb(upper, lower, a, b, side, w = 1) {
    P.sub(upper.position);
    const L = clamp(P.length(), abs(a - b) + 0.03, a + b - 0.002); P.normalize();
    const bend = acos(clamp((L * L - a * a - b * b) / (2 * a * b), -1, 1)), hy = (-a - b * cos(bend)) / L, hz = -side * b * sin(bend) / L;
    POLE.multiplyScalar(-side).addScaledVector(P, -POLE.dot(P)).normalize(); N.crossVectors(P, POLE);
    to.makeBasis(N, P, POLE); from.makeBasis(RIGHT, H.set(0, hy, hz), B.set(0, -hz, hy)).transpose();
    upper.quaternion.slerp(R.setFromRotationMatrix(to.multiply(from)), w); lower.quaternion.slerp(R.setFromEuler(E.set(side * bend, 0, 0)), w);
  }
  // Q là hướng của khớp cuối trong hệ thân -> góc riêng so với đoạn dưới
  const settle = (tip, parentQ, upper, lower, w = 1) => tip.quaternion.slerp(R.copy(parentQ).multiply(upper.quaternion).multiply(lower.quaternion).invert().multiply(Q), w);
  const basis = out => out.setFromRotationMatrix(to.makeBasis(X, Y.crossVectors(Z, X), Z));

  // Ma trận thân trong hệ của xe / chân đế; C là điểm giữa hai vai
  function frame({ rig, pelvis, torso }) {
    root.compose(rig.position, rig.quaternion, rig.scale);
    pelvis.updateMatrix(); seat.multiplyMatrices(root, pelvis.matrix); torso.updateMatrix(); trunk.multiplyMatrices(seat, torso.matrix);
    seatQ.copy(rig.quaternion).multiply(pelvis.quaternion); C.set(0, CHEST, 0).applyMatrix4(trunk);
  }
  // Bàn tay thứ i ôm lấy điểm P với hướng Q; khuỷu chỉ theo (px, py, pz)
  function hold(actor, i, w, px, py, pz) {
    const { fist } = actor.build ?? TOON; P.add(H.set((i ? 1 : -1) * fist[0], -fist[1], 0).applyQuaternion(Q)); reach(actor, i, w, px, py, pz);
  }
  // Như trên nhưng P là chính cổ tay
  function reach(actor, i, w, px, py, pz) {
    const s = i ? 1 : -1, upper = actor.arms[i], lower = actor.elbows[i], hand = i ? actor.joints.hand_l : actor.joints.hand_r, clavicle = upper.parent;
    clavicle.updateMatrix(); chest.multiplyMatrices(trunk, clavicle.matrix); P.applyMatrix4(inv.copy(chest).invert());
    POLE.set(s * px, py, pz); limb(upper, lower, -lower.position.y, -hand.position.y, -1, w);
    armQ.copy(seatQ).multiply(actor.torso.quaternion).multiply(clavicle.quaternion); settle(hand, armQ, upper, lower, w);
  }

  // Tay phải cầm đồ: trục nắm tay theo tay cầm của món đồ, lòng bàn tay hướng vào thân
  X.set(1, 0, 0); Z.set(...GUN.axis).normalize(); const gunHand = basis(q()), gunInHand = gunHand.clone().invert();
  Z.set(0, 1, 0); const uprightHand = basis(q()), uprightInHand = uprightHand.clone().invert();
  X.set(0, -1, 0); Z.set(0, 0, 1); const guardHand = basis(q());
  // Chỗ đặt món đồ (cỡ thật) trong bàn tay của khung xương đã phóng
  const put = (g, { scale, fist }, x, y, z, turn) => { g.scale.setScalar(1 / scale); g.quaternion.copy(turn); g.position.set(x, y, z).applyQuaternion(turn).multiplyScalar(-1 / scale); g.position.x += fist[0]; g.position.y += fist[1]; };

  function aimRight(actor, held, w, forward) {
    const k = (actor.build ?? TOON).scale;
    if (held === 'ak47') { D.setFromEuler(E.set(0, 0.07, 0)); G.copy(C).add(H.set(-0.150, -0.150, forward)); Q.copy(D).multiply(gunHand); P.set(...GUN.grip).multiplyScalar(1 / k).applyQuaternion(D).add(G); }
    else { Q.copy(uprightHand); P.copy(C).add(H.set(-0.170, -0.130, 0.300)); }
    hold(actor, 0, w, 0.9, -0.8, -0.7);
  }

  function ride(actor, { tilt = 0, sway = 0, breath = 0, look = 0, held = null }) {
    const { rig, pelvis, torso, head, hips, knees, feet, bike } = actor, beat = bike.crank.rotation.x, k = (actor.build ?? TOON).scale;
    rig.rotation.set(0, 0, 0); rig.scale.set(1, 1, 1);
    rig.position.set(0, (BIKE.hip[1] - PAD) / k + PAD - actor.hipHeight, BIKE.hip[2] / k);
    pelvis.position.set(sin(beat) * 0.006 * sway, actor.hipHeight, 0); pelvis.rotation.set(0.16, sin(beat) * 0.035 * sway, cos(beat) * 0.02 * sway);
    torso.rotation.set(LEAN - 0.16 + tilt * 0.28 + breath, -pelvis.rotation.y + (held ? 0.16 : 0), -pelvis.rotation.z + sin(beat) * 0.018 * sway);
    head.rotation.set(-LEAN + 0.14 + tilt * 0.36, look - (held ? 0.16 : 0), 0);
    frame(actor);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, down = s * cos(beat), tip = 0.17 + 0.15 * down, px = BIKE.pedal[0] / k, pr = BIKE.pedal[1] / k, oy = SOLE + 0.012 / k, oz = -BALL;
      // Bàn đạp giữ gần ngang; mũi chân chúi dần khi đạp xuống
      if (bike.pedals?.[i]) bike.pedals[i].rotation.x = tip - beat;
      P.set(s * (px - 0.006), BIKE.axle[0] / k - s * pr * cos(beat) + oy * cos(tip) - oz * sin(tip), BIKE.axle[1] / k - s * pr * sin(beat) + oy * sin(tip) + oz * cos(tip));
      P.applyMatrix4(inv.copy(seat).invert()); POLE.set(s * 0.20, 0.30, 1);
      limb(hips[i], knees[i], -knees[i].position.y, -feet[i].position.y, 1);
      Q.setFromEuler(E.set(tip, s * 0.07, 0)); settle(feet[i], seatQ, hips[i], knees[i]);
      if (!i && held) { aimRight(actor, held, 1, 0.26); continue; }
      // Trục nắm tay trùng trục tay nắm, cổ tay ngả vào trong
      Z.set(s * BIKE.axis[0], BIKE.axis[1], BIKE.axis[2]).normalize(); X.copy(RIGHT).addScaledVector(Z, -Z.x).normalize(); basis(Q);
      Q.premultiply(R.setFromAxisAngle(Z, s * 0.38)); P.set(s * BIKE.grip[0], BIKE.grip[1], BIKE.grip[2]).multiplyScalar(1 / k);
      hold(actor, i, 1, 0.75, -1, -0.30);
    }
  }

  // w: 0 là dáng đang có, 1 là cầm hẳn hai tay
  function rifle(actor, w) {
    const { torso, head } = actor;
    torso.quaternion.multiply(R.setFromAxisAngle(UP, -0.46 * w)); head.quaternion.premultiply(R.setFromAxisAngle(UP, 0.46 * w));
    frame(actor); aimRight(actor, 'ak47', w, 0.165);
    Q.copy(D).multiply(guardHand); P.set(...GUN.guard).multiplyScalar(1 / (actor.build ?? TOON).scale).applyQuaternion(D).add(G); hold(actor, 1, w, 0.5, -1, -0.1);
  }

  function wave(actor, t, w, out = 0.325, up = 0.330, ahead = 0.130) {
    const beat = sin(t * 9); frame(actor);
    X.set(0, 0, 1); Z.set(1, 0, 0); basis(Q).premultiply(R.setFromAxisAngle(Z.set(0, 0, 1), 0.10 - beat * 0.34));
    P.copy(C).add(H.set(-out + beat * 0.052, up, ahead)); hold(actor, 0, w, 0.9, -1, -0.15);
  }

  // u: 0 -> 1 trọn cú ném, bàn tay buông món đồ lúc u = 0.32
  function toss(actor, u) {
    let i = 1; while (i < TOSS.length - 1 && u > TOSS[i][0]) i++;
    const a = TOSS[i - 1], b = TOSS[i], s = clamp((u - a[0]) / (b[0] - a[0]), 0, 1), e = s * s * (3 - 2 * s), at = j => a[j] + (b[j] - a[j]) * e, w = min(1, u / 0.09, (1 - u) / 0.26);
    const { torso, head } = actor, twist = at(5) * w;
    torso.quaternion.multiply(R.setFromAxisAngle(UP, twist)); head.quaternion.premultiply(R.setFromAxisAngle(UP, -twist * 0.8));
    frame(actor); X.set(0, 0, 1); Z.set(1, 0, 0); basis(Q).premultiply(R.setFromAxisAngle(RIGHT, at(4)));
    P.copy(C).add(H.set(at(1), at(2), at(3))); hold(actor, 0, w, 0.9, -0.55, -0.75);
  }

  // Cổ tay ở `at` (hệ của thân, gốc giữa hai bàn chân), ngón tay chỉ theo `finger`, lòng bàn tay úp theo `palm`
  function place(actor, i, w, at, finger, palm, pole) {
    frame(actor); Y.set(-finger[0], -finger[1], -finger[2]).normalize(); X.set(palm[0], palm[1], palm[2]); X.addScaledVector(Y, -Y.dot(X)).normalize(); if (i) X.negate();
    Q.setFromRotationMatrix(to.makeBasis(X, Y, Z.crossVectors(X, Y))); P.set(at[0], at[1], at[2]); reach(actor, i, w, pole[0], pole[1], pole[2]);
  }

  // spot: {height, table: [mép bàn, mặt bàn] | null} theo mét, tính từ gốc của thân; w: 1 là ngồi hẳn
  function sit(actor, spot, w, { t = 0, held = null } = {}) {
    const { rig, pelvis, torso, head, hips, knees, feet } = actor, build = actor.build ?? TOON, k = build.scale, real = k > 1, girl = build.g === 'f' || build.female;
    const a = -knees[0].position.y, b = -feet[0].position.y, hipY = spot.height / k + PAD, breath = sin(t * 1.7) * 0.010, look = sin(t * 0.43) * 0.13 + sin(t * 0.19) * 0.08;
    const turn = (joint, x, y, z) => joint.quaternion.slerp(R.setFromEuler(E.set(x, y, z)), w), lean = spot.table ? (real ? 0.17 : 0.06) : 0.07;
    rig.position.set(0, (rig.position.y + pelvis.position.y) * (1 - w) + hipY * w - actor.hipHeight, 0); rig.scale.set(1, 1, 1); pelvis.position.set(0, actor.hipHeight, 0);
    turn(rig, 0, 0, 0); turn(pelvis, -0.05, 0, 0); turn(torso, lean + 0.05 + breath, look * 0.25, 0); turn(head, (spot.table ? 0.05 : -0.02) - breath * 0.5, look, 0);
    frame(actor);
    for (let i = 0; i < 2; i++) {
      // Ghế vừa tầm thì đế giày áp sàn; ghế cao quá thì đùi dốc tối đa rồi chúi mũi chân xuống
      const s = i ? 1 : -1, shin = i ? -0.13 : 0.10, open = girl ? 0.03 : 0.15, drop = hipY - b * cos(shin) - SOLE;
      const tilt = asin(clamp(drop / a, -0.10, real ? 0.36 : 0.28)), gap = max(0, drop - a * sin(tilt)), tip = min(0.5, gap / 0.10), out = a * cos(tilt);
      const hx = hips[i].position.x, kx = hx + s * out * sin(open), ky = hipY - a * sin(tilt), kz = out * cos(open);
      P.set(kx, ky - b * cos(shin), kz + b * sin(shin)).applyMatrix4(inv.copy(seat).invert()); POLE.set(s * sin(open) * 1.3, 0.35, 1);
      limb(hips[i], knees[i], a, b, 1, w);
      Q.setFromEuler(E.set(tip, s * (girl ? 0.05 : 0.12), 0)); settle(feet[i], seatQ, hips[i], knees[i], w);
      if (!i && held) { aimRight(actor, held, w, 0.22); continue; }
      // Người nhỏ ngồi bàn cao thì để tay sát mép bàn hơn
      if (spot.table) place(actor, i, w, [s * (real ? 0.115 : 0.135) / k, (spot.table[1] + 0.030) / k, (spot.table[0] + (real ? 0.150 : 0.085)) / k], [-s * 0.42, 0.02, 1], [0, -1, 0], [0.95, -0.36, -0.10]);
      else place(actor, i, w, [hx + (kx - hx) * 0.60 - s * 0.008, hipY + (ky - hipY) * 0.60 + (real ? 0.092 : 0.080) / k, kz * 0.60 + 0.015], [-s * 0.20, -sin(tilt) - 0.12, 1], [0, -1, 0], [0.62, -0.30, -1]);
    }
  }

  return { ride, rifle, wave, place, sit, toss,
    // Chỗ đặt món đồ trong hệ của cổ tay phải
    seatGun: (g, build = TOON) => put(g, build, ...GUN.grip, gunInHand),
    seatUpright: (g, y, build = TOON) => put(g, build, 0, y, 0, uprightInHand) };
}
