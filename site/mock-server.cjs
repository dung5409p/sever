// Mock server cho ban clone front-end THPT Nguyen Trai Online.
// Chay: node server.js  ->  http://127.0.0.1:8080
// Muc dich: dung site o local de doc/hoc code, khong can backend that.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 8080;

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp',
  '.jpg':'image/jpeg', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8'
};

const avatar = {gender:'male', uniform:'shirt', hair:'short', skin:'light', hairColor:'dark'};
const me = {id:'local-1', name:'Khách', role:'guest', admin:false, wallet:0, seated:false};

function json(res, code, data){
  const body = JSON.stringify(data);
  res.writeHead(code, {'content-type':'application/json; charset=utf-8', 'cache-control':'no-store'});
  res.end(body);
}

function readBody(req){
  return new Promise(resolve => {
    let raw = '';
    req.on('data', c => { raw += c; if(raw.length > 5e6) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const sseClients = new Set();
setInterval(() => {
  const payload = {serverTime: Date.now(), positions: []};
  for(const res of sseClients) res.write('data: ' + JSON.stringify(payload) + '\n\n');
}, 5000).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  // ---- API gia lap ----
  if(p === '/api/live-positions'){
    res.writeHead(200, {
      'content-type':'text/event-stream', 'cache-control':'no-store', connection:'keep-alive'
    });
    res.write('data: ' + JSON.stringify({serverTime: Date.now(), positions: []}) + '\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if(p.startsWith('/api/')){
    const body = await readBody(req);
    const route = p.slice(5);

    if(route === 'session')       return json(res, 200, {signedIn:true, role:'guest', google:false, profile:{name:'Khách', avatar}});
    if(route === 'avatar')        return json(res, 200, {profile:{name:'Khách', avatar:{...avatar, ...body}}});
    if(route === 'enter')         return json(res, 200, {...me, name: body.name || 'Khách', avatar});
    if(route === 'room')          return json(res, 200, {serverTime: Date.now(), players:[], chat:[], board:[], inbox:[], hunt:null});
    if(route.startsWith('positions')) return json(res, 200, {serverTime: Date.now(), positions: []});
    if(route === 'move' || route === 'emote' || route === 'post' || route === 'shop') return json(res, 200, {wallet:0});
    if(route === 'logout')        return json(res, 200, {ok:true});
    return json(res, 200, {ok:true});
  }

  // ---- file tinh ----
  let file = decodeURIComponent(p);
  if(file === '/' || file === '') file = '/index.html';
  if(file === '/admin') file = '/admin.html';
  if(file === '/privacy') file = '/privacy';
  const full = path.join(ROOT, path.normalize(file).replace(/^([/\\])+/, ''));
  if(!full.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(full, (err, data) => {
    if(err){ res.writeHead(404, {'content-type':'text/plain; charset=utf-8'}); return res.end('404'); }
    res.writeHead(200, {'content-type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream'});
    res.end(data);
  });
});

server.listen(PORT, () => console.log('Clone dang chay: http://127.0.0.1:' + PORT));
