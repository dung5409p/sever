// =============================================================================
// CLOUD NOISE - khối nhiễu 3D để dựng mây (real-sky.js)
//   Tính ở luồng phụ ngay khi mở game; trình duyệt không có thì chạy từng lát trên luồng chính.
// =============================================================================
// Khối nhiễu tuần hoàn 64³, 2 kênh: R = khối mây (value noise bị Worley khoét thành cụm bông),
// G = Worley nhiều tầng để gặm mép mây.
// Hàm sinh: mỗi lát z trả quyền một lần để màn chờ không đứng hình.
export const CLOUD_SIZE=64;
export function* cloudBytes(){
  const n=CLOUD_SIZE, count=n*n*n;
  let seed=1965;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const value=new Float32Array(count), low=new Float32Array(count), detail=new Float32Array(count);
  const smoothValue=function*(cells,weight){
    const s=Float32Array.from({length:cells**3},random), i0=new Uint8Array(n), i1=new Uint8Array(n), f=new Float32Array(n);
    for(let i=0;i<n;i++){const q=i*cells/n,k=q-Math.floor(q);i0[i]=Math.floor(q);i1[i]=(i0[i]+1)%cells;f[i]=k*k*(3-2*k);}
    for(let z=0,o=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++,o++){
      const a=i0[x],b=i1[x],c=i0[y]*cells,d=i1[y]*cells,e=i0[z]*cells*cells,g=i1[z]*cells*cells,fx=f[x],fy=f[y],fz=f[z];
      const p=s[e+c+a]+(s[e+c+b]-s[e+c+a])*fx,q=s[e+d+a]+(s[e+d+b]-s[e+d+a])*fx,r=s[g+c+a]+(s[g+c+b]-s[g+c+a])*fx,t=s[g+d+a]+(s[g+d+b]-s[g+d+a])*fx;
      const u=p+(q-p)*fy,v=r+(t-r)*fy;
      value[o]+=(u+(v-u)*fz)*weight;
    }
    yield;
  };
  const worley=function*(cells,weight,into){
    const m=cells**3,px=Float32Array.from({length:m},random),py=Float32Array.from({length:m},random),pz=Float32Array.from({length:m},random);
    for(let z=0,o=0;z<n;z++){const Z=z*cells/n,cz=Math.floor(Z);for(let y=0;y<n;y++){const Y=y*cells/n,cy=Math.floor(Y);for(let x=0;x<n;x++,o++){
      const X=x*cells/n,cx=Math.floor(X);let best=9;
      for(let k=-1;k<2;k++){const gz=cz+k,wz=((gz+cells)%cells)*cells*cells;for(let j=-1;j<2;j++){const gy=cy+j,wy=((gy+cells)%cells)*cells;for(let i=-1;i<2;i++){
        const gx=cx+i,q=wz+wy+(gx+cells)%cells,dx=gx+px[q]-X,dy=gy+py[q]-Y,dz=gz+pz[q]-Z,d=dx*dx+dy*dy+dz*dz;if(d<best)best=d;
      }}}
      into[o]+=Math.max(0,1-Math.sqrt(best))*weight;
    }}if((z&3)===3)yield;}
  };
  yield* smoothValue(4,.55);yield* smoothValue(8,.29);yield* smoothValue(16,.16);
  yield* worley(4,.62,low);yield* worley(8,.38,low);
  yield* worley(8,.50,detail);yield* worley(16,.32,detail);yield* worley(24,.18,detail);
  const spread=a=>{let lo=9,hi=-9;for(const v of a){if(v<lo)lo=v;if(v>hi)hi=v;}return v=>(v-lo)/(hi-lo);};
  // Cân bằng phân bố về đều 0..1: ngưỡng cắt mây khi đó đúng bằng tỉ lệ trời bị che
  const equalize=a=>{
    const norm=spread(a),bins=2048,h=new Uint32Array(bins),cdf=new Float32Array(bins);
    for(const v of a)h[Math.min(bins-1,norm(v)*bins|0)]++;
    let sum=0;for(let i=0;i<bins;i++){sum+=h[i];cdf[i]=sum/count;}
    return v=>cdf[Math.min(bins-1,norm(v)*bins|0)];
  };
  const nv=spread(value),nl=spread(low),puff=new Float32Array(count),bytes=new Uint8Array(count*2);
  // remap(v, w-1, 1): chỗ có cụm Worley thì phồng lên, khe giữa các cụm thì lõm xuống
  for(let i=0;i<count;i++){const w=(nl(low[i])-1)*.80;puff[i]=(nv(value[i])-w)/(1-w);}
  const np=equalize(puff),nd=equalize(detail);
  for(let i=0;i<count;i++){bytes[i*2]=Math.round(255*np(puff[i]));bytes[i*2+1]=Math.round(255*nd(detail[i]));}
  return bytes;
}

if(typeof WorkerGlobalScope!=='undefined' && globalThis instanceof WorkerGlobalScope){
  const job=cloudBytes();
  let step;do step=job.next();while(!step.done);
  postMessage(step.value,[step.value.buffer]);
  close();
}
