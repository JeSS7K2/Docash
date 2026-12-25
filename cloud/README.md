# Docash en la nube

Un Worker de Cloudflare sirve la PWA (archivos estáticos) y la API de sincronización, con los datos en D1. Todo cabe en el plan gratuito y la app funciona igual sin él.

## Cómo funciona

- **Local first.** La app lee y escribe siempre en el dispositivo. La nube es una copia que une los cambios de cada equipo.
- **Entrar.** Cuenta de Google. La primera vez hace falta una invitación de un solo uso; sin ella no se guarda nada de quien lo intenta.
- **Sincronizar.** Cada equipo baja lo cambiado desde su última versión, lo fusiona columna a columna y sube lo suyo. El servidor aplica cada envío entero o nada, y solo si nadie se adelantó; si no, el equipo vuelve a bajar y reintenta.
- **Qué se sincroniza.** Cuentas, categorías, movimientos, transferencias, presupuestos, metas, recurrentes, suscripciones y rachas. Tema, idioma, PIN, sonidos y avisos son de cada equipo.
- **Privacidad.** Los datos no llevan cifrado propio: quien administre la cuenta de Cloudflare puede leerlos.

| Ruta | Uso |
|---|---|
| `GET /api/auth/google/start` y `/callback` | Entrar con Google (código + PKCE) |
| `POST /api/auth/token` | La app Android canjea su código de un solo uso |
| `POST /api/auth/logout` · `GET /api/me` | Sesión (90 días, se renueva con el uso) |
| `GET /api/sync/pull` · `POST /api/sync/push` | Sincronización |
| `DELETE /api/account` | Borra la cuenta y su copia |

## Desplegar por primera vez

Node 22 o superior. Desde `cloud/`:

```bash
npm install
npx wrangler login
npx wrangler d1 create docash        # copia el database_id en wrangler.jsonc
npm run migrate
npx wrangler secret put SIGNING_KEY  # texto aleatorio largo
npm run deploy                       # compila la PWA y publica
```

La dirección queda como `https://docash.<tu-subdominio>.workers.dev`. Con ella:

1. En [Google Cloud](https://console.cloud.google.com/auth/clients) crea un cliente OAuth de tipo **Aplicación web** con la URI de redirección `https://<dirección>/api/auth/google/callback`. Solo pide `openid` y `email`. Publica la pantalla de consentimiento, o añade a cada persona como usuario de prueba.
2. `npx wrangler secret put GOOGLE_CLIENT_ID` y `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
3. `npm run invite -- "para quién"` crea una invitación (14 días; `--days N` para otro plazo).
4. Para la app Android, pon la dirección en `src/config/cloud.ts` y compila otro APK. Vacía, la app no muestra la nube.

Publicar cambios después: `npm run migrate` (si hay migraciones) y `npm run deploy`. La PWA descarga la versión nueva en segundo plano y la aplica al abrirse la siguiente vez.

## Desarrollo y pruebas

```bash
npm test            # Worker real, D1 local y un Google simulado
npm run typecheck
npm run dev         # antes: npm --prefix .. run web:build
```

## Límites del plan gratuito

Consultados el 2026-12-25 en la documentación de Cloudflare: 100.000 peticiones a la API al día (los archivos de la PWA no cuentan), 10 ms de CPU por petición, 500 MB por base, 5 millones de filas leídas y 100.000 escritas al día. Al agotarse, la sincronización falla hasta las 00:00 UTC; la app sigue funcionando y envía los cambios después. Subir un historial de 10.000 movimientos gasta unas 20.000 escrituras.

SQLite arma las respuestas en JSON para no gastar CPU del Worker. El consumo real de CPU solo se puede medir una vez desplegado (panel › Workers › docash › Metrics).

## Recuperación

D1 permite volver a cualquier punto de los últimos 7 días (`npx wrangler d1 time-travel`). Tras restaurar, los equipos que vayan por delante de la nube vuelven a subir todo lo suyo. Si la nube ya recibió cambios nuevos y los alcanzó, ese aviso no salta: en ese caso conviene exportar una copia local e importarla.
