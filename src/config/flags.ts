import { Platform } from 'react-native';

// Feature flags de producto. Cambiar aquí + rebuild para activar.
//
// Cuentas, transferencias y suscripciones quedan activadas tras superar
// las suites y Maestro sobre com.docash.e2e (ver docs/roadmap/PROGRESS.md).
export const ACCOUNTS_UI = true as const;
export const TRANSFERS_UI = true as const;
/** Suscripciones (P7): recordatorios opt-in y pantalla integrada. */
export const SUBSCRIPTIONS_UI = true as const;
/** Datos de ejemplo (6 meses) para revisar la UI sin registrar movimientos a mano. */
export const MOCK_DATA = false as const;
/** Asistente local validado en Android y PWA. iOS queda pendiente de validación nativa. */
export const ASSISTANT_UI = Platform.OS === 'android' || Platform.OS === 'web';
/** Docash Plus en Android y PWA. El Worker determina la disponibilidad para la sesión. */
export const ASSISTANT_CLOUD_UI = Platform.OS === 'android' || Platform.OS === 'web';
