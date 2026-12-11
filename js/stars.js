// Cielo estrellado de fondo: estrellas que titilan y alguna estrella fugaz.
(function(){
  const cv = document.getElementById("stars");
  if(!cv) return;
  const ctx = cv.getContext("2d");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches && !(typeof FORCE_MOTION !== "undefined" && FORCE_MOTION);
  let w, h, dpr, stars = [], shoot = null, nextShoot = 4000;

  function resize(){
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(220, (w * h) / 6500));
    stars = Array.from({length: n}, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: Math.random() * 1.3 + 0.3,
      p: Math.random() * Math.PI * 2,
      s: Math.random() * 1.4 + 0.4,
      warm: Math.random() < 0.25
    }));
    if(still) draw(0);
  }

  function draw(t){
    ctx.clearRect(0, 0, w, h);
    for(const s of stars){
      const a = still ? 0.8 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / 1000 * s.s + s.p));
      ctx.globalAlpha = a;
      ctx.fillStyle = s.warm ? "#FFD6E8" : "#EDE6FF";
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fill();
    }
    if(shoot){
      const k = (t - shoot.t0) / 900;
      if(k >= 1){ shoot = null; }
      else {
        const x = shoot.x + shoot.dx * k, y = shoot.y + shoot.dy * k;
        const g = ctx.createLinearGradient(x, y, x - shoot.dx * .18, y - shoot.dy * .18);
        g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = g; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - shoot.dx * .18, y - shoot.dy * .18); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function loop(t){
    if(!shoot && t > nextShoot){
      shoot = { t0: t, x: Math.random() * w * .7, y: Math.random() * h * .4, dx: w * .35, dy: h * .2 };
      nextShoot = t + 7000 + Math.random() * 8000;
    }
    draw(t);
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  resize();
  if(!still) requestAnimationFrame(loop);
})();
