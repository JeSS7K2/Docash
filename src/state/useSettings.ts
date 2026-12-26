import { create } from 'zustand';
import { Platform } from 'react-native';
import { deviceLocale } from '../i18n/deviceLocale';
import { createJSONStorage, persist } from 'zustand/middleware';
import { MMKV } from 'react-native-mmkv';

export type ThemePreference = 'light' | 'dark' | 'system';
export type Locale = 'en' | 'es';
export type Currency = 'USD' | 'EUR';

export interface SettingsState {
  locale: Locale;
  theme: ThemePreference;
  currency: Currency;
  /** Unidades de `currency` por 1 USD. Los importes se guardan en USD. */
  exchangeRate: number;
  /** Si true, se actualiza sola al conectar (cachea el último valor). */
  currencyAuto: boolean;
  /**
   * Proveedor FX externo opcional (D-04). Apagado por defecto: la app no hace
   * red; solo la tasa manual y la caché persistente están activas.
   */
  fxProviderEnabled: boolean;
  rateUpdatedAt: number;
  /** Primer arranque de la app (ms). Límite inferior de navegación de fechas. */
  installedAt: number;
  userName: string;
  /** Presentaciones ya vistas: la inicial y la de Docash Plus. */
  introSeen: boolean;
  plusIntroSeen: boolean;
  /** Ya se preguntó el saldo inicial (o no hacía falta). */
  openingBalanceSeen: boolean;
  securityEnabled: boolean;
  biometricEnabled: boolean;
  reminderEnabled: boolean;
  reminderHour: number;
  notifyRecurring: boolean;
  notifyBudget: boolean;
  notifyGoal: boolean;
  notifySummary: boolean;
  notifyInactive: boolean;
  inactivityDays: number;
  /** Aviso opt-in de próxima suscripción (P7-02). */
  notifySubscriptions: boolean;
  /** Días de antelación del aviso de suscripción (0..7). */
  subscriptionRemindDaysBefore: number;
  soundEnabled: boolean;
  soundKeypad: boolean;
  /** Historial de notas usadas (para autocompletar), más reciente primero. */
  noteHistory: string[];
  /** Mostrar el saldo en el widget de Android. */
  widgetShowBalance: boolean;
  /** Dónde dejó el usuario el botón del asistente. */
  assistantButtonSide: 'left' | 'right';
  assistantButtonLift: number;
  setLocale: (locale: Locale) => void;
  setTheme: (theme: ThemePreference) => void;
  setCurrency: (currency: Currency) => void;
  setExchangeRate: (rate: number, touchTimestamp?: boolean) => void;
  setCurrencyAuto: (value: boolean) => void;
  setFxProviderEnabled: (value: boolean) => void;
  setInstalledAt: (ms: number) => void;
  setUserName: (name: string) => void;
  setSecurityEnabled: (value: boolean) => void;
  setBiometricEnabled: (value: boolean) => void;
  setReminderEnabled: (value: boolean) => void;
  setReminderHour: (hour: number) => void;
  setNotifyRecurring: (value: boolean) => void;
  setNotifyBudget: (value: boolean) => void;
  setNotifyGoal: (value: boolean) => void;
  setNotifySummary: (value: boolean) => void;
  setNotifyInactive: (value: boolean) => void;
  setInactivityDays: (days: number) => void;
  setNotifySubscriptions: (value: boolean) => void;
  setSubscriptionRemindDaysBefore: (days: number) => void;
  setSoundEnabled: (value: boolean) => void;
  setSoundKeypad: (value: boolean) => void;
  addNoteToHistory: (note: string) => void;
  clearNoteHistory: () => void;
  setWidgetShowBalance: (value: boolean) => void;
}

const storage = new MMKV({ id: 'docash-settings' });

const mmkvStorage = createJSONStorage(() => ({
  getItem: (name: string) => storage.getString(name) ?? null,
  setItem: (name: string, value: string) => storage.set(name, value),
  removeItem: (name: string) => storage.delete(name),
}));

export const DEFAULT_EXCHANGE_RATE = 0.92;

// Preferencias persistentes (MMKV, síncrono).
export const useSettings = create<SettingsState>()(
  persist(
    set => ({
      locale: deviceLocale(),
      theme: 'system',
      currency: 'USD',
      exchangeRate: DEFAULT_EXCHANGE_RATE,
      currencyAuto: true,
      fxProviderEnabled: false,
      rateUpdatedAt: 0,
      installedAt: 0,
      userName: '',
      introSeen: false,
      plusIntroSeen: false,
      openingBalanceSeen: false,
      securityEnabled: false,
      biometricEnabled: false,
      // En Android el recordatorio básico viene activado; en la web hace falta un toque para dar permiso.
      reminderEnabled: Platform.OS === 'android',
      reminderHour: 20,
      notifyRecurring: true,
      notifyBudget: true,
      notifyGoal: true,
      notifySummary: false,
      notifyInactive: false,
      notifySubscriptions: false,
      subscriptionRemindDaysBefore: 1,
      inactivityDays: 3,
      soundEnabled: true,
      soundKeypad: true,
      noteHistory: [],
      widgetShowBalance: true,
      assistantButtonSide: 'left',
      assistantButtonLift: 0,
      setLocale: locale => set({ locale }),
      setTheme: theme => set({ theme }),
      setCurrency: currency => set({ currency }),
      setExchangeRate: (rate, touchTimestamp = false) =>
        set(state => ({
          exchangeRate: rate > 0 ? rate : state.exchangeRate,
          rateUpdatedAt: touchTimestamp ? Date.now() : state.rateUpdatedAt,
        })),
      setCurrencyAuto: currencyAuto => set({ currencyAuto }),
      setFxProviderEnabled: fxProviderEnabled => set({ fxProviderEnabled }),
      setInstalledAt: installedAt => set({ installedAt }),
      setUserName: userName => set({ userName: userName.slice(0, 40) }),
      setSecurityEnabled: securityEnabled => set({ securityEnabled }),
      setBiometricEnabled: biometricEnabled => set({ biometricEnabled }),
      setReminderEnabled: reminderEnabled => set({ reminderEnabled }),
      setReminderHour: reminderHour =>
        set({ reminderHour: Math.min(Math.max(reminderHour, 0), 23) }),
      setNotifyRecurring: notifyRecurring => set({ notifyRecurring }),
      setNotifyBudget: notifyBudget => set({ notifyBudget }),
      setNotifyGoal: notifyGoal => set({ notifyGoal }),
      setNotifySummary: notifySummary => set({ notifySummary }),
      setNotifyInactive: notifyInactive => set({ notifyInactive }),
      setInactivityDays: inactivityDays =>
        set({ inactivityDays: Math.min(Math.max(Math.round(inactivityDays), 1), 365) }),
      setNotifySubscriptions: notifySubscriptions => set({ notifySubscriptions }),
      setSubscriptionRemindDaysBefore: subscriptionRemindDaysBefore =>
        set({ subscriptionRemindDaysBefore: Math.min(Math.max(Math.round(subscriptionRemindDaysBefore), 0), 7) }),
      setSoundEnabled: soundEnabled => set({ soundEnabled }),
      setSoundKeypad: soundKeypad => set({ soundKeypad }),
      addNoteToHistory: note =>
        set(state => {
          const trimmed = note.trim();
          if (!trimmed) {
            return state;
          }
          return {
            noteHistory: [trimmed, ...state.noteHistory.filter(n => n !== trimmed)].slice(0, 10),
          };
        }),
      clearNoteHistory: () => set({ noteHistory: [] }),
      setWidgetShowBalance: widgetShowBalance => set({ widgetShowBalance }),
    }),
    { name: 'docash-settings', storage: mmkvStorage },
  ),
);
