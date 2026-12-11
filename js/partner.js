// Pantalla "Perfil de mi amor": muestra el perfil de la otra persona.
(function(){
  const $ = id => document.getElementById(id);
  let onBack = null;

  // Se llama desde app.js al tocar "Perfil de mi amor"
  window.openPartner = function(me, back){
    onBack = back;
    const other = USERS.find(x => x.user !== me.user);
    if(!other) return;
    const p = getProfile(other);
    renderAvatar($("pAv"), p);
    $("pName").textContent = p.name;
    $("pName").style.color = p.color;
    const autogen = /^user_[0-9a-f]{8}$/.test(p.username || "");                  // el nombre de usuario que inventó la base
    $("pUser").textContent = p.username && !autogen ? "@" + p.username : "";
    $("pUser").hidden = !$("pUser").textContent;
    $("pDesc").textContent = p.desc || "Todavía no escribió nada sobre sí.";
    $("pNote").textContent = hasSavedProfile(other)
      ? ""
      : "Todavía no completó su perfil.";
    $("home").hidden = true;
    $("partner").hidden = false;
  };

  $("pBack").addEventListener("click", () => {
    $("partner").hidden = true;
    if(onBack) onBack();
  });
})();
