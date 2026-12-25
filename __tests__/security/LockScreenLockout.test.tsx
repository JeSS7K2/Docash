/**
 * LockScreen: límite de intentos (pinPolicy real) y carrera biométrica.
 * verifyPin/biometría mockeados para aislar la UI del almacenamiento.
 * AppState se prepara 'active' y se le espían los eventos (en Jest el
 * nativo no reporta estado ni admite suscripciones reales).
 */
import React from 'react';
import { jest, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import LockScreen from '../../src/ui/LockScreen';
import { resetPinFailures } from '../../src/security/pinPolicy';
import { useSettings } from '../../src/state/useSettings';

let mockVerifyResult = false;
let mockBiometricResult: Promise<boolean> = Promise.resolve(false);

jest.mock('../../src/security/pin', () => ({
  hasPin: () => true,
  verifyPin: jest.fn(() => mockVerifyResult),
  setPin: jest.fn(),
  clearPin: jest.fn(),
}));

jest.mock('../../src/security/biometrics', () => ({
  authenticateBiometric: jest.fn(() => mockBiometricResult),
  isBiometricAvailable: jest.fn(async () => false),
  enableBiometric: jest.fn(),
  disableBiometric: jest.fn(),
}));

beforeAll(() => {
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation(
    ((_type: string, _handler: (state: string) => void) => ({
      remove: jest.fn(),
    })) as any,
  );
});

/** Espera el borrado del PIN tras un fallo (setTimeout 300ms). */
async function awaitPinClear(): Promise<void> {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 350));
  });
}

type RenderResult = ReturnType<typeof render>;

async function enterPin(screen: RenderResult, pin: string): Promise<void> {
  for (const digit of pin) {
    fireEvent.press(screen.getByTestId(`num-${digit}`));
  }
}

describe('LockScreen (lockout y biometría)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPinFailures();
    mockVerifyResult = false;
    mockBiometricResult = Promise.resolve(false);
    useSettings.setState({ biometricEnabled: false });
  });

  it('bloquea el teclado tras el límite de intentos aunque el PIN sea correcto', async () => {
    const onUnlock = jest.fn();
    const screen = render(<LockScreen onUnlock={onUnlock} />);

    // 5 intentos erróneos activan el bloqueo (pinPolicy: 5 → 30s).
    for (let attempt = 0; attempt < 5; attempt++) {
      await enterPin(screen, '9999');
      await awaitPinClear();
    }
    expect(onUnlock).not.toHaveBeenCalled();

    // 6.º intento con PIN correcto: ignorado por el bloqueo activo.
    mockVerifyResult = true;
    await enterPin(screen, '1234');
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it('un PIN correcto dentro del límite desbloquea', async () => {
    const onUnlock = jest.fn();
    const screen = render(<LockScreen onUnlock={onUnlock} />);

    for (let attempt = 0; attempt < 4; attempt++) {
      await enterPin(screen, '9999');
      await awaitPinClear();
    }
    mockVerifyResult = true;
    await enterPin(screen, '1234');
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it('no desbloquea con una respuesta biométrica que llega tras desmontar', async () => {
    let resolveBio: (ok: boolean) => void = () => {};
    mockBiometricResult = new Promise<boolean>(resolve => {
      resolveBio = resolve;
    });
    useSettings.setState({ biometricEnabled: true });
    const onUnlock = jest.fn();
    const { unmount } = render(<LockScreen onUnlock={onUnlock} />);

    const biometrics = jest.requireMock('../../src/security/biometrics') as {
      authenticateBiometric: jest.Mock;
    };
    await waitFor(() => expect(biometrics.authenticateBiometric).toHaveBeenCalled());
    unmount();
    await act(async () => {
      resolveBio(true);
      await mockBiometricResult;
    });
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it('descarta la respuesta del prompt anterior al paso por segundo plano', async () => {
    let finish!: (value: boolean) => void;
    mockBiometricResult = new Promise<boolean>(resolve => { finish = resolve; });
    useSettings.setState({ biometricEnabled: true });
    const onUnlock = jest.fn();
    const events = jest.mocked(AppState.addEventListener).mock.calls;
    const start = events.length;
    render(<LockScreen onUnlock={onUnlock} />);
    const listeners = events.slice(start).map(([, handler]) => handler as (state: string) => void);
    expect(listeners.length).toBeGreaterThan(0);
    act(() => listeners.forEach(listener => listener('background')));
    act(() => listeners.forEach(listener => listener('active')));
    await act(async () => {
      finish(true);
      await mockBiometricResult;
    });
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it('lanza un solo prompt biométrico aunque cambie t en re-render', async () => {
    useSettings.setState({ biometricEnabled: true });
    const { rerender } = render(<LockScreen onUnlock={() => {}} />);
    await act(async () => {
      await mockBiometricResult;
    });
    rerender(<LockScreen onUnlock={() => {}} />);
    await act(async () => {});
    const biometrics = jest.requireMock('../../src/security/biometrics') as {
      authenticateBiometric: jest.Mock;
    };
    expect(biometrics.authenticateBiometric).toHaveBeenCalledTimes(1);
  });
});
