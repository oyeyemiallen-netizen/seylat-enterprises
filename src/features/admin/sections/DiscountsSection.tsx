import React, { useMemo, useState } from 'react';
import { BadgePercent, Check, Download, History, Loader2, Pencil, ShoppingBag, Trash2, UserPlus, Users } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { CustomerDiscount, DiscountRecord, DiscountType, Order, UserProfile } from '../../../types';
import { downloadCsv, formatDateTime, formatMoney, toTime } from '../../../utils/format';
import { performedBy } from '../../../utils/delegation';
import { describeDiscount, discountAmount, discountEditable, discountValueProblem } from '../../../utils/discounts';
import * as ops from '../../../services/operations';
import { useCustomerDiscounts, useCustomers, useDiscountRecords } from './useAdminData';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader, StatCard, StatusBadge } from './ui';
import { OrderDiscountEditor } from './OrderDiscountEditor';

type Tab = 'customers' | 'orders' | 'records';

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'customers', label: 'Customer discounts', hint: 'Special discounts on a customer’s account. They come off the products automatically every time that customer orders.' },
  { id: 'orders', label: 'Apply to an order', hint: 'Orders that can still be discounted: no payment submitted or confirmed yet.' },
  { id: 'records', label: 'Discount records', hint: 'Every discount given, changed or removed. Records cannot be edited or deleted.' },
];

const ACTION_LABELS: Record<DiscountRecord['action'], string> = {
  applied: 'Applied to order',
  changed: 'Changed',
  removed: 'Removed',
  auto: 'Account discount on new order',
  assigned: 'Given to customer',
};

/**
 * Manual discounts. Only staff with the Discounts permission (and the owner) see this, and the database
 * rules enforce the same: customers can never set, change or see anyone else's discount.
 * Product prices in the catalogue are never changed by a discount.
 */
export const DiscountsSection: React.FC = () => {
  const { can, orders, storeProfile, stats } = useApp();
  const sym = storeProfile.currencySymbol;
  const allowed = can('discounts');
  const [tab, setTab] = useState<Tab>('customers');
  const [search, setSearch] = useState('');
  const discounts = useCustomerDiscounts(allowed);
  const records = useDiscountRecords(allowed && tab === 'records');
  const customers = useCustomers(allowed && tab === 'customers');
  const [editing, setEditing] = useState<{ customer?: UserProfile; existing?: CustomerDiscount } | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const discounted = orders.filter(o => o.discount > 0 && o.status !== 'cancelled');
  const thisMonth = discounted.filter(o => toTime(o.createdAt) >= monthStart);
  const q = search.trim().toLowerCase();
  const has = (...v: (string | undefined)[]) => !q || v.some(x => x?.toLowerCase().includes(q));

  const customerById = useMemo(() => new Map(customers.data.map(c => [c.id, c])), [customers.data]);
  const discountList = discounts.data
    .filter(d => has(d.customerName, customerById.get(d.customerId)?.phone, customerById.get(d.customerId)?.email))
    .sort((a, b) => a.customerName.localeCompare(b.customerName));
  const openOrders = orders.filter(o => discountEditable(o) && has(o.orderNumber, o.customerName, o.customerPhone));
  const recordList = records.data.filter(r => has(r.customerName, r.orderNumber, r.approvedByName, r.note));
  const editOrder = orders.find(o => o.id === orderId) ?? null;

  const exportRecords = () =>
    downloadCsv('seylat-discount-records.csv', [
      ['Date & time', 'Customer', 'Order', 'Action', 'Original amount', 'Discount', 'Final amount payable', 'Discount set', 'Approved by', 'Note'],
      ...recordList.map(r => [
        formatDateTime(r.at), r.customerName, r.orderNumber ?? '', ACTION_LABELS[r.action], r.originalAmount ?? '', r.discountAmount ?? '', r.finalAmount ?? '',
        r.kind === 'account' && r.type ? describeDiscount(r.type, r.value ?? 0, sym) : (r.lines ?? []).map(l => `${l.productName ?? 'Whole order'} ${describeDiscount(l.type, l.value, sym)}`).join('; '),
        r.approvedByName, r.note ?? '',
      ]),
    ]);

  if (!allowed) return null;

  return (
    <div>
      <SectionHeader
        title="Discounts"
        subtitle="Give customers special prices without changing the shop's product prices."
        actions={tab === 'customers'
          ? <Btn small tone="primary" onClick={() => setEditing({})}><UserPlus className="w-3.5 h-3.5" /> Give a customer a discount</Btn>
          : tab === 'records' ? <Btn small onClick={exportRecords} disabled={!recordList.length}><Download className="w-3.5 h-3.5" /> Export CSV</Btn> : undefined}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label="Customers with a discount" value={discounts.data.filter(d => d.active).length} icon={Users} tone="emerald" onClick={() => setTab('customers')} />
        <StatCard label="Orders open to discount" value={orders.filter(discountEditable).length} icon={ShoppingBag} tone="amber" onClick={() => setTab('orders')} />
        <StatCard label="Discounts this month" value={stats.unlocked ? formatMoney(thisMonth.reduce((s, o) => s + o.discount, 0), sym) : 'Locked'} icon={BadgePercent} tone="sky" />
        <StatCard label="Discounted orders (all time)" value={stats.unlocked ? discounted.length : 'Locked'} icon={History} tone="slate" onClick={() => setTab('records')} />
      </div>

      <div role="tablist" aria-label="Discount views" className="flex gap-1 overflow-x-auto mb-3 -mx-1 px-1">
        {TABS.map(t => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 px-3.5 min-h-[38px] rounded-xl text-sm font-bold ${tab === t.id ? 'bg-emerald-800 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500 mb-3">{TABS.find(t => t.id === tab)!.hint}</p>
      <div className="mb-3">
        <SearchInput value={search} onChange={setSearch} placeholder={tab === 'orders' ? 'Search order no., customer or phone' : 'Search customer, order or staff'} />
      </div>

      {tab === 'customers' && (
        <Card>
          {discounts.loading ? <Loading /> : discounts.error ? <p className="text-xs text-rose-700">{discounts.error}</p> : discountList.length === 0 ? (
            <EmptyState icon={Users} title={q ? 'No match' : 'No customer discounts yet'} text={q ? undefined : 'Give a registered customer a special discount and it applies to their orders automatically.'} />
          ) : (
            <div className="divide-y divide-slate-100 -my-2">
              {discountList.map(d => {
                const c = customerById.get(d.customerId);
                return (
                  <div key={d.customerId} className="py-3 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[180px]">
                      <p className="text-sm font-bold text-slate-900">{c?.name ?? d.customerName}</p>
                      <p className="text-[11px] text-slate-500">{[c?.phone, c?.email].filter(Boolean).join(' · ') || 'Registered customer'}</p>
                    </div>
                    <div className="text-xs">
                      <p className="font-extrabold text-emerald-900">{describeDiscount(d.type, d.value, sym)} off products</p>
                      <p className="text-slate-500">Set by {d.updatedByName} · {formatDateTime(d.updatedAt)}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${d.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{d.active ? 'Active' : 'Paused'}</span>
                    <Btn small onClick={() => setEditing({ customer: c ?? ({ id: d.customerId, name: d.customerName } as UserProfile), existing: d })}><Pencil className="w-3.5 h-3.5" /> Edit</Btn>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {tab === 'orders' && (
        <Card>
          {openOrders.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="No orders to discount" text="Orders can be discounted until the customer submits a payment." />
          ) : (
            <div className="divide-y divide-slate-100 -my-2">
              {openOrders.map(o => <OrderRow key={o.id} order={o} sym={sym} onApply={() => setOrderId(o.id)} />)}
            </div>
          )}
        </Card>
      )}

      {tab === 'records' && (
        <Card>
          {records.loading ? <Loading /> : records.error ? <p className="text-xs text-rose-700">{records.error}</p> : recordList.length === 0 ? (
            <EmptyState icon={History} title={q ? 'No match' : 'No discounts recorded yet'} />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto -mx-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="p-2">Date & time</th><th className="p-2">Customer</th><th className="p-2">Order</th><th className="p-2">Action</th>
                      <th className="p-2 text-right">Original</th><th className="p-2 text-right">Discount</th><th className="p-2 text-right">Final payable</th><th className="p-2">Approved by</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recordList.map(r => (
                      <tr key={r.id} className="align-top">
                        <td className="p-2 whitespace-nowrap text-slate-600">{formatDateTime(r.at)}</td>
                        <td className="p-2 font-semibold text-slate-900">{r.customerName}</td>
                        <td className="p-2 font-mono">{r.orderNumber ?? '—'}</td>
                        <td className="p-2">
                          {ACTION_LABELS[r.action]}
                          <RecordDetail r={r} sym={sym} />
                        </td>
                        <td className="p-2 text-right tabular-nums">{r.originalAmount != null ? formatMoney(r.originalAmount, sym) : '—'}</td>
                        <td className="p-2 text-right tabular-nums text-rose-700">{r.discountAmount != null ? `−${formatMoney(r.discountAmount, sym)}` : r.type ? describeDiscount(r.type, r.value ?? 0, sym) : '—'}</td>
                        <td className="p-2 text-right tabular-nums font-bold">{r.finalAmount != null ? formatMoney(r.finalAmount, sym) : '—'}</td>
                        <td className="p-2">{performedBy(r.approvedByName, r.byRole)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-slate-100 -my-2">
                {recordList.map(r => (
                  <div key={r.id} className="py-3 text-xs space-y-0.5">
                    <div className="flex justify-between gap-2"><strong className="text-slate-900">{r.customerName}</strong><span className="text-slate-500">{formatDateTime(r.at)}</span></div>
                    <p>{ACTION_LABELS[r.action]}{r.orderNumber ? <> · <span className="font-mono">{r.orderNumber}</span></> : null}</p>
                    {r.discountAmount != null && (
                      <p className="tabular-nums">{formatMoney(r.originalAmount ?? 0, sym)} <span className="text-rose-700">−{formatMoney(r.discountAmount, sym)}</span> = <strong>{formatMoney(r.finalAmount ?? 0, sym)}</strong></p>
                    )}
                    <RecordDetail r={r} sym={sym} />
                    <p className="text-slate-500">Approved by {performedBy(r.approvedByName, r.byRole)}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {editing && <CustomerDiscountForm initial={editing} existingList={discounts.data} onClose={() => setEditing(null)} />}
      {editOrder && <OrderDiscountEditor order={editOrder} onClose={() => setOrderId(null)} />}
    </div>
  );
};

const Loading = () => <p className="text-xs text-slate-500 flex items-center gap-1.5 py-6 justify-center"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…</p>;

const RecordDetail: React.FC<{ r: DiscountRecord; sym: string }> = ({ r, sym }) => (
  <>
    {r.kind === 'account' && r.type && <span className="block text-slate-500">{describeDiscount(r.type, r.value ?? 0, sym)} off products</span>}
    {(r.lines ?? []).map((l, i) => (
      <span key={i} className="block text-slate-500">{l.productName ?? (l.source === 'customer' ? 'Account discount' : 'Whole order')}: {describeDiscount(l.type, l.value, sym)} (−{formatMoney(l.amount, sym)})</span>
    ))}
    {r.note && <span className="block text-slate-400 italic">{r.note}</span>}
  </>
);

const OrderRow: React.FC<{ order: Order; sym: string; onApply: () => void }> = ({ order: o, sym, onApply }) => (
  <div className="py-3 flex flex-wrap items-center gap-3">
    <div className="flex-1 min-w-[160px]">
      <p className="text-xs font-extrabold font-mono text-slate-900">{o.orderNumber}</p>
      <p className="text-[11px] text-slate-500">{o.customerName} · {formatDateTime(o.createdAt)}</p>
    </div>
    <StatusBadge status={o.status} />
    <div className="text-xs text-right tabular-nums">
      {o.discount > 0 && <p className="text-rose-700">−{formatMoney(o.discount, sym)} discount</p>}
      <p className="font-bold text-slate-900">{formatMoney(o.total, sym)}</p>
    </div>
    <Btn small tone={o.discount > 0 ? 'secondary' : 'primary'} onClick={onApply}><BadgePercent className="w-3.5 h-3.5" /> {o.discount > 0 ? 'Change discount' : 'Apply discount'}</Btn>
  </div>
);

/** Give a registered customer an account discount, or change / pause / remove theirs. */
const CustomerDiscountForm: React.FC<{
  initial: { customer?: UserProfile; existing?: CustomerDiscount };
  existingList: CustomerDiscount[];
  onClose: () => void;
}> = ({ initial, existingList, onClose }) => {
  const { storeProfile, actor, runAction } = useApp();
  const sym = storeProfile.currencySymbol;
  const customers = useCustomers(!initial.customer);
  const [customer, setCustomer] = useState<UserProfile | null>(initial.customer ?? null);
  const [find, setFind] = useState('');
  const [type, setType] = useState<DiscountType>(initial.existing?.type ?? 'percent');
  const [raw, setRaw] = useState(initial.existing ? String(initial.existing.value) : '');
  const [active, setActive] = useState(initial.existing?.active ?? true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Picking a customer who already has a discount edits theirs instead of making a second one.
  const existing = initial.existing ?? (customer ? existingList.find(d => d.customerId === customer.id) ?? null : null);
  const problem = raw.trim() ? discountValueProblem(type, raw) : null;
  const value = Number(raw);
  const f = find.trim().toLowerCase();
  const matches = f.length < 2 ? [] : customers.data
    .filter(c => c.status === 'active' && [c.name, c.phone, c.email].some(v => v?.toLowerCase().includes(f)))
    .slice(0, 8);
  const example = 10000;

  const save = async () => {
    if (!actor || !customer) return;
    setBusy('save');
    const ok = await runAction(
      () => ops.saveCustomerDiscount(customer, { type, value, active }, existing ?? null, actor, note).then(() => true),
      `${customer.name}'s discount saved: ${describeDiscount(type, value, sym)} off products${active ? '' : ' (paused)'}`
    );
    setBusy(null);
    if (ok) onClose();
  };
  const remove = async () => {
    if (!actor || !existing) return;
    setBusy('remove');
    const ok = await runAction(() => ops.removeCustomerDiscount(existing, actor, note).then(() => true), `Discount removed from ${existing.customerName}'s account`);
    setBusy(null);
    if (ok) onClose();
  };

  return (
    <Modal title={existing ? `Discount for ${customer?.name ?? existing.customerName}` : 'Give a customer a discount'} onClose={onClose}>
      <div className="space-y-4 text-xs">
        {!customer ? (
          <div className="space-y-2">
            <label className="block">
              <span className="block font-semibold text-slate-700 mb-1">Registered customer</span>
              <input autoFocus value={find} onChange={e => setFind(e.target.value)} placeholder="Search by name, phone or email" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
            </label>
            {customers.loading && <Loading />}
            {customers.error && <p className="text-rose-700">{customers.error}</p>}
            {f.length >= 2 && !customers.loading && matches.length === 0 && <p className="text-slate-500">No registered customer matches “{find}”.</p>}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl empty:hidden">
              {matches.map(c => {
                const has = existingList.find(d => d.customerId === c.id);
                return (
                  <button key={c.id} type="button" onClick={() => {
                    setCustomer(c);
                    if (has) { setType(has.type); setRaw(String(has.value)); setActive(has.active); }
                  }} className="w-full text-left p-2.5 hover:bg-emerald-50 flex justify-between gap-2">
                    <span><strong className="text-slate-900">{c.name}</strong><span className="block text-slate-500">{[c.phone, c.email].filter(Boolean).join(' · ')}</span></span>
                    {has && <span className="text-emerald-800 font-semibold shrink-0">Has {describeDiscount(has.type, has.value, sym)}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex justify-between items-center gap-2">
            <span><strong className="text-slate-900 text-sm">{customer.name}</strong><span className="block text-slate-500">{[customer.phone, customer.email].filter(Boolean).join(' · ')}</span></span>
            {!initial.customer && <button type="button" className="text-emerald-800 font-semibold" onClick={() => setCustomer(null)}>Change</button>}
          </div>
        )}

        {customer && (
          <>
            <div>
              <span className="block font-semibold text-slate-700 mb-1">Discount</span>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-label="Discount type" className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                  {(['percent', 'fixed'] as const).map(t => (
                    <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => { setType(t); setRaw(''); }}
                      className={`px-3 min-h-[36px] text-xs font-bold rounded-lg ${type === t ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
                      {t === 'percent' ? 'Percentage %' : `Fixed amount ${sym}`}
                    </button>
                  ))}
                </div>
                <input inputMode="decimal" value={raw} onChange={e => setRaw(e.target.value.replace(/[^\d.]/g, ''))} placeholder={type === 'percent' ? 'e.g. 10' : 'e.g. 1000'}
                  aria-label={type === 'percent' ? 'Percentage' : 'Amount in naira'} aria-invalid={Boolean(problem)}
                  className={`w-28 p-2 text-sm border rounded-xl tabular-nums ${problem ? 'border-rose-400' : 'border-slate-200'}`} />
                {(type === 'percent' ? [5, 10, 15] : [500, 1000, 2000]).map(v => (
                  <button key={v} type="button" onClick={() => setRaw(String(v))} className="px-2 min-h-[30px] text-[11px] font-semibold rounded-lg border border-slate-200 hover:border-emerald-400">
                    {describeDiscount(type, v, sym)}
                  </button>
                ))}
              </div>
              {problem && <p className="text-rose-700 mt-1">{problem}</p>}
              <p className="text-slate-500 mt-1.5">
                Comes off the products in every order this customer places{type === 'fixed' ? ' (once per order, never more than the products are worth)' : ''}. Transportation is not discounted.
                {!problem && raw && <> Example: on {formatMoney(example, sym)} of products, {formatMoney(discountAmount(example, type, value), sym)} off, so {formatMoney(example - discountAmount(example, type, value), sym)}.</>}
              </p>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} />
              Active (untick to pause it without removing it)
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 mb-1">Reason (internal, kept in the discount records)</span>
              <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="e.g. Wholesale buyer, agreed with the owner" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
            </label>
            <p className="text-[11px] text-slate-500">Only this customer can see their discount. Orders already placed keep the discount they had.</p>
            <div className="flex flex-wrap gap-2">
              <Btn tone="primary" disabled={busy !== null || !raw || Boolean(problem)} onClick={save}>
                {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save discount
              </Btn>
              {existing && !confirmRemove && <Btn tone="ghost" onClick={() => setConfirmRemove(true)}><Trash2 className="w-4 h-4" /> Remove</Btn>}
              {existing && confirmRemove && (
                <Btn tone="danger" disabled={busy !== null} onClick={remove}>
                  {busy === 'remove' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Yes, remove {customer.name}'s discount
                </Btn>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
