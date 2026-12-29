import React, { useMemo, useState } from 'react';
import { BadgePercent, Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { DiscountLine, DiscountType, Order } from '../../../types';
import { formatUnits } from '../../../utils/purchaseOptions';
import { formatMoney } from '../../../utils/format';
import {
  computeDiscount, describeDiscount, discountEditable, DiscountRequest, discountValueProblem, originalOrderAmount, productLineValue,
} from '../../../utils/discounts';
import * as ops from '../../../services/operations';
import { Btn, Modal } from './ui';

interface Entry {
  key: string;
  scope: 'order' | 'product';
  productId?: string;
  productName?: string;
  type: DiscountType;
  raw: string;
  /** The saved line this entry came from, if any (kept as-is when unchanged). */
  orig?: DiscountLine;
}

const PERCENT_CHIPS = [5, 10, 15];
const FIXED_CHIPS = [500, 1000, 2000];
let seq = 0;
const newKey = () => `e${++seq}`;

/** Type toggle + amount box + quick chips for one discount. */
const ValueInput: React.FC<{ entry: Entry; sym: string; onChange: (e: Entry) => void; label: string }> = ({ entry, sym, onChange, label }) => {
  const problem = entry.raw.trim() ? discountValueProblem(entry.type, entry.raw) : null;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={`${label}: discount type`} className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
          {(['percent', 'fixed'] as const).map(t => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={entry.type === t}
              onClick={() => onChange({ ...entry, type: t, raw: '' })}
              className={`px-2.5 min-h-[34px] text-xs font-bold rounded-lg ${entry.type === t ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {t === 'percent' ? 'Percent %' : `Amount ${sym}`}
            </button>
          ))}
        </div>
        <div className="relative">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">{entry.type === 'percent' ? '%' : sym}</span>
          <input
            inputMode="decimal"
            value={entry.raw}
            onChange={e => onChange({ ...entry, raw: e.target.value.replace(/[^\d.]/g, '') })}
            placeholder={entry.type === 'percent' ? 'e.g. 10' : 'e.g. 1000'}
            aria-label={`${label}: ${entry.type === 'percent' ? 'percentage' : 'amount in naira'}`}
            aria-invalid={Boolean(problem)}
            className={`w-28 pl-7 pr-2 min-h-[36px] text-sm border rounded-xl bg-white tabular-nums ${problem ? 'border-rose-400' : 'border-slate-200'}`}
          />
        </div>
        <div className="flex gap-1">
          {(entry.type === 'percent' ? PERCENT_CHIPS : FIXED_CHIPS).map(v => (
            <button key={v} type="button" onClick={() => onChange({ ...entry, raw: String(v) })} className="px-2 min-h-[30px] text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-emerald-400">
              {describeDiscount(entry.type, v, sym)}
            </button>
          ))}
        </div>
      </div>
      {problem && <p className="text-[11px] text-rose-700">{problem}</p>}
    </div>
  );
};

/**
 * Apply, change or remove an order's discount: per product and/or on the whole order, as a percentage
 * or a naira amount. Shows the original price, the discount and the final price as you type. Saved
 * through ops.setOrderDiscount; the database rules accept it only from staff with the discounts
 * permission, before any payment, and never more than the products are worth.
 */
export const OrderDiscountEditor: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
  const { storeProfile, actor, runAction } = useApp();
  const sym = storeProfile.currencySymbol;
  const [entries, setEntries] = useState<Entry[]>(() =>
    (order.discountLines ?? []).map(l => ({
      key: newKey(), scope: l.scope, productId: l.productId, productName: l.productName, type: l.type, raw: String(l.value), orig: l,
    }))
  );
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const editable = discountEditable(order);

  // One row per product in the order (the same product twice counts as one line).
  const products = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; qty: number; value: number }>();
    for (const i of order.items) {
      const cur = seen.get(i.product.id);
      if (cur) cur.qty += i.quantity;
      else seen.set(i.product.id, { id: i.product.id, name: i.product.name, qty: i.quantity, value: 0 });
    }
    for (const p of seen.values()) p.value = productLineValue(order.items, p.id);
    return [...seen.values()];
  }, [order.items]);

  const toRequest = (e: Entry): DiscountRequest | null => {
    if (discountValueProblem(e.type, e.raw)) return null;
    const value = Number(e.raw);
    const unchanged = e.orig && e.orig.type === e.type && e.orig.value === value;
    return {
      scope: e.scope,
      ...(e.scope === 'product' ? { productId: e.productId, productName: e.productName } : {}),
      type: e.type,
      value,
      source: unchanged ? e.orig!.source : 'manual',
      approvedBy: unchanged ? e.orig!.approvedBy : actor?.uid ?? '',
      approvedByName: unchanged ? e.orig!.approvedByName : actor?.name ?? '',
    };
  };

  const problems = entries.filter(e => discountValueProblem(e.type, e.raw));
  const requests = entries.map(toRequest).filter((r): r is DiscountRequest => r !== null);
  const preview = computeDiscount(order.items, requests);
  const original = originalOrderAmount(order);
  const finalTotal = original - preview.total;
  const lineAmount = (e: Entry) => {
    const r = toRequest(e);
    if (!r) return 0;
    return preview.lines.find(l => l.scope === r.scope && l.productId === r.productId && l.type === r.type && l.value === r.value)?.amount ?? 0;
  };
  const productEntry = (id: string) => entries.find(e => e.scope === 'product' && e.productId === id);
  const orderEntries = entries.filter(e => e.scope === 'order');
  const update = (next: Entry) => setEntries(list => list.map(e => (e.key === next.key ? next : e)));
  const remove = (key: string) => setEntries(list => list.filter(e => e.key !== key));
  const add = (e: Omit<Entry, 'key' | 'raw'>) => setEntries(list => [...list, { ...e, key: newKey(), raw: '' }]);
  const unchanged = JSON.stringify(preview.lines) === JSON.stringify(order.discountLines ?? []);

  const save = async (reqs: DiscountRequest[], kind: 'save' | 'remove') => {
    if (!actor) return;
    setBusy(kind);
    const ok = await runAction(
      () => ops.setOrderDiscount(order.id, reqs, actor, note).then(() => true),
      kind === 'remove' ? `Discount removed from ${order.orderNumber}` : `Discount saved. New total for ${order.orderNumber}: ${formatMoney(finalTotal, sym)}`
    );
    setBusy(null);
    if (ok) onClose();
  };

  return (
    <Modal title={`Discount · ${order.orderNumber}`} onClose={onClose} wide>
      <div className="space-y-4 text-xs">
        <p className="text-slate-600">
          For <strong className="text-slate-900">{order.customerName}</strong>. Discounts come off the products only, never the transportation cost.
          The product prices in the catalogue do not change.
        </p>
        {!editable && (
          <p className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950">
            This order's payment has been submitted or confirmed, so its discount can no longer be changed.
          </p>
        )}

        {/* Products */}
        <section>
          <p className="font-bold text-slate-900 mb-1.5">Discount on specific products</p>
          <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {products.map(p => {
              const e = productEntry(p.id);
              const amount = e ? lineAmount(e) : 0;
              return (
                <div key={p.id} className="p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{p.name} – {formatUnits(p.qty)} {p.qty > 1 ? 'units' : 'unit'}</span>
                    <span className="tabular-nums text-right">
                      {amount > 0 ? (
                        <>
                          <span className="line-through text-slate-400 mr-1.5" aria-label="Original price">{formatMoney(p.value, sym)}</span>
                          <span className="text-rose-700 mr-1.5">−{formatMoney(amount, sym)}</span>
                          <strong className="text-emerald-900" aria-label="Final price">{formatMoney(p.value - amount, sym)}</strong>
                        </>
                      ) : (
                        <strong>{formatMoney(p.value, sym)}</strong>
                      )}
                    </span>
                  </div>
                  {e ? (
                    <div className="flex flex-wrap items-start gap-2">
                      <ValueInput entry={e} sym={sym} onChange={update} label={p.name} />
                      {editable && (
                        <button type="button" onClick={() => remove(e.key)} className="min-h-[36px] px-2 text-rose-700 font-semibold flex items-center gap-1 rounded-lg hover:bg-rose-50" aria-label={`Remove discount on ${p.name}`}>
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      )}
                    </div>
                  ) : editable ? (
                    <button type="button" onClick={() => add({ scope: 'product', productId: p.id, productName: p.name, type: 'percent' })} className="text-emerald-800 font-semibold flex items-center gap-1 min-h-[30px]">
                      <Plus className="w-3.5 h-3.5" /> Discount this product
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Whole order */}
        <section>
          <p className="font-bold text-slate-900 mb-1.5">Discount on the whole order</p>
          <div className="space-y-2">
            {orderEntries.map(e => (
              <div key={e.key} className="p-3 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {e.orig?.source === 'customer' && toRequest(e)?.source === 'customer' ? "Customer's account discount" : 'Order discount'}
                    {e.orig && <span className="font-normal text-slate-500"> · approved by {e.orig.approvedByName}</span>}
                  </span>
                  <span className="tabular-nums text-rose-700">−{formatMoney(lineAmount(e), sym)}</span>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <ValueInput entry={e} sym={sym} onChange={update} label="Whole order" />
                  {editable && (
                    <button type="button" onClick={() => remove(e.key)} className="min-h-[36px] px-2 text-rose-700 font-semibold flex items-center gap-1 rounded-lg hover:bg-rose-50" aria-label="Remove whole-order discount">
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
            {editable && orderEntries.length < 2 && (
              <button type="button" onClick={() => add({ scope: 'order', type: 'percent' })} className="text-emerald-800 font-semibold flex items-center gap-1 min-h-[30px]">
                <Plus className="w-3.5 h-3.5" /> {orderEntries.length ? 'Add another order discount' : 'Discount the whole order'}
              </button>
            )}
            {products.length > 0 && orderEntries.length > 0 && entries.some(e => e.scope === 'product') && (
              <p className="text-[11px] text-slate-500">Whole-order discounts are worked out on what is left after the product discounts.</p>
            )}
          </div>
        </section>

        {/* Summary */}
        <section className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100 space-y-1 tabular-nums" aria-live="polite">
          <div className="flex justify-between"><span>Products (original prices)</span><span>{formatMoney(order.subtotal, sym)}</span></div>
          <div className="flex justify-between"><span>Transportation</span><span>{order.status === 'awaiting_transport_fee' ? 'Not set yet' : formatMoney(order.deliveryFee, sym)}</span></div>
          {(order.bankTransferCharge ?? 0) > 0 && <div className="flex justify-between"><span>Bank Transfer Charge</span><span>{formatMoney(order.bankTransferCharge!, sym)}</span></div>}
          {order.tip > 0 && <div className="flex justify-between"><span>Tip</span><span>{formatMoney(order.tip, sym)}</span></div>}
          <div className="flex justify-between text-slate-600"><span>Original order amount</span><span>{formatMoney(original, sym)}</span></div>
          <div className="flex justify-between text-rose-700 font-semibold"><span>Discount</span><span>−{formatMoney(preview.total, sym)}</span></div>
          <div className="flex justify-between font-extrabold text-sm text-emerald-950 pt-1 border-t border-emerald-200"><span>Final amount payable</span><span>{formatMoney(finalTotal, sym)}</span></div>
          {preview.total >= order.subtotal && preview.total > 0 && <p className="text-[11px] text-amber-800">The products are free: the discount is capped at their value.</p>}
        </section>

        {editable && (
          <>
            <label className="block">
              <span className="block font-semibold text-slate-700 mb-1">Reason (internal, kept in the discount records)</span>
              <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="e.g. Agreed price for bulk order" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
            </label>
            {problems.length > 0 && <p role="alert" className="text-rose-700">Fix or remove the discounts marked in red to save.</p>}
            <div className="flex flex-wrap gap-2">
              <Btn tone="primary" disabled={busy !== null || problems.length > 0 || unchanged} onClick={() => save(requests, 'save')}>
                {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {preview.total > 0 ? 'Save discount' : 'Save'}
              </Btn>
              {(order.discountLines?.length ?? 0) > 0 && (
                <Btn tone="danger" disabled={busy !== null} onClick={() => save([], 'remove')}>
                  {busy === 'remove' ? <Loader2 className="w-4 h-4 animate-spin" /> : <BadgePercent className="w-4 h-4" />} Remove all discounts
                </Btn>
              )}
              <Btn tone="ghost" onClick={onClose}>Cancel</Btn>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
