import {huntRoomId,huntItems,sportCourts,sportSide} from '/campus-games.js';
import {
  FLOOR_H, stalls, mailSpot, tableSpot, classrooms, campusSpots, worldActions,
  zoneAt, floorOfY, findRoomAt, getGroundY, free, route, isGateClosed, setGateClosed, makeScene, campusLoader
} from '/scene.js';
import {fontsReady} from '/type.js';
import {canReachSeat,findReachableSeat,findSeatExit} from '/campus.js';
import {sweepMove,groundTraction,wheelieDuration,wheelieLift} from '/physics.js';
import {entrySpawn} from '/school.js';
import {setupStudent,normalizeAvatar} from '/student.js';
import {setupProfiles} from '/profiles.js';
import {setupAdmin} from '/social-tools.js';
import {setupCommandConsole, isChordActive} from '/command-console.js';
import {asset} from '/asset-url.js';
import {followKeyboard, phoneFullscreen} from '/phone-view.js';
import {createPilot, createTempo, recallTempo, rememberTempo} from '/auto-quality.js';
import {createHpSystem} from '/hp-system.js';

const get = id => document.getElementById(id);
{
  // Ảnh trường phía sau hộp thoại vào game và màn tải: khớp giờ thật nên vào game không chớp từ sáng sang tối
  const now=new Date(), hour=now.getHours()+now.getMinutes()/60;
  get('scene').dataset.sky=hour<5.4||hour>=18.3?'night':hour<6.6||hour>=16.8?'dusk':'day';
}
const keys = new Set();
let adminPanelReady=false;
let me = null, players = [], target = [], scene = null, area = 'chat', mailView = 'board';
let snapshot = {players:[], chat:[], board:[], inbox:[]}, lastSent = '', moveBusy = false, pollBusy = false;
const motionSamples=new Map(),emoteSamples=new Map(),courtTimes=new Map();
let motionCursor=0,motionActiveUntil=0,motionTimer,motionBusy=false,motionAvailable=true;
let liveMotion=null, liveReady=false;
let hunt=null, huntKey='', gameBusy=false, huntLobbyOpen=false;
let watchedCourt=null, courtEpoch=0, lastCourtRead=0, courtBusy=false;
const enrolledCourts=new Set();
let toastTimer, lastTime = performance.now(), lastMove = 0, shownHint = '', shownArea = '';
let first=false,seatReturn=null,ridingBike=false,wheelieUntil=0;
let activeVehicle=null,activeHeld=null,lamboColor='yellow';
let lighterLit=true,lamboHeadlights=null,isNitroActive=false,pointerLocked=false;
let akAmmo=30,akReloadUntil=0,akLastShotAt=0,akAutoFireHeld=false,akHoldEmptyPlayed=false;
let adsToggled=false,adsHeld=false,rmbDownAt=0,hitmarkerTimer=0,lastRemoteFxAt=0;
let tankFireCooldownUntil=0,lastNitroFxAt=0,lastNitroSoundAt=0,lastDriftFxAt=0,lastDriftSoundAt=0;
let steerSmoothed=0,shownItemHud='',shownTouchUse='';
let speedScale=1,flyMode=false;
let lastDraw=0,nextDraw=0,lastClock=0;
let sampleRate=0,lastHud=-Infinity;
const pilot=createPilot();
let lastWork=0,tempo=null;                             // chỉ điện thoại: số khung mỗi giây theo sức máy và tần số quét
let respawning=false,tossing=false,tossQueue=0,tossWarned=0,picking=false;

function syncTargetHp(res){
  if(!res || !res.id || !Number.isFinite(res.hp)) return;
  const targetPlayer = players.find(p => p.id === res.id);
  if(targetPlayer){
    targetPlayer.hp = res.hp;
    targetPlayer.maxHp = res.maxHp ?? targetPlayer.maxHp ?? 100;
  }
  if(me && res.id === me.id){
    me.hp = res.hp;
    me.maxHp = res.maxHp ?? me.maxHp ?? 100;
    hpSystem?.setHp(me.hp, me.maxHp);
  }
}

async function handleRespawn(){
  if(!me || respawning) return;
  respawning = true;
  try{
    stopEmote();
    if(seatReturn || me.seated){
      seatReturn = null;
      me.seated = 0;
      me.seatKind = null;
      get('sit').textContent = 'Ngồi ghế';
    }
    activeVehicle = null;
    activeHeld = null;
    syncEquippedOnMe();
    updateTray();
    target = [];
    Object.assign(me, entrySpawn, { vx: 0, vy: 0, vz: 0, speed: 0, turnRate: 0, accel: 0 });
    me.y = getGroundY(me.x, me.z, me.y);
    const res = await api('respawn', {});
    me.hp = res.hp;
    me.maxHp = res.maxHp;
    hpSystem?.setHp(res.hp, res.maxHp, { silent: true });
    toast('Đã hồi sinh tại cổng trường!');
  }catch(err){
    toast(err?.message || 'Hồi sinh thất bại.');
  }finally{
    respawning = false;
  }
}

const hpSystem = createHpSystem({
  stage: get('stage'),
  onRespawn: () => { void handleRespawn(); }
});

function toast(message){
  clearTimeout(toastTimer);
  get('toast').textContent = message;
  get('toast').hidden = false;
  toastTimer = setTimeout(()=>{ get('toast').hidden = true; }, 2800);
}

async function api(path, body, signal){
  const response = await fetch('/api/' + path, body === undefined ? {signal} : {
    signal, method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body)
  }).catch(error => {
    if(error.name === 'AbortError') throw error;
    throw new Error(navigator.onLine ? 'Chưa kết nối được máy chủ. Thử lại nhé.' : 'Mất mạng rồi. Kiểm tra kết nối nhé.');
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok || !result){
    const message=response.status===413?'Ảnh hoặc dữ liệu tải lên quá lớn.':
      response.status>=500?'Máy chủ chưa phản hồi. Thử lại sau một chút nhé.':'Kết nối bị gián đoạn. Thử lại nhé.';
    throw Object.assign(new Error(result?.error??message),{status:response.status,code:result?.code});
  }
  return result;
}

const chatDock=get('chat-dock'), chatToggle=get('chat-toggle'), chatContent=get('chat-content');
function setChatOpen(open){
  if(!open && chatContent.contains(document.activeElement))chatToggle.focus({preventScroll:true});
  chatContent.hidden=!open;
  chatToggle.setAttribute('aria-expanded',String(open));
  get('chat-chevron').textContent=open?'▾':'▴';
  if(open && area==='chat'){
    const messages=get('messages');
    messages.scrollTop=messages.scrollHeight;
  }
}
chatToggle.onclick=()=>setChatOpen(chatContent.hidden);
chatDock.addEventListener('keydown',event=>{
  if(event.key==='Escape' && !chatContent.hidden){event.preventDefault();event.stopPropagation();setChatOpen(false);chatToggle.focus();}
});
followKeyboard(chatDock);
const fullView=phoneFullscreen({toast:message=>toast(message)});

function selectArea(next){
  if(next==='mail' && me?.role!=='student')return;
  area = next;
  get('chat-title').textContent=area==='mail'?'Hộp thư':'Chat trường';
  for(const id of ['chat', 'mail']) get(id).hidden = id !== area;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === area)));
  setChatOpen(true);
}
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', ()=>selectArea(b.dataset.tab)));
document.querySelectorAll('[data-mail]').forEach(b => b.addEventListener('click', ()=>{
  mailView = b.dataset.mail;
  document.querySelectorAll('[data-mail]').forEach(item => item.setAttribute('aria-pressed', String(item === b)));
  drawFeed(get('letters'), snapshot[mailView], mailView==='board'?'Bảng confession vẫn còn trống.':'Chưa có thư riêng.', false, mailView);
}));

// Mỗi người một màu riêng, lần nào cũng ra đúng màu đó
const hueOf=id=>{let h=0;for(const c of String(id))h=(h*31+c.codePointAt(0))%360;return h;};
function drawFeed(list, items, emptyText, chat, view){
  const key = view + '|' + items.map(i=>i.id).join(',');
  if(list.dataset.key === key) return;
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 45;
  list.dataset.key = key;
  let previous=null;
  const nodes = items.map(item=>{
    const li = document.createElement('li'), author = document.createElement('strong'),
          time = document.createElement('time'), body = document.createElement('span');
    author.textContent = chat ? item.label : 'Ẩn danh';
    const date = new Date(item.created);
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleTimeString('vi-VN', {hour:'2-digit', minute:'2-digit'});
    body.textContent = item.body;
    li.dataset.initial=chat?Array.from(item.label.trim())[0]?.toLocaleUpperCase('vi')??'•':'?';
    li.style.setProperty('--hue',hueOf(chat?item.speaker??item.label:'thư'+item.id));
    if(chat&&item.speaker===me?.id)li.classList.add('is-me');
    if(chat&&previous&&previous.speaker===item.speaker&&item.created-previous.created<180000)li.classList.add('is-next');
    previous=item;
    li.append(author, time, body);
    return li;
  });
  if(!nodes.length){
    const empty = document.createElement('li');
    empty.className = 'empty'; empty.textContent = emptyText;
    nodes.push(empty);
  }
  list.replaceChildren(...nodes);
  if(chat && atBottom) list.scrollTop = list.scrollHeight;
}

function drawRoom(){
  const {chat, board, inbox} = snapshot;
  const notice=get('campus-notice');
  if(notice.textContent!==(snapshot.notice??''))notice.textContent=snapshot.notice??'';
  notice.hidden=!snapshot.notice;
  get('online').textContent = players.length + ' online';
  get('status').textContent = players.length + ' người trong trường';
  get('inbox-count').textContent = inbox.length ? inbox.length + ' thư riêng' : '';
  drawFeed(get('messages'), chat, 'Chào một câu để mở chuyện.', true, 'chat');
  if(me.role==='guest')return;
  drawFeed(get('letters'), mailView==='board'?board:inbox, mailView==='board'?'Bảng confession vẫn còn trống.':'Chưa có thư riêng.', false, mailView);
  const select = get('recipient'), wanted = select.value;
  const options = players.filter(p => p.id !== me.id && p.role==='student')
    .sort((a,b) => a.name.localeCompare(b.name,'vi') || a.id.localeCompare(b.id));
  const key = JSON.stringify(options.map(p=>[p.id, p.name]));
  if(select.dataset.key !== key){
    select.dataset.key = key;
    select.replaceChildren(new Option('Bảng confession công khai',''), ...options.map(p=>new Option(p.name+' · '+p.id.slice(0,4), p.id)));
    if(options.some(p=>p.id === wanted)) select.value = wanted;
  }
}

function endSessionOnError(error){
  if(error.code==='KICKED'){me=null;location.replace('/?kicked=1');}
  else if(error.status===401||error.status===409){me=null;location.replace('/');}
}

function applyMotion(positions,serverTime){
  const now=performance.now(),byId=new Map(players.map(player=>[player.id,player]));
  for(const {id,y,bike,serverTime:sampleTime=serverTime,...point} of positions){
    if(id===me?.id||!Number.isFinite(sampleTime))continue;
    const player=byId.get(id);
    if(sampleTime<(player?.positionTime??0)||sampleTime<(motionSamples.get(id)?.positionTime??0))continue;
    const vehicle = point.vehicle ?? (bike ? 'bike' : null);
    Object.assign(point,{y:y??undefined,bike:vehicle==='bike',vehicle,positionTime:sampleTime});
    motionSamples.set(id,{point,positionTime:sampleTime,receivedAt:now});
    if(player)Object.assign(player,point);
    motionActiveUntil=now+1250;
  }
}
function applyLiveEmote({id,name,duration,serverTime}){
  const player=players.find(p=>p.id===id);
  if(!player||id===me?.id||serverTime<(emoteSamples.get(id)?.serverTime??0))return;
  const point={emote:name,emoteEnd:performance.now()+duration};
  emoteSamples.set(id,{point,serverTime});
  Object.assign(player,point);
}
function openLiveMotion(){
  if(!me||document.hidden||liveMotion||!snapshot.livePositions||!window.EventSource)return;
  liveMotion=new EventSource('/api/live-positions');
  liveMotion.addEventListener('ready',()=>{
    if(!liveReady)void poll();
    liveReady=true;
    clearTimeout(motionTimer);
  });
  liveMotion.addEventListener('positions',event=>applyMotion(JSON.parse(event.data)));
  liveMotion.addEventListener('emote',event=>applyLiveEmote(JSON.parse(event.data)));
  liveMotion.addEventListener('court',event=>{
    const {game,state}=JSON.parse(event.data);
    if(game===watchedCourt)receiveMatch(game,state,null);
  });
  liveMotion.addEventListener('fx',event=>{
    const fx=JSON.parse(event.data);
    if(fx && fx.id!==me?.id)scene?.playRemoteFx(fx);
  });
  liveMotion.addEventListener('drop',event=>{
    const drop=JSON.parse(event.data);
    if(drop?.id)scene?.showDrop(drop,drop.by===me?.id);
  });
  liveMotion.addEventListener('drop-gone',event=>{
    const {id,by}=JSON.parse(event.data);
    scene?.hideDrop(id,by);
  });
  liveMotion.addEventListener('hp',event=>{
    const data=JSON.parse(event.data);
    if(!data || !data.id)return;
    const targetPlayer=players.find(p=>p.id===data.id);
    if(targetPlayer){
      targetPlayer.hp=data.hp;
      targetPlayer.maxHp=data.maxHp;
    }
    if(me && data.id===me.id){
      me.hp=data.hp;
      me.maxHp=data.maxHp;
      hpSystem?.setHp(data.hp,data.maxHp,{delta:data.delta,source:data.source});
    }
  });
  liveMotion.addEventListener('avatar',event=>{
    const data=JSON.parse(event.data);
    if(!data || !data.id || !data.avatar)return;
    const targetPlayer=players.find(p=>p.id===data.id);
    if(targetPlayer)targetPlayer.avatar=data.avatar;
    if(me && data.id===me.id)me.avatar=data.avatar;
  });
  liveMotion.onerror=()=>{
    liveReady=false;
    void pollMotion();
  };
}
function closeLiveMotion(){
  liveMotion?.close();
  liveMotion=null;liveReady=false;
}
async function pollMotion(){
  clearTimeout(motionTimer);
  if(!me || document.hidden || motionBusy || !motionAvailable || liveReady)return;
  motionBusy=true;
  const started=performance.now();
  let retry=false;
  try{
    const {serverTime,positions}=await api('positions?since='+motionCursor,undefined,AbortSignal.timeout?.(4500));
    motionCursor=Math.max(motionCursor,serverTime);
    applyMotion(positions,serverTime);
  }catch(error){
    retry=true;
    if(error.status===404)motionAvailable=false;
    endSessionOnError(error);
  }finally{
    motionBusy=false;
    if(me && motionAvailable && !document.hidden && !liveReady){
      const now=performance.now();
      const interval=retry?1000:now<motionActiveUntil?145:300;
      motionTimer=setTimeout(pollMotion,Math.max(30,interval-(now-started)));
    }
  }
}

async function poll(){
  if(!me || pollBusy || document.hidden) return;
  pollBusy = true;
  const asked = performance.now();
  try{
    snapshot = await api('room');
    scene?.syncDrops(snapshot.drops ?? [], asked);
    const recent = new Map();
    for(const msg of snapshot.chat) if(msg.speaker && Date.now() - msg.created < 6500) recent.set(msg.speaker, msg.body);
    const now=performance.now();
    const serverPlayers=new Map(snapshot.players.map(p=>[p.id,p]));
    for(const [id,sample] of motionSamples){
      const player=serverPlayers.get(id);
      if(player?sample.positionTime<=(player.positionTime??snapshot.serverTime):now-sample.receivedAt>2500)motionSamples.delete(id);
    }
    for(const [id,sample] of emoteSamples)if(sample.serverTime<=snapshot.serverTime)emoteSamples.delete(id);
    players=snapshot.players.map(p=>({...p,...motionSamples.get(p.id)?.point,speech:recent.get(p.id),
      emoteEnd:now+Math.max(0,(p.emoteUntil??0)-snapshot.serverTime),...emoteSamples.get(p.id)?.point
    }));
    const own=players.find(player=>player.id===me.id);
    if(own){
      me.admin=own.admin;
      showAdmin(me.admin===true);
      if(Number.isFinite(own.hp) && own.hp!==me.hp){
        me.hp=own.hp;
        me.maxHp=own.maxHp??me.maxHp??100;
        hpSystem?.setHp(me.hp,me.maxHp);
      }
    }
    me.speech = recent.get(me.id);
    applyHunt(snapshot.hunt,snapshot.serverTime);
    drawRoom(); drawTalk();openLiveMotion();
  }catch(error){
    get('status').textContent = 'Đang kết nối lại…';
    endSessionOnError(error);
  }finally{ pollBusy = false; }
}
setInterval(poll, 1250);

const profiles=setupProfiles({get,api,onNameChanged(name){
  if(me)me.name=name;
  void studentSetup.then(updateName=>updateName?.(name));
}});
function showAdmin(allowed){
  const button=get('open-admin');button.hidden=!allowed;
  if(allowed&&!adminPanelReady){setupAdmin({get,api});adminPanelReady=true;}
  if(!allowed&&get('admin-panel')?.open)get('admin-panel').close();
}
const studentSetup=setupStudent({get, api, onSession(session){
  const student=session.role==='student';
  get('go-mail').hidden=!student;
  document.querySelector('[data-tab=mail]').hidden=!student;
  get('chat-tabs').hidden=!student;
}, onPreview(avatar){
  if(me && avatar){
    me.avatar=avatar;
    scene?.setLocalPreviewAvatar?.(avatar);
  }
}, onReady(avatar){
  // Đã đăng nhập, đang xem thẻ hoặc chọn nhân vật: dựng trường dần ở phía sau
  standIn.avatar=avatar;
  if(!navigator.connection?.saveData)void openScene();
}, onEnter(player, avatar){
  if(!player){
    if(me){
      me.avatar=avatar;
      scene?.setLocalPreviewAvatar?.(null);
    }
    return;
  }
  const floor=Number(/^f([0-3])_/.exec(player.map??'')?.[1]??0);
  activeVehicle=null;activeHeld=null;lamboColor=player.lamboColor||'yellow';ridingBike=false;
  lighterLit=true;lamboHeadlights=null;isNitroActive=false;akAmmo=30;akReloadUntil=0;akAutoFireHeld=false;adsToggled=adsHeld=false;
  me=Object.assign(player,{
    y:player.y??floor*FLOOR_H,vx:0,vy:0,vz:0,speed:0,facing:0,turnRate:0,accel:0,
    hp:Number.isFinite(player.hp)?player.hp:100,
    maxHp:Number.isFinite(player.maxHp)?player.maxHp:100,
    bike:false,vehicle:null,held:null,lamboColor,turretYaw:0,
    lighterLit:true,nitro:false,headlights:null,steerInput:0,selectedFood:null
  });
  hpSystem?.setHp(me.hp,me.maxHp,{silent:true});
  const wardrobeBtn=get('open-wardrobe');
  if(wardrobeBtn)wardrobeBtn.hidden=false;
  syncEquippedOnMe();
  lastSent='';
  chatDock.hidden=false;
  profiles.enable();
  showAdmin(player.admin===true);
  fullView.arrive();
  void openScene();
  updateTray();
  me.y=getGroundY(me.x,me.z,me.y);
  if(!free(me.x,me.z,me.y))Object.assign(me,entrySpawn);
  get('status').textContent = 'Đã vào THPT Nguyễn Trãi';
  if(matchMedia('(pointer:coarse)').matches)toast('Kéo để xoay · Chụm hai ngón để zoom');
  snapshot.livePositions=Boolean(player.livePositions);
  openLiveMotion();
  void poll();
  void pollMotion();
}});

// Nút đổi chất lượng đồ họa (Cao / Vừa / Nhẹ cho điện thoại)
const qualityLabels={ultra:'Đồ họa: Ultra (AAA)',high:'Đồ họa: Cao',medium:'Đồ họa: Vừa',low:'Đồ họa: Nhẹ'};
const qualityOrder = ['auto', 'ultra', 'high', 'medium', 'low'];
const qualityName = () => {
  const label = qualityLabels[scene?.getQuality() ?? 'high'];
  return scene?.isAutoQuality() ? label.replace(': ', ': Tự động (').replace(' (AAA)', '') + ')' : label;
};
function chooseQuality(q){
  scene.setQuality(q);
  pilot.restart();tempo?.pause(2500);
  syncQualityBtn();
}
const splatLabels={hybrid:'3DGS: Kết hợp',splat:'3DGS: Chỉ 3DGS',off:'3DGS: Tắt'};
const splatOrder=['hybrid','splat','off'];
function syncAudioBtn(){
  const btn=get('audio-toggle');
  if(!btn)return;
  const muted=scene?.isMuted()??false;
  btn.setAttribute('aria-pressed',String(!muted));
  btn.textContent=muted?'Âm thanh: Tắt':'Âm thanh: Bật';
}
get('audio-toggle')?.addEventListener('click',()=>{
  if(!scene)return;
  const next=!scene.isMuted();
  scene.setMuted(next);
  syncAudioBtn();
  if(!next)scene.triggerAudio('ui');
  toast(next?'Đã tắt âm thanh 3D.':'Đã bật âm thanh 3D khuôn viên.');
});
function syncSplatBtn(){
  const btn=get('splat-mode');
  if(!btn)return;
  const low=scene?.getQuality()==='low';
  const mode=scene?.getSplatMode()??'off';
  btn.disabled=!!low;
  btn.textContent=low?'3DGS: Tạm tắt':splatLabels[mode]??'3DGS: Tắt';
}
get('splat-mode')?.addEventListener('click',()=>{
  if(!scene)return;
  const cur=scene.getSplatMode();
  const next=splatOrder[(splatOrder.indexOf(cur)+1)%splatOrder.length];
  scene.setSplatMode(next);
  syncSplatBtn();
  const st=scene.getSplatStatus();
  toast(next==='off'?'Đã tắt lớp ảnh 3DGS.':st?.loaded?`Chế độ ${splatLabels[next]} (${st.count.toLocaleString('vi-VN')} splats).`:`Đang tải dữ liệu 3DGS (${splatLabels[next]})…`);
});
function syncShaderBtn(){
  const enabled=scene?.getShader()??false, low=scene?.getQuality()==='low';
  const button=get('shader');
  button.setAttribute('aria-pressed',String(enabled&&!low));
  button.textContent=low?'Shader: Tạm tắt':enabled?'Shader: Bật':'Shader: Tắt';
  button.disabled=!!low;
}
get('shader').onclick=()=>{if(scene){scene.setShader(!scene.getShader());syncShaderBtn();}};
function syncQualityBtn(){
  syncShaderBtn();
  syncAudioBtn();
  syncSplatBtn();
  get('quality').textContent = qualityName();
}
get('quality').addEventListener('click', ()=>{
  if(!scene) return;
  const now = scene.isAutoQuality() ? 'auto' : scene.getQuality();
  const next = qualityOrder[(qualityOrder.indexOf(now) + 1) % qualityOrder.length];
  chooseQuality(next);
  toast('Đã chuyển ' + qualityName() + (next==='low' ? ' (tối ưu tối đa cho máy yếu)' : ''));
});

// Chế độ thời gian (mặc định 100% theo giờ thực ngoài đời, có nút xem thử Sáng / Hoàng hôn / Đêm)
const timeOrder = ['realtime', 'morning', 'sunset', 'night'];
const timeLabels = {realtime:'Giờ thực', morning:'Thử: Sáng', sunset:'Thử: Chiều', night:'Thử: Đêm'};
get('time-mode').addEventListener('click', ()=>{
  if(!scene) return;
  const next = timeOrder[(timeOrder.indexOf(scene.getTimeMode()) + 1) % timeOrder.length];
  scene.setTimeMode(next);
  get('time-mode').textContent = timeLabels[next];
  toast(next === 'realtime' ? 'Đã đồng bộ lại theo thời gian thực ngoài đời!' : 'Đang xem thử ánh sáng: ' + timeLabels[next]);
});

// Chế độ thời tiết (Quang đãng / Nhiều mây / Mưa rào 3D)
const weatherOrder = ['clear', 'cloudy', 'rain'];
const weatherLabels = {clear:'Thời tiết: Quang', cloudy:'Thời tiết: Mây', rain:'Thời tiết: Mưa'};
get('weather-mode').addEventListener('click', ()=>{
  if(!scene) return;
  const next = weatherOrder[(weatherOrder.indexOf(scene.getWeather()) + 1) % weatherOrder.length];
  scene.setWeather(next);
  get('weather-mode').textContent = weatherLabels[next];
  toast('Đã đổi sang ' + weatherLabels[next]);
});

// Gửi là xoá ô chữ ngay: câu đang gõ tiếp trong lúc chờ mạng không bị xoá theo, không lẫn với câu vừa gửi.
function sendFrom(form, input, button, send){
  let composing = false;
  input.addEventListener('compositionstart', ()=>{ composing = true; });
  input.addEventListener('compositionend', ()=>{ composing = false; });
  button.addEventListener('mousedown', e=>e.preventDefault());      // chạm Gửi thì bàn phím vẫn mở
  form.addEventListener('submit', async e=>{
    e.preventDefault();
    const words = input.value.trim();
    if(!words || button.disabled) return;
    button.disabled = true;
    // Bộ gõ tiếng Việt còn giữ chữ đang ghép: chốt chữ rồi mới xoá, nếu không nó chép chữ cũ sang câu sau
    if(composing){ input.blur(); input.focus({preventScroll:true}); }
    input.value = '';
    try{ await send(words); }
    catch(error){
      const back = ()=>{ input.value = input.value.trim() ? words+' '+input.value : words; };
      if(composing) input.addEventListener('compositionend', back, {once:true}); else back();
      toast(error.message);
    }finally{ button.disabled = false; }
  });
}
for(const id of ['chat-form', 'letter-form']){
  const form = get(id);
  sendFrom(form, form.elements.text, form.querySelector('button'), async words=>{
    const recipient = id==='letter-form' ? get('recipient').value : '';
    const kind = id==='chat-form' ? 'chat' : recipient ? 'letter' : 'board';
    await api('post', {kind, recipient, text:words});
    if(kind !== 'chat') toast(kind==='letter' ? 'Đã gửi thư riêng.' : 'Confession đã gửi và đang chờ duyệt.');
    void poll();
  });
}

get('share').addEventListener('click', async()=>{
  if(['127.0.0.1','localhost'].includes(location.hostname)){ toast('Nút mời cần địa chỉ của bản online.'); return; }
  try{ await navigator.clipboard.writeText(location.origin + '/'); toast('Đã chép link mời.'); }
  catch{ window.prompt('Link mời vào THPT Nguyễn Trãi 3D', location.origin + '/'); }
});

function standUpIfSeated(){
  if(seatReturn && me){
    const exit=findSeatExit(me,seatReturn);
    if(!exit){toast('Chỗ đứng đang bị chắn.');return;}
    me.x=exit.x;me.z=exit.z;me.y=exit.y;
    seatReturn = null; me.seated = 0; me.seatKind = null;
    get('sit').textContent = 'Ngồi ghế';
  }
}

const SPECIAL_SLOTS = {5:'ak47', 6:'lighter', 7:'lambo', 8:'tank'};
const SPECIAL_META = {
  ak47:    {name:'AK-47 3D',       kind:'held'},
  lighter: {name:'Bật lửa Zippo',  kind:'held'},
  lambo:   {name:'Lamborghini',    kind:'vehicle'},
  tank:    {name:'Xe tăng 3D',     kind:'vehicle'}
};
// Biểu tượng vật phẩm: ảnh chụp từ chính mô hình 3D trong trò chơi
function itemImage(src){
  const img = document.createElement('img');
  img.src = asset(src.startsWith('/') ? src : `/assets/icons/${src}.webp`);
  img.alt = ''; img.decoding = 'sync'; img.draggable = false;
  return img;
}
const LAMBO_COLOR_NAMES = {yellow:'Vàng', red:'Đỏ', green:'Xanh lá', black:'Đen', white:'Trắng'};

function sendActionFx(kind, payload = {}, force = false){
  if(!me) return;
  const now = performance.now();
  if(!force && now - lastRemoteFxAt < 80) return;
  lastRemoteFxAt = now;
  api('action-fx', { kind, ...payload }).catch(()=>{});
}

function getSelectedFoodKind(){
  if(!me?.wallet || activeHeld || activeVehicle || selected > 2) return null;
  return (me.wallet[items[selected]] ?? 0) > 0 ? items[selected] : null;
}

// Món sẽ bay ra khi bấm Q: ô đang chọn, ô trống thì món đang cầm hoặc xe đang lái
function throwable(){
  if(!me?.wallet) return null;
  const carried = hunt?.phase === 'search' && hunt.items[selected - 3]?.mine, special = SPECIAL_SLOTS[selected];
  if(selected <= 2 && me.wallet[items[selected]] > 0) return items[selected];
  if(!carried && special && me.wallet.gear?.[special]) return special;
  return activeHeld ?? (activeVehicle === 'bike' ? null : activeVehicle);
}
const itemName = item => SPECIAL_META[item]?.name.replace(' 3D', '') ?? stalls[items.indexOf(item)]?.name ?? item;

// Phím Q và nút Ném. Bấm dồn thì cú sau nối tiếp cú trước; đang lái mà lỡ chạm thì phải bấm thêm lần nữa mới ném cả xe
function pressThrow(){
  if(tossing){ tossQueue = Math.min(3, tossQueue + 1); return; }
  const item = throwable(), now = performance.now();
  if(item && item === activeVehicle && now - tossWarned > 2600){
    tossWarned = now;
    toast(`${COARSE.matches ? 'Chạm Ném' : 'Bấm Q'} lần nữa để ném cả ${itemName(item)}.`);
    return;
  }
  tossWarned = 0;
  void throwItem();
}

// Ném ra ngoài: món rời túi ngay, nằm dưới đất 10 giây, không ai nhặt thì máy chủ xóa hẳn
async function throwItem(want){
  if(!me || !scene) return {ok:false, message:'Nhân vật chưa sẵn sàng.'};
  if(tossing || (me.hp ?? 100) <= 0) return {ok:false, message:'Chưa ném được ngay lúc này.'};
  const item = want ?? throwable(), deny = message => { toast(message); return {ok:false, message}; };
  if(!item) return deny('Ô này trống, chọn món muốn ném đã.');
  if(!(SPECIAL_META[item] ? me.wallet.gear?.[item] : me.wallet[item] > 0)) return deny('Bạn không có ' + itemName(item) + ' để ném.');
  tossing = true;
  const started = performance.now();
  stopEmote();
  if(activeVehicle === item){ activeVehicle = null; syncEquippedOnMe(); }
  const key = Math.random().toString(36).slice(2, 12), legs = scene.tossItem(item, {key, color:lamboColor});
  // Tay buông món đồ sau 0,2 giây thì túi mới vơi đi
  const release = new Promise(done => setTimeout(done, 200));
  try{
    const res = await api('drop', {item, key, legs, color:lamboColor});
    await release;
    scene.showDrop(res.drop, true);
    if(activeHeld === item) activeHeld = null;
    me.wallet = res.wallet;
    syncEquippedOnMe(); updateTray();
    const message = 'Đã ném ' + itemName(item) + '. Sau 10 giây sẽ biến mất.';
    toast(message);
    return {ok:true, message};
  }catch(error){
    scene.cancelToss(key); updateTray();
    return deny(error.message);
  }finally{
    // Máy chủ nhận mỗi cú cách nhau 0,3 giây
    setTimeout(() => { tossing = false; if(tossQueue && throwable()){ tossQueue--; pressThrow(); } else tossQueue = 0; }, Math.max(0, 340 - (performance.now() - started)));
  }
}
async function pickUp(drop){
  if(picking) return;
  picking = true;
  try{
    const res = await api('pickup', {id:drop.id});
    scene?.hideDrop(drop.id, me.id);
    me.wallet = res.wallet;
    scene?.triggerAudio('pickup');
    updateTray();
    toast('Đã nhặt ' + itemName(res.item) + '.');
  }catch(error){ toast(error.message); }
  finally{ picking = false; }
}

const COARSE = matchMedia('(pointer:coarse)');
function updateItemHud(){
  const xhair = get('fpv-crosshair');
  const lockBtn = get('fpv-lock-btn');
  const itemHud = get('item-hud');
  const touchUse = get('touch-use');
  const modal = Boolean(document.querySelector('dialog[open]'));
  const now = performance.now();
  const foodKind = getSelectedFoodKind();
  if(me) me.selectedFood = foodKind;

  if(xhair){
    const showXhair = Boolean(first && me && !modal);
    xhair.hidden = !showXhair;
    xhair.classList.toggle('ads', Boolean(showXhair && activeHeld === 'ak47' && (adsToggled || adsHeld)));
  }
  if(lockBtn){
    lockBtn.hidden = !(first && me && !modal && !COARSE.matches);
    lockBtn.setAttribute('aria-pressed', String(pointerLocked));
    lockBtn.textContent = pointerLocked ? 'Đang khóa chuột [P / ESC]' : 'Khóa chuột [P]';
  }

  let hudText = '';
  let useLabel = '';
  const byTouch = COARSE.matches;            // điện thoại đã có nút bấm riêng, chỉ cần báo trạng thái
  if(me && !modal){
    if(activeVehicle === 'lambo'){
      hudText = byTouch ? '' : 'Lamborghini · Shift Nitro · Space Drift · Click/H Còi · F Đèn · Q Ném';
      useLabel = 'Còi xe';
    } else if(activeVehicle === 'tank'){
      hudText = byTouch ? '' : 'Xe tăng · Click/Space Khai hỏa · Rê chuột xoay tháp pháo · Q Ném';
      useLabel = 'Khai hỏa';
    } else if(activeHeld === 'ak47'){
      hudText = akReloadUntil > now
        ? 'AK-47 · Đang nạp đạn…'
        : `AK-47 · ${akAmmo}/∞${byTouch ? '' : ' · Chuột trái bắn · Chuột phải ngắm · R nạp đạn · Q ném'}`;
      useLabel = 'Bắn';
    } else if(activeHeld === 'lighter'){
      hudText = `Bật lửa Zippo · ${lighterLit ? 'BẬT' : 'TẮT'}${byTouch ? '' : ' · Click bật/tắt · F tóe lửa · Q ném'}`;
      useLabel = lighterLit ? 'Tắt lửa' : 'Bật lửa';
    } else if(foodKind){
      hudText = `${stalls[selected].name} ×${me.wallet[foodKind]}${byTouch ? '' : ' · Click hoặc nút Ăn để dùng · Q ném'}`;
      useLabel = 'Ăn';
    } else if(first){
      hudText = byTouch ? '' : 'Tay không · Click vung tay · Cuộn ra thoát góc nhìn thứ nhất';
      useLabel = 'Đấm';
    }
  }

  if(itemHud && hudText !== shownItemHud){
    shownItemHud = hudText;
    itemHud.hidden = !hudText;
    if(hudText) itemHud.textContent = hudText;
  }
  if(touchUse && useLabel !== shownTouchUse){
    shownTouchUse = useLabel;
    touchUse.hidden = !useLabel;
    if(useLabel) touchUse.textContent = useLabel;
  }
}

function applyCameraModeUI(isFirst){
  first = Boolean(isFirst);
  get('eye').textContent = first ? 'Nhìn từ trên' : 'Góc nhìn thứ nhất';
  if(!first){
    adsToggled = false;
    adsHeld = false;
    pointerLocked = false;
    scene?.setAds(false);
    scene?.setPointerLock(false);
  }
  updateItemHud();
}

function syncEquippedOnMe(){
  ridingBike = activeVehicle === 'bike';
  if(activeHeld !== 'ak47'){
    adsToggled = false;
    adsHeld = false;
    akAutoFireHeld = false;
    scene?.setAds(false);
  }
  if(me){
    me.vehicle = activeVehicle;
    me.bike = ridingBike;
    me.held = activeHeld;
    me.lamboColor = lamboColor;
    me.lighterLit = lighterLit;
    me.headlights = lamboHeadlights;
    me.nitro = isNitroActive;
    me.selectedFood = getSelectedFoodKind();
    if(activeVehicle !== 'tank') me.turretYaw = 0;
    if(!ridingBike){ me.wheelie = 0; wheelieUntil = 0; }
  }
  const jumpBtn = get('touch-jump'), runBtn = document.querySelector('.touch-actions [data-key=ShiftLeft]');
  if(runBtn) runBtn.textContent = activeVehicle === 'lambo' ? 'Nitro' : 'Chạy';
  if(jumpBtn){
    jumpBtn.textContent = ridingBike ? 'Bốc đầu' : activeVehicle === 'tank' ? 'Pháo hoa' : activeVehicle === 'lambo' ? 'Drift' : 'Nhảy';
  }
  updateItemHud();
}

function setBike(enabled){
  activeVehicle = enabled ? 'bike' : (activeVehicle === 'bike' ? null : activeVehicle);
  syncEquippedOnMe();
  updateTray();
}

function selectSpecialSlot(key){
  const entry = Object.entries(SPECIAL_SLOTS).find(([, v]) => v === key);
  if(!entry) return;
  const idx = Number(entry[0]);
  const huntBlocking = idx === 5 && hunt?.phase === 'search' && hunt.items[2]?.mine;
  if(!huntBlocking) selected = idx;
}

function equipItem(item){
  if(!me || !scene) return {ok:false, message:'Nhân vật chưa sẵn sàng.'};
  const key = String(item || '').toLowerCase();
  const meta = SPECIAL_META[key];
  if(!meta) return {ok:false, message:`Vật phẩm không hợp lệ: ${item}`};
  if(!me.wallet?.gear?.[key]){
    return {ok:false, message:`Bạn chưa sở hữu ${meta.name} (dùng /give ${key} hoặc /give all).`};
  }
  if(meta.kind === 'held'){
    if(activeVehicle === 'lambo' || activeVehicle === 'tank') activeVehicle = null;
    activeHeld = key;
    if(key === 'lighter') lighterLit = true;
    syncEquippedOnMe();
    selectSpecialSlot(key);
    scene.triggerAudio(key === 'lighter' ? 'lighter_flick' : 'equip');
    updateTray();
    const msg = key === 'lighter' ? 'Đã bật lửa Zippo phát sáng.' : 'Đã trang bị AK-47 3D.';
    toast(msg);
    return {ok:true, message:msg};
  }
  if(!flyMode && (me.y > 0.6 || findRoomAt(me.x, me.z, me.y))){
    const msg = 'Hãy ra ngoài sân trường (tầng 1) để lái xe!';
    toast(msg);
    return {ok:false, message:msg};
  }
  stopEmote();
  standUpIfSeated();
  activeHeld = null;
  activeVehicle = key;
  syncEquippedOnMe();
  selectSpecialSlot(key);
  scene.triggerAudio(key);
  updateTray();
  const msg = key === 'lambo'
    ? `Đã triệu hồi Lamborghini (${LAMBO_COLOR_NAMES[lamboColor] || lamboColor}).`
    : 'Đã triệu hồi Xe tăng 3D (bấm Space để bắn pháo hoa mừng).';
  toast(msg);
  return {ok:true, message:msg};
}

function unequipHeld(){
  if(!activeHeld) return {ok:true, message:'Không có vật phẩm cầm tay nào đang trang bị.'};
  const prev = SPECIAL_META[activeHeld]?.name || activeHeld;
  activeHeld = null;
  syncEquippedOnMe();
  scene?.triggerAudio('equip');
  updateTray();
  const msg = `Đã cất ${prev}.`;
  toast(msg);
  return {ok:true, message:msg};
}

function unequipVehicle(){
  if(!activeVehicle) return {ok:true, message:'Không có xe nào đang lái.'};
  const prev = activeVehicle === 'bike' ? 'xe đạp' : (SPECIAL_META[activeVehicle]?.name || activeVehicle);
  activeVehicle = null;
  syncEquippedOnMe();
  scene?.triggerAudio('equip');
  updateTray();
  const msg = `Đã cất ${prev}.`;
  toast(msg);
  return {ok:true, message:msg};
}

function unequipAll(){
  const hadAny = Boolean(activeHeld || activeVehicle);
  activeHeld = null;
  activeVehicle = null;
  syncEquippedOnMe();
  if(hadAny) scene?.triggerAudio('equip');
  updateTray();
  const msg = hadAny ? 'Đã cất toàn bộ vật phẩm cầm tay và xe.' : 'Không có trang bị nào đang bật.';
  if(hadAny) toast(msg);
  return {ok:true, message:msg};
}

function setLamboColor(color){
  const c = String(color || '').toLowerCase();
  if(LAMBO_COLOR_NAMES[c]){
    lamboColor = c;
    if(me) me.lamboColor = lamboColor;
    updateTray();
  }
}

function tryFireAK47(){
  if(!me || !scene || activeHeld !== 'ak47') return;
  const now = performance.now();
  if(akReloadUntil > now) return;
  if(akAmmo <= 0){
    if(!akHoldEmptyPlayed){
      akHoldEmptyPlayed = true;
      scene.triggerAudio('ak_empty');
      toast('Hết đạn! Bấm R để nạp đạn.');
    }
    return;
  }
  if(now - akLastShotAt < 105) return;
  akLastShotAt = now;
  akAmmo--;
  const fx = scene.fireAK47({ shooterId: me.id });
  if(fx) sendActionFx('ak_shot', { origin: fx.origin, dir: fx.dir, pos: fx.pos }, true);
  updateItemHud();
}

function startAK47Reload(){
  if(!me || !scene || activeHeld !== 'ak47') return;
  const now = performance.now();
  if(akReloadUntil > now || akAmmo >= 30) return;
  akReloadUntil = now + 1400;
  scene.reloadAK47(1.4);
  updateItemHud();
  setTimeout(()=>{
    akAmmo = 30;
    akReloadUntil = 0;
    akHoldEmptyPlayed = false;
    updateItemHud();
  }, 1400);
}

function fireTankCannon(){
  if(!me || !scene || activeVehicle !== 'tank') return;
  const now = performance.now();
  if(now < tankFireCooldownUntil){
    toast('Đang nạp đạn pháo xe tăng…');
    return;
  }
  tankFireCooldownUntil = now + 1600;
  const fx = scene.fireTank({ shooterId: me.id });
  if(fx) sendActionFx('tank_fire', { origin: fx.origin, dir: fx.dir, pos: fx.pos }, true);
}

function toggleLighter(){
  if(!me || !scene || activeHeld !== 'lighter') return;
  lighterLit = !lighterLit;
  me.lighterLit = lighterLit;
  scene.triggerAudio('lighter_flick');
  updateItemHud();
}

function flareLighter(){
  if(!me || !scene || activeHeld !== 'lighter') return;
  const pos = scene.triggerLighterFlare(me.id);
  if(pos) sendActionFx('lighter_flick', { pos });
  const incenseAct = worldActions.find(a => a.id === 'incense');
  if(incenseAct && dist3(incenseAct, me) < incenseAct.r + 1.2){
    scene.lightIncense();
    toast('Đã dùng bật lửa Zippo thắp hương tưởng niệm Nguyễn Trãi!');
  }
}

function honkLambo(){
  if(!me || !scene || activeVehicle !== 'lambo') return;
  scene.triggerAudio('lambo_horn');
  sendActionFx('lambo_horn', { pos: [me.x, me.y ?? 0, me.z] });
}

function toggleLamboHeadlights(){
  if(!me || !scene || activeVehicle !== 'lambo') return;
  lamboHeadlights = lamboHeadlights === null ? true : !lamboHeadlights;
  me.headlights = lamboHeadlights;
  scene.triggerAudio('ui');
  toast(lamboHeadlights ? 'Đã BẬT đèn pha & neon Lamborghini.' : 'Đã TẮT đèn pha & neon Lamborghini.');
}

function useSelectedFood(){
  if(!me || !scene || selected > 2 || !me.wallet?.[items[selected]] || shopping) return;
  scene.triggerEatFx(items[selected]);
  void trade('eat', selected);
}

function handlePrimaryUse({ phase }){
  if(!me || !scene || document.querySelector('dialog[open]')) return;
  if(activeVehicle === 'tank'){
    if(phase !== 'hold' && phase !== 'up') fireTankCannon();
    return;
  }
  if(activeVehicle === 'lambo'){
    if(phase !== 'hold' && phase !== 'up') honkLambo();
    return;
  }
  if(activeHeld === 'ak47'){
    if(phase === 'click' || phase === 'down' || phase === 'hold'){
      akAutoFireHeld = (phase === 'down' || phase === 'hold');
      akHoldEmptyPlayed = false;
      tryFireAK47();
    } else if(phase === 'up'){
      akAutoFireHeld = false;
      akHoldEmptyPlayed = false;
    }
    return;
  }
  if(phase === 'hold' || phase === 'up') return;
  if(activeHeld === 'lighter'){ toggleLighter(); return; }
  if(getSelectedFoodKind()){ useSelectedFood(); return; }
  if(first){ scene.triggerSwing(); }
}

function jump(){
  if(!me||!scene)return;
  if(ridingBike){
    const now=performance.now();
    if(wheelieUntil>now)return;
    if(me.speed<1.55){toast('Đạp xe lấy đà rồi bấm bốc đầu nhé.');return;}
    wheelieUntil=now+wheelieDuration*1000;
    return;
  }
  if(activeVehicle === 'tank'){
    fireTankCannon();
    return;
  }
  if(activeVehicle === 'lambo'){
    scene.emitDrift({ x: me.x, y: me.y ?? 0, z: me.z }, me.facing ?? 0);
    scene.triggerAudio(me.speed > 2.2 ? 'lambo_drift' : 'lambo_horn');
    return;
  }
  stopEmote();
  if(me.seated){ standUpIfSeated(); return; }
  const ground = getGroundY(me.x, me.z, me.y);
  if(me.y <= ground + 0.12 && me.vy <= 0.5){
    me.vy = 7.6;
    scene?.triggerAudio('jump');
  }
}

function walk(goal){
  if(!me || activity.open) return;
  stopEmote();
  document.querySelector('.destinations').open=false;
  standUpIfSeated();
  const goalFloor = floorOfY(goal.y ?? 0);
  // Nếu đang ở tầng trên mà bấm nút đi ra sân tầng 1 -> tự đưa về tầng 1 mượt
  if(floorOfY(me.y) !== goalFloor){
    me.x = goal.x; me.z = goal.z; me.y = goal.y ?? 0; me.vx = me.vy = me.vz = 0; target = [];
    return;
  }
  const path = route(me, goal);
  target = path;
  if(!path.length) toast('Lối đi bị chắn — thử đi vòng hoặc dùng WASD / chọn phòng ở menu trên.');
}

function showMenu(open){
  get('menu').hidden = !open;
  get('go-food').setAttribute('aria-expanded', String(open));
}
get('go-food').addEventListener('click', ()=>showMenu(get('menu').hidden));
for(const stall of stalls){
  const button = document.createElement('button');
  button.append(itemImage(['bread','rice','tea'][stalls.indexOf(stall)]), stall.name + ' · ' + [10000,20000,8000][stalls.indexOf(stall)].toLocaleString('vi-VN') + ' đ');
  button.addEventListener('click', ()=>{
    showMenu(false);
    if(scene) walk({...stall, y:0});
    else take(stall);
  });
  get('menu').append(button);
}

for(const btn of document.querySelectorAll('[data-spot]')){
  btn.addEventListener('click', ()=>{
    const spot = campusSpots[btn.dataset.spot];
    if(spot) walk(spot);
  });
}
get('go-mail').addEventListener('click', ()=>{ walk(mailSpot); selectArea('mail'); });
get('go-table').addEventListener('click', ()=>{ walk(tableSpot); if(!scene) toast('Khu bàn ăn Căng tin'); });
get('open-wardrobe')?.addEventListener('click',()=>{
  void studentSetup.then(s=>s?.openWardrobe?.());
});

const items = ['bread','rice','tea'], prices = [10000,20000,8000];
let selected = 0, shopping = false;
async function trade(action, index){
  if(!me || shopping) return;
  shopping = true;
  try{
    const res = await api('shop', {action, item:items[index]});
    me.wallet = res;
    if(action === 'eat' && Number.isFinite(res.hp)){
      me.hp = res.hp;
      me.maxHp = res.maxHp ?? me.maxHp ?? 100;
      hpSystem?.setHp(me.hp, me.maxHp);
    }
    updateTray();
    const message=(action==='buy' ? 'Đã mua ' : 'Đã ăn ') + stalls[index].name + (action==='eat' ? ' (+25 HP)' : '');
    toast(message);return message;
  }catch(e){ toast(e.message);return e.message; }
  finally{ shopping = false; }
}
function take(stall){ return trade('buy', stalls.indexOf(stall)); }

function applyHunt(state,serverTime){
  if(!state||(hunt?.serverTime??0)>serverTime)return;
  const {serverTime:_,...details}=state;
  const key=JSON.stringify(details);
  hunt={...details,serverTime};
  if(key===huntKey)return;
  huntKey=key;
  scene?.showHunt(hunt);updateTray();
  if(huntLobbyOpen&&activity.open){
    if(hunt.phase==='lobby')drawHuntLobby();
    else activity.close();
  }
}

function receiveMatch(id,state,before){
  const previous=courtTimes.get(id);
  const revision=state.revision??0;
  if(previous&&(revision<previous.revision || revision===previous.revision&&state.serverTime<previous.serverTime))return;
  const now=Date.now();
  const offset=before===null?(previous?.offset??(state.serverTime-now)):state.serverTime-(before+now)/2;
  courtTimes.set(id,{revision,serverTime:state.serverTime,offset});
  if(state.sides.includes(me?.id))enrolledCourts.add(id);
  else enrolledCourts.delete(id);
  scene?.setMatch(id,{...state,offset});
}

async function playGame(game,action,extra={}){
  if(!me||gameBusy)return;
  gameBusy=true;
  try{
    const before=Date.now();
    const state=await api('game-action',{game,action,...extra},AbortSignal.timeout?.(4000));
    if(game==='hunt'){
      applyHunt(state,state.serverTime);
      if(action==='pick')toast('Đã nhặt '+huntItems[extra.kind].name+'.');
      if(action==='deposit')toast('Đã đặt vật phẩm cho đội.');
      if(action==='start'&&activity.open)activity.close();
    }else receiveMatch(game,state,before);
  }catch(error){if(action!=='leave'||game==='hunt')toast(error.message);if(error.status===401||error.code==='KICKED')endSessionOnError(error);}
  finally{gameBusy=false;}
}

async function refreshCourt(time){
  const next=Object.keys(sportCourts).find(id=>sportSide(sportCourts[id],me)>=0)??null;
  const left=[...enrolledCourts].find(id=>id!==next);
  if(left&&!gameBusy){
    enrolledCourts.delete(left);
    void playGame(left,'leave');
  }
  if(next!==watchedCourt){
    watchedCourt=next;lastCourtRead=0;courtEpoch++;
  }
  if(!next||courtBusy||document.hidden||time-lastCourtRead<(liveReady?400:170))return;
  const before=Date.now(),epoch=courtEpoch;
  courtBusy=true;lastCourtRead=time;
  try{
    const state=await api('game-state?game='+next,undefined,AbortSignal.timeout?.(2000));
    if(epoch===courtEpoch&&!gameBusy)receiveMatch(next,state,before);
  }catch(error){endSessionOnError(error);}
  finally{courtBusy=false;}
}

function huntHud(){
  if(hunt?.phase==='won')return {score:'Đội '+(hunt.winner+1)+' thắng cuộc',tip:'Đã hoàn thành Đốt sổ đầu bài.'};
  if(hunt?.phase!=='search'||hunt.team===null)return null;
  const stored=hunt.items.filter(p=>p.stored).length,carrying=hunt.items.filter(p=>p.mine).length;
  return {score:'Đội '+(hunt.team+1)+' · '+stored+'/3 vật phẩm tại 12A2',
    tip:stored===3?'Về lớp 12A2 để hoàn thành.':carrying?'Đang cầm '+carrying+' vật phẩm · Mang về lớp 12A2.':'Tìm bật lửa, giấy nhóm lửa và sổ quanh trường.'};
}

function updateTray(){
  if(!me?.wallet) return;
  const statusParts = ['Ví · ' + me.wallet.balance.toLocaleString('vi-VN') + ' đ'];
  if(activeVehicle === 'lambo') statusParts.push('Đang lái Lamborghini');
  else if(activeVehicle === 'tank') statusParts.push('Đang lái Xe tăng');
  else if(ridingBike) statusParts.push('Đang đi xe đạp');
  if(activeHeld && SPECIAL_META[activeHeld]) statusParts.push('Cầm ' + SPECIAL_META[activeHeld].name);
  get('tray-text').textContent = statusParts.join(' · ');

  const bar = get('inventory'); bar.replaceChildren();
  const gear = me.wallet.gear || {};
  for(let i = 0; i < 9; i++){
    const b = document.createElement('button'), qty = me.wallet[items[i]] ?? 0;
    b.type = 'button'; b.className = 'item-slot'; b.setAttribute('aria-pressed', String(i === selected));
    const carried=hunt?.phase==='search'&&hunt.items[i-3]?.mine?hunt.items[i-3]:null;
    const spKey = !carried ? SPECIAL_SLOTS[i] : null;
    const spOwned = Boolean(spKey && gear[spKey]);
    const spMeta = spOwned ? SPECIAL_META[spKey] : null;
    const spEquipped = Boolean(spOwned && (activeHeld === spKey || activeVehicle === spKey));

    b.title = carried
      ? huntItems[carried.kind].name
      : spMeta
        ? spMeta.name + (spEquipped ? ' (Đang dùng)' : ' (Nhấn Dùng để trang bị)')
        : qty
          ? stalls[i].name + ' ×' + qty
          : 'Ô trống ' + (i + 1);
    b.setAttribute('aria-label', b.title);
    const key = document.createElement('small'); key.textContent = i + 1; b.append(key);
    if(qty){
      const count = document.createElement('b'); count.textContent = qty;
      b.dataset.kind = 'food';
      b.append(itemImage(items[i]), count);
    }
    if(carried){
      b.dataset.kind = 'hunt';
      b.append(itemImage(huntItems[carried.kind].asset));
    } else if(spMeta){
      b.dataset.kind = spMeta.kind;
      b.append(itemImage(spKey));
      if(spEquipped){
        b.dataset.equipped = 'true';
        const badge = document.createElement('b'); badge.textContent = '✓';
        b.append(badge);
      }
    }
    b.onclick = ()=>{ selected = i; updateTray(); };
    bar.append(b);
  }
  if(bar.scrollWidth > bar.clientWidth){             // màn hình hẹp: cuộn khay tới ô đang chọn
    const a = bar.getBoundingClientRect(), b = bar.children[selected]?.getBoundingClientRect();
    if(b) bar.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2;
  }

  const eatBtn = get('eat');
  const selCarried = hunt?.phase === 'search' && hunt.items[selected - 3]?.mine;
  const selSpecial = !selCarried ? SPECIAL_SLOTS[selected] : null;
  if(selSpecial && gear[selSpecial]){
    const isEq = activeHeld === selSpecial || activeVehicle === selSpecial;
    eatBtn.textContent = isEq ? 'Cất' : 'Dùng';
    eatBtn.disabled = false;
  } else {
    eatBtn.textContent = 'Ăn';
    eatBtn.disabled = selected > 2 || !me.wallet[items[selected]];
  }
  get('toss').disabled = !throwable();
  if(me) me.selectedFood = getSelectedFoodKind();
  updateItemHud();
}
get('toss').onclick = pressThrow;
get('eat').onclick = ()=>{
  if(selected <= 2){ void trade('eat', selected); return; }
  const selCarried = hunt?.phase === 'search' && hunt.items[selected - 3]?.mine;
  const spKey = !selCarried ? SPECIAL_SLOTS[selected] : null;
  if(!spKey || !me?.wallet?.gear?.[spKey]) return;
  if(activeHeld === spKey) unequipHeld();
  else if(activeVehicle === spKey) unequipVehicle();
  else equipItem(spKey);
};
document.addEventListener('keydown', e=>{
  if(me && !document.querySelector('dialog[open]') && !e.target.closest?.('input,textarea,select,dialog') && /^[1-9]$/.test(e.key)){
    selected = Number(e.key) - 1; updateTray();
  }
});

const dist3 = (a, b) => Math.hypot(a.x - b.x, (a.y ?? 0) - (b.y ?? 0), a.z - b.z);

async function runWorldAction(act){
  if(act.id==='parkingGate'){
    if(scene){
      scene.triggerAudio('gate');
      toast(scene.toggleParkingGate()?'Đang mở cổng lán xe.':'Đang đóng cổng lán xe.');
    }
    return;
  }
  if(act.id === 'gate'){
    const next = !isGateClosed(); setGateClosed(next);
    scene?.triggerAudio('gate');
    toast(next ? 'Đã đóng cổng chính.' : 'Đã mở cổng chính.');
    return;
  }
  if(act.id === 'guard'){
    const lines = [
      'Bác bảo vệ: "42 lớp với cả trăm phòng đều mở cửa rồi, cháu leo cầu thang lên tham quan thoải mái nhé!"',
      'Bác bảo vệ: "Sân sau mới có thêm sân cầu lông, bóng chuyền với bóng rổ đó cháu!"',
      'Bác bảo vệ: "Xe đạp gửi ở lán xe bên phải trường nhé!"'
    ];
    toast(lines[Math.floor(Math.random() * lines.length)]);
    return;
  }
  if(act.id === 'clock'){
    const nowStr = new Date().toLocaleTimeString('vi-VN', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    const quotes = [
      '"Thiên tài là 1% cảm hứng và 99% mồ hôi" — T. Edison',
      '"Học mà không suy nghĩ thì vô ích..." — Khổng Tử',
      '"Một chữ Nhân là chữ tương sinh, một chữ Hòa..." — Nguyễn Trãi',
      '"Hiền tài là nguyên khí quốc gia" — Thân Nhân Trung'
    ];
    toast(`Tháp Đồng Hồ (${nowStr}) · ${quotes[Math.floor(Math.random() * quotes.length)]}`);
    return;
  }
  if(act.id === 'incense'){
    scene?.lightIncense();
    toast('Đã thắp hương tưởng niệm Danh nhân văn hóa thế giới Nguyễn Trãi.');
    return;
  }
  if(act.id === 'bike'){
    stopEmote();
    setBike(!ridingBike);
    toast(ridingBike ? 'Đã lấy xe đạp. Lấy đà rồi bấm Space hoặc nút Bốc đầu!' : 'Đã gửi xe đạp gọn gàng vào lán xe.');
    return;
  }
  if(act.id === 'ballReset'){
    scene?.resetFootball();
    toast('Đã đặt bóng đá về giữa sân!');
  }

}

function sitOnBench(seat){
  if(!me || !seat || me.seated || !canReachSeat(me,seat)) return;
  stopEmote();
  if(activeVehicle){ activeVehicle = null; syncEquippedOnMe(); updateTray(); }
  seatReturn = {x:me.x, y:me.y, z:me.z};
  me.x = seat.x; me.y = seat.y; me.z = seat.z; me.vx = me.vy = me.vz = me.speed = 0; me.seated = 1; target = [];
  me.seatKind = seat.kind;
  scene?.triggerAudio('sit');
  get('sit').textContent = 'Đứng dậy';

}

const activity = get('activity');
const emoteMenu=get('emote-menu');
const emoteToggle=get('open-emotes'),emoteStop=get('emote-stop');
const emoteButtons=[...emoteMenu.querySelectorAll('[data-emote]')];
const emoteDuration={wave:3200,dance:6000,meditate:30000};
let emoteRequest=Promise.resolve(), emoteVersion=0;
function syncEmote(name){
  const version=++emoteVersion;
  emoteRequest=emoteRequest.then(()=>api('emote',{name})).catch(error=>{
    if(version===emoteVersion && me){me.emote=null;toast(error.message);}
  });
}
function stopEmote(){
  if(!me?.emote)return;
  if(performance.now()<me.emoteEnd)syncEmote(null);
  me.emote=null;
}
function chooseEmote(name){
  closeEmotes(true);
  if(!me || !scene)return;
  if(!name){stopEmote();return;}
  if(activeVehicle || (!me.seated && Math.abs(me.y-getGroundY(me.x,me.z,me.y))>0.1)){
    toast('Đứng trên mặt đất để dùng emote.');return;
  }
  standUpIfSeated();
  if(me.seated)return;
  keys.clear();target=[];me.vx=me.vz=me.speed=0;
  me.emote=name;me.emoteEnd=performance.now()+emoteDuration[name];
  syncEmote(name);
}
function closeEmotes(restoreFocus=false){
  const wasOpen=!emoteMenu.hidden;
  emoteMenu.hidden=true;
  emoteToggle.setAttribute('aria-expanded','false');
  if(restoreFocus && wasOpen)emoteToggle.focus({preventScroll:true});
}
emoteToggle.onclick=()=>{
  if(!emoteMenu.hidden){closeEmotes(true);return;}
  if(!me||!scene||document.querySelector('dialog[open]'))return;
  keys.clear();target=[];
  const active=me.emoteEnd>performance.now()?me.emote:null;
  for(const button of emoteButtons)button.setAttribute('aria-pressed',String(button.dataset.emote===active));
  emoteStop.disabled=!active;
  emoteMenu.hidden=false;
  emoteToggle.setAttribute('aria-expanded','true');
  if(!matchMedia('(pointer:coarse)').matches)emoteButtons[0].focus({preventScroll:true});
};
get('emote-close').onclick=()=>closeEmotes(true);
emoteStop.onclick=()=>chooseEmote(null);
for(const button of emoteButtons)button.onclick=()=>chooseEmote(button.dataset.emote);
document.addEventListener('pointerdown',event=>{
  if(!emoteMenu.hidden&&!emoteMenu.contains(event.target)&&!emoteToggle.contains(event.target))closeEmotes();
});
document.addEventListener('keydown',event=>{
  if(emoteMenu.hidden||!['Escape','KeyG','Digit1','Digit2','Digit3'].includes(event.code))return;
  event.preventDefault();event.stopPropagation();
  if(event.repeat)return;
  if(event.code==='Escape'||event.code==='KeyG')closeEmotes(true);
  else emoteButtons[Number(event.code.at(-1))-1].click();
},true);
let focusPoint = null;
let conversation = null;
function openActivity(title){
  closeEmotes();
  keys.clear(); target=[]; me.vx=me.vz=0;
  document.querySelector('.destinations').open=false;
  get('activity-title').textContent=title;
  get('activity-body').replaceChildren();
  get('activity-feedback').textContent='';
  activity.showModal();
}
get('activity-close').onclick=()=>activity.close();
activity.addEventListener('close',()=>{huntLobbyOpen=false;conversation=null;keys.clear();});
function drawHuntLobby(){
  const content=get('activity-body');
  content.replaceChildren();
  const text=document.createElement('p');
  text.textContent='Lập 4 đội ở lớp 12A2. Tìm 3 vật phẩm, mang về lớp và hoàn thành thử thách trước các đội khác.';
  const goal=document.createElement('div');goal.className='item-row';
  for(const item of Object.values(huntItems)){
    const cell=document.createElement('figure'),name=document.createElement('figcaption');
    name.textContent=item.name;cell.append(itemImage(item.asset),name);goal.append(cell);
  }
  content.append(text,goal);
  get('activity-feedback').textContent=(hunt?.waiting??0)+' người đang chờ · Cần ít nhất 4 người';
  for(const [action,label] of [[hunt?.queued?'leave':'join',hunt?.queued?'Rời hàng chờ':'Vào hàng chờ'],['start','Bắt đầu chia đội']]){
    const b=document.createElement('button');b.type='button';b.textContent=label;
    if(action==='start')b.disabled=(hunt?.waiting??0)+(hunt?.queued?0:1)<4;
    b.onclick=()=>playGame('hunt',action);content.append(b);
  }
}
function huntAction(){
  if(!hunt||me.seated||activeVehicle)return null;
  const inClass=findRoomAt(me.x,me.z,me.y)?.id===huntRoomId;
  const perform=(action,extra={})=>playGame('hunt',action,{round:hunt.round,...extra});
  if(hunt.phase==='lobby'&&inClass)return {area:'12A2',label:'Lập đội săn sổ',run:()=>{
    openActivity('Đốt sổ đầu bài');huntLobbyOpen=true;drawHuntLobby();
  }};
  if(hunt.phase!=='search'||hunt.team===null)return null;
  if(inClass&&hunt.items.every(item=>item.stored))return {area:'12A2',label:'Đốt sổ đầu bài',run:()=>perform('finish')};
  if(inClass&&hunt.items.some(item=>item.mine))return {area:'12A2',label:'Đặt vật phẩm của đội',run:()=>perform('deposit')};
  for(const item of hunt.items){
    if(item.carried||item.stored||Math.abs(me.y-item.y)>.34||Math.hypot(me.x-item.x,me.z-item.z)>1.42)continue;
    const y=me.y,steps=12;
    if(!Array.from({length:steps+1},(_,i)=>i/steps).every(t=>free(me.x+(item.x-me.x)*t,me.z+(item.z-me.z)*t,y)))continue;
    return {area:'Đội '+(hunt.team+1),label:'Nhặt '+huntItems[item.kind].name,run:()=>perform('pick',{kind:item.kind})};
  }
  return null;
}
function shop(){
  openActivity('Mua đồ ở căng tin');
  const feedback=get('activity-feedback');
  const balance=()=>me.wallet.balance.toLocaleString('vi-VN')+' đ';
  feedback.textContent='Số dư · '+balance();
  const shelf=document.createElement('div');shelf.className='shop-shelf';
  stalls.forEach((stall,i)=>{
    const button=document.createElement('button'),name=document.createElement('strong'),price=document.createElement('span'),own=document.createElement('small');
    const refresh=()=>{own.textContent='Đang có '+(me.wallet[items[i]]??0);};
    button.type='button';name.textContent=stall.name;price.textContent=prices[i].toLocaleString('vi-VN')+' đ';refresh();
    button.append(itemImage(items[i]),name,price,own);
    button.onclick=async()=>{
      if(shopping)return;
      const result=await trade('buy',i);
      refresh();
      if(activity.open&&!conversation)feedback.textContent=result+' · Số dư '+balance();
    };
    shelf.append(button);
  });
  get('activity-body').append(shelf);
}
function writeBoard(rm){
  openActivity('Viết phấn lên bảng '+rm.name.replaceAll(' ','\u00a0'));
  const form=document.createElement('form'),board=document.createElement('textarea'),send=document.createElement('button');
  form.className='board-form';board.rows=4;board.maxLength=160;board.required=true;board.value=rm.boardText;
  board.enterKeyHint='done';board.spellcheck=false;board.setAttribute('aria-label','Chữ trên bảng');
  send.textContent='Viết lên bảng';form.append(board,send);
  get('activity-body').append(form);board.focus();board.select();
  board.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}};
  form.onsubmit=e=>{
    e.preventDefault();const text=board.value.trim();if(!text)return;
    scene?.setRoomBoard(rm,text);activity.close();toast(`Đã viết phấn lên bảng ${rm.name}!`);
  };
}
function talk(player){
  openActivity('Nói chuyện với '+player.name);
  const body=get('activity-body'), feed=document.createElement('ul');
  conversation=player.id; feed.className='feed';feed.id='talk-feed';
  const form=document.createElement('form'), input=document.createElement('input'), send=document.createElement('button');
  input.required=true;input.maxLength=Math.max(1,248-player.name.length);
  input.placeholder='Nói trong chat trường…';input.setAttribute('aria-label','Lời nhắn công khai');
  send.textContent='Gửi';form.append(input,send);
  const profile=document.createElement('button');
  profile.type='button';profile.textContent='Xem hồ sơ';
  profile.onclick=()=>{activity.close();void profiles.openProfile(player.id);};
  body.append(profile,feed,form);
  input.autocomplete='off';input.spellcheck=false;input.enterKeyHint='send';input.setAttribute('autocorrect','off');
  drawTalk();input.focus();
  sendFrom(form,input,send,async words=>{await api('post',{kind:'chat',text:'@'+player.name+' '+words});void poll();});
}
function drawTalk(){
  if(!conversation)return;
  drawFeed(get('talk-feed'),snapshot.chat.filter(m=>m.speaker===conversation||m.speaker===me.id),
    'Chưa có lời trò chuyện. Tin nhắn sẽ hiện trong chat trường.',true,'talk');
}
function aimedAction(){
  const heading=scene?.heading()??0;
  let best=null, score=-Infinity;
  function consider(x,y,z,action){
    const dx=x-me.x,dz=z-me.z,d=Math.hypot(dx,dz);
    if(d>3.6||Math.abs(y-me.y)>1.9)return;
    const alignment=(-dx*Math.sin(heading)-dz*Math.cos(heading))/Math.max(.01,d);
    const rank=alignment-.025*d;
    if(alignment<.50||rank<=score)return;
    score=rank;best=action;focusPoint={x,y,z,person:action.person};
  }
  for(const p of players){
    if(p.id===me.id)continue;
    const floor=Number(/^f([0-3])_/.exec(p.map??'')?.[1]??0);
    consider(p.x,p.y??floor*FLOOR_H,p.z,{person:p.id,area:p.name,label:'Nói chuyện',run:()=>talk(p)});
  }
  for(const s of stalls)consider(s.x,0,s.counterZ,{area:'Căng tin',label:'Mua đồ',run:shop});
  return best;
}
function nearby(){
  focusPoint=null;
  if(!me||activity.open)return null;
  const huntInteraction=huntAction();
  if(huntInteraction)return huntInteraction;
  const fallen=scene?.nearDrop(me);
  if(fallen)return {area:'Vật phẩm rơi',label:`Nhặt ${itemName(fallen.item)} (${fallen.left} s)`,run:()=>pickUp(fallen)};
  const sport=scene?.getSportAction(me);
  if(sport)return sport;
  if(!me.seated){
    const aimed=aimedAction();
    if(aimed)return aimed;
  }
  // 2. Viết phấn lên bảng xanh trong BẤT KỲ phòng học nào của trường
  const rm = findRoomAt(me.x, me.z, me.y);
  if(rm && Math.hypot(me.x - rm.board.ax, me.z - rm.board.az) < 2.6){
    return {
      area:`${rm.name} · Bục giảng`,
      label:`Viết phấn lên bảng ${rm.name}`,
      run:()=>writeBoard(rm)
    };
  }
  // 3. Quầy ăn Căng tin
  if(me.y < 1.2){
    if(me.role==='student' && Math.hypot(mailSpot.x - me.x, mailSpot.z - me.z) < 2.3){
      return {area:'Hộp thư Confession', label:'Mở hộp thư bí mật', run:()=>selectArea('mail')};
    }
  }
  // 4. Vật thể tương tác ngoài sân
  for(const act of worldActions){
    if(dist3(act, me) < act.r){
      let label = act.label;
      if(act.id==='parkingGate')label=scene?.parkingGateOpen()?'Đóng cổng lán xe':'Mở cổng lán xe';
      if(act.id === 'gate') label = isGateClosed() ? 'Mở cổng xếp inox' : 'Đóng cổng xếp inox';
      if(act.id === 'bike') label = ridingBike ? 'Gửi xe đạp vào lán' : 'Lấy xe đạp chạy quanh trường';
      return {area:act.area, label, run:()=>runWorldAction(act)};
    }
  }
  if(me.seated)return {area:'Ghế',label:'Đứng dậy',run:standUpIfSeated};
  const seat=findReachableSeat(me);
  if(seat)return {area:'Ghế',label:'Ngồi xuống',run:()=>sitOnBench(seat)};
  return null;
}

get('action').addEventListener('click', ()=>nearby()?.run());
document.addEventListener('keydown', e=>{
  if(e.code === 'Escape') showMenu(false);
  if(!me || document.querySelector('dialog[open]') || e.target.closest?.('input,textarea,select,dialog')) return;
  if(e.target.closest?.('button,summary') && e.code==='Space')return;
  if(e.code==='KeyG' && !e.repeat){e.preventDefault();get('open-emotes').click();return;}
  if(e.code==='KeyQ' && !e.ctrlKey && !e.metaKey){e.preventDefault();if(!e.repeat)pressThrow();return;}
  if(e.key === 'Shift') keys.add(e.code);
  if(e.code === 'Space'){
    e.preventDefault();
    if(flyMode || activeVehicle === 'lambo'){ keys.add('Space'); if(!e.repeat && activeVehicle === 'lambo') jump(); return; }
    if(!e.repeat) jump();
    return;
  }
  if(e.code === 'KeyR' && activeHeld === 'ak47' && activeVehicle !== 'lambo' && activeVehicle !== 'tank' && !e.repeat){
    e.preventDefault(); startAK47Reload(); return;
  }
  if(e.code === 'KeyF' && !e.repeat){
    if(activeVehicle === 'lambo'){ e.preventDefault(); toggleLamboHeadlights(); return; }
    if(activeHeld === 'lighter' && activeVehicle !== 'tank'){ e.preventDefault(); flareLighter(); return; }
  }
  if(e.code === 'KeyH' && activeVehicle === 'lambo' && !e.repeat){
    e.preventDefault(); honkLambo(); return;
  }
  if(e.code === 'KeyP' && first && !e.repeat){
    e.preventDefault(); scene?.setPointerLock(!scene.isPointerLocked()); return;
  }
  if(e.code === 'F5' && !e.ctrlKey && !e.metaKey && !e.shiftKey){
    e.preventDefault(); if(!e.repeat) get('eye').click(); return;
  }
  if(e.code === 'KeyE' && !e.repeat){
    if(isChordActive()) return;
    e.preventDefault();
    if(me.seated)standUpIfSeated();
    else nearby()?.run();
    return;
  }
  if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){
    e.preventDefault(); keys.add(e.code); target = [];
  }
});

const heldTouches = new Map();
for(const button of document.querySelectorAll('[data-key]')){
  const key = button.dataset.key;
  button.onpointerdown = e=>{
    if(!me) return; e.preventDefault(); button.setPointerCapture(e.pointerId);
    heldTouches.set(e.pointerId, key); keys.add(key); target = []; button.classList.add('held');
  };
  const release = e=>{
    heldTouches.delete(e.pointerId);
    if(![...heldTouches.values()].includes(key)){ keys.delete(key); button.classList.remove('held'); }
  };
  button.onpointerup = release; button.onpointercancel = release; button.onlostpointercapture = release;
}
get('touch-jump').onclick = ()=>jump();
get('touch-jump').onpointerdown = e=>{          // giữ nút Drift để xe trượt, như giữ phím Space
  if(activeVehicle !== 'lambo') return;
  e.currentTarget.setPointerCapture(e.pointerId); keys.add('Space');
};
for(const name of ['pointerup','pointercancel','lostpointercapture']) get('touch-jump').addEventListener(name, ()=>keys.delete('Space'));
get('fpv-lock-btn')?.addEventListener('click', ()=>{
  if(first && scene) scene.setPointerLock(!scene.isPointerLocked());
});
const touchUseBtn = get('touch-use');
if(touchUseBtn){
  touchUseBtn.onpointerdown = e=>{
    if(!me) return;
    e.preventDefault();
    touchUseBtn.classList.add('held');
    handlePrimaryUse({ phase: activeHeld === 'ak47' ? 'down' : 'click', button: 0 });
  };
  const endTouchUse = ()=>{
    touchUseBtn.classList.remove('held');
    if(activeHeld === 'ak47') handlePrimaryUse({ phase: 'up', button: 0 });
  };
  touchUseBtn.onpointerup = endTouchUse;
  touchUseBtn.onpointercancel = endTouchUse;
}

document.addEventListener('visibilitychange', ()=>{
  if(document.hidden){
    clearTimeout(motionTimer);
    closeLiveMotion();
    keys.clear();heldTouches.clear();document.querySelectorAll('.held').forEach(b=>b.classList.remove('held'));
  }else{
    void poll();void pollMotion();openLiveMotion();
  }
});
document.addEventListener('keyup', e=>{
  keys.delete(e.code);
});
addEventListener('blur', ()=>{
  keys.clear();
  akAutoFireHeld=false;
  adsHeld=false;
  if(activeHeld==='ak47') scene?.setAds(adsToggled);
});
document.addEventListener('focusin', e=>{ if(e.target.closest?.('input,textarea,select,dialog')) keys.clear(); });

get('eye').onclick = ()=>{
  if(!scene) return;
  applyCameraModeUI(!first);
  scene.firstPerson(first);
};

get('sit').onclick = ()=>{
  if(!me || !scene) return;
  if(seatReturn){ standUpIfSeated(); return; }
  const seat=findReachableSeat(me);
  if(!seat){toast('Đến gần ghế hoặc vào lớp qua cửa để ngồi.');return;}
  sitOnBench(seat);
};

// VẬT LÝ DI CHUYỂN MƯỢT: gia tốc, ma sát, trọng lực nhảy, leo cầu thang 4 tầng & bước lên bục giảng!
function motion(dt){
  if(me.seated){ me.speed = 0; return; }
  const indoors=Boolean(findRoomAt(me.x,me.z,me.y));
  const dx = Number(keys.has('KeyD')||keys.has('ArrowRight')) - Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  const dz = Number(keys.has('KeyS')||keys.has('ArrowDown'))  - Number(keys.has('KeyW')||keys.has('ArrowUp'));

  if(flyMode){
    const dy = Number(keys.has('Space')) - Number(keys.has('ShiftLeft') || keys.has('ShiftRight'));
    if(dx || dz || dy){ stopEmote(); target = []; }
    let wishX = 0, wishZ = 0;
    if(dx || dz){
      const a = scene?.heading() ?? 0, c = Math.cos(a), s = Math.sin(a), n = Math.hypot(dx, dz);
      wishX = (dx*c + dz*s) / n;
      wishZ = (-dx*s + dz*c) / n;
    }
    const flyHoriz = 11.5 * speedScale;
    const flyVert = 8.5 * speedScale;
    const blend = Math.min(1, 14 * dt);
    me.vx += (wishX * flyHoriz - me.vx) * blend;
    me.vz += (wishZ * flyHoriz - me.vz) * blend;
    me.vy += (dy * flyVert - me.vy) * blend;
    if(!wishX && !wishZ && Math.hypot(me.vx, me.vz) < 0.08){ me.vx = 0; me.vz = 0; }
    if(!dy && Math.abs(me.vy) < 0.08) me.vy = 0;
    me.x = Math.max(-240, Math.min(240, me.x + me.vx * dt));
    me.z = Math.max(-240, Math.min(240, me.z + me.vz * dt));
    me.y = Math.max(0, Math.min(48, me.y + me.vy * dt));
    me.speed = Math.hypot(me.vx, me.vz);
    if(me.speed > 0.2) me.facing = Math.atan2(me.vx, me.vz);
    return;
  }

  // Tự cất xe nếu vào tòa nhà hoặc lên tầng
  if(activeVehicle && (me.y > 0.6 || indoors)){
    const prevVehicle = activeVehicle;
    activeVehicle = null;
    syncEquippedOnMe();
    updateTray();
    toast(prevVehicle === 'bike'
      ? 'Đã dựng xe ngoài sân trước khi vào lớp học.'
      : 'Đã cất xe gọn ngoài sân trước khi vào khu nhà.');
  }

  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const drifting = activeVehicle === 'lambo' && keys.has('Space') && (me.speed ?? 0) > 2.2;
  isNitroActive = Boolean(activeVehicle === 'lambo' && sprint && (me.speed ?? 0) > 1.5);
  steerSmoothed += (dx - steerSmoothed) * Math.min(1, dt * 10);
  me.steerInput = steerSmoothed;
  me.nitro = isNitroActive;
  me.headlights = lamboHeadlights;
  me.lighterLit = lighterLit;

  const inVehicle = Boolean(activeVehicle);
  const traction=groundTraction(me.x,me.z,scene?.getWeather()==='rain',inVehicle,indoors,me.y);
  if(ridingBike){
    if(me.speed<=.70)wheelieUntil=0;
    me.wheelie=wheelieLift((wheelieUntil-performance.now())/1000);
  }
  const raised=me.wheelie||0;
  const baseSpd = activeVehicle === 'lambo'
    ? (isNitroActive ? 26.5 : sprint ? 23.0 : 16.0)
    : activeVehicle === 'tank'
      ? (sprint ? 11.5 : 8.5)
      : ridingBike
        ? (sprint ? 12.2 : 9.4)
        : (sprint ? 8.2 : 5.0);
  const maxSpd = baseSpd * (.75 + .25 * traction) * (1 - raised * .13) * speedScale;
  if(isNitroActive){
    const now = performance.now();
    if(now - lastNitroFxAt > 55){
      lastNitroFxAt = now;
      scene?.emitNitro({ x: me.x, y: me.y ?? 0, z: me.z }, me.facing ?? 0);
    }
    if(now - lastNitroSoundAt > 900){
      lastNitroSoundAt = now;
      scene?.triggerAudio('lambo_nitro');
      sendActionFx('lambo_nitro', {
        pos: [me.x, me.y ?? 0, me.z],
        dir: [Math.sin(me.facing ?? 0), 0, Math.cos(me.facing ?? 0)]
      });
    }
  }
  if(drifting){
    const now = performance.now();
    if(now - lastDriftFxAt > 70){
      lastDriftFxAt = now;
      scene?.emitDrift({ x: me.x, y: me.y ?? 0, z: me.z }, me.facing ?? 0);
    }
    if(now - lastDriftSoundAt > 420){
      lastDriftSoundAt = now;
      scene?.triggerAudio('lambo_drift');
    }
  }

  let wishX = 0, wishZ = 0, waypoint = null;
  if(dx || dz){
    stopEmote();
    const a = scene?.heading() ?? 0, c = Math.cos(a), s = Math.sin(a), n = Math.hypot(dx, dz);
    wishX = (dx*c + dz*s) / n;
    wishZ = (-dx*s + dz*c) / n;
  } else if(target.length){
    const p = target[0], gap = Math.hypot(p.x - me.x, p.z - me.z);
    if(gap <= Math.min(0.04,maxSpd*dt) && free(p.x,p.z,me.y)){
      me.x=p.x; me.z=p.z; me.vx=me.vz=0; target.shift();
    } else if(gap>0){
      waypoint={gap,x:(p.x-me.x)/gap,z:(p.z-me.z)/gap};
      wishX=waypoint.x; wishZ=waypoint.z;
    }
  }

  // Gia tốc & ma sát tự nhiên (trên không điều khiển chậm hơn một chút cho giống vật lý thật)
  const groundNow = getGroundY(me.x, me.z, me.y);
  const grounded = me.y <= groundNow + 0.08 && me.vy <= 0.1;
  const vehicleAccel = activeVehicle === 'lambo'
    ? (wishX || wishZ ? 18 : 8.5)
    : activeVehicle === 'tank'
      ? (wishX || wishZ ? 12 : 14)
      : (wishX || wishZ ? 14 - raised * 5 : 5.5);
  const accel=waypoint?30:grounded?(inVehicle?vehicleAccel:(wishX||wishZ?28:20))*traction:9;
  const tvx = wishX * maxSpd, tvz = wishZ * maxSpd;
  const blend = Math.min(1, accel * dt);
  me.vx += (tvx - me.vx) * blend;
  me.vz += (tvz - me.vz) * blend;
  if(!wishX && !wishZ && Math.hypot(me.vx, me.vz) < 0.08){ me.vx = 0; me.vz = 0; }

  const step=waypoint?Math.min(waypoint.gap,Math.hypot(me.vx,me.vz)*dt):0;
  const hit=sweepMove(me,waypoint?waypoint.x*step:me.vx*dt,waypoint?waypoint.z*step:me.vz*dt,free,Boolean(waypoint));
  if(hit.blockedX)me.vx=0;
  if(hit.blockedZ)me.vz=0;
  if(hit.blockedX||hit.blockedZ){wheelieUntil=0;me.wheelie=0;}
  if(waypoint && (hit.blockedX||hit.blockedZ))target=[];

  // Trọng lực & độ cao bề mặt (cầu thang chữ U, sàn tầng 1-4, bục giảng, sân khấu, tượng đài!)
  const newGround = getGroundY(me.x, me.z, me.y);
  if(grounded && newGround-me.y<=.63 && newGround-me.y>=-.29 && me.vy<=0){
    me.y = newGround;
    me.vy = 0;
  } else {
    me.vy -= 22.0 * dt;
    me.y += me.vy * dt;
    if(me.y <= newGround){
      const impactVy = me.vy;
      me.y = newGround;
      me.vy = 0;
      if(impactVy < -14.0 && !flyMode && !activeVehicle && !me.seated){
        const dmg = Math.min(85, Math.max(10, Math.round((-impactVy - 13.0) * 5.5)));
        void api('damage', { amount: dmg, source: 'fall' })
          .then(syncTargetHp)
          .catch(() => {});
      }
    }
  }

  const prevSpeed = me.speed ?? 0;
  const prevFacing = me.facing ?? 0;
  me.speed = Math.hypot(me.vx, me.vz);
  if(me.speed > 0.2) me.facing = Math.atan2(me.vx, me.vz);
  const safeDt = Math.max(0.001, dt);
  me.accel = (me.speed - prevSpeed) / safeDt;
  let facingDelta = (me.facing ?? 0) - prevFacing;
  while(facingDelta > Math.PI) facingDelta -= Math.PI * 2;
  while(facingDelta < -Math.PI) facingDelta += Math.PI * 2;
  me.turnRate = facingDelta / safeDt;
  if(activeVehicle === 'tank'){
    const heading = scene?.heading() ?? 0;
    const camWorldYaw = Math.atan2(-Math.sin(heading), -Math.cos(heading));
    let desiredTurret = camWorldYaw - (me.facing ?? 0);
    while(desiredTurret > Math.PI) desiredTurret -= Math.PI * 2;
    while(desiredTurret < -Math.PI) desiredTurret += Math.PI * 2;
    let diff = desiredTurret - (me.turretYaw ?? 0);
    while(diff > Math.PI) diff -= Math.PI * 2;
    while(diff < -Math.PI) diff += Math.PI * 2;
    me.turretYaw = (me.turretYaw ?? 0) + diff * Math.min(1, dt * 8);
    while(me.turretYaw > Math.PI) me.turretYaw -= Math.PI * 2;
    while(me.turretYaw < -Math.PI) me.turretYaw += Math.PI * 2;
  }
}

function updateSportHud(state){
  const hud=get('sport-hud'),meter=get('shot-meter');
  hud.hidden=!state;
  if(!state)return;
  const score=get('sport-score'),tip=get('sport-tip');
  if(score.textContent!==state.score)score.textContent=state.score;
  if(tip.textContent!==state.tip)tip.textContent=state.tip;
  meter.hidden=state.power==null;
  if(state.power!=null)meter.style.setProperty('--power',state.power);
}
document.querySelector('.graphics-menu').addEventListener('toggle',e=>{
  if(e.target.open)document.querySelector('.destinations').open=false;
});
document.querySelector('.destinations').addEventListener('toggle',e=>{
  if(e.target.open)document.querySelector('.graphics-menu').open=false;
});
document.querySelector('.tools-menu').addEventListener('click',e=>{
  if(e.target.closest('button'))e.currentTarget.open=false;
});

// Máy đuối thì bớt điểm ảnh, vẫn đuối thì hạ mức; dư sức thì nét dần lên
function steer(order){
  if(!order)return;
  if(order==='softer'){ if(!scene.adaptResolution(-.08))pilot.atFloor(); }
  else if(order==='sharper')scene.adaptResolution(.08);
  else{
    scene.stepQuality(order.tier);
    syncQualityBtn();
    if(!order.undo)toast(`Máy hơi đuối nên đã chuyển ${qualityLabels[order.tier]} cho mượt. Đổi lại trong Cài đặt.`);
  }
}

function frame(time){
  const began=performance.now();
  if(scene&&me)tempo?.tick(time-lastTime,lastWork);
  const dt = Math.min((time - lastTime) / 1000, 0.05); lastTime = time;
  const modal=document.querySelector('dialog[open]');
  if(me){
    hpSystem?.update(dt);
    const isKo = (me.hp ?? 100) <= 0;
    if(isKo){
      me.vx = 0; me.vz = 0; me.speed = 0; akAutoFireHeld = false;
    } else {
      if(scene&&!modal)motion(dt);
      if(akAutoFireHeld && activeHeld==='ak47' && !modal && scene) tryFireAK47();
    }
    const zone = zoneAt(me.x, me.z, me.y);
    if(time-lastHud>=70){
    lastHud=time;
    updateItemHud();
    const action = modal?null:nearby();
    void refreshCourt(time);
    updateSportHud(modal?null:scene?.getSportStatus(me)??huntHud());

    const areaText = action?.area ?? zone.label;
    const hint=action?'Bấm E để: '+action.label:flyMode?'ĐANG BAY (NOCLIP) · WASD bay · Space lên · Shift xuống · /fly tắt':activeVehicle==='lambo'?'WASD lái Lamborghini · Shift Nitro · Space Drift · Click/H Còi · F Đèn':activeVehicle==='tank'?'WASD lái Xe tăng · Click/Space Khai hỏa · Rê chuột xoay tháp pháo':ridingBike?'WASD đạp xe · Shift tăng tốc · Space bốc đầu':'WASD đi · Shift chạy · Space nhảy · E tương tác · Q ném đồ · G emote';
    if(hint !== shownHint || areaText !== shownArea){
      shownHint = hint; shownArea = areaText;
      get('area').textContent = areaText;
      get('action').hidden = !action;
      if(action) get('action').textContent = action.label;
      get('hint').textContent = hint;
    }
    }
    const x = Math.round(me.x*100)/100, z = Math.round(me.z*100)/100;
    const mapTag = `f${zone.floor}_${zone.id.replace(/^f\d_/, '')}`;
    const y=Math.round(me.y*100)/100;
    const wheelie=Math.round((me.wheelie??0)*20)/20;
    const turretYaw=activeVehicle==='tank'?Math.round((me.turretYaw??0)*100)/100:0;
    const point=[x,y,z,mapTag,me.seated,activeVehicle||'',activeHeld||'',lamboColor,turretYaw,wheelie].join(',');
    if(scene && point !== lastSent && !moveBusy && time - lastMove >= (liveReady?45:90)){
      lastMove = time; moveBusy = true;
      motionActiveUntil=time+1250;
      api('move', {
        x,y,z,map:mapTag,seated:!!me.seated,
        bike:ridingBike,vehicle:activeVehicle,held:activeHeld,lamboColor,turretYaw,wheelie
      },AbortSignal.timeout?.(4500))
        .then(()=>{ lastSent = point; })
        .catch(endSessionOnError)
        .finally(()=>{ moveBusy = false; });
    }
  }
  if(scene && !me){
    scene.rehearse(standIn,Math.min(.10,(time-lastDraw)/1000),time/1000);
    lastDraw=time;
  }else if(scene){
    if(tempo)scene.setFrameRate(tempo.rate);
    const rate=modal?10:scene.frameRate(), interval=1000/rate;
    if(rate!==sampleRate || time-lastDraw>1500){
      sampleRate=rate;nextDraw=time;pilot.pause();tempo?.pause();
    }
    if(time+1>=nextDraw){
      const took=time-lastDraw, busy=scene.isStocking();
      if(modal || scene.isSettling()){pilot.pause();tempo?.pause();}
      else if(tempo && (tempo.push(took,busy) || !tempo.lowest))pilot.pause(500);      // còn bớt nhịp được thì chưa đụng tới hình
      else steer(pilot.push(took,{interval,tier:scene.getQuality(),auto:scene.isAutoQuality(),busy}));
      const renderList=me?[...players.filter(p=>p.id!==me.id),me]:[];
      scene.markFocus(focusPoint);
      scene.render(renderList,me?.id,Math.min(.10,(time-lastDraw)/1000),time/1000);
      lastDraw=time;nextDraw=Math.max(time-interval*.65,nextDraw)+interval;
    }
    if(time-lastClock>=500){
      const cs=scene.getClockStatus();
      if(get('clock-badge').title!==cs){
        const [timeLabel,...detail]=cs.split(' · ');
        get('clock-badge').title=cs;
        get('clock-time').textContent=timeLabel;
        get('clock-detail').textContent=detail.join(' · ');
      }
      lastClock=time;
    }
  }
  lastWork=performance.now()-began;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

let calPanel=null, syncCalPanel=null;
function setupCalibratePanel(){
  if(calPanel || new URLSearchParams(location.search).get('calibrate')!=='1' || !scene)return;
  const panel=document.createElement('section');
  panel.className='splat-calibrate';
  panel.setAttribute('aria-label','Căn chỉnh 3DGS');
  const title=document.createElement('h3');
  title.textContent='Căn chỉnh 3DGS';
  panel.append(title);
  const fields=[
    ['posX','Pos X',-40,40,0.1],['posY','Pos Y',-15,15,0.05],['posZ','Pos Z',-40,40,0.1],
    ['rotX','Rot X',-3.14,3.14,0.01],['rotY','Rot Y',-3.14,3.14,0.01],['rotZ','Rot Z',-3.14,3.14,0.01],
    ['scale','Scale',0.1,30,0.05]
  ];
  const inputs={};
  const apply=()=>{
    scene.setSplatTransform({
      position:[+inputs.posX.value,+inputs.posY.value,+inputs.posZ.value],
      rotation:[+inputs.rotX.value,+inputs.rotY.value,+inputs.rotZ.value],
      scale:+inputs.scale.value
    });
  };
  for(const [k,lbl,min,max,step] of fields){
    const row=document.createElement('label');
    const name=document.createElement('span');name.textContent=lbl;
    const inp=document.createElement('input');inp.type='range';inp.min=min;inp.max=max;inp.step=step;
    const out=document.createElement('output');
    inp.oninput=()=>{out.textContent=Number(inp.value).toFixed(2);apply();};
    row.append(name,inp,out);panel.append(row);
    inputs[k]=inp;inp._out=out;
  }
  syncCalPanel=()=>{
    const tr=scene.getSplatTransform();
    if(!tr)return;
    const vals={posX:tr.position[0],posY:tr.position[1],posZ:tr.position[2],
      rotX:tr.rotation[0],rotY:tr.rotation[1],rotZ:tr.rotation[2],scale:tr.scale};
    for(const [k,v] of Object.entries(vals)){
      inputs[k].value=v;inputs[k]._out.textContent=Number(v).toFixed(2);
    }
  };
  const actions=document.createElement('div');actions.className='cal-actions';
  const copyBtn=document.createElement('button');copyBtn.type='button';copyBtn.textContent='Chép JSON';
  copyBtn.onclick=async()=>{
    const json=JSON.stringify(scene.getSplatTransform(),null,2);
    try{await navigator.clipboard.writeText(json);toast('Đã chép JSON transform 3DGS.');}
    catch{window.prompt('3DGS defaultTransform JSON',json);}
  };
  const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='Ẩn';
  closeBtn.onclick=()=>{panel.hidden=true;};
  actions.append(copyBtn,closeBtn);panel.append(actions);
  get('stage').append(panel);
  calPanel=panel;
  syncCalPanel();
}

// Cảnh dựng một lần. Mạng rớt giữa chừng lúc chưa vào trường thì bấm vào sẽ thử lại
let scenePromise=null;
function openScene(){
  return scenePromise??=initScene().finally(()=>{if(!scene)scenePromise=null;});
}
// Bạn đứng thế chỗ ở cổng trường lúc cảnh chạy thử, chưa ai nhìn thấy
const standIn={id:'stand-in',name:'',avatar:null,...entrySpawn,vx:0,vy:0,vz:0,speed:0,facing:0,turnRate:0,accel:0,hp:100,maxHp:100,
  bike:false,vehicle:null,held:null,turretYaw:0,lighterLit:true,nitro:false,headlights:null,steerInput:0,selectedFood:null};
// Giữa hai khối việc lúc dựng cảnh: đã vào trường thì chỉ nhường cho trang vẽ một nhịp;
// còn ở thẻ học sinh thì nhường hẳn một khung hình và đợi lúc người dùng ngơi tay
let lastTouch=-1e4;
const watching=new AbortController();
for(const type of ['pointerdown','pointermove','keydown','input','wheel'])
  addEventListener(type,e=>{if(type!=='pointermove'||e.buttons)lastTouch=performance.now();},{capture:true,passive:true,signal:watching.signal});
const nextTask=()=>new Promise(next=>{const line=new MessageChannel();line.port1.onmessage=next;line.port2.postMessage(0);});
const nextFrame=()=>new Promise(next=>{const late=setTimeout(next,150);requestAnimationFrame(()=>{clearTimeout(late);setTimeout(next,0);});});
async function breathe(){
  if(me)return nextTask();
  do await nextFrame(); while(!me && performance.now()-lastTouch<400);
}

async function initScene(){
  const root=get('scene');
  root.dataset.loading='true';
  campusLoader(root);
  try{
    const [{default:T},{studentKit}]=await Promise.all([import(/* preload */ '/three-r170.js'),import(/* preload */ '/student-model.js'),fontsReady()]);
    const kit=studentKit(T), dressed=Promise.all([kit.ready(normalizeAvatar((me??standIn).avatar)),kit.staffReady()]).catch(error=>console.warn('Thiếu mô hình học sinh',error));
    // Nhường một khung cho màn tải hiện ra; tab đang ẩn thì không có khung nào, đừng chờ mãi
    await new Promise(next=>{requestAnimationFrame(()=>setTimeout(next,0));setTimeout(next,250);});
    await Promise.race([dressed,new Promise(next=>setTimeout(next,8000))]);
    scene=await makeScene(T,root,ev=>{
      if(ev.type==='toast' && ev.text)toast(ev.text);
      if(ev.type==='sport-action')void playGame(ev.game,ev.action);
      if(ev.type==='splat-status'){ syncSplatBtn(); syncCalPanel?.(); }
      if(ev.type==='camera-mode') applyCameraModeUI(ev.first);
      if(ev.type==='pointer-lock'){ pointerLocked=Boolean(ev.locked); updateItemHud(); }
      if(ev.type==='combat-hit' && (ev.hitPlayerId || (ev.kind==='tank' && !ev.remote))){
        const xhair=get('fpv-crosshair');
        if(xhair){
          clearTimeout(hitmarkerTimer);
          xhair.classList.add('hit');
          hitmarkerTimer=setTimeout(()=>xhair.classList.remove('hit'),140);
        }
      }
      if(ev.type==='ak-hit-player' && ev.targetId && me){
        void api('damage',{targetId:ev.targetId,amount:ev.damage??18,source:'ak47'})
          .then(syncTargetHp)
          .catch(()=>{});
      }
      if(ev.type==='tank-explosion' && !ev.remote && me && ev.pos){
        const radius=ev.radius??5.5;
        const seen=new Set();
        const allPlayers=[me,...players];
        for(const p of allPlayers){
          if(!p || seen.has(p.id))continue;
          seen.add(p.id);
          const py=p.y??0;
          const dy=ev.pos.y<py?(py-ev.pos.y):ev.pos.y>py+1.8?(ev.pos.y-(py+1.8)):0;
          const d=Math.hypot((p.x??0)-ev.pos.x,dy,(p.z??0)-ev.pos.z);
          if(d<=radius){
            const falloff=1-Math.min(1,d/radius);
            const dmg=Math.round(15+40*falloff);
            void api('damage',{targetId:p.id,amount:dmg,source:'tank'})
              .then(syncTargetHp)
              .catch(()=>{});
          }
        }
      }
      if(ev.type==='canvas-use'){
        if(ev.button===0) handlePrimaryUse(ev);
        else if(ev.button===2 && activeHeld==='ak47' && activeVehicle!=='lambo' && activeVehicle!=='tank'){
          if(ev.phase==='down'){
            rmbDownAt=performance.now();
            adsHeld=true;
            scene?.setAds(true);
            updateItemHud();
          } else if(ev.phase==='up'){
            const heldMs=performance.now()-rmbDownAt;
            adsHeld=false;
            if(heldMs<220) adsToggled=!adsToggled;
            else adsToggled=false;
            scene?.setAds(adsToggled);
            updateItemHud();
          }
        }
      }
    },{breathe});
    watching.abort();
    if(scene.isMobile)tempo=createTempo({saved:recallTempo(),save:rememberTempo});
    scene.showHunt(hunt);
    get('open-emotes').hidden=false;
    syncQualityBtn();
    setupCalibratePanel();
  }catch(error){
    console.error('Khởi tạo cảnh 3D',error);
    // Chưa vào trường thì im lặng, lúc bấm vào sẽ thử lại từ đầu
    if(!me){root.replaceChildren();return;}
    // Vẫn giữ tranh nền sân trường, thêm lời nhắn đọc được
    const note=document.createElement('div'),title=document.createElement('strong'),hint=document.createElement('span');
    note.className='campus-loader failed';note.setAttribute('role','alert');
    title.textContent='Không mở được cảnh 3D';
    hint.textContent='Hãy bật tăng tốc phần cứng (WebGL 2) hoặc thử trình duyệt khác. Chat và hộp thư vẫn dùng được.';
    note.append(title,hint);root.replaceChildren(note);
    for(const id of ['rotate','shader','quality','time-mode','weather-mode','audio-toggle','splat-mode'])get(id)&&(get(id).disabled=true);
  }finally{delete root.dataset.loading;}
}

const commandConsole = setupCommandConsole({
  isReady: () => Boolean(me),
  api,
  campusSpots,
  classrooms,
  teleport({ x, y, z, label, spot, room }){
    if(!me) return 'Bạn cần vào trường trước khi dịch chuyển.';
    document.querySelector('.destinations').open = false;
    target = [];
    stopEmote();
    if(seatReturn || me.seated){
      seatReturn = null;
      me.seated = 0;
      me.seatKind = null;
      get('sit').textContent = 'Ngồi ghế';
    }
    const resolvedY = y !== undefined ? y : getGroundY(x, z, me.y ?? 0);
    me.x = x;
    me.z = z;
    me.y = resolvedY;
    me.vx = 0; me.vy = 0; me.vz = 0; me.speed = 0;
    if(activeVehicle && !flyMode && (me.y > 0.6 || findRoomAt(me.x, me.z, me.y))){
      activeVehicle = null;
      syncEquippedOnMe();
      updateTray();
    }
    const floor = floorOfY(me.y);
    const zone = zoneAt(me.x, me.z, me.y);
    const destName = label || room?.name || campusSpots[spot]?.name || zone.label;
    toast(`Đã dịch chuyển tới ${destName}`);
    return `Đã dịch chuyển tới ${destName} (${x.toFixed(1)}, ${me.y.toFixed(2)}, ${z.toFixed(1)}, tầng ${floor + 1}).`;
  },
  setSpeedScale(n){
    speedScale = n;
    toast(`Tốc độ di chuyển: ×${n}`);
    return `Đã đặt hệ số tốc độ: ×${n}.`;
  },
  getSpeedScale: () => speedScale,
  setFlyMode(enabled){
    flyMode = Boolean(enabled);
    if(flyMode){
      standUpIfSeated();
      target = [];
      stopEmote();
      toast('Đã BẬT chế độ bay (noclip): WASD bay · Space lên · Shift xuống');
    } else {
      if(me) me.vy = 0;
      toast('Đã TẮT chế độ bay.');
    }
    return flyMode;
  },
  getFlyMode: () => flyMode,
  setTimeMode(mode){
    if(!scene) return 'Cảnh 3D chưa sẵn sàng.';
    scene.setTimeMode(mode);
    get('time-mode').textContent = timeLabels[mode] ?? mode;
    toast(mode === 'realtime' ? 'Đã đồng bộ lại theo thời gian thực ngoài đời!' : 'Đang xem thử ánh sáng: ' + (timeLabels[mode] ?? mode));
    return `Đã chuyển thời gian sang ${timeLabels[mode] ?? mode}.`;
  },
  setWeather(mode){
    if(!scene) return 'Cảnh 3D chưa sẵn sàng.';
    scene.setWeather(mode);
    get('weather-mode').textContent = weatherLabels[mode] ?? mode;
    toast('Đã đổi sang ' + (weatherLabels[mode] ?? mode));
    return `Đã chuyển thời tiết sang ${weatherLabels[mode] ?? mode}.`;
  },
  setCameraMode(mode){
    if(!scene) return 'Cảnh 3D chưa sẵn sàng.';
    applyCameraModeUI(mode === 'first');
    scene.firstPerson(first);
    return first ? 'Đã chuyển sang góc nhìn thứ nhất.' : 'Đã chuyển sang góc nhìn từ trên.';
  },
  setSplatMode(mode){
    if(!scene) return 'Cảnh 3D chưa sẵn sàng.';
    scene.setSplatMode(mode);
    syncSplatBtn();
    return `Đã chuyển 3DGS sang ${splatLabels[mode] ?? mode}.`;
  },
  setQuality(q){
    if(!scene) return 'Cảnh 3D chưa sẵn sàng.';
    chooseQuality(q);
    return `Đã chuyển ${qualityName()}.`;
  },
  async setAvatarStyle(style){
    if(!scene) return { ok: false, message: 'Cảnh 3D chưa sẵn sàng.' };
    const res = await scene.setAvatarStyle(style);
    if(res?.message) toast(res.message);
    return res;
  },
  runEmote(name){
    if(!me || !scene) return 'Nhân vật chưa sẵn sàng.';
    if(name === 'stop'){ chooseEmote(null); return 'Đã dừng biểu cảm.'; }
    if(activeVehicle || (!me.seated && Math.abs(me.y - getGroundY(me.x, me.z, me.y)) > 0.1)){
      return 'Đứng trên mặt đất để dùng emote.';
    }
    chooseEmote(name);
    return `Đang chạy biểu cảm: ${name}.`;
  },
  setBike(enabled){
    if(!me) return false;
    const next = Boolean(enabled);
    if(next){
      stopEmote();
      standUpIfSeated();
    }
    setBike(next);
    toast(ridingBike ? 'Đã lấy xe đạp.' : 'Đã cất xe đạp.');
    return ridingBike;
  },
  getBike: () => ridingBike,
  equipItem,
  unequipHeld,
  unequipVehicle,
  unequipAll,
  throwItem,
  setLamboColor,
  getEquipped: () => ({ vehicle: activeVehicle, held: activeHeld, lamboColor }),
  getPosition(){
    const zone = zoneAt(me.x, me.z, me.y);
    const mapTag = `f${zone.floor}_${zone.id.replace(/^f\d_/, '')}`;
    return { x: me.x, y: me.y, z: me.z, floor: zone.floor, map: mapTag, zone: zone.label };
  },
  setWallet(wallet){
    if(!me) return;
    me.wallet = wallet;
    updateTray();
  },
  setNotice(notice){
    snapshot.notice = notice;
    drawRoom();
  },
  openWardrobe(){
    if(!me) return false;
    void studentSetup.then(s => s?.openWardrobe?.());
    return true;
  },
  setHp(hp, maxHp = 100, opts = {}){
    if(!me) return;
    me.hp = hp;
    me.maxHp = maxHp;
    hpSystem?.setHp(hp, maxHp, opts);
  },
  onToggle(open){
    if(open) keys.clear();
  }
});
