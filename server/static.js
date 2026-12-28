// File tĩnh cho cả trò chơi:
//   - mỗi file mang mã phiên bản tính từ nội dung (?v=…) nên trình duyệt giữ lại cả năm, cập nhật là đổi mã ngay,
//     không bao giờ lẫn module cũ với module mới
//   - trang chủ kể sẵn mọi module cần dùng để trình duyệt tải song song thay vì dò từng tầng import
//   - chữ và mô hình 3D được nén brotli ở luồng nền; chưa nén xong thì gửi gzip hoặc bản gốc
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {promisify} from 'node:util';

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp',
  '.jpg':'image/jpeg', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8', '.webmanifest':'application/manifest+json',
  '.splat':'application/octet-stream', '.ksplat':'application/octet-stream', '.spz':'application/octet-stream',
  '.glb':'model/gltf-binary', '.gltf':'model/gltf+json', '.bin':'application/octet-stream', '.fbx':'application/octet-stream', '.wasm':'application/wasm', '.woff2':'font/woff2', '.hdr':'image/vnd.radiance'
};
const HIDDEN = new Set(['mock-server.cjs', 'server.js', 'package.json', 'README.md']);
const ALIAS = {'/':'index.html', '/admin':'admin.html', '/privacy':'privacy'};
const PACKED = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.webmanifest', '.glb', '.gltf', '.bin', '.splat', '']);
const VERSIONED = new Set(['.js', '.css', '.svg', '.png', '.webp', '.jpg', '.glb', '.gltf', '.bin', '.fbx', '.woff2', '.splat', '.ksplat', '.json', '.wasm', '.hdr']);
const PLAIN = new Set(['sw.js', 'manifest.json', 'offline.html', 'robots.txt']);      // phải giữ nguyên địa chỉ
const IN_MEMORY = 6 * 1024 * 1024;      // lớn hơn thì đọc thẳng từ đĩa ra mạng
const YEAR = 'public, max-age=31536000, immutable';
const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip);
const {BROTLI_PARAM_QUALITY:QUALITY, BROTLI_PARAM_SIZE_HINT:SIZE, BROTLI_PARAM_LGWIN:WINDOW, BROTLI_PARAM_MODE:MODE, BROTLI_MODE_TEXT:TEXT, BROTLI_MODE_GENERIC:GENERIC} = zlib.constants;
// Import tĩnh, cộng thêm import động có ghi chú /* preload */
const IMPORTS = /(?:\bfrom\s*|\bimport\s*(?:\(\s*\/\*\s*preload\s*\*\/\s*)?)(['"])((?:\/|\.{1,2}\/)[^'"\n]+\.js)\1/g;

export function createStatic({dir, rescanMs = 2000}){
  const files = new Map();        // đường dẫn trong site -> bản ghi
  let shelf = null, scannedAt = 0;

  function record(rel){
    const full = path.resolve(dir, rel);
    if(!full.startsWith(dir + path.sep) || HIDDEN.has(path.basename(full))) return null;
    let stat;
    try{ stat = fs.statSync(full); }catch{ files.delete(rel); return null; }
    if(!stat.isFile()) return null;
    const old = files.get(rel);
    if(old && old.mtime === stat.mtimeMs && old.size === stat.size) return old;
    const ext = path.extname(full).toLowerCase();
    const f = {
      rel, full, ext, size:stat.size, mtime:stat.mtimeMs, big:stat.size > IN_MEMORY,
      type:rel === 'privacy' ? MIME['.html'] : MIME[ext] ?? 'application/octet-stream',
      hash:'', data:null, views:new Map()
    };
    files.set(rel, f);
    return f;
  }
  const source = f => f.data ??= fs.readFileSync(f.full);
  const digest = (data, length = 9) => crypto.createHash('sha1').update(data).digest('base64url').slice(0, length);
  // Mã phiên bản: file thường băm nội dung (đọc xong bỏ, ai xin mới giữ trong bộ nhớ), file rất lớn chỉ xét kích thước và giờ sửa
  const hashOf = f => f.hash ||= digest(f.big ? `${f.size}-${f.mtime}` : f.data ?? fs.readFileSync(f.full));

  // ----- Kệ: mã phiên bản của mọi file + bản đồ module, dựng lại khi có file đổi -----
  function shelve(){
    const now = Date.now();
    if(shelf && now - scannedAt < rescanMs) return shelf;
    scannedAt = now;
    const names = fs.readdirSync(dir, {recursive:true, withFileTypes:true}).filter(e => e.isFile())
      .map(e => path.relative(dir, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join('/')).filter(n => !n.split('/').some(s => s.startsWith('.')));
    const found = names.map(record).filter(Boolean), stamp = found.map(f => `${f.rel}:${f.size}:${f.mtime}`).join('|');
    if(shelf?.stamp === stamp) return shelf;
    const version = new Map(), imports = new Map();
    for(const f of found) if(VERSIONED.has(f.ext) && !PLAIN.has(f.rel)) version.set('/' + f.rel, hashOf(f));
    // Tờ kiểu dáng trỏ tới ảnh và phông có phiên bản, nên mã của nó phải tính cả các mã ấy
    for(const f of found) if(f.ext === '.css') version.set('/' + f.rel, digest(stamped(source(f).toString('utf8'), version)));
    for(const f of found) if(f.ext === '.js' && !f.big && f.rel !== 'three-r170.js'){
      const list = [];
      for(const [, , to] of source(f).toString('utf8').matchAll(IMPORTS)) list.push(path.posix.resolve('/' + path.posix.dirname(f.rel), to));
      imports.set('/' + f.rel, list);
    }
    for(const f of found) f.views.clear();
    shelf = {stamp, version, imports};
    void pack(found);
    return shelf;
  }
  const tagged = (url, version) => version.has(url) ? `${url}?v=${version.get(url)}` : url;
  const stamped = (css, version) => css.replace(/url\((['"]?)(\/[^)'"?#]+)\1\)/g, (all, q, url) => `url(${q}${tagged(url, version)}${q})`);

  function reach(entry, {imports}){
    const seen = new Set(), todo = [entry];
    while(todo.length){ const m = todo.shift(); if(seen.has(m)) continue; seen.add(m); todo.push(...imports.get(m) ?? []); }
    return [...seen];
  }

  // Trang HTML: bản đồ import, danh sách tải trước, mã phiên bản cho từng địa chỉ
  function dress(html, kit){
    const {version} = kit, entry = html.match(/<script type="module" src="(\/[^"?]+)"/)?.[1];
    html = html.replace(/\b(src|href)="(\/[^"?#]+)"/g, (all, name, url) => `${name}="${tagged(url, version)}"`);
    if(!entry) return html;
    const modules = Object.fromEntries([...version.keys()].filter(url => url.endsWith('.js')).map(url => [url, tagged(url, version)]));
    const assets = Object.fromEntries([...version].filter(([url]) => url.startsWith('/assets/')).map(([url, v]) => [url.slice(8), v]));
    const head = [
      `<script type="importmap">${JSON.stringify({imports:modules})}</script>`,
      `<script type="application/json" id="asset-versions">${JSON.stringify(assets)}</script>`,
      ...reach(entry, kit).filter(url => version.has(url)).map(url => `<link rel="modulepreload" href="${tagged(url, version)}">`)
    ].join('\n');
    return html.replace(/<title>/, () => head + '\n<title>');
  }

  // Bản sẽ gửi đi của một file: { data, etag } và các bản nén đã có
  function view(f, kit){
    let v = f.views.get('main');
    if(v) return v;
    let data = source(f);
    if(f.ext === '.css') data = Buffer.from(stamped(data.toString('utf8'), kit.version));
    else if(f.ext === '.html' && !PLAIN.has(f.rel)) data = Buffer.from(dress(data.toString('utf8'), kit));
    v = {data, etag:`"${digest(data, 16)}"`, br:null, gz:null, busy:null, small:data.length < 1024 || !PACKED.has(f.ext)};
    f.views.set('main', v);
    return v;
  }
  const squeeze = (f, v) => v.br || v.small ? null : v.busy ??= brotli(v.data, {params:{
    [QUALITY]:f.ext === '.glb' || f.ext === '.splat' ? 9 : 11, [WINDOW]:22, [SIZE]:v.data.length, [MODE]:f.ext === '.glb' || f.ext === '.splat' ? GENERIC : TEXT
  }}).then(out => { if(out.length < v.data.length * .97) v.br = out; else v.small = true; }).catch(() => { v.small = true; });
  // Nén lần lượt từng file một để máy chủ vẫn rảnh tay cho người đang chơi
  let round = 0;
  async function pack(found){
    const turn = ++round, first = f => f.ext === '.js' || f.ext === '.css' || f.ext === '.html' ? 0 : 1;
    for(const f of found.filter(f => !f.big && PACKED.has(f.ext)).sort((a, b) => first(a) - first(b) || a.size - b.size)){
      await new Promise(next => setTimeout(next, 4));
      if(turn !== round) return;
      if(shelf) await squeeze(f, view(f, shelf));
    }
  }

  const known = (req, etag) => (req.headers['if-none-match'] ?? '').split(',').some(tag => tag.trim().replace(/^W\//, '') === etag);

  async function serve(req, res, url){
    if(req.method !== 'GET' && req.method !== 'HEAD'){ res.writeHead(405); return res.end(); }
    let rel;
    try{ rel = ALIAS[url.pathname] ?? decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
    catch{ res.writeHead(400); return res.end(); }
    if(rel.split('/').some(seg => seg.startsWith('.'))) rel = '';
    const kit = shelve(), f = rel && record(rel);
    if(!f){ res.writeHead(404, {'content-type':'text/plain; charset=utf-8'}); return res.end('404 · Không tìm thấy'); }
    const asked = url.searchParams.get('v'), page = f.type.startsWith('text/html');
    const headers = {
      'content-type':f.type, vary:'Accept-Encoding',
      'cache-control':asked && asked === kit.version.get('/' + rel) ? YEAR
        : asked || page || f.ext === '.js' || f.ext === '.css' || PLAIN.has(rel) ? 'no-cache' : 'public, max-age=3600'
    };
    if(f.big){
      headers.etag = `"${hashOf(f)}"`;
      if(known(req, headers.etag)){ res.writeHead(304, headers); return res.end(); }
      headers['content-length'] = f.size;
      res.writeHead(200, headers);
      if(req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(f.full);
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      return void stream.pipe(res);
    }
    const v = view(f, kit), takes = req.headers['accept-encoding'] ?? '';
    headers.etag = v.etag;
    if(known(req, v.etag)){ res.writeHead(304, headers); return res.end(); }
    let body = v.data;
    if(!v.small){
      if(v.br && /\bbr\b/.test(takes)){ body = v.br; headers['content-encoding'] = 'br'; }
      else if(/\bgzip\b/.test(takes)){
        body = v.gz ??= await gzip(v.data, {level:6});
        headers['content-encoding'] = 'gzip';
      }
    }
    headers['content-length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }
  return {serve, warm:() => { shelve(); }};
}
