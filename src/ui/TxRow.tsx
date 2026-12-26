import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { Trash2 } from 'react-native-feather';
import { useSettings } from '../state/useSettings';
import { IOS, usePalette, useThemedStyles } from '../theme';
import { intlLocale, useTranslation } from '../i18n';
import { dayLabel } from '../i18n/screens/home';
import { formatCents } from '../utils/currency';
import { formatDate } from '../utils/format';
import { CategoryIcon, MaterialIcon } from './icons';
import { makeStyles } from './TxRow.styles';

export interface TxRowData {
  id: string;
  categoryId?: string;
  icon?: string;
  title: string;
  note: string;
  occurredOn: number;
  amountCents: number;
  kind: 'expense' | 'income' | 'transfer';
  transferGroupId?: string;
  amountSigned?: number;
  /** Snapshot de captura (P2-03): divisa/importe original registrados. */
  originalAmountCents?: number;
  originalCurrencyCode?: string;
  originalCurrencyScale?: number;
}

/**
 * Qué dice la segunda línea: `home` «Comida, hoy», `day` solo la categoría
 * (la fecha está en la cabecera), `search` «Comida · viernes 18».
 */
export type TxRowMeta = 'date' | 'home' | 'day' | 'search';

interface TxRowProps {
  row: TxRowData;
  meta?: TxRowMeta;
  onPress?: (id: string) => void;
  onDelete?: (id: string) => void;
}

/** Importe sin símbolo de divisa, como en las listas del diseño. */
export function formatAmount(cents: number, locale: 'en' | 'es'): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true,
  }).format(cents / 100);
}

/** Fila memoizada: props planos (nunca el modelo Watermelon) para memo efectivo. */
function TxRow({ row, meta = 'date', onPress, onDelete }: TxRowProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const locale = useSettings(s => s.locale);
  const sign = row.kind === 'expense' || (row.kind === 'transfer' && (row.amountSigned ?? 0) < 0) ? '−' : row.kind === 'income' || row.kind === 'transfer' ? '+' : '';
  const amountColor =
    row.kind === 'expense' ? palette.expense : row.kind === 'income' ? palette.income : palette.transfer;
  // La nota manda como título; entonces la categoría pasa a la segunda línea.
  const title = row.note || row.title;
  const category = row.note ? row.title : '';
  // Equivalente mostrado sin recalcular: el importe original capturado (D-05),
  // puro display; la preferencia de divisa nunca muta datos.
  const original = row.originalCurrencyCode && row.originalAmountCents != null
    ? formatCents(row.originalAmountCents, row.originalCurrencyCode, intlLocale(locale), row.originalCurrencyScale ?? 2)
    : '';
  const relative = dayLabel(row.occurredOn, locale).toLocaleLowerCase();
  const when = meta === 'day' ? '' : meta === 'date' ? formatDate(row.occurredOn, locale) : relative;
  const detail = meta === 'home'
    ? [category, when].filter(Boolean).join(', ')
    : [category, when].filter(Boolean).join(' · ');
  const subtitle = [original, meta === 'home' && !category ? detail.replace(/^./, letter => letter.toUpperCase()) : detail]
    .filter(Boolean).join(' · ');

  const content = (
    <Pressable
      style={styles.row}
      testID={`tx-row-${row.id}`}
      accessibilityRole="button"
      onPress={onPress ? () => onPress(row.id) : undefined}>
      {IOS ? <View style={styles.separator} /> : null}
      <View style={[styles.iconWrap, row.kind === 'income' ? styles.iconIncome : row.kind === 'transfer' ? styles.iconTransfer : styles.iconExpense]}>
        {row.kind === 'transfer'
          ? <MaterialIcon name="sync_alt" color={amountColor} size={22} />
          : <CategoryIcon id={row.categoryId} icon={row.icon} color={amountColor} size={22} />}
      </View>
      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.amount, { color: amountColor }]} numberOfLines={1}>
        {`${sign}${formatAmount(row.amountCents, locale)}`}
      </Text>
    </Pressable>
  );

  if (!onDelete) {
    return content;
  }

  return (
    <Swipeable
      renderRightActions={() => (
        <Pressable
          testID={`tx-delete-${row.id}`}
          style={styles.deleteAction}
          accessibilityRole="button"
          accessibilityLabel={t('common.deleteRow')}
          onPress={() => onDelete(row.id)}>
          <View style={styles.deleteCircle}>
            <Trash2 width={22} height={22} color={palette.onAction} strokeWidth={2} />
          </View>
        </Pressable>
      )}>
      {content}
    </Swipeable>
  );
}

export default React.memo(TxRow);
