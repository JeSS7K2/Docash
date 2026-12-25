# Roadmap UX/UI de Docash

## Propósito y estado de UX-01

UX-01 sincroniza el contrato visual con la UI existente y ordena los flujos de P1 en adelante. La inspección fue estática; no cambió código, datos ni flags. La descripción completa de tokens, pantallas actuales y criterios visuales está en `DESIGN.md`.

La app actual usa cuatro tabs (Inicio, Movimientos, Plan, Recurrentes), pero no tiene navegación de cuentas ni selección por cuenta. Home consulta la primera cuenta y ofrece saldo/ingresos/gastos, acción de registro, carrusel y tres movimientos recientes. Movimientos incluye periodo, búsqueda y filtros, pero la pantalla usa un máximo visible de 100 filas. `EntrySheet` muestra la cuenta activa como texto no editable. La moneda en Ajustes es de display; no acredita conversión por cuenta.

## Reglas transversales de interfaz

1. En Inicio el saldo conserva el primer nivel visual. El alcance (cuenta o consolidado) y moneda deben quedar explícitos en el mismo contexto, sin añadir controles que parezcan activos antes de existir.
2. Cada acción principal tiene un lugar y nombre claros. Con varias cuentas, escoger alcance/cuenta antes de mostrar métricas o registrar movimientos; conservar el borrador al cambiar de paso.
3. Mostrar la etiqueta del campo siempre. Distinguir importe introducido, moneda y cualquier equivalente convertido. El equivalente se acompaña de tasa, fecha/fuente y estado stale cuando aplique.
4. Área táctil mínima 48×48 dp, semántica y nombres accesibles localizados, selección/inhabilitación anunciada, orden de foco coherente, contraste en claro/oscuro y soporte de texto ampliado.
5. Gráficos se acompañan de resumen textual, valores/leyenda y controles accesibles. El significado no depende solo del color.
6. Mantener trabajo financiero offline. Una tasa remota es complementaria y su estado debe ser comprensible; nunca bloquear registro o lectura local.
7. Inglés/español y claro/oscuro desde la primera entrega de cada pantalla. Reutilizar tokens/componentes de `DESIGN.md`.

## Navegación objetivo

Conservar los cuatro destinos principales actuales mientras no haya evidencia de uso que justifique cambiarlos. Cuentas se incorpora como acceso visible desde el contexto de balance/cuenta y ajustes, sin desplazar tabs ni crear un quinto destino por defecto. El destino, retorno y estado de filtros se deben definir antes de UI P1. El estado seleccionado persiste al volver entre pantallas según alcance de la tarea; no se perderán borradores al abrir selector o detalle.

## Flujos por fase

### P1-01 · Cuentas

Entrada desde la cuenta/alcance de Inicio y desde Ajustes. Lista cada cuenta con nombre, tipo/icono, saldo y moneda; diferencia activa de archivada con texto y estado accesible. CTA de crear cuenta y acciones de detalle/editar tienen nombres claros. El formulario solicita nombre, tipo y moneda según contrato aprobado, valida antes de guardar y muestra errores junto al campo.

El archivo no debe borrar historial. La lista ofrece acceso a archivadas y recuperación solo según política acordada. Borrar una cuenta referenciada, afectar reglas activas, mover saldos, elegir una cuenta por defecto y preservar selección son decisiones bloqueadas por **D-08**. No diseñar confirmación final ni habilitar acciones de archivo/borrado hasta acordar esas consecuencias. Cualquier acción destructiva muestra resumen de impacto antes de confirmar.

### P1-02 · Alcance, selección y registro

Inicio distingue cuenta individual de consolidado. En mono cuenta, la selección es clara y sin paso extra. En multi cuenta, selector presenta nombre y moneda; el consolidado aparece solo donde la semántica permita sumar importes compatibles. Filtros de cuenta se conservan al ir a Movimientos y volver.

En alta/edición, cuenta y moneda se eligen temprano si hay más de una opción. En edición, indicar la cuenta histórica y evitar que cambiar selección mueva el movimiento silenciosamente. Mantener tipo, importe, categoría, fecha, nota y repetición. La moneda de display no se confunde con la moneda del asiento. En modo offline, el flujo principal es igual.

### P1-03 · Transferencia same-currency

Flujo: cuenta origen → cuenta destino → importe → revisión → confirmar. Excluir origen como destino y rechazar misma cuenta con error legible. Mostrar moneda compartida, cantidad enviada/recibida y comisión si aplica antes de guardar. Cancelar vuelve al borrador anterior. Editar/eliminar requiere confirmación y conserva atomicidad de las dos patas; una transferencia nunca entra en totales de ingreso/gasto.

### P1-04/05 · Balance, dashboard y activación

Saldo individual muestra cuenta y moneda. Consolidado se ofrece solo en una moneda base coherente, indica el alcance y excluye transferencias de ingreso/gasto. Widgets siguen la misma semántica y preferencias de privacidad. Flags permanecen apagados hasta pasar CRUD, aislamiento, balances, UI localizada/accesible y pruebas de flujo regresivas. La activación corresponde al gate P1-05.

### P2 · FX

La especificación de moneda, escala, redondeo, timestamp, fuente y edición se aprueba antes de mostrar FX (P2-01). En cada movimiento convertido, separar visualmente origen, equivalente y moneda de cuenta; enseñar tasa/fecha/método, indicar caché vencida y permitir continuar con dato manual/offline según contrato. El histórico mantiene snapshot y no se recalcula en silencio. Transferencia FX muestra origen, destino, recibido, tasa, instante y comisión en confirmación.

### P3–P8 · análisis, calendario, previsión, salud, suscripciones y reportes

- Analytics: filtros de periodo/cuenta visibles, comparación con base temporal explícita y valores accesibles fuera del gráfico.
- Calendario: días con actividad distinguibles por icono/texto y navegación local; separar ocurrido de programado y abrir detalle del día.
- Forecast: leyenda persistente para real/programado/estimado, rango de cobertura y supuestos; nunca parece saldo ya realizado.
- Salud: explicar cada métrica, ventana y suficiencia de datos; evitar puntuación si el conjunto es insuficiente.
- Suscripciones: importe, moneda, frecuencia, estado y próxima fecha editables; avisos opt-in y privacidad respetada.
- Reportes: revisar periodo, filtros, divisas y contenido sensible antes de exportar; confirmar el destino/acción.

## Hallazgos y validación de diseño

Hallazgos de lectura de código actual:

- `BalanceHeader` presenta nombre de cuenta y chevron, pero no es un selector pulsable. `EntrySheet` usa la primera cuenta disponible y la representa como información.
- Home muestra un botón de registrar gasto y el formulario permite cambiar a ingreso; no hay selector de cuenta en ese recorrido.
- Los filtros de periodo y tipo usan objetivos inferiores a 48 dp; el carrusel usa puntos de 6 dp sin acción/semántica. Los tabs exponen estado seleccionado, pero rol genérico de botón.
- Hay colores literales en estilos de Home/acción que evitan plena adaptación a tokens; la paleta actual da a `budget` y `recurring` el mismo primario.
- La búsqueda/filtros de Movimientos operan sobre las filas consultadas (límite 100); UX no debe presentarlo como búsqueda global hasta que exista consulta/paginación adecuada.

Para una entrega que toque UI: revisar en claro/oscuro, inglés/español, escalado de texto y lector de pantalla en dispositivo Android; ejecutar pruebas UI y el gate del módulo según `TESTING_STRATEGY.md`. UX-01 se valida por lectura del código y diff, por lo que no afirma una revisión visual o suite ejecutada.

## Puerta previa a P1-01

G0 está marcado superado en `docs/roadmap/PROGRESS.md`, y UX-01 no tiene dependencias previas. Antes de completar P1-01, resolver D-08 con decisiones explícitas sobre: ocultar/recuperar cuenta archivada; selección/uso de archivadas; cuentas referenciadas por movimientos, transferencias y reglas activas; condiciones de borrado; cuenta por defecto y compatibilidad de histórico. Hasta entonces, P1-01 puede diseñar alta/lectura/edición no destructiva, pero la semántica final de archivo, recuperación y borrado permanece bloqueada. No cambiar flags como parte de UX-01.
