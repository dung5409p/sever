// =============================================================================
// CAMPUS DATA, 42 ENTERABLE CLASSROOMS, 5 MULTI-FLOOR STAIRCASES & COLLISION
// Trường THPT Nguyễn Trãi (4 tòa nhà · 4 tầng · 2 dãy x 6 bàn 4 chỗ / lớp)
// =============================================================================

export const FLOOR_H = 3.6;
export const MAP_BOUNDS = {minX:-65.5, maxX:65.5, minZ:-66.0, maxZ:50.5};

// 3 quầy ăn Căng tin áp lưng khối giữa dãy nhà chính
export const stalls = [
  {x:-6.0, z:-34.8, counterZ:-33.5, name:'Bánh mì', color:0xe9ae58},
  {x: 0.0, z:-34.8, counterZ:-33.5, name:'Cơm gà',  color:0xf5cb76},
  {x: 6.0, z:-34.8, counterZ:-33.5, name:'Trà đào', color:0xdc8547}
];

export const mailSpot  = {x:23.2, z:4.0, y:0};
export const tableSpot = {x:-15.0, z:-36.2, y:0};

export const canteenTables = [[-15.0,-35.2],[-15.0,-38.8],[15.0,-35.2],[15.0,-38.8]];
export const yardTrees = [
  [-20.5, 16.0], [-20.5, 7.0], [-20.5, -2.0], [-21.3,-11.8],
  [ 20.5, 16.0], [ 20.5, 7.0], [ 20.5, -2.0], [ 20.5, -10.0]
];
export const backTrees = [-24,-16,-8,0,8,16,24].map(x=>[x,-41.8]);
export const stageUmbrellas = [[-10.4,-16.2],[10.4,-16.2]];

// -----------------------------------------------------------------------------
// 1. ĐỊNH NGHĨA 42 PHÒNG HỌC (TẤT CẢ ĐỀU VÀO ĐƯỢC, 2 DÃY x 6 BÀN 4 CHỖ + BỤC GIẢNG)
// -----------------------------------------------------------------------------
const mainNames = [
  ['12A3','12A2','12A1','12A7'],
  ['12A6','12A5','12A4','12A8'],
  ['11A3','11A2','11A1','11A4'],
  ['10A3','10A2','10A1','10A4']
];
const leftNames = [
  ['11A5','11A6','11A7'],
  ['11A8','11A9','11A10'],
  ['10A5','10A6','10A7']
];
const rightNames = [
  ['10A8','10A9','10A10'],
  ['10A11','10A12','10A13'],
  ['12A9','12A10','12A11']
];
const rearNames = [
  ['TIN HỌC 1','THƯ VIỆN'],
  ['VẬT LÝ','TIẾNG ANH 1'],
  ['HÓA HỌC','TIẾNG ANH 2'],
  ['SINH HỌC','HỘI TRƯỜNG']
];

export const classrooms = [];
export const benches = []; // Tất cả ghế ngồi được: {x, y, z, yaw, floor, kind}
export const floorBlockers = [[], [], [], []]; // Phân vùng va chạm theo từng tầng (siêu nhanh!)
export const staircases = []; // 5 cầu thang chữ U đi lên xuống mượt các tầng
export const floorSlabs = []; // Các tấm sàn tầng 2-4 (hành lang, lớp học, chiếu nghỉ, cầu nối)

// Thêm ghế ngoài trời tầng 1 (sân chính, căng tin, khán đài sân bóng, sân sau)
for(const b of [
  {x:-6.8, z: 16.5, yaw: Math.PI/2}, {x: 6.8, z: 16.5, yaw:-Math.PI/2},
  {x:-18.5,z: 11.5, yaw: Math.PI/2}, {x:-18.5,z:  2.5, yaw: Math.PI/2},
  {x: 18.5,z: 11.5, yaw:-Math.PI/2}, {x: 18.5,z: -6.0, yaw:-Math.PI/2},
  {x:-37.2,z: -4.0, yaw:-Math.PI/2}, {x:-37.2,z:  3.0, yaw:-Math.PI/2}, {x:-37.2,z: 10.0, yaw:-Math.PI/2},
  {x:-27.5,z:-51.0, yaw: Math.PI/2}, {x: 29.0,z:-51.0, yaw:-Math.PI/2}
]) benches.push({...b, y:0, floor:0, kind:'outdoor'});



for(const [tx, tz] of canteenTables){
  benches.push({x:tx, y:0, z:tz-0.95, yaw:0,       floor:0, kind:'canteen'});
  benches.push({x:tx, y:0, z:tz+0.95, yaw:Math.PI, floor:0, kind:'canteen'});
}

// Helper tạo một phòng học chuẩn kích thước 10.6m x 6.4m (2 dãy x 6 bàn 4 chỗ + bục giảng + bàn GV)
function registerRoom({id, name, building, floor, orient, x1, x2, z1, z2, doorCenter}){
  // orient:
  // 'X'  -> dài theo trục X (Dãy chính, cửa ở mặt +Z = z2, bảng/bục giảng ở đầu +X = x2)
  // 'ZL' -> dài theo trục Z (Cánh trái, cửa ở mặt +X = x2, bảng/bục giảng ở đầu -Z = z1)
  // 'ZR' -> dài theo trục Z (Cánh phải & Tòa sau-phải, cửa ở mặt -X = x1, bảng/bục giảng ở đầu -Z = z1)
  const y = floor * FLOOR_H;
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const wX = x2 - x1, wZ = z2 - z1;
  const wallT = 0.24;
  const doorHalf = 0.95; // Cửa rộng 1.9m rất dễ đi vào
  const fb = floorBlockers[floor];

  // Tường bao 4 mặt (chừa ô cửa mở thật!)
  if(orient === 'X'){
    // Tường Bắc (z1), Tây (x1), Đông (x2)
    fb.push([cx, z1 + wallT/2, wX/2, wallT/2]);
    fb.push([x1 + wallT/2, cz, wallT/2, wZ/2]);
    fb.push([x2 - wallT/2, cz, wallT/2, wZ/2]);
    // Tường Nam (z2) chừa cửa tại doorCenter
    const dl = doorCenter - doorHalf, dr = doorCenter + doorHalf;
    if(dl - x1 > 0.1) fb.push([(x1 + dl)/2, z2 - wallT/2, (dl - x1)/2, wallT/2]);
    if(x2 - dr > 0.1) fb.push([(dr + x2)/2, z2 - wallT/2, (x2 - dr)/2, wallT/2]);
  } else if(orient === 'ZL'){
    // Cửa ở mặt Đông (x2)
    fb.push([x1 + wallT/2, cz, wallT/2, wZ/2]);
    fb.push([cx, z1 + wallT/2, wX/2, wallT/2]);
    fb.push([cx, z2 - wallT/2, wX/2, wallT/2]);
    const dl = doorCenter - doorHalf, dr = doorCenter + doorHalf;
    if(dl - z1 > 0.1) fb.push([x2 - wallT/2, (z1 + dl)/2, wallT/2, (dl - z1)/2]);
    if(z2 - dr > 0.1) fb.push([x2 - wallT/2, (dr + z2)/2, wallT/2, (z2 - dr)/2]);
  } else {
    // 'ZR': Cửa ở mặt Tây (x1)
    fb.push([x2 - wallT/2, cz, wallT/2, wZ/2]);
    fb.push([cx, z1 + wallT/2, wX/2, wallT/2]);
    fb.push([cx, z2 - wallT/2, wX/2, wallT/2]);
    const dl = doorCenter - doorHalf, dr = doorCenter + doorHalf;
    if(dl - z1 > 0.1) fb.push([x1 + wallT/2, (z1 + dl)/2, wallT/2, (dl - z1)/2]);
    if(z2 - dr > 0.1) fb.push([x1 + wallT/2, (dr + z2)/2, wallT/2, (z2 - dr)/2]);
  }

  // Nội thất chuẩn yêu cầu:
  // - 2 dãy bàn ghế học sinh, mỗi dãy 6 bàn 4 chỗ (= 12 bàn, 48 chỗ ngồi)
  // - 1 bục giảng giáo viên nâng cao 0.22m + 1 bàn giáo viên & ghế GV trên bục giảng
  const desks = [];
  let podium, teacherDesk, teacherChair, board, entry, spawn;

  if(orient === 'X'){
    // Học sinh quay mặt hướng Đông (+X, yaw = Math.PI/2) nhìn về bảng ở x2
    const podiumX = x2 - 1.15;
    podium = {x:podiumX, z:cz, wX:1.75, wZ:wZ - 0.9, h:0.22};
    teacherDesk = {x:podiumX - 0.08, z:cz - 1.35, rotY:Math.PI/2};
    teacherChair = {x:podiumX + 0.45, z:cz - 1.35, yaw:-Math.PI/2};
    board = {x:x2 - 0.27, y:y + 1.95, z:cz, rotY:-Math.PI/2, ax:podiumX - 0.3, az:cz};
    entry = {x:doorCenter, z:z2 + 0.9, y};
    spawn = {x:doorCenter, z:z2 - 1.1, y};
    // Bàn GV blocker nhẹ (vẫn đi vòng lên bục viết bảng thoải mái)
    fb.push([teacherDesk.x, teacherDesk.z, 0.30, 0.62]);
    benches.push({x:teacherChair.x, y:y + 0.22, z:teacherChair.z, yaw:teacherChair.yaw, floor, kind:'teacher',roomId:id});

    // 2 dãy dọc theo X (colZ = cz - 1.68 và cz + 1.68), 6 bàn mỗi dãy
    const colOffsets = [-1.68, 1.68];
    const rowStart = x1 + 1.05;
    const rowStep = 1.24;
    for(const dz of colOffsets){
      for(let r = 0; r < 6; r++){
        const dx = rowStart + r * rowStep;
        const bx = dx - 0.46; // Ghế băng phía sau bàn
        desks.push({dx, dz:cz + dz, bx, bz:cz + dz, rotY:Math.PI/2});
        // Blocker mặt bàn gọn để học sinh đi dọc lối giữa & lối cửa vào từng dãy
        fb.push([dx, cz + dz, 0.20, 1.02]);
        // 4 vị trí ngồi chuẩn 4 chỗ trên mỗi băng ghế!
        for(const s of [-0.78, -0.26, 0.26, 0.78]){
          benches.push({x:bx, y, z:cz + dz + s, yaw:Math.PI/2, floor, kind:'desk',roomId:id});
        }
      }
    }
  } else {
    // 'ZL' & 'ZR': phòng dài theo trục Z, bảng & bục giảng ở đầu Bắc (z1), học sinh quay mặt hướng Bắc (-Z, yaw = Math.PI)
    const podiumZ = z1 + 1.15;
    podium = {x:cx, z:podiumZ, wX:wX - 0.9, wZ:1.75, h:0.22};
    const tdSide = orient === 'ZL' ? -1.35 : 1.35;
    teacherDesk = {x:cx + tdSide, z:podiumZ + 0.08, rotY:Math.PI};
    teacherChair = {x:cx + tdSide, z:podiumZ - 0.45, yaw:0};
    board = {x:cx, y:y + 1.95, z:z1 + 0.27, rotY:0, ax:cx, az:podiumZ + 0.3};
    entry = orient === 'ZL' ? {x:x2 + 0.9, z:doorCenter, y} : {x:x1 - 0.9, z:doorCenter, y};
    spawn = orient === 'ZL' ? {x:x2 - 1.1, z:doorCenter, y} : {x:x1 + 1.1, z:doorCenter, y};
    fb.push([teacherDesk.x, teacherDesk.z, 0.62, 0.30]);
    benches.push({x:teacherChair.x, y:y + 0.22, z:teacherChair.z, yaw:teacherChair.yaw, floor, kind:'teacher',roomId:id});

    const colOffsets = [-1.68, 1.68];
    const rowStart = z2 - 1.05;
    const rowStep = -1.24;
    for(const dx of colOffsets){
      for(let r = 0; r < 6; r++){
        const dz = rowStart + r * rowStep;
        const bz = dz + 0.46; // Ghế băng phía sau bàn (hướng +Z)
        desks.push({dx:cx + dx, dz, bx:cx + dx, bz, rotY:Math.PI});
        fb.push([cx + dx, dz, 1.02, 0.20]);
        for(const s of [-0.78, -0.26, 0.26, 0.78]){
          benches.push({x:cx + dx + s, y, z:bz, yaw:Math.PI, floor, kind:'desk',roomId:id});
        }
      }
    }
  }

  classrooms.push({
    id, name, building, floor, orient, y,
    x1, x2, z1, z2, cx, cz, doorCenter,
    podium, teacherDesk, teacherChair, board, desks, entry, spawn,
    boardText: 'Chào mừng đến ' + name + '! Bấm E để viết phấn lên bảng.'
  });
}

// --- A. DÃY NHÀ CHÍNH (4 tầng × 4 lớp = 16 phòng) ---
const mainSlots = [
  {x1:-26.0, x2:-15.2, door:-16.6},
  {x1:-10.8, x2:  0.0, door: -1.6},
  {x1:  0.0, x2: 10.8, door:  1.6},
  {x1: 15.2, x2: 26.0, door: 16.87}
];
for(let f = 0; f < 4; f++){
  mainSlots.forEach((slot, idx)=>{
    const nm = mainNames[f][idx];
    registerRoom({
      id:`main_f${f}_${idx}`, name:'LỚP ' + nm, building:'main', floor:f, orient:'X',
      x1:slot.x1, x2:slot.x2, z1:-28.6, z2:-22.2, doorCenter:slot.door
    });
  });
  if(f > 0){
    // Sàn dãy chính tầng 2-4 (kín 100% khe 1.4m bên cạnh cầu thang, chỉ chừa đúng lỗ lên xuống cầu thang!)
    floorSlabs.push({building:'main', floor:f, y:f*FLOOR_H, x1:-26.2, x2:26.2, z1:-22.2, z2:-19.6}); // Hành lang trước
    floorSlabs.push({building:'main', floor:f, y:f*FLOOR_H, x1:-26.2, x2:-15.0, z1:-28.8, z2:-22.2});
    floorSlabs.push({building:'main', floor:f, y:f*FLOOR_H, x1:-12.2, x2: 12.2, z1:-28.8, z2:-22.2});
    floorSlabs.push({building:'main', floor:f, y:f*FLOOR_H, x1: 15.0, x2: 26.2, z1:-28.8, z2:-22.2});
    // Lan can hành lang mặt trước (chặn không rơi xuống sân!)
    floorBlockers[f].push([0, -19.65, 26.2, 0.18]);
    // Tường chắn hông 2 đầu hành lang trên tầng 4 (tầng 2-3 thông sang dãy cánh trái/phải!)
    if(f === 3){
      floorBlockers[f].push([-26.15, -20.9, 0.18, 1.4]);
      floorBlockers[f].push([ 26.15, -20.9, 0.18, 1.4]);
    }
    // Tường sau hố cầu thang kín hoàn toàn (z = -28.6) + thành chắn bên cạnh vế thang
    floorBlockers[f].push([-13.0, -28.65, 2.2, 0.18]);
    floorBlockers[f].push([ 13.0, -28.65, 2.2, 0.18]);
    floorBlockers[f].push([-12.18, -25.4, 0.12, 3.1]);
    floorBlockers[f].push([ 12.18, -25.4, 0.12, 3.1]);
  }
}

// --- B. DÃY CÁNH TRÁI (3 tầng × 3 lớp = 9 phòng) ---
const wingSlots = [
  {z1:-15.0, z2: -4.2, door:-12.8},
  {z1: -4.2, z2:  6.6, door: -2.0},
  {z1: 10.6, z2: 21.4, door: 12.8}
];
for(let f = 0; f < 3; f++){
  wingSlots.forEach((slot, idx)=>{
    const nm = leftNames[f][idx];
    registerRoom({
      id:`left_f${f}_${idx}`, name:'LỚP ' + nm, building:'left', floor:f, orient:'ZL',
      x1:-34.4, x2:-28.0, z1:slot.z1, z2:slot.z2, doorCenter:slot.door
    });
  });
  if(f > 0){
    // Hành lang cánh trái nối thẳng lên góc hành lang Dãy chính!
    floorSlabs.push({building:'left', floor:f, y:f*FLOOR_H, x1:-28.0, x2:-25.4, z1:-22.2, z2:21.6});
    floorSlabs.push({building:'left', floor:f, y:f*FLOOR_H, x1:-34.6, x2:-28.0, z1:-15.2, z2: 6.8});
    floorSlabs.push({building:'left', floor:f, y:f*FLOOR_H, x1:-34.6, x2:-28.0, z1: 10.4, z2:21.6});
    // Lan can mặt sân + đầu Nam
    floorBlockers[f].push([-25.45, 1.1, 0.18, 20.6]);
    floorBlockers[f].push([-26.7, 21.55, 1.4, 0.18]);
    floorBlockers[f].push([-28.0, -17.4, 0.18, 2.3]);
    floorBlockers[f].push([-34.45, 8.6, 0.18, 2.1]); // Tường ngoài hố cầu thang
  }
}

// --- C. DÃY CÁNH PHẢI (3 tầng × 3 lớp = 9 phòng) ---
for(let f = 0; f < 3; f++){
  wingSlots.forEach((slot, idx)=>{
    const nm = rightNames[f][idx];
    registerRoom({
      id:`right_f${f}_${idx}`, name:'LỚP ' + nm, building:'right', floor:f, orient:'ZR',
      x1:28.0, x2:34.4, z1:slot.z1, z2:slot.z2, doorCenter:slot.door
    });
  });
  if(f > 0){
    // Hành lang cánh phải nối lên góc hành lang Dãy chính & Cầu nối sang Tòa sau-phải!
    floorSlabs.push({building:'right', floor:f, y:f*FLOOR_H, x1:25.4, x2:28.0, z1:-22.2, z2:21.6});
    floorSlabs.push({building:'right', floor:f, y:f*FLOOR_H, x1:28.0, x2:34.6, z1:-15.2, z2: 6.8});
    floorSlabs.push({building:'right', floor:f, y:f*FLOOR_H, x1:28.0, x2:34.6, z1: 10.4, z2:21.6});
    // Cầu nối tầng 2 & tầng 3 sang Tòa 4 tầng sau-phải (x: 28..38, z: -19.8..-15.2)
    floorSlabs.push({building:'right', floor:f, y:f*FLOOR_H, x1:28.0, x2:38.2, z1:-20.6, z2:-15.4});
    // Lan can mặt sân + đầu Nam + thành cầu nối
    floorBlockers[f].push([25.45, 1.1, 0.18, 20.6]);
    floorBlockers[f].push([26.7, 21.55, 1.4, 0.18]);
    floorBlockers[f].push([33.1, -15.35, 5.1, 0.18]);
    floorBlockers[f].push([33.1, -20.65, 5.1, 0.18]);
    floorBlockers[f].push([34.45, 8.6, 0.18, 2.1]);
  }
}

// --- D. TÒA 4 TẦNG SAU-PHẢI (4 tầng × 2 phòng = 8 phòng) ---
const rearSlots = [
  {z1:-46.4, z2:-35.6, door:-37.4},
  {z1:-31.6, z2:-20.8, door:-22.6}
];
for(let f = 0; f < 4; f++){
  rearSlots.forEach((slot, idx)=>{
    const nm = rearNames[f][idx];
    registerRoom({
      id:`rear_f${f}_${idx}`, name:nm, building:'rear', floor:f, orient:'ZR',
      x1:40.4, x2:46.8, z1:slot.z1, z2:slot.z2, doorCenter:slot.door
    });
  });
  if(f > 0){
    floorSlabs.push({building:'rear', floor:f, y:f*FLOOR_H, x1:37.8, x2:40.4, z1:-46.6, z2:-15.4});
    floorSlabs.push({building:'rear', floor:f, y:f*FLOOR_H, x1:40.4, x2:47.0, z1:-46.6, z2:-35.4});
    floorSlabs.push({building:'rear', floor:f, y:f*FLOOR_H, x1:40.4, x2:47.0, z1:-31.8, z2:-20.6});
    // Lan can hành lang Tây (chừa lối thông cầu nối z:-20.4..-15.6 ở tầng 2-3)
    if(f === 1 || f === 2){
      floorBlockers[f].push([37.85, -33.5, 0.18, 13.0]);
    } else {
      floorBlockers[f].push([37.85, -31.0, 0.18, 15.6]);
    }
    floorBlockers[f].push([39.1, -46.55, 1.4, 0.18]);
    floorBlockers[f].push([39.1, -15.45, 1.4, 0.18]);
    floorBlockers[f].push([40.42, -18.1, 0.16, 2.7]);
    floorBlockers[f].push([46.85, -33.6, 0.18, 2.1]);
  }
}

// -----------------------------------------------------------------------------
// 2. 5 HỆ THỐNG CẦU THANG CHỮ U THỰC TẾ (ĐI LÊN / XUỐNG MƯỢT TẦNG 1 <-> 2 <-> 3 <-> 4)
// -----------------------------------------------------------------------------
function addStaircase({id, building, floors, axis, x1, x2, z1, z2, entrySide}){
  // axis = 'Z': cầu thang Dãy chính (cửa vào ở z2 = -22.2, chiếu nghỉ ở z1 = -28.4)
  //   - Vế 1 (lên nửa tầng): nửa trái (x1..xm), đi từ z2 -> z_land
  //   - Chiếu nghỉ: z1..z_land (cả chiều rộng x1..x2)
  //   - Vế 2 (lên nửa tầng tiếp): nửa phải (xm..x2), đi từ z_land -> z2
  // axis = 'X': cầu thang Cánh trái (entrySide='+X') hoặc Cánh phải / Tòa sau (entrySide='-X')
  staircases.push({id, building, floors, axis, x1, x2, z1, z2, entrySide});
  // Thêm tay vịn chắn giữa 2 vế thang để người chơi không nhảy ngang sai vế
  for(let f = 0; f < floors - 1; f++){
    if(axis === 'Z'){
      const xm = (x1 + x2) / 2;
      floorBlockers[f].push([xm, (z2 + (z1 + 1.5))/2, 0.08, (z2 - (z1 + 1.5))/2 - 0.15]);
    } else {
      const zm = (z1 + z2) / 2;
      const sx1 = entrySide === '+X' ? x1 + 1.5 : x1 + 0.15;
      const sx2 = entrySide === '+X' ? x2 - 0.15 : x2 - 1.5;
      floorBlockers[f].push([(sx1 + sx2)/2, zm, (sx2 - sx1)/2, 0.08]);
    }
  }
}

// Cầu thang Tây & Đông Dãy chính (tầng 1 -> 4; chừa hẳn lối đi rộng 1.4m bên cạnh ở tầng 1 ra Căng tin!)
addStaircase({id:'stair_main_w', building:'main', floors:4, axis:'Z', x1:-15.0, x2:-12.2, z1:-28.4, z2:-22.2, entrySide:'+Z'});
addStaircase({id:'stair_main_e', building:'main', floors:4, axis:'Z', x1: 12.2, x2: 15.0, z1:-28.4, z2:-22.2, entrySide:'+Z'});
// Cầu thang Cánh trái (tầng 1 -> 3)
addStaircase({id:'stair_left',  building:'left',  floors:3, axis:'X', x1:-34.2, x2:-28.0, z1:  6.8, z2: 10.4, entrySide:'+X'});
// Cầu thang Cánh phải (tầng 1 -> 3)
addStaircase({id:'stair_right', building:'right', floors:3, axis:'X', x1: 28.0, x2: 34.2, z1:  6.8, z2: 10.4, entrySide:'-X'});
// Cầu thang Tòa 4 tầng sau-phải (tầng 1 -> 4)
addStaircase({id:'stair_rear',  building:'rear',  floors:4, axis:'X', x1: 40.4, x2: 46.6, z1:-35.4, z2:-31.8, entrySide:'-X'});

// -----------------------------------------------------------------------------
// 3. VẬT CẢN TẦNG 1 NGOÀI TRỜI (CỔNG, TƯỜNG RÀO, TƯỢNG ĐÀI, SÂN KHẤU, CĂNG TIN, LÁN XE, CÂY)
// -----------------------------------------------------------------------------
export const memorialLayout={x:-16,z:-14.8,width:5.6,depth:4.9,stepRun:.40,stepHeight:.16};
export const parkingGate={left:35.05,right:39.95,z:37.65,slide:5.18,halfDepth:.075};
const f0 = floorBlockers[0];
for(const b of [
  // Tường kín sau các hố cầu thang tầng 1 (chừa lối thông Căng tin x:-12.2..-10.8 và x:10.8..12.2!)
  [-13.7, -28.65, 1.5, 0.18],
  [ 13.7, -28.65, 1.5, 0.18],
  [-34.45,  8.6,  0.18, 2.1],
  [ 34.45,  8.6,  0.18, 2.1],
  [ 46.85, -33.6, 0.18, 2.1],
  [-40.7,  38.0, 25.3,  0.45], // Tường rào trái (tới x = -15.4)
  [-14.8,  38.0,  0.65, 0.65], // Trụ tròn ngoài cùng bên trái
  [-11.5,  37.6,  2.3,  1.85], // Phòng bảo vệ (chừa lối đi bộ x:-9.0..-7.2!)
  [ -6.3,  38.0,  0.78, 0.78], // Trụ tròn lớn trái (có quả cầu đèn đỉnh)
  [  6.3,  38.0,  0.78, 0.78], // Trụ tròn lớn phải
  [  9.35, 38.2,  2.0,  0.52], // Biển đá tên trường THPT Nguyễn Trãi
  [ 22.1,  38.0, 10.9,  0.45], // Tường rào phải (x: 11.2 .. 33.0)
  [ 54.1,  38.0, 11.9,  0.21],
  [ 33.925, 38.0, 1.125, .21],
  [ 41.075, 38.0, 1.125, .21],
  ...[parkingGate.left,parkingGate.right].map(x=>[x,38,.22,.25]),
  [0.0, 9.6, 1.48, 1.48],     // Tháp đồng hồ chồng sách THPT Nguyễn Trãi
  [-2.45, 11.4, 0.65, 0.65], // Cây tùng tháp trái tháp đồng hồ
  [ 2.45, 11.4, 0.65, 0.65], // Cây tùng tháp phải tháp đồng hồ
  [-15.5, 40.8, 0.35, 0.35], // Cột đèn 5 bóng trái cổng
  [ 12.2, 40.8, 0.35, 0.35], // Cột đèn 5 bóng phải cổng
  [-16.0,-15.67,1.09,1.0], // Bệ tượng, bàn hương và các cạnh có dây xích.
  [-16.0,-13.70,.27,.27],
  [-18.55,-14.75,.09,2.17],[-16,-16.93,2.55,.09],
  [-13.45,-16.45,.09,.52],[-13.45,-13.10,.09,.55],
  [-18.10,-12.57,.46,.09],[-13.9,-12.57,.46,.09],
  [  0.0, -19.25, 7.1,  0.3 ],// Sân khấu lễ đài
  [ -7.15,-17.2,  0.22, 2.0 ],
  [  7.15,-17.2,  0.22, 2.0 ],
  [  0.0, -17.1,  0.42, 0.28],
  [ 25.1,   4.0,  0.55, 0.72],// Hộp thư Confession
  [  0.0, -31.8,  9.2,  1.85],// Căng tin 1 tầng áp lưng khối giữa
  ...canteenTables.map(([tx,tz])=>[tx, tz, 1.35, 0.55]),
  [ 56.8,   7.0,  5.6,  16.5],// Dãy xe đậu lán xe
  [ 44.1,   8.0,  0.65, 0.65],// Trạm xe đạp
  [-51.0, -16.9,  3.5,  0.25],// Lưới khung thành sân bóng
  [-51.0,  22.9,  3.5,  0.25],
  [ 18.5, -60.6,  0.65, 0.65],// Trụ cột bóng rổ
  ...yardTrees.map(([x,z])=>[x,z,0.75,0.75]),
  ...backTrees.map(([x,z])=>[x,z,0.65,0.65]),
  ...stageUmbrellas.map(([x,z])=>[x,z,0.72,0.72])
]) f0.push(b);

// -----------------------------------------------------------------------------
// 4. ĐIỂM ĐIỀU HƯỚNG NHANH & ĐIỂM TƯƠNG TÁC
// -----------------------------------------------------------------------------
export const campusSpots = {
  gate:      {x:  0.0, z: 34.0, y:0, name:'Cổng trường'},
  yard:      {x:  0.0, z:  5.0, y:0, name:'Sân chính'},
  memorial:  {x:-16.0, z:-10.85, y:0, name:'Tượng đài'},
  stage:     {x:  0.0, z:-16.0, y:0.72, name:'Sân khấu'},
  classroom: {...classrooms[0].spawn, name:classrooms[0].name},
  stairs:    {x: 13.0, z:-21.0, y:0, name:'Cầu thang'},
  canteen:   {x:  0.0, z:-35.5, y:0, name:'Căng tin'},
  badminton: {x:-16.5, z:-47.5, y:0, name:'Sân cầu lông'},
  volleyball:{x:  0.0, z:-47.5, y:0, name:'Sân bóng chuyền'},
  basketball:{x: 18.5, z:-50.5, y:0, name:'Sân bóng rổ'},
  parking:   {x: 41.2, z:  8.0, y:0, name:'Lán xe'},
  field:     {x:-47.0, z:  3.0, y:0, name:'Sân bóng đá'},
};

export const worldActions = [
  {id:'gate',      x: -4.8, z: 35.8, y:0,    r:3.0, area:'Cổng chính',           label:'Đóng / Mở cổng xếp inox'},
  {id:'guard',     x: -8.2, z: 35.2, y:0,    r:2.4, area:'Phòng bảo vệ',         label:'Hỏi bác bảo vệ'},
  {id:'clock',     x:  0.0, z: 11.8, y:0,    r:2.6, area:'Tháp Đồng Hồ',         label:'Đọc danh ngôn & Xem giờ'},
  {id:'incense',   x:-16.0, z:-12.8, y:0.48, r:2.2, area:'Tượng đài Nguyễn Trãi',label:'Dâng hương tưởng niệm'},
  {id:'parkingGate',x:(parkingGate.left+parkingGate.right)/2,z:parkingGate.z,y:0,r:3.5,area:'Cổng lán xe',label:'Kéo cổng lán xe'},
  {id:'bike',      x: 42.2, z:  8.0, y:0,    r:2.6, area:'Lán xe học sinh',      label:'Lấy / Gửi xe đạp'},
  {id:'ballReset', x:-39.2, z:  3.0, y:0,    r:2.5, area:'Sân bóng đá',          label:'Đặt bóng về giữa sân'}
];

let gateClosed = false;
export function isGateClosed(){ return gateClosed; }
export function setGateClosed(closed){ gateClosed = !!closed; }

let parkingGateX=0;
export function setParkingGateOffset(offset){
  parkingGateX=Math.min(parkingGate.slide,Math.max(0,offset));
}
export function parkingGateBounds(offset=parkingGateX){
  return {x:(parkingGate.left+parkingGate.right)/2+offset,z:parkingGate.z,
    halfX:(parkingGate.right-parkingGate.left)/2,halfZ:parkingGate.halfDepth};
}

// -----------------------------------------------------------------------------
// 5. HÀM TÍNH ĐỘ CAO SÀN, CẦU THANG, BỤC GIẢNG & VA CHẠM ĐA TẦNG
// -----------------------------------------------------------------------------
export function getStairY(st, x, z, curY){
  if(x < st.x1 - 0.1 || x > st.x2 + 0.1 || z < st.z1 - 0.1 || z > st.z2 + 0.1) return null;
  let u = 0, onFirst = true, inLanding = false;
  if(st.axis === 'Z'){
    const landZ = st.z1 + 1.5;
    const xm = (st.x1 + st.x2) / 2;
    inLanding = z <= landZ;
    onFirst = x < xm;
    u = Math.max(0, Math.min(1, (st.z2 - z) / (st.z2 - landZ)));
  } else {
    const zm = (st.z1 + st.z2) / 2;
    onFirst = z < zm;
    if(st.entrySide === '+X'){
      const landX = st.x1 + 1.5;
      inLanding = x <= landX;
      u = Math.max(0, Math.min(1, (st.x2 - x) / (st.x2 - landX)));
    } else {
      const landX = st.x2 - 1.5;
      inLanding = x >= landX;
      u = Math.max(0, Math.min(1, (x - st.x1) / (landX - st.x1)));
    }
  }
  let best = null, bestDiff = 1e9;
  for(let f = 0; f < st.floors - 1; f++){
    const base = f * FLOOR_H;
    const h = inLanding ? base + FLOOR_H * 0.5 : (onFirst ? base + u * FLOOR_H * 0.5 : base + (1 - u * 0.5) * FLOOR_H);
    if(h <= curY + 0.95){
      const diff = Math.abs(h - curY);
      if(diff < bestDiff){ bestDiff = diff; best = h; }
    }
  }
  return best;
}

export function getGroundY(x, z, curY = 0){
  let best = 0;
  // Mặt đất + bậc tam cấp sân khấu & tượng đài (tầng 1)
  if(x >= -7.0 && x <= 7.0 && z >= -19.0 && z <= -13.8){
    best = z <= -15.4 ? 0.72 : ((-13.8 - z) / 1.6) * 0.72;
  }else{
    const m=memorialLayout,dx=x-m.x,dz=z-m.z,rx=m.width/2,rz=m.depth/2;
    if(Math.abs(dx)<=rx && Math.abs(dz)<=rz)best=3*m.stepHeight;
    else{
      const stair=Math.abs(dx-.02)<=1.425&&dz>rz?dz-rz:Math.abs(dz)<=1&&dx>rx?dx-rx:Infinity;
      const tread=Math.floor(stair/m.stepRun);
      if(tread<3)best=(3-tread)*m.stepHeight;
    }
  }

  // Sàn tầng 2-4
  for(let i = 0; i < floorSlabs.length; i++){
    const s = floorSlabs[i];
    if(s.y <= curY + 0.85 && x >= s.x1 && x <= s.x2 && z >= s.z1 && z <= s.z2){
      if(s.y > best) best = s.y;
    }
  }

  // Cầu thang chữ U
  for(let i = 0; i < staircases.length; i++){
    const sy = getStairY(staircases[i], x, z, curY);
    if(sy !== null && sy > best && sy <= curY + 0.95) best = sy;
  }

  // Bục giảng nâng cao 0.22m bên trong 42 phòng học!
  const approxFloor = Math.max(0, Math.min(3, Math.round(best / FLOOR_H)));
  const floorRooms = floorClassrooms[approxFloor];
  for(let i = 0; i < floorRooms.length; i++){
    const rm = floorRooms[i];
    const p = rm.podium;
    if(Math.abs(x - p.x) <= p.wX/2 && Math.abs(z - p.z) <= p.wZ/2){
      const py = rm.y + p.h;
      if(py > best && py <= curY + 0.85) best = py;
    }
  }
  return best;
}

export function floorOfY(y){
  return Math.max(0, Math.min(3, Math.floor((y + 0.9) / FLOOR_H)));
}

export const floorClassrooms = [[], [], [], []];
for(let i = 0; i < classrooms.length; i++){
  const r = classrooms[i];
  if(r.floor >= 0 && r.floor < 4) floorClassrooms[r.floor].push(r);
}

export function findRoomAt(x, z, y = 0){
  const f = floorOfY(y);
  const rooms = floorClassrooms[f];
  for(let i = 0; i < rooms.length; i++){
    const r = rooms[i];
    if(x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2) return r;
  }
  return null;
}

export const seatProfile={
  outdoor:{height:.535,forward:.055},
  canteen:{height:.53,forward:.025},
  desk:{height:.485,forward:.025},
  teacher:{height:.52,forward:.055}
};
const seatRange=1.28;
const seatIntKey=(x,z)=>(Math.round(x*100)+10000)*32768+(Math.round(z*100)+10000);
export const floorBenches=[[],[],[],[]];
const floorOutdoorSeats=[[],[],[],[]];
const floorOccupiedSeats=[new Map(),new Map(),new Map(),new Map()];
const classroomSeats=new Map(classrooms.map(room=>[room.id,[]]));
for(let i=0;i<benches.length;i++){
  const seat=benches[i];
  const f=seat.floor;
  if(f>=0&&f<4){
    floorBenches[f].push(seat);
    floorOccupiedSeats[f].set(seatIntKey(seat.x,seat.z),seat);
    if(!seat.roomId)floorOutdoorSeats[f].push(seat);
  }
  if(seat.roomId)classroomSeats.get(seat.roomId)?.push(seat);
}
export function findOccupiedSeat(x,z,y){
  return floorOccupiedSeats[floorOfY(y)].get(seatIntKey(x,z))??null;
}

export function canReachSeat(player,seat){
  if(!seat||seat.floor!==floorOfY(player.y)||
    (seat.roomId??null)!==(findRoomAt(player.x,player.z,player.y)?.id??null))return false;
  const dx=player.x-seat.x,dz=player.z-seat.z,distance=Math.hypot(dx,dz);
  if(distance>seatRange || Math.abs(player.y-getGroundY(player.x,player.z,player.y))>.14)return false;
  const forward=dx*Math.sin(seat.yaw)+dz*Math.cos(seat.yaw);
  if(seat.kind==='outdoor'&&forward<-.14)return false;
  if(seat.kind==='teacher'&&forward>.12)return false;
  // Check the approach up to the space next to the seat. Desks can cover its edge.
  const clearance=seat.kind==='teacher' ? .85 : .43;
  for(let offset=distance;offset>clearance;offset-=.10){
    const ratio=offset/distance;
    if(!free(seat.x+dx*ratio,seat.z+dz*ratio,player.y))return false;
  }
  return true;
}

export function findReachableSeat(player){
  const floor=floorOfY(player.y);
  const room=findRoomAt(player.x,player.z,player.y);
  const seats=room?(classroomSeats.get(room.id)??noBlockers):floorOutdoorSeats[floor];
  let nearest=null,closest=seatRange**2;
  for(let i=0;i<seats.length;i++){
    const seat=seats[i];
    if(seat.floor!==floor)continue;
    const d=(seat.x-player.x)**2+(seat.z-player.z)**2;
    if(d<closest && canReachSeat(player,seat)){nearest=seat;closest=d;}
  }
  return nearest;
}

export function findSeatExit(player,preferred){
  if(preferred&&free(preferred.x,preferred.z,preferred.y))return preferred;
  const seat=findOccupiedSeat(player.x,player.z,player.y);
  if(!seat)return null;
  for(const distance of [.62,.85,1.10]){
    for(const direction of [0,Math.PI/2,-Math.PI/2,Math.PI]){
      const angle=seat.yaw+direction;
      const x=seat.x+Math.sin(angle)*distance,z=seat.z+Math.cos(angle)*distance;
      const y=getGroundY(x,z,seat.y);
      if(free(x,z,y)&&canReachSeat({x,y,z},seat))return {x,y,z};
    }
  }
  return null;
}

// Xác định tòa nhà cần cắt mái / cắt tầng trên khi người chơi đang ở bên trong (chế độ góc nhìn thứ 3)
export function getCutaway(x, z, y = 0){
  const f = floorOfY(y);
  if(x >= -26.2 && x <= 26.2 && z >= -28.8 && z <= -19.5) return {building:'main', floor:f};
  if(x >= -34.6 && x <= -25.3 && z >= -15.2 && z <= 21.6) return {building:'left', floor:f};
  if(x >= 25.3 && x <= 34.6 && z >= -15.2 && z <= 21.6)   return {building:'right', floor:f};
  if(x >= 37.6 && x <= 47.0 && z >= -46.6 && z <= -20.5)  return {building:'rear', floor:f};
  return null;
}

const CELL = 4.0;
const BLOCKER_RADIUS = 0.25;
const cellOf=value=>Math.floor(value/CELL);
const cellKey=(cx,cz)=>(cx+128)*256+(cz+128);
const blockerGrid=floorBlockers.map(blockers=>{
  const grid=new Map();
  const pad=BLOCKER_RADIUS+0.001;
  for(let i=0;i<blockers.length;i++){
    const b=blockers[i];
    const [x,z,w,d]=b;
    const minCx=cellOf(x-w-pad), maxCx=cellOf(x+w+pad);
    const minCz=cellOf(z-d-pad), maxCz=cellOf(z+d+pad);
    for(let cx=minCx;cx<=maxCx;cx++){
      for(let cz=minCz;cz<=maxCz;cz++){
        const key=cellKey(cx,cz);
        let bucket=grid.get(key);
        if(!bucket){
          bucket=[];
          grid.set(key,bucket);
        }
        bucket.push(b);
      }
    }
  }
  return grid;
});
const noBlockers=[];
export function free(x, z, curY = 0){
  if(x < MAP_BOUNDS.minX || x > MAP_BOUNDS.maxX || z < MAP_BOUNDS.minZ || z > MAP_BOUNDS.maxZ) return false;
  const f = floorOfY(curY);
  if(f === 0){
    if(Math.hypot(x, z - 16.5) < 4.95) return false;
    if(gateClosed && Math.abs(x) < 5.75 && Math.abs(z - 38.0) < 0.65) return false;
    const center=(parkingGate.left+parkingGate.right)/2+parkingGateX;
    if(Math.abs(z-parkingGate.z)<=parkingGate.halfDepth+.25 &&
       Math.abs(x-center)<=(parkingGate.right-parkingGate.left)/2+.25)return false;
  }
  // Đang ở giữa chiếu nghỉ cầu thang -> miễn kiểm tra tường chắn tầng để rẽ mượt giữa 2 vế
  for(let i = 0; i < staircases.length; i++){
    const st = staircases[i];
    if(x >= st.x1 + 0.12 && x <= st.x2 - 0.12 && z >= st.z1 + 0.12 && z <= st.z2 - 0.12){
      const inMid = (st.axis === 'Z' && z <= st.z1 + 1.55) ||
                    (st.axis === 'X' && (st.entrySide === '+X' ? x <= st.x1 + 1.55 : x >= st.x2 - 1.55));
      if(inMid) return true;
    }
  }
  const list=blockerGrid[f].get(cellKey(cellOf(x),cellOf(z)))??noBlockers;
  const r = 0.25;
  for(let i = 0; i < list.length; i++){
    const [bx, bz, w, d] = list[i];
    if(Math.abs(x - bx) <= w + r && Math.abs(z - bz) <= d + r) return false;
  }
  // Trên tầng 2-4: đảm bảo không đi hụt ra ngoài khoảng không
  if(f > 0){
    const gy = getGroundY(x, z, curY);
    if(gy < curY - 1.2) return false;
  }
  return true;
}

export function zoneAt(x, z, y = 0){
  const f = floorOfY(y);
  const rm = findRoomAt(x, z, y);
  if(rm) return {id:`f${f}_room`, floor:f, label:`${rm.name} · Tầng ${f + 1}`};
  if(f > 0){
    const bName = x < -24 ? 'Dãy cánh trái' : x > 36 ? 'Tòa nhà sau-phải' : x > 24 ? 'Dãy cánh phải' : 'Dãy nhà chính';
    return {id:`f${f}_hall`, floor:f, label:`Hành lang ${bName} · Tầng ${f + 1}`};
  }
  if(z > 30) return {id:'gate', floor:0, label:'Cổng chính · THPT Nguyễn Trãi'};
  if(x < -34) return {id:'field', floor:0, label:'Sân bóng đá cỏ nhân tạo'};
  if(x > 34.8 && z > -20) return {id:'parking', floor:0, label:'Lán xe học sinh'};
  if(x >= -19.5 && x <= -11.5 && z >= -18.5 && z <= -10.5) return {id:'memorial', floor:0, label:'Tượng đài Nguyễn Trãi'};
  if(x >= -8.0 && x <= 8.0 && z >= -19.6 && z <= -13.6) return {id:'stage', floor:0, label:'Sân khấu lễ đài'};
  if(z <= -29.0 && z >= -40.8 && x >= -24 && x <= 24) return {id:'canteen', floor:0, label:'Căng tin THPT Nguyễn Trãi'};
  if(z < -41.5 && x < -9.5) return {id:'badminton', floor:0, label:'Sân cầu lông (Bấm E chơi)'};
  if(z < -41.5 && x <= 9.5) return {id:'volleyball', floor:0, label:'Sân bóng chuyền (Bấm E chơi)'};
  if(z < -41.5 && x > 9.5) return {id:'basketball', floor:0, label:'Sân bóng rổ (Bấm E ném rổ)'};
  return {id:'yard', floor:0, label:'Sân chính · THPT Nguyễn Trãi'};
}

// A* tìm đường thông minh trên cùng tầng hiện tại
export function route(from, goal){
  const curY = from.y ?? 0;
  const floor=floorOfY(curY);
  const blockers=floorBlockers[floor];
  function hitsBox(a,b,x,z,halfX,halfZ){
    const dx=b.x-a.x,dz=b.z-a.z;
    if(Math.min(a.x,b.x)>x+halfX || Math.max(a.x,b.x)<x-halfX ||
       Math.min(a.z,b.z)>z+halfZ || Math.max(a.z,b.z)<z-halfZ)return false;
    const tx1=dx?(x-halfX-a.x)/dx:-Infinity,tx2=dx?(x+halfX-a.x)/dx:Infinity;
    const tz1=dz?(z-halfZ-a.z)/dz:-Infinity,tz2=dz?(z+halfZ-a.z)/dz:Infinity;
    return Math.max(0,Math.min(tx1,tx2),Math.min(tz1,tz2))<=Math.min(1,Math.max(tx1,tx2),Math.max(tz1,tz2));
  }
  function clear(a,b){
    if(!free(b.x,b.z,curY))return false;
    const sameCell=cellOf(a.x)===cellOf(b.x)&&cellOf(a.z)===cellOf(b.z);
    const nearby=sameCell?blockerGrid[floor].get(cellKey(cellOf(a.x),cellOf(a.z)))??noBlockers:blockers;
    if(nearby.some(([x,z,w,d])=>hitsBox(a,b,x,z,w+0.25,d+0.25)))return false;
    const dx=b.x-a.x,dz=b.z-a.z;
    if(floor===0){
      const length=dx*dx+dz*dz;
      const nearest=length?Math.max(0,Math.min(1,(-a.x*dx+(16.5-a.z)*dz)/length)):0;
      if(Math.hypot(a.x+dx*nearest,a.z+dz*nearest-16.5)<4.95)return false;
      if(gateClosed&&hitsBox(a,b,0,38,5.75,0.65))return false;
      const gate=parkingGateBounds();
      return !hitsBox(a,b,gate.x,gate.z,gate.halfX+.25,gate.halfZ+.25);
    }
    const steps=Math.ceil(Math.hypot(dx,dz)/0.18);
    for(let i=1;i<steps;i++){
      if(!free(a.x+dx*i/steps,a.z+dz*i/steps,curY))return false;
    }
    return true;
  }
  const exact = free(goal.x,goal.z,curY);
  if(exact && clear(from,goal)) return [{x:goal.x,z:goal.z}];
  let gx = Math.round(goal.x), gz = Math.round(goal.z);
  if(!free(gx, gz, curY)){
    let found = null;
    for(let r = 1; r <= 6 && !found; r++){
      for(let dx = -r; dx <= r && !found; dx++){
        for(let dz = -r; dz <= r && !found; dz++){
          if(Math.abs(dx)!==r && Math.abs(dz)!==r) continue;
          if(free(gx+dx, gz+dz, curY)) found = [gx+dx, gz+dz];
        }
      }
    }
    if(!found) return [];
    [gx, gz] = found;
  }
  const sx = Math.round(from.x), sz = Math.round(from.z);
  if(sx === gx && sz === gz) return clear(from,{x:gx,z:gz})?[{x:gx,z:gz}]:[];

  const keyOf = (x,z) => (x + 128) * 256 + (z + 128);
  const startKey = keyOf(sx, sz), goalKey = keyOf(gx, gz);
  const open = [[0, sx, sz]];
  const came = new Map();
  const gScore = new Map([[startKey, 0]]);
  const dirs = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.414],[1,-1,1.414],[-1,1,1.414],[-1,-1,1.414]];

  const push = item => {
    open.push(item);
    let i = open.length - 1;
    while(i > 0){
      const p = (i - 1) >> 1;
      if(open[p][0] <= open[i][0]) break;
      [open[p], open[i]] = [open[i], open[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = open[0], last = open.pop();
    if(open.length){
      open[0] = last;
      let i = 0;
      while(true){
        let l = i*2+1, r = l+1, s = i;
        if(l < open.length && open[l][0] < open[s][0]) s = l;
        if(r < open.length && open[r][0] < open[s][0]) s = r;
        if(s === i) break;
        [open[i], open[s]] = [open[s], open[i]];
        i = s;
      }
    }
    return top;
  };

  let iter = 0;
  while(open.length && iter++ < 6500){
    const [, x, z] = pop();
    const ck = keyOf(x, z);
    if(ck === goalKey){
      const raw = [];
      let cur = ck;
      while(cur !== undefined && cur !== startKey){
        const px = Math.floor(cur / 256) - 128, pz = (cur % 256) - 128;
        raw.push({x:px, z:pz});
        cur = came.get(cur);
      }
      raw.reverse();
      const origin={x:sx,z:sz};
      if(!clear(from,raw[0])){
        if(!free(sx,sz,curY)||!clear(from,origin))return [];
        raw.unshift(origin);
      }
      if(exact && clear(raw.at(-1),goal))raw.push({x:goal.x,z:goal.z});
      const smooth=[];
      let anchor=from;
      for(let i=0;i<raw.length;i++){
        let j=i;
        while(j+1<raw.length && clear(anchor,raw[j+1]))j++;
        anchor=raw[j]; smooth.push(anchor); i=j;
      }
      return smooth;
    }
    const baseG = gScore.get(ck) ?? 1e9;
    for(const [dx, dz, cost] of dirs){
      const nx = x + dx, nz = z + dz;
      if(!clear({x,z},{x:nx,z:nz})) continue;
      if(dx && dz && (!free(x + dx, z, curY) || !free(x, z + dz, curY))) continue;
      const nk = keyOf(nx, nz);
      const ng = baseG + cost;
      if(ng < (gScore.get(nk) ?? 1e9)){
        gScore.set(nk, ng);
        came.set(nk, ck);
        push([ng + Math.hypot(gx - nx, gz - nz), nx, nz]);
      }
    }
  }
  return [];
}
