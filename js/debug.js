// Modo de pruebas, solo para la cuenta administradora (ADMIN en config.js).
// Se activa abriendo la página con ?debug al final de la dirección (ej.: https://tusitio/?debug) y se apaga con ?debug=0.
// Aparece un botón 🐞 con atajos para saltar entre pantallas; en la compu también se puede usar el comando `dbg` en la consola.
(function(){
  const KEY = "nuestro-debug";
  const q = new URLSearchParams(location.search);
  try{
    if(q.get("debug") === "0") localStorage.removeItem(KEY);
    else if(q.has("debug")) localStorage.setItem(KEY, "1");
  }catch(e){}
  let on = false;
  try{ on = localStorage.getItem(KEY) === "1"; }catch(e){ on = q.has("debug") && q.get("debug") !== "0"; }
  if(!on) return;

  const SECTIONS = ["home", "settings", "partner", "anni", "gustos", "glist", "gdetail", "gform", "diary", "dayview", "editor", "mail", "mailmsg"];
  const isAdmin = () => !!currentUser && currentUser.user === ADMIN;
  let msgEl = null, dotsOn = false;
  function say(t){ if(msgEl) msgEl.textContent = t; return t; }

  function version(){                                             // la versión de los archivos que el navegador cargó de verdad
    const s = document.querySelector('script[src*="app.js"]'), m = s && /[?&]v=([^&]+)/.exec(s.getAttribute("src"));
    return m ? m[1] : "sin versión";
  }
  function need(){ if(isAdmin()) return true; say("Primero entrá con la cuenta administradora."); return false; }
  function hideAll(){
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));   // cierra la ventana de chat si estaba abierta
    for(const id of SECTIONS) $(id).hidden = true;
  }

  const api = {
    version,
    help(){
      const t = "dbg.menu()         → vuelve al menú principal\n" +
                "dbg.open(\"id\")     → abre una opción del menú (" + MENU.map(o => o.id).join(", ") + ")\n" +
                "dbg.intro()        → repite la animación de entrada y vuelve al menú\n" +
                "dbg.chat()         → abre la ventana de chat con mensajes de prueba (no usa la base de datos)\n" +
                "dbg.dots()         → enciende/apaga puntos rojos de ejemplo (menú → Mis gustos → apartado → crítica → comentario)\n" +
                "dbg.version()      → versión de los archivos cargados";
      console.log(t); return t;
    },
    menu(){
      if(!need()) return;
      hideAll(); showHome(currentUser, false); say("Menú principal.");
    },
    open(id){
      if(!need()) return;
      const o = MENU.find(x => x.id === id);
      if(!o) return say("No existe «" + id + "». Opciones: " + MENU.map(x => x.id).join(", ") + ".");
      api.menu(); openOption(o); say("Abierto: " + o.label + ".");
    },
    dots(){
      if(!need()) return;
      if(typeof previewUnread !== "function") return say("No se cargó tastes.js.");
      if(!dotsOn) api.menu();                                      // se empieza desde el menú principal, que es donde arranca el recorrido
      dotsOn = previewUnread(!dotsOn);
      say(dotsOn ? "Puntos de ejemplo: seguilos desde Mis gustos hasta el comentario." : "Puntos de ejemplo apagados.");
      return dotsOn;
    },
    chat(){
      if(!need()) return;
      if(typeof previewThread !== "function") return say("No se cargó tastes.js.");
      previewThread(); say("Chat de prueba abierto.");
    },
    intro(){
      if(!need()) return;
      const u = currentUser;
      hideAll(); showLogin();                                      // la sesión sigue guardada: solo se muestra la pantalla de entrada
      if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if(!(window.playLoginIntro && playLoginIntro(u, () => showHome(u, false)))) showHome(u, true);
    }
  };
  window.dbg = api;

  // --- botón flotante con atajos (sirve en el celular, donde no hay consola) ---
  const css = document.createElement("style");
  css.textContent =
    "#dbgBtn{position:fixed;right:12px;bottom:12px;z-index:60;width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:rgba(20,14,52,.92);color:var(--ink);font-size:1.3rem;line-height:1;cursor:pointer;padding:0}" +
    "#dbgBox{position:fixed;right:12px;bottom:64px;z-index:60;width:min(260px,calc(100vw - 24px));max-height:70dvh;overflow:auto;box-sizing:border-box;padding:12px;border-radius:16px;background:rgba(20,14,52,.97);border:1px solid var(--line);box-shadow:0 10px 40px rgba(0,0,0,.5)}" +
    "#dbgBox[hidden]{display:none}" +
    "#dbgBox h4{margin:0 0 2px;font-size:.95rem}" +
    "#dbgBox .dbgi{margin:0 0 10px;color:var(--muted);font-size:.8rem;overflow-wrap:anywhere}" +
    "#dbgBox .chip{display:block;width:100%;margin:0 0 6px;text-align:left}" +
    "#dbgBox .dbgm{min-height:1.2em;margin:6px 0 0;color:var(--lilac);font-size:.82rem}";
  document.head.append(css);

  const btn = document.createElement("button");
  btn.id = "dbgBtn"; btn.type = "button"; btn.textContent = "🐞"; btn.setAttribute("aria-label", "Modo de pruebas");
  const box = document.createElement("div");
  box.id = "dbgBox"; box.hidden = true;

  function item(label, fn){
    const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = label;
    b.addEventListener("click", () => { fn(); if(isAdmin()) box.hidden = true; });
    return b;
  }
  function build(){
    box.textContent = "";
    const h = document.createElement("h4"); h.textContent = "Modo de pruebas";
    const info = document.createElement("p"); info.className = "dbgi";
    info.textContent = "Versión cargada: " + version() + (isAdmin() ? " · " + getProfile(currentUser).name : " · sin sesión de administrador");
    msgEl = document.createElement("p"); msgEl.className = "dbgm"; msgEl.setAttribute("role", "status");
    box.append(h, info, item("🏠 Menú principal", api.menu), item("🎬 Repetir la animación de entrada", api.intro), item("💬 Ver el chat (de prueba)", api.chat), item((dotsOn ? "⚪ Apagar" : "🔴 Ver") + " los puntos rojos (de prueba)", api.dots));
    for(const o of MENU) box.append(item(o.icon + " " + o.label, () => api.open(o.id)));
    const off = document.createElement("button"); off.type = "button"; off.className = "chip soft"; off.textContent = "Apagar el modo de pruebas";
    off.addEventListener("click", () => { try{ localStorage.removeItem(KEY); }catch(e){} btn.remove(); box.remove(); css.remove(); delete window.dbg; });
    box.append(off, msgEl);
  }
  btn.addEventListener("click", () => { if(box.hidden) build(); box.hidden = !box.hidden; });
  document.body.append(btn, box);
  console.log("Modo de pruebas activo. Escribí dbg.help() para ver los comandos.");
})();
