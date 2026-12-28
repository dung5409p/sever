// =============================================================================
// CAMPUS YARDS - khuôn viên cây cối, bãi xe, vườn hoa quanh các dãy nhà (dựng theo flycam và video thật)
//   sân sau : vạt đất cỏ có cây cao chống cọc, đèn pha, đoạn tường quây tôn gỉ, dãy mái tôn đỏ dọc tường sau
//   phía tây: hàng cau vua giữa nhà thực hành và sân cỏ, khối vệ sinh sau nhà hiệu bộ
//   phía đông: cây bên lán xe, dải cỏ sau nhà B - C, bồn cây đầu hồi
//   trước cổng: bãi ô tô, cây bóng mát
//   Vị trí và va chạm lấy từ campus.js
// =============================================================================
import { grassBank, bankEdge, bankTrees, backBeds, parkTrees, shedTrees, palmStrip, floodlight, bedB, hedges, carPark, bikeRow, backShed, buildings } from '/campus.js';
import { mulberry } from '/item-forge-core.js';

const { PI, sin, cos, round, hypot } = Math;

export async function createCampusYards(T, { scene, kit, mats, flora, vehicles, props, signage, mobile = false, rest = async () => {} }) {
  const { S } = kit, M = kit.Merger();
  const STEEL = { rough: .42, metal: .70 }, SHADE = { rough: .9 }, WOOD = { rough: .85 }, WHITE = 0xe9ebe6;
  const zones = [];
  const zone = name => {
    const g = new T.Group(), p = flora.plot('yard_' + name, { cast: !mobile }); g.name = 'zone_yard_' + name; scene.add(g);
    const Z = { g, b: kit.Batch('yard_' + name), F: p.F, G: p.G }; zones.push(Z); return Z;
  };
  const BACK = zone('back'), WEST = zone('west'), EAST = zone('east'), FRONT = zone('front');
  const bx = (Z, m, w, h, d, x, y, z, r) => M.add(Z.g, m, S.box(1, 1, 1), [x, y, z], r, [w, h, d]);
  const shrub = (Z, x, z, k, cells, n = 30, y = .05) => flora.bush(x, y + k * .70, z, [k, k * .86, k], cells, { F: Z.F, n, size: .20 + k * .24, seed: round(Math.abs(x * 13 + z * 7)) + 60 });

  // Bãi cỏ thấp sát mặt sân; per: khoảng cách giữa hai bụi cỏ
  function lawn(Z, x1, x2, z1, z2, seed, { top = .035, per = 1.3, edge = [1, 1, 1, 1], skip = null } = {}) {
    const w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, r = mulberry(seed), t = .12;
    bx(Z, mats.lawn, w, .08, d, cx, top - .04, cz);
    [[z1, 0], [z2, 1]].forEach(([z, i]) => edge[i] && bx(Z, mats.concrete, w + t, .11, t, cx, .055, z)); [[x1, 2], [x2, 3]].forEach(([x, i]) => edge[i] && bx(Z, mats.concrete, t, .11, d - t, x, .055, cz));
    const step = per * (mobile ? 1.6 : 1), nx = Math.max(1, round(w / step)), nz = Math.max(1, round(d / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x1 + (i + .15 + r() * .7) * w / nx, z = z1 + (j + .15 + r() * .7) * d / nz, clump = .5 + .5 * sin(x * 1.1 + seed) * cos(z * 1.3 + x * .6);
      if (clump < .22 || skip?.(x, z)) continue;
      flora.tuft(x, top - .005, z, .15 + clump * .17 + r() * .07, { seed: seed * 997 + i * 31 + j, F: Z.F, cell: clump > .62 && r() < .24 ? 'daisy' : 'grass', cards: 2 });
    }
  }
  // Gốc cây trồng thẳng xuống đất: quầng đất trống
  const soilAt = (Z, x, z, r, y = .038) => { const g = new T.CircleGeometry(r, 18).rotateX(-PI / 2); M.add(Z.g, mats.soil, g, [x, y, z]); };
  // Ba cọc chống bằng gỗ, buộc quanh thân ở ngang đầu người
  function stakes(Z, x, z, seed, h = 2.05, out = 1.25) {
    const a0 = seed * 1.7;
    for (let i = 0; i < 3; i++) { const a = a0 + i * 2 * PI / 3; Z.b.rod([x + cos(a) * out, 0, z + sin(a) * out], [x - cos(a) * .10, h + .22, z - sin(a) * .10], .036, i % 2 ? 0x8b7a62 : 0x7b6b55, { n: 6, ...WOOD }); }
    Z.b.add(S.torus(.20, .022, 14, 5), 0x4c4438, { p: [x, h, z], r: [PI / 2, 0, 0], ...WOOD });
  }
  const tree = (Z, x, z, kind, s, seed, o = {}) => flora[kind](x, z, s, seed, { F: Z.F, G: Z.G, ...(kind === 'broad' ? { light: seed % 3 === 0, ...o } : {}) });

  // ===========================================================================
  // 1. SÂN SAU
  // ===========================================================================
  await rest();
  {
    const Z = BACK, b = Z.b, K = grassBank;
    // Nền đất nện lẫn cỏ: màu trộn theo từng đỉnh, đất trống ở mép sân, quanh gốc cây và lối đi tắt
    const GRASS = [1.12, .98, .86], DIRT = [2.35, 1.12, 2.3];
    const dirtAt = (x, z) => {
      const n = .5 + .25 * sin(x * .43 + z * .21) + .25 * sin(z * .37 - x * .19 + 1.7), m = .5 + .5 * sin(x * 1.7 + 2 * sin(z * .9)) * sin(z * 1.3 + x * .4), near = Math.min(...bankTrees.map(([a, c]) => hypot(x - a, z - c)));
      return Math.max(0, Math.min(1, (n * .75 + m * .35 - .38) * 2.0 + Math.max(0, 1 - near / 1.4) * .9 + Math.max(0, 1 - (bankEdge(z) - x) / 2.2) * .7));
    };
    const patch = (x1, edge, z1, z2, name) => {
      const nx = round((edge((z1 + z2) / 2) - x1) * 1.4), nz = round((z2 - z1) * 1.4), g = new T.PlaneGeometry(1, 1, nx, nz).rotateX(-PI / 2), P = g.attributes.position, C = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) {
        const z = z1 + (P.getZ(i) + .5) * (z2 - z1), x = x1 + (P.getX(i) + .5) * (edge(z) - x1), k = dirtAt(x, z), t = .92 + .16 * sin(x * 3.1 + z * 2.3);
        P.setXYZ(i, x, .032, z); for (let q = 0; q < 3; q++) C[i * 3 + q] = (GRASS[q] + (DIRT[q] - GRASS[q]) * k) * t;
      }
      g.setAttribute('color', new T.BufferAttribute(C, 3)); g.computeBoundingSphere();
      const ground = new T.Mesh(g, mats.bank); ground.receiveShadow = true; ground.name = name; Z.g.add(ground);
      const r = mulberry(21), step = mobile ? 2.2 : 1.3;
      for (let z = z1 + .6; z < z2 - .4; z += step) for (let x = x1 + .6; x < edge(z) - .3; x += step) {
        const px = x + (r() - .5) * step, pz = z + (r() - .5) * step; if (dirtAt(px, pz) > .55) continue;
        flora.tuft(px, .03, pz, .16 + r() * .20, { seed: round(Math.abs(px * 91 + pz * 37)) + 9000, F: Z.F, cell: r() < .14 ? 'daisy' : 'grass', cards: 2 });
      }
    };
    patch(K.x1, bankEdge, K.z1, K.z2, 'bank_ground'); patch(K.corner.x1, () => K.corner.x2, K.corner.z1, K.corner.z2, 'bank_corner');
    // Bồn gạch đỏ dài sau dãy A: cây bóng mát, dứa cảnh lá nhọn
    backBeds.forEach(({ x1, x2, z1, z2 }, i) => {
      const w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
      for (const z of [z1 + .08, z2 - .08]) bx(Z, mats.brick, w, .32, .16, cx, .16, z); for (const x of [x1 + .08, x2 - .08]) bx(Z, mats.brick, .16, .32, d - .32, x, .16, cz);
      bx(Z, mats.soil, w - .32, .06, d - .32, cx, .25, cz);
      tree(Z, x1 + 1.3, cz, 'broad', 1.05, 980 + i, { y: .2, tall: 1.35 }); tree(Z, x2 - 1.4, cz, 'broad', .95, 990 + i, { y: .2, tall: 1.3 });
      for (const q of [0, .9]) for (let k = 0; k < 16; k++) { const a = k * 2.4, e = .55 + (k % 5) * .20, l = .52 + (k % 3) * .10; b.add(S.cone(.045, l, 5), k % 2 ? 0x5d7f4a : 0x4c6e42, { p: [cx - .4 + q + cos(a) * cos(e) * l * .5, .28 + sin(e) * l * .5, cz + sin(a) * cos(e) * l * .5], r: [0, -a, e - PI / 2], s: [.45, 1, 1], rough: .7 }); }
    });
    bankTrees.forEach(([x, z, s], i) => {
      tree(Z, x, z, 'broad', s, 910 + i, { lod: x > -30 ? 1 : .5, tall: 1.85 + (i * 5 % 4) * .14 });
      if (x > -34 && i % 5 !== 3) stakes(Z, x, z, i, 2.5, 1.45);
    });
    // Dãy mái tôn đỏ dọc tường sau: cột thép mảnh, xà, xe đạp dựng bên dưới
    {
      const { x1, x2, z1, z2, h } = backShed, w = x2 - x1, n = round(w / 4.25), g = new T.BoxGeometry(w, .035, hypot(z2 - z1 + .3, .42)).toNonIndexed(), u = g.attributes.uv, p = g.attributes.position;
      for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * .78, p.getZ(i) * .46);
      M.add(Z.g, mats.tonRed, g, [(x1 + x2) / 2, h + .20, (z1 + z2) / 2 + .10], [Math.atan2(.42, z2 - z1 + .3), 0, 0]);
      bx(Z, mats.concrete, w, .05, z2 - z1, (x1 + x2) / 2, .012, (z1 + z2) / 2);
      for (let i = 0; i <= n; i++) { const x = x1 + .15 + (w - .3) * i / n; b.cyl(.036, h - .02, 0x7f878d, x, h / 2, z2 - .05, { n: 8, ...STEEL }).cyl(.036, h + .34, 0x7f878d, x, h / 2 + .17, z1 + .05, { n: 8, ...STEEL }).rod([x, h + .34, z1 + .05], [x, h - .04, z2 + .05], .028, 0x7f878d, { n: 6, ...STEEL }); }
      for (const [z, y] of [[z2 - .05, h - .03], [(z1 + z2) / 2, h + .16], [z1 + .1, h + .34]]) b.box(w, .05, .04, 0x7f878d, (x1 + x2) / 2, y, z, STEEL);
      const r = mulberry(88), list = []; for (let x = x1 + 1.2; x < x2 - 1; x += mobile ? 1.3 : .62) if (sin(x * .7) > -.55 && r() < .86) list.push({ type: 'bicycle', x: x + (r() - .5) * .08, z: (z1 + z2) / 2 - .05, rotY: PI + (r() - .5) * .10, lean: .11, hex: [0x2f6fb0, 0xb8231f, 0x2b3036, 0xd65b86, 0x3f8f58, 0xe9ebea][Math.floor(r() * 6)] });
      props.rack(Z.g, list);
    }
    // Lùm cây dại, gạch vụn sát tường
    await rest();
    for (let i = 0; i < 20; i++) { const z = K.z1 + 2 + i * 2.95; if (z > -125.5 && z < -112) continue; shrub(Z, K.x1 + .55 + (i * 3 % 4) * .22, z, .46 + (i % 3) * .13, i % 4 ? ['broad', 'hedge'] : ['hedge', 'broadLight'], 14); }
    await rest();
    for (const [x, z, w, d, a] of [[-38.6, -106.6, .9, .5, .3], [-37.9, -107.3, .5, .5, 1.1], [-39.1, -108.2, .4, .3, .7]]) b.box(w, .16, d, 0x9a5a44, x, .10, z, { r: [0, a, .06], ...SHADE });

    // Đoạn tường quây tôn gỉ: từng tấm lệch nhau, nẹp gỗ và cọc phía trước
    {
      const x = -40.62; let z = -112.6, i = 0;
      while (z > -124.8) {
        const w = .92 + (i * 7 % 5) * .05, h = 1.98 + (i * 5 % 4) * .05, g = new T.PlaneGeometry(w, h), uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 1.1 + i * .37, uv.getY(k) * h / 1.1);
        M.add(Z.g, mats.rust, g, [x + (i % 2) * .02, h / 2 + .02, z - w / 2], [0, PI / 2, (i * 3 % 5 - 2) * .006]); z -= w - .05; i++;
      }
      const L = -112.6 - z; for (const y of [.55, 1.62]) b.box(.05, .07, L, 0x6e5a44, x + .05, y, z + L / 2, WOOD);
      for (let k = 0; k <= 5; k++) b.rod([x + .10, 0, z + L * k / 5], [x + .08, 2.12, z + L * k / 5], .035, 0x7b6b55, { n: 6, ...WOOD });
    }

    // Đèn pha: cột thép 8,6 m, hai bóng LED chúc xuống sân bóng chuyền, hộp điện
    {
      const { x, z } = floodlight;
      b.box(.62, .22, .62, 0xaaa69b, x, .11, z, SHADE).cyl(.075, 8.6, 0xd9dcdb, x, 4.3, z, { n: 12, r2: .05, ...STEEL }).box(.30, .02, .30, 0x8d959b, x, .23, z, STEEL);
      b.box(.07, .07, 1.10, 0xb9bec1, x, 8.45, z, STEEL).box(.20, .30, .14, 0x9aa1a5, x + .10, 1.55, z, STEEL).box(.012, .10, .06, 0xd23a2e, x + .206, 1.60, z, { rough: .4 });
      for (const k of [-.36, .36]) b.at([x + .10, 8.38, z + k], [0, 0, -.62], 1, () => b.rbox(.09, .34, .44, .02, 0x33393e, 0, 0, 0, STEEL).box(.02, .27, .37, 0xf5f8ff, .05, 0, 0, { rough: .2, glow: 4 }));
      for (let i = 0; i < 4; i++) b.add(S.torus(.079 - i * .004, .010, 12, 4), 0x8d959b, { p: [x, 1.2 + i * 1.9, z], r: [PI / 2, 0, 0], ...STEEL });
    }
    vehicles.bikes(Z.g, bikeRow.list, { signs: signage, cell: 40, hide: 70 });
  }

  // ===========================================================================
  // 2. PHÍA TÂY: hàng cau vua, khối vệ sinh sau nhà hiệu bộ
  // ===========================================================================
  await rest();
  {
    const Z = WEST, b = Z.b;
    lawn(Z, -51.6, -45.6, -68.0, .1, 31, { per: 1.7, edge: [0, 0, 0, 1] }); lawn(Z, -51.6, -48.9, .1, 36.6, 32, { per: 1.7, edge: [0, 0, 0, 1] });
    let i = 0; for (let z = palmStrip.z1; z <= palmStrip.z2; z += palmStrip.step, i++) { soilAt(Z, palmStrip.x, z, .5); flora.royalPalm(palmStrip.x, z, 8.3 + (i * 5 % 4) * .35, 80 + i); }
    await rest();
    for (let k = 0; k < 20; k++) shrub(Z, -51.0 + (k * 3 % 4) * .15, -66 + k * 3.35, .42 + (k % 3) * .1, k % 5 ? ['hedge', 'broad'] : ['pink', 'hedge'], 12);

    const annex = (x1, x2, z1, z2, H, floors) => {
      const w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, fh = H / floors;
      bx(Z, mats.wall, w, H, d, cx, H / 2, cz); bx(Z, mats.plinth, w + .08, .45, d + .08, cx, .225, cz);
      for (let f = 1; f <= floors; f++) bx(Z, mats.concrete, w + .16, .14, d + .16, cx, f * fh, cz);
      for (const [x, z, sx, sz] of [[cx, z1 + .07, w, .14], [cx, z2 - .07, w, .14], [x1 + .07, cz, .14, d - .28], [x2 - .07, cz, .14, d - .28]]) bx(Z, mats.wall, sx, .55, sz, x, H + .30, z);
      for (let f = 0; f < floors; f++) {
        const y = f * fh + fh * .70;
        for (let q = z1 + 1.1; q < z2 - .6; q += 1.75) { b.box(.05, .62, .92, 0xd9d6cb, x1 - .02, y, q, SHADE).box(.05, .50, .80, 0x4a5a5e, x1 - .035, y, q, { rough: .3 }); for (let k = 0; k < 4; k++) b.box(.05, .02, .80, 0xb9bfbd, x1 - .06, y - .19 + k * .125, q, { r: [0, 0, .5], ...STEEL }); }
        for (const [z, s] of [[z1, -1], [z2, 1]]) b.box(.92, .62, .05, 0xd9d6cb, cx, y, z + s * .02, SHADE).box(.80, .50, .05, 0x4a5a5e, cx, y, z + s * .035, { rough: .3 });
      }
      for (const q of [z1 + .35, z2 - .35]) b.cyl(.055, H, 0xc9cdcb, x1 - .09, H / 2, q, { n: 8, rough: .6 });
      return [cx, cz, H];
    };
    const [ax, az, ah] = annex(-48.4, -44.35, .4, 6.4, 10.2, 3); annex(-47.6, -44.35, 13.6, 20.4, 10.2, 3);
    // Bể nước nhựa xanh trên giá sắt
    await rest();
    for (const kx of [-.6, .6]) for (const kz of [-.6, .6]) b.rod([ax + kx, ah, az + kz], [ax + kx, ah + 1.1, az + kz], .04, 0x7f868b, { n: 6, ...STEEL });
    b.box(1.5, .06, 1.5, 0x7f868b, ax, ah + 1.1, az, STEEL).cyl(.78, 1.55, 0x2d6cb4, ax, ah + 1.92, az, { n: 22, rough: .35 }).cyl(.62, .16, 0x2a62a4, ax, ah + 2.76, az, { n: 22, r2: .30, rough: .35 });
    await rest();
    for (const y of [1.45, 1.9, 2.35]) b.add(S.torus(.785, .022, 26, 5), 0x2a62a4, { p: [ax, ah + y, az], r: [PI / 2, 0, 0], rough: .4 });
  }

  // ===========================================================================
  // 3. PHÍA ĐÔNG: dải cỏ sau nhà B - C, bồn cây đầu hồi, cây bên lán xe
  // ===========================================================================
  await rest();
  {
    const Z = EAST, b = Z.b, B = buildings.b, C = buildings.c;
    await rest();
    for (const [a, c, s] of [[B.start + .3, B.end - .3, 41], [C.start + .3, C.end - .3, 42]]) {
      lawn(Z, 38.35, 39.75, a, c, s, { per: .95 });
      for (let z = a + 1.4, i = 0; z < c - 1; z += 4.32, i++) if (i % 2) shrub(Z, 38.85, z, .40, i % 4 === 1 ? ['hedge', 'broadLight'] : ['pink', 'hedge'], 16);
    }
    // Bồn cây xây gạch sau đầu hồi dãy B
    {
      const { x1, x2, z1, z2 } = bedB, w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
      for (const z of [z1 + .09, z2 - .09]) { bx(Z, mats.brick, w, .46, .18, cx, .23, z); bx(Z, mats.concrete, w + .06, .05, .24, cx, .48, z); }
      for (const x of [x1 + .09, x2 - .09]) { bx(Z, mats.brick, .18, .46, d - .36, x, .23, cz); bx(Z, mats.concrete, .24, .05, d - .30, x, .48, cz); }
      bx(Z, mats.soil, w - .36, .08, d - .36, cx, .37, cz);
      flora.hedge([x1 + .55, z1 + .5], [x1 + .55, z2 - .5], .55, .5, ['hedge', 'broadLight', 'hedge'], { y: .40, seed: 91, size: .34, per: 20, F: Z.F });
      for (const [x, z, k, c] of [[33.9, -67.9, .62, ['pink', 'hedge']], [36.6, -67.4, .70, ['hedge', 'broadLight']], [36.8, -64.2, .56, ['yellow', 'hedge']], [34.2, -61.4, .66, ['hedge', 'broadLight']], [36.7, -61.0, .60, ['pink', 'hedge']]]) shrub(Z, x, z, k, c, 34, .40);
      tree(Z, 34.9, -64.7, 'broad', 1.05, 951, { y: .3 });
    }
    shedTrees.forEach(([x, z, kind, s], i) => { soilAt(Z, x, z, .72, .026); tree(Z, x, z, kind, s, 960 + i); });
    await rest();
    for (let i = 0; i < 9; i++) shrub(Z, 54.6 + (i % 2) * .5, -109 - i * 3.9, .55 + (i % 3) * .14, i % 3 ? ['broad', 'hedge'] : ['yellow', 'hedge'], 18, .02);
  }

  // ===========================================================================
  // 4. HÀNG RÀO CÂY TRƯỚC CÁC DÃY NHÀ, BÃI Ô TÔ VÀ CÂY QUANH CỔNG
  // ===========================================================================
  await rest();
  {
    const Z = FRONT;
    hedges.forEach((h, i) => {
      if (h.kind === 'box') flora.hedge([h.x, h.a], [h.x, h.b], h.h, h.w, ['hedge', 'hedge', 'broadLight'], { seed: 300 + i, size: .32, per: mobile ? 16 : 24, F: Z.F });
      else if (h.kind === 'ball') flora.bush(h.x, h.r * .80, h.z, [h.r, h.r * .82, h.r], ['hedge', 'broad', 'hedge'], { F: Z.F, n: 58, size: .34, seed: 400 + i });
      else {
        // Cây thế nhiều tầng trong chậu trước sảnh nhà hiệu bộ
        flora.pot(h.x, 0, h.z, h.r, ['hedge'], { seed: 500 + i, glaze: 0x5d5a52, n: 10, h: .8, bushScale: .5 });
        Z.b.tube([[h.x, .45, h.z], [h.x + .08, .95, h.z - .05], [h.x - .04, 1.5, h.z + .03], [h.x, 2.05, h.z]], .055, 0x6a5743, { seg: 10, n: 8, ...WOOD });
        for (const [y, r] of [[.98, .66], [1.32, .54], [1.64, .42], [1.94, .30], [2.18, .18]]) flora.bush(h.x, y, h.z, [r, .15, r], ['hedge'], { F: Z.F, n: round(20 + r * 60), size: .20, seed: 510 + round(y * 10), core: null });
      }
    });
    parkTrees.forEach(([x, z, kind, s, brick], i) => { if (brick) flora.planter(x, z, { seed: 700 + i, brick: mats.brick, cap: mats.concrete }); else soilAt(Z, x, z, .75, .026); tree(Z, x, z, kind, s, 700 + i); });
    await rest();
    for (const side of [-1, 1]) vehicles.cars(Z.g, carPark.filter(c => c.x * side > 0).map(c => ({ ...c, y: .02 })), { signs: signage, cast: !mobile, near: 20 });
  }

  await rest();
  for (const Z of zones) { await rest(); Z.b.build(Z.g, { cast: !mobile }); }
  M.flush({ cast: m => !mobile && m !== mats.lawn && m !== mats.soil });
  const { x, z } = floodlight;
  return { lamps: [{ x: x + .4, y: 8.3, z, power: 5.2, aim: [.80, -.60, 0], spread: 1.5 }], ground: zones.map(Z => Z.g) };
}
