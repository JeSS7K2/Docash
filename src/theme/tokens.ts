import { IOS } from './ios';

// Geometría y tipografía (independientes del tema).
export const type = {
  balanceSize: IOS ? 40 : 34,
  balanceWeight: (IOS ? '700' : '800') as '700' | '800',
  titleSize: IOS ? 17 : 15,
  titleWeight: '600' as const,
  bodySize: IOS ? 16 : 13,
  metaSize: IOS ? 13 : 12,
  actionSize: IOS ? 17 : 16,
  actionWeight: '700' as const,
} as const;

export const spacing = {
  xs: 2,
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
} as const;

export const radius = {
  icon: 20,
  action: IOS ? 16 : 14,
} as const;

export const monthDonutSize = 220;
export const monthDonutStroke = 30;
