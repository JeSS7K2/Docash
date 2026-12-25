/**
 * Crea una invitación de un solo uso y la muestra una vez: en la base solo
 * queda su huella.
 *   npm run invite -- "nota" [--days 14] [--local]
 */
import { createHash, randomInt } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const local = args.includes('--local');
const daysAt = args.indexOf('--days');
const days = daysAt >= 0 ? Number(args[daysAt + 1]) : 14;
const note = args.find((arg, i) => !arg.startsWith('--') && (daysAt < 0 || i !== daysAt + 1)) ?? '';
if (!Number.isInteger(days) || days < 1 || days > 365) { throw new Error('--days: entre 1 y 365'); }

// Sin 0/O ni 1/I: se puede dictar.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join('');
const hash = createHash('sha256').update(code).digest('base64url');
const now = Date.now();
const sql = `INSERT INTO invites (code_hash, note, created_at, expires_at) VALUES ('${hash}', '${note.replace(/[^\p{L}\p{N} .,-]/gu, '').slice(0, 80)}', ${now}, ${now + days * 86_400_000});`;
const cwd = fileURLToPath(new URL('..', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const result = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'docash', local ? '--local' : '--remote', '--yes', '--command', sql],
  { cwd, encoding: 'utf8' });
if (result.status !== 0) {
  console.error(result.stdout, result.stderr);
  process.exit(1);
}
console.log(`Invitación (${days} días, un solo uso): ${code.match(/.{4}/g).join('-')}`);
