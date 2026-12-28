// Huy hiệu: đĩa men viền vàng, biểu tượng đắp nổi ở giữa
export default async page=>{
  await page.open();
  const made=await page.eval(async()=>{
    const {T,r,env,png}=await STUDIO.studio(1.28),{createSpecialItemsFactory}=await import('/special-items.js'),{createForge}=await import('/item-forge-core.js'),{createWorldKit}=await import('/world-kit.js'),{createSportModels}=await import('/sport-models.js'),F=createForge(T);
    const kit=createWorldKit(T,F),f=createSpecialItemsFactory(T);
    const mat=(hex,rough,metal)=>new T.MeshPhysicalMaterial({color:hex,roughness:rough,metalness:metal,clearcoat:.5,clearcoatRoughness:.2});
    const M=(geo,m,p=[0,0,0],rot=[0,0,0],s=1)=>{const q=new T.Mesh(geo,m);q.position.set(...p);q.rotation.set(...rot);if(typeof s==='number')q.scale.setScalar(s);else q.scale.set(...s);q.castShadow=q.receiveShadow=true;return q;};
    function medal(face){
      const G=new T.Group(),gold=mat(0xe2ae4a,.26,1),enamel=mat(face,.30,.10);
      G.add(M(F.lathe([[0,-.09],[.93,-.09],[1.0,-.05],[1.0,.07],[.95,.115],[.88,.115],[.85,.075],[0,.075]],96,{axis:'z'}),gold));
      G.add(M(new T.CircleGeometry(.86,72),enamel,[0,0,.080]));return {G,gold};
    }
    const star=(R,k=.46)=>Array.from({length:10},(_,i)=>{const a=Math.PI/2+i*Math.PI/5,q=i%2?R*k:R;return [Math.cos(a)*q,Math.sin(a)*q];});
    const extrude=(pts,d,b)=>{const S=new T.Shape(pts.map(q=>new T.Vector2(...q)));const e=new T.ExtrudeGeometry(S,{depth:d,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:4,curveSegments:16});return e;};
    const made={
      star(){const {G,gold}=medal(0x274d8f);// faceted star: every half-arm is its own plane
        const P=star(.66),v=[];for(let i=0;i<10;i++){const a=P[i],b=P[(i+1)%10];v.push(0,0,.30,a[0],a[1],.09,b[0],b[1],.09);}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.computeVertexNormals();G.add(M(g,mat(0xffd257,.18,1)));return G;},
      leaf(){const {G}=medal(0xf0e2b6);const L=[],n=16;for(let i=0;i<=n;i++){const t=i/n;L.push([Math.sin(Math.PI*Math.pow(t,.80))*.36*(1-.12*t)+.004,-.60+t*1.22]);}
        const prof=[...L,...L.slice(1,-1).reverse().map(([a,b])=>[-a,b])];
        const v=[],seg=22,rows=40,at=(s,t)=>{const w=Math.sin(Math.PI*Math.pow(t,.80))*.37*(1-.12*t)+.003;const vein=Math.pow(.5+.5*Math.cos((t*9-Math.abs(s)*1.7)*Math.PI*2),6);const z=.115+.16*(1-Math.pow(Math.abs(s),1.4))*Math.sin(Math.PI*Math.min(1,t*1.05))-.05*Math.exp(-Math.pow(s/.05,2))-.022*vein*(1-Math.abs(s)*.3);return [s*w,-.56+t*1.16,z];};
        for(let i=0;i<rows;i++)for(let j=0;j<seg;j++){const s0=j/seg*2-1,s1=(j+1)/seg*2-1,t0=i/rows,t1=(i+1)/rows;const a=at(s0,t0),b=at(s1,t0),c=at(s0,t1),d=at(s1,t1);v.push(...a,...b,...c,...c,...b,...d);}
        let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g=F.creased(g,60);const lf=M(g,mat(0x3f9a45,.40,0));lf.rotation.z=-.42;G.add(lf);
        const st=M(F.tube([[0,-.54,.12],[-.03,-.66,.13],[-.10,-.76,.11]],.030,16,8),mat(0x357a37,.45,0));st.rotation.z=-.42;G.add(st);return G;},
      ball(){const {G}=medal(0x1f7f74);const s=new T.Scene();const sm=createSportModels(T,{scene:s,kit,sign:()=>{},mats:{net:new T.MeshStandardMaterial(),court:new T.MeshStandardMaterial({vertexColors:true}),backboard:new T.MeshStandardMaterial()}});return {G,sm,s};},
      book(){const {G}=medal(0x9c3a34);const b=f.createHuntProp('book');const o=b.group||b;const bx=new T.Box3().setFromObject(o),sz=bx.getSize(new T.Vector3()),ct=bx.getCenter(new T.Vector3());const h=new T.Group();o.position.sub(ct);h.add(o);h.scale.setScalar(1.02/Math.max(sz.x,sz.y,sz.z));h.rotation.set(.18,-.42,-.12);h.position.z=.30;h.traverse(m=>{if(m.isMesh)m.castShadow=true;});G.add(h);return G;}
    };
    const res={};
    for(const [k,fn] of Object.entries(made)){
      let G=fn();
      if(G.sm){let ball=G.sm.volleyball;G.s.traverse(o=>{if(!ball&&/volley/i.test(o.name)&&o.isMesh)ball=o;});const H=G.G;if(ball){const b=ball.clone();b.position.set(0,0,0);b.visible=true;const bx=new T.Box3().setFromObject(b),R=bx.getSize(new T.Vector3()).x/2;b.scale.multiplyScalar(.62/R);b.position.z=.34;b.rotation.set(.5,.6,.3);b.castShadow=true;H.add(b);}G=H;}
      const s=new T.Scene();s.environment=env;s.environmentIntensity=.9;s.add(G);G.rotation.set(-.16,.30,0);
      const key=new T.DirectionalLight(0xfff1dc,3.1);key.position.set(-2.4,3.4,4.2);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-1.6,right:1.6,top:1.6,bottom:-1.6});key.shadow.bias=-.0006;key.shadow.normalBias=.01;s.add(key);
      const cam=new T.PerspectiveCamera(24,1,.1,40);cam.position.set(0,0,5.3);cam.lookAt(0,0,0);
      await new Promise(z=>setTimeout(z,900));r.render(s,cam);res[k]=png();
    }
    return res;
  });
  for(const [name,url] of Object.entries(made))page.save('badge-'+name,url);
};
