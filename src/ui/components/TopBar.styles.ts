import { StyleSheet } from 'react-native';
import { IOS, iosGlass, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  IOS ? StyleSheet.create({
    // Título grande en las secciones; centrado y con botones redondos en las páginas.
    root: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 16, gap: 10 },
    logo: {},
    title: { flex: 1, fontSize: 32, lineHeight: 40, fontWeight: '700', letterSpacing: -0.4, color: c.ink },
    titleInset: {},
    titleInPage: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: 0, textAlign: 'center' },
    balance: { width: 44 },
    iconButton: { ...iosGlass(c), width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    disabled: { opacity: 0.38 },
  }) : StyleSheet.create({
    root: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 4 },
    logo: { marginLeft: 12, marginRight: 12 },
    title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '400', color: c.ink },
    titleInset: { marginLeft: 12 },
    titleInPage: {},
    balance: {},
    iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    disabled: { opacity: 0.38 },
  });
