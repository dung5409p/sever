// Phông chụp dùng chung: máy vẽ nền trong suốt + bầu trời giả để kim loại có cái mà phản chiếu
export async function studio(exposure,{lamp=false}={}){
  document.body.innerHTML='<div id="root"></div>';
  const T=(await import('/three-r170.js')).default,r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  r.setSize(1024,1024);r.setClearColor(0,0);(await import('/color-grade.js')).installCampusToneMapping(T,r);r.toneMappingExposure=exposure;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
  const c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,512);
  g.addColorStop(0,'#5c86b8');g.addColorStop(.40,'#e6eef7');g.addColorStop(.50,'#cfc4b0');g.addColorStop(1,'#6a5f52');x.fillStyle=g;x.fillRect(0,0,1024,512);
  x.fillStyle='#fff';x.filter='blur(6px)';x.fillRect(110,50,210,110);x.fillRect(640,80,150,90);if(lamp){x.fillStyle='#ffe9c4';x.fillRect(430,30,90,150);}
  const t=new T.CanvasTexture(c);t.mapping=T.EquirectangularReflectionMapping;t.colorSpace=T.SRGBColorSpace;
  return {T,r,env:new T.PMREMGenerator(r).fromEquirectangular(t).texture,png:()=>r.domElement.toDataURL('image/png')};
}
