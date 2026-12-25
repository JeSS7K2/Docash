# Arquitectura objetivo incremental

## Límites de capa

`ui` renderiza y coordina; `state` conserva estado efímero/preferencias; `db` aplica comandos y lecturas Watermelon; `utils` contiene funciones puras financieras/fechas; `services` integra red, notificaciones y sistemas; `widgets` presenta snapshots. Evitar dependencias desde dominio hacia UI. Crear servicios de dominio puros para agregados/forecast si el volumen lo requiere, sin sustituir Watermelon.

## Contratos

- Comandos DB reciben IDs y cantidades validadas, abren un solo `db.write` y un `db.batch` para operación indivisible. Aceptan reintentos con idempotency key donde existe riesgo de repetición.
- Lecturas reciben filtros explícitos de fecha, cuenta, moneda y zona; devuelven tipos de dominio sin acoplar componentes a SQL. SQLite agregará; Loki/fallback debe ser semánticamente equivalente.
- Conversión recibe importe entero, divisas, cotización fechada y política de redondeo. Devuelve importe entero más metadata inmutable; cotizaciones inválidas no generan escritura.
- Red opcional: timeout, validación de respuesta, caché persistente, caducidad visible y fallback offline. Ninguna ruta de registro depende de FX remota.

## Navegación y UI

Mantener shell/tabs actuales hasta que `DESIGN.md` se actualice con el estado real. Extender navegación de Home con rutas/secciones pequeñas (cuentas, estadísticas, calendario, informes) y componentes reusables existentes. No convertir sheets en navegación incoherente; documentar flujo y back behavior antes de implementar cada sección.

## Datos y consistencia

WatermelonDB permanece dueño del estado financiero. MMKV solo preferencias no críticas/caché reconstructible; no almacenar ahí la única copia de saldos o cotizaciones usadas por transacciones. El backup incluye todas las tablas y preferencias permitidas, con formato versionado. Una restauración valida primero y aplica entidades respetando dependencias; definir merge/replace con UX clara.

## Observabilidad y fallos

Errores de DB no deben convertirse silenciosamente en saldo cero. Mostrar errores accionables, log técnico sin montos/notas personales y permitir recuperación. Distinguir `offline`, cotización stale, corrupto, parcial e incompatibilidad de versión.

## Decisiones pendientes antes de P2

Ver D-01..D-06 en `RISKS_AND_DECISIONS.md`: moneda contable base, escala de moneda, tasas/fecha, edición de movimientos convertidos, transferencias FX y política de consolidación.
