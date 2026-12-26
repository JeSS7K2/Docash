/** Lee los últimos resúmenes de mejora del asistente: npm run insights [-- --local] */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const local = process.argv.includes('--local');
const sql = `SELECT datetime(created_at / 1000, 'unixepoch') AS created, conversations, good, bad, text FROM agent_insights ORDER BY created_at DESC LIMIT 8;`;
const cwd = fileURLToPath(new URL('..', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const result = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'docash', local ? '--local' : '--remote', '--command', sql], { cwd, stdio: 'inherit' });
process.exit(result.status ?? 1);
