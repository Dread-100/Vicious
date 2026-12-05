const CACHE="vicious-v8-0";
const CORE=["./","./index.html","./styles.css?v=0.8.0","./app.js?v=0.8.0","./coach.js?v=0.8.0","./vicious_bookmarklet.txt?v=0.8.0","./manifest.webmanifest?v=0.8.0","./icon-180.png","./icon-512.png"];
const root=new URL("./",self.location.href);
const assets=new Set(CORE.map(path=>new URL(path,root).href));
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith("vicious-")&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return;
  // Version checks should always reflect the network. Only cache the offline app shell.
  const appPage=request.mode==="navigate" && [root.pathname,root.pathname+"index.html"].includes(url.pathname);
  if(!assets.has(url.href)&&!appPage)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const key=appPage?new URL("index.html",root).href:request;
    try{
      const response=await fetch(request,{cache:"no-store"});
      if(response.ok)try{await cache.put(key,response.clone())}catch{}
      return response;
    }catch{return (await cache.match(key))||Response.error()}
  })());
});
