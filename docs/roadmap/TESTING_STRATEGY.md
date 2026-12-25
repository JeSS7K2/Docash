# Estrategia de pruebas

## Niveles

1. **Unitarias puras:** `utils` de dinero, calendario, FX, schedule, health y forecast. Reloj y zona controlados; límites, redondeo, importes negativos y fechas fin de mes/DST.
2. **Dominio/DB:** Watermelon Loki para lógica de repositorio y fixtures; cada migración y backup también necesita SQLite real (emulador/dispositivo o harness soportado), porque Loki no valida SQL raw/índices.
3. **UI:** Testing Library para formularios, estados error/empty, accesibilidad y acciones; comprobar no duplicar callbacks de sheets.
4. **E2E Android:** Maestro para journeys críticos de registro, cuentas, transferencias, restore, offline y widget; declarar dispositivo/build.
5. **Manual/nativo:** widgets headless, Notifee, biometría, permisos, actualización con datos existentes, matar proceso en medio de writer, modo avión.

## Matriz crítica

- Backup: 11 tablas, preferencias whitelist, secreto ausente, v2/v3, JSON/schema incorrectos, IDs/refs, duplicados, repetir import, fallo antes de write y base intacta.
- Recurrentes: un disparo, doble disparo, reinicio/retry, catch-up límite, inválida aislada, batch fallido sin next_run; unicidad bajo concurrencia.
- Dinero: entero, límites de safe integer, divisas con escala, tasas stale, rounding half cases, entradas inválidas, suma y conversión sin overflow.
- Transferencias: doble pata, fee, moneda, misma cuenta rechazada, borrar/editar atómico, retries y balance neto.
- Multi-cuenta: balances, archivo, filtros, consolidado no mezcla divisas, presupuesto/objetivo con alcance.
- Consultas: SQL/Loki equivalencia, soft delete, límites de fecha `[from,to)`, categoría faltante, volumen (p. ej. 100k fixtures), no cargar tabla entera en widget/lista.
- Calendario/forecast: DST, fin de mes, fecha local, previstos no materializados, no doble conteo, labels de origen.
- Privacidad: backup no contiene PIN/biometric flag ni datos de sesión; lock/background; widgets/alertas no muestran datos prohibidos.

## Gate de fase

Ejecutar `npx tsc --noEmit`, `npm run lint`, `npm test -- --runInBand`. Seleccionar pruebas específicas durante trabajo. No añadir test que dependa de red real; mock reloj/fetch. Registrar salida y fallos reales. El gate no se considera verde por la mera existencia de tests. Para SQLite/native, documentar versión/target y resultado.
