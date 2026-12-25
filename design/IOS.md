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
