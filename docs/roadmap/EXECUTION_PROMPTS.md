# Prompts de ejecución para agentes

Usar un prompt por ticket y adjuntar contexto/paths. El agente debe leer `AGENTS.md` y docs citados antes de editar.

## Prompt base

> Implementa únicamente [ID] de `docs/roadmap/TASK_BREAKDOWN.md`. Lee `AGENTS.md`, `DESIGN.md`, arquitectura, estrategia de pruebas y decisiones aplicables. Primero inspecciona `git status` y diff: preserva todo cambio preexistente; si un path del ticket tiene modificaciones ajenas, detente y devuelve diagnóstico sin sobrescribir. Usa la rama/worktree asignada y respeta path ownership. No amplíes alcance. Mantén local-first, exactitud de céntimos, migraciones aditivas y UI existente. Añade pruebas especificadas, ejecuta solo comprobaciones relevantes y registra resultados reales. Actualiza `PROGRESS.md` y decisión/documentación necesaria. No marques trabajo completo sin evidencia. Devuelve resumen, paths, tests observados y riesgos.

## Prompts por carril

- **P0 fiabilidad:** audita el diff actual antes de tocar; prueba backup/occurrence/SQL en Loki y SQLite. No dupliques migración v9 ya presente. Confirma qué cambios ya satisfacen criterios y corrige lo restante con cambios mínimos.
- **P1 cuentas:** implementa cuenta y selección siguiendo contratos, dejando flags apagados hasta P1-05. No editar a la vez HomeScreen/i18n con otro agente.
- **P1 transfers:** comienza al congelar API account/selector. Cada creación, edición y borrado es atómico; testea rollback y balance.
- **P2 FX:** no codifiques sin decisiones D-01..06 aceptadas; prueba precisión y snapshot histórico. Sin fetch requerido en flujo de registro.
- **Analytics/calendar/forecast:** consume API congelada; cálculos puros; no introducir ocurrencias ficticias al ledger; etiquetas real/programado/estimado.
- **Security:** no prometer cifrado ni cambiar mecanismo sin ruta de recuperación y migración probada.

## Prompt de cierre

> Revisa el diff completo contra criterios de aceptación, ejecuta comandos relevantes, observa código de salida y salida de pruebas. No inventes resultados. Comprueba conflictos y cambios no relacionados. Actualiza estado solo con evidencia; enumera bloqueantes restantes y entrega handoff al integrador.
