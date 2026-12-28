import {CLOUD_SIZE,cloudBytes} from '/cloud-noise.js';

// Shared lighting model for the sky dome and water without a planar reflection.
export const skyLightGLSL = `
uniform vec3 skySun,skySunTint;
uniform float skyNight,skyWeather,skyTwilight;
vec3 hazeSky(vec3 ray){
  float depth=exp(-max(ray.y,0.0)*5.3);
  float alignment=max(0.0,dot(ray,skySun));
  vec3 horizon=mix(vec3(.65,.80,.92),vec3(.90,.49,.24),skyTwilight*.78);
  vec3 zenith=mix(vec3(.075,.30,.69),vec3(.085,.14,.34),skyTwilight*.85);
  vec3 air=mix(zenith,horizon,depth);
  air=mix(air,mix(vec3(.30,.37,.44),vec3(.335,.368,.400),skyWeather*skyWeather)*(.82+.18*depth),skyWeather*(.656+.324*skyWeather));
  air+=skySunTint*(pow(alignment,12.0)*.11+pow(alignment,75.0)*.42)*(1.0-skyWeather*.84);
  // Chân trời đêm ửng nhẹ ánh đèn thành phố
  vec3 night=mix(vec3(.003,.006,.015),vec3(.029,.037,.055),depth);
  return mix(air,night,skyNight);
}
`;

// Tầng mây là vỏ cầu bao quanh trái đất nên càng gần chân trời mây càng dẹt và mờ dần, không bị kéo thành cột.
const shellGLSL=`
precision highp sampler3D;
uniform sampler3D clouds;
const float EARTH=52000.0, LOW=1350.0, THICK=1250.0, PI2=6.2831853, QUARTER=1.5707963;
const vec3 WIND=vec3(7.0,0.0,-4.0);
float shell(float up,float h){float b=EARTH*up;return sqrt(b*b+2.0*EARTH*h+h*h)-b;}
// Bản đồ nửa vòm trời: ngang = phương vị, dọc = căn bậc hai góc cao (gần chân trời dày điểm ảnh hơn)
vec3 rayOf(vec2 m){float e=m.y*m.y*QUARTER,a=m.x*PI2;return vec3(cos(e)*sin(a),sin(e),cos(e)*cos(a));}
vec2 mapOf(vec3 d){return vec2(atan(d.x,d.z)/PI2,sqrt(asin(clamp(d.y,0.0,1.0))/QUARTER));}
`;

// MÂY NƯỚNG DẦN — mỗi khung chỉ dò tia một mảnh nhỏ của bản đồ nên dùng được bước rất mịn và nhiều nhịp dò nắng.
// Ba bản đồ xoay vòng: hai bản đã xong hoà vào nhau (đẩy theo gió cho khớp giờ hiện tại), bản thứ ba đang nướng.
// Bản mới còn cộng dồn lên bản trước (lệch nửa điểm ảnh, lệch bước dò) nên hạt nhiễu ở mép mây tự tan sau vài lượt.
const bakeGLSL=`
varying vec2 vMap;
uniform float bakeTime,bakeSeed;
uniform int bakeSteps,bakeTaps;
uniform sampler2D prevMap;
uniform vec3 skyMoon;
uniform float prevAge,keep;
uniform vec2 shift;
const float SIGMA=.0135;
float density(vec3 p,float h,int fine){
  vec3 q=p+WIND*bakeTime;
  float region=texture(clouds,vec3(q.x*.0000420+.11,.43,q.z*.0000420+.27)).r;
  float amount=mix(mix(.12,.60,smoothstep(.15,.88,region)),.98,skyWeather);
  float shape=texture(clouds,vec3(q.x*.000290,h*.26+.05,q.z*.000290)).r*.76+texture(clouds,vec3(q.x*.00083+.2,h*.80,q.z*.00083)).r*.24;
  // Đáy phẳng nhưng gợn nhẹ, đỉnh thu dần; vùng nhiều mây thì mây cao hơn
  float hb=h-.10*texture(clouds,vec3(q.x*.00066,.31,q.z*.00066)).g;
  float profile=smoothstep(-.03,.09,hb)*(1.0-smoothstep(.10+.34*amount,.54+.46*amount,h));
  float d=(shape-(1.0-amount*profile))/max(amount,.05);
  // Dò thô: trả luôn giá trị âm để biết "sắp chạm mây"
  if(fine==0)return d;
  if(d<=0.0)return 0.0;
  float e=texture(clouds,vec3(q.x*.00062,h*.78,q.z*.00062)+vec3(.31,.07,.63)).g*.44+texture(clouds,vec3(q.x*.0019,h*2.4,q.z*.0019)).g*.32;
  // Tầng mịn nhất tắt dần theo khoảng cách, trước khi nhỏ hơn một điểm ảnh của bản đồ
  float near=fine>1?1.0-smoothstep(2600.0,8000.0,length(p.xz)):0.0;
  e+=near>0.0?mix(.12,texture(clouds,vec3(q.x*.0049,h*6.1,q.z*.0049)+.37).g*.24,near):.12;
  e=smoothstep(.16,.86,e);
  // Đỉnh mây nổi cụm tròn như bông cải, đáy mây rách thành sợi
  e=mix(1.0-e,e,smoothstep(.02,.22,hb));
  d-=(1.0-e)*(.60-.26*skyWeather*skyWeather)*(1.0-min(1.0,d*.80));
  return clamp(d*4.6,0.0,1.0);
}
void main(){
  vec3 ray=rayOf(vec2(vMap.x+shift.x,clamp(vMap.y+shift.y,0.0,1.0))), acc=vec3(0.0);
  float opacity=0.0, visible=smoothstep(.004,.050,ray.y);
  // Đêm thì trăng rọi thay nắng
  vec3 lamp=skyNight>.5?skyMoon:skySun;
  float mu=dot(ray,lamp), sunDot=max(0.0,mu), far=shell(ray.y,LOW+THICK), t=shell(ray.y,LOW);
  vec3 sunRgb=mix(vec3(2.62,2.52,2.36),skySunTint*2.70,.12+.85*skyTwilight)*(1.0-.80*skyWeather);
  vec3 skyTop=mix(vec3(.66,.82,1.04),vec3(.46,.44,.68),skyTwilight*.85)*(1.0-.46*skyWeather), skyLow=mix(vec3(.44,.51,.61),vec3(.33,.27,.37),skyTwilight*.85)*(1.0-.40*skyWeather);
  // Tán xạ nhiều lần: ba tầng, tầng sau mềm và xuyên sâu hơn tầng trước
  float p0=.52+.40*pow(sunDot,2.5)+.95*pow(sunDot,16.0)+1.5*pow(sunDot,90.0)+.10*pow(max(0.0,-mu),2.0), p1=.36+.16*sunDot, p2=.17;
  float where=0.0, prev=0.0, gap=0.0; vec3 rgb=vec3(0.0); int miss=9;
  // Lệch điểm xuất phát ngẫu nhiên từng điểm ảnh, lượt sau trượt theo tỉ lệ vàng để cộng dồn đều nhau
  vec3 dice=fract(vec3(gl_FragCoord.xyx)*.1031); dice+=dot(dice,dice.yzx+33.33);
  float grain=fract((dice.x+dice.y)*dice.z+bakeSeed);
  t+=grain*clamp(t*.0125,14.0,95.0)*(160.0/float(bakeSteps));
  for(int i=0;i<256;i++){
    if(i>=bakeSteps||opacity>.992||t>far)break;
    vec3 p=ray*t;
    float h=clamp((length(p+vec3(0.0,EARTH,0.0))-EARTH-LOW)/THICK,0.0,1.0);
    float small=clamp(t*.0125,14.0,95.0)*(160.0/float(bakeSteps)), big=small*4.0;
    // Bước dài qua khoảng trống; chạm mây thì lùi lại rồi đi bước ngắn cho mép mây mịn
    if(miss>4){
      if(density(p,h,0)>-.11){t-=(big-small)*step(shell(ray.y,LOW)+big,t);miss=0;}else t+=big;
      prev=gap=0.0;continue;
    }
    float d=density(p,h,t<7000.0?2:1), dt=small*(1.0+1.6*opacity);
    if(d<.004){
      // Ra khỏi mây: tính nốt nửa đoạn vừa đi
      if(prev>0.0){float a=(1.0-opacity)*(1.0-exp(-.5*prev*gap*SIGMA));acc+=rgb*a;where+=t*a;opacity+=a;}
      prev=0.0;gap=dt;miss++;t+=dt;continue;
    }
    miss=0;
    // Đi về phía mặt trời để lấy bóng tự đổ trong khối mây
    float depth=0.0, seg=13.0, l=6.0;
    for(int k=0;k<7;k++){
      if(k>=bakeTaps)break;
      float hs=h+max(.10,lamp.y)*l/THICK;
      if(hs<1.0)depth+=clamp(density(p+lamp*l,hs,k<2?2:(k<4?1:0))*(k<4?1.0:3.6),0.0,1.0)*seg;
      l+=seg*1.30;seg*=1.85;
    }
    float tau=depth*SIGMA, above=clamp(density(p+vec3(0.0,150.0,0.0),h+.12,1),0.0,1.0);
    float powder=mix(1.0-exp(-d*4.5-.30),1.0,.42+.5*sunDot);
    rgb=sunRgb*(exp(-tau)*p0*powder+exp(-tau*.32)*p1+exp(-tau*.085)*p2);
    rgb+=mix(skyLow,skyTop,smoothstep(.0,.75,h))*(.36+.50*h)*mix(1.0,.50,above*(1.0-h));
    if(skyNight>0.0){
      vec3 moonlit=vec3(.022,.031,.053)*(.40+.55*exp(-tau)+.45*exp(-tau*.2));
      moonlit+=vec3(.105,.125,.165)*(exp(-tau*1.3)*(pow(sunDot,7.0)*.30+pow(sunDot,40.0)*1.9)+exp(-tau*.3)*pow(sunDot,18.0)*.35)*smoothstep(.0,.12,skyMoon.y);
      rgb=mix(rgb,moonlit,skyNight);
    }
    // Lấy trung bình hai đầu đoạn: sai số bậc hai nên mép mây không in vân của bước dò
    float a=(1.0-opacity)*(1.0-exp(-.5*(prev+d)*gap*SIGMA));
    acc+=rgb*a; where+=t*a; opacity+=a;
    prev=d; gap=dt; t+=dt;
  }
  vec4 now=vec4(0.0);
  if(opacity>.001){
    // Mây xa chìm dần vào màu không khí ở chân trời
    float air=1.0-exp(-max(0.0,where/opacity-1500.0)*.000105);
    vec3 cloud=mix(acc/opacity,hazeSky(normalize(vec3(ray.x,max(ray.y,.02),ray.z))),air*.90);
    float a=min(1.0,opacity*1.012)*visible;
    now=vec4(cloud*a,a);
  }
  if(keep>0.0){
    vec3 still=rayOf(vMap);
    now=mix(now,textureLod(prevMap,mapOf(normalize(still*shell(still.y,LOW+THICK*.30)+WIND*prevAge)),0.0),keep);
  }
  gl_FragColor=now;
}`;

const TIERS=[
  {w:1280,h:448,tiles:[10,8],steps:88,taps:4},
  {w:1536,h:512,tiles:[12,8],steps:112,taps:5},
  {w:2304,h:768,tiles:[10,8],steps:168,taps:6},
  {w:3072,h:1024,tiles:[12,8],steps:256,taps:7}
];

export function createRealSky(T,scene,{mobile=false}={}){
  const lighting={
    skySun:{value:new T.Vector3(.68,.56,.48).normalize()},skySunTint:{value:new T.Color(0xffecd4)},
    skyMoon:{value:new T.Vector3(.8,.5,-.3).normalize()},skyNight:{value:0},skyWeather:{value:0},skyTwilight:{value:0}
  };
  const uniforms={...lighting,clouds:{value:null},windTime:{value:0},skyTier:{value:0},mapA:{value:null},mapB:{value:null},mapAge:{value:new T.Vector2()},mapMix:{value:1},mapSize:{value:new T.Vector2(1,1)}};
  const material=new T.ShaderMaterial({
    name:'sky_dome',uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`
varying vec3 vSkyRay;
void main(){
  vSkyRay=position;
  vec4 clip=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.0);
  gl_Position=clip.xyww;
}`,
    fragmentShader:`
varying vec3 vSkyRay;
uniform sampler2D mapA,mapB;
uniform vec2 mapAge,mapSize;
uniform vec3 skyMoon;
uniform float windTime,mapMix;
uniform int skyTier;
${skyLightGLSL}
${shellGLSL}
float cirrus(vec3 p){
  vec2 q=vec2(p.x*.8+p.z*.6,p.z*.8-p.x*.6)+vec2(windTime*15.0,0.0);
  float a=texture(clouds,vec3(q.x*.0000090,.71,q.y*.0000260)).r, b=texture(clouds,vec3(q.x*.0000300+.4,.18,q.y*.0000810)).r;
  return smoothstep(.55,1.15,a*.75+b*.45);
}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// Bầu trời đêm: sao theo ô trên khối lập phương (mỗi ô nhiều nhất một ngôi), dải Ngân Hà mờ, trăng gần tròn
vec3 heavens(vec3 ray,float px){
  vec3 a=abs(ray),glow=vec3(0.0); vec2 g; float face;
  if(a.y>=a.x&&a.y>=a.z){g=ray.xz/a.y;face=3.0;}else if(a.x>=a.z){g=ray.yz/a.x;face=ray.x>0.0?17.0:41.0;}else{g=ray.xy/a.z;face=ray.z>0.0?67.0:89.0;}
  float belt=dot(ray,vec3(.46,.42,-.78)), river=exp(-belt*belt*16.0);
  float dust=texture(clouds,ray*.31+.2).r*.65+texture(clouds,ray*.97).g*.35;
  glow+=vec3(.0105,.0115,.0165)*river*smoothstep(.25,.95,dust);
  for(int k=0;k<2;k++){
    float cells=k==0?21.0:58.0;
    vec2 c=g*cells,id=floor(c)+face*97.0+float(k)*311.0,f=fract(c)-.5;
    float h=hash(id); if(h<(k==0?.76:.84-.34*river))continue;
    vec2 o=(vec2(hash(id+7.7),hash(id+3.1))-.5)*.72;
    float m=hash(id+19.0), r=max(px*cells*(k==0?.95:.70),.012), d=length(f-o)/r;
    float bright=(k==0?.25+1.5*m*m*m*m:.10+.34*m*m)*(.80+.20*sin(windTime*(1.5+m*3.0)+h*90.0));
    glow+=mix(vec3(1.0,.82,.62),vec3(.72,.84,1.0),hash(id+5.0))*bright*exp(-d*d);
  }
  glow*=smoothstep(.02,.24,ray.y);
  float near=dot(ray,skyMoon);
  if(near>.9&&skyMoon.y>-.05){
    const float SIZE=.0215;
    vec3 side=normalize(cross(vec3(0.0,1.0,0.0),skyMoon)),top=cross(skyMoon,side);
    vec2 m=vec2(dot(ray,side),dot(ray,top))/SIZE; float r=length(m), up=smoothstep(-.03,.08,skyMoon.y);
    float disc=1.0-smoothstep(1.0-px/SIZE*1.5,1.0+px/SIZE*.5,r);
    vec3 n=vec3(m,sqrt(max(0.0,1.0-r*r)));
    float sea=texture(clouds,vec3(m*.21+vec2(.33,.62),.41)).r*.62+texture(clouds,vec3(m*.66+.1,.77)).g*.26+texture(clouds,vec3(m*1.9,.13)).g*.12;
    float lit=smoothstep(-.10,.55,dot(n,vec3(-.42,.20,.885)));
    vec3 skin=mix(vec3(.62,.64,.70),vec3(1.0,.965,.89),smoothstep(.36,.66,sea))*(.30+.70*lit)*1.9;
    glow=mix(glow,skin,disc*up)+vec3(.42,.50,.66)*(exp(-r*r*.10)*.060+exp(-r*.34)*.075)*up*(1.0-disc*.8);
  }
  return glow;
}
// Lọc bậc ba (4 lần đọc) cho nền mây mịn dù bản đồ thưa hơn màn hình
vec4 smoothMap(sampler2D map,vec2 uv){
  uv=uv*mapSize-.5; vec2 f=fract(uv); uv-=f;
  vec2 f2=f*f,f3=f2*f, w0=(1.0-f)*(1.0-f)*(1.0-f)/6.0, w1=(4.0-6.0*f2+3.0*f3)/6.0, w3=f3/6.0, w2=1.0-w0-w1-w3;
  vec2 g0=w0+w1,g1=w2+w3,a=(uv-.5+w1/g0)/mapSize,b=(uv+1.5+w3/g1)/mapSize;
  a.y=clamp(a.y,.5/mapSize.y,1.0-.5/mapSize.y); b.y=clamp(b.y,.5/mapSize.y,1.0-.5/mapSize.y);
  return (textureLod(map,vec2(a.x,a.y),0.0)*g0.x+textureLod(map,vec2(b.x,a.y),0.0)*g1.x)*g0.y+(textureLod(map,vec2(a.x,b.y),0.0)*g0.x+textureLod(map,vec2(b.x,b.y),0.0)*g1.x)*g1.y;
}
void main(){
  vec3 ray=normalize(vSkyRay);
  vec3 color=hazeSky(ray);
  float px=length(fwidth(ray))*.62;
  float sunDot=max(0.0,dot(ray,skySun));
  float disc=smoothstep(.999970,.999986,sunDot)*smoothstep(-.04,.025,skySun.y);
  color+=skySunTint*disc*6.0*(1.0-skyNight)*(1.0-skyWeather*.88);
  if(skyNight>.3&&ray.y>0.0)color+=heavens(ray,px)*smoothstep(.35,.95,skyNight);
  if(ray.y>.004){
    if(skyTier>0){
      float high=cirrus(ray*shell(ray.y,7600.0))*(1.0-skyWeather)*smoothstep(.03,.30,ray.y);
      color=mix(color,mix(mix(vec3(.90,.95,1.0),skySunTint*1.05,skyTwilight*.7)+skySunTint*pow(sunDot,10.0)*.22,vec3(.020,.028,.045),skyNight),high*.38);
    }
    // Đẩy bản đồ theo gió tới đúng giờ hiện tại rồi hoà hai bản
    vec3 at=ray*shell(ray.y,LOW+THICK*.30);
    vec4 cloud=mix(smoothMap(mapA,mapOf(normalize(at+WIND*mapAge.x))),smoothMap(mapB,mapOf(normalize(at+WIND*mapAge.y))),mapMix);
    color=color*(1.0-cloud.a)+cloud.rgb;
  }
  // Nửa dưới là sân gạch, tường, đường hắt nắng lên: màu ấm này đi vào ánh sáng môi trường, làm bóng râm đỡ xanh
  vec3 bounce=mix(vec3(.50,.43,.34),vec3(.40,.27,.19),skyTwilight*.8)*(1.0-.58*skyWeather);
  color=mix(color,mix(bounce,vec3(.013,.016,.020),skyNight),smoothstep(.02,.24,-ray.y));
  gl_FragColor=vec4(color,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
  });
  const domeGeo=new T.SphereGeometry(170,36,24);
  const dome=new T.Mesh(domeGeo,material);
  // Vẽ sau mọi vật đục, ở đúng mặt phẳng xa: chỗ nào nhà/cây đã che thì GPU bỏ qua
  dome.frustumCulled=false;dome.renderOrder=1000;
  scene.add(dome);

  // ---------------------------------------------------------------------------
  // Xưởng nướng mây
  // ---------------------------------------------------------------------------
  const bakeUniforms={...lighting,clouds:uniforms.clouds,bakeTime:{value:0},bakeSeed:{value:0},bakeSteps:{value:80},bakeTaps:{value:4},prevMap:{value:null},prevAge:{value:0},keep:{value:0},shift:{value:new T.Vector2()},tile:{value:new T.Vector4(0,0,1,1)}};
  const bakeMat=new T.ShaderMaterial({
    name:'sky_bake',uniforms:bakeUniforms,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`uniform vec4 tile; varying vec2 vMap; void main(){vMap=tile.xy+uv*tile.zw;gl_Position=vec4(vMap*2.0-1.0,0.0,1.0);}`,
    fragmentShader:`${skyLightGLSL}${shellGLSL}${bakeGLSL}`
  });
  const bakeScene=new T.Scene(), bakeCam=new T.Camera(), bakeQuad=new T.Mesh(new T.PlaneGeometry(1,1),bakeMat);
  bakeQuad.frustumCulled=false; bakeScene.add(bakeQuad);
  let maps=null, tier=-1, cycle=0, cursor=0, busy=false, span=1, spent=0, rush=0, keep=0, layers=0, envDue=false;
  const seen={sun:new T.Vector3(),moon:new T.Vector3(),night:0,twilight:0,weather:0};

  function setTier(n){
    if(n===tier&&maps)return;
    maps?.forEach(m=>m.target.dispose());
    tier=n;
    const {w,h}=TIERS[n];
    maps=[0,1,2].map(()=>{
      const target=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,generateMipmaps:false});
      target.texture.wrapS=T.RepeatWrapping;target.texture.name='sky_map';
      return {target,time:0};
    });
    uniforms.mapSize.value.set(w,h);
    busy=false;rush=2;
  }
  function drawTiles(renderer,count){
    const {tiles:[nx,ny],steps,taps}=TIERS[tier], total=nx*ny, into=maps[2];
    const kept={target:renderer.getRenderTarget(),clear:renderer.autoClear,tone:renderer.toneMapping};
    renderer.autoClear=false;renderer.toneMapping=T.NoToneMapping;
    bakeUniforms.bakeSteps.value=steps;bakeUniforms.bakeTaps.value=taps;bakeUniforms.bakeTime.value=into.time;bakeUniforms.bakeSeed.value=(cycle*.61803399)%1;
    bakeUniforms.prevMap.value=maps[1].target.texture;bakeUniforms.prevAge.value=into.time-maps[1].time;bakeUniforms.keep.value=keep;
    bakeUniforms.shift.value.set((cycle*.7548777)%1-.5,(cycle*.5698403)%1-.5).divide(uniforms.mapSize.value);
    renderer.setRenderTarget(into.target);
    for(let k=0;k<count&&cursor<total;k++,cursor++){bakeUniforms.tile.value.set(cursor%nx/nx,Math.floor(cursor/nx)/ny,1/nx,1/ny);renderer.render(bakeScene,bakeCam);}
    renderer.setRenderTarget(kept.target);renderer.autoClear=kept.clear;renderer.toneMapping=kept.tone;
    return cursor>=total;
  }
  function publish(){
    maps=[maps[1],maps[2],maps[0]];
    uniforms.mapA.value=maps[0].target.texture;uniforms.mapB.value=maps[1].target.texture;
    busy=false;cycle++;
  }
  function begin(){busy=true;cursor=0;maps[2].time=uniforms.windTime.value;}
  // Gọi mỗi khung trước khi vẽ cảnh. Trời đổi đột ngột (đổi giờ, đổi thời tiết) thì nướng gấp trong vài khung.
  function bake(renderer,dt=1/60){
    if(!uniforms.clouds.value||disposed||tier<0)return;
    const total=TIERS[tier].tiles[0]*TIERS[tier].tiles[1], L=lighting;
    if(rush===2){
      // Bản đầu tiên: nướng trọn mấy lượt liền rồi mới trình diễn
      for(let k=0;k<3;k++){begin();maps[2].time=uniforms.windTime.value;keep=k/(k+1);drawTiles(renderer,total);publish();}
      uniforms.mapMix.value=1;rush=0;spent=0;layers=3;envDue=true;
      seen.sun.copy(L.skySun.value);seen.moon.copy(L.skyMoon.value);seen.night=L.skyNight.value;seen.twilight=L.skyTwilight.value;seen.weather=L.skyWeather.value;
    }
    const jump=seen.sun.dot(L.skySun.value)<.9994||Math.abs(seen.night-L.skyNight.value)>.03||Math.abs(seen.twilight-L.skyTwilight.value)>.04||Math.abs(seen.weather-L.skyWeather.value)>.03||(L.skyNight.value>.5&&seen.moon.dot(L.skyMoon.value)<.9994);
    if(jump&&!rush){rush=1;busy=false;}
    spent+=dt;
    uniforms.mapMix.value=Math.min(1,spent/span);
    if(!busy&&(rush||spent>=span)){
      begin();layers=rush?1:layers+1;keep=Math.min(.78,1-1/layers);
      seen.sun.copy(L.skySun.value);seen.moon.copy(L.skyMoon.value);seen.night=L.skyNight.value;seen.twilight=L.skyTwilight.value;seen.weather=L.skyWeather.value;
    }
    // Vài lượt ngay sau khi trời đổi cũng nướng nhanh cho mép mây mịn lại liền
    const quick=layers<5;
    if(busy&&drawTiles(renderer,rush?Math.ceil(total/10):quick?Math.ceil(total/24):1)){
      publish();
      if(rush)envDue=true;
      span=rush||quick?.25:total/60;spent=0;rush=0;uniforms.mapMix.value=0;
    }
    uniforms.mapAge.value.set(uniforms.windTime.value-maps[0].time,uniforms.windTime.value-maps[1].time);
  }

  // Lazy HDR IBL cubemap + PMREM state
  let envScene=null, envDome=null, cubeRT=null, cubeCamera=null, pmrem=null, envRT=null;
  let cachedNight=-1, cachedTwilight=-1, cachedWeather=-1;
  const cachedSun=new T.Vector3(0,0,0);
  let disposed=false;

  // Luồng phụ tính khối nhiễu trong lúc luồng chính dựng trường
  let noiseJob=null, noiseWorker=null, noiseBytes=null;
  try{
    noiseWorker=new Worker('/cloud-noise.js',{type:'module'});
    noiseWorker.onmessage=e=>{noiseBytes=e.data;noiseWorker=null;};
    noiseWorker.onerror=()=>{noiseWorker=null;};
  }catch{noiseWorker=null;}
  function cloudTexture(bytes){
    const texture=new T.Data3DTexture(bytes,CLOUD_SIZE,CLOUD_SIZE,CLOUD_SIZE);
    texture.format=T.RGFormat;
    texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping;
    texture.magFilter=texture.minFilter=T.LinearFilter;
    texture.unpackAlignment=1;texture.needsUpdate=true;
    return texture;
  }
  // Trả true khi khối nhiễu đã xong; until = hạn chót của khung hình này
  function prepareClouds(until=Infinity){
    if(uniforms.clouds.value||disposed)return true;
    if(noiseBytes){uniforms.clouds.value=cloudTexture(noiseBytes);noiseBytes=null;return true;}
    if(noiseWorker&&until!==Infinity)return false;
    noiseJob??=cloudBytes();
    for(;;){
      const step=noiseJob.next();
      if(step.done){uniforms.clouds.value=cloudTexture(step.value);noiseJob=null;return true;}
      if(performance.now()>until)return false;
    }
  }
  function prepareEnv(renderer){
    if(!envScene){
      const isWebGL2=!!renderer.capabilities?.isWebGL2;
      const hasHalfFloat=isWebGL2 && (
        renderer.extensions?.has?.('EXT_color_buffer_float') ||
        renderer.extensions?.has?.('EXT_color_buffer_half_float')
      );
      envScene=new T.Scene();
      envDome=new T.Mesh(domeGeo,material);
      envDome.frustumCulled=false;
      envScene.add(envDome);
      cubeRT=new T.WebGLCubeRenderTarget(128,{
        type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType,
        generateMipmaps:true,
        minFilter:T.LinearMipmapLinearFilter
      });
      cubeCamera=new T.CubeCamera(0.5,500,cubeRT);
      cubeCamera.position.set(0,0,0);
      envScene.add(cubeCamera);
      pmrem=new T.PMREMGenerator(renderer);
    }
  }
  // Ảnh môi trường rỗng cùng khổ với ảnh thật (PMREM của khối 128) để dịch shader trước khi có ảnh thật
  let stub=null;
  function getEnvStub(){
    if(!stub){
      stub=new T.WebGLRenderTarget(384,512,{type:T.HalfFloatType,format:T.RGBAFormat,colorSpace:T.LinearSRGBColorSpace,depthBuffer:false,generateMipmaps:false});
      stub.texture.mapping=T.CubeUVReflectionMapping;
    }
    return stub.texture;
  }
  function compileEnv(renderer){
    prepareEnv(renderer);
    const prev=renderer.getRenderTarget();
    renderer.setRenderTarget(cubeRT,0);
    renderer.compile(envScene,cubeCamera);
    // Hai lượt lọc ảnh môi trường: phải đặt hàng với đúng loại khung đích (không phải màn hình) thì lúc vẽ mới dùng lại được
    pmrem._setSize(128);
    const flat=pmrem._allocateTargets();
    renderer.setRenderTarget(flat);
    pmrem.compileCubemapShader();
    pmrem._compileMaterial(pmrem._blurMaterial);
    renderer.setRenderTarget(prev);
    flat.dispose();
  }

  function getEnvTexture(renderer){
    if(disposed || !renderer) return envRT?.texture ?? null;
    const gl=renderer.getContext?.();
    if(gl && gl.isContextLost?.()) return envRT?.texture ?? null;

    const dirty=!envRT
      || (envDue && uniforms.mapMix.value>=1)
      || Math.abs(lighting.skyNight.value-cachedNight)>.025
      || Math.abs(lighting.skyTwilight.value-cachedTwilight)>.025
      || Math.abs(lighting.skyWeather.value-cachedWeather)>.04
      || cachedSun.dot(lighting.skySun.value)<.996;

    if(!dirty) return envRT.texture;

    prepareClouds();
    prepareEnv(renderer);

    const prevTarget=renderer.getRenderTarget();
    const prevToneMapping=renderer.toneMapping;
    const prevShadowAuto=renderer.shadowMap.autoUpdate;
    const prevShadowEnabled=renderer.shadowMap.enabled;
    const prevAutoClear=renderer.autoClear;
    const prevSkyTier=uniforms.skyTier.value;
    try{
      uniforms.skyTier.value=Math.max(1,prevSkyTier);
      renderer.toneMapping=T.NoToneMapping;
      renderer.shadowMap.autoUpdate=false;
      renderer.shadowMap.enabled=false;
      renderer.autoClear=true;
      cubeCamera.update(renderer,envScene);
      const nextRT=pmrem.fromCubemap(cubeRT.texture);
      if(envRT) envRT.dispose();
      envRT=nextRT;
      cachedNight=lighting.skyNight.value;
      cachedTwilight=lighting.skyTwilight.value;
      cachedWeather=lighting.skyWeather.value;
      cachedSun.copy(lighting.skySun.value);
      if(uniforms.mapMix.value>=1)envDue=false;
    }finally{
      uniforms.skyTier.value=prevSkyTier;
      renderer.toneMapping=prevToneMapping;
      renderer.shadowMap.autoUpdate=prevShadowAuto;
      renderer.shadowMap.enabled=prevShadowEnabled;
      renderer.autoClear=prevAutoClear;
      renderer.setRenderTarget(prevTarget);
    }
    return envRT?.texture ?? null;
  }

  function dispose(){
    if(disposed) return;
    disposed=true;
    noiseWorker?.terminate();
    envRT?.dispose(); envRT=null;
    stub?.dispose(); stub=null;
    cubeRT?.dispose(); cubeRT=null;
    pmrem?.dispose(); pmrem=null;
    uniforms.clouds.value?.dispose?.();
    uniforms.clouds.value=null;
    domeGeo.dispose();
    material.dispose();
    maps?.forEach(m=>m.target.dispose());bakeMat.dispose();bakeQuad.geometry.dispose();
  }

  return {
    lighting,
    // drawing=false: khung dịch shader, chưa cần khối nhiễu mây
    update(enabled,quality,frame,t,lite=false,drawing=true){
      dome.visible=enabled;
      if(!enabled)return;
      if(drawing)prepareClouds();
      uniforms.skyTier.value=lite?(mobile?0:1):quality==='ultra'?3:quality==='high'?2:1;
      setTier(uniforms.skyTier.value);
      // Vào game đúng lúc sau cổng có tháp mây lớn, và ban đêm trăng nằm ở khoảng trời trống
      uniforms.windTime.value=t+1060;
      lighting.skySun.value.copy(frame.sunDirection);
      lighting.skySunTint.value.copy(frame.sunColor);
      if(frame.moonDirection)lighting.skyMoon.value.copy(frame.moonDirection);
      lighting.skyWeather.value=frame.cloudiness;
      lighting.skyTwilight.value=frame.twilight;
      lighting.skyNight.value=frame.night;
    },
    getEnvTexture,
    getEnvStub,
    prepareClouds,
    compileEnv,
    bake,
    // Card đồ hoạ vừa khởi động lại: nội dung bản đồ mây và ảnh môi trường đã mất
    reset(){if(maps){busy=false;rush=2;}envRT?.dispose();envRT=null;},
    // Đặt hàng shader nướng mây cùng lúc với các shader khác
    compileBake(renderer){setTier(Math.max(0,tier));const prev=renderer.getRenderTarget();renderer.setRenderTarget(maps[0].target);renderer.compile(bakeScene,bakeCam);renderer.setRenderTarget(prev);},
    dispose
  };
}
