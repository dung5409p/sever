import {sportCourts,sportSide,courtWorld,rallyPoint} from './campus-games.js';
import {pitch} from './campus.js';
// =============================================================================
// 4 PLAYABLE 3D SPORTS MINIGAMES: FOOTBALL, BADMINTON, VOLLEYBALL, BASKETBALL
// Vật lý 3D thật, đối thủ AI tự động đánh trả, tính điểm & thao tác phím E / Space
// =============================================================================

// Hình của bóng, lưới, trụ rổ và mặt sân nằm ở sport-models.js
export function createSportsSystem(T, scene, models, onEvent){
  const g = new T.Group();
  scene.add(g);
  const KICK_TIME = .55, THROW_TIME = .62, HIT_TIME = .52;
  const kick = {at:-9, yaw:0}, shot = {at:-9}, hoop = {x:-22, y:3.05, z:-97.0};
  const hits = {badminton:{who:null, at:-9, high:true}, volleyball:{who:null, at:-9, high:true}};
  const axis = new T.Vector3(), spin = new T.Quaternion(), UP = new T.Vector3(0, 1, 0);
  // Lăn / xoáy quanh trục vuông góc với hướng chạy, k<0 là xoáy ngược
  function roll(mesh, vx, vz, dt, r, k = 1){
    const v = Math.hypot(vx, vz);
    if(v < 1e-3) return;
    mesh.quaternion.premultiply(spin.setFromAxisAngle(axis.set(vz / v, 0, -vx / v), k * v * dt / r));
  }
  const fbMesh = models.football, volMesh = models.volleyball, bskMesh = models.basketball, shuttleGroup = models.shuttle, netMesh = models.hoopNet;
  const {football:rFoot, volleyball:rVolley, basketball:rBasket} = models.radius;
  g.add(fbMesh, volMesh, bskMesh, shuttleGroup);

  // 1. BÓNG ĐÁ: sân mini nằm ngang, khung thành ở hai đầu trục x
  const PX = pitch.L/2, PZ = pitch.W/2, inPitch = (p, m = 0) => Math.abs(p.x - pitch.x) <= PX + m && Math.abs(p.z - pitch.z) <= PZ + m;
  const football = {x:pitch.x, y:rFoot, z:pitch.z, vx:0, vy:0, vz:0, scoreW:0, scoreE:0, cooldown:0,kickLock:0};

  function resetFootball(){
    football.x = pitch.x; football.y = rFoot; football.z = pitch.z;
    football.vx = football.vy = football.vz = 0; football.cooldown = 0.5; football.kickLock=0;
  }

  // 2-3. CẦU LÔNG, BÓNG CHUYỀN: quỹ đạo do máy chủ gửi, xem rallyPoint trong campus-games.js
  // 4. BÓNG RỔ: trụ rổ ở mép cỏ sân sau, quay mặt về dãy A
  const {x:hoopX, y:hoopY, z:hoopZ} = hoop;
  const bsk = {
    x:hoopX, y:rBasket, z:hoopZ + 7.45, vx:0, vy:0, vz:0,
    held:false, prevY:rBasket, score:0, streak:0, shotPts:2, netSwish:0
  };
  bskMesh.position.set(bsk.x, bsk.y, bsk.z);

  // =========================================================================
  // TƯƠNG TÁC MINIGAME (NEARBY HINT + RUN ACTION)
  // =========================================================================
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  let sportState={},simTime=0,chargeStart=null;
  function courtAt(me){
    if(!me || (me.y??0)>2.3)return null;
    if(inPitch(me,.4))return 'football';
    if(Math.abs(me.x-hoopX)<=7.6&&me.z>=hoopZ-1.2&&me.z<=hoopZ+17.9)return 'basketball';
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
    if(id==='football')return {score:'Bóng đá · '+football.scoreW+' – '+football.scoreE,tip:'Áp sát bóng để rê. Bấm E hoặc chạm Sút bóng để dứt điểm.'};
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
      return {score:c.name+" · "+c.ends[0]+" "+score[0]+" – "+score[1]+" "+c.ends[1],tip};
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
    bsk.held=false;shot.at=simTime;
    // Bóng rời tay ở trước mặt chứ không từ giữa đầu
    Object.assign(bsk,{x:me.x+Math.sin(heading)*.30,y:(me.y??0)+1.62,z:me.z+Math.cos(heading)*.30,shotPts:dist>6.2?3:2});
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
        kick.at=simTime;kick.yaw=Math.atan2(x,z);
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
      if(dist < 0.66 && dist > 0.001){
        const pwr=clamp(1.7+(me.speed??0)*.64,2.0,7.1);
        football.vx = (dx / dist) * pwr;
        football.vz = (dz / dist) * pwr;
        if(football.y<=rFoot+.02)football.vy=.55;
      }
    }
    football.vy -= 18 * dt;
    football.x += football.vx * dt;
    football.y += football.vy * dt;
    football.z += football.vz * dt;
    if(football.y < rFoot){
      football.y = rFoot;
      football.vy = Math.abs(football.vy) > 1.2 ? -football.vy * 0.52 : 0;
    }
    const fDrag=Math.pow(football.y>rFoot+.02?.82:.22,dt);
    football.vx *= fDrag; football.vz *= fDrag;
    const offX = football.x - pitch.x, offZ = football.z - pitch.z, line = PX - .69;
    if(football.cooldown <= 0 && Math.abs(offZ) < pitch.goal - .1 && football.y < 2.4 && Math.abs(offX) > line){
      const west = offX < 0;
      if(west) football.scoreW++; else football.scoreE++;
      resetFootball();
      onEvent({type:'toast', text:`VÀOOO!! Ghi bàn khung thành ${west ? 'Tây' : 'Đông'}! Bóng đá: ${football.scoreW} - ${football.scoreE}`});
    } else {
      if(Math.abs(offX) > line + .06){ const k = Math.sign(offX); football.x = pitch.x + k*(line + .06); football.vx = -k*Math.abs(football.vx)*.7; }
      if(Math.abs(offZ) > PZ - .5){ const k = Math.sign(offZ); football.z = pitch.z + k*(PZ - .5); football.vz = -k*Math.abs(football.vz)*.7; }
    }
    fbMesh.position.set(football.x, football.y, football.z);
    roll(fbMesh, football.vx, football.vz, dt, rFoot);

    // 4. BÓNG RỔ (DẪN BÓNG NẢY THEO TAY + NÉM RỔ PARABOL + VA CHẠM BẢNG/VÀNH + SWISH!)
    if(bsk.held && me){
      // Nếu chạy quá xa sân bóng rổ thì tự nhả bóng
      if(Math.abs(me.x - hoopX) > 10 || me.z < hoopZ - 2.55 || me.z > hoopZ + 18.4 || (me.y ?? 0) > 2.2){
        chargeStart=null; bsk.held = false; bsk.x = hoopX; bsk.y = rBasket; bsk.z = hoopZ + 7.45; bsk.vx = bsk.vy = bsk.vz = 0;
      } else {
        // Đang dẫn: bóng nảy bên tay phải. Đang lấy đà: hai tay ôm bóng trước ngực
        const ang = view.yaw ?? me.facing ?? 0, aiming = chargeStart !== null;
        const near = view.first ? .30 : 0, side = aiming ? 0 : -.31 - near * .2, ahead = .40 + near;
        const height = aiming ? 1.12 + getCharge() * .12 : rBasket + Math.abs(Math.sin(t * 8.6)) * (view.first ? .86 : .66);
        bsk.x = me.x + Math.cos(ang) * side + Math.sin(ang) * ahead;
        bsk.z = me.z - Math.sin(ang) * side + Math.cos(ang) * ahead;
        bsk.y = (me.y ?? 0) + height;
        bskMesh.position.set(bsk.x, bsk.y, bsk.z);
        if(!aiming) roll(bskMesh, Math.sin(ang), Math.cos(ang), dt, rBasket, .8);
      }
    } else {
      bsk.prevY=bsk.y;
      const prevX=bsk.x,prevZ=bsk.z;
      bsk.vy -= 14.5 * dt;
      bsk.x += bsk.vx * dt; bsk.y += bsk.vy * dt; bsk.z += bsk.vz * dt;
      // Nảy bảng kính, cách tâm vành 0,4 m
      if(bsk.z < hoopZ - .15 && Math.abs(bsk.x - hoopX) < 0.98 && bsk.y > 2.9 && bsk.y < 4.05 && bsk.vz < 0){
        bsk.z = hoopZ - .15; bsk.vz = -bsk.vz * 0.55; bsk.vx *= 0.8;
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
      if(bsk.y < rBasket){
        bsk.y = rBasket;
        if(bsk.shotPts){bsk.shotPts=0;bsk.streak=0;}
        bsk.vy = Math.abs(bsk.vy) > 0.9 ? -bsk.vy * 0.64 : 0;
        bsk.vx *= 0.88; bsk.vz *= 0.88;
      }
      // Giữ bóng trong phạm vi sân bóng rổ
      if(Math.abs(bsk.x - hoopX) > 7.3){ const k = Math.sign(bsk.x - hoopX); bsk.x = hoopX + k*7.3; bsk.vx = -k*Math.abs(bsk.vx)*0.65; }
      if(bsk.z < hoopZ - .85){ bsk.z = hoopZ - .85; bsk.vz =  Math.abs(bsk.vz) * 0.65; }
      if(bsk.z > hoopZ + 14.75){ bsk.z = hoopZ + 14.75; bsk.vz = -Math.abs(bsk.vz) * 0.65; }
      bskMesh.position.set(bsk.x, bsk.y, bsk.z);
      roll(bskMesh, bsk.vx, bsk.vz, dt, rBasket, bsk.shotPts ? -.55 : 1);
    }
    if(bsk.netSwish > 0){
      bsk.netSwish = Math.max(0, bsk.netSwish - dt * 3.5);
      netMesh.scale.set(1 + Math.sin(bsk.netSwish * Math.PI * 3) * 0.16, 1 - bsk.netSwish * 0.15, 1 + Math.sin(bsk.netSwish * Math.PI * 3) * 0.16);
    }
  }

  let view = {};
  const aim = new T.Vector3(), rest = new T.Quaternion().setFromUnitVectors(UP, axis.set(.93, .26, .26).normalize().clone());
  return {
    // look: {yaw, first, where(id)} hướng thân người chơi, góc nhìn thứ nhất, chỗ đứng của từng người
    update(me,dt,t,look={}){
      view = look;
      const steps=Math.max(1,Math.ceil(dt*90)),step=dt/steps;
      for(let i=0;i<steps;i++)simulate(me,step,t-(steps-i-1)*step);
      for(const [id,mesh] of [['badminton',shuttleGroup],['volleyball',volMesh]]){
        const court=sportCourts[id],state=sportState[id];
        const now=Date.now()+(state?.offset??0);
        const shot=state?.shot;
        const inFlight=shot&&now<shot.start+shot.duration;
        const feather=id==='badminton', server=!shot&&state?.winner==null&&state?.sides[0]&&state.sides[1]?view.where?.(state.sides[state.serve]):null;
        const ease=1-Math.exp(-dt*26);
        if(inFlight){
          const point=rallyPoint(shot,now),k=Math.max(0,(now-shot.start)/shot.duration);
          mesh.position.set(point.x,point.y,point.z);
          const vx=shot.toX-shot.x,vy=shot.toY-shot.y+shot.arc*4*(1-2*k),vz=shot.toZ-shot.z;
          // Quả cầu luôn bay đầu bần đi trước, vừa bị đánh thì lật lại; bóng chuyền xoáy theo hướng bay
          if(feather)mesh.quaternion.slerp(spin.setFromUnitVectors(UP,aim.set(-vx,-vy,-vz).normalize()),ease);
          else roll(mesh,vx,vz,dt/(shot.duration/1000),.55);
        }else if(server){
          // Chờ giao: cầm sẵn trên tay người giao
          const mine=view.first&&state.sides[state.serve]===me?.id,yaw=mine?view.yaw:server.yaw;
          const s=Math.sin(yaw),c=Math.cos(yaw),side=feather?(mine?.24:.16):0,ahead=mine?.72:.40;
          mesh.position.set(server.x+c*side+s*ahead,server.y+(feather?1.06:mine?1.10:.98),server.z-s*side+c*ahead);
          if(feather)mesh.quaternion.slerp(spin.setFromUnitVectors(UP,aim.set(s*.25,1,c*.25).normalize()),ease);
        }else{
          const at=courtWorld(court,(state?.serve===0?-1:1)*1.2,0);
          mesh.position.set(at.x,feather?.041:court.rest,at.z);
          if(feather)mesh.quaternion.slerp(rest,ease);
        }
      }
    },
    // Dáng người cho sport-pose.js: chỉ mình có bóng đá / bóng rổ, còn hai sân lưới thì ai cũng thấy
    poseOf(p,isMe){
      if(!p||p.seated||p.bike||p.vehicle||p.held==='ak47'||p.held==='lighter')return null;
      if(isMe){
        const toHoop=Math.atan2(hoop.x-p.x,hoop.z-p.z);
        if(simTime-kick.at<KICK_TIME&&simTime>=kick.at)return {kind:'kick',k:(simTime-kick.at)/KICK_TIME,yaw:kick.yaw,look:football};
        if(bsk.held)return chargeStart===null?{kind:'dribble',ball:bsk,r:rBasket,look:bsk}:{kind:'aim',power:getCharge(),ball:bsk,r:rBasket,yaw:toHoop,look:hoop};
        if(simTime-shot.at<THROW_TIME&&simTime>=shot.at)return {kind:'shoot',k:(simTime-shot.at)/THROW_TIME,yaw:toHoop,look:bsk};
      }
      for(const id of Object.keys(sportCourts)){
        const state=sportState[id],side=state?.sides?.indexOf(p.id)??-1;
        if(side<0||sportSide(sportCourts[id],p)<0)continue;
        const racket=id==='badminton',ball=(racket?shuttleGroup:volMesh).position,yaw=(side===0?0:Math.PI)+(sportCourts[id].axis==='x'?Math.PI/2:0),hit=hits[id];
        const since=simTime-hit.at,k=hit.who===p.id&&since>=0&&since<HIT_TIME?since/HIT_TIME:null;
        if(k===null&&!state.shot&&state.winner==null&&state.serve===side&&state.sides[1-side])return {kind:'hold',ball,r:rVolley,racket,yaw,look:{x:sportCourts[id].x,y:1.5,z:sportCourts[id].z}};
        return {kind:racket?'racket':'volley',k,high:hit.high,racket,yaw,look:ball};
      }
      return null;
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
    setMatch(id,state){
      if((sportState[id]?.serverTime??0)>state.serverTime)return;
      const before=sportState[id]?.shot;
      sportState[id]=state;
      if(state.shot&&state.shot.start!==before?.start&&hits[id])Object.assign(hits[id],{who:state.sides[state.shot.side],at:simTime,high:state.shot.y>1.2});
    },
  };
}
