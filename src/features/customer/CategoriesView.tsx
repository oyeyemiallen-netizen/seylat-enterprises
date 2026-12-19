import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CategoryProducts } from './CategorySearch';
import { ProductDetailSheet } from './ProductDetailSheet';
import { useShopCategories } from './useShopCategories';
import { ProductCategory } from '../../types';
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { ProductImage } from '../../components/ProductImage';

/** Categories tab: every product category, then the products inside the chosen one. */
export const CategoriesView: React.FC = () => {
  const { selectedProduct, setSelectedProduct, setActiveTab } = useApp();
  const [openCategory, setOpenCategory] = useState<ProductCategory | null>(null);

  const { shopCategories, productsIn } = useShopCategories();

  const open = shopCategories.find(c => c.id === openCategory);
  const openProducts = openCategory ? productsIn(openCategory) : [];

  return (
    <div className="min-h-full bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {open ? (
          <>
            {/* Quick switch between categories */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4 -mx-4 px-4">
              {shopCategories.map(cat => (
                <button
                  key={cat.id}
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
                <h1 className="text-lg sm:text-xl font-extrabold text-emerald-950 font-display truncate">
                  {open.label}
                </h1>
                <p className="text-xs text-slate-500 tabular-nums">
                  {openProducts.length} {openProducts.length === 1 ? 'item' : 'items'}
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
                <p className="text-xs text-slate-500">Browse goods by aisle</p>
              </div>
            </div>

            <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {shopCategories.map(cat => {
                const items = productsIn(cat.id);
                const cover = items.find(p => p.featured)?.imageUrl || items[0]?.imageUrl;

                return (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => setOpenCategory(cat.id)}
                      className="group relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-emerald-900 text-left shadow-sm ring-1 ring-emerald-950/10 transition-transform active:scale-[0.98]"
                    >
                      {cover && (
                        <ProductImage crop
                          src={cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                      <span className="absolute inset-0 bg-gradient-to-t from-emerald-950/90 via-emerald-950/40 to-transparent" />
                      <span className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-1 rounded-xl bg-white/15 backdrop-blur-md border border-white/25 px-2.5 py-2">
                        <span className="min-w-0">
                          <span className="block text-xs sm:text-sm font-extrabold text-white leading-tight line-clamp-2">
                            {cat.label}
                          </span>
                          <span className="block text-[11px] font-semibold text-amber-200 tabular-nums mt-0.5">
                            {items.length} {items.length === 1 ? 'item' : 'items'}
                          </span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-white/80 shrink-0" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {selectedProduct && (
        <ProductDetailSheet product={selectedProduct} onClose={() => setSelectedProduct(null)} />
      )}
    </div>
  );
};
