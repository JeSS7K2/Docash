export interface SelectableAccount { id: string; isArchived: boolean }
export const ALL_ACCOUNTS_ID = '__all_same_currency__';
const ALL_ACCOUNTS_PREFIX = `${ALL_ACCOUNTS_ID}:`;
export function allAccountsIdForCurrency(currency: string): string { return `${ALL_ACCOUNTS_PREFIX}${currency}`; }
export function isAllAccountsSelection(id: string | null): boolean { return id === ALL_ACCOUNTS_ID || Boolean(id?.startsWith(ALL_ACCOUNTS_PREFIX)); }

export function resolveAccountScope<T extends SelectableAccount & { currency: string }>(accounts: T[], requestedId: string | null): { accounts: T[]; isConsolidated: boolean } {
  const active = accounts.filter(account => !account.isArchived);
  const selected = active.find(account => account.id === requestedId) ?? active[0];
  if (!selected) return { accounts: [], isConsolidated: false };
  if (!isAllAccountsSelection(requestedId)) return { accounts: [selected], isConsolidated: false };
  const currency = requestedId?.startsWith(ALL_ACCOUNTS_PREFIX) ? requestedId.slice(ALL_ACCOUNTS_PREFIX.length) : selected.currency;
  const sameCurrency = active.filter(account => account.currency === currency);
  return sameCurrency.length ? { accounts: sameCurrency, isConsolidated: true } : { accounts: [selected], isConsolidated: false };
}

/** Cuenta activa seleccionada o fallback legacy a la primera activa. */
export function resolveAccountSelection<T extends SelectableAccount>(accounts: T[], requestedId: string | null): T | null {
  const active = accounts.filter(account => !account.isArchived);
  return active.find(account => account.id === requestedId) ?? active[0] ?? null;
}

/** Resuelve un destino de registro: un Total por moneda nunca sale de esa divisa. */
export function resolveEntryAccountSelection<T extends SelectableAccount & { currency: string }>(
  accounts: T[],
  requestedId: string | null,
): T | null {
  const active = accounts.filter(account => !account.isArchived);
  if (!isAllAccountsSelection(requestedId)) {
    return resolveAccountSelection(active, requestedId);
  }
  const currency = requestedId?.startsWith(ALL_ACCOUNTS_PREFIX)
    ? requestedId.slice(ALL_ACCOUNTS_PREFIX.length)
    : active[0]?.currency;
  if (!currency) return null;
  return active.find(account => account.currency === currency) ?? null;
}

/** Ignores stale persisted filters while the accounts UI is disabled. */
export function openingAccountFilterId(accountsUiEnabled: boolean, persistedId: string | null): string | null {
  return accountsUiEnabled ? persistedId : null;
}
