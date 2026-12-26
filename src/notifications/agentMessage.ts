import { cloudRequest } from '../cloud/api';
import { authHeaders } from '../cloud/session';
import { personaRequest, readPersona } from '../assistant/persona';
import { useSettings } from '../state/useSettings';
import { isPlusActive, markAgentMessageUploaded, readAgentMessage, wasAgentMessageUploaded } from './agentReminders';
import { registerDevice } from './device';

// Por sesión y en memoria: al cerrar sesión el servidor borra el mensaje y hay que reenviarlo.
let sent: string | undefined;

/** El mensaje periódico lo escribe el servidor: se le envía lo acordado, o se retira. */
export async function syncAgentMessage(profile: string): Promise<void> {
  // Sin sesión no hay a quién enviar.
  if (profile === 'local') return;
  const stored = readAgentMessage(profile);
  const persona = isPlusActive(profile) ? readPersona(profile) : null;
  if (!stored || !persona) {
    if (!wasAgentMessageUploaded(profile)) return;
    await cloudRequest('/api/agent-message', { method: 'DELETE' });
    markAgentMessageUploaded(profile, false);
    sent = undefined;
    return;
  }
  await registerDevice();
  const body = JSON.stringify({
    ...stored.message,
    dataPolicyVersion: stored.dataPolicyVersion,
    training: true,
    persona: personaRequest(persona),
    locale: useSettings.getState().locale,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const key = `${(await authHeaders()).Authorization}|${body}`;
  if (key === sent) return;
  await cloudRequest('/api/agent-message', { method: 'PUT', body });
  sent = key;
  markAgentMessageUploaded(profile, true);
}
