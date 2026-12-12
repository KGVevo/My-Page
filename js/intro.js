// Intro de inicio de sesión: dos anillos se encuentran, se deshacen en polvo de estrellas que forma
// un corazón (mitad del color de cada uno) y el corazón queda latiendo hasta que la persona toca la
// pantalla. Entonces estalla en chispas y corazoncitos, aparece el saludo y se pasa al menú.
// Toque 1 = estallar · toque 2 (durante el saludo) = ir directo al menú · Esc = saltar todo.
// Se apaga con LOGIN_INTRO = false en config.js.
(function(){
  const TAU = Math.PI * 2;
  // Línea de tiempo (segundos). Hasta "formed" el corazón se arma; después late en bucle hasta el toque.
  const T = { ring: 1.25, formed: 2.55, beat0: 2.55, period: 1.15 };
  // Después del toque (u = segundos desde el toque)
  const B = { greetIn: .55, greetOut: 2.3, reveal: 2.55, end: 3.25 };

  const clamp = (x, a, b) => Math.min(b === undefined ? 1 : b, Math.max(a === undefined ? 0 : a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const inOut = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const bell = (t, c, w) => Math.exp(-Math.pow((t - c) / w, 2));
  const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
  const rgb = c => "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  // Latido "lub-dub" que se repite mientras se espera el toque
  const beat = t => {
    if(t < 2.4) return 1;
    const P = T.period, ph = (((t - T.beat0) % P) + P) % P, amp = smooth(2.4, 2.7, t);
    return 1 + amp * (.07 * (bell(ph, 0, .07) + bell(ph, P, .07)) + .13 * bell(ph, .2, .085));
  };

  // El inicio de sesión espera a la red; para que el navegador deje sonar el audio, el contexto de audio
  // se prepara en el mismo instante del toque en "Entrar" (antes de esperar nada).
  let primedAC = null;
  window.primeLoginAudio = function(){
    if(primedAC || (typeof LOGIN_SOUND !== "undefined" && !LOGIN_SOUND)) return;
    try{
      const AC = window.AudioContext || window.webkitAudioContext;
      if(AC){ primedAC = new AC(); if(primedAC.state === "suspended") primedAC.resume(); }
    }catch(e){ primedAC = null; }
  };

  window.playLoginIntro = function(user, onReveal){
    const forced = typeof FORCE_MOTION !== "undefined" && FORCE_MOTION;                        // config.js: mostrarla aunque el celular pida menos movimiento
    if(!forced && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    const card = document.getElementById("card"), ringsEl = document.getElementById("rings");
    let ov, cv, ctx, hiEl, smallEl, nameEl, hintEl;
    try{
      ov = document.createElement("div"); ov.id = "intro";
      cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); ctx = cv.getContext("2d");
      if(!ctx || typeof Path2D === "undefined") return false;
      hiEl = document.createElement("div"); hiEl.className = "ihi";
      hintEl = document.createElement("div"); hintEl.className = "iskip"; hintEl.textContent = "Tocá para continuar";
      ov.append(cv, hiEl, hintEl);
    }catch(e){ return false; }

    // --- medidas ---
    const W = window.innerWidth, H = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const U = Math.min(W, H), cx = W / 2, cy = H * 0.46;
    const Wh = Math.min(W * 0.62, H * 0.42, 360), hs = Wh / 32, Rr = Wh * 0.28, sc = clamp(U / 390, .8, 1.5);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ov.style.setProperty("--cy", cy + "px");

    // --- colores: el corazón toma el color de cada uno ---
    const prof = getProfile(user), pa = getProfile(USERS[0]), pb = getProfile(USERS[1] || USERS[0]);
    const cA = hex2rgb(pa.color), cB = hex2rgb(pb.color), WHITE = [255, 255, 255];
    const RING = [[184, 164, 255], [255, 158, 196]];            // lila y rosa de los anillos
    const rgba = (c, a) => "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")";

    // --- anillos: salen de donde están los del login y se juntan en el centro ---
    const rc = ringsEl.getBoundingClientRect();
    const rw = rc.width || 150, r0 = 30 / 150 * rw, sw0 = 4 / 150 * rw;
    const ringStart = [{ x: rc.left + 42 / 150 * rw, y: rc.top + rc.height / 2 }, { x: rc.left + 108 / 150 * rw, y: rc.top + rc.height / 2 }];
    const ringEnd = [{ x: cx - Rr * .55, y: cy }, { x: cx + Rr * .55, y: cy }];
    const RING_GRAD = [["#C9B8FF", "#8F74F0"], ["#FFB3D1", "#FF7FAE"]];

    // --- forma del corazón: puntos repartidos parejo en el borde y en el relleno ---
    const POLY = [];
    for(let i = 0; i < 240; i++){ const a = i / 240 * TAU; POLY.push([16 * Math.pow(Math.sin(a), 3), 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)]); }
    const CUM = [0];
    for(let i = 1; i <= POLY.length; i++){ const p = POLY[i % POLY.length], q = POLY[i - 1]; CUM.push(CUM[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
    function inside(x, y){
      let c = false;
      for(let i = 0, j = POLY.length - 1; i < POLY.length; j = i++){
        const a = POLY[i], b = POLY[j];
        if((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
      }
      return c;
    }
    function outlinePoint(){
      const d = Math.random() * CUM[CUM.length - 1];
      let i = 1; while(i < CUM.length - 1 && CUM[i] < d) i++;
      const f = (d - CUM[i - 1]) / (CUM[i] - CUM[i - 1] || 1), p = POLY[i - 1], q = POLY[i % POLY.length];
      return [lerp(p[0], q[0], f), lerp(p[1], q[1], f)];
    }

    // --- partículas ---
    const N = Math.round(clamp(W * H / 620, 420, 900));
    const parts = [];
    for(let i = 0; i < N; i++){
      const dust = i >= N * .72, k = dust ? (Math.random() < .5 ? 0 : 1) : i % 2, side = k ? 1 : -1;
      let hx, hy;
      do{                                                       // punto del corazón, en la mitad que le toca
        if(Math.random() < .4){ const q = outlinePoint(); hx = q[0]; hy = q[1]; }
        else { do{ hx = (Math.random() * 2 - 1) * 16; hy = -17 + Math.random() * 29; }while(!inside(hx, hy)); }
      }while(hx * side < 0);
      const tx = cx + hx * hs, ty = cy - (hy + 2.5) * hs;
      let sx, sy;
      const a = Math.random() * TAU;
      if(!dust){ sx = ringEnd[k].x + Math.cos(a) * Rr; sy = ringEnd[k].y + Math.sin(a) * Rr; }
      else { const d = Math.max(W, H) * (.6 + Math.random() * .35); sx = cx + Math.cos(a) * d; sy = cy + Math.sin(a) * d; }
      const dx = tx - sx, dy = ty - sy, len = Math.hypot(dx, dy) || 1;
      const u = clamp((hx / 16 + 1) / 2), tc = mix(mix(cA, cB, smooth(.38, .62, u)), WHITE, .18);
      const sc0 = dust ? [235, 228, 255] : RING[k], ux = (tx - cx) || 1, uy = ty - cy, ul = Math.hypot(ux, uy) || 1, sp = (150 + Math.random() * 330) * sc;
      parts.push({
        sx, sy, tx, ty, t0: dust ? 1.3 + Math.random() * .4 : T.ring + Math.random() * .25, dur: .75 + Math.random() * .3,
        sw: (Math.random() < .5 ? -1 : 1) * (.12 + Math.random() * .28) * len, px: -dy / len, py: dx / len,
        size: (.9 + Math.random() * 1.5) * sc, ph: Math.random() * TAU,
        cs: rgb(sc0), cm: rgb(mix(sc0, tc, .5)), ct: rgb(tc),
        vx: ux / ul * sp + (Math.random() - .5) * 70, vy: uy / ul * sp + (Math.random() - .5) * 70 - 40 * sc,
        mini: Math.random() < .18, rot: (Math.random() - .5) * 3
      });
    }
    const HEART = new Path2D();                                 // corazoncito para el estallido
    for(let i = 0; i <= 40; i++){
      const a = i / 40 * TAU, x = Math.pow(Math.sin(a), 3), y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16;
      i ? HEART.lineTo(x, y) : HEART.moveTo(x, y);
    }
    HEART.closePath();

    // --- estado ---
    let stride = 1, tc = null, pending = false;       // tc = momento del toque que hace estallar el corazón

    // --- sonido: todo sintetizado con Web Audio (sin archivos). Se crea acá porque el inicio de sesión es un gesto de la persona ---
    let ac = null, comp = null, noiseBuf = null, muted = false, beatCursor = 0, sndBtn = null;
    try{ muted = localStorage.getItem("nuestro-sonido") === "off"; }catch(e){}
    if(typeof LOGIN_SOUND === "undefined" || LOGIN_SOUND){
      try{
        const AC = window.AudioContext || window.webkitAudioContext;
        if(AC){
          ac = primedAC || new AC(); primedAC = null;
          comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
          noiseBuf = ac.createBuffer(1, Math.round(ac.sampleRate * .6), ac.sampleRate);
          const d = noiseBuf.getChannelData(0); for(let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
          if(ac.state === "suspended") ac.resume();
        }
      }catch(e){ ac = null; }
    }
    // Golpe grave. Lleva armónicos y un "soplo" para que también se escuche en parlantes chicos de celular.
    function thump(f0, f1, vol, dur){
      const t = ac.currentTime, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), g2 = ac.createGain(), lp = ac.createBiquadFilter();
      o.type = "sine"; o2.type = "triangle";
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .8);
      o2.frequency.setValueAtTime(f0 * 2, t); o2.frequency.exponentialRampToValueAtTime(f1 * 2, t + dur * .8);
      g2.gain.value = .35; lp.type = "lowpass"; lp.frequency.value = 520;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(comp);
      o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05);
      const n = ac.createBufferSource(), ng = ac.createGain(), nf = ac.createBiquadFilter();
      n.buffer = noiseBuf; nf.type = "lowpass"; nf.frequency.value = 260;
      ng.gain.setValueAtTime(vol * .5, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .07);
      n.connect(nf); nf.connect(ng); ng.connect(comp); n.start(t); n.stop(t + .09);
    }
    function playBoom(){                                         // estallido: golpe, ráfaga de aire y destellos agudos
      if(!ac || muted) return;
      try{
        const t = ac.currentTime;
        thump(105, 36, 1, .7);
        const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
        n.buffer = noiseBuf; bp.type = "bandpass"; bp.Q.value = .8;
        bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(3200, t + .5);
        g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .06); g.gain.exponentialRampToValueAtTime(.0001, t + .55);
        n.connect(bp); bp.connect(g); g.connect(comp); n.start(t); n.stop(t + .6);
        for(let i = 0; i < 7; i++){
          const o = ac.createOscillator(), og = ac.createGain(), st = t + .04 + Math.random() * .55;
          o.type = "sine"; o.frequency.value = 1300 + Math.random() * 1900;
          og.gain.setValueAtTime(.0001, st); og.gain.exponentialRampToValueAtTime(.07, st + .01); og.gain.exponentialRampToValueAtTime(.0001, st + .4);
          o.connect(og); og.connect(comp); o.start(st); o.stop(st + .45);
        }
      }catch(e){}
    }
    function beatSounds(t){                                      // un "lub" y un "dub" por cada latido del dibujo
      const limit = tc === null ? t : tc;
      for(;;){
        const et = T.beat0 + Math.floor(beatCursor / 2) * T.period + (beatCursor % 2 ? .2 : 0);
        if(et > limit) break;
        if(limit - et < .25 && ac && !muted){ try{ beatCursor % 2 ? thump(130, 56, .62, .2) : thump(150, 62, .9, .22); }catch(e){} }
        beatCursor++;
      }
    }
    if(ac){                                                      // botón para silenciar
      sndBtn = document.createElement("button"); sndBtn.type = "button"; sndBtn.className = "isnd"; sndBtn.textContent = "♪";
      const paint = () => { sndBtn.classList.toggle("off", muted); sndBtn.setAttribute("aria-label", muted ? "Activar sonido" : "Silenciar sonido"); };
      paint();
      sndBtn.addEventListener("pointerdown", e => e.stopPropagation());        // no cuenta como toque para estallar el corazón
      sndBtn.addEventListener("click", e => {
        e.stopPropagation(); muted = !muted; paint();
        try{ localStorage.setItem("nuestro-sonido", muted ? "off" : "on"); }catch(_){}
        if(!muted && ac.state === "suspended") ac.resume();
      });
      ov.append(sndBtn);
    }

    // --- dibujo ---
    function drawRings(t){
      if(t > 1.5) return;
      const alpha = 1 - smooth(1.2, 1.45, t), e = inOut(clamp((t - .1) / (T.ring - .2)));
      for(let k = 0; k < 2; k++){
        const x = lerp(ringStart[k].x, ringEnd[k].x, e), y = lerp(ringStart[k].y, ringEnd[k].y, e) + (k ? 1 : -1) * Math.sin(Math.PI * e) * U * .05;
        const r = lerp(r0, Rr, e), w = lerp(sw0, 5, e);
        ctx.save(); ctx.globalAlpha = alpha; ctx.lineWidth = w;
        const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, RING_GRAD[k][0]); g.addColorStop(1, RING_GRAD[k][1]);
        ctx.strokeStyle = g; ctx.shadowColor = rgba(RING[k], .9); ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
        ctx.shadowBlur = 0; ctx.lineCap = "round"; ctx.lineWidth = w * 1.3;              // destello que recorre el anillo
        ctx.globalAlpha = alpha * smooth(.15, .5, t) * .9; ctx.strokeStyle = "rgba(255,255,255,.95)";
        const an = t * 4.2 + k * Math.PI; ctx.beginPath(); ctx.arc(x, y, r, an, an + .9); ctx.stroke();
        ctx.restore();
      }
      const ga = smooth(.9, 1.25, t) * .6 * (1 - smooth(1.3, 1.5, t));                   // brillo donde se cruzan
      if(ga > 0){
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rr * .9);
        g.addColorStop(0, "rgba(255,225,245," + ga.toFixed(3) + ")"); g.addColorStop(1, "rgba(255,225,245,0)");
        ctx.fillStyle = g; ctx.fillRect(cx - Rr, cy - Rr, Rr * 2, Rr * 2);
      }
      const sp = bell(t, 1.38, .09) * .9;                                               // chispazo
      if(sp > .01){
        const R = Rr * (.4 + 1.3 * smooth(1.25, 1.55, t)), g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
        g.addColorStop(0, "rgba(255,245,252," + sp.toFixed(3) + ")"); g.addColorStop(1, "rgba(255,190,235,0)");
        ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }
    }

    function drawHeartGlow(t, u){
      const a = smooth(1.6, 2.6, t) * (1 - smooth(0, .35, u));
      if(a <= 0) return;
      const R = Wh * .8 * (1 + (beat(tc === null ? t : tc) - 1) * 1.5);                     // el resplandor late con el corazón
      [[cA, -.2], [cB, .2]].forEach(([c, dx]) => {
        const x = cx + dx * Wh, g = ctx.createRadialGradient(x, cy, 0, x, cy, R);
        g.addColorStop(0, rgba(c, .34 * a)); g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g; ctx.fillRect(x - R, cy - R, R * 2, R * 2);
      });
    }

    function drawRipples(t){                                    // una onda de luz con cada "dub" del latido
      const first = T.beat0 + .2, last = tc === null ? Infinity : tc, n = Math.floor((t - first) / T.period);
      for(let j = Math.max(0, n - 1); j <= n; j++){
        const d = first + j * T.period;
        if(d > last) break;
        const k = (t - d) / .7;
        if(k <= 0 || k >= 1) continue;
        ctx.strokeStyle = "rgba(255,214,240," + (.5 * (1 - k)).toFixed(3) + ")"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, Wh * (.5 + .6 * (1 - Math.pow(1 - k, 3))), 0, TAU); ctx.stroke();
      }
    }

    function drawParticles(t, u){
      const s = beat(tc === null ? t : tc), burst = u > 0, fade = burst ? 1 - smooth(.3, 1.7, u) : 1;
      if(fade <= 0) return;
      const ek = burst ? (1 - Math.exp(-2 * u)) / 2 : 0, grow = burst ? 1 + .5 * Math.min(1, u * 2) : 1;
      let last = "";
      for(let i = 0; i < parts.length; i++){
        if(stride === 2 && (i & 2)) continue;                    // con poca potencia se dibuja la mitad, pero de las dos mitades del corazón (0,1,4,5,8,9…)
        const p = parts[i], ap = smooth(p.t0 - .02, p.t0 + .1, t);
        if(ap <= 0) continue;
        const e = inOut(clamp((t - p.t0) / p.dur));
        let x = p.sx + (p.tx - p.sx) * e, y = p.sy + (p.ty - p.sy) * e;
        const sw = Math.sin(Math.PI * e) * p.sw; x += p.px * sw; y += p.py * sw;        // vuelo en espiral
        const hx = cx + (x - cx) * s, hy = cy + (y - cy) * s;                             // latido
        x += (hx - x) * e; y += (hy - y) * e;
        if(e > .9 && !burst){ x += Math.sin(t * 3 + p.ph) * .8; y += Math.cos(t * 2.6 + p.ph) * .8; }
        const a = ap * (.7 + .3 * Math.sin(t * 5 + p.ph)) * fade;
        if(burst){ x += p.vx * ek; y += p.vy * ek - 26 * u; }                             // estalla hacia afuera y flota
        const col = e < .33 ? p.cs : e < .66 ? p.cm : p.ct;
        if(col !== last){ ctx.fillStyle = col; last = col; }
        ctx.globalAlpha = a;
        if(burst && p.mini){
          ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot * u); const z = p.size * 2.4 * grow; ctx.scale(z, z); ctx.fill(HEART); ctx.restore();
        } else {
          ctx.beginPath(); ctx.arc(x, y, p.size * grow, 0, TAU); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    function drawBurst(t, u){                                   // onda expansiva y resplandor del estallido
      if(u <= 0 || u > 1.2) return;
      const k = u / .8;
      if(k < 1){
        ctx.strokeStyle = "rgba(255,226,244," + (.65 * (1 - k)).toFixed(3) + ")"; ctx.lineWidth = 1 + 2.5 * (1 - k);
        ctx.beginPath(); ctx.arc(cx, cy, Wh * (.45 + 1.3 * (1 - Math.pow(1 - k, 3))), 0, TAU); ctx.stroke();
      }
      const a = .6 * bell(u, .1, .17);
      if(a > .01){
        const R = Math.max(W, H) * (.1 + .75 * smooth(0, .5, u)), g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
        g.addColorStop(0, "rgba(255,240,250," + a.toFixed(3) + ")"); g.addColorStop(.5, "rgba(230,190,255," + (a * .5).toFixed(3) + ")"); g.addColorStop(1, "rgba(200,170,255,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
    }

    // saludo: aparece desenfocado y se enfoca; al final se disuelve hacia el menú
    smallEl = Object.assign(document.createElement("small"), { textContent: "Hola," });
    nameEl = Object.assign(document.createElement("span"), { textContent: prof.name });
    nameEl.style.color = lighten(prof.color, .55);
    nameEl.style.textShadow = "0 1px 3px rgba(30,10,60,.95), 0 0 16px rgba(30,10,60,.7), 0 0 30px " + prof.color;
    smallEl.style.opacity = nameEl.style.opacity = "0";
    hiEl.append(smallEl, nameEl);
    function updateGreeting(t, u){
      const out = smooth(B.greetOut, B.reveal + .15, u);
      const aS = smooth(B.greetIn, B.greetIn + .5, u), aN = smooth(B.greetIn + .2, B.greetIn + .75, u);
      smallEl.style.opacity = (aS * (1 - out)).toFixed(3); smallEl.style.filter = "blur(" + ((1 - aS) * 9 + out * 9).toFixed(1) + "px)";
      nameEl.style.opacity = (aN * (1 - out)).toFixed(3); nameEl.style.filter = "blur(" + ((1 - aN) * 12 + out * 10).toFixed(1) + "px)";
      hiEl.style.transform = "translate(-50%,-50%) scale(" + (1.14 - .14 * aN + .06 * out).toFixed(3) + ")";
      hintEl.style.opacity = (.6 * smooth(1.2, 1.7, t) * (.65 + .35 * Math.sin(t * 3.4)) * (1 - smooth(0, .2, u))).toFixed(3);
    }

    function drawGreetGlow(u){                                  // luz suave del color de la persona detrás del saludo
      const a = smooth(B.greetIn, B.greetIn + .6, u) * (1 - smooth(B.greetOut, B.reveal + .15, u)) * .3;
      if(a <= .005) return;
      const R = Wh * (.85 + .06 * Math.sin(u * 2.4)), c = hex2rgb(prof.color), g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    }

    function draw(t){
      const u = tc === null ? -1 : t - tc;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
      const dim = .6 * smooth(0, .7, t) * (1 - smooth(B.reveal, B.end, u));
      ctx.fillStyle = "rgba(7,5,22," + dim.toFixed(3) + ")"; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";
      drawRings(t); drawHeartGlow(t, u); drawRipples(t); drawParticles(t, u); drawGreetGlow(u);
      ctx.globalCompositeOperation = "source-over"; drawBurst(t, u); updateGreeting(t, u);
    }

    // --- control: arranque, toques, revelado y limpieza ---
    let raf = 0, t0 = null, revealed = false, finished = false, lastNow = 0, frames = 0, slow = 0;
    function reveal(){
      if(revealed) return; revealed = true;
      card.classList.add("reveal");
      try{ onReveal(); }
      finally{ ringsEl.style.visibility = ""; card.classList.remove("introing"); setTimeout(() => card.classList.remove("reveal"), 1100); }
    }
    function finish(){
      if(finished) return; finished = true;
      cancelAnimationFrame(raf); reveal();
      window.removeEventListener("keydown", onKey); ov.remove();
      if(ac) setTimeout(() => { try{ ac.close(); }catch(e){} }, 1500);
    }
    function toMenu(){                                          // ir directo al menú con un fundido corto
      if(finished) return;
      cancelAnimationFrame(raf); reveal();
      ov.style.transition = "opacity .35s ease"; ov.style.opacity = "0";
      setTimeout(finish, 380);
    }
    function onTap(){
      if(finished) return;
      if(tc === null) pending = true;                           // 1.er toque: el corazón estalla (apenas termine de formarse)
      else toMenu();                                            // 2.º toque, durante el saludo: directo al menú
    }
    function onKey(ev){
      if(sndBtn && ev.target === sndBtn && ev.key !== "Escape") return;           // el botón de sonido se maneja solo
      if(ev.key === "Escape"){ ev.preventDefault(); toMenu(); }
      else if(ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); onTap(); }
    }
    function frame(now){
      if(t0 === null) t0 = now;
      const t = (now - t0) / 1000;
      if(pending && tc === null && t >= T.formed){
        tc = t; pending = false;
        try{ if(navigator.vibrate && !muted) navigator.vibrate(25); }catch(e){}
        playBoom();
      }
      if(lastNow && t > 1.3 && ++frames > 12 && (slow += (now - lastNow > 45 ? 1 : 0)) > 12) stride = 2;      // si va lento, menos partículas
      lastNow = now;
      beatSounds(t);
      draw(t);
      if(tc !== null){
        const u = t - tc;
        if(u >= B.reveal) reveal();
        if(u >= B.end) return finish();
      }
      raf = requestAnimationFrame(frame);
    }

    ringsEl.style.visibility = "hidden";           // los anillos del login pasan a dibujarse en el lienzo
    card.classList.add("introing");
    document.body.append(ov);
    ov.addEventListener("pointerdown", onTap);
    window.addEventListener("keydown", onKey);
    raf = requestAnimationFrame(frame);
    return true;
  };
})();
