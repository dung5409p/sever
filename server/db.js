// Lớp lưu trữ SQLite (dùng node:sqlite có sẵn trong Node >= 22.13, không cần build native).
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 4000;

CREATE TABLE IF NOT EXISTS users(
  id            TEXT PRIMARY KEY,
  google_sub    TEXT UNIQUE,
  email         TEXT,
  role          TEXT NOT NULL DEFAULT 'guest',
  name          TEXT,
  class_name    TEXT,
  entry_year    INTEGER,
  avatar        TEXT,
  friend_code   TEXT NOT NULL UNIQUE,
  bio           TEXT NOT NULL DEFAULT '',
  theme         TEXT NOT NULL DEFAULT 'courtyard',
  badge         TEXT NOT NULL DEFAULT 'none',
  photo         TEXT,
  cover         BLOB,
  cover_v       INTEGER NOT NULL DEFAULT 0,
  balance       INTEGER NOT NULL DEFAULT 10000000000,
  bread         INTEGER NOT NULL DEFAULT 0,
  rice          INTEGER NOT NULL DEFAULT 0,
  tea           INTEGER NOT NULL DEFAULT 0,
  gear          TEXT NOT NULL DEFAULT '{}',
  allowance_day TEXT,
  x REAL, y REAL, z REAL, map TEXT,
  is_admin      INTEGER NOT NULL DEFAULT 0,
  muted_until   INTEGER NOT NULL DEFAULT 0,
  kicked_until  INTEGER NOT NULL DEFAULT 0,
  created       INTEGER NOT NULL,
  last_seen     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions(
  token    TEXT PRIMARY KEY,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind     TEXT NOT NULL,
  created  INTEGER NOT NULL,
  expires  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS chat(
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT NOT NULL,
  label    TEXT NOT NULL,
  body     TEXT NOT NULL,
  created  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS letters(
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id    TEXT NOT NULL,
  recipient_id TEXT,
  body         TEXT NOT NULL,
  status       TEXT NOT NULL,
  created      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS letters_recipient ON letters(recipient_id, created);
CREATE INDEX IF NOT EXISTS letters_status ON letters(status, created);

CREATE TABLE IF NOT EXISTS friends(
  requester TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted  INTEGER NOT NULL DEFAULT 0,
  created   INTEGER NOT NULL,
  PRIMARY KEY(requester, addressee)
);
CREATE INDEX IF NOT EXISTS friends_addressee ON friends(addressee);

CREATE TABLE IF NOT EXISTS posts(
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo    BLOB NOT NULL,
  caption  TEXT NOT NULL DEFAULT '',
  created  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_user ON posts(user_id, created);

CREATE TABLE IF NOT EXISTS settings(
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export function openDb(file){
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const userCols = db.prepare('PRAGMA table_info(users)').all();
  if(!userCols.some(c => c.name === 'gear')){
    db.exec("ALTER TABLE users ADD COLUMN gear TEXT NOT NULL DEFAULT '{}'");
  }
  const cache = new Map();
  // Cache prepared statements theo câu SQL.
  const st = sql => {
    let s = cache.get(sql);
    if(!s){ s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  const one = (sql, ...a) => st(sql).get(...a);
  const all = (sql, ...a) => st(sql).all(...a);
  const run = (sql, ...a) => st(sql).run(...a);
  const tx = fn => {
    db.exec('BEGIN IMMEDIATE');
    try{ const r = fn(); db.exec('COMMIT'); return r; }
    catch(e){ db.exec('ROLLBACK'); throw e; }
  };

  function newFriendCode(){
    for(;;){
      const code = String(crypto.randomInt(1e9, 1e10));
      if(!one('SELECT 1 FROM users WHERE friend_code=?', code)) return code;
    }
  }
  function createUser({googleSub=null, email=null, role='guest', name=null, isAdmin=false}){
    const id = crypto.randomBytes(9).toString('base64url');
    run(`INSERT INTO users(id, google_sub, email, role, name, friend_code, balance, is_admin, created)
         VALUES(?,?,?,?,?,?,?,?,?)`, id, googleSub, email, role, name, newFriendCode(), 10_000_000_000, isAdmin ? 1 : 0, Date.now());
    return getUser(id);
  }
  const getUser = id => one('SELECT * FROM users WHERE id=?', id);
  const getUserBySub = sub => one('SELECT * FROM users WHERE google_sub=?', sub);
  const getUserByCode = code => one('SELECT * FROM users WHERE friend_code=?', code);
  function updateUser(id, fields){
    const keys = Object.keys(fields);
    if(!keys.length) return getUser(id);
    // Tên cột chỉ đến từ code server (không từ input), vẫn kiểm tra cho chắc.
    for(const k of keys) if(!/^[a-z_]+$/.test(k)) throw new Error('bad column');
    run(`UPDATE users SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, ...keys.map(k => fields[k]), id);
    return getUser(id);
  }

  const getSetting = (key, fallback='') => one('SELECT value FROM settings WHERE key=?', key)?.value ?? fallback;
  const setSetting = (key, value) => run(
    'INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, value);

  // Dọn dữ liệu cũ định kỳ.
  function cleanup(){
    const now = Date.now();
    run('DELETE FROM sessions WHERE expires<?', now);
    run('DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 2000)');
  }

  return {db, one, all, run, tx, createUser, getUser, getUserBySub, getUserByCode, updateUser, getSetting, setSetting, cleanup};
}
