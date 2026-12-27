import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Info, Loader2, Minus, Plus, ShoppingCart, Trash2, Undo2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ProductImage } from '../../components/ProductImage';
import { QuantityChoices } from '../../components/QuantityChoices';
import { QuantityInput } from '../../components/QuantityInput';
import { OTHER_ITEMS_LABEL } from '../../data/categories';
import { findCartProblems } from '../../services/operations';
import { CartItem } from '../../types';
import { cartSections, cartTotals } from '../../utils/cart';
import { lineValue, minUnits, mostUnits, nextDown, nextUp, quantityLabel, soldInParts, unitWord } from '../../utils/purchaseOptions';
import { CheckoutModal } from './CheckoutModal';
import { OrderSummaryRows } from './OrderSummaryRows';
import { useCustomerLimits } from './useCustomerLimits';

const rowId = (productId: string) => `cart-line-${productId}`;

/** Cart tab: what is being bought, the order summary, and the way into checkout. */
export const CartView: React.FC = () => {
  const {
    cart, cartOldPrices, addToCart, setCartUnits, removeFromCart, activeTab, setActiveTab, storeProfile, myDiscount,
    allProducts, productsLoaded, categories, currentUser, viewMode,
  } = useApp();
  const sym = storeProfile.currencySymbol;
  const money = (n: number) => `${sym}${n.toLocaleString()}`;

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  // Why a typed amount was refused, kept under the item until its quantity changes. `seen` once checkout has pointed at it.
  const [refused, setRefused] = useState<{ id: string; why: string; seen?: boolean } | null>(null);
  const [removed, setRemoved] = useState<CartItem | null>(null);
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 10000);
    return () => clearTimeout(t);
  }, [removed]);

  // Prices and stock can only be checked once the catalogue has loaded.
  const ready = productsLoaded && allProducts.length > 0;
  const limits = useCustomerLimits(currentUser?.id, activeTab === 'cart');
  const problemOf = (item: CartItem) => (ready ? findCartProblems([item], allProducts, limits)[0] : undefined);
  const withProblems = cart.filter(problemOf);

  const remove = (item: CartItem) => {
    removeFromCart(item.product.id);
    setRemoved(item);
    setRefused(null);
  };
  const change = (item: CartItem, units: number) => {
    if (units <= 0) { remove(item); return; }
    const why = setCartUnits(item.product.id, units);
    setRefused(why ? { id: item.product.id, why } : null);
  };
  const undoRemove = () => {
    if (removed && addToCart(removed.product, removed.quantity, removed.specialInstructions)) setRemoved(null);
  };

  const totals = cartTotals(cart, myDiscount);
  const sections = cartSections(cart);
  const categoryOf = (id: string) => categories.find(c => c.id === id)?.label ?? OTHER_ITEMS_LABEL;

  const showLine = (id: string) => document.getElementById(rowId(id))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const checkout = () => {
    if (!ready || !cart.length) return;
    // The amount just typed was not accepted: the customer sees that before going on with the old one.
    if (refused && !refused.seen) {
      setRefused({ ...refused, seen: true });
      showLine(refused.id);
      return;
    }
    if (withProblems.length) { showLine(withProblems[0].product.id); return; }
    setIsCheckoutOpen(true);
  };
  const checkoutButton = (
    <button
      type="button"
      onClick={checkout}
      disabled={!ready}
      className="w-full min-h-[52px] px-5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-base font-bold rounded-xl flex items-center justify-center gap-2 transition-colors shadow-lg shadow-emerald-900/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
    >
      {ready ? <>CHECKOUT <ArrowRight className="w-5 h-5 text-amber-300" /></> : <><Loader2 className="w-4 h-4 animate-spin" /> Checking prices and stock…</>}
    </button>
  );

  const undoBar = removed && (
    <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 pl-4 pr-2 py-1.5 text-sm text-slate-800">
      <span className="min-w-0 truncate">Removed {removed.product.name}</span>
      <button type="button" onClick={undoRemove} className="min-h-[40px] px-3 font-bold text-emerald-800 hover:underline flex items-center gap-1.5 shrink-0">
        <Undo2 className="w-4 h-4" /> Undo
      </button>
    </div>
  );

  if (!cart.length) {
    return (
      <div className="min-h-full bg-white px-4 py-10 sm:py-16">
        <div className="max-w-md mx-auto space-y-6">
          {undoBar}
          <div className="flex flex-col items-center text-center">
            <div className="relative w-28 h-28 rounded-full bg-emerald-50 flex items-center justify-center mb-6">
              <ShoppingCart className="w-12 h-12 text-emerald-700" strokeWidth={1.6} />
              <span aria-hidden="true" className="absolute top-3 right-3 w-8 h-8 rounded-full bg-amber-400 border-4 border-white text-emerald-950 text-xs font-extrabold flex items-center justify-center">0</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display">Your shopping cart is empty.</h1>
            <p className="text-sm text-slate-600 mt-2">Products you add will be kept here until you check out.</p>
            <button type="button" onClick={() => setActiveTab('shop')} className="mt-6 min-h-[48px] px-7 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl transition-colors">
              CONTINUE SHOPPING
            </button>
          </div>
        </div>
      </div>
    );
  }

  const renderLine = (item: CartItem) => {
    const p = item.product;
    const problem = problemOf(item);
    const oldPrice = ready ? cartOldPrices.get(p.id) : undefined;
    const up = nextUp(p, item.quantity);
    return (
      <li key={p.id} id={rowId(p.id)} className="p-4 border-t border-slate-200 first:border-t-0">
        <div className="grid grid-cols-[72px_minmax(0,1fr)_32px] @2xl:grid-cols-[72px_minmax(0,1fr)_96px_140px_104px_40px] gap-x-4 gap-y-3 items-start @2xl:items-center">
          <ProductImage src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="w-[72px] h-[72px] rounded-xl object-cover bg-slate-50 border border-slate-200" />

          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 leading-snug break-words">{p.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{categoryOf(p.category)}</p>
            <p className="@2xl:hidden text-sm text-slate-700 mt-1 tabular-nums">{money(p.price)} <span className="text-xs text-slate-500">per {unitWord(p.unit)}</span></p>
            <span className={`inline-block mt-1.5 px-2 py-0.5 rounded-md text-xs font-semibold ${Number.isInteger(item.quantity) ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
              {quantityLabel(item)}
            </span>
          </div>

          <button type="button" onClick={() => remove(item)} aria-label={`Remove ${p.name}`} title="Remove" className="@2xl:order-last justify-self-end w-10 h-10 -mt-2 -mr-2 @2xl:m-0 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors">
            <Trash2 className="w-[18px] h-[18px]" />
          </button>

          <p className="hidden @2xl:block text-right text-sm text-slate-700 tabular-nums">{money(p.price)}<span className="block text-xs text-slate-500">per {unitWord(p.unit)}</span></p>

          <div className="col-span-3 flex items-center justify-between gap-3 @2xl:contents">
          <div className="@2xl:justify-self-center flex items-center rounded-xl border border-slate-300 bg-white">
            <button type="button" onClick={() => change(item, nextDown(p, item.quantity))} aria-label={`Decrease ${p.name}`} className="w-11 h-11 @2xl:w-10 rounded-l-xl flex items-center justify-center text-emerald-800 hover:bg-emerald-50">
              <Minus className="w-4 h-4" />
            </button>
            <span className="border-x border-slate-300 px-1 h-11 flex items-center"><QuantityInput value={item.quantity} onCommit={units => change(item, units)} label={`Quantity of ${p.name}`} className="min-w-[44px] bg-amber-50/70" /></span>
            <button type="button" onClick={() => change(item, up)} disabled={up > mostUnits(p)} aria-label={`Increase ${p.name}`} className="w-11 h-11 @2xl:w-10 rounded-r-xl flex items-center justify-center text-emerald-800 hover:bg-emerald-50 disabled:opacity-30">
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <p className="self-center text-right tabular-nums">
            <span className="@2xl:hidden block text-xs text-slate-500">Subtotal</span>
            <span className="text-base font-extrabold text-emerald-900">{money(lineValue(item))}</span>
          </p>
          </div>
        </div>

        {(problem || refused?.id === p.id) && (
          <p role="alert" className="mt-3 text-sm text-rose-800 font-medium bg-rose-50 rounded-lg px-3 py-2 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{refused?.id === p.id ? `${refused.why} Your quantity is still ${quantityLabel(item)}.` : problem}</span>
          </p>
        )}
        {oldPrice !== undefined && (
          <p className="mt-3 text-sm text-amber-900 bg-amber-50 rounded-lg px-3 py-2 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" /> <span>The price was {money(oldPrice)} when you added this. It is now {money(p.price)}.</span>
          </p>
        )}
        {soldInParts(p) && (
          <div className="mt-3 @2xl:pl-[88px]">
            <QuantityChoices compact product={p} value={item.quantity} least={minUnits(p)} most={mostUnits(p)} onPick={units => change(item, units)} />
          </div>
        )}
        {item.specialInstructions && <p className="mt-2 text-xs text-slate-600"><span className="font-semibold">Note:</span> {item.specialInstructions}</p>}
      </li>
    );
  };

  return (
    <>
      <div className="min-h-full bg-white @container">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
          <div className="flex items-center justify-between gap-3 mb-5">
            <h1 className="text-lg @sm:text-xl @2xl:text-2xl whitespace-nowrap font-extrabold text-emerald-950 font-display border-l-4 border-amber-400 pl-3">Shopping Cart</h1>
            <button type="button" onClick={() => setActiveTab('shop')} className="min-h-[40px] text-sm whitespace-nowrap font-bold text-emerald-700 hover:underline">Continue shopping</button>
          </div>

          <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_340px] items-start">
            <div className="space-y-6 min-w-0">
              {undoBar}
              {sections.map(s => (
                <section key={s.id} aria-labelledby={`cart-${s.id}`} className="@container rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-100 grid grid-cols-[minmax(0,1fr)_auto] @2xl:grid-cols-[minmax(0,1fr)_96px_140px_104px_40px] gap-x-4 items-center">
                    <h2 id={`cart-${s.id}`} className="text-sm font-bold text-emerald-950">{s.title}</h2>
                    <span className="@2xl:hidden text-xs text-emerald-800">{s.items.length} {s.items.length === 1 ? 'product' : 'products'}</span>
                    <span aria-hidden="true" className="hidden @2xl:block text-right text-xs font-semibold text-emerald-800">Unit price</span>
                    <span aria-hidden="true" className="hidden @2xl:block text-center text-xs font-semibold text-emerald-800">Quantity</span>
                    <span aria-hidden="true" className="hidden @2xl:block text-right text-xs font-semibold text-emerald-800">Subtotal</span>
                  </div>
                  <ul>{s.items.map(renderLine)}</ul>
                </section>
              ))}
            </div>

            <section aria-labelledby="cart-summary" className="rounded-2xl border border-slate-200 overflow-hidden @4xl:sticky @4xl:top-20">
              <h2 id="cart-summary" className="px-5 py-3 bg-emerald-900 text-white text-sm font-bold tracking-wide">ORDER SUMMARY</h2>
              <div className="p-5 space-y-5">
                <OrderSummaryRows totals={totals} symbol={sym} />
                {withProblems.length > 0 && (
                  <p className="text-sm text-rose-800 font-medium">Please fix {withProblems.length === 1 ? '1 product' : `${withProblems.length} products`} in your cart before checking out.</p>
                )}
                <div className="hidden @4xl:block">{checkoutButton}</div>
              </div>
            </section>
          </div>

          {/* On phones the total and checkout stay in reach above the bottom bar while the list scrolls. */}
          <div className={`@4xl:hidden sticky z-20 mt-6 rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_-6px_24px_-8px_rgba(6,78,59,0.25)] flex items-center gap-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] ${viewMode === 'mobile-frame' ? '' : 'md:bottom-4'}`}>
            <p className="shrink-0 pl-1">
              <span className="block text-xs text-slate-500">Before delivery</span>
              <span className="text-lg font-extrabold text-emerald-900 tabular-nums font-display">{money(totals.payable)}</span>
            </p>
            {checkoutButton}
          </div>
        </div>
      </div>

      {isCheckoutOpen && <CheckoutModal onClose={() => setIsCheckoutOpen(false)} />}
    </>
  );
};
