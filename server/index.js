// Backend đầy đủ cho THPT Nguyễn Trãi Online: Node (http thuần) + SQLite.
// Chạy: node server/index.js   (Node >= 22.13)
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openDb} from './db.js';
import {createAuth} from './auth.js';
import {createGames, GameError} from './games.js';
import {createStatic} from './static.js';
import {entrySpawn} from '../site/school.js';
import {free} from '../site/campus.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try{ process.loadEnvFile(path.join(ROOT, '.env')); }catch{}

const env = process.env;
const flag = (v, fallback) => v === undefined || v === '' ? fallback : /^(1|true|yes|on)$/i.test(v);
const cfg = {
  port: Number(env.PORT) || 8080,
  host: env.HOST || '0.0.0.0',
  siteDir: path.resolve(ROOT, env.SITE_DIR || 'site'),
  dbFile: path.resolve(ROOT, env.DATA_DIR || 'data', 'school.db'),
  publicUrl: env.PUBLIC_URL || '',
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
  adminEmails: (env.ADMIN_EMAILS || '').split(',').map(s => s.trim()).filter(Boolean),
  studentDomain: env.STUDENT_EMAIL_DOMAIN || '',
  devLogin: flag(env.DEV_LOGIN, true),
  dropMs: Math.max(200, Number(env.DROP_MS) || 10_000),     // vật phẩm ném ra nằm lại bao lâu rồi bị xóa
  trustProxy: flag(env.TRUST_PROXY, false)
};

const store = openDb(cfg.dbFile);
const auth = createAuth({cfg, store});

// ============================ TIỆN ÍCH ============================
class HttpError extends Error{
  constructor(status, message, code){ super(message); this.status = status; this.code = code; }
}
const fail = (status, message, code) => { throw new HttpError(status, message, code); };

function sendJson(res, status, data){
  const body = JSON.stringify(data);
  res.writeHead(status, {'content-type':'application/json; charset=utf-8', 'cache-control':'no-store'});
  res.end(body);
}

function readBody(req, limit = 1_500_000){
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if(size > limit){ reject(new HttpError(413, 'Ảnh hoặc dữ liệu tải lên quá lớn.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if(!size) return resolve({});
      try{
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      }catch{ reject(new HttpError(400, 'Dữ liệu gửi lên không hợp lệ.')); }
    });
    req.on('error', reject);
  });
}

// Chuẩn hoá chuỗi người dùng nhập: bỏ ký tự điều khiển, gộp khoảng trắng.
function text(v, {min = 0, max, multiline = false, label = 'Nội dung'} = {}){
  let s = typeof v === 'string' ? v : v == null ? '' : String(v);
  s = s.normalize('NFC').replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  s = multiline ? s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : s.replace(/\s+/g, ' ').trim();
  if([...s].length < min) fail(400, min <= 1 ? label + ' không được để trống.' : `${label} cần ít nhất ${min} ký tự.`);
  if([...s].length > max) fail(400, `${label} dài quá ${max} ký tự.`);
  return s;
}

const lastHit = new Map();
function throttle(key, ms, message = 'Bạn thao tác nhanh quá, chậm lại chút nhé.'){
  const now = Date.now();
  if(now - (lastHit.get(key) ?? 0) < ms) fail(429, message);
  lastHit.set(key, now);
}

const vnDay = (t = Date.now()) => new Date(t + 7 * 3600e3).toISOString().slice(0, 10);

// ============================ HỒ SƠ ============================
const AVATAR = {
  gender:['male', 'female'], uniform:['shirt', 'jacket', 'sport', 'hoodie', 'aodai', 'vest'], hair:['short', 'long', 'pony'],
  skin:['light', 'warm', 'deep'], hairColor:['dark', 'brown', 'black']
};
const BODY_TYPES = ['real', 'toon'], FACES = ['a', 'b', 'c'];     // kiểu nhân vật và gương mặt; bản lưu cũ không có hai mục này
const ACCESSORY_TYPES = ['none', 'glasses', 'cap', 'headphones', 'backpack', 'scarf'];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const THEMES = ['courtyard', 'sunset', 'library', 'night'];
const BADGES = ['none', 'book', 'ball', 'star', 'leaf'];
const SHOP = {bread:10000, rice:20000, tea:8000};
const SPECIAL_ITEMS = ['ak47', 'lighter', 'lambo', 'tank'];
const SPECIAL_LABELS = {ak47:'AK-47', lighter:'Bật lửa Zippo', lambo:'Lamborghini', tank:'Xe tăng'};
const VEHICLES = new Set(['bike', 'lambo', 'tank']);
const HELD_ITEMS = new Set(['ak47', 'lighter']);
const LAMBO_COLORS = new Set(['yellow', 'red', 'green', 'black', 'white']);

function cleanHexColor(v){
  if(v === undefined || v === null || v === '') return '';
  if(typeof v !== 'string' || !HEX_COLOR.test(v)) fail(400, 'Diện mạo không hợp lệ.');
  return v.toLowerCase();
}

function cleanAvatar(v){
  if(!v || typeof v !== 'object') fail(400, 'Diện mạo không hợp lệ.');
  const out = {};
  for(const [k, options] of Object.entries(AVATAR)){
    if(!options.includes(v[k])) fail(400, 'Diện mạo không hợp lệ.');
    out[k] = v[k];
  }
  out.topColor = cleanHexColor(v.topColor);
  out.bottomColor = cleanHexColor(v.bottomColor);
  const acc = v.accessory === undefined || v.accessory === null || v.accessory === '' ? 'none' : v.accessory;
  if(!ACCESSORY_TYPES.includes(acc)) fail(400, 'Diện mạo không hợp lệ.');
  out.accessory = acc;
  for(const [k, options] of [['body', BODY_TYPES], ['face', FACES]]){
    if(v[k] === undefined) continue;
    if(!options.includes(v[k])) fail(400, 'Diện mạo không hợp lệ.');
    out[k] = v[k];
  }
  return out;
}
function cleanStudentCard(v){
  const name = text(v?.name, {min:2, max:180, label:'Tên'});
  const entryYear = Number(v?.entryYear);
  if(!Number.isInteger(entryYear) || entryYear < 1965 || entryYear > new Date().getFullYear()) fail(400, 'Chọn khóa học hợp lệ.');
  const className = String(v?.className ?? '').replace(/\s+/g, '').toUpperCase();
  if(!/^[0-9]{1,2}[A-Z][A-Z0-9]{0,6}$/.test(className) || className.length > 16) fail(400, 'Tên lớp chưa đúng, ví dụ 11A1.');
  return {name, entryYear, className};
}
function cleanJpeg(v, maxChars){
  if(typeof v !== 'string' || v.length > maxChars || !/^[A-Za-z0-9+/]+=*$/.test(v)) fail(400, 'Ảnh không hợp lệ hoặc quá lớn.');
  const buf = Buffer.from(v, 'base64');
  if(buf.length < 100 || buf[0] !== 0xFF || buf[1] !== 0xD8) fail(400, 'Ảnh phải ở định dạng JPEG.');
  return buf;
}

const parseAvatar = s => { try{ return s ? JSON.parse(s) : null; }catch{ return null; } };
function parseGear(s){
  let raw = null;
  try{ raw = s ? JSON.parse(s) : null; }catch{}
  const out = {};
  if(raw && typeof raw === 'object'){
    for(const k of SPECIAL_ITEMS) if(raw[k]) out[k] = 1;
  }
  return out;
}
const wallet = u => ({balance:u.balance, bread:u.bread, rice:u.rice, tea:u.tea, gear:parseGear(u.gear)});
const profileCard = u => ({name:u.name ?? null, avatar:parseAvatar(u.avatar), className:u.class_name ?? null, entryYear:u.entry_year ?? null});
const displayName = u => u.name || 'Người chơi';
const canPlay = u => Boolean(u.avatar && u.name && (u.role === 'guest' || u.entry_year));

function relationship(meId, otherId){
  if(meId === otherId) return 'self';
  const out = store.one('SELECT accepted FROM friends WHERE requester=? AND addressee=?', meId, otherId);
  const inc = store.one('SELECT accepted FROM friends WHERE requester=? AND addressee=?', otherId, meId);
  if(out?.accepted || inc?.accepted) return 'friend';
  if(out) return 'outgoing';
  if(inc) return 'incoming';
  return 'none';
}

function fullProfile(viewerId, u){
  const status = relationship(viewerId, u.id);
  const posts = store.all('SELECT id, caption, created FROM posts WHERE user_id=? ORDER BY id DESC LIMIT 60', u.id);
  return {
    id:u.id, name:displayName(u), role:u.role,
    className:u.role === 'student' ? u.class_name : null, entryYear:u.role === 'student' ? u.entry_year : null,
    bio:u.bio, theme:u.theme, badge:u.badge, avatar:parseAvatar(u.avatar), photo:u.photo ?? null, admin:auth.isAdminUser(u), status,
    ...(status === 'self' ? {friendCode:u.friend_code} : {}),
    gallery:{cover:u.cover ? u.cover_v : null, posts}
  };
}

// ============================ HIỆN DIỆN (NGƯỜI ĐANG ONLINE) ============================
const presence = new Map();     // userId -> trạng thái người chơi trong trường
const sseClients = new Set();   // {res, userId}
const pendingMoves = new Map(); // userId -> mẫu vị trí chờ phát
const ACTIVE_TIMEOUT = 25_000;

function broadcast(event, data){
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for(const c of sseClients) c.res.write(msg);
}
const games = createGames({presence, broadcast});

function publicPlayer(p){
  const now = Date.now();
  const vehicle = p.vehicle ?? (p.bike ? 'bike' : null);
  return {
    id:p.id, name:p.name, role:p.role, admin:p.admin, className:p.className, entryYear:p.entryYear, avatar:p.avatar,
    x:p.x, y:p.y, z:p.z, map:p.map, seated:p.seated, bike:vehicle === 'bike',
    vehicle, held:p.held ?? null, lamboColor:p.lamboColor || 'yellow', turretYaw:p.turretYaw ?? 0,
    wheelie:p.wheelie, hp:p.hp ?? 100, maxHp:p.maxHp ?? 100,
    emote:p.emoteUntil > now ? p.emote : null, emoteUntil:p.emoteUntil, positionTime:p.positionTime
  };
}
const sample = p => {
  const vehicle = p.vehicle ?? (p.bike ? 'bike' : null);
  return {
    id:p.id, x:p.x, y:p.y, z:p.z, map:p.map, seated:p.seated, bike:vehicle === 'bike',
    vehicle, held:p.held ?? null, lamboColor:p.lamboColor || 'yellow', turretYaw:p.turretYaw ?? 0,
    wheelie:p.wheelie, hp:p.hp ?? 100, maxHp:p.maxHp ?? 100, serverTime:p.positionTime
  };
};

function syncPresence(p, u){
  Object.assign(p, {
    name:displayName(u), role:u.role, admin:auth.isAdminUser(u), avatar:parseAvatar(u.avatar),
    className:u.role === 'student' ? u.class_name : null, entryYear:u.role === 'student' ? u.entry_year : null
  });
}
function joinPresence(u){
  const now = Date.now();
  let p = presence.get(u.id);
  if(!p){
    // Vị trí cũ rơi vào trong tường, bồn cây của mặt bằng hiện tại thì cho đứng lại ở cổng
    const saved = Number.isFinite(u.x) && Number.isFinite(u.z) && u.map && free(u.x, u.z, u.y ?? 0);
    p = {
      id:u.id, x:saved ? u.x : entrySpawn.x, y:saved ? u.y ?? 0 : entrySpawn.y, z:saved ? u.z : entrySpawn.z,
      map:saved ? u.map : entrySpawn.map, seated:false, bike:false, vehicle:null, held:null, lamboColor:'yellow', turretYaw:0,
      wheelie:0, emote:null, emoteUntil:0,
      hp:100, maxHp:100, lastDamageAt:0,
      positionTime:now, lastActive:now, enteredAt:now, posDirty:false
    };
    presence.set(u.id, p);
  }
  syncPresence(p, u);
  p.lastActive = now;
  return p;
}
function savePosition(p){
  if(!p.posDirty) return;
  p.posDirty = false;
  store.run('UPDATE users SET x=?, y=?, z=?, map=?, last_seen=? WHERE id=?', p.x, p.y, p.z, p.map, Date.now(), p.id);
}
function leavePresence(userId){
  const p = presence.get(userId);
  if(!p) return;
  savePosition(p);
  store.run('UPDATE users SET last_seen=? WHERE id=?', Date.now(), userId);
  presence.delete(userId);
  pendingMoves.delete(userId);
}
function dropConnections(userId){
  for(const c of sseClients) if(c.userId === userId){ c.res.end(); sseClients.delete(c); }
}

// Lấy người chơi đang ở trong trường; nếu server vừa khởi động lại thì tự khôi phục.
function requirePlayer(ctx){
  const u = ctx.user;
  let p = presence.get(u.id);
  if(!p){
    if(u.kicked_until > Date.now()) fail(403, 'Quản trị viên đã mời bạn ra khỏi trường.', 'KICKED');
    if(ctx.session.kind === 'admin' || !canPlay(u)) fail(409, 'Bạn chưa vào trường.');
    p = joinPresence(u);
  }
  p.lastActive = Date.now();
  return p;
}

// ============================ CACHE CHAT / BẢNG ============================
let chatCache = null, boardCache = null;
const chatFeed = () => chatCache ??= store.all(
  'SELECT id, label, body, created, user_id AS speaker FROM chat ORDER BY id DESC LIMIT 60').reverse();
const boardFeed = () => boardCache ??= store.all(
  "SELECT id, body, created FROM letters WHERE recipient_id IS NULL AND status='approved' ORDER BY id DESC LIMIT 40").reverse();

// ============================ API ============================
const routes = {};
const api = (method, name, need, fn) => { routes[method + ' ' + name] = {need, fn}; };
// need: 'none' | 'session' | 'player' | 'admin'

api('GET', 'session', 'none', ({session}) => {
  if(!session) return {signedIn:false, google:auth.loginAvailable, devLogin:auth.devLogin};
  const u = session.user;
  return {
    signedIn:true, role:session.kind === 'admin' ? 'admin' : u.role, admin:auth.isAdminUser(u),
    google:auth.loginAvailable, devLogin:auth.devLogin,
    profile:profileCard(u), recoveryKey:u.id, hasFriendCode:true
  };
});

api('POST', 'logout', 'none', ({req, res, session}) => {
  if(session){ leavePresence(session.user.id); dropConnections(session.user.id); }
  auth.endSession(req, res);
  return {ok:true};
});

api('POST', 'student', 'session', ({user, body}) => {
  if(user.role !== 'student') fail(403, 'Chỉ tài khoản học sinh mới đăng ký thẻ.');
  const card = cleanStudentCard(body);
  const u = store.updateUser(user.id, {name:card.name, entry_year:card.entryYear, class_name:card.className});
  const p = presence.get(u.id); if(p) syncPresence(p, u);
  return {profile:profileCard(u)};
});

api('POST', 'avatar', 'session', ({user, body}) => {
  const avatar = cleanAvatar(body);
  const u = store.updateUser(user.id, {avatar:JSON.stringify(avatar)});
  const p = presence.get(u.id);
  if(p){
    syncPresence(p, u);
    broadcast('avatar', {id:u.id, avatar, serverTime:Date.now()});
  }
  return {profile:profileCard(u)};
});

api('POST', 'profile-recover', 'session', ({user, body}) => {
  // Khôi phục từ bản sao lưu ở trình duyệt nếu dữ liệu server bị mất. Chỉ điền chỗ còn trống.
  const fields = {};
  try{ if(!user.avatar && body.avatar) fields.avatar = JSON.stringify(cleanAvatar(body.avatar)); }catch{}
  try{ if(user.role === 'guest' && !user.name && body.guestName) fields.name = text(body.guestName, {min:2, max:96}); }catch{}
  try{
    if(user.role === 'student' && !user.entry_year && body.card){
      const c = cleanStudentCard(body.card);
      Object.assign(fields, {name:c.name, entry_year:c.entryYear, class_name:c.className});
    }
  }catch{}
  return {profile:profileCard(store.updateUser(user.id, fields))};
});

api('POST', 'enter', 'session', ({session, user, body}) => {
  if(session.kind === 'admin') fail(403, 'Phiên quản trị không vào trường được. Đăng xuất rồi đăng nhập bằng tài khoản người chơi.');
  if(user.kicked_until > Date.now()) fail(403, 'Quản trị viên đã mời bạn ra khỏi trường. Bạn có thể vào lại sau một phút.');
  throttle('enter:' + user.id, 1500);
  const fields = {};
  if(user.role === 'guest') fields.name = text(body.name, {min:2, max:96, label:'Biệt danh'});
  else if(!user.entry_year || !user.name) fail(400, 'Hãy hoàn tất thẻ học sinh trước.');
  if(!user.avatar) fail(400, 'Hãy tạo nhân vật trước.');
  const today = vnDay();
  if(user.allowance_day !== today){
    fields.allowance_day = today;
    if(user.allowance_day && user.balance < 10_000_000_000) fields.balance = Math.min(user.balance + 50000, 10_000_000_000); // tiền tiêu vặt mỗi ngày
  }
  const u = store.updateUser(user.id, fields);
  const p = joinPresence(u);
  return {...publicPlayer(p), wallet:wallet(u), livePositions:true};
});

api('GET', 'room', 'player', ({user, player}) => {
  const student = user.role === 'student';
  return {
    serverTime:Date.now(),
    players:[...presence.values()].map(publicPlayer),
    chat:chatFeed(),
    board:student ? boardFeed() : [],
    inbox:student ? store.all('SELECT id, body, created FROM letters WHERE recipient_id=? ORDER BY id DESC LIMIT 40', user.id).reverse() : [],
    notice:store.getSetting('notice'),
    hunt:games.huntView(player.id),
    drops:liveDrops(),
    livePositions:true
  };
});

api('GET', 'positions', 'player', ({url}) => {
  const since = Number(url.searchParams.get('since')) || 0;
  const positions = [];
  for(const p of presence.values()) if(p.positionTime > since) positions.push(sample(p));
  return {serverTime:Date.now(), positions};
});

const MAP_TAG = /^f[0-3]_[A-Za-z0-9_-]{1,40}$/;
api('POST', 'move', 'player', ({player:p, body}) => {
  const x = Number(body.x), y = Number(body.y ?? 0), z = Number(body.z), wheelie = Number(body.wheelie ?? 0);
  if(![x, y, z, wheelie].every(Number.isFinite) || Math.abs(x) > 250 || Math.abs(z) > 250 || y < -2 || y > 30)
    fail(400, 'Vị trí không hợp lệ.');
  const map = typeof body.map === 'string' && MAP_TAG.test(body.map) ? body.map : p.map;
  const vehicle = VEHICLES.has(body.vehicle) ? body.vehicle : (body.bike ? 'bike' : null);
  const held = HELD_ITEMS.has(body.held) ? body.held : null;
  const lamboColor = LAMBO_COLORS.has(body.lamboColor) ? body.lamboColor : (p.lamboColor || 'yellow');
  const rawTurret = Number(body.turretYaw ?? 0);
  const turretYaw = Number.isFinite(rawTurret)
    ? Math.round(Math.atan2(Math.sin(rawTurret), Math.cos(rawTurret)) * 1000) / 1000
    : 0;
  Object.assign(p, {
    x:Math.round(x * 100) / 100, y:Math.round(y * 100) / 100, z:Math.round(z * 100) / 100, map,
    seated:Boolean(body.seated), bike:vehicle === 'bike', vehicle, held, lamboColor, turretYaw,
    wheelie:Math.max(0, Math.min(1, Math.round(wheelie * 20) / 20)),
    positionTime:Date.now(), posDirty:true
  });
  pendingMoves.set(p.id, sample(p));
  return {ok:true};
});

const EMOTES = {wave:3200, dance:6000, meditate:30000};
api('POST', 'emote', 'player', ({player:p, body}) => {
  const name = body.name ?? null;
  if(name !== null && !Object.hasOwn(EMOTES, name)) fail(400, 'Emote không hợp lệ.');
  const now = Date.now(), duration = name ? EMOTES[name] : 0;
  p.emote = name; p.emoteUntil = now + duration;
  broadcast('emote', {id:p.id, name, duration, serverTime:now});
  return {ok:true};
});

const ACTION_FX_KINDS = new Set(['ak_shot', 'tank_fire', 'lighter_flick', 'lambo_horn', 'lambo_nitro']);
function cleanFxVec3(v, label){
  if(v === undefined || v === null) return null;
  let x, y, z;
  if(Array.isArray(v)){
    if(v.length !== 3) fail(400, `${label} không hợp lệ.`);
    [x, y, z] = v.map(Number);
  }else if(typeof v === 'object'){
    x = Number(v.x); y = Number(v.y); z = Number(v.z);
  }else{
    fail(400, `${label} không hợp lệ.`);
  }
  if(!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || Math.abs(x) > 500 || Math.abs(y) > 200 || Math.abs(z) > 500){
    fail(400, `${label} có tọa độ không hợp lệ.`);
  }
  return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000, Math.round(z * 1000) / 1000];
}
api('POST', 'action-fx', 'player', ({player:p, body}) => {
  const kind = String(body.kind ?? '');
  if(!ACTION_FX_KINDS.has(kind)) fail(400, 'Loại hiệu ứng không hợp lệ.');
  const origin = cleanFxVec3(body.origin, 'origin');
  const dir = cleanFxVec3(body.dir, 'dir');
  const pos = cleanFxVec3(body.pos, 'pos');
  throttle('fx:' + p.id, 70);
  broadcast('fx', {id:p.id, kind, origin, dir, pos, serverTime:Date.now()});
  return {ok:true};
});

api('POST', 'post', 'player', ({user, player:p, body}) => {
  if(user.muted_until > Date.now()){
    const minutes = Math.ceil((user.muted_until - Date.now()) / 60000);
    fail(403, `Bạn đang bị tạm khóa chat thêm ${minutes} phút.`);
  }
  const kind = body.kind;
  if(kind === 'chat'){
    const body_ = text(body.text, {min:1, max:250, label:'Tin nhắn'});
    throttle('chat:' + user.id, 900, 'Nhắn chậm lại chút nhé.');
    store.run('INSERT INTO chat(user_id,label,body,created) VALUES(?,?,?,?)', user.id, p.name, body_, Date.now());
    chatCache = null;
    return {ok:true};
  }
  if(kind !== 'letter' && kind !== 'board') fail(400, 'Loại tin không hợp lệ.');
  if(user.role !== 'student') fail(403, 'Hộp thư chỉ dành cho học sinh.');
  const content = text(body.text, {min:1, max:450, multiline:true, label:'Nội dung thư'});
  throttle('letter:' + user.id, 8000, 'Đợi vài giây rồi gửi thư tiếp nhé.');
  if(kind === 'letter'){
    const to = store.getUser(String(body.recipient ?? ''));
    if(!to || to.role !== 'student' || to.id === user.id) fail(400, 'Người nhận không hợp lệ.');
    store.run("INSERT INTO letters(sender_id,recipient_id,body,status,created) VALUES(?,?,?,'sent',?)", user.id, to.id, content, Date.now());
  }else{
    store.run("INSERT INTO letters(sender_id,recipient_id,body,status,created) VALUES(?,NULL,?,'pending',?)", user.id, content, Date.now());
  }
  return {ok:true};
});

function cleanHpAmount(v, label = 'Lượng máu'){
  const n = Number(v);
  if(!Number.isFinite(n) || n < 1 || n > 100) fail(400, `${label} không hợp lệ (1..100).`);
  return Math.round(n);
}
function cleanSource(v, fallback = 'unknown'){
  if(typeof v !== 'string') return fallback;
  const s = v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 32);
  return s || fallback;
}
function applyDamage(target, amount, source, attackerId = target.id){
  const prev = target.hp;
  target.hp = Math.max(0, prev - amount);
  const applied = prev - target.hp;
  const now = Date.now();
  target.lastDamageAt = now;
  broadcast('hp', {
    id:target.id, hp:target.hp, maxHp:target.maxHp, delta:-applied,
    source, attackerId, serverTime:now
  });
  return {id:target.id, hp:target.hp, maxHp:target.maxHp};
}
function applyHeal(target, amount, source){
  const prev = target.hp;
  target.hp = Math.min(target.maxHp, prev + amount);
  const gained = target.hp - prev;
  broadcast('hp', {
    id:target.id, hp:target.hp, maxHp:target.maxHp, delta:gained,
    source, serverTime:Date.now()
  });
  return {id:target.id, hp:target.hp, maxHp:target.maxHp};
}

api('POST', 'damage', 'player', ({player, body}) => {
  const amount = cleanHpAmount(body.amount, 'Sát thương');
  const targetId = body.targetId ? String(body.targetId) : player.id;
  const target = presence.get(targetId);
  if(!target) fail(404, 'Không tìm thấy người chơi.');
  throttle('dmg:' + player.id + ':' + target.id, 60);
  return applyDamage(target, amount, cleanSource(body.source, 'unknown'), player.id);
});

api('POST', 'heal', 'player', ({player, body}) => {
  const amount = cleanHpAmount(body.amount, 'Lượng hồi máu');
  return applyHeal(player, amount, cleanSource(body.source, 'heal'));
});

api('POST', 'respawn', 'player', ({player}) => {
  const prev = player.hp;
  player.hp = player.maxHp;
  player.lastDamageAt = 0;
  const restored = player.hp - prev;
  broadcast('hp', {
    id:player.id, hp:player.hp, maxHp:player.maxHp, delta:restored,
    source:'respawn', serverTime:Date.now()
  });
  return {id:player.id, hp:player.hp, maxHp:player.maxHp};
});

api('POST', 'shop', 'player', ({user, player, body}) => {
  const item = body.item;
  if(!Object.hasOwn(SHOP, item)) fail(400, 'Món này không có bán.');
  throttle('shop:' + user.id, 250);
  const w = store.tx(() => {
    const u = store.getUser(user.id);
    if(body.action === 'buy'){
      if(u.balance < SHOP[item]) fail(400, 'Ví không đủ tiền.');
      if(u[item] >= 20) fail(400, 'Khay đồ đã đầy món này.');
      return wallet(store.updateUser(u.id, {balance:u.balance - SHOP[item], [item]:u[item] + 1}));
    }
    if(body.action === 'eat'){
      if(u[item] < 1) fail(400, 'Bạn không còn món này.');
      return wallet(store.updateUser(u.id, {[item]:u[item] - 1}));
    }
    fail(400, 'Hành động không hợp lệ.');
  });
  if(body.action === 'eat'){
    const hpState = applyHeal(player, 25, 'eat:' + item);
    return {...w, hp:hpState.hp, maxHp:hpState.maxHp};
  }
  return w;
});

// ----- Ném vật phẩm: rời khỏi túi ngay, nằm lại cfg.dropMs từ lúc chạm đất rồi bị xóa hẳn; ai đến trước nhặt được -----
const drops = new Map();
let dropSerial = 0;
const dropView = (d, now = Date.now()) => ({
  id:d.id, key:d.key, by:d.by, item:d.item, color:d.color, legs:d.legs, age:now - d.at, left:Math.max(0, d.until - now), life:cfg.dropMs
});
function liveDrops(){
  const now = Date.now();
  for(const [id, d] of drops) if(now >= d.until) drops.delete(id);
  return [...drops.values()].map(d => dropView(d, now));
}
// Máy người ném tính đường bay theo khối thật của trường; ở đây chỉ chặn số vô lý
function cleanLegs(v, p){
  const bad = () => fail(400, 'Đường ném không hợp lệ.');
  if(!Array.isArray(v) || v.length < 2 || v.length > 12) bad();
  let before = -1e-9;
  const legs = v.map((leg, i) => {
    if(!Array.isArray(leg) || leg.length !== 8) bad();
    const n = leg.map(x => typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1000) / 1000 : bad());
    if(n[0] < before || n[0] > 8 || Math.abs(n[1]) > 300 || n[2] < -4 || n[2] > 60 || Math.abs(n[3]) > 300 || n.slice(4, 7).some(x => Math.abs(x) > 45)) bad();
    if(i === v.length - 1 ? n[7] !== -1 : n[7] < 0 || n[7] > 3) bad();
    before = n[0];
    return n;
  });
  const [, x, y, z] = legs[0], end = legs.at(-1);
  if(legs[0][0] !== 0 || Math.hypot(x - p.x, z - p.z) > 9 || Math.abs(y - p.y) > 6 || Math.hypot(end[1] - x, end[3] - z) > 60) bad();
  return legs;
}
api('POST', 'drop', 'player', ({user, player:p, body}) => {
  const item = String(body.item ?? ''), special = SPECIAL_ITEMS.includes(item);
  if(!special && !Object.hasOwn(SHOP, item)) fail(400, 'Món này không ném được.');
  const legs = cleanLegs(body.legs, p), color = LAMBO_COLORS.has(body.color) ? body.color : p.lamboColor || 'yellow';
  const key = typeof body.key === 'string' && /^[\w-]{1,24}$/.test(body.key) ? body.key : null;
  throttle('drop:' + user.id, 300);
  if(liveDrops().filter(d => d.by === p.id).length >= 14) fail(429, 'Đợi mấy món kia biến mất đã nhé.');
  const w = store.tx(() => {
    const u = store.getUser(user.id);
    if(!special){
      if(u[item] < 1) fail(400, 'Bạn không còn món này.');
      return wallet(store.updateUser(u.id, {[item]:u[item] - 1}));
    }
    const gear = parseGear(u.gear);
    if(!gear[item]) fail(400, 'Bạn không có món này.');
    delete gear[item];
    return wallet(store.updateUser(u.id, {gear:JSON.stringify(gear)}));
  });
  if(p.held === item || p.vehicle === item){
    if(p.held === item) p.held = null; else p.vehicle = null;
    p.positionTime = Date.now(); pendingMoves.set(p.id, sample(p));
  }
  const now = Date.now(), d = {id:'d' + (++dropSerial).toString(36), key, by:p.id, item, color:item === 'lambo' ? color : undefined, legs, at:now, until:now + 200 + legs.at(-1)[0] * 1000 + cfg.dropMs};
  drops.set(d.id, d);
  const view = dropView(d, now);
  broadcast('drop', view);
  return {wallet:w, drop:view};
});
api('POST', 'pickup', 'player', ({user, player:p, body}) => {
  const d = drops.get(String(body.id ?? ''));
  if(!d || Date.now() >= d.until) fail(404, 'Vật phẩm đã biến mất.');
  const [, x, y, z] = d.legs.at(-1);
  if(Math.hypot(p.x - x, p.z - z) > 3.4 || Math.abs(p.y - y) > 2.8) fail(400, 'Đến gần hơn để nhặt.');
  const w = store.tx(() => {
    const u = store.getUser(user.id);
    if(Object.hasOwn(SHOP, d.item)){
      if(u[d.item] >= 20) fail(400, 'Khay đồ đã đầy món này.');
      return wallet(store.updateUser(u.id, {[d.item]:u[d.item] + 1}));
    }
    const gear = parseGear(u.gear);
    if(gear[d.item]) fail(400, `Bạn đã có ${SPECIAL_LABELS[d.item]} rồi.`);
    gear[d.item] = 1;
    return wallet(store.updateUser(u.id, {gear:JSON.stringify(gear)}));
  });
  drops.delete(d.id);
  broadcast('drop-gone', {id:d.id, by:p.id});
  return {wallet:w, item:d.item};
});

// ----- Hồ sơ & bạn bè -----
api('GET', 'profile', 'session', ({user, url}) => {
  const id = url.searchParams.get('id');
  const target = !id ? user : /^\d{10}$/.test(id) ? store.getUserByCode(id) : store.getUser(id);
  if(!target) fail(404, 'Không tìm thấy người chơi với ID này.');
  return {profile:fullProfile(user.id, target)};
});

api('POST', 'profile-edit', 'session', ({user, body}) => {
  let u;
  if(body.action === 'decorate'){
    const name = text(body.name, {min:2, max:user.class_name ? 180 : 96, label:'Tên hiển thị'});
    const bio = text(body.bio, {max:180, multiline:true, label:'Giới thiệu'});
    if(!THEMES.includes(body.theme) || !BADGES.includes(body.badge)) fail(400, 'Lựa chọn trang trí không hợp lệ.');
    u = store.updateUser(user.id, {name, bio, theme:body.theme, badge:body.badge});
  }else if(body.action === 'photo'){
    throttle('photo:' + user.id, 1500);
    const photo = body.photo == null ? null : (cleanJpeg(body.photo, 70_000), body.photo);
    u = store.updateUser(user.id, {photo});
  }else fail(400, 'Hành động không hợp lệ.');
  const p = presence.get(u.id); if(p) syncPresence(p, u);
  return {profile:fullProfile(u.id, u)};
});

api('POST', 'profile-gallery', 'session', ({user, body}) => {
  if(body.action === 'cover'){
    throttle('photo:' + user.id, 1500);
    if(body.photo == null) store.updateUser(user.id, {cover:null});
    else store.updateUser(user.id, {cover:cleanJpeg(body.photo, 240_000), cover_v:user.cover_v + 1});
  }else if(body.action === 'post'){
    throttle('post-photo:' + user.id, 4000, 'Đợi vài giây rồi đăng ảnh tiếp nhé.');
    const photo = cleanJpeg(body.photo, 240_000);
    const caption = text(body.caption, {max:180, multiline:true, label:'Chú thích'});
    const count = store.one('SELECT COUNT(*) AS n FROM posts WHERE user_id=?', user.id).n;
    if(count >= 60) fail(400, 'Trang cá nhân đã đủ 60 ảnh, hãy xóa bớt.');
    store.run('INSERT INTO posts(user_id,photo,caption,created) VALUES(?,?,?,?)', user.id, photo, caption, Date.now());
  }else if(body.action === 'delete'){
    const r = store.run('DELETE FROM posts WHERE id=? AND user_id=?', Number(body.id), user.id);
    if(!r.changes) fail(404, 'Không tìm thấy ảnh.');
  }else fail(400, 'Hành động không hợp lệ.');
  const u = store.getUser(user.id);
  return {profile:fullProfile(u.id, u)};
});

api('GET', 'friends', 'session', ({user}) => {
  const rows = store.all(`
    SELECT u.id, u.name, u.role, u.class_name, u.entry_year, u.avatar, f.requester, f.accepted
    FROM friends f JOIN users u ON u.id = CASE WHEN f.requester=? THEN f.addressee ELSE f.requester END
    WHERE f.requester=? OR f.addressee=? ORDER BY f.created DESC LIMIT 300`, user.id, user.id, user.id);
  const people = new Map();
  for(const r of rows){
    const status = r.accepted ? 'friend' : r.requester === user.id ? 'outgoing' : 'incoming';
    if(people.get(r.id)?.status === 'friend') continue;
    people.set(r.id, {id:r.id, name:r.name || 'Người chơi', avatar:parseAvatar(r.avatar),
      className:r.role === 'student' ? r.class_name : null, entryYear:r.role === 'student' ? r.entry_year : null, status});
  }
  return {people:[...people.values()]};
});

api('POST', 'friend-action', 'session', ({user, body}) => {
  const target = store.getUser(String(body.id ?? ''));
  if(!target || target.id === user.id) fail(404, 'Không tìm thấy người chơi.');
  const now = Date.now();
  switch(body.action){
    case 'request': {
      throttle('friend:' + user.id, 800);
      const status = relationship(user.id, target.id);
      if(status === 'incoming') store.run('UPDATE friends SET accepted=1 WHERE requester=? AND addressee=?', target.id, user.id);
      else if(status === 'none'){
        const pending = store.one('SELECT COUNT(*) AS n FROM friends WHERE requester=? AND accepted=0', user.id).n;
        if(pending >= 100) fail(400, 'Bạn đã gửi quá nhiều lời mời đang chờ.');
        store.run('INSERT OR IGNORE INTO friends(requester,addressee,accepted,created) VALUES(?,?,0,?)', user.id, target.id, now);
      }
      break;
    }
    case 'accept': {
      const r = store.run('UPDATE friends SET accepted=1 WHERE requester=? AND addressee=?', target.id, user.id);
      if(!r.changes) fail(400, 'Lời mời không còn nữa.');
      break;
    }
    case 'remove':
      store.run('DELETE FROM friends WHERE (requester=? AND addressee=?) OR (requester=? AND addressee=?)', user.id, target.id, target.id, user.id);
      break;
    default: fail(400, 'Hành động không hợp lệ.');
  }
  return {status:relationship(user.id, target.id)};
});

// ----- Minigame -----
api('GET', 'game-state', 'player', ({player, url}) => games.state(player.id, url.searchParams.get('game')));
api('POST', 'game-action', 'player', ({player, body}) => games.action(player.id, String(body.game), String(body.action), body));

// ----- Lệnh đặc biệt (E+O+P Command Console) -----
api('POST', 'cmd', 'player', ({user, player, body}) => {
  if(!auth.isAdminUser(user) && !auth.devLogin) fail(403, 'Bạn không có quyền dùng khung lệnh đặc biệt.');
  const action = String(body.action ?? '');
  if(action === 'hp'){
    const amount = cleanHpAmount(body.amount ?? body.hp, 'Lượng máu');
    const prev = player.hp;
    player.hp = Math.min(player.maxHp, amount);
    const delta = player.hp - prev;
    const now = Date.now();
    if(delta < 0) player.lastDamageAt = now;
    broadcast('hp', {id:player.id, hp:player.hp, maxHp:player.maxHp, delta, source:'cmd', serverTime:now});
    return {ok:true, id:player.id, hp:player.hp, maxHp:player.maxHp, message:`Đã đặt máu: ${player.hp}/${player.maxHp} HP.`};
  }
  if(action === 'damage'){
    const amount = cleanHpAmount(body.amount, 'Sát thương');
    const targetId = body.targetId ? String(body.targetId) : player.id;
    const target = presence.get(targetId);
    if(!target) fail(404, 'Không tìm thấy người chơi.');
    const res = applyDamage(target, amount, 'cmd', player.id);
    return {ok:true, ...res, message:`Đã gây ${amount} sát thương (còn ${res.hp}/${res.maxHp} HP).`};
  }
  if(action === 'heal'){
    const amount = body.amount === undefined ? player.maxHp : cleanHpAmount(body.amount, 'Lượng hồi máu');
    const res = applyHeal(player, amount, 'cmd');
    return {ok:true, ...res, message:`Đã hồi máu (hiện tại ${res.hp}/${res.maxHp} HP).`};
  }
  if(action === 'money'){
    const amount = Number(body.amount);
    if(!Number.isInteger(amount) || amount < 0 || amount > 999_999_999_999)
      fail(400, 'Số tiền không hợp lệ (0..999.999.999.999).');
    const u = store.updateUser(user.id, {balance: amount});
    return {ok: true, wallet: wallet(u), message: `Đã đặt số dư ví: ${amount.toLocaleString('vi-VN')} đ.`};
  }
  if(action === 'give'){
    const item = String(body.item ?? '').toLowerCase();
    if(item === 'all' || SPECIAL_ITEMS.includes(item)){
      const granted = item === 'all' ? [...SPECIAL_ITEMS] : [item];
      const u = store.tx(() => {
        const cur = store.getUser(user.id);
        const gear = parseGear(cur.gear);
        for(const k of granted) gear[k] = 1;
        return store.updateUser(cur.id, {gear: JSON.stringify(gear)});
      });
      const gear = parseGear(u.gear);
      const message = item === 'all'
        ? 'Đã mở khóa toàn bộ trang bị 3D: AK-47, Bật lửa Zippo, Lamborghini, Xe tăng!'
        : `Đã nhận trang bị 3D: ${SPECIAL_LABELS[item] ?? item}.`;
      return {ok: true, wallet: wallet(u), gear, granted, message};
    }
    if(!Object.hasOwn(SHOP, item)) fail(400, 'Vật phẩm hợp lệ: bread, rice, tea, ak47, lighter, lambo, tank, all.');
    const qty = body.qty === undefined ? 1 : Number(body.qty);
    if(!Number.isInteger(qty) || qty < 1 || qty > 20) fail(400, 'Số lượng không hợp lệ (1..20).');
    const u = store.tx(() => {
      const cur = store.getUser(user.id);
      const next = Math.max(0, Math.min(20, (cur[item] ?? 0) + qty));
      return store.updateUser(cur.id, {[item]: next});
    });
    return {ok: true, wallet: wallet(u), message: `Đã thêm ${item} (hiện có ${u[item]}/20).`};
  }
  if(action === 'notice'){
    const notice = text(body.text, {max: 180, label: 'Thông báo'});
    store.setSetting('notice', notice);
    return {ok: true, notice, message: notice ? `Đã đặt thông báo trường: "${notice}".` : 'Đã xóa thông báo trường.'};
  }
  if(action === 'players'){
    return {
      ok: true,
      players: [...presence.values()].map(p => ({id: p.id, name: p.name, role: p.role, x: p.x, y: p.y, z: p.z, map: p.map}))
    };
  }
  fail(400, 'Lệnh máy chủ không hợp lệ.');
});

// ----- Quản trị -----
api('GET', 'admin', 'admin', ({user}) => ({
  adminId:user.id,
  notice:store.getSetting('notice'),
  online:[...presence.values()].map(p => {
    const u = store.getUser(p.id);
    return {id:p.id, name:p.name, role:p.role, className:p.className, mutedUntil:u?.muted_until ?? 0};
  }),
  queue:store.all("SELECT id, body, created FROM letters WHERE recipient_id IS NULL AND status='pending' ORDER BY id LIMIT 100")
}));

api('POST', 'admin/action', 'admin', ({user, body}) => {
  const now = Date.now();
  switch(body.action){
    case 'notice':
      store.setSetting('notice', text(body.text, {max:180, label:'Thông báo'}));
      return {ok:true};
    case 'approve': case 'reject': {
      const r = store.run("UPDATE letters SET status=? WHERE id=? AND recipient_id IS NULL AND status='pending'",
        body.action === 'approve' ? 'approved' : 'rejected', Number(body.id));
      if(!r.changes) fail(404, 'Confession không còn trong hàng chờ.');
      boardCache = null;
      return {ok:true};
    }
  }
  const target = store.getUser(String(body.id ?? ''));
  if(!target) fail(404, 'Không tìm thấy người chơi.');
  if(target.id === user.id) fail(400, 'Không thể tự áp dụng cho chính mình.');
  switch(body.action){
    case 'mute': store.updateUser(target.id, {muted_until:now + 10 * 60_000}); break;
    case 'unmute': store.updateUser(target.id, {muted_until:0}); break;
    case 'kick':
      store.updateUser(target.id, {kicked_until:now + 60_000});
      leavePresence(target.id); dropConnections(target.id);
      break;
    default: fail(400, 'Hành động không hợp lệ.');
  }
  return {ok:true};
});

// ----- Ảnh hồ sơ (nhị phân) -----
function serveProfileImage(ctx){
  const {url, res} = ctx;
  let row;
  if(url.searchParams.has('post')) row = store.one('SELECT photo AS data FROM posts WHERE id=?', Number(url.searchParams.get('post')));
  else if(url.searchParams.has('cover')) row = store.one('SELECT cover AS data FROM users WHERE id=?', url.searchParams.get('cover'));
  if(!row?.data){ res.writeHead(404, {'content-type':'text/plain'}); return res.end('not found'); }
  res.writeHead(200, {'content-type':'image/jpeg', 'cache-control':'private, max-age=86400', 'x-content-type-options':'nosniff'});
  res.end(Buffer.from(row.data));
}

// ----- SSE vị trí trực tiếp -----
function openLiveStream(ctx){
  const {req, res, user} = ctx;
  requirePlayer(ctx);
  res.writeHead(200, {
    'content-type':'text/event-stream; charset=utf-8', 'cache-control':'no-store, no-transform',
    connection:'keep-alive', 'x-accel-buffering':'no'
  });
  res.write('retry: 2000\n\nevent: ready\ndata: {}\n\n');
  const client = {res, userId:user.id};
  sseClients.add(client);
  req.on('close', () => sseClients.delete(client));
}

async function handleApi(req, res, url){
  const name = url.pathname.slice(5);
  const session = auth.getSession(req);
  const ctx = {req, res, url, session, user:session?.user ?? null, body:{}};
  try{
    if(name === 'live-positions' || name === 'profile-image'){
      if(!session) fail(401, 'Bạn chưa đăng nhập.');
      return name === 'live-positions' ? openLiveStream(ctx) : serveProfileImage(ctx);
    }
    const route = routes[req.method + ' ' + name];
    if(!route) fail(404, 'Không có API này.');
    if(req.method === 'POST'){
      if(!String(req.headers['content-type'] ?? '').startsWith('application/json')) fail(415, 'Cần gửi JSON.');
      ctx.body = await readBody(req);
    }
    if(route.need !== 'none' && !session) fail(401, 'Phiên đăng nhập đã hết. Đăng nhập lại nhé.');
    if(route.need === 'admin' && !(session.kind === 'admin' || auth.isAdminUser(session.user))) fail(403, 'Bạn không có quyền quản trị.');
    if(route.need === 'player') ctx.player = requirePlayer(ctx);
    const result = await route.fn(ctx);
    if(!res.headersSent) sendJson(res, 200, result ?? {ok:true});
  }catch(error){
    if(error instanceof HttpError || error instanceof GameError){
      if(!res.headersSent) sendJson(res, error.status, {error:error.message, ...(error.code ? {code:error.code} : {})});
    }else{
      console.error('[api]', name, error);
      if(!res.headersSent) sendJson(res, 500, {error:'Máy chủ gặp lỗi. Thử lại sau nhé.'});
    }
  }
}

// ============================ SERVER ============================
const site = createStatic({dir:cfg.siteDir});
const server = http.createServer((req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  let url;
  try{ url = new URL(req.url, 'http://localhost'); }catch{ res.writeHead(400); return res.end(); }
  const p = url.pathname;
  if(p.startsWith('/api/')) return void handleApi(req, res, url);
  if(p === '/auth/google/callback') return void auth.loginCallback(req, res, url).catch(err => {
    console.error('[oauth]', err); if(!res.headersSent){ res.writeHead(302, {location:'/?login=failed'}); res.end(); }
  });
  if(p.startsWith('/auth/google/')) return auth.loginStart(req, res, p.slice('/auth/google/'.length));
  if(p === '/healthz') return sendJson(res, 200, {ok:true, online:presence.size});
  site.serve(req, res, url).catch(error => { console.error('[static]', url.pathname, error); if(!res.headersSent) res.writeHead(500); res.end(); });
});
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;

// Phát vị trí gom lô mỗi 50ms qua SSE.
setInterval(() => {
  if(!pendingMoves.size) return;
  const batch = [...pendingMoves.values()];
  pendingMoves.clear();
  broadcast('positions', batch);
}, 50).unref();

// Món ném ra hết giờ thì xóa.
setInterval(() => { if(drops.size) liveDrops(); }, 1000).unref();

// Minigame tick.
setInterval(() => games.tick(), 100).unref();

// Dọn người không còn hoạt động + lưu vị trí xuống SQLite + hồi máu Roblox mỗi 2 giây.
setInterval(() => {
  const now = Date.now();
  for(const p of presence.values()){
    if(now - p.lastActive > ACTIVE_TIMEOUT){ leavePresence(p.id); continue; }
    savePosition(p);
    if(p.hp > 0 && p.hp < p.maxHp && now - p.lastDamageAt >= 5000){
      const prev = p.hp;
      p.hp = Math.min(p.maxHp, prev + 8);
      const gained = p.hp - prev;
      if(gained > 0){
        broadcast('hp', {id:p.id, hp:p.hp, maxHp:p.maxHp, delta:gained, source:'regen', serverTime:now});
      }
    }
  }
  for(const [k, t] of lastHit) if(now - t > 60_000) lastHit.delete(k);
}, 2000).unref();

// Giữ kết nối SSE sống qua proxy.
setInterval(() => { for(const c of sseClients) c.res.write(': ping\n\n'); }, 15_000).unref();
setInterval(() => store.cleanup(), 3600_000).unref();
store.cleanup();

function shutdown(){
  for(const p of presence.values()) savePosition(p);
  for(const c of sseClients) c.res.end();
  server.close();
  try{ store.db.close(); }catch{}
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

site.warm();
server.listen(cfg.port, cfg.host, () => {
  const mode = auth.googleReady ? 'Google OAuth' : auth.devLogin ? 'đăng nhập thử (DEV_LOGIN, chưa có Google)' : 'CHƯA cấu hình đăng nhập';
  console.log(`THPT Nguyễn Trãi Online chạy tại http://127.0.0.1:${cfg.port}  ·  DB: ${cfg.dbFile}  ·  ${mode}`);
});
