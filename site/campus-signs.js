// =============================================================================
// CAMPUS SIGNS - toàn bộ biển chữ của trường dùng chung 1 texture
//   Mỗi biển là tấm có bề dày thật, ăn nắng và tự sáng dịu khi trời tối.
//   Biển cùng nhóm cha gộp thành 2 draw call (mặt chữ + khung).
// =============================================================================
const { PI } = Math;

export function createSignage(T, kit, { aniso = 8, size = 2048 } = {}) {
  const atlas = kit.SignAtlas({ size, glow: 0.10, rough: 0.46, aniso });
  const faces = kit.Merger(), frames = new Map();
  const frameOf = parent => {
    if (!frames.has(parent)) frames.set(parent, kit.Batch('sign_frames'));
    return frames.get(parent);
  };

  function star(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const q = i % 2 ? r * 0.382 : r, a = -PI / 2 + i * PI / 5;
      ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
    }
    ctx.closePath(); ctx.fill();
  }

  const painters = {
    plate(ctx, W, H, words, bg, ink) {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.16)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const m = Math.max(3, H * 0.07);
      ctx.strokeStyle = ink; ctx.globalAlpha = 0.75; ctx.lineWidth = Math.max(1.5, H * 0.022);
      ctx.strokeRect(m, m, W - m * 2, H - m * 2); ctx.globalAlpha = 1;
      kit.fitText(ctx, words, W / 2, H * 0.535, W - m * 5, H * 0.56, { weight: 800, fill: ink });
    },
    // Chữ nổi sơn trên nền cùng màu tường
    letters(ctx, W, H, words, bg, ink) {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(H * 0.022, H * 0.034);
      kit.fitText(ctx, words, W / 2, H * 0.53, W * 0.92, H * 0.68, { weight: 900, fill: 'rgba(70,40,20,.42)' });
      ctx.restore();
      kit.fitText(ctx, words, W / 2, H * 0.53, W * 0.92, H * 0.68, { weight: 900, fill: ink });
    },
    star(ctx, W, H, words, bg, ink) {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ink; star(ctx, W / 2, H * 0.52, Math.min(W, H) * 0.44);
    }
  };
  painters.hang = painters.plate;

  // Mặc định đủ nét cho biển chữ 1 dòng; tấm in nhiều chữ khai density riêng thì được phép cao hơn.
  function face(key, w, h, draw, density) {
    let ph = Math.max(44, Math.min(density ? 480 : 190, h * (density ?? 205))), pw = ph * w / h;
    if (pw > size * 0.6) { ph *= size * 0.6 / pw; pw = size * 0.6; }
    return atlas.cell(key, Math.round(pw), Math.round(ph), draw);
  }

  // style: plate | hang (treo trần) | letters | star; both: in chữ cả hai mặt.
  function sign(words, w, h, x, y, z, parent, bg = '#a82626', ink = '#ffe88a', rotY = 0, { style = words === '★' ? 'star' : 'plate', both = false, frame = true, density } = {}) {
    const uv = face([words, (w / h).toFixed(2), bg, ink, style].join('|'), w, h, (ctx, W, H) => painters[style](ctx, W, H, words, bg, ink), density);
    const nx = Math.sin(rotY), nz = Math.cos(rotY), quad = atlas.quad(uv, w, h);
    faces.add(parent, atlas.material, quad, [x + nx * 0.002, y, z + nz * 0.002], [0, rotY, 0]);
    if (both) faces.add(parent, atlas.material, quad, [x - nx * 0.036, y, z - nz * 0.036], [0, rotY + PI, 0]);
    if (!frame) return;
    const b = frameOf(parent), edge = new T.Color(bg).multiplyScalar(0.55).getHex();
    b.at([x, y, z], [0, rotY, 0], 1, () => {
      b.box(w + 0.045, h + 0.045, 0.030, edge, 0, 0, -0.017, { rough: 0.4, metal: 0.25 });
      if (style === 'hang') for (const k of [-1, 1]) b.cyl(0.007, 0.55, 0x8d9296, k * w * 0.4, h / 2 + 0.27, -0.017, { n: 5, metal: 0.7, rough: 0.4 });
    });
  }
  // Mặt in tự do: draw(ctx, W, H)
  function panel(key, w, h, draw, parent, p, r = [0, 0, 0], density) {
    faces.add(parent, atlas.material, atlas.quad(face(key, w, h, draw, density), w, h), p, r);
  }

  // Chữ cắt rời có bề dày: nền trong suốt, xếp nhiều lớp cùng hình nên nhìn chéo thấy cạnh chữ.
  const cutParams = { map: atlas.map, alphaTest: 0.42, roughness: 0.34, metalness: 0.15 };
  const cutFace = new T.MeshStandardMaterial({ ...cutParams, emissive: 0xffffff, emissiveMap: atlas.map, emissiveIntensity: 0.05 });
  const cutEdge = new T.MeshStandardMaterial({ ...cutParams, color: 0x6a6a6a });
  function letters(words, w, h, x, y, z, parent, ink, rotY = 0, { layers = 5, step = 0.009, density = 320, weight = 900 } = {}) {
    // Chừa lề trong suốt quanh ô: khi texture thu nhỏ, ô bên cạnh không lem vào mép tấm chữ
    const pad = 14 / density, W1 = w + pad * 2, H1 = h + pad * 2;
    const cell = face(['cut', words, (w / h).toFixed(2), ink].join('|'), W1, H1, (c, W, H) => {
      const p = W * pad / W1, iw = W - p * 2, ih = H - p * 2;
      // Lớp mực gần như trong suốt giữ đúng màu ở mép chữ khi texture bị thu nhỏ
      c.clearRect(0, 0, W, H); c.globalAlpha = 0.02; c.fillStyle = ink; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      kit.fitText(c, words, W / 2, p + ih * 0.53, iw * 0.97, ih * 0.80, { weight, fill: ink });
    }, density);
    const kx = (cell[2] - cell[0]) * pad / W1, ky = (cell[3] - cell[1]) * pad / H1;
    const uv = [cell[0] + kx, cell[1] + ky, cell[2] - kx, cell[3] - ky];
    for (let i = 0; i < layers; i++) faces.add(parent, i === layers - 1 ? cutFace : cutEdge, atlas.quad(uv, w, h), [x + Math.sin(rotY) * step * i, y, z + Math.cos(rotY) * step * i], [0, rotY, 0]);
  }

  function flush() {
    faces.flush({ cast: () => false });
    for (const [parent, b] of frames) b.build(parent, { cast: false });
    frames.clear();
  }
  // Các biển thêm sau lệnh này thuộc số nhà id (view-clear.js)
  function house(id, parent) { faces.tag = id; frameOf(parent).tag = id; }
  return { sign, panel, letters, house, flush, atlas, star, setNight(n) { atlas.material.emissiveIntensity = 0.10 + n * 0.62; cutFace.emissiveIntensity = 0.05 + n * 0.45; } };
}
