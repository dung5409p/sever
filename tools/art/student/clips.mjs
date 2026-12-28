// Gói động tác của học sinh: node tools/art/student/clips.mjs
//   Đọc các file .fbx chuyển động trong site/assets/mixamo, chỉ giữ góc quay 18 khớp mà khung học sinh dùng tới
//   (bỏ ngón tay, bàn chân, tỉ lệ) và độ cao hông, ghi thành clips.bin. Trò chơi khỏi tải 5 MB FBX.
//   Đổi hay thêm file .fbx (tools/import_mixamo.py) thì chạy lại lệnh này.
// clips.bin: 'NTC1', độ dài JSON, JSON, rồi các số int16. Mỗi đoạn: khớp -> x,y,z,w -> chênh lệch so với khung trước;
//   sau cùng là độ cao hông trong khoảng hip = [thấp nhất, cao nhất].
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import T from '../../../site/three-r170.js';
import {FBXLoader} from '../../../site/vendor/FBXLoader.js';

const CHAIN = [['hips'], ['spine', 'hips'], ['spine1', 'spine'], ['spine2', 'spine1'], ['neck', 'spine2'], ['head', 'neck'],
  ...['left', 'right'].flatMap(s => [[s + 'shoulder', 'spine2'], [s + 'arm', s + 'shoulder'], [s + 'forearm', s + 'arm'], [s + 'upleg', 'hips'], [s + 'leg', s + 'upleg'], [s + 'foot', s + 'leg']])];
const CLIPS = ['idle', 'walk', 'run', 'jump', 'sit', 'wave', 'dance', 'meditate'], FPS = 30;
const assets = path.resolve(process.env.ART_OUT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../site/assets'));
const source = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../site/assets/mixamo');
const plain = name => String(name || '').replace(/^.*:/, '').replace(/^mixamorig\d*_?/i, '').toLowerCase();

const load = name => {
  const file = path.join(source, name + '.fbx');
  if(!fs.existsSync(file)) return null;
  const b = fs.readFileSync(file);
  return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
};

let bones = null, at = 0;
const clips = {}, planes = [];
for(const name of CLIPS){
  const fbx = load(name);
  if(!fbx) continue;
  const joints = new Map();
  fbx.traverse(o => { if(o.isBone && !joints.has(plain(o.name))) joints.set(plain(o.name), o); });
  // Tư thế gốc của mọi file Mixamo giống hệt nhau, lấy của file đầu
  bones ??= CHAIN.map(([key, up]) => {
    const o = joints.get(key);
    if(!o) throw new Error(`${name}.fbx thiếu khớp ${key}`);
    if(o.scale.distanceTo(new T.Vector3(1, 1, 1)) > 1e-3) throw new Error(`khớp ${key} bị co giãn`);
    return [key, up ? CHAIN.findIndex(c => c[0] === up) : -1, o.position.toArray().map(v => +v.toFixed(4)), o.quaternion.toArray().map(v => +v.toFixed(6))];
  });
  const clip = fbx.animations.reduce((a, c) => c.tracks.length > a.tracks.length ? c : a);
  const track = (key, kind) => clip.tracks.find(t => t.name.endsWith('.' + kind) && plain(t.name.slice(0, t.name.lastIndexOf('.'))) === key)?.createInterpolant();
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1), when = f => Math.min(clip.duration, f / (frames - 1) * clip.duration);
  const out = [], delta = values => { let last = 0; for(const v of values){ const d = v - last; out.push(d > 32767 ? d - 65536 : d < -32768 ? d + 65536 : d); last = v; } };
  for(const [i, [key]] of CHAIN.entries()){
    const spin = track(key, 'quaternion'), q = Array.from({length:frames}, (_, f) => spin ? [...spin.evaluate(when(f))] : bones[i][3]);
    // Giữ dấu liền mạch để chênh lệch nhỏ và nén tốt
    for(let f = 1; f < frames; f++) if(q[f].reduce((s, v, k) => s + v * q[f - 1][k], 0) < 0) q[f] = q[f].map(v => -v);
    for(let k = 0; k < 4; k++) delta(q.map(v => Math.round(v[k] / Math.hypot(...v) * 32767)));
  }
  const rise = track('hips', 'position'), y = Array.from({length:frames}, (_, f) => rise ? rise.evaluate(when(f))[1] : bones[0][2][1]), low = Math.min(...y), high = Math.max(...y);
  delta(y.map(v => Math.round((v - low) / (high - low || 1) * 32767)));
  clips[name] = {frames, duration:+clip.duration.toFixed(5), at, hip:[+low.toFixed(4), +high.toFixed(4)]};
  at += out.length; planes.push(out);
}
if(!clips.idle) throw new Error('Thiếu site/assets/mixamo/idle.fbx');
let head = Buffer.from(JSON.stringify({bones, clips}));
head = Buffer.concat([head, Buffer.alloc((4 - head.length % 4) % 4, 32)]);
const mark = Buffer.alloc(8); mark.write('NTC1', 'latin1'); mark.writeUInt32LE(head.length, 4);
const data = Int16Array.from(planes.flat()), file = path.join(assets, 'mixamo', 'clips.bin');
fs.mkdirSync(path.dirname(file), {recursive:true});
fs.writeFileSync(file, Buffer.concat([mark, head, Buffer.from(data.buffer)]));
console.log(`clips.bin: ${Object.keys(clips).length} động tác, ${Object.values(clips).reduce((s, c) => s + c.frames, 0)} khung, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
