import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Product } from '../types';
import { isProductAvailable } from '../utils/format';
import { countOf, enabledPortions, formatUnits, maxCount, portionLabel, portionOf, startCount, unitsLabel, unitsOf } from '../utils/purchaseOptions';
import { QuantityInput } from './QuantityInput';

/**
 * The Add button of a product in a list. A product sold in one way gets a [-] n [+] stepper once it is in
 * the cart; one sold as full, half or quarter opens its details, where the customer chooses.
 */
export const AddToCartControl: React.FC<{ product: Product; onChoose: () => void }> = ({ product, onChoose }) => {
  const { cart, addToCart, updateCartQuantity, setCartUnits, showToast } = useApp();
  const available = isProductAvailable(product);
  const portions = enabledPortions(product);
  const lines = cart.filter(l => l.product.id === product.id);
  const inCart = unitsOf(cart, product.id);
  const addCls = 'min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 shadow-sm';

  // More than one way to buy it, or a line in the cart for an option that is no longer offered.
  if (available && (portions.length > 1 || lines.some(l => portionOf(l) !== portions[0]))) {
    return (
      <button type="button" onClick={onChoose} aria-label={`Choose full, half or quarter of ${product.name}`} className={addCls}>
        <Plus className="w-3.5 h-3.5" /> {inCart > 0 ? `${formatUnits(inCart)} in cart` : 'Choose'}
      </button>
    );
  }

  const portion = portions[0];
  if (!lines.length) {
    return (
      <button type="button" disabled={!available} onClick={() => addToCart(product, startCount(product, 0, portion), undefined, portion)} aria-label={`Add ${product.name} to cart`} className={addCls}>
        <Plus className="w-3.5 h-3.5" /> {available ? 'Add' : 'Sold out'}
      </button>
    );
  }

  const count = countOf(lines[0]);
  const max = maxCount(product.stockCount, 0, portion);
  return (
    <div className="flex items-center bg-emerald-50 rounded-xl p-0.5 border border-emerald-200" title={portionLabel(portion, product.unit)}>
      <button type="button" onClick={() => updateCartQuantity(product.id, count - 1, portion)} aria-label={`Remove one ${product.name}`} className="min-h-[40px] min-w-[34px] flex items-center justify-center text-emerald-900 active:scale-90 transition-transform">
        <Minus className="w-3.5 h-3.5" />
      </button>
      <QuantityInput
        value={count}
        max={max}
        onFraction={units => setCartUnits(product.id, portion, units)}
        onCommit={n => updateCartQuantity(product.id, n, portion)}
        onOverStock={() => showToast(`Only ${unitsLabel(product.stockCount, product.unit)} available. Quantity set to ${max}.`, 'alert')}
        label={`Quantity of ${product.name}`}
      />
      <button type="button" onClick={() => addToCart(product, 1, undefined, portion)} disabled={count >= max} aria-label={`Add one more ${product.name}`} className="disabled:opacity-30 min-h-[40px] min-w-[34px] flex items-center justify-center text-emerald-900 active:scale-90 transition-transform">
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
