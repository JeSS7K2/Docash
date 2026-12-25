import { StyleSheet } from 'react-native';
import { type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 4 },
    logo: { marginLeft: 12, marginRight: 12 },
    title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '400', color: c.ink },
    titleInset: { marginLeft: 12 },
    iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    disabled: { opacity: 0.38 },
  });
