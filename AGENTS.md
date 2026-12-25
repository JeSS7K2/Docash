# Instrucciones para agentes — Docash

## Fuente de verdad y límites

- Lee primero `DESIGN.md`, `docs/roadmap/MASTER_PLAN.md`, `PROGRESS.md` y la ficha de tarea en `TASK_BREAKDOWN.md`.
- Conserva React Native 0.76, TypeScript, WatermelonDB/SQLite, Zustand/MMKV, Skia y Reanimated. No reescribas la app ni añadas dependencias sin justificación registrada en `RISKS_AND_DECISIONS.md`.
- La app es local-first. Toda función financiera principal debe funcionar sin red; la red solo puede complementar (por ejemplo, tasas FX cacheables).
- Importes persistidos como céntimos enteros. No mutar importes históricos al cambiar moneda de visualización. Usa redondeo explícito, determinista y probado.
- Migraciones aditivas, reversibles en efecto mediante compatibilidad, nunca descartes o transformes datos sin estrategia de recuperación y pruebas de migración.
- Respeta modelos y patrón de writer/batch de WatermelonDB. Operaciones financieras compuestas deben ser atómicas e idempotentes.
- Reutiliza tokens, componentes, Feather, tamaños táctiles y patrones de `DESIGN.md`. Toda interfaz soporta light/dark e inglés/español.
- No cambies datos ni archivos de trabajo preexistentes ajenos a tu tarea. No sobrescribas trabajo concurrente.

## Ejecución coordinada

- Trabaja solo en tareas con dependencias satisfechas y asignación explícita. Antes de editar, inspecciona `git status` y el diff; informa conflictos con cambios locales.
- Una tarea por rama/worktree cuando sus archivos coincidan con otra tarea activa. Nunca dos agentes editan el mismo archivo en paralelo. Lee `AGENT_ROLES.md` y `IMPLEMENTATION_ROADMAP.md` para los carriles y puertas.
- Preferir worktrees independientes para carriles paralelos. Si no es posible, secuenciar. El integrador resuelve y revisa conflictos; no mezclar cambios a ciegas.
- Mantén la implementación de alcance mínimo, documenta contratos y actualiza `PROGRESS.md` y `RISKS_AND_DECISIONS.md` al concluir.
- No activar flags hasta que la UI y sus pruebas estén completas.

## Validación y reporte

- Sigue `TESTING_STRATEGY.md` y los comandos del paquete. Añade pruebas de regresión pertinentes. No afirmes que un test pasó si no se ejecutó y observó su resultado.
- Revisa TypeScript, lint y Jest al cierre de fase, además de pruebas nativas/flows que correspondan.
- Entrega resumen, archivos modificados, pruebas y resultados reales, limitaciones y estado de cada criterio de aceptación. No hagas commit, push ni publicación salvo que se autorice explícitamente en otra fase.
