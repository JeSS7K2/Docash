import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { RotateCcw } from 'react-native-feather';
import type { Database } from '@nozbe/watermelondb';
import type MilestoneUnlock from '../../db/models/MilestoneUnlock';
import { getStreakState } from '../../db/streaks';
import type { DerivedDay } from '../../streaks/domain';
import { useTranslation, type TranslationKey } from '../../i18n';
import { useSettingsText } from '../../i18n/screens/settings';
import { usePalette, useThemedStyles } from '../../theme';
import { Icon, MaterialIcon } from '../icons';
import { useToast } from '../Toast';
import { Body, Button, Footer, Row, SectionLabel, Stat } from './kit';
import { Group } from './SettingsSheet.parts';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './StreakProgressSheet.styles';

interface StreakProgressSheetProps {
  db: Database;
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  presentation?: 'sheet' | 'page';
}

export default function StreakProgressSheet({ db, isOpen, onClose, onOpenSettings, presentation = 'sheet' }: StreakProgressSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  const text = useSettingsText();
  const { showError } = useToast();
  const [state, setState] = useState<Awaited<ReturnType<typeof getStreakState>> | null>(null);
  const [milestones, setMilestones] = useState<MilestoneUnlock[]>([]);

  useEffect(() => {
    if (!isOpen) { return; }
    Promise.all([
      getStreakState(db),
      db.get<MilestoneUnlock>('milestone_unlocks').query().fetch(),
    ])
      .then(([nextState, nextMilestones]) => {
        setState(nextState);
        setMilestones(nextMilestones);
      })
      .catch(error => showError(error, 'errors.streakLoad'));
  }, [db, isOpen, showError]);

  const statusText = (day: DerivedDay) => {
    const labels = {
      CONFIRMED: 'streak.confirmed',
      REST: 'streak.rest',
      MISSED: 'streak.missed',
      TODAY_PENDING: 'streak.pending',
      FUTURE: 'streak.future',
      BEFORE_START: 'streak.beforeStart',
    } as const;
    return t(labels[day.status]);
  };
  const stat = (value: number | undefined, label: string, color?: string) => (
    <Stat value={String(value ?? 0)} label={label} color={color} />
  );

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={text('progressTitle')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      presentation={presentation}
      footer={<Footer><Button testID="streak-open-settings" kind="outline" label={t('streak.settings')} onPress={onOpenSettings} /></Footer>}>
      <Body style={styles.body}>
        <View style={styles.stats}>
          {stat(state?.summary.currentStreak, t('streak.current'), palette.primary)}
          {stat(state?.summary.bestStreak, t('streak.best'))}
          {stat(state?.summary.totalReviewedDays, t('streak.total'))}
        </View>
        <SectionLabel>{t('streak.week')}</SectionLabel>
        <View style={styles.week}>
          {(state?.week ?? []).map(day => {
            const confirmed = day.status === 'CONFIRMED';
            const rest = day.status === 'REST';
            const missed = day.status === 'MISSED';
            return (
              <View key={day.localDate} style={styles.day} accessible accessibilityLabel={`${day.localDate}: ${statusText(day)}`}>
                <View style={[styles.dot, confirmed && styles.confirmed, rest && styles.rest, missed && styles.missed]}>
                  {confirmed ? <MaterialIcon name="check" color={palette.onAction} size={16} />
                    : rest ? <Icon name="Moon" color={palette.muted} size={14} />
                      : missed ? <RotateCcw width={14} height={14} color={palette.expense} /> : null}
                </View>
                <Text style={styles.dayLabel}>{Number(day.localDate.slice(-2))}</Text>
              </View>
            );
          })}
        </View>
        <Text style={styles.helper}>{t('streak.restExplanation')}</Text>
        <SectionLabel>{t('streak.milestones')}</SectionLabel>
        {milestones.length ? (
          <Group>
            {milestones.map(milestone => (
              <Row key={milestone.id} title={t(`streak.milestone.${milestone.milestone}` as TranslationKey)}
                trailing={<MaterialIcon name="check" color={palette.income} size={20} />} />
            ))}
          </Group>
        ) : <Text style={styles.helper}>{t('streak.notStarted')}</Text>}
      </Body>
    </SheetScaffold>
  );
}
