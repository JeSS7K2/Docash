# Seguridad, privacidad y fiabilidad

## Datos locales

Inventariar SQLite, MMKV, cache FX, backup exportado, widget snapshots/logs y notificaciones. Minimizar datos de usuario; no incluir PIN, secretos, flags de seguridad ni contenido sensible no necesario. Revisar permisos Android/iOS y dependencias nativas.

## Cifrado y recuperación

El repositorio usa SQLite y MMKV; esta inspección no demuestra cifrado en reposo ni gestión de claves. Registrar decisión D-09: threat model, impacto de pérdida del dispositivo, Android Keystore/iOS Keychain, claves, rotación, migración y recovery. Nunca añadir cifrado que pueda bloquear irreversiblemente los datos sin ruta probada. Backup exportado debe considerarse sensible y UI debe explicar destino/compartición.

## Seguridad de acceso

Revisar `src/security/pin.ts`, biometría, `App.tsx` y ciclo background/foreground. PIN no debe ser exportado; comprobar rate limit/derivación/almacenamiento actual en implementación. Biométrica es comodidad, PIN alternativa. Lock al reanudar según política consistente; widget/deep link no debe saltarse lock.

## Fiabilidad financiera

Validación en borde de entrada y DB; integer cents; writers atómicos; occurrence/idempotency keys; SQL raw parametrizado; validar schema/import entero antes de mutar. Errores de query no deben presentarse como cero. Transferencias y restore con rollback o batch completo.

## Alertas y terceros

FX provider es fuente cambiante: validar response, timeout, timestamp, currency code y freshness. No enviar balances/notas a terceros. Notificaciones lockscreen con texto neutral configurable. No dependencia de red para leer, registrar o restaurar.

## Revisión por release

Actualizar matriz de datos y permisos, test con modo avión, build Android release, prueba de actualización/migración, restore desde backup y prueba de lock. Documentar incidentes conocidos sin exponer datos personales.
