/**
 * Dirección del Worker (cloud/). Vacía: la app no muestra nada de la nube ni
 * abre conexiones. En la PWA no hace falta: comparte dominio con la API.
 * Sin iniciar sesión no se envía ningún dato de la app.
 */
export const CLOUD_ORIGIN: string = 'https://docash.pmons777.workers.dev';
export const CLOUD_ENABLED = CLOUD_ORIGIN !== '';
