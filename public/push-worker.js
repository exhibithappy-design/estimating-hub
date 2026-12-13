// Dedicated messaging scope: no fetch interception, app-shell cache or sign-in tokens.
self.addEventListener('push', event => {
  let data={}; try { data=event.data ? event.data.json() : {}; } catch {}
  const title=typeof data.title==='string' ? data.title.slice(0,80) : 'Estimating Hub';
  const target=typeof data.url==='string' && /^\/#(?:project-p\d+|wb-w\d+-[a-z-]+|settings-notifications)$/.test(data.url) ? data.url : '/#settings-notifications';
  event.waitUntil(self.registration.showNotification(title, {
    body:typeof data.body==='string' ? data.body.slice(0,160) : 'Open Estimating Hub for the update.',
    icon:'/icons/chip-192.png?v=sized-chip-1', tag:typeof data.tag==='string' ? data.tag.slice(0,160) : 'estimating-hub', data:{url:target}
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const raw=event.notification.data?.url;
  const path=typeof raw==='string' && /^\/#(?:project-p\d+|wb-w\d+-[a-z-]+|settings-notifications)$/.test(raw) ? raw : '/#settings-notifications';
  const target=new URL(path,self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const app=windows.find(c=>new URL(c.url).origin===self.location.origin && new URL(c.url).pathname==='/');
    if(app) {await app.navigate(target); await app.focus();} else await self.clients.openWindow(target);
  })());
});
