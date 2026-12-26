import React, { useEffect, useRef, useState, useMemo } from 'react';
import type { Database } from '@nozbe/watermelondb';
import randomId from '@nozbe/watermelondb/utils/common/randomId';
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation, type TranslationKey } from '../../i18n';
import { IOS, safeBottom, usePalette, useThemedStyles } from '../../theme';
import { createAssistantExecutor } from '../../assistant/executor';
import type { AssistantDestination } from '../../assistant/catalog';
import type { PlanTab } from '../PlanScreen';
import { formatCents } from '../../utils/currency';
import { ASSISTANT_CLOUD_UI } from '../../config/flags';
import { CLOUD_ORIGIN } from '../../config/cloud';
import SheetScaffold from './SheetScaffold';
import PersonaAvatar from './PersonaAvatar';
import PersonaPicker from './PersonaPicker';
import ReminderList from './ReminderList';
import AgentAvatarSnapshot from './AgentAvatarSnapshot';
import { createScheduleSession, type ScheduleDraft } from '../../assistant/scheduleSession';
import { readAgentMessage, readReminders, saveAgentMessage, setPlusActive } from '../../notifications/agentReminders';
import { requestReminderPermission } from '../../notifications/reminderSync';
import { avatarOf, personaRequest, readPersona, savePersona, validateAvatarSpec, type Emotion, type Persona } from '../../assistant/persona';
import { Icon, type FeatherName } from '../icons';
import { fetchAssistantCloudConfig, sendAssistantTurn, sendReceiptExtraction, type AssistantCloudConfig, type AssistantTurnResponse } from '../../assistant/cloudTransport';
import { selectReceiptImage } from '../../assistant/receiptImage';
import { validateReceiptExtraction, type EditableReceiptCandidate } from '../../assistant/receiptExtraction';
import { compactionBatch, contextFor, MAX_SUMMARY } from '../../assistant/compaction';
import { memoryEnabled, deleteAssistantThread, markThreadsMigrated, replaceAssistantThreads, threadsMigrated, readAssistantConsent, readAssistantThreads, saveAssistantConsent, saveAssistantThread, MAX_THREAD_MESSAGES, type AssistantConsent, type AssistantThread, type ChatMessage } from '../../assistant/threadStorage';
import { withdrawTerms, loadThreads, newMessageId, persistThread, readRatings, removeThread, saveRating, type Rating } from '../../assistant/agentStore';
import { redactSecrets } from '../../assistant/redact';
import { TERMS_VERSION } from '../../assistant/terms';
import { planOps, runOps, type PlannedOp, type Undo } from '../../assistant/agentOps';
import { appContext, fit, runQuery, type ResultCard } from '../../assistant/agentData';
import { applyMemoryOps, listMemories, type MemoryChange } from '../../assistant/agentMemory';
import { ActionCard, CardButton, ResultView } from './AgentCards';
import MemoryPanel from './MemoryPanel';
import ReportCard from './ReportCard';

type Props<T> = {
  visible: boolean;
  /** Sin base de datos las conversaciones solo quedan en el dispositivo. */
  db?: Database;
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

type Reply = {
  text?: unknown; action?: unknown; emotion?: unknown; schedule?: unknown; draft?: { amountMinor?: unknown; currencyCode?: unknown };
  /** Del agente: consulta, operaciones propuestas, respuestas rápidas y memoria. */
  query?: unknown; ops?: unknown; options?: unknown; memory?: unknown;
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

export default function AssistantSheet<T>({ visible, db, historyProfile, onClose, onNavigate, onOpenReport, onOpenSettings, onOpenAccounts, onOpenPlan, onOpenForecast, onOpenCalendar, onOpenSubscriptions, onStartExpense, onStartTransfer, onEditMovement, readRecentMovements, renderMovement }: Props<T>) {
  const { t, locale } = useTranslation();
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [items, setItems] = useState<readonly T[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const [chosen, setChosen] = useState<{ key: string; decision: AssistantConsent | null }>();
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const historyRef = useRef<ChatMessage[]>([]);
  // Resumen de la conversación abierta y la compactación en curso.
  const summaryRef = useRef<string>();
  const compactRef = useRef<AbortController | null>(null);
  const [threads, setThreads] = useState<AssistantThread[]>([]);
  const [showThreads, setShowThreads] = useState(false);
  const [deletePending, setDeletePending] = useState<string>();
  const [proposal, setProposal] = useState<{ action: string; draft?: EditableReceiptCandidate }>();
  const [pending, setPending] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(!ASSISTANT_CLOUD_UI || Platform.OS === 'ios');
  const [receipt, setReceipt] = useState<EditableReceiptCandidate | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [cloudConfig, setCloudConfig] = useState<AssistantCloudConfig | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [conversationId, setConversationId] = useState(() => randomId());
  const [plusState, setPlusState] = useState<'invite' | 'signin' | null>(null);
  const [personaChange, setPersonaChange] = useState<{ profile: string; persona: Persona }>();
  const [choosing, setChoosing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [personaFailed, setPersonaFailed] = useState(false);
  // La conversación abierta configura recordatorios.
  const [scheduling, setScheduling] = useState(false);
  const schedule = useMemo(() => createScheduleSession(historyProfile ?? 'local'), [historyProfile]);
  const [draftPlan, setDraftPlan] = useState<ScheduleDraft>();
  useEffect(() => {
    setDraftPlan(undefined);
    return schedule.reset;
  }, [schedule, visible, conversationId]);
  const [blocked, setBlocked] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  const [notes, setNotes] = useState<MemoryChange[]>([]);
  const [options, setOptions] = useState<string[]>([]);
  const [stale, setStale] = useState(false);
  // Deshacer solo vive mientras la app sigue abierta.
  const undoRef = useRef(new Map<string, Undo>());
  const [running, setRunning] = useState<string>();
  const runningRef = useRef(false);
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
    summaryRef.current = latest?.summary;
    compactRef.current?.abort();
    compactRef.current = null;
    setHistory(historyRef.current);
    setProposal(undefined);
    setPending(false);
    setReceipt(latestReceipt(historyRef.current));
    setReceiptBusy(false);
    setDeletePending(undefined);
    setShowShortcuts(!ASSISTANT_CLOUD_UI || Platform.OS === 'ios');
    setChosen(undefined);
    setChoosing(false);
    setCreating(false);
    setPersonaFailed(false);
    setScheduling(latest?.purpose === 'schedule');
    setBlocked(false);
    setShowMemory(false);
    setNotes([]);
    setOptions([]);
    setStale(false);
  }, [visible, executor, historyProfile]);
  useEffect(() => () => { executor.invalidate(); requestRef.current?.abort(); compactRef.current?.abort(); }, [executor]);
  useEffect(() => {
    setCloudConfig(null);
    setPlusState(null);
    if (!visible || !ASSISTANT_CLOUD_UI) {
      return;
    }
    let active = true;
    fetchAssistantCloudConfig().then(config => {
      if (active) {
        setCloudConfig(config);
        setPlusActive(historyProfile ?? 'local', true);
      }
    }).catch((cause: unknown) => {
      const code = (cause as { code?: unknown } | null)?.code;
      if (active && code === 'plus_required') {
        setPlusState('invite');
        setPlusActive(historyProfile ?? 'local', false);
      }
      if (active && code === 'unauthorized') setPlusState('signin');
    });
    return () => { active = false; };
  }, [visible, historyProfile]);

  const web = Platform.OS === 'web';
  const consentProfile = historyProfile ?? 'local';
  const consentScope = cloudConfig ? [cloudConfig.provider, cloudConfig.model, cloudConfig.dataPolicyVersion, TERMS_VERSION].join('|') : '';
  // Se lee durante el render: con un efecto, la pantalla de consentimiento parpadeaba antes de la respuesta guardada.
  const consentKey = `${consentProfile}|${consentScope}`;
  const saved = useMemo(() => (consentScope ? readAssistantConsent(consentProfile, consentScope) : null), [consentProfile, consentScope]);
  const decision = chosen?.key === consentKey ? chosen.decision : saved;
  const setDecision = (next: AssistantConsent | null) => setChosen({ key: consentKey, decision: next });
  const decide = (next: AssistantConsent) => {
    if (next === 'declined') {
      schedule.reset(); setDraftPlan(undefined);
      requestRef.current?.abort();
      requestRef.current = null;
      compactRef.current?.abort();
      compactRef.current = null;
      setPending(false);
      setReceiptBusy(false);
      setProposal(undefined);
      // Sin consentimiento, el agente deja de escribir desde el servidor.
      saveAgentMessage(consentProfile, null);
      if (db) withdrawTerms(db, consentProfile).catch(() => setError(true));
    }
    setDecision(next);
    try {
      saveAssistantConsent(consentProfile, consentScope, next);
    } catch {
      setError(true);
    }
  };
  const consent = decision === 'accepted';
  const online = Boolean(cloudConfig) && consent;
  const asking = Boolean(cloudConfig) && decision === null;

  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  useEffect(() => {
    setRatings({});
    if (!db || !visible) return;
    let active = true;
    readRatings(db, conversationId).then(found => { if (active) setRatings(found); }).catch(() => {});
    return () => { active = false; };
  }, [db, visible, conversationId]);
  const rate = (messageId: string, rating: Rating) => {
    if (!db) return;
    const next = ratings[messageId] === rating ? null : rating;
    setRatings(current => {
      const updated = { ...current };
      if (next) updated[messageId] = next;
      else delete updated[messageId];
      return updated;
    });
    saveRating(db, { profile: consentProfile, threadId: conversationId, messageId, rating: next, model: cloudConfig?.model, termsVersion: TERMS_VERSION })
      .catch(() => setError(true));
  };
  // Con los términos aceptados, la base de datos manda: se migra una vez y la copia local se refresca de ella.
  useEffect(() => {
    if (!db || !visible || !historyProfile || !consent) return;
    let active = true;
    (async () => {
      if (!threadsMigrated(historyProfile)) {
        for (const thread of [...readAssistantThreads(historyProfile)].reverse()) await persistThread(db, historyProfile, thread);
        markThreadsMigrated(historyProfile);
      }
      const stored = await loadThreads(db, historyProfile);
      if (!active) return;
      setThreads(replaceAssistantThreads(historyProfile, stored));
      // En un dispositivo nuevo no hay copia local: se abre la última sincronizada.
      if (!historyRef.current.length && stored[0]) openThreadRef.current(stored[0]);
    })().catch(cause => console.warn('[assistant] history', cause));
    return () => { active = false; };
  }, [db, visible, historyProfile, consent]);

  // `visible` obliga a releer lo guardado al reabrir.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const savedPersona = useMemo(() => readPersona(consentProfile), [consentProfile, visible]);
  const persona = personaChange?.profile === consentProfile ? personaChange.persona : savedPersona;
  const picking = online && (!persona || choosing);
  const avatar = online && persona ? avatarOf(persona) : null;
  const selectPersona = (next: Persona) => {
    setPersonaChange({ profile: consentProfile, persona: next });
    setChoosing(false);
    setPersonaFailed(false);
    try { savePersona(consentProfile, next); } catch { setError(true); }
    // Recién configurado, el agente ofrece programar los recordatorios.
    if (!readReminders(consentProfile).length && !readAgentMessage(consentProfile)) startSchedule(next.name);
  };
  const startSchedule = (name: string) => {
    openThread();
    const id = randomId();
    const messages: ChatMessage[] = [{ role: 'assistant', content: t('assistant.reminderGreeting', { name }), emotion: 'happy' }];
    setConversationId(id);
    historyRef.current = messages;
    summaryRef.current = undefined;
    setHistory(messages);
    setScheduling(true);
    setShowShortcuts(false);
    if (historyProfile) {
      try {
        setThreads(saveAssistantThread(historyProfile, { id, title: t('assistant.remindersThread'), messages, purpose: 'schedule' }));
      } catch {
        setError(true);
      }
    }
  };
  const activate = async (draft: ScheduleDraft) => {
    if (!cloudConfig || !consent) return;
    try {
      const status = await schedule.confirm(draft, cloudConfig.dataPolicyVersion, requestReminderPermission);
      if (status === 'ignored') return;
      setBlocked(status === 'blocked');
      if (status === 'blocked') return;
      setDraftPlan(undefined);
      append({ role: 'assistant', content: t(status === 'saved' ? 'assistant.remindersActive' : 'assistant.scheduleRetry') });
    } catch { setError(true); }
  };
  // La IA elige el avatar entre las piezas del catálogo; aquí se valida.
  const createPersona = async (name: string, description: string) => {
    if (!cloudConfig || !consent || creating) return;
    setCreating(true); setPersonaFailed(false); setLimitReached(false);
    requestRef.current?.abort();
    const controller = new AbortController(); requestRef.current = controller;
    try {
      const response = await sendAssistantTurn({ version: 1, turnId: `avatar-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`, conversationId, message: `Name: ${name}\nPersonality: ${description}`, context: [],
        persona: { custom: description, name }, purpose: 'avatar', consent: { provider: cloudConfig.model, dataPolicyVersion: cloudConfig.dataPolicyVersion, training: true } }, controller.signal, consent);
      if (controller.signal.aborted) return;
      const spec = validateAvatarSpec(JSON.parse(String((response.result as { text?: unknown })?.text)));
      if (spec) selectPersona({ id: 'custom', name, description, avatar: spec });
      else setPersonaFailed(true);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setLimitReached((cause as { code?: unknown } | null)?.code === 'quota_exceeded');
        setPersonaFailed(true);
      }
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setCreating(false);
    }
  };

  const run = async (action: unknown) => {
    setError(false);
    const result = await executor.execute(action);
    if (!result.ok) { if (result.reason !== 'stale') setError(true); return; }
    if (result.kind === 'movements') setItems(result.movements);
    if (result.kind === 'report_opened' || result.kind === 'navigated') onClose();
  };
  const append = (entry: ChatMessage) => store([...historyRef.current, entry].slice(-MAX_THREAD_MESSAGES));
  const store = (entries: ChatMessage[]) => {
    const messages = entries.map(item => (item.id ? item : { ...item, id: newMessageId() }));
    historyRef.current = messages;
    setHistory(messages);
    if (historyProfile) {
      const title = threads.find(thread => thread.id === conversationId)?.title
        ?? (scheduling ? t('assistant.remindersThread') : undefined)
        ?? messages.find(item => item.role === 'user')?.content.trim()
        ?? t('assistant.receiptReview');
      try {
        const thread: AssistantThread = { id: conversationId, title, messages, ...(scheduling ? { purpose: 'schedule' as const } : {}),
          ...(summaryRef.current ? { summary: summaryRef.current } : {}) };
        setThreads(saveAssistantThread(historyProfile, thread));
        if (db && consent) persistThread(db, historyProfile, thread, TERMS_VERSION).catch(() => setError(true));
      } catch {
        setError(true);
      }
    }
  };
  // En segundo plano tras responder; si falla, se reintenta en el siguiente turno.
  const compact = async () => {
    const batch = cloudConfig && !compactRef.current ? compactionBatch(historyRef.current) : null;
    if (!cloudConfig || !batch) return;
    const controller = new AbortController(); compactRef.current = controller;
    try {
      const response = await sendAssistantTurn({ version: 1, turnId: `compact-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`, conversationId,
        message: batch.transcript, context: [], purpose: 'compact', locale, ...(summaryRef.current ? { summary: summaryRef.current } : {}),
        consent: { provider: cloudConfig.model, dataPolicyVersion: cloudConfig.dataPolicyVersion, training: true } }, controller.signal, consent);
      // Otra conversación abierta aborta esta señal: el resumen no se mezcla.
      if (controller.signal.aborted) return;
      const summary: unknown = JSON.parse(String((response.result as { text?: unknown })?.text)).text;
      if (typeof summary !== 'string' || !summary.trim()) return;
      summaryRef.current = summary.trim().slice(0, MAX_SUMMARY);
      const done = new Set(batch.folded);
      storeRef.current(historyRef.current.map(item => (done.has(item) ? { ...item, folded: true } : item)));
    } catch (cause) {
      console.warn('[assistant] compaction', cause);
    } finally {
      if (compactRef.current === controller) compactRef.current = null;
    }
  };
  // La compactación termina después: guarda con el estado del render más reciente.
  const storeRef = useRef(store);
  storeRef.current = store;
  const openThread = (thread?: AssistantThread) => {
    schedule.reset(); setDraftPlan(undefined);
    executor.invalidate();
    compactRef.current?.abort();
    compactRef.current = null;
    requestRef.current?.abort();
    requestRef.current = null;
    setConversationId(thread?.id ?? randomId());
    historyRef.current = thread?.messages ?? [];
    summaryRef.current = thread?.summary;
    setHistory(historyRef.current);
    setPending(false);
    setReceiptBusy(false);
    setMessage('');
    setError(false);
    setLimitReached(false);
    setItems([]);
    setProposal(undefined);
    setReceipt(latestReceipt(historyRef.current));
    setShowThreads(false);
    setDeletePending(undefined);
    setScheduling(thread?.purpose === 'schedule');
    setBlocked(false);
    setShowMemory(false);
    setNotes([]);
    setOptions([]);
    setStale(false);
  };
  const openThreadRef = useRef(openThread);
  openThreadRef.current = openThread;
  const showFailure = (cause: unknown) => {
    setLimitReached((cause as { code?: unknown } | null)?.code === 'quota_exceeded');
    setError(true);
  };
  const send = async (quick?: string) => {
    // Contraseñas, tarjetas y documentos no salen del dispositivo ni se guardan.
    const explicitMessage = redactSecrets((quick ?? message).trim());
    if (!cloudConfig || !explicitMessage || !consent || receiptBusy || pending) { return; }
    setError(false);
    setLimitReached(false);
    setPending(true);
    setProposal(undefined);
    setNotes([]);
    setOptions([]);
    setStale(false);
    setMessage('');
    requestRef.current?.abort();
    const controller = new AbortController(); requestRef.current = controller;
    const turnId = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    const userMessage: ChatMessage = { role: 'user', content: explicitMessage };
    // El modelo sabe en qué quedó cada propuesta y no la repite.
    const context = contextFor(history.map(item => (item.actions
      ? { ...item, content: `${item.content}\n[app: ${item.actions.lines.map(line => line.text).join('; ')} → ${item.actions.state}]` }
      : item.result?.type === 'report' ? { ...item, content: `${item.content}\n[app: report ${JSON.stringify(item.result.spec)}]` } : item)), explicitMessage);
    const scheduleTurn = scheduling ? schedule.begin(turnId) : undefined;
    setDraftPlan(undefined);
    setBlocked(false);
    append(userMessage);
    try {
      let app: string | undefined;
      if (db && !scheduleTurn) {
        const memories = memoryEnabled(consentProfile)
          ? { memories: (await listMemories(db, consentProfile)).map(({ id, text }) => ({ id, text })) } : {};
        app = fit({ ...await appContext(db, t), ...memories });
      }
      const ask = async (id: string, data?: string) => {
        const response: AssistantTurnResponse = await sendAssistantTurn({ version: 1, turnId: id, conversationId, message: explicitMessage, context, locale, ...(summaryRef.current ? { summary: summaryRef.current } : {}), consent: { provider: cloudConfig.model, dataPolicyVersion: cloudConfig.dataPolicyVersion, training: true },
          ...(persona ? { persona: personaRequest(persona) } : {}),
          ...(app ? { app } : {}), ...(data ? { data } : {}),
          ...(scheduleTurn ? { purpose: 'schedule' as const, ...scheduleTurn.request } : {}) }, controller.signal, consent);
        const raw = (response.result as { text?: unknown })?.text;
        if (typeof raw !== 'string' || !raw.trim()) return null;
        let parsed: Reply = {};
        try { parsed = JSON.parse(raw) ?? {}; } catch { /* Earlier providers return plain text. */ }
        return { raw, parsed };
      };
      let answered = await ask(turnId);
      if (controller.signal.aborted) return;
      let result: ResultCard | undefined;
      // Una sola consulta por mensaje: el modelo responde con los datos delante.
      const queried = app && db && answered?.parsed.query
        ? await runQuery(db, answered.parsed.query, { t, locale, profile: consentProfile }) : null;
      if (queried) {
        result = queried.card;
        answered = await ask(`${turnId}-q`, fit(queried.data));
        if (controller.signal.aborted) return;
      }
      if (!answered) { setError(true); return; }
      const rawText = answered.raw;
      const reply = answered.parsed;
      const content = typeof reply.text === 'string' && reply.text.trim() ? reply.text : rawText;
      const emotion = (['happy', 'worried', 'surprised'] as const).find(value => value === reply.emotion);
      if (scheduleTurn) {
        const received = scheduleTurn.receive(reply.schedule);
        const draft = received && 'revision' in received ? received : undefined;
        setDraftPlan(draft);
        // La tarjeta solo vive mientras está abierta: el resumen queda en el hilo para poder corregirlo.
        const dayName = (day: number) => new Date(2024, 0, 7 + day).toLocaleDateString(locale, { weekday: 'short' });
        const answer = draft ? [t('assistant.scheduleReview'),
          ...draft.reminders.map(item => `• ${item.label}: ${item.days.map(dayName).join(', ')} · ${item.times.join(', ')}`)].join('\n')
          : received && typeof reply.text === 'string' && reply.text.trim() ? reply.text : t('assistant.scheduleRetry');
        append({ role: 'assistant', content: answer, emotion });
        void compact();
        return;
      }
      let planned: PlannedOp[] | null = null;
      if (app && db && reply.ops) planned = await planOps(db, reply.ops, { t, locale });
      if (controller.signal.aborted) return;
      append({ role: 'assistant', content: app && reply.ops && !planned ? `${content}\n${t('agent.invalid')}` : content,
        ...(emotion ? { emotion } : {}), ...(result ? { result } : {}),
        ...(planned ? { actions: { ops: reply.ops as Array<Record<string, unknown>>, state: 'pending' as const,
          lines: planned.map(({ text, danger, final }) => ({ text, ...(danger ? { danger } : {}), ...(final ? { final } : {}) })) } } : {}) });
      if (Array.isArray(reply.options)) {
        setOptions(reply.options.filter((item): item is string => typeof item === 'string' && !!item.trim() && item.length <= 60).slice(0, 4));
      }
      if (app && db && reply.memory && memoryEnabled(consentProfile)) {
        const changes = await applyMemoryOps(db, consentProfile, reply.memory);
        if (!controller.signal.aborted) setNotes(changes);
      }
      if (!planned && typeof reply.action === 'string') {
        const draft = reply.action === 'expense' && reply.draft ? validateReceiptExtraction({
          version: 1, amountKind: 'total', merchant: null, purchaseDate: null, discrepancies: [],
          amountMinor: reply.draft.amountMinor, currencyCode: reply.draft.currencyCode,
        }) : null;
        setProposal({ action: reply.action, draft: draft?.ok ? draft.candidate : undefined });
      }
      void compact();
    } catch (cause) { if (!controller.signal.aborted) showFailure(cause); }
    finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setPending(false);
      }
    }
  };
  const conversationRef = useRef(conversationId);
  conversationRef.current = conversationId;
  // La persona puede cambiar de conversación mientras se ejecuta: se escribe en la de la tarjeta.
  const saveActions = (threadId: string, messageId: string, patch: Partial<NonNullable<ChatMessage['actions']>>) => {
    const apply = (messages: ChatMessage[]) => messages.map(item => (item.id === messageId && item.actions ? { ...item, actions: { ...item.actions, ...patch } } : item));
    if (conversationRef.current === threadId) { storeRef.current(apply(historyRef.current)); return; }
    const thread = historyProfile ? readAssistantThreads(historyProfile).find(item => item.id === threadId) : undefined;
    if (!thread || !historyProfile) return;
    const next = { ...thread, messages: apply(thread.messages) };
    setThreads(saveAssistantThread(historyProfile, next));
    if (db && consent) persistThread(db, historyProfile, next, TERMS_VERSION).catch(() => setError(true));
  };
  // Único camino que ejecuta algo: el botón Confirmar de una tarjeta pendiente.
  const confirmActions = async (messageId: string) => {
    const target = historyRef.current.find(item => item.id === messageId)?.actions;
    if (!db || !target || target.state !== 'pending' || runningRef.current) return;
    runningRef.current = true;
    setRunning(messageId);
    setStale(false);
    const threadId = conversationId;
    try {
      const planned = await planOps(db, target.ops, { t, locale });
      if (!planned) { saveActions(threadId, messageId, { state: 'error' }); return; }
      // Los datos cambiaron desde la propuesta: se enseña de nuevo antes de tocar nada.
      if (planned.map(item => item.text).join('\n') !== target.lines.map(item => item.text).join('\n')) {
        saveActions(threadId, messageId, { lines: planned.map(({ text, danger, final }) => ({ text, danger, final })) });
        setStale(true);
        return;
      }
      saveActions(threadId, messageId, { state: 'running' });
      try {
        const undo = await runOps(planned);
        if (undo) undoRef.current.set(messageId, undo);
        saveActions(threadId, messageId, { state: 'done' });
      } catch (cause) {
        console.warn('[assistant] confirm', cause);
        saveActions(threadId, messageId, { state: 'error' });
      }
    } catch { setError(true); }
    finally {
      runningRef.current = false;
      setRunning(undefined);
    }
  };
  const undoActions = async (messageId: string) => {
    const undo = undoRef.current.get(messageId);
    if (!undo || runningRef.current) return;
    runningRef.current = true;
    setRunning(messageId);
    const threadId = conversationId;
    try {
      undoRef.current.delete(messageId);
      await undo();
      saveActions(threadId, messageId, { state: 'undone' });
    } catch { setError(true); }
    finally {
      runningRef.current = false;
      setRunning(undefined);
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
    if (!consent || !cloudConfig?.receiptsEnabled || Platform.OS !== 'web' || pending || receiptBusy) { return; }
    setReceiptBusy(true); setError(false); setLimitReached(false); setReceipt(null);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const image = await selectReceiptImage();
      if (!image || controller.signal.aborted) return;
      const turnId = `receipt-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      const candidate = await sendReceiptExtraction({ version: 1, turnId, conversationId, ...image, consent: { model: cloudConfig.model, dataPolicyVersion: cloudConfig.dataPolicyVersion } }, controller.signal, consent);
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
  const canAttach = online && Boolean(cloudConfig?.receiptsEnabled) && web;
  const sendDisabled = pending || receiptBusy || (online && !message.trim());
  const roundButton = (name: FeatherName, label: string, onPress: () => void, disabled: boolean, filled: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.roundButton, filled && { backgroundColor: palette.primary }, disabled && styles.disabled]}>
      <Icon name={name} color={filled ? palette.onAction : palette.ink} size={22} />
    </Pressable>
  );
  const textButton = (label: string, onPress: () => void, filled = false) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.button, filled && { backgroundColor: palette.primary }, styles.centered]}>
      <Text style={{ color: filled ? palette.onAction : palette.ink }}>{label}</Text>
    </Pressable>
  );
  const composer = asking || picking || showMemory ? null : <View style={styles.composer}>
    {receiptBusy ? <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{t('assistant.receiptWorking')}</Text> : null}
    {cloudConfig && !consent ? textButton(t('assistant.aiTurnOn'), () => setDecision(null)) : null}
    <View style={styles.inputRow}>
      {canAttach ? roundButton('Paperclip', t('assistant.attach'), scanReceipt, receiptBusy || pending, false) : null}
      <TextInput accessibilityLabel={t('assistant.input')} placeholder={online && persona ? t('assistant.inputAgent', { name: persona.name }) : t('assistant.input')} placeholderTextColor={palette.muted}
        maxLength={6000} value={message} onChangeText={setMessage} onSubmitEditing={() => (online ? send() : runLocal())}
        returnKeyType="send" style={[styles.input, { color: palette.ink, borderColor: palette.outline }]} />
      {roundButton('ArrowUp', t(online ? 'assistant.cloudSend' : 'assistant.send'), () => (online ? send() : runLocal()), sendDisabled, true)}
    </View>
  </View>;

  const threadRows = historyProfile ? threads.map(thread => <View key={thread.id} style={styles.threadControls}>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: conversationId === thread.id }}
      style={[styles.button, styles.threadTitle, conversationId === thread.id && { backgroundColor: palette.primarySoft }]} onPress={() => openThread(thread)}>
      <Text numberOfLines={1} style={{ color: palette.ink }}>{thread.title}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('assistant.deleteThread', { title: thread.title })} style={styles.button} onPress={() => {
      if (deletePending !== thread.id) { setDeletePending(thread.id); return; }
      try {
        setThreads(deleteAssistantThread(historyProfile, thread.id));
        if (db) removeThread(db, thread.id).catch(() => setError(true));
        setDeletePending(undefined);
        if (thread.id === conversationId) { openThread(); setShowThreads(true); }
      } catch { setError(true); }
    }}>
      {deletePending === thread.id
        ? <Text style={{ color: palette.expense }}>{t('assistant.confirmDeleteThread')}</Text>
        : <Icon name="Trash2" color={palette.muted} size={18} />}
    </Pressable>
  </View>) : null;

  const drawer = showThreads ? <View style={styles.drawerLayer}>
    <View style={[styles.drawer, { backgroundColor: palette.surface }]}>
      {textButton(t('assistant.newThread'), () => openThread(), true)}
      <Text accessibilityRole="header" style={[styles.drawerHeading, { color: palette.muted }]}>{t('assistant.threads')}</Text>
      <ScrollView style={styles.threadList}>
        {threads.length === 0 ? <Text style={[styles.consentText, { color: palette.muted }]}>{t('assistant.noThreads')}</Text> : threadRows}
      </ScrollView>
      {online && persona ? textButton(t('assistant.remindersSetup'), () => startSchedule(persona.name)) : null}
      {online && db ? textButton(t('agent.memory'), () => { setShowMemory(true); setShowThreads(false); }) : null}
      {online && persona ? textButton(t('assistant.personaChange'), () => { setChoosing(true); setShowThreads(false); }) : null}
      {textButton(t('assistant.localShortcuts'), () => { setShowShortcuts(value => !value); setShowThreads(false); })}
      {cloudConfig && consent ? textButton(t('assistant.aiTurnOff'), () => { decide('declined'); setShowThreads(false); }) : null}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} style={[styles.drawerBackdrop, { backgroundColor: palette.overlay }]}
      onPress={() => setShowThreads(false)} />
  </View> : null;

  const consentScreen = cloudConfig ? <View style={[styles.card, { backgroundColor: palette.faint }]}>
    <Text accessibilityRole="header" style={[styles.label, { color: palette.ink }]}>{t('assistant.consentTitle')}</Text>
    <Text style={{ color: palette.ink }}>{t('assistant.chatConsent')}</Text>
    <Text style={[styles.consentText, { color: palette.muted }]}>{t('assistant.consentDetail')}</Text>
    <Text style={[styles.consentText, { color: palette.muted }]}>{t('assistant.consentTerms')}</Text>
    {textButton(t('assistant.terms'), () => { void Linking.openURL(web ? t('assistant.termsUrl') : `${CLOUD_ORIGIN}${t('assistant.termsUrl')}`); })}
    {textButton(t('assistant.privacy'), () => { void Linking.openURL(web ? t('assistant.privacyUrl') : `${CLOUD_ORIGIN}${t('assistant.privacyUrl')}`); })}
    {textButton(t('assistant.consentAccept'), () => decide('accepted'), true)}
    {textButton(t('assistant.consentDecline'), () => decide('declined'))}
  </View> : null;

  const reminderCard = scheduling && online && draftPlan && !pending ? <View style={[styles.card, { backgroundColor: palette.faint }]}>
    {(draftPlan.previous.reminders.length > 0 || draftPlan.previous.agentMessage) ? <>
      <Text style={{ color: palette.muted }}>{t('assistant.scheduleBefore')}</Text>
      <ReminderList {...draftPlan.previous} />
    </> : null}
    <Text accessibilityRole="header" style={[styles.label, { color: palette.ink }]}>{t('assistant.remindersProposed')}</Text>
    <ReminderList reminders={draftPlan.reminders} agentMessage={draftPlan.agentMessage} preview />
    {!draftPlan.reminders.length && !draftPlan.agentMessage
      ? <Text style={{ color: palette.expense }}>{t('assistant.scheduleRemove')}</Text>
      : <Text style={{ color: palette.muted }}>{draftPlan.zone} · {t('assistant.scheduleClock')}</Text>}
    {blocked ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('notif.blocked')}</Text> : null}
    {textButton(t('assistant.remindersActivate'), () => { void activate(draftPlan); }, true)}
  </View> : null;
  const lastProposal = history.reduce((last, item, index) => (item.actions ? index : last), -1);
  const lastReply = history.reduce((last, item, index) => (item.role === 'assistant' ? index : last), -1);
  const thinking = pending || receiptBusy;
  // Bajo la burbuja: el resultado de la consulta y la propuesta por confirmar.
  const extras = (item: ChatMessage, index: number) => <>
    {item.result?.type === 'report' ? <ReportCard report={item.result} db={db} />
      : item.result ? <ResultView result={item.result} /> : null}
    {item.actions && item.id && db ? <ActionCard actions={item.actions} expired={index !== lastProposal} busy={running !== undefined}
      onConfirm={() => { void confirmActions(item.id!); }}
      onCancel={() => saveActions(conversationId, item.id!, { state: 'cancelled' })}
      onUndo={undoRef.current.has(item.id) ? () => { void undoActions(item.id!); } : undefined} /> : null}
  </>;
  const bubble = (item: ChatMessage, index: number) => {
    const text = <Text key={index} style={[styles.message, item.role === 'user' ? styles.mine : styles.theirs,
      { color: palette.ink, backgroundColor: item.role === 'user' ? palette.primarySoft : palette.faint }]}>{item.content}</Text>;
    if (item.role !== 'assistant') return text;
    // Solo se mueve la última respuesta; mientras piensa, la actividad va debajo.
    const active = index === lastReply && !thinking;
    const id = item.id;
    const thumbs = online && db && id ? <View style={styles.ratings}>
      {([['up', 'ThumbsUp', 'assistant.rateGood'], ['down', 'ThumbsDown', 'assistant.rateBad']] as const).map(([value, icon, label]) =>
        <Pressable key={value} accessibilityRole="button" accessibilityLabel={t(label)} accessibilityState={{ selected: ratings[id] === value }}
          style={[styles.rating, ratings[id] === value && { backgroundColor: palette.primarySoft }]} onPress={() => rate(id, value)}>
          <Icon name={icon} color={ratings[id] === value ? palette.primary : palette.muted} size={16} />
        </Pressable>)}
    </View> : null;
    if (!avatar) return <View key={index}>{text}{extras(item, index)}{thumbs}</View>;
    return <View key={index} style={styles.replyRow}>
      <PersonaAvatar spec={avatar} emotion={(item.emotion ?? 'neutral') as Emotion} size={active ? 56 : 32} animate={active} testID={active ? 'assistant-avatar' : undefined} />
      <View style={styles.replyText}>{text}{extras(item, index)}{thumbs}</View>
    </View>;
  };
  const plusCard = plusState ? <View style={[styles.card, { backgroundColor: palette.faint }]}>
    <Text accessibilityRole="header" style={[styles.label, { color: palette.ink }]}>{t('assistant.plusTitle')}</Text>
    <Text style={{ color: palette.ink }}>{t('assistant.plusIntro')}</Text>
    <Text style={[styles.consentText, { color: palette.muted }]}>{t(plusState === 'invite' ? 'assistant.plusInvite' : 'assistant.plusSignIn')}</Text>
  </View> : null;

  return <SheetScaffold isOpen={visible} onClose={showThreads ? () => setShowThreads(false) : onClose} title={persona && !plusState && !picking ? persona.name : t(ASSISTANT_CLOUD_UI ? 'assistant.plusTitle' : 'assistant.title')} accent={palette.primary} accentSoft={palette.primarySoft}
    presentation="page" pageHeaderMode="close" closeTestID="assistant-close" cover
    headerActions={[
      { icon: 'apps', feather: 'Menu', label: t('assistant.threads'), testID: 'assistant-history', onPress: () => setShowThreads(true) },
      { icon: 'add', feather: 'Edit', label: t('assistant.newThread'), testID: 'assistant-new-chat', onPress: () => openThread() },
    ]}
    overlay={drawer}
    footer={composer}
    stickToEnd={history.length > 0 && !showShortcuts && !picking}>
    <View style={styles.body}>
      {showMemory && db ? <MemoryPanel db={db} profile={consentProfile} onClose={() => setShowMemory(false)} />
      : asking ? consentScreen : picking ? <>
        {personaFailed ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t(limitReached ? 'assistant.chatLimit' : 'assistant.personaError')}</Text> : null}
        <PersonaPicker current={persona} busy={creating} onPreset={(id, name) => selectPersona({ id, name })} onCustom={createPersona}
          onCancel={persona ? () => setChoosing(false) : undefined} />
      </> : <>
      {plusCard}
      {history.length === 0 && avatar ? <View style={styles.hero}><PersonaAvatar spec={avatar} emotion={thinking ? 'thinking' : 'happy'} size={120} animate testID="assistant-avatar" /></View> : null}
      {history.length === 0 ? <Text accessibilityRole="header" style={[styles.label, { color: palette.ink }]}>{t('assistant.shortcuts')}</Text> : null}
      {history.length === 0 && !showShortcuts ? <View style={styles.suggestions}>
        {(['expense', 'recent', 'report'] as const).map(key => actions[key].open ? <Pressable key={key} accessibilityRole="button"
          style={[styles.chip, { borderColor: palette.outline }]} onPress={actions[key].open}>
          <Text style={{ color: palette.ink }}>{t(actions[key].label)}</Text>
        </Pressable> : null)}
      </View> : null}
      {history.map(bubble)}
      {stale ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('agent.stale')}</Text> : null}
      {notes.map((note, index) => <View key={`${note.kind}-${index}`} style={[styles.card, { backgroundColor: palette.faint }]}>
        <Text style={{ color: palette.ink }}>{t(note.kind === 'saved' ? 'agent.memorySaved' : note.kind === 'updated' ? 'agent.memoryUpdated' : 'agent.memoryForgotten', { text: note.text })}</Text>
        <CardButton label={t('agent.undo')} onPress={() => { setNotes(current => current.filter(other => other !== note)); note.undo().catch(() => setError(true)); }} />
      </View>)}
      {options.length && !pending ? <View style={styles.suggestions}>
        {options.map(option => <CardButton key={option} label={option} onPress={() => { void send(option); }} />)}
      </View> : null}
      {reminderCard}
      {scheduling && history.length === 1 ? textButton(t('assistant.remindersLater'), () => openThread()) : null}
      {thinking && history.length > 0 && avatar ? <View style={styles.replyRow}><PersonaAvatar spec={avatar} emotion="thinking" size={56} animate testID="assistant-avatar-thinking" /></View> : null}
      {pending ? <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{t('assistant.chatThinking')}</Text> : null}
      {proposed?.open ? <Pressable accessibilityRole="button" style={[styles.button, styles.theirs, { backgroundColor: palette.primarySoft }]} onPress={proposed.open}>
        <Text style={{ color: palette.ink }}>{t(proposed.label)}</Text>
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
      {error ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t(limitReached ? 'assistant.chatLimit' : history.length || online ? 'assistant.chatError' : 'assistant.unsupported')}</Text> : null}
      {online && items.length > 0 ? <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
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
      </>}
      {online && avatar ? <AgentAvatarSnapshot profile={consentProfile} spec={avatar} /> : null}
    </View>
  </SheetScaffold>;
}

const makeStyles = () => ({
  body: { gap: 12, padding: 16, width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const },
  composer: { gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: IOS ? safeBottom(12) : 12, width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const },
  card: { gap: 8, padding: 12, borderRadius: 16 },
  label: { fontSize: 20, fontWeight: '700' as const },
  message: { padding: 12, borderRadius: 16, maxWidth: '85%' as const },
  mine: { alignSelf: 'flex-end' as const },
  theirs: { alignSelf: 'flex-start' as const },
  replyRow: { flexDirection: 'row' as const, alignItems: 'flex-end' as const, gap: 8 },
  replyText: { flex: 1, flexDirection: 'column' as const },
  ratings: { flexDirection: 'row' as const },
  rating: { width: 44, height: 44, borderRadius: 22, alignItems: 'center' as const, justifyContent: 'center' as const },
  hero: { alignItems: 'center' as const, paddingTop: 8 },
  suggestions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  chip: { minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: 16, justifyContent: 'center' as const },
  consentText: { fontSize: 13, lineHeight: 18 },
  centered: { alignItems: 'center' as const },
  drawerLayer: { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row' as const },
  drawer: { width: '82%' as const, maxWidth: 320, padding: 12, gap: 8 },
  drawerHeading: { fontSize: 13, fontWeight: '700' as const, marginTop: 8, paddingHorizontal: 16 },
  drawerBackdrop: { flex: 1 },
  threadList: { flex: 1 },
  inputRow: { flexDirection: 'row' as const, gap: 8, alignItems: 'center' as const },
  roundButton: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center' as const, alignItems: 'center' as const },
  disabled: { opacity: 0.38 },
  button: { minHeight: 48, borderRadius: 14, paddingHorizontal: 16, justifyContent: 'center' as const },
  input: { flex: 1, minWidth: 0, minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: 16 },
  threadControls: { flexDirection: 'row' as const, gap: 8 },
  threadTitle: { flex: 1, minWidth: 0 },
});
