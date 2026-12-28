// Ba tư thế biểu cảm chụp từ học sinh thật trong game
const V={ // t = số khung chờ
  wave:{gender:'male',hair:'short',yaw:-.42,t:20},
  dance:{gender:'female',hair:'long',yaw:-.35,t:20+25*3},
  meditate:{gender:'male',hair:'short',yaw:.45,t:60}
};
export default async page=>{
  for(const [name,pose] of Object.entries(V)){
    await page.open();
    page.save(name,await page.eval(async(k,o)=>{
      const {T,r,png}=await STUDIO.studio(1.28),C=await import('/character.js'),{createMixamoMotionSystem}=await import('/mixamo-retarget.js');
      const motion=createMixamoMotionSystem(T);await motion.init();
      const s=new T.Scene(),cam=new T.PerspectiveCamera(22,1,.1,40),root=document.getElementById('root');
      const key=new T.DirectionalLight(0xfff1dc,3.0),rim=new T.DirectionalLight(0xbcd8ff,2.4);key.position.set(-2.2,4,4);rim.position.set(2.5,3,-3);s.add(key,rim,new T.HemisphereLight(0xe6efff,0x9a8876,1.25));
      key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-1.5,right:1.5,top:2.2,bottom:-1.2});key.shadow.bias=-.0006;key.shadow.normalBias=.01;
      const avatar={gender:o.gender,uniform:'shirt',hair:o.hair,skin:'light',hairColor:'dark'};
      const pl={id:1,name:'x',x:0,z:0,y:0,avatar,facing:o.yaw,emote:k,emoteEnd:1e12,hp:100,maxHp:100};
      const a=C.createCharacter(T,pl,root,s,null,null,null,motion);
      cam.position.set(0,1.1,6);cam.lookAt(0,.85,0);
      let t=10;const ctx={isMe:false,first:false,dt:1/60,camera:cam,projected:new T.Vector3(),findSeat:()=>null,getSurfaceY:()=>0,nightAmt:0,isNight:false,avatarStyle:'classic',mixamoSystem:null,mixamoMotion:motion,specialFactory:null,T,viewWidth:1024,viewHeight:1024};
      const run=n=>{for(let i=0;i<n;i++){t+=1/60;C.updateCharacter(a,pl,{...ctx,t});}};
      run(20);await new Promise(z=>setTimeout(z,3500));run(40);await new Promise(z=>setTimeout(z,1500));run(60);
      run(o.t);a.body.rotation.y=o.yaw;s.updateMatrixWorld(true);r.render(s,cam);return png();
    },name,pose));
  }
};
