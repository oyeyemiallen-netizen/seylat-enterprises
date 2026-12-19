import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Loader2, ArrowLeft, Plus, Minus, PackageCheck, SearchX } from 'lucide-react';
import { Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { isLowStock, isProductAvailable } from '../../utils/format';
import { searchProducts } from './productSearch';
import { QuantityInput } from '../../components/QuantityInput';
import { ProductImage } from '../../components/ProductImage';

const DEBOUNCE_MS = 220;

/**
 * Homepage search. While the customer has a search typed, the home sections below are swapped for
 * the results; clearing the search (or "Back to home") brings the homepage straight back.
 * Results come from the same live product listener the rest of the shop uses, so prices and stock
 * are always the database's current values.
 */
export const HomeSearch: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { products, productsLoaded, searchQuery, setSearchQuery, setSelectedProduct, cartCount, categoryLabel } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [debouncedQuery, setDebouncedQuery] = useState(searchQuery);

  useEffect(() => {
    if (searchQuery === debouncedQuery) return;
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchQuery, debouncedQuery]);

  const isSearching = searchQuery.trim() !== '';
  const isPending = isSearching && searchQuery.trim() !== debouncedQuery.trim();
  const results = useMemo(() => searchProducts(products, debouncedQuery, categoryLabel), [products, debouncedQuery, categoryLabel]);

  // Enter or the search icon: show results now and close the phone keyboard so they are visible.
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setDebouncedQuery(searchQuery);
    if (searchQuery.trim()) inputRef.current?.blur();
    else inputRef.current?.focus();
  };

  const clear = (refocus: boolean) => {
    setSearchQuery('');
    setDebouncedQuery('');
    if (refocus) inputRef.current?.focus();
  };

  return (
    <>
      <section className="relative px-4 sm:px-6 pt-3 pb-3 bg-gradient-to-b from-emerald-50/80 via-white to-amber-50/40 border-b border-emerald-950/5">
        <form
          role="search"
          onSubmit={submit}
          className="max-w-3xl mx-auto"
        >
          <div className="group relative flex items-center h-12 rounded-2xl bg-white/75 backdrop-blur-xl backdrop-saturate-150 border border-white/80 ring-1 ring-emerald-900/10 shadow-[0_8px_24px_-14px_rgba(6,78,59,0.45)] transition-all duration-200 focus-within:ring-2 focus-within:ring-emerald-500/50 focus-within:shadow-[0_10px_28px_-12px_rgba(245,158,11,0.45)] focus-within:bg-white/90">
            <button
              type="submit"
              aria-label="Search"
              className="shrink-0 h-full pl-3.5 pr-2 flex items-center text-emerald-700 hover:text-emerald-900 transition-colors"
            >
              <Search className="w-5 h-5 stroke-[2.2]" />
            </button>
            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') clear(false);
              }}
              placeholder="Search for products..."
              aria-label="Search for products"
              className="flex-1 min-w-0 h-full bg-transparent text-base sm:text-[15px] text-slate-900 placeholder:text-slate-400 font-medium outline-none [&::-webkit-search-cancel-button]:appearance-none"
            />
            {/* Fixed-width slot so the spinner and clear button never shift the text. */}
            <div className="shrink-0 w-[4.5rem] h-full flex items-center justify-end pr-1.5 gap-0.5">
              {isPending && <Loader2 aria-label="Searching" className="w-4 h-4 text-amber-500 animate-spin" />}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => clear(true)}
                  aria-label="Clear search"
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-emerald-900 hover:bg-emerald-50 active:scale-90 transition-all"
                >
                  <X className="w-4 h-4 stroke-[2.4]" />
                </button>
              )}
            </div>
          </div>
        </form>
      </section>

      {isSearching ? (
        <section
          aria-live="polite"
          className={`max-w-3xl mx-auto px-4 sm:px-6 pt-4 ${cartCount > 0 ? 'pb-28' : 'pb-8'}`}
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <button
              type="button"
              onClick={() => clear(false)}
              className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 min-h-[36px]"
            >
              <ArrowLeft className="w-4 h-4" /> Back to home
            </button>
            <p className="text-xs text-slate-500 truncate">
              {!productsLoaded || isPending ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" /> Searching…
                </span>
              ) : (
                <>
                  {results.length} {results.length === 1 ? 'result' : 'results'} for{' '}
                  <span className="font-bold text-emerald-950">“{debouncedQuery.trim()}”</span>
                </>
              )}
            </p>
          </div>

          {!productsLoaded ? (
            <div className="py-14 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading products…
            </div>
          ) : results.length === 0 && !isPending ? (
            <div className="py-12 px-6 text-center bg-white/80 rounded-2xl border border-dashed border-emerald-200">
              <SearchX className="w-8 h-8 mx-auto text-amber-500 mb-2" />
              <p className="text-sm font-extrabold text-emerald-950">No products found</p>
              <p className="text-xs text-slate-500 mt-1">Check the spelling, or try a brand or category such as “Indomie” or “biscuits”.</p>
              <button
                type="button"
                onClick={() => clear(true)}
                className="mt-4 px-4 py-2 text-xs font-bold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800"
              >
                Clear search
              </button>
            </div>
          ) : (
            <ul className={`space-y-2.5 transition-opacity ${isPending ? 'opacity-60' : ''}`}>
              {results.map(product => (
                <SearchResultRow key={product.id} product={product} onOpen={() => setSelectedProduct(product)} />
              ))}
            </ul>
          )}
        </section>
      ) : (
        children
      )}
    </>
  );
};

const SearchResultRow: React.FC<{ product: Product; onOpen: () => void }> = ({ product, onOpen }) => {
  const { cart, addToCart, updateCartQuantity, storeProfile, categoryLabel, showToast } = useApp();
  const [imageError, setImageError] = useState(false);
  const quantity = cart.find(item => item.product.id === product.id)?.quantity ?? 0;
  const available = isProductAvailable(product);
  const low = available && isLowStock(product, storeProfile.lowStockThreshold);
  const money = (n: number) => `${storeProfile.currencySymbol}${n.toLocaleString()}`;

  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        aria-label={`View ${product.name}`}
        className="flex items-center gap-3 p-2.5 bg-white rounded-2xl border border-slate-200/80 hover:border-emerald-300 hover:shadow-md transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
      >
        <div className="relative w-[68px] h-[68px] shrink-0 rounded-xl overflow-hidden bg-slate-100">
          {!imageError ? (
            <ProductImage
              src={product.imageUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className={`w-full h-full object-cover ${available ? '' : 'grayscale opacity-60'}`}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-50 to-slate-100">
              <PackageCheck className="w-6 h-6 text-amber-700/60" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 truncate">
            {product.isDemo && <span className="mr-1.5 px-1 py-px rounded bg-amber-300 text-amber-950 text-[9px] font-extrabold">DEMO</span>}
            {product.brand || categoryLabel(product.category)}
          </p>
          <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">{product.name}</h3>
          <div className="mt-1 flex items-center gap-x-2 gap-y-0.5 flex-wrap">
            <span className="text-sm font-extrabold text-emerald-900 tabular-nums">{money(product.price)}</span>
            <span
              className={`text-[11px] font-bold ${
                !available ? 'text-rose-600' : low ? 'text-amber-600' : 'text-emerald-600'
              }`}
            >
              {!available ? 'Out of stock' : low ? `Only ${product.stockCount} left` : 'In stock'}
            </span>
          </div>
        </div>

        <div className="shrink-0" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
          {quantity === 0 ? (
            <button
              type="button"
              disabled={!available}
              onClick={() => addToCart(product, 1)}
              aria-label={`Add ${product.name} to cart`}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs flex items-center gap-1 transition-all active:scale-95 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> {available ? 'Add' : 'Sold out'}
            </button>
          ) : (
            <div className="flex items-center bg-emerald-50 rounded-xl p-0.5 border border-emerald-200">
              <button
                type="button"
                onClick={() => updateCartQuantity(product.id, quantity - 1)}
                aria-label={`Remove one ${product.name}`}
                className="min-h-[40px] min-w-[34px] flex items-center justify-center text-emerald-900 active:scale-90 transition-transform"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <QuantityInput
                value={quantity}
                max={product.stockCount}
                onCommit={q => updateCartQuantity(product.id, q)}
                onOverStock={(n, max) => showToast(`Only ${max} available. Quantity set to ${max}.`, 'alert')}
                label={`Quantity of ${product.name}`}
              />
              <button
                type="button"
                onClick={() => addToCart(product, 1)}
                disabled={quantity >= product.stockCount}
                aria-label={`Add one more ${product.name}`}
                className="disabled:opacity-30 min-h-[40px] min-w-[34px] flex items-center justify-center text-emerald-900 active:scale-90 transition-transform"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
};
