import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { dayLabel } from '../../i18n/screens/home';
import { useThemedStyles } from '../../theme';
import { sumSafeCents } from '../../utils/currency';
import TxRow, { formatAmount, type TxRowData } from '../TxRow';
import ListGroup from './ListGroup';
import { makeStyles } from './TransactionList.styles';

interface TransactionListProps {
  rows: TxRowData[];
  onSelect?: (id: string) => void;
  onDelete?: (id: string) => void;
}

/** Movimientos seguidos del mismo día, en el orden recibido. */
function groupByDay(rows: TxRowData[]): TxRowData[][] {
  const groups: TxRowData[][] = [];
  rows.forEach(row => {
    const last = groups[groups.length - 1];
    if (last && new Date(last[0].occurredOn).toDateString() === new Date(row.occurredOn).toDateString()) {
      last.push(row);
    } else {
      groups.push([row]);
    }
  });
  return groups;
}

/** Lista agrupada por día con el neto de cada uno. */
export default function TransactionList({ rows, onSelect, onDelete }: TransactionListProps) {
  const styles = useThemedStyles(makeStyles);
  const { locale } = useTranslation();
  return (
    <View style={styles.days}>
      {groupByDay(rows).map(day => {
        // Las transferencias entre cuentas propias no son gasto ni ingreso.
        const net = sumSafeCents(day.map(row => row.kind === 'income' ? row.amountCents : row.kind === 'expense' ? -row.amountCents : 0));
        return (
          <View key={day[0].id} style={styles.day}>
            <View style={styles.header}>
              <Text style={styles.title}>{dayLabel(day[0].occurredOn, locale)}</Text>
              {net ? <Text style={[styles.net, net > 0 && styles.netIncome]}>{`${net > 0 ? '+' : '−'}${formatAmount(Math.abs(net), locale)}`}</Text> : null}
            </View>
            <ListGroup>
              {day.map(row => <TxRow key={row.id} row={row} meta="day" onPress={onSelect} onDelete={onDelete} />)}
            </ListGroup>
          </View>
        );
      })}
    </View>
  );
}
