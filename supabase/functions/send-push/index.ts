// Manda el aviso al teléfono cuando llega algo nuevo al correo.
// Se dispara solo, con un Database Webhook sobre la tabla "inbox" (evento Insert). Ver NOTIFICACIONES.md.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendNotification } from "npm:web-push-neo";

const SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SERVICE_KEY")!,   // SB_SERVICE_KEY: solo si tu proyecto no trae SUPABASE_SERVICE_ROLE_KEY
);
const vapidDetails = {
  subject: Deno.env.get("VAPID_SUBJECT") ?? "mailto:avisos@example.com",
  publicKey: Deno.env.get("VAPID_PUBLIC_KEY")!,
  privateKey: Deno.env.get("VAPID_PRIVATE_KEY")!,
};

Deno.serve(async (req) => {
  // Solo acepta llamadas del webhook (que manda el secreto en un encabezado)
  if (!SECRET || req.headers.get("x-webhook-secret") !== SECRET) return new Response("forbidden", { status: 403 });

  let payload: any;
  try { payload = await req.json(); } catch { return new Response("bad request", { status: 400 }); }
  const rec = payload?.record;
  if (payload?.type !== "INSERT" || !rec?.user_id) return new Response("ok");

  // Todos los teléfonos donde esa persona activó los avisos
  const { data: subs, error } = await db.from("push_subs").select("id,endpoint,p256dh,auth").eq("user_id", rec.user_id);
  if (error) return new Response(error.message, { status: 500 });

  const message = JSON.stringify({
    id: rec.id,
    title: rec.title,
    body: rec.body,
    url: `./?correo=${rec.id}`,
    tag: rec.kind === "thread_msg" ? `thread-${rec.comment_id}` : rec.id,    // los mensajes de un mismo hilo se reemplazan entre sí en el teléfono
  });

  const gone: string[] = [];
  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message,
        { vapidDetails, TTL: 60 * 60 * 24, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as any)?.statusCode ?? (e as any)?.status;
      if (code === 404 || code === 410) gone.push(s.id);                      // el teléfono ya no recibe avisos: se borra la suscripción
      else console.error("push error", code, String((e as any)?.message ?? e));
    }
  }));
  if (gone.length) await db.from("push_subs").delete().in("id", gone);

  return new Response(JSON.stringify({ sent, removed: gone.length }), { headers: { "content-type": "application/json" } });
});
