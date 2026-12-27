import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Product } from '../types';
import { isProductAvailable } from '../utils/format';
import { minUnits, mostUnits, nextDown, nextUp, soldInParts, unitsOf } from '../utils/purchaseOptions';
import { QuantityInput } from './QuantityInput';

/**
 * The Add button of a product in a list, and a [-] n [+] stepper once it is in the cart. A product sold as
 * full, half or quarter opens its details first, where the customer chooses.
 */
export const AddToCartControl: React.FC<{ product: Product; onChoose: () => void }> = ({ product, onChoose }) => {
  const { cart, addToCart, setCartUnits } = useApp();
  const available = isProductAvailable(product);
  const inCart = unitsOf(cart, product.id);
  const addCls = 'min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 shadow-sm';

  if (!inCart && available && soldInParts(product)) {
    return (
      <button type="button" onClick={onChoose} aria-label={`Choose full, half or quarter of ${product.name}`} className={addCls}>
        <Plus className="w-3.5 h-3.5" /> Choose
      </button>
    );
  }
  if (!inCart) {
    return (
      <button type="button" disabled={!available} onClick={() => addToCart(product, minUnits(product))} aria-label={`Add ${product.name} to cart`} className={addCls}>
        <Plus className="w-3.5 h-3.5" /> {available ? 'Add' : 'Sold out'}
      </button>
    );
  }

  return (
    <div className="flex items-center bg-emerald-50 rounded-xl p-0.5 border border-emerald-200">
      <button type="button" onClick={() => setCartUnits(product.id, nextDown(product, inCart))} aria-label={`Decrease ${product.name}`} className="min-h-[40px] min-w-[34px] flex items-center justify-center text-emerald-900 active:scale-90 transition-transform">
        <Minus className="w-3.5 h-3.5" />
      </button>
      <QuantityInput
        value={inCart}
        onCommit={units => setCartUnits(product.id, units)}
        label={`Quantity of ${product.name}`}
      />
      <button type="button" onClick={() => setCartUnits(product.id, nextUp(product, inCart))} disabled={nextUp(product, inCart) > mostUnits(product)} aria-label={`Increase ${product.name}`} className="disabled:opacity-30 min-h-[40px] min-w-[34px] flex items-center justify-center text-emerald-900 active:scale-90 transition-transform">
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
