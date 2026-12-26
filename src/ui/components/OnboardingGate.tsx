import React, { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { useDatabase } from '@nozbe/watermelondb/react';
import { fetchAssistantCloudConfig } from '../../assistant/cloudTransport';
import { ASSISTANT_CLOUD_UI } from '../../config/flags';
import { isPlusActive, onRemindersChanged, setPlusActive } from '../../notifications/agentReminders';
import { useSettings } from '../../state/useSettings';
import Onboarding, { type OnboardingPage } from './Onboarding';
import OpeningBalance from './OnboardingGate.balance';
import { AskVisual, ControlVisual, PersonaVisual, PlanVisual, PlusVisual, RecordVisual, RemindVisual, WelcomeVisual } from './OnboardingVisuals';

const WELCOME: OnboardingPage[] = [
  { visual: WelcomeVisual, title: 'onboarding.welcomeTitle', body: 'onboarding.welcomeBody' },
  { visual: RecordVisual, title: 'onboarding.recordTitle', body: 'onboarding.recordBody' },
  { visual: PlanVisual, title: 'onboarding.planTitle', body: 'onboarding.planBody' },
  { visual: ControlVisual, title: 'onboarding.controlTitle', body: 'onboarding.controlBody' },
];

const PLUS: OnboardingPage[] = [
  { visual: PlusVisual, title: 'onboarding.plusTitle', body: 'onboarding.plusBody' },
  { visual: PersonaVisual, title: 'onboarding.personaTitle', body: 'onboarding.personaBody' },
  // Los recibos solo se pueden adjuntar en la web.
  { visual: AskVisual, title: 'onboarding.askTitle', body: Platform.OS === 'web' ? 'onboarding.askBodyWeb' : 'onboarding.askBody' },
  { visual: RemindVisual, title: 'onboarding.remindTitle', body: 'onboarding.remindBody' },
];

/** Sin base de datos en contexto (pruebas aisladas) no hay saldo que pedir. */
function useOptionalDatabase(): Database | null {
  try {
    return useDatabase();
  } catch {
    return null;
  }
}

/** La bienvenida sale en la primera apertura y después se pide el saldo; la de Plus, la primera vez que la cuenta lo tiene. */
export default function OnboardingGate({ ready, email, busy, onOpenAssistant }: {
  ready: boolean;
  email: string | null;
  /** Hay otra pantalla abierta: la de Plus espera. */
  busy: boolean;
  onOpenAssistant: () => void;
}) {
  const welcomeSeen = useSettings(s => s.introSeen);
  const plusSeen = useSettings(s => s.plusIntroSeen);
  const openingSeen = useSettings(s => s.openingBalanceSeen);
  const db = useOptionalDatabase();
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
    const done = () => useSettings.setState({ introSeen: true });
    return <Onboarding key="welcome" testID="onboarding-welcome" pages={WELCOME} doneLabel="onboarding.start" onDone={done} onSkip={done} />;
  }
  if (!openingSeen && db) return <OpeningBalance db={db} />;
  if (plusSeen || busy || !email || plusEmail !== email) return null;
  const done = () => useSettings.setState({ plusIntroSeen: true });
  return <Onboarding key="plus" testID="onboarding-plus" pages={PLUS} doneLabel="onboarding.openAssistant" onDone={() => { done(); onOpenAssistant(); }} onSkip={done} />;
}
