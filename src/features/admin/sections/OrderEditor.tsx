import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, BadgePercent, Check, ListMinus, Loader2, Minus, PackagePlus, Plus, ReceiptText, SlidersHorizontal, Trash2, Truck, UserPlus, Users, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { CartItem, DeliveryAddress, DiscountType, Order, PaymentMethod, Portion, Product, UserProfile } from '../../../types';
import { addressLine, formatMoney, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '../../../utils/format';
import { describeDiscount, discountValueProblem } from '../../../utils/discounts';
import { countOf, enabledPortions, formatUnits, lineKey, lineValue, PORTION_NAMES, PORTION_SIZE, PORTIONS, portionLabel, portionOf, portionPrice } from '../../../utils/purchaseOptions';
import { wholesaleUnitOf } from '../../../utils/wholesaleUnits';
import {
  createStaffOrder,
  draftFromOrder,
  draftProblems,
  draftTotals,
  OrderCustomer,
  OrderDraft,
  paymentImpact,
  saveOrderEdit,
} from '../../../services/orderEditing';
import { Btn, Modal } from './ui';
import { useCustomerAgreements, useCustomerDiscounts, useCustomers } from './useAdminData';

type Props =
  | { mode: 'edit'; order: Order; onClose: () => void }
  | { mode: 'create'; onClose: () => void; onCreated?: (orderId: string) => void };

const emptyAddress = (): DeliveryAddress => ({ fullName: '', phone: '', street: '', landmark: '', city: '', postalCode: '', deliveryNotes: '', dropOffType: 'hand_in_person' });

const emptyDraft = (): OrderDraft => ({
  items: [], deliveryFee: null, charges: [], discountRequests: [], tip: 0,
  customerName: '', customerPhone: '', customerEmail: '', address: emptyAddress(),
  paymentMethod: 'bank_transfer', overrides: [], reason: '',
});

const inputCls = 'w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-emerald-600';

/**
 * The order editor: edits an existing order (Edit Order) or builds a new one on a customer's behalf
 * (Create New Order). Totals, discounts and the payment balance are recalculated as staff type; nothing
 * is saved until Save Changes.
 */
export const OrderEditor: React.FC<Props> = props => {
  const { storeProfile, actor, runAction, allProducts, mergedProducts, can } = useApp();
  const sym = storeProfile.currencySymbol;
  const editing = props.mode === 'edit' ? props.order : null;
  const [draft, setDraft] = useState<OrderDraft>(() => (editing ? draftFromOrder(editing) : emptyDraft()));
  const original = useMemo(() => (editing ? JSON.stringify(draftFromOrder(editing)) : JSON.stringify(emptyDraft())), [editing]);
  const dirty = JSON.stringify(draft) !== original;
  const [saving, setSaving] = useState(false);
  const [overridden, setOverridden] = useState<Set<string>>(new Set());
  const [removeMode, setRemoveMode] = useState(false);
  const [toRemove, setToRemove] = useState<Set<number>>(new Set());
  const [pickerOpen, setPickerOpen] = useState(props.mode === 'create');
  const [pickQuery, setPickQuery] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountRaw, setDiscountRaw] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Create mode: who the order is for.
  const [customerKind, setCustomerKind] = useState<'registered' | 'guest'>('registered');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customer, setCustomer] = useState<UserProfile | null>(null);
  const customers = useCustomers(props.mode === 'create');
  const agreements = useCustomerAgreements(can('discounts'));
  const accountDiscounts = useCustomerDiscounts(props.mode === 'create' && can('discounts'));

  const itemsRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const discountRef = useRef<HTMLDivElement>(null);
  const chargesRef = useRef<HTMLDivElement>(null);
  const goTo = (r: React.RefObject<HTMLDivElement | null>) => r.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const customerId = editing?.customerId ?? (customerKind === 'registered' ? customer?.id : undefined);
  const agreement = agreements.data.find(a => a.customerId === customerId) ?? null;
  const specialPrice = (productId: string) => agreement?.specialPrices.find(s => s.productId === productId)?.price;
  const limitFor = (p: Product | undefined, productId: string) => agreement?.limits.find(l => l.productId === productId)?.maxQty ?? p?.maxPerOrder;
  // An order may still hold a product that was later removed as a duplicate.
  const live = (id: string) => allProducts.find(p => p.id === id) ?? mergedProducts.find(p => p.id === id);

  const effectiveFee = editing?.status === 'awaiting_transport_fee' ? 0 : draft.deliveryFee;
  const totals = draftTotals({ ...draft, deliveryFee: effectiveFee });
  const impact = editing ? paymentImpact(editing, totals.total) : null;

  const set = (patch: Partial<OrderDraft>) => setDraft(d => ({ ...d, ...patch }));
  const setItems = (fn: (items: CartItem[]) => CartItem[]) => setDraft(d => ({ ...d, items: fn(d.items) }));
  const setAddress = (patch: Partial<DeliveryAddress>) => setDraft(d => ({ ...d, address: { ...d.address, ...patch } }));

  // Quantity per product across lines, compared with the normal limit and with stock.
  const qty = new Map<string, number>();
  draft.items.forEach(i => qty.set(i.product.id, (qty.get(i.product.id) ?? 0) + i.quantity));
  const beforeQty = new Map<string, number>();
  editing?.items.forEach(i => beforeQty.set(i.product.id, (beforeQty.get(i.product.id) ?? 0) + i.quantity));
  const reserves = editing ? editing.stockDeducted && !editing.stockRestored : draft.deliveryFee !== null;
  const overLimit = [...qty].filter(([id, q]) => { const max = limitFor(live(id), id); return max !== undefined && max > 0 && q > max; });
  const unapproved = overLimit.filter(([id]) => !overridden.has(id));
  const shortStock = reserves
    ? [...qty].filter(([id, q]) => { const extra = q - (beforeQty.get(id) ?? 0); return extra > 0 && (live(id)?.stockCount ?? 0) < extra; })
    : [];

  const problems = draftProblems({ ...draft, deliveryFee: effectiveFee }, totals);
  if (unapproved.length) problems.push(`Over the normal limit: ${unapproved.map(([id]) => live(id)?.name ?? id).join(', ')}. Tick "Override" on those lines or lower the quantity.`);
  if (editing && draft.reason.trim().length < 3) problems.push('Say briefly why the order is being changed.');
  if (props.mode === 'create' && customerKind === 'registered' && !customer) problems.push('Choose the customer, or switch to "New customer".');

  const addProduct = (p: Product) => {
    setItems(items => {
      const portion = enabledPortions(p)[0];
      const k = items.findIndex(i => i.product.id === p.id && portionOf(i) === portion);
      if (k >= 0) return items.map((i, n) => (n === k ? { ...i, quantity: i.quantity + PORTION_SIZE[portion] } : i));
      const special = specialPrice(p.id);
      return [...items, { product: { ...p, price: special ?? p.price }, quantity: PORTION_SIZE[portion], ...(portion !== 'full' ? { portion } : {}), ...(special !== undefined && special !== p.price ? { listPrice: p.price } : {}) }];
    });
  };

  const setLineQty = (k: number, q: number) => setItems(items => items.map((i, n) => (n === k ? { ...i, quantity: Math.max(1, Math.round(q) || 1) * PORTION_SIZE[portionOf(i)] } : i)));
  /** Switches a line between full, half and quarter, keeping the count; joins an identical line if there is one. */
  const setLinePortion = (k: number, portion: Portion) => setItems(items => {
    const { portion: _old, ...line } = items[k];
    const next: CartItem = { ...line, quantity: countOf(items[k]) * PORTION_SIZE[portion], ...(portion !== 'full' ? { portion } : {}) };
    const twin = items.findIndex((i, n) => n !== k && lineKey(i) === lineKey(next) && i.product.price === next.product.price);
    if (twin < 0) return items.map((i, n) => (n === k ? next : i));
    return items.map((i, n) => (n === twin ? { ...i, quantity: i.quantity + next.quantity } : i)).filter((_, n) => n !== k);
  });
  const setLinePrice = (k: number, raw: string) => setItems(items => items.map((i, n) => {
    if (n !== k) return i;
    const price = Math.max(0, Math.round(Number(raw) || 0));
    const catalogue = i.listPrice ?? live(i.product.id)?.price ?? i.product.price;
    const { listPrice: _lp, ...rest } = i;
    return price === catalogue ? { ...rest, product: { ...i.product, price } } : { ...rest, product: { ...i.product, price }, listPrice: catalogue };
  }));
  const removeLines = (ks: number[]) => { setItems(items => items.filter((_, n) => !ks.includes(n))); setToRemove(new Set()); };

  const addDiscount = () => {
    if (!actor || discountValueProblem(discountType, discountRaw)) return;
    set({ discountRequests: [...draft.discountRequests, { scope: 'order', type: discountType, value: Number(discountRaw), source: 'manual', approvedBy: actor.uid, approvedByName: actor.name }] });
    setDiscountRaw('');
  };

  const chooseCustomer = (c: UserProfile) => {
    setCustomer(c);
    const addr = c.savedAddresses?.find(a => a.isDefault) ?? c.savedAddresses?.[0];
    const acct = accountDiscounts.data.find(d => d.customerId === c.id && d.active);
    setDraft(d => ({
      ...d,
      customerName: c.name, customerPhone: c.phone, customerEmail: c.email ?? '',
      address: addr ? { ...emptyAddress(), ...addr } : { ...emptyAddress(), fullName: c.name, phone: c.phone },
      // The customer's account discount applies as it would in the app; staff can remove it.
      discountRequests: [
        ...d.discountRequests.filter(r => r.source !== 'customer'),
        ...(acct ? [{ scope: 'order' as const, type: acct.type, value: acct.value, source: 'customer' as const, approvedBy: actor?.uid ?? acct.updatedBy, approvedByName: actor?.name ?? acct.updatedByName }] : []),
      ],
      // Negotiated prices for this customer replace catalogue prices on lines already added.
      items: d.items.map(i => {
        const sp = agreements.data.find(a => a.customerId === c.id)?.specialPrices.find(s => s.productId === i.product.id)?.price;
        const catalogue = i.listPrice ?? i.product.price;
        return sp === undefined ? i : { ...i, product: { ...i.product, price: sp }, ...(sp !== catalogue ? { listPrice: catalogue } : {}) };
      }),
    }));
  };

  const save = async () => {
    if (!actor || problems.length) return;
    const overrides = overLimit.map(([id, q]) => `${live(id)?.name ?? id}: ${q} ordered, normal limit ${limitFor(live(id), id)}`);
    const items = draft.items.map(i => (overridden.has(i.product.id) ? { ...i, overrideNote: `Over the limit of ${limitFor(live(i.product.id), i.product.id)}, approved by ${actor.name}` } : i));
    const final: OrderDraft = { ...draft, items, overrides };
    setSaving(true);
    if (props.mode === 'edit') {
      const ok = await runAction(() => saveOrderEdit(props.order.id, final, actor).then(() => true), `Order ${props.order.orderNumber} updated`);
      setSaving(false);
      if (ok) props.onClose();
    } else {
      const who: OrderCustomer = customerKind === 'registered' && customer ? { kind: 'registered', profile: customer } : { kind: 'guest' };
      const order = await runAction(() => createStaffOrder(final, who, storeProfile, actor), 'Order created');
      setSaving(false);
      if (order) { props.onCreated?.(order.id); props.onClose(); }
    }
  };

  const close = () => (dirty ? setConfirmDiscard(true) : props.onClose());

  const pickResults = useMemo(() => {
    const q = pickQuery.trim().toLowerCase();
    if (!q) return [];
    return allProducts.filter(p => p.name.toLowerCase().includes(q) || p.brand?.toLowerCase().includes(q)).slice(0, 30);
  }, [allProducts, pickQuery]);

  const customerResults = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    return customers.data
      .filter(c => c.status !== 'deactivated' && (!q || [c.name, c.phone, c.email].some(v => v?.toLowerCase().includes(q))))
      .slice(0, 20);
  }, [customers.data, customerQuery]);

  const title = editing ? `Edit order ${editing.orderNumber}` : 'Create new order';

  return (
    <Modal title={title} onClose={close} wide>
      <div className="space-y-4">
        {editing && (
          <p className="text-xs p-3 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950">
            Changes are saved only when you tap <strong>Save Changes</strong>. The delivery status stays as it is; money is never marked as received. Every change is recorded with your name.
            {reserves ? ' Stock moves with the change: added units come out of inventory, removed units go back.' : ' Stock is not reserved for this order yet, so stock does not move.'}
          </p>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap gap-1.5 sticky top-0 z-10 bg-white py-1">
          <Btn small onClick={() => { setPickerOpen(true); setTimeout(() => goTo(pickerRef), 50); }}><PackagePlus className="w-3.5 h-3.5" /> Add Products</Btn>
          <Btn small tone={removeMode ? 'primary' : 'secondary'} onClick={() => { setRemoveMode(m => !m); setToRemove(new Set()); goTo(itemsRef); }} disabled={!draft.items.length}><ListMinus className="w-3.5 h-3.5" /> Remove Products</Btn>
          <Btn small onClick={() => { goTo(itemsRef); setTimeout(() => itemsRef.current?.querySelector<HTMLInputElement>('input[data-qty]')?.focus(), 300); }} disabled={!draft.items.length}><SlidersHorizontal className="w-3.5 h-3.5" /> Adjust Quantity</Btn>
          <Btn small onClick={() => goTo(discountRef)}><BadgePercent className="w-3.5 h-3.5" /> Apply Discount</Btn>
          <Btn small onClick={() => goTo(chargesRef)}><Truck className="w-3.5 h-3.5" /> Edit Charges</Btn>
        </div>

        {/* Customer */}
        {props.mode === 'create' && (
          <section className="p-3 rounded-2xl border border-slate-200 space-y-2">
            <p className="text-xs font-bold text-slate-900">Customer</p>
            <div role="radiogroup" className="inline-flex rounded-xl border border-slate-200 p-0.5">
              {(['registered', 'guest'] as const).map(k => (
                <button key={k} type="button" role="radio" aria-checked={customerKind === k} onClick={() => { setCustomerKind(k); if (k === 'guest') setCustomer(null); }}
                  className={`px-3 min-h-[34px] text-xs font-bold rounded-lg inline-flex items-center gap-1.5 ${customerKind === k ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>
                  {k === 'registered' ? <><Users className="w-3.5 h-3.5" /> Registered customer</> : <><UserPlus className="w-3.5 h-3.5" /> New customer (no account)</>}
                </button>
              ))}
            </div>
            {customerKind === 'registered' && !customer && (
              <div>
                <input value={customerQuery} onChange={e => setCustomerQuery(e.target.value)} placeholder="Search name, phone or email" className={inputCls} aria-label="Search customers" />
                <div className="mt-1.5 max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl">
                  {customers.loading && <p className="p-2 text-xs text-slate-500">Loading customers…</p>}
                  {customers.error && <p className="p-2 text-xs text-rose-700">{customers.error}</p>}
                  {customerResults.map(c => (
                    <button key={c.id} type="button" onClick={() => chooseCustomer(c)} className="w-full text-left p-2 text-xs hover:bg-emerald-50">
                      <span className="font-semibold text-slate-900">{c.name}</span> <span className="text-slate-500">· {c.phone}{c.email ? ` · ${c.email}` : ''}</span>
                    </button>
                  ))}
                  {!customers.loading && !customerResults.length && <p className="p-2 text-xs text-slate-500">No customers match.</p>}
                </div>
              </div>
            )}
            {customerKind === 'registered' && customer && (
              <div className="flex items-center justify-between gap-2 text-xs p-2 rounded-xl bg-emerald-50 border border-emerald-200">
                <span><strong>{customer.name}</strong> · {customer.phone}{agreement ? ' · has a special arrangement' : ''}</span>
                <Btn small tone="ghost" onClick={() => setCustomer(null)}>Change</Btn>
              </div>
            )}
            {customerKind === 'guest' && <p className="text-[11px] text-slate-500">For someone without an account. They won't see it in the app; share the invoice with them.</p>}
          </section>
        )}

        {(props.mode === 'edit' || customerKind === 'guest' || customer) && (
          <details className="p-3 rounded-2xl border border-slate-200" open={props.mode === 'create'}>
            <summary className="text-xs font-bold text-slate-900 cursor-pointer">Customer details & delivery address {editing ? <span className="font-normal text-slate-500">· {draft.customerName} · {addressLine(draft.address)}</span> : null}</summary>
            <div className="grid sm:grid-cols-3 gap-2 mt-2">
              <input value={draft.customerName} onChange={e => set({ customerName: e.target.value })} placeholder="Customer name" className={inputCls} aria-label="Customer name" />
              <input value={draft.customerPhone} onChange={e => set({ customerPhone: e.target.value })} placeholder="Phone" type="tel" className={inputCls} aria-label="Customer phone" />
              <input value={draft.customerEmail} onChange={e => set({ customerEmail: e.target.value })} placeholder="Email (optional)" type="email" className={inputCls} aria-label="Customer email" />
              {customer && (customer.savedAddresses?.length ?? 0) > 1 && (
                <select className={`${inputCls} sm:col-span-3`} aria-label="Saved address" onChange={e => { const a = customer.savedAddresses[Number(e.target.value)]; if (a) setDraft(d => ({ ...d, address: { ...emptyAddress(), ...a } })); }}>
                  {customer.savedAddresses.map((a, k) => <option key={k} value={k}>{a.label ? `${a.label}: ` : ''}{addressLine(a)}</option>)}
                </select>
              )}
              <input value={draft.address.street} onChange={e => setAddress({ street: e.target.value })} placeholder="Street address" className={`${inputCls} sm:col-span-2`} aria-label="Street address" />
              <input value={draft.address.city} onChange={e => setAddress({ city: e.target.value })} placeholder="City / area" className={inputCls} aria-label="City" />
              <input value={draft.address.landmark ?? ''} onChange={e => setAddress({ landmark: e.target.value })} placeholder="Landmark (optional)" className={inputCls} aria-label="Landmark" />
              <input value={draft.address.deliveryNotes ?? ''} onChange={e => setAddress({ deliveryNotes: e.target.value })} placeholder="Delivery instructions (optional)" className={`${inputCls} sm:col-span-2`} aria-label="Delivery instructions" />
            </div>
          </details>
        )}

        {/* Items */}
        <section ref={itemsRef} className="scroll-mt-14">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-xs font-bold text-slate-900">Products ({draft.items.length})</p>
            {removeMode && toRemove.size > 0 && <Btn small tone="danger" onClick={() => removeLines([...toRemove])}><Trash2 className="w-3.5 h-3.5" /> Remove {toRemove.size} selected</Btn>}
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
            {draft.items.length === 0 && <p className="p-4 text-xs text-slate-500 text-center">No products yet. Tap Add Products.</p>}
            {draft.items.map((i, k) => {
              const p = live(i.product.id);
              const total = qty.get(i.product.id) ?? i.quantity;
              const max = limitFor(p, i.product.id);
              const over = max !== undefined && max > 0 && total > max;
              const extra = total - (beforeQty.get(i.product.id) ?? 0);
              const short = reserves && extra > 0 && (p?.stockCount ?? 0) < extra;
              const catalogue = i.listPrice ?? p?.price;
              return (
                <div key={`${i.product.id}-${k}`} className="p-3 space-y-2">
                  <div className="flex items-start gap-2">
                    {removeMode && <input type="checkbox" className="mt-1" checked={toRemove.has(k)} onChange={() => setToRemove(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })} aria-label={`Select ${i.product.name} to remove`} />}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900">{i.product.name}</p>
                      <p className="text-[11px] text-slate-500">
                        Per {wholesaleUnitOf(i.product).toLowerCase()} · {p ? `${formatUnits(p.stockCount)} in stock` : 'no longer in the catalogue'}{p?.active === false ? ' · hidden from shop' : ''}
                        {max ? ` · limit ${max}${agreement?.limits.some(l => l.productId === i.product.id) ? ' (customer quota)' : ''}` : ''}
                      </p>
                    </div>
                    <button type="button" onClick={() => removeLines([k])} className="min-h-[34px] min-w-[34px] rounded-lg text-rose-600 hover:bg-rose-50 flex items-center justify-center" aria-label={`Remove ${i.product.name}`} title="Remove"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    {(() => {
                      const choices = PORTIONS.filter(x => x === portionOf(i) || (p && enabledPortions(p).includes(x)));
                      return choices.length > 1 && (
                        <label>
                          <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">Sold as</span>
                          <select value={portionOf(i)} onChange={e => setLinePortion(k, e.target.value as Portion)} className="p-2 text-sm border border-slate-200 rounded-xl bg-white" aria-label={`Full, half or quarter of ${i.product.name}`}>
                            {choices.map(x => <option key={x} value={x}>{PORTION_NAMES[x]}</option>)}
                          </select>
                        </label>
                      );
                    })()}
                    <div>
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">{portionOf(i) === 'full' ? 'Quantity' : portionOf(i) === 'half' ? 'Number of halves' : 'Number of quarters'}</span>
                      <div className="inline-flex items-center border border-slate-200 rounded-xl">
                        <button type="button" onClick={() => setLineQty(k, countOf(i) - 1)} className="min-h-[38px] min-w-[38px] flex items-center justify-center" aria-label={`Decrease ${i.product.name}`}><Minus className="w-3.5 h-3.5" /></button>
                        <input data-qty type="number" min={1} value={countOf(i)} onChange={e => setLineQty(k, Number(e.target.value))} className="w-16 text-center text-sm font-bold tabular-nums border-x border-slate-200 py-2" aria-label={`Quantity of ${i.product.name}`} />
                        <button type="button" onClick={() => setLineQty(k, countOf(i) + 1)} className="min-h-[38px] min-w-[38px] flex items-center justify-center" aria-label={`Increase ${i.product.name}`}><Plus className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                    <label>
                      <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">Price per {portionOf(i) !== 'full' ? 'full ' : ''}{wholesaleUnitOf(i.product).toLowerCase()} ({sym})</span>
                      <input type="number" min={0} value={i.product.price} onChange={e => setLinePrice(k, e.target.value)} className="w-28 p-2 text-sm border border-slate-200 rounded-xl tabular-nums" aria-label={`Price of ${i.product.name}`} />
                    </label>
                    <div className="ml-auto text-right">
                      <span className="block text-[10px] text-slate-500">{portionOf(i) === 'full' ? 'Line total' : `${countOf(i)} × ${portionLabel(portionOf(i), i.product.unit).toLowerCase()} at ${formatMoney(portionPrice(i.product.price, portionOf(i)), sym)}`}</span>
                      <strong className="text-sm tabular-nums">{formatMoney(lineValue(i), sym)}</strong>
                    </div>
                  </div>
                  {catalogue !== undefined && catalogue !== i.product.price && (
                    <p className="text-[11px] text-amber-800">Special price: catalogue SP is {formatMoney(catalogue, sym)}.</p>
                  )}
                  {over && (
                    <label className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      <input type="checkbox" checked={overridden.has(i.product.id)} onChange={() => setOverridden(s => { const n = new Set(s); n.has(i.product.id) ? n.delete(i.product.id) : n.add(i.product.id); return n; })} />
                      <span><strong>Override:</strong> {formatUnits(total)} is over the normal limit of {max}. Tick to allow it for this order (recorded with your name).</span>
                    </label>
                  )}
                  {short && <p className="text-[11px] text-rose-700 flex gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Only {formatUnits(p?.stockCount ?? 0)} in stock; {formatUnits(extra)} more needed. Restock first or lower the quantity.</p>}
                </div>
              );
            })}
          </div>
        </section>

        {/* Product picker */}
        {pickerOpen && (
          <section ref={pickerRef} className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-2 scroll-mt-14">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">Add products from inventory</p>
              <Btn small tone="ghost" onClick={() => setPickerOpen(false)}><X className="w-3.5 h-3.5" /> Close</Btn>
            </div>
            <input autoFocus value={pickQuery} onChange={e => setPickQuery(e.target.value)} placeholder="Search products by name" className={inputCls} aria-label="Search products" />
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-100 rounded-xl">
              {!pickQuery.trim() && <p className="p-2 text-xs text-slate-500">Type part of a product name.</p>}
              {pickQuery.trim() && !pickResults.length && <p className="p-2 text-xs text-slate-500">No product matches. Only products in the inventory can be added.</p>}
              {pickResults.map(p => {
                const sp = specialPrice(p.id);
                const inOrder = qty.get(p.id);
                return (
                  <button key={p.id} type="button" onClick={() => addProduct(p)} className="w-full text-left p-2 text-xs hover:bg-emerald-50 flex items-center gap-2">
                    <Plus className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="font-semibold text-slate-900">{p.name}</span>
                      <span className="text-slate-500"> · {formatMoney(sp ?? p.price, sym)} per {wholesaleUnitOf(p).toLowerCase()}{sp !== undefined ? ' (special)' : ''} · {formatUnits(p.stockCount)} in stock{p.active === false ? ' · hidden' : ''}</span>
                    </span>
                    {inOrder ? <span className="text-[10px] font-bold text-emerald-800">{formatUnits(inOrder)} in order</span> : null}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Discounts */}
        <section ref={discountRef} className="p-3 rounded-2xl border border-slate-200 space-y-2 scroll-mt-14">
          <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><BadgePercent className="w-4 h-4 text-emerald-700" /> Discounts</p>
          {totals.discountLines.length === 0 && <p className="text-[11px] text-slate-500">No discount on this order.</p>}
          {totals.discountLines.map((l, k) => (
            <div key={k} className="flex items-center justify-between gap-2 text-xs">
              <span>{l.source === 'customer' ? 'Account discount' : 'Discount'} {describeDiscount(l.type, l.value, sym)}{l.scope === 'product' ? ` on ${l.productName}` : ' off products'}</span>
              <span className="flex items-center gap-2">
                <span className="text-rose-700 tabular-nums">−{formatMoney(l.amount, sym)}</span>
                <Btn small tone="ghost" onClick={() => set({ discountRequests: draft.discountRequests.filter(r => !(r.scope === l.scope && r.type === l.type && r.value === l.value && r.productId === l.productId && r.source === l.source)) })} aria-label="Remove discount"><X className="w-3.5 h-3.5" /></Btn>
              </span>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <select value={discountType} onChange={e => setDiscountType(e.target.value as DiscountType)} className="p-2 text-sm border border-slate-200 rounded-xl bg-white" aria-label="Discount type">
              <option value="percent">% off products</option>
              <option value="fixed">{sym} off products</option>
            </select>
            <input type="number" min={0} value={discountRaw} onChange={e => setDiscountRaw(e.target.value)} placeholder={discountType === 'percent' ? 'e.g. 5' : 'e.g. 2000'} className="w-28 p-2 text-sm border border-slate-200 rounded-xl tabular-nums" aria-label="Discount value" />
            <Btn small tone="primary" onClick={addDiscount} disabled={!!discountValueProblem(discountType, discountRaw)}>Apply discount</Btn>
          </div>
          <p className="text-[10px] text-slate-500">For a special price on one product, change its price above instead.</p>
        </section>

        {/* Charges */}
        <section ref={chargesRef} className="p-3 rounded-2xl border border-slate-200 space-y-2 scroll-mt-14">
          <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><Truck className="w-4 h-4 text-emerald-700" /> Charges</p>
          {editing?.status === 'awaiting_transport_fee' ? (
            <p className="text-[11px] text-slate-600">Transportation cost: set it in the order with "Save & send invoice" after reviewing the address.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {props.mode === 'create' && (
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={draft.deliveryFee !== null} onChange={e => set({ deliveryFee: e.target.checked ? 0 : null })} />
                  Transportation cost known now (issues the invoice and reserves the stock)
                </label>
              )}
              {draft.deliveryFee !== null && (
                <label className="text-xs">
                  <span className="block font-semibold text-slate-700 mb-0.5">Transportation ({sym})</span>
                  <input type="number" min={0} value={draft.deliveryFee} onChange={e => set({ deliveryFee: Math.max(0, Math.round(Number(e.target.value) || 0)) })} className="w-32 p-2 text-sm border border-slate-200 rounded-xl tabular-nums" aria-label="Transportation cost" />
                </label>
              )}
            </div>
          )}
          {draft.charges.map((c, k) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2">
              <input value={c.label} onChange={e => set({ charges: draft.charges.map((x, n) => (n === k ? { ...x, label: e.target.value } : x)) })} placeholder="Charge name, e.g. Loading" className="flex-1 min-w-[140px] p-2 text-sm border border-slate-200 rounded-xl" aria-label="Charge name" />
              <input type="number" min={0} value={c.amount || ''} onChange={e => set({ charges: draft.charges.map((x, n) => (n === k ? { ...x, amount: Math.max(0, Math.round(Number(e.target.value) || 0)) } : x)) })} placeholder={sym} className="w-28 p-2 text-sm border border-slate-200 rounded-xl tabular-nums" aria-label="Charge amount" />
              <Btn small tone="ghost" onClick={() => set({ charges: draft.charges.filter((_, n) => n !== k) })} aria-label="Remove charge"><X className="w-3.5 h-3.5" /></Btn>
            </div>
          ))}
          <Btn small onClick={() => set({ charges: [...draft.charges, { id: Math.random().toString(36).slice(2, 10), label: '', amount: 0 }] })}><Plus className="w-3.5 h-3.5" /> Add charge</Btn>
          <label className="block text-xs">
            <span className="block font-semibold text-slate-700 mb-0.5">Payment method</span>
            <select value={draft.paymentMethod} onChange={e => set({ paymentMethod: e.target.value as PaymentMethod })} className="p-2 text-sm border border-slate-200 rounded-xl bg-white">
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(m => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
            </select>
          </label>
        </section>

        {/* Summary */}
        <section className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
          <p className="font-bold text-slate-900 flex items-center gap-1.5 mb-1"><ReceiptText className="w-4 h-4 text-emerald-700" /> Summary (recalculated automatically)</p>
          <Row label="Products" value={formatMoney(totals.subtotal, sym)} />
          {totals.discount > 0 && <Row label="Discount" value={`−${formatMoney(totals.discount, sym)}`} tone="text-rose-700" />}
          <Row label="Transportation" value={effectiveFee === null || editing?.status === 'awaiting_transport_fee' ? 'Not set yet' : formatMoney(totals.deliveryFee, sym)} />
          {draft.charges.filter(c => c.amount > 0).map(c => <Row key={c.id} label={c.label || 'Extra charge'} value={formatMoney(c.amount, sym)} />)}
          {totals.tip > 0 && <Row label="Tip" value={formatMoney(totals.tip, sym)} />}
          <div className="flex justify-between font-extrabold text-slate-900 text-sm pt-1 border-t border-slate-200"><span>{editing ? 'New total' : 'Total'}</span><span className="tabular-nums">{formatMoney(totals.total, sym)}</span></div>
          {editing && impact && (
            <div className="pt-2 mt-1 border-t border-slate-200 space-y-1">
              <Row label="Total before this change" value={formatMoney(editing.total, sym)} />
              <Row label="Paid so far (verified)" value={formatMoney(impact.received, sym)} />
              {impact.balanceDue > 0 && impact.received > 0 && <Row label="Balance to pay after the change" value={formatMoney(impact.balanceDue, sym)} tone="text-amber-800 font-bold" />}
              {impact.refundDue > 0 && <Row label="Refundable difference" value={formatMoney(impact.refundDue, sym)} tone="text-violet-800 font-bold" />}
              {impact.paymentStatus !== editing.paymentStatus && (
                <p className="text-[11px] text-amber-900">Payment status will change from {PAYMENT_STATUS_LABELS[editing.paymentStatus]} to {PAYMENT_STATUS_LABELS[impact.paymentStatus]}. The extra amount must be confirmed with CONFIRM PAYMENT.</p>
              )}
              {impact.refundDue > 0 && <p className="text-[11px] text-violet-900">Return the difference to the customer; the payment already confirmed stays in the records.</p>}
              {['submitted', 'verifying'].includes(editing.paymentStatus) && <p className="text-[11px] text-amber-900">The customer has reported a payment for the old total. Check the amount before confirming.</p>}
            </div>
          )}
        </section>

        <label className="block text-xs">
          <span className="block font-bold text-slate-900 mb-1">{editing ? 'Reason for the change *' : 'Note (optional)'}</span>
          <input value={draft.reason} onChange={e => set({ reason: e.target.value })} placeholder={editing ? 'e.g. Customer called to add 2 cartons; agreed price' : 'e.g. Phone order, agreed price'} className={inputCls} aria-label="Reason for the change" />
          <span className="text-[10px] text-slate-500">Kept in the order's change history (staff only).</span>
        </label>

        {shortStock.length > 0 && <p className="text-xs text-rose-700 flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> Not enough stock for {shortStock.map(([id]) => live(id)?.name ?? id).join(', ')}.</p>}
        {dirty && problems.length > 0 && (
          <ul className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2 list-disc pl-5">
            {problems.map(p => <li key={p}>{p}</li>)}
          </ul>
        )}

        <div className="flex flex-wrap gap-2 sticky bottom-0 bg-white py-2 border-t border-slate-100">
          <Btn tone="primary" onClick={save} disabled={saving || !dirty || problems.length > 0 || shortStock.length > 0}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {editing ? 'Save Changes' : 'Create order'}
          </Btn>
          <Btn tone="secondary" onClick={close} disabled={saving}><X className="w-4 h-4" /> Cancel Changes</Btn>
        </div>

        {confirmDiscard && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs space-y-2">
            <p className="font-bold text-rose-900">Discard your unsaved changes?</p>
            <div className="flex gap-2">
              <Btn small tone="danger" onClick={props.onClose}>Discard changes</Btn>
              <Btn small tone="ghost" onClick={() => setConfirmDiscard(false)}>Keep editing</Btn>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

const Row: React.FC<{ label: string; value: string; tone?: string }> = ({ label, value, tone = '' }) => (
  <div className={`flex justify-between gap-3 ${tone}`}><span>{label}</span><span className="tabular-nums">{value}</span></div>
);
