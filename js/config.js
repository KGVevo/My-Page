// Configuración. "user" es el id de cada cuenta en Supabase (Authentication → Users).
// Nombre, color, símbolo y descripción de acá son solo los valores iniciales: lo que se guarda en Ajustes manda.
const USERS = [
  { user: "d001feef-f14d-4e4e-87f6-7382ad4cf4ef", name: "Él",   color: "#B8A4FF", avatar: "☾", desc: "" },
  { user: "5f2c53cd-b7ae-4652-9e5f-bdc26b825574", name: "Ella", color: "#FF9EC4", avatar: "✦", desc: "" }
];

// Cuenta administradora: es la única que ve "Copia de seguridad" en Ajustes (id de la cuenta en Supabase).
const ADMIN = "d001feef-f14d-4e4e-87f6-7382ad4cf4ef";

// Avisos en el teléfono (notificaciones): acá va la clave PÚBLICA que genera `npx web-push generate-vapid-keys`.
// Es pública por diseño (la privada va solo en Supabase). Si queda vacía, el Correo funciona igual pero sin avisos en el teléfono.
const VAPID_PUBLIC_KEY = "BOsJ17oCh_XuQ3Dk3FkOUF2efm1CMq-kzSsdWvpvQUN0SZ-u4RzHJoOJ8K1PzAqxphAO8iIULyhCLptqk_rxJpE";

// Conexión con Supabase. La clave "anon" es pública por diseño (la seguridad la dan las reglas RLS de la base).
// NUNCA pegues acá la clave "service_role".
const SUPABASE = {
  url: "https://wuvziddaulkvngczgzki.supabase.co",
  key: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind1dnppZGRhdWxrdm5nY3pnemtpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM0OTY2NzIsImV4cCI6MjA3OTA3MjY3Mn0.ydZO7oBZaDgc8LHVcessF06LJ8WD_Aw-fvPg0mfnJWI"
};

// Opciones del menú (por ahora son placeholders: cambiá los nombres como quieras)
const MENU = [
  { id: "dias",   icon: "✦", label: "Diario de nuestros días" },
  { id: "amor",   icon: "♥", label: "Perfil de mi amor" },
  { id: "gustos", icon: "☾", label: "Mis gustos" },
  { id: "correo", icon: "✉", label: "Correo" },
  { id: "fotos",  icon: "❀", label: "Fotos" },
  { id: "aniv",   icon: "✧", label: "Aniversarios" },
  { id: "ajustes",icon: "⚙", label: "Ajustes" }
];

// Fecha en que empezó la relación (el mesiversario cae todos los meses el mismo día)
const ANNIVERSARY = { year: 2025, month: 3, day: 1 };

// Animación de entrada al iniciar sesión (true = activada, false = entra directo)
const LOGIN_INTRO = true;
// Si el celular tiene activado "reducir movimiento" / "quitar animaciones" (o el ahorro de batería lo hace solo), el navegador lo avisa.
// Con true la página se anima igual (la animación de entrada, las transiciones, el calendario y las estrellas).
// Con false se respeta ese ajuste del celular y se apagan todas las animaciones.
const FORCE_MOTION = true;
if(FORCE_MOTION) document.documentElement.classList.add("motion");
// Sonido de la animación: latidos y estallido (true = con sonido, false = en silencio).
// Dentro de la animación hay un botón para silenciarlo, y se acuerda de tu elección.
const LOGIN_SOUND = true;

const SESSION_KEY = "nuestro-sesion";
