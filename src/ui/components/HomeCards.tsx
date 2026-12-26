import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { homeT } from '../../i18n/screens/home';
import { useMoney } from '../../state/useMoney';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';
import type { BudgetLeft } from '../../utils/flow';
import type { StreakState } from '../../db/streaks';
import { Icon, MaterialIcon } from '../icons';

/** «El 24 de enero tendrías …»: abre la previsión. */
export function ForecastLink({ text, onPress }: { text: string; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  return (
    <Pressable testID="home-forecast" accessibilityRole="button" accessibilityLabel={text} style={styles.forecast} onPress={onPress}>
      <Text style={styles.forecastText}>{text}</Text>
      {IOS
        ? <Icon name="ChevronRight" color={palette.muted} size={16} strokeWidth={2.5} />
        : <MaterialIcon name="chevron_right" color={palette.muted} size={24} />}
    </Pressable>
  );
}

/** Lo que queda de los presupuestos del mes. */
export function LeftToSpend({ left, onPress }: { left: BudgetLeft; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const money = useMoney();
  const { locale, intl } = useTranslation();
  const until = homeT(locale, 'until', { date: new Date(left.until).toLocaleDateString(intl, { day: 'numeric', month: 'long' }) });
  const perDay = homeT(locale, 'perDay', { amount: money(left.perDayCents) });
  return (
    <Pressable
      testID="home-left-to-spend"
      accessibilityRole="button"
      accessibilityLabel={`${homeT(locale, 'leftToSpend')}: ${money(left.leftCents)}, ${perDay}, ${until}`}
      style={styles.card}
      onPress={onPress}>
      <View style={styles.leftRow}>
        <View style={styles.leftCopy}>
          <Text style={styles.cardLabel}>{homeT(locale, 'leftToSpend')}</Text>
          <Text style={[styles.cardAmount, left.leftCents < 0 && styles.negative]} numberOfLines={1} adjustsFontSizeToFit>{money(left.leftCents)}</Text>
        </View>
        <View style={styles.perDayCopy}>
          <Text style={styles.perDay}>{perDay}</Text>
          <Text style={styles.until}>{until}</Text>
        </View>
      </View>
      <View style={[styles.progress, IOS && styles.progressTrack]}>
        <View style={[styles.indicator, { flex: left.spentRatio }]} />
        <View style={[!IOS && styles.track, { flex: 1 - left.spentRatio }]} />
      </View>
    </Pressable>
  );
}

/** Revisión diaria de la racha: la fila sustituye a la tarjeta de racha en Inicio. */
export function DailyReviewRow({ state, onActivate, onReview, onProgress }: {
  state: StreakState;
  onActivate: () => void;
  onReview: () => void;
  onProgress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { t, locale } = useTranslation();
  if (!state.settings.showHomeCard) return null;
  const { enabled } = state.settings;
  const { todayConfirmed, continuity, currentStreak, bestStreak } = state.summary;
  const streak = continuity === 'BROKEN'
    ? t('streak.bestCount', { count: bestStreak })
    : currentStreak === 1 ? homeT(locale, 'reviewStreakOne')
      : currentStreak > 1 ? homeT(locale, 'reviewStreak', { count: currentStreak })
        : t('streak.noMovementsHint');
  const title = !enabled ? t('streak.activateTitle') : todayConfirmed ? t('streak.todayDone') : homeT(locale, 'reviewTitle');
  const detail = !enabled ? t('streak.activateBody') : streak;
  const action = !enabled
    ? { label: homeT(locale, 'activate'), press: onActivate }
    : todayConfirmed
      ? { label: t('streak.progress'), press: onProgress }
      : { label: homeT(locale, 'reviewYes'), press: onReview };
  return (
    <View style={styles.review}>
      <Pressable testID="home-streak" style={styles.reviewCopy} disabled={!enabled}
        accessibilityRole={enabled ? 'button' : undefined}
        accessibilityLabel={enabled ? `${t('streak.progress')}. ${title} ${detail}` : undefined}
        onPress={onProgress}>
        <Text style={styles.reviewTitle}>{title}</Text>
        <Text style={styles.reviewDetail}>{detail}</Text>
      </Pressable>
      <Pressable testID="home-streak-action" accessibilityRole="button" style={styles.reviewButton} onPress={action.press}>
        <Text style={styles.reviewAction}>{action.label}</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    forecast: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: IOS ? 44 : 48 },
    forecastText: { flex: 1, fontSize: IOS ? 15 : 14, lineHeight: 20, color: c.ink },
    card: { backgroundColor: IOS ? c.faint : c.surface, borderRadius: IOS ? 26 : 12, padding: 16, gap: 12 },
    leftRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 },
    leftCopy: { flexShrink: 1, gap: IOS ? 3 : 4 },
    perDayCopy: { alignItems: 'flex-end', gap: IOS ? 3 : 4 },
    cardLabel: { fontSize: IOS ? 15 : 14, color: c.muted },
    cardAmount: { fontSize: IOS ? 26 : 28, fontWeight: IOS ? '700' : '500', color: c.ink },
    negative: { color: c.expense },
    perDay: { fontSize: IOS ? 15 : 14, fontWeight: IOS ? '600' : '500', color: c.ink },
    until: { fontSize: IOS ? 13 : 12, color: c.muted },
    progress: { flexDirection: 'row', height: IOS ? 6 : 8, gap: IOS ? 0 : 4 },
    progressTrack: { backgroundColor: c.raised, borderRadius: 3, overflow: 'hidden' },
    indicator: { backgroundColor: c.primary, borderRadius: 4 },
    track: { backgroundColor: c.raised, borderRadius: 4 },
    review: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: IOS ? 4 : 0 },
    reviewCopy: { flex: 1, gap: 2, minHeight: 44, justifyContent: 'center' },
    reviewTitle: { fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '400', color: c.ink },
    reviewDetail: { fontSize: IOS ? 15 : 14, color: c.muted },
    reviewButton: {
      minHeight: 44, paddingHorizontal: IOS ? 18 : 24, borderRadius: 22,
      alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft,
    },
    reviewAction: { fontSize: IOS ? 17 : 14, fontWeight: IOS ? '600' : '500', color: IOS ? c.primary : c.ink },
  });
