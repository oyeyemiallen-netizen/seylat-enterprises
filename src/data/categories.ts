import { Category } from '../types';

/**
 * The categories the shop starts with. Once staff save categories, the list comes from the database
 * (categories collection) and these are only the starting point, all editable and removable.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'provisions', label: 'Provisions & Cereals', order: 10 },
  { id: 'noodles', label: 'Noodles & Pasta', order: 20 },
  { id: 'snacks', label: 'Snacks & Chinchin', order: 30 },
  { id: 'biscuits', label: 'Biscuits', order: 40 },
  { id: 'dairy-drinks', label: 'Milk & Drinks', order: 50 },
  { id: 'bakery', label: 'Fresh Bread', order: 60 },
  { id: 'sweets', label: 'Sweets & Chews', order: 70 },
];

export const UNCATEGORIZED_LABEL = 'Uncategorized';
export const OTHER_ITEMS_LABEL = 'Other items';
