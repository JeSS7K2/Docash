import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { getCategoriesByUsage } from '../../db/categories';
import { createTransaction } from '../../db/operations';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import { useQuickAdd } from '../../state/useQuickAdd';
import { useSettings } from '../../state/useSettings';
import { useTranslation } from '../../i18n';
import { entryT } from '../../i18n/screens/entry';
import { usePalette, useThemedStyles } from '../../theme';
import { playSound } from '../../services/sound';
import { currencyScale } from '../../utils/fx';
import { categoryLabel } from '../categoryLabel';
import { categoryIconName, MaterialIcon } from '../icons';
import { useToast } from '../Toast';
import CategoryPickerModal from './CategoryPickerModal';
import { Body, Button, Field, Footer, SectionLabel } from './kit';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './QuickAddSheet.styles';

const STEP = 100;

/** Anotar desde el widget: importe con − / +, categoría y comentario. */
export default function QuickAddSheet({ db }: { db: Database }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale, intl } = useTranslation();
  const { showError } = useToast();
  const open = useQuickAdd(s => s.open);
  const kind = useQuickAdd(s => s.kind);
  const close = useQuickAdd(s => s.close);
  const notes = useSettings(s => s.noteHistory);

  const [amountCents, setAmountCents] = useState(0);
  const [cats, setCats] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [note, setNote] = useState('');
  const [noteFocused, setNoteFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const reload = useCallback(async () => {
    const list = await getCategoriesByUsage(db, kind);
    setCats(list);
    setCategoryId(current =>
      list.some(c => c.id === current && !c.isHidden) ? current : list.find(c => !c.isHidden)?.id ?? null);
  }, [db, kind]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setAmountCents(0);
    setCategoryId(null);
    setAccount(null);
    setPickerOpen(false);
    setNote(useSettings.getState().noteHistory[0] ?? '');
    reload().catch(error => showError(error, 'errors.categoriesLoad'));
    db.get<Account>('accounts').query().fetch()
      .then(rows => setAccount(rows.filter(row => !row.isArchived).sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null))
      .catch(error => showError(error, 'errors.accountsLoad'));
  }, [open, db, reload, showError]);

  if (!open) {
    return null;
  }

  const category = cats.find(c => c.id === categoryId);
  const accent = kind === 'income' ? palette.income : palette.expense;
  const scale = account ? account.currencyScale ?? currencyScale(account.currency) : 2;
  const amount = (amountCents / 10 ** scale).toLocaleString(intl, { minimumFractionDigits: scale, maximumFractionDigits: scale });
  const canConfirm = amountCents > 0 && Boolean(category) && Boolean(account);

  const confirm = async () => {
    if (!category || !account || amountCents <= 0) {
      playSound('error');
      return;
    }
    try {
      await createTransaction(db, {
        accountId: account.id,
        categoryId: category.id,
        kind,
        amountCents,
        note,
        occurredOn: Date.now(),
      });
      playSound(kind);
      close();
    } catch (error) {
      playSound('error');
      showError(error, 'errors.entrySave');
    }
  };

  const step = (testID: string, icon: 'add' | 'remove', label: string, delta: number) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={styles.stepper}
      onPress={() => setAmountCents(value => Math.max(0, value + delta))}>
      <MaterialIcon name={icon} color={palette.ink} size={20} />
    </Pressable>
  );

  return (
    <>
      <SheetScaffold
        isOpen={open}
        onClose={close}
        title={kind === 'income' ? t('entry.newIncome') : t('entry.newExpense')}
        accent={accent}
        accentSoft={kind === 'income' ? palette.incomeSoft : palette.expenseSoft}
        presentation="page"
        pageHeaderMode="close"
        footer={<Footer><Button testID="quickadd-confirm" label={t('quickadd.confirm')} disabled={!canConfirm} onPress={confirm} /></Footer>}>
        <Body>
          <View style={styles.amountBlock}>
            <Text style={styles.amountLabel}>{entryT(locale, 'amountLabel')}</Text>
            <View style={styles.stepperRow}>
              {step('quickadd-minus', 'remove', entryT(locale, 'decrease'), -STEP)}
              <Text testID="quickadd-amount" style={[styles.amount, { color: accent }]}>
                {`${kind === 'income' ? '+' : '−'}${amount}`}
              </Text>
              {step('quickadd-plus', 'add', entryT(locale, 'increase'), STEP)}
            </View>
          </View>

          <SectionLabel>{t('quickadd.categoryLabel')}</SectionLabel>
          <Pressable
            testID="quickadd-category"
            accessibilityRole="button"
            accessibilityLabel={`${t('quickadd.categoryLabel')}: ${category ? categoryLabel(category, t) : entryT(locale, 'chooseCategory')}`}
            style={styles.categoryRow}
            onPress={() => setPickerOpen(true)}>
            <View style={[styles.leading, { backgroundColor: kind === 'income' ? palette.incomeSoft : palette.expenseSoft }]}>
              <MaterialIcon name={category ? categoryIconName(category.id, category.icon) : 'category'} color={accent} size={20} />
            </View>
            <Text style={styles.categoryName} numberOfLines={1}>
              {category ? categoryLabel(category, t) : entryT(locale, 'chooseCategory')}
            </Text>
            <MaterialIcon name="chevron_right" color={palette.muted} size={18} />
          </Pressable>

          <SectionLabel>{t('quickadd.commentLabel')}</SectionLabel>
          <Field
            testID="quickadd-note"
            accessibilityLabel={t('quickadd.commentLabel')}
            value={note}
            onChangeText={setNote}
            onFocus={() => setNoteFocused(true)}
            onBlur={() => setNoteFocused(false)}
            maxLength={280}
          />
          {noteFocused && notes.length > 0 ? (
            <View style={styles.notes}>
              {notes.map(item => (
                <Pressable key={item} accessibilityRole="button" hitSlop={4} style={styles.noteChip} onPress={() => setNote(item)}>
                  <Text style={styles.noteChipText} numberOfLines={1}>{item}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </Body>
      </SheetScaffold>
      <CategoryPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        db={db}
        categories={cats}
        selectedId={categoryId}
        kind={kind}
        onSelect={setCategoryId}
        onChanged={reload}
      />
    </>
  );
}
