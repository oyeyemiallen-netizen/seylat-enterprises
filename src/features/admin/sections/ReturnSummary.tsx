import React, { useEffect, useMemo, useState } from 'react';
import { Check, History, Loader2, MessagesSquare, PackageOpen, ShoppingBag, TriangleAlert, Wallet } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { StaffActivity } from '../../../types';
import { readActivity } from '../../../services/activity';
import { markReviewed } from '../../../services/delegation';
import { ACTING_LABEL, formatMs } from '../../../utils/delegation';
import { formatUnits } from '../../../utils/purchaseOptions';
import type { AdminSection } from '../AdminDashboard';
import { isPaymentNotification } from './PaymentNotificationsSection';
import { Btn } from './ui';

const MAX = 500;

/**
 * For the owner, on the dashboard: what an Acting Admin did while they were away, and what is waiting now.
 * It stays until it is marked as reviewed. Nothing the Acting Admin did is undone by it.
 */
export const ReturnSummary: React.FC<{ go: (s: AdminSection) => void; onHistory: (delegationId: string) => void; onStaff: (staffId: string) => void }> = ({ go, onHistory, onStaff }) => {
  const { office, isOwner, orders, support, now, runAction } = useApp();
  // One card for each person: changing or extending access makes a new record, but it is one absence.
  const groups = useMemo(() => {
    const m = new Map<string, typeof office.delegations>();
    for (const d of office.delegations) if (!d.reviewedAt && now >= d.startsAt) m.set(d.staffId, [...(m.get(d.staffId) ?? []), d]);
    return [...m.values()];
  }, [office.delegations, now]);
  if (!isOwner || !groups.length) return null;

  const waiting = [
    { icon: ShoppingBag, n: orders.filter(o => o.status === 'awaiting_transport_fee').length, one: 'order to review', many: 'orders to review', to: 'pending-orders' as const },
    { icon: Wallet, n: orders.filter(isPaymentNotification).length, one: 'payment to confirm', many: 'payments to confirm', to: 'payment-notifications' as const },
    { icon: MessagesSquare, n: support.conversations.filter(c => c.status === 'open' && c.lastFrom === 'customer').length, one: 'enquiry waiting for an answer', many: 'enquiries waiting for an answer', to: 'messages' as const },
  ];

  return (
    <div className="mb-5 space-y-4">
      {groups.map(list => {
        const last = list[0], first = list[list.length - 1];
        const over = list.every(d => d.status !== 'active' || now >= d.endsAt);
        const until = Math.min(last.endedAt ?? Infinity, last.endsAt, now);
        return (
          <section key={last.staffId} aria-label={`What ${last.staffName} did as ${ACTING_LABEL}`} className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-emerald-950 font-display">{over ? 'While you were away' : 'So far while you are away'}</h2>
                <p className="text-xs text-slate-600">{last.staffName} was {ACTING_LABEL} from {formatMs(first.startsAt)} {over ? `to ${formatMs(until)}` : 'and still is'}.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn small onClick={() => (list.length === 1 ? onHistory(last.id) : onStaff(last.staffId))}><History className="w-3.5 h-3.5" /> See every action</Btn>
                {over && <Btn small tone="primary" onClick={() => void runAction(() => Promise.all(list.map(d => markReviewed(d.id))).then(() => true), 'Marked as reviewed')}><Check className="w-3.5 h-3.5" /> Mark as reviewed</Btn>}
              </div>
            </div>
            <Done ids={list.map(d => d.id)} />
            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">Waiting for you now</p>
              <div className="grid sm:grid-cols-3 gap-2">
                {waiting.map(w => (
                  <button key={w.to} onClick={() => go(w.to)} className={`p-3 min-h-[44px] rounded-xl border text-left text-xs flex items-center gap-2.5 ${w.n ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-slate-200 text-slate-600'}`}>
                    <w.icon className="w-4 h-4 shrink-0" /> <span><strong className="text-sm tabular-nums">{w.n}</strong> {w.n === 1 ? w.one : w.many}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
};

/** What was done, counted from the activity record itself. */
const Done: React.FC<{ ids: string[] }> = ({ ids }) => {
  const [items, setItems] = useState<StaffActivity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const key = ids.join(' ');
  useEffect(() => {
    let on = true;
    setFailed(false);
    Promise.all(key.split(' ').map(delegationId => readActivity({ delegationId }, MAX)))
      .then(pages => { if (on) setItems(pages.flatMap(p => p.items)); })
      .catch(err => { console.error('Return summary', err); if (on) setFailed(true); });
    return () => { on = false; };
  }, [key]);

  if (failed) return <p role="alert" className="text-xs text-rose-700">The activity could not be loaded. Refresh the page to try again.</p>;
  if (!items) return <p className="text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading what was done…</p>;

  const done = items.filter(a => a.result === 'success');
  const count = (...actions: string[]) => done.filter(a => actions.includes(a.action)).length;
  const orders = new Set(done.filter(a => a.orderId && a.area !== 'payments').map(a => a.orderId)).size;
  const failures = items.length - done.length;
  const lines: [string, number][] = [
    ['Orders worked on', orders], ['Orders cancelled', count('order_cancelled')], ['Deliveries confirmed', count('delivery_confirmed')],
    ['Payments confirmed', count('payment_confirmed')], ['Payments rejected', count('payment_rejected')],
    ['Prices changed', count('price_changed')], ['Products added or edited', count('product_added', 'product_edited', 'photo_changed', 'availability_changed')],
    ['Stock changes', count('stock_changed')], ['Customers answered', count('message_replied')],
  ];
  const stock = done.filter(a => a.action === 'stock_changed').slice(0, 6);

  return (
    <div className="space-y-3">
      {lines.every(([, n]) => !n) ? <p className="text-xs text-slate-600">Nothing was changed.</p> : (
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-2">
          {lines.filter(([, n]) => n).map(([label, n]) => (
            <div key={label} className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-1.5">
              <dt className="text-xs text-slate-600">{label}</dt><dd className="text-base font-extrabold text-slate-950 tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      )}
      {stock.length > 0 && (
        <div className="text-xs">
          <p className="font-bold text-slate-700 mb-1 flex items-center gap-1.5"><PackageOpen className="w-3.5 h-3.5 text-emerald-700" /> Inventory changes</p>
          <ul className="space-y-0.5 text-slate-700">
            {stock.map(a => <li key={a.id}><strong>{a.productName}</strong>: {a.before} → {a.after}{a.quantity ? ` (${a.quantity > 0 ? '+' : ''}${formatUnits(a.quantity)})` : ''}{a.reason ? `, ${a.reason}` : ''}</li>)}
          </ul>
          {count('stock_changed') > stock.length && <p className="text-slate-500 mt-0.5">and {count('stock_changed') - stock.length} more</p>}
        </div>
      )}
      {failures > 0 && <p className="text-xs text-amber-900 flex items-center gap-1.5"><TriangleAlert className="w-3.5 h-3.5 text-amber-700" /> {failures} {failures === 1 ? 'action was' : 'actions were'} tried but refused or failed.</p>}
      {items.length >= MAX && <p className="text-[11px] text-slate-500">Counted from the latest {MAX} actions.</p>}
    </div>
  );
};
