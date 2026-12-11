// Aniversarios: tiempo juntos (días / meses / años) y cuenta regresiva al próximo mesiversario.
// La fecha de inicio está en config.js (ANNIVERSARY).
(function(){
  const $ = id => document.getElementById(id);
  const MONTHS = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const DAYS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
  const A = ANNIVERSARY, C = 2 * Math.PI * 96;           // largo del círculo de progreso
  let timer = null, onBack = null;

  function pad(n){ return String(n).padStart(2, "0"); }
  function dim(y, m1){ return new Date(y, m1, 0).getDate(); }   // días del mes m1 (1 a 12)
  const plural = (n, one, many) => n === 1 ? one : many;

  // El mesiversario de cualquier mes (m0 puede pasarse de rango: 12 = enero del año siguiente)
  function mesi(y, m0){
    const f = new Date(y, m0, 1);
    return new Date(f.getFullYear(), f.getMonth(), Math.min(A.day, dim(f.getFullYear(), f.getMonth() + 1)));
  }

  // Años, meses y días completos desde el inicio hasta hoy
  function elapsed(now){
    let y = now.getFullYear() - A.year, m = now.getMonth() + 1 - A.month, d = now.getDate() - A.day;
    if(d < 0){ m--; d += dim(now.getFullYear(), now.getMonth()); }   // pide prestado el mes anterior
    if(m < 0){ y--; m += 12; }
    return y < 0 ? { y: 0, m: 0, d: 0 } : { y, m, d };
  }

  function tick(){
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const e = elapsed(now);
    const total = Math.max(0, Math.round((today - new Date(A.year, A.month - 1, A.day)) / 864e5));

    $("aD").textContent = pad(e.d); $("aDl").textContent = plural(e.d, "día", "días");
    $("aM").textContent = pad(e.m); $("aMl").textContent = plural(e.m, "mes", "meses");
    $("aY").textContent = String(e.y); $("aYl").textContent = plural(e.y, "año", "años");
    $("aSub").textContent = "Desde el " + A.day + " de " + MONTHS[A.month - 1] + " de " + A.year +
      " · " + total.toLocaleString("es-AR") + " " + plural(total, "día", "días") + " en total";

    // Próximo mesiversario: el primero que cae después de hoy
    const thisOne = mesi(now.getFullYear(), now.getMonth());
    const isToday = thisOne.getTime() === today.getTime();
    const next = thisOne > today ? thisOne : mesi(now.getFullYear(), now.getMonth() + 1);
    const prev = mesi(next.getFullYear(), next.getMonth() - 1);
    const n = (next.getFullYear() - A.year) * 12 + (next.getMonth() + 1 - A.month);

    const diff = Math.max(0, next - now);
    const days = Math.floor(diff / 864e5);
    $("aLeft").textContent = String(days); $("aLeftL").textContent = plural(days, "día", "días");
    $("aH").textContent = pad(Math.floor(diff % 864e5 / 36e5));
    $("aMi").textContent = pad(Math.floor(diff % 36e5 / 6e4));
    $("aS").textContent = pad(Math.floor(diff % 6e4 / 1e3));

    const f = Math.min(1, Math.max(0, (now - prev) / (next - prev)));    // cuánto del mes ya pasó
    $("aPrg").style.strokeDasharray = String(C);
    $("aPrg").style.strokeDashoffset = String(C * (1 - f));

    $("aTitle").textContent = n % 12 === 0
      ? "Aniversario de " + (n / 12) + " " + plural(n / 12, "año", "años")
      : "Mesiversario n.º " + n;
    $("aDate").textContent = "Será el " + DAYS[next.getDay()] + " " + next.getDate() + " de " + MONTHS[next.getMonth()] + " de " + next.getFullYear();

    const nToday = (thisOne.getFullYear() - A.year) * 12 + (thisOne.getMonth() + 1 - A.month);
    const celebrate = isToday && nToday > 0;
    $("aParty").hidden = !celebrate;
    if(celebrate) $("aParty").textContent = nToday % 12 === 0
      ? "¡Hoy cumplimos " + (nToday / 12) + " " + plural(nToday / 12, "año", "años") + " juntos! ♥"
      : "¡Hoy cumplimos " + nToday + " " + plural(nToday, "mes", "meses") + " juntos! ♥";
  }

  // Se llama desde app.js al tocar "Aniversarios"
  window.openAnniversary = function(back){
    onBack = back;
    clearInterval(timer);
    tick();
    timer = setInterval(tick, 1000);
    $("home").hidden = true;
    $("anni").hidden = false;
  };

  $("aBack").addEventListener("click", () => {
    clearInterval(timer);
    $("anni").hidden = true;
    if(onBack) onBack();
  });
})();
