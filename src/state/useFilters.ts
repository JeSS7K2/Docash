import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { MMKV } from 'react-native-mmkv';
import type { PeriodKind } from '../utils/dateRange';

interface FiltersState {
  /** Periodo visible (Fase 3). 'month' reproduce el comportamiento actual. */
  period: PeriodKind;
  /** Fecha de referencia del periodo, epoch ms. */
  anchorMs: number;
  /** Cuenta visible; null conserva compatibilidad legacy y resuelve a la primera activa. */
  accountId: string | null;
  setPeriod: (period: PeriodKind) => void;
  setAnchorMs: (anchorMs: number) => void;
  setAccountId: (accountId: string | null) => void;
}

// El periodo permanece en memoria; solo el alcance de cuenta se persiste en MMKV.
// El rango [from,to) se deriva con rangeForPeriod(period, anchorMs).
const filterStorage = new MMKV({ id: 'docash-filters' });
const mmkvStorage = createJSONStorage(() => ({
  getItem: (name: string) => filterStorage.getString(name) ?? null,
  setItem: (name: string, value: string) => filterStorage.set(name, value),
  removeItem: (name: string) => filterStorage.delete(name),
}));

export const useFilters = create<FiltersState>()(persist(set => ({
  period: 'month',
  anchorMs: Date.now(),
  accountId: null,
  setPeriod: period => set({ period }),
  setAnchorMs: anchorMs => set({ anchorMs }),
  setAccountId: accountId => set({ accountId }),
}), { name: 'docash-filters', storage: mmkvStorage, partialize: state => ({ accountId: state.accountId }) }));
