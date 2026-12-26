import { setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';
import { savePersona } from '../../src/assistant/persona';
import { cloudRequest } from '../../src/cloud/api';
import { authHeaders } from '../../src/cloud/session';
import { syncAgentMessage } from '../../src/notifications/agentMessage';
import { saveAgentMessage, setPlusActive } from '../../src/notifications/agentReminders';
import { listenForAgentPush } from '../../src/notifications/device';

jest.mock('../../src/cloud/api', () => ({ cloudRequest: jest.fn(async () => ({})) }));
jest.mock('../../src/cloud/session', () => ({ authHeaders: jest.fn() }));

const request = jest.mocked(cloudRequest);
const session = (token: string) => jest.mocked(authHeaders).mockResolvedValue({ Authorization: token });
const calls = () => request.mock.calls.map(([path, init]) => `${init?.method} ${path}`);
const profile = 'push@example.test';

it('uploads the agreed message once per session and removes it when dropped', async () => {
  session('one');
  savePersona(profile, { id: 'friendly', name: 'Sol' });
  setPlusActive(profile, true);
  await syncAgentMessage(profile);
  expect(calls()).toEqual([]);

  saveAgentMessage(profile, { message: { times: ['12:00'], days: [1], topic: 'Ahorro' }, dataPolicyVersion: 'policy' });
  await syncAgentMessage(profile);
  await syncAgentMessage(profile);
  expect(calls()).toEqual(['PUT /api/push/device', 'PUT /api/agent-message']);
  expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ times: ['12:00'], topic: 'Ahorro', dataPolicyVersion: 'policy', persona: { name: 'Sol' } });

  // Al volver a entrar, el servidor ya no tiene nada: se envía de nuevo.
  session('two');
  await syncAgentMessage(profile);
  expect(calls().slice(2)).toEqual(['PUT /api/push/device', 'PUT /api/agent-message']);

  saveAgentMessage(profile, null);
  await syncAgentMessage(profile);
  await syncAgentMessage(profile);
  expect(calls().slice(4)).toEqual(['DELETE /api/agent-message']);
});

it('shows a pushed message as a notification', async () => {
  listenForAgentPush();
  const [, handler] = jest.mocked(setBackgroundMessageHandler).mock.calls[0];
  await handler({ data: { title: 'Sol', body: 'Aparta algo hoy' } } as never);
  expect(notifee.displayNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sol', body: 'Aparta algo hoy' }));
});
