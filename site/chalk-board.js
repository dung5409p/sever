// =============================================================================
// BẢNG PHẤN — chữ và hình vẽ phấn trên tấm bảng xanh có sẵn của phòng học.
// Chỉ vẽ lớp phấn trong suốt; màu bảng, vệt lau, ánh sáng là của chính tấm bảng,
// nên trưa nắng hay tối bật đèn tuýp nét phấn vẫn ăn vào mặt bảng.
// =============================================================================
import {HAND, handReady} from '/type.js';
import {mulberry} from '/item-forge-core.js';

const W = 1024, H = 392, WIDE = 3.50, TAU = Math.PI * 2;
const CHALK = '#f4f5ed', YELLOW = '#f7e08a', PINK = '#f5b0bc', BLUE = '#a8d9f0', GREEN = '#b6e4a2';
const DAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
const hash = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };

// Hạt phấn không bám hết mặt bảng nhám: tấm lỗ chỗ dùng để tẩy bớt nét
function grainTile() {
  const c = document.createElement('canvas'), N = 256; c.width = c.height = N;
  const g = c.getContext('2d'), im = g.createImageData(N, N), rnd = mulberry(19), coarse = Float32Array.from({length: N * N / 4}, rnd);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = coarse[(y >> 1) * (N / 2) + (x >> 1)] * .62 + rnd() * .38;
    im.data[(y * N + x) * 4 + 3] = Math.max(0, Math.min(.88, (v - .60) * 2.3)) * 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

// Hình vẽ góc bảng theo môn. Khung 256 × 190, gốc ở góc trên trái; d = bộ nét phấn
const LESSONS = {
  toan(d) {
    d.arrow([6, 122], [250, 122]); d.arrow([58, 188], [58, 0]);
    d.curve(t => [58 + t * 41, 122 - (t * t - 4 * t + 3) * 37], -.05, 4.05, YELLOW, 5);
    for (const t of [1, 3]) { d.dot(58 + t * 41, 122, 5.5, PINK); d.text(String(t), 52 + t * 41, 152, 26); }
    d.dash([140, 122], [140, 158]); d.text('O', 34, 148, 25); d.text('x', 238, 112, 25); d.text('y', 70, 18, 25);
    return 'y = x² − 4x + 3';
  },
  ly(d) {
    d.line([[34, 92], [34, 24], [92, 24]]); d.line([[92, 24], [98, 8], [110, 40], [122, 8], [134, 40], [146, 8], [158, 40], [164, 24]], YELLOW); d.line([[164, 24], [224, 24], [224, 74]]);
    d.ring(224, 98, 24, BLUE); d.line([[208, 82], [240, 114]], BLUE); d.line([[240, 82], [208, 114]], BLUE); d.line([[224, 122], [224, 172], [34, 172], [34, 112]]);
    d.line([[12, 92], [56, 92]]); d.line([[22, 111], [46, 111]], CHALK, 8);
    for (let i = 0; i < 5; i++) { const a = -1 + i * .5; d.line([[224 + Math.cos(a) * 32, 98 + Math.sin(a) * 32], [224 + Math.cos(a) * 43, 98 + Math.sin(a) * 43]], YELLOW, 3.4); }
    d.text('R', 118, 68, 27); d.text('U', 64, 112, 27); d.arrow([98, 172], [126, 172], PINK); d.text('I', 106, 156, 27, PINK);
    return 'I = U / R';
  },
  hoa(d) {
    d.line([[104, 6], [152, 6]]); d.line([[112, 8], [112, 64], [56, 168], [66, 182], [190, 182], [200, 168], [144, 64], [144, 8]]);
    d.curve(t => [84 + t * 88, 118 + Math.sin(t * 9) * 4], 0, 1, PINK, 4.5);
    for (const [x, y, r] of [[106, 146, 8], [136, 158, 11], [158, 138, 6], [122, 132, 5], [92, 164, 5]]) d.ring(x, y, r, PINK, 3.2);
    for (const [x, y, r] of [[128, 92, 5], [122, 70, 4], [134, 48, 6], [126, 26, 4]]) d.ring(x, y, r, BLUE, 3);
    return '2H₂ + O₂ → 2H₂O';
  },
  sinh(d) {
    const s = (t, k) => [16 + t * 224, 94 + Math.sin(t * TAU * 1.5 + k) * 66];
    for (let i = 1; i < 16; i++) { const t = i / 16; if (Math.abs(Math.sin(t * TAU * 1.5)) > .2) d.line([s(t, 0), s(t, Math.PI)], [PINK, BLUE, GREEN][i % 3], 3.4); }
    d.curve(t => s(t, 0), 0, 1, CHALK, 6); d.curve(t => s(t, Math.PI), 0, 1, YELLOW, 6);
    return 'ADN – chuỗi xoắn kép';
  },
  van(d) {
    for (const k of [-1, 1]) {
      d.curve(t => [128 + k * t * 108, 60 - Math.sin(t * Math.PI) * 24 + t * 6], 0, 1); d.curve(t => [128 + k * t * 108, 168 - Math.sin(t * Math.PI) * 24 + t * 6], 0, 1);
      d.line([[128 + k * 108, 66], [128 + k * 108, 174]]);
      for (let i = 0; i < 4; i++) d.curve(t => [128 + k * (16 + t * 76), 76 + i * 21 - Math.sin((.15 + t * .7) * Math.PI) * 22 + t * 4], 0, i === 3 ? .55 : 1, BLUE, 2.8);
    }
    d.line([[128, 60], [128, 168]]);
    d.curve(t => [150 + t * 74, 132 - t * 128 + Math.sin(t * Math.PI) * 10], 0, 1, YELLOW, 4.5); d.curve(t => [172 + t * 52, 94 - t * 90 - Math.sin(t * Math.PI) * 17], 0, 1, YELLOW, 3.4);
    return 'Bình Ngô đại cáo';
  },
  anh(d) {
    d.curve(t => [98 + Math.cos(t * TAU + 1.9) * 92, 58 + Math.sin(t * TAU + 1.9) * 50], .02, .94, CHALK, 5); d.line([[70, 106], [44, 136], [102, 108]]); d.text('Hello!', 98, 72, 44, YELLOW, .5);
    d.curve(t => [182 + Math.cos(t * TAU + .9) * 68, 142 + Math.sin(t * TAU + .9) * 36], .03, .95, BLUE, 4.5); d.line([[214, 174], [244, 190], [226, 166]], BLUE, 4.5); d.text('Hi, class!', 182, 151, 26, PINK, .5);
    return 'Nice to meet you!';
  },
  tin(d) {
    d.line([[14, 8], [242, 8], [242, 144], [14, 144], [14, 8]]); d.line([[106, 146], [98, 176]]); d.line([[150, 146], [158, 176]]); d.line([[74, 178], [182, 178]], CHALK, 6);
    d.text('ten = input()', 28, 46, 24, BLUE); d.text('print("Chào", ten)', 28, 82, 24, YELLOW); d.text('>>>', 28, 118, 24, GREEN); d.line([[76, 118], [92, 118]], GREEN);
    return 'Bài 1: Python';
  },
  hoi(d) {
    const star = Array.from({length: 11}, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 23 : 58; return [128 + Math.cos(a) * r, 76 + Math.sin(a) * r]; }); d.line(star, YELLOW, 6);
    for (const k of [-1, 1]) {
      d.curve(t => [128 + k * (16 + Math.sin(t * 1.9) * 92), 182 - t * 158], 0, 1, GREEN, 4.5);
      for (let i = 1; i < 7; i++) { const t = i / 7, x = 128 + k * (16 + Math.sin(t * 1.9) * 92), y = 182 - t * 158; d.curve(q => [x + k * (Math.sin(q * Math.PI) * 9 + q * 13), y - q * 21], 0, 1, GREEN, 4); d.curve(q => [x - k * (Math.sin(q * Math.PI) * 8 + q * 10), y - q * 19], 0, 1, GREEN, 4); }
    }
    return 'Dạy tốt – Học tốt';
  }
};
const SUBJECT = [[/TIN/, 'tin'], [/VẬT/, 'ly'], [/HÓA/, 'hoa'], [/SINH/, 'sinh'], [/ANH/, 'anh'], [/THƯ/, 'van'], [/HỘI/, 'hoi']];
const ORDINARY = ['toan', 'ly', 'van', 'hoa', 'anh', 'sinh'];

export function createChalkBoard(T, {sharp = true} = {}) {
  const K = sharp ? 2 : 1, canvas = document.createElement('canvas'); canvas.width = W * K; canvas.height = H * K;
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8;
  const mesh = new T.Mesh(new T.PlaneGeometry(WIDE, WIDE * H / W), new T.MeshStandardMaterial({name: 'chalk', map: texture, transparent: true, depthWrite: false, roughness: 1, metalness: 0}));
  mesh.name = 'chalk_board'; mesh.visible = false; mesh.receiveShadow = true; mesh.userData.noRaycast = true;

  // Kim đồng hồ treo bên phải bảng: mặt đồng hồ dựng sẵn ở mọi lớp, kim chạy thật thì đi theo phòng đang đứng
  const dark = new T.MeshStandardMaterial({name: 'clock_hand', color: 0x15181c, roughness: .45}), red = new T.MeshStandardMaterial({name: 'clock_second', color: 0xd02a20, roughness: .4});
  const clock = new T.Group(); mesh.add(clock);
  const hands = [[.013, .006, -.020, .082, dark], [.010, .004, -.024, .122, dark], [.0046, .002, -.038, .132, red]].map(([w0, w1, low, high, material], i) => {
    const g = new T.BoxGeometry(1, 1, .0026), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const up = p.getY(k) > 0; p.setXY(k, p.getX(k) * (up ? w1 : w0), up ? high : low); }
    const m = new T.Mesh(g, material); m.position.z = i * .0032; m.userData.noRaycast = true; clock.add(m);
    return m;
  });
  const cap = new T.Mesh(new T.CylinderGeometry(.0085, .0085, .006, 16).rotateX(Math.PI / 2), red); cap.position.z = .0085; cap.userData.noRaycast = true; clock.add(cap);
  let ctx, grain, rnd, shown = null, written = null, asked = 0;

  const font = size => { ctx.font = `${size}px ${HAND}`; };
  function text(s, x, y, size, color = CHALK, align = 0) {
    font(size);
    // Chỉ số dưới: chữ nhỏ hạ xuống nửa dòng (phông không có sẵn)
    const parts = s.split(/([₀-₉])/).filter(Boolean).flatMap(p => /[₀-₉]/.test(p) ? [[String(p.codePointAt(0) - 0x2080), .62, .20]] : p.split(/(?<= )/).map(w => [w, 1, 0]));
    const wide = parts.map(([w, k]) => ctx.measureText(w).width * k);
    x -= wide.reduce((a, b) => a + b, 0) * align; ctx.fillStyle = color;
    parts.forEach(([w, k, drop], i) => {
      ctx.save(); ctx.translate(x, y + size * (drop + (rnd() - .5) * .05)); ctx.rotate((rnd() - .5) * .024); ctx.scale(k, k); ctx.fillText(w, 0, 0); ctx.restore(); x += wide[i];
    });
  }
  const shake = q => q + (rnd() - .5) * 1.5;
  function line(pts, color = CHALK, w = 4.6) {
    ctx.strokeStyle = color; ctx.lineCap = ctx.lineJoin = 'round';
    for (const [k, a] of [[1, .62], [.55, .85]]) { ctx.lineWidth = w * k; ctx.globalAlpha = a; ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](shake(x), shake(y))); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  const curve = (f, a, b, color, w) => line(Array.from({length: 33}, (_, i) => f(a + (b - a) * i / 32)), color, w);
  const pen = {
    text, line, curve,
    ring: (x, y, r, color, w) => curve(t => [x + Math.cos(t) * r, y + Math.sin(t) * r], .3, .3 + TAU * 1.03, color, w),
    dot(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); },
    dash(a, b) { for (let i = 0; i < 4; i++) { const p = q => a.map((v, k) => v + (b[k] - v) * q); line([p(i / 4), p(i / 4 + .13)], CHALK, 3); } },
    arrow(a, b, color, w) { const t = Math.atan2(b[1] - a[1], b[0] - a[0]); line([a, b], color, w); line([-2.6, 0, 2.6].map(k => k ? [b[0] + Math.cos(t + k) * 13, b[1] + Math.sin(t + k) * 13] : b), color, w); }
  };

  // Ngắt dòng theo từ; từ dài hơn cả bảng mới phải ngắt giữa chừng
  function wrap(words, size, width) {
    font(size);
    const out = [], wide = s => ctx.measureText(s).width;
    for (const para of words.split('\n')) {
      let row = '';
      for (let w of para.split(/\s+/)) {
        while (wide(w) > width) {
          const c = [...w]; let n = c.length - 1; while (n > 1 && wide(c.slice(0, n).join('')) > width) n--;
          if (row) out.push(row); row = ''; out.push(c.slice(0, n).join('')); w = c.slice(n).join('');
        }
        if (row && wide(row + ' ' + w) > width) { out.push(row); row = w; } else row = row ? row + ' ' + w : w;
      }
      out.push(row);
    }
    return out;
  }

  function draw(rm) {
    ctx ??= canvas.getContext('2d'); grain ??= ctx.createPattern(grainTile(), 'repeat');
    const seed = hash(rm.id), words = String(rm.boardText || '').normalize('NFC').trim(), day = new Date(); rnd = mulberry(seed ^ hash(words));
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W * K, H * K); ctx.scale(K, K); ctx.textBaseline = 'alphabetic';
    const name = rm.name.startsWith('LỚP') ? 'Lớp' + rm.name.slice(3) : rm.name[0] + rm.name.slice(1).toLocaleLowerCase('vi');
    text(name, 34, 48, 32); text(`Trực nhật: tổ ${seed % 4 + 1}`, 990, 48, 27, CHALK, 1);
    text(`${DAYS[day.getDay()]}, ngày ${day.getDate()} tháng ${day.getMonth() + 1} năm ${day.getFullYear()}`, 500, 46, 33, CHALK, .5);
    curve(t => [286 + t * 428, 64 + Math.sin(t * 5) * 1.6], 0, 1, YELLOW, 3.4);
    curve(t => [714 + Math.sin(t * 4) * 1.5, 92 + t * 278], 0, 1, CHALK, 2.6);

    let size = 78, rows = [];
    do { size -= size > 40 ? 6 : 3; rows = wrap(words, size, 640); } while (size > 22 && rows.length * size * 1.26 > 268);
    // Viết nhỏ hơn chút mà bớt được dòng thì viết nhỏ, đỡ rớt một chữ xuống cuối
    for (let s = size - 2; s > size * .78 && s > 22; s -= 2) { const fewer = wrap(words, s, 640); if (fewer.length < rows.length) { size = s; rows = fewer; break; } }
    const title = words.includes('\n') ? wrap(words.slice(0, words.indexOf('\n')), size, 640).length : 0, top = 92 + Math.max(0, 268 - rows.length * size * 1.26) * .38;
    rows.forEach((r, i) => text(r, 38 + (i < title ? 0 : 6), top + size * (.98 + i * 1.26), size, i < title ? YELLOW : CHALK));

    ctx.save(); ctx.translate(740, 92);
    const caption = LESSONS[SUBJECT.find(([re]) => re.test(rm.name))?.[1] ?? ORDINARY[seed % ORDINARY.length]](pen);
    text(caption, 128, 246, caption.length > 16 ? 28 : 33, CHALK, .5);
    ctx.restore();

    // Tẩy hạt, rồi lót một lớp trắng gần như vô hình để mép nét không ngả đen khi thu nhỏ
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = grain; ctx.fillRect(0, 0, W * K, H * K);
    ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = 'rgba(255,255,255,.004)'; ctx.fillRect(0, 0, W * K, H * K);
    texture.needsUpdate = true;
  }

  // Mặt bảng nhô ra 3,8 cm trước tâm bảng; lớp phấn nằm sát ngay trên nó
  function place({y, board: b}) {
    mesh.position.set(b.x + Math.sin(b.rotY) * .041, b.y, b.z + Math.cos(b.rotY) * .041); mesh.rotation.y = b.rotY; mesh.updateMatrix();
    clock.position.set(2.35, y + 2.62 - b.y, -.0085);
  }
  async function write(rm) {
    const turn = ++asked; mesh.visible = false; written = rm.id;
    await handReady();
    if (turn !== asked) return;
    place(rm); draw(rm); mesh.visible = shown === rm.id;
  }
  return {
    mesh,
    // Bảng phấn đi theo phòng học người chơi đang đứng (null = ra ngoài)
    tick(...turns) { hands.forEach((h, i) => { h.rotation.z = turns[i]; }); },
    show(rm) { shown = rm?.id ?? null; if (rm && written !== rm.id) write(rm); else mesh.visible = !!rm && texture.version > 0; },
    write
  };
}
