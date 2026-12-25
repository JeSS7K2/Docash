# Desglose de tareas ejecutables

Prioridades P0 crítica, P1 alta, P2 media, P3 normal. Cada tarea corre en rama/worktree acordado. Las dependencias son IDs. Las tareas con paths compartidos se secuencian aunque el grafo permita paralelismo.

| ID | Prio | Depende | Paths principales | Instrucción técnica / pruebas / aceptación |
|---|---|---|---|---|
| P0-01 | P0 | — | `src/db/backup.ts`, `__tests__/db/backup.test.ts`, docs | Revisar diff local contra contrato v3, validar merge/import y compat v2. Jest DB: roundtrip 11 tablas/preferences, secretos excluidos, corruptos/referencias, repetición, fallos. Acepta si todo valida antes de mutar y suite observada pasa. |
| P0-02 | P0 | — | schema/migrations/database/model/operations/recurring, tests recurring | Revisar occurrence key/índice y writer batch actual; añadir pruebas doble llamada/catch-up/fallo/invalid rule/upgrade v8→v9 en SQLite y Loki. Acepta sin duplicación ni avance parcial. Owner exclusivo DB. |
| P0-03 | P0 | — | `src/db/queries.ts`, widget snapshot, tests queries | Verificar semántica SQL vs fallback, soft delete, fechas, cuenta y agregados; resolver errores de índice sin saldo falso. Pruebas equivalencia y volumen sintético. Acepta sin full-table para métricas y resultados iguales. |
| P0-04 | P0 | P0-01..03 | tests y docs | Ejecutar `npx tsc --noEmit`, `npm run lint`, `npm test -- --runInBand`, Android smoke/SQLite donde disponible. Registrar logs reales, corregir regresiones. G0 solo pasa sin bloqueantes. |
| UX-01 | P1 | — | `DESIGN.md`, docs UX | Documentar Home/tabs actuales, jerarquía, navegación futura, componentes, accesibilidad y flujos; validar por lectura contra UI existente. No tocar código. |
| P1-01 | P1 | P0-04, UX-01 | accounts/models/db tests, UI account components, i18n | Definir CRUD/archivo, tipos y moneda; conservar datos al archivar, impedir borrado peligroso. CRUD y balances por cuenta probados; UI accesible/localizada. |
| P1-02 | P1 | P1-01 | Home/EntrySheet/state/queries/i18n | Añadir selector de alcance y cuenta a registro, observación y filtros; compatibilidad con cuenta legacy. Pruebas selección, cambio de cuenta, aislamiento y persistencia de filtro. |
| P1-03 | P1 | P1-01, P1-02 | transfers DB, EntrySheet o pantalla transfer, i18n/tests | UI crear/editar/eliminar/historial same-currency; atomicidad doble pata, fee y cuentas distintas. Tests cancel/fallo/reopen. |
| P1-04 | P1 | P1-01..03 | Home, snapshot, widgets | Consolidar solo misma moneda; explicar selección; no contar transfer como income/expense. Prueba por cuenta y total, UI snapshot. |
| P1-05 | P1 | P1-04 | flags y E2E | Activar flags únicamente al completar pruebas UI/db; Maestro Android de CRUD/select/transfer y regresión mono cuenta. |
| P2-01 | P0 | P1-04 | docs decisiones, schema/migrations/models/backup | Aprobar contrato divisa/escala/tasa/redondeo/edición. Migración aditiva y backfill determinista. Tests desde schema previo, roundtrip backup. No UI FX hasta aceptar. |
| P2-02 | P1 | P2-01 | `utils/fx.ts`, services/rates, settings, tests | Implementar conversión entera pura, proveedor validado, timeout, caché fechada/manual, stale/offline. Tabla de casos de redondeo/límites y reloj determinista; sin red requerida. |
| P2-03 | P1 | P2-02 | entry UI/state/i18n, models/operations/tests | Capturar divisa y snapshot de conversión; edición no recalcula histórico silenciosamente. Pruebas USD/EUR y escala/FX; display cambia sin mutar datos. |
| P2-04 | P1 | P2-03, P1-03 | transfer model/db/UI/tests | FX transfer guarda ambas cantidades/tasa/fee y conserva balance por moneda. Pruebas redondeo, cancelación y atómico. |
| P2-05 | P1 | P2-03 | budgets/goals/queries/UI/tests | Definir semántica moneda/alcance, migrar y mostrar stale/convertido. Pruebas progreso estable frente a cambio de tasa. |
| P3-01 | P2 | P2-03, P0-03 | dominio queries + tests | Congelar API de agregados y filtros; agregar comparativas y ratios con funciones puras. Equivalencia con fixtures y períodos frontera. |
| P3-02 | P2 | P3-01 | pantalla analytics, componentes Skia, i18n | Dashboard avanzado, filtros y leyenda accesible; evitar consultas sin límite. Jest UI/visual review light/dark en Android. |
| P4-01 | P2 | P0-02, P1-02 | calendario UI, utils schedule, tests | Calendario mensual/agenda real+previsto, zona local, detalle día. Casos DST/fin de mes; no materializa ocurrencias. |
| P5-01 | P2 | P2-03, P3-01, P4-01 | forecast domain/UI/tests | Proyectar 7/30/90/180/365 con real/programado/estimado y supuestos. Pruebas sin doble conteo, sin convertir forecasts en ledger. |
| P6-01 | P3 | P3-01, P5-01 | health domain/UI/i18n/tests | Score explicable versionado, mínimos de datos, incertidumbre y recomendaciones verificables. Unit tests por componente; sin datos no score inventado. |
| P7-01 | P2 | P2-03, P4-01 | subscription model/migrations/DB/UI/tests | CRUD frecuencia/moneda/estado/próximo cobro/historial; alerta deduplicada; detección sugiere sin fusionar. Migración + backup + pruebas. |
| P7-02 | P2 | P7-01 | notifications, Android/i18n/tests | Notificaciones opt-in, timezone/permisos/cancelación y contenido privado en lockscreen. Pruebas scheduler y Maestro/device. |
| P8-01 | P2 | P0-01, P2-03, P3-01 | reporting/export utils/UI/tests | CSV local, filtros y encoding/formula injection segura, moneda/tasa reproducibles. Fixture golden y roundtrip parseable. |
| P8-02 | P3 | P8-01, decisión D-10 | PDF module/UI/tests | Solo si se aprueba dependencia: PDF informe offline, contenido resumido y paginado. Prueba salida válida; sin secretos. |
| S-01 | P1 | P0-04 | App/security/settings/tests | Revisar PIN/biometría/background lock, secretos fuera de backup/log/widget. Lifecycle tests + Android/iOS revisión manual documentada. |
| S-02 | P1 | P0-04 | db/backup/services/tests/docs | Decidir cifrado de BD y backup; implementar solo tras evaluación de compat/migración/recuperación. Acepta con plan de pérdida de dispositivo y prueba de restore. |
| W-01 | P2 | P1-04 | widgets Kotlin/TS, tests Maestro | Validar QuickAdd headless y rediseñar slideshow según tokens; no filtrar saldo si preferencia lo oculta. Dispositivo Android y prueba snapshot. |
| Q-01 | P1 | cada fase | pruebas de módulo y `PROGRESS.md` | Correr comandos según gate, registrar versión/dispositivo y fallos; ningún estado “hecho” sin evidencia. |

## Grafo de dependencia detallado

`P0-01 || P0-02 || P0-03` → `P0-04` → (`UX-01`, `S-01`, `P1-01`) → `P1-02` → `P1-03` → `P1-04` → `P1-05` → `P2-01` → `P2-02` → `P2-03` → `P2-04`; `P2-03 → P2-05`; `P2-03 + P0-03 → P3-01 → P3-02`; `P0-02 + P1-02 → P4-01`; `P2-03 + P3-01 + P4-01 → P5-01 → P6-01`; `P2-03 + P4-01 → P7-01 → P7-02`; `P0-01 + P2-03 + P3-01 → P8-01 → P8-02`. `S-02` tras P0-04 y decisión explícita; `W-01` tras P1-04. `Q-01` atraviesa cada gate.

Secuencialidad de archivos: todos los cambios schema/migrations/backup se coordinan en un único carril. `HomeScreen.tsx`, `DESIGN.md`, `i18n/translations.ts`, `database.ts` tienen owner único por tanda. Paralelizar únicamente paths disjuntos en worktrees.
