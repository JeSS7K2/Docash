import React, { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { fetchAssistantCloudConfig } from '../../assistant/cloudTransport';
import { ASSISTANT_CLOUD_UI } from '../../config/flags';
import { isPlusActive, onRemindersChanged, setPlusActive } from '../../notifications/agentReminders';
import { useSettings } from '../../state/useSettings';
import Onboarding, { type OnboardingPage } from './Onboarding';

const WELCOME: OnboardingPage[] = [
  { icon: 'Smartphone', title: 'onboarding.welcomeTitle', body: 'onboarding.welcomeBody' },
  { icon: 'PlusCircle', title: 'onboarding.recordTitle', body: 'onboarding.recordBody' },
  { icon: 'PieChart', title: 'onboarding.planTitle', body: 'onboarding.planBody' },
  { icon: 'Lock', title: 'onboarding.controlTitle', body: 'onboarding.controlBody' },
];

const PLUS: OnboardingPage[] = [
  { icon: 'Star', title: 'onboarding.plusTitle', body: 'onboarding.plusBody' },
  { icon: 'Smile', title: 'onboarding.personaTitle', body: 'onboarding.personaBody' },
  // Los recibos solo se pueden adjuntar en la web.
  { icon: 'MessageCircle', title: 'onboarding.askTitle', body: Platform.OS === 'web' ? 'onboarding.askBodyWeb' : 'onboarding.askBody' },
  { icon: 'Bell', title: 'onboarding.remindTitle', body: 'onboarding.remindBody' },
];

/** La bienvenida sale en la primera apertura; la de Plus, la primera vez que la cuenta lo tiene. */
export default function OnboardingGate({ ready, email, busy, onOpenAssistant }: {
  ready: boolean;
  email: string | null;
  /** Hay otra pantalla abierta: la de Plus espera. */
  busy: boolean;
  onOpenAssistant: () => void;
}) {
  const welcomeSeen = useSettings(s => s.onboardingSeen);
  const plusSeen = useSettings(s => s.plusOnboardingSeen);
  const [plusEmail, setPlusEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!ASSISTANT_CLOUD_UI || !ready || !email || plusSeen) return;
    const read = () => { if (isPlusActive(email)) setPlusEmail(email); };
    const check = () => {
      if (isPlusActive(email)) { setPlusEmail(email); return; }
      // Sin red o sin Plus no hay nada que mostrar: se vuelve a mirar al regresar a la app.
      fetchAssistantCloudConfig().then(() => setPlusActive(email, true)).catch(() => {});
    };
    const changes = onRemindersChanged(read);
    const app = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    check();
    return () => { changes(); app.remove(); };
  }, [ready, email, plusSeen]);

  if (!ready) return null;
  if (!welcomeSeen) {
    const done = () => useSettings.setState({ onboardingSeen: true });
    return <Onboarding key="welcome" testID="onboarding-welcome" pages={WELCOME} doneLabel="onboarding.start" onDone={done} onSkip={done} />;
  }
  if (plusSeen || busy || !email || plusEmail !== email) return null;
  const done = () => useSettings.setState({ plusOnboardingSeen: true });
  return <Onboarding key="plus" testID="onboarding-plus" pages={PLUS} doneLabel="onboarding.openAssistant" onDone={() => { done(); onOpenAssistant(); }} onSkip={done} />;
}
