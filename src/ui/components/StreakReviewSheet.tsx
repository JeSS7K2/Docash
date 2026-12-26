import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type Transaction from '../../db/models/Transaction';
import type Category from '../../db/models/Category';
import { getStreakState, getTodayTransactions, confirmToday, StreakError, type StreakState } from '../../db/streaks';
import { useMoney } from '../../state/useMoney';
import { useSettings } from '../../state/useSettings';
import { intlLocale, useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { reconcileStreakReminder } from '../../notifications/streakReminders';
import { categoryLabel } from '../categoryLabel';
import { CategoryIcon, MaterialIcon } from '../icons';
import { useToast } from '../Toast';
import { Body, Button, Card, Footer, Stat } from './kit';
import { Group } from './SettingsSheet.parts';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './StreakReviewSheet.styles';

interface StreakReviewSheetProps {
  db: Database;
  isOpen: boolean;
  onClose: () => void;
  onAddMovement: () => void;
  onEditMovement: (id: string) => void;
  onChanged: () => void;
  presentation?: 'sheet' | 'page';
}

/** «Viernes, 25 de diciembre» a partir de la fecha local `AAAA-MM-DD`. */
function longDate(localDate: string, locale: string): string {
  const [year, month, day] = localDate.split('-').map(Number);
  const value = new Date(year, month - 1, day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function StreakReviewSheet({
  db,
  isOpen,
  onClose,
  onAddMovement,
  onEditMovement,
  onChanged,
  presentation = 'sheet',
}: StreakReviewSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const money = useMoney();
  const { t } = useTranslation();
  const locale = useSettings(s => s.locale);
  const { showError, showToast } = useToast();
  const [state, setState] = useState<StreakState | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const nextState = await getStreakState(db);
      const today = await getTodayTransactions(db, nextState.settings.reviewTimeZone, Date.now());
      const nextCategories = await db.get<Category>('categories').query().fetch();
      setState(nextState);
      setTransactions(today);
      setCategories(nextCategories);
    } catch (error) {
      showError(error, 'errors.streakLoad');
    }
  };

  useEffect(() => {
    if (isOpen) {
      load().catch(error => showError(error, 'errors.streakLoad'));
    }
    // The sheet is deliberately refreshed only when opened; transaction entry refreshes it on return.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, db]);

  const confirm = async () => {
    if (saving || !state) { return; }
    setSaving(true);
    try {
      const method = transactions.length ? 'reviewed' : 'no_movements';
      const result = await confirmToday(db, method, undefined);
      showToast(t('streak.success', { count: result.summary.currentStreak }), 'success');
      await reconcileStreakReminder(db, locale);
      await load();
      onChanged();
    } catch (error) {
      if (error instanceof StreakError && error.code === 'movements_exist') {
        showToast(t('errors.streakMovements'));
        await load();
      } else if (error instanceof StreakError && error.code === 'clock_rewound') {
        showToast(t('streak.clockWarning'));
      } else {
        showError(error, 'errors.streakSave');
      }
    } finally {
      setSaving(false);
    }
  };

  const income = transactions.filter(item => item.kind === 'income').reduce((sum, item) => sum + item.amountCents, 0);
  const expenses = transactions.filter(item => item.kind === 'expense').reduce((sum, item) => sum + item.amountCents, 0);
  const confirmed = state?.summary.todayConfirmed;
  const todayReview = state?.reviews.find(review => review.localDate === state.currentDate);
  const newSinceReview = Boolean(confirmed && todayReview && transactions.some(item => item.updatedAt > todayReview.confirmedAtUtc));

  const row = (transaction: Transaction) => {
    const incomeRow = transaction.kind === 'income';
    const category = categories.find(item => item.id === transaction.categoryId);
    const title = category ? categoryLabel(category, t) : t('entry.selectCategory');
    const amount = `${incomeRow ? '+' : '−'}${money(transaction.amountCents)}`;
    const color = incomeRow ? palette.income : palette.expense;
    return (
      <Pressable key={transaction.id} accessibilityRole="button"
        accessibilityLabel={[title, transaction.note, amount].filter(Boolean).join(', ')}
        style={styles.row} onPress={() => onEditMovement(transaction.id)}>
        <View style={[styles.tile, { backgroundColor: incomeRow ? palette.incomeSoft : palette.expenseSoft }]}>
          <CategoryIcon id={category?.id} icon={category?.icon} color={color} size={20} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {transaction.note ? <Text style={styles.meta} numberOfLines={1}>{transaction.note}</Text> : null}
        </View>
        <Text style={[styles.amount, { color }]}>{amount}</Text>
      </Pressable>
    );
  };

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={t('streak.reviewToday')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      presentation={presentation}
      pageHeaderMode="close"
      footer={
        <Footer>
          {confirmed ? null : <Text style={styles.question}>{t('streak.reviewQuestion')}</Text>}
          <Button testID="streak-add-movement" kind="soft" label={t('streak.addMovement')} onPress={onAddMovement} />
          {confirmed ? null : (
            <Button testID="streak-confirm" disabled={saving} onPress={() => { void confirm(); }}
              label={transactions.length ? t('streak.reviewed') : t('streak.noMovements')} />
          )}
        </Footer>
      }>
      <Body style={styles.body}>
        {state?.clockRewound ? <Text style={styles.warning}>{t('streak.clockWarning')}</Text> : null}
        <Text style={styles.date}>{state ? longDate(state.currentDate, intlLocale(locale)) : t('streak.today')}</Text>
        {transactions.length ? (
          <>
            <View style={styles.stats}>
              <Stat value={money(income)} label={t('streak.income')} color={palette.income} />
              <Stat value={money(expenses)} label={t('streak.expenses')} color={palette.expense} />
            </View>
            <Group>{transactions.map(row)}</Group>
          </>
        ) : (
          <Card style={styles.empty}>
            <MaterialIcon name="check" color={palette.primary} size={28} />
            <Text style={styles.emptyText}>{t('streak.noMovementsHint')}</Text>
          </Card>
        )}
        {confirmed ? (
          <>
            <View style={styles.confirmedCard}>
              <MaterialIcon name="check" color={palette.income} size={22} />
              <Text style={styles.confirmedText}>{t('streak.todayDone')}</Text>
            </View>
            {newSinceReview ? <Text style={styles.newSinceReview}>{t('streak.newSinceReview')}</Text> : null}
          </>
        ) : null}
      </Body>
    </SheetScaffold>
  );
}
