import type { ViewStyle } from 'react-native';

/**
 * Estilo de iPhone (design/IOS.md). Hoy solo existe en la PWA abierta en un
 * dispositivo de Apple: ver ios.web.ts.
 */
export const IOS: boolean = false;
/** Abierta en una pestaña de Safari y no desde el icono de inicio. */
export const NEEDS_INSTALL: boolean = false;
export const GLASS: ViewStyle = {};
/** Opacidad del vidrio, como sufijo hexadecimal del color. */
export const GLASS_ALPHA: string = 'FF';
/** Margen inferior que respeta la barra de inicio del iPhone. */
export const safeBottom = (extra: number): number => extra;
export const isInstallHintHidden = (): boolean => true;
export const hideInstallHint = (): void => {};
