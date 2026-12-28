// =============================================================================
// Ground litter: fallen Indian-almond leaves, flamboyant petals and leaflets,
// every leaf its own curled card, all in one draw call.
// Trees, hedges and grass live in trees-aaa.js.
// Zero-bundler ES Module for Three.js r170 WebGL2
// =============================================================================
import {chainOnBeforeCompile} from '/campus-shader.js';

const CELL = 256, COLS = 4, ROWS = 2;
const ALMOND = [0, 1, 2], BROAD = 3, PETAL = 4, STANDARD = 5, SPRIG = 6, CRUMBS = 7;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Colour under transparent texels is the cell's own average, so mipmaps never grow dark rims.
function createLitterAtlas(T) {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * COLS; canvas.height = CELL * ROWS;
  const ctx = canvas.getContext('2d', {willReadFrequently: true}), rng = createRng(99173);
  const cell = (i, draw) => {
    ctx.save();
    ctx.beginPath(); ctx.rect((i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL); ctx.clip();
    ctx.translate((i % COLS + .5) * CELL, (Math.floor(i / COLS) + .5) * CELL);
    draw(); ctx.restore();
  };
  // Leaf outline from a width profile, so every species keeps its own silhouette
  const outline = (len, width, profile, wobble = 0) => {
    const side = [];
    for (let i = 0; i <= 26; i++) { const t = i / 26; side.push([-len / 2 + t * len, profile(t) * width * (1 + (rng() - .5) * wobble)]); }
    ctx.beginPath(); ctx.moveTo(side[0][0], 0);
    for (const [x, y] of side) ctx.lineTo(x, -y);
    for (const [x, y] of side.reverse()) ctx.lineTo(x, y);
    ctx.closePath();
  };
  const blotches = (count, w, h, colours, lo, hi) => {
    for (let i = 0; i < count; i++) {
      const x = (rng() - .5) * w, y = (rng() - .5) * h, r = lo + rng() * (hi - lo), g = ctx.createRadialGradient(x, y, 0, x, y, r), c = colours[i % colours.length];
      g.addColorStop(0, c + 'cc'); g.addColorStop(1, c + '00'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };
  const almond = (tip, mid, base, spots, width) => {
    const len = 214, stalk = 16;
    ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-len / 2 - stalk + 4, 3); ctx.lineTo(-len / 2 + 14, 0); ctx.stroke();
    ctx.save(); ctx.translate(4, 0);
    outline(len, width, t => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.55)), .62) * (1 - .06 * t) + .02, .035);
    ctx.clip();
    const g = ctx.createLinearGradient(-len / 2, 0, len / 2, 0);
    g.addColorStop(0, base); g.addColorStop(.45, mid); g.addColorStop(1, tip);
    ctx.fillStyle = g; ctx.fillRect(-CELL / 2, -CELL / 2, CELL, CELL);
    blotches(26, len, width * 2, spots, 7, 30);
    for (const m of [-1, 1]) for (let k = 0; k < 9; k++) {
      const x = -len * .40 + k * len * .093, reach = width * 1.05;
      ctx.strokeStyle = 'rgba(70, 34, 14, .38)'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(x, 1); ctx.quadraticCurveTo(x + 22, m * reach * .5, x + 50, m * reach); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 214, 150, .42)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 22, m * reach * .5, x + 50, m * reach); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40, 18, 8, .16)'; ctx.fillRect(-CELL / 2, 0, CELL, CELL / 2);
    ctx.strokeStyle = 'rgba(84, 44, 18, .60)'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-len / 2, 1); ctx.lineTo(len / 2 - 8, 1); ctx.stroke();
    ctx.strokeStyle = '#e8bd7c'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2 - 10, 0); ctx.stroke();
    ctx.restore();
  };
  cell(0, () => almond('#c0492a', '#b3401f', '#8d3a1c', ['#d9772f', '#7a2414', '#e09a3e'], 62));
  cell(1, () => almond('#d29a3c', '#c47f2f', '#a05a24', ['#e8bd58', '#8a5a26', '#b5462a'], 58));
  cell(2, () => almond('#8b6a3e', '#7d5a34', '#6a4728', ['#a98650', '#54381f', '#96542c'], 55));
  cell(BROAD, () => {
    ctx.strokeStyle = '#7a5b34'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-112, 2); ctx.lineTo(-84, 0); ctx.stroke();
    outline(190, 46, t => Math.pow(Math.sin(Math.PI * Math.pow(t, .92)), .78) + .01, .03); ctx.clip();
    const g = ctx.createLinearGradient(-95, 0, 95, 0); g.addColorStop(0, '#8f8a3c'); g.addColorStop(.6, '#c2a043'); g.addColorStop(1, '#a9702f');
    ctx.fillStyle = g; ctx.fillRect(-128, -128, 256, 256); blotches(18, 190, 90, ['#7f8a3a', '#d9b65a', '#8a5a2a'], 8, 26);
    ctx.fillStyle = 'rgba(40, 26, 8, .15)'; ctx.fillRect(-128, 0, 256, 128);
    ctx.strokeStyle = 'rgba(96, 74, 28, .45)'; ctx.lineWidth = 2.4;
    for (const m of [-1, 1]) for (let k = 0; k < 8; k++) { const x = -74 + k * 19; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 14, m * 24, x + 30, m * 44); ctx.stroke(); }
    ctx.strokeStyle = '#ead9a0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-95, 0); ctx.lineTo(90, 0); ctx.stroke();
  });
  // Flamboyant petal: thin claw, wide crinkled blade
  const petal = (hem, body, claw, speckle) => {
    outline(212, 82, t => t < .36 ? .10 + t * .22 : .18 + .82 * Math.pow(Math.sin(Math.PI * (.10 + (t - .36) / .64 * .87)), .66), .09); ctx.clip();
    const g = ctx.createLinearGradient(-106, 0, 106, 0); g.addColorStop(0, claw); g.addColorStop(.38, body); g.addColorStop(1, hem);
    ctx.fillStyle = g; ctx.fillRect(-128, -128, 256, 256);
    for (let k = -7; k <= 7; k++) {
      ctx.strokeStyle = k % 2 ? 'rgba(255, 190, 150, .30)' : 'rgba(90, 6, 4, .28)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-54, k * 1.6); ctx.quadraticCurveTo(10, k * 6.5, 104, k * 13); ctx.stroke();
    }
    if (speckle) for (let i = 0; i < 90; i++) { ctx.fillStyle = i % 4 ? 'rgba(200, 24, 18, .80)' : 'rgba(255, 238, 190, .7)'; ctx.beginPath(); ctx.ellipse(-20 + rng() * 116, (rng() - .5) * 120, 2 + rng() * 5, 1.4 + rng() * 2, rng() * 3, 0, 7); ctx.fill(); }
  };
  cell(PETAL, () => petal('#f04a24', '#dd2a16', '#9c2a18', false));
  cell(STANDARD, () => petal('#ffe9b8', '#f8cf7a', '#c8902f', true));
  cell(SPRIG, () => {
    ctx.strokeStyle = '#8a8440'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-108, 10); ctx.quadraticCurveTo(0, -12, 106, 4); ctx.stroke();
    for (let k = 0; k < 15; k++) for (const m of [-1, 1]) {
      if (rng() < .16) continue;
      const t = k / 14, x = -92 + t * 190, y = 10 - 22 * t + 16 * t * t;
      ctx.save(); ctx.translate(x, y); ctx.rotate(m * (1.28 + rng() * .24)); ctx.fillStyle = ['#a9a53c', '#8f9a3a', '#c9b24a', '#7d8a36'][Math.floor(rng() * 4)];
      ctx.beginPath(); ctx.ellipse(21, 0, 19, 5.4, 0, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(40, 44, 10, .20)'; ctx.fillRect(4, 0, 34, 5); ctx.restore();
    }
  });
  cell(CRUMBS, () => {
    for (let i = 0; i < 74; i++) {
      const a = rng() * Math.PI * 2, d = Math.pow(rng(), .62) * 112;
      ctx.save(); ctx.translate(Math.cos(a) * d, Math.sin(a) * d); ctx.rotate(rng() * Math.PI);
      ctx.fillStyle = ['#cdb94e', '#b9a13c', '#96993c', '#d8c668', '#a5702c'][Math.floor(rng() * 5)];
      ctx.beginPath(); ctx.ellipse(0, 0, 5.2 + rng() * 2.4, 1.9 + rng() * .8, 0, 0, 7); ctx.fill(); ctx.restore();
    }
  });

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height), px = image.data, W = canvas.width;
  for (let c = 0; c < COLS * ROWS; c++) {
    const x0 = (c % COLS) * CELL, y0 = Math.floor(c / COLS) * CELL;
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y0 + CELL; y++) for (let x = x0; x < x0 + CELL; x++) { const o = (y * W + x) * 4; if (px[o + 3] > 200) { r += px[o]; g += px[o + 1]; b += px[o + 2]; n++; } }
    r /= n; g /= n; b /= n;
    for (let y = y0; y < y0 + CELL; y++) for (let x = x0; x < x0 + CELL; x++) { const o = (y * W + x) * 4; if (px[o + 3] < 40) { px[o] = r; px[o + 1] = g; px[o + 2] = b; } }
  }
  const tex = new T.DataTexture(new Uint8Array(px.buffer), canvas.width, canvas.height, T.RGBAFormat);
  tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter; tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * trees: [{x, z, kind:'almond'|'flame'|'broad', half, reach}], ground(x, z) → paving height,
 * solid(x, z) → true where nothing can lie, drift: [{x1, z1, x2, z2}] walls the wind pushes leaves against.
 */
export function createCampusDecals(T, scene, {trees = [], drift = [], strays = null, ground = () => 0, solid = () => false} = {}) {
  const rng = createRng(41093), items = [], gauss = () => rng() + rng() + rng() - 1.5;
  const drop = (cell, x, z, size, curl, tint = 1) => {
    if (solid(x, z)) return;
    items.push({cell, x, z, size, curl, yaw: rng() * Math.PI * 2, y: ground(x, z) + .004 + items.length % 9 * .0007, tint: tint * (.80 + rng() * .36), warm: .94 + rng() * .12});
  };
  const almond = (x, z) => drop(ALMOND[Math.floor(rng() * rng() * 3.6) % 3], x, z, .20 + rng() * .11, .05 + rng() * .11);
  const broad = (x, z) => drop(BROAD, x, z, .11 + rng() * .06, .07 + rng() * .08);
  const flame = (x, z) => {
    const k = rng();
    if (k < .66) drop(PETAL, x, z, .060 + rng() * .030, .12 + rng() * .20);
    else if (k < .74) drop(STANDARD, x, z, .062 + rng() * .022, .12 + rng() * .16);
    else if (k < .90) drop(SPRIG, x, z, .15 + rng() * .10, .02);
    else drop(CRUMBS, x, z, .55 + rng() * .45, .002);
  };
  const shed = {almond, broad, flame}, amount = {almond: 44, broad: 30, flame: 130};

  for (const tree of trees) {
    // Dense by the planter wall, thinning out under the edge of the crown
    for (let i = 0; i < amount[tree.kind]; i++) {
      const a = rng() * Math.PI * 2, r = tree.half * 1.06 + (tree.reach - tree.half) * Math.pow(rng(), 1.55), k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const square = tree.half * 1.06 * (k - 1) * Math.max(0, 1 - (r - tree.half) / 1.2);
      shed[tree.kind](tree.x + Math.cos(a) * (r + square), tree.z + Math.sin(a) * (r + square));
    }
    for (const w of drift) {
      const vertical = w.x1 === w.x2, off = vertical ? Math.abs(w.x1 - tree.x) : Math.abs(w.z1 - tree.z);
      if (off > 6) continue;
      for (let i = 0; i < amount[tree.kind] * .28; i++) {
        const along = (vertical ? tree.z : tree.x) + gauss() * 3.4, away = Math.pow(rng(), 2.2) * .42 + .05;
        if (vertical ? along < w.z1 || along > w.z2 : along < w.x1 || along > w.x2) continue;
        if (vertical) shed[tree.kind](w.x1 - Math.sign(w.x1 - tree.x) * away, along); else shed[tree.kind](along, w.z1 - Math.sign(w.z1 - tree.z) * away);
      }
    }
  }
  if (strays) for (let i = 0; i < strays.count; i++) shed[i % 3 ? 'almond' : 'flame'](strays.x1 + rng() * (strays.x2 - strays.x1), strays.z1 + rng() * (strays.z2 - strays.z1));

  // Curled card: the middle rests on the ground, tip and edges lift
  const geo = new T.PlaneGeometry(1, 1, 6, 4); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2, z = p.getZ(i) * 2; p.setY(i, .46 * x * x * (x > 0 ? 1.15 : .55) + .62 * z * z * (1 - .25 * x) + .16 * x * z + .03); }
  geo.computeVertexNormals();
  const uv = new Float32Array(items.length * 2);
  items.forEach((d, i) => { uv[i * 2] = d.cell % COLS / COLS; uv[i * 2 + 1] = Math.floor(d.cell / COLS) / ROWS; });
  geo.setAttribute('aLitterCell', new T.InstancedBufferAttribute(uv, 2));

  const mat = new T.MeshStandardMaterial({map: createLitterAtlas(T), roughness: .74, metalness: 0, transparent: true, depthWrite: false, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, alphaTest: .02});
  mat.name = 'ground_litter';
  chainOnBeforeCompile(mat, 'ground-litter-v1', shader => {
    shader.vertexShader = 'attribute vec2 aLitterCell;\nvarying vec2 vLitterCell;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvLitterCell = aLitterCell;');
    // The blurred outline doubles as the leaf's own contact shade
    shader.fragmentShader = 'varying vec2 vLitterCell;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 litterUv = clamp(vMapUv, .004, .996) * vec2(${(1 / COLS).toFixed(4)}, ${(1 / ROWS).toFixed(4)}) + vLitterCell;
      vec4 litter = texture2D(map, litterUv);
      float litterShade = texture2D(map, litterUv, 2.6).a * .46 * (1. - litter.a), litterAlpha = litter.a + litterShade;
      diffuseColor.rgb *= mix(vec3(.045, .030, .022), litter.rgb, litter.a / max(litterAlpha, .001));
      diffuseColor.a *= litterAlpha;`);
  });

  const mesh = new T.InstancedMesh(geo, mat, items.length), m = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), pos = new T.Vector3(), scl = new T.Vector3(), tint = new T.Color();
  items.forEach((d, i) => {
    m.compose(pos.set(d.x, d.y, d.z), q.setFromAxisAngle(up, d.yaw), scl.set(d.size, d.size * d.curl * 2, d.size));
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, tint.setRGB(d.tint * d.warm, d.tint, d.tint * (2 - d.warm)));
  });
  mesh.name = 'campus-ground-litter';
  mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 1; mesh.userData.noRaycast = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return {mesh, count: items.length, setVisible(visible) { mesh.visible = !!visible; }};
}
