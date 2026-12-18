// Service worker: recibe los avisos del teléfono (Web Push) y los muestra aunque la página esté cerrada.
// No guarda nada en caché: la página siempre se baja actualizada.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let d = {};
  try{ d = event.data ? event.data.json() : {}; }
  catch(e){ d = { title: "Nuestro lugar", body: event.data ? event.data.text() : "" }; }
  const icon = new URL("icon-192.png", self.registration.scope).href;
  event.waitUntil(self.registration.showNotification(d.title || "Nuestro lugar", {
    body: d.body || "",
    icon, badge: icon,
    tag: d.tag || undefined,
    renotify: !!d.tag,                        // si reemplaza a otro aviso del mismo hilo, vuelve a sonar
    data: { id: d.id || null, url: d.url || "./" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const d = event.notification.data || {};
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for(const c of all){                      // si la página ya está abierta, se usa esa y se le avisa qué mensaje abrir
      if(c.url.startsWith(self.registration.scope)){
        try{ await c.focus(); }catch(e){}
        c.postMessage({ type: "open-mail", id: d.id });
        return;
      }
    }
    await self.clients.openWindow(new URL(d.url || "./", self.registration.scope).href);
  })());
});
