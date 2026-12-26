import { Alert, BackHandler, Linking, NativeModules } from 'react-native';
import { IOS } from '../src/theme/ios';
import { buildPdf } from './pdf';

const toBase64 = bytes => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
};
const fromBase64 = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));

export function download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return filename;
}

/** react-native-web deja Alert vacío y sin él no se podría confirmar un borrado. */
function alertDialog(title, message, buttons, options) {
  const dialog = document.createElement('dialog');
  dialog.className = 'docash-dialog';
  dialog.setAttribute('role', 'alertdialog');
  const heading = document.createElement('h2');
  heading.textContent = title ?? '';
  heading.id = `docash-dialog-${Date.now()}`;
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(heading);
  if (message) {
    const text = document.createElement('p');
    text.textContent = message;
    dialog.append(text);
  }
  const list = buttons?.length ? buttons : [{ text: 'OK' }];
  const row = document.createElement('div');
  let chosen = null;
  for (const button of list) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = button.text ?? 'OK';
    element.className = button.style ?? 'default';
    element.onclick = () => { chosen = button; dialog.close(); };
    row.append(element);
  }
  dialog.append(row);
  const cancel = list.find(button => button.style === 'cancel');
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (chosen) { chosen.onPress?.(); } else if (cancel) { cancel.onPress?.(); } else { options?.onDismiss?.(); }
  });
  document.body.append(dialog);
  dialog.showModal();
}

/** El botón atrás del navegador cierra la pantalla abierta, como en Android. */
function installBackHandler() {
  const handlers = [];
  // Hay una entrada de historial de más, y se está retirando.
  let guarded = false;
  let dropping = false;
  const guard = () => {
    if (!guarded && !dropping) { history.pushState({ docash: true }, ''); guarded = true; }
  };
  const drop = () => {
    guarded = false;
    dropping = true;
    history.back();
  };
  BackHandler.addEventListener = (_event, handler) => {
    handlers.push(handler);
    guard();
    return {
      remove() {
        const index = handlers.lastIndexOf(handler);
        if (index >= 0) { handlers.splice(index, 1); }
        // Cerrado con la X: sin retirar la entrada, el gesto atrás de iOS animaría sin nada que cerrar.
        setTimeout(() => { if (!handlers.length && guarded) { drop(); } }, 0);
      },
    };
  };
  window.addEventListener('popstate', event => {
    if (dropping) {
      dropping = false;
      if (handlers.length) { guard(); }
      return;
    }
    guarded = false;
    for (let i = handlers.length - 1; i >= 0; i--) {
      if (handlers[i]()) {
        // Tras actualizarse la interfaz queda protegido si aún hay algo abierto.
        setTimeout(() => { if (handlers.length) { guard(); } }, 0);
        return;
      }
    }
    // Sin nada abierto: el gesto de avanzar sobre una entrada ya usada se deshace.
    if (event.state?.docash) { drop(); } else { history.back(); }
  });
  // Recarga (p. ej. al actualizar) con una pantalla abierta: esa entrada ya no sirve.
  if (history.state?.docash) { drop(); }
}

/** Sustituye los módulos nativos de cifrado y exportación por APIs del navegador. */
function installNativeModules() {
  Object.assign(NativeModules, {
    RNGetRandomValues: {
      getRandomBase64: length => toBase64(crypto.getRandomValues(new Uint8Array(length))),
    },
    BackupCrypto: {
      async deriveKey(passphrase, salt, iterations) {
        const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits(
          { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations }, key, 256);
        return toBase64(new Uint8Array(bits));
      },
    },
    ReportExport: {
      exportCsv: async (csv, filename) => download(csv, filename, 'text/csv;charset=utf-8'),
      exportPdf: async (lines, filename) => download(buildPdf(lines), filename, 'application/pdf'),
      cleanup: async () => {},
    },
  });
}

/** Atajos del icono instalado (/?add=expense): mismo enlace que usa el widget. */
function installShortcuts() {
  const kind = /[?&]add=(income|expense)\b/.exec(location.search)?.[1];
  if (kind) {
    history.replaceState(null, '', '/');
    Linking.getInitialURL = async () => `docash://add?kind=${kind}`;
  }
}

function installIos() {
  if (!IOS) { return; }
  document.documentElement.classList.add('ios');
  // Evita que Safari amplíe la pantalla al tocar un campo; el zoom con dos dedos sigue.
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
  fitKeyboard();
  solidTopEdge();
}

/**
 * Al abrir el teclado, iOS empuja la pantalla entera hacia arriba. La app se
 * encoge antes, al tocar el campo, para que no haya empujón ni rebote.
 */
function fitKeyboard() {
  const viewport = window.visualViewport;
  const root = document.getElementById('root');
  if (!viewport || !root) { return; }
  const HEIGHT_KEY = 'docash-keyboard-height';
  // El alto sin teclado se recuerda: en iOS `innerHeight` puede encogerse con él.
  let width = viewport.width;
  let full = Math.max(window.innerHeight, viewport.height);
  // Mientras el teclado sube o baja, las medidas intermedias de iOS se ignoran.
  let rising = 0;
  let falling = 0;
  const typing = element => Boolean(element) && element.inputMode !== 'none' && (element.tagName === 'TEXTAREA'
    || (element.tagName === 'INPUT' && !['date', 'time', 'checkbox', 'radio', 'file', 'button', 'submit'].includes(element.type)));
  const resize = (height, top) => {
    root.style.height = height ? `${height}px` : '';
    root.style.top = height ? `${Math.max(0, top)}px` : '';
    if (height) {
      document.documentElement.style.setProperty('--docash-safe-bottom', '0px');
    } else {
      document.documentElement.style.removeProperty('--docash-safe-bottom');
    }
  };
  const fit = () => {
    // Con zoom de dos dedos el hueco también cambia: eso no es el teclado.
    if (viewport.scale >= 1.01) { return; }
    if (viewport.width !== width) { width = viewport.width; full = 0; }
    full = Math.max(full, viewport.height);
    const open = full - viewport.height > 120;
    if (open && Date.now() >= falling) {
      rising = 0;
      localStorage.setItem(HEIGHT_KEY, String(Math.round(full - viewport.height)));
      resize(viewport.height, viewport.pageTop);
    } else if (!open && Date.now() >= rising) {
      resize(0, 0);
      // Al cerrarse, iOS puede dejar la página desplazada.
      if (window.scrollY) { window.scrollTo(0, 0); }
    }
  };
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  document.addEventListener('focusin', ({ target }) => {
    if (!typing(target)) { return; }
    falling = 0;
    if (full - viewport.height > 120) { return; }
    // Para iOS el campo está arriba del todo mientras decide si empuja la pantalla.
    target.style.transform = 'translateY(-2000px)';
    requestAnimationFrame(() => { target.style.transform = ''; });
    // Alto del último teclado; la primera vez, una estimación que `fit` corrige.
    const keyboard = Number(localStorage.getItem(HEIGHT_KEY)) || Math.round(full * 0.42);
    rising = Date.now() + 900;
    resize(full - keyboard, 0);
    setTimeout(fit, 950);
  });
  document.addEventListener('focusout', ({ target, relatedTarget }) => {
    if (!typing(target) || typing(relatedTarget)) { return; }
    rising = 0;
    falling = Date.now() + 600;
    resize(0, 0);
    setTimeout(fit, 650);
  });
}

/**
 * iOS 26+ difumina el borde superior de la app instalada salvo que haya ahí un
 * elemento fijo y opaco, del que toma el color. Lo pinta appearance.js.
 */
function solidTopEdge() {
  if (!window.matchMedia('(display-mode: standalone)').matches && !navigator.standalone) { return; }
  // El contenido baja lo mismo que sobresale la franja (web/public/app.css).
  document.documentElement.classList.add('ios-standalone');
  const edge = document.createElement('div');
  edge.className = 'docash-top-edge';
  edge.setAttribute('aria-hidden', 'true');
  document.body.append(edge);
}

export function installPlatform() {
  installIos();
  installShortcuts();
  Alert.alert = alertDialog;
  installBackHandler();
  installNativeModules();
}
