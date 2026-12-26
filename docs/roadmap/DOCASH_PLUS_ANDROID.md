# Docash Plus en Android y widget del agente

**Estado (2026-12-25):** Docash Plus en Android (tarea 4) y las notificaciones, que eran el requisito previo, están implementados sin publicar; ver `PROGRESS.md`. El widget del agente sigue planificado.

## Punto de partida (antes de esta entrega)

- La IA, el chat libre y las personalidades solo existen en la web (`ASSISTANT_CLOUD_UI`). Android tiene el asistente local de atajos.
- El Worker rechaza turnos y recibos de sesiones de la app (`session.kind !== 'web'`).
- Widgets actuales: Resumen (`SlideshowWidget`) y Registro rápido (`QuickAddWidget`).

## Decisiones tomadas

- Se conservan los dos widgets actuales y se añade uno de **Agente**.
- El widget del agente es para **todos**. Sin invitación a Plus usa una personalidad predefinida y abre el asistente local.
- El widget forma parte de la estrategia para que la persona vuelva a la app.

## Humor del agente (propuesta, por confirmar)

| Situación | Cara |
|---|---|
| Ya abrió la app hoy | Contento |
| No la ha abierto hoy, antes de las 18:00 | Neutral |
| No la ha abierto hoy, desde las 18:00 | Enojado |
| Dos días o más sin abrirla | Triste |

Se calcula en el dispositivo al dibujar el widget, a partir de la fecha de la última apertura, con hora local. El widget no muestra cifras.

## Tareas

1. **Caras nuevas:** añadir `angry` y `sad` al catálogo, a las seis predefinidas y al diseño por IA. Los avatares propios ya guardados usan caras por defecto.
2. **Personalidad en Android:** selector de predefinida y nombre, disponible sin red ni invitación.
3. **Widget Agente:** avatar, nombre y frase según el humor (en/es, claro y oscuro). Guardar la última apertura. Acceso directo `docash://assistant`; con bloqueo activo, abrir después de desbloquear.
4. **Docash Plus en Android (por confirmar alcance):** chat con IA, consentimiento y personalidad descrita para cuentas invitadas; el Worker debe aceptar sesiones de la app sin relajar las comprobaciones de origen de la web. Fotos de recibos, después.
5. **Pruebas:** reglas de humor con reloj simulado (medianoche, 18:00, cambios de zona horaria), Worker con sesión de app y verificación en dispositivo o emulador.

## Riesgos sin validar

- Android solo refresca los widgets cada 30 minutos como mínimo, y algunos fabricantes lo retrasan. No hay animaciones.
- Falta comprobar que DiceBear funciona en Hermes y que `SvgWidget` dibuja bien sus SVG.
- La personalidad se guarda por dispositivo: la creada en la web no aparece en Android mientras no se sincronice.

## Pendiente de definir

- Los horarios y humores de la tabla.
