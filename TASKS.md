# TASKS.md — Docash

Registro vivo de tareas. Estado: `[ ]` pendiente, `[~]` en curso, `[x]` hecho.
El seguimiento detallado del roadmap (tareas, gates, decisiones y evidencia) vive
en [`docs/roadmap/PROGRESS.md`](./docs/roadmap/PROGRESS.md) y
[`docs/roadmap/RISKS_AND_DECISIONS.md`](./docs/roadmap/RISKS_AND_DECISIONS.md);
este archivo resume el plan inicial de fases.

## Fase 0 — Auditoría y planificación

- [x] Inspeccionar repositorio y verificar hallazgos del roadmap.
- [x] Crear `TECHNICAL_AUDIT.md`, `DEVELOPMENT_PLAN.md`, `TASKS.md`
      (complementados por `docs/roadmap/`).

## P0 — Fiabilidad

Implementado y verificado; el formato de backup y el esquema evolucionaron
después con el trabajo concurrente del roadmap (backup v6 y esquema v14),
manteniendo compatibilidad de lectura.

### Backup

- [x] T1.1 Exportar todas las tablas + preferencias MMKV sin secretos; versión 3
      inicial (hoy v6 con migraciones de formato compatibles v2→v6).
- [x] T1.2 Validación estricta de versión, tablas, filas, importes y referencias
      antes de importar; escritura atómica bajo writer; preferencias tras éxito.
- [x] T1.3 Tests: round-trip, versiones antiguas, JSON/versión/shape/referencias
      inválidos, secretos, fallo de batch, `occurrence_key` duplicada.

### Recurrentes

- [x] T1.4 Esquema v9 con `transactions.occurrence_key` + índice único parcial
      (hoy esquema v14; migración v8→v9 conservada).
- [x] T1.5 `runDueRecurring` idempotente y atómico (un writer, un batch;
      restauración del modelo en caché si falla el batch).
- [x] T1.6 Tests: doble ejecución/concurrente, catch-up y tope 60, fallo de
      batch + reintento, regla inválida aislada, migración Loki/SQLite.

### Rendimiento

- [x] T1.7 `SUM`/`GROUP BY` SQL en saldo, gasto por categoría y pie; fallback
      Loki para tests; errores SQL no silenciados.
- [x] T1.8 Flujo anual de widget y Home sin cargar todas las transacciones.
- [x] T1.9 Tests de equivalencia de agregaciones y verificación SQLite.

## P1–P8 y siguientes

El trabajo posterior (cuentas/transferencias, multi-moneda, estadísticas,
calendario, previsiones, salud financiera, suscripciones, informes, seguridad
de bloqueo y privacidad de widgets) se planifica y registra en
`docs/roadmap/`. Varias fases están implementadas en el árbol con flags
apagados a la espera de la ronda final de validación/E2E; consultar ese
documento como fuente de verdad antes de tomar estado como cerrado.

## Validación de esta entrega (2026-12-24)

- `npx tsc --noEmit` → 0 errores.
- `npm run lint -- --quiet` → 0 errores.
- `npx jest --runInBand --forceExit` → 61 suites, 424 tests en verde.

## Otros pendientes

- [ ] Widgets: validación Android launcher/QuickAdd real y pulido visual.
- [ ] Maestro/E2E y build final al cerrar el roadmap (diferidos por instrucción).
- [ ] Evaluar y activar `config/flags.ts` solo con UI y pruebas completas.
