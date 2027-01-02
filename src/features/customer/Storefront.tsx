import React, { useMemo } from 'react';
import { Product } from '../../types';
import { isOrderOpen, ORDER_STATUS_LABELS, toTime } from '../../utils/format';
import { useApp } from '../../context/AppContext';
import { ProductCard } from './ProductCard';
import { ProductDetailSheet } from './ProductDetailSheet';
import { HomeSearch } from './HomeSearch';
import { CategoryProducts } from './CategorySearch';
import { useShopCategories } from './useShopCategories';
import { ArrowRight, ChevronRight, User, Star, Clock3, Loader2 } from 'lucide-react';

export const Storefront: React.FC = () => {
  const { 
    products, 
    storeProfile, 
    activeCategory, 
    setActiveCategory, 
    cartCount, 
    cartSubtotal, 
    setIsCartOpen,
    selectedProduct,
    setSelectedProduct,
    setActiveTab,
    orders,
    currentUser,
    openAuth,
    productsLoaded,
  } = useApp();
  const { shopCategories, productsIn } = useShopCategories();

  // Home sections, built from the live catalogue.
  const featured = useMemo(() => products.filter(p => p.featured), [products]);
  const recentlyAdded = useMemo(
    () => products.filter(p => p.createdAt).sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt)).slice(0, 10),
    [products]
  );
  const showHomeSections = activeCategory === 'all';

  // Catalogue grid, filtered by the selected category. Text search lives in HomeSearch.
  const filteredProducts = productsIn(activeCategory);
  const activeCategoryInfo = shopCategories.find(c => c.id === activeCategory);

  const featuredProduct = products.find(p => p.featured) || products[0];
  const activeDeliveries = orders.filter(isOrderOpen);

  return (
    <div className="min-h-full bg-slate-50">
      {/* Search sits directly under the header, above every banner. While a search is typed,
          the homepage below is replaced by the results. */}
      <HomeSearch>
      {/* Active Order In-Progress Callout */}
      {activeDeliveries.length > 0 && (
        <aside 
          onClick={() => setActiveTab('tracking')}
          className="cursor-pointer bg-emerald-950 text-white px-4 py-2.5 sm:px-6 transition-colors hover:bg-emerald-900 border-b border-emerald-900"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="font-bold text-emerald-300">Your order:</span>
              <span className="truncate text-emerald-100">
                {activeDeliveries[0].orderNumber} · {ORDER_STATUS_LABELS[activeDeliveries[0].status]}
              </span>
            </div>
            <div className="flex items-center gap-1 font-bold text-emerald-300 shrink-0 ml-2">
              <span>Track</span>
              <ChevronRight className="w-4 h-4" />
            </div>
          </div>
        </aside>
      )}

      {/* Store Campaign Hero Banner - Green Aesthetic */}
      <section className="relative bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-950 text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-12 grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 z-10">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300 mb-2.5">
              <span>Mobile Provisions & Supermarket Express</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white font-display leading-tight">
              {storeProfile.tagline}
            </h1>


            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  const elem = document.getElementById('catalog-grid');
                  elem?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="px-5 py-2.5 bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-extrabold text-xs sm:text-sm rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5"
              >
                <span>Shop {products.length} Items</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!currentUser && (
                <button
                  onClick={() => openAuth('register')}
                  className="px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-bold rounded-xl transition-all border border-white/20 flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 relative">
            <div className="relative aspect-[16/10] sm:aspect-[16/9] rounded-2xl overflow-hidden shadow-2xl border border-emerald-400/20">
              <img
                src={storeProfile.bannerUrl}
                alt="Fresh artisan goods and provisions"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-emerald-950/90 via-emerald-950/30 to-transparent flex items-end p-4">
                <div>
                  <span className="text-[11px] text-emerald-300 font-bold tracking-wider uppercase">
                    Featured
                  </span>
                  <p className="text-sm font-bold text-white line-clamp-1">
                    {featuredProduct?.name ?? storeProfile.name}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Catalog Section */}
      <main id="catalog-grid" className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* How delivery is charged */}
        <div className="mb-6 p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between gap-3 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-extrabold text-emerald-800">Delivery:</span>
            <span>
              We deliver to your door. Transport is added after we review your address, and you see the full amount before you pay.
            </span>
          </div>
          <span className="hidden sm:inline font-bold tabular-nums text-emerald-800">
            {storeProfile.estimatedDeliveryMin}–{storeProfile.estimatedDeliveryMax} mins ETA
          </span>
        </div>

        {/* Category chips */}
        <div className="mb-6">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {shopCategories.map(cat => {
              const isActive = activeCategory === cat.id;
              const count = cat.count;

              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3.5 py-1.5 text-xs font-bold rounded-xl whitespace-nowrap shrink-0 transition-all ${
                    isActive
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-950 border border-slate-200/80'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className={`ml-1.5 tabular-nums text-[10px] ${isActive ? 'text-emerald-200' : 'text-slate-400'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {showHomeSections && (
          <>
            <ProductRow title="Featured" icon={Star} items={featured} onSelect={setSelectedProduct} />
            <ProductRow title="Recently added" icon={Clock3} items={recentlyAdded} onSelect={setSelectedProduct} />
            <h2 className="text-sm font-extrabold text-emerald-950 mb-3">All available products</h2>
          </>
        )}

        {/* Product Grid */}
        {!productsLoaded ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading products…
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center bg-white rounded-2xl border border-dashed border-emerald-200 p-8">
            <p className="text-sm font-bold text-emerald-950">No products available yet</p>
            <p className="text-xs text-slate-500 mt-1">Please check back soon.</p>
          </div>
        ) : !showHomeSections ? (
          <>
            <h2 className="text-sm font-extrabold text-emerald-950 mb-2">{activeCategoryInfo?.label ?? 'Category'}</h2>
            <CategoryProducts
              key={activeCategory}
              categoryId={activeCategory}
              categoryLabel={activeCategoryInfo?.label ?? 'this category'}
              products={filteredProducts}
              emptyCategory={
                <div className="py-16 text-center bg-white rounded-2xl border border-dashed border-emerald-200 p-8">
                  <p className="text-sm font-bold text-emerald-950">No products in this category yet</p>
                  <p className="text-xs text-slate-500 mt-1">Try another category or view all products</p>
                  <button onClick={() => setActiveCategory('all')} className="mt-4 px-4 py-2 text-xs font-bold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800">View all products</button>
                </div>
              }
            />
          </>
        ) : filteredProducts.length > 0 ? (
          // Columns follow the space there is, so names and prices also fit inside the phone frame.
          <div className="@container">
            <div className="grid grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 gap-3 @2xl:gap-5">
              {filteredProducts.map(product => (
                <ProductCard key={product.id} product={product} onSelect={p => setSelectedProduct(p)} />
              ))}
            </div>
          </div>
        ) : (
          <div className="py-16 text-center bg-white rounded-2xl border border-dashed border-emerald-200 p-8">
            <p className="text-sm font-bold text-emerald-950">No products in this category yet</p>
            <p className="text-xs text-slate-500 mt-1">Try another category or view all products</p>
            <button
              onClick={() => setActiveCategory('all')}
              className="mt-4 px-4 py-2 text-xs font-bold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800"
            >
              View all products
            </button>
          </div>
        )}
      </main>
      </HomeSearch>

      {/* Product Detail Bottom Sheet */}
      {selectedProduct && (
        <ProductDetailSheet
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}

      {/* Floating Bottom Quick Cart Bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-0 right-0 z-30 px-4 pointer-events-none">
          <div className="max-w-md mx-auto pointer-events-auto">
            <button
              onClick={() => setIsCartOpen(true)}
              className="w-full bg-emerald-900 hover:bg-emerald-800 text-white rounded-2xl p-3.5 shadow-xl shadow-emerald-950/25 flex items-center justify-between border border-emerald-700 transition-all active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5">
                <span className="bg-emerald-400 text-emerald-950 text-xs font-extrabold px-2 py-0.5 rounded-md tabular-nums">
                  {cartCount}
                </span>
                <span className="text-xs sm:text-sm font-bold">View Cart</span>
              </div>
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold tabular-nums">
                <span>{storeProfile.currencySymbol}{cartSubtotal.toLocaleString()}</span>
                <ArrowRight className="w-4 h-4 text-emerald-300" />
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const ProductRow: React.FC<{
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  items: Product[];
  onSelect: (p: Product) => void;
}> = ({ title, icon: Icon, items, onSelect }) => {
  if (items.length === 0) return null;
  return (
    <section className="mb-6">
      <h2 className="text-sm font-extrabold text-emerald-950 mb-3 flex items-center gap-1.5">
        <Icon className="w-4 h-4 text-amber-500" /> {title}
      </h2>
      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x">
        {items.map(p => (
          <div key={p.id} className="w-40 sm:w-48 shrink-0 snap-start">
            <ProductCard product={p} onSelect={onSelect} />
          </div>
        ))}
      </div>
    </section>
  );
};
