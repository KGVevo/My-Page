// Conexión con Supabase (inicio de sesión, base de datos y archivos).
// La librería está en js/vendor/supabase.js (versión fija), así que no depende de ningún servicio externo para cargar.
const db = (function(){
  try{
    if(typeof supabase === "undefined") return null;
    return supabase.createClient(SUPABASE.url, SUPABASE.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }catch(e){ return null; }
})();

// Texto entendible para un error de red o de Supabase
function errText(e){
  const m = (e && (e.message || e.error_description)) || String(e || "");
  if(/failed to fetch|networkerror|load failed|network request/i.test(m)) return "No pude conectar. Revisá tu internet.";
  if(/schema cache|column/i.test(m) && /avatar_symbol|name_color/.test(m)) return "Falta agregar dos columnas en Supabase (el SQL del paso 2).";
  if(/row-level security|violates row/i.test(m)) return "Supabase no dejó hacer esto (permisos).";
  return m;
}
