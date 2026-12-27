import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Plus, Minus, Trash2, ArrowRight, Bike, AlertTriangle } from 'lucide-react';
import { isProductAvailable } from '../../utils/format';
import { countOf, itemLabel, lineKey, lineValue, maxCount, portionLabel, portionOf, portionPrice, unitsLabel, unitsOf, unitWord } from '../../utils/purchaseOptions';
import { findCartProblems } from '../../services/operations';
import { accountDiscountLine, orderLineLabel } from '../../utils/discounts';
import { CheckoutModal } from './CheckoutModal';
import { QuantityInput } from '../../components/QuantityInput';
import { CartItem } from '../../types';
import { ProductImage } from '../../components/ProductImage';

/** Cart tab: items in the delivery bag, charges, and the way into checkout. */
export const CartView: React.FC = () => {
  const {
    cart,
    cartCount,
    cartSubtotal,
    updateCartQuantity,
    setCartUnits,
    removeFromCart,
    setActiveTab,
    storeProfile,
    showToast,
    myDiscount,
    allProducts,
  } = useApp();

  const [tipRate, setTipRate] = useState<number>(0);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  // Stock, minimum and maximum are checked per product across its full, half and quarter lines.
  const problemOf = (item: CartItem) => (isProductAvailable(item.product) ? findCartProblems(cart.filter(l => l.product.id === item.product.id), allProducts)[0] : 'Out of stock. Remove to continue');
  const mostOf = (item: CartItem) => maxCount(item.product.stockCount, unitsOf(cart, item.product.id) - item.quantity, portionOf(item));
  const tipAmount = Math.round(cartSubtotal * tipRate);
  const hasStockProblem = cart.some(item => problemOf(item) !== undefined);

  // The customer's own account discount, if staff gave them one. Applied again (and checked by the server) when the order is placed.
  const accountDiscount = accountDiscountLine(myDiscount, Math.round(cartSubtotal));
  const finalTotal = cartSubtotal + tipAmount - (accountDiscount?.amount ?? 0);

  return (
    <>
      <div className="min-h-full bg-slate-50 sm:py-6">
        <div className="w-full max-w-md mx-auto bg-white min-h-full sm:min-h-0 sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-sm flex flex-col overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900 font-display">
              Your Cart
            </h1>
            <span className="text-xs text-slate-500 font-semibold tabular-nums">
              ({cartCount} {cartCount === 1 ? 'item' : 'items'})
            </span>
          </div>

          {/* Transportation note: the cost is set by SEYLAT after reviewing the address */}
          <div className="p-3.5 bg-emerald-50/70 border-b border-emerald-100 text-xs text-emerald-950 flex items-start gap-1.5">
            <Bike className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <span>Transportation cost is added by SEYLAT after we review your delivery address. You'll get an invoice with the final amount before you pay.</span>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 p-4 sm:p-5 space-y-4">
            {cart.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-3 text-slate-400">
                  <Bike className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">Your bag is empty</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Browse provisions, snacks, noodles and more to get started.
                </p>
                <button
                  onClick={() => setActiveTab('shop')}
                  className="mt-5 px-5 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800"
                >
                  Start Shopping
                </button>
              </div>
            ) : (
              cart.map(item => (
                <div 
                  key={lineKey(item)}
                  className="p-3 bg-white rounded-xl border border-slate-200/90 flex gap-3 items-start"
                >
                  <ProductImage
                    src={item.product.imageUrl}
                    alt={item.product.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2">
                        {itemLabel(item)}
                      </h4>
                      <button
                        onClick={() => removeFromCart(item.product.id, portionOf(item))}
                        className="text-slate-400 hover:text-rose-600 p-1"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {storeProfile.currencySymbol}{portionPrice(item.product.price, portionOf(item)).toLocaleString()} per {portionOf(item) === 'full' ? unitWord(item.product.unit) : portionLabel(portionOf(item), item.product.unit).toLowerCase()}
                    </p>

                    {problemOf(item) && (
                      <p className="text-[11px] text-rose-700 font-semibold mt-1 flex items-start gap-1"><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" /> {problemOf(item)}</p>
                    )}

                    {item.specialInstructions && (
                      <p className="text-[11px] text-amber-800 italic mt-1 line-clamp-1">
                        Note: {item.specialInstructions}
                      </p>
                    )}

                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100">
                      {/* Stepper */}
                      <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                        <button
                          onClick={() => updateCartQuantity(item.product.id, countOf(item) - 1, portionOf(item))}
                          aria-label={`Decrease ${item.product.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-600 hover:text-slate-950"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <QuantityInput
                          value={countOf(item)}
                          max={mostOf(item)}
                          onFraction={units => setCartUnits(item.product.id, portionOf(item), units)}
                          onCommit={q => updateCartQuantity(item.product.id, q, portionOf(item))}
                          onOverStock={(n, max) => showToast(`Only ${unitsLabel(item.product.stockCount, item.product.unit)} of ${item.product.name} available. Quantity set to ${max}.`, 'alert')}
                          label={`Quantity of ${item.product.name}`}
                        />
                        <button
                          onClick={() => updateCartQuantity(item.product.id, countOf(item) + 1, portionOf(item))}
                          disabled={countOf(item) >= mostOf(item)}
                          aria-label={`Increase ${item.product.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-600 hover:text-slate-950 disabled:opacity-30"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                        {storeProfile.currencySymbol}{lineValue(item).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}

            {cart.length > 0 && (
              <>
                {/* Courier Tip Selector */}
                <div className="pt-2">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-700">Courier Appreciation Tip</span>
                    <span className="text-slate-500 tabular-nums">{storeProfile.currencySymbol}{tipAmount.toLocaleString()}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: 'None', rate: 0 },
                      { label: '5%', rate: 0.05 },
                      { label: '10%', rate: 0.10 },
                      { label: '15%', rate: 0.15 },
                    ].map(tip => (
                      <button
                        key={tip.label}
                        type="button"
                        onClick={() => setTipRate(tip.rate)}
                        className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
                          tipRate === tip.rate
                            ? 'bg-emerald-700 text-white font-bold'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {tip.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer Summary & Proceed */}
          {cart.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 space-y-3">
              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Goods Subtotal</span>
                  <span className="tabular-nums font-medium text-slate-900">{storeProfile.currencySymbol}{cartSubtotal.toLocaleString()}</span>
                </div>
                {accountDiscount && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>{orderLineLabel(accountDiscount, storeProfile.currencySymbol, true)}</span>
                    <span className="tabular-nums">−{storeProfile.currencySymbol}{accountDiscount.amount.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Transportation</span>
                  <span className="font-medium text-amber-800">Added after review</span>
                </div>
                {tipAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Courier Tip</span>
                    <span className="tabular-nums font-medium text-slate-900">{storeProfile.currencySymbol}{tipAmount.toLocaleString()}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex justify-between text-sm sm:text-base font-extrabold text-slate-950">
                  <span>Total so far</span>
                  <span className="tabular-nums">{storeProfile.currencySymbol}{finalTotal.toLocaleString()}</span>
                </div>
              </div>

              <button
                onClick={() => setIsCheckoutOpen(true)}
                disabled={hasStockProblem}
                className="w-full min-h-[48px] py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs sm:text-sm font-bold rounded-xl flex items-center justify-between transition-all active:scale-[0.99] shadow-lg shadow-emerald-900/15"
              >
                <span>{hasStockProblem ? 'Fix stock issues to continue' : 'Proceed to Checkout'}</span>
                <div className="flex items-center gap-1.5">
                  <span className="tabular-nums">{storeProfile.currencySymbol}{finalTotal.toLocaleString()}</span>
                  <ArrowRight className="w-4 h-4 text-emerald-300" />
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Checkout Modal */}
      {isCheckoutOpen && (
        <CheckoutModal
          tipAmount={tipAmount}
          onClose={() => setIsCheckoutOpen(false)}
        />
      )}
    </>
  );
};
