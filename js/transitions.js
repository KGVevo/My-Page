// Dirección de las transiciones entre pantallas:
// al avanzar (login → menú → sección → detalle) la pantalla entra desde la derecha,
// al volver entra desde la izquierda. Los efectos en sí están en styles.css.
(function(){
  if(typeof MutationObserver === "undefined") return;
  const depth = { login: 0, home: 1, settings: 2, partner: 2, diary: 2, anni: 2, dayview: 3, editor: 4,
                  gustos: 2, glist: 3, gdetail: 4, gform: 5, mail: 2, mailmsg: 3 };
  let last = 0;

  const obs = new MutationObserver(list => {
    for(const m of list){
      const el = m.target;
      if(el.hasAttribute("hidden") || m.oldValue === null) continue;   // solo cuando una pantalla pasa de oculta a visible
      const d = depth[el.id];
      if(d === undefined) continue;
      el.dataset.dir = d < last ? "back" : "fwd";
      last = d;
    }
  });
  document.querySelectorAll("main > section").forEach(s =>
    obs.observe(s, { attributes: true, attributeFilter: ["hidden"], attributeOldValue: true }));
})();
