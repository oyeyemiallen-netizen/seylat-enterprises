import React from 'react';
import { useApp } from '../context/AppContext';
import type { Product } from '../types';
import { ProductImage } from './ProductImage';

/**
 * The picture beside a line in the checkout or in an order. An order keeps the product as it was that day, so the
 * picture comes from the shop's product with the same id, and old orders show pictures added later.
 */
export const ItemImage: React.FC<{ product: Pick<Product, 'id' | 'imageUrl'>; className?: string }> = ({ product, className = 'w-11 h-11' }) => {
  const { products } = useApp();
  const url = products.find(p => p.id === product.id)?.imageUrl || product.imageUrl;
  return <ProductImage src={url} alt="" referrerPolicy="no-referrer" className={`${className} shrink-0 rounded-lg object-cover bg-slate-50 border border-slate-200`} />;
};
