// =============================================================================
// HUNT PROPS - vật phẩm 3D và đống lửa của trò "Đốt sổ đầu bài"
//   Vật phẩm bày trên đĩa sáng, xoay chậm; đống lửa có lưỡi lửa, tàn bay, khói và quầng sáng.
//   Dựng muộn (prepare) nên không chiếm thời gian mở game.
// =============================================================================
import { huntItems } from '/campus-games.js';
import { createWisps, glowSprite } from '/item-fx.js';
import { createGlow } from '/glow-lights.js';

const SCALE = { lighter: 6.2, paper: 1.95, book: 1.70 };

export function createHuntProps(T, scene, factory, fireAt) {
  const markers = new Map();
  let fire = null, fireUntil = 0, heat = 0;

  // Đĩa sáng trên mặt đất: vành mảnh + vạch quay, cộng sáng nên nhìn rõ cả trong bóng râm
  const padUniforms = { uTime: { value: 0 } };
  const padMat = new T.ShaderMaterial({
    uniforms: padUniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vP; uniform float uTime;
      void main(){
        float r = length(vP), a = atan(vP.y, vP.x);
        float ring = smoothstep(.035, .0, abs(r - .86)) + .55 * smoothstep(.02, .0, abs(r - .70));
        float dash = smoothstep(.05, .0, abs(r - .78)) * step(.62, fract(a * 12. / 6.28318 + uTime * .35));
        float pulse = fract(uTime * .45), wave = smoothstep(.09, .0, abs(r - pulse)) * (1. - pulse) * .55;
        float k = ring * .75 + dash * .55 + wave + .16 * (1. - r);
        gl_FragColor = vec4(vec3(1., .74, .30) * k * 1.25, 1.) * step(r, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const padGeo = new T.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);

  function marker(kind) {
    let m = markers.get(kind);
    if (m) return m;
    const root = new T.Group(), spin = new T.Group(), pad = new T.Mesh(padGeo, padMat);
    pad.position.y = .045; pad.renderOrder = 3; pad.userData.noRaycast = true;
    const made = factory.createHuntProp(kind), prop = made.group;
    prop.scale.setScalar(SCALE[kind]); prop.rotation.z = kind === 'book' ? -.16 : 0;
    prop.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const halo = glowSprite(T, 0xffc266, 1.05); halo.material.opacity = .26; halo.sprite.position.y = .34;
    spin.add(prop); root.add(pad, spin, halo.sprite);
    root.name = 'hunt_' + kind; root.visible = false; scene.add(root);
    m = { root, spin, phase: markers.size * 2.1, tick: made.update };
    markers.set(kind, m);
    return m;
  }

  function bonfire() {
    if (fire) return fire;
    const root = new T.Group(); root.name = 'hunt_fire'; root.position.set(...fireAt); root.visible = false;
    const wood = factory.createHuntProp('paper').group, book = factory.createHuntProp('book').group;
    wood.scale.setScalar(1.35); wood.rotation.x = .12;
    book.position.set(.02, .20, .05); book.rotation.set(-1.18, .35, .12);
    root.add(wood, book);
    const flames = [[0, .16, 0, 14], [-.13, .08, .05, 9.6], [.14, .08, -.04, 10.2], [.03, .06, .14, 8.4], [-.03, .10, -.13, 9.0]].map(([x, y, z, s], i) => {
      const f = factory.models.flame();
      f.mesh.position.set(x, y, z); f.uniforms.uSeed.value = i * 7.3; root.add(f.mesh);
      return { ...f, size: s };
    });
    // Tàn lửa: một lớp điểm, tính toàn bộ trong shader
    const N = 46, seed = new Float32Array(N * 3), zero = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) seed[i] = (Math.sin(i * 91.7) * 43758.5453) % 1;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(zero, 3)); geo.setAttribute('seed', new T.BufferAttribute(seed.map(Math.abs), 3));
    const uniforms = { uTime: { value: 0 }, uK: { value: 0 } };
    const embers = new T.Points(geo, new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `attribute vec3 seed; uniform float uTime, uK; varying float vA;
        void main(){
          float t = fract(uTime * (.22 + seed.x * .28) + seed.y), s = seed.z * 6.283;
          vec3 p = vec3(cos(s) * .16, .18, sin(s) * .16) + vec3(sin(t * 7. + s) * .22 * t, t * (1.1 + seed.x), cos(t * 6. + s * 2.) * .22 * t);
          vec4 v = modelViewMatrix * vec4(p, 1.); vA = (1. - t) * uK * step(.02, t);
          gl_Position = projectionMatrix * v; gl_PointSize = (18. + 16. * seed.x) * (1. - .6 * t) / max(-v.z, .3);
        }`,
      fragmentShader: `varying float vA;
        void main(){
          float d = length(gl_PointCoord - .5) * 2.;
          gl_FragColor = vec4(mix(vec3(1., .22, .03), vec3(1., .78, .32), smoothstep(.6, .0, d)) * 2.2, smoothstep(1., .1, d) * vA);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    embers.frustumCulled = false; embers.userData.noRaycast = true; embers.renderOrder = 7;
    const glow = glowSprite(T, 0xff7a22, 2.6); glow.sprite.position.y = .42;
    const smoke = createWisps(T, [[-.05, .55, 0], [.06, .60, .03], [0, .50, -.05]], { height: 2.3, color: 0x77716c });
    const light = createGlow(T, { color: 0xff8434, range: 13, core: .5, weight: 2 });
    light.position.y = .75;
    root.add(embers, glow.sprite, smoke.mesh, light);
    scene.add(root);
    fire = { root, flames, uniforms, glow, smoke, light };
    return fire;
  }

  return {
    prepare() { return [...Object.keys(huntItems).map(kind => marker(kind).root), bonfire().root]; },
    show(state) {
      fireUntil = state?.wonAt ? Date.now() + Math.max(0, 5000 - ((state.serverTime ?? state.wonAt) - state.wonAt)) : 0;
      for (const kind of Object.keys(huntItems)) {
        const spot = state?.phase === 'search' ? state.items.find(p => p.kind === kind && !p.carried && !p.stored) : null;
        if (!spot) { if (markers.has(kind)) markers.get(kind).root.visible = false; continue; }
        const m = marker(kind);
        m.root.position.set(spot.x, spot.y, spot.z); m.root.visible = true;
      }
    },
    update(dt, t, light = 1) {
      padUniforms.uTime.value = t;
      for (const m of markers.values()) if (m.root.visible) {
        m.spin.rotation.y = t * .9 + m.phase; m.spin.position.y = .13 + Math.sin(t * 2.1 + m.phase) * .035; m.tick?.(t);
      }
      const left = fireUntil - Date.now(), goal = left > 0 ? Math.min(1, left / 700) : 0;
      heat += (goal - heat) * Math.min(1, dt * (goal > heat ? 3.2 : 6));
      if (heat < .01 && !goal) { if (fire) fire.root.visible = false; return; }
      const f = bonfire(); f.root.visible = true;
      f.flames.forEach((x, i) => {
        x.uniforms.uTime.value = t * (1 + i * .07); x.uniforms.uPower.value = heat * 1.25;
        x.mesh.scale.setScalar(x.size * (.55 + .45 * heat) * (1 + .06 * Math.sin(t * 9 + i * 2)));
      });
      f.uniforms.uTime.value = t; f.uniforms.uK.value = heat;
      f.glow.material.opacity = heat * (.42 + .06 * Math.sin(t * 13) + .05 * Math.sin(t * 7.7));
      f.light.intensity = heat * (9 + 1.6 * Math.sin(t * 13) + 1.1 * Math.sin(t * 21.7)) * (1.25 - .25 * light);
      f.smoke.update(heat * .8, t, light);
    }
  };
}
