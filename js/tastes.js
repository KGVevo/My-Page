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
    swap(from, "gdetail");
  }

  function renderActions(){
    const box = $("dtAct"); box.textContent = "";
    if(!current || current.owner !== me.user) return;             // solo se edita y borra lo propio
    if(confirmDel){
      box.append(el("span", "askdel", "¿Borrar esta crítica?"),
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
      items = items.filter(x => x.id !== it.id);
      current = null; confirmDel = false;
      renderList(); swap("gdetail", "glist");
    }catch(e){
      confirmDel = false; renderActions();
      $("dtErr").textContent = "No se pudo borrar. " + errText(e);
    }finally{ deleting = false; }
  }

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

  // Se llama desde app.js al tocar "Mis gustos"
  window.openTastes = function(u, back){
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
