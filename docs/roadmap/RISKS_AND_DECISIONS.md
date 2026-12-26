# Riesgos y decisiones

| ID | Riesgo/decisión | Impacto | Estado/acción |
|---|---|---|---|
| R-01 | Cambios P0 presentes pero no probados; árbol dirty | Alto | Resolver G0 sin descartar diff local; capturar base y evidencia |
| R-02 | Cruce de divisas y sumas nominales | Alto | Bloquear multi-currency UI hasta fijar contratos D-01..06 |
| R-03 | Migración/backup no incluye nuevas tablas/columnas | Alto | Checklist schema-model-migration-backup-fixture y restore |
| R-04 | Índice único falla por datos heredados / setup traga error | Alto | Investigar duplicados y error observable antes de afirmar idempotencia |
| R-05 | Cambio de zonas/DST altera recurrencias/calendario | Alto | Definir fecha programada local vs instante; pruebas zona |
| R-06 | Merge backup ignora IDs existentes y preferencias aplicadas al final | Medio | UX declara semántica; pruebas import parcial y coherencia |
| R-07 | SQL raw divergente de Loki/SQLite | Alto | Prueba SQLite, revisar soft-delete/operaciones batch y fallback |
| R-08 | Volumen de movimientos y render | Medio | Paginación y profiling; evitar fetch full-table |
| R-09 | Keychain/SQLite encryption no evaluado | Alto | Threat model y decisión antes de prometer cifrado |
| R-10 | Alcance de suscripciones no definido | Medio | Diferenciar subscription, recurring rule y transacción real |
| R-11 | iOS soportado pero widgets son Android | Medio | Mantener alcance plataforma explícito; no prometer widget iOS |
| D-01 | Fuente de moneda contable | Aprobada por el usuario | La moneda de la cuenta es la moneda nativa del movimiento y se copia/congela al crear (`currency_code`). La moneda base de usuario y la preferencia de visualización quedan separadas y nunca reescriben importes históricos. Legado: todas las cuentas son USD; backfill determinista desde la cuenta. Solo columnas aditivas; sin conversión automática de datos. |
| D-02 | Precisión | Aprobada por el usuario | Registro estático ISO 4217 con escala de unidad menor (USD/EUR 2, JPY 0, KWD 3). Cada registro monetario persiste `currency_code` y `currency_scale` como snapshot; la entrada rechaza más decimales que la escala y nunca asume 2. Legado USD: escala 2. Sin tabla de divisas ni dependencia nueva. |
| D-03 | Precisión de tasa | Aprobada por el usuario | Tasa como fracción racional canónica `rate_num`/`rate_den` (enteros seguros positivos, reducidos); nunca float para dinero ni tasas persistidas. Conversión con BigInt intermedio, redondeo half-away-from-zero a la unidad menor destino; resultado debe ser entero seguro o se rechaza. Proveedor: solo strings decimales validados. |
| D-04 | Provider/frescura FX | Aprobada por el usuario | Offline-first: entrada manual siempre disponible; caché por par con tasa, proveedor y `fetched_at`; fresco 24 h, stale etiquetado y exige confirmación explícita para conversiones nuevas; snapshots históricos inmunes. Proveedor externo opcional y apagado por defecto, timeout 5 s, validación estricta de códigos/tasa/timestamp, sin enviar saldos ni notas; fallo conserva caché previa. Sin dependencia ni endpoint activado ahora. |
| D-05 | Edición de transacción convertida | Aprobada por el usuario | Snapshot de conversión inmutable: importes origen/destino, monedas, tasa, instante, método y redondeo. Editar nota/categoría/ fecha no lo recalcula. Cambiar importe, cuenta/moneda o tasa exige reconfirmación explícita mostrando antes/después y registra una fila append-only de auditoría en el mismo writer; nunca recalcula en silencio. |
| D-06 | Transferencia entre divisas | Aprobada por el usuario | Dos patas, cada una en la moneda de su cuenta; la ficha guarda importe/divisa origen y destino, tasa origen→destino, fee en divisa origen (mínimo; otra divisa será aditiva), instante/método/redondeo. El importe destino calculado con redondeo D-03 es autoritativo y no debe cerrar por inversa; sin ganancia/pérdida FX en P2. Escritura atómica; edición/borrado con reconfirmación si cambia lo monetario. Legado same-currency: tasa 1/1 y fee existente. |
| D-07 | Backup merge vs replace | Parcial | Implementación actual parece merge por ID; definir modo, preview y conflicto |
| D-08 | Archivo y borrado de cuentas | Aprobada por el usuario | Conservar saldo e historial, permitir recuperar, pausar recurrentes previa confirmación, impedir borrar con movimientos o referencias e impedir archivar la última activa. |
| D-09 | Cifrado | Decidida | Backup cifrado con frase portable. Ver alcance y recuperación al final. |
| D-10 | PDF | Decidida | Tras CSV, usar PDF nativo local y paginado con Android PdfDocument e iOS UIGraphicsPDFRenderer. Sin dependencia externa ni red. |
| D-11 | Ámbito presupuestos/objetivos | Resuelta por delegación | Cuenta concreta o consolidado por moneda. Importes en moneda de cuenta, sin reconversión del progreso al actualizar tasas. Legado consolidado USD. |
| D-12 | Sistema de agentes/ramas | Acordado | Worktree aislado y path ownership; sin edición incompatible |

## Seguimiento G0 · 2026-12-24

- R-01, R-03 y R-06 · Se mantiene el merge existente de v2/v3. Se ignoran IDs conocidos y ocurrencias ya materializadas. Se rechazan importes inseguros, referencias inválidas y transferencias incoherentes antes del batch. Las preferencias MMKV se aplican tras confirmar la base y quedan fuera de la transacción SQLite. D-07 sigue abierta para reemplazo, vista previa y resolución interactiva de conflictos.
- R-04 · Índice obligatorio al crear, migrar o abrir una v9 previa. Un conflicto detiene el inicio de recurrentes y Home informa del error. No se purgan duplicados heredados. La recuperación de caché depende del comportamiento de prepareUpdate en WatermelonDB 0.28. Revalidar con cada actualización.
- R-05 y R-07 · Flujo por date_key local guardada, intervalos de instantes semiabiertos para el resto. La consulta de metas conserva el plazo histórico inclusivo. El adapter SQLite propaga errores de agregación y rechaza sumas fuera del rango entero seguro. El harness SQLite de pruebas es opcional y no añade dependencias al paquete.
- R-08 · Límite de 100 filas en la consulta de Home y métricas agregadas. La paginación completa de Movimientos y el perfilado de render en dispositivo siguen pendientes.
- D-08 · Antecedente previo a la aprobación. Antes de P1-01 debe acordarse el efecto de archivar sobre selección, histórico y reglas activas, así como la recuperación y el borrado de cuentas referenciadas. Hoy deleteAccount comprueba movimientos fuera del writer y no consulta reglas. No habilitar ese flujo desde UI.

- P1-01 · D-08 requiere conservar una cuenta activa también cuando se borra una cuenta vacía. Contar todas las cuentas incluye las archivadas y puede dejar el registro sin destino. Corrección asignada a Luna. Recuperar la cuenta conserva las reglas pausadas hasta reanudación explícita sin cobros retroactivos.

- P1-01 · Corrección revisada por lectura. El writer de borrado protege la última activa y los de movimientos, recurrentes y transferencias rechazan cuentas archivadas. Queda confirmar las regresiones en la ejecución final.

- P1-02 · El filtro de navegación puede volver a la primera cuenta activa. Una operación en curso debe conservar el destino mostrado y pedir una nueva elección si deja de ser válido. Las respuestas tardías no deben sobrescribir una selección posterior.

- P1-03 · En edición se mantienen las cuentas de origen y destino. La comisión se descuenta en origen. Borrar dos veces debe ser inocuo si ya no hay grupo ni patas visibles, pero una pareja incompleta debe seguir dando error. Verificación automática diferida.

- P1-04 · Saldos individuales seguros pueden superar juntos el límite de enteros de JavaScript. Rechazar sumas inseguras en Home y widget. Un filtro Total por moneda no es un ID contable y no debe redirigir un registro a otra divisa.

- P1-05 · Para validar las rutas ocultas se requiere una configuración de prueba aislada y datos sintéticos. Mantener flags de producto apagados. P2-01 requiere aprobar D-01 a D-06 antes de migrar importes o registrar cotizaciones.

- P1-05 · Los escenarios 06 y 07 presuponen USD. Usar entorno efímero con datos sintéticos. El flujo 08 puede dejar la nota de prueba en el historial de notas recientes aunque se borre el movimiento.

## D-01..D-06 y P2-01 · contrato monetario provisional · 2026-12-24

Alcance y autoridad: propuesta documental preparada por el coordinador OpenCode bajo delegación expresa del usuario para avanzar el roadmap sin esperar. No es aprobación del usuario ni cierre de G2. Las decisiones D-01..D-06 quedan en estado provisional, sujetas a revisión (Astra disponible para revisión). Se eligen opciones mínimas, offline, con columnas aditivas y sin transformar datos existentes; cualquier implementación de P2-01 requiere revisión previa y podrá revertirse ignorando las columnas nuevas antes de activar UI FX. P2-01 en código (schema/migración/backfill/backup) no se inicia en esta tanda; P2-02..P2-05 permanecen bloqueadas hasta revisar este contrato.

Contrato propuesto:

- **D-01 Moneda contable.** La moneda nativa de la cuenta es la del movimiento; cada transacción congela `currency_code` al crearse y una edición monetaria no cambia la cuenta/moneda sin reconfirmación (D-05). La moneda base de usuario (`users.base_currency`) y la preferencia de visualización (`useSettings.currency`) no modifican importes persistidos. El legado se resuelve de forma determinista: todas las cuentas P1 son USD y cada movimiento hereda la moneda de su cuenta.
- **D-02 Escala.** Metadatos ISO 4217 estáticos en código, con escala por divisa; `currency_scale` se persiste junto a `currency_code` en cada registro monetario para inmutabilidad histórica. `toCents`/formato pasan a recibir la escala; rechazan decimales sobrantes en entrada en lugar de redondear. Legado: USD escala 2.
- **D-03 Tasas y redondeo.** La tasa se guarda como `rate_num`/`rate_den` reducidos (enteros seguros positivos). El cálculo usa BigInt y redondea half-away-from-zero al entero menor destino; si el resultado excede `Number.MAX_SAFE_INTEGER` se rechaza. No se persisten floats. Las tasas de proveedor se leen como string decimal y se normalizan a la fracción canónica.
- **D-04 FX offline.** La entrada manual de tasa es el camino base y no depende de red. La caché guarda par, tasa, proveedor y `fetched_at`; se considera fresca 24 h. Una tasa stale se muestra como tal y solo puede usarse en una conversión nueva tras confirmación explícita; un snapshot histórico nunca se recalcula. Cualquier proveedor externo queda opcional y desactivado por defecto hasta evaluar endpoint/licencia/cuota; timeout 5 s, validación estricta de códigos, tasa positiva y timestamp, sin enviar saldos ni notas, y un fallo no borra caché válida. No se añade dependencia ni llamada de red en esta tarea.
- **D-05 Edición convertida.** El snapshot de conversión (importes origen/destino, monedas, tasa, instante, método, redondeo) es inmutable ante edición de nota, categoría o fecha. Si cambia importe, cuenta/moneda o tasa, se muestra antes/después y se exige confirmación explícita; el writer actualiza el snapshot y añade una fila append-only a `transaction_fx_edits` en la misma operación atómica. Sin edición silenciosa.
- **D-06 Transferencia FX.** La ficha de transferencia conserva importe/divisa origen y destino, tasa origen→destino, fee en divisa origen (otra divisa de fee sería una ampliación aditiva), instante, método y redondeo. El importe destino redondeado según D-03 es autoritativo; no se exige que la inversa cierre exactamente. Cada pata mueve solo su cuenta/divisa; no se registra ganancia/pérdida FX en P2. Escritura/edición/borrado atómicos; cambio monetario con reconfirmación y auditoría. Transferencias same-currency legadas se backfillean con tasa 1/1 y su fee actual.

P2-01 diseño mínimo previsto (no implementado): schema v10 aditivo con `currency_code`/`currency_scale` en `transactions` (y metadatos de escala en `accounts` si se requiere snapshot), campos FX en `transfers` y tabla append-only `transaction_fx_edits`; backfill por lotes determinista desde `accounts.currency` y tasa 1/1 para patas same-currency, sin inferir conversiones históricas inexistentes. Backup v3 debe exportar los campos nuevos y aceptar v2/v3 antiguos rellenando defaults deterministas; fixture de migración v9→v10 en Loki y SQLite, roundtrip de backup, límites de redondeo/overflow, inmutabilidad de snapshot y atomicidad de transferencia quedan como pruebas obligatorias antes de habilitar UI FX. D-11 (ámbito/divisa de presupuestos y objetivos) sigue pendiente y no se decide aquí.

## Revisión estática S-01/S-02/W-01 y FX · 2026-12-24

- **R-12 · PIN y almacenamiento de acceso (Alto).** `pin.ts` usa hash djb2 no criptográfico, sal `Math.random`, PIN de 4 dígitos en MMKV plano y sin rate limit/lockout; `verifyPin` no es tiempo constante. No hay cifrado de datos en reposo. Mitigación funcional posible sin D-09; no promete resistencia a root/offline brute force.
- **R-13 · Ciclo de vida del bloqueo (Alto).** `App.tsx` no rebloquea en background/foreground; deep link `docash://add` se encola aunque esté bloqueado. Requiere corrección S-01 y prueba de ciclo de vida; pendiente revisión manual Android/iOS.
- **R-14 · Datos sensibles en claro (Alto).** SQLite sin cifrar, MMKV sin `encryptionKey`, snapshot de widget y backup exportado en JSON plano con finanzas/notas. D-09 sigue pendiente; sin decisión explícita no se implementa cifrado ni gestión de claves. S-02 no puede cerrarse.
- **R-15 · Privacidad del widget (Medio).** `showBalance=false` solo oculta el texto del saldo en `BalanceCard`/`QuickAddWidget`; `balanceCents`, `notes`, presupuestos, metas y flujo permanecen en MMKV y otras tarjetas los muestran. W-01 debe redactar el snapshot y validar en dispositivo, no solo la tarjeta de saldo.
- **R-16 · Estado FX parcial y contradictorio (Alto).** El árbol ya tiene schema v10, backup v4, migración, auditoría y `src/services/fxRates.ts`, pero `src/utils/fx.ts` es un stub 1:1, el fetch existente usa 8 s y float, y no hay evidencia de pruebas. D-01..D-06 siguen provisionales y G2 abierto. No tratar P2-01/P2-02 como implementados ni activar UI FX.
- **R-17 · Backup/actualización y rollback FX (Alto).** v9→v10 y backup v4 son aditivos, pero la validación actual no comprueba tasas/escalas/snapshots FX coherentes y el rollback no debe eliminar columnas/datos. Mantener un único owner para schema/migrations/backup y exigir backup v4 validado antes de cualquier reversión; pruebas Loki/SQLite pendientes de ejecución.

## Resolución vigente de P2-01

El usuario aprobó expresamente D-01 a D-06 y la ejecución del roadmap. Esta decisión sustituye las notas provisionales anteriores. La aprobación de diseño no acredita G2. Se requiere verificar migración y restauración antes de integrar la captura FX. El formato de salida implementado es v4 y debe admitir lectura de v2 y v3.

D-04 · El adaptador recibido convierte números JSON ya redondeados a texto. Una tasa numérica del proveedor puede perder precisión antes del cálculo racional. Mantener proveedor desactivado hasta preservar el literal decimal o rechazar ese formato. La entrada manual sigue disponible sin red.

R-03 · Al borrar movimientos auditados hay que conservar la trazabilidad y permitir restaurar la copia sin resucitar movimientos ni admitir referencias arbitrarias. Añadir regresión editar, borrar, exportar y restaurar. D-06 requiere permitir seleccionar monedas de cuenta distintas sin redenominar cuentas existentes.


D-11 · En P2-05 se conserva el gasto o ingreso contabilizado en la moneda de la cuenta al registrar cada operación. El consolidado agrupa únicamente cuentas de igual moneda e incluye su historial archivado. La presentación en otra divisa señala el equivalente y antigüedad de tasa sin cambiar el porcentaje de progreso. Una tasa ausente oculta el equivalente. Los presupuestos excluyen transferencias. Las metas de ahorro evitan contar como ingreso una transferencia interna. El alcance histórico por defecto corresponde al consolidado USD de P1.

P4-01 · La agenda se abre en Recurrentes por cuenta activa para identificar la moneda y evitar sumar divisas. Revisar navegación en Android y deduplicación cuando se edite la fecha de una ocurrencia fuera de su mes previsto.

S-01 · Astra excluyó la migración a otro hash casero propuesta por el agente. Se mantiene el formato de PIN existente hasta disponer de una alternativa segura con recuperación validada. Bloqueo progresivo limitado a 16 minutos para evitar bloqueos indefinidos. El control de acceso de pantalla no cifra los datos almacenados. D-09 sigue abierta.

R-03 · En v12 el borrado de movimientos auditados marca la auditoría en el mismo batch. Se exige referencia viva salvo marca de borrado. Migración y backup v5 pasaron en SQLite de Node. D-06 pendiente de comprobar en Android la presentación de símbolos ambiguos y confirmaciones de tasas vencidas.

P3 · El filtro consolidado se expande a IDs activos de la moneda seleccionada antes de abrir Estadísticas. Sin cuentas se inhabilita el acceso. Pendiente comprobar dimensiones y etiquetas de los gráficos Skia en Android.

W-01 · El PIN fuerza ocultar importes aunque la preferencia sea visible. La caché se borra al cambiar cualquiera de las dos preferencias. El refresco visual del launcher depende de Android y queda pendiente comprobarlo en dispositivo.

D-11 · Las metas calculan ahorro de ingresos menos gastos. Se excluyen ambas patas de transferencia y por tanto la comisión integrada en origen, que sí reduce el saldo contable. Los avisos de presupuesto usan ID del presupuesto e inicio de su ventana. Verificar en dispositivo los cambios de periodo y las alertas con varios alcances.

P5/P6 · Transferencias alteran el saldo previsto por sus patas firmadas, sin computar ingresos ni gastos. En consolidado de ambas cuentas queda la comisión. Cobertura por fechas locales, salud v1 exige 14 días y dos componentes. Los resultados son estimaciones sin escrituras en el libro.

D-09 · Decisión de implementación por delegación. Proteger el JSON exportado frente a lectura o alteración en tránsito o en almacenamiento compartido mediante AES-256-GCM y PBKDF2-HMAC-SHA256 con frase independiente del PIN. No depender del Keychain del dispositivo para restaurar. Conservar importación de JSON legado. Rotar exportando con frase nueva y retirando manualmente copias anteriores. Ante pérdida, restaurar en instalación limpia con la copia y frase guardadas por separado. Sin frase no se puede recuperar una copia cifrada. Probar con segunda BD sintética sin eliminar datos reales. SQLite y MMKV continúan sin cifrado propio. El adaptador actual carece de opción SQLCipher y la migración de claves locales exige recuperación probada. El bloqueo de pantalla no protege frente a acceso a los archivos.
Dependencias justificadas para S-02: @noble/ciphers 1.3.0 y @noble/hashes 1.8.0 para algoritmos establecidos sin implementación criptográfica propia, react-native-get-random-values 1.11.0 para aleatoriedad nativa en RN 0.76. Validar compatibilidad Hermes, latencia y tamaño del mensaje compartido en Android antes de cerrar.


P8-01 · Share.share actualmente envía contenido CSV como texto. No equivale a guardar un archivo. P8-02 debe integrar entrega nativa y comprobar salida en dispositivo. El informe contiene datos financieros legibles y no es una copia de recuperación.

D-09 · La app invoca RNGetRandomValues nativo directamente para excluir el fallback de depuración. Requiere recompilar la app. Copia cifrada compartida como texto, comprobar límites de tamaño, latencia y restauración en dispositivo. Las copias anteriores en claro siguen siendo sensibles.

P7-02 · El sistema operativo es la referencia para avisos pendientes. Las pruebas simulan Notifee. Falta verificar permisos y visibilidad en dispositivo, incluida reprogramación tras cambio de zona y reinicio. El texto no contiene importe ni nombre de suscripción.

Q-01 · Los flujos 01 a 04 usan clearState. Ejecutar solo sobre com.docash.e2e y verificar el identificador del APK antes de instalar para conservar la base de desarrollo. No cambiar los flags de producto.

## Validación final y decisiones de cierre · 2026-12-24

- **RN Modal dentro de EntrySheet (Alto, resuelto).** En Android, `AccountPicker` y `CurrencyPicker` basados en `Modal` de React Native abrían una ventana Dialog vacía/invisible y bloqueaban el flujo. `CategoryPickerModal`/`SheetScaffold` sí funciona dentro de EntrySheet y Home. Decisión: ambos pickers usan `SheetScaffold` (`presentation="sheet"`) y solo se montan al abrirse. No reintroducir `Modal` de RN dentro de EntrySheet sin validar en dispositivo. Verificado con Jest focalizado y Maestro 06/07.
- **R-12/R-13/R-14/S-01/W-01.** El bloqueo en segundo plano, deep links bloqueados, timeout de intentos de PIN y privacidad del snapshot/widget se mantienen con sus pruebas Jest/TS. No se sustituyó el hash del PIN ni se añadió cifrado a SQLite/MMKV (D-09 sigue limitando la protección en reposo). La revisión manual Android/iOS de biometría, notificaciones en pantalla bloqueada y widgets reales (launcher/QuickAdd) sigue pendiente; no se declara verificada.
- **D-09 cifrado de backup.** Se mantiene AES-256-GCM, frase portable, PBKDF2-HMAC-SHA256 con 600.000 iteraciones y compatibilidad de importación con JSON legado. La derivación JS pura tardaba >2 minutos en el AVD y congelaba el hilo JS; se añadió el puente nativo `BackupCrypto` (Android `SecretKeyFactory` PBKDF2WithHmacSHA256 API 26+; iOS CommonCrypto `CCKeyDerivationPBKDF`) con fallback JS para API<26/Jest/plataformas sin módulo. La exportación cifrada abrió el share sheet en Android. Pendiente: compilar/probar iOS, confirmar interoperabilidad nativo↔JS en dispositivo con restauración real y medir latencia en hardware físico. Las copias anteriores en claro y SQLite/MMKV sin cifrar siguen siendo sensibles.
- **D-04 proveedor FX.** Se mantiene desactivado: el adaptador numérico existente puede perder precisión antes del cálculo racional. La tasa manual y la caché offline fechada son la vía validada; reactivar un proveedor requiere preservar el literal decimal/rechazar formato numérico.
- **D-07 backup merge.** Sigue parcial: merge por ID y ocurrencias existentes, pero sin modo reemplazo, vista previa ni resolución interactiva de conflictos.
- **R-08 rendimiento.** Home limita filas y el widget consume agregados; la paginación completa de Movimientos y el perfilado de render en dispositivo siguen pendientes. Pruebas sintéticas de 100.000 filas no sustituyen medición JSI/dispositivo.
- **Flags de producto.** Tras 10/10 flujos Maestro sobre `com.docash.e2e` y suites TypeScript/ESLint/Jest/SQLite, se activaron `ACCOUNTS_UI=true`, `TRANSFERS_UI=true`, `SUBSCRIPTIONS_UI=true` (`MOCK_DATA=false`). La release de producto `com.docash` compiló (BUILD SUCCESSFUL); no se instaló sobre la app de desarrollo. Los flujos E2E siguen usando `maestro/flags.e2e.js` mediante `metro.e2e.config.js`.
- **Maestro.** En Android `hideKeyboard` envía Back y cierra la página de Ajustes/EntrySheet; los flujos 05–08 ya no lo usan y reabren Accounts o esperan la carga de cuenta cuando corresponde. Mantener los flujos sobre `com.docash.e2e`; no ejecutar `clearState` sobre `com.docash`.

## Rediseño Android (Material 3), fase 1 · 2026-12-25

- **Iconografía.** La persona responsable del producto pidió seguir Material 3. Se sustituye Feather por Material Symbols Rounded en navegación, registro y categorías. Sin dependencia nueva: `src/ui/materialIcons.ts` contiene solo los trazos usados (Apache-2.0). Las categorías creadas antes guardan nombres Feather y se traducen al dibujar; no se reescriben datos.
- **Quitar categorías = ocultar.** Esquema v15 añade `categories.is_hidden` (opcional, sin backfill). Borrar rompería historial, reglas y copias. Los pagos recurrentes y suscripciones se siguen anotando por decisión explícita. El presupuesto se elimina en el mismo batch y se puede deshacer mientras el aviso está a la vista.
- **Más categorías precargadas.** `ensureSystemCategories` añade las que falten al arrancar, sin tocar las existentes ni duplicar una creada a mano con el mismo nombre en español o inglés. Las quitadas siguen quitadas.
- **Copias.** Siguen en v6: la columna es opcional, las copias antiguas se importan igual. Limitación conocida: al fusionar una copia, una categoría ya presente conserva su estado local (D-07).

## PWA y sincronización en la nube · 2026-12-25

- **Cuenta de Google sin cifrado propio.** Decisión explícita de la persona responsable: quien administre el servidor puede leer los datos. Se avisa antes de conectar y en `/privacidad`. La app sigue funcionando entera sin cuenta ni red.
- **Solo con invitación.** Un código de un solo uso por persona protege la cuota gratuita. La PWA sin nube está abierta a cualquiera.
- **Cloudflare Workers + D1.** La PWA y la API comparten dominio (sin CORS, cookie HttpOnly). El Worker no tiene dependencias de ejecución.
- **Dependencias.** `react-native-web` 0.21.3 pasa a declararse: ya venía instalada por Gluestack. Se empaqueta con el Metro existente. En `cloud/`, solo de desarrollo: `wrangler` 4.100.0 (la última exige Node ≥ 22.19), `typescript` y `@cloudflare/workers-types`. `npm audit` señala avisos en `esbuild`, `sharp`, `undici` y `ws`, que usa el servidor local de pruebas y no se publican.
- **Web en LokiJS + IndexedDB.** El adaptador web de WatermelonDB guarda todo en memoria. Un bloqueo exclusivo impide abrir dos pestañas a la vez. Si la base es de una versión posterior a la app, no se abre: WatermelonDB la vaciaría.
- **Borrar = marcar.** Todas las eliminaciones usan `markAsDeleted`; la marca desaparece cuando la nube la recibe. Sin nube se queda en la base y no aparece en consultas ni copias. `findRecord` sustituye a `find`, que sí devuelve filas borradas.
- **Ids deterministas.** Ocurrencias recurrentes (`occ-regla:fecha`) y cobros de suscripción (`charge-…`) tienen el mismo id en todos los equipos y no se duplican.
- **Conflictos.** Gana columna a columna lo que cambió el equipo que sincroniza después; importe con divisa, fecha con sus claves y categoría con tipo viajan juntos. Borrar gana a editar, salvo una cuenta en la que otro equipo anotó. Tras fusionar se recalculan las patas de transferencias.
- **Primera conexión.** Los datos del equipo se suman a los de la cuenta; en filas con el mismo id manda la nube. Entrar con otra cuenta pide confirmación.
- **Riesgos abiertos.** CPU real del Worker sin medir hasta desplegar; avisos programados solo en Android; el PIN en la web es disuasorio (los datos de IndexedDB no están cifrados); un navegador puede vaciar el almacenamiento si no concede persistencia.

## Asistente conversacional · decisiones propuestas

- Mantener ejecución financiera e historial en el cliente. Reusar el Worker existente como intermediario de inferencia y cuotas. El consentimiento de sincronización no cubre el envío a proveedores de IA.
- Validar transporte por plataforma y coste real de inferencia antes del piloto. Posponer suscripciones e historial sincronizado. Ver [arquitectura y criterios](ASSISTANT_ARCHITECTURE.md).

- Alcance acordado para AI-01: catálogo local versionado, navegación explícita, consultas acotadas y acceso a reportes existentes. Historial efímero en memoria y alcance ligado al perfil y al bloqueo. Entrada bajo flag apagado hasta validar la interfaz y las pruebas aplicables.

- AI-03 usa un registro de ejecución local en el mismo batch que el gasto. Se excluye de sincronización y copias, por lo que la deduplicación corresponde a la instalación local. El alta asistida admite la moneda de cuenta y gastos sin notas en esta iteración.

- AI-04 Worker: consentimiento para adjuntar un recibo se vincula exactamente al modelo configurado y a `ASSISTANT_DATA_POLICY_VERSION`; un cambio en cualquiera exige nuevo consentimiento. La imagen se mantiene solo en el cuerpo de la petición y la llamada al proveedor, sin persistencia ni logs. La cuota es por usuario/día con el ledger existente. La extracción produce una candidata con `reviewRequired: true` y `canRegisterExpense: false`; convertirla en gasto requiere una revisión local explícita posterior. El Worker mantiene un validador puro propio para no importar módulos de React Native/WatermelonDB.

- AI-05 abre el calendario de la cuenta activa dentro del ámbito visible. En ámbito consolidado sin cuenta actual, usa la primera cuenta activa del ámbito. Las herramientas accesibles conservan las confirmaciones de sus pantallas.

- La carga automática del importe de un recibo se limita a un total sin discrepancia de importe o moneda, con divisa y escala coincidentes con la cuenta inicial. Los subtotales y los casos ambiguos o con otra moneda requieren completar el importe manualmente.

- La habilitación del asistente local es por plataforma. Android y PWA pasan la validación disponible. iOS requiere validación nativa. Cambiar de perfil o de ámbito, o desmontar Inicio al bloquear, descarta los borradores asistidos pendientes.

- El proveedor y la versión de política del consentimiento se obtienen de la sesión cloud para evitar un valor fijo en la app. La ruta devuelve solo metadatos públicos y permanece cerrada con el Worker deshabilitado.

- CI/CD conserva docash como Worker público y agrega docash-api como servicio interno. La base D1 se conserva. Primero se despliega y configura el backend, después se cambia el Worker público al gateway. El endpoint GLM-5.3-Flash es el de OpenCode Console para tráfico de Docash, y la capacidad de recibos se habilita por separado si se valida visión.

- **Cuota ante fallos (1.3.0).** Un turno fallido cobra como mucho un turno (nada si el proveedor lo rechaza); el tope global diario limita el gasto. Sustituye al cobro de la cuota completa, que bloqueaba la cuenta un día entero por un solo error.
- Piloto Go de texto PWA con consentimiento por mensaje y sin adjuntar registros ni historial. La cuota global cuenta intentos al proveedor, incluso si el resultado falla, y no contiene ID de cuenta. Los recibos siguen apagados.

- Hilos del asistente: primer corte en MMKV por perfil, 20 hilos y 40 mensajes por hilo, sin archivos de imagen ni sincronización implícita. Adoptar el patrón de historial y herramientas de AI SDK, con migración de transporte a useChat/streamText como entrega separada. Cloudflare AIChatAgent o ChatSessionDO se evalúan al autorizar historial multidispositivo.

- **Consentimiento único del asistente (2026-12-25).** Sustituye al consentimiento por mensaje y al separado de recibos: se acepta o rechaza una vez, se guarda por perfil en MMKV y cubre mensajes, historial reciente, fotos de recibos adjuntadas y movimientos añadidos al chat. Se vuelve a preguntar si cambian proveedor, modelo o versión de la política. La decisión no se sincroniza entre dispositivos.

- **Docash Plus por invitación (2026-12-25).** El Worker exige una fila vigente en `plus_access` (por correo verificado de Google) para configuración, turnos y recibos. No hay cobros; una suscripción futura escribiría en la misma tabla (`source = 'subscription'`, `expires_at`). Al desplegar, nadie tiene acceso hasta invitarlo.
- **Dependencia `@dicebear/core` 11.2.1 (MIT) y definición Lorelei (CC0) copiada en `src/assistant/lorelei.json`.** Genera los avatares en el dispositivo, sin red. Se copia solo un estilo para no instalar los 11 MB de `@dicebear/styles`. El paquete web crece unos 0,4 MB.
- **El avatar no lo dibuja la IA.** Elige claves de `src/assistant/avatarCatalog.ts`, compartido con el Worker; la app las valida. La personalidad solo afecta al tono. La descripción libre viaja al proveedor (política de datos `go-chat-persona-v3`, se vuelve a pedir consentimiento).

- **Recordatorios (2026-12-25).** Android los programa localmente (funcionan sin red ni cuenta); la PWA depende de Web Push desde el Worker y de tener sesión. La IA solo propone: nada se activa sin confirmación. Los textos se escriben al configurar (varias variantes), sin llamadas a la IA al enviar.
- **`SCHEDULE_EXACT_ALARM`.** Opcional y activado por la persona; sin él Android puede retrasar un aviso hasta una hora. Revisar la declaración en Play Console antes de publicar en la tienda.
- **Límites del push web.** Máximo 40 envíos por ejecución del cron (plan gratuito) y 5 navegadores por cuenta. Con muchas cuentas harán falta lotes o colas. En iPhone requiere la app en la pantalla de inicio y muestra el icono de la app, no el avatar.
- **`http_ece` (solo desarrollo, en `cloud/`).** Implementación de referencia para comprobar en pruebas el cifrado Web Push propio.
- **`@react-native-firebase/app` y `messaging` 21.14.0.** Android solo entrega push mediante FCM; Expo lo usa por debajo y añadiría su runtime y un intermediario. Autolinking de iOS desactivado hasta tener configuración de Apple. `google-services.json` y la cuenta de servicio no van al repo (público); sin el archivo la app compila sin push. Pendiente: añadirlo al equipo de build que genere releases.
- **Mensajes del agente.** A las horas acordadas (una o varias al día), 5 por ejecución del cron. Un envío fallido no se reintenta. Se guardan en servidor la petición, la personalidad, el horario y el token del dispositivo.

- **Sin límites de IA (2026-12-25, temporal, decidido por el propietario).** El gasto queda acotado solo por las cuentas invitadas a Plus y los límites de OpenCode Go. Para volver a limitar: quitar `ASSISTANT_DAILY_LIMITS`. Quedan los topes técnicos del cron (5 mensajes del agente y 40 push web por ejecución).
- **Compactación en el dispositivo.** El resumen se guarda con la conversación; no hay memoria entre conversaciones. Cada compactación es una llamada más a la IA.

## 2026-12-26: sin estilos animados de Reanimated cerca de listas con botones (Android)

Con Reanimated 3.16 y la nueva arquitectura, `useAnimatedStyle` en una vista que envuelve una lista, o dentro de ella, cancela toques tras hacer scroll. Usar `Animated` de React Native en esos sitios. Revisar al actualizar React Native o Reanimated.

## Arrastre del botón del asistente (2026-12-26)

- `PanResponder` y `Animated` de React Native: sin dependencias nuevas y sin Reanimated (ver el fallo de toques en Android).
- La posición se guarda en los ajustes del dispositivo, como lado y altura; se recorta al área visible al pintarla.

## Inicio sin carrusel (2026-12-26)

- Decidido por el propietario: Inicio sigue el diseño y se retira el carrusel (flujo, plan, recurrentes y racha). Pendiente de implementar.

## Implementación del diseño (2026-12-26)

- Donde la app tiene una función que el diseño no muestra (alcance y divisa de presupuestos, nota y repetición en otra divisa, categorías extra, avisos de recordatorios), se conserva.
- No se muestran los ajustes de tipo de cambio automático del diseño: la app no convierte importes con ellos.
- Las páginas completas abiertas desde Plan ocultan la navegación mediante `useFullPage`.
- El widget de anotar rápido ya no muestra el saldo y el de racha ya no muestra los puntos de la semana, como en el diseño.

## 2026-12-26: modelo de respaldo que entrena con los datos (decidido por el propietario)

- Con el cupo de Go agotado (`GoUsageLimitError`), el chat, los recordatorios y los mensajes periódicos usan `ASSISTANT_FALLBACK_MODEL` (`iceman-contributor-free`). Ese modelo usa lo que recibe para mejorar y no tiene retención cero. Vacío desactiva el respaldo.
- Solo para quien aceptó el aviso de entrenamiento (`consent.training`). Las apps sin actualizar siguen con el modelo principal. Los recibos no usan el respaldo.
- El aviso y la política hablan de «un proveedor externo de IA», sin nombrar OpenCode Go.
- Riesgos: gratis por tiempo limitado; revisar si la normativa de datos o las tiendas exigen identificar al proveedor.

## Movimiento en iPhone (2026-12-26)

- En la web de iPhone las pestañas siguen montadas detrás de cualquier página, para que la transición tenga qué mostrar y se conserve el desplazamiento.
- El desplazamiento de lo que queda debajo usa `:has()` de CSS (Safari 15.4+); en versiones anteriores no hay paralaje y el resto funciona.

## AI-06 a AI-09 · Revisión posterior a main

El merge de main incorpora respaldo gratuito sujeto a consentimiento de entrenamiento. El contrato de horarios conserva la revisión del plan y valida la respuesta antes de entregarla. El respaldo también debe pasar por esa misma validación, ejecutar pruebas de consentimiento y mantener el identificador de modelo cubierto por el permiso. Revisar explícitamente antes de abrir el PR.

## Agente con memoria y acciones (2026-12-26)

- Decidido: memoria automática con deshacer; acciones con confirmación ejecutadas en el dispositivo; fuera PIN, seguridad y borrado de cuenta; permiso de análisis dentro de los términos de uso.
- Riesgo: un consentimiento incluido en los términos puede no bastar legalmente, y Google Play exige un aviso separado. Revisar en AI-18.
- Riesgo: la censura automática no detecta todo y la copia en la nube no está cifrada con clave del usuario.
- Riesgo: sin verificar que las condiciones de OpenCode Go permitan atender a usuarios finales.
- Decidido: se mantiene el modelo configurado (AI-10 omitida).
- Decidido: una propuesta con varias operaciones se ejecuta writer por writer; si una falla se revierten las anteriores. No es una sola transacción.
- Decidido: el deshacer solo dura mientras la app sigue abierta. No se puede deshacer: borrar una suscripción (pierde su historial de cobros) ni una transferencia entre divisas.
- Decidido: el modelo de respaldo no recibe cuentas, datos ni memoria, así que con él el asistente conversa pero no actúa.
- Coste: una pregunta sobre datos usa dos llamadas al modelo.
- Riesgo: sin probar la calidad de las acciones con el modelo real; la confirmación en tarjeta es la barrera ante un error.
- Decidido: PDF y XLSX se escriben con código propio, sin dependencias. El puente nativo `ReportExport` pasa de `exportPdf(lines)` a `exportFile(base64)`: requiere APK e IPA nuevos.
- Límite: el PDF usa Helvetica (WinAnsi); un carácter fuera de ese juego, como un emoji en una nota, sale como «?». En Excel sale bien.
- Riesgo: el código iOS de exportación no se ha compilado.

## 2026-12-26: el modelo de respaldo recibe el mismo contexto (decidido por el propietario)

- Sustituye la decisión anterior. Con el cupo de Go agotado, el respaldo recibe las mismas instrucciones, cuentas, resultados de consulta y memoria que el principal, para que el agente siga actuando.
- Ese modelo entrena con lo que recibe y no tiene retención cero: los datos financieros de los usuarios pueden acabar en su entrenamiento.
- `ASSISTANT_DATA_POLICY_VERSION` pasa a `chat-training-v5`: la app vuelve a pedir permiso antes de enviar nada. Avisos y política de privacidad actualizados.
- Pendiente: revisión legal y de la declaración de datos de Google Play (AI-18).
