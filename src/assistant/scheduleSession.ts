import {readAgentMessage, readReminders, saveReminderPlan} from '../notifications/agentReminders';
import {resolveSchedule} from './scheduleProposal';

function activePlan(profile: string) {
  return {reminders: readReminders(profile), agentMessage: readAgentMessage(profile)?.message ?? null};
}

type Plan = ReturnType<typeof activePlan>;
export type ScheduleDraft = Plan & {previous: Plan; revision: string; zone: string};
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const same = (a: Plan, b: Plan) => JSON.stringify(a) === JSON.stringify(b);

/** Drafts live only in the open thread. A transcript is never authority to activate one. */
export function createScheduleSession(profile: string) {
  let current: ScheduleDraft | undefined;
  let base: Plan | undefined;
  let original: Plan | undefined;
  let verified = '';
  let busy = false;
  let turn = '';
  const reset = () => {
    current = base = original = undefined;
    verified = '';
    turn = '';
    busy = false;
  };
  return {
    reset,
    begin(revision: string) {
      current = undefined;
      busy = false;
      turn = revision;
      const active = activePlan(profile);
      if (!original || !same(original, active)) {
        base = undefined;
      }
      original = active;
      const input = base ?? active;
      return {
        request: {...input, scheduleVersion: 2 as const, scheduleRevision: revision},
        receive(value: unknown) {
          if (turn !== revision || !original) {
            return null;
          }
          turn = '';
          const result = resolveSchedule(value, revision, input.reminders, input.agentMessage);
          if (result?.kind === 'cancel') {
            reset();
          }
          if (!result || !('reminders' in result)) {
            return result;
          }
          // Worker and storage assign r0..rN by position. A removal can leave gaps.
          const reminders = result.reminders.map((item, index) => ({...item, id: 'r' + index}));
          base = {reminders, agentMessage: result.agentMessage};
          current = {...base, previous: original, revision, zone: zone()};
          verified = JSON.stringify(current);
          return current;
        },
      };
    },
    async confirm(draft: ScheduleDraft, policy: string, permission: () => Promise<boolean>) {
      if (busy || current !== draft) {
        return 'ignored';
      }
      busy = true;
      try {
        // Sin permiso se puede quitar; solo lo nuevo o cambiado necesita avisar.
        const before = new Set(draft.previous.reminders.map(item => JSON.stringify({...item, id: ''})));
        const adds = draft.reminders.some(item => !before.has(JSON.stringify({...item, id: ''}))) ||
          (draft.agentMessage !== null && JSON.stringify(draft.agentMessage) !== JSON.stringify(draft.previous.agentMessage));
        const allowed = !adds || (await permission());
        if (current !== draft) {
          return 'ignored';
        }
        if (!allowed) {
          return 'blocked';
        }
        if (JSON.stringify(draft) !== verified || !same(activePlan(profile), draft.previous) || draft.zone !== zone()) {
          reset();
          return 'stale';
        }
        const message = draft.agentMessage;
        saveReminderPlan(profile, draft.reminders, message && {message, dataPolicyVersion: policy});
        reset();
        return 'saved';
      } finally {
        if (current === draft) {
          busy = false;
        }
      }
    },
  };
}
