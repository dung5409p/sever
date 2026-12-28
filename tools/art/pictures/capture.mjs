// Mở Chrome ẩn, nạp mô-đun của game rồi chụp. node capture.mjs items|emotes|badges|picks|trees <thư mục ảnh thô>
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),site=path.resolve(here,'../../../site'),[what,out='.']=process.argv.slice(2);
const TYPE={'.js':'text/javascript','.json':'application/json','.webp':'image/webp','.glb':'model/gltf-binary','.wasm':'application/wasm','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const web=createServer((q,a)=>{
  const u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')return a.writeHead(200,{'content-type':'text/html'}).end('<!doctype html><body style="margin:0;background:#444"><div id="root"></div></body>');
  const f=u==='/__studio.js'?path.join(here,'studio.js'):path.join(site,u);if(!f.startsWith(site+path.sep)&&!f.startsWith(here+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return a.writeHead(404).end();
  a.writeHead(200,{'content-type':TYPE[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(a);
});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const wait=ms=>new Promise(r=>setTimeout(r,ms)),base=`http://127.0.0.1:${web.address().port}/`;
const exe=[process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(f=>f&&fs.existsSync(f));
if(!exe)throw new Error('Không thấy Chrome, đặt CHROME=<đường dẫn>');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'art-'));
const chrome=spawn(exe,['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','about:blank'],{stdio:'ignore'});
let code=0;
try{
  let ws;for(let i=0;i<80&&!ws;i++){await wait(250);try{const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0],t=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x=>x.type==='page');if(t)ws=new WebSocket(t.webSocketDebuggerUrl);}catch{}}
  if(!ws)throw new Error('Chrome không mở được cổng điều khiển');
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  let id=0;const pend=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);
    if(m.id){const p=pend.get(m.id);pend.delete(m.id);m.error?p[1](new Error(m.error.message)):p[0](m.result);}
    else if(m.method==='Runtime.exceptionThrown')console.log('LỖI TRANG',(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text).slice(0,600));};
  const send=(method,params={})=>new Promise((r,j)=>{const i=++id;pend.set(i,[r,j]);ws.send(JSON.stringify({id:i,method,params}));});
  await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  const page={
    open:async()=>{await send('Page.navigate',{url:base});await wait(800);await page.eval(async()=>{window.STUDIO=await import('/__studio.js');});},
    eval:async(f,...a)=>{const r=await send('Runtime.evaluate',{expression:`(${f})(...${JSON.stringify(a)})`,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;},
    save:(name,url)=>{fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(url.split(',')[1],'base64'));console.log('chụp',name);}
  };
  await(await import(`./${what}.mjs`)).default(page);await Promise.race([send('Browser.close').catch(()=>{}),wait(1500)]);
}catch(e){console.error(e.stack);code=1;}
chrome.kill();web.close();await wait(600);try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:4});}catch{}
process.exit(code);
