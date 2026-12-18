// Correo: los avisos de todo lo que pasa (comentarios, hilos, mensajes, reacciones, críticas nuevas).
// Los avisos los crea la base de datos sola (ver supabase-correo.sql). Acá se leen, se marcan como leídos y se borran,
// y también se activan los avisos en el teléfono (notificaciones push, ver NOTIFICACIONES.md).
(function(){
  const $ = id => document.getElementById(id);
  const COLS = "id,actor_id,kind,title,body,taste_id,comment_id,created_at,read_at";
  const SECTIONS = ["home", "settings", "partner", "anni", "gustos", "glist", "gdetail", "gform", "diary", "dayview", "editor", "mail", "mailmsg"];
  const KINDS = {
    comment:     { icon: "💬", label: "Comentario nuevo",  chat: false },
    thread_open: { icon: "🧵", label: "Hilo abierto",      chat: true },
    thread_msg:  { icon: "✉️", label: "Mensaje de un hilo", chat: true },
    reaction:    { icon: "😊", label: "Reacción",          chat: true },
    critique:    { icon: "⭐", label: "Crítica nueva",     chat: false },
    test:        { icon: "🔔", label: "Aviso de prueba",   chat: false }
  };

  let me = null, onBack = null, list = [], state = "loading", unread = 0, cur = null, confirmDel = false, pushOn = false;
  let pending = null;                                              // mensaje que hay que abrir apenas se entre (viene de tocar un aviso del teléfono)
  try{ pending = new URLSearchParams(location.search).get("correo"); }catch(e){}

  // --- ayudas ---
  function el(tag, cls, text){ const e = document.createElement(tag); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; }
  function mk(text, cls, fn){ const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function personOf(id){ const u = USERS.find(x => x.user === id); return u ? getProfile(u) : { name: "Alguien", color: "#B8A4FF", avatar: "✦" }; }
  function sameDay(a, b){ return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function shortWhen(iso){
    const d = new Date(iso), n = new Date();
    if(sameDay(d, n)) return d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString("es-AR", d.getFullYear() === n.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "2-digit" });
  }
  function fullWhen(iso){ return new Date(iso).toLocaleString("es-AR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function showOnly(id){                                           // deja visible una sola pantalla (y cierra el chat si estaba abierto)
    for(let i = 0; i < 2; i++) if(!$("thread").hidden) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    for(const s of SECTIONS) $(s).hidden = s !== id;
  }

  // --- punto rojo en el menú y número en el ícono de la app ---
  function paintMenuDot(){
    const b = document.querySelector('#menu [data-id="correo"]');
    if(b){
      const old = b.querySelector(".rdot"); if(old) old.remove();
      if(unread){
        const d = el("span", "rdot"); d.setAttribute("role", "img"); d.setAttribute("aria-label", unread + (unread === 1 ? " mensaje sin leer" : " mensajes sin leer"));
        b.insertBefore(d, b.querySelector(".arrow"));
      }
    }
    try{                                                           // en la app instalada, número sobre el ícono
      if(unread && navigator.setAppBadge) Promise.resolve(navigator.setAppBadge(unread)).catch(() => {});
      else if(!unread && navigator.clearAppBadge) Promise.resolve(navigator.clearAppBadge()).catch(() => {});
    }catch(e){}
  }
  async function countUnread(){
    try{
      const r = await db.from("inbox").select("id", { count: "exact", head: true }).is("read_at", null);
      if(!r.error && r.count !== null) unread = r.count;
    }catch(e){}
    paintMenuDot();
  }
  // Lo llama app.js al mostrar el menú, y se repite solo cada tanto
  window.refreshMail = async function(u){
    if(!u) return;
    const before = unread;
    await countUnread();
    if(unread !== before && me && !$("mail").hidden) load(true);
  };
  setInterval(() => { if(!document.hidden && typeof currentUser !== "undefined" && currentUser) refreshMail(currentUser); }, 30000);
  document.addEventListener("visibilitychange", () => { if(!document.hidden && typeof currentUser !== "undefined" && currentUser) refreshMail(currentUser); });

  // --- lista ---
  async function load(silent){
    if(!silent){ state = "loading"; renderList(); }
    $("mErr").textContent = "";
    try{
      const r = await db.from("inbox").select(COLS).order("created_at", { ascending: false }).limit(200);
      if(r.error) throw r.error;
      list = r.data || []; state = "ok";
    }catch(e){ state = "error"; $("mErr").textContent = "No pude cargar el correo. " + errText(e); }
    renderList(); countUnread();
  }

  function renderList(){
    const box = $("mList"); box.textContent = "";
    $("mEmpty").hidden = !(state === "ok" && !list.length);
    $("mAllRead").hidden = !list.some(m => !m.read_at);
    if(state === "loading"){ box.append(el("p", "cmempty", "Cargando…")); return; }
    for(const m of list){
      const k = KINDS[m.kind] || { icon: "✉️", label: "" };
      const row = el("button", "mrow" + (m.read_at ? "" : " unread")); row.type = "button";
      const ic = el("span", "mic", k.icon); ic.setAttribute("aria-hidden", "true");
      const tx = el("span", "mtx"); tx.append(el("span", "mt1", m.title), el("span", "mt2", m.body));
      const sd = el("span", "msd"); sd.append(el("span", "mwhen", shortWhen(m.created_at)));
      if(!m.read_at){ const d = el("span", "rdot"); d.setAttribute("role", "img"); d.setAttribute("aria-label", "Sin leer"); sd.append(d); }
      row.append(ic, tx, sd);
      row.addEventListener("click", () => openMsg(m));
      box.append(row);
    }
  }

  async function markRead(ms){
    const ids = ms.filter(x => !x.read_at).map(x => x.id);
    if(!ids.length) return;
    const now = new Date().toISOString();
    for(const x of ms) if(!x.read_at) x.read_at = now;
    unread = Math.max(0, unread - ids.length); paintMenuDot();
    try{ await db.from("inbox").update({ read_at: now }).in("id", ids).is("read_at", null); }catch(e){}
    countUnread();                                                 // deja el número exacto
  }

  // --- un mensaje ---
  function openMsg(m){
    cur = m; confirmDel = false; $("mvErr").textContent = "";
    const k = KINDS[m.kind] || { icon: "✉️", label: "Mensaje", chat: false };
    $("mvKind").textContent = k.icon + " " + k.label;
    $("mvTitle").textContent = m.title;
    const who = m.actor_id && me && m.actor_id !== me.user ? personOf(m.actor_id).name : "";
    $("mvMeta").textContent = (who ? "De " + who + " · " : "") + fullWhen(m.created_at);
    $("mvBody").textContent = m.body;
    renderActions();
    showOnly("mailmsg");
    markRead([m]);
  }

  function renderActions(){
    const box = $("mvAct"); box.textContent = "";
    const k = KINDS[cur.kind] || {};
    if(cur.taste_id){
      box.append(mk("Ver la crítica", "chip", () => goTaste(false)));
      if(k.chat && cur.comment_id) box.append(mk("💬 Abrir el chat", "chip", () => goTaste(true)));
    }
    if(confirmDel) box.append(el("span", "askdel", "¿Borrar este mensaje?"), mk("Sí, borrar", "chip danger", removeCur), mk("No", "chip soft", () => { confirmDel = false; renderActions(); }));
    else box.append(mk("Borrar", "chip soft", () => { confirmDel = true; renderActions(); }));
  }

  async function goTaste(chat){                                    // abre la crítica (o directo el chat) a la que se refiere el aviso
    $("mvErr").textContent = "";
    try{ await openTasteFromMail(me, onBack, cur.taste_id, cur.comment_id, chat); }
    catch(e){ $("mvErr").textContent = (e && e.message) ? e.message : "No se pudo abrir."; }
  }

  async function removeCur(){
    const m = cur;
    try{
      const r = await db.from("inbox").delete().eq("id", m.id).select("id");
      if(r.error) throw r.error;
      list = list.filter(x => x.id !== m.id);
      showOnly("mail"); renderList(); countUnread();
    }catch(e){ confirmDel = false; renderActions(); $("mvErr").textContent = "No se pudo borrar. " + errText(e); }
  }

  $("mvBack").addEventListener("click", () => { showOnly("mail"); renderList(); load(true); });
  $("mBack").addEventListener("click", () => { $("mail").hidden = true; if(onBack) onBack(); });
  $("mAllRead").addEventListener("click", async () => {
    const pendingList = list.filter(x => !x.read_at);
    if(!pendingList.length) return;
    await markRead(pendingList); renderList();
  });

  window.openMail = function(u, back){
    me = u; onBack = back; $("mErr").textContent = "";
    $("home").hidden = true; $("mail").hidden = false;
    state = "loading"; renderList(); load(); paintPush();
  };

  // Abre un mensaje puntual (al tocar un aviso del teléfono)
  window.openMailMessage = async function(u, id){
    me = u; onBack = typeof renderHome === "function" ? renderHome : null;
    showOnly("mail"); $("mErr").textContent = "";
    try{
      const r = await db.from("inbox").select(COLS).eq("id", id).maybeSingle();
      if(r.error) throw r.error;
      if(r.data){ if(!list.some(x => x.id === id)) list.unshift(r.data); openMsg(list.find(x => x.id === id)); load(true); return; }
      $("mErr").textContent = "Ese mensaje ya no está.";
    }catch(e){ $("mErr").textContent = "No pude abrir el mensaje. " + errText(e); }
    state = "loading"; renderList(); load(true); paintPush();
  };

  // Lo llama app.js después de mostrar el menú
  window.afterHome = function(u){
    refreshMail(u);
    if(pending){
      const id = pending; pending = null;
      try{ history.replaceState(null, "", location.pathname); }catch(e){}
      openMailMessage(u, id);
    }
  };

  // --- avisos en el teléfono ---
  const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  const IOS_MSG = "En iPhone, primero agregá la página a la pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ese ícono.";
  function b64ToBytes(b64){
    const s = (b64 + "=".repeat((4 - b64.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/"), raw = atob(s), out = new Uint8Array(raw.length);
    for(let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function pushStatus(){
    if(typeof VAPID_PUBLIC_KEY === "undefined" || !VAPID_PUBLIC_KEY) return { on: false, can: false, text: "Falta configurar los avisos (VAPID_PUBLIC_KEY en config.js, ver NOTIFICACIONES.md)." };
    if(isIOS && !standalone()) return { on: false, can: false, text: IOS_MSG };
    if(!supported()) return { on: false, can: false, text: "Este navegador no permite avisos en el teléfono." };
    if(Notification.permission === "denied") return { on: false, can: false, text: "Los avisos están bloqueados para esta página. Activalos en los ajustes del navegador." };
    try{
      const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
      if(sub && Notification.permission === "granted") return { on: true, can: true, text: "Avisos activados en este dispositivo ✓" };
    }catch(e){}
    return { on: false, can: true, text: "Los avisos no están activados en este dispositivo." };
  }

  async function paintPush(){
    const st = await pushStatus();
    pushOn = st.on;
    $("mPushMsg").textContent = st.text;
    $("mPushBtn").hidden = !st.can;
    $("mPushBtn").textContent = st.on ? "🔕 Desactivar los avisos en este dispositivo" : "🔔 Activar los avisos en este dispositivo";
    $("mTestBtn").hidden = !st.on;
  }

  async function enablePush(){
    const perm = await Notification.requestPermission();           // lo primero: tiene que salir del toque del botón
    if(perm !== "granted") throw new Error("No diste permiso para los avisos.");
    const reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
    const j = sub.toJSON();
    const r = await db.from("push_subs").upsert({ user_id: me.user, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: "endpoint" });
    if(r.error) throw r.error;
  }

  async function disablePush(){
    const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
    if(sub){
      const ep = sub.endpoint;
      await sub.unsubscribe();
      await db.from("push_subs").delete().eq("endpoint", ep);
    }
  }

  $("mPushBtn").addEventListener("click", async () => {
    const btn = $("mPushBtn"); btn.disabled = true; $("mErr").textContent = "";
    try{ if(pushOn) await disablePush(); else await enablePush(); }
    catch(e){ $("mErr").textContent = (e && e.message) ? e.message : errText(e); }
    finally{ btn.disabled = false; paintPush(); }
  });

  $("mTestBtn").addEventListener("click", async () => {
    const btn = $("mTestBtn"); btn.disabled = true; $("mErr").textContent = "";
    try{
      const r = await db.rpc("test_notification");
      if(r.error) throw r.error;
      $("mPushMsg").textContent = "Aviso de prueba enviado. En unos segundos tiene que llegar al teléfono.";
      load(true);
    }catch(e){ $("mErr").textContent = "No se pudo mandar el aviso de prueba. " + errText(e); }
    finally{ btn.disabled = false; }
  });

  // Service worker: se registra siempre (así los avisos llegan aunque la página esté cerrada) y avisa qué mensaje abrir al tocar un aviso
  if("serviceWorker" in navigator){
    const okHost = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if(okHost) window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
    navigator.serviceWorker.addEventListener("message", ev => {
      if(!ev.data || ev.data.type !== "open-mail" || !ev.data.id) return;
      if(typeof currentUser !== "undefined" && currentUser) openMailMessage(currentUser, ev.data.id);
      else pending = ev.data.id;                                   // todavía no entró: se abre apenas entre
    });
  }
})();
