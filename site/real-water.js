import {skyLightGLSL} from '/real-sky.js';

const waterVertex=`
uniform mat4 mirrorViewProjection;
varying vec3 vWaterPosition;
varying vec4 vMirrorPosition;
varying float vWaterDepth;
void main(){
  vec4 world=modelMatrix*vec4(position,1.0);
  vWaterPosition=world.xyz;
  vMirrorPosition=mirrorViewProjection*world;
  vec4 eye=viewMatrix*world;
  vWaterDepth=-eye.z;
  gl_Position=projectionMatrix*eye;
}`;

const waterFragment=`
${skyLightGLSL}
uniform sampler2D mirrorMap;
uniform float hasMirror,waterTime,waterRain,waterKind; // 0 bể phun nước, 1 ao, 2 bể bơi, 3 ruộng ngập
uniform vec2 waterHalf;
uniform vec3 waterCenter,viewToEye,waterFogColor;
uniform float waterFogDensity;
uniform bool orthoWater;
uniform vec4 koi[8]; // cá chép: x, z, hướng bơi, nhịp vẫy
uniform float koiCount;
uniform vec3 fallAt; // chân thác: x, z, 1 = có thác
varying vec3 vWaterPosition;
varying vec4 vMirrorPosition;
varying float vWaterDepth;
vec2 swell(vec2 p,vec2 dir,float waveNumber,float speed,float height){
  return dir*cos(dot(p,dir)*waveNumber+waterTime*speed)*waveNumber*height;
}
float caustic(vec2 p){
  vec2 a=sin(p+sin(p.yx*1.5+waterTime*.80));
  vec2 b=cos(p*.91+vec2(waterTime*.40,-waterTime*.54)+a*.68);
  return pow(max(0.0,1.0-abs(a.x*a.y+b.x*b.y*.62)),9.0);
}
vec2 rainRipple(vec2 pos){
  vec2 cell=floor(pos), q=fract(pos)-.5;
  float seed=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
  float age=fract(waterTime*1.55+seed);
  float radius=length(q)+.001;
  float wave=sin((radius-age*.46)*53.0);
  float envelope=(1.0-age)*exp(-abs(radius-age*.46)*19.0)*(1.0-smoothstep(.31,.50,radius));
  return q/radius*wave*envelope;
}
// Một con cá nhìn từ trên xuống; trả về màu và độ phủ
vec4 koiFish(vec2 at,vec4 fish,float id,float soft){
  vec2 d=at-fish.xy;
  if(dot(d,d)>.24)return vec4(0.0);
  float c=cos(fish.z),s=sin(fish.z);
  vec2 l=vec2(d.x*c+d.y*s,d.y*c-d.x*s)/(.27+.07*fract(id*.37));
  l.y-=sin(fish.w+l.x*2.3)*.13*clamp(.55-l.x,0.0,1.6);
  float u=(l.x+1.0)*.5,w=abs(l.y),along=clamp((u-.18)/.82,0.0,1.0);
  float body=.19*pow(max(sin(3.14159*pow(along,1.30)),0.0),.80)+.04*(1.0-along)*step(.12,u);
  float cover=(1.0-smoothstep(-soft,soft,w-body))*step(.12,u);
  float tail=(1.0-smoothstep(-soft,soft,w-(.05+(.27-u)*.85)))*smoothstep(-soft,soft,w-(.09-u)*1.5)*step(-.02,u)*step(u,.27);
  vec2 fin=vec2(l.x-.16+w*.55,w-.23);
  float fins=1.0-smoothstep(1.0-soft*6.0,1.0+soft*6.0,length(fin/vec2(.11,.12)));
  float patches=sin(l.x*4.7+id*2.9)+.8*sin(l.x*2.6+l.y*7.0*sin(id*3.7)+id*5.1);
  vec3 white=vec3(.86,.80,.70),red=mix(vec3(.90,.20,.035),vec3(.92,.42,.05),fract(id*.61));
  vec3 skin=mix(white,red,smoothstep(-.12,.12,patches+.25));
  if(fract(id*.31)>.72)skin=mix(skin,vec3(.05,.05,.055),smoothstep(.55,.80,sin(l.x*6.3+id)+.5*sin(l.y*13.0)));
  float round=1.0-.42*smoothstep(.35,1.0,w/max(body,.02));
  return vec4(mix(mix(white,red,.45)*.85,skin*round,cover),max(cover,max(tail*.80,fins*.62)));
}
void main(){
  vec2 p=vWaterPosition.xz-waterCenter.xz;
  float r=max(length(p),.002);
  bool pond=waterKind>.5&&waterKind<1.5,pool=waterKind>1.5&&waterKind<2.5,paddy=waterKind>2.5;
  float shoreline=waterKind>.5?min(waterHalf.x-abs(p.x),waterHalf.y-abs(p.y)):3.72-r;
  float depth=pond?.12+1.5*smoothstep(0.0,4.1,shoreline):pool?1.35:paddy?.07:.25+.12*smoothstep(0.0,.6,shoreline);
  // Mặt nước rộng: bẻ cong đường sóng rồi chia thành đám lặng, đám gợn; ba sóng thẳng đều nhau sẽ lộ ô lưới
  vec2 q=p; float calm=1.0;
  if(waterKind>.5){
    q+=vec2(sin(p.y*.83+waterTime*.21)+.6*sin(p.y*2.1-p.x*.7),sin(p.x*.71-waterTime*.17)+.6*sin(p.x*1.9+p.y*.9))*.46;
    calm=.26+.74*smoothstep(-1.1,1.2,sin(p.x*.33+sin(p.y*.41+waterTime*.05)*1.7)+sin(p.y*.37-sin(p.x*.29)*1.4));
  }
  vec2 slope=swell(q,vec2(.94,.342),5.3,2.0,.014)+swell(q,vec2(-.57,.822),8.8,2.53,.006)
    +swell(q,vec2(.47,.883),16.9,3.1,.0027);
  if(waterKind>.5)slope=(slope*.72+swell(q*1.07+3.1,vec2(-.30,.954),11.7,2.7,.0040)+swell(q*.93-1.7,vec2(.87,-.49),3.4,1.5,.010))*calm;
  if(waterKind<.5){
    slope+=p/r*cos(r*17.0-waterTime*5.2)*.14*exp(-abs(r-2.32)*.82);
  }
  float splash=9.0;
  if(fallAt.z>.5){
    vec2 out2=p-fallAt.xy;splash=length(out2)+.002;
    slope+=out2/splash*(cos(splash*27.0-waterTime*8.0)*.20+cos(splash*43.0-waterTime*11.0+out2.x*9.0)*.10)*exp(-splash*2.1);
  }
  slope+=waterRain*(rainRipple(vWaterPosition.xz*2.4)+rainRipple(vWaterPosition.xz*2.4+.5))*.12;
  float distanceFade=1.0-smoothstep(14.0,95.0,vWaterDepth);
  slope*=waterKind>.5?.16+.84*(1.0-smoothstep(9.0,62.0,vWaterDepth)):.35+.65*distanceFade;
  vec3 n=normalize(vec3(-slope.x,1.0,-slope.y));
  vec3 v=orthoWater?viewToEye:normalize(cameraPosition-vWaterPosition);
  vec3 reflection=reflect(-v,n);
  float fresnel=.0204+.9796*pow(1.0-clamp(dot(n,v),0.0,1.0),5.0);
  vec3 reflected=hazeSky(reflection);
  // Không có ảnh gương: tia phản chiếu thấp gặp bờ cây, mái nhà chứ không phải trời
  if(waterKind>.5)reflected=mix(reflected,vec3(.115,.150,.085)*(1.0-skyNight*.93)*(1.0-skyWeather*.35),(1.0-smoothstep(.06,.40,reflection.y))*.80);
  if(hasMirror>.5 && vMirrorPosition.w>0.0){
    vec2 uv=vMirrorPosition.xy/vMirrorPosition.w*.5+.5;
    uv+=slope*(orthoWater?.027:.045)*max(.22,distanceFade);
    float edge=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
    reflected=mix(reflected,texture2D(mirrorMap,clamp(uv,vec2(.001),vec2(.999))).rgb,smoothstep(.005,.065,edge));
  }
  vec2 refracted=p+slope*depth*.65;
  vec2 tile=abs(fract(refracted/.32)-.5);
  float nearby=1.0-smoothstep(9.0,38.0,vWaterDepth); // hoa văn đáy nhỏ hơn một điểm ảnh thì trả về màu trung bình
  float grout=mix(.22,smoothstep(.439,.485,max(tile.x,tile.y)),nearby);
  float fleck=.5+.5*sin(refracted.x*14.0+sin(refracted.y*21.0))*nearby;
  vec3 floorColor=mix(vec3(.16,.26,.25),vec3(.066,.12,.111),grout*.62);
  if(pond)floorColor=mix(vec3(.19,.205,.11),vec3(.065,.085,.039),fleck*.55);
  if(paddy)floorColor=mix(vec3(.17,.125,.075),vec3(.10,.085,.05),fleck*.6);
  if(pool){
    // Gạch men xanh, vạch tim đường bơi sẫm
    float lane=abs(fract(refracted.x/2.5+.5)-.5)*2.5, tee=waterHalf.y-abs(refracted.y);
    floorColor=mix(vec3(.30,.66,.76),vec3(.20,.50,.62),grout*.35);
    floorColor=mix(floorColor,vec3(.02,.09,.22),waterHalf.y>8.0?(1.0-smoothstep(.10,.15,lane))*step(1.9,tee):0.0);
  }
  float daylight=(1.0-skyNight)*(1.0-skyWeather*.82);
  // Ao đục hơn bể gạch: vân nắng nhạt, thưa và chỗ có chỗ không
  float beam=caustic(refracted*(pond?5.2:8.0))*daylight*exp(-1.3*depth)*distanceFade;
  if(pond)beam*=.30*smoothstep(-.6,1.2,sin(p.x*1.3+sin(p.y*1.1)*1.6+waterTime*.09)+sin(p.y*1.7-waterTime*.07));
  vec3 absorbed=exp(-depth*(pond?vec3(2.4,1.28,1.05):pool?vec3(.62,.085,.05):vec3(1.37,.45,.32)));
  vec3 scattering=pond?vec3(.034,.086,.065):pool?vec3(.03,.27,.36):vec3(.044,.19,.16);
  vec3 transmitted=(floorColor*absorbed*(.37+.68*daylight)+scattering*(1.0-absorbed)+beam*vec3(.13,.23,.19))*(1.0-.82*skyNight);
  if(pool){
    // Đèn âm thành bể, 4 m một bóng dọc hai cạnh dài: đêm cả bể hắt sáng xanh ngọc
    float wall=waterHalf.x-abs(refracted.x),step4=(fract(refracted.y/4.0+.5)-.5)*4.0;
    float bulb=.20+.95*exp(-(wall*wall*.16+step4*step4*.42));
    transmitted+=floorColor*vec3(.30,1.05,1.12)*bulb*(.80+.75*caustic(refracted*3.4))*skyNight*1.15;
  }
  if(pond)for(int i=0;i<8;i++){
    if(float(i)>=koiCount)break;
    float id=float(i)+1.0,soft=.05+.012*vWaterDepth;
    vec4 shadowFish=koiFish(refracted+vec2(.09,-.11),koi[i],id,soft*2.2);
    transmitted*=1.0-shadowFish.a*.30*daylight;
    vec4 fishSkin=koiFish(p+slope*.10,koi[i],id,soft);
    transmitted=mix(transmitted,fishSkin.rgb*vec3(.80,.86,.84)*(.26+.62*daylight)*(1.0-.84*skyNight),fishSkin.a*.94);
  }
  float gloss=pow(max(0.0,dot(reflection,skySun)),mix(230.0,76.0,waterRain));
  float foam=waterKind>.5?0.0:
    (1.0-smoothstep(.02,.14,abs(r-2.31)))*smoothstep(.69,.92,caustic(refracted*13.0))*.35;
  if(splash<1.2){
    // Bọt sủi dưới chân thác: đốm tròn to nhỏ, thưa dần ra ngoài
    vec2 f1=p*30.0+vec2(sin(p.y*23.0+waterTime*3.1),sin(p.x*27.0-waterTime*2.7))*.9,f2=p*57.0+vec2(sin(p.y*41.0-waterTime*4.3),cos(p.x*39.0+waterTime*3.9));
    float bubble=.5+.30*sin(f1.x)*sin(f1.y)+.26*sin(f2.x+1.7)*sin(f2.y);
    float wall=smoothstep(.02,.46,splash);
    foam=max(foam,smoothstep(wall-.10,wall+.16,bubble+.12)*(1.0-smoothstep(.26,.50,splash))*.86);
  }
  vec3 color=mix(transmitted,reflected,fresnel)+skySunTint*gloss*daylight*2.3;
  color=mix(color,vec3(.68,.76,.74)*(.25+.75*daylight),foam);
  float haze=1.0-exp(-waterFogDensity*waterFogDensity*vWaterDepth*vWaterDepth);
  gl_FragColor=vec4(mix(color,waterFogColor,haze),1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createRealWater(T,renderer,scene,sky){
  const surfaces=[],mirrors=new Map();
  const mirrorCamera={ortho:new T.OrthographicCamera(),perspective:new T.PerspectiveCamera()};
  const frustum=new T.Frustum(), worldProjection=new T.Matrix4(), plane=new T.Plane();
  const up=new T.Vector3(), look=new T.Vector3(), point=new T.Vector3(), eyeDir=new T.Vector3();
  const clip=new T.Vector4(), corner=new T.Vector4();
  const viewport=new T.Vector2();
  const canUseHDR=renderer.extensions.has('EXT_color_buffer_float');
  let mode='', weather='', rain=0;

  // Shared planar rain puddle reflection state (y = 0.03)
  let puddleTarget=null, puddleLast=-Infinity, puddleTier='', puddleExclude=null;
  const puddleVP=new T.Matrix4();
  const puddleResult={map:null, viewProjection:puddleVP, active:false};

  // kind: loại nước trong shader; half: nửa kích thước mặt nước; reach: xa hơn thì chỉ phản chiếu trời;
  // plane: các mặt nước cùng độ cao đặt chung tên để dùng chung một ảnh gương
  // koi: số cá chép bơi vòng trong ao (tối đa 8); fall: [x, z] chân thác so với tâm
  function add(mesh,kind=0,{half=[17,14],reach=Infinity,plane=mesh,koi=0,fall=null}={}){
    if(!mirrors.has(plane))mirrors.set(plane,{target:null,last:-Infinity,seen:false,height:0,
      uniforms:{mirrorViewProjection:{value:new T.Matrix4()},mirrorMap:{value:null},hasMirror:{value:0}}});
    const mirror=mirrors.get(plane);
    const uniforms={...sky,...mirror.uniforms,
      waterCenter:{value:new T.Vector3()},waterHalf:{value:new T.Vector2(...half)},waterTime:{value:0},waterRain:{value:0},waterKind:{value:kind},
      viewToEye:{value:eyeDir},orthoWater:{value:false},waterFogColor:{value:scene.fog.color},waterFogDensity:{value:0},
      koi:{value:Array.from({length:8},()=>new T.Vector4())},koiCount:{value:koi},fallAt:{value:new T.Vector3(...(fall||[0,0]),fall?1:0)}};
    const material=new T.ShaderMaterial({vertexShader:waterVertex,fragmentShader:waterFragment,uniforms});
    surfaces.push({mesh,original:mesh.material,material,uniforms,reach,mirror});
  }

  // Cá bơi vòng quanh ao, lúc ra gần bờ lúc vào giữa, con nhanh con chậm
  const swim=(i,t,half,out)=>{
    const dir=i%3===1?-1:1,a=i*2.399+dir*(t*(.052+.017*(i%4))+.55*Math.sin(t*.13+i*1.9)),k=.66+.17*Math.sin(t*.21+i*2.7)+.05*Math.sin(t*.53+i);
    const c=Math.cos(a),s=Math.sin(a),q=(Math.abs(c)**2.6+Math.abs(s)**2.6)**(-1/2.6)*k;
    return out.set(half.x*c*q,half.y*s*q);
  };
  const fishAt=new T.Vector2(),fishTo=new T.Vector2();
  function moveKoi(u,t){
    for(let i=0;i<u.koiCount.value;i++){
      swim(i,t,u.waterHalf.value,fishAt);swim(i,t+.12,u.waterHalf.value,fishTo);
      const pace=fishTo.distanceTo(fishAt)/.12;
      u.koi.value[i].set(fishAt.x,fishAt.y,Math.atan2(fishTo.y-fishAt.y,fishTo.x-fishAt.x),t*(3.4+(i%3)*.5)+pace*2+i*2);
    }
  }

  function renderPlanarMirror(camera,height,limit,targetHolder,vpOut,excludeFn){
    const mirror=mirrorCamera[camera.isOrthographicCamera?'ortho':'perspective'];
    mirror.copy(camera,false);
    mirror.name='CampusReflectionCamera';
    camera.getWorldDirection(look);
    up.setFromMatrixColumn(camera.matrixWorld,1).normalize();
    mirror.position.copy(camera.position);
    mirror.position.y=2*height-mirror.position.y;
    look.y=-look.y;up.y=-up.y;
    mirror.up.copy(up);
    mirror.lookAt(point.copy(mirror.position).add(look));
    mirror.updateMatrixWorld(true);
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    plane.setFromNormalAndCoplanarPoint(point.set(0,1,0),look.set(0,height-.015,0));
    plane.applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    corner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(mirror.projectionMatrixInverse);
    const denominator=clip.dot(corner);
    if(denominator<.001)return false;
    clip.multiplyScalar(2/denominator);
    const projection=mirror.projectionMatrix.elements;
    projection[2]=clip.x-projection[3];
    projection[6]=clip.y-projection[7];
    projection[10]=clip.z-projection[11];
    projection[14]=clip.w-projection[15];
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    renderer.getDrawingBufferSize(viewport);
    const scale=Math.min(limit/Math.max(viewport.x,viewport.y),1);
    const width=Math.max(64,Math.round(viewport.x*scale)),heightPx=Math.max(64,Math.round(viewport.y*scale));
    if(!targetHolder.target)targetHolder.target=new T.WebGLRenderTarget(width,heightPx,{
      type:canUseHDR?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:!!targetHolder.mips,depthBuffer:true,
      minFilter:targetHolder.mips?T.LinearMipmapLinearFilter:T.LinearFilter,magFilter:T.LinearFilter
    });
    else targetHolder.target.setSize(width,heightPx);

    const previous=renderer.getRenderTarget();
    const shadows=renderer.shadowMap.autoUpdate;
    const visibility=surfaces.map(w=>w.mesh.visible);
    const activeExclude=typeof excludeFn==='function'?excludeFn:puddleExclude;
    let restoreExclude=null;
    try{
      for(const w of surfaces)w.mesh.visible=false;
      if(activeExclude) restoreExclude=activeExclude(true);
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(targetHolder.target);
      renderer.render(scene,mirror);
    }finally{
      if(typeof restoreExclude==='function') restoreExclude();
      else if(activeExclude) activeExclude(false);
      renderer.setRenderTarget(previous);
      renderer.shadowMap.autoUpdate=shadows;
      surfaces.forEach((w,i)=>{w.mesh.visible=visibility[i];});
    }
    vpOut.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    return true;
  }

  // Tính cả theo số khung: máy chậm mà cứ theo đồng hồ thì khung nào cũng phải vẽ lại cả sân cho mặt nước
  let frameNo=0;
  function reflect(mirror,camera,t,tier){
    const {uniforms}=mirror;
    const limit=tier==='ultra'?896:tier==='high'?640:360;
    if(!renderPlanarMirror(camera,mirror.height,limit,mirror,uniforms.mirrorViewProjection.value,null))return;
    uniforms.mirrorMap.value=mirror.target.texture;
    uniforms.hasMirror.value=1;
    mirror.last=t;mirror.frame=frameNo;
  }

  // Màng nước trên gạch nhám phản chiếu nhoè, nên ảnh gương cần chuỗi mip
  const puddleTargetHolder={
    mips:true,
    get target(){return puddleTarget;},
    set target(v){puddleTarget=v;}
  };

  let puddleFrame=-9;
  function updatePuddleMirror(enabled,tier,rainAmt,camera,t,excludeFn=null){
    if(!enabled || rainAmt<=.05 || tier==='low' || !camera || camera.position.y<=.05){
      if((!enabled || tier==='low' || rainAmt<=.02) && puddleTarget){
        puddleTarget.dispose();
        puddleTarget=null;
        puddleLast=-Infinity;
      }
      puddleResult.map=null;
      puddleResult.viewProjection=puddleVP;
      puddleResult.active=false;
      return puddleResult;
    }

    const limit=tier==='ultra'?768:tier==='high'?512:256;
    const needRefresh=!puddleTarget || puddleTier!==tier || ((t-puddleLast)>=.066 && frameNo-puddleFrame>=4);
    if(needRefresh){
      const ok=renderPlanarMirror(camera,0.03,limit,puddleTargetHolder,puddleVP,excludeFn);
      if(ok){
        puddleLast=t;puddleFrame=frameNo;
        puddleTier=tier;
      }else if(!puddleTarget){
        puddleResult.map=null;
        puddleResult.viewProjection=puddleVP;
        puddleResult.active=false;
        return puddleResult;
      }
    }
    puddleResult.map=puddleTarget?puddleTarget.texture:null;
    puddleResult.viewProjection=puddleVP;
    puddleResult.active=Boolean(puddleTarget);
    return puddleResult;
  }

  function setPuddleExclude(fn){
    puddleExclude=typeof fn==='function'?fn:null;
  }

  function dispose(){
    for(const w of surfaces)w.material?.dispose();
    for(const m of mirrors.values()){m.target?.dispose();m.target=null;}
    puddleTarget?.dispose();
    puddleTarget=null;
  }

  return {
    add,
    setPuddleExclude,
    updatePuddleMirror,
    dispose,
    // drawing=false: chỉ thay vật liệu (khung dịch shader), không vẽ ảnh phản chiếu
    update(enabled,tier,weatherMode,camera,t,dt,lite=false,drawing=true){
      const next=enabled?(lite?'lite':tier):'off';
      const changed=next!==mode || weatherMode!==weather;
      if(next!==mode){
        mode=next;
        for(const w of surfaces)w.mesh.material=enabled?w.material:w.original;
        for(const m of mirrors.values()){
          m.uniforms.hasMirror.value=0;
          if((!enabled || lite) && m.target){m.target.dispose();m.target=null;m.uniforms.mirrorMap.value=null;}
        }
      }
      weather=weatherMode;
      frameNo++;
      if(!enabled)return;
      rain+=((weather==='rain'?1:0)-rain)*Math.min(1,dt*.95);
      worldProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(worldProjection);
      camera.getWorldDirection(eyeDir).negate();
      const interval=tier==='ultra'?.055:tier==='high'?.085:.19;
      for(const m of mirrors.values()){m.seen=false;if(changed)m.last=-Infinity;}
      for(const w of surfaces){
        const {mesh,uniforms,mirror}=w,at=uniforms.waterCenter.value,half=uniforms.waterHalf.value;
        mesh.getWorldPosition(at);mirror.height=at.y;
        uniforms.orthoWater.value=camera.isOrthographicCamera;
        uniforms.waterTime.value=t;
        uniforms.waterRain.value=rain;
        if(uniforms.koiCount.value)moveKoi(uniforms,t);
        uniforms.waterFogDensity.value=scene.fog.density;
        if(lite || mirror.seen || camera.position.y<=at.y || !frustum.intersectsObject(mesh))continue;
        const gapX=Math.max(0,Math.abs(camera.position.x-at.x)-half.x),gapZ=Math.max(0,Math.abs(camera.position.z-at.z)-half.y);
        mirror.seen=camera.isOrthographicCamera || Math.hypot(gapX,gapZ)<w.reach;
      }
      // Mỗi khung vẽ nhiều nhất một ảnh gương; mặt nước vừa khuất thì bỏ ảnh cũ để lúc quay lại không lệch
      let selected=null;
      for(const m of mirrors.values()){
        if(!m.seen){m.uniforms.hasMirror.value=0;m.last=-Infinity;}
        else if((t-m.last)>interval && (m.last===-Infinity || frameNo-m.frame>=(tier==='ultra'?3:5)) && (!selected || m.last<selected.last))selected=m;
      }
      if(selected && drawing)reflect(selected,camera,t,tier);
    }
  };
}

// Tia nước chạy hoàn toàn trên GPU: dải nước liền cho từng vòi + hạt văng kéo dài theo vận tốc.
export function createFountainSpray(T,parent,{jets=14,night={value:0}}={}){
  const uniforms={uSprayT:{value:0},uSprayNight:night};
  const flight=`
uniform float uSprayT;
// kind 0: tia vòng ra ngoài, 1: cột giữa, 2: nước bắn lên khi tia chạm mặt bể
vec3 sprayAt(float angle,float kind,float seed,float t,out vec3 vel){
  vec2 d=vec2(cos(angle),sin(angle));
  if(kind<.5){ vel=vec3(d.x*2.06,4.18-9.8*t,d.y*2.06); return vec3(d.x*(.16+2.06*t),1.17+4.18*t-4.9*t*t,d.y*(.16+2.06*t)); }
  if(kind<1.5){ float s=.10+.34*seed,v0=5.5+.5*seed; vel=vec3(d.x*s,v0-9.8*t,d.y*s); return vec3(d.x*s*t,1.17+v0*t-4.9*t*t,d.y*s*t); }
  float s=.35+.75*seed,v0=1.35+1.1*fract(seed*7.3); vec2 e=vec2(cos(angle*7.0+seed*40.0),sin(angle*7.0+seed*40.0));
  vel=vec3(e.x*s,v0-9.8*t,e.y*s); return vec3(d.x*2.24+e.x*s*t,.53+v0*t-4.9*t*t,d.y*2.24+e.y*s*t);
}`;
  const shade=`
uniform float uSprayNight;
vec3 sprayColor(float k){ return mix(vec3(.93,.98,1.0)*1.25,vec3(.34,.86,.92)*1.5,uSprayNight)*k; }`;
  const make=(geometry,vertexShader,fragmentShader)=>{
    const m=new T.Mesh(geometry,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,side:T.DoubleSide}));
    m.frustumCulled=false;m.userData.noRaycast=true;m.renderOrder=3;parent.add(m);return m;
  };
  // Hạt nước
  const list=[];
  for(let j=0;j<jets;j++)for(let i=0;i<34;i++)list.push([j*2*Math.PI/jets,0,(i+Math.random()*.6)/34,Math.random()]);
  for(let i=0;i<110;i++)list.push([Math.random()*6.283,1,Math.random(),Math.random()]);
  for(let j=0;j<jets;j++)for(let i=0;i<11;i++)list.push([j*2*Math.PI/jets,2,Math.random(),Math.random()]);
  const quad=new T.InstancedBufferGeometry();
  quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));quad.setIndex([0,1,2,0,2,3]);
  quad.setAttribute('aDrop',new T.InstancedBufferAttribute(new Float32Array(list.flat()),4));quad.instanceCount=list.length;
  make(quad,`${flight}
attribute vec4 aDrop; varying vec2 vQ; varying float vA;
void main(){
  float life=aDrop.y<.5?.96:aDrop.y<1.5?1.18:.42;
  float q=fract(uSprayT/life+aDrop.z),t=q*life; vec3 vel;
  vec3 p=sprayAt(aDrop.x+(aDrop.w-.5)*.055*(aDrop.y<.5?1.0:0.0),aDrop.y,aDrop.w,t,vel);
  p.xz+=(vec2(fract(aDrop.w*17.0),fract(aDrop.w*31.0))-.5)*.10*q;
  vec4 c=modelViewMatrix*vec4(p,1.0); vec3 v=mat3(modelViewMatrix)*vel;
  vec2 dir=normalize(v.xy+vec2(1e-4,0.0)); float len=length(v.xy);
  float r=(aDrop.y>1.5?.009:.012)*(.6+.9*fract(aDrop.w*5.0)),l=r+len*.0125;
  c.xy+=dir*position.y*l+vec2(-dir.y,dir.x)*position.x*r;
  vQ=position.xy; vA=smoothstep(0.0,.06,q)*(1.0-smoothstep(.86,1.0,q))*(.55+.45*fract(aDrop.w*3.0));
  gl_Position=projectionMatrix*c;
}`,`${shade}
varying vec2 vQ; varying float vA;
void main(){
  float a=(1.0-smoothstep(.25,1.0,abs(vQ.x)))*(1.0-smoothstep(.45,1.0,abs(vQ.y)))*vA;
  if(a<.01)discard;
  gl_FragColor=vec4(sprayColor(.80+.55*(1.0-abs(vQ.x))),a*.62);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`);
  // Dải nước liền từ vòi
  const pos=[],uv=[],idx=[],N=22;
  for(let j=0;j<jets+1;j++){
    const first=pos.length/3,centre=j===jets;
    for(let i=0;i<=N;i++)for(const s of [-1,1]){pos.push(centre?0:j*2*Math.PI/jets,centre?1:0,0);uv.push(s,i/N);}
    for(let i=0;i<N;i++){const a=first+i*2;idx.push(a,a+1,a+2,a+2,a+1,a+3);}
  }
  const ribbon=new T.BufferGeometry();
  ribbon.setAttribute('position',new T.Float32BufferAttribute(pos,3));ribbon.setAttribute('uv',new T.Float32BufferAttribute(uv,2));ribbon.setIndex(idx);
  make(ribbon,`${flight}
varying vec2 vR; varying float vJ;
void main(){
  float centre=position.y,t=uv.y*(centre>.5?.62:.93); vec3 vel;
  vec3 p=sprayAt(position.x,centre,.35,t,vel); if(centre>.5)p.xz=vec2(0.0);
  vec4 c=modelViewMatrix*vec4(p,1.0); vec2 d=normalize((mat3(modelViewMatrix)*vel).xy+vec2(1e-4,0.0));
  c.xy+=vec2(-d.y,d.x)*uv.x*(centre>.5?.020+.050*uv.y:.012+.034*uv.y);
  vR=uv; vJ=position.x*3.7+centre*9.0; gl_Position=projectionMatrix*c;
}`,`${shade}
uniform float uSprayT; varying vec2 vR; varying float vJ;
float h(float x){return fract(sin(x*127.1)*43758.5453);}
float n(float x){float i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(h(i),h(i+1.0),f);}
void main(){
  float flow=n(vR.y*26.0-uSprayT*24.0+vJ*11.0)*.6+n(vR.y*61.0-uSprayT*49.0+vJ*5.0+vR.x*3.0)*.4;
  float a=(1.0-smoothstep(.30,1.0,abs(vR.x)))*mix(.78,.10,smoothstep(.15,1.0,vR.y))*(.45+.85*flow)*(1.0-smoothstep(.93,1.0,vR.y));
  gl_FragColor=vec4(sprayColor(.72+.5*flow),clamp(a,0.0,.85));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`);
  return t=>{uniforms.uSprayT.value=t;};
}
