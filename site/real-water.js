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
uniform float hasMirror,waterTime,waterRain,isPond;
uniform vec3 waterCenter,viewToEye,waterFogColor;
uniform float waterFogDensity;
uniform bool orthoWater;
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
void main(){
  vec2 p=vWaterPosition.xz-waterCenter.xz;
  float r=max(length(p),.002);
  float shoreline=isPond>.5?min(17.0-abs(p.x),14.0-abs(p.y)):3.72-r;
  float depth=isPond>.5?.12+1.5*smoothstep(0.0,4.1,shoreline):.25+.12*smoothstep(0.0,.6,shoreline);
  vec2 slope=swell(p,vec2(.94,.342),5.3,2.0,.014)+swell(p,vec2(-.57,.822),8.8,2.53,.006)
    +swell(p,vec2(.47,.883),16.9,3.1,.0027);
  if(isPond<.5){
    slope+=p/r*cos(r*17.0-waterTime*5.2)*.14*exp(-abs(r-2.32)*.82);
  }
  slope+=waterRain*(rainRipple(vWaterPosition.xz*2.4)+rainRipple(vWaterPosition.xz*2.4+.5))*.12;
  float distanceFade=1.0-smoothstep(14.0,95.0,vWaterDepth);
  slope*=.35+.65*distanceFade;
  vec3 n=normalize(vec3(-slope.x,1.0,-slope.y));
  vec3 v=orthoWater?viewToEye:normalize(cameraPosition-vWaterPosition);
  vec3 reflection=reflect(-v,n);
  float fresnel=.0204+.9796*pow(1.0-clamp(dot(n,v),0.0,1.0),5.0);
  vec3 reflected=hazeSky(reflection);
  if(hasMirror>.5 && vMirrorPosition.w>0.0){
    vec2 uv=vMirrorPosition.xy/vMirrorPosition.w*.5+.5;
    uv+=slope*(orthoWater?.027:.045)*max(.22,distanceFade);
    float edge=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
    reflected=mix(reflected,texture2D(mirrorMap,clamp(uv,vec2(.001),vec2(.999))).rgb,smoothstep(.005,.065,edge));
  }
  vec2 refracted=p+slope*depth*.65;
  vec2 tile=abs(fract(refracted/.32)-.5);
  float grout=smoothstep(.439,.485,max(tile.x,tile.y));
  float fleck=.5+.5*sin(refracted.x*14.0+sin(refracted.y*21.0));
  vec3 floorColor=mix(vec3(.16,.26,.25),vec3(.066,.12,.111),grout*.62);
  if(isPond>.5)floorColor=mix(vec3(.19,.205,.11),vec3(.065,.085,.039),fleck*.55);
  float daylight=(1.0-skyNight)*(1.0-skyWeather*.82);
  float beam=caustic(refracted*8.0)*daylight*exp(-1.3*depth)*distanceFade;
  vec3 absorbed=exp(-depth*(isPond>.5?vec3(2.4,1.28,1.05):vec3(1.37,.45,.32)));
  vec3 scattering=isPond>.5?vec3(.034,.086,.065):vec3(.044,.19,.16);
  vec3 transmitted=(floorColor*absorbed*(.37+.68*daylight)+scattering*(1.0-absorbed)+beam*vec3(.13,.23,.19))*(1.0-.82*skyNight);
  float gloss=pow(max(0.0,dot(reflection,skySun)),mix(230.0,76.0,waterRain));
  float foam=isPond>.5?0.0:
    (1.0-smoothstep(.02,.14,abs(r-2.31)))*smoothstep(.69,.92,caustic(refracted*13.0))*.35;
  vec3 color=mix(transmitted,reflected,fresnel)+skySunTint*gloss*daylight*2.3;
  color=mix(color,vec3(.68,.76,.74)*(.25+.75*daylight),foam);
  float haze=1.0-exp(-waterFogDensity*waterFogDensity*vWaterDepth*vWaterDepth);
  gl_FragColor=vec4(mix(color,waterFogColor,haze),1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createRealWater(T,renderer,scene,sky){
  const surfaces=[];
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

  function add(mesh,pond){
    const uniforms={...sky,mirrorViewProjection:{value:new T.Matrix4()},mirrorMap:{value:null},hasMirror:{value:0},
      waterCenter:{value:new T.Vector3()},waterTime:{value:0},waterRain:{value:0},isPond:{value:pond?1:0},
      viewToEye:{value:eyeDir},orthoWater:{value:false},waterFogColor:{value:scene.fog.color},waterFogDensity:{value:0}};
    const material=new T.ShaderMaterial({vertexShader:waterVertex,fragmentShader:waterFragment,uniforms});
    surfaces.push({mesh,pond,original:mesh.material,material,uniforms,target:null,last:-Infinity});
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
      type:canUseHDR?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:false,depthBuffer:true,
      minFilter:T.LinearFilter,magFilter:T.LinearFilter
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

  function reflect(surface,camera,t,tier){
    const {uniforms}=surface;
    const limit=tier==='ultra'?896:tier==='high'?640:360;
    if(!renderPlanarMirror(camera,uniforms.waterCenter.value.y,limit,surface,uniforms.mirrorViewProjection.value,null))return;
    uniforms.mirrorMap.value=surface.target.texture;
    uniforms.hasMirror.value=1;
    surface.last=t;
  }

  const puddleTargetHolder={
    get target(){return puddleTarget;},
    set target(v){puddleTarget=v;}
  };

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

    const limit=tier==='ultra'?512:tier==='high'?384:256;
    const needRefresh=!puddleTarget || puddleTier!==tier || (t-puddleLast)>=.066;
    if(needRefresh){
      const ok=renderPlanarMirror(camera,0.03,limit,puddleTargetHolder,puddleVP,excludeFn);
      if(ok){
        puddleLast=t;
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
    for(const w of surfaces){
      w.target?.dispose();
      w.target=null;
      w.material?.dispose();
    }
    puddleTarget?.dispose();
    puddleTarget=null;
  }

  return {
    add,
    setPuddleExclude,
    updatePuddleMirror,
    dispose,
    update(enabled,tier,weatherMode,camera,t,dt,lite=false){
      const next=enabled?(lite?'lite':tier):'off';
      const changed=next!==mode || weatherMode!==weather;
      if(next!==mode){
        mode=next;
        for(const w of surfaces){
          w.mesh.material=enabled?w.material:w.original;
          w.last=-Infinity;
          w.uniforms.hasMirror.value=0;
          if((!enabled || lite) && w.target){w.target.dispose();w.target=null;w.uniforms.mirrorMap.value=null;}
        }
      }
      weather=weatherMode;
      if(!enabled)return;
      rain+=((weather==='rain'?1:0)-rain)*Math.min(1,dt*.95);
      worldProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(worldProjection);
      camera.getWorldDirection(eyeDir).negate();
      const interval=tier==='ultra'?.055:tier==='high'?.085:.19;
      let selected=null;
      for(const w of surfaces){
        const {mesh,uniforms}=w;
        mesh.getWorldPosition(uniforms.waterCenter.value);
        uniforms.orthoWater.value=camera.isOrthographicCamera;
        uniforms.waterTime.value=t;
        uniforms.waterRain.value=rain;
        uniforms.waterFogDensity.value=scene.fog.density;
        if(changed)w.last=-Infinity;
        if(!lite && camera.position.y>uniforms.waterCenter.value.y &&
           frustum.intersectsObject(mesh) && (t-w.last)>interval &&
           (!selected || w.last<selected.last))selected=w;
      }
      if(selected)reflect(selected,camera,t,tier);
    }
  };
}

export function createFountainSpray(T,parent){
  const jets=13, samples=15;
  const positions=new Float32Array(jets*samples*3), lines=new Float32Array(jets*2*(samples-1)*3);
  const pointGeo=new T.BufferGeometry(), lineGeo=new T.BufferGeometry();
  pointGeo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  lineGeo.setAttribute('position',new T.BufferAttribute(lines,3).setUsage(T.DynamicDrawUsage));
  const droplets=new T.Points(pointGeo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{deviceScale:{value:1}},
    vertexShader:`
uniform float deviceScale;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.0);
  gl_PointSize=clamp((isOrthographic?2.6:48.0/max(3.0,-p.z))*deviceScale,1.0,9.0);
  gl_Position=projectionMatrix*p;
}`,
    fragmentShader:`
void main(){
  vec2 p=gl_PointCoord-vec2(.5);
  float alpha=1.0-smoothstep(.10,.48,length(p));
  gl_FragColor=vec4(.80,.91,.95,alpha*.56);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
  }));
  const streams=new T.LineSegments(lineGeo,new T.LineBasicMaterial({color:0xc4e6eb,opacity:.32,transparent:true,depthWrite:false}));
  droplets.frustumCulled=streams.frustumCulled=false;
  parent.add(droplets,streams);
  function point(arr,i,angle,p,jitter){
    const radius=.19+p*2.13;
    arr[i]=Math.cos(angle+jitter)*radius;
    arr[i+1]=1.32+.92*Math.sin(Math.PI*p)-.78*p;
    arr[i+2]=Math.sin(angle+jitter)*radius;
  }
  for(let j=0;j<jets;j++)for(let i=0;i<samples-1;i++){
    const angle=j*2*Math.PI/jets,k=(j*(samples-1)+i)*6;
    point(lines,k,angle,i/(samples-1),0);point(lines,k+3,angle,(i+1)/(samples-1),0);
  }
  return (enabled,t,scale)=>{
    droplets.visible=streams.visible=enabled;
    if(!enabled)return;
    droplets.material.uniforms.deviceScale.value=scale;
    for(let j=0;j<jets;j++)for(let i=0;i<samples;i++){
      const p=(t*1.16+i/samples+j*.371)%1;
      point(positions,(j*samples+i)*3,j*2*Math.PI/jets,p,Math.sin(t*3.4+i*8+j)*p*.026);
    }
    pointGeo.attributes.position.needsUpdate=true;
  };
}
