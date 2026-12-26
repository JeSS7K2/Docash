# Progreso de Docash

Fecha de inspección: 2026-12-24 (fecha del sistema/repo asumida para la sesión; confirmar zona antes de registrar hitos).

## Estado inicial observado

- Rama `main...origin/main`; no se hicieron commits, pushes ni publicaciones.
- Árbol de trabajo ya modificado antes de esta tarea. Diff incluye cambios en `src/db/backup.ts`, `database.ts`, `migrations.ts`, `models/Transaction.ts`, `operations.ts`, `queries.ts`, `recurring.ts`, `schema.ts`, `state/useSettings.ts`, `widgets/build-snapshot.ts`, tests recurring; nuevos tests backup/queries y documentos raíz `.mds/`, `CHANGELOG.md`, `changelogs/`, etc. Dos borrados bajo `Fumadas/`.
- No se modificó código fuente. Se añadieron `AGENTS.md` y documentos bajo `docs/roadmap/`. No se sobrescribieron documentos existentes `DEVELOPMENT_PLAN.md`, `TECHNICAL_AUDIT.md`, `TASKS.md` ni cambios locales.
- Los hallazgos son confirmados en la base conceptual/heredada; P0 aparece implementado parcialmente en el árbol de trabajo, pendiente revisión y ejecución de pruebas. UI cuentas/transferencias siguen tras flags false. Conversión real e histórico requieren contrato. Performance mejoró parcialmente en árbol; lista aún no pagina.

## Estado al terminar la planificación

- [x] Plan documental, fichas, dependencias y estrategia de worktrees creados.
- [ ] P0-01..04 pendiente de implementación/revisión y pruebas.
- [ ] UX-01 pendiente de ejecución por agente.
- [ ] Todas las fases P1+ pendientes.

## Evidencia inicial

Esta fase fue inspección estática; no se ejecutó TypeScript, ESLint, Jest, Maestro ni build Android. No declarar suite limpia.

## G0 · 2026-12-24 · America/New_York

Base local `main` en `4f015e3f52ad9c75c3cb9cb520a4659db24458ec`. Sin cambios en el índice de Git. Se conservaron las once modificaciones rastreadas, los dos borrados de Fumadas y los archivos sin rastrear del inventario inicial. Un carril secuencial sobre el árbol local para incluir los cambios sin commit. Luna revisó P0-01 y añadió pruebas de concurrencia y claves repetidas. Astra integró y completó datos, consultas, pruebas y documentación tras el relevo. Sin ramas paralelas, commits, publicación ni cambios de flags.

- [x] P0-01 · Backup v3 y lectura v2. Exportación bajo reader, validación de céntimos, signos, relaciones y patas de transferencia antes del batch dentro del writer. Merge por ID y occurrence_key. Preferencias permitidas tras éxito. En Loki y SQLite se probaron las once tablas, repetición, concurrencia, corrupción, secretos y fallo.
- [x] P0-02 · Migración aditiva v8→v9 y alta nueva con índice único parcial. Se conserva el historial sin clave. Al fallar el adapter se restaura el modelo en caché. Probados disparos concurrentes, límite de 60, regla inválida, reintento y migración en ambos motores. SQLite abortó mediante trigger el UPDATE tras las inserciones y rechazó duplicados por índice.
- [x] P0-03 · SUM/GROUP BY con soft deletes y rango semiabierto, empates por categoría, días locales, saldo y metas. Home observa cambios de tabla y consulta las 100 filas visibles. Widget y Home consumen flujo agregado. Los errores SQL se propagan. Verificadas consultas equivalentes y 100.000 filas sintéticas en SQLite sin materializar modelos para saldo ni totales.
- [x] P0-04 / Q-01 · G0 superado con smoke Android. Maestro y E2E diferidos por el usuario.

### Evidencia reproducible

Node 24.12.0, SQLite 3.50.4. El primer ensayo reprodujo una expectativa mensual sin filtro de cuenta y un mock de batch que impedía consumir prepareUpdate. Se corrigieron el filtro y la inyección del fallo en el adaptador. Con TZ=America/New_York, incluida regresión de cambios de horario:

- `npx tsc --noEmit` y `npm run lint` terminaron sin diagnósticos.
- `npm test -- --runInBand` pasó 120 pruebas en 25 suites. El script usa --forceExit.
- `npm test -- --config jest.sqlite.config.js --runInBand --silent` pasó 25 pruebas en 5 suites, varias compartidas con el conjunto anterior. Se usa el dispatcher Node de WatermelonDB con SQLite en memoria de Node >=22.13 en lugar del binding opcional better-sqlite3. Node indica que node:sqlite es experimental. No mide rendimiento JSI.

- Revisión adicional de Luna en P0-04. Casos de corrupción de las dos patas por cuenta, importe, signo y grupo. Se observaron 23/23 pruebas focalizadas y 25/25 con SQLite.
- Android · `android/gradlew.bat :app:assembleRelease --offline --console=plain` terminó con BUILD SUCCESSFUL en 10 min 1 s, 637 tareas, 82 ejecutadas. Avisos de compatibilidad futura con Gradle 9 y longitud de rutas CMake. Luna confirmó el arranque de com.docash y la migración SQLite v7→v9 en el AVD docash API 35, puerto 5582, modo read-only y sin snapshots. Android Studio y el emulador quedaron abiertos. Tras la revisión se repitieron TypeScript, lint y Jest con éxito (120/120).
- Por indicación del usuario, Maestro y E2E se reservan para el final con aviso previo. El arranque básico se valida por separado. A partir de la revisión de P0-04, Astra coordina e integra y Luna ejecuta las tareas y pruebas.

## UX-01 y entorno de desarrollo · 2026-12-24

- [x] Luna actualizó DESIGN.md y UX_UI_ROADMAP.md tras contrastar HomeScreen, componentes y tema. Validación por lectura y diff. Se documentan las cuatro pestañas, registro, alcance de 100 movimientos y carencias de accesibilidad. Sin cambios de código ni flags en esta tarea.
- APK debug existente instalado con adb install -r en el AVD visible. Metro conectado por adb reverse, bundle HTTP 200, Home visible y Fast Refresh activo. Compilación nativa reservada para el final por petición del usuario.
- [x] D-08 aprobada por el usuario para cuentas. Ver RISKS_AND_DECISIONS.md.
- [ ] P1-01 en curso. P0-04 y UX-01 completos. Luna tiene el carril exclusivo de cuentas, validaciones relacionadas, componentes, traducciones y pruebas. Astra coordina la integración y los documentos. Flags apagados.

### Cambio de validación solicitado por el usuario desde P1-01

Preparar las pruebas junto con cada implementación y reservar su ejecución para una tanda al terminar los TODOs. Diferir también TypeScript, lint y compilación. Revisar estáticamente cada entrega y distinguir implementación de validación pendiente. Mantener los flags apagados hasta superar las pruebas aplicables. Avisar antes de iniciar Maestro o E2E. Se mantiene la evidencia ya obtenida en G0.

### Revisión de P1-01

Luna implementó CRUD de cuentas, tipos, saldo, archivo y pausa en batch, recuperación y reanudación explícita sin cobros retroactivos. Interfaz en Ajustes detrás de ACCOUNTS_UI=false. Añadidas pruebas de ciclo de vida y AccountsSheet. La ejecución anterior al cambio de instrucciones no cubre la última versión. Verificación final diferida.
Revisión de Astra pendiente de corrección por Luna antes de P1-02. deleteAccount cuenta todas las cuentas, lo que permite borrar la última activa si hay otra archivada. Revisar también nuevas escrituras sobre cuentas archivadas. No se realizaron comprobaciones automáticas en esta revisión.

P1-01 · Segunda revisión estática. Ya se protege el borrado de la última activa dentro del writer y se rechazan movimientos nuevos en cuentas archivadas. Luna continúa con las restricciones de alta de recurrentes y transferencias para ambos extremos y sus regresiones. P1-02 espera ese cierre. Sin ejecución de pruebas.

P1-01 · Implementación revisada por lectura, validación final pendiente. En recurring.ts se comprueba la cuenta dentro del writer antes del alta. En transfers.ts se comprueban origen y destino antes de preparar movimientos. accounts.lifecycle.test.ts y accounts.test.ts cubren los rechazos sin escrituras parciales y la última cuenta activa. No se ejecutaron pruebas en esta corrección.
P1-02 · Dependencia de implementación satisfecha. Luna recibe en exclusiva selección de cuenta, registro, filtros persistentes, observación y consultas asociadas. Flags apagados y validaciones diferidas.

P1-02 · Primera entrega de Luna revisada por lectura. Home, BalanceHeader, EntrySheet y AccountPicker usan selección de cuenta. useFilters persiste el ID en MMKV y queries filtra por cuenta. Regresiones preparadas en EntrySheet.edit, queries, accountSelection y useFilters. Pendiente proteger la selección contra respuestas obsoletas y evitar cambiar de destino silenciosamente al guardar desde un formulario abierto. P1-03 espera la corrección. Sin pruebas ejecutadas.

P1-02 · Segunda revisión. Home comprueba vigencia en ambos tramos asíncronos. EntrySheet revalida al guardar, pero su efecto todavía reasigna accountTargetId al cambiar selectedAccountId. Pendiente separar la inicialización del borrador del filtro global y bloquear reintentos sin destino explícito. Sin ejecución de pruebas.

P1-02 · Tercera revisión. EntrySheet conserva el destino durante la apertura y valida el ID al guardar sin redirigir el reintento. Regresiones escritas. Antes de P1-03, armonizar con Home cuando ACCOUNTS_UI=false y exista un ID previo en MMKV. Limpiar el destino anterior al cerrar para impedir su uso durante la siguiente carga.
P1-03 · Asignación secuencial a Luna condicionada al ajuste anterior. Reserva de transfers, integración de movimientos, pantalla de transferencias, i18n y pruebas. AccountsSheet.tsx permanece reservado para el hilo de bugs. Sin validación automática hasta el final.

P1-02 · Implementación revisada. El filtro persistido se ignora con ACCOUNTS_UI apagado, se limpia el destino al cerrar y se bloquea guardar antes de inicializar. Validación diferida.
P1-03 · Luna implementó transferencias de igual moneda, historial, comisión, edición y borrado emparejado en transfers.ts, TransfersSheet, HomeScreen, operations y traducciones. Pruebas escritas en transfers.test.ts y TransfersSheet.test.tsx. Revisión estática pendiente de ajustar el reintento de borrado de un grupo ya eliminado. El hilo de bugs liberó AccountsSheet.tsx.
P1-04 · Asignada a Luna en secuencia tras el ajuste anterior. Home, selector, consultas y snapshot del widget. Flags apagados.

Cambio de orquestación solicitado por el usuario durante P1-04. Astra coordina. Priorizar OpenCode Free para código y revisiones, después modelos económicos de OpenCode Go cuando estén disponibles. Mantener Luna para tareas que requieran su intervención. Esta autorización sustituye la exclusividad anterior de Luna. Se conserva el aislamiento de archivos y la validación final diferida.

P1-03 · Reintento de borrado revisado. Si no quedan grupo ni patas visibles, la operación termina sin modificar datos. Una pareja incompleta produce error.
P1-04 · Primera entrega revisada. Home y widget comparten alcance por moneda y cuentas activas. Pendiente proteger sumas consolidadas y evitar que EntrySheet elija una cuenta fuera de la moneda mostrada. Se prepararon pruebas de consultas, selector y snapshot, sin ejecutarlas. P1-05 y flags pendientes.

P1-04 · OpenCode incorporó sumSafeCents en Home y widget y resolveEntryAccountSelection para que un total no derive a otra moneda. Regresiones escritas, sin ejecutar. Astra detectó la importación ausente de openingAccountFilterId en EntrySheet. Corregir antes de preparar P1-05. Se permite escribir los flujos, sin ejecutar Maestro ni activar flags hasta la validación final.

P1-04 · Importación de openingAccountFilterId confirmada en EntrySheet. Implementación pendiente de validación final.
P1-05 · OpenCode preparó maestro/05 a 08 para CRUD, aislamiento, transferencias y regresión mono cuenta. Revisión estática detectó patrones incompletos en confirmaciones EN/ES. Corregir antes de ejecución. Sin Maestro, pruebas, compilación ni activación de flags. G1 sigue abierto.

P1-05 · Revisión estática final de los YAML 05 a 08. OpenCode corrigió los patrones y Astra contrastó las cinco confirmaciones EN/ES con translations.ts. No se ejecutaron los flujos. G1 pendiente de TypeScript, lint, Jest, SQLite y validación Android con aviso previo a Maestro. ACCOUNTS_UI y TRANSFERS_UI siguen en false.
P2-01 · En pausa hasta aprobar D-01 a D-06. No se modificó el esquema ni se convirtió historial para P2.

Coordinación de agentes actualizada a petición del usuario. Astra, OpenCode y Luna pueden coordinar y orquestar el trabajo. Luna puede asumir coordinación cuando haga falta o si los proveedores gratuitos/Go no están disponibles. Asignar archivos por turnos exclusivos y preservar el estado compartido. Priorizar OpenCode Free/Go por coste cuando esté disponible, con Luna para implementación y coordinación. No ejecutar validaciones ni builds hasta el final.

Dirección vigente del usuario. Luna es la orquestadora hasta nuevo aviso del usuario, o hasta que un modelo OpenCode disponible tome la coordinación. Prioridad a proveedores OpenCode de menor coste por la cuota limitada. Astra deja de asignar trabajo del roadmap mientras esta dirección siga vigente. No solapar propietarios de archivos. Validación, builds y E2E siguen aplazados al final; avisar antes de Maestro/E2E.

## Coordinación OpenCode, verificación P1-05 y contrato P2-01 · 2026-12-24

- Coordinación asumida por OpenCode (DeepSeek Flash Free) por delegación expresa del usuario. El catálogo de hoy no muestra GLM 5 ni OpenCode Go; no se reasigna trabajo a modelos ausentes ni se instalan dependencias. Astra sigue disponible para revisión. No se tocaron archivos de tareas activas ni `.mds/WIP.md`; esta tanda escribe solo `docs/roadmap/PROGRESS.md` y `docs/roadmap/RISKS_AND_DECISIONS.md`.
- P1-05 · Verificación estática de los cuatro flujos `maestro/05_accounts_crud.yaml`, `06_account_selection_isolation.yaml`, `07_transfers.yaml` y `08_mono_account_regression.yaml`: los testIDs usados existen en `AccountsSheet`, `AccountPicker`, `BalanceHeader`, `EntrySheet`, `CategoryPickerModal`, `TransfersSheet`, `SheetScaffold`, `TopBar` y `HomeScreen` (incluidos `tab-home`, `tab-movements`, `open-transfers`, `transfers-close`, `account-option-total-USD`, `entry-account` y los dinámicos `account-*-${name}`/`transfer-*-${name}`); las confirmaciones EN/ES y textos de edición/borrado coinciden con `translations.ts`; los botones nativos `button1/button2` corresponden a confirmar/cancelar según los `Alert.alert` actuales. Flujos 05–08 completos por lectura. No se ejecutó Maestro/E2E. El usuario ya autorizó ejecutarlos al terminar todo el roadmap, sin necesidad de volver a preguntar; siguen reservados para esa tanda final. `ACCOUNTS_UI` y `TRANSFERS_UI` permanecen en `false`; G1 sigue pendiente de validación final.
- D-01..D-06 y P2-01 · Propuesta documental registrada en `RISKS_AND_DECISIONS.md` como decisión provisional bajo delegación expresa, con alcance, reversibilidad y límites explícitos; no es aprobación del usuario. No se modificó schema, migraciones, modelos, backup ni código; P2-01 de implementación y G2 siguen abiertos. Sin ejecución de TypeScript, lint, Jest ni builds en esta tanda; la validación final sigue diferida según instrucción vigente.

- Revisión estática S-01/S-02/W-01 y FX · 2026-12-24 · OpenCode (Go económico) · solo lectura de código y actualización de este documento y `RISKS_AND_DECISIONS.md`, sin pruebas, lint, tsc, builds, Maestro/E2E, flags, dependencias, commits ni cambios de producción.

### Hallazgos y discrepancias

- **Discrepancia de estado (P2-01/P2-02).** El árbol de trabajo ya contiene artefactos FX no documentados como implementados: `SCHEMA_VERSION = 10`, columnas FX aditivas en `accounts`/`transactions`/`transfers`, tabla `transaction_fx_edits`, migración v9→v10 con backfill, `backup.ts` v4, `TransactionFxEdit`, auditoría en `updateTransaction` y pruebas escritas de migración/backup. No hay evidencia de ejecución; la afirmación anterior “P2-01 no implementado” queda desactualizada respecto al árbol local. P2-01/P2-02 siguen pendientes, parciales y sin aprobar D-01..D-06/G2.
- **S-01 · pendiente.** `App.tsx` solo bloquea en el montaje y no rebloquea al pasar a segundo plano (no hay `AppState`); el deep link `docash://add` se procesa aunque la app esté bloqueada y deja una apertura en `useQuickAdd` para después del desbloqueo. `pin.ts` usa PIN de 4 dígitos, hash no criptográfico djb2, sal `Math.random` y MMKV plano, sin límite de intentos ni bloqueo; `verifyPin` no compara en tiempo constante. `PinForm` valida el PIN actual para cambiar/quitar. `biometrics.ts` usa Keychain con control biométrico, pero `authenticateBiometric` solo recupera el secreto y no verifica PIN; el desbloqueo biométrico se lanza automáticamente al montar `LockScreen`. No hay revisión manual Android/iOS documentada ni prueba de ciclo de vida. El backup excluye flags de seguridad y el PIN (`sanitizePreferences`), pero la exportación es JSON plano de finanzas, notas y `userName` compartido por `Share.share`.
- **S-02 · bloqueada por D-09.** SQLite se abre sin cifrado (`SQLiteAdapter` normal), MMKV usa instancias sin `encryptionKey` y el backup es texto plano; tampoco hay gestión de clave, rotación, recuperación ni plan de pérdida de dispositivo. Sin decisión explícita de seguridad/cifrado no se implementa cifrado de BD, MMKV, backup ni almacenamiento/recuperación de claves. Sí pueden avanzar funciones no criptográficas (S-01 funcional, W-01, tareas FX y migraciones/backups en claro), dejando explícito que no ofrecen confidencialidad en reposo.
- **W-01 · pendiente.** `buildWidgetSnapshot` guarda en MMKV `balanceCents`, `rate`, `notes`, `budgets`, `goals`, `flow` y `categories`, aunque `showBalance=false`; `BalanceCard` y `QuickAddWidget` ocultan solo el texto del saldo. `SlideshowWidget` sigue mostrando presupuestos, metas y flujo (y el snapshot conserva el saldo y las notas en claro); `showBalance=false` no redacta el snapshot ni evita otras tarjetas financieras. El handler headless no toca SQLite, pero el snapshot se actualiza desde Home de forma asíncrona; falta validación en dispositivo Android, prueba de snapshot y revisión de QuickAdd/deep link.
- **FX existente · parcial y con riesgos.** `src/utils/fx.ts` es un stub identidad (`baseToDisplayCents` ignora divisa y tasa); `src/services/fxRates.ts` consulta `open.er-api.com` con timeout de 8 s (frente a los 5 s propuestos en D-04), parsea `number` flotante y no aplica validación estricta de proveedor/timestamp/licencia; no debe considerarse el servicio FX offline de P2-02. En `updateTransaction`, cualquier cambio de importe exige `confirmMonetaryChange` aunque no haya conversión, el snapshot/auditoría no guarda importe origen/destino ni método/instante completo, no actualiza `currency_scale` y no hay edición de transferencias FX (`createTransfer` rechaza divisas distintas). La migración v10 y el backup v4 no validan todavía tasas como enteros seguros positivos, escalas acotadas o coherencia de snapshots FX.

### Propuesta reversible para tareas FX independientes

1. **P2-02 (núcleo puro, sin red ni UI, reversible):** sustituir el stub por funciones puras de normalización/redondeo con fracción `rate_num`/`rate_den`, BigInt intermedio, redondeo half-away-from-zero y rechazo de resultados fuera de entero seguro; pruebas de tabla con reloj determinista. Mantener cualquier proveedor detrás de una interfaz offline-first desactivada por defecto, con tasa manual y caché fechada; no activar endpoint nuevo ni añadir dependencias. Se puede revertir volviendo a ignorar el módulo mientras la UI FX siga apagada.
2. **P2-01 (solo tras revisión del contrato provisional):** conservar columnas/tabla v10 como aditivas; completar validación de migración y backup, backfill determinista y pruebas equivalentes Loki/SQLite. Rollback no destructivo: no borrar columnas ni datos; si se abandona, mantener columnas opcionales ignoradas por lectores o añadir migración aditiva posterior, con backup v4 validado previo. Los cambios locales actuales no deben darse por aprobados ni integrarse en UI sin G2.
3. **P2-03/P2-04/P2-05:** no iniciar captura/edición/transferencias FX ni presupuestos/metas convertidos hasta cerrar P2-01/P2-02, contrato D-01..D-06 y pruebas aplicables; UI FX permanece apagada. Cualquier carril comparte schema/migrations/backup en un único owner.

### Alcance exacto sin decisión de seguridad/cifrado

- **Implementable sin D-09:** correcciones funcionales de bloqueo (rebloqueo en segundo plano y reanudación, bloqueo de deep links/QuickAdd hasta desbloquear, flujo de PIN/biometría y pruebas de ciclo de vida), redacción del snapshot/widget y de cualquier saldo/nota sensible antes de MMKV, avisos de sensibilidad del backup, funciones puras FX, migraciones aditivas y tareas de dominio/UI no criptográficas. Todo ello mantiene la limitación de datos en claro.
- **No implementable sin decisión de seguridad/cifrado:** cifrado de SQLite, MMKV o backup; custodia/rotación/recuperación de claves con Keystore/Keychain; sustitución criptográfica del PIN que requiera nueva dependencia o primitiva nativa; cualquier promesa de protección frente a root/rooted device o pérdida de dispositivo. S-02 y D-09 permanecen abiertos y sin estado completado.

## P2-01 · Integración y validación

Astra coordina y GLM 5.3 Flash tiene asignados migration.test.ts y testDb.ts. D-01 a D-06 aprobadas expresamente. Primera ejecución SQLite de migration y backup con 11 fallos de 11. Los fixtures mezclaban columnas v10 con esquemas v8/v9 y usaban el seed moderno. El preparador de transferencias accedía a cuentas fuera de ámbito y el importador permitía omitir tablas de v4. Pendiente repetir tras integrar correcciones. S-01 y W-01 conservan los hallazgos de la revisión estática.

P2-01 · Astra integró los fixtures de GLM, filtró modelos por esquema histórico, corrigió el ámbito de cuentas en ambas patas y exigió todas las tablas de backup v4. Jest migration.test.ts y backup.test.ts con --silent --forceExit --runInBand dieron 2 suites y 11/11 en Loki y 2 suites y 11/11 con --config jest.sqlite.config.js (SQLite de Node). Se cubren v8/v9→v10 y backups v2/v3/v4. Backfill SQL comprobado solo en SQLite. Sin prueba en dispositivo en esta tanda. P2-02 queda asignada a GLM 5.3 Flash en secuencia, utils/fx, services/fxRates, settings y sus pruebas. G2 y flags pendientes.

P2-02 · Implementación recibida de GLM 5.3 Flash. Revisados exports de utils/fx.ts, services/fxRates.ts y settings. Pruebas de utils y services escritas, sin ejecución. P2-03 integra captura, edición y visualización en turno exclusivo de GLM. No habilitar flags. Revisar precisión del proveedor antes de permitir su uso.

P2-03 · GLM entregó esquema v11 aditivo, captura y edición FX, auditoría, presentación, traducciones y pruebas. Revisión estática de Astra detectó posible referencia huérfana al borrar un movimiento auditado y creación de cuentas restringida a USD. GLM informó tsc y lint parciales sin diagnósticos y dos errores en AccountsSheet/TransfersSheet fuera del alcance revisado. Estas comprobaciones se adelantaron a la tanda final. Jest v11 sin ejecutar. La evidencia anterior v10 no cubre v11. GLM recibe correcciones previas y P2-04 en secuencia exclusiva.

Cambio de instrucción del usuario durante P2-04. Corregir y validar en cuanto aparezcan fallos. Astra observó tsc sin diagnósticos, SQLite Node 5 suites 31/31, incluidas migración y backup 13/13 en v11. ESLint global detectó parámetro sin usar y dependencias de efecto en AccountsSheet/TransfersSheet. Jest FX 52/53, categoría de gasto en ingreso. También se reprodujeron edición ordinaria que acepta cero y ausencia de transfer-row en TransfersSheet.test.tsx. Correcciones asignadas al propietario activo GLM con repetición de pruebas. Sin cierre de gate.

Coordinación Astra · Base 4f015e3. P2-04 y correcciones de validación continúan en el árbol principal. S-01 (G0) y P4-01 (P0-02, P1-02) asignadas a GLM 5.3 Flash en worktrees independientes. Seguridad reserva App.tsx, security, LockScreen y pruebas propias. Calendario reserva archivos nuevos calendar, CalendarSheet y pruebas propias. Astra conserva docs e integración posterior de Home e i18n sin solape. Las entregas requieren revisión del diff e integración sobre el árbol con cambios locales antes de cerrar.

P4-01 · Integrados los ocho archivos nuevos de GLM desde worktree sobre 4f015e3. Acceso por cuenta desde RecurringSheet y formato en moneda y escala de cuenta. Corregidos tipo de Transaction y borrado lógico del fixture. Jest calendar pasó 30/30 en tres suites y ESLint dirigido salió 0. TypeScript global falló en backup.ts, backup.test.ts y zz_debug.test.tsx, comunicado al propietario P2-04. Pendiente revisión Android del acceso. P3-01 y P3-02 asignadas secuencialmente en otro worktree GLM, solo módulos analytics y pruebas nuevos.

S-01 · Integrados App.tsx, LockScreen, pinPolicy y tres archivos de pruebas. Bloqueo en background, descarte de enlaces bloqueados y respuestas biométricas obsoletas, límite persistente tras cinco fallos. En árbol principal Jest security 4 suites 15/15, tsc global y ESLint dirigido con salida 0. Revisión manual Android/iOS pendiente. W-01 asignada a GLM en worktree separado preservando versión local de build-snapshot.ts.

P2-04 · Integrada entrega de GLM con cuentas por divisa, transferencias FX de dos patas, comisión en origen, auditoría y borrado marcado, esquema v12 y backup v5. Astra repitió en árbol principal npx tsc --noEmit --pretty false y npm run lint -- --quiet (salida 0), Jest --silent --forceExit --runInBand (44 suites 269/269), mismo comando con --config jest.sqlite.config.js (5 suites 35/35). Incluye edición de cero, transferencias, FX, migración y backup. Sin build ni dispositivo. Flags apagados. P2-05 asignada en exclusiva a GLM para datos y pantallas de presupuestos y metas según D-11.

P3-01 y P3-02 · Integrados ocho archivos de analítica y acceso desde HomeScreen con IDs resueltos por cuenta o total en la misma moneda. Añadida ruta SQL de analytics a jest.sqlite.config.js. Astra ejecutó Jest analytics App.test.tsx 4 suites 30/30, SQLite analytics 8/8, ESLint dirigido y tsc global salida 0. Pendiente comprobar Android claro/oscuro. P5-01 seguido de P6-01 y P8-01 asignados en worktrees independientes GLM con archivos nuevos disjuntos, sin tocar Home.

W-01 · Integrados solo archivos de widgets, widgetData y prueba de privacidad del worktree GLM. Astra añadió ajuste en Privacidad, invalidación inmediata MMKV, saneamiento de copias antiguas y guardia contra publicación obsoleta en Home. Jest widgetPrivacy build-snapshot App.test.tsx 14/14, ESLint dirigido sin errores y tsc global salida 0 tras corrección de migración concurrente. Pendientes Android launcher, QuickAdd real y Maestro.

P2-05 · GLM entregó v13, presupuestos y objetivos por cuenta o moneda, equivalentes informativos y migración desde v12. Reportó Jest 324/324 antes de integrar widgets. Astra conectó getBudgetProgressCents al widget y alertas, filtró metas y presupuestos y añadió caso JPY/USD. Repetición dirigida 31/31, SQLite 46/46, tsc y ESLint globales salida 0. No hubo suite específica de notificaciones en esa ejecución. P7-01 y luego P7-02 asignadas a GLM en carril DB y notificaciones. Sin prueba de dispositivo todavía.

P5-01/P6-01 · Integrados diez archivos de GLM y acceso Previsión desde Inicio con alcance activo. Astra corrigió cobertura por fecha local y efecto de transferencias en saldo desde hoy, añadió dos regresiones y amplió configuración SQLite. Jest forecast health App.test.tsx 32/32, SQLite forecast 9/9, tsc y ESLint dirigido salida 0. Pendiente dispositivo. S-02 asignada evaluación de solo lectura.

S-02 · Evaluación de GLM revisada. Decisión D-09 documentada, implementación asignada en worktree separado a GLM, con propiedad de servicio nuevo, SettingsSheet y dependencias. La exportación del árbol principal sigue en texto plano hasta integración y validación de restore. D-10 resuelta para PDF local con API nativa una vez integrado P8-01.

P8-01 · Integrados ocho archivos y entrada de informe desde Inicio. Astra sustituyó tasa constante por fracción histórica, añadió metadatos de origen/destino, excluyó transferencias de los totales y corrigió fixtures USD→EUR. Jest reportCsv ReportSheet 23/23, SQLite reportCsv 5/5, lint dirigido salida 0. tsc global falló en pruebas de suscripciones, comunicado al responsable. P8-02 asignado a GLM con worktree independiente para PDF y archivos CSV nativos.

S-02 · Integración de backupEncryption, SettingsSheet y traducciones EN/ES conservando AccountsSheet real. Dependencias instaladas en principal. Astra exige aleatoriedad nativa, limpia campos al salir y bloquea pulsaciones durante el cifrado. Jest backupEncryption + App + i18n 6/6, backupEncryption SQLite 4/4, tsc global y ESLint dirigido salida 0. Incluye restauración en segunda base sintética, merge, rechazo por frase incorrecta o datos alterados y JSON legado. Entropía de Node simulando el módulo nativo en Jest. Falta validar en dispositivo.

P7-01/P7-02 · GLM entregó esquema v14 y backup v6, suscripciones e historial, sugerencias y notificaciones. Astra integró Home tras SUBSCRIPTIONS_UI apagado y sincronización en engine. Reconciliación con triggers de Notifee, canal Android, texto genérico, cancelación y reactivación. Jest subscriptions App i18n 40/40, SQLite subscriptions migration backup 34/34, tsc y lint --quiet salida 0. Maestro 09 corregido, no ejecutado. Detectados adb en D:/Android/Sdk, Maestro en C:/maestro y emulador de desarrollo 5582. Flujos 01–04 requieren instalación aislada por clearState.

Q-01 · Se recibió confirmación adicional del CSV en aislamiento. Preparado -PdocashE2E=true para empaquetar com.docash.e2e con metro.e2e.config.js y flags exclusivos de prueba. Las diez rutas Maestro apuntan al paquete separado, incluida 10_planning. Resolver Metro comprobado con Node y configuración sin errores ESLint. adb detectó solo com.docash instalado en emulator-5582. Pendientes compilación y ejecución tras integración PDF.

## Cierre de validación, correcciones de dispositivo y activación de flags · 2026-12-24

Base local `main` en `4f015e3`; sin commits, pushes ni publicaciones. Se preservaron los cambios y borrados locales previos.

- [x] P1-05 / Q-01 · APK release de pruebas `com.docash.e2e` (`gradlew :app:assembleRelease -PdocashE2E=true --offline --console=plain`, 2m16s) instalado en el AVD Android API 35 `emulator-5582`. Maestro completo sobre `com.docash.e2e` desde estado limpio: **10/10 flujos en 12m09s** (01_home 8s, 02_add_expense 27s, 03_settings_language 28s, 04_recurring 21s, 05_accounts_crud 1m50s, 06_account_selection_isolation 2m59s, 07_transfers 3m51s, 08_mono_account_regression 55s, 09_subscriptions_notifications 23s, 10_planning 47s). La app de desarrollo `com.docash` no recibió la release ni perdió datos; solo se instaló `com.docash.e2e`.
- Correcciones encontradas al validar en Android:
  - `EntrySheet`: `AccountPicker` y `CurrencyPicker` basados en `Modal` de React Native abrían una ventana Dialog vacía/invisible en Android y bloqueaban la selección de cuenta y de divisa FX. Se sustituyeron por `SheetScaffold` (`presentation="sheet"`, mismo patrón ya validado en `CategoryPickerModal`) conservando testID, roles, selección y cierre; ambos pickers solo se montan cuando su estado está abierto. Pruebas nuevas en `__tests__/CurrencyPicker.test.tsx` y `__tests__/EntrySheet.modalMount.test.tsx`; flujos 06 y 07 verifican la selección real.
  - Flujos Maestro 05–08: se retiró `hideKeyboard` porque en Android envía Back y cerraba la página de Ajustes/EntrySheet. En 06 y 07 se reabre Accounts para descartar el teclado entre cuentas y se espera a que `entry-account` muestre la cuenta cargada antes de abrir el selector.
  - `__tests__/EntrySheet.edit.test.tsx` declara explícitamente `ACCOUNTS_UI=false` para su caso legado de filtro MMKV obsoleto; el resto de la suite corre con los flags de producto activados.
  - D-09 rendimiento: PBKDF2-HMAC-SHA256 de 600.000 iteraciones en JS puro mantuvo el hilo JS al 100% más de 2 minutos en el AVD y no abría el share sheet. Se añadió el puente nativo `BackupCrypto` (Android `SecretKeyFactory` PBKDF2WithHmacSHA256 en API 26+, fallback JS en API<26; iOS CommonCrypto `CCKeyDerivationPBKDF`) con validación de clave de 32 bytes en TS. Se mantienen el sobre, AES-256-GCM, `PBKDF2_ITERATIONS=600000` y la lectura del formato cifrado. En el AVD la exportación cifrada abrió el share sheet con el sobre (`iterations:600000`). iOS y el descifrado nativo en dispositivo quedan pendientes de comprobar.
- Validaciones finales observadas en el árbol principal con flags de producto activados (`ACCOUNTS_UI=true`, `TRANSFERS_UI=true`, `SUBSCRIPTIONS_UI=true`, `MOCK_DATA=false`):
  - `npx tsc --noEmit --pretty false`: salida 0.
  - `npm run lint -- --quiet`: salida 0.
  - `npx jest --forceExit --runInBand --silent`: **64 suites, 440/440 pruebas**.
  - `npx jest --config jest.sqlite.config.js --runInBand --silent --forceExit`: **9 suites, 75/75 pruebas** (SQLite de Node, incluidas migraciones y backup).
  - Exportación nativa en el AVD: informe PDF y CSV abren el share sheet de Android (`ChooserActivityLauncher`); la copia cifrada también. Con `POST_NOTIFICATIONS` revocado, activar el toggle de suscripciones volvió a conceder el permiso (`granted=false→true`) y el flujo 09 pasó de nuevo.
  - `gradlew :app:assembleRelease --offline --console=plain` (producto, flags activados): BUILD SUCCESSFUL en 2m20s; `app-release.apk` con `package name='com.docash'`, 65.712.257 bytes. No se instaló sobre la app de desarrollo.
- Limitaciones abiertas (no bloquean las fichas cerradas): revisión manual/visual en dispositivo de widgets (launcher/QuickAdd), PIN/biometría y ciclo de vida; compilación y prueba iOS del módulo nativo de backup; SQLite y MMKV siguen sin cifrado propio (D-09); proveedor FX externo desactivado y pendiente de preservar el literal decimal (D-04); paginación completa de Movimientos y perfilado de render (R-08); D-07 (reemplazo, vista previa y resolución interactiva de conflictos de backup) sigue parcial.

## Rediseño Android (Material 3), fase 1 · 2026-12-25

- [x] Navegación Inicio · Movimientos · Plan · Análisis con botón «Anotar»; registro con teclado propio y categorías más usadas; lista completa de categorías con crear, quitar, deshacer y recuperar (esquema v15); 17 categorías precargadas nuevas; logo en Inicio, carga y bloqueo.
- Corregidos: texto negro del selector Gasto/Ingreso, botón «Ver resumen por categorías» sin acción, barra de estado ilegible en tema claro y prueba de `build-snapshot` fijada al 24-12-2026.
- Validado: tsc y ESLint sin errores, Jest en tres shards y SQLite completos. APK `com.docash.e2e` (release, x86_64) revisado a mano en AVD: alta de gasto, quitar categoría, tema claro/oscuro y es/en.
- Compilación en Windows: desde `Documents\Personal Files\…` falla `react-native-reanimated` por longitud de ruta (ninja `mkdir`); compila desde una copia en una ruta corta.
- Pendiente: ejecutar Maestro (04, 09 y 10 adaptados, 11 nuevo, sin ejecutar), revisar la pantalla de bloqueo en dispositivo e iOS, y rediseñar el contenido de Inicio, Plan y Análisis.
- Publicación 1.1.0 (versionCode 2): `app-release.apk` de producto (`com.docash`, arm64-v8a y x86_64, 65.746.173 bytes, firma `debug.keystore`). Instalado como actualización sobre la 1.0 en el AVD (sesión de solo lectura): abre sin errores. Jest 457 y SQLite 76 en verde.

## PWA y sincronización en la nube · 2026-12-25

- [x] PWA instalable y sin conexión (`npm run web:build`), con el mismo código de la app. Entrada y adaptadores en `web/`.
- [x] Backend en `cloud/`: entrada con Google, invitaciones, sincronización y borrado de cuenta.
- [x] Cliente en `src/cloud/`, página «Sincronizar en la nube» en Ajustes, y en la web descarga e importación de la copia como archivo.
- Validado: tsc y ESLint sin errores; Jest 479 y SQLite 95; Worker 10/10 con D1 local y Google simulado; recorrido en Chrome con dos navegadores (alta, sincronización en ambos sentidos, sin conexión, copia, PIN, CSV/PDF, claro/oscuro, móvil/escritorio).
- [x] Publicado en Cloudflare: D1 creada y migrada, Worker y PWA en línea, `SIGNING_KEY` puesta.
- [x] Credenciales de Google puestas y aceptadas; `/about`, `/privacy` y prueba de propiedad para Google publicadas.
- [x] Estilo de iPhone en la PWA (`src/theme/ios.web.ts`, `iosStyles.ts`) y aviso para instalarla a pantalla completa. Recorrido en WebKit a 402 × 874, claro y oscuro.
- [x] Nube en Android probada en emulador (API 36, APK release con R8) contra el Worker local y un Google simulado: entrada, vuelta por `docash://auth`, sincronización en ambos sentidos con la web y reinicio.
- Pendiente: revisar en un iPhone real los márgenes de la isla y la barra de inicio, reintentar la verificación de marca de Google, medir CPU, probar Safari/iOS y Firefox, y activar la nube en Android (`src/config/cloud.ts`) con un APK nuevo probado en dispositivo.

## Asistente conversacional · planificación

- Propuesta documentada en [ASSISTANT_ARCHITECTURE.md](ASSISTANT_ARCHITECTURE.md). Incluye tareas AI-01 a AI-05, cobertura de operaciones, reportes y recibos. Pendiente de asignación e implementación.

- AI-01 implementada detrás de `ASSISTANT_UI = false`: catálogo v1, ejecutor local y chat en Inicio, navegación, movimientos recientes y acceso a `ReportSheet`. Jest global pasó 72 suites y 509 pruebas, con aviso de cierre forzado de un worker. ESLint registró 0 errores y 85 advertencias. Tras corregir los mocks de la regresión de apertura y cierre desde Inicio, TypeScript y las 3 pruebas de `App.test.tsx` pasaron. Pendientes bloqueo, cambio de perfil, modo avión y revisión de temas y accesibilidad en Android, iOS y PWA para cerrar aceptación.
- Revisión de AI-01: los movimientos muestran signo o marcador y etiqueta localizada según su tipo. Sin cuentas para el informe, el chat permanece abierto y muestra un estado vacío localizado. TypeScript pasó, ESLint registró 0 errores y 86 advertencias, y Jest global pasó 72 suites y 511 pruebas con el aviso de cierre forzado de un worker. Validaciones en dispositivo y E2E agrupadas para la ronda final por decisión del usuario. AI-02 seguirá en el hilo original.

- AI-02 parcial: contrato v1, ruta autenticada y adaptador JSON con proveedor simulado. El test ahora genera su bundle en memoria. Cloud typecheck y 11 pruebas cloud pasaron. Pendientes cuotas, idempotencia, cliente y streaming. Flag apagado; dispositivo y E2E en la ronda final.

- AI-03 parcial: Inicio conecta el alta de gasto desde el asistente con EntrySheet, la revisión y el writer idempotente local de esquema v16. TypeScript, git diff --check y 49 pruebas en 10 suites dirigidas pasaron (Jest con --forceExit). Pendientes regresión integrada de alta/cancelación, edición, transferencias y validación de dispositivo/E2E en la ronda final. Flag apagado.

- AI-03: la regresión integrada en App.test.tsx verifica cero escrituras antes de confirmar y al cancelar, y un único gasto y recibo ante doble confirmación. Jest dirigido: 49 pruebas en 9 suites con cierre forzado.

- AI-03: edición de gasto ordinario desde el chat verificada con prueba integrada. Transferencias de misma moneda conectadas a revisión y commit atómico idempotente; Luna reportó 49 pruebas en 10 suites, prueba focalizada posterior 4/4, TypeScript y diff check. Jest requirió cierre forzado. AI-04 inicia con contrato de extracción sin activar flags.

## AI-04 · extracción de recibos (tramo Worker)

- Ruta `POST /api/assistant/receipt` protegida por sesión y por `ASSISTANT_ENABLED=true`; adjunto temporal en memoria, límites de 2 MiB y MIME JPEG/PNG/WebP. Exige consentimiento coincidente con modelo y versión de política, reserva cuota antes de llamar al proveedor OpenAI-compatible y valida la respuesta versionada como candidata de revisión. No registra gastos ni guarda/loguea imágenes.
- El mensaje de sistema trata el contenido del recibo como datos no confiables. Pruebas usan imagen sintética y proveedor simulado: entrada inválida, consentimiento ausente/incompatible y respuesta estructurada de revisión.
- Verificación ejecutada en `cloud/`: `npm run typecheck` correcto; suite completa `npm test -- --test-reporter=spec`, 18/18. Flag sigue apagado salvo configuración explícita. Sin proveedor real, dispositivo ni E2E.
- Cliente AI-04 implementado en `src/assistant/` y `AssistantSheet`: POST autenticado con consentimiento explícito y `AbortSignal`, validación cliente del contrato versionado, selección de archivo solo en PWA y recodificación JPEG en canvas (dimensión máxima 1800 px, máximo 2 MiB) sin conservar el archivo en estado persistente. Muestra campos extraídos y discrepancias; «Abrir editor» inicia EntrySheet para confirmación manual y no crea movimientos. Plataformas sin selector compatible explican el registro manual. Gateado por `ASSISTANT_CLOUD_UI=false`.
- Verificación de cliente: `npx tsc --noEmit` correcto; Jest focalizado `__tests__/assistant/cloudTransport.test.ts` y `AssistantSheet.test.tsx`, 9/9. No se ejecutaron E2E ni pruebas de dispositivo.

## AI-05 · catálogo de accesos (2026-12-25)

- AssistantSheet conecta accesos explícitos a Ajustes, selector de cuentas (solo con ACCOUNTS_UI), presupuestos, metas, recurrentes, Forecast y suscripciones (solo con su flag). Plan usa sus pestañas existentes; Ajustes, cuentas, suscripciones, informe y CSV/PDF reutilizan hojas actuales. No se añadió ejecución de escrituras a texto libre.
- TASK_BREAKDOWN incluye matriz que diferencia consultas, accesos a editores/vistas y confirmación/exportación explícita. Etiquetas nuevas cubiertas en inglés y español. Añadida regresión para cada callback de acceso.
- Jest `__tests__/assistant` pasó 63/63; AssistantSheet focalizado pasó 5/5 tras la regresión. `npx tsc --noEmit` terminó sin salida/diagnósticos. Lint encontró 1 error preexistente en `cloudTransport.test.ts` (import no usado), corregido; reejecución pendiente. No se ejecutó E2E, dispositivo ni se activaron flags.

- AI-05: acceso directo al calendario para una cuenta activa del ámbito actual, con regresión integrada en Inicio. TypeScript y diff check pasaron, Jest dirigido 70/70 en 12 suites con cierre forzado. Se detiene antes de dispositivo y E2E según indicación. Flags apagados.

## E2E Android del asistente

- APK release x86_64 de pruebas com.docash.e2e, Android API 36.1 (emulator-5554), Maestro 2.8.0. Build desde copia en ruta corta: BUILD SUCCESSFUL en 6m56s. Solo se instaló/limpió el paquete de pruebas.
- Pasaron en sus últimas ejecuciones: 12_assistant_expense (48 s, cancelación, alta confirmada, saldo y calendario), 01_home (9 s) y 02_add_expense (19 s). Se ajustaron selectores de categoría y acceso a Recurrentes. Pendientes los recorridos restantes, recibos con proveedor real, iOS y PWA. Los flags de producto siguen apagados.

- E2E Android adicional, mismo APK aislado y Maestro 2.8.0: 13_assistant_edit pasó en 1m22s (cancelar mantiene -12 USD, confirmar cambia a -18 USD). 14_assistant_transfer pasó en 1m20s (Cash a Assistant Savings, 30 USD, comisión 1,25 USD, cancelar revisión y volver a confirmar, registro visible en historial). Los primeros intentos de transferencia requirieron ajustar teclado y desplazamiento en Maestro. Flags de producto apagados.

- E2E PWA de recibos y reportes en Chromium local con build aislada y endpoint de recibos simulado. Verificado consentimiento previo, PNG sintético recodificado a JPEG, una solicitud, candidato QA Receipt Market y saldo de 0 USD hasta confirmar; después -12,34 USD. El importe requirió entrada manual en el editor. CSV descargado con 1234/-1234 en unidades menores y PDF válido con gasto y neto de 12,34 USD. Corregido el selector para adjuntar el input al DOM y resolver cancelación. TypeScript y diff check pasaron. No se probó proveedor real ni exportación con red desconectada.

- PWA, repetición tras corregir el traspaso del importe: recibo simulado de 1234 unidades menores USD abrió el editor en 12.34 sin teclear el importe. Saldo 0 antes de confirmar y -12.34 después. CSV y PDF descargados y verificados. Jest dirigido 15/15 con cierre forzado, TypeScript y diff check correctos.

## Habilitación del asistente local

- Android API 36.1, APK aislado com.docash.e2e: Maestro 15_assistant_lock pasó (1m01s), descarta el editor abierto al bloquear y no lo recupera tras ingresar el PIN. 12_assistant_expense pasó sin red activa y en modo avión (52s). El estado de conectividad se restauró.
- PWA Chromium: arrancó desde la caché con el servidor detenido, el asistente abrió con teclado, confirmó un gasto de USD 3,21 y descargó CSV/PDF con el importe correcto. Se verificó el contraste del acceso en ambos temas y en la build final que aparece el asistente local con la nube apagada.
- Jest global 556/556 en 80 suites con aviso por cierre de worker y --forceExit. TypeScript y diff check pasaron. ESLint 0 errores y 235 advertencias durante la revisión. Android release x86_64 y build PWA de producto compiladas; sin instalación sobre com.docash ni publicación.
- Activo en Android y PWA. iOS nativo queda apagado hasta validar en un entorno con Xcode. Las funciones que requieren IA en nube siguen apagadas.

- Nube: ruta autenticada /api/assistant/config enlaza proveedor, modelo y versión de consentimiento. El cliente consume esa configuración y muestra el proveedor en el consentimiento. Cerrar el selector durante la lectura impide un envío posterior si el chat se desmontó. 64 pruebas dirigidas de app y 19 de cloud pasaron, TypeScript de ambos correcto. Flags apagados.

- CI/CD: workflows independientes para docash-api y docash (PWA), mismo repo y mismo origen público mediante service binding. GLM-5.3-Flash configurado para OpenCode Console con el flujo y recibos apagados. El primer despliegue requiere instalar los secretos de sesión del backend antes de publicar el gateway.

- Validación CI/CD local: workflows YAML parseados, gateway 2/2, asistente 64/64, Cloud 19/19 en repetición (el primer intento tuvo ECONNRESET en cron local), TypeScript, build PWA y dos wrangler deploy --dry-run correctos. Sin publicar ni usar clave real.

- Puesta en marcha: D1 remota sin migraciones pendientes. Se desplegó docash-api (093a1789-6fd1-4d07-9367-04eb5683b011) como Worker interno, con IA y recibos apagados. La variable CLOUDFLARE_ACCOUNT_ID está configurada en GitHub. Pendientes credenciales OAuth y token de CI, el cambio del Worker público y la prueba con clave OpenCode Console.

- Se configuraron el secreto de CI en GitHub y las credenciales de Google, firma nueva y clave OpenCode en docash-api. Google reconoció el Client ID existente y el secreto nuevo en la prueba de credenciales (invalid_grant con código sintético e invalid_client con secreto de control). Se publicó el gateway PWA docash versión ad83ab80-8dda-4f76-8dc8-a232c59a4a2f. Smoke remoto: HTML y bundle 200, OAuth 302 con cookie HttpOnly y callback público esperado, ruta del asistente devuelve 401 sin sesión. OpenCode Console respondió 402 en el turno sintético, por lo que IA y recibos permanecen apagados. Workflows aún locales, sin commit ni push.

- Piloto de texto Go publicado: PWA 45192894-2965-4f84-a4eb-128f15fb15e8 y API 6221fead-79e2-44a0-a497-84830d28a927. GLM-5.3-Flash devolvió DOCASH_OK en la llamada sintética directa a Go. El Worker envía User-Agent Docash/1.2 e ID seudónimo por conversación/cuenta. La PWA pide consentimiento por mensaje. Límite de 40 llamadas/día UTC globales, 10 por cuenta en condiciones normales y 512 tokens de salida. Recibos y apps nativas excluidos del piloto. Worker 20/20, asistente 64/64, TypeScript y build PWA correctos. Smoke público comprobó bundle, privacidad es/en y 401 sin sesión. Queda el E2E de texto en PWA con una cuenta Google real.

- Revisión conversacional local: pantalla de chat en la PWA con atajos plegados, historial por perfil, reanudación y borrado, preguntas de seguimiento y propuestas que abren flujos confirmados. OpenCode Go devolvió JSON correcto para recibo sintético de 12,34 USD. Sin publicación en esta iteración. El historial no se sincroniza y la cobertura de herramientas y streaming queda por ampliar.

## 2026-12-25 · Chat del asistente: revisión visual y publicación

- Ajustes: barra de redacción (adjuntar, texto, enviar), casillas visibles, burbujas por autor, seguimiento del último mensaje, botón flotante de acceso y márgenes en la confirmación del gasto.
- Verificado en Chromium (390×844) con API simulada: aclaración de moneda, propuesta, recibo, editor relleno, saldo sin cambios hasta confirmar, confirmación (−$12,34), lista de hilos y tema claro.
- Jest 560/560, `tsc` (app y Worker), pruebas del Worker 20/20 y gateway 2/2.
- Desplegado: `docash-api` (10dfc587) con recibos activados y PWA `docash` (3c17139a).
- Pendiente: recorrido con cuenta Google real y proveedor real en producción; botón flotante sin validar en Android; sincronización de hilos, streaming y cobertura completa de acciones de la app. Cambios sin commit ni push.

## 2026-12-25 · 1.3.0: 429 del asistente

- Causa: cualquier fallo del proveedor cobraba 100 créditos (todo el día); los turnos siguientes daban 429. Corregido, con reintegro único y registro de la causa del fallo.
- Pendiente: identificar en los registros del Worker qué falló en el primer turno.

## 2026-12-25 · 1.3.1: la IA no llegaba al proveedor

- Causa: workerd rechaza `redirect: 'error'`; texto y recibos devolvían 500 en producción. Ahora `manual`, con prueba dentro de workerd (`cloud/test/runtime.test.mjs`).
- El borrador de texto pide `amountMinor` en céntimos (antes 250 salía como 2,50).
- Verificado contra OpenCode Go con datos sintéticos: texto y recibo 200.

## 2026-12-25 · Diseño de chat y consentimiento único

- Barra fija con conversaciones y chat nuevo, historial en panel lateral y campo de texto fijo con clip para recibos (PWA).
- El consentimiento se pide la primera vez y la decisión queda guardada; se revoca desde el panel.
- Corregido: la conversación no bajaba al último mensaje.
- Verificado en navegador a 390×844 con servidor simulado (claro y oscuro). Sin validar en Android ni en producción. Sin commit ni publicación.

## 2026-12-25 · Docash Plus y personalidades

- La IA pasa a ser Docash Plus, solo para cuentas invitadas (`plus_access`, migración 0002).
- Seis personalidades predefinidas y una descrita por el usuario; avatar DiceBear Lorelei con cinco emociones y animaciones.
- Verificado en navegador a 390×844 con servidor simulado. Sin probar con el proveedor real (tono, emoción y diseño del avatar), ni en Android ni en producción. Sin commit ni publicación.
- Pendiente al publicar: invitar las cuentas (`cd cloud && npm run plus -- add correo`).
- Cada asistente tiene nombre (predefinido y editable; obligatorio al describir uno propio). El título del chat lo muestra y la IA lo usa al hablar y al diseñar el avatar.
- Docash Plus en Android y widget del agente: planificados en `DOCASH_PLUS_ANDROID.md`, a la espera de un requisito previo.

## 2026-12-25 · Docash Plus en Android y notificaciones (fases 1 y 2)

- Docash Plus (chat, consentimiento, personalidades y avatar) activado en Android; el Worker acepta sesiones de la app. Android ahora apunta a la API de producción, lo que habilita allí inicio de sesión y sincronización. Recibos: siguen solo en la web.
- Recordatorio básico para todos si hoy no hay gastos (20:00 local, ajustable); en Android activado por defecto en instalaciones nuevas.
- Recordatorios del agente: conversación de configuración, propuesta, confirmación y borrado en Notificaciones. Android los programa en el teléfono (14 días vista); la PWA usa Web Push (cron cada 5 min, migración 0003).
- Idioma: la IA responde en el idioma del último mensaje; los textos de la app y de los avisos siguen el idioma de la app. Placeholder con el nombre del agente.
- Corregidos: `structuredClone` no existe en Hermes (los avatares rompían Android); los avisos antiguos no declaraban canal de Android; `requestPermission` simultáneo podía no responder.
- Verificado en emulador (API 36, `com.docash.e2e`, IA simulada): consentimiento, avatares, configuración, aviso recibido con nombre y avatar, alarmas exactas, español e inglés.
- Sin probar: proveedor real, Web Push en un navegador real (solo pruebas de cifrado y servidor), inicio de sesión de Android contra producción, iPhone. Sin commit ni publicación.
- Al publicar: generar claves VAPID (`node cloud/scripts/vapid.mjs`) y guardarlas como secretos; invitar cuentas a Plus.
- Pendiente: memoria del agente (fase 3), widget del agente.

- Idioma inicial según el dispositivo (español o inglés) y cuenta inicial "Efectivo" en español; quien ya tenía la app conserva su idioma. Verificado en emulador con es-DO.
- Push remoto en Android (opción A, implementado en local): los recordatorios siguen en el teléfono; el servidor escribe y envía por FCM como máximo un mensaje al día por persona (migración 0004, Web Push en la PWA). Secreto `FCM_SERVICE_ACCOUNT` ya cargado en `docash-api`.
- Verificado en emulador (API 36, servidor simulado, FCM real): registro del token, propuesta y activación del mensaje, y entrega con nombre y avatar del agente en segundo plano y con el proceso cerrado.
- Sin probar: envío desde el Worker desplegado (cron y proveedor real), teléfono físico, build release.

## 1.4.0 (2026-12-25)

- Onboarding: bienvenida en la primera apertura y presentación de Docash Plus la primera vez que la cuenta lo tiene. El permiso de notificaciones espera a que termine la bienvenida.
- Sin cuota diaria de IA (`ASSISTANT_DAILY_LIMITS=off`) y varios mensajes del agente al día.
- Compactación: a partir de 40 mensajes sin resumir (o 30.000 caracteres) se resume lo antiguo y se envían los 16 recientes tal cual; hasta 200 mensajes guardados por conversación.
- Sin probar contra producción: proveedor real (incluida la calidad de los resúmenes), Web Push en navegador, teléfono físico, build release.

## 1.4.1: ajustes de la PWA en iPhone (2026-12-26)

- Botón de chat por encima de la barra flotante; la app se ajusta al hueco visible con el teclado abierto; franja opaca superior contra el difuminado de iOS 26+.
- Onboarding rediseñado: logo, avatares y animaciones (se muestra una vez más a quien vio el anterior).
- Onboarding comprobado en Edge sin interfaz. Los tres arreglos de iOS no están probados en un iPhone.

## PWA en iPhone: cabecera, teclado y fecha (2026-12-26)

- La franja superior cubre solo el área segura; antes tapaba 12 px de los botones de la cabecera.
- El teclado se detecta contra el alto sin teclado (no `innerHeight`) y `#root` sigue la vista visible.
- El campo de fecha ya no toma el foco al montarse en iOS (abría el calendario solo).
- Al escribir la nota o la tasa se oculta el teclado numérico propio.
- Verificado con Jest 581/581, tsc, eslint, build web y un iPhone simulado en Edge. Falta confirmarlo en un iPhone real.

## PWA en iPhone: movimiento y blur (2026-12-26)

- La app se encoge al enfocar un campo, antes de que iOS la empuje: sin rebote al abrir el teclado.
- En la web de iPhone la entrada de páginas es CSS (GPU). El registro y el chat suben sobre Inicio, que sigue montado; el resto entra con desplazamiento corto y fundido.
- La franja superior vuelve a cubrir 12 px más que el área segura y el contenido empieza debajo.
- Jest 581/581, tsc, eslint, build web e iPhone simulado. Pendiente confirmar fluidez y blur en un iPhone real.
- Las páginas de iPhone también animan el cierre (`pageExit.web.ts`), con cualquier forma de cerrar.

## Android: toques tras hacer scroll y transiciones (2026-12-26)

- Corregido: tras hacer scroll, un toque con el dedo algo movido no abría nada. Ocurría con una vista de Reanimated alrededor de la lista (páginas) o dentro de ella (avatar).
- Páginas, pestañas, subpáginas de Ajustes y avatar usan la animación de React Native; el cierre de página usa `exiting` de Reanimated.
- Reproducido y verificado en emulador (cuatro combinaciones de scroll y movimiento del dedo). Jest 581/581. Sin probar en teléfono físico ni en build de release.

## Botón del asistente arrastrable (2026-12-26)

- El botón se arrastra y recuerda su sitio; muestra la cara del asistente elegido.
- Comprobado en la web con un navegador sin ventana. Sin comprobar en Android.

## Interfaz según el diseño (2026-12-26)

- Implementadas las pantallas de `design/` en Android y en el estilo iPhone: Inicio sin carrusel, Movimientos, Plan, Análisis, registro, categorías, cuentas, transferencias, Ajustes, seguridad, datos, rachas y widgets. Piezas comunes en `src/ui/components/kit.tsx`.
- Importes: separador de millares siempre y símbolo de divisa completo (`US$` en español).
- Verificado: TypeScript sin errores, ESLint sin errores, Jest 92 suites y 610 pruebas, y recorrido visual de la web en los dos estilos con datos de ejemplo.
- Sin probar en teléfono físico. La verificación nativa en emulador se anota aparte.

## Modelo de respaldo del asistente (2026-12-26)

- Rama `feat/assistant-fallback`. `ASSISTANT_FALLBACK_MODEL`, nuevo consentimiento (`chat-training-v4`) y políticas en español e inglés.
- Sin desplegar. Sin probar el modelo de respaldo con las instrucciones reales del asistente.

## Home: cursor y previsión coincidente con Análisis (2026-12-26)

- Eliminada la guía fija de «Hoy» que se superponía a la guía del punto arrastrado. El cursor usa una sola línea y mueve el punto azul existente.
- Home consume la serie `scheduledSeries` de `summarizeForecast` y su `scheduledEndBalanceCents`, que corresponden al saldo con movimientos reales y programados. Así el total del enlace y cada punto del gráfico coinciden con el titular de Análisis. La estimación histórica sigue visible dentro del desglose de Análisis.
- Comprobación del CSV adjunto: 90 filas, una cuenta Cash/USD; ingresos $13,725, gastos $3,937 y saldo neto $9,788. El rango desde la primera fecha (2 oct) hasta el inicio del 26 dic da 85 días de cobertura. Con las ocurrencias mostradas (4 salarios × $440 y vivienda −$900), Análisis calcula $9,788 + $1,760 − $900 = $10,648. Home antes mostraba además +$2,594.40 de estimación histórica; por eso llegaba a $13,242.40. Los movimientos recurrentes no están en el CSV; se tomaron de las etiquetas visibles de las capturas.
- Integrada `origin/main` de 1.5.2; se conservaron las mejoras de burbuja/transiciones junto con el arrastre y la previsión coincidente.
- Regresión en `__tests__/App.test.tsx`: compara el total Home con el titular de Análisis en presencia de historial y regla recurrente. Jest: 92 suites, 611 pruebas. `npx tsc --noEmit` sin errores; `npm run lint` con 0 errores y 444 avisos.
- Versión 1.5.3 (`versionCode 12`): `android\\gradlew.bat :app:assembleRelease --offline --console=plain` terminó en BUILD SUCCESSFUL (3m47s). APK release en `android/app/build/outputs/apk/release/app-release.apk`, SHA-256 `0469C46A029F0CE044597CA603E8185FB180816F09B96C323E7B52DCAAB0D5B7`. No se ejecutó Maestro/E2E.

## Movimiento: burbuja y transiciones (2026-12-26)

- Burbuja del asistente como las «chat heads»: sigue el dedo, crece al arrastrar, se lanza con impulso y rebota contra el borde. El salto al soltar venía de recolocarla de golpe.
- iPhone: pestañas sin animación; avanzar entra por la derecha y lo de abajo se aparta 30 %; lo que se cierra con X sube desde abajo. Ajustes queda debajo de sus subpáginas.
- Android: pestañas con «fade through» de Material 3, aplicado antes de pintar (era el parpadeo). Las páginas no cambian.
- Verificado: TypeScript, ESLint sin errores, Jest 92 suites y 610 pruebas, y capturas a mitad de animación en la web. Sin probar en teléfono ni en emulador Android.

## Gesto atrás en iPhone (2026-12-26)

- En las pestañas, deslizar hacia atrás ya no hace nada (antes volvía a Inicio). En las pantallas abiertas sigue cerrando.
- La web ya no deja una entrada de historial al cerrar con la X, y el orden de pantallas apiladas no cambia al redibujar.
- Verificado: TypeScript, Jest 92 suites y 610 pruebas, e historial del navegador comprobado sin ventana. Sin probar en iPhone.

## AI-06 a AI-09 · Implementación

Integrados en feat/assistant-ai06-09 con 30 escenarios sintéticos. Jest completa 90 suites/679 pruebas; TypeScript, web y Android correctos. Cloud 43/43 en una ejecución previa y pruebas assistant 7/7. Dos ejecuciones posteriores fallaron por ECONNRESET en enrollment Android remoto. No verificados entrega física ni PWA autenticada. PR pendiente de publicar.
## Agente con memoria y acciones · 2026-12-26

- Rama `feat/agent` (worktree `Docash-plan`), sin commit ni publicación. Detalle por ficha en `ASSISTANT_INTELLIGENCE.md`.
- Esquema 17 (conversaciones, mensajes, memoria, valoraciones) y migración D1 0005. Al publicar: Worker y PWA juntos; las apps con esquema anterior reciben 426 al sincronizar.
