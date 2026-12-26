import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { activateStreaks, getOrCreateStreakSettings, updateStreakSettings } from '../../db/streaks';
import type StreakSettings from '../../db/models/StreakSettings';
import { useTranslation } from '../../i18n';
import { useSettingsText } from '../../i18n/screens/settings';
import { reconcileStreakReminder } from '../../notifications/streakReminders';
import { usePalette, useThemedStyles } from '../../theme';
import { MaterialIcon } from '../icons';
import { useToast } from '../Toast';
import { Body, Field } from './kit';
import GlyphIcon from './SettingsSheet.icons';
import { ControlRow, Group, IconTile } from './SettingsSheet.parts';
import SheetScaffold from './SheetScaffold';
import Toggle from './Toggle';
import { makeStyles } from './StreakSettingsSheet.styles';

interface StreakSettingsSheetProps {
  db: Database;
  isOpen: boolean;
  onClose: () => void;
  onChanged: () => void;
  presentation?: 'sheet' | 'page';
}

export default function StreakSettingsSheet({ db, isOpen, onClose, onChanged, presentation = 'sheet' }: StreakSettingsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const text = useSettingsText();
  const { showError } = useToast();
  const [settings, setSettings] = useState<StreakSettings | null>(null);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [editingTime, setEditingTime] = useState(false);

  useEffect(() => {
    setEditingTime(false);
    if (!isOpen) { return; }
    getOrCreateStreakSettings(db)
      .then(next => {
        setSettings(next);
        setReminderTime(next.reminderLocalTime ?? '20:00');
      })
      .catch(error => showError(error, 'errors.streakLoad'));
  }, [db, isOpen, showError]);

  const change = async (changes: Parameters<typeof updateStreakSettings>[1]) => {
    try {
      const next = await updateStreakSettings(db, changes);
      setSettings(next);
      await reconcileStreakReminder(db, locale);
      onChanged();
    } catch (error) {
      showError(error, 'errors.streakSave');
    }
  };

  const enabled = Boolean(settings?.enabled);
  const setEnabled = (value: boolean) => {
    if (value) {
      activateStreaks(db)
        .then(async next => { setSettings(next); await reconcileStreakReminder(db, locale); onChanged(); })
        .catch(error => showError(error, 'errors.streakSave'));
    } else {
      change({ enabled: false, reminderEnabled: false });
    }
  };
  const zone = t('streak.timeZone', { zone: settings?.reviewTimeZone ?? 'UTC' });
  const toggle = (testID: string, title: string, value: boolean, onChange: (next: boolean) => void, detail?: string) => (
    <ControlRow title={title} detail={detail} trailing={<Toggle testID={testID} value={value} onValueChange={onChange} />} />
  );

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={t('streak.settings')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      presentation={presentation}>
      <Body style={styles.body}>
        <Group>
          {toggle('streak-enabled', t('streak.settings'), enabled, setEnabled, t('streak.activateBody'))}
          {enabled ? toggle('streak-home', t('streak.hideHome'), settings?.showHomeCard ?? true, value => change({ showHomeCard: value })) : null}
          {enabled ? toggle('streak-celebrations', t('streak.celebrations'), settings?.celebrationsEnabled ?? true, value => change({ celebrationsEnabled: value })) : null}
          {enabled ? toggle('streak-reminder', t('streak.reminder'), settings?.reminderEnabled ?? false, value => change({ reminderEnabled: value, reminderLocalTime: reminderTime })) : null}
        </Group>
        {enabled && settings?.reminderEnabled ? (
          <>
            <Group>
              <ControlRow
                testID="streak-time-row"
                title={text('reminderTime')}
                detail={zone}
                onPress={() => setEditingTime(value => !value)}
                leading={<IconTile><GlyphIcon name="calendarCheck" color={palette.ink} size={20} /></IconTile>}
                trailing={
                  <>
                    <Text style={styles.time}>{reminderTime}</Text>
                    <MaterialIcon name="chevron_right" color={palette.muted} size={18} />
                  </>
                }
              />
            </Group>
            {editingTime ? (
              <Field
                testID="streak-time"
                label={t('streak.reminderTime')}
                value={reminderTime}
                onChangeText={setReminderTime}
                onBlur={() => change({ reminderLocalTime: reminderTime })}
                keyboardType="numbers-and-punctuation"
                placeholder="20:00"
              />
            ) : null}
          </>
        ) : <Text style={styles.zone}>{zone}</Text>}
      </Body>
    </SheetScaffold>
  );
}
