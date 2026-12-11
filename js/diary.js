// Diario de nuestros días: calendario y una entrada por persona por día (escribir, editar y borrar).
// Los datos viven en Supabase, en la tabla "claims" (la misma del diario de la página vieja).
(function(){
  const $ = id => document.getElementById(id);
  const DRAFT = "nuestro-borrador-";
  const MONTHS = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const DAYS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
  const WEEK = ["L","M","M","J","V","S","D"];

  let me = null, onBack = null;
  let view = new Date(); view.setDate(1);           // mes que se está viendo
  let sel = ymd(new Date());                        // día seleccionado
  let editing = null;                               // { id|null, date }
  let confirmId = null;                             // entrada que está pidiendo confirmación de borrado
  let draftTimer = null, dayErr = "", navTok = 0;
  const cache = {};                                 // "2026-12" -> entradas de ese mes

  function pad(n){ return String(n).padStart(2, "0"); }
  function ymd(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s){ const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function cap(s){ return s.charAt(0).toUpperCase() + s.slice(1); }
  function label(s){ const d = parse(s); return cap(DAYS[d.getDay()]) + " " + d.getDate() + " de " + MONTHS[d.getMonth()] + " de " + d.getFullYear(); }
  function monthKey(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1); }

  // --- datos (tabla claims: id, user_id, claimed_date, entry_text, created_at, updated_at) ---
  function norm(r){
    const c = Date.parse(r.created_at);
    return { id: r.id, date: r.claimed_date, text: r.entry_text || "", author: r.user_id, created: c, updated: r.updated_at ? Date.parse(r.updated_at) : c };
  }
  async function fetchMonth(d){
    const y = d.getFullYear(), m = d.getMonth();
    const from = y + "-" + pad(m + 1) + "-01", to = y + "-" + pad(m + 1) + "-" + pad(new Date(y, m + 1, 0).getDate());
    const res = await db.from("claims").select("id,user_id,claimed_date,entry_text,created_at,updated_at")
      .gte("claimed_date", from).lte("claimed_date", to).order("claimed_date").order("created_at");
    if(res.error) throw res.error;
    cache[monthKey(d)] = (res.data || []).map(norm);
  }
  function entriesOf(date){ return (cache[date.slice(0, 7)] || []).filter(e => e.date === date); }

  function readDraft(){ try{ return JSON.parse(localStorage.getItem(DRAFT + me.user) || "null"); }catch(e){ return null; } }
  function writeDraft(){
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try{ localStorage.setItem(DRAFT + me.user, JSON.stringify({ date: editing.date, id: editing.id, text: $("eText").value })); }catch(e){}
    }, 400);
  }
  function clearDraft(){ clearTimeout(draftTimer); try{ localStorage.removeItem(DRAFT + me.user); }catch(e){} }
  function nameOf(user){ const u = USERS.find(x => x.user === user); return u ? getProfile(u).name : user; }

  // --- calendario ---
  // Información por día del mes que se está viendo: cantidad de entradas y quién escribió
  function dayInfo(){
    const info = {};
    for(const e of cache[monthKey(view)] || []){ const o = info[e.date] || (info[e.date] = { n: 0, by: {} }); o.n++; o.by[e.author] = true; }
    return info;
  }

  // Estilo de un día según sus entradas. Solo cambia clases y estilos: no recrea el botón,
  // así que se puede llamar cuando llegan los datos sin cortar la animación de entrada.
  function styleDay(b, d, info){
    const y = view.getFullYear(), m = view.getMonth(), key = y + "-" + pad(m + 1) + "-" + pad(d), o = info[key], n = o ? o.n : 0;
    b.className = "day" + (n ? " has" : "") + (key === ymd(new Date()) ? " today" : "");
    b.style.background = ""; b.style.color = "";
    for(const v of ["--c1", "--c2", "--d"]) b.style.removeProperty(v);
    if(o){                                                      // el día toma el color de quien escribió (mitad y mitad si fueron los dos)
      let cols = USERS.filter(u => o.by[u.user]).map(u => getProfile(u).color);
      if(!cols.length) cols = [COLORS[0].c];
      b.style.background = cols.length > 1 ? "linear-gradient(135deg, " + cols[0] + " 50%, " + cols[1] + " 50%)" : cols[0];
      b.style.color = readableText(cols);
      b.style.setProperty("--c1", cols[0]);                     // reborde animado
      b.style.setProperty("--c2", cols.length > 1 ? cols[1] : lighten(cols[0], 0.6));
      b.style.setProperty("--d", (-(d % 7) * 0.6).toFixed(1) + "s");
    }
    b.setAttribute("aria-pressed", String(key === sel));
    b.setAttribute("aria-label", d + " de " + MONTHS[m] + (n ? ", " + n + (n === 1 ? " entrada" : " entradas") : ""));
  }

  // Cuando llegan los datos: se actualizan los días que ya están en pantalla (sin recrearlos)
  function paintCalendar(){
    const info = dayInfo();
    renderLegend();
    for(const b of $("dCal").querySelectorAll(".day")) styleDay(b, Number(b.dataset.d), info);
  }

  function renderCalendar(){
    const y = view.getFullYear(), m = view.getMonth();
    $("dMonth").textContent = cap(MONTHS[m]) + " " + y;
    const info = dayInfo();
    renderLegend();
    const grid = $("dCal"); grid.textContent = "";
    for(const w of WEEK){ const c = document.createElement("div"); c.className = "wd"; c.textContent = w; grid.append(c); }
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;      // la semana empieza en lunes
    for(let i = 0; i < offset; i++) grid.append(document.createElement("div"));
    const total = new Date(y, m + 1, 0).getDate();
    for(let d = 1; d <= total; d++){
      const key = y + "-" + pad(m + 1) + "-" + pad(d);
      const b = document.createElement("button");
      b.type = "button"; b.dataset.d = d;
      b.textContent = d;
      b.style.setProperty("--i", d);                              // para que los días aparezcan en cascada
      styleDay(b, d, info);
      b.addEventListener("click", () => { sel = key; confirmId = null; openDay(); });
      grid.append(b);
    }
  }

  function renderLegend(){
    const box = $("dLegend"); box.textContent = "";
    for(const u of USERS){
      const p = getProfile(u), item = document.createElement("span"); item.className = "lg";
      const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = p.color;
      const nm = document.createElement("span"); nm.textContent = p.name;
      item.append(dot, nm); box.append(item);
    }
  }

  // Cambia de mes: muestra lo que haya y trae los datos frescos de la nube
  async function goMonth(d){
    view = d; const tok = ++navTok;
    $("dErr").textContent = ""; $("dCal").style.opacity = ".45";
    renderCalendar();
    try{ await fetchMonth(d); }
    catch(e){ if(tok === navTok) $("dErr").textContent = "No pude cargar el diario. " + errText(e); }
    if(tok !== navTok) return;
    $("dCal").style.opacity = ""; paintCalendar();               // los datos llegaron: se actualizan los días en su lugar, la animación sigue
  }

  // --- entradas del día ---
  function renderDay(){
    $("dDay").textContent = label(sel);
    const box = $("dList"); box.textContent = "";
    const list = entriesOf(sel).slice().sort((a, b) => a.created - b.created);
    const mine = list.some(e => e.author === me.user);
    $("dAdd").hidden = mine;                                      // una sola entrada por persona por día
    $("dAdd").textContent = "Escribir mi entrada";
    if(!list.length){
      const p = document.createElement("p"); p.className = "empty";
      p.textContent = "Todavía no hay nada escrito este día."; box.append(p);
    }
    for(const e of list){
      const card = document.createElement("article"); card.className = "entry";
      const head = document.createElement("div"); head.className = "ehead";
      const who = document.createElement("strong"); who.textContent = nameOf(e.author);
      const au = USERS.find(x => x.user === e.author); if(au) who.style.color = getProfile(au).color;
      const sameDay = ymd(new Date(e.created)) === e.date, edited = e.updated - e.created > 1000;
      const time = document.createElement("span");                // la hora solo si se escribió ese mismo día
      time.textContent = (sameDay ? new Date(e.created).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) : "") +
        (edited ? (sameDay ? " · " : "") + "editado" : "");
      head.append(who, time);
      const text = document.createElement("p"); text.className = "etext"; text.textContent = e.text;
      card.append(head, text);

      if(e.author === me.user){                                   // solo se edita/borra lo propio
        const act = document.createElement("div"); act.className = "eact";
        if(confirmId === e.id){
          const q = document.createElement("span"); q.className = "askdel"; q.textContent = "¿Borrar esta entrada?";
          act.append(q, mk("Sí, borrar", "chip danger", () => remove(e.id)), mk("No", "chip soft", () => { confirmId = null; renderDay(); }));
        } else {
          act.append(mk("Editar", "chip", () => openEditor(e)), mk("Borrar", "chip soft", () => { confirmId = e.id; renderDay(); }));
        }
        card.append(act);
      }
      box.append(card);
    }
    if(dayErr){ const p = document.createElement("p"); p.className = "err"; p.textContent = dayErr; box.append(p); }
  }
  function mk(txt, cls, fn){ const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = txt; b.addEventListener("click", fn); return b; }

  async function remove(id){
    try{
      const res = await db.from("claims").delete().eq("id", id).select("id");
      if(res.error) throw res.error;
      if(!res.data || !res.data.length) throw new Error("No se pudo borrar esa entrada.");
      dayErr = "";
      await fetchMonth(parse(sel));
    }catch(e){ dayErr = "No se pudo borrar. " + errText(e); }
    confirmId = null; renderCalendar(); renderDay();
  }

  // --- editor (sin límite de largo) ---
  function grow(){
    const t = $("eText");
    t.style.height = "auto"; t.style.height = t.scrollHeight + "px";
    $("eCount").textContent = t.value.length.toLocaleString("es-AR") + " caracteres";
  }

  function openEditor(entry){
    editing = { id: entry ? entry.id : null, date: entry ? entry.date : sel };
    const original = entry ? entry.text : "";
    $("eTitle").textContent = entry ? "Editar entrada" : "Nueva entrada";
    $("eDate").textContent = label(editing.date);
    $("eErr").textContent = ""; $("eNote").textContent = "";
    $("eText").value = original;
    const d = readDraft();                                          // recuperar lo que quedó sin guardar
    if(d && d.date === editing.date && d.id === editing.id && d.text && d.text !== original){
      $("eText").value = d.text; $("eNote").textContent = "Recuperamos lo que habías escrito sin guardar.";
    }
    $("dayview").hidden = true; $("editor").hidden = false;
    grow(); $("eText").focus();
  }

  // Pantalla de entradas del día
  function openDay(){
    dayErr = "";
    renderDay();
    $("diary").hidden = true; $("dayview").hidden = false;
  }

  function closeEditor(){
    $("editor").hidden = true; $("dayview").hidden = false;
    const d = parse(sel); view = new Date(d.getFullYear(), d.getMonth(), 1);
    renderCalendar(); renderDay();
  }

  $("eText").addEventListener("input", () => { grow(); $("eErr").textContent = ""; $("eNote").textContent = ""; writeDraft(); });

  $("eSave").addEventListener("click", async () => {
    const text = $("eText").value.replace(/\s+$/, "");
    if(!text.trim()){ $("eErr").textContent = "Escribí algo antes de guardar."; return; }
    const btn = $("eSave"); btn.disabled = true; btn.textContent = "Guardando…"; $("eErr").textContent = "";
    try{
      const res = editing.id
        ? await db.from("claims").update({ entry_text: text }).eq("id", editing.id).select("id")
        : await db.from("claims").insert({ user_id: me.user, claimed_date: editing.date, entry_text: text }).select("id");
      if(res.error) throw res.error;
      if(editing.id && (!res.data || !res.data.length)) throw new Error("No encontré esa entrada. Puede que se haya borrado.");
      await fetchMonth(parse(editing.date));
      clearDraft(); sel = editing.date; closeEditor();
    }catch(e){
      if(e && e.code === "23505"){
        $("eErr").textContent = "Ya hay una entrada tuya ese día. Volvé al día y tocá Editar. Tu texto sigue acá.";
        fetchMonth(parse(editing.date)).catch(() => {});
      } else {
        $("eErr").textContent = "No se pudo guardar. " + errText(e) + " Tu texto sigue acá, no lo cierres.";
      }
    }finally{ btn.disabled = false; btn.textContent = "Guardar entrada"; }
  });

  $("eBack").addEventListener("click", () => { clearDraft(); closeEditor(); });

  // --- navegación ---
  $("dPrev").addEventListener("click", () => goMonth(new Date(view.getFullYear(), view.getMonth() - 1, 1)));
  $("dNext").addEventListener("click", () => goMonth(new Date(view.getFullYear(), view.getMonth() + 1, 1)));
  $("dToday").addEventListener("click", () => { const t = new Date(); sel = ymd(t); confirmId = null; goMonth(new Date(t.getFullYear(), t.getMonth(), 1)); });
  $("dAdd").addEventListener("click", () => openEditor(null));
  $("vBack").addEventListener("click", () => { $("dayview").hidden = true; $("diary").hidden = false; renderCalendar(); });
  $("dBack").addEventListener("click", () => { $("diary").hidden = true; if(onBack) onBack(); });

  // Se llama desde app.js al tocar "Diario de nuestros días"
  window.openDiary = function(u, back){
    me = u; onBack = back; confirmId = null;
    const t = new Date(); sel = ymd(t);
    $("home").hidden = true; $("diary").hidden = false;
    goMonth(new Date(t.getFullYear(), t.getMonth(), 1));
  };
})();
