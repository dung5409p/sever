// =============================================================================
// MẶT BẰNG TRƯỜNG THPT NGUYỄN TRÃI (VŨ THƯ) - TỈ LỆ 1:1
//   Đo từ ảnh vệ tinh, flycam 2023-2025 và video sân sau 3/2026. Trục x sang phải khi nhìn từ cổng, -z vào sâu.
//   Khu nhà học A 4 tầng · B 3 tầng · C 3 tầng · nhà thực hành thí nghiệm · nhà hiệu bộ · nhà học bộ môn 4 tầng
//   42 lớp (10A1-14, 11A1-14, 12A1-14) và các phòng chức năng, phòng nào cũng vào được.
//   Tệp này dùng chung cho máy chủ và trình duyệt: chỉ có số liệu, va chạm và tìm đường.
// =============================================================================

export const FLOOR_H = 3.6;
export const MAP_BOUNDS = {minX:-108.6, maxX:78.6, minZ:-145.4, maxZ:50.5};
const BAY = 4.32, WELL = 3.9;    // một gian (nửa phòng học), một buồng cầu thang

// -----------------------------------------------------------------------------
// 0. MỐC CẢNH QUAN: cổng lùi vào sau hàng rào, đài phun, tháp, sân khấu, tượng đài
// -----------------------------------------------------------------------------
export const fenceZ = 38;                                   // hàng rào mặt đường
export const gate = {x:0, z:26, half:5.75, left:-15.6, right:11.5};
export const fountain = {x:0, z:2, r:4.95};
export const tower = {x:0, z:-4.9};
export const stage = {x:-3.4, half:7, back:-66.1, front:-58.7, step:.40, steps:5, h:.72};
export const memorialLayout = {x:-20.6, z:-56.4, width:5.6, depth:4.9, stepRun:.40, stepHeight:.16};
export const parkingGate = {left:39.9, right:44.8, z:37.65, slide:5.18, halfDepth:.075};
export const brickYard = {x1:-24.4, x2:21.8, z1:-67.4, z2:11.6};
export const backYard = {x1:-29, x2:30.6, z1:-145.2, z2:-78.4};

// Căng tin nằm dưới mái vòm đỏ cạnh nhà bộ môn; quầy quay về phía bắc
export const canteen = {x:59, z:-51.4};                     // độ dời so với bản dựng gốc
export const vault = {x1:47, x2:71.6, z1:-104, z2:-80.4, eave:4.6, rise:3.0};
export const stalls = [[-6, 'Bánh mì', 0xe9ae58], [0, 'Cơm gà', 0xf5cb76], [6, 'Trà đào', 0xdc8547]]
  .map(([x, name, color]) => ({x:x + canteen.x, z:-34.8 + canteen.z, counterZ:-33.5 + canteen.z, name, color}));
export const canteenTables = [[-9.6,-37.0],[-9.6,-40.6],[9.6,-37.0],[9.6,-40.6]].map(([x, z]) => [x + canteen.x, z + canteen.z]);
export const tableSpot = {x:canteenTables[0][0], z:canteenTables[0][1] - 1.2, y:0};
export const mailSpot  = {x:26.4, z:-19.6, y:0};

// Cây hai mép sân: bồn gạch lục giác. Cây đầu dãy trái là cây cổ thụ cạnh tượng đài.
export const yardTrees = [
  [-21.3,-45.5], [-23.4,-36.6], [-23.4,-29.4], [-23.6,-21.6], [-23.6,-13.6], [-23.4,-5.2], [-23.6, 2.6], [-23.8, 9.4],
  [ 20.8,-46.6], [ 20.8,-38.2], [ 20.8,-30.4], [ 20.6,-22.4], [ 20.6,-14.4], [ 20.6,-6.0], [ 20.8, 2.2], [ 21.0, 9.6]
];
export const bigTree = yardTrees[0];
export const stageUmbrellas = [[-16.4,-61.4],[9.2,-61.4]];
export const royalPalms = [[-29.6,-64.4],[-25.8,-64.6],[-22.0,-64.4],[13.2,-64.4],[16.9,-64.6],[20.6,-64.4]];
// Bồn gạch đỏ dài sau dãy A (đúng như video sân sau) và cây cạnh nhà bộ môn
export const backBeds = [{x1:-12.6, x2:-6.8, z1:-82.4, z2:-80.6}, {x1:-5.2, x2:.6, z1:-82.4, z2:-80.6}, {x1:9.4, x2:15.2, z1:-82.4, z2:-80.6}];
export const backTrees = [[26.6,-126.4],[26.6,-132.0],[26.4,-137.6]];

// -----------------------------------------------------------------------------
// 1. SÁU DÃY NHÀ
//    axis: 'X' dài theo x, hành lang phía nam · 'ZL' hành lang phía đông · 'ZR' hành lang phía tây
//    room: [mặt trong, mặt ngoài] của dãy phòng; hall: mép ngoài hành lang; segs đi từ đầu nhỏ tới đầu lớn
//    ['r', số gian] phòng · ['s', id] cầu thang · ['e', số gian] phòng đầu hồi chiếm cả bề ngang nhà
// -----------------------------------------------------------------------------
const lop = (k, a, n) => Array.from({length:n}, (_, i) => `LỚP ${k}A${a + i}`);
export const buildings = {
  a:{ title:'Khu nhà học A', floors:4, axis:'X', start:-49.1, room:[-77.2,-70.8], hall:-68.2,
    segs:[['e',2], ['r',2], ['s','stair_a_w'], ['r',2], ['r',2], ['r',2], ['r',2], ['r',2], ['s','stair_a_e'], ['r',2]],
    names:[
      ['PHÒNG ĐOÀN TRƯỜNG', 'PHÒNG GIÁM THỊ', 'PHÒNG Y TẾ', ...lop(12, 1, 4), 'PHÒNG THIẾT BỊ'],
      ['PHÒNG GIÁO VIÊN 1', ...lop(12, 5, 7)],
      ['PHÒNG GIÁO VIÊN 2', ...lop(12, 12, 3), ...lop(10, 1, 4)],
      ['KHO HỌC LIỆU', ...lop(10, 5, 7)]
    ]},
  b:{ title:'Khu nhà học B', floors:3, axis:'ZR', start:-57.62, room:[31.5,37.9], hall:28.9,
    segs:[['r',2], ['r',2], ['r',2], ['s','stair_b'], ['r',2], ['r',2]],
    names:[lop(11, 1, 5), lop(11, 6, 5), [...lop(11, 11, 4), 'PHÒNG ÔN THI 1']]},
  c:{ title:'Khu nhà học C', floors:3, axis:'ZR', start:-10.52, room:[31.5,37.9], hall:28.9,
    segs:[['r',2], ['r',1], ['s','stair_c'], ['r',2], ['r',2]],
    names:[
      ['LỚP 10A12', 'PHÒNG NGHỈ GIÁO VIÊN', 'LỚP 10A13', 'LỚP 10A14'],
      ['PHÒNG ÔN THI 2', 'KHO ĐỒ DÙNG 1', 'BỒI DƯỠNG HSG 1', 'BỒI DƯỠNG HSG 2'],
      ['PHÒNG ÔN THI 3', 'KHO ĐỒ DÙNG 2', 'BỒI DƯỠNG HSG 3', 'PHÒNG TỰ HỌC']
    ]},
  t:{ title:'Nhà thực hành thí nghiệm', floors:3, axis:'ZL', start:-60.6, room:[-44.7,-38.3], hall:-35.7,
    segs:[['r',3], ['s','stair_t_n'], ['r',2.5], ['r',2.5], ['s','stair_t_s'], ['r',2], ['r',2]],
    names:[
      ['THỰC HÀNH VẬT LÝ 1', 'THỰC HÀNH HÓA HỌC 1', 'THỰC HÀNH HÓA HỌC 2', 'THỰC HÀNH SINH HỌC 1', 'KHO HÓA CHẤT'],
      ['THỰC HÀNH VẬT LÝ 2', 'TIN HỌC 1', 'TIN HỌC 2', 'THỰC HÀNH SINH HỌC 2', 'KHO THIẾT BỊ'],
      ['PHÒNG TRUYỀN THỐNG', 'TIN HỌC 3', 'TIN HỌC 4', 'PHÒNG NGHE NHÌN', 'PHÒNG CÔNG NGHỆ']
    ]},
  h:{ title:'Nhà hiệu bộ', floors:3, axis:'ZL', start:-0.96, room:[-44.2,-37.8], hall:-35.2,
    segs:[['r',1.5], ['r',1.5], ['s','stair_h'], ['r',1.5], ['r',1.5]],
    names:[
      ['KẾ TOÁN - THỦ QUỸ', 'VĂN PHÒNG', 'PHÒNG TIẾP DÂN', 'PHÒNG BẢO VỆ - TẠP VỤ'],
      ['PHÓ HIỆU TRƯỞNG 1', 'HIỆU TRƯỞNG', 'PHÓ HIỆU TRƯỞNG 2', 'PHÒNG CÔNG ĐOÀN'],
      ['TỔ TOÁN - TIN', 'PHÒNG HỌP', 'TỔ NGỮ VĂN', 'TỔ NGOẠI NGỮ']
    ]},
  d:{ title:'Nhà học bộ môn', floors:4, axis:'ZR', start:-131, room:[33.3,39.7], hall:30.7,
    segs:[['s','stair_d_n'], ['r',2.5], ['r',2.5], ['r',2.5], ['r',2.5], ['s','stair_d_s']],
    names:[
      ['THƯ VIỆN', 'PHÒNG ĐỌC', 'PHÒNG STEM', 'TƯ VẤN HỌC ĐƯỜNG'],
      ['BỘ MÔN NGỮ VĂN', 'BỘ MÔN SỬ - ĐỊA', 'BỘ MÔN TIẾNG ANH 1', 'BỘ MÔN TIẾNG ANH 2'],
      ['BỘ MÔN TOÁN', 'BỘ MÔN VẬT LÝ', 'BỘ MÔN HÓA HỌC', 'BỘ MÔN SINH HỌC'],
      ['BỘ MÔN TIN HỌC', 'BỘ MÔN CÔNG NGHỆ', 'PHÒNG ÂM NHẠC', 'PHÒNG MỸ THUẬT']
    ]}
};
const OFFICE = /^(PHÒNG (ĐOÀN|GIÁM THỊ|Y TẾ|GIÁO VIÊN|NGHỈ|TIẾP|BẢO VỆ|CÔNG ĐOÀN)|KẾ TOÁN|VĂN PHÒNG|HIỆU TRƯỞNG|PHÓ HIỆU|TỔ |TƯ VẤN)/, STORE = /^(KHO|PHÒNG THIẾT BỊ|PHÒNG TRUYỀN)/;
export const roomKind = name => name === 'PHÒNG HỌP' ? 'meeting' : STORE.test(name) ? 'store' : OFFICE.test(name) ? 'office' : 'class';

export const classrooms = [];
export const benches = []; // Tất cả ghế ngồi được: {x, y, z, yaw, floor, kind}
export const floorBlockers = [[], [], [], []]; // Phân vùng va chạm theo từng tầng (siêu nhanh!)
export const staircases = []; // Cầu thang chữ U đi lên xuống mượt các tầng
export const floorSlabs = []; // Các tấm sàn tầng 2-4 (hành lang, lớp học, chiếu nghỉ, cầu nối)

// Ghế đá ngoài trời: quanh sân gạch, sân khấu, sân sau
for(const [x, z, yaw] of [
  [-6.8, 2, Math.PI/2], [6.8, 2, -Math.PI/2],
  [-22.2,-33.0, Math.PI/2], [-22.2,-17.6, Math.PI/2], [-22.4,-1.4, Math.PI/2], [-22.4, 6.0, Math.PI/2],
  [ 19.6,-34.3,-Math.PI/2], [ 19.6,-18.4,-Math.PI/2], [ 19.6,-10.2,-Math.PI/2], [ 19.8, 5.9,-Math.PI/2],
  [-12.6,-64.6, 0], [5.6,-64.6, 0],
  [-30.4,-83.4, Math.PI/2], [-30.4,-85.7, Math.PI/2], [-30.6,-95.0, Math.PI/2], [-21.0,-120.9, Math.PI/2],
  [ 28.6,-90.0,-Math.PI/2], [ 28.6,-104.0,-Math.PI/2], [ 28.6,-116.0,-Math.PI/2]
]) benches.push({x, z, yaw, y:0, floor:0, kind:'outdoor'});
for(const [tx, tz] of canteenTables){
  benches.push({x:tx, y:0, z:tz-0.95, yaw:0,       floor:0, kind:'canteen'});
  benches.push({x:tx, y:0, z:tz+0.95, yaw:Math.PI, floor:0, kind:'canteen'});
}

// -----------------------------------------------------------------------------
// 1A. MỘT PHÒNG: 2 dãy x 5-6 bàn 4 chỗ + bục giảng; phòng làm việc, phòng họp, kho có đồ riêng
// -----------------------------------------------------------------------------
const WALL_T = 0.24, DOOR_HALF = 0.95;   // cửa rộng 1,9 m
const between = (list, a, b, hole, put) => {          // tường chừa ô cửa
  const l = hole - DOOR_HALF, r = hole + DOOR_HALF;
  if(l - a > .1) list.push(put((a + l)/2, (l - a)/2));
  if(b - r > .1) list.push(put((r + b)/2, (b - r)/2));
};
function registerRoom({id, name, building, floor, orient, x1, x2, z1, z2, doorCenter, doorEnd = false}){
  // orient: 'X' cửa ở z2, bảng ở x2 · 'ZL' cửa ở x2, bảng ở z1 · 'ZR' cửa ở x1, bảng ở z1
  // doorEnd: phòng đầu hồi chiếm cả bề ngang nhà, cửa ở tường x2 nhìn dọc hành lang
  const y = floor*FLOOR_H, cx = (x1 + x2)/2, cz = (z1 + z2)/2, wX = x2 - x1, wZ = z2 - z1, h = WALL_T/2;
  const X = orient === 'X', fb = floorBlockers[floor], kind = roomKind(name), len = X ? wX : wZ;
  const south = [cx, z2 - h, wX/2, h], north = [cx, z1 + h, wX/2, h], west = [x1 + h, cz, h, wZ/2], east = [x2 - h, cz, h, wZ/2];
  if(doorEnd){ fb.push(north, south, west); between(fb, z1, z2, doorCenter, (c, w) => [x2 - h, c, h, w]); }
  else if(X){ fb.push(north, west, east); between(fb, x1, x2, doorCenter, (c, w) => [c, z2 - h, w, h]); }
  else if(orient === 'ZL'){ fb.push(west, north, south); between(fb, z1, z2, doorCenter, (c, w) => [x2 - h, c, h, w]); }
  else { fb.push(east, north, south); between(fb, z1, z2, doorCenter, (c, w) => [x1 + h, c, h, w]); }

  // Hệ trục của phòng: u từ tường sau lên bảng, v ngang phòng (cửa ở phía v dương; phòng đầu hồi có bảng ở phía tây)
  const toBoard = doorEnd ? Math.PI*1.5 : X ? Math.PI/2 : Math.PI;            // hướng học sinh nhìn
  const vSide = orient === 'ZR' ? -1 : 1;
  const at = doorEnd ? (u, v) => [x2 - u, cz + v] : X ? (u, v) => [x1 + u, cz + v] : (u, v) => [cx + v*vSide, z2 - u];
  const boxOf = (u, v, hu, hv) => { const [x, z] = at(u, v); return X ? [x, z, hu, hv] : [x, z, hv, hu]; };
  const boardYaw = toBoard + Math.PI;
  const [bx, bz] = at(len - .27, 0), [ax, az] = at(len - 1.35, 0);
  const board = {x:bx, y:y + 1.95, z:bz, rotY:boardYaw, ax, az};
  const [ex, ez] = doorEnd ? [x2 + .9, doorCenter] : X ? [doorCenter, z2 + .9] : orient === 'ZL' ? [x2 + .9, doorCenter] : [x1 - .9, doorCenter];
  const [sx, sz] = doorEnd ? [x2 - 1.1, doorCenter] : X ? [doorCenter, z2 - 1.1] : orient === 'ZL' ? [x2 - 1.1, doorCenter] : [x1 + 1.1, doorCenter];
  const entry = {x:ex, z:ez, y}, spawn = {x:sx, z:sz, y};
  const deep = X ? wZ : wX, faceV = doorEnd ? toBoard + Math.PI/2 : toBoard - vSide*Math.PI/2;   // hướng nhìn sang phía cửa
  const seat = (u, v, yaw, kind, lift = 0) => { const [x, z] = at(u, v); benches.push({x, y:y + lift, z, yaw, floor, kind, roomId:id}); return {x, z, yaw}; };
  const desks = [], tables = [], shelves = [];
  let podium = {x:cx, z:cz, wX:0, wZ:0, h:0}, teacherDesk = null, teacherChair = null;

  if(kind === 'class'){
    const pd = 1.35, pu = len - WALL_T - pd/2 - .02, [px, pz] = at(pu, 0);
    podium = {x:px, z:pz, wX:X ? pd : deep - .9, wZ:X ? deep - .9 : pd, h:.22};
    const [tx, tz] = at(pu - .20, -1.35);
    teacherDesk = {x:tx, z:tz, rotY:toBoard};
    teacherChair = seat(pu + .32, -1.35, toBoard + Math.PI, 'teacher', .22);
    fb.push(boxOf(pu - .20, -1.35, .30, .62));
    // 5-6 bàn mỗi dãy, giãn hàng đủ rộng để lách vào từng chỗ ngồi
    const rows = Math.min(6, Math.floor((len - 3.3)/1.22) + 1), step = Math.min(1.30, (len - 3.36)/(rows - 1)), first = len - 2.30 - step*(rows - 1);
    for(const v of [-1.68, 1.68]) for(let r = 0; r < rows; r++){
      const u = first + r*step, [dx, dz] = at(u, v), [kx, kz] = at(u - .46, v);
      desks.push({dx, dz, bx:kx, bz:kz, rotY:toBoard});
      fb.push(boxOf(u, v, .18, 1.02));
      for(const s of [-.78, -.26, .26, .78]) seat(u - .46, v + s, toBoard, 'desk');
    }
  } else if(kind === 'meeting'){
    const n = Math.round((len - 2.4)/1.3), span = n*1.3, mid = len/2 - .3;
    for(let i = 0; i < n; i++){
      const u = mid - span/2 + (i + .5)*1.3, [x, z] = at(u, 0);
      tables.push({x, z, rotY:toBoard + Math.PI/2, w:1.3, d:1.24});
      for(const k of [-1, 1]) seat(u, k*1.02, k < 0 ? faceV : faceV + Math.PI, 'teacher');
    }
    fb.push(boxOf(mid, 0, span/2, .62));
  } else {
    // Bàn làm việc kê thành cụm quay mặt vào nhau; kho chỉ có một bàn thủ kho
    const rows = kind === 'store' ? [[1.9, len > 6 ? 1.3 : .1]] : len < 5 ? [[1.7, -1.5]] : len < 7 ? [[1.55, -1.5], [4.55, -1.5]] : [[1.7, -1.5], [4.7, -1.5], [4.7, 1.55]];
    for(const [u, v] of rows) for(const k of [-1, 1]){
      if(kind === 'store' && k > 0) continue;
      const [x, z] = at(u + k*.33, v), rotY = toBoard + (k > 0 ? Math.PI : 0);
      tables.push({x, z, rotY, w:1.28, d:.62, pc:true});
      fb.push(boxOf(u + k*.33, v, .30, .62));
      seat(u + k*.92, v, rotY, 'teacher');
    }
    // Kệ, tủ hồ sơ: dựa tường cuối phòng và tường đối diện cửa
    const edge = deep/2 - .42, k = doorEnd ? -1 : 1, end = [[.42, k*(edge - .75)]], long = [];
    if(kind === 'store'){ end.push([.42, k*(edge - 2.15)]); for(let u = len - 1.5; u > 3.0; u -= 1.45) long.push([u, -edge]); }
    for(const [u, v] of end){ const [x, z] = at(u, v); shelves.push({x, z, rotY:toBoard, kind}); fb.push(boxOf(u, v, .20, .66)); }
    for(const [u, v] of long){ const [x, z] = at(u, v); shelves.push({x, z, rotY:faceV, kind}); fb.push(boxOf(u, v, .66, .20)); }
  }
  classrooms.push({
    id, name, building, floor, orient, kind, doorEnd, y, x1, x2, z1, z2, cx, cz, len, doorCenter, toBoard,
    podium, teacherDesk, teacherChair, board, desks, tables, shelves, entry, spawn,
    boardText: kind === 'class' ? 'Chào mừng đến ' + name + '!\nBấm E để viết phấn lên bảng.' : name + '\nLịch công tác tuần'
  });
}

// -----------------------------------------------------------------------------
// 1B. CẦU THANG CHỮ U (đi lên / xuống mượt giữa các tầng)
// -----------------------------------------------------------------------------
function addStaircase(st){
  // axis 'Z': sảnh ở z2, chiếu nghỉ ở z1 · axis 'X': entrySide là phía sảnh. Vế 1 ở nửa nhỏ, vế 2 ở nửa lớn.
  staircases.push(st);
  const {floors, axis, x1, x2, z1, z2, entrySide} = st;
  for(let f = 0; f < floors - 1; f++){      // tay vịn giữa hai vế
    if(axis === 'Z') floorBlockers[f].push([(x1 + x2)/2, (z2 + z1 + 1.5)/2, .08, (z2 - z1 - 1.5)/2 - .15]);
    else {
      const a = entrySide === '+X' ? x1 + 1.5 : x1 + .15, b = entrySide === '+X' ? x2 - .15 : x2 - 1.5;
      floorBlockers[f].push([(a + b)/2, (z1 + z2)/2, (b - a)/2, .08]);
    }
  }
}

// -----------------------------------------------------------------------------
// 1C. DỰNG TỪNG DÃY TỪ BẢNG `buildings`
// -----------------------------------------------------------------------------
for(const [key, B] of Object.entries(buildings)){
  const X = B.axis === 'X', L = B.axis === 'ZL', [r1, r2] = B.room, spans = [];
  let u = B.start, ri = 0;
  for(const [t, v] of B.segs){
    const len = t === 's' ? WELL : v*BAY, s = {t, a:u, b:u + len, bays:t === 's' ? 1 : v};
    if(t === 's') s.id = v; else s.index = ri++;
    spans.push(s); u += len;
  }
  B.spans = spans; B.end = u;
  const inner = X || L ? r2 : r1, lo = Math.min(inner, B.hall), hi = Math.max(inner, B.hall);   // dải hành lang
  const depth = [Math.min(r1, B.hall), Math.max(r2, B.hall)];
  B.box = X ? [B.start - .2, u + .2, depth[0] - .3, depth[1] + .3] : [depth[0] - .3, depth[1] + .3, B.start - .2, u + .2];
  const rect = (a, b, p, q) => X ? {x1:a, x2:b, z1:p, z2:q} : {x1:p, x2:q, z1:a, z2:b};
  const wall = (f, a, b, p, q) => { const r = rect(a, b, p, q); floorBlockers[f].push([(r.x1 + r.x2)/2, (r.z1 + r.z2)/2, (r.x2 - r.x1)/2, (r.z2 - r.z1)/2]); };
  const hallFrom = spans[0].t === 'e' ? spans[0].b : B.start;
  B.hallFrom = hallFrom;

  const deck = (a, b, p, q, kind) => { for(let f = 1; f < B.floors; f++) floorSlabs.push({building:key, floor:f, y:f*FLOOR_H, ...rect(a, b, p, q), kind}); };
  for(let i = 0; i < spans.length; i++){
    if(spans[i].t !== 'r') continue;
    let j = i; while(spans[j + 1]?.t === 'r') j++;
    deck(spans[i].a, spans[j].b, r1, r2, 'room'); i = j;
  }
  for(const s of spans){
    if(s.t === 'e') deck(s.a, s.b, r1, B.hall, 'room');
    if(s.t === 's'){
      if(X){
        deck(s.a + 2.72, s.b, r1, r2, 'pass');
        // Buồng thang dãy A: thang rộng 2,7 m, phần còn lại là lối đi xuyên ra sân sau ở tầng 1
        const st = {id:s.id, building:key, floors:B.floors, axis:'Z', x1:s.a + .06, x2:s.a + 2.72, z1:r1 + .24, z2:r2, entrySide:'+Z'};
        addStaircase(st); s.pass = [s.a + 2.80, s.b];
        for(let f = 0; f < B.floors; f++){
          wall(f, s.a, f ? s.b : s.a + 2.80, r1, r1 + .24);
          wall(f, s.a + 2.72, s.a + 2.86, r1, r2 - .1);
        }
      } else {
        addStaircase({id:s.id, building:key, floors:B.floors, axis:'X', x1:L ? r1 + .24 : r1, x2:L ? r2 : r2 - .24, z1:s.a + .12, z2:s.b - .12, entrySide:L ? '+X' : '-X'});
        for(let f = 0; f < B.floors; f++) wall(f, s.a, s.b, L ? r1 : r2 - .24, L ? r1 + .24 : r2);
        if(s === spans[0] || s === spans.at(-1)) for(let f = 0; f < B.floors; f++) wall(f, s === spans[0] ? s.a : s.b - .12, s === spans[0] ? s.a + .12 : s.b, r1, r2);
      }
      continue;
    }
    for(let f = 0; f < B.floors; f++){
      const end = s.t === 'e', name = B.names[f][s.index];
      registerRoom({id:`${key}_f${f}_${s.index}`, name, building:key, floor:f, orient:B.axis, doorEnd:end,
        ...rect(s.a, s.b, r1, end ? B.hall : r2),
        // Cửa sát đầu có bảng; phòng đầu hồi mở thẳng ra cuối hành lang
        doorCenter:end ? (r2 + B.hall)/2 : X ? s.b - 1.32 : s.a + 1.32});
    }
  }
  deck(hallFrom, u, lo, hi, 'hall');
}

// Hành lang nối giữa các dãy (đúng như ngoài đời): A - THTN mái bằng, A - B mái tôn đỏ 3 tầng, A - bộ môn khối 4 tầng mái bằng
export const links = [
  {id:'ta', building:'t', floors:[0,1,2], x1:-38.3, x2:-35.7, z1:-68.2, z2:-60.6, roof:'flat'},
  {id:'aj', building:'a', floors:[0,1,2,3], x1:27.82, x2:31.5, z1:-70.8, z2:-68.2, roof:'flat'},
  {id:'ab', building:'b', floors:[0,1,2], x1:28.9, x2:31.5, z1:-68.2, z2:-57.62, roof:'hip'},
  {id:'ad', building:'d', floors:[0,1,2,3], x1:28.9, x2:33.3, z1:-80, z2:-70.8, roof:'flat'}
];
for(const l of links) for(const f of l.floors) if(f) floorSlabs.push({building:l.building, floor:f, y:f*FLOOR_H, x1:l.x1, x2:l.x2, z1:l.z1, z2:l.z2, kind:'link'});

// Lan can chống rơi: [trục, vị trí, từ, tới, các tầng]. campus-buildings.js dựng lan can thật theo đúng danh sách này
const ALL = [1,2,3], A = buildings.a, Bb = buildings.b, C = buildings.c, Tt = buildings.t, Hh = buildings.h, D = buildings.d;
export const rails = [
  // Dãy A: mép sân, chừa chỗ hành lang nối sang nhà THTN ở tầng 2-3
  ['a','x',A.hall, A.hallFrom,-38.3, ALL, 1], ['a','x',A.hall, -38.3,-35.7, [3], 1], ['a','x',A.hall, -35.7,A.end, ALL, 1],
  ['a','x',-68.2, 27.82,28.9, ALL, 1], ['a','x',-68.2, 28.9,31.5, [3], 1], ['a','z',31.5, -70.8,-68.2, ALL, 1], ['a','x',-70.8, 27.82,28.9, ALL, -1],
  ['t','z',-38.3, -68.2,-60.6, [1,2], -1], ['t','z',-35.7, -68.2,-60.6, [1,2], 1],
  ['t','z',Tt.hall, Tt.start,Tt.end, [1,2], 1], ['h','z',Hh.hall, Hh.start,Hh.end, [1,2], 1], ['h','x',Hh.end, -37.8,-35.2, [1,2], 1], ['h','x',Hh.start, -35.7,-35.2, [1,2], -1],
  ['b','z',28.9, -68.2,-57.62, [1,2], -1], ['b','z',31.5, -68.2,-57.62, [1,2], 1],
  ['b','z',Bb.hall, Bb.start,Bb.end, [1,2], -1], ['c','z',C.hall, C.start,C.end, [1,2], -1], ['c','x',C.end, 28.9,31.5, [1,2], 1],
  ['d','z',28.9, -80,-70.8, ALL, -1], ['d','z',33.3, -80,-70.8, ALL, 1], ['d','x',-70.8, 31.5,33.3, ALL, 1], ['d','x',-80, 28.9,30.7, ALL, -1],
  ['d','z',D.hall, D.start,D.end, ALL, -1], ['d','x',D.start, 30.7,33.3, ALL, -1]
].map(([building, axis, at, a, b, floors, out]) => ({building, axis, at, a, b, floors, out}));
for(const r of rails) for(const f of r.floors)
  floorBlockers[f].push(r.axis === 'x' ? [(r.a + r.b)/2, r.at - r.out*.05, (r.b - r.a)/2, .16] : [r.at - r.out*.05, (r.a + r.b)/2, .16, (r.b - r.a)/2]);

// -----------------------------------------------------------------------------
// 2. TƯỜNG BAO, SÂN BÃI, LÁN XE, CÂY
// -----------------------------------------------------------------------------
// Tường kín: [trục, vị trí, từ, tới, phía trong]
export const walls = [
  ['x',-145.8, -41,56, 1], ['z',-41, -145.8,-85.4, 1], ['x',-85.4, -52,-41, 1], ['z',-52, -85.4,-24, 1], ['z',-52, -18,38, 1], ['z',56, -145.8,-105.6, -1], ['x',-105.6, 56,79, 1], ['z',79, -105.6,38, -1]
];
// Khu sân cỏ nhân tạo cạnh trường: ba sân mini, sân giữa có bóng để đá
export const turf = {x1:-108.4, x2:-52.4, z1:-85, z2:10.4, pitches:[-69.6,-38.0,-6.4], play:1, cx:-80.6, W:27, L:50};
export const pitch = {x:turf.cx, z:turf.pitches[turf.play], W:turf.W, L:turf.L, goal:3.2};
// Lán xe: các dãy mái fibro xi măng chạy ngang, hai dãy ngoài cùng lợp tôn đỏ
export const sheds = {x1:48.4, x2:77, depth:5.0, rows:[...Array.from({length:14}, (_, i) => ({z:-73.8 + i*6.75, len:[3.9,6.2,2.4,7.0,4.7,3.1,6.2,3.9,7.8,4.7,5.5,3.1,6.2,7.0][i]})), {z:21.6, len:8.6, red:true}, {z:28.4, len:7.8, red:true}]};   // len: đoạn đang có xe dựng
export const kiosk = {x:47.2, z:33.6};
// Sảnh nhà hiệu bộ: mái rộng trên bốn cột
export const porch = {z1:9.5, z2:18.3, depth:3.0, cols:[10.4, 11.5, 16.4, 17.5].map(z => [-32.55, z])};
// Hàng rào cây trước nhà B, C và các bụi tròn trước nhà thực hành; chừa lối trước mỗi cửa
export const hedges = [];
for(const k of ['b','c','t']) for(const s of buildings[k].spans) if(s.t === 'r'){
  if(k === 't') for(let z = s.a + 3.2; z < s.b - .8; z += 1.95) hedges.push({kind:'ball', x:buildings.t.hall + 1.05, z, r:.78});
  else if(s.b - s.a > 5) hedges.push({kind:'box', x:buildings[k].hall - .85, a:s.a + 3.0, b:s.b - 1.35, w:.62, h:.62});
}
for(const z of [8.2, 19.6]) hedges.push({kind:'bonsai', x:-33.4, z, r:.5});
// Bãi xe ô tô trước cổng
export const carPark = [
  {x:-29.4, z:29.4, type:'suv', hex:0x1f252e, rotY:Math.PI/2}, {x:-29.4, z:25.6, type:'sedan', hex:0xe8edf2, rotY:Math.PI/2}, {x:-29.4, z:21.8, type:'hatch', hex:0xb8231f, rotY:Math.PI/2}, {x:-29.4, z:18.0, type:'sedan', hex:0x2a3b52, rotY:Math.PI/2},
  {x:-22.6, z:31.4, type:'sedan', hex:0xc9ccd0, rotY:-Math.PI/2}, {x:-22.6, z:27.6, type:'suv', hex:0xd9dcde, rotY:-Math.PI/2},
  {x:24.6, z:17.2, type:'suv', hex:0xf0f2f4, rotY:0}, {x:21.4, z:17.4, type:'sedan', hex:0x8f1d1a, rotY:0}, {x:18.2, z:30.4, type:'sedan', hex:0xe8edf2, rotY:0}, {x:21.6, z:30.6, type:'hatch', hex:0xa8322a, rotY:0}
];
// x, z, loại, cỡ, 1 = bồn gạch
export const parkTrees = [
  [-27.2,34.6,'broad',1.15,0], [-19.0,35.0,'broad',1.05,0], [-18.6,20.4,'phuong',1.15,0], [-26.4,15.2,'bang',.95,1], [-37.0,34.4,'broad',1.0,0],
  [14.6,35.0,'bang',.92,0], [21.2,35.4,'broad',.95,0], [28.0,35.2,'broad',1.0,0], [34.6,35.0,'bang',.95,0], [14.8,19.6,'phuong',1.0,1], [31.8,28.8,'broad',.85,0]
];
export const shedTrees = [[46.9,-41.5,'broad',1.10], [46.9,-29.0,'broad',1.15], [46.9,-15.5,'phuong',1.10], [46.9,-3.4,'broad',1.05], [46.6,-66.0,'bang',1.0], [51.6,-108.4,'broad',1.05], [51.4,-117.6,'broad',1.1], [51.8,-127.0,'broad',1.0], [51.4,-136.2,'bang',1.05]];
// Sân sau: dải cỏ có cây chống cọc, bồn, đèn pha, xe máy dựng tạm
// Mép cỏ phía bắc lấn ra gần sân bóng chuyền, phía nam lùi vào nhường chỗ sân bóng rổ
export const bankEdge = z => { const t = Math.min(1, Math.max(0, (-98.6 - z)/4.6)); return -29.4 + 9.0*t*t*(3 - 2*t) + (t > 0 && t < 1 ? 0 : .28*Math.sin(z*.55)); };
export const grassBank = {x1:-40.8, z1:-145.5, z2:-78.6, corner:{x1:-51.7, x2:-40.8, z1:-85.2, z2:-78.6}};
export const bankTrees = [
  [-22.8,-107.4,1.14],[-22.4,-112.8,1.24],[-23.0,-118.2,1.12],[-22.5,-123.6,1.26],[-23.1,-129.0,1.15],[-22.6,-134.4,1.22],[-23.0,-139.8,1.14],
  [-28.4,-104.6,1.30],[-29.2,-110.2,1.22],[-28.2,-115.8,1.34],[-29.4,-121.4,1.24],[-28.4,-127.0,1.34],[-29.2,-132.6,1.25],[-28.6,-138.2,1.32],[-29.0,-143.2,1.20],
  [-32.4,-81.8,1.24],[-32.9,-87.6,1.32],[-32.3,-93.0,1.22],[-33.0,-98.6,1.30],
  [-37.6,-84.6,1.34],[-38.4,-90.8,1.26],[-37.2,-96.8,1.38],[-35.0,-103.4,1.28],[-36.4,-109.0,1.36],[-35.2,-117.0,1.26],[-36.6,-124.0,1.36],[-35.0,-130.2,1.28],[-36.8,-136.4,1.34],[-35.4,-142.2,1.26],
  [-43.8,-81.6,1.32],[-48.8,-82.4,1.28]
];
// Dãy mái tôn đỏ dọc tường sau, chỗ để xe đạp
export const backShed = {x1:-16.6, x2:27, z1:-145.5, z2:-143.0, h:2.35};
// Cột đèn vườn: hai mép sân, quanh cổng, sân sau, đường nội bộ
export const lampSpots = [
  [-22.8,14.4],[21.4,14.4],[-25.4,-9.4],[22.6,-10.2],[-25.4,-33.2],[22.6,-34.4],[-13.2,-55.4],[10.6,-55.4],
  [4.8,-79.4],[27.8,-100.4],[27.8,-121.6],[-14.0,-141.6],[12.0,-141.6],[-33.4,-38.0],
  [41.2,-91.0],[39.6,-40.0],[39.6,-4.0],[39.6,24.0],[48.2,-95.6]
];
export const streetLamps = [[-15.5,40.8],[12.2,40.8]];      // hai cột năm bóng trước cổng
export const palmStrip = {x:-48.6, z1:-60, z2:8, step:5.2};
export const floodlight = {x:-21.0, z:-103.6};
// Mấy chiếc xe máy dựng tạm ở góc sân sau
export const bikeRow = {x1:-31.9, x2:-29.7, z1:-92.4, z2:-87.4, list:[['scooter',0xc9ccd0],['motorbike',0x1f252e],['scooter',0x8f1d1a],['scooter',0xe8edf2],['motorbike',0x23406e],['scooter',0x2b3036]].map(([type, hex], i) => ({type, hex, x:-30.8, z:-87.8 - i*.82, rotY:Math.PI/2 + (i%3 - 1)*.06, y:0}))};
export const bedB = {x1:32.2, x2:37.8, z1:-69.6, z2:-59.4};   // bồn cây sau đầu hồi dãy B

const f0 = floorBlockers[0];
const fill = (x1, x2, z1, z2) => [(x1 + x2)/2, (z1 + z2)/2, (x2 - x1)/2, (z2 - z1)/2];
for(const [axis, at, a, b] of walls) f0.push(axis === 'x' ? fill(a, b, at - .22, at + .22) : fill(at - .22, at + .22, a, b));
{
  const g = gate, T0 = turf;
  for(const b of [
    // Hàng rào mặt đường, hai cánh gà dẫn vào cổng
    fill(-52, g.left, fenceZ - .3, fenceZ + .3), fill(g.right, parkingGate.left - .2, fenceZ - .3, fenceZ + .3), fill(parkingGate.right + .2, 79, fenceZ - .3, fenceZ + .3),
    fill(g.left - .3, g.left + .3, g.z, fenceZ), fill(g.right - .3, g.right + .3, g.z, fenceZ),
    ...[parkingGate.left, parkingGate.right].map(x => [x, fenceZ, .22, .25]),
    // Cụm cổng: trụ vuông, phòng bảo vệ (chừa lối đi bộ), hai trụ tròn, biển đá
    [g.x - 14.8, g.z, .72, .65], [g.x - 11.5, g.z - .4, 2.3, 1.85], [g.x - 6.3, g.z, .78, .78], [g.x + 6.3, g.z, .78, .78], [g.x + 9.35, g.z + .2, 2.0, .52],
    // Tháp Tri Thức và hai cây tùng
    [tower.x, tower.z, 1.48, 1.48], [tower.x - 2.45, tower.z + 1.8, .65, .65], [tower.x + 2.45, tower.z + 1.8, .65, .65],
    // Tượng đài: bệ, bàn hương, dây xích
    ...[[0,-.87,1.09,1.0],[0,1.10,.27,.27],[-2.55,.05,.09,2.17],[0,-2.13,2.55,.09],[2.55,-1.65,.09,.52],[2.55,1.70,.09,.55],[-2.10,2.23,.46,.09],[2.1,2.23,.46,.09]].map(([x, z, w, d]) => [memorialLayout.x + x, memorialLayout.z + z, w, d]),
    // Sân khấu: phông, hai cánh, bục phát biểu
    [stage.x, stage.back + .02, stage.half + .1, .3], ...[-1, 1].map(k => [stage.x + k*(stage.half + .15), (stage.back + stage.front)/2 - 1, .22, (stage.front - stage.back)/2 - 1]), [stage.x, stage.back + 2.2, .42, .28],
    [28.3, -19.6, .55, .72],                                                     // hộp thư Confession
    [canteen.x, -31.8 + canteen.z, 9.2, 1.85], ...canteenTables.map(([x, z]) => [x, z, 1.35, .55]),
    ...[vault.x1 + .3, vault.x2 - .3].flatMap(x => [0, 1, 2, 3, 4].map(i => vault.z1 + .4 + i*(vault.z2 - vault.z1 - .8)/4).map(z => [x, z, .16, .16])),
    // Lán xe: xe dựng sát nhau ở đầu mỗi dãy, phía đường nội bộ
    ...sheds.rows.map(r => fill(sheds.x1 + 1.2, sheds.x1 + 1.2 + r.len, r.z - 1.7, r.z + 1.7)),
    [kiosk.x, kiosk.z, .65, .65],
    // Sân cỏ: lưới bao, hai cầu môn mỗi sân
    fill(T0.x1 - .3, T0.x2, T0.z1 - .4, T0.z1), fill(T0.x1 - .3, T0.x2, T0.z2, T0.z2 + .4), fill(T0.x1 - .4, T0.x1, T0.z1, T0.z2),
    ...T0.pitches.flatMap(z => [-1, 1].map(k => [T0.cx + k*(T0.L/2 + .55), z, .25, pitch.goal + .2])),
    // Sân sau
    [-22, -98.65, .55, .55], ...backBeds.map(b => fill(b.x1, b.x2, b.z1, b.z2)), [floodlight.x, floodlight.z, .32, .32], fill(backShed.x1 + .8, backShed.x2 - .8, backShed.z1, -143.6), fill(bikeRow.x1, bikeRow.x2, bikeRow.z1, bikeRow.z2), fill(bedB.x1, bedB.x2, bedB.z1, bedB.z2),
    ...[-112.3, -101.7, -130.3, -119.7].map(z => [-5, z, .12, .12]), ...[-31.9, -25.7].map(x => [x, -30, .2, .3]),
    [-28.8, -30, 3.0, .05], ...[-107, -125].map(z => [-5, z, .05, 5.2]),         // lưới cầu lông, hai lưới bóng chuyền,
    // Khối vệ sinh sau nhà hiệu bộ
    fill(-48.4, -44.2, .4, 6.4), fill(-47.6, -44.2, 13.6, 20.4),
    fill(-109, -52.2, 10.9, fenceZ + .3),                                       // dãy nhà dân sát sân cỏ
    ...yardTrees.map(([x, z]) => [x, z, .80, .80]), ...backTrees.map(([x, z]) => [x, z, .72, .72]), ...stageUmbrellas.map(([x, z]) => [x, z, .72, .72]),
    ...royalPalms.map(([x, z]) => [x, z, .28, .28]), ...parkTrees.map(([x, z,,, box]) => [x, z, box ? .75 : .26, box ? .75 : .26]), ...shedTrees.map(([x, z]) => [x, z, .28, .28]), ...bankTrees.map(([x, z]) => [x, z, .30, .30]),
    ...carPark.map(c => { const l = c.type === 'hatch' ? 1.85 : 2.3; return Math.abs(Math.sin(c.rotY)) > .5 ? [c.x, c.z, l, .95] : [c.x, c.z, .95, l]; })
  ]) f0.push(b);
  for(const e of hedges) f0.push(e.kind === 'box' ? [e.x, (e.a + e.b)/2, e.w/2, (e.b - e.a)/2] : [e.x, e.z, e.r*.85, e.r*.85]);
  for(const [x, z] of porch.cols) f0.push([x, z, .18, .18]);
  for(const [x, z] of [...lampSpots, ...streetLamps]) f0.push([x, z, .13, .13]);
  for(let z = palmStrip.z1; z <= palmStrip.z2; z += palmStrip.step) f0.push([palmStrip.x, z, .22, .22]);
}

// -----------------------------------------------------------------------------
// 4. ĐIỂM ĐIỀU HƯỚNG NHANH & ĐIỂM TƯƠNG TÁC
// -----------------------------------------------------------------------------
const home = classrooms.find(r => r.name === 'LỚP 12A2');
export const huntRoom = home.id;
export const campusSpots = {
  gate:      {x: gate.x, z: gate.z - 4.4, y:0, name:'Cổng trường'},
  yard:      {x: 0, z:-22, y:0, name:'Sân chính'},
  memorial:  {x:memorialLayout.x, z:memorialLayout.z + 4.0, y:0, name:'Tượng đài'},
  stage:     {x:stage.x, z:stage.front - 1.6, y:stage.h, name:'Sân khấu'},
  classroom: {...home.spawn, name:'Lớp 12A2'},
  stairs:    {x:-29.4, z:-69.6, y:0, name:'Cầu thang'},
  labs:      {x:-34.2, z:-20.2, y:0, name:'Nhà thực hành'},
  office:    {x:-33.8, z: 14.2, y:0, name:'Nhà hiệu bộ'},
  subject:   {x: 29.4, z:-96.0, y:0, name:'Nhà học bộ môn'},
  backyard:  {x:  6.0, z:-100.0, y:0, name:'Sân sau'},
  canteen:   {x:canteen.x, z:-36.2 + canteen.z, y:0, name:'Căng tin'},
  badminton: {x:-28.8, z:-24.6, y:0, name:'Sân cầu lông'},
  volleyball:{x:  1.2, z:-107, y:0, name:'Sân bóng chuyền'},
  basketball:{x:-22, z:-88.4, y:0, name:'Sân bóng rổ'},
  parking:   {x: 44.4, z: 18.0, y:0, name:'Lán xe'},
  field:     {x:pitch.x + 4, z:pitch.z, y:0, name:'Sân bóng đá'}
};

export const worldActions = [
  {id:'gate',      x:gate.x - 4.8, z:gate.z - 2.2, y:0, r:3.0, area:'Cổng chính',   label:'Đóng / Mở cổng xếp inox'},
  {id:'guard',     x:gate.x - 8.2, z:gate.z - 2.8, y:0, r:2.4, area:'Phòng bảo vệ', label:'Hỏi bác bảo vệ'},
  {id:'clock',     x:tower.x, z:tower.z + 2.2, y:0, r:2.6, area:'Tháp Tri Thức',    label:'Đọc danh ngôn & Xem giờ'},
  {id:'incense',   x:memorialLayout.x, z:memorialLayout.z + 2.0, y:0.48, r:2.2, area:'Tượng đài Nguyễn Trãi', label:'Dâng hương tưởng niệm'},
  {id:'parkingGate',x:(parkingGate.left+parkingGate.right)/2, z:parkingGate.z, y:0, r:3.5, area:'Cổng lán xe', label:'Kéo cổng lán xe'},
  {id:'bike',      x:kiosk.x - 1.9, z:kiosk.z, y:0, r:2.6, area:'Lán xe học sinh',  label:'Lấy / Gửi xe đạp'},
  {id:'ballReset', x:turf.x2 - .9, z:pitch.z, y:0, r:2.5, area:'Sân bóng đá',       label:'Đặt bóng về giữa sân'}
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

const slabsByFloor = [0,1,2,3].map(f => floorSlabs.filter(s => s.floor === f));
export function getGroundY(x, z, curY = 0){
  let best = 0;
  // Mặt đất + bậc tam cấp sân khấu & tượng đài (tầng 1)
  if(curY < 2){
    const s = stage, over = z - s.front, run = s.step*s.steps;
    if(Math.abs(x - s.x) <= s.half && z >= s.back && over <= run) best = over <= 0 ? s.h : s.h*(1 - over/run);
    else{
      const m=memorialLayout,dx=x-m.x,dz=z-m.z,rx=m.width/2,rz=m.depth/2;
      if(Math.abs(dx)<=rx && Math.abs(dz)<=rz)best=3*m.stepHeight;
      else if(Math.abs(dx)<5 && Math.abs(dz)<5){
        const stair=Math.abs(dx-.02)<=1.425&&dz>rz?dz-rz:Math.abs(dz)<=1&&dx>rx?dx-rx:Infinity;
        const tread=Math.floor(stair/m.stepRun);
        if(tread<3)best=(3-tread)*m.stepHeight;
      }
    }
  }

  // Sàn tầng 2-4: dò từ tầng cao nhất với tới được
  for(let f = Math.min(3, Math.floor((curY + .85)/FLOOR_H)); f > 0; f--){
    const list = slabsByFloor[f];
    let hit = false;
    for(let i = 0; i < list.length && !hit; i++){
      const s = list[i];
      hit = x >= s.x1 && x <= s.x2 && z >= s.z1 && z <= s.z2;
    }
    if(hit){ best = Math.max(best, f*FLOOR_H); break; }
  }

  // Cầu thang chữ U
  for(let i = 0; i < staircases.length; i++){
    const sy = getStairY(staircases[i], x, z, curY);
    if(sy !== null && sy > best && sy <= curY + 0.95) best = sy;
  }

  // Bục giảng nâng cao 0.22m trong lớp học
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
  // height: mặt ghế; forward: thân nhích ra trước so với tâm ghế; table: [mép bàn cách tâm ghế, độ cao mặt bàn]
  outdoor:{height:.43,forward:.12},
  canteen:{height:.44,forward:.09,table:[.44,.76]},
  desk:{height:.43,forward:.025,table:[.235,.77]},
  teacher:{height:.44,forward:.055,table:[.22,.78]}
};
const seatRange=1.28;
const seatIntKey=(x,z)=>(Math.round(x*100)+20000)*65536+(Math.round(z*100)+20000);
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
  for(const [building, x1, x2, z1, z2] of houseAreas) if(x >= x1 && x <= x2 && z >= z1 && z <= z2) return {building, floor:f};
  return null;
}
const houseAreas = [...Object.entries(buildings).map(([k, b]) => [k, ...b.box]), ...links.map(l => [l.building, l.x1 - .2, l.x2 + .2, l.z1 - .2, l.z2 + .2])];
// Dãy nhà đang đứng trong đó (kể cả hành lang và cầu nối), không thì null
export const houseAt = (x, z) => houseAreas.find(([, x1, x2, z1, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2)?.[0] ?? null;

// Mặt bằng từng dãy nhà: x1, x2, z1, z2, số tầng
export const buildingBoxes = Object.fromEntries(Object.entries(buildings).map(([k, b]) => [k, [...b.box, b.floors]]));
// Nhà chắn giữa máy quay (hướng angle, dốc slope) và nhân vật: trả về số tầng được giữ lại, 9 = không chắn
export function sightCut(name, x, z, y, angle, slope, pad = 1.4){
  const span = sightSpan(buildingBoxes[name], x, z, angle, pad), floors = buildingBoxes[name][4];
  if(!span) return 9;
  const h = y + 0.15 + slope*span[0];
  if(h > floors*FLOOR_H + 0.7) return 9;
  // Đứng trong nhà thì không bao giờ cất tầng dưới chân mình
  return Math.max(span[0] > 0 ? 1 : floorOfY(y) + 1, Math.min(floors, Math.floor((h - 0.2)/FLOOR_H)));
}
// Đường nhìn từ nhân vật về máy quay đi qua mặt bằng [x1, x2, z1, z2] trong đoạn nào (mét), null = không qua
function sightSpan([x1, x2, z1, z2], x, z, angle, pad){
  const sx = Math.sin(angle), sz = Math.cos(angle), ax = pad*Math.abs(sz), az = pad*Math.abs(sx);
  let near = 0, far = Infinity;
  for(const [p, d, lo, hi] of [[x, sx, x1 - ax, x2 + ax], [z, sz, z1 - az, z2 + az]]){
    if(Math.abs(d) < 1e-5){ if(p <= lo || p >= hi) return null; continue; }
    const a = (lo - p)/d, b = (hi - p)/d;
    near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
  }
  return far > near ? [near, far] : null;
}
// Mái thấp (căng tin, lán xe, mái tôn) có che mất nhân vật không
export function roofHides({box, lo, hi}, x, z, y, angle, slope){
  const span = sightSpan(box, x, z, angle, 1.0);
  return Boolean(span) && y + 0.1 + slope*span[0] < hi && y + 1.6 + slope*span[1] > lo;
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
    if(Math.hypot(x - fountain.x, z - fountain.z) < fountain.r) return false;
    if(gateClosed && Math.abs(x - gate.x) < gate.half && Math.abs(z - gate.z) < 0.65) return false;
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
  const house = houseAt(x, z);
  if(house) return {id:`f${f}_hall`, floor:f, label:`Hành lang ${buildings[house].title} · Tầng ${f + 1}`};
  const near = (p, r) => Math.hypot(x - p.x, z - p.z) < r, zone = (id, label) => ({id, floor:0, label});
  if(z > gate.z - 6 && x > gate.left && x < gate.right) return zone('gate', 'Cổng chính · THPT Nguyễn Trãi');
  if(z > fenceZ) return zone('street', 'Phố trước cổng trường');
  if(x < -52) return zone('field', 'Sân bóng đá cỏ nhân tạo');
  if(z > vault.z1 - 1 && z < vault.z2 + 1 && x > vault.x1 - 1) return zone('canteen', 'Căng tin THPT Nguyễn Trãi');
  if(x > 47.4 && z > -80) return zone('parking', 'Lán xe học sinh');
  if(x > 38.4) return zone('road', 'Đường nội bộ cạnh lán xe');
  if(near(memorialLayout, 5)) return zone('memorial', 'Tượng đài Nguyễn Trãi');
  if(Math.abs(x - stage.x) < 8 && z > stage.back - 1 && z < stage.front + 2.4) return zone('stage', 'Sân khấu lễ đài');
  if(near({x:-28.8, z:-30}, 8) && Math.abs(x + 28.8) < 3.4) return zone('badminton', 'Sân cầu lông (Bấm E chơi)');
  if(z < -77){
    if(x < grassBank.x2) return zone('bank', 'Hàng cây sân sau');
    if(x > -28.2 && x < -12.8 && z > -98.4) return zone('basketball', 'Sân bóng rổ (Bấm E ném rổ)');
    if(Math.abs(z + 107) < 5.3 && Math.abs(x + 5) < 9.5) return zone('volleyball', 'Sân bóng chuyền (Bấm E chơi)');
    return zone('backyard', 'Sân sau · THPT Nguyễn Trãi');
  }
  if(z > 12) return zone('carpark', 'Bãi xe trước cổng');
  if(x < -44.7) return zone('palms', 'Hàng cọ sau nhà thực hành');
  return zone('yard', 'Sân chính · THPT Nguyễn Trãi');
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
    const dx=b.x-a.x,dz=b.z-a.z,hits=([x,z,w,d])=>hitsBox(a,b,x,z,w+0.25,d+0.25);
    if(Math.abs(dx)<=1.01&&Math.abs(dz)<=1.01){       // bước ngắn: chỉ cần xét vật cản của các ô lưới mà đoạn thẳng có thể chạm (bước chéo đi qua cả ô góc)
      const ax=cellOf(a.x),az=cellOf(a.z),bx=cellOf(b.x),bz=cellOf(b.z),grid=blockerGrid[floor];
      const at=(x,z)=>(grid.get(cellKey(x,z))??noBlockers).some(hits);
      if(at(bx,bz)||(ax!==bx||az!==bz)&&at(ax,az)||ax!==bx&&az!==bz&&(at(ax,bz)||at(bx,az)))return false;
    }else if(blockers.some(hits))return false;
    if(floor===0){
      const length=dx*dx+dz*dz;
      const nearest=length?Math.max(0,Math.min(1,((fountain.x-a.x)*dx+(fountain.z-a.z)*dz)/length)):0;
      if(Math.hypot(a.x+dx*nearest-fountain.x,a.z+dz*nearest-fountain.z)<fountain.r)return false;
      if(gateClosed&&hitsBox(a,b,gate.x,gate.z,gate.half,0.65))return false;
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

  const keyOf = (x,z) => (x + 512) * 1024 + (z + 512);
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
  while(open.length && iter++ < 20000){
    const [, x, z] = pop();
    const ck = keyOf(x, z);
    if(ck === goalKey){
      const raw = [];
      let cur = ck;
      while(cur !== undefined && cur !== startKey){
        const px = Math.floor(cur / 1024) - 512, pz = (cur % 1024) - 512;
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
        push([ng + Math.hypot(gx - nx, gz - nz)*1.15, nx, nz]);
      }
    }
  }
  return [];
}
