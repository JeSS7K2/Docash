# Docash — Release notes

## 2026-12-26 · 1.6.0 (versionCode 13)

- El asistente hace cambios en la app previa confirmación, recuerda lo que autorices y arma reportes exportables a PDF, Excel o CSV.
- Actualiza para seguir sincronizando: las versiones anteriores no pueden con el nuevo formato de datos.
- APK release de producto `com.docash`, arquitecturas `arm64-v8a` y `x86_64`, firmado con el `debug.keystore` del proyecto. Para instalación manual, no para Play Store.

## 2026-12-26 · 1.5.3 (versionCode 12)

- Home y Análisis muestran el mismo saldo programado para la fecha final de previsión. Análisis conserva el escenario estimado en su desglose.
- La raya de la gráfica sigue al marcador azul al arrastrar; desaparece la guía fija duplicada.
- Incluye las mejoras de burbuja y navegación de 1.5.2.
- APK release de producto `com.docash`, arquitecturas `arm64-v8a` y `x86_64`, firmado con el `debug.keystore` del proyecto. Para instalación manual, no para Play Store.

## 2026-12-25 · 1.1.0 (versionCode 2)

Detalle en [`changelogs/v1.1.0.md`](changelogs/v1.1.0.md) y pantallas del diseño en [`design/`](design/README.md).

### APK

- Build entregado: `release`, paquete `com.docash`.
- Arquitecturas: `arm64-v8a` y `x86_64`.
- Firmado con el `debug.keystore` del proyecto: sirve para instalarlo a mano, no para Play Store.

## 2026-10-10 · 1.0 (versionCode 1)

### Incluido

- Rediseño visual de Inicio, Movimientos, Plan y Recurrentes con navegación consistente.
- Registro de gastos e ingresos usando el teclado nativo de Android.
- `Actionsheet` de Gluestack para categorías, repetición, rachas y alta de recurrentes.
- Backdrop, sombras, arrastre y transiciones más consistentes en hojas modales.
- Selector de gasto/ingreso con identidad visual roja y verde.
- Presupuestos, movimientos recurrentes y datos demo para visualizar meses completos.
- Sistema de rachas con revisiones diarias, descansos, hitos y recordatorios.
- Soporte bilingüe español/inglés y respaldo de los nuevos datos de rachas.

### APK

- Build entregado: `debug`.
- Arquitectura: `arm64-v8a` (compatible con Galaxy S22).
- Esta compilación local usa el `debug.keystore` configurado por el proyecto; sirve para instalar y probar, pero no es una firma de producción para Play Store.
