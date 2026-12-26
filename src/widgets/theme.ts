export interface WidgetPalette {
  paper: `#${string}`;
  ink: `#${string}`;
  muted: `#${string}`;
  faint: `#${string}`;
  track: `#${string}`;
  primary: `#${string}`;
  primarySoft: `#${string}`;
  income: `#${string}`;
  expense: `#${string}`;
  incomeSoft: `#${string}`;
  expenseSoft: `#${string}`;
  border: `#${string}`;
  surface: `#${string}`;
  warn: `#${string}`;
}

// Tokens del widget = paleta real de src/theme/palette.ts (DESIGN.md).
// No introducir valores sueltos fuera de esta paleta.
const LIGHT: WidgetPalette = {
  paper: '#F7F9FC',
  ink: '#0D1A33',
  muted: '#525F73',
  faint: '#EBF0F7',
  track: '#E4EAF2',
  primary: '#0D62D0',
  primarySoft: '#D6E6FF',
  income: '#1B7534',
  expense: '#C62828',
  incomeSoft: '#DDF3E2',
  expenseSoft: '#FCE3E3',
  border: '#DCE3EC',
  surface: '#FFFFFF',
  warn: '#8A5000',
};

const DARK: WidgetPalette = {
  paper: '#0F1216',
  ink: '#F2F4F7',
  muted: '#A9B2BE',
  faint: '#1A1F27',
  track: '#2A2F38',
  primary: '#4D9CFF',
  primarySoft: '#183A61',
  income: '#4ADE80',
  expense: '#FF7B7B',
  incomeSoft: '#12301D',
  expenseSoft: '#3D1C1F',
  border: '#2A313C',
  surface: '#1A1F27',
  warn: '#FFB951',
};

export const widgetPalette = (dark: boolean): WidgetPalette => (dark ? DARK : LIGHT);
