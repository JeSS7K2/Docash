import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { useSettingsText } from '../../i18n/screens/settings';
import { useThemedStyles } from '../../theme';
import type { StreakState } from '../../db/streaks';
import { makeStyles } from './StreakCard.styles';

interface StreakCardProps {
  state: StreakState | null;
  onActivate: () => void;
  onReview: () => void;
  onProgress: () => void;
}

/** Fila de revisión diaria de Inicio («Daily Review» en el diseño). El texto
 * abre el progreso; el botón, la revisión. */
export default function StreakCard({ state, onActivate, onReview, onProgress }: StreakCardProps) {
  const styles = useThemedStyles(makeStyles);
  const { t } = useTranslation();
  const text = useSettingsText();

  if (!state || !state.settings.showHomeCard) {
    return null;
  }

  let title: string;
  let body: string;
  let action: string;
  let onAction = onReview;
  if (!state.settings.enabled) {
    title = t('streak.activateTitle');
    body = t('streak.activateBody');
    action = t('streak.activate');
    onAction = onActivate;
  } else {
    const { summary } = state;
    const soFar = summary.currentStreak > 0 ? text('soFar', { count: summary.currentStreak }) : text('firstDay');
    const yesterdayWasRest = state.history[state.history.length - 2]?.status === 'REST';
    if (summary.todayConfirmed) {
      title = t('streak.todayDone');
      body = soFar;
      action = text('viewProgress');
      onAction = onProgress;
    } else if (summary.continuity === 'BROKEN') {
      title = t('streak.broken');
      body = t('streak.bestCount', { count: summary.bestStreak });
      action = text('review');
    } else {
      title = text('todayLeft');
      body = yesterdayWasRest ? t('streak.restMessage') : soFar;
      action = text('yesAll');
    }
  }

  return (
    <View style={styles.row} testID="streak-card">
      <Pressable
        testID="streak-card-progress"
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${body}`}
        disabled={!state.settings.enabled}
        onPress={onProgress}
        style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </Pressable>
      <Pressable testID="streak-card-action" accessibilityRole="button" accessibilityLabel={action} style={styles.button} onPress={onAction}>
        <Text style={styles.buttonText}>{action}</Text>
      </Pressable>
    </View>
  );
}
