import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, History, Loader2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ActivityArea, STAFF_ROLES, StaffActivity, StaffPosition } from '../../../types';
import { ActivityFilter, readActivity, watchActivity } from '../../../services/activity';
import { describeFirebaseError } from '../../../services/firebase';
import { ACTING_LABEL, formatMs, OWNER_LABEL, performedBy, positionLabel, staffIdOf } from '../../../utils/delegation';
import { Btn, Card, EmptyState } from './ui';

/** Every kind of action that is recorded, in the groups they are chosen from. */
export const ACTIONS: { group: string; areas: ActivityArea[]; items: [string, string][] }[] = [
  { group: 'Orders', areas: ['orders'], items: [['transport_set', 'Order accepted / transport cost'], ['status_changed', 'Order status changed'], ['order_edited', 'Order edited'], ['order_created', 'Order created'], ['order_cancelled', 'Order cancelled'], ['cancel_declined', 'Cancellation request declined'], ['discount_changed', 'Order discount changed']] },
  { group: 'Delivery', areas: ['delivery'], items: [['courier_assigned', 'Courier assigned'], ['delivery_confirmed', 'Delivery confirmed']] },
  { group: 'Payments', areas: ['payments'], items: [['payment_confirmed', 'Payment confirmed'], ['payment_rejected', 'Payment rejected'], ['payment_checking', 'Payment being checked'], ['payment_note', 'Payment note added'], ['payment_refunded', 'Payment refunded']] },
  { group: 'Inventory', areas: ['stock'], items: [['stock_changed', 'Stock changed']] },
  { group: 'Products and prices', areas: ['products', 'prices'], items: [['price_changed', 'Price changed'], ['product_added', 'Product added'], ['product_edited', 'Product edited'], ['photo_changed', 'Product photo changed'], ['availability_changed', 'Product shown, hidden or marked out'], ['product_deleted', 'Product deleted'], ['duplicates_removed', 'Duplicates removed'], ['category_changed', 'Category changed'], ['category_moved', 'Products moved to a category']] },
  { group: 'Customers and messages', areas: ['customers', 'messages'], items: [['message_replied', 'Customer answered'], ['order_message', 'Customer written to about an order'], ['conversation_status', 'Conversation resolved or reopened'], ['conversation_assigned', 'Conversation assigned'], ['announcement_sent', 'Announcement sent'], ['notification_sent', 'Notification sent'], ['customer_discount', 'Customer discount changed'], ['customer_agreement', 'Special arrangement changed'], ['customer_deactivated', 'Customer deactivated'], ['customer_reactivated', 'Customer reactivated']] },
  { group: 'Staff and access', areas: ['staff'], items: [['delegation_started', 'Acting Admin appointed'], ['delegation_revoked', 'Acting Admin access ended'], ['delegation_expired', 'Acting Admin access expired'], ['staff_added', 'Staff added'], ['staff_edited', 'Staff details edited'], ['permissions_changed', 'Roles or permissions changed'], ['staff_suspended', 'Account suspended'], ['staff_reactivated', 'Account reactivated'], ['staff_removed', 'Staff account removed']] },
  { group: 'Security and settings', areas: ['security', 'settings'], items: [['signed_in', 'Signed in'], ['new_device', 'Signed in on a new device'], ['two_devices', 'Opened on two devices'], ['stats_opened', 'Sales Statistics opened'], ['stats_password', 'Statistics password changed'], ['session_policy', 'Automatic sign-out changed'], ['settings_changed', 'Store settings changed']] },
];
const LABELS = new Map(ACTIONS.flatMap(g => g.items));
export const actionLabel = (action: string) => LABELS.get(action) ?? action.replace(/_/g, ' ');

const ROLES: [StaffPosition, string][] = [
  ['owner', OWNER_LABEL], ['acting', ACTING_LABEL], ...STAFF_ROLES.map(r => [r.id, r.label] as [StaffPosition, string]), ['custom', 'Extra access'],
];

const PAGE = 40;
const newestFirst = (list: StaffActivity[]) => [...new Map(list.map(a => [a.id, a])).values()].sort((a, b) => a.id.localeCompare(b.id)); // ids count down
const dayStart = (v: string) => (v ? new Date(`${v}T00:00:00`).getTime() : undefined);
const dayEnd = (v: string) => (v ? new Date(`${v}T23:59:59.999`).getTime() : undefined);
const field = 'w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white';

export interface HistoryStart { by?: string; delegationId?: string }

/** STAFF ACTIVITY HISTORY: everything staff did, live and newest first. It can be filtered but never changed. Owner only. */
export const ActivityHistory: React.FC<{ start?: HistoryStart }> = ({ start }) => {
  const { office, staffUser, allProducts } = useApp();
  const [by, setBy] = useState(start?.by ?? '');
  const [delegationId, setDelegationId] = useState(start?.delegationId ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [role, setRole] = useState<StaffPosition | ''>('');
  // One kind of action, or "group:" and every kind in a group.
  const [type, setType] = useState('');
  const [product, setProduct] = useState('');
  const [order, setOrder] = useState('');
  const [items, setItems] = useState<StaffActivity[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | string>('loading');

  // Current staff, and people who have left but once had temporary access.
  const people = useMemo(() => {
    const m = new Map<string, string>();
    if (staffUser) m.set(staffUser.id, `${staffUser.name} (Main Admin)`);
    office.staff.forEach(s => m.set(s.id, s.name));
    office.delegations.forEach(d => { if (!m.has(d.staffId)) m.set(d.staffId, `${d.staffName} (former staff)`); });
    return [...m];
  }, [staffUser, office.staff, office.delegations]);

  const productId = product.trim() ? allProducts.find(p => p.name.toLowerCase() === product.trim().toLowerCase())?.id : undefined;
  const orderNumber = order.trim().toUpperCase();
  const filter = useMemo<ActivityFilter>(() => ({
    by: by || undefined, role: role || undefined, delegationId: delegationId || undefined, productId,
    ...(type.startsWith('group:') ? { areas: ACTIONS.find(g => `group:${g.group}` === type)?.areas } : { action: type || undefined }), orderNumber: orderNumber || undefined,
    from: dayStart(from), to: dayEnd(to),
  }), [by, role, delegationId, type, productId, orderNumber, from, to]);

  // The newest page stays open, so new lines appear by themselves; older pages are added below it.
  const current = useRef(filter);
  current.current = filter;
  useEffect(() => {
    let stop: (() => void) | undefined;
    let first = true;
    setState('loading');
    // Waits for the typing to stop.
    const timer = window.setTimeout(() => {
      stop = watchActivity(filter, PAGE, page => {
        const fresh = first;
        first = false;
        setItems(prev => newestFirst(fresh ? page.items : [...prev, ...page.items]));
        setMore(prev => (fresh ? page.more : prev || page.more));
        setState('ready');
      }, err => { console.error('Activity history', err); setState(describeFirebaseError(err)); });
    }, 350);
    return () => { window.clearTimeout(timer); stop?.(); };
  }, [filter]);

  const showOlder = async () => {
    setState('loading');
    try {
      const page = await readActivity(filter, PAGE, items[items.length - 1].id);
      if (current.current !== filter) return;
      setItems(prev => newestFirst([...prev, ...page.items]));
      setMore(page.more);
      setState('ready');
    } catch (err) {
      console.error('Activity history', err);
      if (current.current === filter) setState(describeFirebaseError(err));
    }
  };

  const filtered = Boolean(by || role || delegationId || from || to || type || product || order);
  const clear = () => { setBy(''); setRole(''); setDelegationId(''); setFrom(''); setTo(''); setType(''); setProduct(''); setOrder(''); };
  const appointment = office.delegations.find(d => d.id === delegationId);

  return (
    <Card title="Staff Activity History" icon={History} actions={<span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">{state === 'ready' ? <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" /> : state === 'loading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null} Updates by itself</span>}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <label><span className="block font-bold text-slate-700 mb-1">Staff name</span>
          <select value={by} onChange={e => setBy(e.target.value)} className={field}><option value="">Everyone</option>{people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span className="block font-bold text-slate-700 mb-1">Role</span>
          <select value={role} onChange={e => setRole(e.target.value as StaffPosition | '')} className={field}><option value="">Every role</option>{ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label className="col-span-2"><span className="block font-bold text-slate-700 mb-1">Activity type</span>
          <select value={type} onChange={e => setType(e.target.value)} className={field}><option value="">Every activity</option>
            {ACTIONS.map(g => <optgroup key={g.group} label={g.group}><option value={`group:${g.group}`}>{g.group}: everything</option>{g.items.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</optgroup>)}
          </select></label>
        <label><span className="block font-bold text-slate-700 mb-1">From</span><input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className={field} /></label>
        <label><span className="block font-bold text-slate-700 mb-1">To</span><input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className={field} /></label>
        <label><span className="block font-bold text-slate-700 mb-1">Product</span><input value={product} onChange={e => setProduct(e.target.value)} list="activity-products" placeholder="Choose a product" className={field} /></label>
        <label><span className="block font-bold text-slate-700 mb-1">Order number</span><input value={order} onChange={e => setOrder(e.target.value)} placeholder="Full number" className={`${field} font-mono`} /></label>
        <datalist id="activity-products">{allProducts.map(p => <option key={p.id} value={p.name} />)}</datalist>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-2.5 min-h-[28px] text-xs text-slate-600">
        {appointment && <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 font-semibold">Done as Acting Admin, {formatMs(appointment.startsAt)} to {formatMs(appointment.endedAt && appointment.endedAt < appointment.endsAt ? appointment.endedAt : appointment.endsAt)}</span>}
        {product.trim() && !productId && <span className="text-amber-800 font-semibold">Pick the product from the list to filter by it.</span>}
        {filtered && <button onClick={clear} className="font-bold text-emerald-800 underline">Clear filters</button>}
      </div>

      {state !== 'loading' && state !== 'ready' ? <p role="alert" className="py-6 text-center text-xs text-rose-700">{state}</p>
        : items.length === 0 ? (state === 'loading'
          ? <p className="py-8 text-center text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Loading…</p>
          : <EmptyState icon={History} title={filtered ? 'Nothing matches these filters' : 'No activity recorded yet'} text={filtered ? undefined : 'Everything staff do in the admin is recorded here by itself.'} />)
        : (
          <>
            <ActivityList items={items} />
            {more && <div className="pt-4 text-center"><Btn disabled={state === 'loading'} onClick={() => void showOlder()}>{state === 'loading' && <Loader2 className="w-4 h-4 animate-spin" />} Show older</Btn></div>}
          </>
        )}
      <p className="mt-4 text-[11px] text-slate-500">These records cannot be edited or deleted by anyone, including you.</p>
    </Card>
  );
};

const who = (a: StaffActivity) => (a.action === 'delegation_expired' ? 'Automatic' : performedBy(a.byName, a.role));

export const ActivityList: React.FC<{ items: StaffActivity[] }> = ({ items }) => (
  <>
    <div className="hidden md:block overflow-x-auto -mx-4 mt-1">
      <table className="w-full text-xs min-w-[860px]">
        <thead>
          <tr className="text-left text-[11px] text-slate-500 border-b border-slate-200">
            <th className="px-4 py-2 font-semibold">Date and time</th><th className="px-2 py-2 font-semibold">Performed by</th><th className="px-2 py-2 font-semibold">Action</th>
            <th className="px-2 py-2 font-semibold">Before</th><th className="px-2 py-2 font-semibold">After</th><th className="px-4 py-2 font-semibold">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map(a => (
            <tr key={a.id} className={`align-top ${a.result === 'failed' ? 'bg-rose-50/60' : ''}`}>
              <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-slate-600"><Stamp at={a.at} /></td>
              <td className="px-2 py-2.5"><p className="font-bold text-slate-900">{who(a)}</p>{a.action !== 'delegation_expired' && <p className="text-[11px] text-slate-500">{staffIdOf(a.by)}{a.role !== 'acting' ? ` · ${positionLabel(a.role)}` : ''}</p>}</td>
              <td className="px-2 py-2.5 max-w-[280px]"><What a={a} /></td>
              <td className="px-2 py-2.5 max-w-[170px] break-words text-slate-600">{a.before ?? '—'}</td>
              <td className="px-2 py-2.5 max-w-[170px] break-words font-semibold text-slate-900">{a.after ?? '—'}</td>
              <td className="px-4 py-2.5"><Outcome a={a} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="md:hidden"><ActivityLines items={items} /></div>
  </>
);

/** The same lines for a narrow space: a phone, or a staff profile. */
export const ActivityLines: React.FC<{ items: StaffActivity[] }> = ({ items }) => (
    <ul className="divide-y divide-slate-100 mt-1">
      {items.map(a => (
        <li key={a.id} className="py-3 text-xs space-y-1">
          <div className="flex justify-between gap-2"><p className="font-bold text-slate-900">{who(a)}</p><span className="text-slate-500 tabular-nums shrink-0"><Stamp at={a.at} /></span></div>
          <What a={a} />
          {(a.before || a.after) && <p className="text-slate-600 break-words">{a.before && <>{a.before} <span aria-label="changed to">→</span> </>}<strong className="text-slate-900">{a.after ?? '—'}</strong></p>}
          <div className="flex items-center gap-2"><Outcome a={a} />{a.action !== 'delegation_expired' && <span className="text-[11px] text-slate-500">{staffIdOf(a.by)}{a.role !== 'acting' ? ` · ${positionLabel(a.role)}` : ''}</span>}</div>
        </li>
      ))}
    </ul>
);

const Stamp: React.FC<{ at: number }> = ({ at }) => (
  <time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
);

const What: React.FC<{ a: StaffActivity }> = ({ a }) => (
  <>
    <p className="text-slate-900">{a.summary}</p>
    {(a.orderNumber || a.productName || a.reason) && (
      <p className="text-[11px] text-slate-500 break-words">
        {[a.orderNumber && `Order ${a.orderNumber}`, a.productName && !a.summary.includes(a.productName) && a.productName, a.reason && `Reason: ${a.reason}`].filter(Boolean).join(' · ')}
      </p>
    )}
  </>
);

const Outcome: React.FC<{ a: StaffActivity }> = ({ a }) => (a.result === 'success'
  ? <span className="font-bold text-emerald-700">Done</span>
  : <span className="font-bold text-rose-700 inline-flex items-start gap-1"><CircleAlert className="w-3.5 h-3.5 shrink-0" /> <span>Failed{a.error ? <span className="block font-normal text-[11px]">{a.error}</span> : ''}</span></span>);
