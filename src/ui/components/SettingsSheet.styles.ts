import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // Menú principal: medidas de «13 Ajustes» (Android) y «17 Ajustes» (iPhone).
    menu: { paddingHorizontal: 16, paddingTop: IOS ? 8 : 0, paddingBottom: 12, gap: IOS ? 20 : 12 },
    group: { gap: IOS ? 8 : 0 },
    header: { justifyContent: 'center', ...(IOS ? { paddingHorizontal: 16 } : { minHeight: 36 }) },
    headerText: IOS ? { fontSize: 15, fontWeight: '600', color: c.muted } : { fontSize: 14, fontWeight: '500', color: c.primary },
    cell: IOS ? { backgroundColor: c.faint, borderRadius: 26, overflow: 'hidden' } : {},
    row: { flexDirection: 'row', alignItems: 'center', minHeight: IOS ? 50 : 64, gap: IOS ? 14 : 16, paddingLeft: IOS ? 16 : 0 },
    tile: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    main: { flex: 1, flexDirection: 'row', alignSelf: 'stretch', alignItems: 'center', gap: 8 },
    mainLine: IOS ? { borderTopWidth: 1, borderTopColor: c.border } : {},
    end: IOS ? { paddingRight: 16 } : {},
    press: { flex: 1, flexDirection: 'row', alignSelf: 'stretch', alignItems: 'center', gap: 8 },
    copy: { flex: 1, gap: 2, justifyContent: 'center' },
    title: { fontSize: IOS ? 17 : 16, color: c.ink },
    link: { color: c.primary },
    detail: { fontSize: 14, color: c.muted },
    value: { fontSize: 17, color: c.muted, flexShrink: 1 },
    note: { fontSize: IOS ? 13 : 14, lineHeight: IOS ? 17 : 20, color: c.muted, paddingHorizontal: IOS ? 16 : 0 },

    // Subpáginas.
    body: { gap: 10 },
    hint: { fontSize: 12, lineHeight: 17, color: c.muted },
    calloutTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
    calloutBody: { fontSize: 14, lineHeight: 20, color: c.muted },
    paste: { minHeight: 120 },
  });
