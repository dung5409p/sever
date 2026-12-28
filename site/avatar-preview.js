// =============================================================================
// AVATAR PREVIEW - nhân vật 3D trong khung "Xem trước" và ảnh chân dung trên thẻ
// Đúng mô hình, vải, tóc và đường cong màu của trong game, trên một bục nhỏ:
//   - kéo ngang (hoặc phím ← →) để xoay, thả tay thì trôi theo đà rồi tự đung đưa
//   - đổi tóc / da / phụ kiện thì máy quay lại gần mặt, đổi balo thì quay lưng ra
//   - đầu nhìn theo con trỏ, mở khung thì vẫy tay chào
// Chỉ vẽ khi khung đang hiện; đóng lâu thì trả bộ nhớ đồ họa.
// =============================================================================
import {normalizeAvatar} from '/student.js';

const EXPOSURE = 1.24;                       // cùng độ phơi sáng với cảnh trường
const RELEASE_AFTER = 60000;
const NEAR_FACE = new Set(['character', 'hair', 'hairColor', 'skin', 'accessory']);
const calm = globalThis.matchMedia?.('(prefers-reduced-motion:reduce)').matches ?? false;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));
const smooth = x => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };

let building = null, broken = false, releaseTimer = 0;

// Trả về null khi máy không có WebGL: nơi gọi giữ lại hình pixel cũ.
function openStage(){
  if(broken) return Promise.resolve(null);
  building ??= buildStage().catch(error => {
    broken = true;
    console.warn('[avatar-preview]', error?.message ?? error);
    return null;
  });
  return building;
}
function keepAlive(stage){
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    if(stage.showing()) return keepAlive(stage);
    building = null;
    stage.release();
  }, RELEASE_AFTER);
}

export async function previewAvatar(host, avatar, changed = ''){
  if(!broken) host.classList.add('is-3d');
  const stage = await openStage();
  if(!stage){ host.classList.remove('is-3d'); return false; }
  stage.mount(host);
  stage.wear(normalizeAvatar(avatar), changed);
  keepAlive(stage);
  return true;
}

// Ảnh chân dung: vẽ một khung hình rồi chép vào canvas 2D của thẻ
export async function photographAvatar(target, avatar){
  const stage = await openStage();
  if(!stage) return false;
  const look = normalizeAvatar(avatar);
  await stage.ready(look);
  stage.photograph(target, look);
  keepAlive(stage);
  return true;
}

async function buildStage(){
  const [{default:T}, character, {installCampusToneMapping}, {fontsReady}, {studentKit}] = await Promise.all([
    import('/three-r170.js'), import('/character.js'), import('/color-grade.js'), import('/type.js'), import('/student-model.js')
  ]);
  const kit = studentKit(T);
  await Promise.all([fontsReady(), kit.ready(normalizeAvatar(null))]);

  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Xem trước nhân vật 3D. Kéo ngang hoặc dùng phím mũi tên để xoay.');
  const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:true, powerPreference:'high-performance'});
  renderer.setClearColor(0x000000, 0);
  installCampusToneMapping(T, renderer);
  renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(26, 1, .1, 20);

  // --- Ánh sáng: nắng sân trường từ trước-phải, viền xanh từ sau, trời làm ánh sáng nền ---
  const sun = new T.DirectionalLight(0xffe8c8, 2.55);
  sun.position.set(2.1, 3.5, 3.1);
  sun.target.position.set(0, .75, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {left:-1.15, right:1.15, top:1.25, bottom:-1.25, near:1, far:9});
  sun.shadow.normalBias = .012;
  sun.shadow.bias = -.0004;
  sun.shadow.radius = 3;
  const rim = new T.DirectionalLight(0x9fd0ff, 1.7);
  rim.position.set(-2.6, 2.3, -2.7);
  const fill = new T.HemisphereLight(0xbfe0fb, 0x9a7a5e, .62);
  scene.add(sun, sun.target, rim, fill);

  const sky = document.createElement('canvas');
  sky.width = 256; sky.height = 128;
  {
    const g = sky.getContext('2d'), ramp = g.createLinearGradient(0, 0, 0, 128);
    for(const [at, color] of [[0, '#2a74c0'], [.3, '#6fb4e2'], [.5, '#dbeaf0'], [.56, '#e6d8c0'], [1, '#8a7258']]) ramp.addColorStop(at, color);
    g.fillStyle = ramp; g.fillRect(0, 0, 256, 128);
    for(const [x, y, r, a] of [[74, 34, 46, .95], [196, 46, 30, .55]]){
      const glow = g.createRadialGradient(x, y, 2, x, y, r);
      glow.addColorStop(0, `rgba(255,250,236,${a})`); glow.addColorStop(1, 'rgba(255,250,236,0)');
      g.fillStyle = glow; g.fillRect(0, 0, 256, 128);
    }
  }
  const skyTexture = new T.CanvasTexture(sky);
  skyTexture.colorSpace = T.SRGBColorSpace;
  const pmrem = new T.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(skyTexture);
  skyTexture.dispose(); pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = .56;

  // --- Bục tròn lát gạch đỏ như sân trường, viền đồng ---
  const turntable = new T.Group();
  scene.add(turntable);
  const top = document.createElement('canvas');
  top.width = top.height = 512;
  {
    const g = top.getContext('2d'), c = 256;
    g.fillStyle = '#efe3cb'; g.fillRect(0, 0, 512, 512);
    const ring = (inner, outer, count, offset, tones) => {
      for(let i = 0; i < count; i++){
        const a0 = (i + offset) / count * Math.PI * 2, a1 = a0 + Math.PI * 2 / count - 2.6 / outer;
        g.fillStyle = tones[(i * 7 + (i >> 1)) % tones.length];
        g.beginPath(); g.arc(c, c, outer, a0, a1); g.arc(c, c, inner, a1 - .6 / inner, a0, true); g.closePath(); g.fill();
      }
    };
    const brick = ['#a8452f', '#b14e35', '#9c3d2a', '#b8573c'];
    ring(214, 246, 30, 0, brick); ring(180, 211, 30, .5, brick);
    ring(112, 176, 16, .25, ['#e9dcc2', '#f1e6cf', '#e4d5b8']);
    g.strokeStyle = '#c99b45'; g.lineWidth = 5;
    for(const r of [178.5, 249]){ g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke(); }
    g.fillStyle = '#c99b45';
    g.beginPath();
    for(let i = 0; i < 10; i++){
      const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? 38 : 96;
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
  }
  const topTexture = new T.CanvasTexture(top);
  topTexture.colorSpace = T.SRGBColorSpace;
  topTexture.anisotropy = 8;
  const R = .60;
  const topMat = new T.MeshPhysicalMaterial({map:topTexture, roughness:.46, clearcoat:.35, clearcoatRoughness:.3});
  const stoneMat = new T.MeshStandardMaterial({color:0xe7dabf, roughness:.62});
  const brassMat = new T.MeshStandardMaterial({color:0xd9a53f, metalness:.92, roughness:.28});
  const ringOf = (points, material) => {
    const mesh = new T.Mesh(new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), 72), material);
    mesh.receiveShadow = true; turntable.add(mesh);
    return mesh;
  };
  const deck = new T.Mesh(new T.CircleGeometry(R, 72), topMat);
  deck.rotation.x = -Math.PI / 2; deck.receiveShadow = true;
  turntable.add(deck);
  ringOf([[R + .012, -.030], [R + .016, -.022], [R + .014, -.008], [R + .004, .001], [R - .004, 0]], brassMat);
  ringOf([[R + .055, -.150], [R + .058, -.106], [R + .044, -.094], [R + .006, -.082], [R + .002, -.030]], stoneMat);
  ringOf([[R + .052, -.158], [R + .064, -.152], [R + .064, -.142], [R + .052, -.136]], brassMat);

  // Bóng mềm sát chân (bóng nắng không tự làm tối chỗ tiếp xúc)
  const soft = document.createElement('canvas');
  soft.width = soft.height = 128;
  {
    const g = soft.getContext('2d'), blot = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    blot.addColorStop(0, 'rgba(38,20,12,.62)'); blot.addColorStop(.45, 'rgba(38,20,12,.26)'); blot.addColorStop(1, 'rgba(38,20,12,0)');
    g.fillStyle = blot; g.fillRect(0, 0, 128, 128);
  }
  const contact = new T.Mesh(new T.PlaneGeometry(.62, .46), new T.MeshBasicMaterial({map:new T.CanvasTexture(soft), transparent:true, depthWrite:false, toneMapped:false}));
  contact.rotation.x = -Math.PI / 2; contact.position.set(0, .003, .02);
  turntable.add(contact);

  // --- Nhân vật ---
  const nowhere = document.createElement('div');
  const noBike = {preview:true, createBicycle(){
    const group = new T.Group();
    return {group, wheels:[group, group], crank:group, headLensMat:{}, tailLightMat:{}, headBeam:{}, beamMat:{}};
  }};
  let actor = null, look = null;
  function dress(avatar){
    look = avatar;
    if(actor && !character.sameBuild(actor, avatar)){
      turntable.remove(actor.body);
      actor.dispose();
      actor = null;
    }
    if(actor) character.updateCharacterAppearance(actor, avatar);
    else actor = character.createCharacter(T, {avatar, x:0, y:0, z:0}, nowhere, turntable, null, noBike);
  }

  // --- Dáng đứng: thở, dồn trọng tâm sang một chân, nhìn theo con trỏ, vẫy tay ---
  let time = 0, greeting = 9, blink = 2, lookX = 0, lookY = 0, aimX = 0, aimY = 0, swing = 0;
  function pose(dt, still = false){
    const breath = still ? 0 : Math.sin(time * 1.9), lean = still ? .35 : Math.sin(time * .46) * .55 + .35;
    const wave = still ? 0 : smooth((greeting - .3) / .4) * smooth((2.9 - greeting) / .45);
    const shake = Math.sin(greeting * 10.5);
    actor.rig.position.y = 0;
    actor.pelvis.position.x = lean * .016;
    actor.pelvis.rotation.set(0, lean * .05, lean * .034);
    actor.torso.rotation.set(.012 + breath * .010, -lean * .06, -lean * .052 - wave * .05);
    actor.torso.scale.set(1 + breath * .004, 1, 1 + breath * .012);
    lookX = ease(lookX, aimX, 6, dt); lookY = ease(lookY, aimY, 6, dt);
    actor.head.rotation.set(.015 - breath * .008 + lookY, lookX + (still ? 0 : Math.sin(time * .37) * .07), lean * .03 + wave * .07);
    actor.hairDynamic.rotation.set(.03 + breath * .012, 0, ease(actor.hairDynamic.rotation.z, clamp(-swing * .06, -.3, .3), 9, dt));
    for(let i = 0; i < 2; i++){
      const side = i ? 1 : -1, easeOff = i ? .5 + lean * .5 : .5 - lean * .5;
      actor.hips[i].rotation.set(-.10 * easeOff, side * .10, side * .035 - lean * .034 - lean * .016 / .7);
      actor.knees[i].rotation.set(.19 * easeOff, 0, 0);
      actor.feet[i].rotation.set(-.09 * easeOff, side * .10, -side * .035 + lean * .022);
      actor.arms[i].rotation.set(.03 + breath * .010, 0, side * (.165 + breath * .008));
      actor.elbows[i].rotation.set(-.24 - easeOff * .05, 0, -side * .05);
    }
    // Tay trái giơ lên vẫy
    const arm = actor.arms[1].rotation, elbow = actor.elbows[1].rotation;
    arm.set(arm.x + (-.28 - arm.x) * wave, 0, arm.z + (2.02 - arm.z) * wave);
    elbow.set(elbow.x + (-.12 - elbow.x) * wave, 0, elbow.z + (1.02 + shake * .34 - elbow.z) * wave);
    blink -= dt;
    if(blink <= 0){ actor.isBlinking = !actor.isBlinking; blink = actor.isBlinking ? .12 : 2.4 + Math.random() * 2.6; }
    if(still) actor.isBlinking = false;
    character.settleDetails(actor, still ? 1 : dt, {right:.06, left:.06 - .42 * wave, mood:wave > .5 ? 'happy' : still ? 'gentle' : 'open'});
  }

  // --- Máy quay ---
  // Người thật cao hơn, đầu nhỏ hơn kiểu hoạt hình nên khung ngắm riêng
  const frames = () => { const {g, scale} = actor.build; return g ? {FULL:{y:.655 * scale, tall:2.10}, FACE:{y:1.182 * scale, tall:.64}} : {FULL:{y:.765, tall:2.06}, FACE:{y:1.285, tall:1.02}}; };
  let near = 0, nearFor = 0, backFor = 0, back = 0;
  function aim(aspect, k, pitch = .10){
    const {FULL, FACE} = frames(), tall = FULL.tall + (FACE.tall - FULL.tall) * k, wide = 1.34 + (.92 - 1.34) * k;
    const y = FULL.y + (FACE.y - FULL.y) * k;
    const away = Math.max(tall, wide / aspect) / 2 / Math.tan(camera.fov * Math.PI / 360);
    camera.aspect = aspect;
    camera.position.set(0, y + Math.sin(pitch) * away, Math.cos(pitch) * away);
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
  }

  let host = null, visible = false, frame = 0, before = 0, width = 0, height = 0;
  let yaw = -.42, spin = 0, held = null, sway = 1;
  function draw(now){
    frame = requestAnimationFrame(draw);
    const dt = Math.min(.05, Math.max(0, (now - before) / 1000)); before = now;
    time += dt; greeting += dt;
    if(!width || !height || !actor) return;
    if(!held){
      yaw += spin * dt;
      spin *= Math.exp(-dt * 3.2);
      if(Math.abs(spin) < .25) sway = ease(sway, calm ? 0 : 1, 1.1, dt);
    } else sway = ease(sway, 0, 14, dt);
    nearFor -= dt; backFor -= dt;
    near = ease(near, nearFor > 0 ? 1 : 0, 4.6, dt);
    back = ease(back, backFor > 0 ? 1 : 0, 5.2, dt);
    const facing = yaw + Math.sin(time * .55) * .30 * sway;
    // Quay lưng theo đường ngắn nhất tới góc chụp 3/4 phía sau
    const toBack = Math.atan2(Math.sin(2.62 - facing), Math.cos(2.62 - facing));
    const turned = facing + toBack * back;
    swing = ease(swing, (turned - turntable.rotation.y) / Math.max(dt, .001), 12, dt);
    turntable.rotation.y = turned;
    pose(dt);
    aim(width / height, near);
    renderer.render(scene, camera);
  }
  function run(on){
    if(on === visible) return;
    visible = on;
    cancelAnimationFrame(frame);
    if(on){ before = performance.now(); fit(); frame = requestAnimationFrame(draw); }
  }
  function fit(){
    if(!host) return;
    width = host.clientWidth; height = host.clientHeight;
    if(!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
  }

  canvas.addEventListener('pointerdown', event => {
    if(event.button) return;
    held = {id:event.pointerId, x:event.clientX, at:event.timeStamp};
    spin = 0; backFor = 0;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('is-held');
  });
  canvas.addEventListener('pointermove', event => {
    if(held?.id === event.pointerId){
      const step = (event.clientX - held.x) * .0125, dt = Math.max(1, event.timeStamp - held.at) / 1000;
      yaw += step; spin = clamp(spin * .6 + step / dt * .4, -9, 9);
      held.x = event.clientX; held.at = event.timeStamp;
    }
    if(event.pointerType === 'mouse'){
      const box = canvas.getBoundingClientRect();
      const front = Math.cos(turntable.rotation.y);
      aimX = clamp(((event.clientX - box.left) / box.width - .5) * 1.5 - turntable.rotation.y * .55, -.6, .6) * clamp(front * 2, 0, 1);
      aimY = clamp(((event.clientY - box.top) / box.height - .32) * .62, -.22, .30) * clamp(front * 2, 0, 1);
    }
  });
  const letGo = event => {
    if(held?.id !== event.pointerId) return;
    if(event.timeStamp - held.at > 90) spin = 0;
    held = null; canvas.classList.remove('is-held');
  };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
  canvas.addEventListener('pointerleave', () => { aimX = aimY = 0; });
  canvas.addEventListener('keydown', event => {
    if(event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    sway = 0; backFor = 0; spin = clamp(spin + (event.key === 'ArrowLeft' ? -2.4 : 2.4), -7, 7);
  });

  const resized = new ResizeObserver(() => { if(visible) fit(); });
  const seen = new IntersectionObserver(entries => run(entries.at(-1).isIntersecting));

  dress(normalizeAvatar(null));
  pose(0, true);
  aim(.7, 0);
  await renderer.compileAsync(scene, camera);

  return {
    showing: () => visible,
    mount(next){
      if(host === next) return;
      host = next;
      host.prepend(canvas);
      resized.disconnect(); seen.disconnect();
      resized.observe(host); seen.observe(host);
    },
    wear(avatar, changed){
      const first = !visible;
      dress(avatar);
      if(first){ yaw = -.42; spin = near = back = nearFor = backFor = 0; sway = calm ? 0 : 1; greeting = calm ? 9 : 0; }
      else if(changed){
        const behind = changed === 'accessory' && avatar.accessory === 'backpack' || changed === 'hair' && avatar.hair !== 'short';
        nearFor = NEAR_FACE.has(changed) && !(changed === 'accessory' && avatar.accessory === 'backpack') ? 2.6 : 0;
        backFor = behind ? 1.7 : 0;
        if(!behind && Math.cos(yaw) < .5){ yaw = -.42; spin = 0; }
        greeting = 9;
      }
    },
    ready: avatar => kit.ready(avatar),
    photograph(target, avatar){
      const kept = look;
      dress(avatar);
      const turn = turntable.rotation.y;
      turntable.rotation.y = -.13;
      lookX = lookY = aimX = aimY = 0;
      pose(0, true);
      const w = target.width, h = target.height;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      const {g:real, scale} = actor.build, y = real ? 1.158 * scale : 1.255, tall = real ? .60 : .86, away = tall / 2 / Math.tan(camera.fov * Math.PI / 360);
      camera.aspect = w / h;
      camera.position.set(0, y + .03, away); camera.lookAt(0, y, 0); camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const g = target.getContext('2d'), backdrop = g.createLinearGradient(0, 0, 0, h);
      backdrop.addColorStop(0, '#4f8fd0'); backdrop.addColorStop(1, '#a9d0ee');
      g.fillStyle = backdrop; g.fillRect(0, 0, w, h);
      g.drawImage(canvas, 0, 0, w, h);
      turntable.rotation.y = turn;
      if(visible){ dress(kept); fit(); }
    },
    release(){
      run(false);
      resized.disconnect(); seen.disconnect();
      canvas.remove();
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
