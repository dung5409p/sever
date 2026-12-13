// Kiểm thử nhanh toàn bộ luồng: node test/smoke.js
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'nt-smoke-'));
const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;

function start(){
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    cwd:ROOT, env:{...process.env, PORT:String(PORT), DATA_DIR:DATA, DEV_LOGIN:'1', GOOGLE_CLIENT_ID:'', GOOGLE_CLIENT_SECRET:''},
    stdio:['ignore', 'pipe', 'inherit']
  });
  return new Promise(resolve => child.stdout.on('data', d => { if(String(d).includes('chạy tại')) resolve(child); }));
}
const stop = child => new Promise(r => { child.on('exit', r); child.kill('SIGTERM'); });

class Client{
  constructor(){ this.cookie = ''; }
  async login(kind){
    const r = await fetch(BASE + '/auth/google/' + kind, {redirect:'manual', headers:{cookie:this.cookie}});
    const set = r.headers.getSetCookie().find(c => c.startsWith('nt_sid='));
    this.cookie = set.split(';')[0];
    return r.headers.get('location');
  }
  async api(p, body){
    const r = await fetch(BASE + '/api/' + p, body === undefined ? {headers:{cookie:this.cookie}} :
      {method:'POST', headers:{cookie:this.cookie, 'content-type':'application/json'}, body:JSON.stringify(body)});
    const data = await r.json();
    if(!r.ok) throw Object.assign(new Error(data.error), {status:r.status, code:data.code});
    return data;
  }
}
const look = {gender:'female', uniform:'shirt', hair:'pony', skin:'light', hairColor:'dark'};
const wait = ms => new Promise(r => setTimeout(r, ms));
let step = 0;
const ok = msg => console.log(`  ✓ ${++step}. ${msg}`);

let server = await start();
try{
  const guest = new Client(), s1 = new Client(), s2 = new Client();
  assert.equal((await guest.api('session')).signedIn, false);
  assert.equal(await guest.login('guest'), '/?login=ok');
  await guest.api('avatar', look);
  const g = await guest.api('enter', {name:'Khách Lan'});
  assert.equal(g.name, 'Khách Lan'); assert.equal(g.wallet.balance, 10_000_000_000);
  ok('Khách đăng nhập, tạo nhân vật, vào trường');

  for(const [c, name, cls] of [[s1, 'Nguyễn An', '11a1'], [s2, 'Trần Bình', '12A2']]){
    await c.login('student');
    assert.equal((await c.api('session')).role, 'student');
    const {profile} = await c.api('student', {name, entryYear:2024, className:cls});
    assert.equal(profile.className, cls.toUpperCase());
    await c.api('avatar', {...look, gender:'male', hair:'short'});
    await c.api('enter', {});
  }
  ok('2 học sinh đăng ký thẻ + vào trường');

  const room = await s1.api('room');
  assert.equal(room.players.length, 3);
  ok('room thấy 3 người online');

  // SSE: s2 nghe vị trí của s1
  const ctrl = new AbortController();
  const sse = await fetch(BASE + '/api/live-positions', {headers:{cookie:s2.cookie}, signal:ctrl.signal});
  const reader = sse.body.getReader(); let buf = '';
  const gotMove = (async () => {
    for(;;){
      const {value, done} = await reader.read(); if(done) return null;
      buf += new TextDecoder().decode(value);
      const m = buf.match(/event: positions\ndata: (.+)\n/);
      if(m) return JSON.parse(m[1]);
    }
  })();
  await wait(100);
  await s1.api('move', {x:5.5, y:0, z:10.25, map:'f0_yard', seated:false, bike:false, wheelie:0});
  const batch = await Promise.race([gotMove, wait(2000).then(() => null)]);
  ctrl.abort();
  assert.ok(batch?.some(p => p.x === 5.5 && p.z === 10.25));
  ok('SSE phát vị trí realtime');

  const pos = await guest.api('positions?since=0');
  assert.ok(pos.positions.some(p => p.x === 5.5));
  ok('positions?since= (fallback polling)');

  await guest.api('post', {kind:'chat', text:'Xin chào cả trường!'});
  const chat = (await s2.api('room')).chat;
  assert.equal(chat.at(-1).body, 'Xin chào cả trường!'); assert.equal(chat.at(-1).label, 'Khách Lan');
  ok('chat chung');

  const s2id = (await s2.api('profile')).profile.id;
  await s1.api('post', {kind:'letter', recipient:s2id, text:'Thư riêng gửi Bình'});
  assert.equal((await s2.api('room')).inbox.at(-1).body, 'Thư riêng gửi Bình');
  await s2.api('post', {kind:'board', recipient:'', text:'Confession #1'});
  await assert.rejects(guest.api('post', {kind:'board', text:'x'}), e => e.status === 403);
  ok('thư riêng + confession (khách bị chặn hộp thư)');

  const w = await s1.api('shop', {action:'buy', item:'rice'});
  assert.equal(w.balance, 9_999_980_000); assert.equal(w.rice, 1);
  await wait(300);
  assert.equal((await s1.api('shop', {action:'eat', item:'rice'})).rice, 0);
  ok('căng tin mua / ăn');

  await s1.api('friend-action', {action:'request', id:s2id});
  const people = (await s2.api('friends')).people;
  assert.equal(people[0].status, 'incoming');
  const s1id = people[0].id;
  assert.equal((await s2.api('friend-action', {action:'accept', id:s1id})).status, 'friend');
  const code = (await s2.api('profile')).profile.friendCode;
  assert.equal((await s1.api('profile?id=' + code)).profile.status, 'friend');
  ok('kết bạn qua ID 10 số');

  const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(200)]).toString('base64');
  const prof = (await s1.api('profile-gallery', {action:'post', photo:jpeg, caption:'Sân trường'})).profile;
  const img = await fetch(BASE + '/api/profile-image?post=' + prof.gallery.posts[0].id, {headers:{cookie:s2.cookie}});
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  await s1.api('profile-edit', {action:'decorate', name:'An Nguyễn', bio:'Hello', theme:'night', badge:'star'});
  ok('gallery ảnh + sửa hồ sơ');

  await s1.api('emote', {name:'wave'});
  assert.equal((await s2.api('room')).players.find(p => p.id === s1id).emote, 'wave');
  ok('emote');

  // Cầu lông: s1 phía Bắc, s2 phía Nam
  await s1.api('move', {x:-16.5, y:0, z:-53, map:'f0_badminton'});
  await s2.api('move', {x:-16.5, y:0, z:-49, map:'f0_badminton'});
  await s1.api('game-action', {game:'badminton', action:'join'});
  let st = await s2.api('game-action', {game:'badminton', action:'join'});
  assert.deepEqual(st.sides, [s1id, s2id]);
  st = await s1.api('game-action', {game:'badminton', action:'hit'});
  assert.ok(st.shot && st.shot.side === 0);
  await wait(st.shot.duration + 600);
  st = await s2.api('game-state?game=badminton');
  assert.deepEqual(st.score, [1, 0]);
  ok('cầu lông: vào sân, giao cầu, tính điểm');

  // Quản trị
  const admin = new Client();
  assert.equal(await admin.login('admin'), '/admin');
  assert.equal((await admin.api('session')).admin, true);
  const panel = await admin.api('admin');
  assert.equal(panel.queue.length, 1);
  await admin.api('admin/action', {action:'approve', id:panel.queue[0].id});
  assert.equal((await s2.api('room')).board.at(-1).body, 'Confession #1');
  await admin.api('admin/action', {action:'notice', text:'Chào mừng!'});
  assert.equal((await s1.api('room')).notice, 'Chào mừng!');
  const gid = panel.online.find(p => p.role === 'guest').id;
  await admin.api('admin/action', {action:'mute', id:gid});
  await assert.rejects(guest.api('post', {kind:'chat', text:'hi'}), e => e.status === 403);
  await admin.api('admin/action', {action:'kick', id:gid});
  await assert.rejects(guest.api('room'), e => e.code === 'KICKED');
  await assert.rejects(guest.api('enter', {name:'Khách Lan'}), e => e.status === 403);
  ok('admin: duyệt confession, thông báo, mute, kick');

  // Khởi động lại server -> dữ liệu và vị trí còn nguyên
  await s1.api('move', {x:12.34, y:0, z:-20.5, map:'f0_stairs'});
  await wait(2600); // vị trí được ghi xuống SQLite mỗi 2 giây
  await stop(server);
  server = await start();
  const back = await s1.api('enter', {});
  assert.equal(back.x, 12.34); assert.equal(back.z, -20.5); assert.equal(back.name, 'An Nguyễn');
  const after = await s2.api('room');
  assert.ok(after.chat.some(m => m.body === 'Xin chào cả trường!'));
  ok('restart server: giữ phiên, hồ sơ, chat, vị trí');

  const page = await fetch(BASE + '/', {headers:{'accept-encoding':'gzip'}});
  assert.equal(page.status, 200);
  assert.equal((await fetch(BASE + '/mock-server.cjs')).status, 404);
  ok('phục vụ file tĩnh');
  console.log('\nTất cả kiểm thử đều qua.');
}finally{
  await stop(server);
  fs.rmSync(DATA, {recursive:true, force:true});
}
