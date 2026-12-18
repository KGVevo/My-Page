// Lógica principal. Usa USERS y MENU (config.js), db (cloud.js) y getProfile/renderAvatar (profile.js).
// El inicio de sesión lo hace Supabase con correo y contraseña; la sesión queda guardada en el navegador.
const $ = id => document.getElementById(id);
let currentUser = null;

// --- Menú ---
function buildMenu(){
  const nav = $("menu");
  nav.textContent = "";
  for(const o of MENU){
    const b = document.createElement("button");
    b.type = "button";
    b.className = "opt";
    b.dataset.id = o.id;

    const ic = document.createElement("span");
    ic.className = "ic"; ic.setAttribute("aria-hidden", "true"); ic.textContent = o.icon;
    const lb = document.createElement("span");
    lb.textContent = o.label;
    const ar = document.createElement("span");
    ar.className = "arrow"; ar.setAttribute("aria-hidden", "true"); ar.textContent = "›";

    b.append(ic, lb, ar);
    b.addEventListener("click", () => openOption(o));
    nav.append(b);
  }
}

function openOption(o){
  if(o.id === "ajustes"){
    openSettings(currentUser, renderHome);
    return;
  }
  if(o.id === "dias"){
    openDiary(currentUser, renderHome);
    return;
  }
  if(o.id === "gustos"){
    openTastes(currentUser, renderHome);
    return;
  }
  if(o.id === "correo"){
    openMail(currentUser, renderHome);
    return;
  }
  if(o.id === "aniv"){
    openAnniversary(renderHome);
    return;
  }
  if(o.id === "amor"){
    openPartner(currentUser, renderHome);
    return;
  }
  $("note").textContent = "«" + o.label + "» todavía no existe. La armamos en el próximo paso.";
}

// --- Pantallas ---
function renderHome(){
  const p = getProfile(currentUser);
  $("hi").textContent = p.name;
  $("hi").style.color = p.color;
  renderAvatar($("av"), p);
  $("desc").textContent = p.desc || "Contá algo sobre vos en Ajustes.";
  $("note").textContent = "";
  $("home").hidden = false;
}

function showHome(u, animate){
  currentUser = u;
  buildMenu();
  renderHome();
  $("card").classList.add("in");
  if(window.refreshUnread) refreshUnread(u);                      // puntito rojo si hay mensajes de un hilo sin ver
  if(window.afterHome) afterHome(u);                              // correo: puntito rojo y, si venimos de un aviso del teléfono, abrir ese mensaje
  $("login").hidden = true;
  const rings = $("rings");
  if(animate){
    requestAnimationFrame(() => requestAnimationFrame(() => rings.classList.add("merged")));
  } else {
    rings.classList.add("merged");
  }
}

function showLogin(){
  currentUser = null;
  $("rings").classList.remove("merged");
  $("card").classList.remove("in");
  $("home").hidden = true;
  $("settings").hidden = true;
  $("partner").hidden = true;
  $("anni").hidden = true;
  for(const id of ["gustos", "glist", "gdetail", "gform", "mail", "mailmsg"]) $(id).hidden = true;
  $("diary").hidden = true;
  $("dayview").hidden = true;
  $("editor").hidden = true;
  $("login").hidden = false;
  $("f").reset();
  $("u").focus();
}

// --- Eventos ---
function setBusy(on){
  const b = $("f").querySelector(".go");
  b.disabled = on; b.textContent = on ? "Entrando…" : "Entrar";
}
function loginError(msg){ $("e").textContent = msg; setBusy(false); $("p").value = ""; $("p").focus(); }

$("f").addEventListener("submit", async ev => {
  ev.preventDefault();
  const email = $("u").value.trim(), pass = $("p").value;
  if(!email || !pass){ $("e").textContent = "Escribí tu correo y tu contraseña."; return; }
  if(!db){ $("e").textContent = "No se pudo cargar la conexión con Supabase."; return; }
  $("e").textContent = ""; setBusy(true);
  if(window.primeLoginAudio) primeLoginAudio();                 // el audio se prepara ahora, en el toque de la persona
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();   // cierra el teclado en el celu

  let res;
  try{ res = await db.auth.signInWithPassword({ email, password: pass }); }catch(e){ res = { error: e }; }
  if(res.error || !res.data || !res.data.user){
    const m = errText(res.error);
    return loginError(/invalid login|invalid credentials/i.test(m) ? "Correo o contraseña incorrectos." : "No se pudo entrar. " + m);
  }
  const u = USERS.find(x => x.user === res.data.user.id);
  if(!u){                                                         // cuenta que no es de ustedes dos
    try{ await db.auth.signOut(); }catch(e){}
    return loginError("Esta cuenta no tiene acceso a Nuestro lugar.");
  }
  try{ await loadProfiles(); }
  catch(e){
    try{ await db.auth.signOut(); }catch(_){}
    return loginError("Entraste, pero no pude leer los perfiles. " + errText(e));
  }
  setBusy(false);
  // Animación de entrada; si está desactivada o la persona pidió menos movimiento, se entra directo
  if(LOGIN_INTRO && playLoginIntro(u, () => showHome(u, false))) return;
  showHome(u, true);
});

$("t").addEventListener("click", () => {
  const p = $("p"), hide = p.type === "password";
  p.type = hide ? "text" : "password";
  $("t").textContent = hide ? "Ocultar" : "Ver";
  $("t").setAttribute("aria-label", hide ? "Ocultar contraseña" : "Mostrar contraseña");
});

$("out").addEventListener("click", async () => {
  try{ await db.auth.signOut(); }catch(e){}
  for(const k of Object.keys(PROFILES)) delete PROFILES[k];
  showLogin();
});

// --- Inicio: si Supabase ya tiene una sesión guardada, entra directo ---
(async function(){
  if(!db){ $("e").textContent = "No se pudo cargar la conexión con Supabase."; return; }
  $("login").hidden = true;                                       // mientras se revisa la sesión
  let u = null;
  try{
    const r = await db.auth.getSession(), s = r.data && r.data.session;
    u = s ? USERS.find(x => x.user === s.user.id) : null;
    if(u) await loadProfiles();
  }catch(e){ u = null; }
  if(u) showHome(u, false);
  else $("login").hidden = false;
})();
