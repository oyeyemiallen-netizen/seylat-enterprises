import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Search, X, SearchX } from 'lucide-react';
import { Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatMoney } from '../../utils/format';
import { ProductCard } from './ProductCard';
import { searchProducts } from './productSearch';

// ---------------------------------------------------------------------------------------------
// Each category keeps its own search text, keyed by category ID, so searching in one category
// never changes another. The text survives switching between categories (and between the Home
// chips and the Categories tab) until the customer clears it.
// ---------------------------------------------------------------------------------------------
const terms = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const setTerm = (categoryId: string, value: string) => {
  if (value) terms.set(categoryId, value);
  else terms.delete(categoryId);
  listeners.forEach(fn => fn());
};

function useCategoryTerm(categoryId: string): [string, (v: string) => void] {
  const value = useSyncExternalStore(subscribe, () => terms.get(categoryId) ?? '');
  return [value, v => setTerm(categoryId, v)];
}

const DEBOUNCE_MS = 150;
const MAX_SUGGESTIONS = 6;

/**
 * A category's own search bar and its product grid. Only the products passed in (this category,
 * from the live catalogue, filtered by category ID) are ever searched or shown.
 */
export const CategoryProducts: React.FC<{
  categoryId: string;
  categoryLabel: string;
  products: Product[];
  emptyCategory: React.ReactNode;
}> = ({ categoryId, categoryLabel, products, emptyCategory }) => {
  const { setSelectedProduct, storeProfile, categoryLabel: labelOf } = useApp();
  const [term, setTermFor] = useCategoryTerm(categoryId);
  const [debounced, setDebounced] = useState(term);
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(term), term ? DEBOUNCE_MS : 0);
    return () => window.clearTimeout(t);
  }, [term]);
  // A new category starts from its own saved text straight away.
  useEffect(() => {
    setDebounced(terms.get(categoryId) ?? '');
    setHighlight(-1);
  }, [categoryId]);

  // An empty box always shows the whole category at once; typed text is applied after a short pause.
  const query = term.trim() ? debounced.trim() : '';
  const searching = query.length > 0;
  const results = useMemo(
    () => (searching ? searchProducts(products, query, labelOf) : products),
    [products, query, searching, labelOf]
  );
  const suggestions = searching && focused ? results.slice(0, MAX_SUGGESTIONS) : [];

  const clear = () => {
    setTermFor('');
    setDebounced('');
    setHighlight(-1);
    inputRef.current?.focus();
  };

  const pick = (p: Product) => {
    setFocused(false);
    inputRef.current?.blur();
    setSelectedProduct(p);
  };

  if (products.length === 0) return <>{emptyCategory}</>;

  return (
    <>
      <div className="relative mb-4" role="search">
        <div className="flex items-center gap-2 bg-white/80 backdrop-blur-md border border-emerald-200/80 rounded-2xl px-3 shadow-sm focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-amber-300/50 transition-all">
          <Search className="w-4 h-4 text-emerald-700 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={term}
            onChange={e => {
              setTermFor(e.target.value);
              setHighlight(-1);
            }}
            onFocus={() => setFocused(true)}
            // Let a tap on a suggestion land before the list closes.
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                if (term) clear();
                else inputRef.current?.blur();
              } else if (e.key === 'ArrowDown' && suggestions.length) {
                e.preventDefault();
                setHighlight(h => Math.min(h + 1, suggestions.length - 1));
              } else if (e.key === 'ArrowUp' && suggestions.length) {
                e.preventDefault();
                setHighlight(h => Math.max(h - 1, -1));
              } else if (e.key === 'Enter') {
                if (highlight >= 0 && suggestions[highlight]) pick(suggestions[highlight]);
                else inputRef.current?.blur();
              }
            }}
            placeholder={`Search in ${categoryLabel}`}
            aria-label={`Search in ${categoryLabel}`}
            aria-autocomplete="list"
            aria-controls={`cat-suggest-${categoryId}`}
            // 16px on phones stops iOS zooming in on focus.
            className="flex-1 min-w-0 min-h-[46px] bg-transparent text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {term && (
            <button
              type="button"
              onClick={clear}
              aria-label={`Clear search in ${categoryLabel}`}
              className="min-h-[36px] min-w-[36px] -mr-1 flex items-center justify-center rounded-full text-slate-500 hover:text-emerald-900 hover:bg-emerald-50"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {suggestions.length > 0 && (
          <ul
            id={`cat-suggest-${categoryId}`}
            role="listbox"
            className="absolute z-30 left-0 right-0 mt-1.5 bg-white/95 backdrop-blur-md border border-emerald-100 rounded-2xl shadow-lg overflow-hidden"
          >
            {suggestions.map((p, i) => (
              <li key={p.id} role="option" aria-selected={i === highlight}>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(p)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs min-h-[44px] ${i === highlight ? 'bg-emerald-50' : 'hover:bg-emerald-50/70'}`}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900 truncate">{p.name}</span>
                    {p.brand && <span className="block text-[11px] text-slate-500 truncate">{p.brand}</span>}
                  </span>
                  <span className="font-bold text-emerald-800 tabular-nums shrink-0">{formatMoney(p.price, storeProfile.currencySymbol)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {searching && (
        <p className="text-xs text-slate-500 mb-3" aria-live="polite">
          {results.length} {results.length === 1 ? 'match' : 'matches'} for “{query}” in {categoryLabel}
        </p>
      )}

      {results.length > 0 ? (
        <div className="@container">
          <div className="grid grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 gap-3 @2xl:gap-5">
            {results.map(product => (
              <ProductCard key={product.id} product={product} onSelect={p => setSelectedProduct(p)} />
            ))}
          </div>
        </div>
      ) : (
        <div className="py-12 text-center bg-white/80 rounded-2xl border border-dashed border-emerald-200 p-8">
          <SearchX className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-emerald-950">No “{query}” in {categoryLabel}</p>
          <p className="text-xs text-slate-500 mt-1">Check the spelling, try a shorter word, or look in another category.</p>
          <button type="button" onClick={clear} className="mt-4 px-4 min-h-[40px] text-xs font-bold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800">
            Show all {categoryLabel}
          </button>
        </div>
      )}
    </>
  );
};
