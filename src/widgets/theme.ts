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
}

// Tokens del widget = paleta real de src/theme/palette.ts (DESIGN.md).
// No introducir valores sueltos fuera de esta paleta.
const LIGHT: WidgetPalette = {
  paper: '#FFFFFF',
  ink: '#0D1A33',
  muted: '#64738A',
  faint: '#F4F7FA',
  track: '#E4EAF2',
  primary: '#0D70E8',
  primarySoft: '#EAF4FF',
  income: '#2E7D32',
  expense: '#D32F2F',
  incomeSoft: '#E6F4EA',
  expenseSoft: '#FBEAEA',
  border: '#E8EAF0',
};

const DARK: WidgetPalette = {
  paper: '#121417',
  ink: '#F2F4F7',
  muted: '#9AA3AF',
  faint: '#1E232B',
  track: '#2A2F38',
  primary: '#4D9CFF',
  primarySoft: '#142B49',
  income: '#4ADE80',
  expense: '#FF6B6B',
  incomeSoft: '#12291B',
  expenseSoft: '#311A1C',
  border: '#2A2F38',
};

export const widgetPalette = (dark: boolean): WidgetPalette => (dark ? DARK : LIGHT);
