// Perfil de cada usuario (nombre, descripción, símbolo y foto).
// Por ahora se guarda en el navegador (localStorage), separado por usuario.
const SYMBOLS = ["☾", "✦", "❀", "★", "♥", "☀"];
const COLORS = [
  { n: "Lila",    c: "#B8A4FF" }, { n: "Rosa",   c: "#FF9EC4" }, { n: "Coral",   c: "#FF8A6B" },
  { n: "Ámbar",   c: "#FFC86B" }, { n: "Menta",  c: "#7EE8C0" }, { n: "Celeste", c: "#7CC4FF" },
  { n: "Violeta", c: "#9B6BFF" }, { n: "Fucsia", c: "#F06BFF" }
];
const HEX = /^#[0-9a-f]{6}$/i;

// Luminancia (0 = negro, 1 = blanco) para saber si un color es claro u oscuro
function lum(hex){
  const f = i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
}
// Si el color es muy oscuro no se leería sobre el fondo: lo aclaramos
function fixColor(hex){
  if(!HEX.test(hex)) return COLORS[0].c;
  let h = hex.toUpperCase();
  for(let i = 0; i < 12 && lum(h) < 0.2; i++){
    let o = "#";
    for(let k = 1; k < 7; k += 2) o += Math.round(parseInt(h.slice(k, k + 2), 16) * 0.85 + 255 * 0.15).toString(16).padStart(2, "0");
    h = o.toUpperCase();
  }
  return h;
}
// Mezcla un color con blanco (t = 0 igual, 1 blanco)
function lighten(hex, t){
  let o = "#";
  for(let k = 1; k < 7; k += 2) o += Math.round(parseInt(hex.slice(k, k + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, "0");
  return o.toUpperCase();
}
// Color de texto (oscuro o claro) que mejor se lee sobre uno o varios colores
function readableText(list){
  const DARK = "#1A1033", WHITE = "#FFFFFF";
  const ct = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const worst = t => Math.min(...list.map(c => ct(lum(c), lum(t))));
  return worst(DARK) >= worst(WHITE) ? DARK : WHITE;
}

function defaultProfile(u){
  return { name: u.name, desc: u.desc || "", avatar: u.avatar || u.name.charAt(0).toUpperCase(), photo: "", color: fixColor(u.color || COLORS[0].c), username: "" };
}

// Perfiles en la nube (tabla "profiles"). Se leen una vez al entrar y quedan en memoria,
// así el resto de la página los consulta al instante con getProfile().
const PROFILES = {};                        // id de cuenta -> fila de profiles

function getProfile(u){
  const base = defaultProfile(u), r = PROFILES[u.user];
  if(r){
    if(r.display_name) base.name = r.display_name;
    if(r.bio != null) base.desc = r.bio;
    if(r.avatar_url) base.photo = r.avatar_url;
    if(r.name_color && HEX.test(r.name_color)) base.color = r.name_color;
    if(r.avatar_symbol) base.avatar = r.avatar_symbol;
    base.username = r.username || "";
  }
  base.color = fixColor(base.color);
  return base;
}

async function loadProfiles(){
  const res = await db.from("profiles").select("*").in("user_id", USERS.map(u => u.user));
  if(res.error) throw res.error;
  for(const k of Object.keys(PROFILES)) delete PROFILES[k];
  for(const r of res.data || []) PROFILES[r.user_id] = r;
}

// ¿Ya completó algo de su perfil?
function hasSavedProfile(u){
  const r = PROFILES[u.user];
  return !!(r && (r.display_name || r.bio || r.avatar_url));
}

function dataUrlToBlob(d){
  const parts = d.split(","), mime = /data:([^;]+)/.exec(parts[0])[1], bin = atob(parts[1]), arr = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

// Borra la foto anterior del bucket (solo dentro de la carpeta propia). Si falla no pasa nada.
function removeOldAvatar(u, url){
  try{
    const i = url.indexOf("/avatars/");
    if(i < 0) return;
    const path = decodeURIComponent(url.slice(i + 9).split("?")[0]);
    if(path.indexOf(u.user + "/") === 0) db.storage.from("avatars").remove([path]);
  }catch(e){}
}

// Guarda el perfil: sube la foto nueva (si hay) al bucket "avatars" y actualiza la fila.
// Devuelve { ok: true } o { ok: false, msg }.
async function saveProfile(u, p){
  try{
    let url = p.photo || null;
    const old = PROFILES[u.user] && PROFILES[u.user].avatar_url;
    if(url && url.indexOf("data:") === 0){
      const path = u.user + "/avatar-" + Date.now() + ".jpg";
      const up = await db.storage.from("avatars").upload(path, dataUrlToBlob(url), { contentType: "image/jpeg", cacheControl: "31536000" });
      if(up.error) throw up.error;
      url = db.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      p.photo = url;            // si el guardado de abajo falla, un reintento reutiliza esta foto en vez de subirla otra vez
    }
    const fields = { display_name: p.name, bio: p.desc, avatar_url: url, name_color: p.color, avatar_symbol: p.avatar };
    const res = PROFILES[u.user]
      ? await db.from("profiles").update(fields).eq("user_id", u.user).select().single()
      : await db.from("profiles").insert(Object.assign({ user_id: u.user, username: "user_" + u.user.slice(0, 8) }, fields)).select().single();
    if(res.error) throw res.error;
    PROFILES[u.user] = res.data;
    if(old && old !== url) removeOldAvatar(u, old);
    return { ok: true };
  }catch(e){ return { ok: false, msg: errText(e) }; }
}

// Dibuja el avatar: foto si hay, si no el símbolo
function renderAvatar(el, p){
  el.textContent = "";
  if(p.photo){
    const img = document.createElement("img");
    img.src = p.photo; img.alt = "";
    el.append(img);
  } else {
    el.textContent = p.avatar;
  }
}

// Recorta la foto al centro en cuadrado y la achica para que pese poco
function photoFromFile(file, size){
  size = size || 256;
  return new Promise((resolve, reject) => {
    if(!file || !file.type.startsWith("image/")) return reject(new Error("tipo"));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error("lectura"));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("imagen"));
      img.onload = () => {
        const s = Math.min(img.width, img.height);
        const c = document.createElement("canvas");
        c.width = c.height = size;
        c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
