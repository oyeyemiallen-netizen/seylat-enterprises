import React, { useState, useRef } from 'react';
import { Product, ProductCategory, ProductSaleType, SALE_TYPE_LABELS, saleTypeOf, UNCATEGORIZED } from '../../types';
import { UNCATEGORIZED_LABEL } from '../../data/categories';
import { useApp } from '../../context/AppContext';
import { X, Upload, Sparkles, Check, Image as ImageIcon, Plus, Zap, Loader2 } from 'lucide-react';
import { createProduct, saveProductChanges } from '../../services/operations';

/** Shrinks a photo so it fits comfortably inside a Firestore document (limit 1 MB). */
export function compressImage(file: File, maxSide = 900, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

interface ProductEditorModalProps {
  productToEdit?: Product | null;
  onClose: () => void;
}

const PRESET_IMAGES = [
  { label: 'Provisions & Supermarket Shelf', url: '/images/provisions_grocery_store_1794392731973.jpg' },
  { label: 'Snacks, Chinchin & Party Packs', url: '/images/snacks_party_pack_1794392749062.jpg' },
  { label: 'Instant Noodles & Custard', url: '/images/noodles_provisions_pack_1794392764529.jpg' },
  { label: 'Fresh Bakery Butter Bread', url: '/images/product_sourdough_bread_1793950925141.jpg' },
];

const QUICK_STARTER_TEMPLATES: Array<{
  name: string;
  category: ProductCategory;
  price: string;
  unit: string;
  description: string;
  prepTimeMinutes: string;
  stockCount: string;
  badge: string;
  imageUrl: string;
}> = [
  {
    name: 'Minimie Chinchin (44g Pocket Pack)',
    category: 'snacks',
    price: '150',
    unit: '44g pack',
    description: 'Iconic crunchy spiced golden snack bites. Signature Nigerian party crunch.',
    prepTimeMinutes: '1',
    stockCount: '50',
    badge: 'Popular',
    imageUrl: '/images/snacks_party_pack_1794392749062.jpg',
  },
  {
    name: 'Indomie Bellefull (Chicken Flavour)',
    category: 'noodles',
    price: '450',
    unit: '280g mega pack',
    description: 'Double-sized hunger buster noodles crafted for heavy appetites with aromatic chicken broth.',
    prepTimeMinutes: '3',
    stockCount: '40',
    badge: 'Mega Hunger',
    imageUrl: '/images/noodles_provisions_pack_1794392764529.jpg',
  },
  {
    name: 'Checkers Custard Powder (Vanilla 2kg Tub)',
    category: 'provisions',
    price: '4200',
    unit: '2kg family tub',
    description: 'Smooth lump-free vanilla custard powder enriched with 4 essential vitamins.',
    prepTimeMinutes: '2',
    stockCount: '16',
    badge: 'Family Size',
    imageUrl: '/images/noodles_provisions_pack_1794392764529.jpg',
  },
  {
    name: 'Beloxxi Cream Crackers (60g Double)',
    category: 'biscuits',
    price: '180',
    unit: '60g pack (6 biscuits)',
    description: 'Flaky layered golden oven-baked cream crackers. Perfect companion for hot tea.',
    prepTimeMinutes: '1',
    stockCount: '60',
    badge: 'Double Pack',
    imageUrl: '/images/snacks_party_pack_1794392749062.jpg',
  },
];

export const ProductEditorModal: React.FC<ProductEditorModalProps> = ({ productToEdit, onClose }) => {
  const { storeProfile, actor, runAction, allProducts, categories } = useApp();
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState(productToEdit ? productToEdit.active !== false : true);
  const [lowStockThreshold, setLowStockThreshold] = useState(productToEdit?.lowStockThreshold?.toString() || '');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(productToEdit?.name || '');
  const [brand, setBrand] = useState(productToEdit?.brand || '');
  const [category, setCategory] = useState<ProductCategory>(productToEdit?.category || categories[0]?.id || UNCATEGORIZED);
  // SP (Selling Price) is the only price. Empty means not confirmed yet: saved, but hidden from customers.
  const unpriced = Boolean(productToEdit && (productToEdit.needsPrice || productToEdit.price <= 0));
  const [price, setPrice] = useState(!productToEdit || unpriced ? '' : String(productToEdit.price));
  const [unit, setUnit] = useState(productToEdit?.unit || '1 unit / pack');
  const [description, setDescription] = useState(productToEdit?.description || '');
  const [prepTimeMinutes, setPrepTimeMinutes] = useState(productToEdit?.prepTimeMinutes?.toString() || '5');
  const [stockCount, setStockCount] = useState(productToEdit?.stockCount?.toString() ?? '0');
  const [inStock, setInStock] = useState(productToEdit ? productToEdit.inStock : true);
  const [badge, setBadge] = useState(productToEdit?.badge || '');
  const [featured, setFeatured] = useState(productToEdit?.featured || false);
  const [saleType, setSaleType] = useState<ProductSaleType>(productToEdit ? saleTypeOf(productToEdit) : 'retail');
  const [imageUrl, setImageUrl] = useState(productToEdit?.imageUrl || PRESET_IMAGES[0].url);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Handle local image file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose an image file (PNG, JPG, WebP).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setUploadError('Image size is too large (max 15MB).');
      return;
    }

    setUploadError(null);
    compressImage(file)
      .then(setImageUrl)
      .catch(err => setUploadError(err.message));
  };

  const handleApplyTemplate = (tpl: typeof QUICK_STARTER_TEMPLATES[0]) => {
    setName(tpl.name);
    setCategory(tpl.category);
    setPrice(tpl.price);
    setUnit(tpl.unit);
    setDescription(tpl.description);
    setPrepTimeMinutes(tpl.prepTimeMinutes);
    setStockCount(tpl.stockCount);
    setBadge(tpl.badge);
    setImageUrl(tpl.imageUrl);
    setInStock(true);
  };

  const handleStockIncrement = (amount: number) => {
    const current = parseInt(stockCount) || 0;
    const nextVal = Math.max(0, current + amount);
    setStockCount(nextVal.toString());
    if (nextVal > 0) setInStock(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !actor) return;
    // An empty selling price keeps (or makes) the product "needs a price": saved, but hidden from customers.
    const noPrice = price.trim() === '';
    const sellingPrice = noPrice ? 0 : Math.round(parseFloat(price));
    if (!noPrice && (!Number.isFinite(sellingPrice) || sellingPrice <= 0)) {
      setUploadError('Enter an SP greater than 0, or leave it empty until the price is confirmed.');
      return;
    }
    const parsedPrice = sellingPrice;
    const parsedThreshold = lowStockThreshold.trim() ? Math.max(0, parseInt(lowStockThreshold) || 0) : undefined;
    const parsedPrepTime = parseInt(prepTimeMinutes) || 5;
    const parsedStock = Math.max(0, parseInt(stockCount) || 0);
    const isAvailable = inStock && parsedStock > 0;

    setSaving(true);
    let ok: boolean | undefined;
    if (productToEdit) {
      ok = await runAction(async () => {
        await saveProductChanges(productToEdit.id, {
        name: name.trim(),
        brand: brand.trim() || undefined,
        category,
        price: parsedPrice,
        needsPrice: noPrice,
        unit: unit.trim(),
        description: description.trim(),
        prepTimeMinutes: parsedPrepTime,
        stockCount: parsedStock,
        inStock: isAvailable,
        badge: badge.trim() || undefined,
        featured,
        imageUrl,
        active,
        lowStockThreshold: parsedThreshold,
        // Products saved before the classification existed stay unset unless it is changed.
        ...(productToEdit.saleType || saleType !== 'retail' ? { saleType } : {}),
        }, actor);
        return true;
      }, 'Product saved');
    } else {
      const baseId = 'prod-' + name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
      const id = allProducts.some(p => p.id === baseId) ? `${baseId}-${Date.now().toString(36)}` : baseId;
      ok = await runAction(() => createProduct({
        id,
        name: name.trim(),
        ...(brand.trim() ? { brand: brand.trim() } : {}),
        category,
        price: parsedPrice,
        ...(noPrice ? { needsPrice: true } : {}),
        unit: unit.trim(),
        description: description.trim(),
        prepTimeMinutes: parsedPrepTime,
        stockCount: parsedStock,
        inStock: isAvailable,
        badge: badge.trim() || undefined,
        featured,
        imageUrl,
        active,
        saleType,
        ...(parsedThreshold !== undefined ? { lowStockThreshold: parsedThreshold } : {}),
      }, actor).then(() => true), 'Product added to catalogue');
    }
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] border border-emerald-900/10">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-900 to-emerald-950 text-white flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-bold mb-0.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Inventory Management</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold font-display">
              {productToEdit ? 'Edit Good & Stock Count' : 'Add New Good to Inventory'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-emerald-300 hover:text-white hover:bg-emerald-800/50 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Starter Templates (only shown when adding fresh good) */}
        {!productToEdit && (
          <div className="bg-emerald-50/70 border-b border-emerald-100 px-4 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold text-emerald-950 flex items-center gap-1">
                <Zap className="w-3 h-3 text-emerald-600" />
                <span>1-Click Starter Templates (or fill custom below):</span>
              </span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {QUICK_STARTER_TEMPLATES.map((tpl, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className="px-2.5 py-1 bg-white hover:bg-emerald-100/70 border border-emerald-200 rounded-lg text-left text-[11px] text-emerald-900 whitespace-nowrap font-medium transition-colors shrink-0 flex items-center gap-1.5"
                >
                  <Plus className="w-3 h-3 text-emerald-600" />
                  <span>{tpl.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-4 no-scrollbar flex-1">
          {/* Item Name */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Good / Product Title *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Organic Multigrain Sourdough Loaf"
              className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">Brand</label>
            <input
              type="text"
              value={brand}
              onChange={e => setBrand(e.target.value)}
              placeholder="e.g. Indomie, Hollandia"
              className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Category & Unit */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none font-medium"
              >
                {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                {!categories.some(c => c.id === category) && category !== UNCATEGORIZED && <option value={category}>{category}</option>}
                <option value={UNCATEGORIZED}>{UNCATEGORIZED_LABEL}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Unit / Package Size *
              </label>
              <input
                type="text"
                required
                value={unit}
                onChange={e => setUnit(e.target.value)}
                placeholder="e.g. 400g pouch, 70g pack, 2kg tub"
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Pricing & Stock Quantity with Quick Increments */}
          <div className="p-3.5 bg-emerald-50/50 rounded-2xl border border-emerald-100 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-950 block">
              Pricing & Available Inventory
            </span>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  SP – Selling price ({storeProfile.currencySymbol})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Not set yet"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  className="w-full text-xs sm:text-sm p-2 bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none tabular-nums font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Quantity in Stock *
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={stockCount}
                  onChange={e => {
                    setStockCount(e.target.value);
                    if (parseInt(e.target.value) > 0) setInStock(true);
                  }}
                  className="w-full text-xs sm:text-sm p-2 bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none tabular-nums font-bold text-emerald-950"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">Customers see and pay the SP. Leave it empty until the price is confirmed: the product stays hidden from customers until then.</p>

            {/* Quick stock buttons */}
            <div className="flex items-center gap-1.5 pt-1">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">Add to stock:</span>
              {[
                { label: '+5', val: 5 },
                { label: '+10', val: 10 },
                { label: '+25', val: 25 },
                { label: '+50', val: 50 },
              ].map(btn => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => handleStockIncrement(btn.val)}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300 transition-colors"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {/* Prep time & Badge */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Prep & Pack Time (minutes)
              </label>
              <input
                type="number"
                min="1"
                value={prepTimeMinutes}
                onChange={e => setPrepTimeMinutes(e.target.value)}
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Highlight Label (optional)
              </label>
              <input
                type="text"
                value={badge}
                onChange={e => setBadge(e.target.value)}
                placeholder="e.g. Bestseller, Organic, New"
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Description & Artisan Notes *
            </label>
            <textarea
              rows={2}
              required
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Describe your artisan preparation, taste notes, origins, and serving suggestions..."
              className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Product Visual Photo & File Upload */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800">
                Product Image (Choose or Upload)
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-900 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload From Phone / Device</span>
              </button>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
            />

            {uploadError && (
              <p className="text-xs text-rose-600 font-medium">{uploadError}</p>
            )}

            {/* Current Selected Image Preview */}
            <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-xl border border-slate-200">
              <img
                src={imageUrl}
                alt="Preview"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-lg object-cover bg-white border border-slate-200 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">Selected Image</p>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={e => setImageUrl(e.target.value)}
                  placeholder="Or paste custom image URL..."
                  className="w-full text-[11px] p-1.5 mt-1 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Preset image selector */}
            <div className="grid grid-cols-2 gap-2">
              {PRESET_IMAGES.map((preset, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => setImageUrl(preset.url)}
                  className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all ${
                    imageUrl === preset.url
                      ? 'border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-lg object-cover bg-slate-100 shrink-0"
                  />
                  <span className="text-[11px] font-medium text-slate-800 line-clamp-1">
                    {preset.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Retail / wholesale classification (staff only; not shown to customers) */}
          <div className="pt-2 border-t border-slate-100">
            <span className="block text-xs font-bold text-slate-800 mb-1.5">Sold as</span>
            <div role="radiogroup" aria-label="Retail or wholesale" className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-0.5">
              {(Object.keys(SALE_TYPE_LABELS) as ProductSaleType[]).map(t => (
                <button key={t} type="button" role="radio" aria-checked={saleType === t} onClick={() => setSaleType(t)}
                  className={`px-3 min-h-[34px] text-xs font-bold rounded-lg ${saleType === t ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
                  {SALE_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          {/* Availability & Featured Toggles */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={inStock}
                onChange={e => setInStock(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-0"
              />
              <span>In Stock & Ready for Delivery</span>
            </label>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={e => setFeatured(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-0"
              />
              <span>Featured on Home</span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={e => setActive(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-0"
              />
              <span>Active (visible to customers)</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <span>Low-stock alert at</span>
              <input
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={e => setLowStockThreshold(e.target.value)}
                placeholder={String(storeProfile.lowStockThreshold ?? 5)}
                className="w-16 p-2 text-xs border border-slate-200 rounded-lg"
              />
            </label>
          </div>
          {productToEdit && (
            <p className="text-[11px] text-slate-500">
              Price changes apply to new orders and carts straight away; orders already placed keep the price they were placed at. Changing the stock number here is logged as a stock correction.
            </p>
          )}
          {uploadError && <p role="alert" className="text-xs font-semibold text-rose-700">{uploadError}</p>}

          {/* Submit CTA */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] disabled:opacity-60 py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-md shadow-emerald-900/15 active:scale-95 flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>{productToEdit ? 'Save Product' : 'Add Product'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
