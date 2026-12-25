import { describe, expect, it } from '@jest/globals';
import { allAccountsIdForCurrency, openingAccountFilterId, resolveAccountScope, resolveAccountSelection, resolveEntryAccountSelection } from '../../src/state/accountSelection';

describe('account selection', () => {
  const cash = { id: 'cash', isArchived: false };
  const bank = { id: 'bank', isArchived: false };
  const archived = { id: 'old', isArchived: true };

  it('uses MMKV only when the accounts UI flag is enabled', () => {
    expect(openingAccountFilterId(false, 'bank')).toBeNull();
    expect(openingAccountFilterId(true, 'bank')).toBe('bank');
    expect(openingAccountFilterId(true, null)).toBeNull();
  });

  it('uses selected account and changes when selection changes', () => {
    expect(resolveAccountSelection([cash, bank], 'bank')).toBe(bank);
    expect(resolveAccountSelection([cash, bank], 'cash')).toBe(cash);
  });

  it('falls back for missing, archived, and legacy null selections', () => {
    expect(resolveAccountSelection([cash, archived], 'old')).toBe(cash);
    expect(resolveAccountSelection([cash], 'deleted')).toBe(cash);
    expect(resolveAccountSelection([cash], null)).toBe(cash);
    expect(resolveAccountSelection([archived], 'old')).toBeNull();
  });

  it('consolidates active accounts in one currency and excludes other currencies', () => {
    const accounts = [
      { id: 'cash', currency: 'USD', isArchived: false },
      { id: 'bank', currency: 'USD', isArchived: false },
      { id: 'euro', currency: 'EUR', isArchived: false },
      { id: 'old', currency: 'USD', isArchived: true },
    ];
    expect(resolveAccountScope(accounts, allAccountsIdForCurrency('USD'))).toEqual({ accounts: accounts.slice(0, 2), isConsolidated: true });
    expect(resolveAccountScope(accounts, allAccountsIdForCurrency('EUR'))).toEqual({ accounts: [accounts[2]], isConsolidated: true });
    expect(resolveAccountScope(accounts, 'euro')).toEqual({ accounts: [accounts[2]], isConsolidated: false });
  });

  it('resolves a concrete entry account inside a total currency and never crosses currencies', () => {
    const accounts = [
      { id: 'euro', currency: 'EUR', isArchived: false },
      { id: 'usd-cash', currency: 'USD', isArchived: false },
      { id: 'usd-bank', currency: 'USD', isArchived: false },
      { id: 'usd-old', currency: 'USD', isArchived: true },
    ];
    expect(resolveEntryAccountSelection(accounts, allAccountsIdForCurrency('USD'))).toBe(accounts[1]);
    expect(resolveEntryAccountSelection(accounts, 'usd-bank')).toBe(accounts[2]);
    expect(resolveEntryAccountSelection(accounts, allAccountsIdForCurrency('GBP'))).toBeNull();
    expect(resolveEntryAccountSelection([accounts[0]], allAccountsIdForCurrency('USD'))).toBeNull();
    expect(resolveEntryAccountSelection(accounts, null)).toBe(accounts[0]);
  });
});
