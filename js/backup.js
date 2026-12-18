// Copia de seguridad: baja un zip con los perfiles, el diario, las críticas y todas las imágenes.
// Solo la ve la cuenta que tiene el id ADMIN (config.js), desde Ajustes. Todo se arma en el navegador.
(function(){
  // --- zip sin compresión (las fotos ya vienen comprimidas, así no hace falta ninguna librería) ---
  const CRC = (function(){
    const t = new Uint32Array(256);
    for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b){ let c = 0xFFFFFFFF; for(let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function makeZip(files){                                       // files: [{ name, data: Uint8Array }]
    const enc = new TextEncoder(), parts = [], central = [], d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let offset = 0;
    for(const f of files){
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
      ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    }
    let csize = 0; for(const c of central) csize += c.length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
    end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: "application/zip" });
  }

  // --- datos ---
  async function fetchAll(table, order){                         // Supabase devuelve como mucho 1000 filas por pedido: se pide por tandas
    const out = [], step = 1000;
    for(let from = 0; ; from += step){
      let q = db.from(table).select("*");
      for(const o of order) q = q.order(o);
      const res = await q.range(from, from + step - 1);
      if(res.error) throw res.error;
      out.push.apply(out, res.data || []);
      if(!res.data || res.data.length < step) break;
    }
    return out;
  }
  function nameOf(id){ const u = USERS.find(x => x.user === id); return u ? getProfile(u).name : id; }
  function ext(path){ const m = /\.([a-z0-9]{3,4})(?:\?|$)/i.exec(path); return m ? "." + m[1].toLowerCase() : ".jpg"; }
  async function getImage(url){
    const r = await fetch(url);
    if(!r.ok) throw new Error("HTTP " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }

  // Arma y descarga la copia. progress(texto) avisa cómo va. Devuelve { summary }.
  window.makeBackup = async function(progress){
    if(!currentUser || currentUser.user !== ADMIN) throw new Error("Esta opción es solo para la cuenta administradora.");
    const enc = new TextEncoder(), say = progress || function(){};
    const text = (name, s) => ({ name, data: enc.encode(s) });
    const files = [];

    say("Leyendo perfiles, diario y críticas…");
    const profiles = await fetchAll("profiles", ["user_id"]);
    const claims = await fetchAll("claims", ["claimed_date", "created_at", "id"]);
    const tastes = await fetchAll("tastes", ["created_at", "id"]);
    let comments = []; const notes = [];
    try{ comments = await fetchAll("taste_comments", ["created_at", "id"]); }
    catch(e){ notes.push("No se pudieron leer los comentarios: " + errText(e)); }
    let threads = [];
    try{ threads = await fetchAll("taste_thread_msgs", ["created_at", "id"]); }
    catch(e){ notes.push("No se pudieron leer los hilos: " + errText(e)); }
    let reactions = [];
    try{ reactions = await fetchAll("taste_thread_reactions", ["created_at", "id"]); }
    catch(e){ notes.push("No se pudieron leer las reacciones: " + errText(e)); }

    // Datos tal cual están en Supabase
    files.push(text("datos/perfiles.json", JSON.stringify(profiles, null, 2)));
    files.push(text("datos/diario.json", JSON.stringify(claims, null, 2)));
    files.push(text("datos/criticas.json", JSON.stringify(tastes, null, 2)));
    files.push(text("datos/comentarios.json", JSON.stringify(comments, null, 2)));
    files.push(text("datos/hilos.json", JSON.stringify(threads, null, 2)));
    files.push(text("datos/reacciones.json", JSON.stringify(reactions, null, 2)));

    // Versiones para leer
    let diario = "NUESTRO DIARIO\n\n";
    for(const c of claims) diario += "── " + c.claimed_date + " · " + nameOf(c.user_id) + " ──\n" + (c.entry_text || "") + "\n\n";
    files.push(text("diario.txt", diario));

    let crit = "NUESTRAS CRÍTICAS\n\n";
    const sorted = tastes.slice().sort((a, b) => (a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : Date.parse(a.created_at) - Date.parse(b.created_at)));
    for(const t of sorted){
      crit += t.title + " (" + t.cat + ") · " + String(t.stars).replace(".", ",") + " de 5 · " + nameOf(t.user_id) + " · " + String(t.created_at).slice(0, 10) + "\n" +
              (t.review || "") + "\n[portada: imagenes/portadas/" + t.id + ext(t.cover_path || "") + "]\n";
      for(const c of comments){
        if(c.taste_id !== t.id) continue;
        crit += "  ↳ " + nameOf(c.user_id) + " (" + String(c.created_at).slice(0, 10) + "): " + (c.body || "").replace(/\n/g, "\n     ") + "\n";
        for(const m of threads) if(m.comment_id === c.id) crit += "      · " + nameOf(m.user_id) + " (" + String(m.created_at).slice(0, 10) + "): " + (m.body || "").replace(/\n/g, "\n        ") +
          (function(){ const rs = reactions.filter(r => r.msg_id === m.id).map(r => r.emoji + " " + nameOf(r.user_id)); return rs.length ? "   [" + rs.join(", ") + "]" : ""; })() + "\n";
      }
      crit += "\n";
    }
    files.push(text("criticas.txt", crit));

    // Imágenes: avatares y portadas (de a 4 a la vez)
    const jobs = [];
    for(const p of profiles) if(p.avatar_url) jobs.push({ name: "imagenes/avatares/" + p.user_id + ext(p.avatar_url), url: p.avatar_url });
    for(const t of tastes) if(t.cover_path) jobs.push({ name: "imagenes/portadas/" + t.id + ext(t.cover_path), url: db.storage.from("covers").getPublicUrl(t.cover_path).data.publicUrl });
    let next = 0, done = 0; const errors = [];
    async function worker(){
      while(next < jobs.length){
        const j = jobs[next++];
        try{ files.push({ name: j.name, data: await getImage(j.url) }); }
        catch(e){ errors.push(j.name + ": " + errText(e)); }
        say("Descargando imágenes " + (++done) + " de " + jobs.length + "…");
      }
    }
    if(jobs.length) say("Descargando imágenes 0 de " + jobs.length + "…");
    await Promise.all([worker(), worker(), worker(), worker()]);

    const now = new Date(), stamp = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    const summary = claims.length + " entradas, " + tastes.length + " críticas, " + comments.length + " comentarios, " + threads.length + " mensajes de hilos, " + (jobs.length - errors.length) + " imágenes";
    files.unshift(text("LEEME.txt",
      "Copia de seguridad de Nuestro lugar\nHecha el " + now.toLocaleString("es-AR") + "\n\nContiene: " + summary + ".\n\n" +
      "datos/  → las tablas tal cual están en Supabase (JSON).\n" +
      "diario.txt y criticas.txt  → lo mismo, para leer (con los comentarios y los hilos).\n" +
      "imagenes/  → fotos de perfil y portadas.\n" +
      (notes.length ? "\n" + notes.join("\n") + "\n" : "") +
      (errors.length ? "\nNo se pudieron bajar " + errors.length + " imágenes:\n" + errors.join("\n") + "\n" : "")));

    say("Armando el archivo…");
    const blob = makeZip(files);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "nuestro-lugar-copia-" + stamp + ".zip";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return { summary: summary + (errors.length ? " (" + errors.length + " imágenes con error, mirá LEEME.txt)" : "") };
  };
})();
