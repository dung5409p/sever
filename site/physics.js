// Swept movement prevents fast frames or a sprint from skipping thin barriers.
export function sweepMove(player,dx,dz,canEnter,assisted=false){
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.14));
  dx/=steps;dz/=steps;
  let blockedX=false,blockedZ=false;
  for(let i=0;i<steps;i++){
    const {x,z,y}=player;
    if(canEnter(x+dx,z+dz,y)){
      player.x=x+dx;player.z=z+dz;continue;
    }
    if(assisted)return {blockedX:true,blockedZ:true};
    if(dx && canEnter(x+dx,z,y))player.x=x+dx;
    else if(dx)blockedX=true;
    if(dz && canEnter(player.x,z+dz,y))player.z=z+dz;
    else if(dz)blockedZ=true;
  }
  return {blockedX,blockedZ};
}

export const wheelieDuration=1.35;
export function wheelieLift(remaining){
  if(remaining<=0||remaining>wheelieDuration)return 0;
  const elapsed=wheelieDuration-remaining;
  const blend=Math.min(1,elapsed/.24,remaining/.35);
  return blend*blend*(3-2*blend);
}

export function groundTraction(x,z,rain,bike,indoors,y){
  if(!rain||indoors||y>1.2)return bike?.92:1;
  const paving=Math.abs(x)<25 && z>-18.55 && z<25;
  const grass=x<-39 && z>-16 && z<22;
  return bike?(paving?.53:grass?.60:.69):paving?.70:grass?.76:.86;
}
