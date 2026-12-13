import {sportCourts,sportSide,rallyPoint} from './campus-games.js';
// =============================================================================
// 4 PLAYABLE 3D SPORTS MINIGAMES: FOOTBALL, BADMINTON, VOLLEYBALL, BASKETBALL
// Vật lý 3D thật, đối thủ AI tự động đánh trả, tính điểm & thao tác phím E / Space
// =============================================================================

export function createSportsSystem(T, scene, makeCanvasTex, onEvent){
  const g = new T.Group();
  scene.add(g);

  function addBox(w, h, d, color, x, y, z, matExtra, parent = g, shadow = true){
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({color, roughness:0.75, ...(matExtra??{})})
    );
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m); return m;
  }
  function addCyl(r, h, color, x, y, z, matExtra, parent = g){
    const m = new T.Mesh(
      new T.CylinderGeometry(r, r, h, 14),
      new T.MeshStandardMaterial({color, roughness:0.55, ...(matExtra??{})})
    );
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  function addSign(words, w, h, x, y, z, bg, ink, rotY = 0){
    const tex = makeCanvasTex(512, 128, (ctx, cw, ch)=>{
      ctx.fillStyle = bg; ctx.fillRect(0,0,cw,ch);
      ctx.strokeStyle = ink; ctx.lineWidth = 6; ctx.strokeRect(6,6,cw-12,ch-12);
      ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 42px Arial, system-ui, sans-serif'; ctx.fillText(words, cw/2, ch/2, cw-24);
    });
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({map:tex, side:T.DoubleSide}));
    m.position.set(x, y, z); m.rotation.y = rotY; g.add(m);
    return m;
  }

  // =========================================================================
  // 1. SÂN BÓNG ĐÁ CỎ NHÂN TẠO (TRÁI TRƯỜNG: x:-62..-40, z:-16..+22)
  // =========================================================================
  const fbTex = makeCanvasTex(128, 128, (ctx)=>{
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,128,128);
    ctx.fillStyle = '#1d2229';
    for(let y=10;y<128;y+=32) for(let x=10;x<128;x+=32) ctx.fillRect(x,y,15,15);
  });
  const fbMesh = new T.Mesh(new T.SphereGeometry(0.34, 16, 12), new T.MeshStandardMaterial({map:fbTex, roughness:0.42}));
  fbMesh.castShadow = true; g.add(fbMesh);
  const football = {x:-51, y:0.34, z:3, vx:0, vy:0, vz:0, scoreN:0, scoreS:0, cooldown:0,kickLock:0};

  function resetFootball(){
    football.x = -51; football.y = 0.34; football.z = 3;
    football.vx = football.vy = football.vz = 0; football.cooldown = 0.5; football.kickLock=0;
  }

  // =========================================================================
  // 2. SÂN CẦU LÔNG (SÂN SAU TRÁI: x:-23..-10, z:-58..-44, lưới tại z=-51)
  // =========================================================================
  const badTex = makeCanvasTex(512, 768, (ctx, w, h)=>{
    ctx.fillStyle = '#2b7d5b'; ctx.fillRect(0,0,w,h);
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 8;
    ctx.strokeRect(36, 36, w-72, h-72);
    ctx.strokeRect(72, 36, w-144, h-72);
    ctx.beginPath(); ctx.moveTo(36, h/2); ctx.lineTo(w-36, h/2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(36, h*0.32); ctx.lineTo(w-36, h*0.32); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(36, h*0.68); ctx.lineTo(w-36, h*0.68); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w/2, 36); ctx.lineTo(w/2, h*0.32); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w/2, h*0.68); ctx.lineTo(w/2, h-36); ctx.stroke();
  });
  const badFloor = new T.Mesh(new T.PlaneGeometry(13.2, 14.8), new T.MeshStandardMaterial({map:badTex, roughness:0.82}));
  badFloor.rotation.x = -Math.PI/2; badFloor.position.set(-16.5, 0.035, -51.0); badFloor.receiveShadow = true;
  g.add(badFloor);
  // Cột & lưới cầu lông (cao 1.55m tại z=-51)
  addCyl(0.05, 1.62, 0x2c343d, -22.6, 0.81, -51.0);
  addCyl(0.05, 1.62, 0x2c343d, -10.4, 0.81, -51.0);
  addBox(12.2, 0.72, 0.04, 0xffffff, -16.5, 1.24, -51.0, {transparent:true, opacity:0.45}, g, false);
  addBox(12.2, 0.06, 0.05, 0xf8fafc, -16.5, 1.58, -51.0, {}, g, false);
  addSign('CẦU LÔNG · BẤM E ĐÁNH CẦU', 4.6, 0.65, -16.5, 2.2, -59.2, '#1d5e43', '#fff4c2', 0);

  // Quả cầu lông 3D (đế bần + tán lông vũ nón)
  const shuttleGroup = new T.Group(); g.add(shuttleGroup);
  const cork = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), new T.MeshStandardMaterial({color:0xf4ede0}));
  const skirt = new T.Mesh(new T.ConeGeometry(0.16, 0.28, 10, 1, true), new T.MeshStandardMaterial({color:0xffffff, side:T.DoubleSide}));
  skirt.position.y = 0.16; skirt.rotation.x = Math.PI;
  shuttleGroup.add(cork, skirt);

  // =========================================================================
  // 3. SÂN BÓNG CHUYỀN (SÂN SAU GIỮA: x:-7.5..+7.5, z:-60..-44, lưới tại z=-52)
  // =========================================================================
  const volTex = makeCanvasTex(512, 768, (ctx, w, h)=>{
    ctx.fillStyle = '#c97a46'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#3b6ea5'; ctx.fillRect(34, 34, w-68, h-68);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8;
    ctx.strokeRect(34, 34, w-68, h-68);
    ctx.beginPath(); ctx.moveTo(34, h/2); ctx.lineTo(w-34, h/2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(34, h*0.33); ctx.lineTo(w-34, h*0.33); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(34, h*0.67); ctx.lineTo(w-34, h*0.67); ctx.stroke();
  });
  const volFloor = new T.Mesh(new T.PlaneGeometry(14.6, 16.4), new T.MeshStandardMaterial({map:volTex, roughness:0.82}));
  volFloor.rotation.x = -Math.PI/2; volFloor.position.set(0, 0.035, -52.0); volFloor.receiveShadow = true;
  g.add(volFloor);
  // Cột & lưới bóng chuyền cao 2.25m tại z=-52
  addCyl(0.07, 2.38, 0x2d4a6e, -7.2, 1.19, -52.0);
  addCyl(0.07, 2.38, 0x2d4a6e,  7.2, 1.19, -52.0);
  addBox(14.4, 0.95, 0.04, 0xffffff, 0, 1.82, -52.0, {transparent:true, opacity:0.46}, g, false);
  addBox(14.4, 0.09, 0.06, 0xfefefe, 0, 2.28, -52.0, {}, g, false);
  addSign('BÓNG CHUYỀN · E ĐỆM / SPACE+E ĐẬP', 5.4, 0.65, 0, 2.55, -60.8, '#234a78', '#fff4c2', 0);

  const volBallTex = makeCanvasTex(128, 128, (ctx)=>{
    ctx.fillStyle = '#f5d442'; ctx.fillRect(0,0,128,128);
    ctx.fillStyle = '#1e5cb3'; ctx.fillRect(0,0,128,42); ctx.fillRect(0,86,128,42);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(42,0,42,128);
  });
  const volMesh = new T.Mesh(new T.SphereGeometry(0.28, 16, 12), new T.MeshStandardMaterial({map:volBallTex, roughness:0.48}));
  volMesh.castShadow = true; g.add(volMesh);
  // =========================================================================
  // 4. SÂN BÓNG RỔ (SÂN SAU PHẢI: x:+11..+26, z:-60..-44, bảng rổ tại x=18.5, z=-59.4)
  // =========================================================================
  const bskTex = makeCanvasTex(512, 512, (ctx, w, h)=>{
    ctx.fillStyle = '#4a6b8a'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#c97848'; ctx.fillRect(28, 28, w-56, h-56);
    ctx.fillStyle = '#2d5785'; ctx.fillRect(w/2 - 64, 28, 128, 175); // Khu vực hình thang (key)
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7;
    ctx.strokeRect(28, 28, w-56, h-56);
    ctx.strokeRect(w/2 - 64, 28, 128, 175);
    ctx.beginPath(); ctx.arc(w/2, 203, 64, 0, Math.PI*2); ctx.stroke(); // Vòng ném phạt
    ctx.beginPath(); ctx.arc(w/2, 68, 195, 0.14*Math.PI, 0.86*Math.PI); ctx.stroke(); // Vạch 3 điểm!
  });
  const bskFloor = new T.Mesh(new T.PlaneGeometry(15.2, 16.4), new T.MeshStandardMaterial({map:bskTex, roughness:0.78}));
  bskFloor.rotation.x = -Math.PI/2; bskFloor.position.set(18.5, 0.035, -52.0); bskFloor.receiveShadow = true;
  g.add(bskFloor);

  // Trụ, bảng kính cường lực, vành rổ cam (y=3.05m) & lưới rổ trắng
  const hoopX = 18.5, hoopY = 3.05, hoopZ = -58.95;
  addBox(0.32, 3.6, 0.32, 0x263240, hoopX, 1.8, -60.55); // Cột trụ thép
  addBox(0.24, 0.24, 1.35, 0x263240, hoopX, 3.45, -59.95); // Tay vươn
  addBox(1.85, 1.12, 0.08, 0xe8f5ff, hoopX, 3.48, -59.35, {transparent:true, opacity:0.52, roughness:0.15, metalness:0.2}, g, false);
  // Viền đỏ bảng rổ + ô vuông ngắm
  addBox(1.90, 0.06, 0.10, 0xd42c2c, hoopX, 4.04, -59.35, {}, g, false);
  addBox(1.90, 0.06, 0.10, 0xd42c2c, hoopX, 2.92, -59.35, {}, g, false);
  addBox(0.62, 0.05, 0.10, 0xd42c2c, hoopX, 3.48, -59.34, {}, g, false);
  addBox(0.62, 0.05, 0.10, 0xd42c2c, hoopX, 3.04, -59.34, {}, g, false);
  // Vành rổ cam
  const rim = new T.Mesh(new T.TorusGeometry(0.28, 0.028, 8, 20), new T.MeshStandardMaterial({color:0xf25c19, metalness:0.5, roughness:0.35}));
  rim.rotation.x = Math.PI/2; rim.position.set(hoopX, hoopY, hoopZ); g.add(rim);
  // Lưới rổ trắng rung khi vào rổ
  const netMesh = new T.Mesh(
    new T.CylinderGeometry(0.27, 0.16, 0.45, 12, 1, true),
    new T.MeshStandardMaterial({color:0xffffff, transparent:true, opacity:0.65, wireframe:true})
  );
  netMesh.position.set(hoopX, hoopY - 0.24, hoopZ); g.add(netMesh);
  addSign('BÓNG RỔ · E NHẶT / NÉM RỔ', 4.6, 0.65, hoopX, 4.55, -59.5, '#b8421b', '#fff5cc', 0);

  // Quả bóng rổ cam có đường gân đen
  const bskBallTex = makeCanvasTex(128, 128, (ctx)=>{
    ctx.fillStyle = '#df6222'; ctx.fillRect(0,0,128,128);
    ctx.strokeStyle = '#1f1916'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0,64); ctx.lineTo(128,64); ctx.moveTo(64,0); ctx.lineTo(64,128); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,64,46,-Math.PI/2,Math.PI/2); ctx.stroke();
    ctx.beginPath(); ctx.arc(128,64,46,Math.PI/2,Math.PI*1.5); ctx.stroke();
  });
  const bskMesh = new T.Mesh(new T.SphereGeometry(0.24, 16, 12), new T.MeshStandardMaterial({map:bskBallTex, roughness:0.55}));
  bskMesh.castShadow = true; g.add(bskMesh);

  const bsk = {
    x:18.5, y:0.24, z:-51.5, vx:0, vy:0, vz:0,
    held:false, prevY:0.24, score:0, streak:0, shotPts:2, netSwish:0
  };
  bskMesh.position.set(bsk.x, bsk.y, bsk.z);

  // =========================================================================
  // TƯƠNG TÁC MINIGAME (NEARBY HINT + RUN ACTION)
  // =========================================================================
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  let sportState={},simTime=0,chargeStart=null;
  function courtAt(me){
    if(!me || (me.y??0)>2.3)return null;
    if(me.x>=-62&&me.x<=-40&&me.z>=-17&&me.z<=23)return 'football';
    if(me.x>=10&&me.x<=27&&me.z>=-60.2&&me.z<=-43)return 'basketball';
    return Object.keys(sportCourts).find(id=>sportSide(sportCourts[id],me)>=0)??null;
  }
  function canReturn(c,me,state){
    if(!state?.shot)return false;
    const {shot,offset}=state;
    const now=Date.now()+offset;
    const p=rallyPoint(shot,now);
    return now<shot.start+shot.duration && shot.side!==sportSide(c,me) &&
      sportSide(c,{...p,y:0})===sportSide(c,me) && p.y>(me.y??0)+.12 && p.y<(me.y??0)+3.2 &&
      Math.hypot(me.x-p.x,me.z-p.z)<c.reach;
  }
  function getCharge(){
    if(chargeStart===null)return null;
    const phase=((simTime-chargeStart)/.9)%2;
    return phase<1?phase:2-phase;
  }
  function getStatus(me){
    const id=courtAt(me);
    if(id==='football')return {score:'Bóng đá · '+football.scoreN+' – '+football.scoreS,tip:'Áp sát bóng để rê. Bấm E hoặc chạm Sút bóng để dứt điểm.'};
    if(id==='basketball')return {score:'Bóng rổ · '+bsk.score+' điểm'+(bsk.streak>1?' · Chuỗi '+bsk.streak:''),
      tip:chargeStart!==null?'Bấm lại khi vạch vào vùng xanh.':bsk.held?'Bấm E hoặc chạm để lấy đà ném.':'Đến gần bóng để nhặt.',power:getCharge()};
    const c=sportCourts[id];
    if(c){
      const state=sportState[id],side=sportSide(c,me);
      const score=state?.score??[0,0];
      let tip;
      if(state?.winner!=null)tip=state.sides[state.winner]===me.id?"Bạn thắng!":"Đã hết trận. Bạn có thể tham gia lại sau vài giây.";
      else if(state?.sides[side]!==me.id)tip="Bấm E để vào sân. Bạn bè vào phía đối diện.";
      else if(!state.sides[1-side])tip="Đợi bạn vào phía bên kia lưới.";
      else if(state.shot)tip=canReturn(c,me,state)?"Đánh trả ngay!":"Di chuyển để đón bóng.";
      else tip=state.serve===side?"Đến lượt bạn giao.":"Chờ bạn bên kia giao.";
      return {score:c.name+" · Bắc "+score[0]+" – "+score[1]+" Nam",tip};
    }
    return null;
  }
  function throwBasketball(me){
    if(chargeStart===null){chargeStart=simTime;return;}
    const power=getCharge();
    chargeStart=null;
    const dist=Math.hypot(hoopX-me.x,hoopZ-me.z);
    const timing=power-.605,acc=Math.abs(timing);
    const flight=clamp(.78+dist*.061,.89,1.38);
    const spread=Math.max(0,acc-.055)*1.6;
    const heading=Math.atan2(hoopX-me.x,hoopZ-me.z);
    const tx=hoopX+Math.cos(heading)*spread*(me.vx<0?-1:1);
    const tz=hoopZ+timing*Math.abs(timing)*(1.5+dist*.33);
    bsk.held=false;
    Object.assign(bsk,{x:me.x,y:(me.y??0)+1.56,z:me.z,shotPts:dist>6.2?3:2});
    bsk.vx=(tx-bsk.x)/flight;bsk.vz=(tz-bsk.z)/flight;
    bsk.vy=(hoopY-bsk.y+.5*14.5*flight*flight)/flight;
  }
  function getNearbyAction(me){
    if(!me||me.seated||me.bike)return null;
    const id=courtAt(me);
    if(id==='football'&&Math.hypot(me.x-football.x,me.z-football.z)<1.75 && football.y<(me.y??0)+1.12){
      return {area:'Sân bóng đá',label:'Sút bóng',run:()=>{
        const dx=football.x-me.x,dz=football.z-me.z,d=Math.hypot(dx,dz);
        const x=d>.02?dx/d:Math.sin(me.facing??0),z=d>.02?dz/d:Math.cos(me.facing??0);
        football.vx=x*15.6;football.vz=z*15.6;football.vy=(me.y??0)>.25?5.0:3.35;
        football.kickLock=.24;
      }};
    }
    const court=sportCourts[id];
    if(court){
      const state=sportState[id], side=sportSide(court,me);
      const action=state?.sides[side]!==me.id||state?.winner!=null?'join':'hit';
      if(action==='hit'&&(!state.sides[1-side]||(state.shot?!canReturn(court,me,state):state.serve!==side)))return null;
      const label=action==='join'?'Vào sân':state.shot?'Đánh trả':id==='badminton'?'Giao cầu':'Phát bóng';
      return {area:court.name,label,run:()=>onEvent({type:'sport-action',game:id,action})};
    }
    if(id==='basketball'){
      if(bsk.held)return {area:'Sân bóng rổ',label:chargeStart===null?'Lấy đà ném':'Thả bóng',run:()=>throwBasketball(me)};
      if(bsk.y<(me.y??0)+1.25&&Math.hypot(me.x-bsk.x,me.z-bsk.z)<2.25){
        return {area:'Sân bóng rổ',label:'Nhặt bóng',run:()=>{bsk.held=true;bsk.shotPts=0;chargeStart=null;}};
      }
    }
    return null;
  }

  // =========================================================================
  // CẬP NHẬT VẬT LÝ MỖI FRAME (60 FPS)
  // =========================================================================
  function simulate(me,dt,t){
    simTime=t;
    // 1. BÓNG ĐÁ
    if(football.cooldown > 0) football.cooldown = Math.max(0, football.cooldown - dt);
    football.kickLock=Math.max(0,football.kickLock-dt);
    if(me && !me.seated && !me.bike && football.kickLock<=0 && football.y<(me.y??0)+.62 && (me.y ?? 0) < .75){
      const dx = football.x - me.x, dz = football.z - me.z, dist = Math.hypot(dx, dz);
      if(dist < 0.82 && dist > 0.001){
        const pwr=clamp(1.7+(me.speed??0)*.64,2.0,7.1);
        football.vx = (dx / dist) * pwr;
        football.vz = (dz / dist) * pwr;
        if(football.y<=.36)football.vy=.55;
      }
    }
    football.vy -= 18 * dt;
    football.x += football.vx * dt;
    football.y += football.vy * dt;
    football.z += football.vz * dt;
    if(football.y < 0.34){
      football.y = 0.34;
      football.vy = Math.abs(football.vy) > 1.2 ? -football.vy * 0.52 : 0;
    }
    const fDrag=Math.pow(football.y>.36?.82:.22,dt);
    football.vx *= fDrag; football.vz *= fDrag;
    if(football.cooldown <= 0 && football.x > -54.1 && football.x < -47.9 && football.y < 2.4){
      if(football.z < -16.14){
        football.scoreN++; resetFootball();
        onEvent({type:'toast', text:`VÀOOO!! Ghi bàn khung thành Bắc! Bóng đá: ${football.scoreN} - ${football.scoreS}`});
      } else if(football.z > 22.14){
        football.scoreS++; resetFootball();
        onEvent({type:'toast', text:`VÀOOO!! Ghi bàn khung thành Nam! Bóng đá: ${football.scoreN} - ${football.scoreS}`});
      }
    }
    if(football.x < -61.5){ football.x = -61.5; football.vx =  Math.abs(football.vx) * 0.7; }
    if(football.x > -40.5){ football.x = -40.5; football.vx = -Math.abs(football.vx) * 0.7; }
    if(football.z < -16.2){ football.z = -16.2; football.vz =  Math.abs(football.vz) * 0.7; }
    if(football.z >  22.2){ football.z =  22.2; football.vz = -Math.abs(football.vz) * 0.7; }
    fbMesh.position.set(football.x, football.y, football.z);
    fbMesh.rotation.z -= football.vx * dt * 2.2;
    fbMesh.rotation.x += football.vz * dt * 2.2;

    // 4. BÓNG RỔ (DẪN BÓNG NẢY THEO TAY + NÉM RỔ PARABOL + VA CHẠM BẢNG/VÀNH + SWISH!)
    if(bsk.held && me){
      // Nếu chạy quá xa sân bóng rổ thì tự nhả bóng
      if(me.x < 8.5 || me.x > 28.5 || me.z < -61.5 || me.z > -41.5 || (me.y ?? 0) > 2.2){
        chargeStart=null; bsk.held = false; bsk.x = 18.5; bsk.y = 0.24; bsk.z = -51.5; bsk.vx = bsk.vy = bsk.vz = 0;
      } else {
        const ang = me.facing ?? 0;
        const dribble = Math.abs(Math.sin(t * 9.5)) * 0.65;
        bsk.x = me.x + Math.cos(ang) * 0.42 + Math.sin(ang) * 0.32;
        bsk.z = me.z - Math.sin(ang) * 0.42 + Math.cos(ang) * 0.32;
        bsk.y = (me.y ?? 0) + 0.24 + dribble;
        bskMesh.position.set(bsk.x, bsk.y, bsk.z);
        bskMesh.rotation.x += dt * 5;
      }
    } else {
      bsk.prevY=bsk.y;
      const prevX=bsk.x,prevZ=bsk.z;
      bsk.vy -= 14.5 * dt;
      bsk.x += bsk.vx * dt; bsk.y += bsk.vy * dt; bsk.z += bsk.vz * dt;
      // Nảy bảng kính (-59.35)
      if(bsk.z < -59.1 && Math.abs(bsk.x - hoopX) < 0.98 && bsk.y > 2.9 && bsk.y < 4.05 && bsk.vz < 0){
        bsk.z = -59.1; bsk.vz = -bsk.vz * 0.55; bsk.vx *= 0.8;
      }
      // Kiểm tra đi qua vành rổ (ghi điểm!)
      if(bsk.shotPts && bsk.prevY>=hoopY && bsk.y<hoopY && bsk.vy<0){
        const edge=(bsk.prevY-hoopY)/(bsk.prevY-bsk.y);
        const rDist=Math.hypot(prevX+(bsk.x-prevX)*edge-hoopX,prevZ+(bsk.z-prevZ)*edge-hoopZ);
        if(rDist < 0.32){
          bsk.score += bsk.shotPts; bsk.streak++;
          bsk.netSwish = 1.0; bsk.vx *= 0.25; bsk.vz *= 0.25;
          onEvent({type:'toast',text:'+'+bsk.shotPts+' điểm · Chuỗi '+bsk.streak});
          bsk.shotPts=0;
        } else if(rDist < 0.54){
          // Đập vành rổ nảy ra
          bsk.vy = Math.abs(bsk.vy) * 0.48;
          bsk.vx += (bsk.x - hoopX) * 4.5;
          bsk.vz += (bsk.z - hoopZ) * 4.5;
          bsk.streak = 0;
        }
      }
      // Nảy mặt sân bóng rổ
      if(bsk.y < 0.24){
        bsk.y = 0.24;
        if(bsk.shotPts){bsk.shotPts=0;bsk.streak=0;}
        bsk.vy = Math.abs(bsk.vy) > 0.9 ? -bsk.vy * 0.64 : 0;
        bsk.vx *= 0.88; bsk.vz *= 0.88;
      }
      // Giữ bóng trong phạm vi sân bóng rổ
      if(bsk.x < 11.2){ bsk.x = 11.2; bsk.vx =  Math.abs(bsk.vx) * 0.65; }
      if(bsk.x > 25.8){ bsk.x = 25.8; bsk.vx = -Math.abs(bsk.vx) * 0.65; }
      if(bsk.z < -59.8){ bsk.z = -59.8; bsk.vz =  Math.abs(bsk.vz) * 0.65; }
      if(bsk.z > -44.2){ bsk.z = -44.2; bsk.vz = -Math.abs(bsk.vz) * 0.65; }
      bskMesh.position.set(bsk.x, bsk.y, bsk.z);
      bskMesh.rotation.x += bsk.vz * dt * 2.4;
      bskMesh.rotation.z -= bsk.vx * dt * 2.4;
    }
    if(bsk.netSwish > 0){
      bsk.netSwish = Math.max(0, bsk.netSwish - dt * 3.5);
      netMesh.scale.set(1 + Math.sin(bsk.netSwish * Math.PI * 3) * 0.16, 1 - bsk.netSwish * 0.15, 1 + Math.sin(bsk.netSwish * Math.PI * 3) * 0.16);
    }
  }

  return {
    update(me,dt,t){
      const steps=Math.max(1,Math.ceil(dt*90)),step=dt/steps;
      for(let i=0;i<steps;i++)simulate(me,step,t-(steps-i-1)*step);
      for(const [id,mesh] of [['badminton',shuttleGroup],['volleyball',volMesh]]){
        const court=sportCourts[id],state=sportState[id];
        const now=Date.now()+(state?.offset??0);
        const shot=state?.shot;
        const inFlight=shot&&now<shot.start+shot.duration;
        const point=inFlight?rallyPoint(shot,now):{x:court.x,y:court.rest,z:court.z+(state?.serve===0?-1:1)*1.2};
        mesh.position.set(point.x,point.y,point.z);
        if(inFlight)mesh.rotation.x+=dt*4;
      }
    },
    getStatus,
    getNearbyAction,
    resetFootball,
    getBallPositions:()=>[
      {x:football.x,z:football.z,color:'#ffffff'},
      {x:shuttleGroup.position.x,z:shuttleGroup.position.z,color:'#a8ffcb'},
      {x:volMesh.position.x,z:volMesh.position.z,color:'#ffe65c'},
      {x:bsk.x,z:bsk.z,color:'#ff8338'}
    ],
    setMatch(id,state){if((sportState[id]?.serverTime??0)<=state.serverTime)sportState[id]=state;},
  };
}
