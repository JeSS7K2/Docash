# Especificaciones funcionales

## Requisitos transversales

Offline, idioma en/es, temas claro/oscuro, datos locales, fechas/moneda inequívocas, accesibilidad 48dp, componentes/tokens `DESIGN.md`, estados vacío/carga/error y confirmación en acciones destructivas.

## Módulos y aceptación de producto

- **Dashboard:** balance (cuenta o consolidado), ingreso/gasto netos de transferencias, rango navegable, selección clara y sin mezclar divisas no convertidas. Dashboard no bloquea registro offline.
- **Cuentas:** CRUD acotado (nombre, tipo/icono, divisa, saldo inicial, orden, archivo). No borrar cuenta con datos sin flujo explícito; cuenta archivada conserva historia.
- **Transferencias:** origen/destino distintos, monto, moneda, tasa si difieren, fee y moneda de fee, fecha/nota, edición/borrado atómicos, historial. No contar patas como ingreso/gasto.
- **Multi-moneda:** registrar moneda de cada movimiento; preferencia de visualización separada. En offline usar cotización persistida con fecha o entrada manual; mostrar stale. Nunca alterar históricos al cambiar preferencia.
- **Estadísticas:** filtros de periodo, cuenta, categoría, tipo y moneda; comparativa período anterior; datos agregados reproducibles; accesible como alternativa a gráfico.
- **Calendario:** actividad y vencimientos previstos; tocar fecha abre agenda. Ocurrencias previstas no son transacciones hasta materializar con clave idempotente.
- **Presupuestos:** periodo y ámbito explícitos, gasto real por moneda y progreso en la divisa del presupuesto con política documentada.
- **Objetivos:** meta, divisa, fecha opcional, progreso explicable; saldo incluido solo en cuentas compatibles o convertido con snapshot.
- **Previsión:** escenarios 7/30/90/180/365 días, real vs programado vs estimado. Mostrar supuestos y no presentar proyección como saldo bancario.
- **Financial Health:** score versionado y desglose legible, evita juicio moral; sin diagnóstico/asesoría. No puntuar si faltan datos y exponer incertidumbre.
- **Suscripciones:** frecuencia, importe/moneda, próxima fecha, estado, historial y total mensual/anual convertido con fecha visible; detección de duplicados solo sugiere.
- **Alertas:** opt-in, horario/zona y permisos; no filtrar notas/importes sensibles en pantalla bloqueada; deduplicadas y cancelables.
- **Informes:** período y filtros persistidos temporalmente; CSV primero, PDF opcional tras evaluar dependencia; exportación local y redacción de contenido sensible.
- **Widgets Android:** snapshot consistente y stale timestamp; quick-add abre flujo completo, controles de privacidad para saldo; validar headless y dispositivo.
- **Seguridad/privacidad:** ciclo de PIN/biometría y background, datos excluidos de backup especificados, minimización de logs, política de cifrado SQLite/backup documentada.
