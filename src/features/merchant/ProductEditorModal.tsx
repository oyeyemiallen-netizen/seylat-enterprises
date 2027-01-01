import React, { useState, useRef } from 'react';
import { PurchaseOptions, Product, ProductCategory, UNCATEGORIZED } from '../../types';
import { enabledPortions, isQuarterStep, lineValue, PORTION_NAMES, PORTION_SIZE, PORTIONS, QUICK_LABELS, quickAmounts, toQuarter, unitsLabel } from '../../utils/purchaseOptions';
import { guessWholesaleUnit, isWholesaleUnit, WHOLESALE_UNITS, WholesaleUnit } from '../../utils/wholesaleUnits';
import { UNCATEGORIZED_LABEL } from '../../data/categories';
import { useApp } from '../../context/AppContext';
import { X, Upload, Check, Image as ImageIcon, Plus, Zap, Loader2, Trash2, RefreshCw, Undo2 } from 'lucide-react';
import { createProduct, findSameName, saveProductChanges } from '../../services/operations';
import {
  ACCEPT_ATTRIBUTE, deleteStoredImage, isPlaceholderImage, isStoredImage, PLACEHOLDER_IMAGE, prepareProductImage, PreparedImage, storeProductImage,
} from '../../services/productImages';
import { ProductImage } from '../../components/ProductImage';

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
  unit: WholesaleUnit;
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
    unit: 'Carton',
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
    unit: 'Carton',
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
    unit: 'Carton',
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
    unit: 'Carton',
    description: 'Flaky layered golden oven-baked cream crackers. Perfect companion for hot tea.',
    prepTimeMinutes: '1',
    stockCount: '60',
    badge: 'Double Pack',
    imageUrl: '/images/snacks_party_pack_1794392749062.jpg',
  },
];

export const ProductEditorModal: React.FC<ProductEditorModalProps> = ({ productToEdit, onClose }) => {
  const { storeProfile, actor, runAction, allProducts, mergedProducts, categories, can, may } = useApp();
  // Changing the price, the stock or what is on sale are separate permissions. A new product needs all of its details.
  const canPrice = !productToEdit || may('products.price');
  const canStock = !productToEdit || can('products') || may('stock.update');
  const canShow = !productToEdit || may('products.available');
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState(productToEdit ? productToEdit.active !== false : true);
  const [lowStockThreshold, setLowStockThreshold] = useState(productToEdit?.lowStockThreshold?.toString() || '');
  // Normal purchasing limit per order (empty = no limit). Customer quotas and staff overrides take precedence.
  const [maxPerOrder, setMaxPerOrder] = useState(productToEdit?.maxPerOrder?.toString() || '');
  // Which quantities customers can buy. A product without a choice yet is sold in full only.
  const [options, setOptions] = useState<PurchaseOptions>(() => {
    const on = enabledPortions(productToEdit ?? {});
    return { full: on.includes('full'), half: on.includes('half'), quarter: on.includes('quarter') };
  });
  // The three ways to sell a product, plus the product's own setting if it was saved as another mix.
  const [saleChoices] = useState(() => {
    const list: { label: string; options: PurchaseOptions }[] = [
      { label: 'Whole quantity only', options: { full: true, half: false, quarter: false } },
      { label: 'Whole and half quantities', options: { full: true, half: true, quarter: false } },
      { label: 'Whole, half and quarter quantities', options: { full: true, half: true, quarter: true } },
    ];
    return list.some(c => PORTIONS.every(x => c.options[x] === options[x]))
      ? list
      : [...list, { label: `Current setting: ${PORTIONS.filter(x => options[x]).map(x => PORTION_NAMES[x].toLowerCase()).join(' and ')} only`, options }];
  });
  const [minPerOrder, setMinPerOrder] = useState(productToEdit?.minPerOrder ? String(productToEdit.minPerOrder) : '');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(productToEdit?.name || '');
  const [brand, setBrand] = useState(productToEdit?.brand || '');
  const [category, setCategory] = useState<ProductCategory>(productToEdit?.category || categories[0]?.id || UNCATEGORIZED);
  // SP (Selling Price) is the only price. Empty means not confirmed yet: saved, but hidden from customers.
  const unpriced = Boolean(productToEdit && (productToEdit.needsPrice || productToEdit.price <= 0));
  const [price, setPrice] = useState(!productToEdit || unpriced ? '' : String(productToEdit.price));
  // Wholesale only: the unit is picked from WHOLESALE_UNITS. Older records get the unit their name points to.
  const [unit, setUnit] = useState<WholesaleUnit>(isWholesaleUnit(productToEdit?.unit) ? productToEdit!.unit as WholesaleUnit : guessWholesaleUnit(productToEdit?.name ?? '').unit);
  const [description, setDescription] = useState(productToEdit?.description || '');
  const [prepTimeMinutes, setPrepTimeMinutes] = useState(productToEdit?.prepTimeMinutes?.toString() || '5');
  const [stockCount, setStockCount] = useState(productToEdit?.stockCount?.toString() ?? '0');
  const [inStock, setInStock] = useState(productToEdit ? productToEdit.inStock : true);
  const [badge, setBadge] = useState(productToEdit?.badge || '');
  const [featured, setFeatured] = useState(productToEdit?.featured || false);
  const originalImage = productToEdit?.imageUrl || PLACEHOLDER_IMAGE;
  const [imageUrl, setImageUrl] = useState(productToEdit?.imageUrl || PLACEHOLDER_IMAGE);
  // A photo picked from the device, compressed and shown as a preview; uploaded only when the product is saved.
  const [pendingImage, setPendingImage] = useState<PreparedImage | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Handle local image file upload (gallery, camera or computer files)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again still works
    if (!file) return;
    setUploadError(null);
    setPreparing(true);
    prepareProductImage(file)
      .then(img => setPendingImage(img))
      .catch(err => setUploadError(err.message))
      .finally(() => setPreparing(false));
  };
  const removeImage = () => { setPendingImage(null); setImageUrl(PLACEHOLDER_IMAGE); };
  const undoImage = () => { setPendingImage(null); setImageUrl(originalImage); };
  const imageChanged = Boolean(pendingImage) || imageUrl !== originalImage;
  const hasImage = Boolean(pendingImage) || !isPlaceholderImage(imageUrl);

  const handleApplyTemplate = (tpl: typeof QUICK_STARTER_TEMPLATES[0]) => {
    setName(tpl.name);
    setCategory(tpl.category);
    setPrice(tpl.price);
    setUnit(tpl.unit);
    setDescription(tpl.description);
    setPrepTimeMinutes(tpl.prepTimeMinutes);
    setStockCount(tpl.stockCount);
    setBadge(tpl.badge);
    setPendingImage(null);
    setImageUrl(tpl.imageUrl);
    setInStock(true);
  };

  const handleStockIncrement = (amount: number) => {
    const current = parseFloat(stockCount) || 0;
    const nextVal = Math.max(0, current + amount);
    setStockCount(nextVal.toString());
    if (nextVal > 0) setInStock(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !actor) return;
    // One entry per product: a new name, or a changed one, must not already be in use.
    if (!productToEdit || name.trim() !== productToEdit.name.trim()) {
      const match = findSameName(name, [...allProducts, ...mergedProducts], productToEdit?.id);
      // A name that belonged to a removed duplicate points to the product that was kept.
      const twin = match?.mergedInto ? allProducts.find(p => p.id === match.mergedInto && p.id !== productToEdit?.id) : match;
      if (twin) {
        setUploadError(`"${twin.name}" is already in the inventory${twin.active === false ? ' (hidden)' : ''}. Edit that product instead, or add the size, flavour or pack to this name.`);
        return;
      }
    }
    // An empty selling price keeps (or makes) the product "needs a price": saved, but hidden from customers.
    const noPrice = price.trim() === '';
    const sellingPrice = noPrice ? 0 : Math.round(parseFloat(price));
    if (!noPrice && (!Number.isFinite(sellingPrice) || sellingPrice <= 0)) {
      setUploadError('Enter an SP greater than 0, or leave it empty until the price is confirmed.');
      return;
    }
    const parsedPrice = sellingPrice;
    const parsedThreshold = lowStockThreshold.trim() ? Math.max(0, toQuarter(parseFloat(lowStockThreshold) || 0)) : undefined;
    // 0 means no limit (so a limit can be cleared on an existing product).
    const parsedMax = maxPerOrder.trim() ? parseFloat(maxPerOrder) : 0;
    if (!isQuarterStep(parsedMax) || parsedMax < 0) {
      setUploadError('The maximum per order must be a whole number, or end in .25, .5 or .75.');
      return;
    }
    const parsedPrepTime = parseInt(prepTimeMinutes) || 5;
    const parsedStock = Math.max(0, toQuarter(parseFloat(stockCount) || 0));
    if (!PORTIONS.some(x => options[x])) {
      setUploadError('Switch on at least one purchase option: whole, half or quarter.');
      return;
    }
    const smallest = Math.min(...PORTIONS.filter(x => options[x]).map(x => PORTION_SIZE[x]));
    const parsedMin = minPerOrder.trim() ? parseFloat(minPerOrder) : 0;
    if (!Number.isFinite(parsedMin) || parsedMin < 0 || !isQuarterStep(parsedMin) || !Number.isInteger(parsedMin / smallest)) {
      setUploadError(`The minimum purchase must be a multiple of ${smallest}, the smallest option switched on. Leave it empty for no minimum.`);
      return;
    }
    if (parsedMax > 0 && parsedMin > parsedMax) {
      setUploadError('The minimum purchase cannot be more than the maximum per order.');
      return;
    }
    // Saved only when it says something new, so untouched products keep their record as it is.
    const optionFields = {
      ...(options.half || options.quarter || !options.full || productToEdit?.purchaseOptions ? { purchaseOptions: options } : {}),
      ...(parsedMin > 0 || productToEdit?.minPerOrder ? { minPerOrder: parsedMin } : {}),
    };
    const isAvailable = inStock && parsedStock > 0;

    setSaving(true);
    let ok: boolean | undefined;
    /** Uploads a newly picked photo (if any) and returns what the product's imageUrl should be. */
    const finalImage = async (productId: string) => (pendingImage ? storeProductImage(productId, pendingImage, actor) : imageUrl);
    /** The old uploaded photo is deleted once the product no longer uses it. */
    const cleanUp = async (productId: string, saved: string) => {
      if (isStoredImage(originalImage) && !isStoredImage(saved)) await deleteStoredImage(productId);
    };
    if (productToEdit) {
      ok = await runAction(async () => {
        const savedImage = await finalImage(productToEdit.id);
        await saveProductChanges(productToEdit.id, {
        name: name.trim(),
        brand: brand.trim() || undefined,
        category,
        ...(canPrice ? { price: parsedPrice, needsPrice: noPrice } : {}),
        unit,
        unitCheckedAt: new Date().toISOString(),
        description: description.trim(),
        prepTimeMinutes: parsedPrepTime,
        ...(canStock ? { stockCount: parsedStock } : {}),
        ...(canStock || canShow ? { inStock: isAvailable } : {}),
        badge: badge.trim() || undefined,
        featured,
        imageUrl: savedImage,
        ...(canShow ? { active } : {}),
        lowStockThreshold: parsedThreshold,
        ...(parsedMax > 0 || productToEdit.maxPerOrder ? { maxPerOrder: parsedMax } : {}),
        ...optionFields,
        }, actor);
        await cleanUp(productToEdit.id, savedImage);
        return true;
      }, pendingImage ? 'Product saved with its new image' : 'Product saved');
    } else {
      const baseId = 'prod-' + name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
      const id = [...allProducts, ...mergedProducts].some(p => p.id === baseId) ? `${baseId}-${Date.now().toString(36)}` : baseId;
      ok = await runAction(async () => createProduct({
        id,
        name: name.trim(),
        ...(brand.trim() ? { brand: brand.trim() } : {}),
        category,
        price: parsedPrice,
        ...(noPrice ? { needsPrice: true } : {}),
        unit,
        unitCheckedAt: new Date().toISOString(),
        description: description.trim(),
        prepTimeMinutes: parsedPrepTime,
        stockCount: parsedStock,
        inStock: isAvailable,
        badge: badge.trim() || undefined,
        featured,
        imageUrl: await finalImage(id),
        active,
        ...(parsedThreshold !== undefined ? { lowStockThreshold: parsedThreshold } : {}),
        ...(parsedMax > 0 ? { maxPerOrder: parsedMax } : {}),
        ...optionFields,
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
                Wholesale unit *
              </label>
              <select
                required
                value={unit}
                onChange={e => setUnit(e.target.value as WholesaleUnit)}
                aria-label="Wholesale unit"
                className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none font-medium"
              >
                {WHOLESALE_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">The SP is the price of one {unit.toLowerCase()}.</p>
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
                  SP – Price of one whole {unit.toLowerCase()} ({storeProfile.currencySymbol})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Not set yet"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  disabled={!canPrice}
                  className="disabled:bg-slate-100 disabled:text-slate-500 w-full text-xs sm:text-sm p-2 bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none tabular-nums font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Stock (whole {unit.toLowerCase()}s) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  required
                  value={stockCount}
                  disabled={!canStock}
                  onChange={e => {
                    setStockCount(e.target.value);
                    if (parseFloat(e.target.value) > 0) setInStock(true);
                  }}
                  className="w-full text-xs sm:text-sm p-2 bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none tabular-nums font-bold text-emerald-950 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">Customers see and pay the SP. Leave it empty until the price is confirmed: the product stays hidden from customers until then.</p>

            {(!canPrice || !canStock) && <p className="text-[11px] font-semibold text-amber-800">{!canPrice && !canStock ? 'Your access does not include prices or stock quantities.' : !canPrice ? 'Your access does not include changing prices.' : 'Your access does not include changing stock quantities.'}</p>}

            {/* Quick stock buttons */}
            {canStock && <div className="flex items-center gap-1.5 pt-1">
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
            </div>}
          </div>

          {/* Full, half and quarter */}
          <fieldset className="p-3.5 bg-amber-50/60 rounded-2xl border border-amber-200 space-y-3">
            <legend className="sr-only">Purchase options</legend>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-950 block">Purchase options</span>
              <p className="text-[11px] text-slate-600 mt-0.5">Choose how customers can buy this product. Allow halves or quarters only if this {unit.toLowerCase()} can really be divided.</p>
            </div>
            <div className="space-y-2" role="radiogroup" aria-label="Purchase options">
              {saleChoices.map(c => {
                const on = PORTIONS.every(x => options[x] === c.options[x]);
                const sp = Math.round(parseFloat(price));
                return (
                  <label key={c.label} className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer ${on ? 'border-emerald-600 bg-white' : 'border-slate-200 bg-white/60'}`}>
                    <input type="radio" name="sale-choice" checked={on} onChange={() => setOptions(c.options)} className="mt-0.5 w-4 h-4 text-emerald-600 focus:ring-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-slate-900">{c.label}</span>
                      <span className="block text-xs text-slate-600 tabular-nums">
                        {sp > 0 ? quickAmounts({ purchaseOptions: c.options }).map(n => `${QUICK_LABELS[n]} = ${storeProfile.currencySymbol}${lineValue({ product: { price: sp }, quantity: n }).toLocaleString()}`).join(' · ') : 'Prices show once the SP is set'}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
              <span>Minimum purchase (whole {unit.toLowerCase()}s)</span>
              <input type="number" min={0} step={0.25} value={minPerOrder} onChange={e => setMinPerOrder(e.target.value)} placeholder="None" aria-label="Minimum purchase quantity" className="w-20 p-2 text-xs border border-slate-200 rounded-lg bg-white" />
              {parseFloat(minPerOrder) > 0 && <span className="font-medium text-slate-500">= {unitsLabel(parseFloat(minPerOrder), unit)}</span>}
            </label>
            <p className="text-[11px] text-slate-500">Part prices are worked out from the SP. Selling ½ takes 0.5 from stock, and ¼ takes 0.25.</p>
          </fieldset>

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
              Description & Artisan Notes (optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Describe your artisan preparation, taste notes, origins, and serving suggestions..."
              className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Product image: upload from phone gallery, camera or computer; preview before saving */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Product image</span>
              {imageChanged && (
                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">Not saved yet</span>
              )}
            </div>

            <input type="file" ref={fileInputRef} accept={ACCEPT_ATTRIBUTE} onChange={handleFileUpload} className="hidden" aria-label="Choose a product image" />

            <div className="flex flex-col sm:flex-row gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
              <div className="relative w-full sm:w-36 aspect-square rounded-xl overflow-hidden bg-white border border-slate-200 shrink-0">
                {pendingImage ? (
                  <img src={pendingImage.dataUrl} alt="New image preview" className="w-full h-full object-contain bg-white" />
                ) : (
                  <ProductImage src={imageUrl} eager alt="Current product image" className="w-full h-full object-cover" />
                )}
                {preparing && (
                  <div className="absolute inset-0 bg-white/80 flex items-center justify-center text-xs font-bold text-emerald-800 gap-1.5">
                    <Loader2 className="w-4 h-4 animate-spin" /> Optimising…
                  </div>
                )}
                {!hasImage && !preparing && (
                  <span className="absolute bottom-1.5 inset-x-1.5 text-center text-[10px] font-bold text-slate-500 bg-white/90 rounded-md py-0.5">No image yet</span>
                )}
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={preparing}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:bg-slate-400"
                >
                  {hasImage ? <RefreshCw className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                  {hasImage ? 'Replace image' : 'Upload Product Image'}
                </button>
                <div className="flex gap-2">
                  {hasImage && (
                    <button type="button" onClick={removeImage} className="flex-1 min-h-[40px] px-3 rounded-xl border border-rose-200 bg-white text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-rose-50">
                      <Trash2 className="w-3.5 h-3.5" /> Remove image
                    </button>
                  )}
                  {imageChanged && productToEdit && (
                    <button type="button" onClick={undoImage} className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-100">
                      <Undo2 className="w-3.5 h-3.5" /> Undo
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  JPG, JPEG, PNG or WEBP from your gallery, camera or computer. It is resized and compressed automatically, and customers see it as soon as you save.
                  {pendingImage && <> New image: {Math.round(pendingImage.bytes / 1024)} KB.</>}
                </p>
                {uploadError && <p role="alert" className="text-xs text-rose-600 font-semibold">{uploadError}</p>}
              </div>
            </div>

            {/* Generic pictures (kept for products without their own photo yet) */}
            <details className="group">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-slate-700 min-h-[28px] flex items-center">Or use a generic picture</summary>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {PRESET_IMAGES.map((preset, idx) => (
                  <button
                    type="button"
                    key={idx}
                    onClick={() => { setPendingImage(null); setImageUrl(preset.url); }}
                    className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all ${
                      !pendingImage && imageUrl === preset.url ? 'border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img src={preset.url} alt="" className="w-9 h-9 rounded-lg object-cover bg-slate-100 shrink-0" />
                    <span className="text-[11px] font-medium text-slate-800 line-clamp-1">{preset.label}</span>
                  </button>
                ))}
              </div>
            </details>
          </div>

          {/* Availability & Featured Toggles */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={inStock}
                disabled={!canShow && !canStock}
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
                disabled={!canShow}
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
                step="any"
                value={lowStockThreshold}
                onChange={e => setLowStockThreshold(e.target.value)}
                placeholder={String(storeProfile.lowStockThreshold ?? 5)}
                className="w-16 p-2 text-xs border border-slate-200 rounded-lg"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700" title="The most a customer can order at a time. Leave empty for no limit. Staff can override it on an order; customer quotas replace it.">
              <span>Max per order</span>
              <input
                type="number"
                min={0}
                step="any"
                value={maxPerOrder}
                onChange={e => setMaxPerOrder(e.target.value)}
                placeholder="No limit"
                aria-label="Maximum quantity per order"
                className="w-20 p-2 text-xs border border-slate-200 rounded-lg"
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
