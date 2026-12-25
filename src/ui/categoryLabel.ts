import type Category from '../db/models/Category';
import type { TranslationKey } from '../i18n';

/** Nombre visible: traducido si es precargada, literal si la creó la persona. */
export function categoryLabel(category: Pick<Category, 'id' | 'name'>, t: (key: TranslationKey) => string): string {
  const key = `category.${category.id}` as TranslationKey;
  const translated = t(key);
  return translated === key ? category.name : translated;
}
