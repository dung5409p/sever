import {huntRoomId,huntItems} from '/campus-games.js';
// =============================================================================
// THPT NGUYỄN TRÃI CAMPUS 3D ENGINE (v9)
// - GPU-Instanced 42 Enterable Classrooms (504 4-seater desks, 42 podiums)
// - 5 Walkable Multi-Floor U-Turn Staircases (Floors 1 - 4) + Smart Cutaway
// - Ultra-Clean PBR + Procedural PMREM Reflections + Mobile Adaptive Quality
// - 4 Playable Sports Minigames + Articulated Student Character
// =============================================================================
import {
  FLOOR_H, stalls, mailSpot, tableSpot, canteenTables,
  yardTrees, backTrees, stageUmbrellas, classrooms, benches, staircases, seatProfile, findOccupiedSeat,
  floorSlabs, campusSpots, worldActions, isGateClosed, setGateClosed, parkingGate, parkingGateBounds, setParkingGateOffset, memorialLayout,
  getGroundY, floorOfY, findRoomAt, getCutaway, free, zoneAt, route
} from '/campus.js';
import {createCharacter, updateCharacter, getAvatarKey, updateCharacterAppearance} from '/character.js';
import {createMixamoCharacterSystem} from '/mixamo-character.js';
import {createMixamoMotionSystem} from '/mixamo-retarget.js';
import {createSportsSystem} from '/sports.js';
import {createAtmosphereSystem} from '/atmosphere.js';
import {createCampusShader} from '/campus-shader.js';
import {createRealSky} from '/real-sky.js';
import {createRealWater,createFountainSpray} from '/real-water.js';
import {buildMemorial} from '/memorial.js';
import {createPostFX} from '/postfx.js';
import {createCampusAudio} from '/audio3d.js';
import {createSplatLayer} from '/splat-layer.js';
import {createSpecialItemsFactory} from '/special-items.js';
import {createFpvViewmodel} from '/fpv-viewmodel.js';
import {createItemCombat} from '/item-combat.js';
import {createGIVolume} from '/gi-volume.js';
import {upgradeFoliageMaterial,createCampusGrass,createCampusDecals} from '/foliage-aaa.js';

export {
  FLOOR_H, stalls, mailSpot, tableSpot, classrooms, benches,
  campusSpots, worldActions, isGateClosed, setGateClosed,
  getGroundY, floorOfY, findRoomAt, free, zoneAt, route
};

export function makeScene(T, root, onEvent = () => {}){
  const scene = new T.Scene();
  scene.background = new T.Color(0x6bb8e8);
  scene.fog = new T.FogExp2(0x9fc6e0, 0.00145);

  const mobile=matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints>0 && root.clientWidth<=820;
  const renderer = new T.WebGLRenderer({antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.AgXToneMapping;
  renderer.toneMappingExposure = 1.06;
  const canvas=renderer.domElement;
  canvas.style.visibility='hidden';
  let gpuLost=false,showCanvasAfterDraw=true;
  canvas.addEventListener('webglcontextlost',()=>{
    gpuLost=true;showCanvasAfterDraw=true;
    canvas.style.visibility='hidden';
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    gpuLost=false;
    shadowKey='';
  });
  root.append(canvas);

  const campusShader=createCampusShader();
  const giVolume=createGIVolume(T);
  campusShader.setGIVolume(giVolume);
  const giCharStrength={value:1.0};
  const giCharConfig={giVolume,nightUniform:campusShader.getNightUniform(),strengthUniform:giCharStrength};
  scene.userData.campusGIConfig=giCharConfig;
  const realSky=createRealSky(T,scene);
  const realWater=createRealWater(T,renderer,scene,realSky.lighting);
  let lastPuddleMirror=null;
  realWater.setPuddleExclude(capturing=>{
    campusShader.setPuddleMirror(capturing?null:lastPuddleMirror);
  });
  const postfx=createPostFX(T,renderer,scene);
  const audio=createCampusAudio();
  const splatLayer=createSplatLayer(T,renderer,scene);
  const specialFactory=createSpecialItemsFactory(T);
  void specialFactory.preloadModels();
  const fpvViewmodel=createFpvViewmodel(T,specialFactory);
  const itemCombat=createItemCombat(T,scene,{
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
  const mixamoSystem=createMixamoCharacterSystem(T,giCharConfig);
  const mixamoMotion=createMixamoMotionSystem(T);
  let avatarStyle='classic';
  void mixamoMotion.init().then(res=>{
    onEvent({type:'mixamo-status',status:mixamoMotion.getStatus(),result:res});
  });
  let splatWanted=mobile?'off':'hybrid';
  let splatLoadPromise=null;
  function ensureSplatLoaded(){
    if(splatLoadPromise)return splatLoadPromise;
    splatLoadPromise=splatLayer.load('/assets/splats/campus.splat','/assets/splats/campus.json')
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
  const eyes = new T.PerspectiveCamera(60, 1, 0.08, 320);
  let angle = 0.28, targetAngle = angle, zoom = 1.0, targetZoom = 1.0;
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

  function makeCanvasTex(w, h, draw, repeatX = 1, repeatY = 1, isColor = true){
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(c);
    if(isColor) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = mobile ? Math.min(6, maxAniso) : maxAniso;
    if(repeatX !== 1 || repeatY !== 1){
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  }

  // Async Real PBR WebP Texture Loader (keeps procedural CanvasTexture fallback until loaded -> zero black flash!)
  const pbrLoader = new T.TextureLoader();
  const texAniso = mobile ? Math.min(4, maxAniso) : maxAniso;
  function loadTex(url, {rx = 1, ry = 1, isColor = true, repeat = true} = {}, onLoad){
    pbrLoader.load(url, tex => {
      tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace;
      tex.anisotropy = texAniso;
      if(repeat){
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.repeat.set(rx, ry);
      } else {
        tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
      }
      tex.needsUpdate = true;
      onLoad(tex);
    }, undefined, () => {});
  }
  function applyPBRSet(material, baseName, {rx = 1, ry = 1, normalScale = 0.65, roughness = 1.0, metalness, albedo = true, tint} = {}){
    const base = `/assets/textures/${baseName}`;
    if(albedo){
      loadTex(`${base}_albedo.webp`, {rx, ry, isColor:true}, tex => {
        material.map = tex;
        if(tint !== undefined) material.color.setHex(tint);
        material.needsUpdate = true;
      });
    }
    loadTex(`${base}_normal.webp`, {rx, ry, isColor:false}, tex => {
      material.bumpMap = null;
      material.normalMap = tex;
      material.normalScale = new T.Vector2(normalScale, normalScale);
      material.needsUpdate = true;
    });
    loadTex(`${base}_roughness.webp`, {rx, ry, isColor:false}, tex => {
      material.roughnessMap = tex;
      material.roughness = roughness;
      if(metalness !== undefined) material.metalness = metalness;
      material.needsUpdate = true;
    });
  }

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
  let quality = mobile ? 'medium' : 'ultra', resolutionScale = 1;
  let campusGrass = null, campusDecals = null;
  let lastSplatOnly = false;
  function updateEnvironmentPhase(phase){
    if(quality === 'low'){ scene.environment = null; return; }
    if(phase === envPhase && envRT) return;
    envPhase = phase;
    envRT = getEnvRT(phase);
    scene.environment = envRT?.texture ?? null;
  }
  updateEnvironmentPhase('noon');
  scene.environmentIntensity = 0.44;

  let viewportDirty=true,layoutDirty=true,viewWidth=0,viewHeight=0;
  let bufferWidth=0,bufferHeight=0,bufferRatio=0;
  let lastShadow=-Infinity,shadowKey='';
  const shadowFocus=new T.Vector3(Infinity,0,0);
  const _sunOffset=new T.Vector3(), _sunDir=new T.Vector3(), _lightRight=new T.Vector3(), _lightUp=new T.Vector3(), _shadowFocusPos=new T.Vector3();
  function pixelRatioFor(w,h){
    const ceiling=quality==='ultra'?(mobile?1.75:1.5):quality==='high'?(mobile?1.65:1.5):quality==='medium'?(mobile?1.36:1):.85;
    const pixels=mobile?(quality==='ultra'?1100000:quality==='high'?840000:quality==='medium'?560000:195000)
      :(quality==='ultra'?4500000:quality==='high'?1600000:quality==='medium'?720000:430000);
    const limit=Math.sqrt(pixels/Math.max(1,w*h));
    return Math.max(.45,Math.min(devicePixelRatio,ceiling,limit)*resolutionScale);
  }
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
    if(campusGrass)campusGrass.setVisible(q!=='low'&&!lastSplatOnly);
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
  function sign(words, w, h, x, y, z, parent = scene, bg = '#a82626', ink = '#ffe88a', rotY = 0){
    const tex = makeCanvasTex(512, Math.max(96, Math.round(512 * h / w)), (ctx, cw, ch)=>{
      ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(4, ch * 0.05);
      ctx.strokeRect(8, 8, cw - 16, ch - 16);
      ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.round(Math.min(ch * 0.56, cw / Math.max(words.length * 0.62, 1))) + 'px Arial, system-ui, sans-serif';
      ctx.fillText(words, cw/2, ch*0.53, cw - 24);
    });
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({map:tex, side:T.DoubleSide}));
    m.position.set(x, y, z); m.rotation.y = rotY; parent.add(m); return m;
  }

  // Vật liệu kiến trúc PBR lấy chuẩn từ bảng màu thực tế ảnh Trường THPT Nguyễn Trãi
  // 1) Tường sơn vàng kem ấm đặc trưng (có hạt vữa, vệt thời tiết & bóng chân tường)
  const stuccoTex = makeCanvasTex(512, 512, (ctx, w, h)=>{
    ctx.fillStyle = '#e7c377'; ctx.fillRect(0,0,w,h);
    // Loang sáng tối mềm kiểu sơn vôi trường học lâu năm
    for(let i = 0; i < 38; i++){
      const x = (i*137)%w, y = (i*89)%h, r = 36 + (i*23)%68;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, i%2 ? 'rgba(178,132,68,0.12)' : 'rgba(255,244,205,0.14)');
      g.addColorStop(1, 'rgba(231,195,119,0)');
      ctx.fillStyle = g; ctx.fillRect(x-r, y-r, r*2, r*2);
    }
    for(let i = 0; i < 4200; i++){
      ctx.fillStyle = i % 2 ? 'rgba(138,100,48,0.08)' : 'rgba(255,250,230,0.08)';
      ctx.fillRect((i*97)%w, (i*53)%h, 2, 2);
    }
    // Vệt mưa mảnh từ mái/bậu cửa
    ctx.fillStyle = 'rgba(120,92,55,0.07)';
    for(let x = 14; x < w; x += 46) ctx.fillRect(x, 0, 4, 48 + (x%40));
  }, 3, 3);
  const stuccoBump = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.fillStyle = '#808080'; ctx.fillRect(0,0,w,h);
    for(let i = 0; i < 3600; i++){
      ctx.fillStyle = i % 2 ? '#989898' : '#686868';
      ctx.fillRect((i*61)%w, (i*83)%h, 2, 2);
    }
  }, 3, 3, false);
  const wallCreamMat = new T.MeshStandardMaterial({map:stuccoTex, bumpMap:stuccoBump, bumpScale:0.025, roughness:0.92});
  const roomWallMat  = new T.MeshStandardMaterial({color:0xf3ecd6, roughness:0.88});
  const roomFloorMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(256, 256, (ctx, w, h)=>{
      ctx.fillStyle = '#e5dcc8'; ctx.fillRect(0,0,w,h);
      ctx.strokeStyle = '#beb39e'; ctx.lineWidth = 2;
      for(let i=0;i<w;i+=32){ ctx.strokeRect(i,0,32,h); ctx.strokeRect(0,i,w,32); }
    }, 6, 6), roughness:0.55
  });

  // 2) Cột sơn đỏ thẫm đặc trưng THPT Nguyễn Trãi (sắc đậm, không nhợt nhạt)
  const pillarRedTex = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.fillStyle = '#a62022'; ctx.fillRect(0,0,w,h);
    const baseG = ctx.createLinearGradient(0, h*0.78, 0, h);
    baseG.addColorStop(0, 'rgba(40,8,8,0)'); baseG.addColorStop(1, 'rgba(40,8,8,0.28)');
    ctx.fillStyle = baseG; ctx.fillRect(0, h*0.78, w, h*0.22);
    for(let i = 0; i < 1600; i++){
      ctx.fillStyle = i%2 ? 'rgba(255,190,180,0.06)' : 'rgba(65,10,10,0.09)';
      ctx.fillRect((i*71)%w, (i*43)%h, 2, 2);
    }
  });
  const pillarRedMat     = new T.MeshStandardMaterial({map:pillarRedTex, bumpMap:stuccoBump, bumpScale:0.02, roughness:0.78});
  const concreteWhiteMat = new T.MeshStandardMaterial({color:0xf0ece2, roughness:0.86});
  const corridorShadowMat = new T.MeshStandardMaterial({color:0x66584b, roughness:0.94}); // Trần hành lang tối tạo độ sâu 3D thật!

  // 3) Cửa sổ gỗ chớp xanh cổ vịt + kính phản sáng (chuẩn trường học Việt Nam như ảnh sân sau & mặt tiền!)
  const windowLouverTex = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.fillStyle = '#154638'; ctx.fillRect(0,0,w,h);
    // 2 cánh cửa sổ xanh rêu đậm + ô kính tối phản chiếu trời xanh
    const drawPane = (px, pw) => {
      ctx.fillStyle = '#194f3f'; ctx.fillRect(px, 10, pw, h - 20);
      ctx.strokeStyle = '#0d2e24'; ctx.lineWidth = 5; ctx.strokeRect(px, 10, pw, h - 20);
      // Phần kính trên (sẫm có ánh trời phản chiếu chéo)
      const kg = ctx.createLinearGradient(px, 20, px + pw, h*0.58);
      kg.addColorStop(0, '#2c5b6e'); kg.addColorStop(0.45, '#193340'); kg.addColorStop(1, '#396c7d');
      ctx.fillStyle = kg; ctx.fillRect(px + 10, 22, pw - 20, h*0.48);
      ctx.strokeStyle = '#144234'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(px+10, 22+h*0.24); ctx.lineTo(px+pw-10, 22+h*0.24); ctx.stroke();
      // Nan chớp gỗ xanh nửa dưới
      ctx.fillStyle = '#113a2e';
      for(let y = Math.round(h*0.56); y < h - 20; y += 10) ctx.fillRect(px + 10, y, pw - 20, 4);
    };
    drawPane(8, w/2 - 12);
    drawPane(w/2 + 4, w/2 - 12);
  });
  // Bản đồ phát sáng riêng cho ô kính cửa sổ lớp học (tự bật sáng ấm áp vào buổi tối!)
  const windowEmissiveTex = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.fillStyle = '#000000'; ctx.fillRect(0,0,w,h);
    const drawGlowPane = (px, pw) => {
      const g = ctx.createLinearGradient(px, 22, px, h*0.62);
      g.addColorStop(0, '#fff2c2'); g.addColorStop(1, '#ffcf78');
      ctx.fillStyle = g; ctx.fillRect(px + 12, 24, pw - 24, h*0.44);
      // Khe nan chớp lọt sáng nhẹ
      ctx.fillStyle = '#6e4e22';
      for(let y = Math.round(h*0.58); y < h - 22; y += 10) ctx.fillRect(px + 12, y, pw - 24, 3);
    };
    drawGlowPane(8, w/2 - 12);
    drawGlowPane(w/2 + 4, w/2 - 12);
  });
  const windowLouverMat = new T.MeshPhysicalMaterial({
    map:windowLouverTex, emissive:0xffdfa0, emissiveMap:windowEmissiveTex, emissiveIntensity:0.0,
    roughness:0.32, metalness:0.18, clearcoat:0.55, clearcoatRoughness:0.12
  });
  // Vật liệu đèn tuýp LED trần cho toàn bộ 42 lớp học + nhà vệ sinh + căng tin (tự phát sáng khi tối!)
  const classroomLampMat = new T.MeshStandardMaterial({
    color:0xf2f4f8, emissive:0xfff2cf, emissiveIntensity:0.0, roughness:0.3
  });

  // 4) Gạch bông gió thông tầng sắc nét (có chiều sâu lỗ thoáng tối + viền bê tông sáng)
  const breezeBlockMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(256, 256, (ctx, w, h)=>{
      ctx.fillStyle = '#cfd5dc'; ctx.fillRect(0,0,w,h);
      for(let y = 0; y < h; y += 32) for(let x = 0; x < w; x += 32){
        ctx.strokeStyle = '#9aa3ad'; ctx.lineWidth = 2; ctx.strokeRect(x+1, y+1, 30, 30);
        ctx.fillStyle = '#2d3742'; ctx.fillRect(x+6, y+6, 20, 20);
        ctx.fillStyle = '#b7c0c9'; ctx.fillRect(x+13, y+6, 6, 20); ctx.fillRect(x+6, y+13, 20, 6);
      }
    }, 2, 3), roughness:0.88
  });

  const darkBronzeMat    = new T.MeshStandardMaterial({color:0x4f3822, metalness:0.72, roughness:0.30});
  const goldTrimMat      = new T.MeshStandardMaterial({color:0xd8a852, metalness:0.86, roughness:0.20});
  const steelMat         = new T.MeshPhysicalMaterial({color:0xd8dfe6, metalness:0.90, roughness:0.18, clearcoat:0.55, clearcoatRoughness:0.14, reflectivity:0.92});
  const glassMat         = new T.MeshPhysicalMaterial({color:0x4b8799, roughness:0.08, metalness:0.10, clearcoat:1.0, clearcoatRoughness:0.06, reflectivity:0.9, transparent:true, opacity:0.68});
  const woodDeskMat      = new T.MeshStandardMaterial({color:0xc78d4a, roughness:0.60});
  const woodPodiumMat    = new T.MeshStandardMaterial({color:0x946134, roughness:0.70});
  const deskFrameMat     = new T.MeshStandardMaterial({color:0x363f4c, metalness:0.55, roughness:0.45});
  const boardGreenMat    = new T.MeshStandardMaterial({color:0x174533, roughness:0.80});
  const stairStepMat     = new T.MeshStandardMaterial({color:0xc9c2b6, roughness:0.82});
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
  const darkGraniteMat   = new T.MeshStandardMaterial({
    map: makeCanvasTex(128, 128, (ctx, w, h)=>{
      ctx.fillStyle = '#1b1f26'; ctx.fillRect(0,0,w,h);
      for(let i = 0; i < 1200; i++){
        ctx.fillStyle = i % 3 ? 'rgba(255,255,255,0.06)' : 'rgba(110,122,138,0.08)';
        ctx.fillRect((i*37)%w, (i*73)%h, 2, 2);
      }
    }, 3, 3), roughness:0.26, metalness:0.25
  });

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

  // Procedural leaves with independent positions and a matching relief texture.
  function makeFoliageMat(base,light,shade){
    let seed=19;
    const rng=()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
    const leaves=Array.from({length:2450},()=>({
      x:rng()*512,y:rng()*512,r:3+rng()*11,angle:rng()*Math.PI*2,type:rng()
    }));
    const draw=(ctx,w,h,gray)=>{
      ctx.fillStyle=gray?'#676767':shade;ctx.fillRect(0,0,w,h);
      ctx.save();ctx.scale(w/512,h/512);
      for(const leaf of leaves){
        const {x,y,r,angle,type}=leaf;
        const xs=x<r?[x,x+512]:x>512-r?[x,x-512]:[x];
        const ys=y<r?[y,y+512]:y>512-r?[y,y-512]:[y];
        for(const px of xs)for(const py of ys){
          ctx.save();ctx.translate(px,py);ctx.rotate(angle);
          ctx.fillStyle=gray?(type>.69?'#acacac':'#808080'):(type>.81?light:type<.30?shade:base);
          ctx.beginPath();ctx.moveTo(-r,0);ctx.quadraticCurveTo(0,-r*.69,r,0);
          ctx.quadraticCurveTo(0,r*.58,-r,0);ctx.fill();
          ctx.strokeStyle=gray?'#9a9a9a':'#ffffff1b';ctx.lineWidth=.55;
          ctx.beginPath();ctx.moveTo(-r*.74,0);ctx.lineTo(r*.76,0);ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    };
    const tex=makeCanvasTex(512,512,(ctx,w,h)=>draw(ctx,w,h,false),2,2);
    const bump=makeCanvasTex(256,256,(ctx,w,h)=>draw(ctx,w,h,true),2,2,false);
    return new T.MeshStandardMaterial({map:tex,bumpMap:bump,bumpScale:.043,roughness:.82});
  }
  const foliageDarkMat=makeFoliageMat('#35512c','#56703b','#213820');
  const foliageMidMat=makeFoliageMat('#486334','#6a813f','#2c4726');
  const foliageLightMat=makeFoliageMat('#60763a','#8a984a','#39582b');
  const barkMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(128, 128, (ctx, w, h)=>{
      ctx.fillStyle = '#4e3a2b'; ctx.fillRect(0,0,w,h);
      for(let x = 0; x < w; x += 4){ ctx.fillStyle = x%8 ? '#3a291e' : '#634c3a'; ctx.fillRect(x, 0, 2, h); }
    }, 2, 3), roughness:0.95
  });
  // Alpha-tested tropical leaf cluster cards with subtle vertex wind-sway
  const foliageWindTime = {value: 0};
  const fallbackLeafTex = makeCanvasTex(256, 256, (ctx, w, h)=>{
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#3c4c28'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(w*0.5, h*0.92); ctx.quadraticCurveTo(w*0.48, h*0.5, w*0.52, h*0.14); ctx.stroke();
    let s = 42;
    const rng = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const cols = ['#2f5a29', '#3e7030', '#4f8236', '#61933e', '#264a22'];
    for(let i = 0; i < 64; i++){
      const ang = rng() * Math.PI * 2;
      const dist = (0.08 + Math.sqrt(rng()) * 0.36) * w;
      const lx = w*0.5 + Math.cos(ang) * dist, ly = h*0.5 + Math.sin(ang) * dist * 0.92;
      const r = 13 + rng() * 19;
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(ang + (rng() - 0.5) * 0.9);
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.quadraticCurveTo(0, -r*0.56, r, 0);
      ctx.quadraticCurveTo(0, r*0.56, -r, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(180,220,120,0.22)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-r*0.75, 0); ctx.lineTo(r*0.75, 0); ctx.stroke();
      ctx.restore();
    }
  });
  const leafCardMat = new T.MeshStandardMaterial({
    map: fallbackLeafTex, alphaTest: 0.45, side: T.DoubleSide, roughness: 0.78, metalness: 0.0
  });
  loadTex('/assets/textures/foliage_leaf.webp', {isColor:true, repeat:false}, tex => {
    leafCardMat.map = tex;
    leafCardMat.needsUpdate = true;
  });
  leafCardMat.customProgramCacheKey = () => 'campus-foliage-wind-v1';
  leafCardMat.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = foliageWindTime;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vec4 wPosLeaf = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
wPosLeaf = instanceMatrix * wPosLeaf;
#endif
wPosLeaf = modelMatrix * wPosLeaf;
float sway = sin(uWindTime * 1.85 + wPosLeaf.x * 0.45 + wPosLeaf.z * 0.38) * 0.085
           + cos(uWindTime * 3.1 + wPosLeaf.y * 0.9) * 0.032;
transformed.x += sway * (uv.y);
transformed.z += sway * 0.55 * (uv.y);`
    );
  };
  const foliageSunDir = { value: new T.Vector3(0.45, 0.72, 0.52).normalize() };
  const foliageSunColor = { value: new T.Color(0xfff1d0) };
  const foliageNight = campusShader.getNightUniform();
  upgradeFoliageMaterial(T, leafCardMat, {
    windTime: foliageWindTime,
    sunDir: foliageSunDir,
    sunColor: foliageSunColor,
    nightFactor: foliageNight,
    isLeafCard: true
  });
  for(const fMat of [foliageDarkMat, foliageMidMat, foliageLightMat]){
    upgradeFoliageMaterial(T, fMat, {
      windTime: foliageWindTime,
      sunDir: foliageSunDir,
      sunColor: foliageSunColor,
      nightFactor: foliageNight,
      isLeafCard: false
    });
  }

  // =========================================================================
  // 3. HỆ THỐNG NHÓM TẦNG & CẮT MÁI THÔNG MINH (CUTAWAY) CHO 4 TÒA NHÀ
  // =========================================================================
  const preWorldObjects = new Set(scene.children);
  const buildingLayers = {
    main:  {floors:[new T.Group(),new T.Group(),new T.Group(),new T.Group()], roof:new T.Group()},
    left:  {floors:[new T.Group(),new T.Group(),new T.Group()],               roof:new T.Group()},
    right: {floors:[new T.Group(),new T.Group(),new T.Group()],               roof:new T.Group()},
    rear:  {floors:[new T.Group(),new T.Group(),new T.Group(),new T.Group()], roof:new T.Group()}
  };
  for(const b of Object.values(buildingLayers)){
    b.floors.forEach(fg => scene.add(fg));
    scene.add(b.roof);
  }

  // Mái ngói 4 mái (Hip Roof) chuẩn hình học gắn trực tiếp vào group roof của từng tòa nhà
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
      box(rx*2 + 0.3, 0.24, 0.34, 0x8f291b, 0, h + 0.06, 0, g, false);
    } else {
      const rz = Math.max(0.2, hd - hw * 0.9), sl = Math.hypot(hw, h), hs = Math.hypot(hd - rz, h);
      const A=[-hw,0,hd], B=[hw,0,hd], C=[hw,0,-hd], D=[-hw,0,-hd], R1=[0,h,rz], R2=[0,h,-rz];
      addTri(B,C,R2,-hd*ts,0,hd*ts,0,rz*ts,sl*ts); addTri(B,R2,R1,-hd*ts,0,rz*ts,sl*ts,-rz*ts,sl*ts);
      addTri(D,A,R1,-hd*ts,0,hd*ts,0,rz*ts,sl*ts); addTri(D,R1,R2,-hd*ts,0,rz*ts,sl*ts,-rz*ts,sl*ts);
      addTri(A,B,R1,-hw*ts,0,hw*ts,0,0,hs*ts); addTri(C,D,R2,-hw*ts,0,hw*ts,0,0,hs*ts);
      box(0.34, 0.24, rz*2 + 0.3, 0x8f291b, 0, h + 0.06, 0, g, false);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, roofMat);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
    return g;
  }

  // =========================================================================
  // 4. NỀN ĐẤT, ĐƯỜNG PHỐ, SÂN CHÍNH GẠCH ĐỎ, SÂN BÓNG ĐÁ & SÂN SAU THỂ THAO
  // =========================================================================
  // Đồng ruộng Thái Bình rộng bao quanh trường (vân ô ruộng xanh mướt nhiều tông, KHÔNG còn nền phẳng 1 màu!)
  const riceFieldMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(512, 512, (ctx, w, h)=>{
      ctx.fillStyle = '#47783c'; ctx.fillRect(0,0,w,h);
      const greens = ['#3f7438','#4f883e','#5d9843','#366734','#689e47','#487e3c'];
      for(let r = 0; r < 6; r++) for(let c = 0; c < 6; c++){
        ctx.fillStyle = greens[(r*5 + c*3) % greens.length];
        ctx.fillRect(c*(w/6)+2, r*(h/6)+2, w/6-4, h/6-4);
        // Rãnh luống lúa mảnh
        ctx.fillStyle = 'rgba(24,52,20,0.14)';
        for(let l = 4; l < h/6 - 4; l += 8) ctx.fillRect(c*(w/6)+3, r*(h/6)+l, w/6-6, 2);
      }
      ctx.strokeStyle = '#6f7854'; ctx.lineWidth = 4;
      for(let i = 0; i <= 6; i++){
        ctx.beginPath(); ctx.moveTo(i*w/6, 0); ctx.lineTo(i*w/6, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i*h/6); ctx.lineTo(w, i*h/6); ctx.stroke();
      }
    }, 6, 6), roughness:0.95
  });
  box(460, 0.6, 440, riceFieldMat, 0, -0.35, -10, scene, false);

  // Đường nhựa ngoài cổng trường tông xanh-xám đá đậm (MeshPhysicalMaterial cho phản chiếu mưa!)
  const asphaltMat = new T.MeshPhysicalMaterial({
    map: makeCanvasTex(256, 256, (ctx, w, h)=>{
      ctx.fillStyle = '#3f505e'; ctx.fillRect(0,0,w,h);
      ctx.fillStyle = 'rgba(26,35,44,0.22)'; ctx.fillRect(0, 62, w, 34); ctx.fillRect(0, 160, w, 34);
      for(let i = 0; i < 2400; i++){
        ctx.fillStyle = i%2 ? 'rgba(210,225,238,0.06)' : 'rgba(18,24,30,0.11)';
        ctx.fillRect((i*41)%w, (i*67)%h, 2, 2);
      }
    }, 26, 2), roughness:0.95, clearcoat:0.0, clearcoatRoughness:0.12
  });
  box(320, 0.08, 14, asphaltMat, 0, -0.02, 46.5, scene, false);
  for(let x = -110; x <= 110; x += 8) box(3.6, 0.03, 0.22, 0xf2e8c4, x, 0.03, 46.5, scene, false);

  // Nền bê tông xám-xanh bao quanh sân chính & đường nội bộ lán xe (chuẩn độ tương phản ảnh flycam!)
  const concreteGroundMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(512, 512, (ctx, w, h)=>{
      ctx.fillStyle = '#6c7d8b'; ctx.fillRect(0,0,w,h);
      ctx.strokeStyle = 'rgba(42,52,62,0.24)'; ctx.lineWidth = 2;
      for(let i = 0; i < w; i += 128){ ctx.strokeRect(i, 0, 128, h); ctx.strokeRect(0, i, w, 128); }
      for(let i = 0; i < 24; i++){
        const px = (i*139)%w, py = (i*83)%h, pr = 38 + (i*31)%65;
        const g = ctx.createRadialGradient(px, py, 4, px, py, pr);
        g.addColorStop(0, i%2 ? 'rgba(148,164,178,0.18)' : 'rgba(54,68,80,0.16)');
        g.addColorStop(1, 'rgba(108,125,139,0)');
        ctx.fillStyle = g; ctx.fillRect(px-pr, py-pr, pr*2, pr*2);
      }
      for(let i = 0; i < 2400; i++){
        ctx.fillStyle = i%2 ? 'rgba(255,255,255,0.04)' : 'rgba(26,34,42,0.07)';
        ctx.fillRect((i*73)%w, (i*31)%h, 2, 2);
      }
    }, 12, 12), roughness:0.92
  });
  box(134, 0.09, 120, concreteGroundMat, 0, -0.04, -8, scene, false);

  // Sân sau bê tông cũ có vết loang ẩm tự nhiên giống hệt ảnh "sân sau của trường_2.jpg"!
  const backyardConcreteMat = new T.MeshStandardMaterial({
    map: makeCanvasTex(512, 512, (ctx, w, h)=>{
      ctx.fillStyle = '#8795a1'; ctx.fillRect(0,0,w,h);
      for(let i = 0; i < 34; i++){
        const px = (i*127)%w, py = (i*73)%h, pr = 34 + (i*41)%85;
        const g = ctx.createRadialGradient(px, py, 5, px, py, pr);
        g.addColorStop(0, i%3===0 ? 'rgba(176,184,192,0.34)' : 'rgba(72,88,104,0.26)');
        g.addColorStop(1, 'rgba(135,149,161,0)');
        ctx.fillStyle = g; ctx.fillRect(px-pr, py-pr, pr*2, pr*2);
      }
      ctx.strokeStyle = 'rgba(54,64,74,0.22)'; ctx.lineWidth = 2;
      for(let i = 0; i < w; i += 128){ ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(w,i); ctx.stroke(); }
    }, 4, 2), roughness:0.93
  });
  box(74, 0.06, 28, backyardConcreteMat, 2, -0.01, -51.5, scene, false);

  // Sân chính gạch đỏ nung có bó vỉa bê tông viền sắc nét tách khỏi đường bê tông xung quanh
  const mainYard = new T.Mesh(new T.BoxGeometry(50, 0.08, 43.5), redBrickMat);
  mainYard.position.set(0, -0.01, 3.2); mainYard.receiveShadow = true; scene.add(mainYard);
  box(50.4, 0.10, 0.28, concreteWhiteMat, 0, 0.0, 25.05, scene, false);
  box(0.28, 0.10, 43.8, concreteWhiteMat, -25.1, 0.0, 3.2, scene, false);
  box(0.28, 0.10, 43.8, concreteWhiteMat,  25.1, 0.0, 3.2, scene, false);

  // Vạch kẻ trắng tập trung chào cờ & dòng chữ kỷ niệm 60 năm THPT Nguyễn Trãi giữa sân
  const yardTextTex = makeCanvasTex(1024, 512, (ctx, w, h)=>{
    ctx.clearRect(0,0,w,h);
    ctx.strokeStyle = 'rgba(255,248,238,0.42)'; ctx.lineWidth = 4;
    for(let x = 55; x < w - 40; x += 102){ ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x, h - 12); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(30, 55); ctx.lineTo(w-30, 55); ctx.moveTo(30, h-45); ctx.lineTo(w-30, h-45); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,238,0.68)'; ctx.lineWidth = 6;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 124px Arial, system-ui, sans-serif'; ctx.strokeText('60 NĂM', w/2, 132);
    ctx.font = '800 80px Arial, system-ui, sans-serif';  ctx.strokeText('THPT', w/2, 244);
    ctx.font = '900 108px Arial, system-ui, sans-serif'; ctx.strokeText('NGUYỄN TRÃI', w/2, 372);
  });
  const yardTextMesh = new T.Mesh(new T.PlaneGeometry(25, 13.5), new T.MeshBasicMaterial({map:yardTextTex, transparent:true, depthWrite:false}));
  yardTextMesh.rotation.x = -Math.PI/2; yardTextMesh.position.set(0, 0.04, -3.2); scene.add(yardTextMesh);

  // Sân bóng đá cỏ nhân tạo 2 tông xanh đậm-tươi sắc nét (như ảnh bên trái trường!)
  const turfTex = makeCanvasTex(512, 768, (ctx, w, h)=>{
    for(let i = 0; i < 14; i++){ ctx.fillStyle = i%2 ? '#1a6b3d' : '#2a8f50'; ctx.fillRect(0, i*(h/14), w, h/14 + 1); }
    for(let i = 0; i < 3000; i++){
      ctx.fillStyle = i%2 ? 'rgba(255,255,220,0.04)' : 'rgba(8,36,18,0.07)';
      ctx.fillRect((i*83)%w, (i*131)%h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 7;
    ctx.strokeRect(24, 24, w-48, h-48);
    ctx.beginPath(); ctx.moveTo(24, h/2); ctx.lineTo(w-24, h/2); ctx.stroke();
    ctx.beginPath(); ctx.arc(w/2, h/2, 68, 0, Math.PI*2); ctx.stroke();
    ctx.strokeRect(w/2-110, 24, 220, 92); ctx.strokeRect(w/2-110, h-116, 220, 92);
  });
  for(const material of [wallCreamMat,pillarRedMat,roomWallMat])campusShader.apply(material,'plaster');
  for(const material of [concreteWhiteMat,concreteGroundMat,backyardConcreteMat,stairStepMat,breezeBlockMat])campusShader.apply(material,'concrete');
  for(const material of [tileRoofMat,weatheredTileRoofMat])campusShader.apply(material,'roof');
  for(const material of [woodDeskMat,woodPodiumMat])campusShader.apply(material,'wood');
  for(const material of [darkGraniteMat])campusShader.apply(material,'stone');
  for(const material of [windowLouverMat,roomFloorMat])campusShader.apply(material,'glazed');
  campusShader.apply(redBrickMat,'paving');
  campusShader.apply(asphaltMat,'asphalt');
  campusShader.apply(riceFieldMat,'green');
  const turfMat = new T.MeshStandardMaterial({map:turfTex, roughness:0.95});
  const turfMesh = new T.Mesh(new T.PlaneGeometry(22, 38), turfMat);
  turfMesh.rotation.x = -Math.PI/2; turfMesh.position.set(-51, 0.03, 3); turfMesh.receiveShadow = true; scene.add(turfMesh);

  // Wire Real PBR WebP Texture Sets (all 29 textures in /assets/textures/) with instant Canvas fallback
  applyPBRSet(redBrickMat,          'courtyard_tile', {rx:24, ry:22, normalScale:0.85, roughness:1.0});
  applyPBRSet(wallCreamMat,         'plaster_cream',  {rx:3,  ry:3,  normalScale:0.45, roughness:1.0});
  applyPBRSet(pillarRedMat,         'pillar_red',     {rx:1,  ry:2,  normalScale:0.40, roughness:1.0});
  applyPBRSet(tileRoofMat,          'roof_metal',     {rx:1,  ry:1,  normalScale:0.95, roughness:0.95, metalness:0.22});
  applyPBRSet(weatheredTileRoofMat, 'roof_metal',     {rx:1,  ry:1,  normalScale:0.95, roughness:1.0,  metalness:0.16, tint:0xd6bab0});
  applyPBRSet(asphaltMat,           'asphalt',        {rx:26, ry:2,  normalScale:0.75, roughness:1.0});
  applyPBRSet(concreteGroundMat,    'asphalt',        {rx:12, ry:12, normalScale:0.55, roughness:1.0, albedo:false});
  applyPBRSet(riceFieldMat,         'grass',          {rx:18, ry:18, normalScale:0.65, roughness:1.0});
  applyPBRSet(turfMat,              'grass',          {rx:14, ry:14, normalScale:0.60, roughness:1.0, albedo:false});
  applyPBRSet(brickBorderMat,       'brick_border',   {rx:4,  ry:1,  normalScale:0.95, roughness:1.0});
  applyPBRSet(woodDeskMat,          'wood_desk',      {rx:1,  ry:1,  normalScale:0.40, roughness:1.0, tint:0xffffff});
  applyPBRSet(woodPodiumMat,        'wood_desk',      {rx:1,  ry:1,  normalScale:0.40, roughness:1.0, tint:0xd6b896});
  for(const [lx, lz] of [[-62.4,-14],[-62.4,20],[-39.6,-14],[-39.6,20]]){
    cyl(0.11, 10.5, 0x8d97a2, lx, 5.25, lz); box(1.1, 0.35, 0.35, 0xf2f4f8, lx, 10.5, lz);
  }
  for(const gz of [-15.8, 21.8]){
    const dir = gz < 0 ? -1 : 1;
    cyl(0.11, 2.5, 0xf7f9fb, -54.2, 1.25, gz); cyl(0.11, 2.5, 0xf7f9fb, -47.8, 1.25, gz);
    box(6.6, 0.16, 0.16, 0xf7f9fb, -51, 2.5, gz);
    const netMat = mat(0xffffff, {transparent:true, opacity:0.35, roughness:0.9});
    box(6.5, 2.4, 0.08, netMat, -51, 1.22, gz + dir*1.1, scene, false);
    box(0.08, 2.4, 1.15, netMat, -54.2, 1.22, gz + dir*0.55, scene, false);
    box(0.08, 2.4, 1.15, netMat, -47.8, 1.22, gz + dir*0.55, scene, false);
  }
  cyl(0.08, 1.4, 0x385773, -39.2, 0.7, 3.0);
  sign('ĐẶT BÓNG (E)', 1.7, 0.45, -39.2, 1.55, 3.0, scene, '#1e5b3a', '#fff6d1', Math.PI/2);

  // =========================================================================
  // 5. DỰNG 42 PHÒNG HỌC THẬT (GPU INSTANCING SIÊU NHẸ CHO MOBILE!) + 5 CẦU THANG
  // =========================================================================
  // Gom toàn bộ nội thất theo từng [building][floor] để vừa InstancedMesh vừa ẩn/hiện tầng mượt mà!
  const instBuckets = {};
  for(const bName of ['main','left','right','rear']){
    instBuckets[bName] = buildingLayers[bName].floors.map(()=>({
      deskTop:[], deskLeg:[], benchTop:[], benchLeg:[],
      podium:[], tDesk:[], tChair:[], boardFrame:[], boardSurf:[],
      baluster:[], pillar:[], stairStep:[], lampTube:[]
    }));
  }
  const m4 = new T.Matrix4(), q4 = new T.Quaternion(), vPos = new T.Vector3(), vScl = new T.Vector3(), yAxis = new T.Vector3(0,1,0);
  function pushM(arr, x, y, z, sx = 1, sy = 1, sz = 1, rotY = 0){
    vPos.set(x, y, z); vScl.set(sx, sy, sz); q4.setFromAxisAngle(yAxis, rotY);
    arr.push(new T.Matrix4().compose(vPos, q4, vScl));
  }

  // Xây 42 phòng học với tường thật, cửa mở thật, cửa sổ kính, quạt trần & 2 dãy x 6 bàn 4 chỗ + bục giảng + bàn GV
  const ceilingFans = [];
  for(const rm of classrooms){
    const fg = buildingLayers[rm.building].floors[rm.floor];
    const bk = instBuckets[rm.building][rm.floor];
    const y = rm.y, h = FLOOR_H;
    const wX = rm.x2 - rm.x1, wZ = rm.z2 - rm.z1;

    // Sàn phòng học lát gạch men sáng
    box(wX, 0.14, wZ, roomFloorMat, rm.cx, y + 0.05, rm.cz, fg, false);

    // Tường phòng (có ô cửa ra vào 1.9m mở thật + ô cửa sổ kính sáng!)
    const wt = 0.24;
    const doorHalf = 0.95;
    if(rm.orient === 'X'){
      // Tường sau (Bắc, z1) có 2 ô cửa sổ kính lớn nhìn ra sân sau
      box(wX, 1.05, wt, wallCreamMat, rm.cx, y + 0.52, rm.z1 + wt/2, fg, true);
      box(wX, 0.95, wt, wallCreamMat, rm.cx, y + h - 0.48, rm.z1 + wt/2, fg, false);
      for(const px of [rm.x1+1.1, rm.cx, rm.x2-1.1]) box(1.9, 1.65, wt, wallCreamMat, px, y + 1.85, rm.z1 + wt/2, fg, false);
      for(const wx of [rm.cx - 2.6, rm.cx + 2.6]){ box(3.1, 1.55, 0.14, windowLouverMat, wx, y + 1.85, rm.z1 + wt/2, fg, false); box(3.26, 0.09, 0.34, concreteWhiteMat, wx, y + 1.07, rm.z1 + wt/2, fg, false); }
      // Tường trái & phải (dùng tường vàng ngoài ở 2 đầu hồi, thụt 0.26m tránh 100% lỗi z-fighting sọc nháy!)
      const lMat = Math.abs(rm.x1 - (-26.0)) < 0.2 ? wallCreamMat : roomWallMat;
      const rMat = Math.abs(rm.x2 - ( 26.0)) < 0.2 ? wallCreamMat : roomWallMat;
      box(wt, h, wZ - 0.28, lMat, rm.x1 + wt/2, y + h/2, rm.cz, fg, true);
      box(wt, h, wZ - 0.28, rMat, rm.x2 - wt/2, y + h/2, rm.cz, fg, true);
      // Tường trước (Nam, z2): mở cửa thật rộng 1.9m + cửa sổ hành lang
      const dl = rm.doorCenter - doorHalf, dr = rm.doorCenter + doorHalf;
      if(dl - rm.x1 > 0.1){
        const sw = dl - rm.x1, sx = (rm.x1 + dl)/2;
        box(sw, 1.05, wt, wallCreamMat, sx, y + 0.52, rm.z2 - wt/2, fg, true);
        box(sw, 1.0,  wt, wallCreamMat, sx, y + h - 0.5, rm.z2 - wt/2, fg, false);
        box(sw - 0.2, 1.55, 0.12, windowLouverMat, sx, y + 1.82, rm.z2 - wt/2, fg, false);
      }
      if(rm.x2 - dr > 0.1){
        const sw = rm.x2 - dr, sx = (dr + rm.x2)/2;
        box(sw, 1.05, wt, wallCreamMat, sx, y + 0.52, rm.z2 - wt/2, fg, true);
        box(sw, 1.0,  wt, wallCreamMat, sx, y + h - 0.5, rm.z2 - wt/2, fg, false);
        box(sw - 0.2, 1.55, 0.12, windowLouverMat, sx, y + 1.82, rm.z2 - wt/2, fg, false);
      }
      // Trán cửa trên ô cửa mở + biển tên lớp!
      box(doorHalf*2 + 0.1, h - 2.35, wt, wallCreamMat, rm.doorCenter, y + 2.35 + (h - 2.35)/2, rm.z2 - wt/2, fg, false);
      sign(rm.name, 1.75, 0.36, rm.doorCenter, y + 2.68, rm.z2 + 0.03, fg, '#1c4d7a', '#fff4cc', 0);
    } else {
      const isLeft = rm.orient === 'ZL';
      const outX = isLeft ? rm.x1 + wt/2 : rm.x2 - wt/2;
      const corX = isLeft ? rm.x2 - wt/2 : rm.x1 + wt/2;
      const signRot = isLeft ? Math.PI/2 : -Math.PI/2;
      const signX = isLeft ? rm.x2 + 0.03 : rm.x1 - 0.03;
      // Tường ngoài có cửa sổ thoáng
      box(wt, 1.05, wZ, wallCreamMat, outX, y + 0.52, rm.cz, fg, true);
      box(wt, 0.95, wZ, wallCreamMat, outX, y + h - 0.48, rm.cz, fg, false);
      for(const pz of [rm.z1+1.1, rm.cz, rm.z2-1.1]) box(wt, 1.65, 1.9, wallCreamMat, outX, y + 1.85, pz, fg, false);
      for(const wz of [rm.cz - 2.6, rm.cz + 2.6]){ box(0.14, 1.55, 3.1, windowLouverMat, outX, y + 1.85, wz, fg, false); box(0.34, 0.09, 3.26, concreteWhiteMat, outX, y + 1.07, wz, fg, false); }
      // Tường ngăn Bắc & Nam (thụt 0.28m khỏi mặt tường ngoài -> hết sạch lỗi sọc nháy góc!)
      box(wX - 0.28, h, wt, wallCreamMat, rm.cx, y + h/2, rm.z1 + wt/2, fg, true);
      box(wX - 0.28, h, wt, wallCreamMat, rm.cx, y + h/2, rm.z2 - wt/2, fg, true);
      // Tường hành lang mở cửa thật rộng 1.9m
      const dl = rm.doorCenter - doorHalf, dr = rm.doorCenter + doorHalf;
      if(dl - rm.z1 > 0.1){
        const sw = dl - rm.z1, sz = (rm.z1 + dl)/2;
        box(wt, 1.05, sw, wallCreamMat, corX, y + 0.52, sz, fg, true);
        box(wt, 1.0,  sw, wallCreamMat, corX, y + h - 0.5, sz, fg, false);
        box(0.12, 1.55, sw - 0.2, windowLouverMat, corX, y + 1.82, sz, fg, false);
      }
      if(rm.z2 - dr > 0.1){
        const sw = rm.z2 - dr, sz = (dr + rm.z2)/2;
        box(wt, 1.05, sw, wallCreamMat, corX, y + 0.52, sz, fg, true);
        box(wt, 1.0,  sw, wallCreamMat, corX, y + h - 0.5, sz, fg, false);
        box(0.12, 1.55, sw - 0.2, windowLouverMat, corX, y + 1.82, sz, fg, false);
      }
      box(wt, h - 2.35, doorHalf*2 + 0.1, wallCreamMat, corX, y + 2.35 + (h - 2.35)/2, rm.doorCenter, fg, false);
      sign(rm.name, 1.75, 0.36, signX, y + 2.68, rm.doorCenter, fg, '#1c4d7a', '#fff4cc', signRot);
    }

    // --- ĐẨY NỘI THẤT PHÒNG VÀO INSTANCED BUCKETS (2 DÃY x 6 BÀN 4 CHỖ + BỤC GIẢNG + BÀN GV + BẢNG XANH) ---
    // 1) Bục giảng nâng cao 0.22m
    pushM(bk.podium, rm.podium.x, y + rm.podium.h/2, rm.podium.z, rm.podium.wX, rm.podium.h, rm.podium.wZ, 0);
    // 2) Bàn giáo viên & ghế giáo viên TRÊN bục giảng
    const py = y + rm.podium.h;
    pushM(bk.tDesk,  rm.teacherDesk.x,  py + 0.39, rm.teacherDesk.z,  1.28, 0.78, 0.62, rm.teacherDesk.rotY);
    pushM(bk.tChair, rm.teacherChair.x, py + seatProfile.teacher.height/2, rm.teacherChair.z, 0.46, seatProfile.teacher.height, 0.46, rm.teacherChair.yaw);
    // 3) Bảng xanh lớn trên đầu lớp
    pushM(bk.boardFrame, rm.board.x, rm.board.y, rm.board.z, 3.65, 1.48, 0.06, rm.board.rotY);
    const bxOff = rm.orient === 'X' ? -0.035 : 0;
    const bzOff = rm.orient === 'X' ? 0 : 0.035;
    pushM(bk.boardSurf, rm.board.x + bxOff, rm.board.y, rm.board.z + bzOff, 3.52, 1.36, 0.02, rm.board.rotY);
    // 4) 12 Bàn học sinh 4 chỗ (2 dãy x 6 bàn) + 12 Băng ghế 4 chỗ!
    for(const d of rm.desks){
      pushM(bk.deskTop,  d.dx, y + 0.74, d.dz, 2.08, 0.06, 0.44, d.rotY);
      pushM(bk.deskLeg,  d.dx, y + 0.36, d.dz, 1.94, 0.70, 0.36, d.rotY);
      pushM(bk.benchTop, d.bx, y + seatProfile.desk.height-.025, d.bz, 2.08, 0.05, 0.30, d.rotY);
      pushM(bk.benchLeg, d.bx, y + 0.22, d.bz, 1.92, 0.44, 0.24, d.rotY);
    }
    // 5) Quạt trần nhẹ
    const fan = new T.Group(); fan.position.set(rm.cx, y + h - 0.22, rm.cz); fg.add(fan);
    box(1.65, 0.035, 0.14, 0xd8ebe9, 0, 0, 0, fan, false);
    box(0.14, 0.035, 1.65, 0xd8ebe9, 0, 0, 0, fan, false);
    ceilingFans.push(fan);
    // 2 bóng đèn tuýp trần trong từng phòng học (tự phát sáng khi trời tối!)
    if(rm.orient === 'X'){
      pushM(bk.lampTube, rm.cx - 2.3, y + h - 0.14, rm.cz - 1.5, 1.55, 0.06, 0.12, 0);
      pushM(bk.lampTube, rm.cx + 2.3, y + h - 0.14, rm.cz + 1.5, 1.55, 0.06, 0.12, 0);
    } else {
      pushM(bk.lampTube, rm.cx - 1.5, y + h - 0.14, rm.cz - 2.3, 0.12, 0.06, 1.55, 0);
      pushM(bk.lampTube, rm.cx + 1.5, y + h - 0.14, rm.cz + 2.3, 0.12, 0.06, 1.55, 0);
    }
  }

  // Bảng xanh viết chữ động (di chuyển mượt đến đúng phòng học bạn đang đứng!)
  const liveBoardCanvas = document.createElement('canvas'); liveBoardCanvas.width = 512; liveBoardCanvas.height = 224;
  const liveBoardTex = new T.CanvasTexture(liveBoardCanvas); liveBoardTex.colorSpace = T.SRGBColorSpace;
  const liveBoardMesh = new T.Mesh(new T.PlaneGeometry(3.48, 1.32), new T.MeshBasicMaterial({map:liveBoardTex}));
  liveBoardMesh.visible = false;
  scene.add(liveBoardMesh);
  let activeBoardRoomId = '';
  function renderLiveBoard(rm){
    const ctx = liveBoardCanvas.getContext('2d');
    ctx.fillStyle = '#1b4b38'; ctx.fillRect(0,0,512,224);
    ctx.strokeStyle = '#c89b63'; ctx.lineWidth = 10; ctx.strokeRect(5,5,502,214);
    ctx.fillStyle = '#f4f8f2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 25px Arial, system-ui, sans-serif'; ctx.fillText(rm.name + ' · THPT NGUYỄN TRÃI', 256, 42, 470);
    ctx.font = '23px Arial, system-ui, sans-serif';
    const lines = String(rm.boardText || '').match(/.{1,27}/g) || [''];
    lines.slice(0, 4).forEach((ln, idx)=>ctx.fillText(ln.trim(), 256, 95 + idx * 31, 470));
    liveBoardTex.needsUpdate = true;
    const ox = rm.orient === 'X' ? -0.055 : 0;
    const oz = rm.orient === 'X' ? 0 : 0.055;
    liveBoardMesh.position.set(rm.board.x + ox, rm.board.y, rm.board.z + oz);
    liveBoardMesh.rotation.y = rm.board.rotY;
    liveBoardMesh.visible = true;
    activeBoardRoomId = rm.id;
  }

  // Dựng sàn hành lang các tầng + mặt tiền 3D cột đỏ & lan can con tiện trắng
  for(const s of floorSlabs){
    const fg = buildingLayers[s.building].floors[s.floor];
    box(s.x2 - s.x1, 0.22, s.z2 - s.z1, concreteWhiteMat, (s.x1+s.x2)/2, s.y - 0.11, (s.z1+s.z2)/2, fg, true);
  }
  // Sàn hành lang tầng 1 cho cả 4 tòa
  box(52.4, 0.08, 2.8, concreteWhiteMat,  0,   0.04, -21.0, buildingLayers.main.floors[0],  false);
  box(2.8,  0.08, 36.8,concreteWhiteMat,-26.8, 0.04,   3.2, buildingLayers.left.floors[0],  false);
  box(2.8,  0.08, 36.8,concreteWhiteMat, 26.8, 0.04,   3.2, buildingLayers.right.floors[0], false);
  box(2.8,  0.08, 26.0,concreteWhiteMat, 39.1, 0.04, -33.6, buildingLayers.rear.floors[0],  false);

  // Dựng hàng cột đỏ + lan can con tiện trắng 3D cho từng tầng của mỗi tòa nhà
  function addCorridorFacade(bName, floors, x, z, length, bays, faceDir){
    const bayW = length / bays;
    for(let f = 0; f < floors; f++){
      const fg = buildingLayers[bName].floors[f];
      const bk = instBuckets[bName][f];
      const y = f * FLOOR_H;
      const g = new T.Group(); g.position.set(x, y, z);
      if(faceDir === '+X') g.rotation.y = Math.PI/2;
      else if(faceDir === '-X') g.rotation.y = -Math.PI/2;
      fg.add(g); g.updateMatrixWorld(true);

      // Cột đỏ + gờ chỉ đầu cột
      for(let i = 0; i <= bays; i++){
        const lx = -length/2 + i * bayW;
        const wp = new T.Vector3(lx, FLOOR_H/2, 0).applyMatrix4(g.matrixWorld);
        pushM(bk.pillar, wp.x, wp.y, wp.z, 0.42, FLOOR_H, 0.44, g.rotation.y);
      }
      // Lan can con tiện trắng trên các tầng f >= 1
      if(f >= 1){
        box(length + 0.2, 0.14, 0.24, concreteWhiteMat, 0, 1.02, 0, g, false);
        box(length + 0.2, 0.16, 0.22, concreteWhiteMat, 0, 0.18, 0, g, false);
        for(let b = 0; b < bays; b++){
          const bx = -length/2 + (b + 0.5) * bayW;
          box(0.82, 0.88, 0.22, pillarRedMat, bx - bayW/2 + 0.5, 0.55, 0, g, false);
          box(0.82, 0.88, 0.22, pillarRedMat, bx + bayW/2 - 0.5, 0.55, 0, g, false);
          const count = Math.max(4, Math.floor((bayW - 1.9) / 0.38));
          const span = bayW - 2.0;
          for(let k = 0; k < count; k++){
            const lx = bx - span/2 + (k + 0.5) * (span / count);
            const wp = new T.Vector3(lx, 0.60, 0).applyMatrix4(g.matrixWorld);
            pushM(bk.baluster, wp.x, wp.y, wp.z, 0.08, 0.72, 0.08, g.rotation.y);
          }
        }
      }
      // Dầm ngang đỉnh tầng + trần hành lang tối tạo độ sâu 3D thật (chuẩn ảnh mặt tiền trường!)
      box(length + 0.3, 0.26, 0.46, concreteWhiteMat, 0, FLOOR_H - 0.13, 0, g, false);
      box(length, 0.08, 2.35, corridorShadowMat, 0, FLOOR_H - 0.06, -1.2, g, false);
    }
  }
  addCorridorFacade('main',  4,   0.0, -19.8, 52.0, 10, '+Z');
  addCorridorFacade('left',  3, -25.6,   3.2, 36.4,  8, '+X');
  addCorridorFacade('right', 3,  25.6,   3.2, 36.4,  8, '-X');
  addCorridorFacade('rear',  4,  38.0, -33.6, 25.6,  6, '-X');

  // --- BÍT KÍN HOÀN TOÀN 2 GÓC NỐI HÀNH LANG (DÃY CHÍNH <-> CÁNH TRÁI & CÁNH PHẢI) + CẦU NỐI ---
  // 1) Góc hành lang Tây-Bắc (x: -28.0..-25.4, z: -22.2..-15.0) — hết sạch tấm sàn trơ lơ lửng!
  for(let f = 0; f < 3; f++){
    const fg = buildingLayers.left.floors[f];
    const y = f * FLOOR_H;
    // Cột đỏ góc chịu lực & dầm đỉnh tầng
    for(const [cx, cz] of [[-25.6,-19.8],[-28.0,-19.8],[-28.0,-15.0]]) box(0.42, FLOOR_H, 0.42, pillarRedMat, cx, y + FLOOR_H/2, cz, fg, true);
    box(2.7, 0.26, 7.2, concreteWhiteMat, -26.75, y + FLOOR_H - 0.13, -18.6, fg, false);
    box(2.6, 0.08, 7.0, corridorShadowMat, -26.75, y + FLOOR_H - 0.22, -18.6, fg, false);
    if(f >= 1){
      // Lan can mặt sân (x=-25.6, z=-19.8..-15.0) + Lan can mặt ngoài (x=-28.0, z=-22.2..-15.0) + Đầu Bắc (z=-22.2)
      box(0.22, 1.02, 4.9, concreteWhiteMat, -25.6, y + 0.51, -17.4, fg, false);
      box(0.22, 1.02, 7.2, concreteWhiteMat, -28.0, y + 0.51, -18.6, fg, false);
      box(2.6,  1.02, 0.22, wallCreamMat,    -26.7, y + 0.51, -22.1, fg, false);
      box(0.26, 0.88, 0.82, pillarRedMat,    -25.6, y + 0.54, -15.6, fg, false);
      box(0.26, 0.88, 0.82, pillarRedMat,    -25.6, y + 0.54, -19.2, fg, false);
    }
  }
  buildHipRoof(3.1, 1.35, 7.6, -26.75, FLOOR_H * 3 + 0.12, -18.6, buildingLayers.left.roof, 0.45, weatheredTileRoofMat);

  // 2) Góc hành lang Đông-Bắc (x: 25.4..28.0, z: -22.2..-15.0) + Đầu hành lang Nam cánh trái/phải
  for(let f = 0; f < 3; f++){
    const fg = buildingLayers.right.floors[f];
    const y = f * FLOOR_H;
    for(const [cx, cz] of [[25.6,-19.8],[28.0,-20.6],[28.0,-15.0]]) box(0.42, FLOOR_H, 0.42, pillarRedMat, cx, y + FLOOR_H/2, cz, fg, true);
    box(2.7, 0.26, 7.2, concreteWhiteMat, 26.75, y + FLOOR_H - 0.13, -18.6, fg, false);
    box(2.6, 0.08, 7.0, corridorShadowMat, 26.75, y + FLOOR_H - 0.22, -18.6, fg, false);
    if(f >= 1){
      box(0.22, 1.02, 4.9, concreteWhiteMat, 25.6, y + 0.51, -17.4, fg, false);
      box(2.6,  1.02, 0.22, wallCreamMat,    26.7, y + 0.51, -22.1, fg, false);
      // Lan can đóng kín 2 đầu Nam của hành lang cánh trái & cánh phải (z = 21.5)
      box(2.6,  1.02, 0.22, concreteWhiteMat, -26.7, y + 0.51, 21.5, buildingLayers.left.floors[f], false);
      box(2.6,  1.02, 0.22, concreteWhiteMat,  26.7, y + 0.51, 21.5, fg, false);
    }
  }
  buildHipRoof(3.1, 1.35, 7.6, 26.75, FLOOR_H * 3 + 0.12, -18.6, buildingLayers.right.roof, 0.45);

  // 3) CẦU NỐI HÀNH LANG TẦNG 2-3 NỐI KHÍT GIỮA DÃY PHẢI & TÒA 4 TẦNG SAU-PHẢI (không còn kẽ hở!)
  for(const [px, pz] of [[28.4,-15.4],[33.1,-15.4],[37.8,-15.4],[28.4,-20.6],[33.1,-20.6],[37.8,-20.6]]){
    box(0.44, FLOOR_H, 0.44, pillarRedMat, px, FLOOR_H/2, pz, buildingLayers.right.floors[0]);
  }
  for(const f of [1, 2]){
    const fg = buildingLayers.right.floors[f];
    const y = f * FLOOR_H;
    // Tường vữa vàng + cửa sổ chớp xanh kính phát sáng + trụ đỏ chạy suốt x = 27.8 .. 38.2
    for(const wz of [-15.4, -20.6]){
      box(10.6, 1.05, 0.24, wallCreamMat, 33.0, y + 0.52, wz, fg, true);
      box(10.6, 0.90, 0.24, wallCreamMat, 33.0, y + FLOOR_H - 0.45, wz, fg, false);
      box(10.2, 1.50, 0.12, windowLouverMat, 33.0, y + 1.82, wz, fg, false);
      for(const px of [28.2, 31.4, 34.6, 37.8]) box(0.42, FLOOR_H, 0.42, pillarRedMat, px, y + FLOOR_H/2, wz, fg, true);
    }
    // Trần cầu nối kín
    box(10.6, 0.24, 5.4, concreteWhiteMat, 33.0, y + FLOOR_H - 0.12, -18.0, fg, false);
  }
  buildHipRoof(10.8, 1.55, 5.6, 33.0, FLOOR_H * 3 + 0.14, -18.0, buildingLayers.right.roof, 0.48);

  // 4) BÍT KÍN ĐẦU NAM HÀNH LANG TÒA 4 TẦNG SAU-PHẢI (x: 37.8..40.4, z: -20.8..-15.4)
  for(let f = 0; f < 4; f++){
    const fg = buildingLayers.rear.floors[f];
    const y = f * FLOOR_H;
    for(const [cx, cz] of [[38.0,-15.4],[40.4,-15.4],[40.4,-20.6]]) box(0.42, FLOOR_H, 0.42, pillarRedMat, cx, y + FLOOR_H/2, cz, fg, true);
    box(2.7, 0.24, 5.4, concreteWhiteMat, 39.15, y + FLOOR_H - 0.12, -18.1, fg, false);
    if(f >= 1){
      // Đóng lan can đầu Nam (z=-15.4) & cạnh Đông (x=40.4) + đầu Bắc hành lang (z=-46.5)
      box(2.6,  1.02, 0.22, concreteWhiteMat, 39.1,  y + 0.51, -15.45, fg, false);
      box(0.22, 1.02, 5.4,  concreteWhiteMat, 40.35, y + 0.51, -18.1,  fg, false);
      box(2.6,  1.02, 0.22, concreteWhiteMat, 39.1,  y + 0.51, -46.5,  fg, false);
      // Tầng 4 không nối cầu nên đóng luôn lan can mặt Tây tại z=-20.6..-15.4!
      if(f === 3) box(0.22, 1.02, 5.4, concreteWhiteMat, 38.0, y + 0.51, -18.1, fg, false);
    }
  }
  buildHipRoof(3.0, 1.35, 5.8, 39.15, FLOOR_H * 4 + 0.14, -18.1, buildingLayers.rear.roof, 0.45);
  // Tường chắn lan can 2 đầu hành lang Tầng 4 Dãy chính
  box(0.22, 1.02, 2.6, concreteWhiteMat, -26.1, 3*FLOOR_H + 0.51, -20.9, buildingLayers.main.floors[3], false);
  box(0.22, 1.02, 2.6, concreteWhiteMat,  26.1, 3*FLOOR_H + 0.51, -20.9, buildingLayers.main.floors[3], false);

  // Dựng 5 HỆ THỐNG CẦU THANG CHỮ U 3D (Mỗi bậc 20cm bước lên mượt từ Tầng 1 -> 2 -> 3 -> 4!)
  for(const st of staircases){
    for(let f = 0; f < st.floors - 1; f++){
      const fg = buildingLayers[st.building].floors[f];
      const bk = instBuckets[st.building][f];
      const base = f * FLOOR_H;
      const stepsPerFlight = 9;
      if(st.axis === 'Z'){
        const landZ = st.z1 + 1.5;
        const xm = (st.x1 + st.x2) / 2;
        const fw = (st.x2 - st.x1) / 2 - 0.08;
        const runLen = st.z2 - landZ;
        // Chiếu nghỉ giữa tầng
        box(st.x2 - st.x1, 0.18, 1.5, stairStepMat, xm, base + FLOOR_H*0.5 - 0.09, st.z1 + 0.75, fg, false);
        // Tay vịn chia giữa 2 vế
        box(0.08, 0.95, runLen - 0.3, steelMat, xm, base + FLOOR_H*0.5 + 0.25, landZ + runLen/2, fg, false);
        // Biển mũi tên lên/xuống tầng
        sign(`↑ TẦNG ${f+2}`, 1.2, 0.32, (st.x1+xm)/2, base + 2.45, st.z2 + 0.04, fg, '#1e5b3a', '#ffefad', 0);
        // Vế 1 (lên nửa tầng) & Vế 2 (lên hết tầng)
        for(let i = 0; i < stepsPerFlight; i++){
          const t0 = (i + 0.5) / stepsPerFlight;
          const sz1 = st.z2 - t0 * runLen;
          pushM(bk.stairStep, (st.x1+xm)/2, base + t0*FLOOR_H*0.5 - 0.1, sz1, fw, 0.20, runLen/stepsPerFlight + 0.06, 0);
          const sz2 = landZ + t0 * runLen;
          pushM(bk.stairStep, (xm+st.x2)/2, base + FLOOR_H*0.5 + t0*FLOOR_H*0.5 - 0.1, sz2, fw, 0.20, runLen/stepsPerFlight + 0.06, 0);
        }
      } else {
        const zm = (st.z1 + st.z2) / 2;
        const fw = (st.z2 - st.z1) / 2 - 0.08;
        const isLeft = st.entrySide === '+X';
        const landX = isLeft ? st.x1 + 1.5 : st.x2 - 1.5;
        const runLen = Math.abs((isLeft ? st.x2 : st.x1) - landX);
        box(1.5, 0.18, st.z2 - st.z1, stairStepMat, isLeft ? st.x1+0.75 : st.x2-0.75, base + FLOOR_H*0.5 - 0.09, zm, fg, false);
        box(runLen - 0.3, 0.95, 0.08, steelMat, (landX + (isLeft?st.x2:st.x1))/2, base + FLOOR_H*0.5 + 0.25, zm, fg, false);
        sign(`↑ TẦNG ${f+2}`, 1.2, 0.32, isLeft ? st.x2+0.04 : st.x1-0.04, base + 2.45, (st.z1+zm)/2, fg, '#1e5b3a', '#ffefad', isLeft ? Math.PI/2 : -Math.PI/2);
        for(let i = 0; i < stepsPerFlight; i++){
          const t0 = (i + 0.5) / stepsPerFlight;
          const sx1 = isLeft ? st.x2 - t0*runLen : st.x1 + t0*runLen;
          pushM(bk.stairStep, sx1, base + t0*FLOOR_H*0.5 - 0.1, (st.z1+zm)/2, runLen/stepsPerFlight + 0.06, 0.20, fw, 0);
          const sx2 = isLeft ? landX + t0*runLen : landX - t0*runLen;
          pushM(bk.stairStep, sx2, base + FLOOR_H*0.5 + t0*FLOOR_H*0.5 - 0.1, (zm+st.z2)/2, runLen/stepsPerFlight + 0.06, 0.20, fw, 0);
        }
      }
    }
  }

  // --- BÍT KÍN 100% MẶT NGOÀI TẤT CẢ 5 HỐ CẦU THANG (KHÔNG CÒN LỖ HỞ NHÌN XUYÊN TRỜI!) ---
  // A. 2 Hố cầu thang Dãy nhà chính (x: -15.2..-10.8 và x: 10.8..15.2, mặt sau z = -28.6)
  for(const side of [-1, 1]){
    for(let f = 0; f < 4; f++){
      const fg = buildingLayers.main.floors[f];
      const y = f * FLOOR_H;
      const sx = side * 13.0; // Tâm toàn bộ khoảng 4.4m giữa 2 phòng học
      if(f === 0){
        // Tầng 1: bít kín phần sau cầu thang (2.9m) + xây vòm cửa cao 2.6m trên lối đi xuyên ra Căng tin (1.5m)!
        const stairCX = side * 13.7;
        const passCX  = side * 11.5;
        box(2.95, FLOOR_H, 0.26, wallCreamMat, stairCX, y + FLOOR_H/2, -28.58, fg, true);
        box(1.90, 2.35, 0.14, breezeBlockMat, stairCX, y + 1.80, -28.68, fg, false);
        // Trán cửa phía trên lối đi bộ xuyên nhà ra Căng tin (mở cao 2.65m đi qua thoải mái!)
        box(1.65, FLOOR_H - 2.65, 0.26, wallCreamMat, passCX, y + 2.65 + (FLOOR_H - 2.65)/2, -28.58, fg, true);
      } else {
        // Tầng 2, 3, 4: Bít kín toàn bộ 4.4m mặt sau với khung tường vàng + ô gạch bông gió lớn ở giữa!
        box(0.85, FLOOR_H, 0.26, wallCreamMat, sx - 1.80, y + FLOOR_H/2, -28.58, fg, true);
        box(0.85, FLOOR_H, 0.26, wallCreamMat, sx + 1.80, y + FLOOR_H/2, -28.58, fg, true);
        box(2.80, 0.55,    0.26, wallCreamMat, sx, y + 0.275, -28.58, fg, false);
        box(2.80, 0.45,    0.26, wallCreamMat, sx, y + FLOOR_H - 0.225, -28.58, fg, false);
        box(2.75, FLOOR_H - 1.0, 0.18, breezeBlockMat, sx, y + FLOOR_H/2 + 0.05, -28.62, fg, false);
        // Lan can an toàn ngăn khe sàn 1.4m với giếng cầu thang bên trong
        box(0.14, 1.05, 6.2, concreteWhiteMat, side * 12.15, y + 0.52, -25.4, fg, false);
      }
    }
  }
  // B. Hố cầu thang Cánh trái (x=-34.4), Cánh phải (x=34.4) & Tòa 4 tầng sau-phải (x=46.8)
  function sealSideStairwell(bName, floors, wallX, z1, z2){
    const cz = (z1 + z2) / 2, len = z2 - z1;
    const outSign = wallX < 0 ? -1 : 1;
    for(let f = 0; f < floors; f++){
      const fg = buildingLayers[bName].floors[f];
      const y = f * FLOOR_H;
      // Khung tường vàng 2 bên + trên/dưới + ô gạch bông gió thông thoáng ở giữa (kín 100% không hở!)
      box(0.26, FLOOR_H, 0.82, wallCreamMat, wallX, y + FLOOR_H/2, z1 + 0.41, fg, true);
      box(0.26, FLOOR_H, 0.82, wallCreamMat, wallX, y + FLOOR_H/2, z2 - 0.41, fg, true);
      box(0.26, 0.60, len - 1.5, wallCreamMat, wallX, y + 0.30, cz, fg, false);
      box(0.26, 0.52, len - 1.5, wallCreamMat, wallX, y + FLOOR_H - 0.26, cz, fg, false);
      box(0.18, FLOOR_H - 1.1, len - 1.58, breezeBlockMat, wallX + outSign*0.04, y + FLOOR_H/2 + 0.04, cz, fg, false);
      // Viền bậu bê tông trắng mảnh chạy ngang khớp đều từng tầng
      box(0.32, 0.14, len + 0.1, concreteWhiteMat, wallX + outSign*0.04, y + FLOOR_H - 0.07, cz, fg, false);
    }
  }
  sealSideStairwell('left',  3, -34.32,   6.6,  10.6);
  sealSideStairwell('right', 3,  34.32,   6.6,  10.6);
  sealSideStairwell('rear',  4,  46.72, -35.6, -31.6);
  // Biển chỉ dẫn lối xuyên sân sau tầng 1 (ngay cạnh 2 cầu thang Dãy chính)
  sign('LỐI RA CĂNG TIN & SÂN THỂ THAO ↑', 3.4, 0.44, -11.4, 3.05, -19.55, buildingLayers.main.floors[0], '#1d5e45', '#fff4cc', 0);
  sign('LỐI RA CĂNG TIN & SÂN THỂ THAO ↑', 3.4, 0.44,  11.4, 3.05, -19.55, buildingLayers.main.floors[0], '#1d5e45', '#fff4cc', 0);

  // Dựng 4 mái ngói 4 mái chuẩn hình học vào đúng Roof Group (tự ẩn khi bạn ở trong phòng góc nhìn thứ 3!)
  buildHipRoof(52.4, 3.1, 9.0,   0.0, FLOOR_H*4 + 0.14, -24.2, buildingLayers.main.roof,  0.65);
  buildHipRoof( 9.0, 2.4, 36.8,-30.0, FLOOR_H*3 + 0.14,   3.2, buildingLayers.left.roof,  0.58, weatheredTileRoofMat);
  buildHipRoof( 9.0, 2.4, 36.8, 30.0, FLOOR_H*3 + 0.14,   3.2, buildingLayers.right.roof, 0.58);
  buildHipRoof( 9.0, 2.6, 26.0, 42.4, FLOOR_H*4 + 0.14, -33.6, buildingLayers.rear.roof,  0.58);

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
  const vnFlagMat = new T.MeshStandardMaterial({
    map: vnFlagTex, side: T.DoubleSide, roughness: 0.72, metalness: 0.02
  });
  vnFlagMat.customProgramCacheKey = () => 'campus-vn-flag-wave-v1';
  vnFlagMat.onBeforeCompile = shader => {
    shader.uniforms.uFlagTime = flagTime;
    shader.vertexShader = 'uniform float uFlagTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
float pin = clamp(uv.x, 0.0, 1.0);
float wave = sin(pin * 6.5 - uFlagTime * 5.2) * 0.16 * pin
           + sin(pin * 12.0 - uFlagTime * 8.4 + uv.y * 2.4) * 0.045 * pin;
transformed.z += wave;
transformed.y += cos(pin * 4.5 - uFlagTime * 4.2) * 0.035 * pin;`
    );
  };
  cyl(0.075, 5.2, steelMat, 0, FLOOR_H*4 + 5.3, -23.0, buildingLayers.main.roof);
  sphere(0.13, goldTrimMat, 0, FLOOR_H*4 + 7.95, -23.0, buildingLayers.main.roof, false);
  const roofFlagGeo = new T.PlaneGeometry(2.55, 1.68, 22, 12);
  roofFlagGeo.translate(1.275, 0, 0);
  const roofFlag = new T.Mesh(roofFlagGeo, vnFlagMat);
  roofFlag.position.set(0.06, FLOOR_H*4 + 7.02, -23.0);
  roofFlag.castShadow = true;
  buildingLayers.main.roof.add(roofFlag);

  // XUẤT TOÀN BỘ NỘI THẤT 42 PHÒNG + LAN CAN + CỘT + BẬC THANG RA GPU INSTANCED MESH!
  const unitBox = new T.BoxGeometry(1, 1, 1);
  function bakeInst(matrices, material, parent, cast = false){
    if(!matrices.length) return;
    const im = new T.InstancedMesh(unitBox, material, matrices.length);
    for(let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.castShadow = cast; im.receiveShadow = true;
    parent.add(im);
  }
  for(const bName of ['main','left','right','rear']){
    instBuckets[bName].forEach((bk, f)=>{
      const fg = buildingLayers[bName].floors[f];
      bakeInst(bk.deskTop,    woodDeskMat,      fg, false);
      bakeInst(bk.deskLeg,    deskFrameMat,     fg, false);
      bakeInst(bk.benchTop,   woodDeskMat,      fg, false);
      bakeInst(bk.benchLeg,   deskFrameMat,     fg, false);
      bakeInst(bk.podium,     woodPodiumMat,    fg, false);
      bakeInst(bk.tDesk,      woodPodiumMat,    fg, false);
      bakeInst(bk.tChair,     deskFrameMat,     fg, false);
      bakeInst(bk.boardFrame, woodDeskMat,      fg, false);
      bakeInst(bk.boardSurf,  boardGreenMat,    fg, false);
      bakeInst(bk.baluster,   concreteWhiteMat, fg, false);
      bakeInst(bk.pillar,     pillarRedMat,     fg, true);
      bakeInst(bk.stairStep,  stairStepMat,     fg, false);
      bakeInst(bk.lampTube,   classroomLampMat, fg, false);
    });
  }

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
  for(const building of Object.values(buildingLayers))for(const floor of building.floors)batchStaticBoxes(floor);
  function fenceSegment(x1, x2, z){
    const w = x2 - x1, cx = (x1 + x2)/2;
    box(w, 0.88, 0.36, wallCreamMat, cx, 0.44, z);
    box(w, 0.10, 0.42, concreteWhiteMat, cx, 0.9, z);
    box(w, 0.06, 0.08, 0x26352e, cx, 2.05, z, scene, false);
    box(w, 0.06, 0.08, 0x26352e, cx, 1.05, z, scene, false);
    for(let x = x1 + 0.5; x < x2; x += 0.7) box(0.045, 1.15, 0.045, 0x26352e, x, 1.55, z, scene, false);
    for(let x = x1; x <= x2; x += 4.5){ box(0.46, 2.35, 0.48, wallCreamMat, x, 1.18, z); box(0.56, 0.14, 0.56, concreteWhiteMat, x, 2.4, z); }
  }
  fenceSegment(-65, -15.4, 38); fenceSegment(11.6, 32.8, 38); fenceSegment(parkingGate.right, 65, 38);
  fenceSegment(32.8, parkingGate.left, 38);
  const gateWidth=parkingGate.right-parkingGate.left;
  const parkingSteel=mat(0x354943,{roughness:.5,metalness:.47});
  const parkingPanel=new T.Group();scene.add(parkingPanel);
  let parkingOpen=false,gateOffset=0;
  setParkingGateOffset(0);
  const slideTrack=new T.Group();scene.add(slideTrack);
  box(gateWidth+parkingGate.slide,.026,.045,parkingSteel,
    (parkingGate.left+parkingGate.right+parkingGate.slide)/2,.017,parkingGate.z,slideTrack,false);
  for(const y of [.22,1.78])box(gateWidth,.085,.10,parkingSteel,0,y,0,parkingPanel);
  for(let i=0;i<=20;i++){
    const edge=i===0||i===20;
    box(edge?.088:.038,1.57,.068,parkingSteel,(i/20-.5)*(gateWidth-.09),1,0,parkingPanel,false);
  }
  box(.14,.22,.18,parkingSteel,-gateWidth*.42,.115,0,parkingPanel,false);
  box(.14,.22,.18,parkingSteel,gateWidth*.42,.115,0,parkingPanel,false);
  box(.094,.27,.18,parkingSteel,-gateWidth*.40,1.06,.074,parkingPanel,false);
  batchStaticBoxes(parkingPanel);
  for(const x of [parkingGate.left,parkingGate.right]){
    box(.44,2.15,.5,wallCreamMat,x,1.075,38);
    box(.54,.09,.58,concreteWhiteMat,x,2.18,38,scene,false);
  }
  parkingPanel.position.set(parkingGateBounds(0).x,0,parkingGate.z);
  box(132, 2.3, 0.4, wallCreamMat, 0, 1.15, -66.5);
  box(0.4, 2.3, 106, wallCreamMat, -66, 1.15, -14);
  box(0.4, 2.3, 106, wallCreamMat,  66, 1.15, -14);

  // =========================================================================
  // CỔNG TRƯỜNG THPT NGUYỄN TRÃI 2025–2026 (DỰNG CHUẨN THEO ẢNH THỰC TẾ)
  // - Dầm ngang bê tông kem trắng hiện đại vát cạnh phải
  // - 3 trụ tròn màu vàng kem ấm (trụ trái vươn xuyên dầm có đèn cầu trắng trên đỉnh)
  // - Bảng LED điện tử chạy chữ đỏ phát sáng: "TRƯỜNG THPT NGUYỄN TRÃI — VŨ THƯ"
  // - Phòng trực (bảo vệ) tường kem + cửa kính song sắt + Cổng xếp inox phản chiếu
  // =========================================================================
  const gateBeamMat   = new T.MeshStandardMaterial({color:0xf0ece0, roughness:0.78});
  const gatePillarMat = new T.MeshStandardMaterial({color:0xdfb860, roughness:0.72});
  const gatePlinthMat = new T.MeshStandardMaterial({color:0xb88642, roughness:0.80});
  const inoxMat       = new T.MeshPhysicalMaterial({color:0xe2e8ee, metalness:0.92, roughness:0.14, clearcoat:0.65, clearcoatRoughness:0.10, reflectivity:0.95});
  const lampPostMat   = new T.MeshStandardMaterial({color:0x1b2220, metalness:0.55, roughness:0.42});
  const lampGlobeMat  = new T.MeshStandardMaterial({color:0xfffcf2, emissive:0xffe8b0, emissiveIntensity:0.35, roughness:0.25});
  campusShader.apply(gateBeamMat, 'concrete');
  campusShader.apply(gatePillarMat, 'plaster');

  // Vỉa hè lát gạch ô vuông trước cổng trường (2 bên đường vào)
  const sidewalkTex = makeCanvasTex(128, 128, (ctx, w, h)=>{
    ctx.fillStyle = '#9b8e84'; ctx.fillRect(0,0,w,h);
    for(let r=0; r<4; r++) for(let c=0; c<4; c++){
      ctx.fillStyle = (r+c)%2 ? '#b89f86' : '#7f7872';
      ctx.fillRect(c*32+2, r*32+2, 28, 28);
    }
  }, 6, 2);
  const sidewalkMat = new T.MeshStandardMaterial({map:sidewalkTex, roughness:0.9});
  box(16, 0.10, 3.8, sidewalkMat, -18.5, 0.01, 40.6, scene, false);
  box(16, 0.10, 3.8, sidewalkMat,  16.5, 0.01, 40.6, scene, false);

  // 1) Phòng bảo vệ dưới nhịp trái cổng (tường vàng kem + chân tường cam đất + cửa sổ song sắt)
  const guardHouse = new T.Group(); guardHouse.position.set(-11.5, 0, 37.6); scene.add(guardHouse);
  box(4.4, 3.05, 3.5, gateBeamMat,   0, 1.525, 0, guardHouse);
  box(4.52, 0.34, 3.62, gatePlinthMat, 0, 0.17, 0, guardHouse); // Chân tường cam đất
  box(4.56, 0.14, 3.66, concreteWhiteMat, 0, 3.12, 0, guardHouse, false);
  // Cửa sổ trước mặt đường (+Z) có ô kính, song sắt và ô văng cam đất
  box(1.55, 1.18, 0.10, glassMat, 0.1, 1.65, 1.76, guardHouse, false);
  box(1.66, 0.09, 0.16, gatePlinthMat, 0.1, 2.28, 1.82, guardHouse, false);
  for(const sx of [-0.65, -0.22, 0.22, 0.65]) box(0.04, 1.16, 0.12, 0x2f3b38, 0.1+sx, 1.65, 1.78, guardHouse, false);
  box(1.55, 0.04, 0.12, 0x2f3b38, 0.1, 1.65, 1.78, guardHouse, false);
  // Cửa sổ hông phải (+X) hướng về lối đi bộ
  box(0.10, 1.15, 1.35, glassMat, 2.21, 1.65, 0.15, guardHouse, false);
  box(0.16, 0.09, 1.48, gatePlinthMat, 2.25, 2.26, 0.15, guardHouse, false);
  // Khung cổng đi bộ màu vàng kem bắc qua nóc phòng bảo vệ tới sát trụ tròn trái (chuẩn ảnh 2!)
  box(6.7, 0.32, 0.48, gateBeamMat, 0.65, 3.62, 0.4, guardHouse);
  box(0.55, 3.72, 0.55, gateBeamMat, 3.75, 1.86, 0.4, guardHouse); // Cột vuông vàng cạnh trụ tròn trái
  box(0.24, 0.46, 0.28, gatePlinthMat, -1.4, 3.35, 0.4, guardHouse, false);
  box(0.24, 0.46, 0.28, gatePlinthMat,  1.2, 3.35, 0.4, guardHouse, false);
  sign('PHÒNG BẢO VỆ', 2.2, 0.36, 0, 2.74, -1.78, guardHouse, '#254a6b', '#fff5d1', Math.PI);

  // 2) 3 Trụ tròn màu cam đất (trụ trái vươn xuyên qua dầm ngang, đỉnh gắn quả cầu đèn trắng!)
  // Trụ ngoài cùng bên trái
  cyl(0.62, 4.65, gatePillarMat, -14.8, 2.325, 38.0);
  cyl(0.68, 0.22, darkGraniteMat, -14.8, 0.11, 38.0);
  // Trụ tròn lớn bên trái cổng chính (cao xuyên qua dầm lên tới 6.35m + quả cầu trắng đỉnh trụ!)
  cyl(0.76, 6.28, gatePillarMat, -6.3, 3.14, 38.0);
  cyl(0.84, 0.22, darkGraniteMat, -6.3, 0.11, 38.0);
  cyl(0.42, 0.18, concreteWhiteMat, -6.3, 6.36, 38.0);
  sphere(0.42, lampGlobeMat, -6.3, 6.82, 38.0, scene, false); // Quả cầu trắng đặc trưng trên ảnh!
  // Trụ tròn lớn bên phải cổng chính (đỡ gọn dưới dầm ngang)
  cyl(0.76, 4.65, gatePillarMat,  6.3, 2.325, 38.0);
  cyl(0.84, 0.22, darkGraniteMat,  6.3, 0.11, 38.0);

  // 3) Dầm ngang cổng bê tông kem trắng hiện đại + phần vươn vát góc bên phải (chuẩn ảnh 2026!)
  box(23.8, 0.96, 1.38, gateBeamMat, -3.5, 5.10, 38.0);
  box(24.1, 0.12, 1.48, concreteWhiteMat, -3.5, 5.60, 38.0, scene, false); // Viền chỉ nóc dầm
  box(23.4, 0.10, 1.24, gatePlinthMat, -3.5, 4.60, 38.0, scene, false);    // Viền đáy dầm
  // Đầu vát hiện đại phía phải dầm cổng
  const gateTipShape = new T.Shape();
  gateTipShape.moveTo(0, -0.48); gateTipShape.lineTo(1.25, -0.48); gateTipShape.lineTo(1.85, 0.48); gateTipShape.lineTo(0, 0.48); gateTipShape.closePath();
  const gateTipGeo = new T.ExtrudeGeometry(gateTipShape, {depth:1.38, bevelEnabled:false});
  gateTipGeo.translate(0, 0, -0.69);
  const gateTip = new T.Mesh(gateTipGeo, gateBeamMat);
  gateTip.position.set(8.4, 5.10, 38.0); gateTip.castShadow = true; gateTip.receiveShadow = true;
  scene.add(gateTip);

  // Bảng LED điện tử chạy chữ đỏ phát sáng rực rỡ trên dầm cổng (cả mặt trước & mặt trong sân)
  const ledCanvas = document.createElement('canvas');
  ledCanvas.width = 1024; ledCanvas.height = 128;
  const ledCtx = ledCanvas.getContext('2d');
  const gateLedTex = new T.CanvasTexture(ledCanvas);
  gateLedTex.colorSpace = T.SRGBColorSpace;
  gateLedTex.anisotropy = mobile ? Math.min(4, maxAniso) : maxAniso;
  const ledMsg = '   ★   TRƯỜNG THPT NGUYỄN TRÃI — VŨ THƯ   ★   CHÀO MỪNG NĂM HỌC MỚI 2025 - 2026   ★   TỰ HÀO TRUYỀN THỐNG 60 NĂM   ';
  let lastLedDraw = -1;
  function updateGateLed(t){
    if(lastLedDraw >= 0 && t - lastLedDraw < 0.08) return;
    lastLedDraw = t;
    ledCtx.fillStyle = '#140c0d';
    ledCtx.fillRect(0, 0, 1024, 128);
    // Viền khung LED đỏ mảnh
    ledCtx.strokeStyle = '#ff3628'; ledCtx.lineWidth = 4;
    ledCtx.strokeRect(4, 4, 1016, 120);
    // Dòng chữ LED chạy ngang mượt mà
    ledCtx.font = '900 58px Arial, system-ui, sans-serif';
    ledCtx.textBaseline = 'middle';
    const msgW = ledCtx.measureText(ledMsg).width;
    const offset = -((t * 115) % msgW);
    ledCtx.fillStyle = '#ff2e22';
    ledCtx.shadowColor = '#ff4422';
    ledCtx.shadowBlur = 10;
    ledCtx.fillText(ledMsg, offset, 66);
    ledCtx.fillText(ledMsg, offset + msgW, 66);
    ledCtx.shadowBlur = 0;
    // Lưới điểm LED tinh tế
    ledCtx.fillStyle = 'rgba(0,0,0,0.22)';
    for(let y = 0; y < 128; y += 6) ledCtx.fillRect(0, y, 1024, 2);
    gateLedTex.needsUpdate = true;
  }
  updateGateLed(0);
  const gateLedMat = new T.MeshStandardMaterial({
    map:gateLedTex, emissive:0xff3022, emissiveMap:gateLedTex, emissiveIntensity:0.65,
    roughness:0.30, metalness:0.15
  });
  // Khung hộp nhôm đen bọc bảng LED
  box(9.4, 0.96, 0.14, 0x16191f, 0.2, 5.10, 38.70, scene, false);
  box(9.4, 0.96, 0.14, 0x16191f, 0.2, 5.10, 37.30, scene, false);
  const gBannerF = new T.Mesh(new T.PlaneGeometry(9.1, 0.84), gateLedMat);
  gBannerF.position.set(0.2, 5.10, 38.79); scene.add(gBannerF);
  const gBannerB = new T.Mesh(new T.PlaneGeometry(9.1, 0.84), gateLedMat);
  gBannerB.position.set(0.2, 5.10, 37.21); gBannerB.rotation.y = Math.PI; scene.add(gBannerB);

  // 4) Hàng 19 lá cờ ngũ sắc tung bay dọc toàn bộ nóc dầm cổng (y hệt ảnh thực tế!)
  const gateFlags = [];
  const flagPalette = [0xd62b2b, 0x2559b5, 0x28994c, 0xf2d13d, 0xf08ab0, 0xf4f6f8, 0x2b8ac4];
  for(let i = 0; i < 19; i++){
    const fx = -14.7 + i * 1.26;
    if(Math.abs(fx - (-6.3)) < 0.72) continue; // né đúng trụ quả cầu đèn!
    cyl(0.024, 1.38, steelMat, fx, 6.28, 38.0, scene, false);
    const fl = new T.Group(); fl.position.set(fx, 6.72, 38.0); scene.add(fl);
    const cloth = box(0.54, 0.62, 0.025, flagPalette[i % flagPalette.length], 0.27, 0, 0, fl, false);
    cloth.rotation.z = -0.06;
    gateFlags.push({group:fl, phase:i * 0.55});
  }

  // 5) CỔNG XẾP INOX KÉO GIÃN 2 CÁNH (thu gọn sát 2 trụ tròn khi mở, kéo đan chéo X khi đóng!)
  const gateLeft = new T.Group(), gateRight = new T.Group();
  gateLeft.position.set(-5.52, 0, 38.0);
  gateRight.position.set( 5.52, 0, 38.0);
  scene.add(gateLeft, gateRight);

  function buildAccordionHalf(parent, dir){
    // dir = +1 (từ trụ trái kéo sang phải 5.52m), dir = -1 (từ trụ phải kéo sang trái 5.52m)
    const span = 5.52, bays = 9, bw = span / bays;
    for(let i = 0; i <= bays; i++){
      const lx = dir * i * bw;
      // Thanh trụ đứng inox sáng bóng (mặt trước & mặt sau cổng xếp)
      cyl(0.028, 1.62, inoxMat, lx, 0.85,  0.18, parent, false);
      cyl(0.028, 1.62, inoxMat, lx, 0.85, -0.18, parent, false);
      // Thanh giằng nối ngang 2 mặt + vòng cung vòm đỉnh inox
      box(0.04, 0.04, 0.38, inoxMat, lx, 1.66, 0, parent, false);
      box(0.05, 0.14, 0.42, 0x2c323b, lx, 0.08, 0, parent, false); // Bánh xe trượt đáy
      if(i < bays){
        const mx = dir * (i + 0.5) * bw;
        const diagLen = Math.hypot(bw, 1.25);
        const diagAng = Math.atan2(1.25, bw);
        for(const zz of [-0.18, 0.18]){
          const d1 = box(diagLen, 0.032, 0.024, inoxMat, mx, 0.88, zz, parent, false); d1.rotation.z =  diagAng;
          const d2 = box(diagLen, 0.032, 0.024, inoxMat, mx, 0.88, zz, parent, false); d2.rotation.z = -diagAng;
        }
      }
    }
    // Đầu kéo motor inox có biển phản quang vàng ở mũi cổng xếp
    box(0.24, 1.68, 0.44, inoxMat, dir * span, 0.86, 0, parent, true);
    box(0.26, 0.52, 0.34, 0xd4b259, dir * span, 0.62, 0, parent, false);
  }
  buildAccordionHalf(gateLeft,  1);
  buildAccordionHalf(gateRight, -1);
  gateLeft.scale.x = 0.17;
  gateRight.scale.x = 0.17;

  // Black polished granite with separate metallic gold inlay.
  const monGroup=new T.Group();monGroup.position.set(9.35,0,38.2);scene.add(monGroup);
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
    ctx.font='bold 42px Arial, system-ui, sans-serif';ctx.fillText('SỞ GD & ĐT THÁI BÌNH',w/2,130,w-120);
    ctx.font='900 54px Arial, system-ui, sans-serif';ctx.fillText('TRƯỜNG THPT NGUYỄN TRÃI',w/2,252,w-110);
    ctx.fillRect(w*.30,326,w*.40,3);
    ctx.font='bold 42px Arial, system-ui, sans-serif';ctx.fillText('CHUẨN QUỐC GIA',w/2,392,w-120);
  });
  const goldInlay=new T.MeshStandardMaterial({
    map:goldLetters,emissiveMap:goldLetters,emissive:0xffcf78,emissiveIntensity:.34,
    metalness:.60,roughness:.30,alphaTest:.29,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
  });
  const plateF=new T.Mesh(new T.PlaneGeometry(3.72,1.88),goldInlay);
  plateF.position.set(0,1.24,.247);monGroup.add(plateF);
  box(3.8,.26,.34,foliageDarkMat,0,.22,.45,monGroup,false);

  // 7) 2 Cột đèn công viên 5 bóng tròn cổ điển trước cổng trường (giống góc trái ảnh 2!)
  function buildVintageLamp(lx, lz){
    const lp = new T.Group(); lp.position.set(lx, 0, lz); scene.add(lp);
    cyl(0.24, 0.65, lampPostMat, 0, 0.325, 0, lp);
    cyl(0.11, 3.65, lampPostMat, 0, 2.45, 0, lp);
    cyl(0.18, 0.14, lampPostMat, 0, 4.25, 0, lp);
    // Bóng đỉnh ở giữa + 4 tay đèn tỏa 4 hướng có bóng tròn trắng
    cyl(0.04, 0.48, lampPostMat, 0, 4.55, 0, lp, false);
    sphere(0.24, lampGlobeMat, 0, 4.92, 0, lp, false);
    for(let k = 0; k < 4; k++){
      const a = k * Math.PI/2 + Math.PI/4;
      const ox = Math.cos(a) * 0.52, oz = Math.sin(a) * 0.52;
      const arm = box(0.56, 0.05, 0.05, lampPostMat, ox*0.55, 4.30, oz*0.55, lp, false);
      arm.rotation.y = -a;
      cyl(0.03, 0.18, lampPostMat, ox, 4.40, oz, lp, false);
      sphere(0.21, lampGlobeMat, ox, 4.64, oz, lp, false);
    }
  }
  buildVintageLamp(-15.5, 40.8);
  buildVintageLamp( 12.2, 40.8);

  // Đài phun nước tròn + Viền bồn hoa gạch đỏ + Cây tùng tháp & Chậu hoa giấy (chuẩn ảnh 2025-2026!)
  const fountainGroup = new T.Group(); fountainGroup.position.set(0, 0, 16.5); scene.add(fountainGroup);
  const terrazzoRimMat = new T.MeshStandardMaterial({color:0xa85e58, roughness:0.42, metalness:0.08});
  campusShader.apply(terrazzoRimMat, 'stone');
  // Bồn hoa viền gạch đỏ xung quanh đài phun nước (gọn trong bán kính va chạm 4.95m!)
  const curbRing = new T.Mesh(new T.CylinderGeometry(4.78, 4.82, 0.28, 48, 1, true), brickBorderMat);
  curbRing.position.y = 0.14; curbRing.castShadow = true; curbRing.receiveShadow = true; fountainGroup.add(curbRing);
  const curbTop = new T.Mesh(new T.RingGeometry(4.02, 4.80, 48), mat(0x473828, {roughness:0.95}));
  curbTop.rotation.x = -Math.PI/2; curbTop.position.y = 0.25; fountainGroup.add(curbTop);
  const flowerWhiteMat = mat(0xf6f3ea, {roughness:0.75});
  const bougPinkMat = mat(0xd84692, {roughness:0.68});
  const bougWhiteMat = mat(0xfbf7f2, {roughness:0.70});
  for(let k = 0; k < 4; k++){
    for(let i = 0; i < 7; i++){
      const a = k * Math.PI/2 + 0.25 + i * 0.17;
      const r = 0.30 + 0.08 * Math.sin(k*11 + i*3.7);
      const bx = Math.cos(a) * 4.38, bz = Math.sin(a) * 4.38;
      const shrub = sphere(0.36, i%3===0 ? foliageLightMat : foliageMidMat, bx, 0.24 + r*0.58, bz, fountainGroup);
      shrub.scale.set(1.06, 0.56 + r, 1.06);
      if(i % 2 === 0) sphere(0.065, flowerWhiteMat, bx, 0.44 + r*0.62, bz, fountainGroup, false);
    }
    // 4 cây tùng tháp nhỏ đối xứng 4 góc quanh bồn đài phun nước
    const ca = k * Math.PI/2 + Math.PI/4;
    const cx = Math.cos(ca) * 4.42, cz = Math.sin(ca) * 4.42;
    const miniCyp = new T.Group(); miniCyp.position.set(cx, 0.24, cz); fountainGroup.add(miniCyp);
    for(let lvl = 0; lvl < 4; lvl++){
      const mr = 0.62 - lvl * 0.12;
      const tier = new T.Mesh(new T.IcosahedronGeometry(mr, 1), lvl % 2 ? foliageMidMat : foliageDarkMat);
      tier.scale.set(1.0, 0.78, 1.0); tier.position.y = 0.38 + lvl * 0.42; tier.rotation.y = lvl * 0.8 + k;
      tier.castShadow = true; miniCyp.add(tier);
    }
    const mTip = new T.Mesh(new T.ConeGeometry(0.18, 0.52, 7), foliageLightMat);
    mTip.position.y = 2.08; miniCyp.add(mTip);
  }
  // Chậu hoa giấy tím-trắng (Bougainvillea bonsai) trang trí mặt trước đài phun nước (z = +4.42 trong nhóm fountain!)
  const bonsai = new T.Group(); bonsai.position.set(0, 0.0, 4.42); fountainGroup.add(bonsai);
  cyl(0.36, 0.42, 0x3b4846, 0, 0.21, 0, bonsai);
  cyl(0.30, 0.08, 0xd8d3c5, 0, 0.42, 0, bonsai, false);
  cyl(0.045, 0.72, barkMat, 0, 0.76, 0, bonsai);
  for(let b = 0; b < 7; b++){
    const ba = b * Math.PI * 2 / 7;
    const br = b === 0 ? 0 : 0.34;
    sphere(0.24, b % 2 ? bougPinkMat : bougWhiteMat, Math.cos(ba)*br, 1.18 + (b===0?0.16:(b%3)*0.06), Math.sin(ba)*br, bonsai, false);
  }
  cyl(3.96, 0.24, terrazzoRimMat, 0, 0.12, 0, fountainGroup);
  const basinTileTex = makeCanvasTex(256, 64, (ctx, w, h)=>{
    ctx.fillStyle = '#edf3f5'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a5bac2'; ctx.lineWidth = 2;
    for(let x = 0; x < w; x += 16) ctx.strokeRect(x, 0, 16, h);
    for(let y = 0; y < h; y += 16) ctx.strokeRect(0, y, w, 16);
  }, 16, 1);
  const basinLiner = new T.MeshStandardMaterial({map:basinTileTex, roughness:0.35, side:T.DoubleSide});
  const basinWall = new T.Mesh(new T.CylinderGeometry(3.81, 3.81, 0.50, 64, 1, true), basinLiner);
  basinWall.position.y = 0.29; basinWall.castShadow = true; basinWall.receiveShadow = true; fountainGroup.add(basinWall);
  const basinOuter = new T.Mesh(new T.CylinderGeometry(3.96, 3.96, 0.52, 64, 1, true), terrazzoRimMat);
  basinOuter.position.y = 0.29; basinOuter.castShadow = true; basinOuter.receiveShadow = true; fountainGroup.add(basinOuter);
  const rimF = new T.Mesh(new T.TorusGeometry(3.86, 0.16, 12, 64), terrazzoRimMat);
  rimF.rotation.x = Math.PI/2; rimF.position.y = 0.56; fountainGroup.add(rimF);
  const fountainWaterMat = new T.MeshStandardMaterial({color:0x4b9b95, roughness:.22, metalness:.06});
  const waterDisc = new T.Mesh(new T.CircleGeometry(3.76, 72), fountainWaterMat);
  waterDisc.rotation.x = -Math.PI/2; waterDisc.position.y = 0.52; waterDisc.receiveShadow = true; fountainGroup.add(waterDisc);
  realWater.add(waterDisc, false);
  const updateSpray = createFountainSpray(T, fountainGroup);
  cyl(0.62, 0.65, concreteWhiteMat, 0, 0.55, 0, fountainGroup);
  cyl(0.95, 0.14, concreteWhiteMat, 0, 0.88, 0, fountainGroup);
  cyl(0.28, 0.42, concreteWhiteMat, 0, 1.12, 0, fountainGroup);
  const fountainDrops = [];
  for(let i = 0; i < 14; i++) fountainDrops.push({mesh:sphere(0.085, mat(0xe6fbff,{roughness:0.15}), 0, 1.35, 0, fountainGroup, false), a:i*Math.PI/7, phase:i*0.35});
  const rippleRing = new T.Mesh(new T.RingGeometry(0.8, 0.96, 24), new T.MeshBasicMaterial({color:0xdaf8ff, transparent:true, opacity:0.55, side:T.DoubleSide}));
  rippleRing.rotation.x = -Math.PI/2; rippleRing.position.y = 0.535; fountainGroup.add(rippleRing);

  // =========================================================================
  // THÁP TRI THỨC 7.8m (CHỒNG SÁCH XOẮN ỐC THPT NGUYỄN TRÃI 2025–2026)
  // - Bệ đá granite đen bóng nhiều cấp + 4 tai đá vát góc
  // - Thân tháp 12 cuốn sách bìa cứng bo gáy tròn bằng đá cát vàng / đồng champagne
  //   gắn bảng danh ngôn nền đen chữ vàng phát sáng dịu ban đêm
  // - Hộp đồng hồ 4 mặt khung vàng đồng thụt sâu, 4 mặt số La Mã lớn (clock_face.webp)
  // - Mái chóp vát bậc vàng đồng thanh thoát + 2 cây tùng tháp xanh mướt đối xứng
  // =========================================================================
  const clockTower = new T.Group(); clockTower.position.set(0, 0, 9.6); scene.add(clockTower);

  const brushedGoldTex = makeCanvasTex(256, 256, (ctx, w, h)=>{
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.0, '#b99150');
    g.addColorStop(0.32, '#dfbe81');
    g.addColorStop(0.55, '#ebd09a');
    g.addColorStop(0.82, '#c8a05d');
    g.addColorStop(1.0, '#b99150');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for(let y = 0; y < h; y += 2){
      ctx.fillStyle = y % 4 ? 'rgba(255,250,235,0.08)' : 'rgba(90,62,22,0.08)';
      ctx.fillRect(0, y, w, 1);
    }
  });
  const champagneGoldMat = new T.MeshStandardMaterial({
    map:brushedGoldTex, metalness:0.46, roughness:0.36
  });
  const champagneDarkMat = new T.MeshStandardMaterial({
    map:brushedGoldTex, color:0xd4b682, metalness:0.40, roughness:0.44
  });
  applyPBRSet(champagneGoldMat, 'stone_tower', {rx:1, ry:2, normalScale:0.60, roughness:0.90, metalness:0.35});
  applyPBRSet(champagneDarkMat, 'stone_tower', {rx:1, ry:2, normalScale:0.60, roughness:0.95, metalness:0.30});
  const bookEdgeSilverMat = new T.MeshStandardMaterial({
    color:0x8c97a4, metalness:0.78, roughness:0.26
  });
  const jetGraniteMat = new T.MeshPhysicalMaterial({
    color:0x171b22, metalness:0.22, roughness:0.16, clearcoat:0.75, clearcoatRoughness:0.14
  });
  const clockPanelDark = new T.MeshStandardMaterial({
    color:0x1a2433, metalness:0.25, roughness:0.38
  });

  // 1) BỆ ĐÁ GRANITE ĐEN BÓNG NHIỀU CẤP + 4 TAI ĐÁ VÁT CHÉO Ở 4 GÓC (0..0.94m)
  box(3.04, 0.36, 3.04, jetGraniteMat, 0, 0.18, 0, clockTower);
  box(2.56, 0.34, 2.56, jetGraniteMat, 0, 0.53, 0, clockTower);
  box(2.08, 0.22, 2.08, jetGraniteMat, 0, 0.81, 0, clockTower);
  const wedgeShape = new T.Shape();
  wedgeShape.moveTo(0, 0); wedgeShape.lineTo(0.46, 0); wedgeShape.lineTo(0.24, 0.58); wedgeShape.lineTo(0, 0.58); wedgeShape.closePath();
  const wedgeGeo = new T.ExtrudeGeometry(wedgeShape, {depth:0.30, bevelEnabled:false});
  wedgeGeo.center();
  for(const [ang, px, pz] of [[0,1.22,1.22],[Math.PI/2,1.22,-1.22],[Math.PI,-1.22,-1.22],[-Math.PI/2,-1.22,1.22]]){
    const w = new T.Mesh(wedgeGeo, jetGraniteMat);
    w.position.set(px, 0.38, pz); w.rotation.y = ang - Math.PI/4; w.castShadow = true;
    clockTower.add(w);
  }
  sign('CÔNG TRÌNH KỶ NIỆM 60 NĂM · THPT NGUYỄN TRÃI', 2.48, 0.25, 0, 0.21, 1.53, clockTower, '#14181f', '#f4d378', 0);
  sign('CÔNG TRÌNH KỶ NIỆM 60 NĂM · THPT NGUYỄN TRÃI', 2.48, 0.25, 0, 0.21,-1.53, clockTower, '#14181f', '#f4d378', Math.PI);

  // 2) THÂN THÁP 12 CUỐN SÁCH BÌA CỨNG BO GÁY TRÒN XẾP XOẮN ỐC (0.94m .. 5.38m -> tổng chiều cao tháp ~7.85m!)
  const bookR = 0.60, bookL = 0.78, bookH = 0.34;
  const bookShape = new T.Shape();
  bookShape.absarc(0, 0, bookR, Math.PI/2, Math.PI*1.5, false);
  bookShape.lineTo(bookL, -bookR);
  bookShape.lineTo(bookL,  bookR);
  bookShape.closePath();

  const bookBodyGeo = new T.ExtrudeGeometry(bookShape, {
    depth: bookH - 0.04, bevelEnabled:true, bevelThickness:0.018, bevelSize:0.016, bevelSegments:2, curveSegments:20
  });
  bookBodyGeo.rotateX(-Math.PI / 2);
  bookBodyGeo.computeVertexNormals();

  const coverShape = new T.Shape();
  coverShape.absarc(0, 0, bookR + 0.025, Math.PI/2, Math.PI*1.5, false);
  coverShape.lineTo(bookL + 0.035, -(bookR + 0.025));
  coverShape.lineTo(bookL + 0.035,  (bookR + 0.025));
  coverShape.closePath();
  const coverPlateGeo = new T.ExtrudeGeometry(coverShape, {depth:0.026, bevelEnabled:false, curveSegments:20});
  coverPlateGeo.rotateX(-Math.PI / 2);

  function makeQuotePlaqueMat(line1, line2 = '', author = ''){
    const tex = makeCanvasTex(512, 128, (ctx, w, h)=>{
      ctx.fillStyle = '#141c27'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#e0b865'; ctx.lineWidth = 5; ctx.strokeRect(5, 5, w-10, h-10);
      ctx.fillStyle = '#fff9eb'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if(line2){
        ctx.font = 'bold 26px Arial, system-ui, sans-serif'; ctx.fillText(line1, w/2, 42, w-30);
        ctx.font = 'bold 25px Arial, system-ui, sans-serif'; ctx.fillText(line2, w/2, 78, w-30);
        if(author){
          ctx.fillStyle = '#ebd086'; ctx.font = 'italic 18px Arial, system-ui, sans-serif';
          ctx.textAlign = 'right'; ctx.fillText(author, w - 22, 108);
        }
      } else {
        ctx.font = 'bold 27px Arial, system-ui, sans-serif'; ctx.fillText(line1, w/2, 64, w-28);
      }
    });
    return new T.MeshStandardMaterial({
      map:tex, emissive:0xffdf9a, emissiveMap:tex, emissiveIntensity:0.24,
      roughness:0.32, metalness:0.20
    });
  }

  const spiralBooks = [
    {rot:-Math.PI/2 + 0.16, q:['THIÊN TÀI LÀ 1% CẢM HỨNG','VÀ 99% MỒ HÔI','- EDISON']},
    {rot:-Math.PI/2 - 0.05, q:['HỌC MÀ KHÔNG SUY NGHĨ','THÌ VÔ ÍCH...','- KHỔNG TỬ']},
    {rot:-Math.PI/2 - 0.32, q:['MỘT CHỮ NHÂN LÀ CHỮ TƯƠNG SINH,','MỘT CHỮ HÒA...','- NGUYỄN TRÃI']},
    {rot:-Math.PI/2 - 0.62, q:['HIỀN TÀI LÀ NGUYÊN KHÍ','QUỐC GIA','- THÂN NHÂN TRUNG']},
    {rot:-Math.PI/2 - 1.05, q:['TIÊN HỌC LỄ','HẬU HỌC VĂN','']},
    {rot:-Math.PI/2 - 1.62, q:['HỌC, HỌC NỮA, HỌC MÃI','V.I. LÊNIN','']},
    {rot:-Math.PI/2 - 2.24, q:['MỘT NGÀY ĐÀNG','HỌC MỘT SÀNG KHÔN','']},
    {rot:-Math.PI/2 - 2.88, q:['KHÔNG THẦY ĐỐ MÀY','LÀM NÊN','']},
    {rot:-Math.PI/2 - 3.55, q:['UỐNG NƯỚC NHỚ NGUỒN','TÔN SƯ TRỌNG ĐẠO','']},
    {rot:-Math.PI/2 - 4.35, q:['RÈN ĐỨC LUYỆN TÀI','VÌ NGÀY MAI LẬP NGHIỆP',''], silver:true},
    {rot:-Math.PI/2 - 5.20, q:['TRƯỜNG THPT NGUYỄN TRÃI','CHUẨN QUỐC GIA',''], silver:true},
    {rot:-Math.PI/2 - 5.98, q:['HIỀN TÀI LÀ NGUYÊN KHÍ','QUỐC GIA',''], silver:true}
  ];

  spiralBooks.forEach((bk, idx)=>{
    const by = 0.94 + idx * 0.37;
    const bg = new T.Group();
    bg.position.set(0, by, 0);
    bg.rotation.y = bk.rot;
    clockTower.add(bg);

    const bodyMesh = new T.Mesh(bookBodyGeo, idx % 2 ? champagneGoldMat : champagneDarkMat);
    bodyMesh.position.y = 0.02; bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
    bg.add(bodyMesh);
    const topCov = new T.Mesh(coverPlateGeo, champagneGoldMat); topCov.position.y = bookH - 0.004; bg.add(topCov);
    const botCov = new T.Mesh(coverPlateGeo, champagneDarkMat); botCov.position.y = 0.0; bg.add(botCov);
    if(bk.silver){
      box(0.03, bookH - 0.05, bookR*1.92, bookEdgeSilverMat, bookL + 0.015, bookH/2, 0, bg, false);
    }
    const plaque = new T.Mesh(
      new T.PlaneGeometry(bookR * 1.84, bookH - 0.06),
      makeQuotePlaqueMat(bk.q[0], bk.q[1], bk.q[2])
    );
    plaque.position.set(bookL + 0.034, bookH/2, 0);
    plaque.rotation.y = Math.PI / 2;
    bg.add(plaque);
  });

  // 3) CỔ CHUYỂN TIẾP & HỘP ĐỒNG HỒ VUÔNG 4 MẶT KHUNG THỤT SÂU (tâm y = 6.72m, đỉnh ~7.95m!)
  const collarY = 5.48;
  const neckGeo = new T.CylinderGeometry(1.22, 0.86, 0.38, 4);
  const neckMesh = new T.Mesh(neckGeo, champagneDarkMat);
  neckMesh.rotation.y = Math.PI/4; neckMesh.position.y = collarY; neckMesh.castShadow = true;
  clockTower.add(neckMesh);
  for(const [px, pz, ry] of [[0,0.78,0],[0,-0.78,Math.PI],[0.78,0,Math.PI/2],[-0.78,0,-Math.PI/2]]){
    const subP = new T.Mesh(new T.PlaneGeometry(1.36, 0.24), makeQuotePlaqueMat('HIỀN TÀI LÀ NGUYÊN KHÍ QUỐC GIA'));
    subP.position.set(px, collarY - 0.02, pz); subP.rotation.y = ry; clockTower.add(subP);
  }

  const headY = 6.72, hSize = 2.22;
  box(hSize - 0.18, hSize - 0.14, hSize - 0.18, clockPanelDark, 0, headY, 0, clockTower);
  const fOff = hSize/2 - 0.10;
  for(const sx of [-1, 1]) for(const sz of [-1, 1]){
    box(0.22, hSize, 0.22, champagneGoldMat, sx*fOff, headY, sz*fOff, clockTower);
  }
  box(hSize + 0.02, 0.22, hSize + 0.02, champagneGoldMat, 0, headY - hSize/2 + 0.11, 0, clockTower);
  box(hSize + 0.02, 0.22, hSize + 0.02, champagneGoldMat, 0, headY + hSize/2 - 0.11, 0, clockTower);

  const cornice = new T.Mesh(new T.CylinderGeometry(1.74, 1.58, 0.15, 4), champagneGoldMat);
  cornice.rotation.y = Math.PI/4; cornice.position.y = headY + hSize/2 + 0.075; cornice.castShadow = true;
  clockTower.add(cornice);
  const crownCap = new T.Mesh(new T.CylinderGeometry(0.18, 1.62, 0.44, 4), champagneDarkMat);
  crownCap.rotation.y = Math.PI/4; crownCap.position.y = headY + hSize/2 + 0.37; crownCap.castShadow = true;
  clockTower.add(crownCap);

  // 4 Mặt đồng hồ La Mã lớn đường kính 1.44m, nền kem vàng cổ điển, viền đồng 2 cấp & logo trường
  const clockDialTex = makeCanvasTex(512, 512, (ctx, w, h)=>{
    const cx = w/2, cy = h/2, r = w*0.48;
    const rg = ctx.createRadialGradient(cx, cy, 18, cx, cy, r);
    rg.addColorStop(0, '#fcf6e1'); rg.addColorStop(0.80, '#f0e1b5'); rg.addColorStop(1, '#d7bc7c');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#143835'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, r - 10, 0, Math.PI*2); ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, r - 28, 0, Math.PI*2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r - 96, 0, Math.PI*2); ctx.stroke();
    for(let i = 0; i < 60; i++){
      const a = i * Math.PI/30;
      const rIn = i % 5 === 0 ? r - 28 : r - 20;
      ctx.strokeStyle = '#143835'; ctx.lineWidth = i % 5 === 0 ? 4.5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a)*rIn, cy - Math.cos(a)*rIn);
      ctx.lineTo(cx + Math.sin(a)*(r-10), cy - Math.cos(a)*(r-10));
      ctx.stroke();
    }
    const romans = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    ctx.fillStyle = '#123330'; ctx.font = 'bold 42px Arial, system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    romans.forEach((txt, i)=>{
      const a = i * Math.PI/6;
      ctx.save();
      ctx.translate(cx + Math.sin(a)*(r-62), cy - Math.cos(a)*(r-62));
      ctx.rotate(a);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    });
    // Biểu trưng vòng tròn xanh ngọc THPT Nguyễn Trãi giữa mặt đồng hồ (đúng ảnh thật!)
    ctx.strokeStyle = '#1e6e68'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy - 12, 42, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = '#1b5a55'; ctx.font = '900 22px Arial, system-ui, sans-serif';
    ctx.fillText('1965', cx, cy - 12);
    ctx.font = 'bold 18px Arial, system-ui, sans-serif';
    ctx.fillText('THPT NGUYỄN TRÃI', cx, cy + 54);
  });

  const clockDialMat = new T.MeshStandardMaterial({map:clockDialTex, emissive:0xffe4a8, emissiveMap:clockDialTex, emissiveIntensity:0.06, roughness:0.30});
  loadTex('/assets/textures/clock_face.webp', {isColor:true, repeat:false}, tex => {
    clockDialMat.map = tex;
    clockDialMat.emissiveMap = tex;
    clockDialMat.needsUpdate = true;
  });
  const clockHands = [];
  const outerBezelGeo = new T.TorusGeometry(0.73, 0.068, 12, 32);
  const innerBezelGeo = new T.TorusGeometry(0.67, 0.025, 8, 28);
  for(const [cx, cz, ry] of [[0, 1.03, 0],[0, -1.03, Math.PI],[1.03, 0, Math.PI/2],[-1.03, 0, -Math.PI/2]]){
    const face = new T.Group(); face.position.set(cx, headY, cz); face.rotation.y = ry; clockTower.add(face);
    const dial = new T.Mesh(new T.CircleGeometry(0.70, 32), clockDialMat);
    dial.position.z = 0.02; face.add(dial);
    const b1 = new T.Mesh(outerBezelGeo, champagneGoldMat); b1.position.z = 0.04; face.add(b1);
    const b2 = new T.Mesh(innerBezelGeo, champagneDarkMat); b2.position.z = 0.05; face.add(b2);
    const hPivot = new T.Group(), mPivot = new T.Group(), sPivot = new T.Group();
    hPivot.position.z = 0.065; mPivot.position.z = 0.075; sPivot.position.z = 0.085;
    // Kim đồng hồ mũi giáo cổ điển màu xanh đen
    box(0.056, 0.36, 0.015, 0x103330, 0, 0.16, 0, hPivot, false);
    sphere(0.048, 0x103330, 0, 0.24, 0, hPivot, false);
    box(0.040, 0.52, 0.015, 0x103330, 0, 0.24, 0, mPivot, false);
    box(0.016, 0.56, 0.012, 0xb82424, 0, 0.24, 0, sPivot, false);
    face.add(hPivot, mPivot, sPivot);
    sphere(0.052, champagneGoldMat, 0, 0, 0.092, face, false);
    clockHands.push({hPivot, mPivot, sPivot});
  }

  // 2 cụm cây tùng tháp xanh rậm tự nhiên đối xứng hai bên tháp đồng hồ (nhiều lớp tán hữu cơ)
  for(const sx of [-2.45, 2.45]){
    const cyp = new T.Group(); cyp.position.set(sx, 0, 11.4); scene.add(cyp);
    for(let lvl = 0; lvl < 5; lvl++){
      const r = 0.96 - lvl * 0.16, y = 0.55 + lvl * 0.52;
      const tier = new T.Mesh(new T.IcosahedronGeometry(r, 1), lvl % 2 ? foliageMidMat : foliageDarkMat);
      tier.scale.set(1.0, 0.72, 1.0); tier.position.y = y; tier.rotation.y = lvl * 0.9;
      tier.castShadow = true; tier.receiveShadow = true; cyp.add(tier);
    }
    const tip = new T.Mesh(new T.ConeGeometry(0.28, 0.75, 8), foliageLightMat);
    tip.position.y = 3.12; cyp.add(tip);
  }

  const mem=buildMemorial(T,scene,memorialLayout,{box,cyl,sphere,sign,
    granite:darkGraniteMat,steel:steelMat,bronze:mat(0x65492f,{roughness:.62,metalness:.48}),
    leaf:foliageMidMat,soil:mat(0x544532)});
  const incenseSmoke = [];
  for(let i = 0; i < 8; i++){
    const p = sphere(0.085, mat(0xefefef,{transparent:true, opacity:0.52}), 0, 1.2 + i*0.18, 1.1, mem, false);
    p.visible = false; incenseSmoke.push({mesh:p, age:i*0.25});
  }
  let incenseTimer = 0;
  const memFlags = [];
  for(let i = -2; i <= 2; i++){
    cyl(0.04, 4.4, steelMat, i*1.15, 2.2, -2.5, mem);
    memFlags.push(box(0.62, 1.45, 0.04, 0xc92222, i*1.15 + 0.34, 3.55, -2.5, mem));
  }

  // Sân khấu lễ đài (màu thảm đỏ sẫm, phông vàng rực + dải rèm đỏ búa liềm & ngôi sao + yếm sân khấu vàng-đỏ như ảnh thật!)
  box(14.2, 0.72, 3.8, 0x8f2822, 0, 0.36, -17.3);
  for(let s = 0; s < 4; s++) box(14.0, 0.18, 0.42, 0xa8322a, 0, 0.09 + s*0.18, -14.0 - s*0.4);
  box(13.6, 0.06, 3.5, 0xb8382e, 0, 0.73, -17.3, scene, false);
  for(const sx of [-5.9, 5.9]) cyl(0.07, 4.6, 0x1d4034, sx, 2.95, -19.05);
  box(11.6, 3.9, 0.28, 0xf5d636, 0, 2.75, -19.25);
  box(3.3,  3.6, 0.32, 0xc91e1e, -3.7, 2.75, -19.22);
  sign('★', 1.4, 1.4, -3.7, 3.25, -19.04, scene, '#c91e1e', '#ffed59', 0);
  // Yếm trang trí chân phông vàng - đỏ - trắng đặc trưng trong ảnh mặt tiền!
  box(11.6, 0.42, 0.36, 0xf2c92b, 0, 1.15, -19.08);
  box(11.6, 0.24, 0.40, 0xd42222, 0, 0.90, -19.06);
  box(11.6, 0.16, 0.42, 0xf6f6f2, 0, 0.78, -19.05);
  sign('NƯỚC CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 12.1, 0.72, 0, 4.95, -19.02, scene, '#c41d1d', '#ffed6e', 0);
  box(0.68, 1.05, 0.46, 0x6b3e22, 0, 1.24, -17.1); cyl(0.025, 0.45, 0x22262c, 0, 1.92, -17.0);

  // Hộp thư Confession hành lang cánh phải
  box(0.9, 2.2, 2.6, 0x224637, 25.1, 1.15, 4.0);
  sign('CONFESSION · ĐOÀN TRƯỜNG', 2.4, 0.42, 24.62, 1.92, 4.0, scene, '#224637', '#ffefad', -Math.PI/2);
  box(0.7, 1.05, 1.1, 0xb5443a, 24.65, 0.85, 4.0); box(0.82, 0.14, 1.24, 0xeb9b5e, 24.65, 1.44, 4.0);
  sign('HỘP THƯ (E)', 1.05, 0.3, 24.28, 0.85, 4.0, scene, '#96352d', '#fff4cc', -Math.PI/2);

  // Căng tin 1 tầng mái đỏ áp lưng khối giữa Dãy chính
  box(18.4, 3.2, 3.6, wallCreamMat, 0, 1.6, -31.8);
  // Mái căng tin 2 tông màu đặc trưng (nửa trái nâu đỏ sẫm, nửa phải đỏ tươi đúng ảnh sân sau!)
  const makeCorrugatedMat = (hex1, hex2, rx, ry, rough = 0.65, metal = 0.24) => new T.MeshStandardMaterial({
    map: makeCanvasTex(256, 256, (ctx, w, h)=>{
      ctx.fillStyle = hex1; ctx.fillRect(0,0,w,h);
      for(let x = 0; x < w; x += 12){
        ctx.fillStyle = hex2; ctx.fillRect(x, 0, 5, h);
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x + 5, 0, 2, h);
      }
      for(let i = 0; i < 600; i++){
        ctx.fillStyle = i%2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect((i*67)%w, (i*91)%h, 3, 6);
      }
    }, rx, ry), roughness:rough, metalness:metal
  });
  const cantRoofL = new T.Mesh(new T.BoxGeometry(11.4, 0.24, 6.2), makeCorrugatedMat('#3c1b19','#2c1311', 6, 2, 0.72, 0.18));
  cantRoofL.position.set(-4.6, 3.38, -32.4); cantRoofL.rotation.x = -0.15; cantRoofL.castShadow = true; scene.add(cantRoofL);
  const cantRoofR = new T.Mesh(new T.BoxGeometry(9.2, 0.24, 6.2), makeCorrugatedMat('#8f2c26','#72201b', 5, 2, 0.66, 0.20));
  cantRoofR.position.set( 5.7, 3.38, -32.4); cantRoofR.rotation.x = -0.15; cantRoofR.castShadow = true; scene.add(cantRoofR);
  sign('CĂNG TIN TRƯỜNG THPT NGUYỄN TRÃI', 9.2, 0.72, 0, 3.88, -34.8, scene, '#8f221b', '#ffea8a', Math.PI);
  for(const [i, s] of stalls.entries()){
    const g = new T.Group(); g.position.set(s.x, 0, s.counterZ); scene.add(g);
    box(3.4, 0.96, 1.15, [0x5c8454,0x9e6342,0xba6b47][i], 0, 0.48, 0, g);
    box(3.55, 0.14, 1.32, 0xf6e2b4, 0, 1.02, 0, g);
    const apron=0x337770, blouse=0xffe2be, hair=0x352821;
    box(.48,.65,.28,blouse,0,1.23,.80,g);
    box(.37,.50,.05,apron,0,1.16,.64,g);
    sphere(.22,0xdca478,0,1.79,.80,g);
    sphere(.23,hair,0,1.90,.84,g).scale.y=.62;
    sphere(.105,hair,0,1.85,1.03,g);
    for(const side of [-1,1]){
      sphere(.024,hair,side*.08,1.80,.60,g);
      box(.12,.39,.13,blouse,side*.29,1.31,.77,g);
    }
    sign(s.name, 2.7, 0.42, 0, 2.35, -0.52, g, '#284a3c', '#ffefba', Math.PI);
    for(let j = -2; j <= 2; j++){
      const fx = j * 0.52;
      box(0.36, 0.05, 0.36, 0xfff6dc, fx, 1.11, -0.15, g);
      if(i === 2) cyl(0.11, 0.26, 0xe49742, fx, 1.26, -0.15, g);
      else sphere(0.15, s.color, fx, 1.21, -0.15, g);
    }
  }
  for(const [tx, tz] of canteenTables){
    box(2.6, 0.14, 1.05, woodDeskMat, tx, 0.9, tz);
    for(const dx of [-1.05, 1.05]) box(0.12, 0.85, 0.85, 0x6b4d37, tx + dx, 0.43, tz);
    for(const dz of [-0.95, 0.95]){
      box(2.5, 0.12, 0.38, 0x5c8257, tx, seatProfile.canteen.height-.06, tz + dz);
      for(const dx of [-0.9, 0.9]) box(0.12, 0.44, 0.22, 0x455f42, tx + dx, 0.22, tz + dz);
    }
  }

  // Mái tôn xanh ngọc có sóng gân sát sân bóng (chuẩn ảnh bên trái trường!)
  const blueShedMat = makeCorrugatedMat('#137da6', '#1c96c2', 3, 14, 0.42, 0.34);
  box(4.2, 0.2, 31.4, blueShedMat, -36.2, 3.32, 3.0);
  for(let pz = -11; pz <= 17; pz += 7){ cyl(0.09, 3.3, steelMat, -34.6, 1.65, pz); cyl(0.09, 3.3, steelMat, -37.8, 1.65, pz); }
  // Lán xe học sinh mái fibro-xi măng xám rêu cũ xen kẽ dải tôn lấy sáng trắng đục (y hệt ảnh bên phải!)
  const shedDarkMat  = makeCorrugatedMat('#4e5962', '#3c464f', 10, 3, 0.84, 0.15);
  const shedLightMat = makeCorrugatedMat('#cedae2', '#b7c7d2', 10, 3, 0.56, 0.08);
  for(let bay = 0; bay < 8; bay++){
    const isLight = bay % 2 === 1;
    const r = box(19.6, 0.16, 4.75, isLight ? shedLightMat : shedDarkMat, 52.8, 3.46, -10 + bay*4.8);
    r.rotation.z = isLight ? 0.05 : -0.05;
  }
  for(let pz = -12; pz <= 24; pz += 6){ cyl(0.11, 3.35, 0x4e565e, 43.4, 1.68, pz); cyl(0.11, 3.35, 0x4e565e, 62.2, 1.68, pz); }
  for(let r = 0; r < 5; r++) for(let c = 0; c < 4; c++){
    const bx = 52.2 + c*2.8, bz = -7 + r*6.5;
    box(1.4, 0.16, 0.35, [0x2a6fb8,0xc73d3d,0x2e8554,0x333844][(r+c)%4], bx, 0.52, bz);
    cyl(0.32, 0.12, 0x22252b, bx-0.52, 0.32, bz); cyl(0.32, 0.12, 0x22252b, bx+0.52, 0.32, bz);
  }
  box(1.2, 1.4, 1.2, 0x295978, 44.1, 0.7, 8.0);
  sign('LẤY / GỬI XE (E)', 2.4, 0.52, 43.4, 2.05, 8.0, scene, '#224c6b', '#ffea8a', -Math.PI/2);

  // Ghế đá sân trường ngoài trời
  for(const b of benches){
    if(b.kind !== 'outdoor') continue;
    const g = new T.Group(); g.position.set(b.x, b.y, b.z); g.rotation.y = b.yaw; scene.add(g);
    box(1.9, 0.11, 0.52, concreteWhiteMat, 0, seatProfile.outdoor.height-.055, 0, g);
    box(1.9, 0.40, 0.09, concreteWhiteMat, 0, 0.72, -0.22, g);
    box(0.18, 0.45, 0.44, 0x9aa2aa, -0.72, 0.22, 0, g);
    box(0.18, 0.45, 0.44, 0x9aa2aa,  0.72, 0.22, 0, g);
  }

  // Cây xanh tán lá hữu cơ nhiều tầng + thẻ lá đung đưa theo gió (1 draw call InstancedMesh!)
  function makeOrganicBlobGeo(seed){
    const g = new T.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    for(let i = 0; i < p.count; i++){
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const n = 1 + 0.16*Math.sin(vx*4.2 + seed)*Math.cos(vy*4.5 - seed) + 0.1*Math.sin(vz*5.3 + seed*2);
      p.setXYZ(i, vx*n, vy*n*0.82, vz*n);
    }
    g.computeVertexNormals(); return g;
  }
  const blobGeos = [makeOrganicBlobGeo(1.1), makeOrganicBlobGeo(3.7), makeOrganicBlobGeo(7.3)];
  const foliageMats = [foliageDarkMat, foliageMidMat, foliageLightMat];
  const leafCardsMatrices = [], leafCardsColors = [];
  const leafCardEuler = new T.Euler(), leafCardQuat = new T.Quaternion(), leafCardPos = new T.Vector3(), leafCardScl = new T.Vector3();
  const leafPalette = [0xffffff, 0xe8f5cf, 0xd8ecbe, 0xf2f8db, 0xcbe3b2];
  function pushLeafCluster(cx, cy, cz, radius, seed){
    const cards = mobile ? 5 : 9;
    for(let c = 0; c < cards; c++){
      const a = (c / cards) * Math.PI * 2 + seed * 1.17;
      const elev = ((c * 37 + seed * 13) % 100) / 100 - 0.35;
      const dist = radius * (0.28 + ((c * 23 + seed * 7) % 10) * 0.055);
      leafCardPos.set(cx + Math.cos(a) * dist, cy + elev * radius * 0.72, cz + Math.sin(a) * dist);
      leafCardEuler.set((elev * 0.65), a + ((c % 2) ? 0.55 : -0.45), ((c % 3) - 1) * 0.35);
      leafCardQuat.setFromEuler(leafCardEuler);
      const sz = radius * (0.95 + (c % 3) * 0.22);
      leafCardScl.set(sz, sz, sz);
      leafCardsMatrices.push(new T.Matrix4().compose(leafCardPos, leafCardQuat, leafCardScl));
      leafCardsColors.push(leafPalette[(c + seed) % leafPalette.length]);
    }
  }
  function plantTree(x, z, scale = 1, umbrella = false, seed = 1){
    box(1.44, 0.34, 1.44, brickBorderMat, x, 0.17, z);
    box(1.18, 0.36, 1.18, 0x4b3929, x, 0.18, z, scene, false);
    const trunkH = (umbrella ? 2.15 : 2.75) * scale;
    const trunk = new T.Mesh(new T.CylinderGeometry(0.13*scale, 0.27*scale, trunkH, 9), barkMat);
    trunk.position.set(x, trunkH/2 + 0.2, z); trunk.castShadow = true; trunk.receiveShadow = true; scene.add(trunk);
    // Add 3 natural angled upper branches for organic silhouette
    if(!umbrella){
      for(let b = 0; b < 3; b++){
        const ba = b * (Math.PI * 2 / 3) + seed * 0.7;
        const brLen = 1.25 * scale;
        const br = new T.Mesh(new T.CylinderGeometry(0.055*scale, 0.105*scale, brLen, 6), barkMat);
        br.position.set(x + Math.cos(ba)*0.34*scale, trunkH + 0.15*scale, z + Math.sin(ba)*0.34*scale);
        br.rotation.set(Math.sin(ba)*0.52, 0, -Math.cos(ba)*0.52);
        br.castShadow = true; scene.add(br);
      }
    }
    if(umbrella){
      for(let k = 0; k < 5; k++){
        const a = k * Math.PI * 0.4, dist = k === 0 ? 0 : 0.85 * scale;
        const px = x + Math.cos(a)*dist, py = trunkH + 0.42*scale + (k===0?0.18:0), pz = z + Math.sin(a)*dist;
        const m = new T.Mesh(blobGeos[k%3], k===0 ? foliageLightMat : foliageMidMat);
        m.scale.set((k===0?1.35:0.96)*scale, 0.42*scale, (k===0?1.35:0.96)*scale);
        m.position.set(px, py, pz);
        m.castShadow = true; scene.add(m);
        pushLeafCluster(px, py + 0.08*scale, pz, (k===0?1.35:1.05)*scale, seed + k);
      }
    } else {
      const clusters = [[0,1.08,0,1.18,2],[0.88,0.58,0.56,0.94,1],[-0.85,0.65,0.48,0.92,1],[0.54,0.50,-0.80,0.96,0],[-0.68,0.44,-0.70,0.90,0],[0.06,1.52,0.22,0.82,2]];
      clusters.forEach(([ox,oy,oz,r,mIdx], idx)=>{
        const px = x + ox*scale, py = trunkH + oy*scale, pz = z + oz*scale;
        // Inner shaded core for depth + lush layered leaf cluster cards around it
        const m = new T.Mesh(blobGeos[(idx+seed)%3], foliageMats[mIdx]);
        m.scale.setScalar(r * 0.82 * scale); m.position.set(px, py, pz);
        m.rotation.y = (idx+seed)*1.3; m.castShadow = true; scene.add(m);
        pushLeafCluster(px, py, pz, r * 1.18 * scale, seed * 7 + idx);
      });
    }
  }
  yardTrees.forEach(([tx, tz], idx)=>plantTree(tx, tz, tx === -21.3 ? 1.48 : 1.05, false, idx + 1));
  backTrees.forEach(([tx, tz], idx)=>plantTree(tx, tz, 0.88, false, idx + 10));
  stageUmbrellas.forEach(([tx, tz], idx)=>plantTree(tx, tz, 1.05, true, idx + 20));
  if(leafCardsMatrices.length){
    const leafCardGeo = new T.PlaneGeometry(1.18, 1.18);
    const leafIm = new T.InstancedMesh(leafCardGeo, leafCardMat, leafCardsMatrices.length);
    const tmpCol = new T.Color();
    for(let i = 0; i < leafCardsMatrices.length; i++){
      leafIm.setMatrixAt(i, leafCardsMatrices[i]);
      leafIm.setColorAt(i, tmpCol.setHex(leafCardsColors[i]));
    }
    leafIm.castShadow = !mobile;
    leafIm.receiveShadow = true;
    scene.add(leafIm);
  }
  for(const px of [-23.5, 23.5]){
    const tr = new T.Mesh(new T.CylinderGeometry(0.14, 0.24, 6.8, 8), mat(0xa2a096,{roughness:0.9}));
    tr.position.set(px, 3.4, -18.0); tr.castShadow = true; scene.add(tr);
    for(let i = 0; i < 8; i++){
      const frond = new T.Group(); frond.position.set(px, 7.2, -18.0); frond.rotation.y = i*Math.PI/4; scene.add(frond);
      const s1 = box(1.5, 0.06, 0.5, foliageMidMat, 0.72, 0.16, 0, frond, true); s1.rotation.z = 0.24;
      const s2 = box(1.4, 0.05, 0.4, foliageDarkMat, 1.95, 0.0, 0, frond, false); s2.rotation.z = -0.36;
    }
  }

  // =========================================================================
  // 6B. PHỐI CẢNH XUNG QUANH TRƯỜNG THPT NGUYỄN TRÃI (THÁI BÌNH) — 100% INSTANCED MESH SIÊU NHẸ!
  // - Khu dân cư nhà ống mái tôn đỏ/xanh dọc mặt đường phía trước & bên Đông
  // - Hồ nước làng phản chiếu trời xanh ở góc Đông-Nam (như ảnh flycam bên trái!)
  // - Lũy tre xanh & cụm cây ven đồng ruộng phía sau sân thể thao & sân bóng
  // - Ô tô đậu trước cổng trường & vài xe học sinh/giáo viên đậu gọn bên phải sân khấu
  // =========================================================================
  const envWalls = [], envRedRoofs = [], envBlueRoofs = [], envCanopies = [], envTrunks = [];
  const envColors = [];
  const housePalette = [0xf2efe6, 0xe4edf2, 0xf2e4c8, 0xdbe9e2, 0xeee8e4, 0xd8e2ec];

  function addOuterHouse(x, z, w, h, d, rotY, blueRoof, colorIdx){
    pushM(envWalls, x, h/2, z, w, h, d, rotY);
    envColors.push(housePalette[colorIdx % housePalette.length]);
    pushM(blueRoof ? envBlueRoofs : envRedRoofs, x, h + 0.32, z, w + 0.45, 0.65, d + 0.45, rotY);
  }
  function addOuterTree(x, z, s){
    pushM(envTrunks, x, 1.3*s, z, 0.34*s, 2.6*s, 0.34*s, 0);
    pushM(envCanopies, x, 3.1*s, z, 2.6*s, 2.2*s, 2.6*s, (x+z)*0.3);
  }

  // 1) Dãy nhà phố đối diện mặt đường trước cổng trường (z = 59 .. 95)
  for(let i = 0; i < 24; i++){
    const hx = -98 + i * 8.6 + ((i*17)%3);
    const hw = 5.4 + (i%3)*1.1, hd = 7.2 + (i%2)*1.8, hh = 5.8 + (i%4)*2.4;
    addOuterHouse(hx, 60 + (i%2)*2.4, hw, hh, hd, 0, i%3===0, i);
    if(i % 2 === 0) addOuterHouse(hx + 2, 76 + (i%3)*3, hw*1.1, hh*0.85, hd, 0, i%4===1, i+2);
  }
  // 2) Khu dân cư bên Đông (phải lán xe, x = 76 .. 125) & Hồ nước làng phản chiếu trời xanh!
  for(let i = 0; i < 16; i++){
    const hz = -52 + i * 6.8;
    if(hz > -6 && hz < 26) continue; // Chừa khu hồ nước đẹp!
    const hx = 78 + (i%3)*9.5;
    addOuterHouse(hx, hz, 6.2, 5.5 + (i%3)*2.5, 5.4, Math.PI/2, i%2===0, i+3);
  }
  const pondWaterMat = new T.MeshStandardMaterial({color:0x3f7b8c, roughness:0.10, metalness:0.45});
  const villagePond = new T.Mesh(new T.PlaneGeometry(34, 28), pondWaterMat);
  villagePond.rotation.x=-Math.PI/2;villagePond.position.set(95,.053,10);villagePond.receiveShadow=true;scene.add(villagePond);
  realWater.add(villagePond,true);
  box(35.5,.19,29.5,0x59634b,95,-.13,10,scene,false);
  for(const z of [-4.3,24.3])box(35.5,.13,.59,0x6a7153,95,-.008,z,scene,false);
  for(const x of [77.7,112.3])box(.59,.13,28,0x6a7153,x,-.008,10,scene,false);

  // 3) Cụm xóm nhỏ phía xa sau đồng ruộng (Bắc z = -96..-130 & Tây x = -96..-130)
  for(let i = 0; i < 18; i++){
    const hx = -105 + i * 12.5, hz = -102 - (i%3)*9;
    addOuterHouse(hx, hz, 6.8, 4.4 + (i%3)*2.1, 5.5, (i%2)*0.15, i%4===0, i+1);
  }
  for(let i = 0; i < 10; i++){
    addOuterHouse(-95 - (i%2)*12, -55 + i*10.5, 6.5, 4.5 + (i%3)*2.0, 5.8, Math.PI/2, i%3===0, i+4);
  }

  // 4) Hàng cây xanh rậm dọc 2 bên cổng trường, phía sau sân sau & ven sân bóng (khớp ảnh flycam!)
  for(let i = 0; i < 24; i++) addOuterTree(-70 + i * 6.2, -70 - (i%3)*2.5, 1.15 + (i%3)*0.25);
  for(let i = 0; i < 16; i++) addOuterTree(-72 - (i%2)*3.5, -60 + i * 7.2, 1.1 + (i%3)*0.28);
  for(let i = 0; i < 12; i++) addOuterTree(71 + (i%2)*3.0, -56 + i * 8.5, 1.05 + (i%3)*0.25);
  // Rặng cây xanh rậm 2 bên ngoài cổng trường (trái & phải đường vào, đúng ảnh mặt trước!)
  for(const [tx, tz, ts] of [[-22,35,1.35],[-26,31,1.4],[-20,29,1.25],[-18,41,1.15],[17,41,1.15],[22,41,1.2],[28,41,1.15]]){
    addOuterTree(tx, tz, ts);
  }
  // Hàng cây xanh rậm trong khoảng trống cây xanh ở lán xe (đúng ảnh bên phải trường!)
  addOuterTree(54, 4, 1.45); addOuterTree(57, 1, 1.3);

  // Xuất toàn bộ phối cảnh xung quanh ra 5 InstancedMesh (cực nhẹ GPU!)
  if(envWalls.length){
    const wIm = new T.InstancedMesh(unitBox, new T.MeshStandardMaterial({roughness:0.88}), envWalls.length);
    const col = new T.Color();
    for(let i = 0; i < envWalls.length; i++){
      wIm.setMatrixAt(i, envWalls[i]);
      wIm.setColorAt(i, col.setHex(envColors[i]));
    }
    wIm.receiveShadow = true; scene.add(wIm);
  }
  bakeInst(envRedRoofs,  new T.MeshStandardMaterial({color:0xa83828, roughness:0.78}), scene, false);
  bakeInst(envBlueRoofs, new T.MeshStandardMaterial({color:0x1b6d96, roughness:0.65}), scene, false);
  bakeInst(envTrunks,    barkMat, scene, false);
  if(envCanopies.length){
    const cIm = new T.InstancedMesh(blobGeos[0], foliageMidMat, envCanopies.length);
    for(let i = 0; i < envCanopies.length; i++) cIm.setMatrixAt(i, envCanopies[i]);
    scene.add(cIm);
  }

  // 5) Chi tiết sinh hoạt thật: vài ô tô đậu trước cổng (mặt trước trường) & xe máy đậu gọn bên phải sân khấu!
  function addParkedCar(cx, cz, ry, paintHex){
    const cg = new T.Group(); cg.position.set(cx, 0, cz); cg.rotation.y = ry; scene.add(cg);
    const pMat = new T.MeshStandardMaterial({color:paintHex, metalness:0.48, roughness:0.30});
    box(1.75, 0.56, 3.9, pMat, 0, 0.52, 0, cg);
    box(1.52, 0.50, 2.0, pMat, 0, 0.98, -0.15, cg);
    box(1.55, 0.36, 1.85, glassMat, 0, 0.98, -0.15, cg, false);
    for(const wx of [-0.84, 0.84]) for(const wz of [-1.22, 1.22]){
      const wh = cyl(0.30, 0.22, 0x1d2026, wx, 0.30, wz, cg, false); wh.rotation.z = Math.PI/2;
    }
  }
  addParkedCar(-22, 43.2, Math.PI/2, 0x1f252e);
  addParkedCar(-17, 43.2, Math.PI/2, 0xe8edf2);
  // =========================================================================
  // 7. 4 MINIGAME THỂ THAO (BÓNG ĐÁ, CẦU LÔNG, BÓNG CHUYỀN, BÓNG RỔ)
  // =========================================================================
  batchStaticBoxes(scene,true);
  for(const parent of [gateLeft,gateRight,guardHouse,clockTower,fountainGroup])batchStaticBoxes(parent);
  const buildingLayerEntries = Object.entries(buildingLayers);
  const buildingLayerSet = new Set();
  for(const [, b] of buildingLayerEntries){ b.floors.forEach(fg => buildingLayerSet.add(fg)); buildingLayerSet.add(b.roof); }
  const staticCampusNodes = scene.children.filter(obj => !preWorldObjects.has(obj) && !buildingLayerSet.has(obj) && obj !== liveBoardMesh);
  const dynamicNodes = new Set([
    gateLeft, gateRight, parkingPanel, roofFlag, rippleRing, liveBoardMesh,
    ...gateFlags.map(f => f.group),
    ...memFlags,
    ...ceilingFans,
    ...fountainDrops.map(d => d.mesh),
    ...incenseSmoke.map(s => s.mesh),
    ...clockHands.flatMap(c => [c.hPivot, c.mPivot, c.sPivot])
  ]);
  const freezeStaticTransforms = obj => {
    if(!obj || dynamicNodes.has(obj)) return;
    obj.matrixAutoUpdate = false;
    for(let i = 0; i < obj.children.length; i++){
      freezeStaticTransforms(obj.children[i]);
    }
  };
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
  const nonSolidSet = new Set([waterDisc, rippleRing, ...fountainDrops.map(d => d.mesh), ...incenseSmoke.map(s => s.mesh)]);
  const worldMeshes = [];
  const collectSolidMeshes = rootObj => {
    rootObj?.traverse?.(obj => {
      if(!obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) return;
      if(nonSolidSet.has(obj)) return;
      if(obj.userData?.noRaycast || obj.userData?.isSky || obj.userData?.isWater) return;
      const matObj = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if(matObj && matObj.transparent && (matObj.opacity ?? 1) < 0.7 && !(matObj.alphaTest > 0)) return;
      worldMeshes.push(obj);
    });
  };
  for(const b of Object.values(buildingLayers)){
    b.floors.forEach(collectSolidMeshes);
    collectSolidMeshes(b.roof);
  }
  staticCampusNodes.forEach(collectSolidMeshes);
  collectSolidMeshes(liveBoardMesh);
  let worldVersion = 0;
  let lastCutawayKey = '';
  let lastClockDateAt = -1;
  let cachedClockDate = new Date();
  let localPreviewAvatar = null;
  const sports = createSportsSystem(T, scene, makeCanvasTex, onEvent);
  const atmosphere = createAtmosphereSystem(T, scene, {
    sun, hemi, fillLight, makeCanvasTex, mobile,
    wetMaterials: [redBrickMat, asphaltMat, concreteGroundMat, backyardConcreteMat],
    wetPhysicalMaterials: [redBrickMat, asphaltMat],
    clockDialMat,
    windowLouverMat,
    lampGlobeMat,
    classroomLampMat,
    fountainWaterMat,
    gateLedMat
  });
  campusGrass = createCampusGrass(T, scene, {
    windTime: foliageWindTime,
    sunDir: foliageSunDir,
    sunColor: foliageSunColor,
    nightFactor: foliageNight,
    yardTrees,
    backTrees
  });
  if(campusGrass?.mesh){
    campusGrass.mesh.matrixAutoUpdate = false;
    campusGrass.mesh.updateMatrix();
    campusGrass.setVisible(quality !== 'low');
  }
  campusDecals = createCampusDecals(T, scene, { yardTrees, backTrees });
  if(campusDecals?.mesh){
    campusDecals.mesh.matrixAutoUpdate = false;
    campusDecals.mesh.updateMatrix();
    campusDecals.setVisible(quality !== 'low');
  }

  // =========================================================================
  // 8. NHÂN VẬT, CAMERA & ĐIỀU KHIỂN CHUỘT/CẢM ỨNG
  // =========================================================================
  const people = new Map(), projected = new T.Vector3();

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
  const huntMarkers=new Map();
  const huntSprites=new T.TextureLoader();
  const huntFire=new T.Group();
  const fireBase=classrooms.find(room=>room.id===huntRoomId).spawn;
  huntFire.position.set(fireBase.x,getGroundY(fireBase.x,fireBase.z,fireBase.y)+.04,fireBase.z);
  const fireGeometry=new T.BoxGeometry(.14,.24,.14);
  for(const color of [0xb03c22,0xf87132,0xffd147,0xfff1a3]){
    const ember=new T.Mesh(fireGeometry,new T.MeshBasicMaterial({color}));
    huntFire.add(ember);
  }
  huntFire.visible=false;scene.add(huntFire);
  let fireUntil=0;
  function showHunt(state){
    if(state?.wonAt)fireUntil=Date.now()+Math.max(0,5000-((state.serverTime??state.wonAt)-state.wonAt));
    else fireUntil=0;
    for(const [kind,item] of Object.entries(huntItems)){
      let marker=huntMarkers.get(kind);
      const spot=state?.phase==="search"?state.items.find(p=>p.kind===kind&&!p.carried&&!p.stored):null;
      if(!marker && spot){
        const texture=huntSprites.load(item.asset);
        texture.magFilter=T.NearestFilter;texture.minFilter=T.NearestFilter;texture.colorSpace=T.SRGBColorSpace;
        marker=new T.Sprite(new T.SpriteMaterial({map:texture,alphaTest:.15,toneMapped:false}));
        marker.center.set(.5,0);marker.scale.set(.64,.77,1);
        huntMarkers.set(kind,marker);scene.add(marker);
      }
      if(!marker)continue;
      marker.visible=!!spot;
      if(spot)marker.position.set(spot.x,spot.y+.012,spot.z);
    }
  }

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
        remote: false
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
        remote: false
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
    frameRate(){return (quality==='ultra'||quality==='high')?60:30;},
    adaptResolution(delta){
      const next=Math.max(.68,Math.min(1,resolutionScale+delta));
      if(next!==resolutionScale){resolutionScale=next;viewportDirty=true;}
    },
    parkingGateOpen(){return parkingOpen;},
    toggleParkingGate(){
      parkingOpen=!parkingOpen;
      return parkingOpen;
    },
    setQuality,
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
    getAvatarStyle(){ return (avatarStyle === 'mixamo' && mixamoSystem.isAvailable()) ? 'mixamo' : 'classic'; },
    getMixamoStatus(){ return avatarStyle === 'mixamo' ? mixamoSystem.getStatus() : mixamoMotion.getStatus(); },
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
    setRoomBoard(rm, text){ rm.boardText = text; renderLiveBoard(rm); },
    showHunt,
    setMatch(id,state){sports.setMatch(id,state);},
    getSportAction(me){ return sports.getNearbyAction(me); },
    getSportStatus(me){return sports.getStatus(me);},
    resetFootball(){ sports.resetFootball(); },
    render(players, myId, dt, t){
      if(gpuLost || renderer.getContext().isContextLost())return;
      flushViewport();
      if(!viewWidth||!viewHeight)return;
      if(downTrack && !downTrack.moved && !downTrack.holding && (performance.now() - downTrack.downAt) > 120){
        downTrack.holding = true;
        onEvent({type:'canvas-use',phase:'hold',button:0,pointerType:downTrack.pointerType});
      }
      const self=players.find(p=>p.id===myId);
      lastSelfState=self||null;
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
      gateLeft.scale.x  += (targetGateScale - gateLeft.scale.x)  * Math.min(1, dt * 5.5);
      gateRight.scale.x += (targetGateScale - gateRight.scale.x) * Math.min(1, dt * 5.5);
      for(let i = 0; i < gateFlags.length; i++){
        gateFlags[i].group.rotation.y = Math.sin(t * 4.4 + gateFlags[i].phase) * 0.28;
      }

      const realism=shaderEnabled && quality!=='low';
      const lite=quality!=='ultra' && quality!=='high';
      renderer.toneMappingExposure=1.06;
      giCharStrength.value=realism?((quality==='ultra'||quality==='high')?1.0:0.72):0.0;
      updateSpray(realism,t,renderer.getPixelRatio());
      // Animation môi trường
      for(const d of fountainDrops){
        d.mesh.visible=!realism;
        if(realism)continue;
        const p = (t*1.45 + d.phase) % 1;
        d.mesh.position.set(Math.cos(d.a)*(0.25+p*2.15), 1.28 + Math.sin(p*Math.PI)*1.15 - p*0.7, Math.sin(d.a)*(0.25+p*2.15));
      }
      rippleRing.visible=!realism;
      const rip = (t*0.7) % 1;
      rippleRing.scale.setScalar(1 + rip*2.6); rippleRing.material.opacity = (1-rip)*0.45;
      flagTime.value = t;
      foliageWindTime.value = t;
      updateGateLed(t);
      roofFlag.rotation.y = Math.sin(t*2.1) * 0.14;
      for(let i = 0; i < memFlags.length; i++) memFlags[i].rotation.y = Math.sin(t*3.6 + i) * 0.18;
      for(let i = 0; i < ceilingFans.length; i++) ceilingFans[i].rotation.y += dt * 5.5;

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

      if(incenseTimer > 0) incenseTimer = Math.max(0, incenseTimer - dt);
      for(const s of incenseSmoke){
        s.mesh.visible = incenseTimer > 0;
        if(incenseTimer > 0){
          s.age = (s.age + dt*0.65) % 1;
          s.mesh.position.y = 1.05 + s.age*1.75;
          s.mesh.position.x = Math.sin(t*2 + s.age*5) * 0.14;
          s.mesh.scale.setScalar(0.6 + s.age*1.2);
        }
      }

      sports.update(self, dt, t);
      huntFire.visible=Date.now()<fireUntil;
      if(huntFire.visible)huntFire.children.forEach((ember,i)=>{
        const phase=(t*(2.4+i*.17)+i*.23)%1;
        ember.position.set((i-1.5)*.105,.12+phase*.46,Math.sin(i*1.7+t*9)*.09);
        ember.scale.setScalar(1.25-phase*.65);
      });

      // Cutaway thông minh & chế độ "Chỉ 3DGS" (ẩn khối nhà thủ công khi chỉ xem 3DGS)
      const splatOnly = splatWanted === 'splat' && quality !== 'low' && splatLayer.getStatus().loaded;
      const cut = (!first && self) ? getCutaway(self.x, self.z, self.y ?? 0) : null;
      const cutawayKey = `${splatOnly ? 1 : 0}|${cut ? `${cut.building}:${cut.floor}` : ''}`;
      if(cutawayKey !== lastCutawayKey){
        lastCutawayKey = cutawayKey;
        worldVersion++;
      }
      for(let i = 0; i < buildingLayerEntries.length; i++){
        const [bName, bData] = buildingLayerEntries[i];
        const active = cut && cut.building === bName;
        bData.roof.visible = !splatOnly && !active;
        for(let idx = 0; idx < bData.floors.length; idx++){
          bData.floors[idx].visible = !splatOnly && (!active || idx <= cut.floor);
        }
      }
      if(splatOnly !== lastSplatOnly){
        lastSplatOnly = splatOnly;
        for(let i = 0; i < staticCampusNodes.length; i++) staticCampusNodes[i].visible = !splatOnly;
      }
      const showFoliageDetails = quality !== 'low' && !splatOnly;
      campusGrass?.setVisible(showFoliageDetails);
      campusDecals?.setVisible(showFoliageDetails);

      // Cập nhật bảng phấn sống cho phòng học bạn đang đứng
      if(self){
        const rm = findRoomAt(self.x, self.z, self.y ?? 0);
        if(splatOnly || !rm) liveBoardMesh.visible = false;
        else if(rm.id !== activeBoardRoomId) renderLiveBoard(rm);
        else liveBoardMesh.visible = true;
      }

      // Camera bám theo mượt cả 3 trục (x, y, z) khi bạn leo tầng 1 -> 2 -> 3 -> 4!
      if(self){
        camX += (self.x - camX) * Math.min(1, dt * 8);
        camY += ((self.y ?? 0) - camY) * Math.min(1, dt * 7);
        camZ += (self.z - camZ) * Math.min(1, dt * 8);
      }
      // Cập nhật thời gian thực, thời tiết, mặt trời/mặt trăng, sao, mưa & toàn bộ đèn trường ban đêm!
      const skyFrame=atmosphere.update(camX,camY,camZ,self,dt,t,realism);
      foliageSunDir.value.copy(skyFrame.sunDirection);
      foliageSunColor.value.copy(skyFrame.sunColor);
      realSky.update(realism,quality,skyFrame,t,lite);
      if(quality==='low'){
        scene.environment=null;
      } else if(realism && (quality==='ultra'||quality==='high')){
        const hdrEnv=realSky.getEnvTexture(renderer);
        if(hdrEnv){
          scene.environment=hdrEnv;
          scene.environmentIntensity=0.62*(1-0.55*skyFrame.night);
        } else {
          updateEnvironmentPhase(skyFrame.envPhase);
        }
      } else {
        updateEnvironmentPhase(skyFrame.envPhase);
      }
      campusShader.update(realism,quality,atmosphere.getWeather(),dt,lite,t,skyFrame.night);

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

      itemCombat.update(dt, t, worldMeshes, getGroundY, worldVersion);
      itemCombat.getShakeOffset(shakeVec);
      if(first && self){
        const seat=self.seated?findOccupiedSeat(self.x,self.z,self.y??0):null;
        const veh = self.vehicle ?? (self.bike ? 'bike' : null);
        const eyeH = self.seated ? (seatProfile[seat?.kind]?.height??.50)+.75 : veh === 'tank' ? 2.15 : veh === 'lambo' ? 1.08 : veh === 'bike' ? 1.43 : 1.40;
        eyes.position.set(self.x + shakeVec.x, (self.y ?? 0) + eyeH + shakeVec.y, self.z + shakeVec.z);
        eyes.lookAt(self.x + shakeVec.x - Math.sin(angle), eyes.position.y + Math.tan(pitch), self.z + shakeVec.z - Math.cos(angle));
      } else {
        const dist = cut ? 26 : 36;
        const elev = cut ? 23 : 28;
        overhead.position.set(camX + Math.sin(angle)*dist + shakeVec.x, camY + elev + shakeVec.y, camZ + Math.cos(angle)*dist + shakeVec.z);
        overhead.lookAt(camX, camY + 1.0, camZ);
      }
      camera.updateMatrixWorld();

      // Render & cập nhật animation nhân vật học sinh
      const present = new Set();
      for(const p of players){
        present.add(p.id);
        const isMe = p.id === myId;
        const effectiveAvatar = (isMe && localPreviewAvatar) ? localPreviewAvatar : p.avatar;
        const nextKey = getAvatarKey(effectiveAvatar);
        const nextGender = effectiveAvatar?.gender === 'female' ? 'female' : 'male';
        let actor = people.get(p.id);
        if(!actor){
          const spawnPlayer = (effectiveAvatar !== p.avatar) ? { ...p, avatar: effectiveAvatar } : p;
          actor = createCharacter(T, spawnPlayer, root, scene, avatarStyle === 'mixamo' ? mixamoSystem : null, specialFactory, giCharConfig, mixamoMotion);
          actor.avatarKey = nextKey;
          people.set(p.id, actor);
        } else if(actor.avatarKey !== nextKey){
          if((actor.outfit?.gender || 'male') !== nextGender){
            scene.remove(actor.body);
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
        people.delete(id);
      }
      realWater.update(realism && !splatOnly,quality,atmosphere.getWeather(),camera,t,dt,lite);
      const rainFactor = atmosphere.getWeather() === 'rain' ? 1.0 : 0.0;
      const puddleMirror = realWater.updatePuddleMirror(realism && !splatOnly, quality, rainFactor, camera, t);
      lastPuddleMirror = puddleMirror;
      campusShader.setPuddleMirror(puddleMirror);
      splatLayer.update(camera);
      // Cập nhật âm thanh 3D (bước chân theo bề mặt, xe đạp, gió/chim/mưa/dế, đài phun nước!)
      if(self){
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
        const key=atmosphere.getTimeMode()+'|'+atmosphere.getWeather()+'|'+(cut?.building??'')+'|'+quality;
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
      fpvViewmodel.syncLighting(skyFrame, sun.position, scene.environment, scene.environmentIntensity);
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
        lamboColor: self?.lamboColor || 'yellow'
      }, dt, t);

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
      postfx.render(camera, fpvViewmodel.getOverlay());
      if(showCanvasAfterDraw && !renderer.getContext().isContextLost()){
        canvas.style.visibility='visible';showCanvasAfterDraw=false;
      }
    }
  };
}
