# Auditoría técnica del repositorio

## Alcance y método

Inspección estática del árbol local el 2026-12-24. Se revisaron archivos de configuración, `DESIGN.md`, estructura `src/`, modelos/schema/migraciones, queries, operaciones, UI, tests y diff/status de Git. No se ejecutaron tests ni se verificó dispositivo; no se atribuyen resultados de ejecución. El árbol contiene modificaciones locales previas y no representa necesariamente `HEAD`.

## Hallazgos verificados

| Hallazgo anterior | Estado en árbol actual | Evidencia | Acción |
|---|---|---|---|
| Backup incompleto | El diagnóstico de HEAD citado en documentación era válido; el árbol actual contiene implementación v3 con 11 tablas y preferencias saneadas, validación de forma y referencias, compatibilidad v2. Sigue sin verificar por tests/revisión | `src/db/backup.ts` modificado; `__tests__/db/backup.test.ts` nuevo y no rastreado | P0-01 revisión diferencial, pruebas de restauración/corrupción/rollback y revisión de referencias/compatibilidad |
| Duplicación recurrente | Riesgo original confirmado en versión previa; worktree contiene `occurrence_key`, unique partial index y procesamiento writer/batch por regla. No declarar cerrado sin validar atomicidad/error/reintento y SQLite | schema/migration v9, `database.ts`, `recurring.ts`, `operations.ts`, modelo y test modificados | P0-02 verificar el contrato exactamente-una-vez, carreras y fallos reales |
| Cuentas/transferencias sin interfaz | Confirmado: motores `accounts.ts` y `transfers.ts` presentes, flags `ACCOUNTS_UI=false`, `TRANSFERS_UI=false`; Home usa primer account. Test de dominio existente | `src/config/flags.ts`, `HomeScreen.tsx`, APIs DB | P1-01..05 UI y pruebas antes de activar |
| FX incompleta | Confirmado parcialmente: fetch externo de tasa existe, pero usa endpoint USD y no se ve persistencia durable/actualización efectiva; `utils/fx.ts` y `useMoney` requieren revisar flujo íntegro. Conversión no puede darse por real solo por controles de ajuste | `src/services/fxRates.ts`, `src/utils/fx.ts`, settings | P2 contrato de moneda, persistencia y conversión histórica |
| Rendimiento de consultas | Diagnóstico original parcialmente corregido en el árbol: queries contienen SQL SUM/GROUP BY con fallback Loki y widget agregado diario. Listado Home aún recorta a 100; movimientos transforma y filtra una lista materializada. No se midió rendimiento | `src/db/queries.ts`, `src/widgets/build-snapshot.ts`, `HomeScreen.tsx` | P0-03 validar SQL/semántica y paginar observable; profiling Android después |

## Arquitectura observada

- SQLite JSI (`src/db/database.ts`) con índices de arranque; WatermelonDB schema/migrations centralizados. No hay backend.
- Montos `amount_cents` y `amount_signed`; cuentas incluyen moneda y saldo inicial. Transferencia se representa por registro más dos patas `kind=transfer`.
- Persistencia adicional: preferencias `docash-settings` en MMKV; PIN/seguridad en `src/security` y settings. Widgets consumen snapshot/estado y código Kotlin nativo Android.
- UI principal concentrada en `HomeScreen.tsx`; componentes temáticos en `src/ui/components`; traducciones centralizadas.
- Tests Jest cubren db/utils/ui/security, LokiJS; Maestro tiene cuatro flujos. Jest Loki no equivale a SQLite real.

## Gaps y riesgos encontrados

1. Las categorías vigentes y sus relaciones deben considerarse al archivar/borrar cuentas; verificar que todas las mutaciones financieras comprueben entidad activa y moneda.
2. Transferencias entre monedas no tienen un modelo persistido de conversión ni fee currency; el diseño actual es de mismo nominal en ambos lados.
3. Asociar presupuesto solo a categoría limita cuentas y monedas; fijar alcance en el modelo antes de consolidado multi-moneda.
4. Goals no guardan moneda ni contribuciones; concretar cálculo de progreso y asociación de saldo.
5. Un `users.base_currency` y `accounts.currency` existen, pero no hay especificación completa de moneda por transacción. No hacer conversión implícita.
6. `ensurePerformanceSetup` ignora fallos y corre al iniciar Home; evaluar manejo observable y migración/compatibilidad de índice.
7. SQL raw puede diferir de Watermelon/Loki en soft deletes, dirty rows, índices, zona local, columnas ausentes de bases antiguas. Requiere pruebas SQLite instrumentadas y fallback explícito.
8. El observador de movimientos carga filas y limita Home con `slice(0,100)`; filtrado de lista es en memoria y no hay paginación real.
9. La automatización Notifee/widgets depende de permisos, app headless y Android nativo; añadir validación del dispositivo.
10. Falta auditoría de cifrado SQLite/backup, lock lifecycle en background y redacción de datos sensibles.

## Datos de baseline no confirmados

No se reproducen como hechos actuales las cifras de “98 tests” ni el estado limpio de `tsc/lint/Jest` escritos en documentos heredados: el árbol cambió y no se ejecutó suite. Revalidar en G0.
