const CACHE='tripledger-shell-v2';
const SHELL=['/','/manifest.webmanifest','/icon.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('tripledger-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/')||['/pay.html','/about.html','/privacy.html','/terms.html','/site-info.css'].includes(u.pathname))return;
 if(e.request.mode==='navigate'){
  e.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   try{
    const response=await fetch(e.request);
    // A cached shell must match the cached hashed assets. The installed
    // release already owns its shell; do not overwrite it with a newer one.
    return response;
   }catch{
    return (await cache.match('/'))||Response.error();
   }
  })());
 }else if(u.pathname.startsWith('/assets/')||u.pathname==='/icon.svg'){
  e.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   const cached=await cache.match(e.request);
   if(cached)return cached;
   const response=await fetch(e.request);
   if(response.ok)try{await cache.put(e.request,response.clone())}catch{/* Storage quota must not prevent online use. */}
   return response;
  })());
 }
});
