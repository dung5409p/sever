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
  air=mix(air,vec3(.30,.37,.44)*(.82+.18*depth),skyWeather*.82);
  air+=skySunTint*(pow(alignment,12.0)*.11+pow(alignment,75.0)*.42)*(1.0-skyWeather*.84);
  vec3 night=mix(vec3(.003,.006,.015),vec3(.023,.036,.060),depth);
  return mix(air,night,skyNight);
}
`;

function cloudNoise(T){
  // Periodic value-noise volume. Trilinear filtering interpolates each sample.
  const n=48, size=n*n*n, field=new Float32Array(size);
  let random=1965;
  const lerp=(a,b,t)=>a+(b-a)*t;
  for(const [cells,weight] of [[3,.56],[6,.26],[12,.12],[24,.06]]){
    const samples=new Float32Array(cells*cells*cells);
    for(let i=0;i<samples.length;i++){
      random=(Math.imul(random,1664525)+1013904223)>>>0;
      samples[i]=random/4294967296;
    }
    const value=(x,y,z)=>samples[((z%cells)*cells+y%cells)*cells+x%cells];
    const index=new Uint8Array(n), blend=new Float32Array(n);
    for(let i=0;i<n;i++){
      const p=i*cells/n,f=p%1;
      index[i]=Math.floor(p);blend[i]=f*f*(3-2*f);
    }
    for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const X=index[x],Y=index[y],Z=index[z],fx=blend[x],fy=blend[y],fz=blend[z];
      const a=lerp(lerp(value(X,Y,Z),value(X+1,Y,Z),fx),lerp(value(X,Y+1,Z),value(X+1,Y+1,Z),fx),fy);
      const b=lerp(lerp(value(X,Y,Z+1),value(X+1,Y,Z+1),fx),lerp(value(X,Y+1,Z+1),value(X+1,Y+1,Z+1),fx),fy);
      field[(z*n+y)*n+x]+=lerp(a,b,fz)*weight;
    }
  }
  const bytes=Uint8Array.from(field,value=>Math.round(value*255));
  const texture=new T.Data3DTexture(bytes,n,n,n);
  texture.format=T.RedFormat;
  texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping;
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.unpackAlignment=1;texture.needsUpdate=true;
  return texture;
}

export function createRealSky(T,scene){
  const lighting={
    skySun:{value:new T.Vector3(.68,.56,.48).normalize()},skySunTint:{value:new T.Color(0xffecd4)},
    skyNight:{value:0},skyWeather:{value:0},skyTwilight:{value:0}
  };
  const uniforms={...lighting,clouds:{value:null},windTime:{value:0},skyTier:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`
varying vec3 vSkyRay;
void main(){
  vSkyRay=position;
  vec4 clip=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.0);
  gl_Position=clip.xyww;
}`,
    fragmentShader:`
precision highp sampler3D;
varying vec3 vSkyRay;
uniform sampler3D clouds;
uniform float windTime;
uniform int skyTier;
${skyLightGLSL}
float density(vec3 p,float layer){
  vec3 flow=vec3(windTime*.0028,0.0,-windTime*.0015);
  vec3 xyz=vec3(p.x*.0018,layer*.49,p.z*.0018)+flow;
  float base=texture(clouds,xyz).r;
  float edge=texture(clouds,xyz*2.7+vec3(.13,.39,.23)).r;
  float shape=base*.84+edge*.16;
  float profile=smoothstep(0.0,.25,layer)*(1.0-smoothstep(.55,1.0,layer));
  return clamp((shape-mix(.535,.36,skyWeather))*13.0*profile,0.0,1.0);
}
void main(){
  vec3 ray=normalize(vSkyRay);
  vec3 color=hazeSky(ray);
  float sunDot=max(0.0,dot(ray,skySun));
  float disc=smoothstep(.999970,.999986,sunDot)*smoothstep(-.04,.025,skySun.y);
  color+=skySunTint*disc*6.0*(1.0-skyNight)*(1.0-skyWeather*.88);
  float opacity=0.0;
  if(ray.y>.014 && skyTier==0){
    float y=max(ray.y,.07);
    vec3 base=ray*((416.0-cameraPosition.y)/y)+cameraPosition;
    float low=density(base,.31),high=density(base+skySun*59.0,.57);
    float alpha=(1.0-exp(-(low*.55+high*.45)*2.65))*smoothstep(.014,.12,ray.y);
    vec3 cloud=mix(vec3(.31,.39,.46),vec3(.94,.98,1.0),clamp(.58+low*.36-high*.13,.0,1.0));
    cloud=mix(cloud,skySunTint*.73,skyTwilight*.45)*(1.0-.53*skyWeather);
    color=mix(color,mix(cloud,vec3(.014,.025,.043),skyNight),alpha);
  }else if(ray.y>.014){
    float y=max(ray.y,.075);
    float visible=smoothstep(.014,.11,ray.y);
    int steps=skyTier==3?20:(skyTier==2?14:7);
    vec3 accumulated=vec3(0.0);
    for(int i=0;i<20;i++){
      if(i>=steps || opacity>.99)break;
      float layer=(float(i)+.5)/float(steps);
      vec3 p=ray*((360.0+layer*155.0-cameraPosition.y)/y)+cameraPosition;
      float cloud=density(p,layer);
      if(cloud>.006){
        float shade=density(p+skySun*72.0,clamp(layer+skySun.y*.25,0.0,1.0));
        float lit=clamp(.47+.60*layer+.42*(cloud-shade),.17,1.0);
        vec3 dark=mix(vec3(.28,.36,.47),vec3(.17,.21,.26),skyWeather);
        if(skyTier==3){
          dark+=vec3(.025,.055,.105)*(1.0-skyNight)*(1.0-skyWeather*.7);
        }
        vec3 light=mix(vec3(.99,1.0,1.0),skySunTint*1.15,.6*skyTwilight);
        vec3 cloudRgb=mix(dark,light,lit)*(1.0-.44*skyWeather);
        cloudRgb=mix(cloudRgb,vec3(.013,.020,.036)*(.55+lit),skyNight);
        float silverLining=(skyTier==3)
          ? (pow(sunDot,12.0)*.14+pow(sunDot,48.0)*.36)*(1.0-cloud*.45)
          : pow(sunDot,26.0)*.20;
        cloudRgb+=skySunTint*silverLining*(1.0-skyNight)*(1.0-skyWeather*.78);
        float a=1.0-exp(-cloud*4.2/(float(steps)*max(.30,ray.y)));
        float contribution=(1.0-opacity)*a;
        accumulated+=cloudRgb*contribution;
        opacity+=contribution;
      }
    }
    color=color*(1.0-opacity*visible)+accumulated*visible;
  }
  color=mix(color,vec3(.07,.082,.072)*(1.0-.8*skyNight),smoothstep(.01,.24,-ray.y));
  gl_FragColor=vec4(color,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
  });
  const domeGeo=new T.SphereGeometry(170,36,24);
  const dome=new T.Mesh(domeGeo,material);
  dome.frustumCulled=false;dome.renderOrder=-1000;
  scene.add(dome);

  // Lazy HDR IBL cubemap + PMREM state
  let envScene=null, envDome=null, cubeRT=null, cubeCamera=null, pmrem=null, envRT=null;
  let cachedNight=-1, cachedTwilight=-1, cachedWeather=-1;
  const cachedSun=new T.Vector3(0,0,0);
  let disposed=false;

  function getEnvTexture(renderer){
    if(disposed || !renderer) return envRT?.texture ?? null;
    const gl=renderer.getContext?.();
    if(gl && gl.isContextLost?.()) return envRT?.texture ?? null;

    const dirty=!envRT
      || Math.abs(lighting.skyNight.value-cachedNight)>.025
      || Math.abs(lighting.skyTwilight.value-cachedTwilight)>.025
      || Math.abs(lighting.skyWeather.value-cachedWeather)>.04
      || cachedSun.dot(lighting.skySun.value)<.996;

    if(!dirty) return envRT.texture;

    if(!uniforms.clouds.value) uniforms.clouds.value=cloudNoise(T);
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
    envRT?.dispose(); envRT=null;
    cubeRT?.dispose(); cubeRT=null;
    pmrem?.dispose(); pmrem=null;
    uniforms.clouds.value?.dispose?.();
    uniforms.clouds.value=null;
    domeGeo.dispose();
    material.dispose();
  }

  return {
    lighting,
    update(enabled,quality,frame,t,lite=false){
      dome.visible=enabled;
      if(!enabled)return;
      if(!uniforms.clouds.value)uniforms.clouds.value=cloudNoise(T);
      uniforms.skyTier.value=lite?0:quality==='ultra'?3:quality==='high'?2:1;
      uniforms.windTime.value=t;
      lighting.skySun.value.copy(frame.sunDirection);
      lighting.skySunTint.value.copy(frame.sunColor);
      lighting.skyWeather.value=frame.cloudiness;
      lighting.skyTwilight.value=frame.twilight;
      lighting.skyNight.value=frame.night;
    },
    getEnvTexture,
    dispose
  };
}
