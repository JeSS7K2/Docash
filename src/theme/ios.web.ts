import type { ViewStyle } from 'react-native';

// La PWA no usa los tipos DOM: chocarían con los de React Native.
declare const window: any;

const { navigator } = window;
// El iPad se presenta como un Mac, pero con pantalla táctil.
export const IOS: boolean = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
export const NEEDS_INSTALL: boolean = IOS && !installed;

const opaque = window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
export const GLASS = (opaque ? {} : {
  backdropFilter: 'blur(24px) saturate(180%)', WebkitBackdropFilter: 'blur(24px) saturate(180%)',
}) as ViewStyle;
export const GLASS_ALPHA: string = opaque ? 'FF' : 'DB';

/** react-native-web pasa el texto tal cual a CSS. */
export const safeBottom = (extra: number): number =>
  // Con el teclado abierto no hay indicador de inicio que esquivar (web/platform.js).
  (IOS ? `calc(var(--docash-safe-bottom, env(safe-area-inset-bottom, 0px)) + ${extra}px)` : extra) as number;

const HINT_KEY = 'docash-install-hint';
export const isInstallHintHidden = (): boolean => window.localStorage.getItem(HINT_KEY) === 'hidden';
export const hideInstallHint = (): void => window.localStorage.setItem(HINT_KEY, 'hidden');
