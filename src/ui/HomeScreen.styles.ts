import { StyleSheet } from 'react-native';
import { IOS, iosSegment, safeBottom, type Palette } from '../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // En iPhone el contenido llega hasta el borde, por debajo de la barra flotante.
    root: { flex: 1, backgroundColor: c.paper, ...(IOS ? { paddingBottom: 0 } : {}) },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, backgroundColor: c.paper },
    homeContent: { paddingHorizontal: 16, paddingTop: IOS ? 0 : 4, paddingBottom: safeBottom(96), gap: IOS ? 22 : 20 },
    tabContent: { flex: 1 },
    assistantButton: { position: 'absolute', left: 16, bottom: IOS ? safeBottom(82) : 16, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 4 },
    page: { flex: 1, backgroundColor: c.paper },
    screenTransition: { flex: 1 },
    ahead: { gap: IOS ? 12 : 4, paddingHorizontal: IOS ? 4 : 0 },
    ranges: { flexDirection: 'row', gap: 6 },
    range: { flex: 1, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    rangeActive: { backgroundColor: c.raised },
    rangeText: { color: c.muted, fontSize: 12, fontWeight: '600' },
    rangeTextActive: { color: c.ink },
    recent: { gap: IOS ? 10 : 0 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, paddingHorizontal: IOS ? 4 : 0 },
    sectionTitle: { color: c.ink, fontSize: IOS ? 20 : 16, fontWeight: IOS ? '600' : '500' },
    viewAllButton: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
    viewAllText: { color: c.primary, fontSize: IOS ? 17 : 14, fontWeight: IOS ? '400' : '500' },
    movementList: { paddingHorizontal: 16, paddingBottom: safeBottom(96), gap: IOS ? 16 : 12 },
    filterRow: { flexDirection: 'row', gap: 8, ...(IOS ? iosSegment(c).track : {}) },
    filterChip: {
      height: 32, borderRadius: 8, borderWidth: 1, borderColor: c.outline, flexDirection: 'row', alignItems: 'center',
      justifyContent: 'center', gap: 8, paddingHorizontal: 16, ...(IOS ? iosSegment(c).option : {}),
    },
    filterChipActive: IOS ? iosSegment(c).selected : { backgroundColor: c.primarySoft, borderColor: c.primarySoft, paddingLeft: 8 },
    filterText: IOS ? { ...iosSegment(c).text, fontSize: 14 } : { color: c.ink, fontSize: 14, fontWeight: '500' },
    filterTextActive: IOS ? iosSegment(c).selectedText : {},
    secondaryButton: { backgroundColor: c.primarySoft, borderRadius: 24, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    secondaryButtonText: { color: IOS ? c.primary : c.ink, fontSize: IOS ? 16 : 14, fontWeight: IOS ? '600' : '500' },
    emptyText: { color: c.muted, textAlign: 'center', paddingVertical: 16 },
  });
