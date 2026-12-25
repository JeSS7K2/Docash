# Docash — Plan maestro

## Propósito

Evolucionar la app existente a finanzas personales integrales, local-first, sin reconstrucción. La secuencia prioriza integridad de datos y cálculos antes de ampliar superficie de producto.

## Baseline inspeccionado

React Native 0.76.9 / React 18 / TypeScript 5; WatermelonDB 0.28 con SQLite JSI y LokiJS en tests; Zustand 5/MMKV; Skia, Reanimated, FlashList y Notifee. Capas actuales: `src/db`, `models`, `ui`, `ui/components`, `state`, `utils`, `services`, `widgets`, `security`, `notifications`, `i18n`, `theme`. Schema declarado v9; once tablas: users, accounts, categories, transactions, transfers, budgets, recurring_rules, goals, streak_settings, daily_reviews, milestone_unlocks.

`DESIGN.md` es contrato visual vigente, aunque su descripción de Home/modal no refleja enteramente el Home actual de tabs, carrusel y páginas. Ajustar primero la documentación de diseño, no hacer rediseño arbitrario.

El árbol de trabajo ya tenía cambios locales antes de esta planificación. En particular `src/db/backup.ts`, `recurring.ts`, `queries.ts`, migraciones/modelo/schema, operaciones, settings, widget y tests muestran cambios pendientes que parecen abordar P0. Se preservan y se clasifican como trabajo en curso sin validar. Dos archivos de `Fumadas/` están borrados localmente. Ver `PROGRESS.md`.

## Visión funcional

1. Fiabilidad: backups completos, recurrentes exactamente una vez, cálculos agregados, migraciones probadas.
2. Cuentas, transferencias y dashboard consolidado, inicialmente con una moneda base consistente.
3. Moneda multi-cuenta real con tasas fechadas, offline, histórico inmutable y reglas de conversión documentadas.
4. Estadísticas, calendario, previsiones, salud financiera, suscripciones, alertas e informes.
5. Privacidad, widgets y robustez transversal.

## Principios financieros

- Persistir dinero en enteros de unidad menor; precisar moneda/escala por divisa antes de añadir monedas sin dos decimales.
- Cada movimiento tiene moneda y semántica explícitas; transferencias no son ingreso/gasto en totales consolidados.
- Persistir evidencia de conversión (moneda origen/destino, tasa, instante, importe origen/destino, método); nunca recalcular un histórico con tasa actual.
- Usar intervalos de fecha semiabiertos `[from,to)`, zona local explícita en calendarios, UTC en instantes y cálculos puros testeables.
- Backup validado completamente antes de escribir; restauración no debe filtrar credenciales/secretos.

## Grafo de alto nivel

```mermaid
flowchart TD
  A[P0 revisión de trabajo y contrato de datos] --> B[P0 backup]
  A --> C[P0 recurrentes]
  A --> D[P0 rendimiento]
  B --> E[P1 cuentas/UI]
  C --> E
  D --> E
  E --> F[P2 multi-moneda]
  F --> G[P3 estadísticas]
  E --> G
  C --> H[P4 calendario]
  F --> I[P5 previsiones]
  G --> I
  G --> J[P6 salud]
  H --> I
  C --> K[P7 suscripciones]
  F --> K
  G --> L[P8 informes]
  K --> L
  A --> M[seguridad/UX/documentación]
```

## Ejecución y gates

- G0: inventario de diffs preexistentes y revisión estática + pruebas del P0 actual; cerrar o reparar antes de construir encima.
- G1: cuentas/transferencias sin activar flags hasta pasar pruebas de CRUD, aislamiento, balances y UI.
- G2: contrato multi-moneda y migración aprobados antes de UI FX.
- G3: módulos de análisis consumen servicios de dominio probados, no implementan fórmulas dentro de componentes.
- G4: privacidad/recuperación y criterios de accesibilidad; validar Android y offline.

Los documentos que siguen son el plan de ejecución. Cada ficha de `TASK_BREAKDOWN.md` incluye ID, prioridad, dependencias, archivos, técnica, pruebas y aceptación. No iniciar implementación durante la fase de planificación.
