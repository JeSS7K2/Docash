# TECHNICAL_AUDIT.md — Docash

Auditoría técnica de Fase 0, verificada contra el código en `4f015e3`
(esquema v8, app v1.0). Fecha: 2026-12-24.

## 1. Estado general

- App local-first, mono-cuenta ("Cash") en la práctica; el motor multi-cuenta y
  de transferencias existe pero su UI está tras flags desactivados.
- 98 tests Jest (DB en LokiJS + utils + UI) y 4 flujos Maestro.
- `tsc --noEmit`, ESLint y Jest limpios en el punto de partida.
- Capas: `ui / db / state / theme / i18n / widgets / utils / services`.

## 2. Base de datos

- WatermelonDB 0.28 sobre SQLite (JSI en dispositivo, LokiJS en Jest).
- Esquema v8, migraciones v1→v8 aditivas. Montos en céntimos enteros.
- Tablas: `users`, `accounts`, `categories`, `transactions`, `transfers`,
  `budgets`, `recurring_rules`, `goals`, `streak_settings`, `daily_reviews`,
  `milestone_unlocks`.
- `transactions`: `amount_cents`, `amount_signed`, `month_key`, `date_key`,
  `transfer_group_id`. Índices compuestos creados en `database.ts`
  (`ensurePerformanceSetup`).

## 3. Hallazgos verificados

### 3.1 Backup incompleto — CONFIRMADO (prioridad alta)

`src/db/backup.ts` (versión 2) exporta solo:
`accounts, categories, transactions, transfers, streak_settings,
daily_reviews, milestone_unlocks`.

- Faltan `budgets`, `recurring_rules`, `goals`, `users`.
- Faltan preferencias (MMKV `docash-settings`).
- `importData` no valida `version` ni el shape de las filas (solo `app` y que
  `transactions` sea array). Un archivo incompatible puede fallar a mitad.
- Importación = merge por id dentro de un único writer/batch; sin validación
  referencial previa.

### 3.2 Recurrentes no idempotentes — CONFIRMADO (prioridad alta)

`runDueRecurring()` (`src/db/recurring.ts`) crea cada transacción con
`createTransaction()` (writer propio) y avanza `next_run` en otro writer.
Si el proceso muere entre ambos, la siguiente ejecución duplica ocurrencias.
No existe clave única de ocurrencia.

### 3.3 Agregaciones en JS — CONFIRMADO (prioridad media)

- `getAccountBalance()` carga todas las transacciones de la cuenta y suma en JS.
- `getCategorySpentInRange()` carga todas las filas que cumplen el filtro.
- `getPieMonth/getPieInRange` cargan todas las filas y agrupan en JS.
- `build-snapshot.ts` (widgets) llama a `fetchTransactionsInRange(db, null)`
  (todas las filas) para la serie de flujo de 1 año.
- La lista de movimientos usa `slice(0, 100)` sin paginación real.

### 3.4 Cuentas y transferencias — motor listo, UI oculta (prioridad media)

- `src/db/accounts.ts`: crear/renombrar/archivar/borrar con guardas.
- `src/db/transfers.ts`: doble entrada atómica + comisión + borrado.
- `flags.ts`: `ACCOUNTS_UI=false`, `TRANSFERS_UI=false`, `MOCK_DATA=false`.
- Home asume una sola cuenta (`accounts[0]`). Falta UI de cuentas,
  transferencias, selector y dashboard consolidado.

### 3.5 Moneda — conversión stub 1:1 (prioridad media)

- `src/utils/fx.ts`: `baseToDisplayCents`/`displayToBaseCents` devuelven el
  mismo importe.
- `src/services/fxRates.ts`: fetch con timeout a open.er-api.com, sin cachear
  ni persistir la tasa.
- `useMoney()` formatea con `formatCents` sin convertir.

### 3.6 Documentación y widgets

- `DESIGN.md` describe el Home anterior (2 FABs, donut, trend chart); el Home
  actual usa carrusel + botón "Registrar". Actualizar en fase de diseño.
- Widgets `SlideshowWidget` y `QuickAddWidget` funcionales; pendiente pulido
  visual azul 4x2 y validar guardado headless.

## 4. Matriz de funcionalidades

| Área | Estado | Nota |
|---|---|---|
| Gastos/ingresos, edición y borrado | Implementada | tests |
| Categorías, presupuestos, metas | Implementada | tests |
| Recurrentes | Implementada con riesgo | duplicados posibles |
| Backup/restauración | Parcial | incompleto, sin validación |
| Cuentas múltiples | Motor sin UI | flags off |
| Transferencias | Motor sin UI | flags off |
| Multi-moneda real | UI sin conversión | FX 1:1 |
| Estadísticas básicas | Parcial | flujo 1W–1Y en JS |
| Calendario, previsiones, salud, suscripciones, informes | No implementadas | roadmap |

## 5. Riesgos

| Riesgo | Impacto | Prioridad |
|---|---|---|
| Backup pierde presupuestos/metas/recurrentes/preferencias | Alto | P0 |
| Recurrentes duplicadas tras interrupción | Alto | P0 |
| Consultas cargan todas las filas | Medio | P0 |
| Multi-cuenta sin UI/consolidado | Medio | P1 |
| Conversión monetaria 1:1 | Medio | P2 |
| `DESIGN.md` obsoleto | Bajo | Documentación |
