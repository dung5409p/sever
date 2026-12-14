// Kiểm thử nhanh toàn bộ luồng: node test/smoke.js
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';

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

  // Action FX broadcast + validation (/api/action-fx)
  const fxCtrl = new AbortController();
  const fxSse = await fetch(BASE + '/api/live-positions', {headers:{cookie:s2.cookie}, signal:fxCtrl.signal});
  const fxReader = fxSse.body.getReader(); let fxBuf = '';
  const gotFx = (async () => {
    for(;;){
      const {value, done} = await fxReader.read(); if(done) return null;
      fxBuf += new TextDecoder().decode(value);
      const m = fxBuf.match(/event: fx\ndata: (.+)\n/);
      if(m) return JSON.parse(m[1]);
    }
  })();
  await wait(80);
  const fxRes = await s1.api('action-fx', {kind:'ak_shot', origin:[1.5, 1.4, 2.0], dir:[0, 0, 1], pos:[1.7, 1.35, 2.5]});
  assert.equal(fxRes.ok, true);
  const fxEvt = await Promise.race([gotFx, wait(2000).then(() => null)]);
  fxCtrl.abort();
  assert.equal(fxEvt?.id, s1id);
  assert.equal(fxEvt?.kind, 'ak_shot');
  assert.deepEqual(fxEvt?.origin, [1.5, 1.4, 2]);
  await wait(80);
  await assert.rejects(s1.api('action-fx', {kind:'invalid_fx'}), e => e.status === 400);
  await assert.rejects(s1.api('action-fx', {kind:'ak_shot', origin:['bad', 0, 0]}), e => e.status === 400);
  ok('/api/action-fx SSE broadcast & validation');

  // Khung lệnh đặc biệt (/api/cmd trong chế độ DEV_LOGIN)
  const cmdMoney = await s1.api('cmd', {action:'money', amount:50_000_000_000});
  assert.equal(cmdMoney.ok, true);
  assert.equal(cmdMoney.wallet.balance, 50_000_000_000);
  const cmdGive = await s1.api('cmd', {action:'give', item:'bread', qty:5});
  assert.equal(cmdGive.ok, true);
  assert.equal(cmdGive.wallet.bread, 5);
  const cmdGiveClamp = await s1.api('cmd', {action:'give', item:'bread', qty:20});
  assert.equal(cmdGiveClamp.wallet.bread, 20);
  const cmdGiveAk = await s1.api('cmd', {action:'give', item:'ak47'});
  assert.equal(cmdGiveAk.ok, true);
  assert.equal(cmdGiveAk.gear.ak47, 1);
  assert.equal(cmdGiveAk.wallet.gear.ak47, 1);
  assert.deepEqual(cmdGiveAk.granted, ['ak47']);
  const cmdGiveLambo = await s1.api('cmd', {action:'give', item:'lambo'});
  assert.equal(cmdGiveLambo.ok, true);
  assert.equal(cmdGiveLambo.gear.lambo, 1);
  assert.equal(cmdGiveLambo.wallet.gear.lambo, 1);
  const cmdGiveAll = await s1.api('cmd', {action:'give', item:'all'});
  assert.equal(cmdGiveAll.ok, true);
  assert.deepEqual(cmdGiveAll.gear, {ak47:1, lighter:1, lambo:1, tank:1});
  assert.deepEqual(cmdGiveAll.wallet.gear, {ak47:1, lighter:1, lambo:1, tank:1});
  assert.deepEqual(cmdGiveAll.granted, ['ak47', 'lighter', 'lambo', 'tank']);

  // Đồng bộ trạng thái xe & vật phẩm cầm tay qua /api/move -> /api/room & /api/positions
  const moveAt = Date.now() - 5;
  await s1.api('move', {x:5.5, y:0, z:10.25, map:'f0_yard', vehicle:'lambo', held:'ak47', lamboColor:'red', turretYaw:0.5});
  const roomGear = (await s2.api('room')).players.find(p => p.id === s1id);
  assert.equal(roomGear.vehicle, 'lambo');
  assert.equal(roomGear.bike, false);
  assert.equal(roomGear.held, 'ak47');
  assert.equal(roomGear.lamboColor, 'red');
  assert.equal(roomGear.turretYaw, 0.5);
  const posGear = (await s2.api(`positions?since=${moveAt}`)).positions.find(p => p.id === s1id);
  assert.equal(posGear.vehicle, 'lambo');
  assert.equal(posGear.held, 'ak47');
  assert.equal(posGear.lamboColor, 'red');
  assert.equal(posGear.turretYaw, 0.5);
  await s1.api('move', {x:5.5, y:0, z:10.25, map:'f0_yard', bike:true});
  assert.equal((await s2.api('room')).players.find(p => p.id === s1id).vehicle, 'bike');
  assert.equal((await s2.api('room')).players.find(p => p.id === s1id).bike, true);
  await s1.api('move', {x:5.5, y:0, z:10.25, map:'f0_yard', vehicle:null, held:null});

  const cmdPlayers = await s1.api('cmd', {action:'players'});
  assert.equal(cmdPlayers.ok, true);
  assert.ok(cmdPlayers.players.length >= 3);
  const cmdNotice = await s1.api('cmd', {action:'notice', text:'Thông báo từ E+O+P'});
  assert.equal(cmdNotice.ok, true);
  assert.equal(cmdNotice.notice, 'Thông báo từ E+O+P');
  assert.equal((await s2.api('room')).notice, 'Thông báo từ E+O+P');
  await assert.rejects(s1.api('cmd', {action:'money', amount:-1}), e => e.status === 400);
  ok('/api/cmd (money, give bread/ak47/lambo/all, move sync, players, notice)');

  // Trang phục mở rộng + SSE event: avatar + tương thích ngược 5 trường
  const avCtrl = new AbortController();
  const avSse = await fetch(BASE + '/api/live-positions', {headers:{cookie:s2.cookie}, signal:avCtrl.signal});
  const avReader = avSse.body.getReader(); let avBuf = '';
  const gotAvatar = (async () => {
    for(;;){
      const {value, done} = await avReader.read(); if(done) return null;
      avBuf += new TextDecoder().decode(value);
      const m = avBuf.match(/event: avatar\ndata: (.+)\n/);
      if(m) return JSON.parse(m[1]);
    }
  })();
  await wait(80);
  const extLook = {
    gender:'male', uniform:'hoodie', hair:'short', skin:'light', hairColor:'dark',
    topColor:'#1e40af', bottomColor:'#111827', accessory:'headphones'
  };
  const extAvRes = await s1.api('avatar', extLook);
  assert.deepEqual(extAvRes.profile.avatar, extLook);
  const avEvt = await Promise.race([gotAvatar, wait(2000).then(() => null)]);
  avCtrl.abort();
  assert.equal(avEvt?.id, s1id);
  assert.deepEqual(avEvt?.avatar, extLook);
  await assert.rejects(s1.api('avatar', {...extLook, topColor:'blue'}), e => e.status === 400);
  await assert.rejects(s1.api('avatar', {...extLook, accessory:'wings'}), e => e.status === 400);
  const legacyLook = {gender:'male', uniform:'shirt', hair:'short', skin:'light', hairColor:'dark'};
  const legAvRes = await s1.api('avatar', legacyLook);
  assert.equal(legAvRes.profile.avatar.uniform, 'shirt');
  assert.equal(legAvRes.profile.avatar.accessory, 'none');
  ok('POST /api/avatar mở rộng + SSE avatar + tương thích ngược 5 trường');

  // Hệ thống HP: /api/damage, /api/heal, /api/respawn, SSE event: hp, /api/cmd hp/damage/heal
  const hpCtrl = new AbortController();
  const hpSse = await fetch(BASE + '/api/live-positions', {headers:{cookie:s2.cookie}, signal:hpCtrl.signal});
  const hpReader = hpSse.body.getReader(); let hpBuf = '';
  const gotHp = (async () => {
    for(;;){
      const {value, done} = await hpReader.read(); if(done) return null;
      hpBuf += new TextDecoder().decode(value);
      const m = hpBuf.match(/event: hp\ndata: (.+)\n/);
      if(m) return JSON.parse(m[1]);
    }
  })();
  await wait(80);
  const dmgRes = await s1.api('damage', {amount:40, source:'ak47'});
  assert.equal(dmgRes.hp, 60); assert.equal(dmgRes.maxHp, 100);
  const hpEvt = await Promise.race([gotHp, wait(2000).then(() => null)]);
  hpCtrl.abort();
  assert.equal(hpEvt?.id, s1id); assert.equal(hpEvt?.hp, 60); assert.equal(hpEvt?.delta, -40);
  const healRes = await s1.api('heal', {amount:20, source:'test'});
  assert.equal(healRes.hp, 80); assert.equal(healRes.maxHp, 100);
  const respRes = await s1.api('respawn', {});
  assert.equal(respRes.hp, 100); assert.equal(respRes.maxHp, 100);
  await assert.rejects(s1.api('damage', {amount:0}), e => e.status === 400);
  await assert.rejects(s1.api('damage', {amount:101}), e => e.status === 400);
  await assert.rejects(s1.api('heal', {amount:-5}), e => e.status === 400);
  assert.equal((await s1.api('cmd', {action:'hp', amount:50})).hp, 50);
  assert.equal((await s1.api('shop', {action:'eat', item:'bread'})).hp, 75);
  assert.equal((await s1.api('cmd', {action:'damage', amount:15})).hp, 60);
  assert.equal((await s1.api('cmd', {action:'heal', amount:10})).hp, 70);
  assert.equal((await s1.api('cmd', {action:'heal'})).hp, 100);
  ok('HP API (/api/damage, /api/heal, /api/respawn, SSE hp, /api/cmd hp/damage/heal)');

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
  assert.deepEqual(back.wallet.gear, {ak47:1, lighter:1, lambo:1, tank:1});
  const after = await s2.api('room');
  assert.ok(after.chat.some(m => m.body === 'Xin chào cả trường!'));
  ok('restart server: giữ phiên, hồ sơ, chat, vị trí, trang bị 3D');

  // Kiểm tra migrate cột gear cho DB cũ chưa có cột gear
  const legacyDbFile = path.join(DATA, 'legacy.db');
  const legacyRaw = new DatabaseSync(legacyDbFile);
  legacyRaw.exec(`CREATE TABLE users(id TEXT PRIMARY KEY, friend_code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`);
  legacyRaw.close();
  const migrated = openDb(legacyDbFile);
  const cols = migrated.all('PRAGMA table_info(users)');
  assert.ok(cols.some(c => c.name === 'gear'));
  migrated.db.close();
  ok('migrate DB cũ thêm cột gear');

  const page = await fetch(BASE + '/', {headers:{'accept-encoding':'gzip'}});
  assert.equal(page.status, 200);
  assert.equal((await fetch(BASE + '/fpv-viewmodel.js')).status, 200);
  assert.equal((await fetch(BASE + '/item-combat.js')).status, 200);
  assert.equal((await fetch(BASE + '/hp-system.js')).status, 200);
  assert.equal((await fetch(BASE + '/gi-volume.js')).status, 200);
  assert.equal((await fetch(BASE + '/foliage-aaa.js')).status, 200);
  assert.equal((await fetch(BASE + '/mixamo-retarget.js')).status, 200);
  assert.equal((await fetch(BASE + '/mock-server.cjs')).status, 404);

  const manifestPath = path.join(ROOT, 'site', 'assets', 'models', 'manifest.json');
  if(fs.existsSync(manifestPath)){
    const manRes = await fetch(BASE + '/assets/models/manifest.json');
    assert.equal(manRes.status, 200);
    const manJson = await manRes.json();
    const glbUrls = Object.values(manJson.models ?? {})
      .map(m => m?.url)
      .filter(u => typeof u === 'string' && /\.glb(\?|$)/i.test(u) && !/^https?:\/\//i.test(u));
    assert.ok(glbUrls.length > 0, 'manifest.json phải liệt kê ít nhất 1 file .glb');
    for(const rawUrl of glbUrls){
      const urlPath = rawUrl.startsWith('/') ? rawUrl : `/assets/models/${rawUrl.replace(/^\.?\//, '')}`;
      const glbRes = await fetch(BASE + urlPath);
      assert.equal(glbRes.status, 200, `${urlPath} must return 200`);
      assert.equal(glbRes.headers.get('content-type'), 'model/gltf-binary', `${urlPath} MIME must be model/gltf-binary`);
      const bytes = Buffer.from(await glbRes.arrayBuffer());
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'glTF', `${urlPath} must have glTF magic header`);
    }
    ok(`phục vụ file tĩnh + manifest (${glbUrls.length} .glb hợp lệ)`);
  }else{
    ok('phục vụ file tĩnh (/fpv-viewmodel.js, /item-combat.js)');
  }
  console.log('\nTất cả kiểm thử đều qua.');
}finally{
  await stop(server);
  fs.rmSync(DATA, {recursive:true, force:true});
}
