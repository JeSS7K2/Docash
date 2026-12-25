# Definition of Done

Una tarea está terminada únicamente cuando:

- Cumple criterios de aceptación de su ficha y respeta dependencias/contrato.
- No descarta ni sobrescribe cambios locales o de otra rama.
- Tipos/modelos/schema/migración/backup/fixtures se actualizan de forma coherente si toca datos.
- Operaciones financieras son validadas, atómicas e idempotentes según corresponda; importes exactos.
- Añade pruebas de comportamiento y regresión requeridas por `TESTING_STRATEGY.md`.
- Ejecuta las comprobaciones aplicables y comunica resultados reales, incluyendo las que no pudieron ejecutarse.
- UI usa tokens/componentes, tiene light/dark, en/es, estados de fallo/vacío, labels y targets accesibles.
- No hay dependencia online para funcionalidad local-first. Errores no se ocultan como valores por defecto financieros.
- Revisa diff, lint/types/tests de gate y evidencia nativa cuando corresponda.
- Actualiza docs de arquitectura/decisiones/progreso; reporta paths, limitaciones y riesgo residual.
- Flag de producto solo se activa después de UI, persistencia y pruebas end-to-end listas.
- No hace commit/push/publicación durante fase de planificación; en ejecución, solo según autorización de esa fase.
