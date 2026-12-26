import { Alert } from 'react-native';
import { flushDatabase, onStorageError } from '../src/db/database';
import { darkPalette, lightPalette } from '../src/theme/palette';
import { useSettings } from '../src/state/useSettings';

/** Color de la barra del navegador, idioma del documento y guardado al salir. */
export function followAppearance() {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const meta = document.querySelector('meta[name="theme-color"]');
  const apply = () => {
    const { theme, locale } = useSettings.getState();
    const dark = theme === 'dark' || (theme === 'system' && media.matches);
    const { paper } = dark ? darkPalette : lightPalette;
    meta?.setAttribute('content', paper);
    document.documentElement.style.backgroundColor = paper;
    const edge = document.querySelector('.docash-top-edge');
    if (edge) { edge.style.backgroundColor = paper; }
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.documentElement.lang = locale;
  };
  // Primer arranque: el idioma del navegador en vez del predeterminado.
  if (!useSettings.getState().installedAt && /^es/i.test(navigator.language)) { useSettings.getState().setLocale('es'); }
  apply();
  useSettings.subscribe(apply);
  media.addEventListener('change', apply);

  // Sin sitio o en modo privado la app funciona, pero nada quedaría guardado.
  let warned = false;
  const warn = () => {
    if (warned) { return; }
    warned = true;
    const es = useSettings.getState().locale === 'es';
    Alert.alert(
      es ? 'Este navegador no puede guardar tus datos' : 'This browser cannot save your data',
      es ? 'Puede faltar espacio o ser una ventana privada. Lo que anotes se perderá al cerrar.'
        : 'It may be out of space or in private mode. What you add will be lost when you close it.',
    );
  };
  onStorageError(warn);
  try {
    const probe = indexedDB.open('WatermelonIDBChecker');
    probe.onsuccess = () => probe.result.close();
    probe.onerror = warn;
  } catch {
    warn();
  }

  const flush = () => { flushDatabase().catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { flush(); }
  });
  window.addEventListener('pagehide', flush);
}
