import { AppRegistry } from 'react-native';
import { SCHEMA_VERSION } from '../src/db/schema';
import { installPlatform } from './platform';

const root = document.getElementById('root');

function showMessage(title, body) {
  root.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'docash-message';
  const heading = document.createElement('h1');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = body;
  const retry = document.createElement('button');
  retry.textContent = /^es/i.test(navigator.language) ? 'Reintentar' : 'Try again';
  retry.onclick = () => location.reload();
  box.append(heading, text, retry);
  root.append(box);
}

/** Aplica una versión descargada antes de abrir la base, nunca con la app en uso. */
async function prepareServiceWorker() {
  if (!navigator.serviceWorker) { return false; }
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.waiting) {
    const changed = new Promise(resolve =>
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true }));
    registration.waiting.postMessage('activate');
    if (await Promise.race([changed, new Promise(resolve => setTimeout(() => resolve(false), 3000))])) {
      location.reload();
      return true;
    }
  }
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  return false;
}

/**
 * La base vive en memoria y se guarda en IndexedDB: dos pestañas abiertas se
 * sobrescribirían. El bloqueo se mantiene hasta cerrar la página.
 */
function acquireDatabaseLock() {
  if (!navigator.locks) { return Promise.resolve(true); }
  return new Promise(resolve => {
    navigator.locks.request('docash-db', { ifAvailable: true }, lock => {
      resolve(Boolean(lock));
      return lock ? new Promise(() => {}) : undefined;
    }).catch(() => resolve(true));
  });
}

/**
 * WatermelonDB vacía la base si la encuentra en una versión posterior a la de
 * la app (por ejemplo, tras volver a publicar una versión anterior).
 */
const SCHEMA_KEY = 'docash-schema';
const isOlderThanData = () => Number(localStorage.getItem(SCHEMA_KEY)) > SCHEMA_VERSION;

async function start() {
  if (await prepareServiceWorker().catch(() => false)) { return; }
  const es = /^es/i.test(navigator.language);
  if (!(await acquireDatabaseLock())) {
    showMessage(
      es ? 'Docash ya está abierto' : 'Docash is already open',
      es ? 'Ciérralo en la otra pestaña o ventana para usarlo aquí.' : 'Close it in the other tab or window to use it here.',
    );
    return;
  }
  if (isOlderThanData()) {
    showMessage(
      es ? 'Hay que actualizar Docash' : 'Docash needs an update',
      es ? 'Tus datos se guardaron con una versión más nueva. Están a salvo: vuelve a intentarlo con conexión.'
        : 'Your data was saved by a newer version. It is safe: try again when you are online.',
    );
    return;
  }
  localStorage.setItem(SCHEMA_KEY, String(SCHEMA_VERSION));
  navigator.storage?.persist?.().catch(() => {});
  installPlatform();
  root.innerHTML = '';
  // Se carga aquí y no arriba: al importarse abre la base de datos.
  const App = require('../App').default;
  require('./appearance').followAppearance();
  AppRegistry.registerComponent('Docash', () => App);
  AppRegistry.runApplication('Docash', { rootTag: root });
}

start().catch(error => {
  console.error(error);
  showMessage('Docash', String(error?.message ?? error));
});
