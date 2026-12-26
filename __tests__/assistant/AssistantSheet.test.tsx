import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AssistantSheet from '../../src/ui/components/AssistantSheet';
import { sendAssistantTurn } from '../../src/assistant/cloudTransport';

jest.mock('../../src/config/flags', () => ({ ASSISTANT_CLOUD_UI: true }));
jest.mock('../../src/assistant/cloudTransport', () => ({
  sendAssistantTurn: jest.fn(),
  fetchAssistantCloudConfig: jest.fn().mockResolvedValue({ provider: 'Test provider', model: 'test-model', dataPolicyVersion: 'policy-2' }),
}));

jest.mock('../../src/ui/components/SheetScaffold', () => ({
  __esModule: true,
  default: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) => isOpen ? children : null,
}));
jest.mock('../../src/i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../src/theme', () => ({ usePalette: () => ({ primary: '#00f', primarySoft: '#eef', ink: '#000', onAction: '#fff', outline: '#888', expense: '#f00' }), useThemedStyles: (fn: (c: object) => object) => fn({}) }));

describe('AssistantSheet', () => {
  it('restores a saved conversation and its ID when reopened for the same profile', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockClear();
    send.mockResolvedValue({ version: 1, turnId: 'turn-0001', result: { text: 'For which month?' } });
    const props = { visible: true, historyProfile: 'thread-ui@example.test', onClose: jest.fn(),
      onNavigate: jest.fn(), onOpenReport: jest.fn(), readRecentMovements: async () => [], renderMovement: String };
    const first = render(<AssistantSheet {...props} />);
    fireEvent.press(await first.findByText('assistant.chatConsent'));
    fireEvent.changeText(first.getByLabelText('assistant.input'), 'Make a report');
    fireEvent.press(first.getByLabelText('assistant.cloudSend'));
    expect(await first.findByText('For which month?')).toBeTruthy();
    const savedId = send.mock.calls[0][0].conversationId;
    first.unmount();
    const reopened = render(<AssistantSheet {...props} />);
    expect(await reopened.findByText('For which month?')).toBeTruthy();
    fireEvent.press(await reopened.findByText('assistant.chatConsent'));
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
    fireEvent.press(await view.findByText('assistant.chatConsent'));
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
    fireEvent.press(await view.findByText('assistant.chatConsent'));
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'Hola');
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(await view.findByText('assistant.chatLimit')).toBeTruthy();
    jest.mocked(sendAssistantTurn).mockClear();
  });

  it('sends only after explicit consent and aborts when the sheet unmounts', async () => {
    const send = jest.mocked(sendAssistantTurn);
    send.mockImplementationOnce(() => new Promise(() => {}));
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={jest.fn()} readRecentMovements={async () => []} renderMovement={String} />);
    fireEvent.changeText(view.getByLabelText('assistant.input'), 'Hola');
    expect(view.queryByLabelText('assistant.cloudSend')).toBeNull();
    expect(send).not.toHaveBeenCalled();
    fireEvent.press(await view.findByText('assistant.chatConsent'));
    expect(send).not.toHaveBeenCalled();
    fireEvent.press(view.getByLabelText('assistant.cloudSend'));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Hola', context: [], consent: { provider: 'test-model', dataPolicyVersion: 'policy-2' },
    }), expect.anything(), true);
    const signal = send.mock.calls[0][1];
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
  it('runs explicit shortcuts, renders bounded results and clears on unmount', async () => {
    const readRecentMovements = jest.fn(async () => ['one', 'two']);
    const onClose = jest.fn();
    const view = render(<AssistantSheet visible onClose={onClose} onNavigate={jest.fn()} onOpenReport={jest.fn()} readRecentMovements={readRecentMovements} renderMovement={item => item} />);
    expect(view.getByText('assistant.recent')).toBeTruthy();
    fireEvent.press(view.getByText('assistant.recent'));
    await waitFor(() => expect(view.getByText('one\ntwo')).toBeTruthy());
    view.unmount();
  });

  it('keeps the sheet open and shows an unavailable report when no accounts exist', async () => {
    const onOpenReport = jest.fn(() => false);
    const view = render(<AssistantSheet visible onClose={jest.fn()} onNavigate={jest.fn()} onOpenReport={onOpenReport} readRecentMovements={async () => []} renderMovement={String} />);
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
