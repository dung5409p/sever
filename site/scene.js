import {huntRoomId} from '/campus-games.js';
import {createHuntProps} from '/hunt-props.js';
// =============================================================================
// THPT NGUYỄN TRÃI CAMPUS 3D ENGINE (v9)
// - GPU-Instanced 42 Enterable Classrooms (504 4-seater desks, 42 podiums)
// - 5 Walkable Multi-Floor U-Turn Staircases (Floors 1 - 4) + Smart Cutaway
// - Ultra-Clean PBR + Procedural PMREM Reflections + Mobile Adaptive Quality
// - 4 Playable Sports Minigames + Articulated Student Character
// =============================================================================
import {
  FLOOR_H, stalls, mailSpot, tableSpot,
  yardTrees, backTrees, stageUmbrellas, royalPalms, gate as gateSpot, fountain as fountainSpot, tower as towerSpot, stage as stageSpot, brickYard, classrooms, benches, staircases, seatProfile, findOccupiedSeat,
  campusSpots, worldActions, isGateClosed, setGateClosed, parkingGate, parkingGateBounds, setParkingGateOffset, memorialLayout,
  getGroundY, floorOfY, findRoomAt, getCutaway, sightCut, roofHides, buildingBoxes, free, zoneAt, route
} from '/campus.js';
import {createCharacter, updateCharacter, getAvatarKey, updateCharacterAppearance, sameBuild} from '/character.js';
import {createMixamoMotionSystem} from '/mixamo-retarget.js';
import {createSchoolStaff} from '/school-staff.js';
import {createSportsSystem} from '/sports.js';
import {createSportPoser} from '/sport-pose.js';
import {createAtmosphereSystem} from '/atmosphere.js';
import {createRain} from '/rain-fx.js';
import {createLampField} from '/lamp-field.js';
import {createRearMirror} from '/rear-mirror.js';
import {createGlow,createGlowLights} from '/glow-lights.js';
import {createMaterialSplitter} from '/material-split.js';
import {createCampusShader,chainOnBeforeCompile} from '/campus-shader.js';
import {createRealSky} from '/real-sky.js';
import {createRealWater,createFountainSpray} from '/real-water.js';
import {buildMemorial} from '/memorial.js';
import {createPostFX} from '/postfx.js';
import {installCampusToneMapping} from '/color-grade.js';
import {createCampusAudio} from '/audio3d.js';
import {createSplatLayer} from '/splat-layer.js';
import {createSpecialItemsFactory} from '/special-items.js';
import {createFpvViewmodel} from '/fpv-viewmodel.js';
import {createItemCombat} from '/item-combat.js';
import {createItemDrops} from '/item-drops.js';
import {holdStill} from '/still-nodes.js';
import {createGIVolume} from '/gi-volume.js';
import {createCampusDecals} from '/foliage-aaa.js';
import {createWarmup} from '/warmup.js';
import {createCellCull} from '/cell-cull.js';
import {createFlora} from '/trees-aaa.js';
import {createViewClear} from '/view-clear.js';
import {createTextureBank} from '/texture-bank.js';
import {createModelBank} from '/model-bank.js';
import {asset} from '/asset-url.js';
import {createWorldKit,worldUV} from '/world-kit.js';
import {createCampusFittings} from '/campus-fittings.js';
import {createCampusBuildings} from '/campus-buildings.js';
import {createSignage} from '/campus-signs.js';
import {createProps} from '/props-kit.js';
import {createCampusGrounds,createFlagCloth} from '/campus-grounds.js';
import {createCampusYards} from '/campus-yards.js';
import {createClockTower,createFountain} from '/campus-landmarks.js';
import {createTown} from '/town-aaa.js';
import {createCountry, countryGround} from '/campus-country.js';
import {createVehicles} from '/vehicles.js';
import {guessTier,gpuName,recall,remember} from '/auto-quality.js';
import {stackFloors,ownShells} from '/floor-stack.js';
import {thriftyUniforms} from '/gl-thrift.js';
import {createSportModels} from '/sport-models.js';
import {SANS} from '/type.js';
import {createChalkBoard} from '/chalk-board.js';

// Người thật cao hơn nhân vật hoạt hình: mắt ở góc nhìn thứ nhất nâng thêm bấy nhiêu mét
const EYE = {m:.15, f:.06};

export {
  FLOOR_H, stalls, mailSpot, tableSpot, classrooms, benches,
  campusSpots, worldActions, isGateClosed, setGateClosed,
  getGroundY, floorOfY, findRoomAt, free, zoneAt, route
};

// Màn chờ. app.js gọi trước khi dựng cảnh để trang kịp vẽ nó ra (dựng cảnh chiếm trọn luồng chính vài giây,
// chỉ hoạt ảnh transform chạy ở luồng ghép hình là còn chuyển động); makeScene dùng lại đúng cái đó.
export function campusLoader(root){
  let box=root.querySelector('.campus-loader');
  if(!box){
    box=document.createElement('div');box.className='campus-loader busy';box.setAttribute('role','status');
    box.append(...['b','i','span'].map(tag=>document.createElement(tag)));
    box.firstChild.textContent='Đang dựng khuôn viên';
    root.append(box);
  }
  return box;
}

// Dựng cảnh nặng vài giây: chia thành từng khối, giữa hai khối `breathe` trả luồng chính cho trang
export async function makeScene(T, root, onEvent = () => {}, {breathe = async () => {}} = {}){
  const scene = new T.Scene(); scene.matrixAutoUpdate = false; // gốc cảnh đứng yên: không ép cả cây tính lại mỗi khung
  scene.background = new T.Color(0x6bb8e8);
  scene.fog = new T.FogExp2(0xb4cbdb, 0.00105);

  const mobile=matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints>0 && root.clientWidth<=820;
  // Khử răng cưa của khung vẽ tốn băng thông bộ nhớ: máy lần trước đã phải chạy mức Nhẹ thì thôi
  const renderer = new T.WebGLRenderer({antialias:recall()?.tier!=='low', alpha:false, powerPreference:'high-performance'});
  // Hỏi kết quả từng shader bắt trình duyệt dừng chờ GPU: chỉ cần lúc phát triển
  renderer.debug.checkShaderErrors=/^(localhost|127\.)/.test(location.hostname);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  installCampusToneMapping(T, renderer);
  renderer.toneMappingExposure = 1.24;
  const canvas=renderer.domElement;
  canvas.style.visibility='hidden';
  // Mỗi "kiểu hình" (phim / gọn / trơn / nhẹ) là một bộ shader riêng; bộ nào dịch rồi thì đổi qua lại tức thì
  const readyLooks=new Set();
  let pendingLook='';
  let gpuLost=false,showCanvasAfterDraw=true,warmBusy=false,huntReady=false,hadOverview=false;
  // Chạy thử lúc người chơi còn ở thẻ học sinh: xem rehearse()
  let beat=60;                                  // số khung mỗi giây đang nhắm tới; điện thoại do app.js đặt theo sức máy
  let imagesKept=true,releaseAt=0;           // ảnh gốc còn chiếm RAM: nạp nền xong thì trả
  let sparse=0,built=false,trial=0,trialAt=0,hushed=false,offstage=false,shownAt=Infinity;
  canvas.addEventListener('webglcontextlost',()=>{
    gpuLost=true;showCanvasAfterDraw=true;
    canvas.style.visibility='hidden';
    showLoader('Đang khôi phục hình ảnh');
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    gpuLost=false;
    if(!built)return;
    readyLooks.clear();shadowKey='';
    warmBusy=false;warmup.reset();realSky.reset();rain?.forget();
    for(const rt of envCache.values())rt?.dispose();
    envCache.clear();envRT=null;envPhase='';
    imagesKept=true;void textures.restore();
  });
  // Màn chờ có tiến độ: shader dịch ở luồng nền nên trang vẫn bấm được trong lúc này
  const loader=campusLoader(root),[loaderText,loaderBar,loaderPct]=loader.children;
  const showProgress=k=>{
    const pct=Math.round(k*100)+'%';
    loader.classList.remove('busy');
    loaderPct.textContent=pct;loaderBar.style.setProperty('--k',pct);
  };
  // Lần đầu: một phần ba thanh là dựng hình, còn lại là dịch shader và nạp ảnh
  thriftyUniforms(renderer.getContext());
  const cells=createCellCull(T,renderer,scene,{sun:()=>sun,sink:()=>viewClear.sunk});   // trước warmup: chốt chặn shader đứng ngoài cùng
  const warmup=createWarmup(T,renderer,{budget:()=>offstage?8:24, onProgress:k=>{if(k>0)showProgress(readyLooks.size?k:.34+.66*k);}});
  let steps=0,restAt=0;
  const pause=async()=>{showProgress(Math.min(.34,++steps*.0125));await breathe();restAt=performance.now();};
  const rest=async(slice=70)=>{if(performance.now()-restAt>slice){await breathe();restAt=performance.now();}};      // trong lúc dựng một khối lớn: quá hạn mới nhường
  loader.before(canvas);
  function showLoader(text){
    loaderText.textContent=text;loaderPct.textContent='';loaderBar.style.setProperty('--k','0%');
    loader.className='campus-loader over busy';root.append(loader);
  }
  function dropLoader(){
    if(loader.classList.contains('done'))return;
    loader.classList.add('done');
    setTimeout(()=>{if(loader.classList.contains('done'))loader.remove();},650);
  }

  await pause();
  const campusShader=createCampusShader();
  const giVolume=createGIVolume(T);
  campusShader.setGIVolume(giVolume);
  const giCharStrength={value:1.0};
  const giCharConfig={giVolume,nightUniform:campusShader.getNightUniform(),strengthUniform:giCharStrength};
  scene.userData.campusGIConfig=giCharConfig;
  const realSky=createRealSky(T,scene,{mobile});
  const realWater=createRealWater(T,renderer,scene,realSky.lighting);
  let lastPuddleMirror=null;
  let rain=null, rainShown=false, rearMirror=null;
  realWater.setPuddleExclude(capturing=>{
    if(rain){if(capturing){rainShown=rain.group.visible;rain.group.visible=false;}else rain.group.visible=rainShown;}
    campusShader.setPuddleMirror(capturing?null:lastPuddleMirror);
    buildings.parkInteriors(capturing);
  });
  await pause();
  const postfx=createPostFX(T,renderer,scene);
  const audio=createCampusAudio();
  warmup.guard(scene,o=>postfx.compileObject(o,camera));
  const splatLayer=createSplatLayer(T,renderer,scene);
  const specialFactory=createSpecialItemsFactory(T,{later:warmup.later});
  // Tay và vật phẩm góc nhìn thứ nhất dựng khá lâu: để dành tới lúc rảnh, hoặc lúc người chơi đổi sang góc nhìn đó
  let fpvReal=null,fpvAspect=1;
  const fpvViewmodel=new Proxy({},{get(_,name){
    if(!fpvReal){
      if(name==='setAspect')return value=>{fpvAspect=value;};
      if(!first && !/^(get|prepare)/.test(name))return ()=>{};
      fpvReal=createFpvViewmodel(T,specialFactory,{racket:sportModels.racket});fpvReal.setAspect(fpvAspect);
      const {scene:own,camera:eye}=fpvReal.getOverlay();
      lampField.inEyeSpace(own,eyes);
      warmup.guard(own,o=>renderer.compile(o,eye,own));
    }
    return fpvReal[name];
  }});
  let mixamoSystem=null;                     // hai mẫu Mixamo nặng, ai gõ lệnh đổi kiểu mới tải
  const mixamoMotion=createMixamoMotionSystem(T);
  let avatarStyle='classic';
  void mixamoMotion.init().then(res=>{
    onEvent({type:'mixamo-status',status:mixamoMotion.getStatus(),result:res});
  });
  // Bác bảo vệ, chú giữ xe, cô chú căng tin: cùng khung nhân vật với học sinh
  const staff=createSchoolStaff(T,{scene,gi:giCharConfig,motion:mixamoMotion});
  await pause();
  let splatWanted='off';
  let splatLoadPromise=null;
  function ensureSplatLoaded(){
    if(splatLoadPromise)return splatLoadPromise;
    splatLoadPromise=splatLayer.load(asset('/assets/splats/campus.splat'),asset('/assets/splats/campus.json'))
      .then(st=>{
        if(st?.loaded){
          splatLayer.setMode(quality==='low'?'off':splatWanted);
          onEvent({type:'splat-status',status:st});
        }
        return st;
      }).catch(()=>({loaded:false}));
    return splatLoadPromise;
  }
  let shaderEnabled=true;
  try{shaderEnabled=localStorage.getItem('campus-shader')!=='off';}catch{}
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 1);

  let camera = new T.OrthographicCamera(-20, 20, 15, -15, 0.1, 340);
  const overhead = camera;
  const eyes = new T.PerspectiveCamera(60, 1, 0.08, 460);
  overhead.userData.role = eyes.userData.role = 'main';      // hai góc nhìn không bao giờ cùng vẽ một khung: chung một bản rút gọn
  // Điện thoại cầm dọc nhìn thấy cả một dải phố dài nên nhân vật bé tí: vào game gần hơn, chụm hai ngón vẫn lùi ra được
  let angle = 0.28, targetAngle = angle, zoom = mobile && innerHeight > innerWidth * 1.2 ? 0.60 : 1.0, targetZoom = zoom;
  let povZoom=1, targetPovZoom=1;
  let first = false, pitch = 0;
  let targetEyesFov = 60, zoomSwitchLockUntil = 0;

  // =========================================================================
  // 1. ÁNH SÁNG NẮNG SÁNG TƯƠNG PHẢN CAO, SKY DOME TRỜI XANH & PMREM PBR THẬT
  // (Giảm ambient/sương mù trắng đục -> bóng đổ sâu, màu gạch đỏ/tường vàng/cây xanh cực rực & thật!)
  // =========================================================================
  const hemi = new T.HemisphereLight(0x88c8f7, 0x6b4532, 0.56);
  const sun = new T.DirectionalLight(0xffe8c2, 2.85);
  sun.position.set(36, 44, 30);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left:-52, right:52, top:52, bottom:-52, near:4, far:165});
  sun.shadow.normalBias = 0.024;
  sun.shadow.bias = -0.00018;
  sun.shadow.radius = 2.2;
  const fillLight = new T.DirectionalLight(0x5c96cc, 0.24);
  fillLight.position.set(-30, 20, -24);
  scene.add(hemi, sun, sun.target, fillLight);
  postfx.setConfig({sunShadow:sun.shadow});
  // Ánh sáng tại chỗ người chơi đứng, cho lớp tay cầm góc nhìn thứ nhất
  const handLight={sun,hemi,fill:fillLight,eyes,environment:null,environmentIntensity:0,shade:0,covered:0,used:false,at:-1,bounce:new T.Color(1,1,1)};
  const _handAt=new T.Vector3(),_toSun=new T.Vector3();

  function makeCanvasTex(w, h, draw, repeatX = 1, repeatY = 1, isColor = true){
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d', {willReadFrequently:true}), w, h);
    const tex = new T.CanvasTexture(c);
    if(isColor) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = mobile ? Math.min(6, maxAniso) : maxAniso;
    if(repeatX !== 1 || repeatY !== 1){
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  }

  const textures = createTextureBank(T, {aniso: mobile ? Math.min(4, maxAniso) : maxAniso});
  const applyPBRSet = textures.apply;
  const itemCombat=createItemCombat(T,scene,{
    textures, mobile,
    triggerAudio: name => audio.trigger(name),
    onHit: info => {
      onEvent({ type: 'combat-hit', ...info });
      if(info.kind === 'ak47' && info.hitPlayerId){
        onEvent({ type: 'ak-hit-player', targetId: info.hitPlayerId, damage: 18, hitPoint: info.hitPoint });
      }
    },
    onExplosion: info => {
      onEvent({
        type: 'tank-explosion',
        pos: info.pos,
        radius: info.radius ?? 5.5,
        shooterId: info.shooterId ?? null,
        remote: Boolean(info.remote)
      });
    }
  });
  const models = createModelBank(T);

  // Dynamic PMREM Environment Maps per time-of-day phase (morning/noon/sunset/night)
  const envCache = new Map();
  let envPhase = '', envRT = null;
  const envPalettes = {
    morning: ['#2a74c4','#68b4e6','#f3d5ad','#c8a983','#5e6b4f', 0.28, 0.44, 'rgba(255,240,205,0.92)'],
    noon:    ['#1663b5','#2d93d6','#8ec9eb','#e8e2d2','#5d7a52', 0.56, 0.26, 'rgba(255,253,240,0.95)'],
    sunset:  ['#213466','#a95544','#f59b52','#8c6352','#383938', 0.78, 0.46, 'rgba(255,190,115,0.95)'],
    night:   ['#060d1e','#0f1c38','#1c2c4a','#161e30','#0c121e', 0.25, 0.22, 'rgba(185,212,255,0.55)']
  };
  function getEnvRT(phase){
    const key = envPalettes[phase] ? phase : 'noon';
    if(envCache.has(key)) return envCache.get(key);
    try{
      const [c0,c1,c2,c3,c4,sx,sy,sunCol] = envPalettes[key];
      const tex = makeCanvasTex(mobile ? 128 : 256, mobile ? 64 : 128, (ctx, w, h)=>{
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0.00, c0);
        grad.addColorStop(0.26, c1);
        grad.addColorStop(0.49, c2);
        grad.addColorStop(0.56, c3);
        grad.addColorStop(1.00, c4);
        ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
        const sg = ctx.createRadialGradient(w*sx, h*sy, 2, w*sx, h*sy, w*0.28);
        sg.addColorStop(0.0, sunCol);
        sg.addColorStop(0.35, sunCol.replace(/[\d.]+\)$/, '0.28)'));
        sg.addColorStop(1.0, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
      });
      const pmrem = new T.PMREMGenerator(renderer);
      const rt = pmrem.fromEquirectangular(tex);
      tex.dispose();
      pmrem.dispose();
      envCache.set(key, rt);
      return rt;
    }catch{ return null; }
  }
  const gpu=gpuName(renderer.getContext()), saved=recall(gpu);
  let autoQuality=saved?.auto??true, quality=saved?.tier??guessTier(gpu,mobile), resolutionScale=1;
  let campusDecals = null;
  let lastSplatOnly = false;
  function updateEnvironmentPhase(phase){
    if(quality === 'low'){ scene.environment = null; return; }
    if(phase === envPhase && envRT && scene.environment === envRT.texture) return;
    envPhase = phase;
    envRT = getEnvRT(phase);
    scene.environment = envRT?.texture ?? null;
  }
  scene.environmentIntensity = 0.44;
  // Mức Nhẹ không có ảnh môi trường nên kim loại thành đen thui: hạ độ kim loại xuống, lên mức khác thì trả lại
  const fullMetal=new Map();let dullAt=-Infinity;
  function dullMetals(on,t){
    if(!on){
      if(fullMetal.size){for(const [m,v] of fullMetal)m.metalness=v;fullMetal.clear();dullAt=-Infinity;}
      return;
    }
    if(t<dullAt)return;
    dullAt=t+3;
    for(const root of [scene,fpvReal?.getOverlay().scene])root?.traverse(o=>{
      if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m.metalness>.3&&!fullMetal.has(m)){fullMetal.set(m,m.metalness);m.metalness*=.26;}
    });
  }

  let viewportDirty=true,layoutDirty=true,viewWidth=0,viewHeight=0;
  let bufferWidth=0,bufferHeight=0,bufferRatio=0;
  let lastShadow=-Infinity,shadowKey='',sightKey='';
  const shadowFocus=new T.Vector3(Infinity,0,0);
  const exposedFloors={};                    // tòa nhà → số tầng còn dựng, 9 là nguyên vẹn
  const _sunOffset=new T.Vector3(), _sunDir=new T.Vector3(), _lightRight=new T.Vector3(), _lightUp=new T.Vector3(), _shadowFocusPos=new T.Vector3();
  function pixelRatioFor(w,h){
    const ceiling=quality==='ultra'?(mobile?1.75:1.5):quality==='high'?(mobile?1.65:1.5):quality==='medium'?(mobile?1.36:1):.85;
    const pixels=mobile?(quality==='ultra'?1100000:quality==='high'?840000:quality==='medium'?560000:195000)
      :(quality==='ultra'?4500000:quality==='high'?1600000:quality==='medium'?720000:430000);
    const limit=Math.sqrt(pixels/Math.max(1,w*h));
    return Math.max(.45,Math.min(devicePixelRatio,Math.min(ceiling,limit)*resolutionScale));
  }
  const lowerHalf=()=>quality==='medium'||quality==='low';
  function setQuality(q){
    quality=q;
    resolutionScale=1;
    const shadowSide=q==='ultra'?(mobile?1024:4096):q==='high'?(mobile?1024:2048):768;
    renderer.shadowMap.enabled=q!=='low';
    renderer.shadowMap.autoUpdate=(q==='ultra'||q==='high')&&!mobile;
    if(sun.shadow.mapSize.x!==shadowSide){
      sun.shadow.mapSize.set(shadowSide,shadowSide);
      sun.shadow.map?.dispose();sun.shadow.map=null;
    }
    const radius=(q==='ultra'||q==='high')?52:32;
    Object.assign(sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
    sun.shadow.camera.updateProjectionMatrix();
    lastShadow=-Infinity;shadowKey='';
    scene.environment=q==='low'?null:(envRT?.texture??null);
    if(campusDecals)campusDecals.setVisible(q!=='low'&&!lastSplatOnly);
    if(splatLayer.getStatus().loaded){
      splatLayer.setMode(q==='low'?'off':splatWanted);
    }else if(!mobile && q!=='low' && splatWanted!=='off'){
      void ensureSplatLoaded();
    }
    viewportDirty=true;
  }
  setQuality(quality);

  // =========================================================================
  // 2. VẬT LIỆU PBR CHÂN THỰC & HELPER DỰNG HÌNH
  // =========================================================================
  const mats = new Map(), geometries = new Map();
  function mat(color, extra){
    const key = extra ? color + JSON.stringify(extra) : color;
    if(!mats.has(key)) mats.set(key, new T.MeshStandardMaterial({color, roughness:0.84, ...(extra??{})}));
    return mats.get(key);
  }
  function mesh(key, geometry, material, x, y, z, parent = scene, shadow = true){
    if(!geometries.has(key)) geometries.set(key, geometry());
    const m = new T.Mesh(geometries.get(key), typeof material === 'number' ? mat(material) : material);
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m); return m;
  }
  function box(w,h,d,material,x,y,z,parent=scene,shadow=true){
    return mesh('b'+[w,h,d], ()=>new T.BoxGeometry(w,h,d), material, x, y, z, parent, shadow);
  }
  function sphere(r,material,x,y,z,parent=scene,shadow=true){
    return mesh('s'+r, ()=>new T.SphereGeometry(r,12,9), material, x, y, z, parent, shadow);
  }
  function cyl(r,h,material,x,y,z,parent=scene,shadow=true){
    return mesh('c'+[r,h], ()=>new T.CylinderGeometry(r,r,h,14), material, x, y, z, parent, shadow);
  }
  await pause();
  const viewClear = createViewClear(T); // hạ nhà phố, mở tán lá khi chúng che mất nhân vật
  const world = createWorldKit(T, specialFactory.models.forge, {
    clear: viewClear, night: campusShader.getNightUniform(), finish: m => campusShader.apply(m, 'glazed')
  });
  const signage = createSignage(T, world, {aniso: maxAniso});
  const sign = (words, w, h, x, y, z, parent = scene, bg, ink, rotY = 0, opts) => signage.sign(words, w, h, x, y, z, parent, bg, ink, rotY, opts);

  // Vật liệu kiến trúc: ảnh PBR thật, vân tính theo mét ngoài đời nên không bị kéo giãn
  const surface = (name, kind, tile, set = {}, params = {}) => {
    const m = new T.MeshStandardMaterial(params);
    m.name = name;
    campusShader.apply(m, kind);
    if(tile) worldUV(m, tile);
    return applyPBRSet(m, set.tex ?? name, set);
  };
  const wallCreamMat     = surface('plaster_cream',  'plaster',  {u:.40}, {normalScale:.55});
  wallCreamMat.color.setRGB(1.16, 1.46, 2.15);   // ngả kem sáng như tường thật, ảnh gốc hơi nâu
  const roomWallMat      = surface('room_plaster',   'plaster',  {u:.40}, {tex:'plaster_cream', normalScale:.40, albedo:false}, {color:0xfff4da});
  const roomFloorMat     = surface('floor_tile',     'glazed',   {u:.625}, {normalScale:.55, roughness:.92});
  const terrazzoMat      = surface('terrazzo',       'glazed',   {u:1.35}, {normalScale:.35, roughness:1.0});
  const pillarRedMat     = surface('pillar_red',     'plaster',  {u:.45}, {normalScale:.45});
  pillarRedMat.color.setRGB(.86, 1.42, 1.30);    // đỏ nâu đất nung
  const concreteWhiteMat = surface('concrete_white', 'concrete', {u:.36}, {normalScale:.60});
  const plinthMat        = surface('plinth',         'concrete', {u:.50}, {tex:'concrete_white', normalScale:.9, tint:0xa59d8f});
  const woodDeskMat      = surface('wood_varnish',   'wood',     null,    {normalScale:.35, roughness:.85});
  const greenWoodMat     = surface('green_wood',     'wood',     null,    {tex:'wood_varnish', normalScale:.16, roughness:1.2, albedo:false}, {color:0x2a5b48});
  const deskFrameMat     = new T.MeshStandardMaterial({color:0x2f3b45, metalness:0.55, roughness:0.45});
  // Kính thật: nhìn xuyên vào lớp, mép kính phản chiếu trời, ban đêm hắt ánh đèn trong phòng
  const windowGlassMat   = new T.MeshPhysicalMaterial({
    color:0x9db9b6, roughness:.06, metalness:0, transparent:true, opacity:.27, depthWrite:false, side:T.DoubleSide,
    emissive:0xffcf8c, emissiveIntensity:0, envMapIntensity:1.7, specularIntensity:1
  });
  chainOnBeforeCompile(windowGlassMat, 'window-glass-v2', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `float wgF = pow(clamp(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 0.0, 1.0), 3.0);
diffuseColor.a = clamp(mix(diffuseColor.a, 0.88, wgF), 0.0, 1.0);
// Đứng sát cửa sổ ban đêm phải nhìn được vào trong lớp: ánh đèn trên mặt kính chỉ đậm khi ở xa
outgoingLight -= totalEmissiveRadiance * .86 * (1. - smoothstep(3., 18., length(vViewPosition)));
#include <opaque_fragment>`);
  });
  viewClear.sinkable(windowGlassMat);
  // Bóng tuýp: nửa trái ảnh là ống sáng, nửa phải là chao đèn
  const lampMask = makeCanvasTex(2, 1, ctx => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillRect(1, 0, 1, 1); });
  lampMask.magFilter = lampMask.minFilter = T.NearestFilter; lampMask.generateMipmaps = false;
  const classroomLampMat = new T.MeshStandardMaterial({color:0xf2f4f8, emissive:0xfff2cf, emissiveMap:lampMask, emissiveIntensity:0, roughness:.3});
  // Bảng xanh còn vệt lau phấn
  const boardGreenMat = new T.MeshStandardMaterial({roughness:.86, map:makeCanvasTex(512, 200, (ctx, w, h)=>{
    ctx.fillStyle = '#2f6450'; ctx.fillRect(0, 0, w, h);
    let s = 77; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    ctx.lineCap = 'round';
    for(let i = 0; i < 46; i++){
      const x = r()*w, y = r()*h, l = 40 + r()*120, a = (r() - .5) * .5;
      ctx.strokeStyle = `rgba(215,232,222,${(.012 + r()*.028).toFixed(3)})`; ctx.lineWidth = 12 + r()*20;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + l*.5, y + a*l + 12*(r() - .5), x + l, y + a*l); ctx.stroke();
    }
    for(let i = 0; i < 700; i++){ ctx.fillStyle = `rgba(240,248,242,${(r()*.07).toFixed(3)})`; ctx.fillRect(r()*w, r()*h, 1 + r()*2, 1); }
  })});

  await pause();
  const goldTrimMat      = new T.MeshStandardMaterial({color:0xd8a852, metalness:0.86, roughness:0.20});
  const steelMat         = new T.MeshPhysicalMaterial({color:0xd8dfe6, metalness:0.90, roughness:0.18, clearcoat:0.55, clearcoatRoughness:0.14, reflectivity:0.92});
  const railSteelMat     = new T.MeshStandardMaterial({color:0xc3cad0, metalness:.88, roughness:.30});
  const brickBorderMat   = new T.MeshStandardMaterial({
    map: makeCanvasTex(256, 256, (ctx, w, h)=>{
      ctx.fillStyle = '#5e3226'; ctx.fillRect(0, 0, w, h);
      const cols = 8, rows = 4, cw = w/cols, rh = h/rows;
      for(let r = 0; r < rows; r++) for(let c = 0; c < cols; c++){
        const ox = (r % 2) * (cw * 0.5);
        const shade = ((r*17 + c*31) % 7) - 3;
        ctx.fillStyle = `rgb(${168+shade*6},${78+shade*4},${52+shade*3})`;
        ctx.fillRect((c*cw + ox) % w + 2, r*rh + 2, cw - 4, rh - 4);
      }
    }, 3, 1), roughness:0.86
  });
  // Granit: nền sẫm, hạt khoáng ba cỡ, vảy mica sáng; lặp liền mạch 0,85 m
  const graniteTex = (base, grains, seed) => {
    const N=512, tex=makeCanvasTex(N, N, ctx=>{
      ctx.fillStyle=base;ctx.fillRect(0,0,N,N);
      let k=seed;const rnd=()=>(k=(k*16807)%2147483647)/2147483647;
      for(const [color,count,size] of grains){
        ctx.fillStyle=color;
        for(let i=0;i<count;i++){
          const x=rnd()*N,y=rnd()*N,r=size*(.45+rnd()),q=r*(.5+rnd()*.7),a=rnd()*3.14;
          for(const dx of x<9?[0,N]:x>N-9?[0,-N]:[0])for(const dy of y<9?[0,N]:y>N-9?[0,-N]:[0]){
            ctx.beginPath();ctx.ellipse(x+dx,y+dy,r,q,a,0,6.3);ctx.fill();
          }
        }
      }
    },1,1);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;return tex;
  };
  const graniteMat = (tex, roughness, name) => {
    const m=worldUV(new T.MeshStandardMaterial({map:tex, roughness, metalness:0}),{u:1.7});
    m.name=name;return m;
  };
  const blackGranite     = graniteTex('#17191d',[['#0b0c0e',2600,3.2],['#2b2f36',2400,2.4],['#454b55',900,1.6],['#8d97a6',260,1.0],['#c9d2de',70,.8]],11);
  const darkGraniteMat   = graniteMat(blackGranite,.20,'granite_black');
  await pause();
  const flamedGraniteMat = graniteMat(graniteTex('#53565b',[['#3a3d42',3000,3.0],['#6d7177',2800,2.4],['#8f9398',1100,1.8],['#26282c',900,1.7],['#c3c6ca',200,1.1]],23),.66,'granite_flamed');
  const rubyGraniteMat   = graniteMat(graniteTex('#642a22',[['#421713',2600,3.4],['#7f3a2e',2600,2.8],['#a45a48',800,1.9],['#1d0c0a',900,1.8],['#c98a76',120,1.1]],37),.24,'granite_ruby');

  await pause();
  // 5) Ngói đỏ 4 mái (đỏ gạch rực rỡ chuẩn ảnh thật + phiên bản rêu phong cho dãy cánh trái!)
  function makeTileRoofMat(weathered = false){
    const cTex = makeCanvasTex(512, 512, (ctx, w, h)=>{
      ctx.fillStyle = weathered ? '#8f3020' : '#b83c24'; ctx.fillRect(0,0,w,h);
      const cols = 20, rows = 10, cw = w/cols, rh = h/rows;
      for(let r = 0; r < rows; r++){
        for(let c = 0; c < cols; c++){
          const hash = ((r*19 + c*37) % 9) - 4;
          const darkMoss = weathered && ((r*11 + c*7) % 13 < 5);
          const R = darkMoss ? 92 + hash*4 : (weathered ? 168 : 192) + hash*5;
          const G = darkMoss ? 42 + hash*2 : (weathered ? 56 : 62) + hash*3;
          const B = darkMoss ? 35 + hash*2 : (weathered ? 38 : 38) + hash*2;
          ctx.fillStyle = `rgb(${R},${G},${B})`;
          ctx.fillRect(c*cw, r*rh, cw, rh);
          const g = ctx.createLinearGradient(c*cw, 0, (c+1)*cw, 0);
          g.addColorStop(0, 'rgba(42,10,5,0.48)');
          g.addColorStop(0.42, 'rgba(255,185,140,0.18)');
          g.addColorStop(1, 'rgba(35,8,4,0.52)');
          ctx.fillStyle = g; ctx.fillRect(c*cw, r*rh, cw, rh);
          ctx.fillStyle = 'rgba(28,7,4,0.58)'; ctx.fillRect(c*cw, (r+1)*rh - 4, cw, 4);
        }
      }
      if(weathered){
        // Vệt ngói sẫm màu thời gian đặc trưng trên mái dãy cánh trái (ảnh bên trái trường!)
        for(let i = 0; i < 16; i++){
          const mx = (i*97)%w, my = (i*61)%h, mr = 35 + (i*29)%55;
          const mg = ctx.createRadialGradient(mx, my, 4, mx, my, mr);
          mg.addColorStop(0, 'rgba(48,22,18,0.48)'); mg.addColorStop(1, 'rgba(48,22,18,0)');
          ctx.fillStyle = mg; ctx.fillRect(mx-mr, my-mr, mr*2, mr*2);
        }
      }
    });
    cTex.wrapS = cTex.wrapT = T.RepeatWrapping;
    return cTex;
  }
  const tileBumpTex = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.fillStyle = '#808080'; ctx.fillRect(0,0,w,h);
    const cols = 16, rows = 8, cw = w/cols, rh = h/rows;
    for(let r = 0; r < rows; r++) for(let c = 0; c < cols; c++){
      const g = ctx.createLinearGradient(c*cw, 0, (c+1)*cw, 0);
      g.addColorStop(0, '#222222'); g.addColorStop(0.5, '#f0f0f0'); g.addColorStop(1, '#222222');
      ctx.fillStyle = g; ctx.fillRect(c*cw, r*rh, cw, rh - 2);
      ctx.fillStyle = '#0e0e0e'; ctx.fillRect(c*cw, (r+1)*rh - 3, cw, 3);
    }
  }, 1, 1, false);
  tileBumpTex.wrapS = tileBumpTex.wrapT = T.RepeatWrapping;
  const tileRoofMat = new T.MeshStandardMaterial({map:makeTileRoofMat(false), bumpMap:tileBumpTex, bumpScale:0.15, roughness:0.74, metalness:0.04});
  const weatheredTileRoofMat = new T.MeshStandardMaterial({map:makeTileRoofMat(true), bumpMap:tileBumpTex, bumpScale:0.16, roughness:0.84, metalness:0.03});

  await pause();
  // 6) Gạch đỏ lát sân chính (màu đỏ gạch nung ấm đậm + mạch vữa rõ + biến thiên sáng tối như ảnh thật!)
  const yardBrickColor = makeCanvasTex(512, 512, (ctx, w, h)=>{
    ctx.fillStyle = '#70352d'; ctx.fillRect(0,0,w,h);
    const n = 8, s = w / n;
    for(let r = 0; r < n; r++) for(let c = 0; c < n; c++){
      const v = ((r*23 + c*37) % 9) - 4;
      ctx.fillStyle = `rgb(${178+v*5},${84+v*3},${70+v*2})`;
      ctx.fillRect(c*s+2, r*s+2, s-4, s-4);
      ctx.strokeStyle = 'rgba(255,210,190,0.09)'; ctx.lineWidth = 1;
      ctx.strokeRect(c*s+5, r*s+5, s-10, s-10);
    }
    // Loang nắng / bụi nhẹ tạo cảm giác mặt sân thật ngoài đời
    for(let i = 0; i < 18; i++){
      const px = (i*113)%w, py = (i*79)%h, pr = 36 + (i*19)%56;
      const pg = ctx.createRadialGradient(px, py, 4, px, py, pr);
      pg.addColorStop(0, i%2 ? 'rgba(95,40,34,0.12)' : 'rgba(235,158,136,0.11)');
      pg.addColorStop(1, 'rgba(178,84,70,0)');
      ctx.fillStyle = pg; ctx.fillRect(px-pr, py-pr, pr*2, pr*2);
    }
    for(let i = 0; i < 2400; i++){
      ctx.fillStyle = i % 2 ? 'rgba(55,20,16,0.08)' : 'rgba(255,220,200,0.06)';
      ctx.fillRect((i*89)%w, (i*47)%h, 2, 2);
    }
  }, 14, 13);
  const yardBrickBump = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.fillStyle = '#181818'; ctx.fillRect(0,0,w,h);
    const n = 8, s = w / n;
    ctx.fillStyle = '#dcdcdc';
    for(let r = 0; r < n; r++) for(let c = 0; c < n; c++) ctx.fillRect(c*s+2, r*s+2, s-4, s-4);
  }, 14, 13, false);
  const redBrickMat = new T.MeshPhysicalMaterial({
    map:yardBrickColor, bumpMap:yardBrickBump, bumpScale:0.055,
    roughness:0.95, clearcoat:0.0, clearcoatRoughness:0.10, reflectivity:0.85
  });

  await pause();
  // Vỏ cây + toàn bộ cây xanh (trees-aaa.js)
  const barkMat = applyPBRSet(new T.MeshStandardMaterial({name:'bark'}), 'bark', {normalScale:1.1});
  const foliageWindTime = {value: 0};
  const foliageSunDir = { value: new T.Vector3(0.45, 0.72, 0.52).normalize() };
  const foliageSunColor = { value: new T.Color(0xfff1d0) };
  const foliageNight = campusShader.getNightUniform();
  const flora = createFlora(T, world, {
    textures, bark:barkMat, windTime:foliageWindTime, sunDir:foliageSunDir, sunColor:foliageSunColor, night:foliageNight, clear:viewClear, mobile
  });

  // =========================================================================
  // 3. HỆ THỐNG NHÓM TẦNG & CẮT MÁI THÔNG MINH (CUTAWAY) CHO SÁU DÃY NHÀ
  // =========================================================================
  const preWorldObjects = new Set(scene.children);
  const buildingLayers = {
  };
  for(const [name, box] of Object.entries(buildingBoxes)) buildingLayers[name] = {floors:Array.from({length:box[4]}, () => new T.Group()), roof:new T.Group()};
  for(const b of Object.values(buildingLayers)){
    b.floors.forEach(fg => scene.add(fg));
    scene.add(b.roof);
  }

  // Mái ngói 4 mái (Hip Roof) chuẩn hình học gắn trực tiếp vào group roof của từng tòa nhà
  const roofTrims = new Map();
  function buildHipRoof(w, h, d, cx, baseY, cz, parent, overhang = 0.62, roofMat = tileRoofMat){
    const g = new T.Group(); g.position.set(cx, baseY, cz); parent.add(g);
    box(w + overhang*1.6, 0.24, d + overhang*1.6, concreteWhiteMat, 0, -0.12, 0, g, true);
    box(w + overhang*1.1, 0.22, d + overhang*1.1, wallCreamMat,     0, -0.34, 0, g, false);

    const hw = w/2 + overhang, hd = d/2 + overhang;
    const pos = [], uvs = [], ts = 0.42;
    const addTri = (p0,p1,p2,u0,v0,u1,v1,u2,v2) => { pos.push(...p0,...p1,...p2); uvs.push(u0,v0,u1,v1,u2,v2); };

    if(w >= d){
      const rx = Math.max(0.2, hw - hd * 0.9), sl = Math.hypot(hd, h), hs = Math.hypot(hw - rx, h);
      const A=[-hw,0,hd], B=[hw,0,hd], C=[hw,0,-hd], D=[-hw,0,-hd], R1=[-rx,h,0], R2=[rx,h,0];
      addTri(A,B,R2,-hw*ts,0,hw*ts,0,rx*ts,sl*ts); addTri(A,R2,R1,-hw*ts,0,rx*ts,sl*ts,-rx*ts,sl*ts);
      addTri(C,D,R1,hw*ts,0,-hw*ts,0,-rx*ts,sl*ts); addTri(C,R1,R2,hw*ts,0,-rx*ts,sl*ts,rx*ts,sl*ts);
      addTri(B,C,R2,-hd*ts,0,hd*ts,0,0,hs*ts); addTri(D,A,R1,-hd*ts,0,hd*ts,0,0,hs*ts);
    } else {
      const rz = Math.max(0.2, hd - hw * 0.9), sl = Math.hypot(hw, h), hs = Math.hypot(hd - rz, h);
      const A=[-hw,0,hd], B=[hw,0,hd], C=[hw,0,-hd], D=[-hw,0,-hd], R1=[0,h,rz], R2=[0,h,-rz];
      addTri(B,C,R2,-hd*ts,0,hd*ts,0,rz*ts,sl*ts); addTri(B,R2,R1,-hd*ts,0,rz*ts,sl*ts,-rz*ts,sl*ts);
      addTri(D,A,R1,-hd*ts,0,hd*ts,0,rz*ts,sl*ts); addTri(D,R1,R2,-hd*ts,0,rz*ts,sl*ts,-rz*ts,sl*ts);
      addTri(A,B,R1,-hw*ts,0,hw*ts,0,0,hs*ts); addTri(C,D,R2,-hw*ts,0,hw*ts,0,0,hs*ts);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, roofMat);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
    // Gờ nóc, gờ mái chéo và máng nước chạy quanh diềm
    if(!roofTrims.has(parent)) roofTrims.set(parent, world.Batch('roof_trim'));
    const trim = roofTrims.get(parent), at = (x, y, z) => [cx + x, baseY + y, cz + z];
    const ridge = w >= d ? Math.max(.2, hw - hd*.9) : Math.max(.2, hd - hw*.9);
    const R1 = w >= d ? at(-ridge, h, 0) : at(0, h, ridge), R2 = w >= d ? at(ridge, h, 0) : at(0, h, -ridge);
    const hips = w >= d ? [[-hw,hd,R1],[-hw,-hd,R1],[hw,hd,R2],[hw,-hd,R2]] : [[-hw,hd,R1],[hw,hd,R1],[-hw,-hd,R2],[hw,-hd,R2]];
    for(const [hx, hz, r] of hips) trim.rod(at(hx, .02, hz), r, .095, 0x93382a, {n:7, rough:.8});
    trim.rod(R1, R2, .13, 0x93382a, {n:8, rough:.8});
    for(const r of [R1, R2]) trim.ball(.15, 0x93382a, ...r, {rough:.8});
    for(const [a, b] of [[at(-hw,-.03,hd),at(hw,-.03,hd)],[at(-hw,-.03,-hd),at(hw,-.03,-hd)],[at(-hw,-.03,-hd),at(-hw,-.03,hd)],[at(hw,-.03,-hd),at(hw,-.03,hd)]])
      trim.rod(a, b, .07, 0xd8d3c6, {n:7, rough:.5});
    return g;
  }

  // =========================================================================
  // 4. NỀN ĐẤT, ĐƯỜNG PHỐ, SÂN CHÍNH GẠCH ĐỎ, SÂN BÓNG ĐÁ & SÂN SAU THỂ THAO
  // =========================================================================
  await pause();
  // Đồng cỏ quanh trường; ra xa tự chia thửa ruộng nhiều màu (countryGround)
  const riceFieldMat = new T.MeshStandardMaterial({roughness:0.95});
  box(760, 0.6, 760, riceFieldMat, 0, -0.35, -50, scene, false);

  // Đường nhựa ngoài cổng trường tông xanh-xám đá đậm (MeshPhysicalMaterial cho phản chiếu mưa!)
  const asphaltMat = new T.MeshPhysicalMaterial({
    map: makeCanvasTex(256, 256, (ctx, w, h)=>{
      ctx.fillStyle = '#4c4d4f'; ctx.fillRect(0,0,w,h);
      ctx.fillStyle = 'rgba(26,35,44,0.22)'; ctx.fillRect(0, 62, w, 34); ctx.fillRect(0, 160, w, 34);
      for(let i = 0; i < 2400; i++){
        ctx.fillStyle = i%2 ? 'rgba(210,225,238,0.06)' : 'rgba(18,24,30,0.11)';
        ctx.fillRect((i*41)%w, (i*67)%h, 2, 2);
      }
    }, 26, 2), roughness:0.95, clearcoat:0.0, clearcoatRoughness:0.12
  });
  box(320, 0.08, 14, asphaltMat, 0, -0.02, 46.5, scene, false);

  // Nền bê tông xám-xanh bao quanh sân chính & đường nội bộ lán xe (chuẩn độ tương phản ảnh flycam!)
  const concreteGroundMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(512, 512, (ctx, w, h)=>{
      ctx.fillStyle = '#a19c91'; ctx.fillRect(0,0,w,h);
      ctx.strokeStyle = 'rgba(42,52,62,0.24)'; ctx.lineWidth = 2;
      for(let i = 0; i < w; i += 128){ ctx.strokeRect(i, 0, 128, h); ctx.strokeRect(0, i, w, 128); }
      for(let i = 0; i < 24; i++){
        const px = (i*139)%w, py = (i*83)%h, pr = 38 + (i*31)%65;
        const g = ctx.createRadialGradient(px, py, 4, px, py, pr);
        g.addColorStop(0, i%2 ? 'rgba(196,190,176,0.20)' : 'rgba(84,78,70,0.16)');
        g.addColorStop(1, 'rgba(161,156,145,0)');
        ctx.fillStyle = g; ctx.fillRect(px-pr, py-pr, pr*2, pr*2);
      }
      for(let i = 0; i < 2400; i++){
        ctx.fillStyle = i%2 ? 'rgba(255,255,255,0.04)' : 'rgba(26,34,42,0.07)';
        ctx.fillRect((i*73)%w, (i*31)%h, 2, 2);
      }
    }, 12, 18), roughness:0.92
  });
  box(131.4, 0.09, 198, concreteGroundMat, 13.6, -0.04, -46.9, scene, false);

  await pause();
  // Sân sau bê tông cũ có vết loang ẩm tự nhiên giống hệt ảnh "sân sau của trường_2.jpg"!
  const backyardConcreteMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(512, 512, (ctx, w, h)=>{
      ctx.fillStyle = '#aaa598'; ctx.fillRect(0,0,w,h);
      for(let i = 0; i < 34; i++){
        const px = (i*127)%w, py = (i*73)%h, pr = 34 + (i*41)%85;
        const g = ctx.createRadialGradient(px, py, 5, px, py, pr);
        g.addColorStop(0, i%3===0 ? 'rgba(204,199,186,0.34)' : 'rgba(96,90,80,0.24)');
        g.addColorStop(1, 'rgba(170,165,152,0)');
        ctx.fillStyle = g; ctx.fillRect(px-pr, py-pr, pr*2, pr*2);
      }
      ctx.strokeStyle = 'rgba(54,64,74,0.22)'; ctx.lineWidth = 2;
      for(let i = 0; i < w; i += 128){ ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(w,i); ctx.stroke(); }
    }, 4, 4), roughness:0.93
  });
  box(60, 0.06, 67.4, backyardConcreteMat, .7, -0.01, -111.7, scene, false);

  // Sân chính gạch đỏ nung có bó vỉa bê tông viền sắc nét tách khỏi đường bê tông xung quanh
  const yardW = brickYard.x2 - brickYard.x1, yardD = brickYard.z2 - brickYard.z1, yardX = (brickYard.x1 + brickYard.x2)/2, yardZ = (brickYard.z1 + brickYard.z2)/2;
  const mainYard = new T.Mesh(new T.BoxGeometry(yardW, 0.08, yardD), redBrickMat);
  mainYard.position.set(yardX, -0.01, yardZ); mainYard.receiveShadow = true; scene.add(mainYard);
  box(yardW + .4, 0.10, 0.28, concreteWhiteMat, yardX, 0.0, brickYard.z2 + .1, scene, false);
  for(const x of [brickYard.x1 - .1, brickYard.x2 + .1]) box(0.28, 0.10, yardD + .3, concreteWhiteMat, x, 0.0, yardZ, scene, false);
  // Đường nhựa hai bên sân, khoảng trước cổng và lối vào từ mặt phố
  const laneMat = surface('lane_asphalt', 'asphalt', {u:.30}, {tex:'asphalt', normalScale:.7, roughness:1.0});
  for(const [x1, x2, z1, z2] of [[-33.6, brickYard.x1 - .24, -67.6, brickYard.z2 + .24], [brickYard.x2 + .24, 27.6, -67.6, brickYard.z2 + .24], [-33.6, 27.6, brickYard.z2 + .24, 26.4], [gateSpot.left, gateSpot.right, 26.4, 39.6]])
    box(x2 - x1, .07, z2 - z1, laneMat, (x1 + x2)/2, -.012, (z1 + z2)/2, scene, false);

  await pause();
  // Vạch kẻ trắng tập trung chào cờ & dòng chữ kỷ niệm 60 năm THPT Nguyễn Trãi giữa sân
  const yardTextTex = makeCanvasTex(mobile ? 1024 : 2048, mobile ? 768 : 1536, (ctx, cw, ch)=>{
    const w = 1024, h = 768, rnd = (seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)(6025);
    ctx.scale(cw/w, ch/h); ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(240,234,222,0.55)'; ctx.lineWidth = 2.4;
    for(let x = 40; x < w - 20; x += 59){ ctx.beginPath(); ctx.moveTo(x, 8); ctx.lineTo(x, h - 8); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(16, 36); ctx.lineTo(w-16, 36); ctx.moveTo(16, h-30); ctx.lineTo(w-16, h-30); ctx.stroke();
    ctx.strokeStyle = 'rgba(244,239,228,0.88)'; ctx.lineWidth = 3.8;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // Nét kẻ sẵn trên sân để khối trường xếp chữ, kéo cao như chữ ngoài đời
    for(const [words, size, y, wide] of [['60 NĂM', 190, 150, 640], ['THPT', 118, 356, 330], ['NGUYỄN TRÃI', 176, 576, 960]]){
      ctx.font = `900 ${size}px `+SANS;
      ctx.save(); ctx.translate(w/2, y); ctx.scale(wide/ctx.measureText(words).width, 1.18); ctx.strokeText(words, 0, 0); ctx.restore();
    }
    // Sơn mòn vì bước chân: tróc lấm tấm và mờ theo mảng
    ctx.globalCompositeOperation = 'destination-out';
    for(let i = 0; i < 5200; i++){ ctx.fillStyle = `rgba(0,0,0,${(.35 + rnd()*.6).toFixed(2)})`; ctx.beginPath(); ctx.ellipse(rnd()*w, rnd()*h, .4 + rnd()*1.5, .3 + rnd()*.9, rnd()*3, 0, 7); ctx.fill(); }
    for(let i = 0; i < 46; i++){ const x = rnd()*w, y = rnd()*h, r = 18 + rnd()*52, g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(0,0,0,${(.16 + rnd()*.26).toFixed(2)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x-r, y-r, r*2, r*2); }
  });
  const yardPaintMat = new T.MeshStandardMaterial({map:yardTextTex, transparent:true, depthWrite:false, roughness:.74, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1});
  campusShader.apply(yardPaintMat, 'asphalt');
  const yardTextMesh = new T.Mesh(new T.PlaneGeometry(40, 30), yardPaintMat); yardTextMesh.receiveShadow = true; yardTextMesh.userData.noRaycast = true;
  yardTextMesh.rotation.x = -Math.PI/2; yardTextMesh.position.set(yardX, 0.04, -31.5); scene.add(yardTextMesh);

  for(const material of [concreteGroundMat,backyardConcreteMat])campusShader.apply(material,'concrete');
  for(const material of [tileRoofMat,weatheredTileRoofMat])campusShader.apply(material,'roof');
  for(const material of [darkGraniteMat,flamedGraniteMat,rubyGraniteMat])campusShader.apply(material,'glazed');
  campusShader.apply(redBrickMat,'paving');
  campusShader.apply(asphaltMat,'asphalt');
  countryGround(campusShader.apply(riceFieldMat,'green') ?? riceFieldMat);

  // Wire Real PBR WebP Texture Sets (all 29 textures in /assets/textures/) with instant Canvas fallback
  applyPBRSet(redBrickMat,          'courtyard_tile', {rx:22, ry:38, normalScale:0.85, roughness:1.0});
  applyPBRSet(tileRoofMat,          'roof_metal',     {rx:1,  ry:1,  normalScale:0.95, roughness:0.95, metalness:0.22});
  applyPBRSet(weatheredTileRoofMat, 'roof_metal',     {rx:1,  ry:1,  normalScale:0.95, roughness:1.0,  metalness:0.16, tint:0xd6bab0});
  applyPBRSet(asphaltMat,           'asphalt',        {rx:26, ry:2,  normalScale:0.75, roughness:1.0});
  applyPBRSet(concreteGroundMat,    'asphalt',        {rx:12, ry:18, normalScale:0.55, roughness:1.0, albedo:false});
  applyPBRSet(riceFieldMat,         'grass',          {rx:110, ry:110, normalScale:0.65, roughness:1.0});
  applyPBRSet(brickBorderMat,       'brick_border',   {rx:4,  ry:1,  normalScale:0.95, roughness:1.0});

  // =========================================================================
  // 5. SÁU DÃY NHÀ, 42 LỚP, CÁC PHÒNG CHỨC NĂNG, HÀNH LANG & 11 CẦU THANG (campus-buildings.js)
  // =========================================================================
  await pause();
  const fittings = createCampusFittings(T, world, {
    wood:woodDeskMat, steel:railSteelMat, green:greenWoodMat, glass:windowGlassMat, plaster:wallCreamMat
  });
  await pause();
  // Sơn tường thật: dãy A và nhà thực hành kem vàng, B và C vàng tươi, nhà bộ môn kem nhạt
  const paint = (name, color) => surface(name, 'plaster', {u:.40}, {tex:'plaster_cream', normalScale:.45, albedo:false}, {color});
  const wallAMat = paint('wall_a', 0xf6dfae), wallBMat = paint('wall_b', 0xf5c65c);
  const paleWallMat = surface('wall_pale', 'plaster', {u:.40}, {tex:'plaster_cream', normalScale:.45, albedo:false}, {color:0xf3e6c8});
  const frameWood = (name, color) => surface(name, 'wood', null, {tex:'wood_varnish', normalScale:.16, roughness:1.1, albedo:false}, {color});
  const buildings = await createCampusBuildings(T, { rest,
    layers:buildingLayers, kit:world, fit:fittings, sign, panel:signage.panel, mobile,
    mats:{
      wall:wallAMat, yellow:wallBMat, room:roomWallMat, tile:roomFloorMat, terrazzo:terrazzoMat, concrete:concreteWhiteMat, plinth:plinthMat, red:pillarRedMat,
      wood:woodDeskMat, green:greenWoodMat, frame:deskFrameMat, board:boardGreenMat, lamp:classroomLampMat,
      pale:paleWallMat, brown:frameWood('door_brown', 0x5a3626), dark:frameWood('frame_dark', 0x3a4046),
      roofGrey:surface('roof_grey', 'concrete', {u:.30}, {tex:'concrete_white', normalScale:.8, tint:0x77736c}), roofPink:surface('roof_pink', 'concrete', {u:.30}, {tex:'concrete_white', normalScale:.6, tint:0xd9a08f}),
      soil:new T.MeshStandardMaterial({color:0x4b3a2b, roughness:1})
    },
    hipRoof:(w, h, d, cx, y, cz, parent, overhang, weathered) => buildHipRoof(w, h, d, cx, y, cz, parent, overhang, weathered ? weatheredTileRoofMat : tileRoofMat)
  });
  await pause();
  for(const [parent, trim] of roofTrims) trim.build(parent, {cast:!mobile});

  // Bảng viết phấn: lớp phấn đi theo phòng học bạn đang đứng
  const liveBoard = createChalkBoard(T, {sharp:!mobile});
  scene.add(liveBoard.mesh);

  // Cờ Tổ quốc tung bay bằng Vertex Wave Shader trên nóc Dãy nhà chính 4 tầng
  const flagTime = {value: 0};
  const vnFlagTex = makeCanvasTex(512, 340, (ctx, w, h)=>{
    ctx.fillStyle = '#d41e1e'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffde22';
    const cx = w * 0.5, cy = h * 0.5, ro = h * 0.30, ri = ro * 0.382;
    ctx.beginPath();
    for(let i = 0; i < 10; i++){
      const r = i % 2 === 0 ? ro : ri;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      if(i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
  });
  const cloth = createFlagCloth(T, flagTime);
  const vnFlagMat = cloth.material({map:vnFlagTex, roughness:.74});
  const flagX = -2.0, flagZ = -72.7;
  cyl(0.075, 5.2, steelMat, flagX, FLOOR_H*4 + 5.3, flagZ, buildingLayers.a.roof);
  sphere(0.13, goldTrimMat, flagX, FLOOR_H*4 + 7.95, flagZ, buildingLayers.a.roof, false);
  const roofFlag = new T.Mesh(cloth.geometry(2.55, 1.68, 26, 10), vnFlagMat);
  roofFlag.position.set(flagX + .06, FLOOR_H*4 + 7.02, flagZ);
  roofFlag.castShadow = true;
  buildingLayers.a.roof.add(roofFlag);

  const unitBox = new T.BoxGeometry(1, 1, 1);
  // =========================================================================
  // 6. CỔNG TRƯỜNG, ĐÀI PHUN NƯỚC, THÁP ĐỒNG HỒ, TƯỢNG ĐÀI, SÂN KHẤU, CĂNG TIN, LÁN XE
  // =========================================================================
  // Batch static floor boxes per material and shadow mode. Floor visibility still
  // controls cutaways, and animated fan groups retain their original transforms.
  function batchStaticBoxes(parent,spatial=false){
    const buckets=new Map();
    for(const child of parent.children){
      if(!child.isMesh||child.isInstancedMesh||child.geometry.type!=='BoxGeometry'||child.material.transparent)continue;
      const cell=spatial?Math.floor(child.position.x/12)+':'+Math.floor(child.position.z/12):'';
      const key=child.material.id+':'+child.castShadow+':'+child.receiveShadow+':'+cell;
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(child);
    }
    const size=new T.Vector3(),matrix=new T.Matrix4();
    for(const group of buckets.values()){
      if(group.length<3)continue;
      const firstBox=group[0],batch=new T.InstancedMesh(unitBox,firstBox.material,group.length);
      batch.matrixAutoUpdate=false;
      batch.castShadow=firstBox.castShadow;
      batch.receiveShadow=firstBox.receiveShadow;
      for(const [i,child] of group.entries()){
        const {width,height,depth}=child.geometry.parameters;
        child.updateMatrix();
        matrix.copy(child.matrix).scale(size.set(width,height,depth));
        batch.setMatrixAt(i,matrix);
      }
      parent.remove(...group);
      parent.add(batch);
    }
  }
  // =========================================================================
  // CỔNG, HÀNG RÀO, PHÒNG BẢO VỆ, VỈA HÈ, SÂN KHẤU, CĂNG TIN, LÁN XE, SÂN BÓNG (campus-grounds.js)
  // =========================================================================
  await pause();
  const lampGlobeMat = new T.MeshStandardMaterial({color:0xfffcf2, emissive:0xffe8b0, emissiveIntensity:0.35, roughness:0.25});
  const props = createProps(T, world);
  const vehicles = createVehicles(T, {models, textures, kit:world, mobile});
  const groundSigns = createSignage(T, world, {aniso: maxAniso});
  const tin = (name, color, metalness = .35, roughness = 1) => surface(name, 'roof', null, {tex:'corrugated', normalScale:1.15, roughness, metalness}, {color});
  // Tấm lấy sáng: đứng dưới mái thấy nắng xuyên qua, tự tắt theo mặt trời
  const skylightMat = tin('ton_clear', 0xdfe9ec, .05, .6);
  chainOnBeforeCompile(skylightMat, 'skylight', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
  vec3 skylightUp = normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
  reflectedLight.directDiffuse += max(-dot(geometryNormal, skylightUp), 0.)*max(dot(directionalLights[0].direction, skylightUp), 0.)*directionalLights[0].color*vec3(.80,.88,.92)*RECIPROCAL_PI*.62;
#endif`);
  });
  const turf = (name, r, g, b) => { const m = surface(name, 'green', {u:.62}, {tex:'grass', normalScale:.55, roughness:1.0}); m.color.setRGB(r, g, b); return m; };
  const grainMaps = world.forge.maps.grain();
  const carpetMat = new T.MeshStandardMaterial({color:0xa3231d, roughness:1, normalMap:grainMaps.normalMap, normalScale:new T.Vector2(.55, .55)});
  campusShader.apply(carpetMat, 'wood'); worldUV(carpetMat, {u:4.5});
  const velvet = (color, sheenColor) => new T.MeshPhysicalMaterial({color, roughness:.74, sheen:1, sheenRoughness:.38, sheenColor, side:T.DoubleSide});
  const netMat = new T.MeshStandardMaterial({color:0xf7f9fa, roughness:.9, transparent:true, depthWrite:false, side:T.DoubleSide, alphaMap:makeCanvasTex(128, 128, (ctx, w, h)=>{
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 7;
    for(let i = 0; i <= 2; i++){ const q = i*w/2; ctx.beginPath(); ctx.moveTo(q, 0); ctx.lineTo(q, h); ctx.moveTo(0, q); ctx.lineTo(w, q); ctx.stroke(); }
    ctx.fillStyle = '#fff'; for(const x of [0, 64, 128]) for(const y of [0, 64, 128]){ ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); }
  }, 1, 1, false)});
  netMat.alphaMap.wrapS = netMat.alphaMap.wrapT = T.RepeatWrapping;
  // Vật liệu nền dùng chung cho sân trước và các góc sân
  const sidewalkMat  = surface('sidewalk', 'paving', {u:.625}, {normalScale:.85});
  const frontLawnMat = turf('front_lawn', .92, 1.20, .74);
  const courtMat     = surface('court_acrylic', 'asphalt', {u:.55}, {tex:'asphalt', normalScale:.30, roughness:.92, albedo:false}, {vertexColors:true});
  await pause();
  const grounds = await createCampusGrounds(T, { rest,
    scene, kit:world, fit:fittings, props, vehicles, tools:buildings.tools, flora, cloth, flagTime, glass:windowGlassMat, mobile, signage:groundSigns,
    sign:(words, w, h, x, y, z, parent, bg, ink, rotY, opts) => groundSigns.sign(words, w, h, x, y, z, parent, bg, ink, rotY, opts),
    mats:{
      wall:wallCreamMat, room:roomWallMat, tile:roomFloorMat, terrazzo:terrazzoMat, concrete:concreteWhiteMat, plinth:plinthMat, wood:woodDeskMat, lamp:classroomLampMat, globe:lampGlobeMat,
      iron:new T.MeshStandardMaterial({color:0x2a4a40, metalness:.45, roughness:.48}),
      gateCream:surface('gate_cream', 'plaster', {u:.40}, {tex:'plaster_cream', normalScale:.24, albedo:false}, {color:0xfbe8bd}),
      gateYellow:surface('gate_yellow', 'plaster', {u:.40}, {tex:'plaster_cream', normalScale:.20, albedo:false}, {color:0xeebb45}),
      gateRound:surface('gate_round', 'plaster', null, {tex:'plaster_cream', normalScale:.11, albedo:false}, {color:0xeebb45}),
      sidewalk:sidewalkMat,
      bench:surface('bench', 'glazed', {u:1.6}, {tex:'terrazzo', normalScale:.35, roughness:.95}, {color:0xf3ecdd}),
      carpet:carpetMat, velvetGold:velvet(0xd9a11f, 0xffe08a), velvetRed:velvet(0xb01519, 0xff7a6a),
      tonMaroon:tin('ton_maroon', 0x6d332c, .22), tonRed:tin('ton_red', 0xb23a2b, .25), tonBlue:tin('ton_blue', 0x2490bd, .30),
      fibro:tin('fibro_xm', 0x8a8780, .02, 1.2), stageTile:surface('stage_tile', 'paving', {u:.48}, {tex:'courtyard_tile', normalScale:.7}),
      lawn:frontLawnMat,
      turfLight:turf('turf_light', 1.24, 1.52, 1.02), turfDark:turf('turf_dark', .82, 1.06, .72), net:netMat
    }
  });
  const {parkingPanel, gateLedMat} = grounds;
  await pause();
  buildings.tools.bake();
  await pause();
  fittings.flush();
  await pause();
  let parkingOpen=false, gateOffset=0, gateSpread=.17;
  setParkingGateOffset(0);
  parkingPanel.position.set(parkingGateBounds(0).x,0,parkingGate.z);

  // Black polished granite with separate metallic gold inlay.
  const monGroup=new T.Group();monGroup.position.set(gateSpot.x + 9.35,0,gateSpot.z + .2);scene.add(monGroup);
  const glossMap=makeCanvasTex(384,192,(ctx,w,h)=>{
    const g=ctx.createLinearGradient(0,0,w,h);
    for(const [at,ink] of [[0,'#101216'],[.38,'#25282b'],[.57,'#181a20'],[1,'#101115']])g.addColorStop(at,ink);
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    let seed=1965;
    const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<3400;i++){
      const x=rng()*w,y=rng()*h,s=.35+rng()*.85;
      ctx.fillStyle=i%3===0?'#59606b33':'#04050770';ctx.fillRect(x,y,s,s);
    }
    ctx.strokeStyle='#9facc018';ctx.lineWidth=.6;
    for(let i=0;i<4;i++){
      const y=26+i*47;
      ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(w*.26,y+10,w*.62,y-34,w,y-55);ctx.stroke();
    }
  });
  const polishedGranite=new T.MeshPhysicalMaterial({
    map:glossMap,color:0xd4d8e0,roughness:.20,metalness:.08,clearcoat:.85,clearcoatRoughness:.13
  });
  box(4.1,.24,1.05,polishedGranite,0,.12,0,monGroup);
  box(3.85,2.02,.46,polishedGranite,0,1.24,0,monGroup);
  box(3.96,.10,.54,polishedGranite,0,2.28,0,monGroup,false);
  const goldLetters=makeCanvasTex(1024,512,(ctx,w,h)=>{
    const foil=ctx.createLinearGradient(0,80,w*.3,h*.77);
    for(const [at,ink] of [[0,'#ae7635'],[.2,'#ebc361'],[.42,'#fff0a8'],[.55,'#ae7c2e'],[.78,'#f4d277'],[1,'#dca851']])foil.addColorStop(at,ink);
    ctx.strokeStyle=foil;ctx.lineWidth=7;ctx.strokeRect(21,21,w-42,h-42);
    ctx.lineWidth=2;ctx.strokeRect(34,34,w-68,h-68);
    ctx.fillStyle=foil;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 42px '+SANS;ctx.fillText('SỞ GD & ĐT THÁI BÌNH',w/2,130,w-120);
    ctx.font='900 54px '+SANS;ctx.fillText('TRƯỜNG THPT NGUYỄN TRÃI',w/2,252,w-110);
    ctx.fillRect(w*.30,326,w*.40,3);
    ctx.font='bold 42px '+SANS;ctx.fillText('CHUẨN QUỐC GIA',w/2,392,w-120);
  });
  // Mặt sau quay vào sân: câu răn học trò, cùng kiểu chữ mạ vàng
  const goldMotto=makeCanvasTex(1024,512,(ctx,w,h)=>{
    const foil=ctx.createLinearGradient(w,60,w*.55,h*.9);
    for(const [at,ink] of [[0,'#ae7635'],[.2,'#ebc361'],[.42,'#fff0a8'],[.55,'#ae7c2e'],[.78,'#f4d277'],[1,'#dca851']])foil.addColorStop(at,ink);
    ctx.strokeStyle=ctx.fillStyle=foil;ctx.lineWidth=7;ctx.strokeRect(21,21,w-42,h-42);
    ctx.lineWidth=2;ctx.strokeRect(34,34,w-68,h-68);
    for(const [x,y,a] of [[62,62,0],[w-62,62,1],[w-62,h-62,2],[62,h-62,3]]){
      ctx.save();ctx.translate(x,y);ctx.rotate(a*Math.PI/2);ctx.lineWidth=4;ctx.beginPath();
      ctx.moveTo(0,58);ctx.lineTo(0,0);ctx.lineTo(58,0);ctx.moveTo(15,44);ctx.lineTo(15,15);ctx.lineTo(44,15);ctx.stroke();ctx.restore();
    }
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='900 92px '+SANS;
    ctx.fillText('TIÊN HỌC LỄ',w/2,176,w-190);ctx.fillText('HẬU HỌC VĂN',w/2,304,w-190);
    ctx.fillRect(w*.27,392,w*.17,3);ctx.fillRect(w*.56,392,w*.17,3);
    ctx.save();ctx.translate(w/2,393);ctx.beginPath();
    for(let i=0;i<10;i++){const r=i%2?10:24,a=-Math.PI/2+i*Math.PI/5;ctx[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
    ctx.closePath();ctx.fill();ctx.restore();
  });
  const goldInlay=map=>new T.MeshStandardMaterial({
    map,emissiveMap:map,emissive:0xffcf78,emissiveIntensity:.34,
    metalness:.60,roughness:.30,alphaTest:.29,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
  });
  for(const [map,side] of [[goldLetters,1],[goldMotto,-1]]){
    const plate=new T.Mesh(new T.PlaneGeometry(3.72,1.88),goldInlay(map));
    plate.position.set(0,1.24,.247*side);plate.rotation.y=side>0?0:Math.PI;monGroup.add(plate);
  }
  flora.hedge([7.5,gateSpot.z + .72],[11.2,gateSpot.z + .72],.40,.36,['hedge','pink','hedge'],{seed:9,size:.30,per:34});

  // =========================================================================
  // ĐÀI PHUN NƯỚC HOA SEN & THÁP TRI THỨC (campus-landmarks.js, dựng theo ảnh khánh thành 10/2025)
  // =========================================================================
  await pause();
  const fountain = createFountain(T, {scene, kit:world, flora, x:fountainSpot.x, z:fountainSpot.z, mats:{
    pink:surface('fountain_pink', 'stone', null, {tex:'terrazzo', normalScale:.4, roughness:.85}, {color:0xd98f86}),
    whiteTile:surface('fountain_tile', 'glazed', null, {tex:'floor_tile', normalScale:.6, roughness:.55}, {color:0xffffff})
  }});
  const {water:waterDisc, waterMat:fountainWaterMat} = fountain;
  realWater.add(waterDisc, 0);
  const updateSpray = createFountainSpray(T, fountain.group, {night:campusShader.getNightUniform()});

  await pause();
  const towerGold = (name, color) => surface(name, 'glazed', {u:.9}, {tex:'plaster_cream', normalScale:.30, roughness:.60, metalness:.78, albedo:false}, {color});
  const {group:clockTower, clockDialMat, clockHands} = createClockTower(T, {scene, kit:world, signage:groundSigns, x:towerSpot.x, z:towerSpot.z, mats:{
    gold:towerGold('tower_gold', 0xc59a62), goldDark:towerGold('tower_gold_dark', 0xa97f4c), jet:polishedGranite
  }});
  for(const [i, sx] of [-2.45, 2.45].entries()) flora.cypress(towerSpot.x + sx, 0, towerSpot.z + 1.8, 2.35, .46, 3 + i);

  await pause();
  const bakedMap = (name, color) => textures.get(name, {color, repeat:false, placeholder:color ? 0x5a4128 : name.includes('normal') ? 0x8080ff : 0xffa0ff});
  const statueOrm = bakedMap('statue_orm.webp', false);
  const castBronzeMat = new T.MeshStandardMaterial({map:bakedMap('statue_albedo.webp', true), normalMap:bakedMap('statue_normal.webp', false),
    aoMap:statueOrm, roughnessMap:statueOrm, metalnessMap:statueOrm, roughness:1, metalness:1});
  castBronzeMat.name = 'cast_bronze';
  const mem=buildMemorial(T,scene,memorialLayout,{box,cyl,sphere,sign,
    granite:darkGraniteMat,paving:flamedGraniteMat,inlay:rubyGraniteMat,steel:steelMat,bronze:mat(0x4a3322,{roughness:.46,metalness:.85}),
    cast:castBronzeMat,flora,models,kit:world});
  let incenseTimer = 0;
  for(let i = -2; i <= 2; i++) cyl(0.028, 4.6, railSteelMat, i*1.15, 2.3, -2.5, mem);
  const memFlags = cloth.row(mem, .96, .64, Array.from({length:5}, (_, i) => [(i - 2)*1.15 + .03, 4.20, -2.5, 0xffffff]), {map:vnFlagTex, nx:14, ny:5});

  await pause();
  // Cây sân trường: phượng xen bàng, cây tán tròn sân sau, hai cây hình nấm cạnh sân khấu
  yardTrees.forEach(([x, z], i) => {
    const big = i === 0;
    flora.planter(x, z, {seed:i + 1, brick:brickBorderMat, cap:concreteWhiteMat, half:big ? .95 : .78});
    if(big) flora.phuong(x, z, 1.28, i + 1);
    else if(i % 2) flora.bang(x, z, 1.08, i + 1);
    else flora.phuong(x, z, 1.02, i + 1);
  });
  backTrees.forEach(([x, z], i) => {
    flora.planter(x, z, {seed:i + 30, brick:brickBorderMat, cap:concreteWhiteMat, half:.72});
    if(i % 3 === 1) flora.bang(x, z, .88, i + 40); else flora.broad(x, z, .95, i + 40, {light:i % 2 === 0});
  });
  stageUmbrellas.forEach(([x, z], i) => { flora.planter(x, z, {seed:i + 50, brick:brickBorderMat, cap:concreteWhiteMat}); flora.dome(x, z, 1.05, i + 1); });
  royalPalms.forEach(([x, z], i) => flora.royalPalm(x, z, [10.6, 11.4, 10.2][i % 3], i + 1));

  // =========================================================================
  // 6B. QUANH TRƯỜNG: phố trước cổng (town-aaa.js), xóm làng và đồng ruộng (campus-country.js)
  // =========================================================================
  await pause();
  box(240, .10, 46, concreteGroundMat, 0, -.02, 79.6, scene, false);
  const townSigns = createSignage(T, world, {aniso: maxAniso});
  const town = await createTown(T, {rest, scene, kit:world, props, vehicles, flora, signage:townSigns, clear:viewClear, mobile, mats:{
    glass:windowGlassMat,
    townWall:viewClear.sinkable(surface('town_wall', 'plaster', {u:.40}, {tex:'plaster_cream', normalScale:.35, albedo:false}, {color:0xffffff})),
    townRoof:viewClear.sinkable(surface('town_roof', 'roof', {u:.42}, {tex:'roof_metal', normalScale:.9, albedo:false, metalness:.1}, {color:0xffffff}))
  }});
  await pause();
  const waterBase = new T.MeshStandardMaterial({color:0x2f6466, roughness:0.40, metalness:0.0});
  const country = await createCountry(T, { rest,
    scene, kit:world, parts:town.parts, flora, signage:townSigns, clear:viewClear, textures, surface, sky:realSky.lighting, realWater, mobile,
    windTime:foliageWindTime, sunDir:foliageSunDir, sunColor:foliageSunColor, night:foliageNight, bark:barkMat,
    waterBase
  });
  await pause();
  townSigns.flush();
  for(const m of [riceFieldMat, asphaltMat, town.walls, town.roofs]) country.haze(m);
  // Hàng cây vỉa hè hai bên cổng trường
  [[-20,41,1.15],[-29,41,1.2],[-38,41,1.1],[17,41,1.15],[24,41,1.2],[32,41,1.15],[52,41,1.1],[64,41,1.2]].forEach(([x, z, k], i) =>
    flora.broad(x, z, k * 1.12, 152 + i, {F:flora.far, G:flora.FAR, lod:.5, light:(152 + i) % 3 === 0}));

  // =========================================================================
  // 6C. SÂN SAU, BÃI XE TRƯỚC CỔNG, CÂY VÀ BỒN CÂY QUANH NHÀ (campus-yards.js)
  // =========================================================================
  await pause();
  const sportSigns = createSignage(T, world, {aniso: maxAniso});
  const yardParts = await createCampusYards(T, { rest,
    scene, kit:world, props, flora, vehicles, signage:sportSigns, clear:viewClear, realWater, waterBase, mobile,
    finish:(m, kind) => campusShader.apply(m, kind) ?? m, time:foliageWindTime, night:foliageNight, later:warmup.later,
    mats:{
      brick:brickBorderMat, concrete:concreteWhiteMat, lawn:frontLawnMat, court:courtMat, wall:concreteWhiteMat, plinth:plinthMat, soil:turf('bank_soil', 2.1, 1.05, 2.0), bank:Object.assign(turf('bank_ground', 1, 1, 1), {vertexColors:true}), tonRed:tin('ton_red_back', 0xb23a2b, .25),
      rust:tin('ton_rust', 0x7c5a41, .12, 1.1)
    }
  });
  await pause();
  flora.build(scene);
  await pause();

  // =========================================================================
  // 7. 4 MINIGAME THỂ THAO (BÓNG ĐÁ, CẦU LÔNG, BÓNG CHUYỀN, BÓNG RỔ)
  // =========================================================================
  const sportModels = createSportModels(T, {scene, kit:world, mobile,
    sign:(words, w, h, x, y, z, parent, bg, ink, rotY) => sportSigns.sign(words, w, h, x, y, z, parent, bg, ink, rotY),
    mats:{
      net:netMat,
      court:courtMat,
      backboard:new T.MeshPhysicalMaterial({color:0xe4f1f8, roughness:.07, metalness:0, transparent:true, opacity:.24, depthWrite:false, clearcoat:1, clearcoatRoughness:.04})
    }
  });
  await pause();
  signage.flush(); groundSigns.flush(); sportSigns.flush();
  await pause();
  const movingParts = new Set([
    parkingPanel, roofFlag, liveBoard.mesh, sportModels.hoopNet, waterDisc, memFlags,
    ...mem.userData.moving, ...clockHands.flatMap(c => [c.hPivot, c.mPivot, c.sPivot])
  ]);
  for(const part of [mem, monGroup]) world.flatten(part, {skip:movingParts});
  batchStaticBoxes(scene,true);
  const floorStacks = stackFloors(T, buildingLayers, scene, movingParts);
  const buildingLayerEntries = Object.entries(buildingLayers);
  // Nhà bị cất tầng vì che nhân vật vẫn phải đổ bóng xuống sân: khối thế chỗ chỉ vẽ vào bản đồ bóng
  const sightHold = {}, shadeBox = new T.BoxGeometry(1, 1, 1), shadeOnly = new T.MeshBasicMaterial({colorWrite:false, depthWrite:false});
  for(const [name] of buildingLayerEntries){
    const m = new T.Mesh(shadeBox, shadeOnly); m.name = 'shade_' + name; m.castShadow = true; m.visible = false; m.userData.noRaycast = true; m.matrixAutoUpdate = false;
    sightHold[name] = {keep:9, at:0, shade:m};
  }
  const lowRoofs = grounds.roofs.map(r => { const skins = []; r.group.traverse(o => { if(o.isMesh) skins.push([o, o.material]); }); return {...r, skins, off:false, at:0}; });
  const buildingLayerSet = new Set();
  for(const [, b] of buildingLayerEntries){ b.floors.forEach(fg => buildingLayerSet.add(fg)); buildingLayerSet.add(b.roof); }
  const staticCampusNodes = scene.children.filter(obj => !preWorldObjects.has(obj) && !buildingLayerSet.has(obj) && obj !== liveBoard.mesh);
  for(const h of Object.values(sightHold)) scene.add(h.shade);
  scene.add(viewClear.ghostSample());
  let ghostAt = 0, ghostOn = false;
  const dynamicNodes = movingParts;
  const freezeStaticTransforms = obj => { if(obj) holdStill(T, obj, dynamicNodes); };
  for(const [, b] of buildingLayerEntries){
    for(const fg of b.floors){
      fg.updateMatrixWorld(true);
      freezeStaticTransforms(fg);
    }
    b.roof.updateMatrixWorld(true);
    freezeStaticTransforms(b.roof);
  }
  for(const node of staticCampusNodes){
    node.updateMatrixWorld(true);
    freezeStaticTransforms(node);
  }
  await pause();
  const nonSolidSet = new Set([waterDisc]);
  const worldMeshes = [];
  const collectSolidMeshes = rootObj => {
    rootObj?.traverse?.(obj => {
      if(!obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) return;
      if(nonSolidSet.has(obj)) return;
      if(obj.userData?.noRaycast || obj.userData?.isSky || obj.userData?.isWater) return;
      const matObj = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if(matObj && matObj.transparent && (matObj.opacity ?? 1) < 0.7 && !(matObj.alphaTest > 0)) return;
      if(matObj === flora.leafMat) return; // tán lá: đạn xuyên qua, mưa cũng lọt qua
      worldMeshes.push(obj);
    });
  };
  for(const b of Object.values(buildingLayers)){
    b.floors.forEach(collectSolidMeshes);
    collectSolidMeshes(b.roof);
  }
  staticCampusNodes.forEach(collectSolidMeshes);
  let lastClockDateAt = -1;
  let cachedClockDate = new Date();
  let localPreviewAvatar = null;
  const sports = createSportsSystem(T, scene, sportModels, onEvent);
  await pause();
  const atmosphere = createAtmosphereSystem(T, scene, {
    sun, hemi, fillLight, makeCanvasTex, mobile,
    wetMaterials: [redBrickMat, asphaltMat, laneMat, concreteGroundMat, backyardConcreteMat],
    clockDialMat,
    windowLouverMat:windowGlassMat,
    lampGlobeMat,
    classroomLampMat,
    fountainWaterMat,
    gateLedMat,
    // Cột đèn vườn gang đúc: thân 1 draw call, bóng cầu 1 draw call
    placeLamps(spots){
      const post = world.Batch('garden_lamp'), [, by] = props.gardenLamp(post);
      post.instanced(spots.map(([x, z]) => new T.Matrix4().makeTranslation(x, 0, z)), scene, {cast:!mobile});
      const bulbs = new T.InstancedMesh(new T.SphereGeometry(.19, 18, 12), lampGlobeMat, spots.length);
      spots.forEach(([x, z], i) => bulbs.setMatrixAt(i, new T.Matrix4().makeTranslation(x, by, z)));
      bulbs.computeBoundingSphere(); scene.add(bulbs);
    }
  });
  await pause();
  // Lá bàng, cánh phượng rụng quanh gốc cây và dạt vào chân tường hành lang
  const littering = [
    ...yardTrees.map(([x, z], i) => i === 0 ? {x, z, kind:'flame', half:.95, reach:4.6} : i % 2 ? {x, z, kind:'almond', half:.78, reach:3.7} : {x, z, kind:'flame', half:.78, reach:3.9}),
    ...backTrees.map(([x, z], i) => ({x, z, kind:i % 3 === 1 ? 'almond' : 'broad', half:.72, reach:3.0}))
  ];
  campusDecals = createCampusDecals(T, scene, {
    trees:littering, strays:{count:90, x1:brickYard.x1 + .5, x2:brickYard.x2 - .5, z1:-55, z2:11},
    drift:[brickYard.x1 + .14, brickYard.x2 - .14].map(x => ({x1:x, x2:x, z1:brickYard.z1 + 2, z2:brickYard.z2 - .2})),
    ground:(x, z) => x >= brickYard.x1 && x <= brickYard.x2 && z >= brickYard.z1 && z <= brickYard.z2 ? .03 : .023,
    solid:(x, z) => Math.hypot(x - fountainSpot.x, z - fountainSpot.z) < 5.7 || Math.abs(x - stageSpot.x) < stageSpot.half + .3 && z < stageSpot.front + 2.2 && z > stageSpot.back - 1 || Math.abs(x - memorialLayout.x) < memorialLayout.width/2 + 1.3 && Math.abs(z - memorialLayout.z) < memorialLayout.depth/2 + 1.3
      || littering.some(t => Math.abs(x - t.x) < t.half + .02 && Math.abs(z - t.z) < t.half + .02)
  });
  if(campusDecals?.mesh){
    campusDecals.mesh.matrixAutoUpdate = false;
    campusDecals.mesh.updateMatrix();
    campusDecals.setVisible(quality !== 'low');
  }

  // =========================================================================
  // 8. NHÂN VẬT, CAMERA & ĐIỀU KHIỂN CHUỘT/CẢM ỨNG
  // =========================================================================
  // Mưa: mọi khối đặc của trường (trừ tán lá) đều che được mưa; lúc chụp bản đồ thì mở lại hết các tầng đang bị cắt
  await pause();
  rain = createRain(T, {mobile, lamps:atmosphere.lamps});
  scene.add(rain.group);
  campusShader.setRainCover(rain.cover);
  const rainCatchers = [...worldMeshes, waterDisc];
  const rainRoofs = [...Object.values(buildingLayers).flatMap(b => [...b.floors, b.roof]), ...Object.values(floorStacks)];
  const _rainFocus = new T.Vector3();
  // Ánh đèn đêm: gắn vào mọi vật liệu nhận sáng đang có; nhân vật và vật phẩm nhận qua giVolume
  const glowLights = createGlowLights(T, scene, {slots:mobile ? 2 : 4});
  await pause();
  const lampField = createLampField(T, {lamps:[...atmosphere.fixtures, ...town.lamps, ...country.lamps, ...yardParts.lamps], glow:glowLights, later:warmup.later});
  lampField.applyTree(scene);
  await pause();
  const splitter = createMaterialSplitter(T);
  splitter.split(scene);
  ownShells(T, scene);
  cells.adopt(scene, movingParts);
  specialFactory.setDress(group => { lampField.applyTree(group); splitter.split(group); warmup.hurry(group); }, warmup.hurry);
  giVolume.setLampField(lampField);
  await pause();
  for(const _ of cells.prepare()) await rest(30);
  const handGlow = createGlow(T, {color:0xff9a42, range:9, core:.2}), _glowFocus = new T.Vector3();
  scene.add(handGlow);
  const people = new Map(), projected = new T.Vector3();
  const posePlayer = createSportPoser(T, sportModels.racket), _playBall = new T.Vector3();
  const whereIs = id => { const a = people.get(id); return a ? {x:a.body.position.x, y:a.body.position.y, z:a.body.position.z, yaw:a.yaw} : null; };

  function updateProjection(){
    if(!viewWidth||!viewHeight)return;
    const ratio=viewWidth/viewHeight;
    const halfHeight=Math.max(11.5,(mobile?12.5:14.5)/ratio)*zoom;
    Object.assign(overhead,{left:-halfHeight*ratio,right:halfHeight*ratio,top:halfHeight,bottom:-halfHeight});
    overhead.updateProjectionMatrix();
    eyes.aspect=ratio;
    eyes.zoom=povZoom;
    eyes.updateProjectionMatrix();
    fpvViewmodel.setAspect(ratio);
  }
  function flushViewport(){
    if(!viewportDirty)return;
    if(layoutDirty){
      const {width,height}=root.getBoundingClientRect();
      viewWidth=Math.round(width);viewHeight=Math.round(height);
      layoutDirty=false;
      updateProjection();
    }
    viewportDirty=false;
    if(!viewWidth||!viewHeight)return;
    const ratio=pixelRatioFor(viewWidth,viewHeight);
    if(viewWidth===bufferWidth&&viewHeight===bufferHeight&&Math.abs(ratio-bufferRatio)<=.025)return;
    // Resizing clears the drawing buffer. Apply it only in the frame that redraws it.
    renderer.setDrawingBufferSize(viewWidth,viewHeight,ratio);
    postfx.resize(viewWidth,viewHeight,ratio);
    bufferWidth=viewWidth;bufferHeight=viewHeight;bufferRatio=ratio;
  }
  new ResizeObserver(()=>{viewportDirty=layoutDirty=true;}).observe(root);
  window.addEventListener('resize',()=>{viewportDirty=layoutDirty=true;});

  const pointers=new Map();
  let pinchDistance=0, downTrack=null, adsActive=false, lastSelfState=null;
  const clampZoom=value=>Math.max(.34,Math.min(2.15,value));
  const clampPovZoom=value=>Math.max(1.0,Math.min(1.35,value));
  function setFirstPerson(on, { fromZoom = false, emit = false } = {}){
    const next = Boolean(on);
    const changed = first !== next;
    first = next;
    camera = first ? eyes : overhead;
    if(first){
      povZoom = 1;
      targetPovZoom = 1;
      if(fromZoom){
        eyes.fov = 72;
        targetEyesFov = 60;
        zoomSwitchLockUntil = performance.now() + 260;
      } else {
        eyes.fov = 60;
        targetEyesFov = 60;
      }
      eyes.zoom = povZoom;
      eyes.updateProjectionMatrix();
    } else {
      povZoom = 1;
      targetPovZoom = 1;
      adsActive = false;
      fpvViewmodel.setAds(false);
      if(document.pointerLockElement === canvas) document.exitPointerLock?.();
      if(fromZoom){
        zoom = 0.42;
        targetZoom = 0.56;
        zoomSwitchLockUntil = performance.now() + 260;
      } else {
        targetZoom = Math.max(targetZoom, 0.62);
        zoom = Math.max(zoom, 0.52);
      }
      updateProjection();
    }
    if(emit || (fromZoom && changed)){
      onEvent({ type: 'camera-mode', first });
    }
  }
  function touchDistance(){
    const [a,b]=pointers.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  }
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();
    const now=performance.now();
    if(!first){
      const zoomingIn=event.deltaY<0;
      targetZoom=clampZoom(targetZoom+Math.sign(event.deltaY)*.14);
      if(zoomingIn && targetZoom<=.36 && now>=zoomSwitchLockUntil){
        setFirstPerson(true,{fromZoom:true});
      }
      return;
    }
    const zoomingOut=event.deltaY>0;
    targetPovZoom=clampPovZoom(targetPovZoom-Math.sign(event.deltaY)*.12);
    if(zoomingOut && targetPovZoom<=1.02 && now>=zoomSwitchLockUntil){
      setFirstPerson(false,{fromZoom:true});
    }
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0 || pointers.size>=2)return;
    if(pointers.size && (event.pointerType!=='touch' || pointers.values().next().value.type!=='touch'))return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,type:event.pointerType});
    canvas.setPointerCapture(event.pointerId);
    if(pointers.size===2){
      pinchDistance=touchDistance();
      downTrack=null;
    } else if(pointers.size===1 && document.pointerLockElement!==canvas){
      downTrack={
        id:event.pointerId,startX:event.clientX,startY:event.clientY,
        downAt:performance.now(),moved:false,holding:false,pointerType:event.pointerType
      };
    }
  });
  canvas.addEventListener('pointermove',event=>{
    const point=pointers.get(event.pointerId);
    if(!point)return;
    const dx=event.clientX-point.x,dy=event.clientY-point.y;
    point.x=event.clientX;
    point.y=event.clientY;
    if(pointers.size===2){
      const distance=touchDistance();
      if(distance>8 && pinchDistance>8){
        const now=performance.now();
        if(first){
          const zoomingOut=distance<pinchDistance;
          targetPovZoom=clampPovZoom(targetPovZoom*distance/pinchDistance);
          if(zoomingOut && targetPovZoom<=1.02 && now>=zoomSwitchLockUntil){
            setFirstPerson(false,{fromZoom:true});
          }
        } else {
          const zoomingIn=distance>pinchDistance;
          targetZoom=clampZoom(targetZoom*pinchDistance/distance);
          if(zoomingIn && targetZoom<=.36 && now>=zoomSwitchLockUntil){
            setFirstPerson(true,{fromZoom:true});
          }
        }
      }
      pinchDistance=distance;
      return;
    }
    if(downTrack && downTrack.id===event.pointerId && !downTrack.moved){
      if(Math.hypot(event.clientX-downTrack.startX,event.clientY-downTrack.startY)>=6){
        downTrack.moved=true;
        if(downTrack.holding){
          downTrack.holding=false;
          onEvent({type:'canvas-use',phase:'up',button:0,pointerType:downTrack.pointerType});
        }
      }
    }
    targetAngle-=dx*(first ? .006 : .005);
    if(first){
      pitch=Math.max(-1.15,Math.min(1.15,pitch-dy*.005));
      fpvViewmodel.addLookDelta(dx,dy);
    }
  });
  function releasePointer(event){
    if(downTrack && downTrack.id===event.pointerId){
      if(event.type==='pointerup' && !downTrack.moved && !downTrack.holding){
        onEvent({type:'canvas-use',phase:'click',button:0,pointerType:downTrack.pointerType});
      }
      if(downTrack.holding){
        onEvent({type:'canvas-use',phase:'up',button:0,pointerType:downTrack.pointerType});
      }
      downTrack=null;
    }
    if(pointers.delete(event.pointerId))pinchDistance=0;
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(type,releasePointer);
  }
  canvas.addEventListener('mousedown',event=>{
    if(document.querySelector('dialog[open]'))return;
    if(event.button===2){
      onEvent({type:'canvas-use',phase:'down',button:2,pointerType:'mouse'});
      return;
    }
    if(event.button===0 && document.pointerLockElement===canvas){
      onEvent({type:'canvas-use',phase:'down',button:0,pointerType:'mouse'});
    }
  });
  window.addEventListener('mouseup',event=>{
    if(event.button===2){
      onEvent({type:'canvas-use',phase:'up',button:2,pointerType:'mouse'});
    } else if(event.button===0 && document.pointerLockElement===canvas){
      onEvent({type:'canvas-use',phase:'up',button:0,pointerType:'mouse'});
    }
  });
  canvas.addEventListener('contextmenu',event=>{
    if(lastSelfState?.held==='ak47' || document.pointerLockElement===canvas){
      event.preventDefault();
    }
  });
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas;
    onEvent({type:'pointer-lock',locked});
  });
  document.addEventListener('mousemove',event=>{
    if(document.pointerLockElement!==canvas || document.querySelector('dialog[open]'))return;
    const dx=Math.max(-180,Math.min(180,event.movementX||0));
    const dy=Math.max(-180,Math.min(180,event.movementY||0));
    targetAngle-=dx*(first ? .0045 : .005);
    if(first){
      pitch=Math.max(-1.15,Math.min(1.15,pitch-dy*.0045));
      fpvViewmodel.addLookDelta(dx,dy);
    }
  });

  const focusRing=new T.Mesh(new T.RingGeometry(.48,.58,40),new T.MeshBasicMaterial({
    color:0xffdd68,side:T.DoubleSide,depthTest:false,transparent:true,opacity:.92
  }));
  focusRing.rotation.x=-Math.PI/2;focusRing.renderOrder=10;focusRing.visible=false;scene.add(focusRing);

  let camX = 0, camY = 0, camZ = 5;
  const fireBase=classrooms.find(room=>room.id===huntRoomId).spawn;
  const hunt=createHuntProps(T,scene,specialFactory,[fireBase.x,getGroundY(fireBase.x,fireBase.z,fireBase.y)+.01,fireBase.z]);

  const drops=createItemDrops(T,scene,specialFactory,{cast:itemCombat.cast,ground:getGroundY,free,triggerAudio:(name,level)=>audio.trigger(name,level)});

  // Món nào chưa ai lấy ra thì dựng dần lúc rảnh, mỗi lượt một món, shader dịch ở luồng nền
  const shelf = new T.Group();
  shelf.name = 'item_shelf'; shelf.visible = false; scene.add(shelf);
  const stockJobs = [
    // Lớp tay cầm: đặt hàng shader từng món một, có người bấm V lúc này thì vẫn dựng ngay được
    () => {
      const {scene:own, camera:eye} = fpvViewmodel.getOverlay();
      own.environment = scene.environment;
      fpvViewmodel.setShadows(quality !== 'low' && quality !== 'medium' && shaderEnabled && !mobile);
      warmup.add(own, o => renderer.compile(o, eye, own));
      warmup.compileShadows(own, eye, own);
      return [];
    },
    () => { void specialFactory.preloadModels(); return []; },
    ...['lighter', 'ak47', 'lambo', 'tank'].map(kind => () => { const g = specialFactory.stock(kind); shelf.add(g); return [g]; }),
    hunt.prepare,
    ...['bread', 'rice', 'tea'].map(kind => () => { fpvViewmodel.prepareFood(kind); const o = fpvViewmodel.getOverlay(); warmup.add(o.scene, m => renderer.compile(m, o.camera, o.scene)); return []; }),
    ...['bread', 'rice', 'tea', 'lighter', 'ak47', 'lambo', 'tank'].map(kind => () => drops.prepare(kind))
  ];
  let stirred = 0;
  function stockUp(){
    // Dựng một món giữ máy vài trăm mili giây: điện thoại chờ lúc người chơi đứng yên, ngơi tay. Cần gấp thì món đó tự dựng ngay
    if(mobile && !hushed && performance.now()-stirred<900){ setTimeout(stockUp, 300); return; }
    const job = stockJobs.shift();
    if(!job) return;
    if(!gpuLost && warmup.done) for(const made of warmup.stock(job)){ warmup.add(made); postfx.inSceneTarget(() => warmup.compileShadows(scene, camera, made)); } else stockJobs.unshift(job);
    setTimeout(stockUp, 450);
  }

  const UP_AXIS = new T.Vector3(0, 1, 0), tossChest = new T.Vector3(), tossFrom = new T.Vector3(), tossVel = new T.Vector3(), dropFocus = new T.Vector3();
  function swingArm(id, yaw){
    const actor = people.get(id);
    if(actor){ actor.tossClock = 0; actor.faceTo = yaw; }
  }
  built = true;
  const aimOrigin = new T.Vector3(), aimDir = new T.Vector3(), muzzleVec = new T.Vector3(), shakeVec = new T.Vector3();
  return {
    firstPerson(on){ setFirstPerson(on, { fromZoom: false, emit: false }); },
    setPointerLock(on){
      if(on){
        try{
          const p = canvas.requestPointerLock?.();
          if(p && typeof p.catch === 'function') p.catch(()=>{});
        }catch{}
      } else if(document.pointerLockElement === canvas){
        document.exitPointerLock?.();
      }
    },
    isPointerLocked(){ return document.pointerLockElement === canvas; },
    setAds(on){
      adsActive = Boolean(on);
      fpvViewmodel.setAds(adsActive);
    },
    fireAK47({ shooterId } = {}){
      const actor = shooterId ? people.get(shooterId) : null;
      if(first){
        camera.updateMatrixWorld(true);
        camera.getWorldPosition(aimOrigin);
        camera.getWorldDirection(aimDir);
        fpvViewmodel.getMuzzleWorldPos(camera, muzzleVec);
      } else {
        const yaw = actor?.yaw ?? lastSelfState?.facing ?? 0;
        const px = lastSelfState?.x ?? actor?.body?.position?.x ?? 0;
        const py = lastSelfState?.y ?? actor?.body?.position?.y ?? 0;
        const pz = lastSelfState?.z ?? actor?.body?.position?.z ?? 0;
        aimOrigin.set(px, py + 1.38, pz);
        aimDir.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
        if(actor?.props?.ak47?.muzzleAnchor){
          actor.props.ak47.muzzleAnchor.getWorldPosition(muzzleVec);
        } else {
          muzzleVec.copy(aimOrigin).addScaledVector(aimDir, 0.68);
        }
      }
      fpvViewmodel.triggerShot();
      if(actor) actor.akRecoil = 1.0;
      audio.trigger('ak_shot');
      const res = itemCombat.fireAK47({
        origin: aimOrigin,
        dir: aimDir,
        muzzlePos: muzzleVec,
        shooterId,
        worldMeshes,
        playersMap: people,
        remote: false,
        inHand: first
      });
      return {
        ...res,
        origin: [aimOrigin.x, aimOrigin.y, aimOrigin.z],
        dir: [aimDir.x, aimDir.y, aimDir.z],
        pos: [muzzleVec.x, muzzleVec.y, muzzleVec.z]
      };
    },
    reloadAK47(durationSec = 1.4){
      fpvViewmodel.triggerReload(durationSec);
      audio.trigger('ak_reload');
    },
    fireTank({ shooterId } = {}){
      const actor = shooterId ? people.get(shooterId) : null;
      if(first){
        camera.updateMatrixWorld(true);
        camera.getWorldDirection(aimDir);
        fpvViewmodel.getMuzzleWorldPos(camera, muzzleVec);
        aimDir.y += 0.04;
        aimDir.normalize();
      } else {
        const px = lastSelfState?.x ?? actor?.body?.position?.x ?? 0;
        const py = lastSelfState?.y ?? actor?.body?.position?.y ?? 0;
        const pz = lastSelfState?.z ?? actor?.body?.position?.z ?? 0;
        const worldTurretYaw = (actor?.yaw ?? lastSelfState?.facing ?? 0) + (lastSelfState?.turretYaw ?? 0);
        aimDir.set(Math.sin(worldTurretYaw), 0.08, Math.cos(worldTurretYaw)).normalize();
        if(actor?.vehicles?.tank?.muzzleAnchor){
          actor.vehicles.tank.muzzleAnchor.getWorldPosition(muzzleVec);
        } else {
          muzzleVec.set(px + Math.sin(worldTurretYaw) * 3.1, py + 1.48, pz + Math.cos(worldTurretYaw) * 3.1);
        }
      }
      fpvViewmodel.triggerTankFire();
      if(actor){
        actor.tankRecoil = 0.95;
        actor.vehicles?.tank?.setRecoil?.(0.95);
      }
      audio.trigger('tank_fire');
      itemCombat.fireTankShell({
        origin: muzzleVec,
        dir: aimDir,
        shooterId,
        remote: false,
        inHand: first
      });
      return {
        origin: [muzzleVec.x, muzzleVec.y, muzzleVec.z],
        dir: [aimDir.x, aimDir.y, aimDir.z],
        pos: [muzzleVec.x, muzzleVec.y, muzzleVec.z]
      };
    },
    triggerLighterFlare(playerId){
      const actor = playerId ? people.get(playerId) : null;
      fpvViewmodel.triggerLighterFlare();
      actor?.props?.lighter?.triggerFlare?.();
      if(first){
        camera.updateMatrixWorld(true);
        fpvViewmodel.getMuzzleWorldPos(camera, muzzleVec);
      } else if(actor?.props?.lighter?.flameAnchor){
        actor.props.lighter.flameAnchor.getWorldPosition(muzzleVec);
      } else {
        const px = lastSelfState?.x ?? 0, py = lastSelfState?.y ?? 0, pz = lastSelfState?.z ?? 0;
        const yaw = actor?.yaw ?? lastSelfState?.facing ?? 0;
        muzzleVec.set(px + Math.sin(yaw) * 0.45, py + 1.18, pz + Math.cos(yaw) * 0.45);
      }
      itemCombat.emitLighterSparks(muzzleVec);
      audio.trigger('lighter_flick');
      return [muzzleVec.x, muzzleVec.y, muzzleVec.z];
    },
    triggerEatFx(kind = 'bread'){
      fpvViewmodel.triggerEat();
      audio.trigger('eat');
      if(first){
        camera.updateMatrixWorld(true);
        fpvViewmodel.getMuzzleWorldPos(camera, muzzleVec);
      } else {
        const px = lastSelfState?.x ?? 0, py = lastSelfState?.y ?? 0, pz = lastSelfState?.z ?? 0;
        const yaw = lastSelfState?.facing ?? 0;
        muzzleVec.set(px + Math.sin(yaw) * 0.35, py + 1.32, pz + Math.cos(yaw) * 0.35);
      }
      itemCombat.emitEatCrumbs(muzzleVec, kind);
    },
    // Ném một món từ tay mình: vung tay, tính đường bay rồi cho bay ngay. Trả về đường bay để gửi máy chủ
    tossItem(item, {key, color} = {}){
      const self = lastSelfState;
      if(!self) return null;
      const actor = people.get(self.id), k = actor?.build?.scale ?? 1, y = self.y ?? 0, heavy = item === 'lambo' || item === 'tank' ? .84 : 1;
      let yaw;
      if(first){
        camera.updateMatrixWorld(true);
        camera.getWorldDirection(aimDir);
        yaw = Math.atan2(-Math.sin(angle), -Math.cos(angle));
        tossFrom.set(.20, -.10, -.52).applyQuaternion(eyes.quaternion).add(eyes.position);
        tossVel.copy(aimDir).multiplyScalar(6.1); tossVel.y += 1.7;
      } else {
        yaw = self.seated ? actor?.yaw ?? 0 : self.facing ?? actor?.yaw ?? 0;
        const s = Math.sin(yaw), c = Math.cos(yaw), low = self.seated ? .42 : 0;
        tossFrom.set(self.x + s*.34*k - c*.20*k, y + 1.32*k - low, self.z + c*.34*k + s*.20*k);
        tossVel.set(s*4.7, 2.75, c*4.7);
      }
      // Mỗi cú ném lệch nhau một chút, ném liền tay không chồng đống
      tossVel.multiplyScalar(heavy*(.95+Math.random()*.10)).applyAxisAngle(UP_AXIS,(Math.random()-.5)*.13);
      if(!self.seated){ tossVel.x += (self.vx ?? 0)*.75; tossVel.z += (self.vz ?? 0)*.75; }
      tossChest.set(self.x, tossFrom.y, self.z);
      const legs = drops.plan(item, tossChest, tossFrom, tossVel);
      drops.add({key, by:self.id, item, color, legs, left:60000});
      swingArm(self.id, yaw);
      fpvViewmodel.triggerToss();
      audio.trigger('swing');
      return legs;
    },
    cancelToss: drops.cancel,
    // Máy chủ báo có món rơi: của mình thì nhận số hiệu, của bạn khác thì diễn lại cú ném
    showDrop(drop, mine = false){
      const d = drops.add(drop);
      if(d && !mine && drop.age < 400) swingArm(drop.by, d.yaw);
    },
    hideDrop: drops.remove,
    syncDrops: drops.sync,
    nearDrop: drops.near,
    triggerSwing(){
      fpvViewmodel.triggerSwing();
      audio.trigger('swing');
    },
    emitNitro(pos, yaw){
      itemCombat.emitNitroFlame(pos, yaw);
    },
    emitDrift(pos, yaw){
      itemCombat.emitDriftSmoke(pos, yaw);
    },
    playRemoteFx(fx){
      if(!fx) return;
      const actor = fx.id ? people.get(fx.id) : null;
      if(actor){
        if(fx.kind === 'ak_shot') actor.akRecoil = 1.0;
        else if(fx.kind === 'tank_fire'){
          actor.tankRecoil = 0.95;
          actor.vehicles?.tank?.setRecoil?.(0.95);
        } else if(fx.kind === 'lighter_flick'){
          actor.props?.lighter?.triggerFlare?.();
        }
      }
      itemCombat.playRemoteFx(fx, people, worldMeshes);
    },
    rotate(){ targetAngle += Math.PI / 4; },
    markFocus(point){
      focusRing.visible=!!point;
      const selected=point?.person;
      if(focusRing.userData.person!==selected){
        people.get(focusRing.userData.person)?.label.classList.remove('aimed-person');
        people.get(selected)?.label.classList.add('aimed-person');
        focusRing.userData.person=selected;
      }
      if(point)focusRing.position.set(point.x,point.y+.08,point.z);
    },
    heading(){ return angle; },
    getQuality(){ return quality; },
    isAutoQuality(){ return autoQuality; },
    // Đang dịch shader hay còn màn chờ thì tốc độ đo được không nói lên điều gì
    isSettling(){ return warmBusy || gpuLost || loader.isConnected; },
    isStocking(){ return !warmup.idle || stockJobs.length>0 && !mobile; },
    isMobile:mobile,
    frameRate(){return beat;},
    setFrameRate(rate){beat=rate;},
    // Đổi cỡ khung vẽ phải cấp phát lại mọi bộ đệm hậu kỳ (~0,1 s), nên mỗi lần đổi là một bước rõ rệt
    adaptResolution(delta){
      // Mức Vừa, Nhẹ trên máy tính mà chạy dư sức thì cho nét dần lên
      const next=Math.max(.68,Math.min(!mobile && lowerHalf()?1.48:1,resolutionScale+delta));
      if(next===resolutionScale)return false;
      resolutionScale=next;viewportDirty=true;
      return true;
    },
    parkingGateOpen(){return parkingOpen;},
    toggleParkingGate(){
      parkingOpen=!parkingOpen;
      return parkingOpen;
    },
    // q: một mức cụ thể, hoặc 'auto' để máy tự chọn
    setQuality(q){
      autoQuality=q==='auto';
      const tier=autoQuality?guessTier(gpu,mobile):q;
      remember(autoQuality,tier,gpu);
      setQuality(tier);
    },
    // Bộ tự chỉnh đổi mức
    stepQuality(tier){ remember(true,tier,gpu); setQuality(tier); },
    getShader(){return shaderEnabled;},
    setShader(enabled){shaderEnabled=enabled;try{localStorage.setItem('campus-shader',enabled?'on':'off');}catch{}},
    isMuted(){return audio.isMuted();},
    setMuted(m){audio.setMuted(m);},
    triggerAudio(name){audio.trigger(name);},
    triggerTankPuff(playerId){
      const actor = people.get(playerId);
      actor?.vehicles?.tank?.triggerPuff?.();
    },
    getSplatMode(){return splatWanted;},
    getSplatStatus(){return splatLayer.getStatus();},
    setSplatMode(mode){
      if(mode!=='off'&&mode!=='hybrid'&&mode!=='splat')return splatWanted;
      splatWanted=mode;
      if(mode!=='off' && !splatLayer.getStatus().loaded)void ensureSplatLoaded();
      splatLayer.setMode(quality==='low'?'off':mode);
      return splatWanted;
    },
    getSplatTransform(){return splatLayer.getTransform();},
    setSplatTransform(tr){splatLayer.setTransform(tr);},
    lightIncense(){ incenseTimer = 18; audio.trigger('incense'); },
    getClockStatus(){ return atmosphere.getClockStatus(); },
    getTimeMode(){ return atmosphere.getTimeMode(); },
    setTimeMode(m){ atmosphere.setTimeMode(m); },
    getWeather(){ return atmosphere.getWeather(); },
    setWeather(w){ atmosphere.setWeather(w); },
    getAvatarStyle(){ return (avatarStyle === 'mixamo' && mixamoSystem?.isAvailable()) ? 'mixamo' : 'classic'; },
    getMixamoStatus(){ return avatarStyle === 'mixamo' && mixamoSystem ? mixamoSystem.getStatus() : mixamoMotion.getStatus(); },
    async setAvatarStyle(style){
      if(style !== 'mixamo' && style !== 'classic'){
        return {ok:false, style:this.getAvatarStyle(), message:`Kiểu nhân vật không hợp lệ: ${style}`};
      }
      if(style === 'classic'){
        avatarStyle = 'classic';
        for(const actor of people.values()){
          if(actor.mixamo) actor.mixamo.group.visible = false;
        }
        return {ok:true, style:'classic', message:'Đã chuyển sang nhân vật học sinh Classic (với chuyển động Mixamo).'};
      }
      try{ mixamoSystem ??= (await import('/mixamo-character.js')).createMixamoCharacterSystem(T, giCharConfig); }
      catch{ return {ok:false, style:'classic', message:'Chưa tải được kiểu Mixamo. Kiểm tra mạng rồi thử lại nhé.'}; }
      avatarStyle = 'mixamo';
      await mixamoSystem.init();
      if(!mixamoSystem.isAvailable()){
        avatarStyle = 'classic';
        return {
          ok:false,
          style:'classic',
          message:'Chưa có file .fbx Mixamo trong /assets/mixamo/ — đang dùng nhân vật học sinh Classic.'
        };
      }
      for(const actor of people.values()){
        if(!actor.mixamo){
          const lookObj = actor.outfit || {};
          actor.mixamo = mixamoSystem.createInstance(lookObj);
          actor.mixamo.group.visible = false;
          actor.bikeTilt.add(actor.mixamo.group);
        }
      }
      return {ok:true, style:'mixamo', message:'Đã bật nhân vật Mixamo 3D Rigged.'};
    },
    setLocalPreviewAvatar(avatar){
      localPreviewAvatar = avatar ? { ...avatar } : null;
    },
    setRoomBoard(rm, text){ rm.boardText = text; liveBoard.write(rm); },
    showHunt:hunt.show,
    setMatch(id,state){sports.setMatch(id,state);},
    getSportAction(me){ return sports.getNearbyAction(me); },
    getSportStatus(me){return sports.getStatus(me);},
    resetFootball(){ sports.resetFootball(); },
    // Người chơi còn xem thẻ học sinh: vẽ giấu vài khung cho shader, ảnh, bóng đổ vào sẵn máy, sau đó chỉ nạp dần
    // phần còn lại. Bấm vào trường là thấy cảnh ngay, không phải chờ.
    rehearse(player, dt, t){
      if(trial > 9){
        if(warmup.done && t > trialAt && !renderer.getContext().isContextLost()){ trialAt = t + .03; warmup.trickle(scene, o => postfx.compileObject(o, camera), 6); }
        return;
      }
      if(!warmBusy && t < trialAt) return;
      hushed = offstage = true;
      try{ this.render([player], player.id, dt, t); } finally{ hushed = false; }
      if(!warmBusy){ trial++; trialAt = t + .15; }
    },
    render(players, myId, dt, t){
      if(!hushed)offstage=false;
      if(gpuLost || renderer.getContext().isContextLost())return;
      const look=quality==='low'?'low':!shaderEnabled?'plain':quality==='medium'?'lite':'film';
      if(warmBusy){
        if(warmup.done)readyLooks.add(pendingLook);
        else if(look===pendingLook)return;
        else if(readyLooks.has(look))warmup.skip();
        else warmup.reset();
        warmBusy=false;
      }
      // Đổi sang kiểu hình chưa dịch: giữ nguyên khung hình cũ, dịch shader ở luồng nền rồi mới chuyển
      if(warmup.done && !readyLooks.has(look)){
        warmup.reset();showLoader('Đang đổi mức đồ họa');
      }
      if(warmup.done || showCanvasAfterDraw)flushViewport();
      if(!viewWidth||!viewHeight)return;
      if(downTrack && !downTrack.moved && !downTrack.holding && (performance.now() - downTrack.downAt) > 120){
        downTrack.holding = true;
        onEvent({type:'canvas-use',phase:'hold',button:0,pointerType:downTrack.pointerType});
      }
      const self=players.find(p=>p.id===myId);
      // Vừa vào trường thì máy quay đứng ngay ở chỗ mình, không bay từ giữa sân tới
      if(self && self.id!==lastSelfState?.id){camX=self.x;camY=self.y??0;camZ=self.z;}
      lastSelfState=self||null;
      if(self && (self.speed>.2 || pointers.size || Math.abs(targetAngle-angle)>.01))stirred=performance.now();
      const desiredFov = (first && adsActive && self?.held === 'ak47')
        ? 48
        : (first && self?.vehicle === 'lambo' && self?.nitro)
          ? 68
          : 60;
      if(first) targetEyesFov = desiredFov;
      angle += (targetAngle - angle) * Math.min(1, dt * 8);
      const blend=Math.min(1,dt*8);
      if(Math.abs(targetZoom-zoom)>.002 || Math.abs(targetPovZoom-povZoom)>.002 || Math.abs(targetEyesFov-eyes.fov)>.05){
        zoom+=(targetZoom-zoom)*blend;
        povZoom+=(targetPovZoom-povZoom)*blend;
        eyes.fov+=(targetEyesFov-eyes.fov)*Math.min(1,dt*10);
        updateProjection();
      }
      const goalOffset=parkingOpen?parkingGate.slide:0;
      const nextOffset=gateOffset+Math.sign(goalOffset-gateOffset)*Math.min(Math.abs(goalOffset-gateOffset),dt*4.4);
      const next=parkingGateBounds(nextOffset);
      const occupied=players.some(p=>(p.y??0)<2.1 && Math.abs(p.x-next.x)<next.halfX+.38 && Math.abs(p.z-next.z)<next.halfZ+.38);
      if(nextOffset<gateOffset && occupied)parkingOpen=true;
      else{
        gateOffset=nextOffset;
        parkingPanel.position.x=next.x;
        setParkingGateOffset(gateOffset);
      }
      const targetGateScale = isGateClosed() ? 1.0 : 0.17;
      gateSpread += (targetGateScale - gateSpread) * Math.min(1, dt * 5.5);
      grounds.setGate(gateSpread);

      const realism=shaderEnabled && quality!=='low';
      const lite=quality!=='ultra' && quality!=='high';
      giCharStrength.value=realism?((quality==='ultra'||quality==='high')?1.0:0.72):0.0;
      updateSpray(t);
      // Animation môi trường
      flagTime.value = t;
      foliageWindTime.value = t;
      fittings.spin(dt);

      if(lastClockDateAt < 0 || t - lastClockDateAt >= 1.0 || t < lastClockDateAt){
        lastClockDateAt = t;
        cachedClockDate = new Date();
      }
      const now = cachedClockDate;
      const tm = atmosphere.getTimeMode();
      const hVal = tm==='morning' ? 8.5 : tm==='sunset' ? 17.75 : tm==='night' ? 20.5 : (now.getHours() + now.getMinutes()/60 + now.getSeconds()/3600);
      const hAng = -(hVal % 12) * Math.PI/6;
      const mAng = -((hVal % 1) * 60) * Math.PI/30;
      const sAng = -now.getSeconds() * Math.PI/30;
      for(const c of clockHands){ c.hPivot.rotation.z = hAng; c.mPivot.rotation.z = mAng; c.sPivot.rotation.z = sAng; }
      liveBoard.tick(hAng, mAng, sAng);

      if(incenseTimer > 0) incenseTimer = Math.max(0, incenseTimer - dt);
      sports.update(self, dt, t, {yaw:first?angle+Math.PI:people.get(myId)?.yaw, first, where:whereIs});

      // Cutaway thông minh & chế độ "Chỉ 3DGS" (ẩn khối nhà thủ công khi chỉ xem 3DGS)
      const splatOnly = splatWanted === 'splat' && quality !== 'low' && splatLayer.getStatus().loaded;
      const cut = (!first && self) ? getCutaway(self.x, self.z, self.y ?? 0) : null;
      for(let i = 0; i < buildingLayerEntries.length; i++){
        const [bName, bData] = buildingLayerEntries[i];
        const active = cut && cut.building === bName, hold = sightHold[bName];
        // Đang đứng sau nhà: cất mái và những tầng che mất nhân vật, đi qua rồi mới dựng lại
        const want = !active && !first && self ? sightCut(bName, self.x, self.z, self.y ?? 0, angle, cut ? 22/26 : 27/36, hold.keep < 9 ? 2.2 : 1.4) : 9;
        if(want <= hold.keep || active || first){ hold.keep = want; hold.at = t; }
        else if(t - hold.at > .35){ hold.keep = want; hold.at = t; }
        const keep = active ? cut.floor + 1 : hold.keep, n = bData.floors.length;
        bData.roof.visible = !splatOnly && keep > n;
        for(let idx = 0; idx < n; idx++) bData.floors[idx].visible = !splatOnly && idx < keep;
        floorStacks[bName].show(splatOnly ? 0 : Math.max(0, Math.min(n, keep)));
        const shade = hold.shade, solid = !splatOnly && !active && keep <= n;
        if(shade.visible !== solid || (solid && shade.userData.keep !== keep)){
          shade.visible = solid; shade.userData.keep = keep; sightKey = buildingLayerEntries.map(([k]) => sightHold[k].shade.visible ? sightHold[k].keep : 9).join('');
          const [x1, x2, z1, z2] = buildingBoxes[bName], y1 = keep*FLOOR_H + .5, y2 = n*FLOOR_H + 1.1;
          shade.position.set((x1 + x2)/2, (y1 + y2)/2, (z1 + z2)/2); shade.scale.set(x2 - x1 + .8, Math.max(.05, y2 - y1), z2 - z1 + .8); shade.updateMatrix(); shade.updateMatrixWorld(true);
        }
      }
      // Đứng dưới mái tôn: tấm lợp thôi không vẽ nhưng vẫn đổ bóng
      for(const r of lowRoofs){
        const hide = !first && self && roofHides(r, self.x, self.z, self.y ?? 0, angle, cut ? 22/26 : 27/36);
        if(hide) r.at = t;
        const off = Boolean(hide) || (r.off && !first && t - r.at < .35);
        if(off !== r.off){ r.off = off; for(const [mesh, skin] of r.skins) mesh.material = off ? shadeOnly : skin; }
      }
      if(splatOnly !== lastSplatOnly){
        lastSplatOnly = splatOnly;
        for(let i = 0; i < staticCampusNodes.length; i++) staticCampusNodes[i].visible = !splatOnly;
      }
      // Nội thất phòng học chỉ vẽ khi người chơi đủ gần để nhìn thấy
      if(self){
        for(const [bName, bData] of buildingLayerEntries) exposedFloors[bName] = bData.roof.visible ? 9 : bData.floors.filter(f => f.visible).length;
        const near = {ultra:46, high:30, medium:17, low:12}[quality];
        buildings.updateInteriors(self.x, self.y ?? 0, self.z, first ? near : Math.min(near, Math.max(12, 15*zoom)), exposedFloors);
      }
      const showFoliageDetails = quality !== 'low' && !splatOnly;
      campusDecals?.setVisible(showFoliageDetails);

      // Cập nhật bảng phấn sống cho phòng học bạn đang đứng
      if(self){
        liveBoard.show(splatOnly ? null : findRoomAt(self.x, self.z, self.y ?? 0));
      }

      // Camera bám theo mượt cả 3 trục (x, y, z) khi bạn leo tầng 1 -> 2 -> 3 -> 4!
      if(self){
        camX += (self.x - camX) * Math.min(1, dt * 8);
        camY += ((self.y ?? 0) - camY) * Math.min(1, dt * 7);
        camZ += (self.z - camZ) * Math.min(1, dt * 8);
      }
      // Cập nhật thời gian thực, thời tiết, mặt trời/mặt trăng, sao, mưa & toàn bộ đèn trường ban đêm!
      const skyFrame=atmosphere.update(camX,camY,camZ,self,dt,t,realism,camera.position.x,camera.position.z);
      // Hoàng hôn, bình minh: mở khẩu thêm một chút như mắt người, không thì cả sân xỉn đi
      renderer.toneMappingExposure=1.24*(1+.22*skyFrame.twilight*(1-.4*skyFrame.night));
      lampField.setOn(skyFrame.lampOn);
      mem.userData.burn(Math.min(1, incenseTimer / 2.5), t, 1 - .78 * skyFrame.night);
      hunt.update(dt, t, 1 - .6 * skyFrame.night);
      foliageSunDir.value.copy(skyFrame.sunDirection);
      foliageSunColor.value.copy(skyFrame.sunColor);
      realSky.update(realism,quality,skyFrame,t,lite,warmup.done);
      if(realism && warmup.done) realSky.bake(renderer, dt);
      dullMetals(quality==='low',t);
      if(quality==='low'){
        scene.environment=null;
      } else if(realism && (quality==='ultra'||quality==='high')){
        const hdrEnv=warmup.done?realSky.getEnvTexture(renderer):realSky.getEnvStub();
        if(hdrEnv){
          scene.environment=hdrEnv;
          // Trời quang thì ánh trời yếu so với nắng để bóng râm có khối; mây kín thì ánh trời là nguồn sáng chính
          scene.environmentIntensity=T.MathUtils.lerp(.58,1.40,skyFrame.cloudiness*skyFrame.cloudiness)*(1-skyFrame.night)+.304*(1+.75*skyFrame.cloudiness*skyFrame.cloudiness)*skyFrame.night;
        } else {
          updateEnvironmentPhase(skyFrame.envPhase);
        }
      } else {
        updateEnvironmentPhase(skyFrame.envPhase);
      }
      campusShader.update(realism,quality,atmosphere.getWeather(),dt,lite,t,skyFrame.night);
      if(warmup.done && skyFrame.rain>.005 && !rain.baked) rain.bake(renderer, scene, rainCatchers, rainRoofs);
      rain.update({t, dt, amount:skyFrame.rain, damp:campusShader.getRainUniform().value, camera, focus:_rainFocus.set(camX, camY, camZ), night:skyFrame.night, lampOn:skyFrame.lampOn, renderer});
      for(const s of [signage, groundSigns, townSigns, sportSigns]) s.setNight(skyFrame.night);

      if(renderer.shadowMap.enabled){
        _sunOffset.subVectors(sun.position, sun.target.position);
        if(_sunOffset.lengthSq() > 1e-4){
          const shadowSide = sun.shadow.mapSize.x || 2048;
          const radius = (first && self)
            ? 24
            : Math.max(22, Math.min(54, 24 * zoom + 8));
          if(Math.abs(sun.shadow.camera.right - radius) > 0.25){
            Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius });
            sun.shadow.camera.updateProjectionMatrix();
          }
          const fx = (first && self) ? (self.x - Math.sin(angle) * 8) : camX;
          const fy = (first && self) ? (self.y ?? 0) : camY;
          const fz = (first && self) ? (self.z - Math.cos(angle) * 8) : camZ;
          const texel = (2 * radius) / shadowSide;
          _sunDir.copy(_sunOffset).normalize();
          _lightRight.crossVectors(sun.shadow.camera.up, _sunDir);
          if(_lightRight.lengthSq() < 1e-6) _lightRight.set(1, 0, 0);
          else _lightRight.normalize();
          _lightUp.crossVectors(_sunDir, _lightRight).normalize();
          _shadowFocusPos.set(fx, fy, fz);
          const uCoord = Math.round(_shadowFocusPos.dot(_lightRight) / texel) * texel;
          const vCoord = Math.round(_shadowFocusPos.dot(_lightUp) / texel) * texel;
          const wCoord = _shadowFocusPos.dot(_sunDir);
          sun.target.position
            .copy(_lightRight).multiplyScalar(uCoord)
            .addScaledVector(_lightUp, vCoord)
            .addScaledVector(_sunDir, wCoord);
          sun.target.updateMatrixWorld();
          sun.position.copy(sun.target.position).add(_sunOffset);
        }
      }

      itemCombat.update(dt, t, worldMeshes, getGroundY, {camera, sky:skyFrame});
      itemCombat.getShakeOffset(shakeVec);
      if(first && self){
        const seat=self.seated?findOccupiedSeat(self.x,self.z,self.y??0):null;
        const veh = self.vehicle ?? (self.bike ? 'bike' : null);
        const tall = EYE[people.get(myId)?.build?.g] ?? 0;
        const eyeH = self.seated ? (seatProfile[seat?.kind]?.height??.44)+.76 : veh === 'tank' ? 2.15 : veh === 'lambo' ? 1.08 : veh === 'bike' ? 1.43 + tall*.5 : 1.40 + tall;
        eyes.position.set(self.x + shakeVec.x, (self.y ?? 0) + eyeH + shakeVec.y, self.z + shakeVec.z);
        eyes.lookAt(self.x + shakeVec.x - Math.sin(angle), eyes.position.y + Math.tan(pitch), self.z + shakeVec.z - Math.cos(angle));
      } else {
        const dist = cut ? 26 : 36;
        const elev = cut ? 23 : 28;
        overhead.position.set(camX + Math.sin(angle)*dist + shakeVec.x, camY + elev + shakeVec.y, camZ + Math.cos(angle)*dist + shakeVec.z);
        overhead.lookAt(camX, camY + 1.0, camZ);
      }
      camera.updateMatrixWorld();
      const overview = !first && self;
      viewClear.update(dt, overview ? {x:self.x, y:self.y ?? 0, z:self.z, angle, slope:cut ? 22/26 : 27/36} : null, !hadOverview);
      hadOverview = Boolean(overview);
      // Đầu và bụng cùng bị che khỏi máy quay thì hiện hình bóng
      if(!overview) ghostOn = false;
      else if(t - ghostAt > .12 || t < ghostAt){
        ghostAt = t; _toSun.set(Math.sin(angle), cut ? 22/26 : 27/36, Math.cos(angle)).normalize();
        const hidden = h => itemCombat.blocked(_handAt.set(self.x, (self.y ?? 0) + h, self.z), _toSun, 40) === true;
        ghostOn = hidden(1.25) && hidden(.55);
      }
      viewClear.ghost(dt, overview ? people.get(myId)?.body ?? null : null, ghostOn, skyFrame.night);

      // Render & cập nhật animation nhân vật học sinh
      const present = new Set();
      for(const p of players){
        present.add(p.id);
        const isMe = p.id === myId;
        const effectiveAvatar = (isMe && localPreviewAvatar) ? localPreviewAvatar : p.avatar;
        const nextKey = getAvatarKey(effectiveAvatar);
        let actor = people.get(p.id);
        if(!actor){
          const spawnPlayer = (effectiveAvatar !== p.avatar) ? { ...p, avatar: effectiveAvatar } : p;
          actor = createCharacter(T, spawnPlayer, root, scene, avatarStyle === 'mixamo' ? mixamoSystem : null, specialFactory, giCharConfig, mixamoMotion);
          actor.avatarKey = nextKey;
          people.set(p.id, actor);
        } else if(actor.avatarKey !== nextKey){
          if(!sameBuild(actor, effectiveAvatar)){
            scene.remove(actor.body); actor.dispose();
            actor.label.remove();
            if(actor.mixamo) mixamoSystem.disposeInstance(actor.mixamo);
            if(actor.mixamoMotion) mixamoMotion.disposeInstance(actor.mixamoMotion);
            const spawnPlayer = (effectiveAvatar !== p.avatar) ? { ...p, avatar: effectiveAvatar } : p;
            actor = createCharacter(T, spawnPlayer, root, scene, avatarStyle === 'mixamo' ? mixamoSystem : null, specialFactory, giCharConfig, mixamoMotion);
            actor.avatarKey = nextKey;
            people.set(p.id, actor);
          } else {
            updateCharacterAppearance(actor, effectiveAvatar, avatarStyle === 'mixamo' ? mixamoSystem : null);
          }
        }
        // Giải mã tầng và độ cao ghế của người chơi khác (chỉ tính khi tọa độ/map/seated thay đổi)
        let playerInput = p;
        if(!isMe && p.y === undefined){
          if(actor.lastPx !== p.x || actor.lastPz !== p.z || actor.lastPmap !== p.map || actor.lastPseated !== p.seated){
            actor.lastPx = p.x;
            actor.lastPz = p.z;
            actor.lastPmap = p.map;
            actor.lastPseated = p.seated;
            const mFloor = /^f([0-3])_/.exec(p.map ?? '');
            const fIdx = mFloor ? Number(mFloor[1]) : 0;
            const baseY = getGroundY(p.x, p.z, fIdx * FLOOR_H);
            const rSeat = p.seated ? findOccupiedSeat(p.x, p.z, baseY) : null;
            actor.resolvedY = (rSeat && Math.hypot(rSeat.x - p.x, rSeat.z - p.z) < 0.8) ? rSeat.y : baseY;
          }
          if(actor.resolvedY !== undefined){
            playerInput = { ...p, y: actor.resolvedY };
          }
        }
        if(effectiveAvatar !== p.avatar){
          playerInput = playerInput === p ? { ...p, avatar: effectiveAvatar } : { ...playerInput, avatar: effectiveAvatar };
        }
        updateCharacter(actor, playerInput, {
          isMe,
          first, dt, t, camera, projected,
          findSeat:findOccupiedSeat,
          getSurfaceY: getGroundY,
          sport: sports.poseOf(playerInput, isMe),
          posePlayer,
          nightAmt: skyFrame.night,
          isNight: skyFrame.night > 0.25,
          avatarStyle,
          mixamoSystem,
          mixamoMotion,
          specialFactory,
          T,
          turnRate: playerInput.turnRate,
          accel: playerInput.accel,
          viewWidth,
          viewHeight
        });
      }
      for(const [id, a] of people) if(!present.has(id)){
        scene.remove(a.body);
        a.label.remove();
        if(a.mixamo) mixamoSystem.disposeInstance(a.mixamo);
        if(a.mixamoMotion) mixamoMotion.disposeInstance(a.mixamoMotion);
        a.dispose();
        people.delete(id);
      }
      drops.update(t, {people, focus: self ? dropFocus.set(self.x, self.y ?? 0, self.z) : null});
      staff.update(dt, t, camera.position, self);
      // Góc nhìn thứ nhất: bật lửa trên tay (vẽ ở lớp riêng) vẫn phải soi sáng cảnh xung quanh
      const flameInHand = first && self?.held === 'lighter' && self.lighterLit !== false && !self.vehicle && !self.bike && !self.seated;
      handGlow.intensity = flameInHand ? (skyFrame.night > .25 ? 2.6 : 1.1) * (.9 + .06*Math.sin(t*17.3) + .05*Math.sin(t*29.7)) : 0;
      if(flameInHand) handGlow.position.set(.16, -.12, -.62).applyQuaternion(eyes.quaternion).add(eyes.position);
      // Thân của mình đang ẩn: quay theo hướng nhìn để đèn pha luôn rọi ra trước kính lái
      const mine = first ? people.get(myId)?.body : null;
      if(mine) mine.rotation.y = angle + Math.PI;
      glowLights.update(_glowFocus.set(camX, camY + 1, camZ), dt, mine);
      // Khung dịch shader không được vẽ gì (kể cả mặt nước phản chiếu)
      const rendering=warmup.done;
      country.update(realism, skyFrame.night);
      // Ảnh phản chiếu đợi vài nhịp sau khung đầu: gương nhìn thấy cả những thứ ngoài khung hình, lúc đó shader mới về đủ
      realWater.update(realism && !splatOnly,quality,atmosphere.getWeather(),camera,t,dt,lite,rendering && t>shownAt+1.5);
      const rainFactor = Math.max(skyFrame.rain, Math.max(0, skyFrame.cloudiness - .52) * 2.08);
      // Mức Vừa vẽ thẳng ra màn hình, ảnh gương thì vẽ vào khung phụ khác không gian màu: bật gương là mọi shader
      // phải có bản thứ hai và đổi qua đổi lại từng khung. Vũng nước ở mức này soi ảnh trời là đủ
      const puddleMirror = realWater.updatePuddleMirror(rendering && realism && !lite && !splatOnly, quality, rainFactor, camera, t);
      lastPuddleMirror = puddleMirror;
      campusShader.setPuddleMirror(puddleMirror);
      splatLayer.update(camera);
      // Cập nhật âm thanh 3D (bước chân theo bề mặt, xe đạp, gió/chim/mưa/dế, đài phun nước!)
      if(self && !hushed){
        const sy = self.y ?? 0;
        const onStair = staircases.some(st => self.x >= st.x1 && self.x <= st.x2 && self.z >= st.z1 && self.z <= st.z2);
        const inRm = Boolean(findRoomAt(self.x, self.z, sy));
        const surf = inRm ? 'indoor' : onStair ? 'stairs' : (self.x < -34 || Math.abs(self.x) > 66 || self.z < -66) ? 'grass' : 'tile';
        const gY = getGroundY(self.x, self.z, sy);
        audio.update({
          x:self.x, y:sy, z:self.z,
          speed:self.speed ?? 0,
          grounded:Math.abs(sy - gY) < 0.12 && !self.seated,
          bike:Boolean(self.bike),
          vehicle:self.vehicle ?? (self.bike ? 'bike' : null),
          wheelie:self.wheelie ?? 0,
          surface:surf,
          isNight:skyFrame.night > 0.45,
          isRain:atmosphere.getWeather() === 'rain',
          dt
        });
      }
      if(!renderer.shadowMap.autoUpdate && renderer.shadowMap.enabled){
        const key=atmosphere.getTimeMode()+'|'+atmosphere.getWeather()+'|'+(cut?.building??'')+sightKey+'|'+quality;
        const moving=shadowFocus.distanceToSquared(sun.target.position)>7;
        const gateMoving=Math.abs(goalOffset-gateOffset)>.03;
        const interval=(quality==='ultra'||quality==='high')?.20:.36;
        if(key!==shadowKey || (t-lastShadow>=interval && (moving || gateMoving || t-lastShadow>1.4))){
          renderer.shadowMap.needsUpdate=true;
          shadowFocus.copy(sun.target.position);lastShadow=t;shadowKey=key;
        }
      }
      splatLayer.setLighting({
        nightFactor: skyFrame.night,
        rainFactor,
        sunsetFactor: skyFrame.twilight
      });
      const selfVehicle = self?.vehicle ?? (self?.bike ? 'bike' : null);
      const selfGrounded = self
        ? (Math.abs((self.y ?? 0) - getGroundY(self.x, self.z, self.y ?? 0)) < 0.14 && !self.seated)
        : true;
      const usePostFX = realism && (quality === 'ultra' || quality === 'high');
      const aoStrength = splatOnly ? 0.25 : 0.72;
      const bloomStrength = skyFrame.night > 0.25 ? 0.62 : 0.28;
      postfx.setConfig({
        enabled: usePostFX,
        ultra: quality === 'ultra',
        aoStrength,
        bloomStrength,
        contactShadows: quality === 'ultra' || quality === 'high',
        godRays: quality === 'ultra' || quality === 'high',
        aerialPerspective: true,
        nightFactor: skyFrame.night,
        rainFactor,
        twilightFactor: skyFrame.twilight,
        sunDir: skyFrame.sunDirection,
        sunColor: skyFrame.sunColor
      });
      if(!rendering){
        // Lần đầu: chỉ đặt hàng shader, chưa vẽ gì; các khung sau chờ dịch xong mới vẽ
        warmBusy=true;pendingLook=look;
        scene.updateMatrixWorld();              // nhân vật vừa dựng chưa có chỗ đứng thật cho tới lúc này
        const sight=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)), objects=[];
        scene.traverseVisible(o=>{if((o.isMesh||o.isPoints||o.isLine||o.isSprite) && (!o.frustumCulled || sight.intersectsObject(o)))objects.push(o);});
        if(realism)warmup.later(realSky.prepareClouds);
        warmup.begin(scene, objects, function*(){
          if(realism && (quality==='ultra'||quality==='high'))realSky.compileEnv(renderer);
          if(realism)realSky.compileBake(renderer);
          yield;
          const DOZEN=24;
          for(let i=0;i<objects.length;i+=DOZEN){ postfx.compile(camera, objects.slice(i,i+DOZEN), false)(); yield; }
          const restore=postfx.compile(camera, []);
          try{ warmup.compileShadows(scene, camera); }finally{ restore(); }
          yield;
          // Đổi mức đồ họa khi lớp tay cầm đã dựng: bộ shader của nó cũng đổi theo
          const overlay=fpvReal?.getOverlay();
          if(!overlay)return;
          overlay.scene.environment=scene.environment;
          fpvReal.setShadows(look==='film' && !mobile);
          renderer.compile(overlay.scene, overlay.camera);
          warmup.compileShadows(overlay.scene, overlay.camera, overlay.scene);
        });
        return;
      }
      if(first && self){
        // Nắng có tới chỗ đang đứng không: dò một tia về phía mặt trời, vài lần mỗi giây
        if(t-handLight.at>.12 || t<handLight.at){
          handLight.at=t;
          const hit=itemCombat.blocked(_handAt.copy(eyes.position), _toSun.subVectors(sun.position,sun.target.position).normalize(), 90);
          if(hit!==null){handLight.covered=hit?1:0;if(!handLight.used){handLight.used=true;handLight.shade=handLight.covered;}}
        }
        handLight.shade+=(handLight.covered-handLight.shade)*Math.min(1,dt*7);
        giVolume.sample(eyes.position.x,eyes.position.y,eyes.position.z,skyFrame.night,handLight.bounce);
        handLight.environment=scene.environment;handLight.environmentIntensity=scene.environmentIntensity;
        fpvViewmodel.setShadows(look==='film' && !mobile);
        fpvViewmodel.syncLighting(handLight);
      }
      const myPlay = first && self ? sports.poseOf(self, true) : null;
      if(myPlay) myPlay.floor = self.y ?? 0;
      fpvViewmodel.update({
        first,
        avatar: localPreviewAvatar || self?.avatar,
        held: self?.held ?? null,
        foodKind: self?.selectedFood ?? null,
        vehicle: selfVehicle,
        speed: self?.speed ?? 0,
        grounded: selfGrounded,
        vy: self?.vy ?? 0,
        steerInput: self?.steerInput ?? 0,
        lighterLit: self?.lighterLit !== false,
        nitro: Boolean(self?.nitro),
        lamboColor: self?.lamboColor || 'yellow',
        sport: myPlay, ball: myPlay?.ball ? eyes.worldToLocal(_playBall.copy(myPlay.ball)) : null, fov: eyes.fov
      }, dt, t);

      if(first && selfVehicle==='lambo' && !lite && quality!=='low'){
        rearMirror ??= createRearMirror(T, renderer, scene);
        rearMirror.update(eyes, work=>{
          const wet=rain.group.visible;
          rain.group.visible=false; campusShader.setPuddleMirror(null);
          try{ work(); } finally{ rain.group.visible=wet; campusShader.setPuddleMirror(lastPuddleMirror); }
        });
        fpvViewmodel.setRearView(rearMirror.texture);
      } else if(rearMirror) fpvViewmodel.setRearView(null);
      if(first && fpvReal)warmup.hurry(fpvReal.getOverlay().scene);
      if(shownAt===Infinity)shownAt=t;
      postfx.render(camera, fpvReal?.getOverlay());
      warmup.flush();
      if(imagesKept && warmup.idle && t>=releaseAt){releaseAt=t+2;imagesKept=textures.release(renderer)>0;}
      if(loader.isConnected && !renderer.getContext().isContextLost())dropLoader();
      // Nạp dần phần còn lại; khung hình đang chậm thì ba khung mới chen vào một lần
      if(dt<1.3/this.frameRate() || ++sparse%3===0)warmup.trickle(scene, o=>postfx.compileObject(o,camera));
      if(renderer.getContext().isContextLost())return;
      if(!huntReady){huntReady=true;setTimeout(stockUp,hushed?800:2500);}
      if(showCanvasAfterDraw && !hushed){canvas.style.visibility='visible';showCanvasAfterDraw=false;}
    }
  };
}
