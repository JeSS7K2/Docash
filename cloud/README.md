# API de Docash y despliegue

El repositorio publica dos Workers con GitHub Actions. `cloudflare-api.yml` observa `cloud/**` y despliega `docash-api`. `cloudflare-pwa.yml` observa el código que se empaqueta para web y despliega `docash`. Las PR de esas rutas verifican los cambios. El despliegue se realiza desde main.

La PWA conserva el nombre y el dominio de producción. Su Worker entrega los assets y usa el binding API para reenviar `/api/*` y la verificación de Google, con la URL pública intacta. El backend conserva la base D1 existente y queda accesible mediante el binding. Los callbacks OAuth y las cookies siguen asociados al dominio de la PWA.

## Primer despliegue

1. Configurar los entornos de GitHub `cloudflare-api` y `cloudflare-pwa` con `CLOUDFLARE_ACCOUNT_ID` como variable y `CLOUDFLARE_API_TOKEN` como secreto. Limitar el token a la cuenta de despliegue. La API necesita permisos de Workers y de escritura D1 para las migraciones.
2. En la primera publicación, proteger el entorno PWA para controlar el orden. Desplegar primero la API. Configurar sus secretos `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `SIGNING_KEY` a través de Wrangler/Cloudflare con los valores del entorno actual. Reusar el valor de `SIGNING_KEY` evita invalidar flujos de OAuth en curso.
3. Desplegar la PWA y comprobar el inicio de sesión, la redirección de Google y una sincronización. Conservar una versión anterior del Worker público para revertir el gateway si falla el cambio. Los despliegues siguientes son independientes.

## Piloto de IA en nube

- Piloto conversacional PWA con `glm-5.3-flash` mediante OpenCode Go Chat Completions. Docash se identifica con su User-Agent y un ID seudónimo estable por conversación. La documentación de Go orienta el servicio a tráfico de agentes de código.
- Guardar la clave del proveedor en `ASSISTANT_PROVIDER_KEY` como secreto de `docash-api` y definir `ASSISTANT_DATA_POLICY_VERSION` tras aprobar la divulgación y retención. Mantener la clave fuera del repo, los assets y GitHub Actions.
- `ASSISTANT_FALLBACK_MODEL` responde el chat cuando se agota el cupo de Go. Ese modelo entrena con lo que recibe; dejarlo vacío lo desactiva.
- Cuota diaria desactivada (`ASSISTANT_DAILY_LIMITS=off`). Sin esa variable vuelven los topes: 40 solicitudes al proveedor por día UTC entre todas las cuentas y 10 por cuenta. El acceso sigue limitado a las cuentas invitadas a Plus y a los límites de OpenCode Go.
- Android requiere configurar CLOUD_ORIGIN y probar el inicio de sesión en su build. Streaming y propuestas de acciones siguen fuera del piloto de texto.

## Docash Plus (acceso por invitación)

```
npm run plus -- add persona@example.com [--days 30]
npm run plus -- remove persona@example.com
npm run plus -- list
```

Es distinto de `npm run invite`, que permite crear una cuenta de Docash. Con `--local` actúa sobre la base local.

## Notificaciones de la PWA (Web Push)

El cron `*/5 * * * *` envía los recordatorios guardados en `push_subscriptions`. Necesita dos secretos; sin ellos `/api/push` responde 503.

```sh
node scripts/vapid.mjs                       # una sola vez
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
```

La app Android no lo usa: programa sus avisos en el teléfono.

## Mensajes del agente (push a Android)

El mismo cron escribe los mensajes periódicos (`agent_messages`) y los envía por FCM a `fcm_devices` y por Web Push a los navegadores. Android necesita el secreto `FCM_SERVICE_ACCOUNT` (JSON completo de la cuenta de servicio de Firebase):

```bash
npx wrangler secret put FCM_SERVICE_ACCOUNT < ruta/a/la-cuenta-de-servicio.json
```

La app necesita además `android/app/google-services.json` (no versionado) al compilar.
