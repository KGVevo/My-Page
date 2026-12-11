// Pantalla de Ajustes: nombre, foto de perfil y descripción.
(function(){
  const $ = id => document.getElementById(id);
  let user = null, draft = null, onBack = null;

  function paint(){
    renderAvatar($("sAv"), draft);
    $("sDel").hidden = !draft.photo;
    $("sCount").textContent = $("sDesc").value.length + "/" + $("sDesc").maxLength;
    for(const b of $("sSyms").children) b.setAttribute("aria-pressed", String(b.dataset.s === draft.avatar));
    for(const b of $("sSw").children) b.setAttribute("aria-pressed", String(b.dataset.c.toLowerCase() === draft.color.toLowerCase()));
    $("sColor").value = draft.color.toLowerCase();
    $("sName").style.color = draft.color;
  }

  function buildSwatches(){
    $("sSw").textContent = "";
    for(const k of COLORS){
      const b = document.createElement("button");
      b.type = "button"; b.className = "sw"; b.dataset.c = k.c; b.style.background = k.c;
      b.setAttribute("aria-label", "Color " + k.n);
      b.addEventListener("click", () => { draft.color = k.c; $("sMsg").textContent = ""; paint(); });
      $("sSw").append(b);
    }
  }

  function buildSymbols(){
    $("sSyms").textContent = "";
    for(const s of SYMBOLS){
      const b = document.createElement("button");
      b.type = "button"; b.className = "sym"; b.dataset.s = s; b.textContent = s;
      b.setAttribute("aria-label", "Símbolo " + s);
      b.addEventListener("click", () => { draft.avatar = s; paint(); });
      $("sSyms").append(b);
    }
  }

  // Se llama desde app.js al tocar "Ajustes"
  window.openSettings = function(u, back){
    user = u; onBack = back;
    draft = Object.assign({}, getProfile(u));
    $("sName").value = draft.name;
    $("sDesc").value = draft.desc;
    $("sErr").textContent = ""; $("sMsg").textContent = "";
    buildSymbols(); buildSwatches(); paint();
    $("sBackup").hidden = u.user !== ADMIN;                   // la copia de seguridad es solo para la cuenta administradora
    $("sBackupMsg").textContent = "";
    $("home").hidden = true;
    $("settings").hidden = false;
  };

  $("sPhotoBtn").addEventListener("click", () => $("sPhotoIn").click());

  $("sPhotoIn").addEventListener("change", async ev => {
    const file = ev.target.files[0];
    ev.target.value = "";
    if(!file) return;
    $("sErr").textContent = ""; $("sMsg").textContent = "";
    try{
      draft.photo = await photoFromFile(file, 256);
      paint();
    }catch(e){
      $("sErr").textContent = "No pude leer esa imagen. Probá con una foto JPG o PNG.";
    }
  });

  $("sColor").addEventListener("input", () => { draft.color = fixColor($("sColor").value); $("sMsg").textContent = ""; paint(); });
  $("sDel").addEventListener("click", () => { draft.photo = ""; $("sMsg").textContent = ""; paint(); });
  $("sDesc").addEventListener("input", () => { $("sMsg").textContent = ""; paint(); });
  $("sName").addEventListener("input", () => { $("sErr").textContent = ""; $("sMsg").textContent = ""; });

  $("sSave").addEventListener("click", async () => {
    const name = $("sName").value.trim();
    if(!name){ $("sErr").textContent = "Escribí un nombre para guardar."; $("sName").focus(); return; }
    draft.name = name;
    draft.desc = $("sDesc").value.trim();
    const btn = $("sSave");
    btn.disabled = true; btn.textContent = "Guardando…"; $("sErr").textContent = ""; $("sMsg").textContent = "";
    const r = await saveProfile(user, draft);
    btn.disabled = false; btn.textContent = "Guardar cambios";
    if(r.ok){
      draft = Object.assign({}, getProfile(user));              // ahora la foto es la guardada en la nube
      paint();
      $("sMsg").textContent = "Cambios guardados ✓";
    } else {
      $("sErr").textContent = "No se pudo guardar. " + r.msg;
    }
  });

  $("sBackupBtn").addEventListener("click", async () => {
    if(!user || user.user !== ADMIN) return;
    const btn = $("sBackupBtn"), msg = $("sBackupMsg");
    btn.disabled = true; $("sErr").textContent = ""; msg.textContent = "Preparando…";
    try{
      const r = await makeBackup(t => { msg.textContent = t; });
      msg.textContent = "Copia descargada ✓ (" + r.summary + ")";
    }catch(e){
      msg.textContent = ""; $("sErr").textContent = "No se pudo hacer la copia. " + errText(e);
    }finally{ btn.disabled = false; }
  });

  $("sBack").addEventListener("click", () => {
    $("settings").hidden = true;
    if(onBack) onBack();
  });
})();
