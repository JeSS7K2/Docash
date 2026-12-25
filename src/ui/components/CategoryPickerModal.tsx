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
import type Category from '../../db/models/Category';
import type { CategoryKind } from '../../db/models/Category';
import { categoryGroupOf, type CategoryGroup } from '../../db/seed';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { categoryLabel } from '../categoryLabel';
import { CATEGORY_ICON_OPTIONS, categoryIconName, MaterialIcon, type MaterialIconName } from '../icons';
import { useToast } from '../Toast';
import CategoryTile from './CategoryTile';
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

const DEFAULT_ICON: MaterialIconName = 'category';
const fold = (value: string) =>
  value.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Lista completa de categorías: elegir, crear, quitar y recuperar. */
export default function CategoryPickerModal({
  visible, onClose, db, categories, kind, selectedId, onSelect, onChanged,
}: CategoryPickerModalProps) {
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const { t } = useTranslation();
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

  const create = () => run(async () => {
    const category = await createCategory(db, { name, icon, kind });
    await onChanged();
    onSelect(category.id);
    onClose();
  }, 'errors.categoryCreate');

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
      Alert.alert(
        t('categories.removeTitle', { name: label }),
        [t('categories.removeBudgetBody'), usage.recurring > 0 ? t('categories.removeRecurringBody') : null]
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

  const header = (
    <View>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        {mode === 'pick' ? (
          <>
            {headerButton(t('categories.create'), 'category-add', () => setMode('create'))}
            {headerButton(t('plan.edit'), 'category-edit', () => setMode('edit'))}
          </>
        ) : headerButton(
          t(editing ? 'categories.done' : 'common.cancel'),
          'category-mode-done',
          () => { setMode('pick'); setUndo(null); },
        )}
      </View>
      {mode === 'pick' ? (
        <View style={styles.search}>
          <MaterialIcon name="search" color={palette.muted} size={24} />
          <TextInput
            testID="category-search"
            value={search}
            onChangeText={setSearch}
            placeholder={t('categories.search')}
            accessibilityLabel={t('categories.search')}
            placeholderTextColor={palette.muted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
          />
        </View>
      ) : null}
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

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={title}
      accent={palette.ink}
      accentSoft={palette.surface}
      showSheetTitle={false}
      fixedContent={header}
      footer={snackbar}
      scrollTestID="category-picker-list">
      {mode === 'create' ? (
        <View style={styles.body}>
          <TextInput
            testID="category-name"
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={t('entry.categoryName')}
            accessibilityLabel={t('entry.categoryName')}
            placeholderTextColor={palette.muted}
            maxLength={32}
            autoFocus
          />
          <Text style={styles.section}>{t('entry.chooseIcon')}</Text>
          <View style={styles.iconGrid}>
            {CATEGORY_ICON_OPTIONS.map(option => {
              const selected = icon === option;
              return (
                <Pressable
                  key={option}
                  testID={`category-icon-${option}`}
                  accessibilityRole="button"
                  accessibilityLabel={option.replace(/_/g, ' ')}
                  accessibilityState={{ selected }}
                  style={[styles.iconButton, selected && { backgroundColor: kind === 'income' ? palette.income : palette.expense }]}
                  onPress={() => setIcon(option)}>
                  <MaterialIcon name={option} color={selected ? palette.onAction : palette.ink} size={24} />
                </Pressable>
              );
            })}
          </View>
          <Pressable
            testID="category-create"
            accessibilityRole="button"
            accessibilityState={{ disabled: !name.trim() || busy }}
            disabled={!name.trim() || busy}
            style={[styles.primary, (!name.trim() || busy) && styles.disabled]}
            onPress={create}>
            <Text style={styles.primaryText}>{t('categories.createAction')}</Text>
          </Pressable>
        </View>
      ) : (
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
              <Text style={styles.removedHint}>{t('categories.removedHint')}</Text>
              <View style={styles.grid}>{removed.map(category => tile(category, true))}</View>
            </View>
          ) : null}
        </View>
      )}
    </SheetScaffold>
  );
}
