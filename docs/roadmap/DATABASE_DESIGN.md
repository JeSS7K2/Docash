# Diseño de base de datos incremental

## Esquema actual observado

Schema v9, once tablas detalladas en `src/db/schema.ts`. `transactions` tiene cuenta, categoría opcional, tipo, importe absoluto/firmado, nota, timestamp, claves de mes/día, grupo transferencia y clave recurrente. `accounts` guarda moneda y saldo inicial. `transfers` referencia dos transacciones y cuentas; presupuestos por categoría; reglas recurrentes; metas; tablas de rachas/revisiones/hitos; usuario con moneda base.

El worktree actual agrega `occurrence_key` opcional v9 y unique partial index durante setup; debe revisarse como cambio local, no aplicar segunda migración ni duplicar columna.

## Cambios candidatos

| Concepto | Diseño por definir | Regla |
|---|---|---|
| Moneda de transacción | `currency_code` y escala o referencia a metadata estable; conservar legado como moneda base | No inferir silenciosamente si varias cuentas/divisas ya existen |
| Conversión histórica | `original_amount_minor`, moneda origen, importe contable/base, tasa, timestamp, origen de tasa y política de redondeo | Snapshot inmutable por fila; editar explícitamente crea nueva conversión confirmada |
| Cotizaciones | Tabla/cache versionada (base, quote, rate decimal segura, fetched_at, provider, manual flag) o MMKV solo si reconstructible; evaluar backup | Nunca usar float no validado para dinero; guardar tasa como decimal escalado/representación precisa |
| Suscripción | Entidad propia enlazada opcionalmente a regla/ocurrencias, proveedor, importe/moneda, próxima fecha, estado | Evitar duplicar cargo real: previsión no crea transacción hasta confirmación o regla definida |
| Calendario/forecast | No persistir ocurrencias sintéticas como transacciones; derivarlas de recurring_rules | Zona local, fecha de corte y origen de evento explícitos |
| Categoría/cuenta | Presupuesto multi-cuenta opcional con alcance y moneda definidos | Migración conserva significado de presupuestos actuales |
| Objetivos | Moneda objetivo y cálculo de contribuciones/saldo explícito | No sumar balances de cuentas de moneda distinta sin tasa snapshot |

## Migraciones

1. Cada incremento de schema requiere migración Watermelon, modelo/decorador, fábrica/backup, fixtures y pruebas desde la versión anterior soportada.
2. Backfill en lotes controlados si es necesario; cantidades exactas y moneda legacy determinista. Probar migración con BD representativa antes de habilitar UI.
3. Mantener compatibilidad de importación/exportación con versiones soportadas; tabla nueva debe entrar en export, import, validación y pruebas.
4. Índices compuestos/únicos tienen estrategia de creación, tolerancia de duplicados históricos y errores visibles. No tragar fallo de índice crítico.
5. No borrado físico de entidades referenciadas sin política; preferir archivar, impedir borrado o cascada atómica demostrada.

## Invariantes

- `amount_cents` entero y validado; `amount_signed` coincide con kind/lado; keys derivadas coinciden con instante/zona especificada.
- Transferencia conserva dos patas y una ficha; el saldo consolidado neto de ambas es cero antes de comisiones/FX.
- Ocurrencia recurrente única por regla e instante de calendario.
- Restaurar backup no crea referencias colgantes ni secretos; importación repetida no duplica.
