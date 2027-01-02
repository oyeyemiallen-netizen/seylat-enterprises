import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Eye, EyeOff, Package, Loader2, Upload, FlaskConical, PackageCheck, PackageX, FolderInput } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ALL_CATEGORY, Product, UNCATEGORIZED } from '../../../types';
import { isRetailSizeName, unitNeedsCheck, wholesaleUnitOf } from '../../../utils/wholesaleUnits';
import { UNCATEGORIZED_LABEL } from '../../../data/categories';
import { DEMO_PRODUCTS } from '../../../data/demoProducts';
import { addDemoProducts, deleteDemoProducts, deleteProduct, moveProductsToCategory, saveProductChanges, setSellingPrices } from '../../../services/operations';
import { enabledPortions, formatUnits, PORTION_NAMES, soldInParts, toQuarter } from '../../../utils/purchaseOptions';
import { formatDateTime, formatMoney, hasConfirmedPrice, isOutOfStock, isProductForSale } from '../../../utils/format';
import { BulkImages } from './BulkImages';
import { CategoryManager } from './CategoryManager';
import { ImportProducts } from './ImportProducts';
import { ProductEditorModal } from '../../merchant/ProductEditorModal';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader } from './ui';
import { ProductImageQuickEdit } from './ProductImageQuickEdit';
import { isPlaceholderImage } from '../../../services/productImages';

const SOLD_AS: Record<string, string> = { full: 'Whole only', 'full+half': 'Whole and half', 'full+half+quarter': 'Whole, half and quarter' };
const soldAs = (p: Product) => enabledPortions(p).join('+');

export const ProductsSection: React.FC = () => {
  const { allProducts, mergedProducts, productsLoaded, storeProfile, actor, runAction, can, may, showToast, categories, categoryLabel } = useApp();
  const sym = storeProfile.currencySymbol;
  // Bulk changes, imports, categories and deleting belong to the normal Products permission. The single things below
  // can also be lent to an Acting Admin one by one.
  const canEdit = can('products');
  const canDetails = may('products.edit');
  const canPrice = may('products.price');
  const canShow = may('products.available');
  const canStock = canEdit || may('stock.update');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>(ALL_CATEGORY);
  const [show, setShow] = useState<'all' | 'for-sale' | 'needs-price' | 'out-of-stock' | 'active' | 'inactive' | 'demo' | 'genuine' | 'no-image' | 'with-image' | 'retail-hidden' | 'in-parts' | 'unit-check'>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveTarget, setMoveTarget] = useState('');
  const [stockEdit, setStockEdit] = useState<{ id: string; value: string } | null>(null);
  const [limit, setLimit] = useState(100);
  const [bulkPrice, setBulkPrice] = useState<{ mode: 'set' | 'percent' | 'clear'; value: string } | null>(null);
  const [confirmDemoDelete, setConfirmDemoDelete] = useState(false);
  const demoCount = allProducts.filter(p => p.isDemo === true).length;
  const missingDemo = DEMO_PRODUCTS.filter(d => !allProducts.some(p => p.id === d.id || p.name.trim().toLowerCase() === d.name.trim().toLowerCase())).length;
  const [editing, setEditing] = useState<Product | null | 'new'>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [priceEdit, setPriceEdit] = useState<{ id: string; value: string } | null>(null);
  const [importing, setImporting] = useState(false);

  const known = useMemo(() => new Set(categories.map(c => c.id)), [categories]);
  const needsPriceCount = allProducts.filter(p => !hasConfirmedPrice(p)).length;
  const list = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/\s+/g, ' ');
    return allProducts
      .filter(p => (category === ALL_CATEGORY || (category === UNCATEGORIZED ? !known.has(p.category) : p.category === category))
        && (show === 'all'
          || (show === 'for-sale' && isProductForSale(p))
          || (show === 'needs-price' && !hasConfirmedPrice(p))
          || (show === 'out-of-stock' && isOutOfStock(p))
          || (show === 'active' && p.active !== false)
          || (show === 'inactive' && p.active === false)
          || (show === 'demo' && p.isDemo === true)
          || (show === 'genuine' && p.isDemo !== true)
          || (show === 'no-image' && isPlaceholderImage(p.imageUrl))
          || (show === 'with-image' && !isPlaceholderImage(p.imageUrl))
          || (show === 'in-parts' && soldInParts(p))
          || (show === 'retail-hidden' && isRetailSizeName(p.name))
          || (show === 'unit-check' && p.active !== false && unitNeedsCheck(p)))
        && (!q || p.name.toLowerCase().replace(/\s+/g, ' ').includes(q) || (p.brand ?? '').toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allProducts, search, category, show, known]);
  const shown = list.slice(0, limit);
  // How one product is sold, changed straight from the list.
  const setSoldAs = (p: Product, value: string) => {
    if (!actor || value === soldAs(p)) return;
    const on = value.split('+');
    runAction(() => saveProductChanges(p.id, { purchaseOptions: { full: on.includes('full'), half: on.includes('half'), quarter: on.includes('quarter') } }, actor), `${p.name}: ${SOLD_AS[value]}`);
  };

  // Full, half and quarter for many products at once.
  const [bulkOptions, setBulkOptions] = useState('');
  const applyBulkOptions = async () => {
    if (!bulkOptions || !actor) return;
    const on = bulkOptions.split('+');
    const purchaseOptions = { full: on.includes('full'), half: on.includes('half'), quarter: on.includes('quarter') };
    const ids = [...selected];
    const ok = await runAction(async () => {
      for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(id => saveProductChanges(id, { purchaseOptions }, actor)));
      return true;
    }, `${ids.length} ${ids.length === 1 ? 'product' : 'products'} now sold as: ${on.join(', ').replace('full', 'whole')}`);
    if (ok) { setSelected(new Set()); setBulkOptions(''); }
  };

  const allShownSelected = list.length > 0 && list.every(p => selected.has(p.id));

  const toggleSelected = (id: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const moveSelected = async () => {
    if (!moveTarget || selected.size === 0 || !actor) return;
    const moving = allProducts.filter(p => selected.has(p.id)).map(({ id, name }) => ({ id, name }));
    const label = moveTarget === UNCATEGORIZED ? UNCATEGORIZED_LABEL : categoryLabel(moveTarget);
    const ok = await runAction(() => moveProductsToCategory(moving, { id: moveTarget, label }, actor).then(() => true), `Moved ${moving.length} ${moving.length === 1 ? 'product' : 'products'} to ${label}`);
    if (ok) { setSelected(new Set()); setMoveTarget(''); }
  };

  const setSelectedActive = async (active: boolean) => {
    if (!actor) return;
    const ids = [...selected];
    await runAction(async () => {
      for (const id of ids) await saveProductChanges(id, { active }, actor);
    }, active ? `${ids.length} products shown to customers` : `${ids.length} products hidden from customers`);
    setSelected(new Set());
  };

  const saveStock = async (p: Product) => {
    if (!stockEdit || !actor) return;
    const value = Math.max(0, toQuarter(Number(stockEdit.value)));
    if (!Number.isFinite(value)) return;
    if (value !== p.stockCount) {
      await runAction(() => saveProductChanges(p.id, { stockCount: value, inStock: value > 0 }, actor), `${p.name}: ${formatUnits(value)} in stock`);
    }
    setStockEdit(null);
  };

  const toggleInStock = (p: Product) => {
    if (!actor) return;
    if (!p.inStock && p.stockCount <= 0) {
      if (!canStock) { showToast(`${p.name} has no stock. Someone who may update quantities has to add some first.`, 'info'); return; }
      setStockEdit({ id: p.id, value: '' });
      showToast(`Enter how many ${p.name} you have to mark it available`, 'info');
      return;
    }
    runAction(() => saveProductChanges(p.id, { inStock: !p.inStock }, actor), p.inStock ? `${p.name} marked out of stock` : `${p.name} marked available`);
  };

  // SP (Selling Price) is the only product price. A blank SP means "not confirmed yet" and hides the product.
  const savePrice = async (p: Product) => {
    if (!priceEdit || !actor) return;
    const blank = priceEdit.value.trim() === '';
    const value = Math.round(parseFloat(priceEdit.value));
    if (!blank && (!Number.isFinite(value) || value <= 0)) { showToast('Enter an SP above 0, or leave it blank', 'alert'); return; }
    if (blank && !hasConfirmedPrice(p)) { setPriceEdit(null); return; }
    const ok = await runAction(
      () => setSellingPrices([{ product: p, price: blank ? null : value }], actor).then(() => true),
      blank ? `SP of ${p.name} cleared: hidden from customers until priced` : `SP of ${p.name} set to ${formatMoney(value, sym)}`
    );
    if (ok) setPriceEdit(null);
  };

  const applyBulkPrice = async () => {
    if (!bulkPrice || !actor) return;
    const chosen = allProducts.filter(p => selected.has(p.id));
    const n = Number(bulkPrice.value);
    let changes: { product: Product; price: number | null }[];
    if (bulkPrice.mode === 'clear') changes = chosen.map(product => ({ product, price: null }));
    else if (!bulkPrice.value.trim() || !Number.isFinite(n) || (bulkPrice.mode === 'set' ? n <= 0 : n <= -100 || n === 0)) {
      showToast(bulkPrice.mode === 'set' ? 'Enter an SP above 0' : 'Enter a percentage, e.g. 10 or -5', 'alert');
      return;
    } else if (bulkPrice.mode === 'set') changes = chosen.map(product => ({ product, price: Math.round(n) }));
    else {
      // Percentage changes only apply to products that already have an SP; unpriced ones are left blank.
      changes = chosen.filter(hasConfirmedPrice).map(product => ({ product, price: Math.max(1, Math.round(product.price * (1 + n / 100))) }));
    }
    const skipped = chosen.length - changes.length;
    const done = await runAction(() => setSellingPrices(changes, actor));
    if (done !== undefined) {
      showToast(`SP updated for ${done} ${done === 1 ? 'product' : 'products'}${skipped ? ` (${skipped} without an SP left blank)` : ''}`);
      setBulkPrice(null);
      setSelected(new Set());
    }
  };

  const toggleActive = (p: Product) =>
    actor && runAction(() => saveProductChanges(p.id, { active: p.active === false }, actor), p.active === false ? `${p.name} is visible to customers again` : `${p.name} is hidden from customers`);

  // DEMO DATA: adds the sample products that are not in the catalogue yet (never overwrites or duplicates).
  const addDemo = async () => {
    if (!actor) return;
    setImporting(true);
    const result = await runAction(() => addDemoProducts(DEMO_PRODUCTS, [...allProducts, ...mergedProducts], actor));
    if (result) {
      const note = result.skipped.length ? ` (${result.skipped.length} skipped: already in the catalogue)` : '';
      showToast(`Added ${result.added} demo products${note}`);
    }
    setImporting(false);
  };

  const removeDemo = async () => {
    if (!actor) return;
    setConfirmDemoDelete(false);
    setImporting(true);
    await runAction(() => deleteDemoProducts(allProducts, actor), `Deleted ${demoCount} demo products`);
    setImporting(false);
  };

  return (
    <div>
      <SectionHeader
        title="Products & prices"
        subtitle="Changes save to the database and show in the shop immediately. Orders already placed keep their original prices."
        actions={<div className="flex flex-wrap gap-2">{canEdit && <BulkImages />}{canEdit && <ImportProducts />}{may('products.add') && <Btn tone="primary" onClick={() => setEditing('new')}><Plus className="w-4 h-4" /> Add product</Btn>}</div>}
      />

      {canEdit && needsPriceCount > 0 && (
        <button onClick={() => { setShow('needs-price'); setCategory(ALL_CATEGORY); }} className="mb-4 w-full text-left p-3 rounded-2xl border border-amber-300 bg-amber-50 text-xs text-amber-950 hover:bg-amber-100">
          <strong>{needsPriceCount} {needsPriceCount === 1 ? 'product needs' : 'products need'} an SP (selling price).</strong> They stay hidden from customers until priced. Tap to list them.
        </button>
      )}

      {canEdit && <div className="mb-4"><CategoryManager onShowCategory={id => { setCategory(id); setShow('all'); }} /></div>}

      <div className="flex flex-col sm:flex-row flex-wrap gap-2 mb-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search products" />
        <select value={category} onChange={e => setCategory(e.target.value)} className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white" aria-label="Category">
          <option value={ALL_CATEGORY}>All categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          <option value={UNCATEGORIZED}>{UNCATEGORIZED_LABEL}</option>
        </select>
        <select value={show} onChange={e => setShow(e.target.value as typeof show)} className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white" aria-label="Visibility">
          <option value="all">All products</option>
          <option value="for-sale">On sale to customers</option>
          <option value="needs-price">Needs an SP</option>
          <option value="out-of-stock">Out of stock</option>
          <option value="active">Active only</option>
          <option value="inactive">Hidden only</option>
          <option value="demo">Demo data only</option>
          <option value="genuine">Genuine products only</option>
          <option value="no-image">Without an image ({allProducts.filter(p => isPlaceholderImage(p.imageUrl)).length})</option>
          <option value="with-image">With an image</option>
          <option value="in-parts">Sold in halves or quarters ({allProducts.filter(soldInParts).length})</option>
          <option value="unit-check">Wholesale unit to check ({allProducts.filter(p => p.active !== false && unitNeedsCheck(p)).length})</option>
          <option value="retail-hidden">Retail sizes: roll, pcs, dozen, half ({allProducts.filter(p => isRetailSizeName(p.name)).length})</option>
        </select>
      </div>

      {canEdit && (
        <div className="mb-4 p-3 rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 text-xs text-amber-950">
            <p className="font-extrabold flex items-center gap-1.5"><FlaskConical className="w-4 h-4" /> Demo data</p>
            <p>
              {demoCount} demo {demoCount === 1 ? 'product' : 'products'} in the catalogue. Demo products use sample prices and stock
              (not real SEYLAT figures), are labelled “Demo” in the shop, and can be removed in one step without touching genuine products.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Btn small tone="primary" disabled={importing || missingDemo === 0} onClick={addDemo}>
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {missingDemo === 0 ? 'All demo products added' : `Add ${missingDemo} demo products`}
            </Btn>
            <Btn small tone="danger" disabled={importing || demoCount === 0} onClick={() => setConfirmDemoDelete(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Delete demo products
            </Btn>
          </div>
        </div>
      )}

      <Card>
        {!productsLoaded ? (
          <p className="py-6 text-center text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
        ) : allProducts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Your catalogue is empty"
            text="Add your products one by one with “Add product”, or add the demo products above to try the shop out."
          />
        ) : list.length === 0 ? (
          <EmptyState icon={Package} title="No products match" />
        ) : (
          <>
          {canEdit && (
            <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-2 px-4 py-2.5 bg-white/90 backdrop-blur border-b border-slate-100 rounded-t-2xl flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 min-h-[34px]">
                <input type="checkbox" checked={allShownSelected} onChange={e => setSelected(e.target.checked ? new Set(list.map(p => p.id)) : new Set())} />
                {selected.size ? `${selected.size} selected` : `Select all ${list.length}`}
              </label>
              {selected.size > 0 && (
                <>
                  <select value={moveTarget} onChange={e => setMoveTarget(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" aria-label="Move selected products to category">
                    <option value="">Move to category…</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    <option value={UNCATEGORIZED}>{UNCATEGORIZED_LABEL}</option>
                  </select>
                  <Btn small tone="primary" disabled={!moveTarget} onClick={moveSelected}><FolderInput className="w-3.5 h-3.5" /> Move</Btn>
                  <select value={bulkPrice?.mode ?? ''} onChange={e => setBulkPrice(e.target.value ? { mode: e.target.value as 'set' | 'percent' | 'clear', value: '' } : null)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" aria-label="Change SP of selected products">
                    <option value="">Change SP…</option>
                    <option value="set">Set SP to…</option>
                    <option value="percent">Raise / lower SP by %</option>
                    <option value="clear">Clear SP (needs price)</option>
                  </select>
                  {bulkPrice && (
                    <form onSubmit={e => { e.preventDefault(); applyBulkPrice(); }} className="inline-flex items-center gap-1">
                      {bulkPrice.mode !== 'clear' && (
                        <input autoFocus type="number" step="any" value={bulkPrice.value} onChange={e => setBulkPrice({ ...bulkPrice, value: e.target.value })} placeholder={bulkPrice.mode === 'set' ? `SP (${sym})` : '% e.g. 10 or -5'} className="w-28 px-2 py-1.5 text-xs border border-emerald-400 rounded-lg tabular-nums" aria-label={bulkPrice.mode === 'set' ? 'New SP for selected products' : 'Percentage change for selected products'} />
                      )}
                      <Btn small tone="primary" type="submit">Apply to {selected.size}</Btn>
                    </form>
                  )}
                  <select value={bulkOptions} onChange={e => setBulkOptions(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" aria-label="Purchase options for selected products">
                    <option value="">How it is sold…</option>
                    {Object.entries(SOLD_AS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                  </select>
                  {bulkOptions && <Btn small tone="primary" onClick={applyBulkOptions}>Apply to {selected.size}</Btn>}
                  <Btn small onClick={() => setSelectedActive(false)}><EyeOff className="w-3.5 h-3.5" /> Hide</Btn>
                  <Btn small onClick={() => setSelectedActive(true)}><Eye className="w-3.5 h-3.5" /> Show</Btn>
                  <Btn small tone="ghost" onClick={() => { setSelected(new Set()); setBulkPrice(null); }}>Clear</Btn>
                </>
              )}
              <span className="ml-auto text-[11px] text-slate-500 tabular-nums">{list.length} {list.length === 1 ? 'product' : 'products'}</span>
            </div>
          )}
          <div className="divide-y divide-slate-100 -my-2">
            {shown.map(p => (
              <div key={p.id} className={`py-3 flex items-center gap-3 ${p.active === false ? 'opacity-60' : ''}`}>
                {canEdit && <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleSelected(p.id)} aria-label={`Select ${p.name}`} className="shrink-0" />}
                <ProductImageQuickEdit product={p} canEdit={canDetails} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {p.isDemo && <span className="mr-1.5 align-middle text-[9px] font-extrabold tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">DEMO</span>}
                    {p.name}
                  </p>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1">
                    <span className={known.has(p.category) ? '' : 'text-amber-700 font-semibold'}>{known.has(p.category) ? categoryLabel(p.category) : UNCATEGORIZED_LABEL}</span>
                    <span>·</span>
                    {stockEdit?.id === p.id ? (
                      <form onSubmit={e => { e.preventDefault(); saveStock(p); }} className="inline-flex items-center gap-1">
                        <input autoFocus type="number" min={0} step={0.25} value={stockEdit.value} onChange={e => setStockEdit({ id: p.id, value: e.target.value })} className="w-16 p-1 text-xs border border-emerald-400 rounded-lg tabular-nums" aria-label={`Stock quantity for ${p.name}`} />
                        <Btn small tone="primary" type="submit">Save</Btn>
                        <Btn small tone="ghost" type="button" onClick={() => setStockEdit(null)}>×</Btn>
                      </form>
                    ) : !canStock ? <span className="tabular-nums">{formatUnits(p.stockCount)} in stock</span> : (
                      <button onClick={() => setStockEdit({ id: p.id, value: String(p.stockCount) })} className="underline decoration-dotted underline-offset-2 hover:text-emerald-800 tabular-nums" title="Change stock quantity">{formatUnits(p.stockCount)} in stock</button>
                    )}
                    {isOutOfStock(p) && <span className="text-rose-700 font-bold">· Out of stock</span>}
                    {!hasConfirmedPrice(p) && <span className="text-amber-700 font-bold">· Needs price</span>}
                    {p.active === false && <span className="font-bold">· Hidden</span>}
                    <span className="ml-1 text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-900" title="Wholesale unit">Per {wholesaleUnitOf(p)}</span>
                    {canDetails ? (
                      <select value={soldAs(p)} onChange={e => setSoldAs(p, e.target.value)} aria-label={`How ${p.name} is sold`} title="What customers can buy" className={`max-w-full text-[11px] font-semibold pl-1.5 pr-1 py-1 rounded-lg border ${soldInParts(p) ? 'bg-emerald-100 border-emerald-300 text-emerald-900' : 'bg-white border-slate-200 text-slate-600'}`}>
                        {Object.entries(SOLD_AS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                        {!SOLD_AS[soldAs(p)] && <option value={soldAs(p)}>{enabledPortions(p).map(x => PORTION_NAMES[x]).join(' and ')} only</option>}
                      </select>
                    ) : soldInParts(p) && <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900" title="Purchase options">{enabledPortions(p).map(x => PORTION_NAMES[x]).join(' · ')}</span>}
                    {p.active !== false && unitNeedsCheck(p) && <span className="text-[10px] text-amber-700 font-semibold" title="Unit was filled in automatically. Open the product to confirm it.">· unit to check</span>}
                  </div>
                  {p.updatedAt && <p className="text-[10px] text-slate-400">Updated {formatDateTime(p.updatedAt)}</p>}
                </div>
                <div className="shrink-0 text-right">
                  {priceEdit?.id === p.id ? (
                    <form onSubmit={e => { e.preventDefault(); savePrice(p); }} className="flex items-center gap-1">
                      <input autoFocus type="number" min={1} value={priceEdit.value} onChange={e => setPriceEdit({ id: p.id, value: e.target.value })} placeholder="SP" className="w-20 p-1.5 text-sm border border-emerald-400 rounded-lg tabular-nums" aria-label={`SP for ${p.name}`} title="Leave blank to clear the SP" />
                      <Btn small tone="primary" type="submit">Save</Btn>
                      <Btn small tone="ghost" type="button" onClick={() => setPriceEdit(null)}>×</Btn>
                    </form>
                  ) : !canPrice ? (
                    <span className="text-sm font-extrabold tabular-nums text-slate-900">{hasConfirmedPrice(p) ? formatMoney(p.price, sym) : 'No SP'}</span>
                  ) : (
                    hasConfirmedPrice(p) ? (
                      <button onClick={() => setPriceEdit({ id: p.id, value: String(p.price) })} className="text-sm font-extrabold tabular-nums text-slate-900 hover:text-emerald-800 underline decoration-dotted underline-offset-4 min-h-[34px]" title="Change SP (selling price)">
                        <span className="block text-[9px] font-bold tracking-wider text-slate-400 no-underline">SP</span>
                        {formatMoney(p.price, sym)}
                      </button>
                    ) : (
                      <button onClick={() => setPriceEdit({ id: p.id, value: '' })} className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 min-h-[34px]" title="Set the SP (selling price)">
                        Set SP
                      </button>
                    )
                  )}
                </div>
                <div className="flex items-center sm:gap-1 shrink-0">
                  {canShow && <Btn small tone="ghost" onClick={() => toggleInStock(p)} title={p.inStock && p.stockCount > 0 ? 'Mark out of stock' : 'Mark available'} aria-label={p.inStock && p.stockCount > 0 ? `Mark ${p.name} out of stock` : `Mark ${p.name} available`}>
                    {p.inStock && p.stockCount > 0 ? <PackageX className="w-4 h-4" /> : <PackageCheck className="w-4 h-4 text-emerald-700" />}
                  </Btn>}
                  {canShow && <Btn small tone="ghost" onClick={() => toggleActive(p)} title={p.active === false ? 'Show to customers' : 'Hide from customers'} aria-label={p.active === false ? `Activate ${p.name}` : `Deactivate ${p.name}`}>
                    {p.active === false ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </Btn>}
                  {canDetails && <Btn small tone="ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}><Pencil className="w-4 h-4" /></Btn>}
                  {canEdit && <Btn small tone="ghost" onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`}><Trash2 className="w-4 h-4 text-rose-600" /></Btn>}
                </div>
              </div>
            ))}
          </div>
          {list.length > shown.length && (
            <div className="pt-4 text-center">
              <Btn onClick={() => setLimit(l => l + 200)}>Show more ({list.length - shown.length} left)</Btn>
            </div>
          )}
          </>
        )}
      </Card>

      {editing && <ProductEditorModal productToEdit={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}

      {deleting && (
        <Modal title="Delete product?" onClose={() => setDeleting(null)}>
          <p className="text-sm text-slate-700">
            <strong>{deleting.name}</strong> will be permanently removed from the catalogue. Past orders keep their copy of it.
            If you might sell it again, hide it instead.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Btn onClick={() => { toggleActive({ ...deleting, active: true }); setDeleting(null); }}>Hide instead</Btn>
            <Btn tone="danger" onClick={async () => {
              const p = deleting;
              setDeleting(null);
              if (!actor) return;
              await runAction(() => deleteProduct(p, actor), `${p.name} deleted`);
            }}>Delete permanently</Btn>
          </div>
        </Modal>
      )}

      {confirmDemoDelete && (
        <Modal title="Delete all demo products?" onClose={() => setConfirmDemoDelete(false)}>
          <p className="text-sm text-slate-700">
            All <strong>{demoCount}</strong> products marked as demo data will be permanently removed.
            Genuine products are not affected. Orders that included demo products keep their own copy, and the stock history stays in the inventory log.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Btn onClick={() => setConfirmDemoDelete(false)}>Keep them</Btn>
            <Btn tone="danger" onClick={removeDemo}>Delete {demoCount} demo products</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
};
