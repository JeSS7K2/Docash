/**
 * Idioma del dispositivo, para el primer arranque: después manda lo guardado en
 * Ajustes. Solo hay inglés y español; cualquier otro idioma usa inglés.
 */
export function deviceLocale(): 'en' | 'es' {
  try {
    return /^es\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'es' : 'en';
  } catch {
    return 'en';
  }
}
