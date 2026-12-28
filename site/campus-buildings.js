// =============================================================================
// CAMPUS BUILDINGS - sáu dãy nhà đúng như ngoài đời, dựng theo bảng `buildings` của campus.js
//   Khu A 4 tầng (cột vàng sọc đỏ, lan can con tiện, vòm tầng 4, tháp chữ NGUYỄN TRÃI), khu B và C 3 tầng
//   (lan can kín màu vàng), nhà thực hành, nhà hiệu bộ, nhà học bộ môn 4 tầng mái bằng và ba hành lang nối.
//   Khối phẳng gom InstancedMesh theo (tầng, vật liệu); nội thất chia cụm vài phòng để tắt hẳn khi ở xa.
// =============================================================================
import { FLOOR_H, buildings, classrooms, benches, staircases, floorSlabs, links, rails, hedges, porch, seatProfile } from '/campus.js';
import { mulberry } from '/item-forge-core.js';

const WT = 0.24;     // bề dày tường
const SILL = 1.02;   // mép dưới cửa sổ
const HEAD = 2.60;   // mép trên cửa sổ
const DOOR = { w: 1.90, h: 2.35 };
const { PI } = Math;

export async function createCampusBuildings(T, { layers, kit, fit, mats, sign, panel, hipRoof, mobile = false, rest = async () => {} }) {
  const { V, place } = kit;
  const U = fit.unit;
  const rnd = mulberry(2026);
  const pick = a => a[Math.floor(rnd() * a.length)];

  // ---------------------------------------------------------------------------
  // GOM INSTANCE
  // ---------------------------------------------------------------------------
  const unitBox = new T.BoxGeometry(1, 1, 1);
  const bins = new Map(), _q = new T.Quaternion(), _y = V(0, 1, 0);
  const mat4 = (x, y, z, sx, sy, sz, rotY = 0) => new T.Matrix4().compose(V(x, y, z), _q.setFromAxisAngle(_y, rotY), V(sx, sy, sz));
  function put(parent, geo, material, matrix, cast = true) {
    if (!bins.has(parent)) bins.set(parent, new Map());
    const m = bins.get(parent), key = `${geo.uuid}|${material.uuid}|${cast}`;
    if (!m.has(key)) m.set(key, { geo, material, cast, list: [] });
    m.get(key).list.push(matrix);
  }
  const box = (parent, material, w, h, d, x, y, z, { cast = true, rotY = 0 } = {}) => put(parent, unitBox, material, mat4(x, y, z, w, h, d, rotY), cast);
  function bake() {
    for (const [parent, m] of bins) for (const { geo, material, cast, list } of m.values()) {
      const im = new T.InstancedMesh(geo, material, list.length);
      list.forEach((x, i) => im.setMatrixAt(i, x));
      im.castShadow = cast; im.receiveShadow = true;
      im.computeBoundingSphere();
      parent.add(im);
    }
    bins.clear();
  }

  // Mỗi tầng: nhóm khung nhà + mẻ chi tiết sơn. Nội thất tách thành cụm tối đa 3 phòng liền nhau.
  const floorKit = new Map(), chunks = new Map();
  function fk(bName, f) {
    const key = `${bName}${f}`;
    if (!floorKit.has(key)) floorKit.set(key, { building: bName, floor: f, group: layers[bName].floors[f], ext: kit.Batch('exterior_' + key) });
    return floorKit.get(key);
  }
  const roomsOn = new Map();
  await rest();
  for (const rm of classrooms) { const k = rm.building + rm.floor; if (!roomsOn.has(k)) roomsOn.set(k, []); roomsOn.get(k).push(rm); }
  function chunkOf(rm) {
    const list = roomsOn.get(rm.building + rm.floor), parts = Math.ceil(list.length / 3), n = Math.floor(list.indexOf(rm) * parts / list.length), key = `${rm.building}${rm.floor}_${n}`;
    if (!chunks.has(key)) {
      const inside = new T.Group();
      inside.name = `interior_${key}`;
      layers[rm.building].floors[rm.floor].add(inside);
      chunks.set(key, { building: rm.building, floor: rm.floor, inside, box: new T.Box3(), home: buildings[rm.building].box });
    }
    return chunks.get(key);
  }
  const topFloor = bName => layers[bName].floors.length - 1;
  const ceilingOf = (bName, f) => f * FLOOR_H + (f === topFloor(bName) ? 3.28 : FLOOR_H - 0.22);

  // Đồ bày trí lặp lại giữa các phòng: dựng hình một lần, phòng nào giống thì dùng chung
  const props = new Map();
  function prop(key, inside, matrix, draw) {
    if (!props.has(key)) { const b = kit.Batch('decor_' + key); draw(b); props.set(key, { b, uses: new Map() }); }
    const { uses } = props.get(key);
    if (!uses.has(inside)) uses.set(inside, []);
    uses.get(inside).push(matrix);
  }
  function bakeProps() {
    for (const { b, uses } of props.values()) {
      if (b.empty) continue;
      let first = null;
      for (const [parent, list] of uses) {
        if (!first) { first = b.instanced(list, parent, { cast: false }); continue; }
        const im = new T.InstancedMesh(first.geometry, first.material, list.length);
        list.forEach((m, i) => im.setMatrixAt(i, m));
        im.name = b.name; im.receiveShadow = true; im.userData.noRaycast = true; im.computeBoundingSphere();
        parent.add(im);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // TƯỜNG CÓ Ô CỬA: 2 lớp (vữa vàng ngoài, vôi kem trong), bậu, ô văng, cửa thật
  // ---------------------------------------------------------------------------
  function wallRun(P, { axis, at, a, b, out, y, h = FLOOR_H, wins = [], door = null, sill = SILL, head = HEAD, outer = mats.wall, inner = mats.room, t = WT, glazed = true, shade = false, ledge = true, open = false, skirt = true, wood = undefined }) {
    const slab = (m, c, len, y0, y1, th, off, cast = true) => axis === 'x'
      ? box(P, m, len, y1 - y0, th, c, y + (y0 + y1) / 2, at + off, { cast })
      : box(P, m, th, y1 - y0, len, at + off, y + (y0 + y1) / 2, c, { cast });
    const seg = (lo, hi, y0, y1) => {
      if (hi - lo < 0.01 || y1 - y0 < 0.01) return;
      slab(outer, (lo + hi) / 2, hi - lo, y0, y1, t / 2, out * t / 4);
      const lo2 = lo === a ? lo + 0.12 : lo, hi2 = hi === b ? hi - 0.12 : hi;
      slab(inner, (lo2 + hi2) / 2, hi2 - lo2, y0, y1, t / 2, -out * t / 4);
    };
    const holes = wins.map(w => ({ lo: w.c - w.w / 2, hi: w.c + w.w / 2 }));
    const D = door && { lo: door.c - door.w / 2, hi: door.c + door.w / 2 };
    if (D) holes.push(D);
    holes.sort((p, q) => p.lo - q.lo);
    if (!holes.length) { seg(a, b, 0, h); }
    else {
      seg(a, b, head, h);
      if (D) { seg(a, D.lo, 0, sill); seg(D.hi, b, 0, sill); seg(D.lo, D.hi, door.h, head); } else seg(a, b, 0, sill);
      let cur = a;
      for (const q of holes) { seg(cur, q.lo, sill, head); cur = q.hi; }
      seg(cur, b, sill, head);
    }
    if (skirt) for (const [lo, hi] of D ? [[a + 0.12, D.lo], [D.hi, b - 0.12]] : [[a + 0.12, b - 0.12]]) {
      if (hi - lo > 0.05) slab(mats.red, (lo + hi) / 2, hi - lo, 0, 0.12, 0.018, -out * (t / 2 + 0.007), false);
    }
    const rotY = axis === 'x' ? (out > 0 ? 0 : PI) : out * PI / 2;
    for (const w of wins) {
      if (glazed) fit.window(P, w.w, head - sill, axis === 'x' ? w.c : at, y + (sill + head) / 2, axis === 'x' ? at : w.c, rotY, { open, mat: wood });
      if (ledge) slab(mats.concrete, w.c, w.w + 0.16, sill - 0.075, sill + 0.004, t + 0.13, out * 0.045);
      if (shade) slab(mats.concrete, w.c, w.w + 0.40, head + 0.04, head + 0.12, 0.52, out * (t / 2 + 0.25));
    }
    if (door) fit.door(P, door.w, door.h, axis === 'x' ? door.c : at, y, axis === 'x' ? at : door.c, rotY, t, wood);
    return rotY;
  }

  // Chia đều cửa sổ trên một đoạn tường, chừa trụ giữa các ô.
  function spread(a, b, width = 1.62, pier = 0.52) {
    const L = b - a, n = Math.max(0, Math.round((L - pier) / (width + pier)));
    if (!n || L < 1.9) return [];
    const w = Math.min(width + 0.25, (L - pier * (n + 1)) / n), step = L / n;
    return Array.from({ length: n }, (_, i) => ({ c: a + step * (i + 0.5), w }));
  }

  // ---------------------------------------------------------------------------
  // LAN CAN CON TIỆN (tâm, dài, hướng +Z ra ngoài)
  // ---------------------------------------------------------------------------
  function parapet(P, cx, y, cz, L, rotY, { relief = true, rail = true } = {}) {
    const c = Math.cos(rotY), s = Math.sin(rotY), W = lx => [cx + lx * c, cz - lx * s];
    box(P, mats.concrete, L, 0.20, 0.22, cx, y + 0.10, cz, { rotY });
    box(P, mats.concrete, L, 0.11, 0.25, cx, y + 0.995, cz, { rotY });
    box(P, mats.concrete, L, 0.045, 0.32, cx, y + 1.070, cz, { rotY });
    const panel = relief && L > 2.4 ? 0.82 : 0;
    if (panel) for (const k of [-1, 1]) {
      const [x, z] = W(k * (L / 2 - panel / 2));
      put(P, U.relief, mats.red, mat4(x, y + 0.57, z, 0.82, 0.74, 0.22, rotY));
    }
    const M = L - panel * 2 - (panel ? 0.10 : 0.06), n = Math.max(2, Math.floor(M / 0.265)), step = M / n;
    for (let i = 0; i < n; i++) {
      const [x, z] = W(-M / 2 + (i + 0.5) * step);
      put(P, U.baluster, mats.concrete, mat4(x, y + 0.57, z, 0.08, 0.745, 0.08, rotY), !mobile);
    }
    if (rail) fit.rail(P, L + 0.42, cx, y + 1.235, cz, rotY, { r: 0.022, posts: Math.max(1, Math.round(L / 1.35)), drop: 0.15 });
  }
  // ---------------------------------------------------------------------------
  // KIỂU MẶT NHÀ
  // ---------------------------------------------------------------------------
  const STYLE = {
    a: { wall: mats.wall,     rail: 'bal',   band: mats.concrete, wood: undefined, col: 0.46, stripe: 0.18 },
    t: { wall: mats.wall,     rail: 'bal',   band: mats.red,      wood: mats.brown, col: 0.44, stripe: 0.22 },
    b: { wall: mats.yellow,   rail: 'solid', band: mats.yellow,    wood: undefined, col: 0.30, stripe: 0.30 },
    c: { wall: mats.yellow,   rail: 'solid', band: mats.yellow,    wood: undefined, col: 0.30, stripe: 0.30 },
    h: { wall: mats.concrete, rail: 'white', band: mats.concrete, wood: mats.brown, col: 0.34, stripe: 0 },
    d: { wall: mats.pale,     rail: 'pale',  band: mats.pale,     wood: mats.dark, col: 0.34, stripe: 0.34 }
  };

  // ---------------------------------------------------------------------------
  // PHÒNG: lớp học, phòng bộ môn, phòng làm việc, phòng họp, kho
  // ---------------------------------------------------------------------------
  const chairs = new Map();
  await rest();
  for (const s of benches) if (s.kind === 'teacher') { if (!chairs.has(s.roomId)) chairs.set(s.roomId, []); chairs.get(s.roomId).push(s); }
  const INK = [0x2458a6, 0xb5322c, 0x2f7d4f, 0xd98a24, 0x6a3f8f, 0x23303f, 0xd65b86, 0x2a93a3];
  const labOf = name => /TIN HỌC/.test(name) ? 'pc' : /HÓA/.test(name) ? 'flask' : /SINH|VẬT/.test(name) ? 'scope' : /THƯ VIỆN|ĐỌC/.test(name) ? 'book' : '';
  let roomNo = 0;
  const cast = !mobile, wood = mats.wood;
  for (const rm of classrooms) {
    await rest();
    const K = fk(rm.building, rm.floor), C = chunkOf(rm), P = K.group, I = C.inside, y = rm.y, S = STYLE[rm.building];
    const X = rm.orient === 'X', L = rm.orient === 'ZL', skin = { outer: S.wall, wood: S.wood };
    const doorHole = { c: rm.doorCenter, w: DOOR.w, h: DOOR.h };
    C.box.expandByPoint(V(rm.x1, y, rm.z1)).expandByPoint(V(rm.x2, y + FLOOR_H, rm.z2));

    box(P, mats.tile, rm.x2 - rm.x1, 0.10, rm.z2 - rm.z1, rm.cx, y - 0.032, rm.cz, { cast: false });

    // Tường dọc: hành lang (cửa đi + cửa sổ khép) và mặt ngoài (cửa sổ hé mở + ô văng)
    const [a, b] = X ? [rm.x1, rm.x2] : [rm.z1, rm.z2];
    const front = X ? { axis: 'x', at: rm.z2 - WT / 2, out: 1 } : { axis: 'z', at: L ? rm.x2 - WT / 2 : rm.x1 + WT / 2, out: L ? 1 : -1 };
    const back = X ? { axis: 'x', at: rm.z1 + WT / 2, out: -1 } : { axis: 'z', at: L ? rm.x1 + WT / 2 : rm.x2 - WT / 2, out: L ? -1 : 1 };
    const wins = rm.doorEnd ? spread(a + 0.40, b - 0.40, 1.62, 0.56) : [...spread(a + 0.24, rm.doorCenter - DOOR.w / 2 - 0.10), ...spread(rm.doorCenter + DOOR.w / 2 + 0.10, b - 0.24)];
    let rotF = wallRun(P, { ...front, ...skin, a, b, y, wins, door: rm.doorEnd ? null : doorHole });
    wallRun(P, { ...back, ...skin, a, b, y, wins: spread(a + 0.30, b - 0.30, 1.72, 0.62), shade: rm.building !== 'h', open: true });
    // Tường ngăn hai đầu, thụt vào 0.14 m để không trùng mặt phẳng với tường dọc.
    const [p, q] = X ? [rm.z1 + 0.14, rm.z2 - 0.14] : [rm.x1 + 0.14, rm.x2 - 0.14];
    for (const [at, out] of [[a + WT / 2, -1], [b - WT / 2, 1]]) {
      const entry = rm.doorEnd && out > 0, gable = rm.building === 'h' && out > 0 && Math.abs(at + WT / 2 - buildings.h.end) < 0.1;
      const rot = wallRun(P, { axis: X ? 'z' : 'x', at, a: p, b: q, out, y, ...skin, door: entry ? doorHole : null, wins: gable ? spread(p + 1.0, q - 1.0, 1.35, 1.1) : [] });
      if (entry) rotF = rot;
    }
    const o = WT / 2 + 0.035, plate = rm.doorEnd ? [rm.x2 + 0.035, rm.doorCenter] : X ? [rm.doorCenter, rm.z2 + 0.035] : [front.at + front.out * o, rm.doorCenter];
    sign(rm.name, 1.34, 0.34, plate[0], y + 2.84, plate[1], P, '#17466f', '#fff6d8', rotF, { style: 'plate', density: 140 });

    // Dầm trần
    const ceil = ceilingOf(rm.building, rm.floor), deep = (X ? rm.z2 - rm.z1 : rm.x2 - rm.x1) - 0.24, beams = Math.max(1, Math.round(rm.len / 4.32)) - 1;
    for (let i = 1; i <= beams; i++) {
      const c = a + (b - a) * i / (beams + 1);
      if (X) box(P, mats.room, 0.24, 0.26, deep, c, ceil - 0.13, rm.cz, { cast: false });
      else box(P, mats.room, deep, 0.26, 0.24, rm.cx, ceil - 0.13, c, { cast: false });
    }

    // Quạt và đèn chia đều theo chiều dài phòng
    const pairs = rm.len < 5 ? [0] : [-1, 1], fanAt = rm.len * 0.28, lampAt = Math.min(2.6, rm.len * 0.25);
    for (const k of pairs) {
      fit.fan(I, rm.cx + (X ? k * fanAt : 0), ceil - 0.205, rm.cz + (X ? 0 : k * fanAt));
      for (const j of [-1, 1]) put(I, U.lampTube, mats.lamp, mat4(rm.cx + (X ? k * lampAt : j * 1.55), ceil - 0.42, rm.cz + (X ? j * 1.55 : k * lampAt), 1.55, 0.06, 0.12, X ? 0 : PI / 2), false);
    }

    // Nội thất
    const py = y + rm.podium.h;
    put(I, U.boardFrame, mats.green, mat4(rm.board.x, rm.board.y, rm.board.z, 3.65, 1.48, 0.06, rm.board.rotY), false);
    put(I, unitBox, mats.board, mat4(rm.board.x + Math.sin(rm.board.rotY) * 0.028, rm.board.y, rm.board.z + Math.cos(rm.board.rotY) * 0.028, 3.60, 1.40, 0.02, rm.board.rotY), false);
    for (const s of chairs.get(rm.id) ?? []) put(I, U.chair, wood, mat4(s.x, s.y + seatProfile.teacher.height / 2, s.z, 0.46, seatProfile.teacher.height, 0.46, s.yaw), cast);
    if (rm.kind === 'class') {
      put(I, U.podium, mats.terrazzo, mat4(rm.podium.x, y + rm.podium.h / 2, rm.podium.z, rm.podium.wX, rm.podium.h, rm.podium.wZ), false);
      put(I, U.teacherDesk, wood, mat4(rm.teacherDesk.x, py + 0.39, rm.teacherDesk.z, 1.28, 0.78, 0.62, rm.teacherDesk.rotY), cast);
      const legs = seatProfile.desk.height - 0.045;
      for (const d of rm.desks) {
        put(I, U.deskTop, wood, mat4(d.dx, y + 0.74, d.dz, 2.08, 0.06, 0.44, d.rotY), cast);
        put(I, U.deskLeg, mats.frame, mat4(d.dx, y + 0.36, d.dz, 1.94, 0.70, 0.36, d.rotY), cast);
        put(I, U.benchTop, wood, mat4(d.bx, y + seatProfile.desk.height - 0.025, d.bz, 2.08, 0.05, 0.30, d.rotY), cast);
        put(I, U.benchLeg, mats.frame, mat4(d.bx, y + legs / 2, d.bz, 1.92, legs, 0.24, d.rotY), cast);
      }
    } else if (rm.kind === 'meeting') {
      for (const t of rm.tables) { put(I, U.deskTop, wood, mat4(t.x, y + 0.75, t.z, t.d, 0.07, t.w, t.rotY + PI / 2), cast); put(I, U.deskLeg, mats.frame, mat4(t.x, y + 0.36, t.z, t.d * 0.86, 0.72, t.w * 0.8, t.rotY + PI / 2), cast); }
    } else for (const t of rm.tables) put(I, U.teacherDesk, wood, mat4(t.x, y + 0.39, t.z, t.w, 0.78, t.d, t.rotY), cast);
    dressRoom(rm, C);
  }

  // ---------------------------------------------------------------------------
  // ĐỒ BÀY TRÍ LỚP HỌC (gốc = chân bảng, +Z hướng xuống lớp)
  // ---------------------------------------------------------------------------
  function dressRoom(rm, { inside }) {
    const y = rm.y, at = (x, h, z, rotY) => place([x, h, z], [0, rotY, 0]).clone(), origin = at(rm.board.x, y, rm.board.z, rm.board.rotY), variant = roomNo++ % 3;
    if (rm.kind === 'class') {
      const lab = labOf(rm.name), size = rm.len.toFixed(2);
      prop(`room|${size}|${lab}|${lab ? 0 : variant}`, inside, origin, b => classDecor(b, rm, lab));
      prop(`tdesk|${variant}`, inside, at(rm.teacherDesk.x, y + rm.podium.h + 0.782, rm.teacherDesk.z, rm.teacherDesk.rotY), teacherDecor);
      sign('THI ĐUA DẠY TỐT  -  HỌC TỐT', 3.0, 0.30, ...boardPoint(rm, 0, 2.92, 0.02), inside, '#b3201f', '#ffe27a', rm.board.rotY, { style: 'plate' });
      sign('GÓC HỌC TẬP', 1.5, 0.24, ...boardPoint(rm, 0, 2.46, rm.len - 0.59), inside, '#1f5f46', '#fff2c4', rm.board.rotY + PI, { style: 'plate' });
    } else {
      prop('wallclock', inside, origin, wallClock);
      if (rm.kind === 'meeting') prop(`meeting|${rm.tables.length}`, inside, at(rm.tables[0].x, y + 0.785, rm.tables[0].z, rm.board.rotY), b => meetingDecor(b, rm.tables.length));
      else rm.tables.forEach((t, i) => prop(`office|${(i + variant) % 3}`, inside, at(t.x, y + 0.782, t.z, t.rotY), officeDecor));
    }
    rm.shelves.forEach((s, i) => { const kind = s.kind === 'store' ? 'rack' : 'cabinet', v = (i + variant) % 2; prop(`${kind}|${v}`, inside, at(s.x, y, s.z, s.rotY), b => shelfUnit(b, kind)); });
  }

  // Gốc = chân bảng, +Z hướng xuống lớp
  function classDecor(b, rm, lab) {
      wallClock(b);
      b.rbox(0.24, 0.34, 0.17, 0.02, 0x2b2e33, -2.42, 2.66, 0.05, { rough: 0.6 }).add(kit.S.cyl(0.078, 0.01, 16), 0x4b5058, { p: [-2.42, 2.61, 0.138], r: [PI / 2, 0, 0], rough: 0.8 });
      [0xfdfdf8, 0xfdfdf8, 0xf3c9cf, 0xf6e59a].forEach((c, i) => b.box(0.062, 0.010, 0.010, c, 0.35 + i * 0.09, 1.187, 0.095, { rough: 0.95, r: [0, (i - 1.5) * 0.22, 0] }));
      b.rbox(0.13, 0.038, 0.058, 0.008, 0x3d6f56, -0.55, 1.200, 0.090, { rough: 0.95 });
      // Thước gỗ 1 m dựng cạnh bảng
      b.box(0.045, 1.02, 0.010, 0xd2a45f, -2.12, 0.74, 0.045, { r: [-0.045, 0, 0.03], rough: 0.5 });

      // Cuối lớp: bảng tin, chổi, sọt rác
      const back = rm.len - 0.565;
      b.box(3.10, 1.16, 0.034, 0x9c6b39, 0, 1.72, back, { rough: 0.5 }).box(2.98, 1.04, 0.012, 0x1f6b4b, 0, 1.72, back - 0.020, { rough: 0.95 });
      for (let i = 0; i < 11; i++) {
        const c = i % 4 === 0 ? pick([0xf7d65a, 0xf3a6b4, 0x9ad2ea]) : 0xf8f5ec, w = 0.21 + rnd() * 0.06, h2 = 0.28 + rnd() * 0.05;
        const px = -1.24 + (i % 6) * 0.49 + rnd() * 0.05, py = 1.92 - Math.floor(i / 6) * 0.46;
        b.box(w, h2, 0.004, c, px, py, back - 0.029, { r: [0, 0, (rnd() - 0.5) * 0.12], rough: 0.9 });
        for (let k = 0; k < 4; k++) b.box(w * (0.5 + rnd() * 0.3), 0.010, 0.002, 0x8b939c, px, py + h2 * 0.28 - k * 0.055, back - 0.032, { rough: 0.9 });
      }
      b.add(kit.forge.lathe([[0.115, 0, 1], [0.125, 0.02, 1], [0.155, 0.30, 1], [0.160, 0.31, 1], [0.148, 0.31, 1], [0.112, 0.03, 1]], 16, { axis: 'y', hard: false }), 0x2f6fb0, { p: [2.55, 0.02, back - 0.285], rough: 0.45 });
      b.rod([-2.62, 0.30, back - 0.215], [-2.70, 1.30, back - 0.065], 0.013, 0xc9a05c).add(kit.S.cyl(0.13, 0.32, 9, 0.030), 0xcaa04d, { p: [-2.605, 0.16, back - 0.24], r: [0.05, 0, 0], s: [1, 1, 0.42], rough: 0.95 });
    // Đồ trên bàn học sinh: 4 chỗ mỗi bàn, để thưa cho tự nhiên
    // Bàn học quay mặt lên bảng: trong hệ trục này là ngược hướng bảng
    const c0 = Math.cos(rm.board.rotY), s0 = Math.sin(rm.board.rotY), local = (x, z) => [(x - rm.board.x) * c0 - (z - rm.board.z) * s0, (x - rm.board.x) * s0 + (z - rm.board.z) * c0];
    for (const d of rm.desks) { const [lx, lz] = local(d.dx, d.dz); b.at([lx, 0.771, lz], [0, PI, 0], 1, () => {
      for (let k = 0; k < 4; k++) {
        const x = -0.78 + k * 0.52;
        if (lab === 'pc') { if (k % 2 === 0) computer(b, x + 0.26); continue; }
        if (lab === 'scope' && k === 1) { microscope(b, x + 0.2); continue; }
        if (lab === 'flask' && k % 2) { flasks(b, x); continue; }
        if (rnd() > 0.46) continue;
        const c = pick(INK), r = (rnd() - 0.5) * 0.35;
        if (rnd() < 0.55) {
          b.box(0.175, 0.012, 0.245, c, x, 0.006, 0, { r: [0, r, 0], rough: 0.5 }).box(0.168, 0.010, 0.240, 0xf4efe0, x + 0.003, 0.015, 0, { r: [0, r, 0] }).box(0.175, 0.004, 0.245, c, x, 0.022, 0, { r: [0, r, 0], rough: 0.5 });
          if (rnd() < 0.5) b.box(0.150, 0.014, 0.210, pick(INK), x + 0.01, 0.031, 0.005, { r: [0, r + 0.3, 0], rough: 0.5 });
        } else {
          b.box(0.170, 0.007, 0.235, 0xf8f5ec, x - 0.086, 0.006, 0, { r: [0, r * 0.2, 0.03] }).box(0.170, 0.007, 0.235, 0xf8f5ec, x + 0.086, 0.006, 0, { r: [0, r * 0.2, -0.03] });
          b.rod([x + 0.03, 0.016, 0.06], [x + 0.13, 0.016, -0.05], 0.004, pick(INK), { n: 5 });
        }
        if (rnd() < 0.22) b.cyl(0.030, 0.165, pick([0x9fd4e6, 0xf0a7b8, 0x8cc7a0]), x + 0.20, 0.083, -0.10, { rough: 0.2, n: 9 }).cyl(0.021, 0.026, 0x2c3a4c, x + 0.20, 0.178, -0.10, { n: 8 });
      }
    }); }
    // Cặp sách dựng cạnh ghế
    for (let i = 0; i < 6; i++) {
      const d = pick(rm.desks), c = pick(INK), side = rnd() < 0.5 ? -1 : 1, [lx, lz] = local(d.bx, d.bz);
      b.at([lx, 0.02, lz], [0, PI, 0], 1, () => {
        const x = side * 0.62, z = 0.18;
        b.rbox(0.31, 0.40, 0.15, 0.055, c, x, 0.20, z, { seg: 2, rough: 0.8, r: [-0.10, 0, 0] }).rbox(0.24, 0.19, 0.055, 0.025, c, x, 0.14, z + 0.098, { rough: 0.8, r: [-0.10, 0, 0] });
        b.box(0.20, 0.007, 0.004, 0xd9d9d9, x, 0.225, z + 0.118, { metal: 0.6, rough: 0.4 }).tube([[x - 0.035, 0.395, z - 0.03], [x, 0.455, z - 0.04], [x + 0.035, 0.395, z - 0.03]], 0.007, 0x22262c, { seg: 8, n: 5 });
      });
    }
    if (lab === 'book') for (const sx of [-2.05, 2.05]) b.at([sx, 0, rm.len - 0.79], [0, PI, 0], 1, () => shelfUnit(b, 'books'));
  }
  function wallClock(b) {
    // Đồng hồ treo cạnh bảng
    b.add(kit.S.cyl(0.172, 0.045, 32), 0x274f86, { p: [2.35, 2.62, 0.0], r: [PI / 2, 0, 0], rough: 0.35 });
    b.add(kit.S.torus(0.161, 0.013, 36, 6), 0x2c5a9b, { p: [2.35, 2.62, 0.026], rough: 0.3 });
    b.add(kit.S.cyl(0.152, 0.004, 32), 0xfbfaf4, { p: [2.35, 2.62, 0.025], r: [PI / 2, 0, 0], rough: 0.5 });
    for (let i = 0; i < 12; i++) b.box(0.008, i % 3 ? 0.014 : 0.026, 0.003, 0x1a1d22, 2.35 + Math.sin(i * PI / 6) * 0.128, 2.62 + Math.cos(i * PI / 6) * 0.128, 0.029, { r: [0, 0, -i * PI / 6] });
    for (let i = 0; i < 60; i++) if (i % 5) b.box(0.0028, 0.007, 0.003, 0x565c66, 2.35 + Math.sin(i * PI / 30) * 0.138, 2.62 + Math.cos(i * PI / 30) * 0.138, 0.028, { r: [0, 0, -i * PI / 30] });
  }
  // Bàn giáo viên: gốc = mặt bàn, +Z phía thầy cô
  function teacherDecor(b) {
    b.rbox(0.23, 0.026, 0.31, 0.005, 0x7f1f24, -0.18, 0.013, 0.05, { r: [0, 0.12, 0], rough: 0.5 }).box(0.215, 0.018, 0.300, 0xf3eddc, -0.176, 0.013, 0.05, { r: [0, 0.12, 0] });
    b.box(0.19, 0.014, 0.27, 0xf6f2e6, 0.16, 0.007, 0.08, { r: [0, -0.2, 0] }).rod([0.20, 0.020, 0.0], [0.10, 0.020, 0.10], 0.0045, 0x1c2f7a);
    b.add(kit.forge.lathe([[0, 0], [0.048, 0], [0.060, 0.04], [0.052, 0.10], [0.034, 0.155], [0.044, 0.195], [0.036, 0.195], [0.028, 0.155]], 16, { axis: 'y', hard: false }), 0x4f86b8, { p: [0.48, 0, -0.12], rough: 0.2 });
    const petal = pick([0xf5c33b, 0xe8587d, 0xf6f1e6, 0xf08a3c]);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, r = i ? 0.055 + (i % 3) * 0.018 : 0, hx = 0.48 + Math.cos(a) * r, hz = -0.12 + Math.sin(a) * r, hy = 0.32 + (i % 3) * 0.035;
      b.rod([0.48, 0.17, -0.12], [hx, hy, hz], 0.0035, 0x4b7a37, { n: 4 });
      b.add(kit.S.ball(0.030, 7, 5), petal, { p: [hx, hy, hz], s: [1, 0.62, 1], rough: 0.8 }).add(kit.S.ball(0.011, 5, 4), 0xe5a92e, { p: [hx, hy + 0.018, hz] });
      b.add(kit.S.cone(0.022, 0.085, 4), 0x4e8240, { p: [0.48 + Math.cos(a + 0.5) * 0.045, 0.235, -0.12 + Math.sin(a + 0.5) * 0.045], r: [Math.sin(a + 0.5) * 0.7, 0, -Math.cos(a + 0.5) * 0.7], rough: 0.85 });
    }
  }
  // Bàn làm việc: máy tính quay về phía ghế, chồng hồ sơ, cốc bút, điện thoại bàn
  function officeDecor(b) {
    b.at([0, 0, 0], [0, PI, 0], 1, () => computer(b, -0.18));
    const n = 3 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) b.box(0.23, 0.022, 0.31, pick([0x2458a6, 0xf6f2e6, 0x2f7d4f, 0xb5322c, 0xf3eddc]), -0.42 + rnd() * 0.02, 0.012 + i * 0.023, -0.05, { r: [0, (rnd() - 0.5) * 0.2, 0], rough: 0.6 });
    b.cyl(0.036, 0.10, pick([0x23303f, 0x8a5a2e, 0x4f86b8]), -0.40, 0.05, 0.19, { n: 12, rough: 0.4 });
    for (let i = 0; i < 4; i++) b.rod([-0.40, 0.03, 0.19], [-0.40 + (rnd() - 0.5) * 0.05, 0.19, 0.19 + (rnd() - 0.5) * 0.05], 0.004, pick(INK), { n: 5 });
    b.add(kit.forge.lathe([[0, 0], [0.036, 0], [0.040, 0.085], [0.034, 0.085], [0.031, 0.012]], 14, { axis: 'y' }), 0xf4f2ea, { p: [0.55, 0, 0.16], rough: 0.2 });
  }
  function meetingDecor(b, n) {
    for (let i = 0; i < n; i++) b.at([0, 0, -i * 1.3], null, 1, () => {
      for (const k of [-1, 1]) b.box(0.30, 0.005, 0.21, 0xf8f5ec, k * 0.36, 0.004, 0.05, { r: [0, k * 0.08, 0] }).cyl(0.028, 0.19, 0xbfe0ea, k * 0.42, 0.095, -0.28, { n: 10, rough: 0.1 }).cyl(0.018, 0.022, 0x2458a6, k * 0.42, 0.200, -0.28, { n: 8 });
      if (i % 2 === 0) { b.add(kit.forge.lathe([[0, 0], [0.07, 0], [0.085, 0.05], [0.05, 0.11], [0.06, 0.14]], 16, { axis: 'y' }), 0xf3efe2, { p: [0, 0, 0], rough: 0.2 }); for (let j = 0; j < 9; j++) b.ball(0.036, j % 3 ? 0xe8587d : 0xf5c33b, Math.cos(j * 0.7) * 0.06, 0.20 + (j % 3) * 0.03, Math.sin(j * 0.7) * 0.06, { a: 7, b: 5, rough: 0.8 }); }
    });
  }
  // Tủ hồ sơ cửa kính, kệ sách, giá kho: gốc giữa chân tủ, +Z quay vào phòng, sâu 0,40 m
  function shelfUnit(b, kind) {
    const COL = [0x9b2f2b, 0x2a5b93, 0x2e7a52, 0xd09a3a, 0x5b3d7d, 0x26323f, 0xc8c1ae, 0x8a5a2e], rack = kind === 'rack', hex = rack ? 0x7f8b94 : kind === 'cabinet' ? 0xa9b4b8 : 0x9a6431, O = { rough: 0.45, metal: rack ? 0.6 : 0 };
    if (rack) for (const x of [-0.62, 0.62]) for (const z of [-0.17, 0.17]) b.box(0.035, 2.05, 0.035, hex, x, 1.025, z, O);
    else { for (const x of [-0.62, 0.62]) b.box(0.028, 2.05, 0.36, hex, x, 1.025, 0, O); b.box(1.24, 2.05, 0.014, hex, 0, 1.025, -0.173, O); }
    for (let r = 0; r < 6; r++) {
      const sy = 0.06 + r * 0.385;
      b.box(1.24, 0.024, 0.36, hex, 0, sy, 0, O);
      if (r === 5) break;
      if (rack) { for (let x = -0.55; x < 0.40;) { const w = 0.20 + rnd() * 0.18, h = 0.14 + rnd() * 0.18; if (rnd() > 0.15) b.box(w - 0.02, h, 0.26 + rnd() * 0.05, pick([0xb98d57, 0xa97f4c, 0xc9a472, 0x3b5f8a, 0xd8d2c2]), x + w / 2, sy + 0.012 + h / 2, 0, { rough: 0.85 }); x += w; } continue; }
      if (kind === 'cabinet' && r < 2) continue;
      for (let x = -0.59; x < 0.53;) {
        const w = kind === 'cabinet' ? 0.055 + rnd() * 0.02 : 0.022 + rnd() * 0.026, h = 0.22 + rnd() * 0.10;
        if (rnd() > 0.08) b.box(w - 0.002, h, 0.19 + rnd() * 0.04, pick(COL), x + w / 2, sy + 0.012 + h / 2, 0.02, { rough: 0.6, r: [0, 0, rnd() < 0.06 ? 0.12 : 0] });
        x += w;
      }
    }
    if (kind === 'cabinet') for (const x of [-0.31, 0.31]) b.box(0.60, 0.74, 0.016, 0xb6c0c3, x, 0.44, 0.185, { rough: 0.4, metal: 0.3 }).box(0.018, 0.12, 0.02, 0x3a4046, x * 0.18, 0.52, 0.20, { metal: 0.7 }).box(0.56, 0.016, 0.012, 0x8f9a9e, x, 1.985, 0.185, O);
  }

  function boardPoint(rm, lx, ly, lz) {
    const c = Math.cos(rm.board.rotY), s = Math.sin(rm.board.rotY);
    return [rm.board.x + lx * c + lz * s, rm.y + ly, rm.board.z - lx * s + lz * c];
  }
  function computer(b, x) {
    b.rbox(0.50, 0.30, 0.022, 0.008, 0x17191d, x, 0.255, 0.12, { rough: 0.35 }).box(0.47, 0.265, 0.004, 0x2d6fb5, x, 0.258, 0.107, { rough: 0.15, glow: 1.6 });
    b.box(0.30, 0.012, 0.003, 0xdfeaf5, x - 0.05, 0.335, 0.104, { glow: 1.2 }).box(0.38, 0.09, 0.003, 0x8fc1ea, x, 0.225, 0.104, { glow: 1.0 });
    b.cyl(0.016, 0.10, 0x24272c, x, 0.06, 0.13).rbox(0.20, 0.012, 0.15, 0.005, 0x24272c, x, 0.006, 0.12, { rough: 0.4 });
    b.rbox(0.38, 0.016, 0.125, 0.005, 0x23262b, x, 0.008, -0.10, { rough: 0.6 }).box(0.355, 0.004, 0.100, 0x3a3f47, x, 0.017, -0.10, { rough: 0.8 }).rbox(0.055, 0.022, 0.095, 0.010, 0x23262b, x + 0.25, 0.011, -0.10, { rough: 0.45 });
  }
  function microscope(b, x) {
    b.rbox(0.13, 0.024, 0.19, 0.010, 0x23272d, x, 0.012, 0, { rough: 0.4 }).tube([[x, 0.03, 0.07], [x, 0.16, 0.085], [x, 0.27, 0.04]], 0.017, 0xe9ebee, { rough: 0.3 });
    b.box(0.105, 0.010, 0.105, 0x2c3138, x, 0.115, -0.005).rod([x, 0.16, -0.005], [x, 0.34, 0.015], 0.020, 0xe9ebee, { n: 12, rough: 0.3 }).rod([x, 0.34, 0.015], [x, 0.39, 0.020], 0.014, 0x1b1e23, { n: 12 }).rod([x, 0.125, -0.008], [x, 0.16, -0.005], 0.009, 0xb9bec5, { n: 8, metal: 0.9, rough: 0.25 });
    for (const k of [-1, 1]) b.add(kit.S.cyl(0.020, 0.014, 12), 0x1b1e23, { p: [x + k * 0.028, 0.10, 0.075], r: [0, 0, PI / 2] });
  }
  function flasks(b, x) {
    const cols = [0x4aa3dd, 0xe05a4a, 0x63bf6e, 0xf2b83b];
    b.add(kit.forge.lathe([[0, 0], [0.056, 0], [0.060, 0.010], [0.020, 0.105], [0.018, 0.150], [0.023, 0.155]], 14, { axis: 'y', hard: false }), pick(cols), { p: [x, 0, 0.04], rough: 0.06 });
    b.box(0.22, 0.012, 0.055, 0xc79a5a, x + 0.24, 0.085, 0.03, { rough: 0.6 }).box(0.22, 0.012, 0.055, 0xc79a5a, x + 0.24, 0.008, 0.03, { rough: 0.6 });
    for (let i = 0; i < 5; i++) b.cyl(0.0095, 0.14, i % 2 ? 0xdfeef5 : pick(cols), x + 0.155 + i * 0.042, 0.082, 0.03, { n: 8, rough: 0.06 });
  }

  // ---------------------------------------------------------------------------
  // SÀN: đá mài trên, bê tông quét vôi dưới
  // ---------------------------------------------------------------------------
  for (const s of floorSlabs) {
    await rest();
    const P = layers[s.building].floors[s.floor], w = s.x2 - s.x1, d = s.z2 - s.z1, x = (s.x1 + s.x2) / 2, z = (s.z1 + s.z2) / 2;
    box(P, mats.terrazzo, w, 0.05, d, x, s.y - 0.025, z);
    box(P, mats.room, w, 0.17, d, x, s.y - 0.135, z);
  }
  const pad = (b, x1, x2, z1, z2) => box(layers[b].floors[0], mats.terrazzo, x2 - x1, 0.09, z2 - z1, (x1 + x2) / 2, -0.006, (z1 + z2) / 2, { cast: false });

  // ---------------------------------------------------------------------------
  // KHUNG MẶT TIỀN: u chạy dọc nhà, off tính từ mép hành lang ra sân
  // ---------------------------------------------------------------------------
  const H = FLOOR_H, frames = {};
  for (const [key, B] of Object.entries(buildings)) {
    await rest();
    const X = B.axis === 'X', out = B.axis === 'ZR' ? -1 : 1, rotY = X ? 0 : out * PI / 2, bays = [];
    const at = (u, off, y) => (X ? [u, y, B.hall + off] : [B.hall + out * off, y, u]);
    const bar = (P, m, a, b, y0, y1, d, off, o) => { const [x, y, z] = at((a + b) / 2, off, (y0 + y1) / 2); return X ? box(P, m, b - a, y1 - y0, d, x, y, z, o) : box(P, m, d, y1 - y0, b - a, x, y, z, o); };
    for (let i = 0; i < B.spans.length; i++) {
      const s = B.spans[i];
      if (s.t === 's') { bays.push({ a: s.a, b: s.b, stair: s.id }); continue; }
      let j = i;
      while (B.spans[j + 1]?.t === s.t) j++;
      const a = s.a, L = B.spans[j].b - a, n = Math.round(L / 4.32);
      for (let k = 0; k < n; k++) bays.push({ a: a + L * k / n, b: a + L * (k + 1) / n, closed: s.t === 'e', n: k });
      i = j;
    }
    frames[key] = { key, B, X, out, rotY, bays, at, bar, S: STYLE[key] };
  }
  const bayOf = id => { for (const F of Object.values(frames)) for (const y of F.bays) if (y.stair === id) return { ...F, ...y, mid: (y.a + y.b) / 2 }; };
  const LATTICE = new Set(['stair_a_w', 'stair_a_e', 'stair_t_n', 'stair_t_s']), SIGN_BAY = 0.16;   // gian treo biển KHU NHÀ HỌC A

  function column(S, P, x, y, z, rotY, h = H) {
    box(P, S.stripe >= S.col ? mats.red : S.wall, S.col, h, S.col - 0.02, x, y + h / 2, z, { rotY });
    if (S.stripe && S.stripe < S.col) { const o = S.col / 2 + 0.012; box(P, mats.red, S.stripe, h, 0.05, x + Math.sin(rotY) * o, y + h / 2, z + Math.cos(rotY) * o, { rotY }); }
  }
  function barrier(S, P, cx, y, cz, L, rotY, relief) {
    if (S.rail === 'bal') return parapet(P, cx, y, cz, L, rotY, { relief });
    box(P, S.wall, L, 0.84, 0.14, cx, y + 0.42, cz, { rotY });
    box(P, mats.concrete, L, 0.07, 0.24, cx, y + 0.875, cz, { rotY });
    fit.rail(P, L + 0.2, cx, y + 1.12, cz, rotY, { r: 0.024, posts: Math.max(1, Math.round(L / 1.5)), drop: 0.22 });
  }

  for (const [key, { B, X, rotY, bays, at, bar, S }] of Object.entries(frames)) {
    await rest();
    const top = B.floors - 1, [r1, r2] = B.room, lo = Math.min(B.hall, X || rotY > 0 ? r2 : r1), hi = Math.max(B.hall, X || rotY > 0 ? r2 : r1);
    if (X) pad(key, B.hallFrom, B.end, lo, hi); else pad(key, lo, hi, B.start, B.end);
    for (const s of B.spans) if (s.t === 's') { if (X) pad(key, s.a, s.b, r1, r2); else pad(key, r1, r2, s.a, s.b); }
    for (let f = 0; f <= top; f++) {
      const K = fk(key, f), P = K.group, y = f * H;
      for (const u of [B.start, ...bays.map(b => b.b)]) { const [x, , z] = at(u, 0, 0); column(S, P, x, y, z, rotY); }
      // Dải dầm đầu sàn, gờ chỉ, thanh chắn nắng trắng dưới dầm
      bar(P, S.band, B.start - 0.15, B.end + 0.15, y + H - 0.30, y + H - (f === top ? 0.10 : -0.03), 0.36, 0);
      if (key === 'a') for (const [h, d, dy] of [[0.055, 0.56, -0.02], [0.050, 0.50, -0.265]]) bar(P, mats.concrete, B.start - 0.2, B.end + 0.2, y + H + dy - h / 2, y + H + dy + h / 2, d, 0);
      if (f === top && key !== 'a') bar(P, S.wall, B.start - 0.12, B.end + 0.12, y + H - 0.72, y + H - 0.28, 0.24, 0.02);
      bays.forEach((b, i) => {
        if (b.closed) return;
        const mid = (b.a + b.b) / 2, w = b.b - b.a, [px, py, pz] = at(mid, 0, y + H - 0.63);
        if (key === 'a' && f === top && !b.stair) fit.arch(P, S.wall, w - 0.40, 0.74, 0.50, 0.26, px, py, pz, rotY);
        else if (!b.stair) bar(P, mats.concrete, b.a + 0.2, b.b - 0.2, y + H - (f === top ? 0.92 : 0.62), y + H - (f === top ? 0.82 : 0.52), 0.07, 0.12);
        if (i % 2 === 0) {
          const [lx, , lz] = at(mid, -1.35, 0), cy = ceilingOf(key, f);
          K.ext.cyl(0.125, 0.05, 0xe9e4d4, lx, cy - 0.025, lz, { n: 16, rough: 0.4 }).add(kit.S.cyl(0.105, 0.045, 16, 0.080), 0xfff0cd, { p: [lx, cy - 0.070, lz], r: [PI, 0, 0], glow: 3.2, rough: 0.4 });
        }
      });
    }
  }

  // Lan can: theo đúng danh sách va chạm trong campus.js, cắt theo gian để né cột
  for (const r of rails) {
    await rest();
    const F = frames[r.building], hall = Math.abs(r.at - F.B.hall) < 0.01 && (r.axis === 'x') === F.X, rotY = r.axis === 'x' ? (r.out > 0 ? 0 : PI) : r.out * PI / 2, parts = [];
    if (hall) for (const b of F.bays) { const a = Math.max(r.a, b.a), c = Math.min(r.b, b.b); if (c - a > 0.5) parts.push({ a: a + 0.21, b: c - 0.21, bay: b }); }
    if (!parts.length) { const n = Math.max(1, Math.round((r.b - r.a) / 4.4)); for (let i = 0; i < n; i++) parts.push({ a: r.a + (r.b - r.a) * i / n, b: r.a + (r.b - r.a) * (i + 1) / n }); }
    for (const f of r.floors) for (const { a, b, bay } of parts) {
      if (bay && (LATTICE.has(bay.stair) || bay.stair === 'stair_h')) continue;
      const c = (a + b) / 2, named = r.building === 'a' && f === 3 && Math.abs(c - SIGN_BAY) < 0.3;
      barrier(F.S, layers[r.building].floors[f], r.axis === 'x' ? c : r.at, f * H, r.axis === 'x' ? r.at : c, b - a, rotY, r.building === 'a' && !!bay && !bay.stair && bay.n % 2 === 1 && !named);
    }
  }

  // ---------------------------------------------------------------------------
  // HÀNH LANG NỐI GIỮA CÁC DÃY
  // ---------------------------------------------------------------------------
  const flatRoof = (parent, x1, x2, z1, z2, y, mat = mats.roofGrey) => {
    box(parent, mats.concrete, x2 - x1, 0.30, z2 - z1, (x1 + x2) / 2, y - 0.17, (z1 + z2) / 2);
    box(parent, mat, x2 - x1 - 0.1, 0.05, z2 - z1 - 0.1, (x1 + x2) / 2, y + 0.005, (z1 + z2) / 2, { cast: false });
  };
  for (const l of links) {
    await rest();
    const S = STYLE[l.building], n = l.floors.length, alongZ = l.z2 - l.z1 > l.x2 - l.x1, xs = [l.x1, l.x2], L = l.z2 - l.z1, k = Math.max(1, Math.round(L / 4.2));
    pad(l.building, l.x1, l.x2, l.z1, l.z2);
    for (const f of l.floors) {
      const P = fk(l.building, f).group, y = f * H;
      if (alongZ) for (const x of xs) {
        for (let i = 0; i <= k; i++) column(S, P, x, y, l.z1 + (i === 0 ? 0.24 : i === k ? L - 0.24 : L * i / k), x < (l.x1 + l.x2) / 2 ? -PI / 2 : PI / 2);
        box(P, S.wall, 0.28, 0.40, L, x, y + H - 0.28, (l.z1 + l.z2) / 2);
      } else for (const z of [l.z1, l.z2]) {
        column(S, P, l.x2 - 0.2, y, z, z < (l.z1 + l.z2) / 2 ? PI : 0);
        box(P, S.wall, l.x2 - l.x1, 0.40, 0.28, (l.x1 + l.x2) / 2, y + H - 0.28, z);
      }
      const lamp = [(l.x1 + l.x2) / 2, y + H - 0.24, (l.z1 + l.z2) / 2];
      fk(l.building, f).ext.cyl(0.125, 0.05, 0xe9e4d4, ...lamp, { n: 16, rough: 0.4 }).add(kit.S.cyl(0.105, 0.045, 16, 0.080), 0xfff0cd, { p: [lamp[0], lamp[1] - 0.045, lamp[2]], r: [PI, 0, 0], glow: 3.2, rough: 0.4 });
    }
    const R = layers[l.building].roof, y = n * H;
    if (l.roof === 'hip') hipRoof(l.x2 - l.x1 + 0.2, 1.15, L - 0.6, (l.x1 + l.x2) / 2, y + 0.12, (l.z1 + l.z2) / 2, R, 0.28);
    else flatRoof(R, l.x1 - 0.25, l.x2 + 0.25, l.z1 + (l.id === 'ta' ? 0.02 : -0.1), l.z2 + 0.1, y + 0.08);
  }

  // ---------------------------------------------------------------------------
  // CẦU THANG CHỮ U
  // ---------------------------------------------------------------------------
  const STEPS = 9, HALF = FLOOR_H / 2;
  for (const st of staircases) for (let f = 0; f < st.floors - 1; f++) {
    await rest();
    const P = fk(st.building, f).group, base = f * FLOOR_H, alongZ = st.axis === 'Z';
    // Hệ tọa độ thang: u dọc hướng leo (0 = sảnh, run = chiếu nghỉ), v ngang.
    const [v1, v2] = alongZ ? [st.x1, st.x2] : [st.z1, st.z2], vm = (v1 + v2) / 2;
    const entry = alongZ ? st.z2 : st.entrySide === '+X' ? st.x2 : st.x1, dir = alongZ || st.entrySide === '+X' ? -1 : 1;
    const run = (alongZ ? st.z2 - st.z1 : st.x2 - st.x1) - 1.5, fw = (v2 - v1) / 2 - 0.08, tread = run / STEPS;
    const at = (u, v, y) => (alongZ ? [v, y, entry + dir * u] : [entry + dir * u, y, v]);
    const step = (u, v, y) => { const [x, yy, z] = at(u, v, y); put(P, U.stairStep, mats.terrazzo, mat4(x, yy, z, fw, 0.20, tread + 0.03, alongZ ? 0 : PI / 2)); };
    for (let i = 0; i < STEPS; i++) {
      const t = (i + 0.5) / STEPS;
      step(t * run, (v1 + vm) / 2, base + t * HALF - 0.10);
      step(run - t * run, (vm + v2) / 2, base + HALF + t * HALF - 0.10);
    }
    const [lx, , lz] = at(run + 0.75, vm, 0);
    box(P, mats.terrazzo, alongZ ? v2 - v1 : 1.5, 0.05, alongZ ? 1.5 : v2 - v1, lx, base + HALF - 0.025, lz);
    box(P, mats.concrete, alongZ ? v2 - v1 : 1.5, 0.15, alongZ ? 1.5 : v2 - v1, lx, base + HALF - 0.125, lz);
    fit.stairSlab(P, mats.concrete, at(0, (v1 + vm) / 2, base), at(run, (v1 + vm) / 2, base + HALF), fw);
    fit.stairSlab(P, mats.concrete, at(run, (vm + v2) / 2, base + HALF), at(0, (vm + v2) / 2, base + FLOOR_H), fw);
    fit.stairRail(P, at(0.05, vm - 0.10, base), at(run, vm - 0.10, base + HALF), 11);
    fit.stairRail(P, at(run, vm + 0.10, base + HALF), at(0.05, vm + 0.10, base + FLOOR_H), 11);
    // Rào chắn miệng giếng thang ở tầng trên cùng
    if (f === st.floors - 2) fit.stairRail(layers[st.building].floors[f + 1], at(0.06, v1 + 0.08, base + FLOOR_H), at(0.06, vm - 0.10, base + FLOOR_H), 8);
    const [sx, , sz] = at(-0.05, (v1 + vm) / 2, 0);
    sign(`↑ TẦNG ${f + 2}`, 1.12, 0.30, sx, base + 2.62, sz, P, '#1e5b3a', '#ffefad', alongZ ? 0 : st.entrySide === '+X' ? PI / 2 : -PI / 2, { style: 'hang' });
  }

  // Mặt sau buồng thang: gạch bông gió; nhà bộ môn là vách kính
  const well = (P, o, w, hy, hh) => {
    const rotY = wallRun(P, { inner: o.outer ?? mats.wall, ...o, glazed: false, ledge: false, skirt: false, t: 0.26, sill: hy - hh / 2, head: hy + hh / 2, wins: [{ c: o.c, w }] });
    fit.breeze(P, mats.concrete, w, hh, o.axis === 'x' ? o.c : o.at, o.y + hy, o.axis === 'x' ? o.at : o.c, rotY, 0.28);
  };
  await rest();
  for (const [key, { B, X, out, S }] of Object.entries(frames)) B.spans.forEach((s, i) => {
    if (s.t !== 's') return;
    for (let f = 0; f < B.floors; f++) {
      const P = fk(key, f).group, y = f * H, c = (s.a + s.b) / 2;
      if (X) {
        const at = B.room[0] + 0.13, x = s.a + 2.79;
        if (f) { well(P, { axis: 'x', at, a: s.a, b: s.b, c, out: -1, y }, 2.9, 1.85, 2.52); fit.stairRail(P, [x, y, B.room[0] + 0.3], [x, y, B.room[1] - 0.15], 24); continue; }
        // Tầng trệt chừa lối đi xuyên ra sân sau
        well(P, { axis: 'x', at, a: s.a, b: s.a + 2.86, c: s.a + 1.43, out: -1, y }, 1.96, 1.80, 2.10);
        box(P, mats.wall, 1.04, H - 2.55, 0.26, s.b - 0.52, 2.55 + (H - 2.55) / 2, at); box(P, mats.concrete, 1.10, 0.09, 0.34, s.b - 0.54, 2.52, at);
        box(P, mats.wall, 0.14, 2.5, B.room[1] - B.room[0] - 0.1, x, 1.25, (B.room[0] + B.room[1]) / 2 - 0.05);
        sign('LỐI RA SÂN SAU ↑', 1.0, 0.24, s.b - 0.54, 2.30, B.room[1] - 0.6, P, '#1d5e45', '#fff4cc', 0, { style: 'hang' });
      } else {
        const wx = out > 0 ? B.room[0] + 0.13 : B.room[1] - 0.13, o = { axis: 'z', at: wx, a: s.a, b: s.b, c, out: -out, y, outer: S.wall, inner: key === 'd' ? mats.room : S.wall };
        if (key === 'd') wallRun(P, { ...o, wins: [{ c, w: 2.5 }], sill: 0.80, head: 2.90, wood: S.wood, skirt: false }); else well(P, o, 2.5, 1.85, 2.52);
        const end = i === 0 ? -1 : i === B.spans.length - 1 ? 1 : 0;
        if (end) wallRun(P, { axis: 'x', at: (end < 0 ? s.a : s.b) - end * 0.07, a: B.room[0], b: B.room[1], out: end, y, t: 0.14, outer: S.wall, wood: S.wood, skirt: false, wins: [] });
      }
    }
  });

  // ---------------------------------------------------------------------------
  // CÁC MẶT THANG NHÌN RA SÂN: tháp chữ, nan đứng, vách hoa, sảnh có bồn cây
  // ---------------------------------------------------------------------------
  const LEAF = [0x4f7f3a, 0x5c8f43, 0x3f6d33, 0x6d9a4a];
  // Mái sảnh kiêm bồn cây ở cao độ tầng 2
  function planter(o, mat, depth = 1.5) {
    const P = fk(o.key, 1), a = o.a - 0.25, b = o.b + 0.25, g = P.group;
    o.bar(g, mats.concrete, a, b, H - 0.32, H - 0.18, depth, 0.2 + depth / 2);
    o.bar(g, mat, a, b, H - 0.32, H + 0.34, 0.12, 0.2 + depth);
    for (const u of [a + 0.06, b - 0.06]) o.bar(g, mat, u - 0.06, u + 0.06, H - 0.32, H + 0.34, depth, 0.2 + depth / 2);
    o.bar(g, mats.soil, a + 0.12, b - 0.12, H - 0.18, H + 0.16, depth - 0.12, 0.2 + depth / 2, { cast: false });
    for (let i = 0; i < 11; i++) { const [x, y, z] = o.at(a + 0.35 + (b - a - 0.7) * i / 10, 0.45 + rnd() * (depth - 0.6), H + 0.30 + rnd() * 0.12); P.ext.add(kit.S.ball(0.24 + rnd() * 0.12, 7, 5), pick(LEAF), { p: [x, y, z], s: [1.15, 0.85, 1], r: [rnd(), rnd() * 3, 0], rough: 0.95 }); }
    const [x, , z] = o.at(o.mid, 1.15, 0);
    box(layers[o.key].floors[0], mats.terrazzo, o.X ? b - a + 0.6 : 2.3, 0.05, o.X ? 2.3 : b - a + 0.6, x, 0.032, z, { cast: false });
  }
  // Đầu hồi nhô lên khỏi mái có chữ
  function pediment(o, words, w) {
    const { key } = o, h = o.B.floors * H, pts = [[-w / 2, -0.55], [w / 2, -0.55], [w / 2, 0.42], [w * 0.20, 0.72], [0, 1.0], [-w * 0.20, 0.72], [-w / 2, 0.42]], [x, y, z] = o.at(o.mid, 0.66, h);
    const g = new T.ExtrudeGeometry(new T.Shape(pts.map(p => new T.Vector2(...p))), { depth: 0.24, bevelEnabled: false }).translate(0, 0, -0.12);
    fit.merger.add(layers[key].roof, STYLE[key].wall, g, place([x, y, z], [0, o.rotY, 0]).clone());
    const [sx, sy, sz] = o.at(o.mid, 0.80, h + 0.12);
    sign(words, w * 0.80, 0.50, sx, sy, sz, layers[key].roof, '#ecd9a4', '#a5231c', o.rotY, { style: 'letters', frame: false });
  }
  const lattice = (o, f, y0, y1, off, mat = mats.concrete) => { const [x, y, z] = o.at(o.mid, off, (y0 + y1) / 2); fit.breeze(layers[o.key].floors[f], mat, o.b - o.a - 0.5, y1 - y0, x, y, z, o.rotY, 0.32); };

  await rest();
  {
    // Tháp chữ NGUYỄN TRÃI đầu trái dãy A
    const o = bayOf('stair_a_w'), R = layers.a.roof, top = 4 * H;
    planter(o, mats.red, 1.3);
    await rest();
    for (let f = 1; f < 4; f++) {
      const P = layers.a.floors[f], y = f * H;
      for (const u of [o.a + 0.02, o.b - 0.02]) o.bar(P, mats.red, u - 0.16, u + 0.16, y - (f === 1 ? 0.2 : 0), y + H, 0.92, 0.42);
      if (f < 3) lattice(o, f, y + 0.1, y + H - 0.1, 0.62); else { lattice(o, f, y + 0.1, y + 1.5, 0.62); o.bar(P, mats.concrete, o.a + 0.14, o.b - 0.14, y + 1.5, y + H, 0.14, 0.78); }
      o.bar(P, mats.concrete, o.a, o.b, y - 0.1, y + 0.1, 0.30, 0.62);
    }
    o.bar(R, STYLE[o.key]?.wall ?? mats.wall, o.a - 0.12, o.b + 0.12, top - 0.02, top + 1.55, 1.9, -0.12);
    o.bar(R, mats.concrete, o.a - 0.14, o.b + 0.14, top - 0.02, top + 1.55, 0.10, 0.86);
    o.bar(R, mats.roofGrey, o.a - 0.45, o.b + 0.45, top + 1.55, top + 1.75, 2.7, -0.10);
    const name = (words, w, h, y) => { const [x, yy, z] = o.at(o.mid, 0.925, y); sign(words, w, h, x, yy, z, R, '#efe6e2', '#a5231c', 0, { style: 'letters', frame: false }); };
    name('TRƯỜNG THPT', 1.7, 0.30, top + 1.22); name('NGUYỄN TRÃI', 3.5, 0.66, top + 0.62);
  }
  await rest();
  {
    // Nan bê tông đứng có hoa sen đầu phải dãy A
    const o = bayOf('stair_a_e');
    planter(o, mats.red, 1.2);
    await rest();
    for (let f = 1; f < 5; f++) {
      const P = f < 4 ? layers.a.floors[f] : layers.a.roof, y0 = f * H, y1 = f < 4 ? y0 + H : y0 + 0.85;
      for (let i = 0; i < 7; i++) { const u = o.a + 0.42 + (o.b - o.a - 0.84) * i / 6; o.bar(P, mats.concrete, u - 0.06, u + 0.06, y0, y1, 0.26, 0.80); }
      if (f < 4) o.bar(P, mats.concrete, o.a + 0.3, o.b - 0.3, y0 + 0.02, y0 + 0.22, 0.34, 0.80); else o.bar(P, mats.concrete, o.a + 0.2, o.b - 0.2, y1, y1 + 0.14, 0.40, 0.80);
      if (f > 1 && f < 4) fk('a', f).ext.at(o.at(o.mid, 0.97, y0 + 1.75), [0, o.rotY, 0], 1, b => {
        for (const [a, s] of [[0, 1], [0.42, 0.92], [-0.42, 0.92], [0.85, 0.78], [-0.85, 0.78], [1.25, 0.62], [-1.25, 0.62]]) b.add(kit.S.ball(0.34, 10, 7), 0xe6d3a6, { p: [Math.sin(a) * 0.36, Math.cos(a) * 0.30, 0], r: [0, 0, -a], s: [0.34 * s, s, 0.16], rough: 0.7 });
        b.box(1.5, 0.05, 0.05, 0xe6d3a6, 0, -0.12, 0, { rough: 0.7 });
      });
    }
  }
  await rest();
  for (const id of ['stair_t_n', 'stair_t_s']) { const o = bayOf(id); planter(o, mats.red); for (const f of [1, 2]) lattice(o, f, f * H + 0.06, f * H + H - 0.34, 0.02); }
  { const o = bayOf('stair_t_s'); pediment(o, 'KHU NHÀ THTN', 5.0); }
  { const o = bayOf('stair_b'); planter(o, mats.yellow); }
  await rest();
  {
    const o = bayOf('stair_c');
    planter(o, mats.yellow); pediment(o, 'KHU NHÀ HỌC C', 4.6);
    await rest();
    for (let f = 0; f < 3; f++) for (const u of [o.a, o.b]) o.bar(layers.c.floors[f], mats.red, u - 0.26, u + 0.26, f * H, f * H + H, 0.46, 0.06);
    lattice(o, 1, H + 1.0, 2 * H - 0.34, 0.0, mats.red);
  }
  await rest();
  {
    // Chữ KHU NHÀ HỌC B trên diềm mái
    const F = frames.b, u = F.bays[3].a, [x, y, z] = F.at(u, 0.80, 3 * H + 0.10);
    F.bar(layers.b.roof, mats.yellow, u - 2.5, u + 2.5, 3 * H - 0.24, 3 * H + 0.46, 0.10, 0.72);
    sign('KHU NHÀ HỌC B', 4.4, 0.54, x, y, z, layers.b.roof, '#ecd9a4', '#a5231c', F.rotY, { style: 'letters', frame: false });
  }
  sign('KHU NHÀ HỌC A', 3.3, 0.42, SIGN_BAY, 3 * H + 0.55, buildings.a.hall + 0.17, layers.a.floors[3], '#f3ead0', '#a5231c', 0, { style: 'letters' });
  await rest();
  {
    // Sảnh nhà hiệu bộ: mái rộng trên bốn cột, vách kính tầng 2, băng chữ đỏ tầng 3
    const o = bayOf('stair_h'), P0 = layers.h.floors[0], P1 = layers.h.floors[1], P2 = layers.h.floors[2], a = porch.z1, b = porch.z2, d = porch.depth;
    o.bar(P1, mats.concrete, a, b, H - 0.34, H - 0.06, d, d / 2 + 0.05); o.bar(P1, mats.concrete, a, b, H - 0.40, H + 0.22, 0.14, d + 0.05);
    await rest();
    for (const u of [a + 0.07, b - 0.07]) o.bar(P1, mats.concrete, u - 0.07, u + 0.07, H - 0.40, H + 0.22, d, d / 2 + 0.05);
    await rest();
    for (const [x, z] of porch.cols) fk('h', 0).ext.cyl(0.16, H - 0.72, 0xd9d2c2, x, (H - 0.72) / 2, z, { n: 16, rough: 0.55 }).box(0.52, 0.34, 0.52, 0xe6dfd0, x, H - 0.55, z, { rough: 0.6 }).box(0.46, 0.22, 0.46, 0xc9c1b1, x, 0.11, z, { rough: 0.7 });
    box(P0, mats.terrazzo, d - 0.2, 0.05, b - a, buildings.h.hall + (d - 0.2) / 2, 0.032, (a + b) / 2, { cast: false });
    const [wx, wy, wz] = o.at(o.mid, 0, H + 1.62); fit.window(P1, o.b - o.a - 0.40, 3.0, wx, wy, wz, o.rotY, { open: false, mat: mats.dark });
    o.bar(P2, mats.concrete, o.a, o.b, 2 * H, 3 * H - 0.3, 0.14, 0);
    const W = o.b - o.a + 0.2, [bx, by, bz] = o.at(o.mid, 0.25, 2 * H + 1.62);
    o.bar(P2, mats.red, o.a - 0.12, o.b + 0.12, 2 * H + 0.16, 2 * H + 3.08, 0.06, 0.20);
    panel('hieubo', W, 2.86, (c, w, h) => {
      c.fillStyle = '#c4201f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#f6d264'; c.lineWidth = h * 0.012; c.strokeRect(h * 0.03, h * 0.03, w - h * 0.06, h * 0.94);
      ['PHẤN ĐẤU TRỞ THÀNH', 'NHÀ TRƯỜNG VĂN HÓA', 'NHÀ GIÁO MẪU MỰC', 'HỌC SINH THANH LỊCH'].forEach((t, i) => kit.fitText(c, t, w / 2, h * (0.17 + i * 0.22), w * 0.88, h * (i ? 0.15 : 0.12), { weight: i ? 900 : 700, fill: '#ffdf6e' }));
    }, P2, [bx, by, bz], [0, o.rotY, 0], 110);
  }

  // ---------------------------------------------------------------------------
  // CHI TIẾT NGOÀI NHÀ: chân tường, ống nước, bình chữa cháy, cục nóng điều hòa
  // ---------------------------------------------------------------------------
  const PVC = 0xe2ddcf;
  function pipe(bName, x, z, nx, nz) {
    for (let f = 0; f <= topFloor(bName); f++) {
      const b = fk(bName, f).ext, y = f * FLOOR_H, px = x + nx * 0.085, pz = z + nz * 0.085;
      b.cyl(0.055, FLOOR_H, PVC, px, y + FLOOR_H / 2, pz, { n: 10, rough: 0.45 }).cyl(0.066, 0.11, PVC, px, y + 0.10, pz, { n: 10, rough: 0.45 });
      for (const h of [0.9, 2.7]) b.box(nx ? 0.10 : 0.15, 0.03, nx ? 0.15 : 0.10, 0x8d9094, x + nx * 0.05, y + h, z + nz * 0.05, { metal: 0.6, rough: 0.45 });
    }
  }
  function extinguisher(bName, f, x, z, rotY) {
    const b = fk(bName, f).ext;
    b.at([x, f * FLOOR_H, z], [0, rotY, 0], 1, () => {
      b.rbox(0.42, 0.66, 0.05, 0.01, 0xb3231f, 0, 1.10, 0.03, { rough: 0.45 }).box(0.36, 0.60, 0.02, 0x741512, 0, 1.10, 0.05);
      b.cyl(0.062, 0.40, 0xd02a22, 0, 1.03, 0.11, { n: 14, rough: 0.28 }).add(kit.S.ball(0.062, 14, 6), 0xd02a22, { p: [0, 1.23, 0.11], s: [1, 0.6, 1], rough: 0.28 });
      b.cyl(0.018, 0.07, 0x23262a, 0, 1.29, 0.11).box(0.03, 0.02, 0.11, 0x23262a, 0, 1.33, 0.14).tube([[0.02, 1.29, 0.13], [0.085, 1.22, 0.15], [0.075, 1.00, 0.16]], 0.009, 0x16181b, { n: 5 });
      b.box(0.085, 0.13, 0.004, 0xf4e9c8, 0, 1.05, 0.172);
    });
  }
  for (const [key, { B, X, out }] of Object.entries(frames)) {
    await rest();
    const [r1, r2] = B.room, back = X || out > 0 ? r1 : r2, n = X || out > 0 ? -1 : 1, P = layers[key].floors[0];
    const plinth = (w, d, x, z) => box(P, mats.plinth, w, 0.42, d, x, 0.19, z);
    for (const s of B.spans) {
      const b = s.pass ? s.pass[0] : s.b, c = (s.a + b) / 2;
      if (X) plinth(b - s.a + 0.02, 0.05, c, back + n * 0.02); else plinth(0.05, b - s.a + 0.02, back + n * 0.02, c);
    }
    for (const [u, k] of [[B.start, -1], [B.end, 1]]) if (X) plinth(0.05, r2 - r1, u + k * 0.02, (r1 + r2) / 2); else plinth(r2 - r1, 0.05, (r1 + r2) / 2, u + k * 0.02);
    for (const u of [B.start + 0.3, ...B.spans.slice(1).map(s => s.a)]) if (X) pipe(key, u, back, 0, n); else pipe(key, back, u, n, 0);
    // Bình chữa cháy ở mép buồng thang, mỗi tầng một bộ
    for (const s of B.spans) if (s.t === 's' && s.b < B.end - 1) for (let f = 0; f < B.floors; f++) { const u = X ? s.b + 0.34 : s.a > B.start + 1 ? s.a - 0.34 : B.end - 4.3; if (X) extinguisher(key, f, u, r2, 0); else extinguisher(key, f, out > 0 ? r2 : r1, u, out * PI / 2); }
  }
  function acUnit(b, x, y, z, rotY) {
    b.at([x, y, z], [0, rotY, 0], 1, () => {
      b.rbox(0.82, 0.56, 0.30, 0.02, 0xe6e4dc, 0, 0, 0.24, { rough: 0.5 }).add(kit.S.torus(0.205, 0.012, 20, 4), 0xb7b8b5, { p: [-0.13, 0, 0.395] });
      b.add(kit.S.cyl(0.195, 0.006, 18), 0x2c3034, { p: [-0.13, 0, 0.391], r: [PI / 2, 0, 0], rough: 0.8 });
      for (let i = 0; i < 4; i++) b.box(0.39, 0.008, 0.008, 0xb7b8b5, -0.13, 0, 0.402, { r: [0, 0, i * PI / 4] });
      for (const k of [-0.3, 0.3]) b.box(0.04, 0.04, 0.42, 0x8d9094, k, -0.30, 0.20, { metal: 0.6, rough: 0.45 });
      b.tube([[0.36, -0.12, 0.10], [0.44, -0.10, 0.05], [0.46, 0.35, 0.03], [0.46, 0.62, 0.0]], 0.022, 0xe6e4dc, { n: 6 });
    });
  }
  for (const rm of classrooms) {
    await rest();
    if (!/TIN HỌC|BỘ MÔN|STEM|THƯ VIỆN|HIỆU|VĂN PHÒNG|KẾ TOÁN|HỌP|TIẾP DÂN|TỔ /.test(rm.name)) continue;
    const X = rm.orient === 'X', L = rm.orient === 'ZL', u = (X ? rm.x1 : rm.z1) + 0.62;
    acUnit(fk(rm.building, rm.floor).ext, X ? u : L ? rm.x1 : rm.x2, rm.y + 0.62, X ? rm.z1 : u, X ? PI : L ? -PI / 2 : PI / 2);
  }

  // ---------------------------------------------------------------------------
  // MÁI: tôn đỏ bốn dốc; nhà bộ môn mái bằng có tường chắn, bồn nước, thang sắt
  // ---------------------------------------------------------------------------
  for (const [key, a, b, h, over, old] of [['a', 0, 0, 3.0, 0.65], ['t', 0.62, 0.55, 2.3, 0.58, true], ['h', 0.55, 0, 2.2, 0.55], ['b', 0.62, 0.55, 2.3, 0.58], ['c', 0.55, 0, 2.3, 0.58]]) {
    await rest();
    const { B, X } = frames[key], u1 = B.start + a, u2 = B.end - b, v1 = Math.min(B.room[0], B.hall), v2 = Math.max(B.room[1], B.hall), y = B.floors * H + 0.14;
    if (X) hipRoof(u2 - u1 + 0.4, h, v2 - v1, (u1 + u2) / 2, y, (v1 + v2) / 2, layers[key].roof, over, !!old);
    else hipRoof(v2 - v1, h, u2 - u1, (v1 + v2) / 2, y, (u1 + u2) / 2, layers[key].roof, over, !!old);
  }
  await rest();
  {
    const B = buildings.d, R = layers.d.roof, x1 = B.hall - 0.55, x2 = B.room[1] + 0.45, z1 = B.start - 0.45, z2 = B.end + 0.30, y = 4 * H, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, b = kit.Batch('roof_d');
    box(R, mats.pale, x2 - x1, 0.48, z2 - z1, cx, y - 0.08, cz);
    box(R, mats.roofPink, x2 - x1 - 0.3, 0.03, z2 - z1 - 0.3, cx, y + 0.165, cz, { cast: false });
    await rest();
    for (const x of [x1 + 0.09, x2 - 0.09]) { box(R, mats.pale, 0.18, 0.55, z2 - z1, x, y + 0.42, cz); box(R, mats.concrete, 0.26, 0.06, z2 - z1 + 0.08, x, y + 0.72, cz); }
    await rest();
    for (const z of [z1 + 0.09, z2 - 0.09]) { box(R, mats.pale, x2 - x1 - 0.36, 0.55, 0.18, cx, y + 0.42, z); box(R, mats.concrete, x2 - x1, 0.06, 0.26, cx, y + 0.72, z); }
    await rest();
    for (const z of [B.start + 12, B.end - 14]) {
      box(R, mats.pale, 3.0, 0.50, 1.7, cx + 1.6, y + 0.42, z);
      for (const k of [-0.75, 0.75]) b.cyl(0.55, 1.35, k < 0 ? 0xc8d0d6 : 0x3f86c4, cx + 1.6 + k, y + 1.36, z, { n: 20, rough: k < 0 ? 0.28 : 0.5, metal: k < 0 ? 0.8 : 0 }).add(kit.S.cyl(0.18, 0.12, 12), 0x2b3138, { p: [cx + 1.6 + k, y + 2.10, z] });
    }
    // Thang sắt lên mái ở đầu hồi phía nam
    await rest();
    for (const k of [-0.2, 0.2]) b.rod([B.room[1] - 1.6 + k, 4.0, B.end + 0.16], [B.room[1] - 1.6 + k, y + 1.3, B.end + 0.38], 0.02, 0x4a5158, { n: 6, metal: 0.6 });
    await rest();
    for (let i = 0; i < 36; i++) { const t = i / 35; b.rod([B.room[1] - 1.8, 4.1 + t * (y - 3.0), B.end + 0.16 + t * 0.2], [B.room[1] - 1.4, 4.1 + t * (y - 3.0), B.end + 0.16 + t * 0.2], 0.012, 0x4a5158, { n: 5, metal: 0.6 }); }
    b.build(R, { cast });
  }

  // ---------------------------------------------------------------------------
  // XUẤT MESH + BẬT/TẮT NỘI THẤT THEO KHOẢNG CÁCH
  // ---------------------------------------------------------------------------
  await rest();
  bake();
  await rest();
  bakeProps();
  fit.flush();
  await rest();
  for (const K of floorKit.values()) { await rest(); K.ext.build(K.group, { cast: !mobile }); }
  const interiors = [...chunks.values()];
  const eye = V(0, 0, 0);
  // Chỉ bật nội thất nào mắt thấy được: đủ gần để nhìn qua cửa sổ, hoặc tầng đang bị cắt mái (exposed[tòa] = số tầng còn lại).
  // Đứng trong nhà thì sàn và trần che hết các tầng khác của chính tòa đó.
  function updateInteriors(x, y, z, reach, exposed = null) {
    eye.set(x, y + 1.2, z);
    for (const K of interiors) {
      const { box, floor, home: h } = K, kept = exposed?.[K.building] ?? 9, d = box.distanceToPoint(eye);
      const home = x > h[0] && x < h[1] && z > h[2] && z < h[3], level = y / FLOOR_H - floor;
      K.inside.visible = kept === floor + 1 && kept < 9 ? d < 46 : home ? level > -0.6 && level < 1 && d < Math.max(reach, 14) : d < reach;
    }
  }
  // Ảnh phản chiếu dưới nước không cần thấy trong lớp học có gì
  let parked = [];
  function parkInteriors(away) {
    if (away) { parked = interiors.filter(K => K.inside.visible); for (const K of parked) K.inside.visible = false; }
    else { for (const K of parked) K.inside.visible = true; parked = []; }
  }
  // Bộ dựng tường, hộp, instance dùng lại cho phòng bảo vệ, căng tin... (gọi bake() + fit.flush() sau khi xong)
  return { updateInteriors, parkInteriors, interiors, tools: { put, box, mat4, unitBox, bake, wallRun, spread } };
}
