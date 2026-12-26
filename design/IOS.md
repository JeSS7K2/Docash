# Docash para iPhone

Diseño en [`docash-ios.pen`](docash-ios.pen), a 402 pt de ancho. La PWA ya lo usa en iPhone y iPad (`src/theme/ios.web.ts`); la app nativa de iOS no existe todavía. Usa los mismos datos ficticios y las mismas reglas que Android: gasto rojo, ingreso verde, todo en el teléfono.

## Qué cambia frente a Android

| Android | iPhone |
| --- | --- |
| Barra inferior con botón «Anotar» flotante | Barra de vidrio flotante con el botón + al lado, en las cuatro secciones |
| Pestañas en Plan y Análisis | Control segmentado |
| Pantalla completa para anotar, con teclado propio | Hoja que se cierra deslizando, con el teclado decimal del sistema |
| Chips de fecha, cuenta y repetición | Filas de lista con selector de fecha y menús |
| Aviso inferior con «Deshacer» | Las categorías quitadas quedan en «Quitadas» y se recuperan con + |
| Diálogo Material | Alerta de iOS con la acción destructiva en rojo |
| Borrar deslizando, con confirmación | Deslizar y tocar la papelera, con la misma confirmación |
| Huella y PIN | Face ID y código de 4 dígitos |
| Descargar informe | Compartir |

## En la PWA

Hechos: colores, barra de vidrio con +, títulos grandes, controles segmentados, listas agrupadas, filas al anotar, alertas y Ajustes con iconos. Diferencias con las pantallas:

- El teclado del importe es el propio, con aspecto de iOS: el del sistema taparía la hoja.
- Los iconos son Feather y Material: los SF Symbols no se pueden usar en la web.
- El borrado y el gráfico de Inicio siguen siendo los de la app actual.
- No hay Face ID ni widgets.

## Para la app nativa

- **Letra:** el archivo usa Inter porque Pencil no incluye San Francisco. En la app va la del sistema, con tamaños dinámicos.
- **Iconos:** son de Phosphor, como sustitutos. En la app van SF Symbols: `house`, `list.bullet.rectangle`, `target`, `chart.bar`, `plus`, `gearshape`, `square.and.arrow.up`, `faceid`.
- **Vidrio:** en versiones de iOS sin Liquid Glass, usar un material translúcido del sistema. Con «Reducir transparencia», fondo opaco.
- **Colores:** están como variables con tema claro y oscuro. Los fondos son los de iOS; azul, rojo, verde y ámbar son los de Docash.
- **Falta en el proyecto:** `NSFaceIDUsageDescription` en `Info.plist`, las imágenes del icono de la app y una extensión de widgets.

## Pantallas

| Inicio | Inicio claro | Nuevo gasto | Nuevo ingreso claro |
| --- | --- | --- | --- |
| ![01-inicio](screens-ios/01-inicio.png) | ![02-inicio-claro](screens-ios/02-inicio-claro.png) | ![03-nuevo-gasto](screens-ios/03-nuevo-gasto.png) | ![04-nuevo-ingreso-claro](screens-ios/04-nuevo-ingreso-claro.png) |

| Categorias | Editar categorias | Quitar categoria | Repetir |
| --- | --- | --- | --- |
| ![05-categorias](screens-ios/05-categorias.png) | ![06-editar-categorias](screens-ios/06-editar-categorias.png) | ![07-quitar-categoria](screens-ios/07-quitar-categoria.png) | ![08-repetir](screens-ios/08-repetir.png) |

| Movimientos | Plan presupuestos | Plan limite | Plan metas |
| --- | --- | --- | --- |
| ![09-movimientos](screens-ios/09-movimientos.png) | ![10-plan-presupuestos](screens-ios/10-plan-presupuestos.png) | ![11-plan-limite](screens-ios/11-plan-limite.png) | ![12-plan-metas](screens-ios/12-plan-metas.png) |

| Plan nueva meta | Plan recurrentes | Analisis resumen | Analisis prevision |
| --- | --- | --- | --- |
| ![13-plan-nueva-meta](screens-ios/13-plan-nueva-meta.png) | ![14-plan-recurrentes](screens-ios/14-plan-recurrentes.png) | ![15-analisis-resumen](screens-ios/15-analisis-resumen.png) | ![16-analisis-prevision](screens-ios/16-analisis-prevision.png) |

| Ajustes | Primer uso | Bloqueo | Widgets |
| --- | --- | --- | --- |
| ![17-ajustes](screens-ios/17-ajustes.png) | ![18-primer-uso](screens-ios/18-primer-uso.png) | ![19-bloqueo](screens-ios/19-bloqueo.png) | ![20-widgets](screens-ios/20-widgets.png) |

## Asistente, Docash Plus y bienvenida

| Plus sin invitación | Consentimiento IA | Elegir asistente | Describir asistente |
| --- | --- | --- | --- |
| ![21-plus-sin-invitacion](screens-ios/21-plus-sin-invitacion.png) | ![22-consentimiento-ia](screens-ios/22-consentimiento-ia.png) | ![23-elegir-asistente](screens-ios/23-elegir-asistente.png) | ![24-describir-asistente](screens-ios/24-describir-asistente.png) |

| Nombrar asistente | Creando asistente | Chat nuevo | Conversación |
| --- | --- | --- | --- |
| ![25-nombrar-asistente](screens-ios/25-nombrar-asistente.png) | ![26-creando-asistente](screens-ios/26-creando-asistente.png) | ![27-chat-nuevo](screens-ios/27-chat-nuevo.png) | ![28-conversacion](screens-ios/28-conversacion.png) |

| Pensando | Conversaciones | Recibo leído (web) | Recordatorios propuestos |
| --- | --- | --- | --- |
| ![29-pensando](screens-ios/29-pensando.png) | ![30-conversaciones](screens-ios/30-conversaciones.png) | ![31-recibo-leido-web](screens-ios/31-recibo-leido-web.png) | ![32-recordatorios-propuestos](screens-ios/32-recordatorios-propuestos.png) |

| Confirmar gasto | Notificaciones | Avisos del asistente | Widget del asistente (sin programar) |
| --- | --- | --- | --- |
| ![33-confirmar-gasto](screens-ios/33-confirmar-gasto.png) | ![34-notificaciones](screens-ios/34-notificaciones.png) | ![35-avisos-del-asistente](screens-ios/35-avisos-del-asistente.png) | ![36-widget-del-asistente-sin-programar](screens-ios/36-widget-del-asistente-sin-programar.png) |

| Bienvenida 1 | Bienvenida 2 | Bienvenida 3 | Bienvenida 4 |
| --- | --- | --- | --- |
| ![37-bienvenida-1](screens-ios/37-bienvenida-1.png) | ![38-bienvenida-2](screens-ios/38-bienvenida-2.png) | ![39-bienvenida-3](screens-ios/39-bienvenida-3.png) | ![40-bienvenida-4](screens-ios/40-bienvenida-4.png) |

| Plus 1 | Plus 2 | Plus 3 | Plus 4 |
| --- | --- | --- | --- |
| ![41-plus-1](screens-ios/41-plus-1.png) | ![42-plus-2](screens-ios/42-plus-2.png) | ![43-plus-3](screens-ios/43-plus-3.png) | ![44-plus-4](screens-ios/44-plus-4.png) |

| Chat claro |
| --- |
| ![45-chat-claro](screens-ios/45-chat-claro.png) |

## Resto de funciones de la app

Diseño de las pantallas de funciones que la app ya tiene y que faltaban aquí. Programadas el 2026-12-26.

| Filtros y periodo | Búsqueda | Cuentas | Nueva cuenta |
| --- | --- | --- | --- |
| ![46-filtros-y-periodo](screens-ios/46-filtros-y-periodo.png) | ![47-busqueda](screens-ios/47-busqueda.png) | ![48-cuentas](screens-ios/48-cuentas.png) | ![49-nueva-cuenta](screens-ios/49-nueva-cuenta.png) |

| Seleccionar cuenta | Transferir | Transferencias | Calendario |
| --- | --- | --- | --- |
| ![50-seleccionar-cuenta](screens-ios/50-seleccionar-cuenta.png) | ![51-transferir](screens-ios/51-transferir.png) | ![52-transferencias](screens-ios/52-transferencias.png) | ![53-calendario](screens-ios/53-calendario.png) |

| Nuevo recurrente | Suscripciones | Nueva suscripción | Historial de cobros |
| --- | --- | --- | --- |
| ![54-nuevo-recurrente](screens-ios/54-nuevo-recurrente.png) | ![55-suscripciones](screens-ios/55-suscripciones.png) | ![56-nueva-suscripcion](screens-ios/56-nueva-suscripcion.png) | ![57-historial-de-cobros](screens-ios/57-historial-de-cobros.png) |

| Informe | Revisar hoy | Mi progreso | Ajustes de rachas |
| --- | --- | --- | --- |
| ![58-informe](screens-ios/58-informe.png) | ![59-revisar-hoy](screens-ios/59-revisar-hoy.png) | ![60-mi-progreso](screens-ios/60-mi-progreso.png) | ![61-ajustes-de-rachas](screens-ios/61-ajustes-de-rachas.png) |

| Apariencia e idioma | Moneda | Seguridad | Cambiar PIN |
| --- | --- | --- | --- |
| ![62-apariencia-e-idioma](screens-ios/62-apariencia-e-idioma.png) | ![63-moneda](screens-ios/63-moneda.png) | ![64-seguridad](screens-ios/64-seguridad.png) | ![65-cambiar-pin](screens-ios/65-cambiar-pin.png) |

| Bloqueo con PIN | Copia de seguridad | Exportar copia cifrada | Importar datos |
| --- | --- | --- | --- |
| ![66-bloqueo-con-pin](screens-ios/66-bloqueo-con-pin.png) | ![67-copia-de-seguridad](screens-ios/67-copia-de-seguridad.png) | ![68-exportar-copia-cifrada](screens-ios/68-exportar-copia-cifrada.png) | ![69-importar-datos](screens-ios/69-importar-datos.png) |

| Nube sin conectar | Nube conectada | Nube de otra cuenta | Registrar en otra divisa |
| --- | --- | --- | --- |
| ![70-nube-sin-conectar](screens-ios/70-nube-sin-conectar.png) | ![71-nube-conectada](screens-ios/71-nube-conectada.png) | ![72-nube-de-otra-cuenta](screens-ios/72-nube-de-otra-cuenta.png) | ![73-registrar-en-otra-divisa](screens-ios/73-registrar-en-otra-divisa.png) |

| Plan vacío | Instalar en iPhone | Crear categoría | Confirmar borrado |
| --- | --- | --- | --- |
| ![74-plan-vacio](screens-ios/74-plan-vacio.png) | ![75-instalar-en-iphone](screens-ios/75-instalar-en-iphone.png) | ![76-crear-categoria](screens-ios/76-crear-categoria.png) | ![77-confirmar-borrado](screens-ios/77-confirmar-borrado.png) |
