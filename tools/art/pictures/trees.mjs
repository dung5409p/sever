// Cây của game chụp thành ảnh phẳng cho rặng cây chân trời
export default async page=>{
  await page.open();
  page.save('trees',await page.eval(async()=>{
    const T=(await import('/three-r170.js')).default;
    const [{createForge,mulberry},{createWorldKit},{createTextureBank},{createFlora}]=await Promise.all(['/item-forge-core.js','/world-kit.js','/texture-bank.js','/trees-aaa.js'].map(u=>import(u)));
    const CW=1024, W=CW*4, H=CW*2;
    const r=new T.WebGLRenderer({antialias:true,alpha:true,premultipliedAlpha:false,preserveDrawingBuffer:true});
    r.setPixelRatio(1);r.setSize(W,H);r.setClearColor(0x000000,0);r.autoClear=false;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
    document.body.append(r.domElement);
    const forge=createForge(T), textures=createTextureBank(T,{aniso:8});
    const kit=createWorldKit(T,forge,{});
    const bark=textures.apply(new T.MeshStandardMaterial({name:'bark'}),'bark',{normalScale:1.1});
    const v=x=>({value:x});
    const make=()=>createFlora(T,kit,{textures,bark,windTime:v(0),sunDir:v(new T.Vector3(.35,.75,.55).normalize()),sunColor:v(new T.Color(0x000000)),night:v(0),clear:null,mobile:false});
    make(); await textures.ready(); await new Promise(z=>setTimeout(z,400));
    const palm=(f,x,z,h,seed)=>{ // cau: than manh, tan nho
      const rnd=mulberry(seed);
      f.paint.add(forge.lathe([[.13,0,1],[.10,.3,1],[.085,h*.5,1],[.075,h,1]],8,{axis:'y',hard:false}),0x9a9484,{p:[x,0,z],rough:.9});
      f.paint.add(forge.lathe([[.075,0,1],[.095,.2,1],[.07,.8,1],[0,1.0]],8,{axis:'y',hard:false}),0x6f9a48,{p:[x,h,z],rough:.6});
      for(let i=0;i<11;i++){const a=i*2.39996,L=1.75+rnd()*.3,P=[];let e=1.15-i/11*1.35,q=new T.Vector3(x,h+.8,z);for(let j=0;j<=5;j++){P.push(q);q=q.clone().add(new T.Vector3(Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e)).multiplyScalar(L/5));e-=.32+j*.05;}
        f.near.strip('palm',P,new T.Vector3(-Math.sin(a),0,Math.cos(a)),.8,{phase:rnd()});}
    };
    const jobs=[
      [0,0,1,9.4,f=>f.broad(0,0,1.55,11,{light:false})],
      [1,0,1,9.4,f=>f.broad(0,0,1.50,23,{light:true})],
      [2,0,1,9.4,f=>{f.bamboo(-1.2,0,1.25,3,f.near);f.bamboo(1.0,.6,1.35,8,f.near);f.bamboo(.1,-1.2,1.1,5,f.near);f.bush(-2.2,.6,1.0,[1.3,.9,1],['broad','hedge'],{n:30,size:.9,seed:4});f.bush(2.3,.5,1.0,[1.2,.8,1],['broad','hedge'],{n:30,size:.9,seed:7});}],
      [3,0,1,9.4,f=>{palm(f,-1.5,0,6.4,1);palm(f,.2,.4,7.4,2);palm(f,1.7,-.2,5.6,3);palm(f,-.6,-.8,5.0,4);f.bush(-1.6,.8,1,[1.9,1.1,1.2],['broad','hedge'],{n:44,size:1.0,seed:5});f.bush(1.5,.9,1,[1.8,1.2,1.2],['broadLight','broad'],{n:44,size:1.0,seed:6});}],
      [0,1,2,26,f=>{const rnd=mulberry(5);for(let i=0;i<9;i++)f.broad(-8.6+i*2.15+(rnd()-.5),-4+(rnd()-.5)*2,1.05+rnd()*.5,140+i,{light:rnd()<.3,lod:.6});for(let i=0;i<9;i++)f.broad(-9+i*2.25+(rnd()-.5)*1.2,(rnd()-.5)*3,1.0+rnd()*.7,40+i,{light:rnd()<.35,lod:.6});
        for(let i=0;i<11;i++)f.bush(-10.4+i*2.08,1.6,-2+(rnd()-.5),[1.8,1.7,1],['broad','hedge'],{n:30,size:1.25,seed:160+i});for(let i=0;i<11;i++)f.bush(-10.6+i*2.12,.7,3+(rnd()-.5),[1.5,1.0+rnd()*.4,1],['broad','hedge','broadLight'],{n:26,size:1.0,seed:60+i});}],
      [2,1,2,26,f=>{const rnd=mulberry(9);for(let i=0;i<7;i++)f.broad(-8.6+i*2.9+(rnd()-.5)*1.3,(rnd()-.5)*3,1.0+rnd()*.6,80+i,{light:rnd()<.5,lod:.6});for(let i=0;i<5;i++)f.bamboo(-8.6+i*4.3+(rnd()-.5)*2,-2+rnd()*2,1.25+rnd()*.35,20+i,f.near);for(let i=0;i<6;i++)palm(f,-9+i*3.6+(rnd()-.5)*2,(rnd()-.5)*3,6.0+rnd()*2.6,30+i);
        for(let i=0;i<11;i++)f.bush(-10.4+i*2.08,1.6,-2+(rnd()-.5),[1.8,1.6,1],['broad','bamboo'],{n:30,size:1.25,seed:190+i});for(let i=0;i<11;i++)f.bush(-10.6+i*2.12,.7,3+(rnd()-.5),[1.5,1.0+rnd()*.4,1],['broad','broadLight','bang'],{n:26,size:1.0,seed:90+i});}]
    ];
    for(const [cx,cy,span,wide,fn] of jobs){
      const f=make(); fn(f);
      const s=new T.Scene(); f.build(s);
      s.add(new T.HemisphereLight(0xf4f8ff,0x6a705c,2.5));
      const sun=new T.DirectionalLight(0xffffff,2.1); sun.position.set(-9,16,12); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048);
      Object.assign(sun.shadow.camera,{left:-wide*.7,right:wide*.7,top:wide*.6,bottom:-wide*.6,near:.1,far:60}); sun.shadow.normalBias=.05; s.add(sun);
      const h=wide/span, cam=new T.OrthographicCamera(-wide/2,wide/2,h-.12,-.12,.1,80); cam.position.set(0,0,40); cam.lookAt(0,0,0); 
      r.setViewport(cx*CW,H-(cy+1)*CW,span*CW,CW); r.setScissor(cx*CW,H-(cy+1)*CW,span*CW,CW); r.setScissorTest(true); r.clear();
      r.render(s,cam);
    }
    return r.domElement.toDataURL('image/png');
  }));
};
