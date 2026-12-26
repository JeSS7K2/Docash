// Paletas claro/oscuro. Toda la UI consume colores vía usePalette(), nunca
// constantes sueltas, para que el cambio de tema sea reactivo.
import { IOS } from './ios';

export interface Palette {
  paper: string;
  ink: string;
  muted: string;
  /** Relleno de controles y tarjetas sobre `paper`. */
  faint: string;
  /** Barra de navegación y hojas (M3 surface container). */
  surface: string;
  /** Controles sobre `surface` (M3 surface container highest). */
  raised: string;
  track: string;
  expense: string;
  income: string;
  transfer: string;
  /** Tintes suaves por tipo, para cabeceras/acentos de los sheets. */
  expenseSoft: string;
  incomeSoft: string;
  /** Avisos que piden atención sin ser error (límite casi agotado, racha). */
  warn: string;
  warnSoft: string;
  /** Acento por modal (identidad visual de cada sheet). */
  primary: string;
  primarySoft: string;
  budget: string;
  budgetSoft: string;
  recurring: string;
  recurringSoft: string;
  /** Texto/icono sobre primary, expense o income. */
  onAction: string;
  /** Contorno de chips y campos (M3 outline). */
  outline: string;
  /** Acción sobre fondo `ink` (snackbar). */
  onInk: string;
  border: string;
  overlay: string;
}

// Azul confianza: blanco/gris limpio con primario azul, rojo gasto y verde
// ingreso. Look fintech sobrio; gasto/ingreso por semántica.
const materialLight: Palette = {
  paper: '#F7F9FC',
  ink: '#0D1A33',
  muted: '#525F73',
  faint: '#EBF0F7',
  surface: '#FFFFFF',
  raised: '#E3E9F2',
  track: '#E4EAF2',
  expense: '#C62828',
  income: '#1B7534',
  transfer: '#546E7A',
  expenseSoft: '#FCE3E3',
  incomeSoft: '#DDF3E2',
  warn: '#8A5000',
  warnSoft: '#FFE8C7',
  primary: '#0D62D0',
  primarySoft: '#D6E6FF',
  budget: '#0D62D0',
  budgetSoft: '#D6E6FF',
  recurring: '#0D62D0',
  recurringSoft: '#D6E6FF',
  onAction: '#FFFFFF',
  outline: '#C6CEDA',
  onInk: '#8FC1FF',
  border: '#DCE3EC',
  overlay: 'rgba(17,20,24,0.45)',
};

const materialDark: Palette = {
  paper: '#0F1216',
  ink: '#F2F4F7',
  muted: '#A9B2BE',
  faint: '#1A1F27',
  surface: '#1A1F27',
  raised: '#2A313C',
  track: '#2A2F38',
  expense: '#FF7B7B',
  income: '#4ADE80',
  transfer: '#94A3B8',
  expenseSoft: '#3D1C1F',
  incomeSoft: '#12301D',
  warn: '#FFB951',
  warnSoft: '#3B2A0E',
  primary: '#4D9CFF',
  primarySoft: '#183A61',
  budget: '#4D9CFF',
  budgetSoft: '#183A61',
  recurring: '#4D9CFF',
  recurringSoft: '#183A61',
  onAction: '#06182F',
  outline: '#3A424E',
  onInk: '#0D62D0',
  border: '#2A313C',
  overlay: 'rgba(0,0,0,0.62)',
};

// iPhone: fondos agrupados de iOS con los acentos de Docash.
const iosLight: Palette = {
  ...materialLight,
  paper: '#F2F2F7', ink: '#000000', muted: '#636368', faint: '#FFFFFF', surface: '#F2F2F7',
  raised: '#E3E3E9', track: '#E3E3E9', outline: '#C6C6CB', border: '#E1E1E6', overlay: 'rgba(0,0,0,0.3)',
};
const iosDark: Palette = {
  ...materialDark,
  paper: '#000000', ink: '#FFFFFF', muted: '#A0A0A7', faint: '#1C1C1E', surface: '#1C1C1E',
  raised: '#2C2C2E', track: '#39393D', outline: '#48484A', border: '#2C2C2E', overlay: 'rgba(0,0,0,0.55)',
};

export const lightPalette: Palette = IOS ? iosLight : materialLight;
export const darkPalette: Palette = IOS ? iosDark : materialDark;
