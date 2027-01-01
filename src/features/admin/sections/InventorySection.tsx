import React, { useMemo, useState } from 'react';
import { Boxes, History, Loader2, PackagePlus, PackageMinus, Wrench } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { InventoryMovementType, Product } from '../../../types';
import { adjustStock, StockAdjustment } from '../../../services/operations';
import { formatUnits, isQuarterStep } from '../../../utils/purchaseOptions';
import { formatDateTime, formatMoney, toTime } from '../../../utils/format';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader } from './ui';
import { lowStockOf, outOfStockOf } from './metrics';
import { performedBy } from '../../../utils/delegation';
import { useInventoryLog } from './useAdminData';

const MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  restock: 'Restock',
  reduction: 'Reduction',
  correction: 'Correction',
  order_deduction: 'Order confirmed',
  order_restoration: 'Order cancelled (returned)',
  initial: 'Opening stock',
};

export const InventorySection: React.FC = () => {
  const { allProducts, storeProfile, may, categoryLabel } = useApp();
  const sym = storeProfile.currencySymbol;
  const threshold = storeProfile.lowStockThreshold ?? 5;
  const [tab, setTab] = useState<'all' | 'low' | 'out' | 'history'>('all');
  const [search, setSearch] = useState('');
  const [adjusting, setAdjusting] = useState<{ product: Product; kind: StockAdjustment } | null>(null);
  const [historyFor, setHistoryFor] = useState<Product | null>(null);
  const canUpdate = may('stock.update');
  const canReceive = canUpdate || may('stock.receive');
  const canSeeHistory = may('stock.history');
  const log = useInventoryLog(tab === 'history');

  const low = lowStockOf(allProducts, threshold);
  const out = outOfStockOf(allProducts);

  const rows = useMemo(() => {
    const base = tab === 'low' ? low : tab === 'out' ? out : allProducts;
    const q = search.trim().toLowerCase();
    return base.filter(p => !q || p.name.toLowerCase().includes(q)).sort((a, b) => a.stockCount - b.stockCount);
  }, [tab, low, out, allProducts, search]);

  const statusOf = (p: Product) =>
    p.active === false ? { label: 'Hidden', cls: 'bg-slate-100 text-slate-600' }
      : p.stockCount <= 0 || !p.inStock ? { label: 'Out of stock', cls: 'bg-rose-100 text-rose-800' }
      : p.stockCount <= (p.lowStockThreshold ?? threshold) ? { label: 'Low stock', cls: 'bg-amber-100 text-amber-900' }
      : { label: 'In stock', cls: 'bg-emerald-100 text-emerald-800' };

  return (
    <div>
      <SectionHeader
        title="Inventory"
        subtitle="Stock goes down automatically, once, when an order is accepted. Every movement is recorded and cannot be edited."
      />

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mb-4" role="tablist">
        {([
          ['all', `All (${allProducts.length})`],
          ['low', `Low stock (${low.length})`],
          ['out', `Out of stock (${out.length})`],
          ['history', 'Movement history'],
        ] as const).filter(([id]) => id !== 'history' || canSeeHistory).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`px-3.5 min-h-[38px] text-xs font-bold rounded-xl whitespace-nowrap ${tab === id ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'history' ? (
        <Card title="Stock movements" icon={History}>
          {log.loading ? <p className="text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline" /> Loading…</p>
            : log.error ? <p className="text-xs text-rose-700">{log.error}</p>
            : log.data.length === 0 ? <EmptyState icon={History} title="No stock movements yet" />
            : <MovementTable entries={log.data} />}
        </Card>
      ) : (
        <>
          <div className="mb-3"><SearchInput value={search} onChange={setSearch} placeholder="Search products" /></div>
          <Card>
            {rows.length === 0 ? (
              <EmptyState icon={Boxes} title={tab === 'all' ? 'No products yet' : 'Nothing here — good news'} />
            ) : (
              <div className="overflow-x-auto -mx-4">
                <table className="w-full text-xs min-w-[720px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                      <th className="px-4 py-2">Product</th>
                      <th className="px-2 py-2">Category</th>
                      <th className="px-2 py-2 text-right">Price</th>
                      <th className="px-2 py-2 text-right">Stock</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2">Last stock update</th>
                      <th className="px-4 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(p => {
                      const st = statusOf(p);
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{p.name}</td>
                          <td className="px-2 py-2.5 text-slate-600">{categoryLabel(p.category)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(p.price, sym)}</td>
                          <td className="px-2 py-2.5 text-right tabular-nums font-extrabold">{formatUnits(p.stockCount)}</td>
                          <td className="px-2 py-2.5"><span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${st.cls}`}>{st.label}</span></td>
                          <td className="px-2 py-2.5 text-slate-500">{formatDateTime(p.stockUpdatedAt ?? p.updatedAt)}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex justify-end gap-1">
                              {canReceive && (
                                  <Btn small tone="ghost" title="Add stock" aria-label={`Add stock to ${p.name}`} onClick={() => setAdjusting({ product: p, kind: 'restock' })}><PackagePlus className="w-4 h-4 text-emerald-700" /></Btn>
                              )}
                              {canUpdate && (
                                <>
                                  <Btn small tone="ghost" title="Reduce stock" aria-label={`Reduce stock of ${p.name}`} onClick={() => setAdjusting({ product: p, kind: 'reduction' })}><PackageMinus className="w-4 h-4 text-amber-700" /></Btn>
                                  <Btn small tone="ghost" title="Correct count" aria-label={`Correct stock of ${p.name}`} onClick={() => setAdjusting({ product: p, kind: 'correction' })}><Wrench className="w-4 h-4" /></Btn>
                                </>
                              )}
                              {canSeeHistory && <Btn small tone="ghost" title="History" aria-label={`Stock history of ${p.name}`} onClick={() => setHistoryFor(p)}><History className="w-4 h-4" /></Btn>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {adjusting && <AdjustStockModal product={adjusting.product} kind={adjusting.kind} onClose={() => setAdjusting(null)} />}
      {historyFor && <ProductHistoryModal product={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  );
};

const MovementTable: React.FC<{ entries: import('../../../types').InventoryTransaction[]; hideProduct?: boolean }> = ({ entries, hideProduct }) => (
  <div className="overflow-x-auto -mx-4">
    <table className="w-full text-xs min-w-[640px]">
      <thead>
        <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
          <th className="px-4 py-2">When</th>
          {!hideProduct && <th className="px-2 py-2">Product</th>}
          <th className="px-2 py-2">Type</th>
          <th className="px-2 py-2 text-right">Change</th>
          <th className="px-2 py-2 text-right">Before → After</th>
          <th className="px-2 py-2">Reason</th>
          <th className="px-4 py-2">By</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {[...entries].sort((a, b) => toTime(b.at) - toTime(a.at)).map(e => (
          <tr key={e.id}>
            <td className="px-4 py-2 text-slate-500 whitespace-nowrap">{formatDateTime(e.at)}</td>
            {!hideProduct && <td className="px-2 py-2 font-semibold">{e.productName}</td>}
            <td className="px-2 py-2">{MOVEMENT_LABELS[e.type] ?? e.type}{e.orderNumber ? ` · ${e.orderNumber}` : ''}</td>
            <td className={`px-2 py-2 text-right tabular-nums font-bold ${e.delta < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{e.delta > 0 ? '+' : ''}{formatUnits(e.delta)}</td>
            <td className="px-2 py-2 text-right tabular-nums">{formatUnits(e.before)} → {formatUnits(e.after)}</td>
            <td className="px-2 py-2 text-slate-600">{e.reason}</td>
            <td className="px-4 py-2 text-slate-600">{performedBy(e.byName, e.byRole)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const ProductHistoryModal: React.FC<{ product: Product; onClose: () => void }> = ({ product, onClose }) => {
  const log = useInventoryLog(true, product.id);
  return (
    <Modal title={`Stock history · ${product.name}`} onClose={onClose} wide>
      {log.loading ? <p className="text-xs text-slate-500">Loading…</p>
        : log.error ? <p className="text-xs text-rose-700">{log.error}</p>
        : log.data.length === 0 ? <p className="text-xs text-slate-500">No recorded movements for this product yet.</p>
        : <MovementTable entries={log.data} hideProduct />}
    </Modal>
  );
};

const AdjustStockModal: React.FC<{ product: Product; kind: StockAdjustment; onClose: () => void }> = ({ product, kind, onClose }) => {
  const { actor, runAction } = useApp();
  const [qty, setQty] = useState(kind === 'correction' ? String(product.stockCount) : '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const n = parseFloat(qty);
  const step = isQuarterStep(n);
  const after = Number.isNaN(n) ? null : kind === 'restock' ? product.stockCount + n : kind === 'reduction' ? product.stockCount - n : n;
  const titles = { restock: 'Add stock', reduction: 'Reduce stock', correction: 'Correct stock count' };
  const reasons = {
    restock: ['New delivery from supplier', 'Returned by customer'],
    reduction: ['Damaged', 'Expired', 'Used in shop', 'Lost / stolen'],
    correction: ['Physical count', 'Data entry fix'],
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || after === null || after < 0 || !step || !reason.trim()) return;
    setBusy(true);
    const ok = await runAction(() => adjustStock(product.id, kind, n, reason.trim(), actor), `${product.name}: stock is now ${formatUnits(after ?? 0)}`);
    setBusy(false);
    if (ok !== undefined) onClose();
  };

  return (
    <Modal title={`${titles[kind]} · ${product.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">Current stock: <strong className="tabular-nums">{formatUnits(product.stockCount)}</strong></p>
        <div>
          <label htmlFor="qty" className="block text-xs font-bold text-slate-700 mb-1">{kind === 'correction' ? 'Actual units on the shelf' : 'Units'}</label>
          <input id="qty" type="number" min={0} step={0.25} inputMode="decimal" autoFocus value={qty} onChange={e => setQty(e.target.value)} className="w-full p-3 text-sm border border-slate-200 rounded-xl tabular-nums" />
          {after !== null && <p className={`text-xs mt-1 ${after < 0 ? 'text-rose-700 font-bold' : 'text-slate-500'}`}>{after < 0 ? 'Not enough stock to remove that many.' : step ? `New stock: ${formatUnits(after)}` : 'Use whole units or quarters: 0.25, 0.5 or 0.75.'}</p>}
        </div>
        <div>
          <label htmlFor="reason" className="block text-xs font-bold text-slate-700 mb-1">Reason</label>
          <input id="reason" value={reason} onChange={e => setReason(e.target.value)} list="reason-options" placeholder="Required" className="w-full p-3 text-sm border border-slate-200 rounded-xl" />
          <datalist id="reason-options">{reasons[kind].map(r => <option key={r} value={r} />)}</datalist>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {reasons[kind].map(r => <button type="button" key={r} onClick={() => setReason(r)} className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-100 hover:bg-slate-200">{r}</button>)}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Btn type="button" tone="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy || after === null || after < 0 || !step || !reason.trim() || (kind !== 'correction' && n <= 0)}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save
          </Btn>
        </div>
      </form>
    </Modal>
  );
};
