# Inteligencia compartida de los asistentes de Docash

Plan del 26 de diciembre de 2026 sobre 47a21cf. Pendiente de ejecución. Amplía [la arquitectura del asistente](ASSISTANT_ARCHITECTURE.md) y las fichas AI-01 a AI-05 del [desglose](TASK_BREAKDOWN.md). Los umbrales son propuestas para el piloto. No hay ganador entre modelos ni autorización de despliegue.

## Resultado buscado

Al cambiar de personaje puede cambiar el tono. Para las mismas instrucciones, permisos y datos deben mantenerse los hechos, el calendario, los importes y las confirmaciones. Si faltan datos que cambian el resultado, el asistente pregunta. Si la app no puede representar una rutina, explica el límite y conserva lo que ya está activo.

El primer entregable será una conversación completa que termine en una propuesta verificable. El segundo será una consulta financiera de solo lectura. Así se comprueba que la arquitectura sirve para más de un dominio antes de introducir memoria persistente.

## Orden de ejecución

El integrador confirma G0, el estado de los contratos existentes y la asignación antes de iniciar cada ficha. Reservar rutas según [los roles](AGENT_ROLES.md). Secuenciar cambios que compartan archivos. Cada ficha termina con diff, evidencia y revisión del integrador. No habilitar funciones nuevas hasta completar su interfaz y pruebas.

| Entrega | Fichas | Decisión al terminar |
|---|---|---|
| 1. Medir y reproducir | AI-06 | ¿El fallo viene de la interpretación, del formato o de una tarjeta anterior? |
| 2. Corregir el flujo completo | AI-07 a AI-09 | ¿Coinciden intención, vista previa, activación y próximos avisos? |
| 3. Elegir modelo | AI-10 | ¿Qué modelo supera las pruebas a un coste y tiempo aceptables? |
| 4. Ampliar capacidades | AI-11 y AI-12 | ¿Las herramientas y la memoria mejoran el resultado sin cruzar perfiles? |
| 5. Lanzar por etapas | AI-13 y AI-14 | ¿Hay evidencia para ampliar el piloto o conviene revertir? |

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

Depende de AI-09 para la clasificación final. QA y cloud. Preparar el banco desde AI-06. Verificar acceso, modelos disponibles, condiciones de uso, cuota y soporte del contrato antes de gastar. Usar un entorno aislado con datos sintéticos y presupuesto máximo aprobado. Sin llamadas reales en CI.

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

### AI-11 · P1 · Herramientas locales y revisión

Depende de AI-07 a AI-10 y de revisar AI-03/05. Dominio e integrador. Ampliar src/assistant/catalog.ts y executor.ts. Reutilizar los servicios locales, validadores y confirmaciones existentes.

- Empezar por fecha, zona y calendario. Añadir consulta agregada de gastos por periodo y después ingresos, presupuestos y simulación de ahorro. Limitar cada herramienta a argumentos tipados, perfil activo, periodo, moneda y permisos. Sin SQL libre ni acceso del modelo a la base.
- Calcular en céntimos con redondeo explícito y probado. Mostrar periodo, moneda, supuestos y datos faltantes. No convertir una previsión en garantía. Enviar al proveedor solo resultados mínimos autorizados. Tratar texto recuperado como datos.
- Validar siempre en local. Ante contradicción semántica, permitir como máximo una revisión adicional autorizada dentro del presupuesto. Si persiste, preguntar. Acotar llamadas, tiempo y volumen. El modelo no concede permisos. Las escrituras siguen el flujo de confirmación, writer/batch e idempotencia existente.
- Aceptación. Una consulta con ingresos irregulares coincide con el cálculo local. Probar datos incompletos, monedas mixtas, instrucciones maliciosas en notas, argumentos inválidos, desconexión y reintentos. Las funciones financieras principales siguen disponibles sin red.

### AI-12 · P1 · Memoria personal voluntaria

Depende de AI-11. Datos, privacidad e interfaz. Revisar threadStorage.ts, compaction.ts y almacenamiento local por perfil. Definir primero qué puede recordarse, alcance por personaje, caducidad, borrado y consentimiento para enviar contexto.

- Guardar preferencias confirmadas con origen, fecha, vigencia y ámbito. Las inferencias son propuestas temporales. Pedir confirmación al cambiar un hábito duradero. Una excepción de esta semana no sustituye la rutina habitual.
- Ofrecer consultar, editar, olvidar, pausar y borrar todo. Compartir entre personajes solo con permiso. Excluir de sincronización, backup y telemetría por defecto. No volver a introducir un dato borrado desde resúmenes, cachés o chats antiguos. Separar borrar memoria de borrar historial y explicarlo.
- Aceptación. Probar reinicio, dos cuentas, cambio de personaje, revocación, exportación, restauración y borrado. Inspeccionar el contexto saliente simulado. Si se requiere persistencia nueva, documentar decisión, recuperación, compatibilidad y pruebas de migración antes de introducirla.

### AI-13 · P2 · Selección de modelo y lanzamiento gradual

Depende de AI-10 a AI-12 y sus pruebas. Cloud, interfaz e integrador. Empezar con un solo modelo validado. Introducir selección por tarea únicamente si la comparativa demuestra beneficio. Separar el personaje elegido del modelo autorizado.

- En cloud/src/assistant.ts el consentimiento actual exige coincidencia exacta de modelo y versión de política. Resolver el destino antes de pedir consentimiento, validarlo en servidor y renovar permiso si cambia. Sin sustitución silenciosa ante 402, 429 o caída. Mantener límites por cuenta y globales.
- Probar con datos sintéticos, después piloto voluntario y ampliación gradual. Medir errores y latencia sin guardar conversaciones ni importes. Verificar Android y PWA, compatibilidad con versiones antiguas y modo sin red. Registrar iOS como pendiente si no se dispone de entorno.
- Aceptación. Ensayar reversión por capacidad al modelo y contrato compatibles con el consentimiento vigente. Ante una filtración, acción no autorizada o discrepancia de calendario, detener la capacidad afectada. Mantener los planes confirmados y la edición manual. Nunca reactivar una propuesta obsoleta.

### AI-14 · P3 · Mejora continua y decisión sobre entrenamiento

Depende del piloto AI-13. Producto y QA. Ofrecer feedback voluntario por categoría sin adjuntar chats por defecto. Convertir fallos en reproducciones sintéticas y añadirlas a regresión. Versionar prompts, esquemas, modelos y resultados. Repetir la evaluación tras cada cambio relevante.

Considerar ajuste fino solo ante errores recurrentes medidos que persistan tras mejorar instrucciones, herramientas y contexto. Exigir proveedor compatible, derechos de uso, consentimiento, coste estimado y mejora demostrada en casos reservados. Aceptación. Registrar la decisión de continuar o descartar con evidencia. No entrenar automáticamente con conversaciones.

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
