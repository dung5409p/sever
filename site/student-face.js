// =============================================================================
// STUDENT FACE - khuôn mặt vẽ tay trên canvas cho đầu dựng bằng Blender
//   Ảnh trải theo góc quanh đầu: ngang ±75°, dọc từ cằm lên trán. Đơn vị vẽ là centimet
//   trên da, gốc ở giữa mặt, trục y hướng lên.
//   Kênh alpha không phải độ trong: 1 là da, nhỏ hơn là chỗ ướt bóng (mắt, môi).
// =============================================================================
const SIZE = 1024, KX = 20.58, KY = 24.38;            // điểm ảnh trên mỗi centimet
const EYE_X = 8.7, EYE_Y = 21.4, EYE = 1.24;

const mix = (a, b, t) => {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const alpha = (hex, a) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

// Nét thuôn hai đầu đi dọc một đường cong
function taper(g, points, width, color, grow = .18, fall = .32){
  const at = t => {
    const n = points.length - 1, f = Math.min(n - 1e-6, t * n), i = Math.floor(f), u = f - i;
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n, i + 2)]];
    return [0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u));
  };
  const up = [], down = [], N = 40;
  for(let i = 0; i <= N; i++){
    const t = i / N, p = at(t), q = at(Math.min(1, t + .01)), o = at(Math.max(0, t - .01));
    const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
    const w = width * .5 * Math.min(1, t / grow) ** .6 * Math.min(1, (1 - t) / fall) ** .7;
    up.push([p[0] - dy / l * w, p[1] + dx / l * w]); down.push([p[0] + dy / l * w, p[1] - dx / l * w]);
  }
  g.beginPath(); [...up, ...down.reverse()].forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath();
  g.fillStyle = color; g.fill();
}
function glow(g, x, y, rx, ry, stops){
  g.save(); g.translate(x, y); g.scale(rx, ry);
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  stops.forEach(([t, c]) => r.addColorStop(t, c)); g.fillStyle = r;
  g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
}

// age: 0 là học sinh, 1 là người lớn tuổi (mắt nhỏ hơn, nếp cười, chân chim); beard: có ria mép
export function paintFace(canvas, {skin, hair, female, mood = 'open', size = SIZE, age = 0, beard = false}){
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d'), k = size / SIZE;
  g.fillStyle = skin; g.fillRect(0, 0, size, size);
  g.setTransform(KX * k, 0, 0, -KY * k, size / 2, size);
  g.lineCap = g.lineJoin = 'round';
  const deep = mix(skin, '#8a3a2c', .55), warm = mix(skin, '#e0705c', .5), ink = mix('#241318', hair, .28), light = mix(skin, '#fff4e6', .7);
  const lid = (female ? 2.42 : 1.92) * (1 - .16 * age), low = (female ? -2.18 : -1.72) * (1 - .10 * age), closed = mood === 'blink' || mood === 'happy';

  // Má hồng, chóp mũi, cằm
  for(const s of [-1, 1]) glow(g, s * 11.2, 15.4, 4.4, 2.9, [[0, alpha(warm, female ? .50 : .30)], [.45, alpha(warm, female ? .30 : .17)], [1, alpha(warm, 0)]]);
  glow(g, 0, 16.4, 1.9, 1.5, [[0, alpha(warm, .34)], [1, alpha(warm, 0)]]);
  glow(g, 0, 5.2, 4.2, 1.5, [[0, alpha(light, .22)], [1, alpha(light, 0)]]);
  // Mũi: bóng nhẹ dưới chóp, vệt sáng trên sống
  glow(g, 0, 14.75, 1.45, .55, [[0, alpha(deep, .52)], [.5, alpha(deep, .24)], [1, alpha(deep, 0)]]);
  for(const s of [-1, 1]) glow(g, s * .62, 14.86, .30, .17, [[0, alpha(deep, .55)], [1, alpha(deep, 0)]]);
  glow(g, -.12, 17.15, .46, .62, [[0, alpha('#ffffff', .55)], [.5, alpha('#ffffff', .18)], [1, alpha('#ffffff', 0)]]);
  glow(g, 0, 19.6, .55, 2.1, [[0, alpha(light, .32)], [1, alpha(light, 0)]]);

  for(const s of [-1, 1]){
    g.save(); g.translate(s * EYE_X, EYE_Y); g.scale(s * EYE, EYE);
    // Hốc mắt
    glow(g, .1, .5, 4.6, 4.1, [[0, alpha(deep, .20)], [.62, alpha(deep, .13)], [1, alpha(deep, 0)]]);
    const upper = () => { g.bezierCurveTo(-2.3, lid * .52, -1.45, lid * .98, -.1, lid); g.bezierCurveTo(1.35, lid * 1.02, 2.5, lid * .70, 3.05, .22); };
    const lower = () => { g.bezierCurveTo(2.75, low * .52, 1.75, low, .15, low); g.bezierCurveTo(-1.35, low, -2.45, low * .62, -2.95, -.42); };
    const eye = () => { g.beginPath(); g.moveTo(-2.95, -.42); upper(); lower(); g.closePath(); };
    if(!closed){
      g.save(); eye(); g.clip();
      const white = g.createLinearGradient(0, lid, 0, low);
      white.addColorStop(0, '#a99ba6'); white.addColorStop(.26, '#e6dfe2'); white.addColorStop(.5, '#fdfaf7'); white.addColorStop(1, '#f3ebe8');
      g.fillStyle = white; g.fillRect(-4, -4, 8, 8);
      glow(g, -2.85, -.42, .62, .5, [[0, alpha('#e08a80', .85)], [1, alpha('#e08a80', 0)]]);
      // Tròng mắt
      const rx = female ? 1.86 : 1.62, ry = female ? 2.16 : 1.84, cy = female ? .06 : .10;
      g.save(); g.translate(-.02, cy); g.scale(rx, ry);
      g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.clip();
      const iris = g.createLinearGradient(0, 1, 0, -1);
      iris.addColorStop(0, '#1c0f10'); iris.addColorStop(.34, '#3a1f17'); iris.addColorStop(.62, '#7a4527'); iris.addColorStop(.86, '#c08147'); iris.addColorStop(1, '#8d5730');
      g.fillStyle = iris; g.fillRect(-1, -1, 2, 2);
      for(let i = 0; i < 46; i++){                  // sợi màu toả từ con ngươi
        const a = i / 46 * Math.PI * 2 + Math.sin(i * 7.3) * .05, r = .80 + .14 * Math.sin(i * 3.7);
        g.strokeStyle = alpha(i % 3 ? '#e2a566' : '#2a130d', (Math.sin(a) < 0 ? .22 : .10)); g.lineWidth = .026;
        g.beginPath(); g.moveTo(Math.cos(a) * .42, Math.sin(a) * .42); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke();
      }
      g.lineWidth = .17; g.strokeStyle = alpha('#1a0c0c', .82); g.beginPath(); g.arc(0, 0, .95, 0, Math.PI * 2); g.stroke();
      glow(g, 0, .04, .50, .50, [[0, '#0d0708'], [.78, '#120a0b'], [1, alpha('#120a0b', 0)]]);
      glow(g, .06, -.66, .66, .30, [[0, alpha('#ffcf8f', .62)], [1, alpha('#ffcf8f', 0)]]);
      g.restore();
      // Bóng mi hắt xuống nhãn cầu, đốm sáng
      const cast = g.createLinearGradient(0, lid, 0, lid - 1.35);
      cast.addColorStop(0, alpha('#1a0d12', .72)); cast.addColorStop(1, alpha('#1a0d12', 0)); g.fillStyle = cast; g.fillRect(-4, lid - 1.35, 8, 1.6);
      g.restore();
      g.fillStyle = '#ffffff'; g.save(); g.translate(-s * .66, cy + ry * .40); g.rotate(.32 * s); g.beginPath(); g.ellipse(0, 0, .50, .66, 0, 0, Math.PI * 2); g.fill(); g.restore();
      g.fillStyle = alpha('#ffffff', .86); g.beginPath(); g.ellipse(s * .72, cy - ry * .46, .20, .24, 0, 0, Math.PI * 2); g.fill();
      // Viền mi dưới
      taper(g, [[2.95, .10], [2.45, low * .58], [1.35, low * .95], [.1, low * 1.02], [-1.4, low * .90]], .17, alpha(mix(ink, deep, .35), .72), .12, .75);
      // Viền mi trên và đuôi mắt
      taper(g, [[-3.02, -.52], [-2.38, lid * .56], [-1.35, lid * .97], [-.05, lid * 1.06], [1.45, lid * .99], [2.55, lid * .62], [female ? 3.62 : 3.22, female ? .52 : .16]], female ? .66 : .52, ink, .30, .30);
      if(female) for(const [x, y, dx, dy] of [[2.95, .95, 1.02, .52], [2.45, 1.50, .92, .74], [1.75, 1.98, .66, .86]]) taper(g, [[x - .16, y - .12], [x + dx * .5, y + dy * .34], [x + dx, y + dy]], .26, ink, .01, .9);
      if(female) for(const [x, y] of [[2.2, low * .72], [1.55, low * .94]]) taper(g, [[x, y], [x + .26, y - .24], [x + .42, y - .50]], .12, alpha(ink, .8), .01, .9);
    }else{
      const up = mood === 'happy' ? 1 : -1, y = mood === 'happy' ? -.55 : -.62, h = mood === 'happy' ? 1.45 : -.92;
      glow(g, 0, .55, 3.3, 1.9, [[0, alpha(deep, .18)], [1, alpha(deep, 0)]]);
      taper(g, [[-2.75, y], [-1.6, y + h * .78], [0, y + h], [1.6, y + h * .80], [3.0, y - .05 * up]], female ? .52 : .42, ink, .22, .24);
      if(female) for(const [x, dy] of [[2.55, .22], [1.9, .56], [1.15, .82]]) taper(g, [[x, y + h * (up > 0 ? .55 : .30) * (1 - x / 6)], [x + .42, y + h * .4 - dy * .4], [x + .72, y + h * .35 - dy * .9]], .20, ink, .01, .9);
    }
    // Nếp mí
    taper(g, [[-2.35, lid * .78 + .22], [-1.2, lid * 1.16 + .16], [.2, lid * 1.22 + .22], [1.7, lid * 1.06 + .24], [2.85, lid * .62 + .22]], .17, alpha(deep, closed ? .42 : .62), .3, .4);
    glow(g, .1, lid + 1.15, 2.7, .62, [[0, alpha(light, .24)], [1, alpha(light, 0)]]);
    // Lông mày: khối chính và vài sợi
    const by = lid + (mood === 'happy' ? 2.05 : female ? 1.62 : 1.40), brow = mix(hair, '#160d10', .22);
    taper(g, [[-2.75, by - .22], [-1.3, by + .34], [.4, by + .62], [2.0, by + .50], [3.35, by - .22]], female ? .52 : .86, alpha(brow, .78), .10, .62);
    for(let i = 0; i < 15; i++){
      const t = i / 14, x = -2.5 + t * 5.3, y0 = by - .2 + Math.sin(Math.min(1, t * 1.25 + .1) * Math.PI) * .62;
      g.strokeStyle = alpha(brow, .55); g.lineWidth = .07; g.beginPath(); g.moveTo(x, y0 - .24 * (1 - t)); g.lineTo(x + .42, y0 + (.30 - t * .28)); g.stroke();
    }
    g.restore();
  }

  // Nếp tuổi: chân chim, bọng mắt, nếp cười hai bên miệng
  if(age) for(const s of [-1, 1]){
    for(const [y, d, l] of [[.55, .55, 1.5], [-.05, .02, 1.7], [-.65, -.50, 1.4]]) taper(g, [[s * (EYE_X + 4.05), EYE_Y + y], [s * (EYE_X + 4.05 + l * .5), EYE_Y + y + d * .62], [s * (EYE_X + 4.05 + l), EYE_Y + y + d * 1.05]], .15, alpha(deep, .34 * age), .2, .8);
    taper(g, [[s * (EYE_X - 2.7), EYE_Y - 2.55], [s * (EYE_X - .6), EYE_Y - 3.35], [s * (EYE_X + 1.9), EYE_Y - 2.85]], .20, alpha(deep, .30 * age), .4, .5);
    taper(g, [[s * 2.15, 15.0], [s * 3.5, 13.7], [s * 4.35, 12.0], [s * 4.25, 10.5]], .30, alpha(deep, .42 * age), .35, .6);
    glow(g, s * 4.7, 12.6, 1.1, 1.9, [[0, alpha(light, .20 * age)], [1, alpha(light, 0)]]);
  }

  // Miệng
  const lip = mix(skin, female ? '#d6455a' : '#b3504a', female ? .58 : .42), my = 10.5;
  if(mood === 'happy'){
    g.save(); g.beginPath(); g.moveTo(-2.7, my + .62); g.quadraticCurveTo(0, my + .20, 2.7, my + .62); g.bezierCurveTo(2.2, my - 1.75, 1.0, my - 2.25, 0, my - 2.25); g.bezierCurveTo(-1.0, my - 2.25, -2.2, my - 1.75, -2.7, my + .62); g.closePath();
    g.fillStyle = '#5b1a20'; g.fill(); g.clip();
    glow(g, 0, my - 2.1, 1.5, 1.0, [[0, '#e0707a'], [.8, '#cf5b68'], [1, alpha('#cf5b68', 0)]]);
    g.fillStyle = '#fffaf4'; g.beginPath(); g.moveTo(-2.7, my + .7); g.lineTo(2.7, my + .7); g.quadraticCurveTo(0, my - .85, -2.7, my + .7); g.fill(); g.restore();
    taper(g, [[-2.9, my + .74], [-1.4, my + .44], [0, my + .36], [1.4, my + .44], [2.9, my + .74]], .20, mix(lip, '#4a1518', .5), .2, .2);
  }else{
    glow(g, 0, my - .72, 1.9, .66, [[0, alpha(lip, female ? .85 : .42)], [.6, alpha(lip, female ? .55 : .22)], [1, alpha(lip, 0)]]);
    glow(g, 0, my + .42, 1.8, .44, [[0, alpha(lip, female ? .70 : .34)], [1, alpha(lip, 0)]]);
    taper(g, [[-2.95, my + .92], [-1.75, my + .16], [0, my - .10], [1.75, my + .16], [2.95, my + .92]], .27, mix(lip, '#4a1518', .58), .3, .3);
    for(const s of [-1, 1]) glow(g, s * 3.12, my + .98, .46, .40, [[0, alpha(deep, .5)], [1, alpha(deep, 0)]]);
    glow(g, -.1, my - .66, .72, .17, [[0, alpha('#ffffff', female ? .55 : .22)], [1, alpha('#ffffff', 0)]]);
    glow(g, 0, my - 1.80, 1.7, .46, [[0, alpha(deep, .13)], [1, alpha(deep, 0)]]);
  }

  if(beard){
    const tash = mix(hair, '#2a2224', .18), y0 = mood === 'happy' ? 12.55 : 12.30;
    for(const s of [-1, 1]){
      taper(g, [[s * .18, y0 + .55], [s * 1.2, y0 + .42], [s * 2.5, y0 - .25], [s * 3.65, y0 - 1.15]], 1.25, alpha(tash, .80), .16, .62);
      for(let i = 0; i < 26; i++){ const t = i / 25, x = .25 + t * 3.1, y = y0 + .62 - t * t * 1.35; taper(g, [[s * x, y + .34 * (1 - t)], [s * (x + .22), y - .30], [s * (x + .52), y - .86 + t * .24]], .13, alpha(i % 3 ? tash : mix(tash, '#ffffff', .35), .75), .1, .7); }
    }
  }

  // Chỗ ướt: khoét bớt alpha
  g.globalCompositeOperation = 'destination-out';
  if(!closed) for(const s of [-1, 1]){
    g.save(); g.translate(s * EYE_X, EYE_Y); g.scale(s * EYE, EYE); g.fillStyle = 'rgba(0,0,0,.5)';
    g.beginPath(); g.moveTo(-2.8, -.40); g.bezierCurveTo(-2.2, lid * .42, -1.4, lid * .82, -.1, lid * .84); g.bezierCurveTo(1.3, lid * .84, 2.4, lid * .56, 2.9, .2); g.bezierCurveTo(2.6, low * .5, 1.7, low * .94, .15, low * .94); g.bezierCurveTo(-1.3, low * .94, -2.3, low * .56, -2.8, -.40); g.fill(); g.restore();
  }
  g.save(); g.translate(0, my - .3); g.scale(1.9, .8); const wet = g.createRadialGradient(0, 0, 0, 0, 0, 1); wet.addColorStop(0, 'rgba(0,0,0,.20)'); wet.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = wet; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  g.globalCompositeOperation = 'source-over';
  g.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

const shelf = new Map();
export function faceTexture(T, look){
  const key = [look.skin, look.hair, look.female, look.mood ?? 'open', look.age ?? 0, !!look.beard].join('|');
  if(!shelf.has(key)){
    const t = new T.CanvasTexture(paintFace(document.createElement('canvas'), {...look, size:look.mood && look.mood !== 'open' ? 512 : SIZE}));
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    shelf.set(key, t);
  }
  return shelf.get(key);
}
