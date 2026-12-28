// =============================================================================
// NHÂN VIÊN TRƯỜNG - bác bảo vệ, chú giữ xe, cô chú căng tin, cô bán hàng rong
//   Cùng khung xương, da, tóc và vải với học sinh (student-model.js) nên không thêm
//   chương trình đổ bóng nào. Thân thở theo clip đứng yên; hai tay đặt lên quầy bằng IK;
//   ai lại gần thì ngoảnh nhìn, tới sát thì chào: bảo vệ đưa tay lên vành mũ, người bán vẫy tay.
// =============================================================================
import {studentKit} from '/student-model.js';
import {bodyPoser} from '/body-pose.js';
import {restWhileHidden} from '/still-nodes.js';
import {settleDetails, restArms} from '/character.js';

const { PI, atan2, exp, hypot, max, min, sin } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const damp = (v, to, k, dt) => v + (to - v) * (1 - exp(-k * dt));
const wrap = a => atan2(Math.sin(a), Math.cos(a));

// at: chỗ đứng; counter: cao độ mặt quầy trước mặt (bỏ trống là đứng buông tay); size: cao so với học sinh; face: gương mặt trong student-real.js
const PEOPLE = [
  { id:'guard', at:[-9.55, 0, 35.42], yaw:1.72, size:1.01, face:'c', top:'#a9c3da', bottom:'#1e2940', skin:'#c79a78', hair:'#5a5754', style:'short', hat:'kepi' },
  { id:'parking', at:[44.42, .10, 8.0], yaw:-PI / 2, size:.99, face:'b', counter:1.030, top:'#7f9d86', bottom:'#2b3038', skin:'#b98863', hair:'#2a2523', style:'short', hat:'cap', hatColor:'#7a3129' },
  { id:'banhmi', at:[-5.55, .13, -32.72], yaw:PI, size:1.0, face:'b', counter:1.045, female:true, top:'#d77f97', bottom:'#2a2f3d', skin:'#dcae8e', hair:'#231b19', style:'long', hat:'non', apron:'#f3ead6', trim:'#b5483c' },
  { id:'bep', at:[.38, .13, -32.72], yaw:PI, size:1.0, face:'c', counter:1.045, top:'#f5f5f2', bottom:'#23272f', skin:'#d6a684', hair:'#1e1918', style:'short', hat:'toque', apron:'#2f5d8a', trim:'#f6efdc' },
  { id:'trada', at:[6.42, .13, -32.72], yaw:PI, size:.99, face:'c', counter:1.045, female:true, top:'#f4c969', bottom:'#31405e', skin:'#e8bfa2', hair:'#3a2620', style:'pony', apron:'#3f7d58', trim:'#fbf3da' },
  { id:'hangrong', at:[-8.75, .14, 55.78], yaw:PI, size:.98, face:'a', counter:1.095, female:true, top:'#8667b3', bottom:'#20242a', skin:'#c8966f', hair:'#241e1d', style:'long', hat:'non' }
];
const FITTED = new Set(['kepi', 'toque', 'cap']);          // mũ ôm đầu: tóc phải nép vào trong

export function createSchoolStaff(T, { scene, gi = null, motion = null, far = 95 }) {
  const kit = studentKit(T), poser = bodyPoser(T), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), RIGHT = new T.Vector3(1, 0, 0);

  function build(p, index) {
    const female = Boolean(p.female), who = { body:'real', gender:female ? 'female' : 'male' }, size = kit.build(who), { g } = size, tall = size.scale * p.size, body = new T.Group(), rig = new T.Group();
    body.name = 'staff-' + p.id; body.position.set(...p.at); body.rotation.y = p.yaw; body.scale.setScalar(tall); body.add(rig); scene.add(restWhileHidden(T, body));
    const joints = kit.buildRig(rig, size), skeleton = kit.skeletonOf(joints, g), faceMat = kit.skinMaterial(g);
    const cloth = kit.skinned(kit.clothMaterial(), skeleton, rig), skin = kit.skinned(faceMat, skeleton, rig), hair = kit.skinned(kit.hairMaterial(g), skeleton, rig);
    kit.dress(cloth, { uniform:'shirt', topColor:p.top, bottomColor:p.bottom, ...who });
    kit.tint(cloth, 5, '#1d1e23', .40); kit.tint(cloth, 6, '#111216', .62); kit.tint(cloth, 7, '#1d1e23', .50);   // giày da đen
    kit.dressSkin(skin, { skin:p.skin, hair:p.hair, female, face:p.face, style:p.style, fit:'shirt', g });
    kit.dressHair(hair, { female, style:p.style, color:p.hair, cap:FITTED.has(p.hat), g });
    const worn = [];
    for (const name of [p.apron ? 'apron' : null, p.hat ?? null]) if (name) {
      const mesh = kit.skinned(kit.clothMaterial(), skeleton, rig), trim = mesh.material.userData.fit.uTrim.value;
      kit.dressExtra(mesh, name, { female, uniform:'shirt', hair:p.style, g }); worn.push(mesh);
      if (name === 'apron') { kit.tint(mesh, 0, p.apron, .86); kit.tint(mesh, 2, p.trim, .84); trim[0].set(p.trim); }
      if (name === 'kepi') trim[1].set('#e0ae45');
      if (name === 'cap' && p.hatColor) kit.tint(mesh, 0, p.hatColor, .78);
    }
    for (const mesh of [cloth, skin, hair, ...worn]) {
      mesh.userData.noRaycast = true;
      gi?.giVolume?.applyToMaterial(mesh.material, { nightUniform:gi.nightUniform, strengthUniform:gi.strengthUniform, isCharacter:true });
    }
    const side = name => [joints[name + '_r'], joints[name + '_l']];
    return {
      p, seed:(index * .618 + .13) % 1, body, rig, build:{ ...size, scale:tall }, _T:T, kit, joints, grip:[0, 0], hipHeight:joints.pelvis.position.y, wasRetargeting:false,
      pelvis:joints.pelvis, torso:joints.torso, head:joints.head, arms:side('arm'), elbows:side('fore'), hips:side('thigh'), knees:side('calf'), feet:side('foot'),
      faceMat, isBlinking:false, blink:1 + index * .7,
      motion:motion?.createInstance() ?? null, started:false, turn:0, nod:0, hello:0, helloW:0, rest:0, owed:0,
      top:p.counter ? (p.counter - p.at[1]) / tall + .030 : 0, out:1.08 / tall       // out: tầm tay ra quầy tính theo mét
    };
  }

  // Hai tay trên quầy; chốc chốc tay phải với sang bên làm việc rồi về chỗ cũ
  function atCounter(a, t) {
    const beat = (t * .16 + a.seed * 3) % 1, busy = beat < .42 ? sin(beat / .42 * PI) : 0, k = t * 3.1 + a.seed * 9, small = sin(t * .9 + a.seed * 6) * .006;
    a.torso.quaternion.multiply(Q.setFromAxisAngle(RIGHT, .09 + busy * .05));
    poser.place(a, 0, 1, [(-.165 + busy * (.105 + .045 * sin(k))) * a.out, a.top + busy * (.018 + .022 * Math.abs(sin(k))), (.325 + busy * .040 * Math.cos(k)) * a.out], [.26, -.16, 1], [.10, -1, -.05], [.60, -.9, -.55]);
    poser.place(a, 1, 1, [(.175 - busy * .030) * a.out, a.top + small * .4, (.320 + small) * a.out], [-.30, -.16, 1], [-.10, -1, -.05], [.60, -.9, -.55]);
  }

  function greet(a, t) {
    const w = a.helloW;
    if (a.p.id === 'guard') poser.place(a, 0, w, [-.140, 1.168, .068], [.52, .80, .22], [.55, -.50, .42], [1, -.12, .10]);
    else if (a.p.hat === 'non') poser.wave(a, t, w, .385, .115, .215);
    else poser.wave(a, t, w);
  }

  const folk = PEOPLE.map(build);

  return {
    folk,
    // eye: vị trí máy quay, self: người chơi
    update(dt, t, eye, self) {
      for (const a of folk) {
        const { body, p } = a, d = hypot(eye.x - body.position.x, eye.z - body.position.z), shown = d < far;
        if (body.visible !== shown) body.visible = shown;
        if (!shown) continue;
        a.owed += dt; if (d > 42 && a.owed < .06) continue;  // ở xa chỉ cần vài nhịp mỗi giây
        const step = min(a.owed, .1); a.owed = 0;

        if (a.motion?.ready && !a.started) { a.started = true; const idle = a.motion.actions.idle; if (idle) { idle.time = a.seed * idle.getClip().duration; idle.setEffectiveTimeScale(.80 + a.seed * .25); } }
        const live = Boolean(motion && a.motion && motion.updateAndApply(a.motion, a, { speed:0, grounded:true, vy:0, turnRate:0, accel:0, dt:step }));
        a.wasRetargeting = live;
        if (!live) {
          const breath = sin(t * 1.7 + a.seed * 9);
          a.torso.rotation.set(breath * .012, 0, 0); a.head.rotation.set(-breath * .010, 0, 0);
          for (let i = 0; i < 2; i++) { a.arms[i].rotation.set(breath * .02, 0, (i ? 1 : -1) * .20); a.elbows[i].rotation.set(-.16, 0, 0); }
        }
        a.joints.hand_r.quaternion.identity(); a.joints.hand_l.quaternion.identity(); restArms(a, 1);

        // Nhìn theo người lại gần, không ai thì thi thoảng đưa mắt quanh
        const dx = (self?.x ?? 1e4) - body.position.x, dz = (self?.z ?? 1e4) - body.position.z, near = hypot(dx, dz), turn = wrap(atan2(dx, dz) - p.yaw);
        const sees = near < 7.5 && Math.abs(turn) < 1.95 && Math.abs((self.y ?? 0) - p.at[1]) < 2.4;
        a.turn = damp(a.turn, sees ? clamp(turn, -1.05, 1.05) : sin(t * .21 + a.seed * 17) * sin(t * .13 + a.seed * 5) * .55, sees ? 5 : 2, step);
        a.nod = damp(a.nod, sees ? clamp((p.at[1] + 1.239 * a.build.scale - (self.y ?? 0) - 1.50) / max(near, .8), -.10, .30) : p.counter ? .13 : .02, 4, step);
        a.torso.quaternion.multiply(Q.setFromAxisAngle(UP, a.turn * .22));
        a.head.quaternion.premultiply(Q.setFromAxisAngle(RIGHT, a.nod)).premultiply(Q.setFromAxisAngle(UP, a.turn * .74));

        a.rest = max(0, a.rest - step); a.hello = max(0, a.hello - step);
        if (sees && near < 3.6 && !a.rest) { a.hello = 2.3; a.rest = 24; }
        a.helloW = damp(a.helloW, a.hello > .25 ? 1 : 0, 9, step);

        if (p.counter) atCounter(a, t);
        if (a.helloW > .01) greet(a, t);

        a.blink -= step;
        if (a.blink <= 0) { a.isBlinking = !a.isBlinking; a.blink = a.isBlinking ? .13 : 2.6 + (sin(t * 7 + a.seed * 40) + 1) * 1.3; }
        const salute = p.id === 'guard';
        settleDetails(a, step, { right:a.helloW > .3 ? (salute ? -.10 : -.35) : p.counter ? .10 : .22, left:p.counter ? .06 : .22, mood:a.helloW > .3 && !salute ? 'happy' : 'open' });
      }
    }
  };
}
