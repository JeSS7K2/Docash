import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from '../../i18n';
import { homeT } from '../../i18n/screens/home';
import { usePalette, useThemedStyles, type Palette } from '../../theme';
import TxRow, { type TxRowData } from '../TxRow';
import { Body, Chips, Field, SectionLabel } from './kit';
import ListGroup from './ListGroup';
import SheetScaffold from './SheetScaffold';

export type MovementKind = 'all' | 'income' | 'expense';

export function filterRows(rows: TxRowData[], kind: MovementKind, search: string): TxRowData[] {
  const needle = search.trim().toLocaleLowerCase();
  return rows.filter(row =>
    (kind === 'all' || row.kind === kind) &&
    `${row.title} ${row.note}`.toLocaleLowerCase().includes(needle),
  );
}

/** Búsqueda dentro de los movimientos del periodo (pantalla 45). */
export default function TransactionListSearch({ rows, search, onSearch, kind, onKind, onSelect, onDelete, onClose }: {
  rows: TxRowData[];
  search: string;
  onSearch: (text: string) => void;
  kind: MovementKind;
  onKind: (kind: MovementKind) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const found = filterRows(rows, kind, search);
  return (
    <SheetScaffold isOpen presentation="page" onClose={onClose} title={t('nav.movements')}
      accent={palette.primary} accentSoft={palette.primarySoft}>
      <Body style={styles.body}>
        <Field testID="movement-search" autoFocus value={search} onChangeText={onSearch}
          placeholder={`${t('movement.search')} · ${t('movement.searchPlaceholder')}`} />
        <Chips<MovementKind> testIDPrefix="search-kind" value={kind} onChange={onKind} options={[
          { id: 'all', label: t('movement.all') },
          { id: 'expense', label: t('movement.expenses') },
          { id: 'income', label: t('movement.incomes') },
        ]} />
        <SectionLabel>
          {found.length === 1 ? homeT(locale, 'resultsOne') : homeT(locale, 'results', { count: found.length })}
        </SectionLabel>
        <ListGroup>
          {found.map(row => <TxRow key={row.id} row={row} meta="search" onPress={onSelect} onDelete={onDelete} />)}
        </ListGroup>
        {!found.length ? <Text style={styles.empty}>{t('list.empty')}</Text> : null}
      </Body>
    </SheetScaffold>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { gap: 10, paddingBottom: 24 },
    empty: { color: c.muted, textAlign: 'center', paddingVertical: 16 },
  });
