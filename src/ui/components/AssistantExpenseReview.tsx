import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { prepareMovementConfirmation, type MovementConfirmation } from '../../assistant/confirmMovement';
import type { ExpenseMovementProposal } from '../../assistant/movementProposal';
import { useTranslation } from '../../i18n';
import { usePalette } from '../../theme';

type Props = {
  draft: ExpenseMovementProposal;
  scope: string;
  executionId: string;
  renderEditor: (disabled: boolean) => React.ReactNode;
  onConfirm: (confirmation: MovementConfirmation, executionId: string) => Promise<boolean>;
};

export default function AssistantExpenseReview({ draft, scope, executionId, renderEditor, onConfirm }: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [savedToken, setSavedToken] = useState<string>();
  const [failedToken, setFailedToken] = useState<string>();
  const prepared = prepareMovementConfirmation(draft, scope);
  const token = prepared.ok ? prepared.confirmation.token : undefined;
  const saved = token !== undefined && savedToken === token;
  const disabled = !prepared.ok || !executionId.trim() || pending || saved;

  async function confirm() {
    if (disabled || inFlight.current || !prepared.ok) return;
    inFlight.current = true;
    setPending(true);
    setFailedToken(undefined);
    try {
      if (await onConfirm(prepared.confirmation, executionId)) setSavedToken(prepared.confirmation.token);
      else setFailedToken(prepared.confirmation.token);
    } catch {
      setFailedToken(prepared.confirmation.token);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <View style={{ gap: 12, paddingHorizontal: 24, paddingTop: 16 }}>
      {renderEditor(pending || saved)}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy: pending }}
        disabled={disabled} onPress={confirm}
        style={{ minHeight: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.primary, opacity: disabled ? 0.38 : 1 }}>
        <Text style={{ color: palette.onAction, fontWeight: '700' }}>{t('quickadd.confirm')}</Text>
      </Pressable>
      {failedToken !== undefined && failedToken === token
        ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('assistant.expenseSaveError')}</Text>
        : null}
    </View>
  );
}
