import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import CurrencyPicker from '../src/ui/components/CurrencyPicker';

jest.mock('@gluestack-ui/themed', () => jest.requireActual('./helpers/gluestackMock'));

describe('CurrencyPicker', () => {
  it('shows currencies in the sheet and selects/closes', () => {
    const onSelect = jest.fn<(code: string) => void>();
    const onClose = jest.fn<() => void>();
    const screen = render(
      <CurrencyPicker selected="USD" visible onSelect={onSelect} onClose={onClose} />,
    );

    fireEvent.press(screen.getByTestId('fx-currency-option-EUR'));
    expect(onSelect).toHaveBeenCalledWith('EUR');
    expect(onClose).toHaveBeenCalled();
  });
});
