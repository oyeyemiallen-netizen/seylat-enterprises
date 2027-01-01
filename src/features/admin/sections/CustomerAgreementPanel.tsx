import React, { useEffect, useMemo, useState } from 'react';
import { Handshake, Loader2, Plus, Trash2 } from 'lucide-react';
import { isQuarterStep } from '../../../utils/purchaseOptions';
import { useApp } from '../../../context/AppContext';
import { CustomerAgreement, UserProfile } from '../../../types';
import { formatDateTime, formatMoney } from '../../../utils/format';
import { removeCustomerAgreement, saveCustomerAgreement } from '../../../services/orderEditing';
import { Btn } from './ui';

type PriceRow = { productId: string; price: string };
type LimitRow = { productId: string; maxQty: string };

/**
 * A customer's special arrangement: negotiated prices (used when staff create or edit their orders) and
 * purchasing quotas (the most they may order of a product at a time, replacing the product's normal limit;
 * staff can still override it on an order). Staff with the discounts permission only.
 */
export const CustomerAgreementPanel: React.FC<{ customer: UserProfile; agreement: CustomerAgreement | null }> = ({ customer, agreement }) => {
  const { allProducts, actor, runAction, storeProfile } = useApp();
  const sym = storeProfile.currencySymbol;
  const fromAgreement = () => ({
    prices: (agreement?.specialPrices ?? []).map(s => ({ productId: s.productId, price: String(s.price) })),
    limits: (agreement?.limits ?? []).map(l => ({ productId: l.productId, maxQty: String(l.maxQty) })),
    note: agreement?.note ?? '',
  });
  const [form, setForm] = useState(fromAgreement);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setForm(fromAgreement()), [agreement?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const product = (id: string) => allProducts.find(p => p.id === id);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? allProducts.filter(p => p.name.toLowerCase().includes(q)).slice(0, 12) : [];
  }, [allProducts, query]);

  const dirty = JSON.stringify(form) !== JSON.stringify(fromAgreement());
  const priceRows: PriceRow[] = form.prices;
  const limitRows: LimitRow[] = form.limits;
  const invalid = priceRows.some(r => r.price.trim() === '' || !Number.isInteger(Number(r.price)) || Number(r.price) < 0)
    || limitRows.some(r => !isQuarterStep(Number(r.maxQty)) || Number(r.maxQty) <= 0);

  const save = async () => {
    if (!actor || invalid) return;
    setBusy(true);
    await runAction(() => saveCustomerAgreement(customer, {
      specialPrices: priceRows.map(r => ({ productId: r.productId, productName: product(r.productId)?.name ?? r.productId, price: Number(r.price) })),
      limits: limitRows.map(r => ({ productId: r.productId, productName: product(r.productId)?.name ?? r.productId, maxQty: Number(r.maxQty) })),
      note: form.note,
    }, actor), `Special arrangement saved for ${customer.name}`);
    setBusy(false);
  };

  const remove = async () => {
    if (!actor) return;
    setBusy(true);
    await runAction(() => removeCustomerAgreement(customer, actor), `Special arrangement removed for ${customer.name}`);
    setBusy(false);
  };

  return (
    <div className="p-3 rounded-2xl border border-slate-200 space-y-3">
      <div>
        <p className="font-bold text-slate-900 flex items-center gap-1.5"><Handshake className="w-4 h-4 text-emerald-700" /> Special arrangement</p>
        <p className="text-[11px] text-slate-500">
          Negotiated prices fill in automatically when staff create or edit this customer's orders. Quotas cap how many they can order of a product at a time in the app; staff can override a quota on an order.
          {agreement ? ` Last changed by ${agreement.updatedByName} · ${formatDateTime(agreement.updatedAt)}.` : ''}
        </p>
      </div>

      <div>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a product to add a special price or quota" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" aria-label="Find product for arrangement" />
        {results.length > 0 && (
          <div className="mt-1 max-h-48 overflow-y-auto border border-slate-100 rounded-xl divide-y divide-slate-100">
            {results.map(p => (
              <div key={p.id} className="p-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="flex-1 min-w-0"><strong>{p.name}</strong> <span className="text-slate-500">· SP {formatMoney(p.price, sym)}{p.maxPerOrder ? ` · normal limit ${p.maxPerOrder}` : ''}</span></span>
                <Btn small disabled={priceRows.some(r => r.productId === p.id)} onClick={() => setForm(f => ({ ...f, prices: [...f.prices, { productId: p.id, price: String(p.price) }] }))}><Plus className="w-3 h-3" /> Price</Btn>
                <Btn small disabled={limitRows.some(r => r.productId === p.id)} onClick={() => setForm(f => ({ ...f, limits: [...f.limits, { productId: p.id, maxQty: String(p.maxPerOrder ?? 10) }] }))}><Plus className="w-3 h-3" /> Quota</Btn>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <p className="font-semibold text-slate-800 mb-1">Negotiated prices ({priceRows.length})</p>
          {priceRows.length === 0 && <p className="text-[11px] text-slate-500">None.</p>}
          {priceRows.map((r, k) => (
            <div key={r.productId} className="flex items-center gap-2 py-1">
              <span className="flex-1 min-w-0 truncate">{product(r.productId)?.name ?? r.productId} <span className="text-slate-400">(SP {formatMoney(product(r.productId)?.price ?? 0, sym)})</span></span>
              <input type="number" min={0} value={r.price} onChange={e => setForm(f => ({ ...f, prices: f.prices.map((x, n) => (n === k ? { ...x, price: e.target.value } : x)) }))} className="w-24 p-1.5 border border-slate-200 rounded-lg tabular-nums" aria-label={`Special price for ${product(r.productId)?.name}`} />
              <button onClick={() => setForm(f => ({ ...f, prices: f.prices.filter((_, n) => n !== k) }))} className="text-rose-600 p-1" aria-label="Remove special price"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
        <div>
          <p className="font-semibold text-slate-800 mb-1">Quotas: most per order ({limitRows.length})</p>
          {limitRows.length === 0 && <p className="text-[11px] text-slate-500">None. The products' normal limits apply.</p>}
          {limitRows.map((r, k) => (
            <div key={r.productId} className="flex items-center gap-2 py-1">
              <span className="flex-1 min-w-0 truncate">{product(r.productId)?.name ?? r.productId}</span>
              <input type="number" min={0.25} step="any" value={r.maxQty} onChange={e => setForm(f => ({ ...f, limits: f.limits.map((x, n) => (n === k ? { ...x, maxQty: e.target.value } : x)) }))} className="w-20 p-1.5 border border-slate-200 rounded-lg tabular-nums" aria-label={`Quota for ${product(r.productId)?.name}`} />
              <button onClick={() => setForm(f => ({ ...f, limits: f.limits.filter((_, n) => n !== k) }))} className="text-rose-600 p-1" aria-label="Remove quota"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="block font-semibold text-slate-800 mb-1">Bulk-purchase agreement / notes</span>
        <textarea value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} rows={2} maxLength={500} placeholder="e.g. Buys 50 cartons of Indomie monthly at the agreed price; pays within 7 days" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
      </label>

      <div className="flex flex-wrap gap-2">
        <Btn small tone="primary" disabled={busy || !dirty || invalid} onClick={save}>{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save arrangement</Btn>
        {dirty && <Btn small tone="ghost" onClick={() => setForm(fromAgreement())}>Cancel changes</Btn>}
        {agreement && <Btn small tone="ghost" disabled={busy} onClick={remove}><Trash2 className="w-3.5 h-3.5" /> Remove arrangement</Btn>}
      </div>
      {invalid && <p className="text-[11px] text-amber-800">Prices must be whole naira (0 or more) and quotas whole numbers of 1 or more.</p>}
    </div>
  );
};
