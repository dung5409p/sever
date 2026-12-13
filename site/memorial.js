// Sculpted bronze seated figure and the stepped granite ensemble.
export function buildMemorial(T,scene,layout,{box,cyl,sphere,sign,granite,steel,bronze,leaf,soil}){
  const group=new T.Group();group.position.set(layout.x,0,layout.z);scene.add(group);
  const addBox=(w,h,d,x,y,z,material=granite)=>box(w,h,d,material,x,y,z,group);
  const {width,depth,stepRun,stepHeight}=layout;
  addBox(width,stepHeight*3,depth,0,stepHeight*1.5,0);
  for(let i=1;i<=3;i++){
    const y=i*stepHeight/2,offset=(3.5-i)*stepRun;
    addBox(2.85,i*stepHeight,stepRun,.02,y,depth/2+offset);
    addBox(stepRun,i*stepHeight,2.0,width/2+offset,y,.0);
  }
  addBox(1.62,.012,2.66,0,.488,1.02,new T.MeshStandardMaterial({color:0x685b55,roughness:.82}));
  addBox(2.15,.13,1.95,0,.545,-.87);
  addBox(1.86,.99,1.66,0,1.10,-.87);
  for(const [w,h,d,y] of [[2.02,.12,1.83,1.65],[1.86,.095,1.69,1.76],[1.70,.078,1.55,1.845],[1.56,.065,1.40,1.913]]){
    addBox(w,h,d,0,y,-.87);
  }
  sign('NGUYỄN TRÃI',1.25,.22,0,1.245,-.033,group,'#1b1e22','#d4bd89',0);

  const sculpture=new T.Group();sculpture.position.set(0,1.945,-.88);group.add(sculpture);
  function solid(geometry,material=bronze){
    const mesh=new T.Mesh(geometry,material);
    mesh.castShadow=true;mesh.receiveShadow=true;sculpture.add(mesh);
    return mesh;
  }
  function ellipsoid(x,y,z,rx,ry,rz,material){
    const mesh=solid(new T.SphereGeometry(1,16,10),material);
    mesh.position.set(x,y,z);mesh.scale.set(rx,ry,rz);return mesh;
  }
  function curve(points,r,material=bronze){
    const line=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    return solid(new T.TubeGeometry(line,12,r,7,false),material);
  }
  function form(rings,folds=0){
    const sides=24,points=[],tris=[];
    for(const [y,z,rx,rz] of rings){
      for(let i=0;i<sides;i++){
        const a=i/sides*Math.PI*2;
        const pleat=1+folds*(.58*Math.cos(a*9+y*3.8)+.31*Math.cos(a*15-y*6.5));
        points.push(Math.cos(a)*rx*pleat,y,z+Math.sin(a)*rz*pleat);
      }
    }
    for(let row=1;row<rings.length;row++)for(let i=0;i<sides;i++){
      const j=(i+1)%sides,a=(row-1)*sides+i,b=(row-1)*sides+j,c=row*sides+i,d=row*sides+j;
      tris.push(a,c,b,b,c,d);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geometry.setIndex(tris);geometry.computeVertexNormals();
    return solid(geometry);
  }
  // Seat, robe over the knees, shoulders, draped sleeves and joined hands.
  const seat=solid(new T.BoxGeometry(.80,.52,.61));
  seat.position.set(0,.288,-.16);
  form([[.011,.24,.01,.018],[.055,.24,.40,.28],[.17,.25,.42,.33],[.45,.24,.43,.37],[.66,.19,.44,.35],[.77,.09,.36,.29],[.81,-.015,.08,.08]],.068);
  form([[.48,-.07,.24,.14],[.61,-.06,.31,.23],[.78,-.065,.32,.22],[1.01,-.08,.306,.19],[1.20,-.092,.323,.173],[1.29,-.105,.244,.148],[1.36,-.105,.107,.109],[1.387,-.105,.047,.056]],.025);
  for(const side of [-1,1]){
    const upper=ellipsoid(side*.349,1.035,-.032,.129,.258,.126);
    upper.rotation.z=side*.13;
    const sleeve=ellipsoid(side*.278,.794,.19,.129,.111,.252);
    sleeve.rotation.y=-side*.68;
    ellipsoid(side*.105,.774,.356,.148,.059,.082).rotation.z=side*.09;
    ellipsoid(side*.226,.048,.416,.118,.058,.146);
    for(let j=0;j<3;j++)curve([[side*(.18+j*.078),.675,.49],[side*(.16+j*.083),.41,.558],[side*(.17+j*.077),.10,.513]],.010);
  }
  curve([[-.103,1.35,.005],[-.074,1.19,.095],[.078,1.045,.112],[.111,.86,.106]],.019);
  ellipsoid(0,1.42,-.084,.083,.089,.098);
  ellipsoid(0,1.56,-.08,.137,.190,.133);
  ellipsoid(0,1.49,-.046,.110,.103,.109);
  for(const side of [-1,1]){
    ellipsoid(side*.123,1.553,-.063,.028,.054,.033);
    ellipsoid(side*.05,1.593,.031,.047,.019,.031);
  }
  ellipsoid(0,1.565,.052,.029,.048,.031);
  ellipsoid(0,1.507,.053,.052,.015,.022);
  form([[1.675,-.102,.135,.127],[1.72,-.111,.176,.141],[1.758,-.114,.158,.129],[1.804,-.116,.133,.11],[1.82,-.116,.072,.067],[1.822,-.116,.006,.006]]);
  const cap=solid(new T.BoxGeometry(.432,.036,.103));cap.position.set(0,1.724,-.122);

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
  for(const [x,z,size] of [[-2.27,2.07,.38],[2.10,2.0,.39],[-2.93,2.76,.46],[2.8,2.97,.45],[-1.53,-.59,.23],[1.54,-.43,.23]]){
    const raised=Math.abs(x)<width/2&&Math.abs(z)<depth/2?.48:0;
    const pot=new T.Mesh(new T.CylinderGeometry(size,size*.65,size*.88,8),granite);
    pot.position.set(x,raised+size*.44,z);group.add(pot);
    cyl(size*.87,.035,soil,x,raised+size*.88,z,group,false);
    for(let i=0;i<4;i++){
      const a=i*Math.PI*.5;
      cyl(.02,size*.90,soil,x,raised+size*1.23,z,group,false);
      sphere(size*.54,leaf,x+Math.cos(a)*size*.35,raised+size*(1.65+(i%2)*.25),z+Math.sin(a)*size*.35,group,false);
    }
  }
  cyl(.19,.31,bronze,0,.635,1.10,group);
  cyl(.26,.085,bronze,0,.81,1.10,group);
  for(let i=0;i<5;i++){
    const stick=cyl(.012,.22,bronze,-.09+i*.045,.93,1.1,group,false);
    stick.rotation.z=i*.09-.18;
  }
  return group;
}
