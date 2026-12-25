import React from 'react';
import { render } from '@testing-library/react-native';
import { describe, expect, it } from '@jest/globals';
import TxRow, { type TxRowData } from '../src/ui/TxRow';
import { useSettings } from '../src/state/useSettings';

/**
 * P2-03 · display-only de la fila: el importe convertido manda y el original
 * capturado se muestra como equivalente sin recalcular ni mutar datos.
 */

const ROW: TxRowData = {
  id: 'tx_fx',
  title: 'Food',
  note: '',
  occurredOn: new Date(2026, 11, 24, 12).getTime(),
  amountCents: 920,
  kind: 'expense',
  originalAmountCents: 1000,
  originalCurrencyCode: 'EUR',
  originalCurrencyScale: 2,
};

describe('TxRow · snapshot de captura FX', () => {
  it('muestra el original capturado junto al importe convertido', () => {
    const screen = render(<TxRow row={ROW} />);
    expect(screen.getByText(/€10\.00 · /)).toBeTruthy();
  });

  it('el importe principal sigue la preferencia de display sin mutar el snapshot', () => {
    useSettings.setState({ currency: 'EUR' });
    const screen = render(<TxRow row={ROW} />);
    expect(screen.getByText(/€10\.00 · /)).toBeTruthy();
    useSettings.setState({ currency: 'USD' });
  });

  it('las filas ordinarias no muestran divisa original', () => {
    const screen = render(
      <TxRow row={{ ...ROW, originalAmountCents: undefined, originalCurrencyCode: undefined }} />,
    );
    expect(screen.queryByText(/€10\.00/)).toBeNull();
  });
});
