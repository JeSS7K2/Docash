/**
 * Genera el par de claves VAPID de Web Push. Se ejecuta una sola vez: si cambian,
 * todos los navegadores tienen que volver a suscribirse.
 *   node scripts/vapid.mjs
 * Guarda cada valor con `npx wrangler secret put <NOMBRE>`; no los subas al repo.
 */
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const point = Buffer.from(await crypto.subtle.exportKey('raw', publicKey));
const { d } = await crypto.subtle.exportKey('jwk', privateKey);
console.log(`VAPID_PUBLIC_KEY=${point.toString('base64url')}\nVAPID_PRIVATE_KEY=${d}`);
