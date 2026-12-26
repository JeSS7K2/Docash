import { StyleSheet } from 'react-native';
import { type, type Palette } from '../../theme';

// Medidas de "56 Informe" (docash-ux.pen) y "58 Informe" (docash-ios.pen).
export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // Cubre Análisis y la barra inferior: el informe es una página.
    layer: { ...StyleSheet.absoluteFillObject, zIndex: 30, elevation: 30, backgroundColor: c.paper },
    body: { gap: 10 },
    nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 40, marginHorizontal: -10 },
    navButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    hidden: { opacity: 0 },
    periodLabel: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: c.ink },
    accounts: { fontSize: 14, color: c.ink },
    stats: { flexDirection: 'row', gap: 8 },
    currency: { fontSize: 13, fontWeight: '600', color: c.muted },
    empty: { color: c.muted, fontSize: type.bodySize },
    privacy: { color: c.muted, fontSize: 12, lineHeight: 17, marginBottom: 2 },
  });
