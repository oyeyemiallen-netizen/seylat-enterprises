import React, { useState } from 'react';
import { Portion, Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { X, Clock, Plus, Minus, ShieldCheck, HeartHandshake, MessageCircleQuestion } from 'lucide-react';
import { QuantityInput } from '../../components/QuantityInput';
import { ProductImage } from '../../components/ProductImage';
import { productRef } from '../../services/support';
import { isProductAvailable } from '../../utils/format';
import { cannotDivideText, enabledPortions, formatUnits, portionForUnits, maxCount, minUnits, portionLabel, portionPrice, PORTION_NAMES, PORTION_SIZE, soldInParts, startCount, unitsLabel, unitsOf } from '../../utils/purchaseOptions';
import { wholesaleUnitOf } from '../../utils/wholesaleUnits';

interface ProductDetailSheetProps {
  product: Product;
  onClose: () => void;
}

export const ProductDetailSheet: React.FC<ProductDetailSheetProps> = ({ product: opened, onClose }) => {
  const { addToCart, storeProfile, categoryLabel, cart, showToast, openSupport, allProducts } = useApp();
  // The live record, so a price, stock or purchase option changed by staff shows while this is open.
  const product = allProducts.find(p => p.id === opened.id) ?? opened;
  const available = isProductAvailable(product);
  // What can still be added, given what is already in the cart (full, half and quarter share one stock).
  const inCart = unitsOf(cart, product.id);
  const portions = enabledPortions(product);
  const addable = (x: Portion) => { const max = maxCount(product.stockCount, inCart, x); return max >= startCount(product, inCart, x) ? max : 0; };
  const [chosen, setPortion] = useState<Portion | null>(null);
  // Until the customer picks, the largest option still in stock. Follows the admin's changes while open.
  const portion = chosen && portions.includes(chosen) ? chosen : portions.find(x => addable(x) > 0) ?? portions[0];
  const least = startCount(product, inCart, portion);
  const maxAddable = addable(portion);
  const [picked, setQuantity] = useState(1);
  const quantity = Math.max(least, Math.min(picked, Math.max(maxAddable, 1)));
  const min = product.minPerOrder ? minUnits(product) : 0;
  const [instructions, setInstructions] = useState('');
  const [imageError, setImageError] = useState(false);

  const handleAdd = () => {
    if (addToCart(product, quantity, instructions.trim() || undefined, portion)) onClose();
  };

  const totalPrice = portionPrice(product.price, portion) * quantity;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      {/* Backdrop click */}
      <div className="absolute inset-0" onClick={onClose} />

      {/* Sheet Container */}
      <div className="relative w-full max-w-lg bg-white rounded-t-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh] z-10 animate-in slide-in-from-bottom duration-300">
        {/* Grab Handle */}
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto my-2.5 shrink-0" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
          aria-label="Close product details"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Scrollable Body */}
        <div className="overflow-y-auto no-scrollbar flex-1 pb-24">
          {/* Image */}
          <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
            {!imageError ? (
              <ProductImage
                src={product.imageUrl}
                alt={product.name}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-amber-50 text-slate-400">
                <span className="text-sm font-medium">{product.name}</span>
              </div>
            )}
            {product.badge && (
              <span className="absolute bottom-3 left-3 bg-slate-900/85 backdrop-blur-sm text-white text-xs font-semibold px-2.5 py-1 rounded-md">
                {product.badge}
              </span>
            )}
          </div>

          <div className="p-5">
            {/* Meta tags */}
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
              <span>{categoryLabel(product.category)}</span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{product.prepTimeMinutes} mins preparation</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>Sold per {wholesaleUnitOf(product).toLowerCase()}</span>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
              {product.name}
            </h2>

            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {storeProfile.currencySymbol}{product.price.toLocaleString()}
              </span>
              <span className="text-sm font-semibold text-slate-500">per {wholesaleUnitOf(product).toLowerCase()}</span>
            </div>

            {soldInParts(product) && (
              <fieldset className="mt-4">
                <legend className="text-xs font-bold text-slate-700 mb-2">Choose your quantity</legend>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Quantity option">
                  {portions.map(x => {
                    const none = addable(x) < 1;
                    const on = portion === x;
                    return (
                      <button
                        key={x}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={none}
                        onClick={() => { setPortion(x); setQuantity(1); }}
                        className={`min-h-[64px] px-2 py-2 rounded-xl border-2 text-center transition-colors disabled:opacity-40 ${on ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200 bg-white hover:border-emerald-300'}`}
                      >
                        <span className="block text-xs font-extrabold text-slate-900">{PORTION_NAMES[x]} <span className="text-slate-500 font-semibold">({formatUnits(PORTION_SIZE[x])})</span></span>
                        <span className="block text-sm font-bold text-emerald-800 tabular-nums">{storeProfile.currencySymbol}{portionPrice(product.price, x).toLocaleString()}</span>
                        {none && <span className="block text-[10px] text-rose-700">Not enough stock</span>}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {(min > 0 || inCart > 0) && (
              <p className="mt-2 text-xs text-slate-600">
                {min > 0 && <>Minimum order: <strong>{unitsLabel(min, product.unit)}</strong>. </>}
                {inCart > 0 && <>In your cart: <strong>{unitsLabel(inCart, product.unit)}</strong>.</>}
              </p>
            )}

            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              {product.description}
            </p>

            {product.isDemo && (
              <p className="mt-3 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Demo product: the price and stock shown are sample figures for testing, not actual SEYLAT prices.
              </p>
            )}

            <button
              type="button"
              onClick={() => openSupport({ product: productRef(product) })}
              className="mt-4 w-full min-h-[46px] rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-emerald-950 text-xs font-extrabold tracking-wide flex items-center justify-center gap-2"
            >
              <MessageCircleQuestion className="w-4 h-4 text-emerald-700" /> ASK ABOUT THIS PRODUCT
            </button>

            {/* Quality Guarantees */}
            <div className="mt-5 grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-100 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Freshness Inspected</span>
              </div>
              <div className="flex items-center gap-2">
                <HeartHandshake className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Direct Artisan Sourced</span>
              </div>
            </div>

            {/* Special Instructions */}
            <div className="mt-5">
              <label 
                htmlFor="instructions"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5"
              >
                Special Delivery / Prep Notes
              </label>
              <textarea
                id="instructions"
                rows={2}
                value={instructions}
                onChange={e => setInstructions(e.target.value)}
                placeholder="e.g. Leave in shaded porch spot, extra cold, sliced..."
                className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-200 focus:border-slate-800 focus:ring-0 focus:outline-none transition-colors"
              />
            </div>
          </div>
        </div>

        {/* Fixed Bottom Action Drawer */}
        <div className="absolute bottom-0 left-0 right-0 p-4 bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center gap-3">
          {/* Quantity Stepper */}
          <div className="flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200 shrink-0">
            <button
              onClick={() => setQuantity(Math.max(least, quantity - 1))}
              disabled={quantity <= least}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-700 hover:text-slate-950 disabled:opacity-30 active:scale-95 transition-transform"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <QuantityInput
              value={quantity}
              max={maxAddable}
              onCommit={setQuantity}
              onFraction={units => {
                const x = portionForUnits(product, units);
                if (!x) { showToast(cannotDivideText(product), 'alert'); return; }
                if (units > product.stockCount - inCart) { showToast(`Only ${unitsLabel(product.stockCount, product.unit)} in stock${inCart > 0 ? ` (you already have ${formatUnits(inCart)} in your cart)` : ''}.`, 'alert'); return; }
                setPortion(x);
                setQuantity(units / PORTION_SIZE[x]);
              }}
              onOverStock={(n, max) => showToast(`Only ${unitsLabel(product.stockCount, product.unit)} in stock${inCart > 0 ? ` (you already have ${formatUnits(inCart)} in your cart)` : ''}. Quantity set to ${max}.`, 'alert')}
              label={`Quantity of ${product.name}`}
              className="text-base sm:text-sm min-h-[40px]"
            />
            <button
              onClick={() => setQuantity(Math.min(quantity + 1, Math.max(1, maxAddable)))}
              disabled={quantity >= maxAddable}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-700 hover:text-slate-950 disabled:opacity-30 active:scale-95 transition-transform"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Add CTA */}
          <button
            onClick={handleAdd}
            disabled={!available || maxAddable < 1}
            className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-sm flex items-center justify-between transition-all active:scale-[0.99] shadow-md shadow-emerald-900/10"
          >
            <span>{!available ? 'Out of Stock' : maxAddable < 1 ? 'No more in stock' : soldInParts(product) ? `Add ${portionLabel(portion, product.unit).toLowerCase()}` : 'Add to Delivery Bag'}</span>
            <span className="tabular-nums">{storeProfile.currencySymbol}{totalPrice.toLocaleString()}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
