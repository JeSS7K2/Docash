/**
 * Invita, retira o lista cuentas con Docash Plus.
 *   npm run plus -- add persona@example.com [--days 30] [--local]
 *   npm run plus -- remove persona@example.com [--local]
 *   npm run plus -- list [--local]
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const local = args.includes('--local');
const [action, rawEmail] = args;
const email = rawEmail?.toLowerCase();
const daysAt = args.indexOf('--days');
const days = daysAt >= 0 ? Number(args[daysAt + 1]) : null;

if (!['add', 'remove', 'list'].includes(action)) { throw new Error('Uso: plus <add|remove|list> [correo] [--days n] [--local]'); }
// El correo acaba dentro del SQL: solo se admiten caracteres sin comillas.
if (action !== 'list' && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email ?? '')) { throw new Error('Correo no válido'); }
if (days !== null && (!Number.isInteger(days) || days < 1 || days > 3650)) { throw new Error('--days: entre 1 y 3650'); }

const now = Date.now();
const sql = {
  add: `INSERT INTO plus_access (email, source, created_at, expires_at) VALUES ('${email}', 'invite', ${now}, ${days ? now + days * 86_400_000 : 'NULL'}) ON CONFLICT(email) DO UPDATE SET expires_at = excluded.expires_at, source = 'invite';`,
  remove: `DELETE FROM plus_access WHERE email = '${email}';`,
  list: `SELECT email, source, datetime(created_at / 1000, 'unixepoch') AS created, datetime(expires_at / 1000, 'unixepoch') AS expires FROM plus_access ORDER BY created_at;`,
}[action];

const cwd = fileURLToPath(new URL('..', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const result = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'docash', local ? '--local' : '--remote', '--yes', '--command', sql],
  { cwd, encoding: 'utf8' });
if (result.status !== 0) {
  console.error(result.stdout, result.stderr);
  process.exit(1);
}
console.log(action === 'list' ? result.stdout : `Listo: ${action} ${email}`);
