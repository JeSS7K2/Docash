# Roles de agentes y propiedad de archivos

| Rol | Alcance/archivos de propiedad | No tocar en paralelo |
|---|---|---|
| Integrador/arquitecto | contratos, `docs/roadmap/*`, revisión y resolución | no implementar feature a la vez que implementador |
| Datos y fiabilidad | `src/db/**`, `src/utils/**` financiero, tests `__tests__/db/**` | schema/migrations compartidos requieren secuencia exclusiva |
| UI cuentas/transferencias | componentes nuevos y `HomeScreen.tsx`, i18n; integración shell | solo un owner de HomeScreen/i18n en una tanda |
| Moneda/finanzas | después de P1; modelos FX y servicios dominio, tests de utils/db | compartir schema/migrations y backup con datos: secuencial |
| Analytics/calendario | dominio/utils de módulos asignados y pantalla/componente propio | no tocar query API central hasta congelar contrato |
| Android/widgets | `android/**`, `src/widgets/**`, pruebas widget | snapshot y Kotlin del mismo cambio en un único carril |
| Seguridad/calidad | `src/security/**`, `App.tsx` lifecycle, tests seguridad | `App.tsx` reservado al owner en el ciclo |

## Worktrees y coordinación

Crear ramas/worktrees por rol (p. ej. `codex/p0-reliability`, `codex/p1-accounts`, `codex/p1-transfers`) solo cuando el usuario inicie implementación y los cambios locales estén inventariados. No reutilizar el worktree del usuario para agentes paralelos. Una sola rama puede editar cada archivo; contratos primero, merge/revisión luego. Antes de asignar, listar paths exactos del ticket y comparar con tareas activas. Que dos tareas sean “paralelas” en roadmap no autoriza compartir un archivo.

## Convención de handoff

Anotar IDs, commit base, paths reservados, interfaces congeladas, dependencias satisfechas, comandos realmente ejecutados y resultados. El integrador revisa diff y pruebas; autor de feature no marca gate como completo por sí solo.
