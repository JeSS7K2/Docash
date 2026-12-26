/** Del mensaje a la base de datos: el agente propone, la persona confirma y puede deshacer. */
import React from 'react';
import { MMKV } from 'react-native-mmkv';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Q } from '@nozbe/watermelondb';
import AssistantSheet from '../../src/ui/components/AssistantSheet';
import { sendAssistantTurn } from '../../src/assistant/cloudTransport';
import { listMemories } from '../../src/assistant/agentMemory';
import { setMemoryEnabled } from '../../src/assistant/threadStorage';
import { createAccount } from '../../src/db/accounts';
import { createCategory } from '../../src/db/categories';
import { createTestDatabase } from '../../src/db/testDb';

jest.mock('../../src/config/flags', () => ({ ...jest.requireActual('../../src/config/flags'), ASSISTANT_CLOUD_UI: true }));
jest.mock('../../src/assistant/cloudTransport', () => ({
  fetchAssistantCloudConfig: jest.fn(async () => ({ provider: 'p', model: 'm', dataPolicyVersion: 'v', receiptsEnabled: false })),
  sendAssistantTurn: jest.fn(),
  sendReceiptExtraction: jest.fn(),
}));
jest.mock('../../src/ui/components/SheetScaffold', () => ({ __esModule: true, default: ({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) => <>{children}{footer}</> }));
jest.mock('../../src/ui/components/AgentAvatarSnapshot', () => () => null);
jest.mock('../../src/ui/components/PersonaAvatar', () => () => null);

const send = sendAssistantTurn as jest.Mock;
const reply = (turn: { turnId: string }, body: object) => ({ version: 1, turnId: turn.turnId, result: { text: JSON.stringify(body) } });

it('consulta, propone, ejecuta solo al confirmar y deshace; la memoria se guarda con aviso', async () => {
  const db = createTestDatabase();
  const account = await createAccount(db, { name: 'Banco', currency: 'USD', initialBalanceCents: 10_000 });
  const food = await createCategory(db, { name: 'Comida', icon: 'Tag', kind: 'expense' });
  const storage = new MMKV({ id: 'docash-assistant' });
  storage.set('persona:v1:ana', JSON.stringify({ id: 'friendly' }));
  setMemoryEnabled('ana', true);
  const movements = () => db.get('transactions').query(Q.where('id', Q.notEq(''))).fetchCount();
  send.mockImplementationOnce(async turn => reply(turn, { text: 'Reviso.', query: { kind: 'overview' } }));
  send.mockImplementationOnce(async turn => reply(turn, {
    text: 'Te propongo esto.',
    ops: [{ op: 'add_movement', kind: 'expense', amount: 7.5, accountId: account.id, categoryId: food.id }],
    memory: [{ op: 'add', text: 'Almuerza fuera los lunes' }],
  }));

  const view = render(<AssistantSheet visible db={db} historyProfile="ana" onClose={() => {}} onNavigate={() => {}} onOpenReport={() => true}
    readRecentMovements={async () => []} renderMovement={() => ''} />);
  fireEvent.press(await view.findByText('Accept and continue'));
  const input = await view.findByLabelText('Ask Docash');
  fireEvent.changeText(input, 'gasté 7.50 en comida');
  await act(async () => { fireEvent(view.getByLabelText('Ask Docash'), 'submitEditing'); });

  const confirm = await view.findByText('Confirm');
  expect(JSON.parse(send.mock.calls[0][0].app).accounts[0].id).toBe(account.id);
  expect(send.mock.calls[0][0].app).toContain('"memories":[]');
  expect(JSON.parse(send.mock.calls[1][0].data).balances[0].balance).toBe(100);
  expect(await movements()).toBe(0);
  expect(await listMemories(db, 'ana')).toHaveLength(1);
  view.getByText('Saved to memory: Almuerza fuera los lunes');

  await act(async () => { fireEvent.press(confirm); });
  await waitFor(() => view.getByText('Done'));
  expect(await movements()).toBe(1);
  expect(view.queryByText('Confirm')).toBeNull();

  // La tarjeta es el primer «Deshacer»; el segundo es el del aviso de memoria.
  await act(async () => { fireEvent.press(view.getAllByText('Undo')[0]); });
  await waitFor(() => view.getByText('Undone'));
  expect(await movements()).toBe(0);
});
