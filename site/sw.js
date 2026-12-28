// Chỉ lo trang báo mất mạng khi mở trò chơi lúc không có Internet.
// Mọi file khác đã mang mã phiên bản nên bộ nhớ đệm của trình duyệt tự giữ và tự đổi, không cần chép lại ở đây.
const CACHE='nt-offline-1';
const FILES=['/offline.html','/icon-192.png','/school-logo.svg','/assets/fonts/be-vietnam-600.woff2','/assets/fonts/be-vietnam-800.woff2','/assets/textures/loading_night.webp'];
self.addEventListener('install',event=>{
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    // Kho của các bản trước ('nt-campus-…') chép cả trò chơi, giờ thừa
    for(const name of await caches.keys())if(name.startsWith('nt-')&&name!==CACHE)await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const {request}=event,url=new URL(request.url);
  if(url.origin!==self.location.origin||request.method!=='GET'||url.pathname.startsWith('/auth/'))return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(async()=>await caches.match('/offline.html')??Response.error()));
  }else if(!url.search&&FILES.includes(url.pathname)){
    event.respondWith(fetch(request).catch(async()=>await caches.match(request)??Response.error()));
  }
});
