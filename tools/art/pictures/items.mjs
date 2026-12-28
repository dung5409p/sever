// Mỗi vật phẩm chụp từ đúng mô hình đang dùng trong game. v = hướng nhìn, roll = nghiêng máy, fov
const VIEWS={
  ak47:{v:[.42,.30,1],roll:.55,fov:20}, lighter:{v:[.55,.32,1],fov:22,t:1.4}, lambo:{v:[.80,.36,.90],fov:22}, tank:{v:[.85,.46,.95],fov:24},
  bread:{v:[.75,.78,.62],roll:.18,fov:22}, rice:{v:[.35,1.05,.85],fov:22}, tea:{v:[.55,.42,1],roll:-.10,fov:22}, bike:{v:[1,.28,.55],fov:22},
  hunt_paper:{v:[.55,.38,1],roll:-.16,fov:22}, hunt_book:{v:[.42,.30,1],roll:-.12,fov:22}
};
export default async page=>{
  await page.open();
  await page.eval(async()=>{const S=await STUDIO.studio(1.30,{lamp:true}),{createSpecialItemsFactory}=await import('/special-items.js');S.f=createSpecialItemsFactory(S.T);window.S=S;await S.f.preloadModels?.();});
  for(const [name,view] of Object.entries(VIEWS))page.save(name,await page.eval(async(it,opt)=>{
    const {T,r,env,f}=window.S;
    const made=it==='ak47'?f.createAK47():it==='lighter'?f.createLighter():it==='lambo'?f.createLamborghini('yellow'):it==='tank'?f.createTank():it==='bike'?f.createBicycle(true):it.startsWith('hunt_')?f.createHuntProp(it.slice(5)):f.createFoodProp(it);
    const s=new T.Scene();s.environment=env;s.environmentIntensity=.85;const g=made.group||made;s.add(g);
    const key=new T.DirectionalLight(0xfff1dc,3.4),rim=new T.DirectionalLight(0xbcd8ff,2.2);s.add(key,rim,new T.HemisphereLight(0xdfeaff,0x8a7a68,.45));
    await new Promise(z=>setTimeout(z,1100));
    for(let i=0;i<40;i++)it==='lighter'?made.update?.(opt.t,false):made.update?.({speed:0,steer:0,dt:.016,t:1,isNight:false},false);
    g.traverse(m=>{if(m.name==='flame'){const M=m.material;M.blending=T.NormalBlending;M.fragmentShader=M.fragmentShader.replace('gl_FragColor = vec4(col * uPower * edge, alpha * edge);','float mm=clamp(max(col.r,max(col.g,col.b)),0.,1.);gl_FragColor=vec4(col/max(mm,.001)*vec3(1.,.92,.80), mm*edge);');M.needsUpdate=true;}});
    g.traverse(m=>{if(m.name==='car_body')m.material.color.setHex(0xffc000);});      // đèn studio ngả ấm, sơn cần vàng tươi hơn trong game
    s.updateMatrixWorld(true);
    const b=new T.Box3();g.traverse(m=>{if(!m.isMesh||/beam|puff|jet|blade|face/i.test(m.name+(m.parent?.name||'')))return;for(let z=m;z;z=z.parent)if(!z.visible)return;
      if(m.name==='flame'){const w=m.getWorldPosition(new T.Vector3());b.expandByPoint(w.clone().add(new T.Vector3(0,.052,0)));return;}
      b.union(new T.Box3().setFromObject(m));});
    const ctr=b.getCenter(new T.Vector3()),R=b.getSize(new T.Vector3()).length()/2,cam=new T.PerspectiveCamera(opt.fov,1,R*.05,R*60);
    const dir=new T.Vector3(...opt.v).normalize(),dist=R/Math.sin(opt.fov*Math.PI/360)*1.04;cam.position.copy(ctr).addScaledVector(dir,dist);cam.lookAt(ctr);if(opt.roll)cam.rotateZ(opt.roll);cam.updateMatrixWorld();
    const right=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,0),up=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,1);
    key.position.copy(ctr).addScaledVector(dir,R*3).addScaledVector(up,R*4).addScaledVector(right,-R*2.6);key.target.position.copy(ctr);
    rim.position.copy(ctr).addScaledVector(dir,-R*3).addScaledVector(up,R*2.4).addScaledVector(right,R*3);rim.target.position.copy(ctr);s.add(key.target,rim.target);
    key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-R*1.2,right:R*1.2,top:R*1.2,bottom:-R*1.2,near:R*.5,far:R*12});key.shadow.bias=-.0004;key.shadow.normalBias=R*.004;
    r.render(s,cam);await new Promise(z=>setTimeout(z,250));r.render(s,cam);
    return window.S.png();
  },name,view));
};
