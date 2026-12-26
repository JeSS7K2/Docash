import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AssistantExpenseReview from '../../src/ui/components/AssistantExpenseReview';

jest.mock('../../src/i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../src/theme', () => ({ usePalette: () => ({ ink: '#000', expense: '#f00' }) }));

it('confirms the edited draft and retries with the same execution ID', async () => {
  const onConfirm = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const initial = { version: 1, kind: 'expense', amountCents: 100, accountId: 'acc_cash', categoryId: 'cat_food', occurredOn: 1760000000000 } as const;
  const props = { scope: 'profile-a', executionId: 'execution-1', renderEditor: () => null, onConfirm };
  const view = render(<AssistantExpenseReview {...props} draft={initial} />);
  view.rerender(<AssistantExpenseReview {...props} draft={{ ...initial, amountCents: 200 }} />);
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.press(view.getByText('quickadd.confirm'));
  await waitFor(() => expect(view.getByRole('alert')).toBeTruthy());
  expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ proposal: { ...initial, amountCents: 200 } }), 'execution-1');
  fireEvent.press(view.getByText('quickadd.confirm'));
  await waitFor(() => expect(view.getByRole('button').props.accessibilityState).toMatchObject({ disabled: true, busy: false }));
  expect(onConfirm.mock.calls[1]).toEqual(onConfirm.mock.calls[0]);
});
