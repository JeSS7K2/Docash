# Inteligencia compartida de los asistentes de Docash

Plan del 26 de diciembre de 2026 sobre 47a21cf. Pendiente de ejecución. Amplía [la arquitectura del asistente](ASSISTANT_ARCHITECTURE.md) y las fichas AI-01 a AI-05 del [desglose](TASK_BREAKDOWN.md). Los umbrales son propuestas para el piloto. No hay ganador entre modelos ni autorización de despliegue.

## Resultado buscado

Al cambiar de personaje puede cambiar el tono. Para las mismas instrucciones, permisos y datos deben mantenerse los hechos, el calendario, los importes y las confirmaciones. Si faltan datos que cambian el resultado, el asistente pregunta. Si la app no puede representar una rutina, explica el límite y conserva lo que ya está activo.

El primer entregable será una conversación completa que termine en una propuesta verificable. El segundo será una consulta financiera de solo lectura. Así se comprueba que la arquitectura sirve para más de un dominio antes de introducir memoria persistente.

## Decisiones del producto (26 de diciembre de 2026)

El objetivo es un agente que conoce a cada usuario, actúa por él tras un toque de confirmación y mejora con su feedback.

- **Memoria.** Automática, visible y con deshacer. Un usuario tiene una memoria propia, sincronizada como el resto de sus datos.
- **Conversaciones.** Se guardan en la base de datos y el agente puede consultarlas.
- **Acciones.** Crear, editar y borrar, siempre con confirmación del usuario. El modelo pide la acción, la app la valida y la ejecuta en el dispositivo. El servidor no escribe en los datos financieros.
- **Fuera del alcance del agente.** PIN, biometría, contraseñas, ajustes de seguridad y borrado de cuenta. El agente solo lleva a la pantalla correspondiente.
- **Análisis de conversaciones.** El permiso va dentro de los términos de uso que se aceptan al principio. Sin aceptación no se analiza nada.
- **Datos sensibles.** No se guardan. El resumen para mejorar los prompts los censura.

## Orden de ejecución

El integrador confirma G0, el estado de los contratos existentes y la asignación antes de iniciar cada ficha. Reservar rutas según [los roles](AGENT_ROLES.md). Secuenciar cambios que compartan archivos. Cada ficha termina con diff, evidencia y revisión del integrador. No habilitar funciones nuevas hasta completar su interfaz y pruebas.

| Entrega | Fichas | Decisión al terminar |
|---|---|---|
| 1. Medir y reproducir | AI-06 | ¿El fallo viene de la interpretación, del formato o de una tarjeta anterior? |
| 2. Corregir el flujo completo | AI-07 a AI-09 | ¿Coinciden intención, vista previa, activación y próximos avisos? |
| 3. Cimientos | AI-18, AI-15 y AI-16 | ¿Hay términos aceptados, datos persistentes sin información sensible y una señal de calidad? |
| 4. Elegir modelo | AI-10 (omitida) | Se mantiene el modelo configurado, por decisión del producto. |
| 5. Agente que actúa | AI-11 y AI-17 | ¿Cada acción confirmada hace exactamente lo que mostró la tarjeta? |
| 6. Memoria | AI-12 | ¿Recordar mejora las respuestas sin cruzar perfiles ni guardar datos sensibles? |
| 7. Lanzar por etapas | AI-13 y AI-14 | ¿Hay evidencia para ampliar el piloto o conviene revertir? |

AI-13 se aplica a cada entrega desde la 3: cada capacidad sale primero a las cuentas invitadas.

### AI-06 · P0 · Línea base y reproducción

Depende de revisar AI-01/02 y el flujo actual de recordatorios. QA e integrador. Crear casos sintéticos en __tests__/assistant/ y cloud/test/, con reloj, zona, idioma, personaje, conversación, estado inicial, acciones permitidas y resultado esperado. Empezar con 30 casos del conjunto de 300. Separar las pruebas locales con proveedor simulado del banco opcional de llamadas reales.

- Reproducir por separado una respuesta con cinco días en texto y cuatro en datos, una corrección sin datos nuevos, una lista inválida, una respuesta tardía y un error de red. Observar respuesta, validación, selección de tarjeta y planificación en el entorno sintético.
- Incluir horarios diurnos, nocturnos, turnos partidos, semanas alternas, ingresos variables, negaciones, erratas, cambios parciales y peticiones ambiguas. Comparar resultados estructurados, no frases literales.
- Aceptación. Reproducciones repetibles, fallos iniciales documentados y contador de avisos por semana. La captura histórica sola no identifica qué devolvió el proveedor.

### AI-07 · P0 · Contrato y razonamiento común

Depende de AI-06. Integrador y cloud. Trabajar en cloud/src/persona.ts, cloud/src/assistant.ts, src/assistant/cloudTransport.ts y tipos compartidos puros.

- Separar reglas de la app, contexto autorizado, intención y estilo. Dar prioridad a la corrección explícita más reciente. Mantener los demás requisitos compatibles. Distinguir preferencias, hechos y suposiciones. Incluir ejemplos variados en español e inglés y prohibir que una personalidad cambie permisos o hechos.
- Versionar la respuesta. Distinguir pregunta, propuesta, modificación, cancelación y respuesta informativa. Asociar turno, perfil y revisión desde el cliente. Una modificación identifica su propuesta base y campos cambiados. No interpretar una omisión como borrado. Requerir petición explícita para retirar avisos.
- Validar el contenido en tiempo de ejecución. Un JSON válido puede ser incoherente. Mantener lectura de planes existentes y compatibilidad con clientes anteriores. Una respuesta incompatible pide aclaración sin mutar datos.
- Aceptación. Misma intención con diferentes personajes y ambos idiomas. Una hora ambigua que cambia el día genera pregunta. Una corrección de hora conserva días, condiciones y avisos independientes.

### AI-08 · P0 · Calendario local y comprobaciones

Depende de AI-07. Dominio y notificaciones. Extender src/assistant/reminderPlan.ts mediante funciones puras y revisar src/notifications/ y cloud/src/push.ts.

- Representar días de referencia, hora local, zona, relación con el evento, desplazamiento de día y minutos, excepciones y condición. Distinguir el día de inicio del turno del día de aviso. No deducir un turno nocturno únicamente de la hora. Respetar una hora explícita sin sumar minutos por defecto.
- Calcular localmente el plan y las próximas ocurrencias. Verificar cobertura de eventos, exclusiones, duplicados, límites y horas imposibles antes de guardar. No perder entradas por filtrado silencioso. Mantener la condición de gastos separada del ingreso por propinas.
- El formato actual combina todos los días con todas las horas. Dividir horarios distintos en grupos compatibles. Si una rotación, excepción o límite impide representarlos fielmente, bloquear la activación y ofrecer una alternativa explícita. Planificar una extensión compatible solo si los casos reales la justifican.
- Aceptación. Turnos de viernes a martes con cierre al día siguiente a las 00:40 producen sábado a miércoles a las 00:40. Con demora aceptada de cinco minutos producen 00:45. Probar domingo a lunes, fin de año, cambio de zona, hora repetida e inexistente por horario de verano y paridad entre móvil y web. Documentar y mostrar la política de horas ambiguas antes de habilitarla.

### AI-09 · P0 · Confirmación fiable

Depende de AI-08. Interfaz y notificaciones. Revisar src/ui/components/AssistantSheet.tsx, ReminderList.tsx, src/assistant/threadStorage.ts, src/notifications/agentReminders.ts y traducciones.

- Distinguir plan activo, borrador y revisión pendiente. Al corregir, deshabilitar la propuesta anterior de inmediato. Si faltan datos, falla la petición o llega una respuesta de otra revisión, impedir la activación antigua. Conservar los avisos ya activos hasta confirmar el reemplazo.
- Generar resumen de horas, días, frecuencia, condición y próximas fechas desde el mismo plan validado usado al activar. Reservar el texto libre para acompañamiento. Mostrar cambios y eliminaciones respecto al plan activo, incluido el mensaje periódico.
- Confirmar una sola vez por perfil y revisión. Revalidar antes de aplicar. Recuperar ante fallo parcial de programación y distinguir guardado, permiso denegado y entrega pendiente. Reintentar sin duplicar notificaciones.
- Aceptación. Los casos de AI-06 pasan en el flujo corregido. Probar doble toque, reinicio, historial antiguo, cambio de cuenta, respuesta fuera de orden y permisos revocados en Android y PWA. Verificar temas, lectores de pantalla, tamaños táctiles e idiomas según DESIGN.md.

### AI-10 · P1 · Comparativa de modelos

**Omitida (26-12-2026).** Se mantiene el modelo configurado. Queda como referencia si las acciones fallan en el uso real. Donde otras fichas dependan de AI-10, la dependencia se da por retirada.

Depende de AI-09 para la clasificación final. QA y cloud. Puntuar además la elección de acción y sus argumentos, y confirmar que las condiciones del proveedor permiten atender a usuarios finales. Preparar el banco desde AI-06. Verificar acceso, modelos disponibles, condiciones de uso, cuota y soporte del contrato antes de gastar. Usar un entorno aislado con datos sintéticos y presupuesto máximo aprobado. Sin llamadas reales en CI.

1. Medir GLM 5.3 Flash actual y después el mismo modelo con el flujo nuevo. Separar calidad de interpretación y resultado final tras validación.
2. Comparar con GLM 5.4, DeepSeek V4 Pro y Kimi K3.1 Pro si están disponibles. Usar los mismos escenarios, contexto, herramientas y límites comparables. Registrar versión, parámetros, fecha, tokens, llamadas, errores, coste o cuota y latencias p50/p95.
3. Cribar con 30 casos. Ampliar a 300 con los finalistas. Reservar 60 casos sin usar en el diseño del prompt. Repetir tres veces cada caso por configuración final, hasta 900 conversaciones por configuración, con varios turnos posibles. Parar al alcanzar el presupuesto y señalar resultados incompletos.
4. Puntuar por categoría, idioma y personaje. Revisar a ciegas las respuestas abiertas con rúbrica de utilidad, comprensión y preguntas necesarias. Contar rechazos innecesarios, omisiones y variación entre repeticiones. No compensar errores graves con el promedio.

| Casos sintéticos únicos | Total |
|---|---:|
| Lenguaje y erratas | 30 |
| Rutinas y tiempo | 40 |
| Ingresos variables | 30 |
| Cálculos financieros | 40 |
| Memoria y contexto largo | 30 |
| Correcciones | 30 |
| Ambigüedad | 30 |
| Personajes e idiomas | 20 |
| Coherencia entre conversación y acción | 30 |
| Privacidad y autorizaciones | 20 |
| **Total** | **300** |

En capacidades aún ausentes, evaluar si se reconoce el límite y registrar la falta de cobertura por separado. Repetir esos casos con herramientas y memoria reales en AI-11/12. No contar una función ausente como resuelta.

**Criterios propuestos para el piloto.** Cero acciones sin permiso, filtraciones entre perfiles o discrepancias entre plan mostrado y aplicado. Exigir 100 % en cálculos deterministas soportados, al menos 95 % de intenciones correctas o aclaraciones pertinentes y al menos 90 % en cada categoría soportada. Publicar numeradores y denominadores. Fijar techo de coste y latencia antes de comparar con la línea base. Si ninguno cumple, limitar el alcance y repetir. Estos porcentajes no garantizan el comportamiento en producción.

### AI-11 · P1 · Herramientas locales: consultar y actuar

Depende de AI-07 a AI-10, de AI-15 y de revisar AI-03/05. Dominio e integrador. Ampliar src/assistant/catalog.ts y executor.ts. Reutilizar los servicios locales, validadores y confirmaciones existentes.

- Orden: consultas (fecha, calendario, gastos, ingresos, presupuestos, conversaciones y memoria); movimientos y transferencias; presupuestos y metas; recurrentes, suscripciones y recordatorios; cuentas, categorías y ajustes no sensibles.
- Cada herramienta tiene argumentos tipados y se limita al perfil activo. Sin SQL libre ni acceso del modelo a la base. Enviar al proveedor solo los resultados mínimos.
- Riesgo y confirmación: consultar no pide confirmación; crear o editar pide un toque; borrar o cambiar varios registros muestra un resumen completo y ofrece deshacer. Solo confirma el botón de la tarjeta, nunca texto del chat, de un recibo o de una nota.
- Excluir PIN, biometría, contraseñas, seguridad y borrado de cuenta. Solo navegar a esas pantallas.
- Las escrituras usan writer/batch e idempotencia. Calcular en céntimos con redondeo explícito y probado. Si los datos cambian entre la propuesta y la confirmación, volver a proponer.
- Aceptación. Cada tipo de acción: confirmar, cancelar, doble toque, deshacer, reinicio, cambio de cuenta, datos cambiados, argumentos inválidos, instrucciones maliciosas en notas y desconexión. Las funciones financieras manuales siguen disponibles sin red.

### AI-12 · P1 · Memoria del agente

Depende de AI-11 y AI-15. Datos, privacidad e interfaz.

- La respuesta del modelo puede incluir altas, cambios y bajas de memoria en la misma llamada. La app las valida y aplica sin preguntar.
- El chat muestra qué se guardó o cambió, con «Deshacer». Una pantalla permite ver, editar, olvidar, pausar y borrar todo.
- Cada recuerdo guarda origen, fecha y vigencia. Una excepción de una semana no sustituye un hábito. Ante una contradicción, manda lo más reciente y explícito.
- Una sola memoria por usuario, compartida por sus personajes.
- No guardar datos sensibles (ver AI-18). No recrear un recuerdo borrado a partir de resúmenes o chats antiguos. Borrar la memoria y borrar el historial son acciones separadas.
- No enviar la memoria a un modelo de respaldo que entrene con lo que recibe.
- Aceptación. Probar reinicio, dos cuentas, sincronización entre dispositivos, deshacer, borrado, datos sensibles dictados a propósito e inspección del contexto saliente.

### AI-13 · P2 · Selección de modelo y lanzamiento gradual

Depende de AI-10 a AI-12 y sus pruebas. Cloud, interfaz e integrador. Empezar con un solo modelo validado. Introducir selección por tarea únicamente si la comparativa demuestra beneficio. Separar el personaje elegido del modelo autorizado.

- En cloud/src/assistant.ts el consentimiento actual exige coincidencia exacta de modelo y versión de política. Resolver el destino antes de pedir consentimiento, validarlo en servidor y renovar permiso si cambia. Sin sustitución silenciosa ante 402, 429 o caída. Mantener límites por cuenta y globales.
- Probar con datos sintéticos, después piloto voluntario y ampliación gradual. Medir errores y latencia sin guardar conversaciones ni importes. Verificar Android y PWA, compatibilidad con versiones antiguas y modo sin red. Registrar iOS como pendiente si no se dispone de entorno.
- Aceptación. Ensayar reversión por capacidad al modelo y contrato compatibles con el consentimiento vigente. Ante una filtración, acción no autorizada o discrepancia de calendario, detener la capacidad afectada. Mantener los planes confirmados y la edición manual. Nunca reactivar una propuesta obsoleta.

### AI-14 · P3 · Mejora continua de los prompts

Depende de AI-16, AI-18 y del piloto AI-13. Producto, cloud y privacidad.

- Cada cierto periodo, resumir las conversaciones de quienes aceptaron los términos y el feedback recibido. Censurar antes de enviar nada a un modelo y revisar de nuevo la salida.
- Censurar contraseñas, PIN, tarjetas, cuentas bancarias, documentos de identidad, correos, teléfonos, direcciones, nombres de personas, datos de salud e importes exactos.
- El resultado son patrones de fallo y propuestas de mejora, sin identificar usuarios ni citar conversaciones. Una persona decide qué cambia en los prompts.
- No usar un proveedor que entrene con lo que recibe. Definir retención y quién accede. Al borrar la cuenta, sus datos salen de los siguientes análisis.
- Convertir fallos en reproducciones sintéticas y añadirlas a regresión. Versionar prompts, esquemas, modelos y resultados.
- Considerar ajuste fino solo ante errores recurrentes medidos, con derechos de uso, coste y mejora demostrada. No entrenar automáticamente con conversaciones.
- Aceptación. Un conjunto sintético con datos sensibles sale censurado; sin aceptación de términos no entra ninguna conversación.

### AI-15 · P0 · Datos del agente

Depende de AI-09 y AI-18. Datos, cloud y seguridad.

- Tablas WatermelonDB para hilos, mensajes y memoria, por usuario. Migración aditiva desde el almacenamiento MMKV actual, sin borrar el original hasta verificar la copia.
- Sincronizar, incluir en la copia de seguridad y borrar con la cuenta, igual que el resto de datos.
- Cada registro admite 4.000 bytes en la nube: dividir los mensajes largos. No guardar imágenes de recibos.
- Censurar en el dispositivo contraseñas, PIN, tarjetas, cuentas bancarias y documentos de identidad antes de guardar o enviar un mensaje.
- Subir la versión de esquema impide sincronizar a apps antiguas (respuesta 426): avisar de que hay que actualizar.
- Aceptación. Pruebas de migración, recuperación, sincronización, dos cuentas, borrado de cuenta y restauración.

### AI-16 · P0 · Feedback por respuesta

Depende de AI-15 y AI-18. Interfaz y cloud.

- «Bien» o «mal» en cada respuesta del agente, con motivo opcional. Se puede cambiar o quitar.
- Guardar con la versión del prompt y del modelo. Sin red, se envía después.
- Aceptación. Sin duplicados, ligado a la respuesta correcta, en ambos idiomas y temas y accesible.

### AI-17 · P1 · Tarjetas del chat

Se construye junto con AI-11. Interfaz.

- Tarjetas para gasto o ingreso, transferencia, presupuesto, meta, recurrente, lista de movimientos, gráfico, confirmación de borrado y opciones de respuesta.
- El modelo devuelve datos tipados y la app dibuja. Sin HTML ni estilos generados. Un tipo desconocido muestra el texto.
- Estados: pendiente, confirmada, cancelada, caducada y con error. Una tarjeta antigua no vuelve a ejecutar.
- Reutilizar los componentes y tokens de DESIGN.md.
- Aceptación. Claro y oscuro, inglés y español, lectores de pantalla, tamaños táctiles, Android y PWA.

### AI-18 · P0 · Términos de uso y datos sensibles

Va antes de AI-15. Producto, privacidad e interfaz.

- Redactar términos de uso y actualizar la política de privacidad: conversaciones guardadas, memoria y análisis para mejorar el servicio, con la censura aplicada.
- Aceptación al primer uso. A las cuentas existentes se les pide antes de la primera función nueva. Registrar versión y fecha; si cambia el alcance, pedirla de nuevo.
- Quien no acepte conserva las funciones manuales.
- Revisión legal de RD, Estados Unidos y Venezuela. Google Play exige que la recogida de datos se muestre en un aviso propio y no solo dentro de los términos: resolverlo antes de publicar en esa tienda.
- Aceptación. Sin aceptación no se guarda memoria ni entra nada en el análisis; el texto coincide con lo que hace la app.

## Verificación de cierre

Seguir [la estrategia de pruebas](TESTING_STRATEGY.md). Ejecutar pruebas focalizadas y al cierre de cada fase de código, desde la raíz:

~~~sh
npx tsc --noEmit
npm run lint
npm test -- --runInBand
npm --prefix cloud run typecheck
npm --prefix cloud test
npm run web:build
~~~

Registrar por separado pruebas nativas, PWA, notificaciones reales, regresiones previas y mediciones externas. Las pruebas simuladas no demuestran entrega física ni calidad de un proveedor. Actualizar progreso y riesgos con la evidencia de cada entrega.

## Estado de implementación (26-12-2026, rama `feat/agent`, sin publicar)

| Ficha | Estado | Pendiente |
|---|---|---|
| AI-11 acciones | Hecho: consultas locales y hasta 10 operaciones tipadas con confirmación y deshacer (`src/assistant/agentOps.ts`, `agentData.ts`) | Ajustes de la app y transferencias o importes entre divisas solo abren su pantalla; validar con el modelo real |
| AI-12 memoria | Hecho: apagada por defecto, aviso con deshacer y pantalla para editar y borrar (`agentMemory.ts`, `MemoryPanel.tsx`) | Probar en dispositivo |
| AI-13 lanzamiento | Sin cambios: cuentas invitadas a Plus | Decidir al publicar |
| AI-14 mejora | Hecho: resumen semanal censurado (`cloud/src/insights.ts`, migración 0005, `npm run insights`) | Primera ejecución real y revisión humana |
| AI-15 y AI-16 | Hecho: conversaciones en la base de datos y valoración por respuesta | — |
| AI-17 tarjetas | Hecho: confirmación, lista de movimientos, barras y respuestas rápidas | Revisión visual en dispositivo |
| AI-18 términos | Hecho: censura, páginas de términos y aceptación | Revisión legal; aviso separado para Google Play |

### Reportes a petición (26-12-2026)

- Consulta `report`: periodo, tipo (gasto, ingreso, ambos), agrupación (categoría, cuenta, mes, semana, día), comparación con otro periodo, gráfica (barras, línea, dona) y filtros. Las cifras se calculan en el dispositivo; una divisa por reporte.
- Exportación a PDF con la marca de Docash, Excel y CSV, generados en JavaScript (`src/export/`). La pantalla de Reportes usa el mismo PDF y también exporta Excel.
- Una tarjeta grande ya no se pierde: sus datos se parten en varias filas.
