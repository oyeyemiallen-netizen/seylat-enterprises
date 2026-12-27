import React, { useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CategoryGrid } from './CategoryGrid';
import { CategoryProducts } from './CategorySearch';
import { ProductDetailSheet } from './ProductDetailSheet';
import { useShopCategories } from './useShopCategories';
import { ProductCategory } from '../../types';
import { ChevronLeft, LayoutGrid } from 'lucide-react';

/** Categories tab: every product category, then the products inside the chosen one. */
export const CategoriesView: React.FC = () => {
  const { selectedProduct, setSelectedProduct, setActiveTab } = useApp();
  const [openCategory, setOpenCategory] = useState<ProductCategory | null>(null);

  const { shopCategories, productsIn } = useShopCategories();

  const open = shopCategories.find(c => c.id === openCategory);
  // A category opens at its top, and going back returns to the card that was tapped.
  const page = useRef<HTMLDivElement>(null);
  const lastOpen = useRef<ProductCategory | null>(null);
  useLayoutEffect(() => {
    if (openCategory === lastOpen.current) return;
    const from = lastOpen.current;
    lastOpen.current = openCategory;
    if (openCategory) {
      document.getElementById(`category-tab-${openCategory}`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
      page.current?.scrollIntoView({ block: 'start' });
    } else if (from) {
      const card = document.getElementById(`category-card-${from}`);
      card?.scrollIntoView({ block: 'center' });
      card?.focus({ preventScroll: true });
    }
  }, [openCategory]);

  const openProducts = openCategory ? productsIn(openCategory) : [];

  return (
    <div ref={page} className="min-h-full bg-slate-50 scroll-mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {open ? (
          <>
            {/* Quick switch between categories */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4 -mx-4 px-4">
              {shopCategories.map(cat => (
                <button
                  key={cat.id}
                  id={`category-tab-${cat.id}`}
                  type="button"
                  onClick={() => setOpenCategory(cat.id)}
                  className={`px-3.5 py-1.5 text-xs font-bold rounded-xl whitespace-nowrap shrink-0 transition-all ${
                    cat.id === openCategory
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-950 border border-slate-200/80'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Chosen category */}
            <div className="flex items-center gap-2 mb-3">
              <button
                type="button"
                onClick={() => setOpenCategory(null)}
                className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-emerald-800 hover:bg-emerald-100/70 transition-colors"
                aria-label="Back to all categories"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold text-emerald-950 font-display leading-tight">
                  {open.label}
                </h1>
                <p className="text-xs text-slate-500 tabular-nums">
                  {openProducts.length} {openProducts.length === 1 ? 'product' : 'products'}
                </p>
              </div>
            </div>

            {/* This category's own search, then its products */}
            <CategoryProducts
              key={open.id}
              categoryId={open.id}
              categoryLabel={open.label}
              products={openProducts}
              emptyCategory={
              <div className="py-14 text-center bg-white rounded-2xl border border-dashed border-emerald-200 p-8">
                <p className="text-sm font-bold text-emerald-950">No goods in this category yet</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('shop')}
                  className="mt-4 px-4 py-2 text-xs font-bold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800"
                >
                  Back to Home
                </button>
              </div>
              }
            />
          </>
        ) : (
          <>
            {/* All categories */}
            <div className="flex items-center gap-2.5 mb-5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-amber-300/30 ring-1 ring-emerald-600/15 flex items-center justify-center text-emerald-800 shrink-0">
                <LayoutGrid className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-emerald-950 font-display">Categories</h1>
                <p className="text-xs text-slate-500">Choose a category to see its products</p>
              </div>
            </div>

            <CategoryGrid categories={shopCategories} onOpen={setOpenCategory} />
          </>
        )}
      </div>

      {selectedProduct && (
        <ProductDetailSheet product={selectedProduct} onClose={() => setSelectedProduct(null)} />
      )}
    </div>
  );
};
