import React from 'react';
import * as Feather from 'react-native-feather';
import Svg, { Path } from 'react-native-svg';
import { MATERIAL_ICONS, type MaterialIconName } from './materialIcons';

export type { MaterialIconName } from './materialIcons';
export type FeatherName = keyof typeof Feather;
type IconComponent = (props: {
  width?: number | string;
  height?: number | string;
  color?: string;
  strokeWidth?: number;
}) => React.JSX.Element;

/** Icono Material Symbols Rounded (relleno, sin grosor de trazo). */
export function MaterialIcon({ name, color, size = 24 }: {
  name: MaterialIconName;
  color: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 -960 960 960">
      <Path d={MATERIAL_ICONS[name]} fill={color} />
    </Svg>
  );
}

// Las precargadas originales guardan un emoji en `icon`: se resuelven por id.
const CATEGORY_ICONS: Record<string, MaterialIconName> = {
  cat_food: 'restaurant',
  cat_transport: 'directions_car',
  cat_home: 'home',
  cat_fun: 'movie',
  cat_health: 'favorite',
  cat_clothes: 'checkroom',
  cat_bills: 'bolt',
  cat_edu: 'school',
  cat_other_exp: 'category',
  cat_salary: 'work',
  cat_extra: 'redeem',
  cat_other_inc: 'payments',
};

// Categorías creadas antes de Material Symbols: guardan un nombre Feather.
const LEGACY_CATEGORY_ICONS: Record<string, MaterialIconName> = {
  Coffee: 'local_cafe',
  Truck: 'directions_car',
  Home: 'home',
  Film: 'movie',
  Heart: 'favorite',
  ShoppingBag: 'shopping_bag',
  ShoppingCart: 'shopping_cart',
  Zap: 'bolt',
  Book: 'menu_book',
  Briefcase: 'work',
  Gift: 'redeem',
  DollarSign: 'attach_money',
  Smartphone: 'mobile',
  MapPin: 'location_on',
  Music: 'music_note',
  Sun: 'sunny',
  Users: 'groups',
  Calendar: 'event',
  Star: 'star',
  Camera: 'photo_camera',
  CreditCard: 'credit_card',
  Circle: 'circle',
};

/** Iconos que se ofrecen al crear una categoría. */
export const CATEGORY_ICON_OPTIONS: MaterialIconName[] = [
  'restaurant', 'shopping_cart', 'local_cafe', 'lunch_dining', 'local_pizza', 'icecream', 'cake', 'local_bar',
  'home', 'key', 'bolt', 'water_drop', 'local_fire_department', 'lightbulb', 'wifi', 'chair', 'cleaning_services', 'build', 'local_florist',
  'directions_car', 'local_gas_station', 'local_parking', 'directions_bus', 'train', 'local_taxi', 'two_wheeler', 'directions_bike', 'flight', 'hotel', 'map', 'location_on',
  'favorite', 'medication', 'stethoscope', 'dentistry', 'fitness_center', 'spa', 'content_cut', 'checkroom', 'shopping_bag', 'diamond', 'watch',
  'pets', 'child_care', 'stroller', 'groups', 'volunteer_activism', 'church',
  'movie', 'theater_comedy', 'music_note', 'headphones', 'sports_soccer', 'sports_esports', 'photo_camera', 'brush', 'park', 'beach_access', 'sunny',
  'mobile', 'computer', 'tv', 'subscriptions', 'school', 'menu_book', 'work', 'gavel', 'handshake',
  'payments', 'attach_money', 'credit_card', 'account_balance', 'savings', 'trending_up', 'percent', 'sell', 'redeem', 'event', 'star', 'category',
];

const ACCOUNT_ICONS: Record<string, FeatherName> = {
  acc_cash: 'CreditCard',
  acc_bank: 'CreditCard',
};

function resolve(name: FeatherName): IconComponent {
  return (Feather as unknown as Record<string, IconComponent>)[name] ?? Feather.Circle;
}

interface IconProps {
  id?: string;
  icon?: string;
  color: string;
  size?: number;
  strokeWidth?: number;
}

export function categoryIconName(id?: string, icon?: string): MaterialIconName {
  const known = CATEGORY_ICONS[id ?? ''] ?? LEGACY_CATEGORY_ICONS[icon ?? ''];
  if (known) {
    return known;
  }
  return icon && Object.prototype.hasOwnProperty.call(MATERIAL_ICONS, icon)
    ? (icon as MaterialIconName)
    : 'category';
}

export function CategoryIcon({ id, icon, color, size = 20 }: Omit<IconProps, 'strokeWidth'>) {
  return <MaterialIcon name={categoryIconName(id, icon)} color={color} size={size} />;
}

export function AccountIcon({ id, icon, color, size = 20, strokeWidth = 2 }: IconProps) {
  const FeatherIcon = resolve((id ? ACCOUNT_ICONS[id] : undefined) ?? (icon as FeatherName | undefined) ?? 'CreditCard');
  return <FeatherIcon width={size} height={size} color={color} strokeWidth={strokeWidth} />;
}

export function AccountTypeIcon({ icon, color, size = 20, strokeWidth = 2 }: IconProps) {
  const FeatherIcon = resolve((icon ?? 'CreditCard') as FeatherName);
  return <FeatherIcon width={size} height={size} color={color} strokeWidth={strokeWidth} />;
}

/** Icono Feather arbitrario por nombre (pantallas aún no migradas a Material). */
export function Icon({
  name,
  color,
  size = 20,
  strokeWidth = 2,
}: IconProps & { name: FeatherName }) {
  const FeatherIcon = resolve(name);
  return <FeatherIcon width={size} height={size} color={color} strokeWidth={strokeWidth} />;
}
