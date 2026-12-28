// Khu tưởng niệm Nguyễn Trãi: bậc đá granit, tượng đồng, lư hương, chậu cảnh, dây xích.
import {createWisps} from '/item-fx.js';

export function buildMemorial(T,scene,layout,{box,cyl,sphere,sign,granite,paving,inlay,steel,bronze,cast,flora,models,kit}){
  const group=new T.Group();group.position.set(layout.x,0,layout.z);scene.add(group);
  const addBox=(w,h,d,x,y,z,material=granite)=>box(w,h,d,material,x,y,z,group);
  const {width,depth,stepRun,stepHeight}=layout;
  addBox(width,stepHeight*3,depth,0,stepHeight*1.5,0,paving);
  for(let i=1;i<=3;i++){
    const y=i*stepHeight/2,offset=(3.5-i)*stepRun;
    addBox(2.85,i*stepHeight,stepRun,.02,y,depth/2+offset,paving);
    addBox(stepRun,i*stepHeight,2.0,width/2+offset,y,.0,paving);
  }
  // Lối vào khảm đá đỏ, viền đá đen
  addBox(1.86,.010,2.90,0,.482,.98);
  addBox(1.62,.014,2.66,0,.484,.98,inlay);
  addBox(2.15,.13,1.95,0,.545,-.87);
  addBox(1.86,.99,1.66,0,1.10,-.87);
  for(const [w,h,d,y] of [[2.02,.12,1.83,1.65],[1.86,.095,1.69,1.76],[1.70,.078,1.55,1.845],[1.56,.065,1.40,1.913]]){
    addBox(w,h,d,0,y,-.87);
  }
  sign('NGUYỄN TRÃI',1.25,.22,0,1.245,-.033,group,'#1b1e22','#d4bd89',0);

  // Tượng điêu khắc bằng Blender (vải mô phỏng thật, nướng normal/AO), đặt trên tấm đồng mỏng
  addBox(1.13,.05,1.25,0,1.970,-.865,bronze);
  const statue=models.mesh('statue.glb','statue',cast);
  statue.position.set(0,1.995,-.915);group.add(statue);

  const chains=[
    [[-2.55,-2.13],[-2.55,-.55],[-2.55,1.3],[-2.55,2.23],[-1.64,2.23]],
    [[1.65,2.23],[2.55,2.23],[2.55,1.16]],
    [[2.55,-1.18],[2.55,-2.13],[1.10,-2.13],[-1.10,-2.13],[-2.55,-2.13]]
  ];
  for(const row of chains){
    for(const [x,z] of row){
      cyl(.033,.58,steel,x,.77,z,group,false);
      sphere(.058,steel,x,1.08,z,group,false);
    }
    for(let i=1;i<row.length;i++){
      const [ax,az]=row[i-1],[bx,bz]=row[i];
      const line=new T.CatmullRomCurve3([
        new T.Vector3(ax,.969,az),new T.Vector3((ax+bx)/2,.808,(az+bz)/2),new T.Vector3(bx,.969,bz)
      ]);
      const chain=new T.Mesh(new T.TubeGeometry(line,8,.016,5,false),steel);group.add(chain);
    }
  }
  // Chậu đá đen trồng mẫu đơn, lộc vừng cắt tròn
  [[-2.27,2.07,.38],[2.10,2.0,.39],[-2.93,2.76,.46],[2.8,2.97,.45],[-1.53,-.59,.23],[1.54,-.43,.23]].forEach(([x,z,size],i)=>{
    const raised=Math.abs(x)<width/2&&Math.abs(z)<depth/2?.48:0;
    flora.pot(layout.x+x,raised,layout.z+z,size,i<4?(i%2?['pink','hedge','pink']:['hedge','broadLight']):['white','hedge'],{
      seed:60+i,glaze:0x23272c,h:.95,size:size*.95,n:size>.3?34:18,bushScale:1.18
    });
  });
  // Lư hương ba chân: que nhang cắm trong tro, đầu nhang đỏ lên khi thắp
  const censer=models.mesh('statue.glb','censer',cast);
  censer.position.set(0,.566,1.10);group.add(censer);
  const tips=[],sticks=kit.Batch('incense');
  for(let i=0;i<9;i++){
    const a=i*2.4,r=.018+.0088*i,h=i<3?.30:.05+.02*(i%4),x=Math.cos(a)*r,z=Math.sin(a)*r,lx=x*1.7,lz=z*1.7;
    sticks.rod([x,.835,1.10+z],[lx,.850+h*.42,1.10+lz],.0021,0xa3262a,{n:5,rough:.7});
    sticks.rod([lx*.98,.850+h*.40,1.10+lz*.98],[lx*1.25,.850+h,1.10+lz*1.25],.0030,i<3?0x7a5636:0x8d8983,{n:5,rough:.95});
    if(i<3)tips.push([lx*1.25,.850+h,1.10+lz*1.25]);
  }
  sticks.build(group,{cast:false});
  const ember=new T.MeshStandardMaterial({color:0x5a4c44,emissive:0xff5a1c,emissiveIntensity:0,roughness:.9});
  const glow=new T.InstancedMesh(new T.SphereGeometry(.0052,8,6),ember,tips.length);
  tips.forEach((p,i)=>glow.setMatrixAt(i,new T.Matrix4().makeTranslation(...p)));
  glow.computeBoundingSphere();glow.name='incense_tips';group.add(glow);
  const smoke=createWisps(T,tips,{height:1.55});
  group.add(smoke.mesh);
  group.userData={moving:[statue,censer,glow,smoke.mesh],
    // k: 0 tắt, 1 cháy đều; light: độ sáng môi trường để khói không tự phát sáng ban đêm
    burn(k,t,light){ember.emissiveIntensity=k*(2.6+.7*Math.sin(t*5.3)*Math.sin(t*3.1));smoke.update(k,t,light);}
  };
  return group;
}
