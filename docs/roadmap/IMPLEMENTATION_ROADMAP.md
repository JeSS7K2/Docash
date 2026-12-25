# Roadmap de implementación

## Fase 0 — Cerrar trabajo previo / P0 (bloquea todo)

Revisar los cambios locales de backup, recurrencias, SQL, widget y pruebas; comparar con base de rama, ejecutar suites, corregir huecos sin perder cambios. Resolver resultados de tests y pruebas SQLite nativas. Auditar backup ante tablas nuevas y restauración.

## Fase 1 — Preparación de producto y cuentas (P1)

Actualizar mapa UX/`DESIGN.md` al Home real; establecer navegación, selección de cuenta y contratos de saldo. Luego cuenta CRUD/archivo, filtros, transferencias same-currency, dashboard consolidado y widgets. Activar flags al final de gate.

## Fase 2 — Contrato monetario (P2)

Decidir moneda base, escalas, precisión, edición, tasas, transferencias FX, presupuestos/metas. Diseñar y probar migración/backfill/backup antes del servicio FX; implementar servicio puro, caché/offline, captura y edición, display y transferencias FX.

## Fase 3 — Analytics (P3)

API de agregación, filtros/comparativas, gráficos y pantalla. Baseline de volumen y consultas SQL paginadas; no hacer consultas full-table desde UI.

## Fase 4 — Calendario y planificación (P4-P5)

Calendario deriva fechas programadas; luego forecast consume eventos reales + futuros deduplicados y explicita escenarios. No crear anticipadamente transacciones recurrentes.

## Fase 5 — Salud y suscripciones (P6-P7)

Salud solo sobre métricas disponibles y probadas. Suscripciones integran alertas y ocurrencias sin duplicar registro. Separar tareas de dominio/UI.

## Fase 6 — Exportes, seguridad y pulido (P8 + transversal)

CSV con datos consistentes; PDF solo con decisión y alcance. Revisar privacidad, backup, widget, Android/iOS compatibilidad y regresión visual.

## Paralelismo seguro

Después de G0, doc UX (UX-01) puede ejecutarse junto a endurecimiento performance (P0-03) porque no comparten archivos si el doc se aísla. En P1, modelos/UI accounts y transfers pueden diseñarse en paralelo, pero integrar en orden: cuentas → selectors → transferencias → dashboard/flags. P3 dominio y assets/UX pueden ir en paralelo si los contratos API quedan congelados. Analytics, calendario/forecast, reportes dependen de contratos de moneda y datos anteriores.

Usar worktrees por carril con tabla de propiedad en `AGENT_ROLES.md`. Si la matriz de archivos no asegura aislamiento, ejecutar secuencialmente. PR no requerido; no commits/push en fase planificación.
