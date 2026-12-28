export const huntRoomId = 'a_f0_4';   // lớp 12A2
export const huntItems = {
  lighter:{name:'Bật lửa',asset:'/assets/icons/lighter.webp'},
  paper:{name:'Giấy nhóm lửa',asset:'/assets/icons/paper.webp'},
  book:{name:'Sổ đầu bài',asset:'/assets/icons/book.webp'}
};
// axis: trục đánh qua lại ('z' bắc - nam, 'x' tây - đông). width: nửa bề ngang, length: nửa chiều dài phần chơi được
export const sportCourts = {
  badminton:{name:'Cầu lông',x:-28.8,z:-30,axis:'z',width:3.7,length:7.0,net:1.56,rest:.06,reach:2.25,ends:['Bắc','Nam']},
  volleyball:{name:'Bóng chuyền',x:-5,z:-107,axis:'x',width:4.9,length:9.0,net:2.35,rest:.155,reach:2.55,ends:['Tây','Đông']}
};
// Tọa độ trong sân: along dọc hướng đánh, across ngang sân
export const courtLocal = (court, p) => court.axis === 'x' ? {along:p.x-court.x, across:p.z-court.z} : {along:p.z-court.z, across:p.x-court.x};
export const courtWorld = (court, along, across) => court.axis === 'x' ? {x:court.x+along, z:court.z+across} : {x:court.x+across, z:court.z+along};

export function sportSide(court, player){
  if(!player || (player.y??0)>1.85)return -1;
  const {along,across}=courtLocal(court,player);
  if(Math.abs(across)>court.width+.35 || Math.abs(along)>court.length+.5)return -1;
  return along<0?0:1;
}

export function rallyPoint(shot, now){
  const t=Math.max(0,Math.min(1,(now-shot.start)/shot.duration));
  return {
    x:shot.x+(shot.toX-shot.x)*t,
    y:shot.y+(shot.toY-shot.y)*t+shot.arc*4*t*(1-t),
    z:shot.z+(shot.toZ-shot.z)*t
  };
}
