# Changelog

Todas las versiones notables de **Docash**. Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

Detalle por versión en [`changelogs/`](./changelogs).

## [1.6.0] - 2026-12-26

- El agente sigue funcionando cuando se agota el cupo del modelo principal: el de respaldo recibe el mismo contexto. Se vuelve a pedir permiso para la IA.

### Añadido
- El asistente actúa: registra, edita y borra movimientos, transferencias, presupuestos, metas, recurrentes, suscripciones, cuentas y categorías, siempre tras confirmar en una tarjeta y con deshacer.
- Memoria del asistente, apagada hasta que la actives, con aviso y pantalla para editarla o borrarla.
- Reportes a petición con comparación y gráficas, exportables a PDF, Excel o CSV.
- Conversaciones guardadas con tus datos, valoración de respuestas y términos de uso.

### Cambiado
- PDF de Reportes con la marca de Docash; la pantalla también exporta a Excel.

### Corregido
- Planes de recordatorios del asistente: horas desplazadas, reintentos y permisos.

## [1.5.3] - 2026-12-26

### Corregido
- La previsión de Inicio ahora coincide con el saldo con movimientos programados que encabeza Análisis; la estimación histórica continúa en su desglose.
- El cursor de la gráfica de Inicio arrastra el marcador azul existente y ya no deja una guía vertical fija duplicada.
- Conservadas las mejoras de burbuja y navegación de la versión 1.5.2.

## [1.5.2] - 2026-12-26

### Cambiado
- La burbuja del asistente sigue el dedo, se lanza con impulso y rebota contra el borde.
- Android: las pestañas cambian con un fundido de Material 3.
- iPhone (web): transiciones como las de iOS.

### Corregido
- Parpadeo al cambiar de pestaña.
- iPhone (web): deslizar hacia atrás ya no hace nada en las pestañas.

## [1.5.1] - 2026-12-26

### Cambiado
- Si se agota el cupo del modelo principal, el asistente sigue respondiendo con un modelo de respaldo (no para recibos).
- El aviso y la política de privacidad indican que un proveedor externo de IA puede usar los datos para entrenar. Se vuelve a pedir consentimiento.

## [1.5.0] - 2026-12-26

### Cambiado
- Toda la interfaz sigue el diseño nuevo, en Android y en el estilo iPhone.
- Inicio ya no tiene carrusel: saldo, gráfico con previsión, lo que queda para gastar, revisión diaria y últimos movimientos.

### Añadido
- El botón del asistente se puede arrastrar y muestra la cara de tu asistente.
- Primer uso con saldo inicial, nombre en Ajustes y páginas completas para filtros, búsqueda, cuentas, transferencias y categorías.

## [1.3.1] - 2026-12-25

### Corregido
- El asistente con IA y la lectura de recibos devolvían un error en la web sin llegar al proveedor.
- Los importes escritos en el chat ya no se dividen entre 100 en el borrador.

## [1.3.0] - 2026-12-25

### Añadido
- **Asistente** en Android y web: atajos, borradores revisables y confirmación antes de guardar.
- **Chat con IA en la web** (opcional, con consentimiento): conversaciones guardadas en el equipo y lectura de recibos.

### Corregido
- Un fallo del proveedor de IA ya no agota la cuota de todo el día, y la app avisa cuando se llega al límite.

### Cambiado
- La API y la PWA se despliegan por separado desde GitHub Actions.

## [1.2.0] - 2026-12-25

### Añadido
- **Versión web instalable (PWA)** que funciona sin conexión.
- **Sincronización opcional en la nube** entre equipos, con cuenta de Google e invitación. Se puede borrar la copia en cualquier momento.
- En la web, la copia cifrada se descarga y se importa como archivo.
- **Estilo de iPhone en la web:** barra de vidrio, títulos grandes, listas agrupadas y alertas de iOS, con aviso para instalarla a pantalla completa.

### Corregido
- **Previsión:** el saldo actual, y la salud financiera que se calcula con él, ya cuentan los movimientos de hoy.
- **Análisis:** las categorías precargadas salen en el idioma elegido.

### Cambiado
- Un pago recurrente anotado en dos equipos cuenta una sola vez.

## [1.1.0] - 2026-12-25

### Añadido
- **Categorías**: 17 nuevas precargadas, lista completa con buscador y grupos, 80 iconos para crear las tuyas, y opción de **quitar y recuperar** cualquiera (también las precargadas) sin perder historial.
- **Registro**: teclado numérico propio y las cuatro categorías más usadas a la vista.
- **Logo** en Inicio, pantalla de carga y bloqueo.
- **Home – carrusel** que reemplaza las tarjetas sueltas: slides de **Gráfico / Plan / Recurrente / Racha**, auto-avance cada 10 s, swipe y dots.
- **Gráfico de ingresos y gastos por día** (curva suave, Skia) con filtros **1W / 1M / 3M / 6M / 1Y**.
- **Widget Android: Slideshow** (`SlideshowWidget`): saldo, presupuestos activos, metas, racha y gráfico; navegación con ‹ › + dots y filtros del gráfico. Tarjetas de presupuestos/metas solo si existen.
- **Widget Android: Entrada principal** (`QuickAddWidget`): saldo + botones **Ingreso / Gasto**.
- **Deep link** `docash://add?kind=income|expense` y pantalla **DETALLES** (alta rápida: cantidad +/−, categoría ◄ ►, comentario ◄ ► desde historial, Confirmar).
- **Snapshot de widgets** en MMKV (balance, presupuestos, metas, racha, serie diaria, categorías, notas, tema).
- **Historial de notas** (chips reutilizables y borrables) en el registro.

### Cambiado
- **Navegación Material 3**: Inicio, Movimientos, Plan y Análisis, con botón flotante «Anotar». Recurrentes pasa a Plan; Estadísticas y Previsión, a Análisis.
- Gastos siempre en rojo e ingresos en verde, también en los iconos de la lista.
- **Tema azul** ("Azul confianza") e ícono/logo de app en azul.
- **Tamaños revertidos** a la escala previa y **blindaje anti-desborde** (saldo y tarjetas Ingreso/Gasto con `adjustsFontSizeToFit`).
- Tarjetas del Home: Income verde (flecha arriba, sin "+"), Expenses con fondo rojizo y números en rojo.
- **Repeat** del entry ahora abre el flujo real de Recurrentes y regresa al registro (sin duplicar lógica).

### Arreglado
- **Editar el monto de una transacción** ya guarda y refresca el Home (era una observación que no reaccionaba a updates; ahora usa `observeWithColumns`). Además se corrigió un redondeo de `centsToBuffer` (céntimos < 10).
- Confirmación al **borrar presupuesto/meta**.
- **Datos demo** desactivados (`MOCK_DATA=false`).

## [1.0.0] - 2026-10-10

Primera versión estable. App de finanzas personales **local-first**.

### Añadido
- Registro de **gastos e ingresos** con teclado numérico, categoría, nota y fecha.
- **Balance total** + ingresos/gastos del mes.
- **Movimientos** con filtros día/semana/mes/año/todo y buscador.
- **Categorías** con iconos (crear/editar).
- **Presupuestos** por categoría (diario/semanal/mensual).
- **Recurrentes** (diario/semanal/mensual/personalizado) con ejecución automática.
- **Metas de ahorro** con progreso, fecha límite opcional y opción de contar el saldo actual.
- **Multi-moneda** USD/EUR (cambio 1:1, solo símbolo) + tasa configurable.
- **Temas** claro/oscuro/sistema e idioma **EN/ES**.
- **PIN + biometría**.
- **Notificaciones** (presupuesto, metas, inactividad, resumen).
- **Efectos de sonido** (9) con interruptores.
- **Backup**: exportar/importar.
- **Rachas**: revisión diaria, descansos, hitos y recordatorios.
- **Widget** de balance en el home de Android.
- **Rediseño** de UI con navegación por pestañas (Inicio/Movimientos/Plan/Recurrentes).

[1.1.0]: https://github.com/JeSS7K2/Docash/releases/tag/v1.1.0
[1.0.0]: https://github.com/JeSS7K2/Docash/releases
