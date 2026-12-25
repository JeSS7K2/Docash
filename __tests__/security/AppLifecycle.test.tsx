/**
 * App.tsx ciclo de vida de seguridad:
 * - rebloqueo al pasar a background,
 * - deep link docash://add ignorado mientras está bloqueado,
 * - deep link procesado al desbloquear / sin bloqueo.
 * HomeScreen/LockScreen se sustituyen por marcadores; el estado es real
 * (zustand + MMKV en memoria). AppState/Linking se espiéan: react-native
 * no se mockea (el spread del módulo real rompe TurboModules en Jest).
 */
import React from 'react';
import { jest, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import App from '../../App';
import { useSettings } from '../../src/state/useSettings';
import { useQuickAdd } from '../../src/state/useQuickAdd';

const mockAppStateListeners: Array<(state: string) => void> = [];
const mockUrlListeners: Array<(event: { url: string }) => void> = [];

jest.mock('@gluestack-ui/themed', () => {
  const ReactMock = jest.requireActual('react') as typeof React;
  const base = jest.requireActual('../helpers/gluestackMock') as Record<string, any>;
  return {
    ...base,
    GluestackUIProvider: ({ children }: { children?: React.ReactNode }) =>
      ReactMock.createElement(ReactMock.Fragment, null, children),
  };
});

jest.mock('@gluestack-ui/config', () => ({ gluestackUIConfig: {} }));

jest.mock('@nozbe/watermelondb/DatabaseProvider', () => {
  const ReactMock = jest.requireActual('react') as typeof React;
  return {
    __esModule: true,
    DatabaseProvider: ({ children }: { children?: React.ReactNode }) =>
      ReactMock.createElement(ReactMock.Fragment, null, children),
  };
});

jest.mock('../../src/db/database', () => ({
  database: {},
  ensurePerformanceSetup: jest.fn(async () => undefined),
}));

jest.mock('../../src/ui/HomeScreen', () => {
  const ReactMock = jest.requireActual('react') as typeof React;
  const RN = jest.requireActual('react-native') as Record<string, any>;
  return () => ReactMock.createElement(RN.Text, { testID: 'home-marker' }, 'HOME');
});

jest.mock('../../src/ui/LockScreen', () => {
  const ReactMock = jest.requireActual('react') as typeof React;
  const RN = jest.requireActual('react-native') as Record<string, any>;
  return function MockLock({ onUnlock }: { onUnlock: () => void }) {
    return ReactMock.createElement(
      RN.Pressable,
      { testID: 'lock-unlock', onPress: onUnlock },
      ReactMock.createElement(RN.Text, null, 'LOCK'),
    );
  };
});

const mockGetInitialURL = jest.spyOn(Linking, 'getInitialURL') as unknown as jest.Mock<
  () => Promise<string | null>
>;

beforeAll(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(
    ((_type: string, handler: (state: string) => void) => {
      mockAppStateListeners.push(handler);
      return { remove: jest.fn() };
    }) as any,
  );
  jest.spyOn(Linking, 'addEventListener').mockImplementation(
    ((_type: string, handler: (event: { url: string }) => void) => {
      mockUrlListeners.push(handler);
      return { remove: jest.fn() };
    }) as any,
  );
});

function fireUrl(url: string): void {
  for (const handler of mockUrlListeners) {
    handler({ url });
  }
}

function fireAppState(state: string): void {
  for (const handler of mockAppStateListeners) {
    handler(state);
  }
}

describe('App: ciclo de vida del bloqueo', () => {
  beforeEach(() => {
    mockAppStateListeners.length = 0;
    mockUrlListeners.length = 0;
    mockGetInitialURL.mockResolvedValue(null);
    useQuickAdd.getState().close();
    useSettings.setState({ securityEnabled: false, biometricEnabled: false });
  });

  it('sin bloqueo, procesa docash://add desde el arranque', async () => {
    mockGetInitialURL.mockResolvedValue('docash://add?kind=income');
    render(<App />);
    await waitFor(() => expect(useQuickAdd.getState().open).toBe(true));
    expect(useQuickAdd.getState().kind).toBe('income');
  });

  it('bloqueado, ignora el deep link y lo procesa tras desbloquear', async () => {
    useSettings.setState({ securityEnabled: true });
    const screen = render(<App />);

    expect(screen.getByTestId('lock-unlock')).toBeTruthy();

    act(() => {
      fireUrl('docash://add?kind=income');
    });
    expect(useQuickAdd.getState().open).toBe(false);

    fireEvent.press(screen.getByTestId('lock-unlock'));
    await waitFor(() => expect(screen.getByTestId('home-marker')).toBeTruthy());

    act(() => {
      fireUrl('docash://add?kind=expense');
    });
    expect(useQuickAdd.getState().open).toBe(true);
    expect(useQuickAdd.getState().kind).toBe('expense');
  });

  it('vuelve a bloquearse al pasar a background y no con "active"', async () => {
    useSettings.setState({ securityEnabled: true });
    const screen = render(<App />);

    fireEvent.press(screen.getByTestId('lock-unlock'));
    await waitFor(() => expect(screen.getByTestId('home-marker')).toBeTruthy());

    act(() => {
      fireAppState('active');
    });
    expect(screen.getByTestId('home-marker')).toBeTruthy();

    act(() => {
      fireAppState('background');
    });
    expect(screen.getByTestId('lock-unlock')).toBeTruthy();

    // Rebloqueado: el deep link tampoco se procesa.
    act(() => {
      fireUrl('docash://add?kind=income');
    });
    expect(useQuickAdd.getState().open).toBe(false);
  });

  it('sin securityEnabled, un evento background no bloquea', async () => {
    const screen = render(<App />);

    await waitFor(() => expect(screen.getByTestId('home-marker')).toBeTruthy());
    act(() => {
      fireAppState('background');
    });
    expect(screen.getByTestId('home-marker')).toBeTruthy();
  });
});
