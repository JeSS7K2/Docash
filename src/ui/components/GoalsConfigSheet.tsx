import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type Goal from '../../db/models/Goal';
import { createGoal, LEGACY_GOAL_CURRENCY, MAX_GOAL_NAME_LENGTH, type GoalInput } from '../../db/goals';
import { getScopedSignedTotal } from '../../db/queries';
import { currencyScale, isValidCurrencyCode, parseMinorUnits } from '../../utils/fx';
import { formatCents } from '../../utils/currency';
import {
  currencySymbol, formatPlainCents, monthlyPaceCents, monthsUntil,
} from '../../utils/budgetDisplay';
import { useTranslation } from '../../i18n';
import { planT, type PlanKey } from '../../i18n/screens/plan';
import { playSound } from '../../services/sound';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { Icon, MaterialIcon, type MaterialIconName } from '../icons';
import SheetScaffold from './SheetScaffold';
import { Button, Field, Footer, Row } from './kit';
import { BigAmount, PlanPage } from './BudgetsSheet.parts';
import { makeStyles } from './BudgetsSheet.styles';
import Toggle from './Toggle';
import { useToast } from '../Toast';

interface GoalsConfigSheetProps {
  isOpen: boolean;
  onClose: () => void;
  db: Database;
  presentation?: 'sheet' | 'page';
  /** Con meta, solo cambia su cantidad («Subir meta»). */
  goal?: Goal | null;
}

/** Por defecto, seis meses desde hoy: un punto de partida editable. */
function defaultDeadline(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 6, now.getDate());
}

/**
 * Alta de una meta (cantidad, nombre y fecha límite opcional; indefinida por
 * defecto) con alcance D-11: consolidado por divisa o una cuenta concreta.
 */
export default function GoalsConfigSheet({ isOpen, onClose, db, presentation = 'sheet', goal }: GoalsConfigSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl, locale } = useTranslation();
  const { showError } = useToast();
  const p = (key: PlanKey, params?: Record<string, string | number>) => planT(locale, key, params);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [scope, setScope] = useState<{ accountId: string | null; currency: string }>({
    accountId: goal?.accountId ?? null,
    currency: goal?.currencyCode ?? LEGACY_GOAL_CURRENCY,
  });
  const [name, setName] = useState(goal?.name ?? '');
  const [amountText, setAmountText] = useState('');
  const [hasDeadline, setHasDeadline] = useState(false);
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [includeBalance, setIncludeBalance] = useState(false);
  const [choosingScope, setChoosingScope] = useState(false);
  const [balance, setBalance] = useState(0);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    let cancelled = false;
    db.get<Account>('accounts')
      .query()
      .fetch()
      .then(rows => {
        if (!cancelled) {
          setAccounts(rows);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOpen, db]);

  // Con «contar mi saldo», el aporte mensual solo cubre lo que falta.
  useEffect(() => {
    if (!isOpen || !includeBalance) {
      setBalance(0);
      return;
    }
    let cancelled = false;
    getScopedSignedTotal(db, { from: 0, to: Date.now() + 1 }, scope.currency, scope.accountId)
      .then(total => { if (!cancelled) { setBalance(Math.max(total, 0)); } })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOpen, db, includeBalance, scope.accountId, scope.currency]);

  // Chips de alcance: consolidado por cada divisa presente en cuentas (más el
  // consolidado USD del legado) y una cuenta concreta por cuenta activa.
  const consolidatedCurrencies = Array.from(
    new Set([LEGACY_GOAL_CURRENCY, ...accounts.map(a => a.currency)].filter(isValidCurrencyCode)),
  ).sort();
  const scopeOptions: Array<{ key: string; accountId: string | null; currency: string; label: string }> = [
    ...consolidatedCurrencies.map(currency => ({
      key: `consolidated:${currency}`,
      accountId: null,
      currency,
      label: t('budgets.scopeConsolidated', { currency }),
    })),
    ...accounts.map(account => ({
      key: `account:${account.id}`,
      accountId: account.id,
      currency: account.currency,
      label: `${account.name} · ${account.currency}`,
    })),
  ];
  const scopeValue = scope.accountId
    ? `${accounts.find(a => a.id === scope.accountId)?.name ?? ''} · ${scope.currency}`
    : p('allIn', { currency: scope.currency });
  const scale = currencyScale(scope.currency);
  const fmt = (cents: number) => formatCents(cents, scope.currency, intl, scale);

  let targetCents = 0;
  try {
    targetCents = amountText === '' ? 0 : parseMinorUnits(amountText, scale);
  } catch {
    targetCents = 0;
  }
  const months = monthsUntil(deadline.getTime(), Date.now());
  const pace = hasDeadline && !goal && targetCents > balance ? monthlyPaceCents(targetCents - balance, months) : 0;

  const fail = (message: string) => {
    playSound('error');
    setValidationError(message);
  };

  const save = async () => {
    if (goal) {
      if (targetCents <= goal.targetCents) {
        fail(p('mustRaise', { amount: fmt(goal.targetCents) }));
        return;
      }
    } else if (targetCents <= 0) {
      fail(p('enterTarget'));
      return;
    } else if (!name.trim()) {
      fail(p('enterName'));
      return;
    }
    try {
      if (goal) {
        await db.write(() => goal.update(record => {
          record.targetCents = targetCents;
          record.updatedAt = Date.now();
        }));
      } else {
        const input: GoalInput = {
          name,
          targetCents,
          deadline: hasDeadline ? deadline.getTime() : null,
          includeBalance,
          accountId: scope.accountId,
          currency: scope.currency,
        };
        await createGoal(db, input);
      }
      playSound('confirm');
      setName('');
      setAmountText('');
      setHasDeadline(false);
      setIncludeBalance(false);
      setValidationError('');
      onClose();
    } catch (cause) {
      playSound('error');
      showError(cause, 'errors.goalSave');
    }
  };

  const onDateChange = (_event: DateTimePickerEvent, selected?: Date) => {
    if (selected) {
      setDeadline(selected);
    }
  };
  const openDate = () => DateTimePickerAndroid.open({ value: deadline, mode: 'date', minimumDate: new Date(), onChange: onDateChange });
  const dateText = deadline.toLocaleDateString(intl, { day: 'numeric', month: IOS ? 'short' : 'long', year: 'numeric' });
  const zero = formatPlainCents(0, intl, scale);

  const icon = (iconName: MaterialIconName) => (IOS ? undefined : <MaterialIcon name={iconName} color={palette.muted} size={24} />);
  const chevron = <MaterialIcon name="chevron_right" color={palette.muted} size={IOS ? 18 : 24} />;
  const scopeRows = choosingScope ? scopeOptions.map(option => {
    const active = scope.accountId === option.accountId && scope.currency === option.currency;
    return (
      <Pressable key={option.key} testID={`goal-scope-${option.key}`} style={styles.cellRow} accessibilityRole="button"
        accessibilityLabel={option.label} accessibilityState={{ selected: active }}
        onPress={() => {
          setScope({ accountId: option.accountId, currency: option.currency });
          setChoosingScope(false);
        }}>
        <Text style={[styles.cellTitle, styles.cellCopy]}>{option.label}</Text>
        {active ? <MaterialIcon name="check" color={palette.primary} size={20} /> : null}
      </Pressable>
    );
  }) : null;

  const deadlineRow = (
    <Row
      testID="goal-date"
      title={p('deadlineDate')}
      detail={IOS ? undefined : hasDeadline ? dateText : p('noDeadline')}
      leading={icon('event')}
      trailing={<Toggle testID="goal-deadline" value={hasDeadline} onValueChange={setHasDeadline} />}
    />
  );
  const balanceRow = (
    <Row
      title={t('goals.includeBalance')}
      detail={IOS ? undefined : p('fromZero', { zero })}
      leading={icon('account_balance')}
      trailing={<Toggle testID="goal-include-balance" value={includeBalance} onValueChange={setIncludeBalance} />}
    />
  );
  const scopeRow = (
    <Pressable testID="goal-scope" style={styles.cellRow} accessibilityRole="button"
      accessibilityLabel={`${p('accounts')}: ${scopeValue}`} onPress={() => setChoosingScope(open => !open)}>
      {icon('account_balance_wallet')}
      <View style={styles.cellCopy}>
        <Text style={styles.cellTitle}>{p('accounts')}</Text>
        {IOS ? null : <Text style={styles.cellValue}>{scopeValue}</Text>}
      </View>
      {IOS ? <Text style={styles.cellValue}>{scopeValue}</Text> : null}
      {chevron}
    </Pressable>
  );
  const dateControl = hasDeadline ? (
    Platform.OS === 'android' ? (
      <Pressable testID="goal-date-open" style={styles.cellRow} accessibilityRole="button"
        accessibilityLabel={`${p('endsOn')}: ${dateText}`} onPress={openDate}>
        <View style={styles.cellCopy}><Text style={styles.cellTitle}>{p('endsOn')}</Text></View>
        <View style={styles.dateValue}><Text style={styles.dateText}>{dateText}</Text></View>
      </Pressable>
    ) : (
      <View style={styles.cellRow} testID="goal-date-open">
        <View style={styles.cellCopy}><Text style={styles.cellTitle}>{p('endsOn')}</Text></View>
        <DateTimePicker value={deadline} mode="date" minimumDate={new Date()} onChange={onDateChange} />
      </View>
    )
  ) : null;

  const title = goal ? p('raiseGoal') : p('newGoal');
  const saveLabel = goal ? t('common.save') : p('createGoal');
  const content = (
    <View style={styles.sheetBody}>
      <View style={styles.amountBlock}>
        <Text style={styles.question}>{p('goalQuestion')}</Text>
        <BigAmount
          testID="goal-target"
          size={IOS ? 46 : 57}
          value={amountText}
          onChangeText={setAmountText}
          symbol={currencySymbol(scope.currency, intl)}
          accessibilityLabel={`${t('goals.target')} · ${scope.currency}`}
        />
        {goal ? <Text style={styles.context}>{`${goal.name} · ${fmt(goal.targetCents)}`}</Text> : null}
      </View>
      {goal ? null : (
        <>
          {IOS ? (
            <View style={styles.cell}>
              <View style={styles.cellRow}>
                <Text style={styles.cellTitle}>{t('goals.name')}</Text>
                <TextInput testID="goal-name" style={styles.inputRight} value={name} onChangeText={setName}
                  maxLength={MAX_GOAL_NAME_LENGTH} accessibilityLabel={t('goals.name')} />
              </View>
            </View>
          ) : (
            <Field label={t('goals.name')} testID="goal-name" value={name} onChangeText={setName} maxLength={MAX_GOAL_NAME_LENGTH} />
          )}
          {IOS ? (
            <>
              <View style={styles.cell}>{deadlineRow}{dateControl}</View>
              <View>
                <View style={styles.cell}>{balanceRow}{scopeRow}{scopeRows}</View>
                <Text style={styles.footnote}>{p('fromZeroLong', { zero })}</Text>
              </View>
            </>
          ) : (
            <View>{deadlineRow}{dateControl}{balanceRow}{scopeRow}{scopeRows}</View>
          )}
          {pace > 0 ? (
            <View style={styles.pace}>
              {IOS ? <Icon name="Calendar" color={palette.primary} size={28} /> : null}
              <View style={styles.paceCopy}>
                <Text style={styles.paceValue}>{p('perMonth', { amount: fmt(pace) })}</Text>
                <Text style={styles.paceText}>{months === 1 ? p('paceOneMonth') : p('paceMonths', { months })}</Text>
              </View>
            </View>
          ) : null}
        </>
      )}
      {validationError ? <Text style={styles.error} accessibilityLiveRegion="polite">{validationError}</Text> : null}
    </View>
  );

  const scaffold = (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      accent={palette.recurring}
      accentSoft={palette.recurringSoft}
      presentation={presentation}
      pageHeaderMode="close"
      closeTestID="goal-close"
      headerActions={IOS ? [{ icon: 'check', label: saveLabel, testID: 'goal-save', onPress: save }] : undefined}
      footer={IOS ? undefined : <Footer><Button label={saveLabel} testID="goal-save" onPress={save} /></Footer>}>
      {content}
    </SheetScaffold>
  );

  return presentation === 'page' ? <PlanPage isOpen={isOpen} onClose={onClose}>{scaffold}</PlanPage> : scaffold;
}
