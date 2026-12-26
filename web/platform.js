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
  let guarded = false;
  const guard = () => {
    if (!guarded) { history.pushState({ docash: true }, ''); guarded = true; }
  };
  BackHandler.addEventListener = (_event, handler) => {
    handlers.push(handler);
    guard();
    return {
      remove() {
        const index = handlers.lastIndexOf(handler);
        if (index >= 0) { handlers.splice(index, 1); }
      },
    };
  };
  window.addEventListener('popstate', () => {
    guarded = false;
    for (let i = handlers.length - 1; i >= 0; i--) {
      if (handlers[i]()) {
        // Tras actualizarse la interfaz queda protegido si aún hay algo abierto.
        setTimeout(() => { if (handlers.length) { guard(); } }, 0);
        return;
      }
    }
    history.back();
  });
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
 * Al abrir el teclado, iOS desplaza la pantalla entera hacia arriba. Se ajusta la
 * app al hueco visible para que la cabecera se quede y el contenido se compacte.
 */
function fitKeyboard() {
  const viewport = window.visualViewport;
  const root = document.getElementById('root');
  if (!viewport || !root) { return; }
  // El alto sin teclado se recuerda: en iOS `innerHeight` puede encogerse con él.
  let width = viewport.width;
  let full = Math.max(window.innerHeight, viewport.height);
  const fit = () => {
    // Con zoom de dos dedos el hueco también cambia: eso no es el teclado.
    if (viewport.scale >= 1.01) { return; }
    if (viewport.width !== width) { width = viewport.width; full = 0; }
    full = Math.max(full, viewport.height);
    const open = full - viewport.height > 120;
    root.style.height = open ? `${viewport.height}px` : '';
    root.style.top = open ? `${Math.max(0, viewport.pageTop)}px` : '';
    if (open) {
      document.documentElement.style.setProperty('--docash-safe-bottom', '0px');
    } else {
      document.documentElement.style.removeProperty('--docash-safe-bottom');
      // Al cerrarse, iOS puede dejar la página desplazada.
      if (window.scrollY) { window.scrollTo(0, 0); }
    }
  };
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  // iOS a veces avisa antes de terminar de mover el teclado.
  const later = () => setTimeout(fit, 350);
  document.addEventListener('focusin', later);
  document.addEventListener('focusout', later);
}

/**
 * iOS 26+ difumina el borde superior de la app instalada salvo que haya ahí un
 * elemento fijo y opaco, del que toma el color. Lo pinta appearance.js.
 */
function solidTopEdge() {
  if (!window.matchMedia('(display-mode: standalone)').matches && !navigator.standalone) { return; }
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
