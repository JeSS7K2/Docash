/**
 * Compila la PWA en dist-web/ con el mismo Metro que usa la app móvil.
 *   npm run web:build            producción
 *   npm run web:build -- --dev   sin minificar, con avisos de desarrollo
 */
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const Metro = require('metro');
const Server = require('metro/src/Server');

const dev = process.argv.includes('--dev');
process.env.NODE_ENV = dev ? 'development' : 'production';
process.env.BABEL_ENV = process.env.NODE_ENV;

const out = path.resolve(__dirname, '../dist-web');
const hash = data => createHash('sha256').update(data).digest('hex').slice(0, 12);

async function main() {
  const config = await Metro.loadConfig({ config: path.join(__dirname, 'metro.config.js') });
  const { code } = await Metro.runBuild(config, {
    entry: path.join(__dirname, 'index.js'),
    platform: 'web', dev, minify: !dev,
    // El resultado se escribe abajo con su huella en el nombre.
    output: { build: async (server, options) => server.build({ ...Server.DEFAULT_BUNDLE_OPTIONS, ...options }), save: async () => {} },
  });

  // Se vacía sin quitar la carpeta: `wrangler dev` puede tenerla abierta.
  fs.mkdirSync(out, { recursive: true });
  fs.readdirSync(out).forEach(name => fs.rmSync(path.join(out, name), { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, 'public'), out, { recursive: true });
  const bundle = `app.${hash(code)}.js`;
  fs.writeFileSync(path.join(out, bundle), code);
  const html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8').replace('__BUNDLE__', bundle);
  fs.writeFileSync(path.join(out, 'index.html'), html);

  const files = ['/', ...fs.readdirSync(out, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && !['index.html', '_headers', 'privacidad.html', 'privacy.html', 'terminos.html', 'terms.html', 'about.html'].includes(entry.name))
    .map(entry => `/${path.relative(out, path.join(entry.parentPath ?? entry.path, entry.name)).split(path.sep).join('/')}`)
    .sort()];
  const contents = files.slice(1).map(file => fs.readFileSync(path.join(out, file)));
  const version = hash(Buffer.concat([Buffer.from(html), ...contents]));
  const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8')
    .replace("const CACHE = 'docash-__VERSION__'", `const CACHE = 'docash-${version}'`)
    .replace('const FILES = __FILES__', `const FILES = ${JSON.stringify(files)}`);
  fs.writeFileSync(path.join(out, 'sw.js'), sw);
  console.log(`dist-web lista: ${bundle} (${(code.length / 1e6).toFixed(2)} MB), versión ${version}`);
}

main().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
