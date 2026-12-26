/** "Repetir" del registro: hoja de opciones y alta atómica de movimiento + regla. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { prepareNewTransaction } from '../../db/operations';
import type RecurringRule from '../../db/models/RecurringRule';
import { useTranslation } from '../../i18n';
import { entryT } from '../../i18n/screens/entry';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';
import { advanceSchedule, isoWeekday, type Schedule } from '../../utils/schedule';
import { Icon } from '../icons';
import { Button, Footer } from './kit';
import SheetScaffold from './SheetScaffold';

export type RepeatChoice = 'weekly' | 'monthly' | null;

function scheduleFor(frequency: 'weekly' | 'monthly', fromMs: number): Schedule {
  const from = new Date(fromMs);
  return { frequency, day: frequency === 'weekly' ? isoWeekday(from) : from.getDate() };
}

/** Las próximas fechas tras el movimiento que se guarda ahora. */
export function nextRuns(frequency: 'weekly' | 'monthly', occurredOn: number, count: number, now = Date.now()): number[] {
  const schedule = scheduleFor(frequency, occurredOn);
  const runs: number[] = [];
  // Un movimiento fechado en el pasado no rellena los periodos intermedios.
  let at = Math.max(occurredOn, now);
  while (runs.length < count) {
    at = advanceSchedule(schedule, at);
    runs.push(at);
  }
  return runs;
}

/** El movimiento de hoy y su regla se guardan juntos o no se guarda ninguno. */
export async function createRepeatingEntry(
  db: Database,
  input: Parameters<typeof prepareNewTransaction>[1],
  frequency: 'weekly' | 'monthly',
  now = Date.now(),
): Promise<void> {
  const occurredOn = input.occurredOn ?? now;
  const { day } = scheduleFor(frequency, occurredOn);
  const [nextRun] = nextRuns(frequency, occurredOn, 1, now);
  await db.write(async () => {
    const tx = await prepareNewTransaction(db, { ...input, occurredOn });
    const rule = db.get<RecurringRule>('recurring_rules').prepareCreate(r => {
      r.accountId = tx.accountId;
      r.categoryId = input.categoryId!;
      r.kind = input.kind as RecurringRule['kind'];
      // En la divisa de la cuenta, también si se capturó en otra.
      r.amountCents = tx.amountCents;
      r.note = (input.note ?? '').trim();
      r.frequency = frequency;
      r.scheduleDay = day!;
      r.nextRun = nextRun;
      r.active = true;
      r.createdAt = now;
      r.updatedAt = now;
    });
    await db.batch(tx, rule);
  });
}

export const formatRuns = (runs: number[], locale: 'en' | 'es', month: 'short' | 'long') =>
  runs.map(at => new Date(at).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', { day: 'numeric', month })).join(', ');

export function RepeatSheet({ visible, value, occurredOn, onChange, onCustom, onClose }: {
  visible: boolean;
  value: RepeatChoice;
  occurredOn: number;
  onChange: (value: RepeatChoice) => void;
  onCustom: () => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const date = new Date(occurredOn);
  const weekday = date.toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', { weekday: 'long' });
  // "Los sábados" / "los domingos": en español solo estos dos cambian en plural.
  const day = locale === 'es' && (date.getDay() === 0 || date.getDay() === 6) ? `${weekday}s` : weekday;
  const upcoming = value
    ? formatRuns(nextRuns(value, occurredOn, 3), locale, IOS ? 'long' : 'short')
    : '';
  const options: { id: RepeatChoice | 'custom'; label: string; detail?: string }[] = [
    { id: null, label: IOS ? entryT(locale, 'never') : t('entry.noRepeat') },
    { id: 'weekly', label: entryT(locale, 'weekly'), detail: entryT(locale, 'weeklyOn', { day }) },
    {
      id: 'monthly',
      label: entryT(locale, 'monthly'),
      detail: [
        entryT(locale, 'monthlyOn', { day: date.getDate() }),
        !IOS && value === 'monthly' ? entryT(locale, 'upcoming', { dates: upcoming }) : null,
      ].filter(Boolean).join('. '),
    },
    { id: 'custom', label: entryT(locale, 'custom'), detail: IOS ? undefined : entryT(locale, 'customHint') },
  ];

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={entryT(locale, 'repeatTitle')}
      accent={palette.ink}
      accentSoft={palette.surface}
      showSheetTitle={false}
      fixedContent={<Text style={styles.title} accessibilityRole="header">{entryT(locale, 'repeatTitle')}</Text>}
      footer={IOS ? undefined : <Footer><Button testID="repeat-done" label={entryT(locale, 'done')} onPress={onClose} /></Footer>}>
      <View style={styles.list}>
        {options.map((option, index) => {
          const selected = option.id === value;
          return (
            <Pressable
              key={option.id ?? 'none'}
              testID={`repeat-${option.id ?? 'none'}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.detail ? `${option.label}, ${option.detail}` : option.label}
              style={[styles.option, IOS && index > 0 && styles.divider]}
              onPress={() => {
                if (option.id === 'custom') {
                  onClose();
                  onCustom();
                  return;
                }
                onChange(option.id);
                if (IOS) {
                  onClose();
                }
              }}>
              {IOS ? null : (
                <View style={[styles.radio, selected && styles.radioSelected]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
              )}
              <View style={styles.copy}>
                <Text style={styles.label}>{option.label}</Text>
                {!IOS && option.detail ? <Text style={styles.detail}>{option.detail}</Text> : null}
              </View>
              {IOS && option.detail ? <Text style={styles.value}>{option.detail}</Text> : null}
              {IOS && selected ? <Icon name="Check" color={palette.primary} size={20} /> : null}
              {IOS && option.id === 'custom' ? <Icon name="ChevronRight" color={palette.muted} size={18} /> : null}
            </Pressable>
          );
        })}
      </View>
      {IOS && value ? <Text style={styles.footnote}>{entryT(locale, 'autoLogged', { dates: upcoming })}</Text> : null}
    </SheetScaffold>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    title: IOS
      ? { color: c.ink, fontSize: 17, fontWeight: '600', textAlign: 'center', paddingVertical: 10 }
      : { color: c.ink, fontSize: 24, lineHeight: 32, paddingHorizontal: 16, paddingBottom: 8 },
    list: IOS
      ? { marginHorizontal: 16, borderRadius: 26, overflow: 'hidden', backgroundColor: c.raised }
      : { paddingHorizontal: 16 },
    option: { minHeight: IOS ? 50 : 68, flexDirection: 'row', alignItems: 'center', gap: IOS ? 8 : 16, paddingHorizontal: IOS ? 16 : 0 },
    divider: { borderTopWidth: 1, borderTopColor: c.outline },
    radio: { width: 20, height: 20, marginHorizontal: 2, borderRadius: 10, borderWidth: 2, borderColor: c.muted, alignItems: 'center', justifyContent: 'center' },
    radioSelected: { borderColor: c.primary },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary },
    copy: { flex: 1, gap: 2 },
    label: { color: c.ink, fontSize: IOS ? 17 : 16 },
    detail: { color: c.muted, fontSize: 14 },
    value: { color: c.muted, fontSize: 17 },
    footnote: { color: c.muted, fontSize: 13, paddingHorizontal: 32, paddingTop: 10 },
  });
