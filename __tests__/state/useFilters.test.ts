import { describe, expect, it } from '@jest/globals';
import { MMKV } from 'react-native-mmkv';
import { useFilters } from '../../src/state/useFilters';

describe('account filter persistence', () => {
  it('persists selected account locally and restores legacy null', () => {
    const storage = new MMKV({ id: 'docash-filters' });
    useFilters.getState().setAccountId('bank-2');
    const saved = JSON.parse(storage.getString('docash-filters') ?? '{}') as { state?: { accountId?: string } };
    expect(saved.state?.accountId).toBe('bank-2');
    useFilters.getState().setAccountId(null);
    const legacy = JSON.parse(storage.getString('docash-filters') ?? '{}') as { state?: { accountId?: string | null } };
    expect(legacy.state?.accountId).toBeNull();
  });
});
