# Docash

[English](README.md) · **Español**

App de gastos personales para Android y para la web (PWA). Tus datos viven en tu dispositivo y no hace falta cuenta. Si quieres usarlos en varios equipos, puedes activar la sincronización en la nube.

## Qué hace

- Anotar gastos e ingresos con teclado numérico propio, categoría, nota y fecha.
- Balance total, ingresos y gastos del mes en la pantalla principal.
- Lista de movimientos con filtros por día, semana, mes, año o todo, y buscador.
- Categorías con icono; puedes crear las que te falten y quitar o recuperar cualquiera.
- Presupuestos por categoría (diario, semanal o mensual) con barra de avance y aviso cuando te pasas.
- Metas de ahorro con progreso. La fecha límite es opcional; si no pones, es indefinida.
- Movimientos recurrentes: diario, semanal, mensual o cada N días/semanas/meses. Se aplican solos al abrir la app.
- Dólares o euros. Solo cambia el símbolo, no convierte los montos ya guardados (a propósito).
- Tema claro, oscuro o el del sistema, y todo en español e inglés.
- Bloqueo con PIN y huella.
- Recordatorios de presupuesto, metas e inactividad, con interruptores para apagarlos.
- Exportar e importar los datos como texto, para respaldar o moverlos a otro teléfono.
- Widget de inicio con el balance.

## Con qué está hecho

React Native 0.76 con la nueva arquitectura, WatermelonDB (SQLite en el dispositivo, vía JSI), Skia para las gráficas, Reanimated + Gesture Handler para las transiciones, Gluestack para los componentes y Zustand para el estado. Nada sale del dispositivo salvo que actives la sincronización.

## Levantarlo

Hace falta Node, JDK 17 y el SDK de Android con las variables `ANDROID_HOME` y `JAVA_HOME`.

```bash
npm install
npm start          # arranca Metro
npm run android    # compila e instala en el emulador o dispositivo
```

Para un APK de release (por defecto arm64-v8a y x86_64):

```bash
cd android
./gradlew assembleRelease
```

El APK queda en `android/app/build/outputs/apk/release/`.

## Web y nube

```bash
npm run web:build   # deja la PWA en dist-web/
```

El backend (Cloudflare Workers + D1), cómo desplegarlo y sus límites están en [`cloud/`](cloud/README.md).

## Diseño

Pantallas y archivos de Pencil en [`design/`](design/README.md); tokens y reglas en [`DESIGN.md`](DESIGN.md).

## Tests

La lógica va con Jest:

```bash
npm test
```

Y los flujos de UI con [Maestro](https://maestro.mobile.dev/), en la carpeta `maestro/`:

```bash
maestro test maestro
```
