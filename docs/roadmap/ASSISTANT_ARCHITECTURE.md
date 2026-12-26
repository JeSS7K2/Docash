# Asistente conversacional de Docash

**Estado:** propuesta. La implementación y la activación requieren asignación y superar los criterios de cada fase.

## Objetivo

Desde el chat se podrá consultar, navegar y operar todas las funciones de Docash. Una petición podrá devolver una respuesta verificable, abrir una pantalla en el contexto adecuado o presentar una acción editable para confirmar. La cobertura se mide por flujo de producto. Las pantallas y los flujos financieros locales siguen disponibles sin cuenta ni red. El chat ofrece comandos y accesos locales explícitos cuando la IA no está disponible.

## Arquitectura

- **Cliente compartido:** entrada al asistente desde la navegación existente de React Native y su PWA React Native Web/Metro. Reutilizar componentes, temas, accesibilidad y traducciones es/en. Ubicar el orquestador y catálogo tipado de herramientas en `src/assistant/` y la presentación en `src/ui/`. El catálogo vincula cada acción con su validador, política de confirmación y operación local.
- **Datos:** WatermelonDB sigue siendo la fuente de verdad local, con SQLite en nativo y LokiJS/IndexedDB en web. Historial canónico y borradores locales, asociados al perfil activo. Empezar con historial acotado, borrable y excluido de sincronización, backups y telemetría. Si se eligen tablas WatermelonDB, revisar migración aditiva, exclusión de sync/backup y borrado por perfil. Para el contexto del modelo enviar los últimos turnos pertinentes y resultados mínimos. Añadir compactación local si el uso la justifica. Un resumen conversacional nunca autoriza acciones ni sustituye una consulta financiera.
- **Worker:** extender `cloud/src/index.ts`, `env.ts` y `cloud/wrangler.jsonc`. Reusar `requireSession`, cookie HttpOnly en PWA y bearer nativo. Exigir origen propio en solicitudes web con cookie, además de sesión y acceso a IA. Reusar identidad e invitaciones de D1. El Worker procesa contexto explícito del cliente y carece de herramientas con acceso al libro financiero de D1. Mantener fetch y TypeScript propios de cloud. Sin nuevos paquetes en la propuesta.
- **Proveedores:** adaptadores OpenAI, Anthropic y OpenAI-compatible con un contrato común de eventos, propuestas, errores y uso. El servidor autoriza pares proveedor/modelo, fija límites y guarda claves en secretos de Worker. El cliente solicita un identificador del catálogo. Definir capacidades por modelo, entre ellas visión y salida estructurada. Integrar OpenCode cuando se identifique un endpoint autorizado y se verifiquen protocolo, capacidades y contabilidad. Nunca aceptar URL o clave desde el cliente. Un cambio de proveedor que implique compartir datos requiere autorización del usuario.
- **Transporte:** `POST /api/assistant/turn` con versión, ID de turno, mensaje y contexto acotado, y `GET /api/assistant/quota`. Eventos normalizados `text_delta`, `action_proposed`, `completed` y `error`. SSE sobre fetch después de validar lectura incremental, desconexión y cancelación en PWA, Android e iOS. Respuesta JSON equivalente para clientes sin lectura incremental. Validar propuestas completas antes de mostrarlas como acciones. Reintentar con el mismo ID y consultar estado si se perdió la respuesta. Sin ejecución al recibir fragmentos ni repetición automática de operaciones al reconectar.

## Ejecución de un turno

1. El usuario desbloquea Docash. El cliente resuelve accesos locales o solicita interpretación en nube con consentimiento separado del de sincronización. Envía solo los campos necesarios. Si hacen falta resultados privados para redactar una respuesta en nube, se muestra qué se compartirá. Por defecto los resultados se presentan en tarjetas locales.
2. El modelo propone una operación del catálogo con argumentos estructurados. El cliente valida esquema, permisos, cuenta, moneda, periodo y referencias locales. Si hay ambigüedad, solicita el dato faltante. El texto de mensajes, movimientos y adjuntos se trata como contenido sin autoridad.
3. Las lecturas se ejecutan con filtros y límites. Las escrituras muestran una vista previa editable y requieren confirmación ligada al contenido exacto, perfil y estado local. Si cambió un dato relevante, invalidar y volver a revisar. Para acciones compuestas, usar los writers/batches existentes y guardar el identificador de ejecución junto con la mutación atómica. Definir su alcance entre equipos y probar la reconciliación antes de admitir la misma acción desde distintos dispositivos.
4. El cliente muestra el resultado de la operación real con enlace al registro o pantalla. Si la app se bloquea o cambia de sesión, ocultar el contenido, cancelar solicitudes y revocar confirmaciones pendientes. Reiniciar el flujo de confirmación al desbloquear.

## Cobertura de producto

| Función | Comportamiento desde el asistente |
| --- | --- |
| Movimientos y categorías | Consultar y filtrar. Crear, editar, eliminar y categorizar mediante las operaciones locales. Revisar cambios masivos con alcance y conteo. |
| Cuentas y transferencias | Consultar saldos por cuenta/divisa, gestionar cuentas y preparar transferencias con cuentas, importes, comisiones y FX visibles. Aplicar las reglas de archivo y el batch de ambas patas. |
| Presupuestos, objetivos, recurrentes y suscripciones | Consultar estado y preparar altas, cambios y bajas. Revisar fecha efectiva y próximos efectos. Reusar las operaciones de cobro y deduplicación. |
| Análisis, calendario, previsión y salud | Abrir las vistas filtradas o devolver resultados de dominio. Distinguir real, programado y estimado. |
| Reportes | Preparar y previsualizar informes por periodo, cuentas, categorías y monedas. Reutilizar `src/db/reportCsv.ts`, `ReportSheet` y exportadores CSV/PDF. Totales calculados localmente, intervalos y zona explícitos, transferencias excluidas del ingreso/gasto y FX histórico reproducible. Generar archivo offline y pedir una acción explícita para compartir o descargar. Narrativa IA opcional a partir de agregados autorizados. |
| Recibos | Adjuntar foto o imagen desde cámara/archivo donde la plataforma lo soporte. Validar tipo y tamaño, reducir imagen y retirar metadatos antes de enviarla a un modelo con visión con consentimiento específico. Extraer comercio, fecha, importe total, divisa y, cuando sean legibles, impuestos y líneas. Presentar evidencia y campos dudosos, alertar sobre posibles duplicados y abrir un borrador editable en `EntrySheet`. Contabilizar solo al confirmar. Sin red, conservar la opción de captura manual. La imagen es temporal por defecto y no se archiva en Worker, D1 ni historial. |
| Ajustes y mantenimiento | Abrir controles para idioma, tema, notificaciones, widgets, conexión, copia/restauración, bloqueo y borrado de cuenta. Los controles existentes mantienen sus permisos, autenticación y confirmaciones. Nunca pedir PIN, credenciales o frase de backup en el chat. |

El catálogo de cada entrega documentará, por flujo y plataforma, consulta, acción confirmada o navegación. Para considerar completa la cobertura, cada flujo soportado en la interfaz debe ser alcanzable desde el chat, y las operaciones financieras habituales deben poder finalizar desde la conversación o su editor integrado.

## Cobertura implementada en AI-01

| Flujo | Android, iOS y PWA | Evidencia disponible |
| --- | --- | --- |
| Navegación | Accesos a las pestañas existentes desde el chat local | Contrato y despacho probados en Jest. Recorrido por plataforma pendiente. |
| Movimientos | Consulta de recientes con el alcance de cuentas de Inicio | Catálogo, límites, descarte de lecturas obsoletas y presentación probados en Jest. Aislamiento desde Inicio y modo avión pendientes. |
| Reportes | Apertura de `ReportSheet` y uso de sus exportadores locales | Despacho probado. Apertura y exportación desde el chat en modo avión pendientes. |
| Presentación | Traducciones es/en, tokens de tema y controles con etiquetas accesibles | Componente probado en Jest. Revisión visual de ambos temas y lector de pantalla pendientes. |

## Cuotas y operación en Cloudflare

- Añadir un Durable Object SQLite por usuario al activar claves compartidas. D1 conserva derechos de acceso/plan vinculados al usuario cuando se necesiten. Comenzar con cupo de invitación. Suscripciones y webhook idempotente quedan para una fase posterior.
- Reservar créditos enteros en una transacción por ID de turno, con estimación acotada de entrada, salida e imagen, control de concurrencia, vencimiento y un tope global coordinado antes de abrir el piloto. Guardar estado mínimo sin texto ni resultados financieros. Liquidar idempotentemente con uso real y precios versionados. Liberar solo ante fallo verificable previo al envío. Si el consumo es incierto, conciliar con evidencia del proveedor cuando exista o cerrar con el cargo conservador documentado. Una alarma recupera reservas pendientes sin depender de `finally`. Evitar reenviar un turno ya despachado sin saber su estado. Borrar el estado de IA al eliminar la cuenta y bloquear nuevas reservas durante ese proceso.
- Workers Free fija 10 ms de CPU por invocación HTTP y 100.000 solicitudes por cuenta/día. Medir CPU, duración y cuota con contexto e imágenes representativas, considerando también el tráfico de PWA y sync. `waitUntil` tiene una ventana limitada tras finalizar o desconectar. Usarlo como ayuda para liquidar, con recuperación persistente. Presupuestar D1 y el DO por separado. La inferencia externa tiene su propio coste, incluso cuando Cloudflare cuesta cero. [Límites de Workers](https://developers.cloudflare.com/workers/platform/limits/) · [Precios de Workers y Durable Objects](https://developers.cloudflare.com/workers/platform/pricing/) · [Precios de D1](https://developers.cloudflare.com/d1/platform/pricing/).
- Mínimo privilegio y privacidad: sin adjuntos, prompts crudos, secretos ni exportaciones en logs. Medir estado, latencia, modelo y consumo con identificadores técnicos. Publicar qué datos reciben los proveedores, sus condiciones de retención y cómo borrar la memoria local antes de habilitar la opción. Mantener apagado el flag hasta completar UI y pruebas.

## Fases y aceptación

| Tarea propuesta | Dependencias | Criterio de salida |
| --- | --- | --- |
| AI-01 · contratos y chat local | Navegación, bloqueo y operaciones actuales | Catálogo versionado y matriz de cobertura. Abrir pantallas, consultar movimientos y usar reportes localmente en modo avión. Validar aislamiento de perfiles, accesibilidad, es/en y ambos temas. |
| AI-02 · interpretación en nube | AI-01, sesión cloud y política de datos aprobada | Un proveedor inicial con adaptador canónico, cuota atómica y consentimiento. Simular duplicados, streaming cortado, expiración, uso desconocido y 402/429. Segundo adaptador con las mismas pruebas de contrato antes de declarar soporte multiproveedor. Medir en Worker desplegado de pruebas. |
| AI-03 · operaciones confirmadas | AI-01, AI-02 para lenguaje libre | Alta/edición y transferencias primero. Confirmación modificada o caducada obliga a revisar. Verificar doble toque, reinicio, conflicto de sync y fallo de batch sin efectos parciales. |
| AI-04 · recibos | AI-02 con visión, AI-03 para guardar | Fotos de prueba legibles e ilegibles, monedas ambiguas, total vs subtotal y contenido que intenta dar instrucciones. Ninguna contabilización automática. Probar cancelación, permisos y borrado temporal. |
| AI-05 · cobertura completa | AI-03 y AI-04, por plataforma y flag | Cerrar matriz de funciones, exportación/share, navegación y controles protegidos. Evaluar suscripciones e historial multidispositivo como decisiones separadas. |

Aplicar los gates de `TESTING_STRATEGY.md` con TypeScript, ESLint, Jest, Worker/D1 local y SQLite real cuando cambie persistencia. Validar los recorridos de mayor riesgo en Android, iOS y PWA, incluyendo desconexión, bloqueo y reanudación. Comparar reportes del asistente con la UI usando los mismos datos y filtros. Mantener cada tramo detrás de su flag hasta verificar la UI y sus operaciones.

## Hilos del agente · decisión de implementación

- El patrón de AI SDK UI es historial por hilo, mensajes con roles y propuestas de herramientas revisables. `@ai-sdk/react/useChat` puede encargarse del transporte SSE y del estado de streaming cuando se migre el contrato. La librería no persiste el historial por sí sola.
- El primer corte conserva React Native/Web, transporte JSON y MMKV del repo. Guarda hasta 20 hilos locales por perfil con hasta 40 mensajes por hilo. El modelo recibe solo una ventana del hilo elegido cuando la persona autoriza la conversación. El ID del hilo se reutiliza al reabrir. Las imágenes no se persisten y los botones de acción se validan en el cliente. Los cambios financieros pasan por los editores y las confirmaciones existentes.
- Para sincronizar hilos entre equipos, la propuesta original de un Durable Object SQLite por conversación sigue disponible. Cloudflare AIChatAgent puede implementar almacenamiento, streaming reanudable y uso de herramientas si se aprueban sincronización, borrado y política. D1 sigue siendo candidato para el índice por usuario. Evaluar bundle y compatibilidad RN/Web antes de añadir SDK de UI o backend.
