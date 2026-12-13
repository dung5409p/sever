// =============================================================================
// REAL-TIME DAY/NIGHT CYCLE, WEATHER & AUTO NIGHT LIGHTING ENGINE
// - Đồng bộ 100% theo thời gian thực ngoài đời (new Date()), hỗ trợ xem thử nhanh
// - Bầu trời động + Mặt trời + Mặt trăng + 360 ngôi sao + Mưa 3D (1 draw call)
// - Tự động bật sáng khi trời tối: Mặt Tháp Đồng Hồ, đèn 42 lớp học, cửa sổ phát sáng,
//   đèn sân trường, đèn cổng 5 bóng, đèn sân bóng, căng tin, nhà vệ sinh & đài phun nước!
// =============================================================================

export function createAtmosphereSystem(T, scene, {
  sun, hemi, fillLight, makeCanvasTex, mobile,
  wetMaterials = [],
  wetPhysicalMaterials = [],
  clockDialMat,
  windowLouverMat,
  lampGlobeMat,
  classroomLampMat,
  fountainWaterMat,
  gateLedMat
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
    new T.PlaneGeometry(24, 24),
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

  // --- 3. 3D RAIN PARTICLE SYSTEM (single draw call!) ---
  const rainCount = mobile ? 450 : 950;
  const rainPos = new Float32Array(rainCount * 3);
  const rainVel = new Float32Array(rainCount);
  for(let i = 0; i < rainCount; i++){
    rainPos[i*3]   = (Math.random() - 0.5) * 90;
    rainPos[i*3+1] = Math.random() * 34;
    rainPos[i*3+2] = (Math.random() - 0.5) * 90;
    rainVel[i] = 19 + Math.random() * 8;
  }
  const rainGeo = new T.BufferGeometry();
  rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
  const rainMat = new T.PointsMaterial({color:0xcfe4f7, size:0.24, transparent:true, opacity:0.65, depthWrite:false});
  const rainPoints = new T.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  scene.add(rainPoints);
  const streakGeo=new T.BufferGeometry(), streaks=new Float32Array(rainCount*6);
  streakGeo.setAttribute('position',new T.BufferAttribute(streaks,3).setUsage(T.DynamicDrawUsage));
  const rainStreaks=new T.LineSegments(streakGeo,new T.LineBasicMaterial({
    color:0xbbceda,transparent:true,opacity:.34,depthWrite:false
  }));
  rainStreaks.frustumCulled=false;rainStreaks.visible=false;scene.add(rainStreaks);

  // --- 4. WARM GLOW HALO SPRITES & GROUND LIGHT POOLS FOR NIGHT LAMPS ---
  const glowTex = makeCanvasTex(128, 128, (ctx, w, h)=>{
    const g = ctx.createRadialGradient(w/2, h/2, 2, w/2, h/2, w/2);
    g.addColorStop(0.0, 'rgba(255,244,205,0.95)');
    g.addColorStop(0.28,'rgba(255,214,132,0.52)');
    g.addColorStop(0.65,'rgba(255,180,82,0.14)');
    g.addColorStop(1.0, 'rgba(255,170,70,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const poolTex = makeCanvasTex(128, 128, (ctx, w, h)=>{
    const g = ctx.createRadialGradient(w/2, h/2, 4, w/2, h/2, w/2);
    g.addColorStop(0.0, 'rgba(255,222,148,0.44)');
    g.addColorStop(0.55,'rgba(255,196,105,0.16)');
    g.addColorStop(1.0, 'rgba(255,180,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });

  const haloMat = new T.SpriteMaterial({map:glowTex, color:0xffe4a8, transparent:true, opacity:0, blending:T.AdditiveBlending, depthWrite:false});
  const coolHaloMat = new T.SpriteMaterial({map:glowTex, color:0xdbf0ff, transparent:true, opacity:0, blending:T.AdditiveBlending, depthWrite:false});
  const poolMat = new T.MeshBasicMaterial({map:poolTex, transparent:true, opacity:0, blending:T.AdditiveBlending, depthWrite:false});
  const nightVisuals = [];

  function addHalo(x, y, z, scale = 2.8, cool = false){
    const sp = new T.Sprite(cool ? coolHaloMat : haloMat);
    sp.position.set(x, y, z); sp.scale.set(scale, scale, 1);
    scene.add(sp);
    nightVisuals.push(sp);
  }
  function addLightPool(x, y, z, radius = 6.5){
    const m = new T.Mesh(new T.PlaneGeometry(radius*2, radius*2), poolMat);
    m.rotation.x = -Math.PI/2; m.position.set(x, y + 0.055, z);
    scene.add(m);
    nightVisuals.push(m);
  }

  // Đặt quầng sáng (Halo + Light Pool) cho ĐÈN SÂN TRƯỜNG, ĐÈN CỔNG, THÁP ĐỒNG HỒ, SÂN BÓNG, CĂNG TIN, AO & WC!
  // 1) Đèn cổng 5 bóng + quả cầu trụ cổng trái
  addHalo(-15.5, 4.85, 40.8, 3.6); addLightPool(-15.5, 0, 40.8, 7.5);
  addHalo( 12.2, 4.85, 40.8, 3.6); addLightPool( 12.2, 0, 40.8, 7.5);
  addHalo( -6.3, 6.82, 38.0, 2.8);
  // 2) Tháp Đồng Hồ (4 mặt phát sáng rực rỡ + quầng hắt xuống bệ đá)
  addHalo(0, 6.72, 10.65, 4.4); addHalo(0, 6.72, 8.55, 4.4);
  addLightPool(0, 0, 9.6, 6.5);
  // 3) Đài phun nước ánh sáng xanh ngọc
  addHalo(0, 1.0, 16.5, 4.8, true);
  // Đặt cột dọc lối đi và sau đường biên. Vùng sáng hướng vào sân.
  const poleMat = new T.MeshStandardMaterial({color:0x222a32, metalness:0.65, roughness:0.35});
  const poleGeometry = new T.CylinderGeometry(0.06, 0.09, 4.6, 8);
  const capGeometry = new T.ConeGeometry(0.32, 0.22, 10);
  const bulbGeometry = new T.SphereGeometry(0.19, 10, 8);
  // [vị trí cột X/Z, tâm vùng sáng X/Z, bán kính]
  const yardLampSpots = [
    [-21.8, 29.0, -17, 27, 11], [21.8, 29.0, 17, 27, 11],
    [-21.8, 22.0, -17, 20, 11], [21.8, 22.0, 17, 20, 11],
    [-21.8,  3.0, -16,  3, 12], [21.8,  3.0, 16,  3, 12],
    [-21.8,-13.5, -17,-12, 11], [21.8,-13.5, 17,-12, 11],
    [-11, -38.5, -9,-42, 13], [11, -38.5, 10,-42, 13],
    [-16.5,-63, -16.5,-54.5, 13], [-3.5,-63, 0,-54.5, 14], [22,-63, 18.5,-54.5, 14]
  ];
  for(const [lx, lz, poolX, poolZ, radius] of yardLampSpots){
    const g = new T.Group(); g.position.set(lx, 0, lz); scene.add(g);
    const pole = new T.Mesh(poleGeometry, poleMat);
    pole.position.y = 2.3; pole.castShadow = !mobile; g.add(pole);
    const cap = new T.Mesh(capGeometry, poleMat);
    cap.position.y = 4.72; g.add(cap);
    const bulb = new T.Mesh(bulbGeometry, lampGlobeMat);
    bulb.position.y = 4.55; g.add(bulb);
    addHalo(lx, 4.55, lz, 3.2);
    addLightPool(poolX, 0, poolZ, radius);
  }
  // 5) 4 Cột đèn cao áp sân bóng đá cỏ nhân tạo
  for(const [lx, lz] of [[-62.4,-14],[-62.4,20],[-39.6,-14],[-39.6,20]]){
    addHalo(lx, 10.4, lz, 5.2, true);
    addLightPool(lx + (lx < -50 ? 6 : -6), 0, lz, 11.5);
  }

  // --- 5. ĐÈN 3D DÙNG CHUNG CHO CÁC KHU VỰC ---
  const clockLight = new T.PointLight(0xffd98a, 0, 26, 1.5);
  clockLight.position.set(0, 6.72, 9.6);
  const playerAreaLight = new T.PointLight(0xffe7b8, 0, 24, 1.4);
  playerAreaLight.position.set(0, 3.2, 5);
  const yardGlowLight = new T.PointLight(0xffe2b3, 0, 39, 1.4);
  yardGlowLight.position.set(0, 9, -3);
  const rearYardLight = new T.PointLight(0xffedce, 0, 35, 1.4);
  rearYardLight.position.set(1, 10, -52);
  scene.add(clockLight, playerAreaLight, yardGlowLight, rearYardLight);

  // --- 6. STATE & HELPERS ---
  let timeMode = 'realtime'; // 'realtime' | 'morning' | 'sunset' | 'night'
  let weather  = 'clear';    // 'clear' | 'cloudy' | 'rain'
  let lastSkyKey = '';
  const dryRoughness=wetMaterials.map(material=>material.roughness);
  const skyFrame={sunDirection:new T.Vector3(),sunColor:new T.Color(),cloudiness:0,twilight:0,night:0,envPhase:'noon'};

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
      const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      cg.addColorStop(0, `rgba(${cloudRgb},${cloudAlpha.toFixed(2)})`);
      cg.addColorStop(1, `rgba(${cloudRgb},0)`);
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI*2); ctx.fill();
    }
    skyTex.needsUpdate = true;
  }

  function update(camX, camY, camZ, self, dt, t, realism){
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
    const cloudyAmt  = weather === 'rain' ? 0.85 : weather === 'cloudy' ? 0.52 : 0.0;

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
    skyFrame.twilight=sunsetAmt;
    skyFrame.night=nightAmt;
    skyFrame.envPhase=nightAmt>0.55?'night':sunsetAmt>0.32?'sunset':hour<10.5?'morning':'noon';

    const moonAngle = sunAngle + Math.PI;
    const mx = Math.cos(moonAngle) * 210, my = Math.sin(moonAngle) * 165, mz = -65;
    moonDisc.position.set(mx, my, mz);
    moonDisc.lookAt(camX, camY, camZ);
    moonDisc.visible = nightAmt > 0.25 && my > 5;
    starMat.opacity = clamp((nightAmt - 0.35) * 1.45 * (1 - cloudyAmt * 0.8), 0, 0.92);

    // 3) Ánh sáng chính (Sun ban ngày / Moonlight ban đêm) + Sương mù + Môi trường PBR
    const daySunIntensity = lerp(2.85, 1.35, cloudyAmt);
    if(nightAmt < 0.85){
      const sunDirX = Math.cos(sunAngle) * 55;
      const sunDirY = Math.max(16, Math.sin(sunAngle) * 58);
      sun.position.set(camX + sunDirX, camY + sunDirY, camZ + 28);
      sun.color.setHex(0xffe8c2).lerp(cTmp2.setHex(0xff8e47), sunsetAmt * 0.82);
      sun.intensity = lerp(daySunIntensity, 0.45, nightAmt);
      if(realism){
        sun.position.set(camX,camY,camZ).addScaledVector(skyFrame.sunDirection,76);
        sun.intensity*=lerp(1,.46,skyFrame.cloudiness);
        sun.color.copy(skyFrame.sunColor);
      }
    } else {
      sun.position.set(camX - 32, camY + 46, camZ - 26);
      sun.color.setHex(0x6b90d6);
      sun.intensity = lerp(0.58, 0.34, cloudyAmt);
    }
    sun.target.position.set(camX, camY, camZ);
    sun.target.updateMatrixWorld();

    hemi.color.setHex(0x88c8f7).lerp(cTmp2.setHex(0x1f335c), nightAmt);
    hemi.groundColor.setHex(0x6b4532).lerp(cTmp2.setHex(0x121826), nightAmt);
    hemi.intensity = lerp(lerp(0.56, 0.72, cloudyAmt), 0.41, nightAmt);

    fillLight.color.setHex(0x5c96cc).lerp(cTmp2.setHex(0x283e66), nightAmt);
    fillLight.intensity = lerp(0.24, 0.14, nightAmt);

    scene.fog.color.setHex(0x9fc6e0).lerp(cTmp2.setHex(0x111a2c), nightAmt);
    if(sunsetAmt > 0.05) scene.fog.color.lerp(cTmp2.setHex(0xd48559), sunsetAmt * 0.55);
    if(cloudyAmt > 0.05) scene.fog.color.lerp(cTmp2.setHex(0x6d7d8a), cloudyAmt * 0.48 * (1 - nightAmt * 0.6));
    scene.fog.density = weather === 'rain' ? 0.0028 : lerp(0.00145, 0.0022, nightAmt);
    scene.background.copy(scene.fog.color);
    scene.environmentIntensity = realism ? lerp(0.58,0.095,nightAmt)*(1-cloudyAmt*.28) : lerp(0.40, 0.14, nightAmt);

    // 4) BẬT / TẮT HỆ THỐNG ĐÈN TỰ ĐỘNG KHI TRỜI CHUYỂN TỐI!
    const lampOn = clamp((nightAmt - 0.18) / 0.45, 0, 1);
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
    haloMat.opacity     = lampOn * 0.85 * flicker;
    coolHaloMat.opacity = lampOn * 0.72 * flicker;
    poolMat.opacity     = lampOn * 0.68;
    const showNightVis  = lampOn > 0.02;
    for(let i = 0; i < nightVisuals.length; i++) nightVisuals[i].visible = showNightVis;

    clockLight.intensity   = lampOn * 16.0;
    yardGlowLight.intensity = lampOn * 44.0;
    rearYardLight.intensity = lampOn * 54.0;
    if(self){
      playerAreaLight.position.set(self.x, (self.y ?? 0) + 2.9, self.z);
      playerAreaLight.intensity = lampOn * 14.0;
    } else {
      playerAreaLight.intensity = 0;
    }

    // 5) HIỆU ỨNG MƯA 3D & MẶT SÂN ƯỚT PHẢN CHIẾU KHI TRỜI MƯA
    const isRain = weather === 'rain';
    rainPoints.visible=isRain&&!realism;
    rainStreaks.visible=isRain&&realism;
    if(isRain){
      rainPoints.position.set(camX, camY, camZ);
      rainStreaks.position.copy(rainPoints.position);
      const arr = rainGeo.attributes.position.array;
      for(let i = 0; i < rainCount; i++){
        arr[i*3+1] -= rainVel[i] * dt;
        arr[i*3]   -= 2.4 * dt;
        if(arr[i*3+1] < -2){
          arr[i*3+1] = 32;
          arr[i*3]   = (Math.random() - 0.5) * 90;
          arr[i*3+2] = (Math.random() - 0.5) * 90;
        }
      }
      if(realism){
        for(let i=0;i<rainCount;i++){
          const x=arr[i*3],y=arr[i*3+1],z=arr[i*3+2],k=i*6;
          streaks[k]=x;streaks[k+1]=y;streaks[k+2]=z;
          streaks[k+3]=x+.047;streaks[k+4]=y+.32+(rainVel[i]-19)*.027;streaks[k+5]=z;
        }
        streakGeo.attributes.position.needsUpdate=true;
      }else rainGeo.attributes.position.needsUpdate=true;
    }
    for(let i = 0; i < wetMaterials.length; i++){
      const target=(!realism && isRain)?0.39:dryRoughness[i];
      wetMaterials[i].roughness += (target - wetMaterials[i].roughness) * Math.min(1, dt * 2.5);
    }
    const targetCoat = isRain ? 0.68 : 0.0;
    for(let i = 0; i < wetPhysicalMaterials.length; i++){
      const m = wetPhysicalMaterials[i];
      if(m.clearcoat !== undefined){
        m.clearcoat += (targetCoat - m.clearcoat) * Math.min(1, dt * 1.8);
      }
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
    getClockStatus,
    getTimeMode: () => timeMode,
    setTimeMode: m => { timeMode = m; lastSkyKey = ''; },
    getWeather: () => weather,
    setWeather: w => { weather = w; lastSkyKey = ''; }
  };
}
