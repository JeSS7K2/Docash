import React, { useEffect, useRef, useState } from 'react';
import randomId from '@nozbe/watermelondb/utils/common/randomId';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { createAssistantExecutor } from '../../assistant/executor';
import type { AssistantDestination } from '../../assistant/catalog';
import type { PlanTab } from '../PlanScreen';
import { formatCents } from '../../utils/currency';
import { ASSISTANT_CLOUD_UI } from '../../config/flags';
import SheetScaffold from './SheetScaffold';
import { Icon, type FeatherName } from '../icons';
import { fetchAssistantCloudConfig, sendAssistantTurn, sendReceiptExtraction, type AssistantCloudConfig, type AssistantTurnResponse } from '../../assistant/cloudTransport';
import { selectReceiptImage } from '../../assistant/receiptImage';
import { validateReceiptExtraction, type EditableReceiptCandidate } from '../../assistant/receiptExtraction';
import { deleteAssistantThread, readAssistantThreads, saveAssistantThread, type AssistantThread, type ChatMessage } from '../../assistant/threadStorage';

type Props<T> = {
  visible: boolean;
  historyProfile?: string;
  onClose: () => void;
  onNavigate: (destination: AssistantDestination) => void;
  onOpenReport: () => boolean;
  onOpenSettings?: () => void;
  onOpenAccounts?: () => void;
  onOpenPlan?: (tab: PlanTab) => void;
  onOpenForecast?: () => void;
  onOpenCalendar?: () => void;
  onOpenSubscriptions?: () => void;
  onStartTransfer?: () => void;
  onStartExpense?: (candidate?: EditableReceiptCandidate) => void;
  onEditMovement?: (item: T) => boolean;
  readRecentMovements: (limit: number) => Promise<readonly T[]>;
  renderMovement: (item: T) => string;
};

function latestReceipt(messages: ChatMessage[]): EditableReceiptCandidate | null {
  for (const message of [...messages].reverse()) {
    if (message.receipt) {
      const receipt = validateReceiptExtraction(message.receipt);
      if (receipt.ok) return receipt.candidate;
    }
  }
  return null;
}

export default function AssistantSheet<T>({ visible, historyProfile, onClose, onNavigate, onOpenReport, onOpenSettings, onOpenAccounts, onOpenPlan, onOpenForecast, onOpenCalendar, onOpenSubscriptions, onStartExpense, onStartTransfer, onEditMovement, readRecentMovements, renderMovement }: Props<T>) {
  const { t, locale } = useTranslation();
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [items, setItems] = useState<readonly T[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const [consent, setConsent] = useState(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const historyRef = useRef<ChatMessage[]>([]);
  const [threads, setThreads] = useState<AssistantThread[]>([]);
  const [showThreads, setShowThreads] = useState(false);
  const [deletePending, setDeletePending] = useState<string>();
  const [proposal, setProposal] = useState<{ action: string; draft?: EditableReceiptCandidate }>();
  const [pending, setPending] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(Platform.OS !== 'web');
  const [receiptConsent, setReceiptConsent] = useState(false);
  const [receipt, setReceipt] = useState<EditableReceiptCandidate | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [cloudConfig, setCloudConfig] = useState<AssistantCloudConfig | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [conversationId, setConversationId] = useState(() => randomId());
  const callbacksRef = useRef({ onNavigate, onOpenReport, readRecentMovements, renderMovement });
  callbacksRef.current = { onNavigate, onOpenReport, readRecentMovements, renderMovement };
  const executor = useRef(createAssistantExecutor({ navigate: destination => callbacksRef.current.onNavigate(destination), openReport: () => callbacksRef.current.onOpenReport(), readRecentMovements: limit => callbacksRef.current.readRecentMovements(limit) })).current;
  useEffect(() => {
    executor.invalidate();
    requestRef.current?.abort();
    requestRef.current = null;
    setItems([]);
    setMessage('');
    const stored = historyProfile ? readAssistantThreads(historyProfile) : [];
    setThreads(stored);
    setShowThreads(false);
    const latest = stored[0];
    setConversationId(latest?.id ?? randomId());
    historyRef.current = latest?.messages ?? [];
    setHistory(historyRef.current);
    setProposal(undefined);
    setPending(false);
    setConsent(false);
    setReceiptConsent(false);
    setShowAttach(false);
    setReceipt(latestReceipt(historyRef.current));
    setReceiptBusy(false);
    setDeletePending(undefined);
    setShowShortcuts(Platform.OS !== 'web');
  }, [visible, executor, historyProfile]);
  useEffect(() => () => { executor.invalidate(); requestRef.current?.abort(); }, [executor]);
  useEffect(() => {
    setCloudConfig(null);
    if (!visible || !ASSISTANT_CLOUD_UI) {
      return;
    }
    let active = true;
    fetchAssistantCloudConfig().then(config => {
      if (active) setCloudConfig(config);
    }).catch(() => {});
    return () => { active = false; };
  }, [visible]);

  const run = async (action: unknown) => {
    setError(false);
    const result = await executor.execute(action);
    if (!result.ok) { if (result.reason !== 'stale') setError(true); return; }
    if (result.kind === 'movements') setItems(result.movements);
    if (result.kind === 'report_opened' || result.kind === 'navigated') onClose();
  };
  const append = (entry: ChatMessage) => {
    const messages = [...historyRef.current, entry].slice(-40);
    historyRef.current = messages;
    setHistory(messages);
    if (historyProfile) {
      const title = threads.find(thread => thread.id === conversationId)?.title
        ?? messages.find(item => item.role === 'user')?.content.trim()
        ?? t('assistant.receiptReview');
      try {
        setThreads(saveAssistantThread(historyProfile, { id: conversationId, title, messages }));
      } catch {
        setError(true);
      }
    }
  };
  const openThread = (thread?: AssistantThread) => {
    executor.invalidate();
    requestRef.current?.abort();
    requestRef.current = null;
    setConversationId(thread?.id ?? randomId());
    historyRef.current = thread?.messages ?? [];
    setHistory(historyRef.current);
    setPending(false);
    setReceiptBusy(false);
    setMessage('');
    setError(false);
    setLimitReached(false);
    setItems([]);
    setProposal(undefined);
    setReceipt(latestReceipt(historyRef.current));
    setConsent(false);
    setReceiptConsent(false);
    setShowAttach(false);
    setShowThreads(false);
    setDeletePending(undefined);
  };
  const showFailure = (cause: unknown) => {
    setLimitReached((cause as { code?: unknown } | null)?.code === 'quota_exceeded');
    setError(true);
  };
  const send = async () => {
    const explicitMessage = message.trim();
    if (!cloudConfig || !explicitMessage || !consent || receiptBusy || pending) { return; }
    setError(false);
    setLimitReached(false);
    setPending(true);
    setProposal(undefined);
    setMessage('');
    requestRef.current?.abort();
    const controller = new AbortController(); requestRef.current = controller;
    const turnId = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    const userMessage: ChatMessage = { role: 'user', content: explicitMessage };
    const context = history.slice(-8).map(item => ({ ...item, content: item.content.slice(0, 700) }));
    append(userMessage);
    try {
      const response: AssistantTurnResponse = await sendAssistantTurn({ version: 1, turnId, conversationId, message: explicitMessage, context, consent: { provider: cloudConfig.model, dataPolicyVersion: cloudConfig.dataPolicyVersion } }, controller.signal, consent);
      if (controller.signal.aborted) return;
      const rawText = (response.result as { text?: unknown })?.text;
      if (typeof rawText !== 'string' || !rawText.trim()) { setError(true); return; }
      let reply: { text?: unknown; action?: unknown; draft?: { amountMinor?: unknown; currencyCode?: unknown } } = {};
      try { reply = JSON.parse(rawText) ?? {}; } catch { /* Earlier providers return plain text. */ }
      const content = typeof reply.text === 'string' && reply.text.trim() ? reply.text : rawText;
      append({ role: 'assistant', content });
      if (typeof reply.action === 'string') {
        const draft = reply.action === 'expense' && reply.draft ? validateReceiptExtraction({
          version: 1, amountKind: 'total', merchant: null, purchaseDate: null, discrepancies: [],
          amountMinor: reply.draft.amountMinor, currencyCode: reply.draft.currencyCode,
        }) : null;
        setProposal({ action: reply.action, draft: draft?.ok ? draft.candidate : undefined });
      }
    } catch (cause) { if (!controller.signal.aborted) showFailure(cause); }
    finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setPending(false);
      }
    }
  };
  const runLocal = () => {
    const text = message.trim().toLowerCase();
    if (text.includes('report') || text.includes('informe')) run({ version: 1, type: 'open_report' });
    else if (text.includes('mov') || text.includes('recent')) run({ version: 1, type: 'list_recent_movements', limit: 10 });
    else setError(true);
    setMessage('');
  };
  const scanReceipt = async () => {
    if (!receiptConsent || !cloudConfig?.receiptsEnabled || Platform.OS !== 'web' || pending || receiptBusy) { return; }
    setReceiptBusy(true); setError(false); setLimitReached(false); setReceipt(null);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const image = await selectReceiptImage();
      if (!image || controller.signal.aborted) return;
      setReceiptConsent(false);
      setShowAttach(false);
      const turnId = `receipt-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      const candidate = await sendReceiptExtraction({ version: 1, turnId, conversationId, ...image, consent: { model: cloudConfig.model, dataPolicyVersion: cloudConfig.dataPolicyVersion } }, controller.signal, receiptConsent);
      if (!controller.signal.aborted) {
        setReceipt(candidate);
        const content = [
          t('assistant.receiptReview'),
          candidate.merchant,
          candidate.amountMinor != null && candidate.currencyCode
            ? formatCents(candidate.amountMinor, candidate.currencyCode, locale === 'es' ? 'es-ES' : 'en-US')
            : null,
          candidate.purchaseDate,
          candidate.amountKind !== 'total' || candidate.amountMinor == null || !candidate.currencyCode ||
            candidate.discrepancies.some(item => item.field === 'amountMinor' || item.field === 'currencyCode')
            ? t('assistant.receiptAskTotal')
            : !candidate.purchaseDate || candidate.discrepancies.some(item => item.field === 'purchaseDate')
              ? t('assistant.receiptAskDate')
              : candidate.discrepancies.length ? t('assistant.receiptNeedsReview') : null,
        ].filter(Boolean).join(' · ');
        append({ role: 'assistant', content, receipt: candidate });
      }
    } catch (cause) { if (!controller.signal.aborted) showFailure(cause); }
    finally { if (!controller.signal.aborted) setReceiptBusy(false); }
  };

  const actions: Record<string, { label: TranslationKey; open: (() => void) | undefined }> = {
    recent: { label: 'assistant.recent', open: () => { void run({ version: 1, type: 'list_recent_movements', limit: 10 }); } },
    report: { label: 'assistant.report', open: () => { void run({ version: 1, type: 'open_report' }); } },
    expense: { label: 'assistant.startExpense', open: onStartExpense && (() => onStartExpense(proposal?.draft)) },
    transfer: { label: 'assistant.startTransfer', open: onStartTransfer },
    accounts: { label: 'assistant.openAccounts', open: onOpenAccounts },
    budgets: { label: 'assistant.openBudgets', open: onOpenPlan && (() => onOpenPlan('budgets')) },
    goals: { label: 'assistant.openGoals', open: onOpenPlan && (() => onOpenPlan('goals')) },
    recurring: { label: 'assistant.openRecurring', open: onOpenPlan && (() => onOpenPlan('recurring')) },
    calendar: { label: 'assistant.openCalendar', open: onOpenCalendar },
    forecast: { label: 'assistant.openForecast', open: onOpenForecast },
    subscriptions: { label: 'assistant.openSubscriptions', open: onOpenSubscriptions },
    settings: { label: 'assistant.openSettings', open: onOpenSettings },
  };
  const proposed = proposal && Object.hasOwn(actions, proposal.action) ? actions[proposal.action] : undefined;
  const canAttach = Boolean(cloudConfig?.receiptsEnabled) && Platform.OS === 'web';
  const sendDisabled = pending || receiptBusy || Boolean(cloudConfig && (!consent || !message.trim()));
  const consentRow = (checked: boolean, toggle: () => void, label: string) => (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={toggle} style={styles.consentRow}>
      <Icon name={checked ? 'CheckSquare' : 'Square'} color={checked ? palette.primary : palette.muted} size={20} />
      <Text style={[styles.consentText, { color: checked ? palette.muted : palette.ink }]}>{label}</Text>
    </Pressable>
  );
  const roundButton = (name: FeatherName, label: string, onPress: () => void, disabled: boolean, filled: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.roundButton, filled && { backgroundColor: palette.primary }, disabled && styles.disabled]}>
      <Icon name={name} color={filled ? palette.onAction : palette.ink} size={22} />
    </Pressable>
  );
  const composer = <View style={styles.composer}>
    {receiptBusy ? <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{t('assistant.receiptWorking')}</Text> : null}
    {canAttach && showAttach && cloudConfig ? <View style={[styles.card, { backgroundColor: palette.faint }]}>
      {consentRow(receiptConsent, () => setReceiptConsent(value => !value), t('assistant.receiptConsent', { provider: cloudConfig.provider }))}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !receiptConsent || receiptBusy || pending }} disabled={!receiptConsent || receiptBusy || pending}
        style={[styles.button, { backgroundColor: palette.primarySoft }, (!receiptConsent || receiptBusy || pending) && styles.disabled]} onPress={scanReceipt}>
        <Text style={{ color: palette.ink }}>{t('assistant.receiptSelect')}</Text>
      </Pressable>
    </View> : null}
    {cloudConfig ? consentRow(consent, () => setConsent(value => !value), t('assistant.chatConsent', { provider: cloudConfig.provider })) : null}
    <View style={styles.inputRow}>
      {canAttach ? roundButton('Paperclip', t('assistant.attach'), () => setShowAttach(value => !value), receiptBusy || pending, false) : null}
      <TextInput accessibilityLabel={t('assistant.input')} placeholder={t('assistant.input')} placeholderTextColor={palette.muted}
        maxLength={6000} value={message} onChangeText={setMessage} onSubmitEditing={cloudConfig ? send : runLocal}
        returnKeyType="send" style={[styles.input, { color: palette.ink, borderColor: palette.outline }]} />
      {roundButton('ArrowUp', t(cloudConfig ? 'assistant.cloudSend' : 'assistant.send'), cloudConfig ? send : runLocal, sendDisabled, true)}
    </View>
  </View>;

  return <SheetScaffold isOpen={visible} onClose={onClose} title={t('assistant.title')} accent={palette.primary} accentSoft={palette.primarySoft}
    presentation={Platform.OS === 'web' ? 'page' : 'sheet'} pageHeaderMode="close" closeTestID="assistant-close"
    footer={Platform.OS === 'web' ? composer : undefined}
    stickToEnd={history.length > 0 && !showShortcuts && !showThreads}>
    <View style={styles.body}>
      {historyProfile ? <View style={styles.threadControls}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => openThread()}>
          <Text style={{ color: palette.ink }}>{t('assistant.newThread')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showThreads }} style={styles.button} onPress={() => setShowThreads(value => !value)}>
          <Text style={{ color: palette.ink }}>{t('assistant.threads')}</Text>
        </Pressable>
      </View> : null}
      {showThreads && historyProfile ? threads.map(thread => <View key={thread.id} style={styles.threadControls}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: conversationId === thread.id }} style={[styles.button, styles.threadTitle]} onPress={() => openThread(thread)}>
          <Text numberOfLines={1} style={{ color: palette.ink }}>{thread.title}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('assistant.deleteThread', { title: thread.title })} style={styles.button} onPress={() => {
          if (deletePending !== thread.id) { setDeletePending(thread.id); return; }
          try {
            setThreads(deleteAssistantThread(historyProfile, thread.id));
            setDeletePending(undefined);
            if (thread.id === conversationId) openThread();
          } catch { setError(true); }
        }}>
          <Text style={{ color: palette.expense }}>{t(deletePending === thread.id ? 'assistant.confirmDeleteThread' : 'entry.delete')}</Text>
        </Pressable>
      </View>) : null}
      {history.length === 0 ? <Text accessibilityRole="header" style={[styles.label, { color: palette.ink }]}>{t('assistant.shortcuts')}</Text> : null}
      {history.length === 0 && !showShortcuts ? <View style={styles.suggestions}>
        {(['expense', 'recent', 'report'] as const).map(key => actions[key].open ? <Pressable key={key} accessibilityRole="button"
          style={[styles.chip, { borderColor: palette.outline }]} onPress={actions[key].open}>
          <Text style={{ color: palette.ink }}>{t(actions[key].label)}</Text>
        </Pressable> : null)}
      </View> : null}
      {history.map((item, index) => <Text key={index} style={[styles.message, item.role === 'user' ? styles.mine : styles.theirs,
        { color: palette.ink, backgroundColor: item.role === 'user' ? palette.primarySoft : palette.faint }]}>{item.content}</Text>)}
      {pending ? <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{t('assistant.chatThinking')}</Text> : null}
      {proposed?.open ? <Pressable accessibilityRole="button" style={[styles.button, styles.theirs, { backgroundColor: palette.primarySoft }]} onPress={proposed.open}>
        <Text style={{ color: palette.ink }}>{t(proposed.label)}</Text>
      </Pressable> : null}
      {Platform.OS === 'web' && history.length === 0 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showShortcuts }}
        style={styles.button} onPress={() => setShowShortcuts(value => !value)}>
        <Text style={{ color: palette.muted }}>{t('assistant.localShortcuts')}</Text>
      </Pressable> : null}
      {showShortcuts ? <>
      <Pressable accessibilityRole="button" style={[styles.button, { backgroundColor: palette.primarySoft }]} onPress={() => run({ version: 1, type: 'list_recent_movements', limit: 10 })}><Text style={{ color: palette.ink }}>{t('assistant.recent')}</Text></Pressable>
      <Pressable accessibilityRole="button" style={[styles.button, { backgroundColor: palette.primarySoft }]} onPress={() => run({ version: 1, type: 'open_report' })}><Text style={{ color: palette.ink }}>{t('assistant.report')}</Text></Pressable>
      {onStartExpense ? <Pressable accessibilityRole="button" style={styles.button} onPress={() => onStartExpense()}><Text style={{ color: palette.ink }}>{t('assistant.startExpense')}</Text></Pressable> : null}
      {onStartTransfer ? <Pressable testID="assistant-start-transfer" accessibilityRole="button" style={styles.button} onPress={onStartTransfer}><Text style={{ color: palette.ink }}>{t('assistant.startTransfer')}</Text></Pressable> : null}
      {onOpenAccounts ? <Pressable testID="assistant-open-accounts" accessibilityRole="button" style={styles.button} onPress={onOpenAccounts}><Text style={{ color: palette.ink }}>{t('assistant.openAccounts')}</Text></Pressable> : null}
      {onOpenSettings ? <Pressable testID="assistant-open-settings" accessibilityRole="button" style={styles.button} onPress={onOpenSettings}><Text style={{ color: palette.ink }}>{t('assistant.openSettings')}</Text></Pressable> : null}
      {onOpenPlan ? (['budgets', 'goals', 'recurring'] as const).map(tab => <Pressable key={tab} testID={`assistant-plan-${tab}`} accessibilityRole="button" style={styles.button} onPress={() => onOpenPlan(tab)}><Text style={{ color: palette.ink }}>{t(tab === 'budgets' ? 'assistant.openBudgets' : tab === 'goals' ? 'assistant.openGoals' : 'assistant.openRecurring')}</Text></Pressable>) : null}
      {onOpenForecast ? <Pressable testID="assistant-open-forecast" accessibilityRole="button" style={styles.button} onPress={onOpenForecast}><Text style={{ color: palette.ink }}>{t('assistant.openForecast')}</Text></Pressable> : null}
      {onOpenCalendar ? <Pressable testID="assistant-open-calendar" accessibilityRole="button" style={styles.button} onPress={onOpenCalendar}><Text style={{ color: palette.ink }}>{t('assistant.openCalendar')}</Text></Pressable> : null}
      {onOpenSubscriptions ? <Pressable testID="assistant-open-subscriptions" accessibilityRole="button" style={styles.button} onPress={onOpenSubscriptions}><Text style={{ color: palette.ink }}>{t('assistant.openSubscriptions')}</Text></Pressable> : null}
      {(['home', 'movements', 'plan', 'analysis'] as const).map(destination => {
        const label: TranslationKey = destination === 'home' ? 'nav.home' : destination === 'movements' ? 'nav.movements' : destination === 'plan' ? 'nav.plan' : 'nav.analysis';
        return <Pressable key={destination} accessibilityRole="button" accessibilityLabel={t(label)} style={[styles.button, { backgroundColor: palette.primarySoft }]} onPress={() => run({ version: 1, type: 'navigate', destination })}><Text style={{ color: palette.ink }}>{t(label)}</Text></Pressable>;
      })}
      </> : null}
      {Platform.OS !== 'web' ? composer : null}
      {receipt ? <View accessibilityLabel={t('assistant.receiptReview')} style={[styles.card, { backgroundColor: palette.faint }]}>
        <Text accessibilityRole="header" style={{ color: palette.ink }}>{t('assistant.receiptReview')}</Text>
        <Text style={{ color: palette.ink }}>{t('assistant.receiptMerchant')}: {receipt.merchant ?? t('assistant.receiptUnknown')}</Text>
        <Text style={{ color: palette.ink }}>{t('assistant.receiptAmount')}: {receipt.amountMinor != null && receipt.currencyCode
          ? formatCents(receipt.amountMinor, receipt.currencyCode, locale === 'es' ? 'es-ES' : 'en-US')
          : t('assistant.receiptUnknown')} ({t(`assistant.receiptKind.${receipt.amountKind}` as TranslationKey)})</Text>
        <Text style={{ color: palette.ink }}>{t('assistant.receiptDate')}: {receipt.purchaseDate ?? t('assistant.receiptUnknown')}</Text>
        {receipt.discrepancies.map((item, index) => <Text key={`${item.field}-${index}`} style={{ color: palette.expense }}>{t('assistant.receiptQuestion')} {item.field}: {item.candidates.join(' / ')}</Text>)}
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => onStartExpense?.(receipt)}><Text style={{ color: palette.ink }}>{t('assistant.receiptOpenEditor')}</Text></Pressable>
      </View> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t(limitReached ? 'assistant.chatLimit' : history.length || receiptConsent ? 'assistant.chatError' : 'assistant.unsupported')}</Text> : null}
      {cloudConfig && items.length > 0 ? <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
        setConsent(false);
        append({ role: 'assistant', content: `${t('assistant.localContextHeading')}\n${items.map(renderMovement).join('\n')}` });
        setItems([]);
      }}>
        <Text style={{ color: palette.ink }}>{t('assistant.useRecentContext')}</Text>
      </Pressable> : null}
      <ScrollView accessibilityLabel={t('assistant.results')}>
        {onEditMovement ? items.map((item, index) => (
          <Pressable key={index} accessibilityRole="button" style={styles.button} onPress={() => setError(!onEditMovement(item))}>
            <Text style={{ color: palette.ink }}>{renderMovement(item)}</Text>
          </Pressable>
        )) : <Text style={{ color: palette.ink }}>{items.map(renderMovement).join('\n')}</Text>}
      </ScrollView>
    </View>
  </SheetScaffold>;
}

const makeStyles = () => ({
  body: { gap: 12, padding: 16, width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const },
  composer: { gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const },
  card: { gap: 8, padding: 12, borderRadius: 16 },
  label: { fontSize: 20, fontWeight: '700' as const },
  message: { padding: 12, borderRadius: 16, maxWidth: '85%' as const },
  mine: { alignSelf: 'flex-end' as const },
  theirs: { alignSelf: 'flex-start' as const },
  suggestions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  chip: { minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: 16, justifyContent: 'center' as const },
  consentRow: { flexDirection: 'row' as const, gap: 10, alignItems: 'center' as const, minHeight: 48 },
  consentText: { flex: 1, fontSize: 13, lineHeight: 18 },
  inputRow: { flexDirection: 'row' as const, gap: 8, alignItems: 'center' as const },
  roundButton: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center' as const, alignItems: 'center' as const },
  disabled: { opacity: 0.38 },
  button: { minHeight: 48, borderRadius: 14, paddingHorizontal: 16, justifyContent: 'center' as const },
  input: { flex: 1, minWidth: 0, minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: 16 },
  threadControls: { flexDirection: 'row' as const, gap: 8 },
  threadTitle: { flex: 1, minWidth: 0 },
});
