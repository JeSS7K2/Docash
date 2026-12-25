# DEVELOPMENT_PLAN.md — Docash

Plan maestro para evolucionar Docash sin reescribir lo que funciona.
Fuente de verdad: el repositorio. Cada fase termina con `tsc`, ESLint, Jest y
pruebas nuevas; sin activar flags sin UI completa.

## Reglas transversales

- Montos en céntimos enteros; nunca modificar importes históricos al cambiar
  la moneda de visualización.
- Migraciones siempre aditivas; nunca perder datos al actualizar.
- Local-first/offline; las operaciones financieras son atómicas e idempotentes.
- Un módulo por agente, contrato definido antes de codificar, tests por feature.
- No añadir dependencias salvo necesidad justificada.

## P0 — Fiabilidad (actual)

1. **Backup v3 completo y validado**
   - Exportar las 11 tablas + preferencias MMKV (`docash-settings`) sin
     secretos (`securityEnabled`/`biometricEnabled` excluidos).
   - Importación: aceptar versión 2 y 3; rechazar versiones desconocidas,
     JSON inválido, tablas no-array, filas sin id o con shape incorrecto y
     referencias rotas antes de escribir.
   - Merge por id; una sola escritura atómica; aplicar preferencias al final.
   - Tests: round-trip completo en BD limpia, v2 retrocompatible, corruptos,
     versión incompatible, referencias rotas, preferencias.
2. **Recurrentes idempotentes y atómicos**
   - Esquema v9: columna opcional `occurrence_key` en `transactions` +
     índice único parcial. Clave `${rule.id}:${runAt}`.
   - `runDueRecurring`: leer/validar dentro de un único writer y ejecutar en un
     único `db.batch` las transacciones nuevas + avance de `next_run`.
   - Tests: doble ejecución sin duplicados, catch-up, fallo de batch no avanza
     `next_run` y reintento crea exactamente una vez, regla inválida no bloquea
     otras.
3. **Agregaciones SQL**
   - `getAccountBalance`, `getCategorySpentInRange`, `getPieMonth`,
     `getPieInRange` usan `SUM`/`GROUP BY` vía `Q.unsafeSqlQuery` +
     `unsafeFetchRaw()` en SQLite; fallback JS en LokiJS (tests).
   - Widget: serie de flujo 1 año sin cargar todas las transacciones.
   - Tests de equivalencia de resultados (fallback JS y mapeo de filas SQL).

## P1 — Cuentas, transferencias y dashboard consolidado

- UI CRUD de cuentas (tipos, moneda, archivar/eliminar seguro).
- Selector de cuenta en Home y registro; filtros de movimientos.
- UI de transferencias (crear/editar/borrar, comisión, historial).
- Dashboard consolidado y widgets respetando selección.
- Prerrequisito: P0 estable.

## P2 — Multi-moneda real

- Separar moneda base/original y moneda de visualización.
- Conversión real con tasa automática cacheada + manual y fecha; offline con
  última tasa; indicador de desactualización.
- Redondeo a céntimos; históricos inmutables.
- Transferencias entre monedas distintas; tests de redondeo y cambio de divisa.

## P3 — Estadísticas avanzadas

- Dashboard financiero (ingresos, gastos, balance, ahorro, evolución,
  distribuciones, comparativas) con filtros y gráficos Skia.
- Agregaciones SQL cuando el volumen lo justifique; tests de cálculos.

## P4 — Calendario financiero

- Vista mensual con actividad diaria, recurrencias y vencimientos; detalle por
  día y agenda; sin crear ocurrencias anticipadas.

## P5 — Previsiones

- Gastos/ingresos futuros y saldo esperado a 7/30/90/180/365 días; distinguir
  real, programado y estimado.

## P6 — Salud financiera

- Score explicable (ahorro, presupuesto, regularidad, dependencia de
  recurrentes, fondo de emergencia) y recomendaciones basadas en datos.

## P7 — Suscripciones

- Registro de suscripciones, frecuencia, próximo cobro, historial, total
  mensual/anual, alertas y detección de duplicados.

## P8 — Informes y exportaciones

- Informes por período/cuenta/categoría y exportación CSV/PDF opcional sobre la
  base del backup robusto de P0.

## Validación por entrega

```bash
npx tsc --noEmit
npm run lint
npm test -- --runInBand
```

`DEVELOPMENT_PLAN.md` se actualiza al cerrar cada fase; `CHANGELOG.md` y
`changelogs/` recogen los cambios relevantes.
