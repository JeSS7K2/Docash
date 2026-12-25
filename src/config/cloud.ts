/**
 * Dirección del Worker (cloud/). Vacía: la app no muestra nada de la nube ni
 * abre conexiones. En la PWA no hace falta: comparte dominio con la API.
 */
export const CLOUD_ORIGIN: string = '';
export const CLOUD_ENABLED = CLOUD_ORIGIN !== '';
