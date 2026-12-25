/**
 * pinPolicy: bloqueo progresivo tras el límite de intentos. Usa el mock
 * global de MMKV (jest.setup.js, en memoria). Se limpia entre tests.
 */
import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  MAX_ATTEMPTS,
  failedAttempts,
  lockoutRemainingMs,
  registerPinFailure,
  resetPinFailures,
} from '../../src/security/pinPolicy';

describe('pinPolicy', () => {
  beforeEach(() => resetPinFailures());

  it('no bloquea por debajo del límite', () => {
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      registerPinFailure();
    }
    expect(failedAttempts()).toBe(MAX_ATTEMPTS - 1);
    expect(lockoutRemainingMs()).toBe(0);
  });

  it('bloquea al llegar al límite y escala con fallos extra', () => {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      registerPinFailure();
    }
    expect(lockoutRemainingMs()).toBeGreaterThan(0);

    // Fallo adicional durante el bloqueo: casi el doble de bloqueo (30s → 60s).
    const first = lockoutRemainingMs();
    registerPinFailure();
    expect(lockoutRemainingMs()).toBeGreaterThan(first + 10_000);
  });

  it('resetPinFailures limpia el bloqueo', () => {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      registerPinFailure();
    }
    expect(lockoutRemainingMs()).toBeGreaterThan(0);
    resetPinFailures();
    expect(failedAttempts()).toBe(0);
    expect(lockoutRemainingMs()).toBe(0);
  });
});
