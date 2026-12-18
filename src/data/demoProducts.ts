import { Product } from '../types';
import { INITIAL_PRODUCTS } from './initialData';

export const DEMO_ID_PREFIX = 'demo-';

export const DEMO_PRODUCTS: Product[] = INITIAL_PRODUCTS.map(p => ({
  ...p,
  id: `${DEMO_ID_PREFIX}${p.id.replace(/^prod-/, '')}`,
  isDemo: true,
  active: true,
}));

export const isDemoProduct = (p: Pick<Product, 'id' | 'isDemo'>) => p.isDemo === true || p.id.startsWith(DEMO_ID_PREFIX);
