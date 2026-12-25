# Docash — contrato visual y de interacción

Este documento describe la interfaz Android que existe y fija reglas para su evolución. La referencia de implementación son `src/theme/` y `src/ui/`; si el código y este contrato difieren, registra la discrepancia en la tarea antes de ampliar el patrón. No implica rediseñar ni habilitar flags por sí solo.

## Principios

1. **Una jerarquía por pantalla.** En Inicio, el saldo es el dato dominante; resúmenes, gráficos y movimientos quedan subordinados.
2. **Acciones agrupadas por intención.** La navegación persistente va abajo; registrar movimiento y ajustes tienen entradas reconocibles. No añadir tarjetas anidadas ni controles decorativos.
3. **Etiquetas persistentes.** Los campos conservan una etiqueta visible aunque tengan placeholder.
4. **Accesibilidad de entrada.** Objetivos táctiles de al menos 48 dp, nombres hablados localizados, estados seleccionados/inhabilitados expuestos y uso completo con lector de pantalla. El color nunca es el único indicador.
5. **Iconografía Feather.** Usar `src/ui/icons.tsx`/`react-native-feather`; no usar emojis como iconos de interfaz.
6. **Local-first e i18n.** Las tareas financieras principales no dependen de red. Toda pantalla admite inglés/español y tema claro/oscuro.

## Tokens y estilo

Consumir la paleta mediante `usePalette()` y estilos con `useThemedStyles(makeStyles)`. No introducir valores de color, tipografía o radio sueltos en UI nueva. La paleta real está en `src/theme/palette.ts`; los valores listados aquí describen el estado actual, no una promesa para futuros tokens.

| Rol | Claro actual | Oscuro actual |
|---|---|---|
| `paper` | `#FFFFFF` | `#121417` |
| `ink` | `#0D1A33` | `#F2F4F7` |
| `muted` | `#64738A` | `#9AA3AF` |
| `faint` | `#F4F7FA` | `#1E232B` |
| `track` | `#E4EAF2` | `#2A2F38` |
| `primary` | `#0D70E8` | `#4D9CFF` |
| `expense` | `#D32F2F` | `#FF6B6B` |
| `income` | `#2E7D32` | `#4ADE80` |
| `transfer` | `#546E7A` | `#94A3B8` |
| `border` | `#E8EAF0` | `#2A2F38` |

`budget` y `recurring` tienen ahora los mismos valores que `primary`. No afirmar acentos distintos hasta que el token se implemente. `overlay` es rgba por tema. Componentes deben usar tintes semánticos existentes (`expenseSoft`, `incomeSoft`, `primarySoft`) y evitar literales; en Home hay fondos literales que se deben migrar cuando se toque ese componente.

Tipografía del sistema. Tokens: saldo 34/800; título de fila 15/600; cuerpo 13; meta 12; acción 16/700. Espaciado: 2/4/8/12/16 dp. Radio: icono 20 dp y acción 14 dp. Donut legado: 220 dp, trazo 30 dp. Mantener tamaños de texto escalables y evitar truncar cantidades de forma que cambie su significado.

## Navegación y pantallas actuales

`HomeScreen` presenta cuatro tabs inferiores: **Inicio**, **Movimientos**, **Plan** (Budgets) y **Recurrentes**. El tab actual usa icono Feather, color y fondo primario suave; conserva el label. Plan y Recurrentes se presentan como páginas, aunque sus componentes conservan nombres `*Sheet`. Los cambios entre tabs usan una transición breve. Ajustes se abre desde TopBar en cada pantalla.

### Inicio

Orden actual: `TopBar` con logo/nombre y ajustes; bloque de balance de acento primario con balance, moneda de display y nombre de la primera cuenta; acción `EntryActions` para registrar gasto; etiqueta del periodo; resúmenes de ingreso/gasto del periodo; carrusel de flujo/plan/recurrentes y, si hay datos, racha; tres movimientos recientes y acceso a ver todos. El carrusel admite swipe y autoavance cada 10 segundos; sus puntos son indicadores visuales, no controles.

El balance y la fila de cuenta parecen seleccionables por su chevron, pero actualmente `BalanceHeader` no recibe acción. No hay selector de cuenta/consolidado. `EntryActions` expone una acción de registrar gasto; el formulario permite cambiar a ingreso. No describir aquí una segunda FAB ni selector existente. La acción no debe ocultar el estado elegido ni preceder a la definición de cuentas.

### Movimientos

Incluye TopBar, `PeriodFilter` (día/semana/mes/año/todo, navegación anterior/siguiente con límite inferior), búsqueda de texto, filtros todos/ingresos/gastos, lista de `TxRow`, registro y resumen. Las filas permiten editar y deslizar para borrar con confirmación. La consulta visible tiene límite de 100 filas; el filtro UI opera sobre ese conjunto, no es paginación ni búsqueda de todo el historial.

### Plan y Recurrentes

Plan muestra la gestión de presupuestos. Recurrentes muestra reglas y ocurrencias gestionadas por su pantalla. El cierre de estas páginas vuelve a Inicio. Mantener acciones de alta/edición/eliminación localizadas, estados vacíos claros y confirmación para operaciones destructivas.

### Ajustes y formularios

`TopBar` conduce a `SettingsSheet` en presentación de página. Ajustes tiene páginas internas de apariencia, moneda de visualización, privacidad, notificaciones, rachas y backup/importación. Incluye tema, idioma, sonidos, PIN/biometría y copia/restauración. La moneda seleccionable actual solo es USD/EUR y modifica display; la UI de conversión FX está oculta. No inferir conversión contable real de ese ajuste.

`EntrySheet` se abre como página de registro/edición con acento gasto o ingreso; muestra tipo, importe con moneda de display, categoría, fecha, cuenta actual informativa, nota, repetición y guardar. La cuenta se obtiene actualmente como primera cuenta y no se puede cambiar aquí. Edición permite borrar con confirmación. Crear regla recurrente enlaza a `RecurringSheet`. Categorías de ingreso son Salary y Extra.

## Sheets y componentes

Los flujos presentados como hoja usan `SheetScaffold`: acento, título cuando corresponde, cierre, backdrop, gesto/atrás y desplazamiento. El componente también soporta presentación de página con encabezado y botón atrás/cerrar. Usar acento semántico de gasto/ingreso/primario/presupuesto/recurrente donde el token exista; no dar por hecho que los acentos de presupuesto y recurrente ya difieren.

Reutilizar componentes actuales: `TopBar`, `BalanceHeader`, `EntryActions`, `PeriodFilter`, `TxRow`, `HomeCarousel`, `FlowChart`, `BudgetsSheet`, `RecurringSheet`, `EntrySheet`, `SettingsSheet`, `SheetScaffold`, `PinForm`, `LockScreen` y componentes de racha. Utilizar `src/ui/icons.tsx` para Feather. No duplicar controles con apariencia o comportamiento divergente.

## Accesibilidad comprobable

- Cada control accionable tiene rol y nombre hablado localizado; selección, desactivación y expansión se exponen con estado accesible. Los tabs deben anunciarse como navegación y tab seleccionado, no solo como botones genéricos.
- Todo objetivo pulsable mide al menos 48×48 dp, incluyendo chips, controles del periodo, puntos/carrusel y cierre. Ampliar hit area sin comprimir el contenido.
- Contraste suficiente en ambos temas, texto que respeta escalado, foco/orden de lectura coherente y feedback de error/éxito anunciado.
- Balance, ingresos y gastos incluyen texto y signo/leyenda; gráficos tienen resumen textual y no codifican significado solo con color.
- Confirmaciones nombran claramente la consecuencia. Formularios asocian etiquetas y errores con el campo correspondiente.

La lectura de UX-01 detecta trabajo pendiente frente a estas reglas: chips/tamaños de 32–44 dp en controles de periodo, filtros y acciones; algunos labels de tabs y carrusel no tienen semántica completa; puntos del carrusel no se pueden accionar; ciertos colores de Home están codificados literalmente. No se declara conformidad hasta corregir y validar cada caso.

## Dinero, fechas y contenido

Persistir importes como céntimos enteros; formato de display mediante `useMoney()` e `Intl` con locale/moneda de ajustes. Cambiar moneda de display no altera importes históricos. No mostrar suma consolidada entre divisas hasta que el producto defina conversión y snapshot. Periodos usan límites documentados y fecha local; el retroceso no va antes de instalación o transacción más antigua importada.

## Evolución por fases

La navegación futura se especifica en `docs/roadmap/UX_UI_ROADMAP.md`. Añadir primero cuentas y alcance visible; después selección en registro, transferencias y consolidado solo cuando contratos y pruebas de datos permitan explicarlos. Analytics/calendario, forecast/salud y reportes incorporan filtros y leyendas accesibles. No activar flags antes de completar UI y pruebas. La política de archivo, restauración y referencias de cuenta depende de D-08; P1-01 no debe cerrar UI/CRUD de archivo hasta que esa decisión esté acordada.
