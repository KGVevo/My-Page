// Mis gustos: críticas de libros, series, películas, videojuegos y otros
// (estrellas de 0,5 a 5 + texto sin límite). Cada persona tiene su apartado:
// en el propio se agrega, edita y borra; en el del otro solo se lee.
// Los datos viven en Supabase: tabla "tastes" y bucket de portadas "covers" (ver supabase-gustos.sql).
(function(){
  const $ = id => document.getElementById(id);
  const DRAFT = "nuestro-gustos-borrador-";
  const COLS = "id,user_id,cat,title,stars,review,cover_path,created_at,updated_at";
  const CATS = {
    libro:      { one: "Libro",      many: "Libros",      icon: "📖" },
    serie:      { one: "Serie",      many: "Series",      icon: "📺" },
    pelicula:   { one: "Película",   many: "Películas",   icon: "🎬" },
    videojuego: { one: "Videojuego", many: "Videojuegos", icon: "🎮" },
    otro:       { one: "Otro",       many: "Otros",       icon: "✨" }
  };

  let me = null, other = null, owner = null, onBack = null, filter = "all";
  let form = { cat: "", cover: "", stars: 0 };
  let editing = null;          // crítica que se está editando (null = una nueva)
  let current = null;          // crítica abierta en el detalle
  let confirmDel = false, deleting = false, saving = false, draftTimer = null;
  let items = [], state = "loading";   // críticas de las dos personas; state: loading | ok | error
  let counts = {}, comments = [], cmState = "loading", cmConfirm = null, cmSending = false;   // comentarios de la crítica abierta; counts: cuántos tiene cada una

  // --- datos en la nube ---
  function coverUrl(path){ return db.storage.from("covers").getPublicUrl(path).data.publicUrl; }
  function norm(r){
    const c = Date.parse(r.created_at);
    return { id: r.id, owner: r.user_id, cat: r.cat, title: r.title, stars: Number(r.stars) || 0, review: r.review || "",
             path: r.cover_path, cover: r.cover_path ? coverUrl(r.cover_path) : "", created: c, updated: r.updated_at ? Date.parse(r.updated_at) : c };
  }
  async function refresh(){
    const res = await db.from("tastes").select(COLS).order("created_at", { ascending: false });
    if(res.error) throw res.error;
    items = (res.data || []).map(norm);
    try{                                                         // cuántos comentarios tiene cada crítica (si falla, la lista se ve igual)
      const c = await db.from("taste_comments").select("taste_id");
      if(!c.error){ counts = {}; for(const r of c.data || []) counts[r.taste_id] = (counts[r.taste_id] || 0) + 1; }
    }catch(e){}
  }
  function newId(){ return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  async function uploadCover(dataUrl){                           // sube una portada a la carpeta propia y devuelve su ruta
    const path = me.user + "/" + newId() + ".jpg";
    const up = await db.storage.from("covers").upload(path, dataUrlToBlob(dataUrl), { contentType: "image/jpeg", cacheControl: "31536000" });
    if(up.error) throw up.error;
    return path;
  }
  function dropCover(path){                                      // borra una portada del bucket; si falla no pasa nada
    if(!path) return;
    try{ Promise.resolve(db.storage.from("covers").remove([path])).catch(() => {}); }catch(e){}
  }

  // --- borradores (siguen en el navegador: son solo lo que quedó sin guardar) ---
  function readDraft(){ try{ return JSON.parse(localStorage.getItem(DRAFT + me.user) || "null"); }catch(e){ return null; } }
  function writeDraft(){
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try{ localStorage.setItem(DRAFT + me.user, JSON.stringify({ id: editing ? editing.id : null, cat: form.cat, stars: form.stars, title: $("fTitle").value, text: $("fText").value })); }catch(e){}
    }, 400);
  }
  function clearDraft(){ clearTimeout(draftTimer); try{ localStorage.removeItem(DRAFT + me.user); }catch(e){} }

  // --- ayudas ---
  function swap(hideId, showId){ $(hideId).hidden = true; $(showId).hidden = false; }
  function el(tag, cls, text){ const e = document.createElement(tag); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; }
  function mk(text, cls, fn){ const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }
  function plural(n, one, many){ return n === 1 ? one : many; }
  const fmt = n => n.toLocaleString("es-AR");                       // 3,5
  function starsEl(n){
    n = Number(n) || 0;
    const s = el("span", "stars"); s.setAttribute("role", "img"); s.setAttribute("aria-label", fmt(n) + " de 5 estrellas");
    for(let i = 1; i <= 5; i++){
      const x = el("span", n >= i ? "on" : n >= i - 0.5 ? "off half" : "off", "★");   // "half" = media estrella
      x.setAttribute("aria-hidden", "true"); s.append(x);
    }
    return s;
  }
  function coverImg(src){ const i = el("img"); if(src.indexOf("data:") !== 0) i.loading = "lazy"; i.src = src; i.alt = ""; return i; }

  // Recorta la portada a formato vertical 2:3 y la achica para que pese poco
  function coverFromFile(file){
    return new Promise((resolve, reject) => {
      if(!file || !file.type.startsWith("image/")) return reject(new Error("tipo"));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error("lectura"));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("imagen"));
        img.onload = () => {
          const W = 320, H = 480;
          let sw, sh;
          if(img.width / img.height > 2 / 3){ sh = img.height; sw = sh * 2 / 3; } else { sw = img.width; sh = sw * 3 / 2; }
          const c = document.createElement("canvas"); c.width = W; c.height = H;
          c.getContext("2d").drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, W, H);
          resolve(c.toDataURL("image/jpeg", 0.82));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // --- pantalla 1: elegir apartado ---
  function buildMenu(){
    const nav = $("gMenu"); nav.textContent = "";
    for(const u of [me, other].filter(Boolean)){
      const p = getProfile(u), n = items.filter(x => x.owner === u.user).length;
      const b = el("button", "opt lg"); b.type = "button";
      const av = el("div", "avatar mini"); av.setAttribute("aria-hidden", "true"); renderAvatar(av, p);
      const tx = el("span", "tx");
      const sub = state === "loading" ? "Cargando…" : state === "error" ? "No se pudo cargar" : n ? n + " " + plural(n, "crítica", "críticas") : "Sin críticas todavía";
      tx.append(el("span", "", u.user === me.user ? "Mi apartado" : "Apartado de " + p.name), el("small", "", sub));
      const ar = el("span", "arrow", "›"); ar.setAttribute("aria-hidden", "true");
      b.append(av, tx, ar);
      b.addEventListener("click", () => openList(u));
      nav.append(b);
    }
  }

  // --- pantalla 2: lista de críticas ---
  function openList(u){
    owner = u; filter = "all";
    renderList();
    swap("gustos", "glist");
    refresh().then(() => { state = "ok"; if(!$("glist").hidden && owner === u) renderList(); }).catch(() => {});      // trae lo último que escribió la otra persona
  }

  function renderList(){
    const mine = owner.user === me.user, p = getProfile(owner);
    $("lTitle").textContent = mine ? "Mi apartado" : "Apartado de " + p.name;
    $("lTitle").style.color = p.color;
    $("lAdd").hidden = !mine;

    const fl = $("lFilters"); fl.textContent = "";
    const opts = [["all", "Todo"]].concat(Object.keys(CATS).map(k => [k, CATS[k].many]));
    for(const [k, label] of opts){
      const c = el("button", "chip", label); c.type = "button";
      c.setAttribute("aria-pressed", String(filter === k));
      c.addEventListener("click", () => { filter = k; renderList(); });
      fl.append(c);
    }

    const list = items.filter(x => x.owner === owner.user && (filter === "all" || x.cat === filter)).sort((a, b) => b.created - a.created);
    const grid = $("lGrid"); grid.textContent = "";
    for(const it of list){
      const card = el("button", "gcard"); card.type = "button";
      const cv = el("div", "cv"); cv.append(coverImg(it.cover));
      const bd = el("span", "bd", CATS[it.cat] ? CATS[it.cat].icon : ""); bd.setAttribute("aria-hidden", "true"); cv.append(bd);
      card.append(cv, el("span", "tt", it.title), starsEl(it.stars));
      if(counts[it.id]) card.append(el("span", "cc", "💬 " + counts[it.id]));
      card.addEventListener("click", () => openDetail(it, "glist"));
      grid.append(card);
    }
    const empty = $("lEmpty");
    empty.hidden = list.length > 0;
    if(!list.length){
      empty.textContent = filter !== "all" ? "No hay nada en esta categoría todavía."
        : mine ? "Todavía no hay críticas. Tocá «Agregar crítica» para empezar."
        : "Todavía no escribió ninguna.";
    }
  }

  // --- pantalla 3: una crítica completa (con Editar y Borrar si es tuya) ---
  function openDetail(it, from){
    current = it; confirmDel = false; $("dtErr").textContent = "";
    const au = USERS.find(x => x.user === it.owner), p = au ? getProfile(au) : { name: it.owner, color: "#B8A4FF" };
    const cat = CATS[it.cat] || { one: "", icon: "" };
    $("dtCover").textContent = ""; $("dtCover").append(coverImg(it.cover));
    $("dtCat").textContent = cat.icon + " " + cat.one;
    $("dtTitle").textContent = it.title;
    $("dtStars").textContent = ""; $("dtStars").append(starsEl(it.stars));
    const by = $("dtBy"); by.textContent = "Crítica de ";
    const nm = el("strong", "", p.name); nm.style.color = p.color;
    const when = new Date(it.created).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
    by.append(nm, " · " + when + (it.updated && it.updated - it.created > 1000 ? " · editada" : ""));
    $("dtReview").textContent = it.review;
    renderActions();
    comments = []; tcounts = {}; cmState = "loading"; cmConfirm = null; $("cmErr").textContent = ""; $("cmText").value = ""; $("cmCount").textContent = "";
    $("cmText").placeholder = "Escribile un comentario a " + p.name + "…";
    paintComments(); loadComments(it);
    swap(from, "gdetail");
  }

  function renderActions(){
    const box = $("dtAct"); box.textContent = "";
    if(!current || current.owner !== me.user) return;             // solo se edita y borra lo propio
    if(confirmDel){
      const n = counts[current.id] || 0;
      box.append(el("span", "askdel", n ? "¿Borrar esta crítica y sus " + n + " " + plural(n, "comentario", "comentarios") + "?" : "¿Borrar esta crítica?"),
                 mk("Sí, borrar", "chip danger", removeCurrent),
                 mk("No", "chip soft", () => { confirmDel = false; renderActions(); }));
    } else {
      box.append(mk("Editar", "chip", () => openForm(current)),
                 mk("Borrar", "chip soft", () => { confirmDel = true; $("dtErr").textContent = ""; renderActions(); }));
    }
  }

  async function removeCurrent(){
    const it = current;
    if(!it || deleting) return;
    deleting = true;
    try{
      const res = await db.from("tastes").delete().eq("id", it.id).select("id");
      if(res.error) throw res.error;
      if(!res.data || !res.data.length) throw new Error("No se pudo borrar esa crítica.");
      dropCover(it.path);
      items = items.filter(x => x.id !== it.id); delete counts[it.id];
      current = null; confirmDel = false;
      renderList(); swap("gdetail", "glist");
    }catch(e){
      confirmDel = false; renderActions();
      $("dtErr").textContent = "No se pudo borrar. " + errText(e);
    }finally{ deleting = false; }
  }

  // --- comentarios de la crítica abierta ---
  // Reglas: quien NO escribió la crítica deja un solo comentario. Quien escribió la crítica puede abrir un hilo en ese
  // comentario, y desde ahí los dos charlan en una ventana de chat. Cada uno borra solo lo suyo.
  let tcounts = {}, thread = null, threadMsgs = [], threadTimer = null, threadSending = false, lastSend = 0, threadPreview = false;   // tcounts: mensajes de cada hilo; threadPreview: chat de prueba del modo debug (no toca la base)

  function personOf(id){ const au = USERS.find(x => x.user === id); return au ? getProfile(au) : { name: "Alguien", color: "#B8A4FF", avatar: "✦" }; }
  function whenOf(iso){ return new Date(iso).toLocaleString("es-AR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); }
  function avatarOf(p){ const av = el("div", "avatar tiny"); av.setAttribute("aria-hidden", "true"); renderAvatar(av, p); return av; }

  async function loadComments(it){
    try{
      const res = await db.from("taste_comments").select("id,user_id,body,created_at,thread_open").eq("taste_id", it.id).order("created_at");
      if(res.error) throw res.error;
      if(!current || current.id !== it.id) return;               // ya se fue a otra pantalla
      comments = res.data || []; counts[it.id] = comments.length; cmState = "ok"; paintComments();
      loadThreadCounts(it, comments.filter(c => c.thread_open).map(c => c.id));
    }catch(e){
      if(!current || current.id !== it.id) return;
      cmState = "error"; $("cmErr").textContent = "No pude cargar los comentarios. " + errText(e); paintComments();
    }
  }

  async function loadThreadCounts(it, ids){                       // cuántos mensajes tiene cada hilo abierto
    if(!ids.length) return;
    try{
      const r = await db.from("taste_thread_msgs").select("comment_id").in("comment_id", ids);
      if(r.error || !current || current.id !== it.id) return;
      tcounts = {};
      for(const row of r.data || []) tcounts[row.comment_id] = (tcounts[row.comment_id] || 0) + 1;
      paintComments();
    }catch(e){}
  }

  function paintComments(){
    const box = $("cmList"); box.textContent = "";
    const isOwner = !!current && current.owner === me.user;
    const ownerName = current ? personOf(current.owner).name : "";
    const mine = comments.find(c => c.user_id === me.user);
    // Caja para escribir: solo quien NO escribió la crítica, y solo si todavía no comentó
    $("cmForm").hidden = !(cmState === "ok" && !isOwner && !mine);
    let note = "";
    if(cmState === "ok"){
      if(isOwner && comments.some(c => c.user_id !== me.user && !c.thread_open)) note = "Podés abrir un hilo en un comentario para charlar sobre eso.";
      else if(!isOwner && mine && !mine.thread_open) note = "Ya dejaste tu comentario. Si " + ownerName + " abre un hilo, van a poder charlar ahí.";
    }
    $("cmNote").textContent = note;

    if(cmState === "loading"){ box.append(el("p", "cmempty", "Cargando comentarios…")); return; }
    if(cmState === "error") return;
    if(!comments.length){ box.append(el("p", "cmempty", "Todavía no hay comentarios.")); return; }
    for(const c of comments){
      const p = personOf(c.user_id);
      const row = el("div", "cm"), body = el("div", "cmc"), head = el("div", "cmh");
      const nm = el("strong", "", p.name); nm.style.color = p.color;
      head.append(nm, el("span", "cmd", whenOf(c.created_at)));
      body.append(head, el("p", "cmb", c.body));

      const left = el("div", "cml"), right = el("div", "cmr");
      const eligible = !!current && c.user_id !== current.owner;   // los comentarios de quien escribió la crítica no abren hilo
      if(eligible && c.thread_open){
        const n = tcounts[c.id] || 0;
        left.append(mk("💬 Abrir chat" + (n ? " (" + n + ")" : ""), "chip", () => showThread(c)));
      } else if(eligible && isOwner){
        left.append(mk("Abrir hilo", "chip", () => openThreadOn(c)));
      } else if(eligible && c.user_id === me.user){
        left.append(el("span", "cmhint", ownerName + " puede abrir un hilo sobre esto"));
      }
      if(c.user_id === me.user){
        if(cmConfirm === c.id) right.append(el("span", "askdel", c.thread_open ? "¿Borrar? Se borra también el hilo." : "¿Borrar?"),
                                            mk("Sí", "chip danger", () => removeComment(c.id)),
                                            mk("No", "chip soft", () => { cmConfirm = null; paintComments(); }));
        else right.append(mk("Borrar", "chip soft", () => { cmConfirm = c.id; $("cmErr").textContent = ""; paintComments(); }));
      }
      if(left.children.length || right.children.length){ const x = el("div", "cmx"); x.append(left, right); body.append(x); }
      row.append(avatarOf(p), body);
      box.append(row);
    }
  }

  async function removeComment(id){
    const it = current;
    try{
      const res = await db.from("taste_comments").delete().eq("id", id).select("id");
      if(res.error) throw res.error;
      if(!res.data || !res.data.length) throw new Error("No se pudo borrar ese comentario.");
      comments = comments.filter(c => c.id !== id); delete tcounts[id];
      if(it) counts[it.id] = comments.length;
      cmConfirm = null; paintComments();
    }catch(e){
      cmConfirm = null; paintComments(); $("cmErr").textContent = "No se pudo borrar. " + errText(e);
    }
  }

  $("cmText").addEventListener("input", () => {
    $("cmErr").textContent = "";
    const n = $("cmText").value.length;
    $("cmCount").textContent = n > 800 ? n + " / 1000" : "";
  });
  $("cmSend").addEventListener("click", async () => {
    const it = current, body = $("cmText").value.trim();
    if(!it || cmSending || it.owner === me.user || comments.some(c => c.user_id === me.user)) return;   // un solo comentario, y no en tu propia crítica
    if(!body){ $("cmErr").textContent = "Escribí algo para comentar."; return; }
    cmSending = true; $("cmSend").disabled = true; $("cmErr").textContent = "";
    try{
      const res = await db.from("taste_comments").insert({ taste_id: it.id, user_id: me.user, body }).select("id,user_id,body,created_at,thread_open");
      if(res.error) throw res.error;
      if(current && current.id === it.id){
        comments.push(res.data[0]); counts[it.id] = comments.length; cmState = "ok";
        $("cmText").value = ""; $("cmCount").textContent = ""; paintComments();
      }
    }catch(e){
      $("cmErr").textContent = "No se pudo comentar. " + errText(e) + " Tu comentario sigue acá.";
    }finally{ cmSending = false; $("cmSend").disabled = false; }
  });

  // --- hilo: ventana de chat sobre un comentario ---
  async function openThreadOn(c){                                  // solo quien escribió la crítica
    $("cmErr").textContent = "";
    try{
      const res = await db.from("taste_comments").update({ thread_open: true }).eq("id", c.id).select("id,thread_open");
      if(res.error) throw res.error;
      if(!res.data || !res.data.length) throw new Error("No se pudo abrir el hilo.");
      c.thread_open = true; paintComments(); showThread(c);
    }catch(e){ $("cmErr").textContent = "No se pudo abrir el hilo. " + errText(e); }
  }

  // En el celular, cuando sale el teclado la zona visible se achica: el chat se ajusta a esa zona para que la caja de escribir quede arriba del teclado
  function syncSheet(){
    const t = $("thread"), vv = window.visualViewport;
    if(!vv || t.hidden){ t.style.top = ""; t.style.height = ""; return; }
    const box = $("thMsgs"), near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    t.style.top = vv.offsetTop + "px"; t.style.height = vv.height + "px";
    if(near) box.scrollTop = box.scrollHeight;
  }
  if(window.visualViewport){ visualViewport.addEventListener("resize", syncSheet); visualViewport.addEventListener("scroll", syncSheet); }

  function sizeThInput(){ const t = $("thText"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 120) + "px"; }

  function showThread(c, demo){                                    // demo: mensajes inventados para el modo de pruebas
    thread = c; threadMsgs = []; lastSend = 0; threadPreview = !!demo;
    const p = personOf(c.user_id), q = $("thQuote"); q.textContent = "";
    const tx = el("div", "cmc"), h = el("div", "cmh"), nm = el("strong", "", p.name); nm.style.color = p.color;
    h.append(nm, el("span", "cmd", whenOf(c.created_at)));
    tx.append(h, el("p", "cmb", c.body)); q.append(avatarOf(p), tx);
    $("thTitle").textContent = demo ? "Crítica de prueba" : current ? current.title : "";
    $("thErr").textContent = ""; $("thText").value = ""; sizeThInput();
    $("thMsgs").textContent = ""; $("thMsgs").append(el("p", "cmempty", "Cargando…"));
    $("thread").hidden = false; document.body.style.overflow = "hidden"; syncSheet();
    if(window.matchMedia("(hover: hover) and (pointer: fine)").matches) $("thText").focus();   // en la compu se puede escribir enseguida; en el celular no se abre el teclado solo
    clearInterval(threadTimer); threadTimer = null;
    if(demo){ threadMsgs = demo; paintThread(true); return; }       // chat de prueba: sin consultas ni actualización automática
    loadThread(true);
    threadTimer = setInterval(() => { if(!document.hidden) loadThread(false); }, 6000);   // trae lo nuevo mientras la ventana está abierta
  }

  function closeThread(){
    clearInterval(threadTimer); threadTimer = null; thread = null; threadPreview = false;
    $("thread").hidden = true; document.body.style.overflow = ""; syncSheet();
    if(current) paintComments();                                   // actualiza el contador de mensajes
  }

  async function loadThread(first){
    const c = thread;
    if(!c || threadPreview) return;
    try{
      const res = await db.from("taste_thread_msgs").select("id,user_id,body,created_at").eq("comment_id", c.id).order("created_at");
      if(res.error) throw res.error;
      if(thread !== c || (!first && Date.now() - lastSend < 2500)) return;     // se cerró, o recién mandé algo y esta respuesta puede ser vieja
      const list = res.data || [], last = list.length ? list[list.length - 1].id : null, prev = threadMsgs.length ? threadMsgs[threadMsgs.length - 1].id : null;
      const changed = first || list.length !== threadMsgs.length || last !== prev;
      threadMsgs = list; tcounts[c.id] = list.length;
      if(changed) paintThread(first);
    }catch(e){
      if(thread === c && first){ $("thMsgs").textContent = ""; $("thErr").textContent = "No pude cargar el chat. " + errText(e); }
    }
  }

  function paintThread(toBottom){
    const box = $("thMsgs");
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;     // si estaba leyendo más arriba, no lo muevo
    box.textContent = "";
    if(!threadMsgs.length){ box.append(el("p", "cmempty", "Todavía no hay mensajes. Escribí el primero 💜")); return; }
    for(const m of threadMsgs){
      const mineMsg = m.user_id === me.user, p = personOf(m.user_id);
      const row = el("div", "chm" + (mineMsg ? " mine" : "")), bub = el("div", "chb");
      if(!mineMsg){ const nm = el("strong", "chn", p.name); nm.style.color = p.color; bub.append(nm); }
      bub.append(el("p", "chp", m.body), el("span", "chw", new Date(m.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })));
      row.append(avatarOf(p), bub); box.append(row);
    }
    if(toBottom || near) box.scrollTop = box.scrollHeight;
  }

  async function sendThread(){
    const c = thread, body = $("thText").value.trim();
    if(!c || threadSending || !body) return;
    if(threadPreview){                                             // chat de prueba: el mensaje queda solo en pantalla y el otro "responde"
      threadMsgs.push({ id: "debug-" + Date.now(), user_id: me.user, body, created_at: new Date().toISOString() });
      $("thText").value = ""; sizeThInput(); paintThread(true);
      const o = USERS.find(x => x.user !== me.user) || me;
      setTimeout(() => { if(thread === c){ threadMsgs.push({ id: "debug-r" + Date.now(), user_id: o.user, body: "(respuesta de prueba)", created_at: new Date().toISOString() }); paintThread(true); } }, 900);
      return;
    }
    threadSending = true; $("thSend").disabled = true; $("thErr").textContent = "";
    try{
      const res = await db.from("taste_thread_msgs").insert({ comment_id: c.id, user_id: me.user, body }).select("id,user_id,body,created_at");
      if(res.error) throw res.error;
      if(thread === c){
        threadMsgs.push(res.data[0]); tcounts[c.id] = threadMsgs.length; lastSend = Date.now();
        $("thText").value = ""; sizeThInput(); paintThread(true);
      }
    }catch(e){ $("thErr").textContent = "No se pudo enviar. " + errText(e) + " Tu mensaje sigue acá."; }
    finally{ threadSending = false; $("thSend").disabled = false; }
  }
  $("thSend").addEventListener("click", sendThread);
  $("thText").addEventListener("input", () => { $("thErr").textContent = ""; sizeThInput(); });
  $("thText").addEventListener("keydown", ev => {                  // en la compu Enter envía (Shift+Enter hace un salto de línea); en el celular Enter es salto de línea
    if(ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && window.matchMedia("(hover: hover) and (pointer: fine)").matches){ ev.preventDefault(); sendThread(); }
  });
  $("thClose").addEventListener("click", closeThread);
  $("thread").addEventListener("click", ev => { if(ev.target === $("thread")) closeThread(); });
  document.addEventListener("keydown", ev => { if(ev.key === "Escape" && thread) closeThread(); });
  document.addEventListener("visibilitychange", () => { if(!document.hidden && thread) loadThread(false); });

  // --- pantalla 4: agregar o editar una crítica ---
  function paintForm(){
    for(const b of $("fCats").children) b.setAttribute("aria-pressed", String(b.dataset.k === form.cat));
    const st = $("fStars").children;
    for(let i = 0; i < st.length; i++){
      st[i].className = "starbtn" + (form.stars >= i + 1 ? " on" : form.stars === i + 0.5 ? " half" : "");
      st[i].setAttribute("aria-pressed", String(form.stars > i));
    }
    $("fVal").textContent = form.stars ? fmt(form.stars) + " de 5" : "Sin estrellas todavía";
    const pv = $("fPrev"); pv.textContent = "";
    if(form.cover) pv.append(coverImg(form.cover)); else pv.textContent = "Sin portada";
    const t = $("fText"); t.style.height = "auto"; t.style.height = t.scrollHeight + "px";
    $("fCount").textContent = t.value.length.toLocaleString("es-AR") + " caracteres";
  }

  function buildFormControls(){
    $("fCats").textContent = "";
    for(const k of Object.keys(CATS)){
      const b = el("button", "cat"); b.type = "button"; b.dataset.k = k;
      const ic = el("span", "ic", CATS[k].icon); ic.setAttribute("aria-hidden", "true");
      b.append(ic, el("span", "", CATS[k].one));
      b.addEventListener("click", () => { form.cat = k; $("fErr").textContent = ""; paintForm(); writeDraft(); });
      $("fCats").append(b);
    }
    $("fStars").textContent = "";
    for(let i = 1; i <= 5; i++){
      const b = el("button", "starbtn", "★"); b.type = "button";
      b.setAttribute("aria-label", i + (i === 1 ? " estrella" : " estrellas"));
      b.addEventListener("click", ev => {
        let v = i;
        if(ev.detail === 0){                                        // teclado: repetir alterna entera y media
          v = form.stars === i ? i - 0.5 : i;
        } else {                                                    // toque o mouse: mitad izquierda = media estrella
          const r = b.getBoundingClientRect();
          if(ev.clientX < r.left + r.width / 2) v = i - 0.5;
        }
        form.stars = v; $("fErr").textContent = ""; paintForm(); writeDraft();
      });
      $("fStars").append(b);
    }
  }

  function openForm(item){
    editing = item || null;
    form = item ? { cat: item.cat, cover: item.cover, stars: Number(item.stars) || 0 } : { cat: "", cover: "", stars: 0 };
    $("fTitle").value = item ? item.title : ""; $("fText").value = item ? item.review : "";
    $("fHead").textContent = item ? "Editar crítica" : "Nueva crítica";
    $("fSave").textContent = item ? "Guardar cambios" : "Guardar crítica";
    $("fErr").textContent = ""; $("fNote").textContent = "";
    buildFormControls();
    const d = readDraft();                                          // recuperar lo que quedó sin guardar
    if(d && (d.id || null) === (item ? item.id : null) && (d.cat || d.title || d.text || d.stars)){
      form.cat = CATS[d.cat] ? d.cat : form.cat;
      form.stars = Math.min(5, Math.max(0, Math.round(Number(d.stars) * 2) / 2)) || form.stars;
      $("fTitle").value = d.title || ""; $("fText").value = d.text || "";
      $("fNote").textContent = item ? "Recuperamos los cambios que habías empezado."
        : "Recuperamos lo que habías empezado. La portada hay que elegirla de nuevo.";
    }
    swap(item ? "gdetail" : "glist", "gform");
    paintForm();
  }

  $("fCoverBtn").addEventListener("click", () => $("fCoverIn").click());
  $("fCoverIn").addEventListener("change", async ev => {
    const file = ev.target.files[0]; ev.target.value = "";
    if(!file) return;
    $("fErr").textContent = "";
    try{ form.cover = await coverFromFile(file); paintForm(); }
    catch(e){ $("fErr").textContent = "No pude leer esa imagen. Probá con una JPG o PNG."; }
  });
  $("fTitle").addEventListener("input", () => { $("fErr").textContent = ""; $("fNote").textContent = ""; writeDraft(); });
  $("fText").addEventListener("input", () => { $("fErr").textContent = ""; $("fNote").textContent = ""; paintForm(); writeDraft(); });

  $("fSave").addEventListener("click", async () => {
    if(saving) return;
    const title = $("fTitle").value.trim(), review = $("fText").value.replace(/\s+$/, "");
    const err = !form.cat ? "Elegí si es un libro, una serie, una película, un videojuego u otra cosa."
      : !form.cover ? "Elegí la portada."
      : !title ? "Escribí el nombre."
      : !form.stars ? "Elegí cuántas estrellas le das."
      : !review.trim() ? "Escribí tu crítica." : "";
    if(err){ $("fErr").textContent = err; return; }

    saving = true;
    const btn = $("fSave"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "Guardando…"; $("fErr").textContent = "";
    let newPath = null;
    try{
      let path = editing ? editing.path : null;
      if(form.cover.indexOf("data:") === 0){ newPath = await uploadCover(form.cover); path = newPath; }      // portada nueva: se sube primero
      const fields = { cat: form.cat, title, stars: form.stars, review, cover_path: path };
      const res = editing
        ? await db.from("tastes").update(Object.assign({}, fields, { updated_at: new Date().toISOString() })).eq("id", editing.id).select(COLS)
        : await db.from("tastes").insert(Object.assign({ user_id: me.user }, fields)).select(COLS);
      if(res.error) throw res.error;
      if(!res.data || !res.data.length) throw new Error("No encontré esa crítica. Puede que se haya borrado.");
      const saved = norm(res.data[0]);
      if(editing){
        if(newPath && editing.path && editing.path !== newPath) dropCover(editing.path);                      // la portada vieja ya no sirve
        items = items.map(x => x.id === saved.id ? saved : x);
      } else items.unshift(saved);
      clearDraft();
      if(editing){ editing = null; renderList(); openDetail(saved, "gform"); }     // vuelve a la crítica ya actualizada
      else { owner = me; filter = "all"; renderList(); swap("gform", "glist"); }
    }catch(e){
      dropCover(newPath);                                                         // si falló, no queda una portada suelta en la nube
      $("fErr").textContent = "No se pudo guardar. " + errText(e) + " Tu texto sigue acá, no lo cierres.";
    }finally{ saving = false; btn.disabled = false; btn.textContent = label; }
  });

  $("fBack").addEventListener("click", () => {
    clearDraft();
    if(editing){ editing = null; swap("gform", "gdetail"); }
    else { renderList(); swap("gform", "glist"); }
  });

  // --- navegación ---
  $("lAdd").addEventListener("click", () => openForm(null));
  $("dtBack").addEventListener("click", () => { renderList(); swap("gdetail", "glist"); });
  $("lBack").addEventListener("click", () => { buildMenu(); swap("glist", "gustos"); });
  $("gBack").addEventListener("click", () => { $("gustos").hidden = true; if(onBack) onBack(); });

  // Solo para el modo de pruebas (debug.js): abre la ventana de chat con mensajes inventados, sin tocar la base de datos
  window.previewThread = function(){
    if(!me) me = currentUser;
    const o = USERS.find(x => x.user !== me.user) || me, ago = n => new Date(Date.now() - n * 60000).toISOString();
    const m = (who, n, body) => ({ id: "debug-" + n, user_id: who.user, body, created_at: ago(n) });
    showThread({ id: "debug", user_id: o.user, thread_open: true, created_at: ago(60), body: "Este es un comentario de prueba, para ver cómo se ve el hilo." }, [
      m(o, 42, "Hola, ¿cómo estás?"),
      m(me, 40, "Todo bien. Esto es un chat de prueba para ver cómo queda."),
      m(o, 35, "Un mensaje largo para ver cómo se parte en varias líneas cuando el texto no entra en el ancho de la ventana, incluso con una palabra larguísima como supercalifragilisticoespialidosoextraordinario."),
      m(me, 30, "Y uno con\nsaltos\nde línea."),
      m(o, 22, "💜"),
      m(me, 15, "Probá escribir algo abajo: se agrega en pantalla y el otro responde solo."),
      m(o, 9, "Más mensajes para que se pueda hacer scroll."),
      m(me, 5, "Ya casi."),
      m(o, 2, "Último mensaje.")
    ]);
  };

  // Se llama desde app.js al tocar "Mis gustos"
  window.openTastes = function(u, back){
    if(thread) closeThread();
    me = u; onBack = back;
    other = USERS.find(x => x.user !== u.user);
    items = []; state = "loading"; $("gErr").textContent = "";
    buildMenu();
    $("home").hidden = true; $("gustos").hidden = false;
    refresh()
      .then(() => { state = "ok"; })
      .catch(e => { state = "error"; $("gErr").textContent = "No pude cargar las críticas. " + errText(e); })
      .then(() => { if(me === u) buildMenu(); });
  };
})();
