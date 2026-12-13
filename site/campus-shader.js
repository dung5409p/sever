// World-space PBR finish: weathering, micro-relief, and rain puddle reflections.
const profiles={
  plaster:{scale:24,relief:.0050,wet:.56,puddle:0},
  concrete:{scale:23,relief:.0058,wet:.78,puddle:.75},
  paving:{scale:30,relief:.0044,wet:1.0,puddle:1.0},
  asphalt:{scale:34,relief:.0038,wet:.96,puddle:.90},
  roof:{scale:17,relief:.0048,wet:.67,puddle:0},
  wood:{scale:19,relief:.0026,wet:0,puddle:0},
  stone:{scale:36,relief:.0034,wet:.52,puddle:.35},
  glazed:{scale:32,relief:.0011,wet:0,puddle:0},
  green:{scale:11,relief:.0062,wet:.31,puddle:0}
};
const common=`
varying vec3 vCampusWorld;
uniform float campusRain,campusStrength,campusTime;
uniform bool campusLite;
float campusHash(vec2 p){
  p=fract(p*vec2(.1031,.1379));
  p+=dot(p,p.yx+19.19);
  return fract((p.x+p.y)*p.x);
}
float campusNoise(vec2 p){
  vec2 cell=floor(p),f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(campusHash(cell),campusHash(cell+vec2(1.0,0.0)),f.x),
    mix(campusHash(cell+vec2(0.0,1.0)),campusHash(cell+vec2(1.0,1.0)),f.x),f.y);
}
float campusRipple(vec2 pos,float t){
  vec2 cell=floor(pos),q=fract(pos)-0.5;
  float seed=campusHash(cell);
  float age=fract(t*1.35+seed);
  float r=length(q);
  float ring=sin((r-age*0.44)*46.0)*exp(-abs(r-age*0.44)*18.0)*(1.0-age)*(1.0-smoothstep(0.28,0.48,r));
  return ring;
}
vec3 campusRelief(vec3 normal,vec3 eye,float height){
  vec3 dx=dFdx(eye),dy=dFdy(eye);
  vec3 a=cross(dy,normal),b=cross(normal,dx);
  float det=dot(dx,a);
  vec3 gradient=sign(det)*(dFdx(height)*a+dFdy(height)*b);
  return normalize(max(abs(det),1e-8)*normal-gradient);
}
`;

export function createCampusShader(){
  const rain={value:0},strength={value:0},lite={value:false},time={value:0};
  return {
    apply(material,kind){
      const profile=profiles[kind];
      if(!profile)return;
      material.customProgramCacheKey=()=>'campus-surface-v3-'+kind;
      material.onBeforeCompile=shader=>{
        shader.uniforms.campusRain=rain;
        shader.uniforms.campusStrength=strength;
        shader.uniforms.campusLite=lite;
        shader.uniforms.campusTime=time;
        shader.vertexShader='varying vec3 vCampusWorld;\n'+shader.vertexShader.replace(
          '#include <worldpos_vertex>',`#include <worldpos_vertex>
vec4 campusLocal=vec4(transformed,1.0);
#ifdef USE_INSTANCING
campusLocal=instanceMatrix*campusLocal;
#endif
vCampusWorld=(modelMatrix*campusLocal).xyz;`);
        const detail=`
#include <roughnessmap_fragment>
float campusHeight=0.0;
float campusShade=1.0;
float campusPuddle=0.0;
if(campusStrength>0.001){
  vec3 n=abs(normalize(cross(dFdx(vCampusWorld),dFdy(vCampusWorld))));
  vec2 p=n.y>.65?vCampusWorld.xz:(n.z>n.x?vCampusWorld.xy:vCampusWorld.zy);
  float distanceToEye=distance(cameraPosition,vCampusWorld);
  float nearDetail=1.0-smoothstep(13.0,70.0,distanceToEye);
  float mineral=campusNoise(p*${kind==='wood'?'vec2(1.2,8.5)':'1.7'});
  float variation=campusNoise(p*.31+vec2(8.23,2.06));
  float grain=campusLite?mineral:campusNoise(p*${kind==='wood'?'vec2(4.1,58.0)':profile.scale.toFixed(1)});
  float mediumGrain=campusLite?variation:campusNoise(p*7.4);
  float wetMask=smoothstep(.41,.70,variation*.74+mineral*.26);
  float wet=campusRain*${profile.wet.toFixed(2)}*mix(.20,1.0,wetMask);
  ${profile.puddle>0?`if(campusRain>0.01 && n.y>0.72 && vCampusWorld.y<0.25){
    float pField=campusNoise(vCampusWorld.xz*0.14+vec2(3.1,7.4))*0.65+campusNoise(vCampusWorld.xz*0.42)*0.35;
    campusPuddle=smoothstep(0.56,0.74,pField)*campusRain*${profile.puddle.toFixed(2)};
  }`:''}
  float grime=0.0;
  ${kind==='plaster'?`float floorLine=mod(max(.0,vCampusWorld.y),3.6);
  float drips=campusLite?mineral*.29:smoothstep(.55,.82,campusNoise(p*vec2(13.0,1.45)))*
    smoothstep(.35,.72,campusNoise(p*vec2(2.4,.95)));
  grime=(1.0-smoothstep(.02,.74,floorLine))*(.10+.28*wetMask)+drips*.15;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.84,.90,.70),grime*campusStrength);`:''}
  ${kind==='roof'?'grime=wetMask*.20+mineral*.09;':''}
  ${kind==='paving'||kind==='concrete'?'grime=.065*wetMask*(1.0+mediumGrain);':''}
  ${kind==='wood'?'mineral=.55*mineral+.45*grain;':''}
  ${kind==='green'?'diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.93,.85,.72),campusStrength*.14);':''}
  float tint=1.0+(variation-.5)*.28+(mineral-.5)*.18+(grain-.5)*.18*nearDetail-grime*.33;
  diffuseColor.rgb*=mix(1.0,tint*(1.0-wet*.32-campusPuddle*.14),campusStrength);
  roughnessFactor=clamp(roughnessFactor+(mediumGrain-.5)*.16*campusStrength,.08,1.0);
  roughnessFactor=mix(roughnessFactor,.18+grain*.12,wet*campusStrength);
  roughnessFactor=mix(roughnessFactor,.045,campusPuddle*campusStrength);
  float puddleRipple=(!campusLite && campusPuddle>0.05 && nearDetail>0.05)?campusRipple(vCampusWorld.xz*2.1,campusTime)*0.0024*campusPuddle*nearDetail:0.0;
  campusHeight=(grain*.57+mediumGrain*.25+mineral*.18)*${profile.relief.toFixed(5)}*nearDetail*campusStrength*(1.0-wet*.68)*(1.0-campusPuddle*.92)+puddleRipple;
  campusShade=1.0-clamp((grime*.40+(1.0-mineral)*.10)*campusStrength,0.0,.28);
}`;
        shader.fragmentShader=common+'\n'+shader.fragmentShader
          .replace('#include <roughnessmap_fragment>',detail)
          .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
if(campusStrength>0.001 && !campusLite)normal=campusRelief(normal,-vViewPosition,campusHeight);`)
          .replace('#include <aomap_fragment>',`#include <aomap_fragment>
reflectedLight.indirectDiffuse*=campusShade;`);
      };
    },
    update(enabled,quality,weather,dt,mobileLite=false,t=0){
      lite.value=mobileLite;
      time.value=t;
      strength.value=enabled?(quality==='high'?1:.72):0;
      rain.value+=((weather==='rain'?1:0)-rain.value)*Math.min(1,dt*(weather==='rain'?1.15:.31));
    }
  };
}
