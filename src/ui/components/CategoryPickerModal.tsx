import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type { DirtyRaw } from '@nozbe/watermelondb/RawRecord';
import {
  canHideCategory,
  createCategory,
  getCategoryUsage,
  hideCategory,
  restoreCategory,
} from '../../db/categories';
import { getBudgets } from '../../db/budgets';
import type Category from '../../db/models/Category';
import type { CategoryKind } from '../../db/models/Category';
import { categoryGroupOf, type CategoryGroup } from '../../db/seed';
import { useTranslation, type TranslationKey } from '../../i18n';
import { entryT } from '../../i18n/screens/entry';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { errorKey } from '../userError';
import { formatCents } from '../../utils/currency';
import { currencyScale } from '../../utils/fx';
import { categoryLabel } from '../categoryLabel';
import { CATEGORY_ICON_OPTIONS, categoryIconName, MaterialIcon, type MaterialIconName } from '../icons';
import { useToast } from '../Toast';
import CategoryTile from './CategoryTile';
import FullScreen from './EntrySheet.FullScreen';
import { Body, Button, Field, Footer, SectionLabel } from './kit';
import { makeStyles } from './CategoryPickerModal.styles';
import SheetScaffold from './SheetScaffold';

interface CategoryPickerModalProps {
  visible: boolean;
  onClose: () => void;
  db: Database;
  /** Todas las del tipo, quitadas incluidas; la lista separa por `isHidden`. */
  categories: Category[];
  kind: CategoryKind;
  selectedId: string | null;
  onSelect: (categoryId: string) => void;
  /** Se creó, quitó o recuperó una categoría: quien abre debe recargar su lista. */
  onChanged: () => Promise<void>;
}

const GROUPS: { id: CategoryGroup; label: TranslationKey }[] = [
  { id: 'custom', label: 'categories.group.custom' },
  { id: 'food', label: 'categories.group.food' },
  { id: 'home', label: 'categories.group.home' },
  { id: 'transport', label: 'categories.group.transport' },
  { id: 'personal', label: 'categories.group.personal' },
  { id: 'leisure', label: 'categories.group.leisure' },
  { id: 'income', label: 'categories.group.income' },
];

type Mode = 'pick' | 'edit' | 'create';
interface Undo {
  id: string;
  message: string;
  budgets: DirtyRaw[];
}

const DEFAULT_ICON: MaterialIconName = 'favorite';
// Primero los del diseño; detrás, el resto del catálogo.
const FIRST_ICONS: MaterialIconName[] = [
  'favorite', 'fitness_center', 'pets', 'flight', 'school', 'redeem', 'local_cafe', 'shopping_cart',
  'directions_bike', 'directions_bus', 'build', 'cleaning_services', 'key', 'bolt', 'home', 'star',
];
const ICONS = [...FIRST_ICONS, ...CATEGORY_ICON_OPTIONS.filter(option => !FIRST_ICONS.includes(option))];
const ICON_ROWS = Array.from({ length: Math.ceil(ICONS.length / 4) }, (_, row) => ICONS.slice(row * 4, row * 4 + 4));
const PERIODS = { daily: 'perDay', weekly: 'perWeek', monthly: 'perMonth', custom: 'perPeriod' } as const;
const fold = (value: string) =>
  value.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Lista completa de categorías: elegir, crear, quitar y recuperar. */
export default function CategoryPickerModal({
  visible, onClose, db, categories, kind, selectedId, onSelect, onChanged,
}: CategoryPickerModalProps) {
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const { t, locale, intl } = useTranslation();
  const { showError } = useToast();
  const [mode, setMode] = useState<Mode>('pick');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<MaterialIconName>(DEFAULT_ICON);
  const [search, setSearch] = useState('');
  const [undo, setUndo] = useState<Undo | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      return;
    }
    setMode('pick');
    setName('');
    setIcon(DEFAULT_ICON);
    setSearch('');
    setUndo(null);
  }, [visible]);

  const run = async (task: () => Promise<void>, fallback: TranslationKey) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await task();
    } catch (error) {
      showError(error, fallback);
    } finally {
      setBusy(false);
    }
  };

  // La página de alta tapa el aviso emergente: el error va en un diálogo.
  const submitNew = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const category = await createCategory(db, { name, icon, kind });
      await onChanged();
      onSelect(category.id);
      onClose();
    } catch (error) {
      Alert.alert(t(errorKey(error, 'errors.categoryCreate')));
    } finally {
      setBusy(false);
    }
  };

  const hide = (category: Category, recurring: number) => run(async () => {
    const budgets = await hideCategory(db, category.id);
    const label = categoryLabel(category, t);
    setUndo({
      id: category.id,
      budgets,
      message: t(recurring > 0 ? 'categories.removedRecurring' : 'categories.removed', { name: label }),
    });
    await onChanged();
  }, 'errors.categoryUpdate');

  const requestHide = async (category: Category) => {
    try {
      const usage = await getCategoryUsage(db, category.id);
      if (usage.budgets === 0) {
        await hide(category, usage.recurring);
        return;
      }
      const label = categoryLabel(category, t);
      // Con un solo límite se dice cuál; con varios, el aviso general.
      const budgets = (await getBudgets(db)).filter(item => item.categoryId === category.id);
      const budget = budgets.length === 1 ? budgets[0] : null;
      const budgetCurrency = budget?.currencyCode ?? 'USD';
      Alert.alert(
        t('categories.removeTitle', { name: label }),
        [budget
          ? entryT(locale, 'removeLimit', {
            amount: formatCents(budget.amountCents, budgetCurrency, intl, currencyScale(budgetCurrency)),
            period: entryT(locale, PERIODS[budget.period ?? 'monthly']),
            name: label,
          })
          : t('categories.removeBudgetBody'), usage.recurring > 0 ? t('categories.removeRecurringBody') : null]
          .filter(Boolean).join('\n\n'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('categories.remove'), style: 'destructive', onPress: () => { hide(category, usage.recurring).catch(() => undefined); } },
        ],
      );
    } catch (error) {
      showError(error, 'errors.categoryUpdate');
    }
  };

  const restore = (id: string, budgets: DirtyRaw[] = []) => run(async () => {
    await restoreCategory(db, id, budgets);
    setUndo(null);
    await onChanged();
  }, 'errors.categoryUpdate');

  const editing = mode === 'edit';
  const ordered = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const shown = ordered.filter(category =>
    (!category.isHidden || (!editing && category.id === selectedId)) &&
    (editing || fold(categoryLabel(category, t)).includes(fold(search))));
  const removed = ordered.filter(category => category.isHidden);

  const title = t(mode === 'create' ? 'categories.new' : editing ? 'categories.edit' : 'categories.title');
  const headerButton = (label: string, testID: string, onPress: () => void) => (
    <Pressable testID={testID} accessibilityRole="button" style={styles.headerButton} onPress={onPress}>
      <Text style={styles.headerButtonText}>{label}</Text>
    </Pressable>
  );
  const roundButton = (glyph: MaterialIconName, label: string, testID: string, onPress: () => void, filled = false) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.round, filled && styles.roundFilled]}
      onPress={onPress}>
      <MaterialIcon name={glyph} color={filled ? palette.onAction : palette.ink} size={22} />
    </Pressable>
  );
  const leaveEdit = () => { setMode('pick'); setUndo(null); };
  const searchBox = (
    <View style={styles.search}>
      <MaterialIcon name="search" color={palette.muted} size={IOS ? 20 : 24} />
      <TextInput
        testID="category-search"
        value={search}
        onChangeText={setSearch}
        placeholder={IOS ? entryT(locale, 'searchShort') : t('categories.search')}
        accessibilityLabel={t('categories.search')}
        placeholderTextColor={palette.muted}
        style={styles.searchInput}
        autoCorrect={false}
        returnKeyType="search"
      />
    </View>
  );

  // iPhone: título centrado entre dos botones; buscar y crear van abajo.
  const header = (
    <View>
      <View style={styles.header}>
        {IOS ? (
          <View style={styles.side}>
            {editing ? null : roundButton('close', t('common.close'), 'category-close', onClose)}
          </View>
        ) : null}
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        {IOS ? (
          <View style={[styles.side, styles.sideEnd]}>
            {editing
              ? roundButton('check', t('categories.done'), 'category-mode-done', leaveEdit, true)
              : (
                <Pressable testID="category-edit" accessibilityRole="button" style={styles.pill} onPress={() => setMode('edit')}>
                  <Text style={styles.pillText}>{t('plan.edit')}</Text>
                </Pressable>
              )}
          </View>
        ) : editing ? headerButton(t('categories.done'), 'category-mode-done', leaveEdit) : (
          <>
            {headerButton(t('categories.create'), 'category-add', () => setMode('create'))}
            {headerButton(t('plan.edit'), 'category-edit', () => setMode('edit'))}
          </>
        )}
      </View>
      {!IOS && !editing ? searchBox : null}
      {editing ? <Text style={styles.hint}>{t('categories.editHint')}</Text> : null}
    </View>
  );

  const snackbar = undo ? (
    <View style={styles.snackbar} accessibilityLiveRegion="polite">
      <Text style={styles.snackbarText}>{undo.message}</Text>
      <Pressable
        testID="category-undo"
        accessibilityRole="button"
        style={styles.headerButton}
        onPress={() => restore(undo.id, undo.budgets)}>
        <Text style={styles.snackbarAction}>{t('categories.undo')}</Text>
      </Pressable>
    </View>
  ) : null;

  const bottomBar = IOS && !editing ? (
    <View style={styles.bottomBar}>
      {searchBox}
      {roundButton('add', t('categories.create'), 'category-add', () => setMode('create'))}
    </View>
  ) : null;

  const tile = (category: Category, restoring = false) => {
    const label = categoryLabel(category, t);
    const removable = canHideCategory(category.id);
    return (
      <View key={category.id} style={styles.cell}>
        <CategoryTile
          testID={restoring ? `category-restore-${category.id}` : editing ? `category-remove-${category.id}` : `category-option-${category.id}`}
          icon={categoryIconName(category.id, category.icon)}
          label={label}
          accessibilityLabel={restoring
            ? t('categories.restoreA11y', { name: label })
            : editing && removable ? t('categories.removeA11y', { name: label }) : label}
          kind={kind}
          selected={!editing && category.id === selectedId}
          badge={restoring ? 'add' : editing && removable ? 'remove' : undefined}
          dimmed={restoring}
          disabled={busy || (editing && !restoring && !removable)}
          onSurface
          onPress={() => {
            if (restoring) {
              restore(category.id);
            } else if (editing) {
              requestHide(category);
            } else {
              onSelect(category.id);
              onClose();
            }
          }}
        />
      </View>
    );
  };

  if (visible && mode === 'create') {
    const disabled = !name.trim() || busy;
    const back = () => setMode('pick');
    return (
      <FullScreen onClose={back}>
        <SheetScaffold
          presentation="page"
          pageHeaderMode="close"
          isOpen
          onClose={back}
          closeTestID="category-mode-done"
          title={title}
          accent={palette.ink}
          accentSoft={palette.surface}
          footer={<Footer><Button testID="category-create" label={t('categories.createAction')} disabled={disabled} onPress={submitNew} /></Footer>}>
          <Body>
            <Field
              testID="category-name"
              label={t('entry.categoryName')}
              value={name}
              onChangeText={setName}
              maxLength={32}
              autoFocus
            />
            <SectionLabel>{t('entry.chooseIcon')}</SectionLabel>
            <View style={styles.iconGrid}>
              {ICON_ROWS.map(row => (
                <View key={row[0]} style={styles.iconRow}>
                  {row.map(option => {
                    const selected = icon === option;
                    return (
                      <Pressable
                        key={option}
                        testID={`category-icon-${option}`}
                        accessibilityRole="button"
                        accessibilityLabel={option.replace(/_/g, ' ')}
                        accessibilityState={{ selected }}
                        style={[styles.iconButton, selected && { backgroundColor: palette.primary }]}
                        onPress={() => setIcon(option)}>
                        <MaterialIcon name={option} color={selected ? palette.onAction : palette.ink} size={24} />
                      </Pressable>
                    );
                  })}
                  {Array.from({ length: 4 - row.length }, (_, index) => <View key={index} style={styles.iconSpacer} />)}
                </View>
              ))}
            </View>
          </Body>
        </SheetScaffold>
      </FullScreen>
    );
  }

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={title}
      accent={palette.ink}
      accentSoft={palette.surface}
      showSheetTitle={false}
      fixedContent={header}
      footer={snackbar ?? bottomBar}
      scrollTestID="category-picker-list">
      <View style={styles.body}>
        {GROUPS.map(group => {
          const items = shown.filter(category => categoryGroupOf(category.id) === group.id);
          return items.length > 0 ? (
            <View key={group.id}>
              <Text style={styles.section}>{t(group.label)}</Text>
              <View style={styles.grid}>{items.map(category => tile(category))}</View>
            </View>
          ) : null;
        })}
        {!editing && shown.length === 0 ? <Text style={styles.empty}>{t('categories.notFound')}</Text> : null}
        {editing && removed.length > 0 ? (
          <View style={styles.removed}>
            <Text style={styles.removedTitle}>{t('categories.removedTitle')}</Text>
            {IOS ? null : <Text style={styles.removedHint}>{t('categories.removedHint')}</Text>}
            <View style={styles.grid}>{removed.map(category => tile(category, true))}</View>
          </View>
        ) : null}
      </View>
    </SheetScaffold>
  );
}
