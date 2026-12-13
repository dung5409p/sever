export const huntRoomId = 'main_f0_1';
export const huntItems = {
  lighter:{name:'Bật lửa',asset:'/hunt-lighter.svg'},
  paper:{name:'Giấy nhóm lửa',asset:'/hunt-paper.svg'},
  book:{name:'Sổ đầu bài',asset:'/hunt-book.svg'}
};
export const sportCourts = {
  badminton:{name:'Cầu lông',x:-16.5,z:-51,width:6.2,length:7.2,net:1.56,rest:.16,reach:2.25},
  volleyball:{name:'Bóng chuyền',x:0,z:-52,width:7.2,length:7.9,net:2.35,rest:.28,reach:2.55}
};

export function sportSide(court, player){
  if(!player || (player.y??0)>1.85 || Math.abs(player.x-court.x)>court.width+.35 ||
     Math.abs(player.z-court.z)>court.length+.5)return -1;
  return player.z<court.z?0:1;
}

export function rallyPoint(shot, now){
  const t=Math.max(0,Math.min(1,(now-shot.start)/shot.duration));
  return {
    x:shot.x+(shot.toX-shot.x)*t,
    y:shot.y+(shot.toY-shot.y)*t+shot.arc*4*t*(1-t),
    z:shot.z+(shot.toZ-shot.z)*t
  };
}
