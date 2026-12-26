import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { Trash2 } from 'react-native-feather';
import { useMoney } from '../state/useMoney';
import { useSettings } from '../state/useSettings';
import { IOS, usePalette, useThemedStyles } from '../theme';
import { intlLocale, useTranslation } from '../i18n';
import { formatCents } from '../utils/currency';
import { formatDateTime } from '../utils/format';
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

interface TxRowProps {
  row: TxRowData;
  onPress?: (id: string) => void;
  onDelete?: (id: string) => void;
}

/** Fila memoizada: props planos (nunca el modelo Watermelon) para memo efectivo. */
function TxRow({ row, onPress, onDelete }: TxRowProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const money = useMoney();
  const locale = useSettings(s => s.locale);
  const sign = row.kind === 'expense' || (row.kind === 'transfer' && (row.amountSigned ?? 0) < 0) ? '−' : row.kind === 'income' || row.kind === 'transfer' ? '+' : '';
  const amountColor =
    row.kind === 'expense' ? palette.expense : row.kind === 'income' ? palette.income : palette.transfer;
  const subtitle = [
    // Equivalente mostrado sin recalcular: el importe original capturado (D-05),
    // puro display; la preferencia de divisa nunca muta datos.
    row.originalCurrencyCode && row.originalAmountCents != null
      ? formatCents(
          row.originalAmountCents,
          row.originalCurrencyCode,
          intlLocale(locale),
          row.originalCurrencyScale ?? 2,
        )
      : null,
    row.note,
    formatDateTime(row.occurredOn, locale),
  ].filter(Boolean).join(' · ');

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
          {row.title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Text style={[styles.amount, { color: amountColor }]} numberOfLines={1}>
        {`${sign}${money(row.amountCents)}`}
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
          <Trash2 width={22} height={22} color={palette.onAction} strokeWidth={2} />
        </Pressable>
      )}>
      {content}
    </Swipeable>
  );
}

export default React.memo(TxRow);
