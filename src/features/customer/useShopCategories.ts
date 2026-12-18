import { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { ALL_CATEGORY, Product, UNCATEGORIZED } from '../../types';
import { OTHER_ITEMS_LABEL } from '../../data/categories';

export interface ShopCategory {
  id: string;
  label: string;
  count: number;
}

/**
 * The categories customers browse: "All Items", the staff-edited categories, and "Other items" for
 * products nobody has sorted yet (shown only when there are some). Counts cover products for sale.
 */
export function useShopCategories() {
  const { products, categories } = useApp();
  return useMemo(() => {
    const known = new Set(categories.map(c => c.id));
    const isOther = (p: Product) => !known.has(p.category);
    const list: ShopCategory[] = [
      { id: ALL_CATEGORY, label: 'All Items', count: products.length },
      ...categories.map(c => ({ id: c.id, label: c.label, count: products.filter(p => p.category === c.id).length })),
    ];
    const otherCount = products.filter(isOther).length;
    if (otherCount > 0) list.push({ id: UNCATEGORIZED, label: OTHER_ITEMS_LABEL, count: otherCount });
    const productsIn = (id: string) =>
      id === ALL_CATEGORY ? products : id === UNCATEGORIZED ? products.filter(isOther) : products.filter(p => p.category === id);
    return { shopCategories: list, productsIn };
  }, [products, categories]);
}
