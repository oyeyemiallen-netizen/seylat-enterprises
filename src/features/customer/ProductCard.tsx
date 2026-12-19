import React, { useState } from 'react';
import { Product } from '../../types';
import { useApp } from '../../context/AppContext';
import { Plus, Minus, Clock, PackageCheck } from 'lucide-react';
import { QuantityInput } from '../../components/QuantityInput';
import { ProductImage } from '../../components/ProductImage';
import { wholesaleUnitOf } from '../../utils/wholesaleUnits';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelect }) => {
  const { cart, addToCart, updateCartQuantity, storeProfile, categoryLabel, showToast } = useApp();
  const [imageError, setImageError] = useState(false);

  const cartItem = cart.find(item => item.product.id === product.id);
  const quantity = cartItem?.quantity || 0;

  const isLowStock = product.stockCount > 0 && product.stockCount <= 5;

  return (
    <article 
      onClick={() => onSelect(product)}
      className="group cursor-pointer bg-white rounded-2xl border border-slate-200/80 hover:border-emerald-300 transition-all hover:shadow-md flex flex-col overflow-hidden"
    >
      {/* Product Image Slot */}
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden shrink-0">
        {!imageError ? (
          <ProductImage
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-amber-50 to-slate-100 text-slate-500">
            <PackageCheck className="w-8 h-8 text-amber-700/60 mb-1" />
            <span className="text-xs font-medium text-slate-600">{product.name}</span>
          </div>
        )}

        {/* Quiet text label / Stock alert */}
        {product.badge && (
          <div className={`absolute top-2.5 left-2.5 text-[11px] font-bold px-2 py-0.5 rounded-md backdrop-blur-sm ${
            product.badge.includes('🔥') || product.badge.includes('Few Left')
              ? 'bg-amber-600 text-white shadow-sm'
              : 'bg-black/75 text-white'
          }`}>
            {product.badge}
          </div>
        )}

        {product.isDemo && (
          <div className="absolute top-2.5 right-2.5 text-[10px] font-extrabold tracking-wider px-1.5 py-0.5 rounded-md bg-amber-300 text-amber-950 shadow-sm" title="Demo product with sample price and stock">
            DEMO
          </div>
        )}

        {/* Low stock tag if no custom badge */}
        {!product.badge && isLowStock && (
          <div className="absolute top-2.5 left-2.5 bg-amber-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-md shadow-sm">
            Only {product.stockCount} left!
          </div>
        )}

        {!product.inStock && (
          <div className="absolute inset-0 bg-white/85 backdrop-blur-[2px] flex items-center justify-center">
            <span className="text-xs font-bold text-rose-700 uppercase tracking-wider px-2 py-1 bg-rose-50 rounded-lg border border-rose-200">
              Sold Out Today
            </span>
          </div>
        )}
      </div>

      {/* Product Info */}
      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between">
        <div>
          {/* Metadata: category & prep time with typographic separator */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <span>{categoryLabel(product.category)}</span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-400" />
              <span>{product.prepTimeMinutes}m prep</span>
            </span>
          </div>

          <h3 className="font-semibold text-slate-900 text-sm sm:text-base leading-snug group-hover:text-emerald-800 transition-colors line-clamp-1">
            {product.name}
          </h3>

          <p className="text-xs text-slate-500 line-clamp-2 mt-1 leading-relaxed">
            {product.description}
          </p>
        </div>

        {/* Pricing & Cart Action */}
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base sm:text-lg font-bold text-slate-900 tabular-nums">
                {storeProfile.currencySymbol}{product.price.toLocaleString()}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 block truncate font-semibold">
              per {wholesaleUnitOf(product).toLowerCase()}
            </span>
          </div>

          {/* Touch-Friendly Add/Quantity Stepper (min 44px hitbox) */}
          <div 
            onClick={e => e.stopPropagation()} 
            className="shrink-0"
          >
            {quantity === 0 ? (
              <button
                disabled={!product.inStock}
                onClick={() => addToCart(product, 1)}
                className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 shadow-sm"
                aria-label={`Add ${product.name} to delivery bag`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            ) : (
              <div className="flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200">
                <button
                  onClick={() => updateCartQuantity(product.id, quantity - 1)}
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-700 hover:text-slate-950 active:scale-90 transition-transform"
                  aria-label="Decrease quantity"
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
                  onClick={() => addToCart(product, 1)}
                  disabled={quantity >= product.stockCount}
                  className="disabled:opacity-30 min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-700 hover:text-slate-950 active:scale-90 transition-transform"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
