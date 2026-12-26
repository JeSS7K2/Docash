import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { MMKV } from 'react-native-mmkv';
import AssistantSheet from '../../src/ui/components/AssistantSheet';
import { fetchAssistantCloudConfig, sendAssistantTurn } from '../../src/assistant/cloudTransport';
import { readAgentMessage, readReminders } from '../../src/notifications/agentReminders';

jest.mock('../../src/config/flags', () => ({ ASSISTANT_CLOUD_UI: true }));
jest.mock('../../src/assistant/cloudTransport', () => ({
  sendAssistantTurn: jest.fn(),
  fetchAssistantCloudConfig: jest.fn().mockResolvedValue({ provider: 'Test provider', model: 'test-model', dataPolicyVersion: 'policy-2' }),
}));

jest.mock('../../src/ui/components/SheetScaffold', () => ({
  __esModule: true,
  default: ({ children, footer, isOpen }: { children: React.ReactNode; footer?: React.ReactNode; isOpen: boolean }) => isOpen ? <>{children}{footer}</> : null,
}));
jest.mock('../../src/i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../src/theme', () => ({ radius: {}, usePalette: () => ({ primary: '#00f', primarySoft: '#eef', ink: '#000', onAction: '#fff', outline: '#888', expense: '#f00' }), useThemedStyles: (fn: (c: object) => object) => fn({}) }));

describe('AssistantSheet', () => {
  beforeEach(() => {
    const storage = new MMKV({ id: 'docash-assistant' });
    ['local', 'thread-ui@example.test', 'consent@example.test', 'persona@example.test'].forEach(profile => {
      storage.delete(`consent:v1:${profile}`);
      storage.set(`persona:v1:${profile}`, JSON.stringify({ id: 'friendly' }));
    });
    storage.delete('persona:v1:persona@example.test');
  });

  const personaProps = { visible: true, historyProfile: 'persona@example.test', onClose: jest.fn(), onNavigate: jest.fn(), onOpenReport: jest.fn(), readRecentMovements: async () => [], renderMovement: String };

  it('asks for a personality once and sends it with each turn', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockClear();
    send.mockImplementationOnce(async ({ turnId }) => ({ version: 1, turnId, result: { text: JSON.stringify({
      text: 'Ojo con ese gasto', emotion: 'worried', schedule: { version: 2, kind: 'info', baseRevision: turnId },
    }) } }));
    const first = render(<AssistantSheet {...personaProps} />);
    fireEvent.press(await first.findByText('assistant.consentAccept'));
    expect(first.queryByLabelText('assistant.input')).toBeNull();
    fireEvent.press(first.getByTestId('persona-strict'));
    expect(first.getByLabelText('assistant.personaName').props.value).toBe('Olga');
    fireEvent.changeText(first.getByLabelText('assistant.personaName'), 'Rigo');
    fireEvent.press(first.getByText('assistant.personaUse'));
    fireEvent.changeText(first.getByLabelText('assistant.input'), 'Hola');
    fireEvent.press(first.getByLabelText('assistant.cloudSend'));
    expect(await first.findByText('Ojo con ese gasto')).toBeTruthy();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ persona: { preset: 'strict', name: 'Rigo' } }), expect.anything(), true);
    first.unmount();
    const reopened = render(<AssistantSheet {...personaProps} />);
    expect(await reopened.findByLabelText('assistant.cloudSend')).toBeTruthy();
    expect(reopened.queryByText('assistant.personaTitle')).toBeNull();
    reopened.unmount();
  });

  it('never activates historical, invalid or superseded suggestions', async () => {
    const profile = 'old-thread@example.test';
    const storage = new MMKV({ id: 'docash-assistant' });
    const reminder = { label: 'Tips', days: [1, 2, 5, 6, 0], times: ['00:40'], condition: 'always',
      messages: ['Tips?', 'Record tips', 'Shift finished'] };
    storage.set('persona:v1:' + profile, JSON.stringify({ id: 'friendly', name: 'Sol' }));
    storage.set('threads:v1:' + profile, JSON.stringify([{ id: 'old', title: 'Old', purpose: 'schedule',
      messages: [{ role: 'assistant', content: 'Old proposal', reminders: [reminder] }] }]));
    const send = jest.mocked(sendAssistantTurn);
    send.mockImplementationOnce(async ({ turnId }) => ({ version: 1, turnId, result: { text: JSON.stringify({
      text: 'Five days', schedule: { version: 2, baseRevision: turnId, kind: 'propose',
        add: [{ ...reminder, dayOffset: 1, delayMinutes: 0 }] },
    }) } })).mockResolvedValueOnce({ version: 1, turnId: 'old', result: { text: '{"text":"Updated"}' } });
    const view = render(<AssistantSheet {...personaProps} historyProfile={profile} />);
    fireEvent.press(await view.findByText('assistant.consentAccept'));
    expect(view.queryByText('assistant.remindersActivate')).toBeNull();
    const submit = (text: string) => {
      fireEvent.changeText(view.getByLabelText('assistant.input'), text);
      fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    };
    submit('Tips after my shift');
    expect(await view.findByText('assistant.remindersActivate')).toBeTruthy();
    submit('Five minutes later');
    expect(view.queryByText('assistant.remindersActivate')).toBeNull();
    expect(await view.findByText('assistant.scheduleRetry')).toBeTruthy();
    expect(view.queryByText('assistant.remindersActivate')).toBeNull();
    expect(readReminders(profile)).toEqual([]);
    view.unmount();
  });

  it('offers to set up reminders after choosing an assistant and saves them only on confirmation', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockClear();
    send.mockImplementationOnce(async ({ turnId }) => ({ version: 1, turnId, result: { text: JSON.stringify({
      text: 'Wrong time: 23:00', schedule: { version: 2, kind: 'propose', baseRevision: turnId, add: [
        { label: 'Noche', times: ['20:00'], days: [1, 2, 3, 4, 5], dayOffset: 0, delayMinutes: 0,
          condition: 'no_expense', messages: ['Anota lo de hoy', 'Anota tus gastos', '¿Algún gasto?'] },
      ], agentMessage: { times: ['12:00'], days: [1], topic: 'Un consejo de ahorro' } },
    }) } }));
    const view = render(<AssistantSheet {...personaProps} />);
    fireEvent.press(await view.findByText('assistant.consentAccept'));
    fireEvent.press(view.getByTestId('persona-zen'));
    fireEvent.press(view.getByText('assistant.personaUse'));
    expect(view.getByText('assistant.reminderGreeting')).toBeTruthy();
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'Llego a las 8, trabajo de lunes a viernes');
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(await view.findByText(/^assistant\.scheduleReview/)).toBeTruthy();
    expect(view.queryByText('Wrong time: 23:00')).toBeNull();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ purpose: 'schedule', reminders: [] }), expect.anything(), true);
    expect(readReminders('persona@example.test')).toEqual([]);
    fireEvent.press(view.getByText('assistant.remindersActivate'));
    expect(await view.findByText('assistant.remindersActive')).toBeTruthy();
    expect(readReminders('persona@example.test')).toMatchObject([{ times: ['20:00'] }]);
    expect(readAgentMessage('persona@example.test')).toEqual({ message: { times: ['12:00'], days: [1], topic: 'Un consejo de ahorro' }, dataPolicyVersion: 'policy-2' });
    view.unmount();
  });

  it('builds a described personality with an avatar chosen by the AI, and rejects unusable ones', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockClear();
    send.mockResolvedValueOnce({ version: 1, turnId: 'turn-0001', result: { text: '{"hair":"<svg>"}' } })
      .mockResolvedValueOnce({ version: 1, turnId: 'turn-0002', result: { text: JSON.stringify({ hair: 'bun', faces: { neutral: { eyes: 'calm', mouth: 'smile' } } }) } });
    const view = render(<AssistantSheet {...personaProps} />);
    fireEvent.press(await view.findByText('assistant.consentAccept'));
    fireEvent.changeText(view.getByLabelText('assistant.personaName'), 'Tito');
    fireEvent.changeText(view.getByLabelText('assistant.personaCustom'), 'Un abuelo pescador');
    fireEvent.press(view.getByText('assistant.personaCreate'));
    expect(await view.findByText('assistant.personaError')).toBeTruthy();
    fireEvent.changeText(view.getByLabelText('assistant.personaCustom'), 'Un abuelo pescador');
    fireEvent.press(view.getByText('assistant.personaCreate'));
    expect(await view.findByLabelText('assistant.input')).toBeTruthy();
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ purpose: 'avatar', context: [], persona: { custom: 'Un abuelo pescador', name: 'Tito' }, message: 'Name: Tito\nPersonality: Un abuelo pescador' }), expect.anything(), true);
    view.unmount();
    send.mockReset();
  });

  it('explains Docash Plus to accounts without an invitation and keeps local shortcuts', async () => {
    jest.mocked(fetchAssistantCloudConfig).mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'plus_required' }));
    const view = render(<AssistantSheet {...personaProps} />);
    expect(await view.findByText('assistant.plusInvite')).toBeTruthy();
    expect(view.queryByText('assistant.consentAccept')).toBeNull();
    expect(view.getByLabelText('assistant.input')).toBeTruthy();
    view.unmount();
  });
  it('restores a saved conversation and its ID when reopened for the same profile', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockClear();
    send.mockResolvedValue({ version: 1, turnId: 'turn-0001', result: { text: 'For which month?' } });
    const props = { visible: true, historyProfile: 'thread-ui@example.test', onClose: jest.fn(),
      onNavigate: jest.fn(), onOpenReport: jest.fn(), readRecentMovements: async () => [], renderMovement: String };
    const first = render(<AssistantSheet {...props} />);
    fireEvent.press(await first.findByText('assistant.consentAccept'));
    fireEvent.changeText(first.getByLabelText('assistant.input'), 'Make a report');
    fireEvent.press(first.getByLabelText('assistant.cloudSend'));
    expect(await first.findByText('For which month?')).toBeTruthy();
    const savedId = send.mock.calls[0][0].conversationId;
    first.unmount();
    const reopened = render(<AssistantSheet {...props} />);
    expect(await reopened.findByText('For which month?')).toBeTruthy();
    expect(reopened.queryByText('assistant.consentAccept')).toBeNull();
    fireEvent.changeText(reopened.getByLabelText('assistant.input'), 'December');
    fireEvent.press(reopened.getByLabelText('assistant.cloudSend'));
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ conversationId: savedId }), expect.anything(), true);
    reopened.unmount();
    send.mockReset();
  });

  it('keeps clarification in the conversation and opens a proposed expense only when pressed', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockResolvedValueOnce({ version: 1, turnId: 'turn-0001', result: { text: '{"text":"Which currency?"}' } })
      .mockResolvedValueOnce({ version: 1, turnId: 'turn-0002', result: {
        text: '{"text":"Please review the expense.","action":"expense","draft":{"amountMinor":1234,"currencyCode":"USD"}}',
      } });
    const onStartExpense = jest.fn();
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={jest.fn()}
      onStartExpense={onStartExpense} readRecentMovements={async () => []} renderMovement={String} />);
    fireEvent.press(await view.findByText('assistant.consentAccept'));
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'I spent 12.34');
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(await view.findByText('Which currency?')).toBeTruthy();
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'USD');
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(await view.findByText('Please review the expense.')).toBeTruthy();
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'USD', context: [
      { role: 'user', content: 'I spent 12.34' }, { role: 'assistant', content: 'Which currency?' },
    ] }), expect.anything(), true);
    expect(onStartExpense).not.toHaveBeenCalled();
    fireEvent.press(view.getAllByText('assistant.startExpense')[0]);
    expect(onStartExpense).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 1234, currencyCode: 'USD', canRegisterExpense: false }));
    send.mockClear();
  });

  it('tells the user when the daily limit is reached', async () => {
    jest.mocked(sendAssistantTurn).mockRejectedValueOnce(Object.assign(new Error('limit'), { code: 'quota_exceeded' }));
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={jest.fn()} readRecentMovements={async () => []} renderMovement={String} />);
    fireEvent.press(await view.findByText('assistant.consentAccept'));
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'Hola');
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(await view.findByText('assistant.chatLimit')).toBeTruthy();
    jest.mocked(sendAssistantTurn).mockClear();
  });

  it('asks once before anything is sent and remembers the answer', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockImplementationOnce(() => new Promise(() => {}));
    const props = { visible: true, historyProfile: 'consent@example.test', onClose: jest.fn(), onNavigate: jest.fn(), onOpenReport: jest.fn(), readRecentMovements: async () => [], renderMovement: String };
    const first = render(<AssistantSheet {...props} />);
    expect(await first.findByText('assistant.consentAccept')).toBeTruthy();
    expect(first.queryByLabelText('assistant.input')).toBeNull();
    fireEvent.press(first.getByText('assistant.consentDecline'));
    first.unmount();
    const declined = render(<AssistantSheet {...props} />);
    fireEvent.press(await declined.findByText('assistant.aiTurnOn'));
    expect(send).not.toHaveBeenCalled();
    fireEvent.press(declined.getByText('assistant.consentAccept'));
    declined.unmount();
    const view = render(<AssistantSheet {...props} />);
    await view.findByLabelText('assistant.cloudSend');
    expect(view.queryByText('assistant.consentAccept')).toBeNull();
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'Hola');
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Hola', context: [], consent: { provider: 'test-model', dataPolicyVersion: 'policy-2', training: true },
    }), expect.anything(), true);
    const signal = send.mock.calls[0][1];
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
  it('runs explicit shortcuts, renders bounded results and clears on unmount', async () => {
    const readRecentMovements = jest.fn(async () => ['one', 'two']);
    const onClose = jest.fn();
    const view = render(<AssistantSheet visible onClose={onClose} onNavigate={jest.fn()} onOpenReport={jest.fn()} readRecentMovements={readRecentMovements} renderMovement={item => item} />);
    fireEvent.press(await view.findByText('assistant.consentDecline'));
    expect(view.getByText('assistant.recent')).toBeTruthy();
    fireEvent.press(view.getByText('assistant.recent'));
    await waitFor(() => expect(view.getByText('one\ntwo')).toBeTruthy());
    view.unmount();
  });

  it('keeps the sheet open and shows an unavailable report when no accounts exist', async () => {
    const onOpenReport = jest.fn(() => false);
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={onOpenReport} readRecentMovements={async () => []} renderMovement={String} />);
    fireEvent.press(await view.findByText('assistant.consentDecline'));
    fireEvent.press(view.getByText('assistant.report'));
    await waitFor(() => expect(view.getByText('assistant.unsupported')).toBeTruthy());
    expect(view.getByText('assistant.shortcuts')).toBeTruthy();
  });
  it('opens the assisted transfer flow from its explicit shortcut', () => {
    const onStartTransfer = jest.fn();
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={jest.fn()} onStartTransfer={onStartTransfer} readRecentMovements={async () => []} renderMovement={String} />);
    fireEvent.press(view.getByTestId('assistant-start-transfer'));
    expect(onStartTransfer).toHaveBeenCalledTimes(1);
  });
  it('routes plan, account, settings, forecast, and subscription shortcuts to existing destinations', () => {
    const onOpenPlan = jest.fn(); const onOpenAccounts = jest.fn(); const onOpenSettings = jest.fn();
    const onOpenForecast = jest.fn(); const onOpenSubscriptions = jest.fn();
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={jest.fn()} onOpenPlan={onOpenPlan} onOpenAccounts={onOpenAccounts} onOpenSettings={onOpenSettings} onOpenForecast={onOpenForecast} onOpenSubscriptions={onOpenSubscriptions} readRecentMovements={async () => []} renderMovement={String} />);
    fireEvent.press(view.getByTestId('assistant-plan-budgets'));
    fireEvent.press(view.getByTestId('assistant-plan-goals'));
    fireEvent.press(view.getByTestId('assistant-plan-recurring'));
    fireEvent.press(view.getByTestId('assistant-open-accounts'));
    fireEvent.press(view.getByTestId('assistant-open-settings'));
    fireEvent.press(view.getByTestId('assistant-open-forecast'));
    fireEvent.press(view.getByTestId('assistant-open-subscriptions'));
    expect(onOpenPlan.mock.calls).toEqual([['budgets'], ['goals'], ['recurring']]);
    expect(onOpenAccounts).toHaveBeenCalledTimes(1); expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onOpenForecast).toHaveBeenCalledTimes(1); expect(onOpenSubscriptions).toHaveBeenCalledTimes(1);
  });
});
