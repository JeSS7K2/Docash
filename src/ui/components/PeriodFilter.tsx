import React from 'react';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import { ChevronDown, ChevronLeft, ChevronRight } from 'react-native-feather';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { labelForPeriod, type PeriodKind } from '../../utils/dateRange';
import { makeStyles } from './PeriodFilter.styles';

interface PeriodFilterProps {
  period: PeriodKind;
  anchorMs: number;
  onPeriodChange: (period: PeriodKind) => void;
  onShift: (direction: 1 | -1) => void;
  /** Permite retroceder más allá del periodo actual (límite inferior). */
  canGoPrev?: boolean;
  canGoNext?: boolean;
  /**
   * `full`: navegación y chips de periodo. `spread`: solo la navegación, con las
   * flechas en los extremos. `title`: iPhone, mes como título y flechas a la derecha.
   */
  variant?: 'full' | 'spread' | 'title';
  /** Solo `title`: abre los filtros al tocar el nombre del periodo. */
  onPressLabel?: () => void;
}

const PERIODS: { key: PeriodKind; labelKey: 'period.day' | 'period.week' | 'period.month' | 'period.year' | 'period.all' }[] = [
  { key: 'day', labelKey: 'period.day' },
  { key: 'week', labelKey: 'period.week' },
  { key: 'month', labelKey: 'period.month' },
  { key: 'year', labelKey: 'period.year' },
  { key: 'all', labelKey: 'period.all' },
];

/** Selector de periodo + navegación ‹ › (oculta en "All time"). */
export default function PeriodFilter({
  period,
  anchorMs,
  onPeriodChange,
  onShift,
  canGoPrev = true,
  canGoNext = true,
  variant = 'full',
  onPressLabel,
}: PeriodFilterProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const showNav = period !== 'all';
  const prevEnabled = showNav && canGoPrev;
  const nextEnabled = showNav && canGoNext;
  const label = period === 'all' ? t('period.allTime') : labelForPeriod(period, anchorMs, locale === 'es' ? 'es-ES' : 'en-US');
  if (variant !== 'full') {
    const title = variant === 'title';
    const arrow = (direction: 1 | -1, enabled: boolean) => (
      <Pressable
        testID={direction < 0 ? 'period-prev' : 'period-next'}
        accessibilityRole="button"
        accessibilityLabel={t(direction < 0 ? 'period.prev' : 'period.next')}
        accessibilityState={{ disabled: !enabled }}
        style={[styles.navButton, !showNav && styles.navButtonHidden]}
        disabled={!enabled}
        onPress={() => onShift(direction)}>
        {direction < 0
          ? <ChevronLeft width={title ? 20 : 24} height={title ? 20 : 24} color={!enabled ? palette.outline : title ? palette.primary : palette.ink} strokeWidth={2} />
          : <ChevronRight width={title ? 20 : 24} height={title ? 20 : 24} color={!enabled ? palette.outline : title ? palette.primary : palette.ink} strokeWidth={2} />}
      </Pressable>
    );
    const text = (
      <Text style={title ? styles.titleLabel : styles.spreadLabel} testID="period-label" numberOfLines={1}>
        {label.replace(/^./, letter => letter.toUpperCase())}
      </Text>
    );
    return (
      <Box style={styles.spread}>
        {title ? (
          <Pressable style={styles.titleMenu} accessibilityRole="button" onPress={onPressLabel}>
            {text}
            <ChevronDown width={16} height={16} color={palette.primary} strokeWidth={2.5} />
          </Pressable>
        ) : arrow(-1, prevEnabled)}
        {title ? <Box style={styles.titleArrows}>{arrow(-1, prevEnabled)}{arrow(1, nextEnabled)}</Box> : <>{text}{arrow(1, nextEnabled)}</>}
      </Box>
    );
  }
  return (
    <Box style={styles.root}>
      <Box style={styles.nav}>
        <Pressable
          testID="period-prev"
          accessibilityRole="button"
          accessibilityLabel={t('period.prev')}
          style={[styles.navButton, !prevEnabled && styles.navButtonHidden]}
          disabled={!prevEnabled}
          onPress={() => onShift(-1)}>
          <ChevronLeft width={22} height={22} color={palette.ink} strokeWidth={2} />
        </Pressable>
        <Text style={styles.label} testID="period-label" numberOfLines={1}>
          {label}
        </Text>
        <Pressable
          testID="period-next"
          accessibilityRole="button"
          accessibilityLabel={t('period.next')}
          style={[styles.navButton, !showNav && styles.navButtonHidden]}
          disabled={!showNav}
          onPress={() => onShift(1)}>
          <ChevronRight width={22} height={22} color={palette.ink} strokeWidth={2} />
        </Pressable>
      </Box>
      <Box style={styles.chips}>
        {PERIODS.map(p => {
          const active = p.key === period;
          const chipLabel = t(p.labelKey);
          return (
            <Pressable
              key={p.key}
              testID={`period-${p.key}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={chipLabel}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onPeriodChange(p.key)}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{chipLabel}</Text>
            </Pressable>
          );
        })}
      </Box>
    </Box>
  );
}
