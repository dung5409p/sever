// =============================================================================
// REAL-TIME DAY/NIGHT CYCLE, WEATHER & AUTO NIGHT LIGHTING ENGINE
// - Đồng bộ 100% theo thời gian thực ngoài đời (new Date()), hỗ trợ xem thử nhanh
// - Bầu trời động + Mặt trời + Mặt trăng + 360 ngôi sao (hạt mưa nằm ở rain-fx.js)
// - Tự động bật sáng khi trời tối: Mặt Tháp Đồng Hồ, đèn 42 lớp học, cửa sổ phát sáng,
//   đèn sân trường, đèn cổng 5 bóng, đèn sân bóng, căng tin, nhà vệ sinh & đài phun nước!
// =============================================================================

import {createGlow} from '/glow-lights.js';
import {lampSpots, streetLamps, floodlight, gate, tower, fountain, stage, memorialLayout, canteen, stalls, kiosk, sheds, turf} from '/campus.js';

export function createAtmosphereSystem(T, scene, {
  sun, hemi, fillLight, makeCanvasTex, mobile,
  wetMaterials = [],
  clockDialMat,
  windowLouverMat,
  lampGlobeMat,
  classroomLampMat,
  fountainWaterMat,
  gateLedMat,
  placeLamps
}){
  // --- 1. DYNAMIC SKY DOME (redraws only when sky state changes -> 0 FPS cost!) ---
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512; skyCanvas.height = 256;
  const skyTex = new T.CanvasTexture(skyCanvas);
  skyTex.colorSpace = T.SRGBColorSpace;
  const skyDome = new T.Mesh(
    new T.SphereGeometry(290, 24, 16),
    new T.MeshBasicMaterial({map:skyTex, side:T.BackSide, fog:false, depthWrite:false})
  );
  skyDome.renderOrder = -10; // vẽ trước để nhà cửa phía chân trời không bị vòm trời đè lên
  scene.add(skyDome);

  // --- 2. SUN DISC, MOON DISC & 360 TWINKLING STARS ---
  const orbGroup = new T.Group();
  scene.add(orbGroup);

  const sunDisc = new T.Mesh(
    new T.CircleGeometry(14, 24),
    new T.MeshBasicMaterial({color:0xfff6d4, fog:false, transparent:true, opacity:0.95})
  );
  const moonTex = makeCanvasTex(128, 128, (ctx, w, h)=>{
    const g = ctx.createRadialGradient(w/2, h/2, 8, w/2, h/2, w*0.48);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.68,'#e4eefc');
    g.addColorStop(0.84,'rgba(195,220,255,0.45)');
    g.addColorStop(1.0, 'rgba(195,220,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(165,180,205,0.22)';
    ctx.beginPath(); ctx.arc(w*0.42, h*0.44, 12, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(w*0.60, h*0.56, 8, 0, Math.PI*2); ctx.fill();
  });
  const moonDisc = new T.Mesh(
    new T.PlaneGeometry(14, 14),
    new T.MeshBasicMaterial({map:moonTex, transparent:true, fog:false, depthWrite:false})
  );
  orbGroup.add(sunDisc, moonDisc);

  const starCount = mobile ? 200 : 360;
  const starPos = new Float32Array(starCount * 3);
  for(let i = 0; i < starCount; i++){
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.acos(0.12 + Math.random() * 0.88);
    const r = 250;
    starPos[i*3]   = r * Math.sin(phi) * Math.cos(theta);
    starPos[i*3+1] = r * Math.cos(phi);
    starPos[i*3+2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
  const starMat = new T.PointsMaterial({color:0xf2f7ff, size:2.2, sizeAttenuation:false, transparent:true, opacity:0, fog:false, depthWrite:false});
  const stars = new T.Points(starGeo, starMat);
  orbGroup.add(stars);

  // --- 4. WARM GLOW HALO SPRITES FOR NIGHT LAMPS ---
  const glowTex = makeCanvasTex(128, 128, (ctx, w, h)=>{
    const g = ctx.createRadialGradient(w/2, h/2, 2, w/2, h/2, w/2);
    for(let i = 0; i <= 16; i++){ const k = i/16; g.addColorStop(k, `rgba(255,${Math.round(238-k*22)},${Math.round(206-k*52)},${(Math.exp(-k*k*7.5)*(1-k)).toFixed(4)})`); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const haloMat = new T.SpriteMaterial({map:glowTex, color:0xffe4a8, transparent:true, opacity:0, blending:T.AdditiveBlending, depthWrite:false});
  const coolHaloMat = new T.SpriteMaterial({map:glowTex, color:0xdbf0ff, transparent:true, opacity:0, blending:T.AdditiveBlending, depthWrite:false});
  const nightVisuals = [];

  function addHalo(x, y, z, scale = 2.8, cool = false){
    const sp = new T.Sprite(cool ? coolHaloMat : haloMat);
    sp.position.set(x, y, z); sp.scale.set(scale, scale, 1);
    scene.add(sp);
    nightVisuals.push(sp);
  }
  // Đặt quầng sáng cho ĐÈN SÂN TRƯỜNG, ĐÈN CỔNG, THÁP ĐỒNG HỒ, SÂN BÓNG, CĂNG TIN, AO & WC!
  const GZ = gate.z, turfPoles = [turf.x1 + .7, turf.x2 - .5].flatMap(x => [turf.z1 + .6, -53.8, -22.2, turf.z2 - .6].map(z => [x, z]));
  // 1) Đèn năm bóng hai bên cổng + quả cầu trụ cổng trái
  for(const [x, z] of streetLamps) addHalo(x, 4.85, z, 3.2);
  addHalo(-6.3, 6.82, GZ, 2.0);
  // 2) Tháp đồng hồ (bốn mặt)
  for(const k of [-1.05, 1.05]) addHalo(tower.x, 6.72, tower.z + k, 3.0);
  // 3) Đài phun nước ánh xanh ngọc
  addHalo(fountain.x, 1.0, fountain.z, 4.0, true);
  // 4) Cột đèn vườn và đèn pha sân sau
  for(const [lx, lz] of lampSpots) addHalo(lx, 4.55, lz, 2.3);
  placeLamps?.(lampSpots);
  addHalo(floodlight.x + .3, 8.35, floodlight.z, 6.2, true);
  // 5) Đèn cao áp quanh ba sân cỏ nhân tạo
  for(const [lx, lz] of turfPoles) addHalo(lx, 10.4, lz, 4.2, true);

  // Mọi nguồn sáng cố định, nướng một lần vào lamp-field.js: vị trí, độ mạnh, hướng rọi (nếu có chao)
  const MX = memorialLayout.x, MZ = memorialLayout.z;
  const fixtures = [
    ...lampSpots.map(([x, z]) => ({x, y:4.55, z, power:z < -78 ? 1.7 : 1.15})),
    ...streetLamps.map(([x, z]) => ({x, y:4.85, z, power:1.35})), {x:-6.3, y:6.82, z:GZ, power:.35},
    ...[-10.6, -3.0, 4.6].map(x => ({x, y:4.55, z:GZ, power:.42, aim:[0, -1, 0]})),
    ...[[0, 1.25], [0, -1.25], [1.25, 0], [-1.25, 0]].map(([x, z]) => ({x:tower.x + x, y:6.72, z:tower.z + z, power:.42, aim:[x, -.55, z], spread:.7})),
    {x:fountain.x, y:1.1, z:fountain.z, power:.10},
    ...[-2.8, 2.8].map(x => ({x:stage.x + x, y:5.0, z:stage.back + 3.95, power:.62, aim:[0, -.55, -1]})),
    {x:MX, y:1.0, z:MZ + 1.6, power:.34, aim:[0, .42, -1]},
    ...stalls.map(s => ({x:s.x, y:2.5, z:s.z + .8, power:.075})), ...[-5.6, 5.6].map(x => ({x:canteen.x + x, y:4.4, z:-90.4, power:.40, aim:[0, -1, 0]})),
    {x:kiosk.x, y:2.24, z:kiosk.z, power:.20}, {x:-7.18, y:2.40, z:GZ - .45, power:.13},   // chòi giữ xe, đèn tường cạnh chốt bảo vệ
    ...sheds.rows.filter((_, i) => i % 2 === 0).flatMap(r => [54, 63, 72].map(x => ({x, y:2.6, z:r.z, power:.26, aim:[0, -1, 0], spread:.6}))),
    ...turfPoles.map(([x, z]) => ({x, y:10.4, z, power:5.6, aim:[turf.cx - x, -11, (turf.pitches[1] - z) * .30], spread:1.4})),
    ...[-78, -52, -26, .8, 26, 52, 78].map(x => ({x, y:9.08, z:52.2, power:3.1, aim:[0, -1, -.22], spread:.8}))
  ];

  // --- 5. ĐÈN ĐỘNG DUY NHẤT: ánh sáng dịu phía máy quay để khuôn mặt nhân vật không chìm vào bóng tối ---
  const playerAreaLight = createGlow(T, {color:0xffe7c8, range:7.5, core:1.6, weight:4});
  scene.add(playerAreaLight);

  // --- 6. STATE & HELPERS ---
  let timeMode = 'realtime'; // 'realtime' | 'morning' | 'sunset' | 'night'
  let weather  = 'clear';    // 'clear' | 'cloudy' | 'rain'
  let lastSkyKey = '';
  const dryRoughness=wetMaterials.map(material=>material.roughness);
  const _moon=new T.Vector3();
  const skyFrame={sunDirection:new T.Vector3(),moonDirection:new T.Vector3(0,1,0),sunColor:new T.Color(),cloudiness:0,rain:0,twilight:0,night:0,lampOn:0,envPhase:'noon'};

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cTmp1 = new T.Color(), cTmp2 = new T.Color(), cRes = new T.Color();

  function getHourDecimal(){
    if(timeMode === 'morning') return 8.5;
    if(timeMode === 'sunset')  return 17.75;
    if(timeMode === 'night')   return 20.5;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  }

  function redrawSky(hour, nightAmt, sunsetAmt, cloudyAmt){
    const ctx = skyCanvas.getContext('2d'), w = 512, h = 256;
    const topC = cTmp1.setHex(0x1663b5).lerp(cTmp2.setHex(0x091124), nightAmt);
    if(sunsetAmt > 0.01) topC.lerp(cTmp2.setHex(0x283663), sunsetAmt * 0.65);
    if(cloudyAmt > 0.01) topC.lerp(cTmp2.setHex(0x4a5b6b), cloudyAmt * 0.55);

    const midC = cRes.setHex(0x4ab5e8).lerp(cTmp2.setHex(0x132240), nightAmt);
    if(sunsetAmt > 0.01) midC.lerp(cTmp2.setHex(0xc95e42), sunsetAmt * 0.78);
    if(cloudyAmt > 0.01) midC.lerp(cTmp2.setHex(0x6e7d8a), cloudyAmt * 0.6);

    const horC = new T.Color(0xcde5f5).lerp(cTmp2.setHex(0x1b2944), nightAmt);
    if(sunsetAmt > 0.01) horC.lerp(cTmp2.setHex(0xf5994c), sunsetAmt * 0.88);
    if(cloudyAmt > 0.01) horC.lerp(cTmp2.setHex(0x8c9aa6), cloudyAmt * 0.65);

    const gndC = new T.Color(0x526b48).lerp(cTmp2.setHex(0x0c1420), nightAmt);

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.00, '#' + topC.getHexString());
    grad.addColorStop(0.36, '#' + midC.getHexString());
    grad.addColorStop(0.51, '#' + horC.getHexString());
    grad.addColorStop(0.60, '#' + gndC.getHexString());
    grad.addColorStop(1.00, '#' + gndC.getHexString());
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

    // Mây trôi nhẹ (sẫm hơn khi trời mưa/tối)
    const cloudAlpha = lerp(0.52, 0.14, nightAmt) + cloudyAmt * 0.22;
    const cloudRgb = nightAmt > 0.5 ? '48,66,98' : sunsetAmt > 0.35 ? '255,198,155' : (cloudyAmt > 0.3 ? '185,196,208' : '255,255,255');
    for(let i = 0; i < 42; i++){
      const cx = (i * 97) % w, cy = h * (0.14 + ((i * 53) % 34) / 100);
      const rx = 28 + (i * 19) % 52, ry = 7 + (i * 11) % 13;
      // Mây chạm mép trái/phải vẽ thêm bản lệch một vòng để tấm trời nối liền ở phía tây
      for(const x of [cx, cx - w, cx + w]){
        if(x + rx < 0 || x - rx > w) continue;
        const cg = ctx.createRadialGradient(x, cy, 2, x, cy, rx);
        cg.addColorStop(0, `rgba(${cloudRgb},${cloudAlpha.toFixed(2)})`);
        cg.addColorStop(1, `rgba(${cloudRgb},0)`);
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI*2); ctx.fill();
      }
    }
    skyTex.needsUpdate = true;
  }

  function update(camX, camY, camZ, self, dt, t, realism, eyeX = camX, eyeZ = camZ + 1){
    skyDome.visible=!realism;
    const hour = getHourDecimal();
    // Tính mức độ tối (nightAmt: 0 ban ngày -> 1 ban đêm) & hoàng hôn/bình minh (sunsetAmt)
    let nightAmt = 0;
    if(hour < 5.2 || hour >= 18.7) nightAmt = 1;
    else if(hour < 6.4)  nightAmt = 1 - (hour - 5.2) / 1.2;
    else if(hour > 17.5) nightAmt = (hour - 17.5) / 1.2;

    const dawnGlow   = Math.max(0, 1 - Math.abs(hour - 6.0) / 1.15);
    const duskGlow   = Math.max(0, 1 - Math.abs(hour - 17.75) / 1.15);
    const sunsetAmt  = Math.max(dawnGlow, duskGlow);
    const cloudyAmt  = weather === 'rain' ? 1.0 : weather === 'cloudy' ? 0.52 : 0.0;

    // 1) Cập nhật Sky Dome mỗi khi đổi thời gian > ~4 phút hoặc đổi thời tiết
    const skyKey = `${Math.round(hour * 15)}|${weather}`;
    if(!realism && skyKey !== lastSkyKey){
      lastSkyKey = skyKey;
      redrawSky(hour, nightAmt, sunsetAmt, cloudyAmt);
    }

    // 2) Quỹ đạo Mặt Trời & Mặt Trăng theo giờ thật
    orbGroup.position.set(camX, camY, camZ);
    skyDome.position.set(camX, camY, camZ);
    const sunAngle = ((hour - 6) / 12) * Math.PI; // 6h = 0 (Đông), 12h = PI/2 (đỉnh), 18h = PI (Tây)
    const sx = Math.cos(sunAngle) * 210, sy = Math.sin(sunAngle) * 185, sz = 75;
    sunDisc.position.set(sx, sy, sz);
    sunDisc.lookAt(camX, camY, camZ);
    sunDisc.visible = !realism && sy > -12 && weather !== 'rain';
    skyFrame.sunDirection.set(sx,sy,sz).normalize();
    skyFrame.sunColor.setHex(0xfff4e7).lerp(cTmp2.setHex(0xffa75c),sunsetAmt*.9);
    skyFrame.cloudiness+=(cloudyAmt-skyFrame.cloudiness)*Math.min(1,dt*1.28);
    // Mưa nặng hạt dần khi mây đã kéo kín, tạnh thì dứt nhanh
    const pouring=weather==='rain'?clamp((skyFrame.cloudiness-.55)/.4,0,1):0;
    skyFrame.rain+=(pouring-skyFrame.rain)*Math.min(1,dt*(pouring>skyFrame.rain?.95:1.7));
    skyFrame.twilight=sunsetAmt;
    skyFrame.night=nightAmt;
    skyFrame.envPhase=nightAmt>0.55?'night':sunsetAmt>0.32?'sunset':hour<10.5?'morning':'noon';

    const moonAngle = sunAngle + Math.PI;
    const mx = Math.cos(moonAngle) * 210, my = Math.sin(moonAngle) * 165, mz = -65;
    moonDisc.position.set(mx, my, mz);
    moonDisc.lookAt(camX, camY, camZ);
    skyFrame.moonDirection.set(mx, my, mz).normalize();
    // Bật shader: trăng sao do real-sky.js vẽ, nằm sau mây
    moonDisc.visible = !realism && nightAmt > 0.25 && my > 5 && skyFrame.cloudiness < .8;
    stars.visible = !realism;
    starMat.opacity = clamp((nightAmt - 0.35) * 1.45 * (1 - skyFrame.cloudiness * 1.2), 0, 0.92);

    // 3) Ánh sáng chính (Sun ban ngày / Moonlight ban đêm) + Sương mù + Môi trường PBR
    const daySunIntensity = lerp(3.55, 1.45, cloudyAmt);
    if(nightAmt < 0.85){
      const sunDirX = Math.cos(sunAngle) * 55;
      const sunDirY = Math.max(16, Math.sin(sunAngle) * 58);
      sun.position.set(camX + sunDirX, camY + sunDirY, camZ + 28);
      sun.color.setHex(0xffe8c2).lerp(cTmp2.setHex(0xff8e47), sunsetAmt * 0.82);
      sun.intensity = lerp(daySunIntensity, 0.45, nightAmt);
      if(realism){
        // Nắng sát chân trời chỉ quệt qua mặt đất: giữ nguồn sáng cao chừng 11 độ cho sân còn vệt nắng, bóng dài vừa mắt
        _moon.copy(skyFrame.sunDirection); _moon.y = Math.max(.20, _moon.y);
        sun.position.set(camX,camY,camZ).addScaledVector(_moon.normalize(),76);
        // Mây kín thì nắng tắt hẳn: chỉ còn ánh trời tản, bóng đổ gần như không thấy
        sun.intensity = lerp(3.55*Math.max(.05,1-skyFrame.cloudiness), 0.45*(1-.7*skyFrame.cloudiness), nightAmt);
        sun.color.copy(skyFrame.sunColor);
      }
    } else {
      // Ánh trăng rọi đúng từ phía mặt trăng (không để quá thấp kẻo bóng kéo dài lê thê)
      _moon.copy(skyFrame.moonDirection); _moon.y = Math.max(.52, _moon.y);
      sun.position.set(camX, camY, camZ).addScaledVector(_moon.normalize(), 76);
      sun.color.setHex(0x9db0d2);
      sun.intensity = lerp(0.34, 0.06, skyFrame.cloudiness);
    }
    sun.target.position.set(camX, camY, camZ);
    sun.target.updateMatrixWorld();

    hemi.color.setHex(0xc4d8ea).lerp(cTmp2.setHex(0x1f335c), nightAmt);
    // Mức Nhẹ không có ánh hắt tính sẵn: sáng dưới lên phải trung tính, không thì trần nhà ra màu nâu đất
    hemi.groundColor.setHex(realism ? 0x8d7256 : 0xc6c7c8).lerp(cTmp2.setHex(0x121826), nightAmt);
    // Mức Nhẹ không có ảnh môi trường nên ánh trời phải gánh phần sáng của bóng râm
    hemi.intensity = realism ? lerp(lerp(0.34, 0.72, cloudyAmt), 0.41, nightAmt) : lerp(lerp(1.05, 1.15, cloudyAmt), 0.56, nightAmt);

    fillLight.color.setHex(0xa9bfd2).lerp(cTmp2.setHex(0x283e66), nightAmt);
    fillLight.intensity = lerp(lerp(realism ? 0.14 : 0.40, 0.24, cloudyAmt), 0.14, nightAmt);

    scene.fog.color.setHex(0xb4cbdb).lerp(cTmp2.setHex(0x111a2c), nightAmt);
    if(sunsetAmt > 0.05) scene.fog.color.lerp(cTmp2.setHex(0xd48559), sunsetAmt * 0.55);
    if(cloudyAmt > 0.05) scene.fog.color.lerp(cTmp2.setHex(0x6d7d8a), cloudyAmt * 0.48 * (1 - nightAmt * 0.6));
    scene.fog.density = weather === 'rain' ? 0.0021 : lerp(0.00105, 0.0019, nightAmt);
    scene.background.copy(scene.fog.color);
    scene.environmentIntensity = realism ? lerp(0.58,0.095,nightAmt)*(1-cloudyAmt*.28) : lerp(0.40, 0.14, nightAmt);

    // 4) BẬT / TẮT HỆ THỐNG ĐÈN TỰ ĐỘNG KHI TRỜI CHUYỂN TỐI!
    const lampOn = skyFrame.lampOn = clamp((nightAmt - 0.18) / 0.45, 0, 1);
    const flicker = 0.97 + Math.sin(t * 7) * 0.03;

    // Mặt Tháp Đồng Hồ phát sáng rực rỡ vào ban đêm (tạo Bloom mượt ở chất lượng Cao)!
    if(clockDialMat) clockDialMat.emissiveIntensity = lerp(0.06, 1.55, lampOn);
    // Bảng LED đỏ cổng trường nổi bật cả ngày lẫn đêm
    if(gateLedMat) gateLedMat.emissiveIntensity = lerp(0.55, 1.85, lampOn);
    // Cửa sổ toàn bộ 42 lớp học phát sáng ấm từ bên trong + đèn tuýp trần trong lớp!
    if(windowLouverMat) windowLouverMat.emissiveIntensity = lampOn * 1.25;
    if(classroomLampMat) classroomLampMat.emissiveIntensity = lampOn * 2.6;
    // Đèn cổng và cột đèn sân trường.
    if(lampGlobeMat) lampGlobeMat.emissiveIntensity = lerp(0.18, 2.55, lampOn);
    // Mặt nước đài phun nước phát sáng xanh ngọc dịu ban đêm
    if(fountainWaterMat){
      fountainWaterMat.emissive.setHex(0x186c7c);
      fountainWaterMat.emissiveIntensity = lampOn * 0.72;
    }
    haloMat.opacity     = lampOn * 0.55 * flicker;
    coolHaloMat.opacity = lampOn * 0.46 * flicker;
    const showNightVis  = lampOn > 0.02;
    for(let i = 0; i < nightVisuals.length; i++) nightVisuals[i].visible = showNightVis;

    if(self && lampOn > 0.01){
      // Đứng giữa máy quay và nhân vật, ngang tầm vai
      const dx = eyeX - self.x, dz = eyeZ - self.z, d = Math.hypot(dx, dz) || 1;
      playerAreaLight.position.set(self.x + dx/d*1.7, (self.y ?? 0) + 2.1, self.z + dz/d*1.7);
      playerAreaLight.intensity = lampOn * 2.1;
    } else {
      playerAreaLight.intensity = 0;
    }

    // 5) Bản đồ hoạ thấp không có shader mặt ướt: hạ độ nhám của nền thay thế
    for(let i = 0; i < wetMaterials.length; i++){
      const target=(!realism && weather === 'rain')?0.39:dryRoughness[i];
      wetMaterials[i].roughness += (target - wetMaterials[i].roughness) * Math.min(1, dt * 2.5);
    }
    return skyFrame;
  }

  function getClockStatus(){
    const hDec = getHourDecimal();
    const hh = String(Math.floor(hDec) % 24).padStart(2, '0');
    const mm = String(Math.floor((hDec % 1) * 60)).padStart(2, '0');
    const phase = hDec >= 5.2 && hDec < 7.0 ? 'Bình minh'
      : hDec >= 7.0 && hDec < 16.8 ? 'Ban ngày'
      : hDec >= 16.8 && hDec < 18.6 ? 'Hoàng hôn' : 'Ban đêm';
    const wLbl = weather === 'rain' ? 'Mưa rào' : weather === 'cloudy' ? 'Nhiều mây' : (phase === 'Ban đêm' ? 'Đêm quang' : 'Nắng đẹp');
    const modeTag = timeMode === 'realtime' ? 'Giờ thực' : 'Xem thử';
    return `${hh}:${mm} · ${phase} · ${wLbl} (${modeTag})`;
  }

  return {
    update,
    fixtures,
    lamps: nightVisuals.filter(o => o.isSprite).map(o => [o.position.x, o.position.y, o.position.z, o.scale.x / 3]),
    getClockStatus,
    getTimeMode: () => timeMode,
    setTimeMode: m => { timeMode = m; lastSkyKey = ''; },
    getWeather: () => weather,
    setWeather: w => { weather = w; lastSkyKey = ''; }
  };
}
