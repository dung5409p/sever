const CACHE='nt-campus-v16-classic-mixamo-motion';
const FILES=["/privacy","/offline.html","/manifest.json","/style.css","/onboarding.css","/campus-ui.css","/profiles.css","/command-console.css","/three-r170.js","/app.js","/school.js","/student.js","/campus.js","/character.js","/mixamo-character.js","/mixamo-retarget.js","/special-items.js","/fpv-viewmodel.js","/item-combat.js","/hp-system.js","/command-console.js","/vendor/FBXLoader.js","/vendor/GLTFLoader.js","/vendor/SkeletonUtils.js","/vendor/NURBSCurve.js","/vendor/NURBSUtils.js","/vendor/fflate.module.js","/sports.js","/atmosphere.js","/scene.js","/memorial.js","/physics.js","/campus-shader.js","/gi-volume.js","/foliage-aaa.js","/real-sky.js","/real-water.js","/postfx.js","/audio3d.js","/splat-layer.js","/social-tools.js","/campus-games.js","/profiles.js","/pwa.js","/hunt-book.svg","/hunt-lighter.svg","/hunt-paper.svg","/wordmark.svg","/school-logo.svg","/school-card.webp","/icon-192.png","/icon-512.png","/icon-maskable.png"];
const resources=new Set(FILES);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const cacheNames=await caches.keys();
    await Promise.all(cacheNames.filter(name=>name.startsWith('nt-campus-')&&name!==CACHE).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const {request}=event;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin || request.method!=='GET')return;
  if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/'))return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(async()=>(await caches.open(CACHE)).match('/offline.html')));
  }else if(resources.has(url.pathname)&&!url.search){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      try{return await fetch(request);}catch{return (await cache.match(request))??Response.error();}
    })());
  }
});
