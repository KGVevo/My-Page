# Correo y avisos en el teléfono

El **Correo** funciona apenas corras el SQL (los avisos aparecen adentro de la página).
Para que además **suene el teléfono** hace falta una vez esta configuración (unos 10 minutos).

## 1. Base de datos
Supabase → SQL Editor → pegá `supabase-correo.sql` → Run.

## 2. Claves de los avisos (VAPID)
En una terminal (necesita Node.js):

    npx web-push generate-vapid-keys

Te da una clave **pública** y una **privada**.
- La **pública** va en `js/config.js`, en `VAPID_PUBLIC_KEY = "..."`.
- La **privada** NO va en la página: solo en Supabase (paso 3).

## 3. Función que manda los avisos
Con el [CLI de Supabase](https://supabase.com/docs/guides/cli) instalado, en la carpeta del proyecto
(la que tiene `supabase/functions/send-push/index.ts`):

    supabase login
    supabase link --project-ref wuvziddaulkvngczgzki
    supabase secrets set VAPID_PUBLIC_KEY="LA_PUBLICA" VAPID_PRIVATE_KEY="LA_PRIVADA" VAPID_SUBJECT="mailto:tu@correo.com" WEBHOOK_SECRET="UNA_CLAVE_LARGA_INVENTADA"
    supabase functions deploy send-push --no-verify-jwt

(`WEBHOOK_SECRET` es una contraseña que inventás vos; sirve para que solo la base de datos pueda llamar a la función.)

## 4. Que la base llame a la función
Supabase → Database → Webhooks → **Create a new hook**:
- Table: `inbox` · Events: **Insert**
- Type: **Supabase Edge Functions** → función `send-push` · Method `POST`
- HTTP Headers: agregá `x-webhook-secret` con el mismo valor de `WEBHOOK_SECRET`.

## 5. Subir los archivos nuevos al sitio
En la raíz (junto a `index.html`): `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`.
El sitio tiene que estar en **https** (GitHub Pages, Netlify, etc.). En `127.0.0.1` el correo anda, pero los avisos reales conviene probarlos ya publicado.

## 6. Activar en cada teléfono
- **Android (Chrome):** abrí la página → Correo → "Activar los avisos en este dispositivo" → Permitir.
- **iPhone (iOS 16.4 o más):** Safari → Compartir → **Agregar a inicio** → abrí la página **desde ese ícono** → Correo → Activar → Permitir.
  (En iPhone, los avisos solo funcionan con la página instalada así.)

Probalo con **"Enviar aviso de prueba"** (aparece cuando los avisos están activados).

## Si no llega
- Supabase → Edge Functions → `send-push` → Logs. `403` = el `x-webhook-secret` del webhook no coincide con `WEBHOOK_SECRET`.
- Si el log dice `sent: 0`, ese teléfono no tiene suscripción: volvé a activar los avisos.
- Cada persona tiene que activar los avisos en SU teléfono. Si dos cuentas usan el mismo teléfono, activá con la que más lo usa.
