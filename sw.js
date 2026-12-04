const CACHE="vicious-v7-0";
const CORE=["./","./index.html","./styles.css?v=0.7.0","./app.js?v=0.7.0","./coach.js?v=0.7.0","./vicious_bookmarklet.txt?v=0.7.0","./manifest.webmanifest?v=0.7.0","./icon-180.png","./icon-512.png"];
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).catch(()=>{}))});
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith("vicious-")&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET")return;const u=new URL(e.request.url);if(u.origin!==location.origin)return;e.respondWith((async()=>{try{const r=await fetch(e.request,{cache:"no-store"});if(r&&r.ok){const c=await caches.open(CACHE);c.put(e.request,r.clone())}return r}catch{return(await caches.match(e.request))||Response.error()}})())});
