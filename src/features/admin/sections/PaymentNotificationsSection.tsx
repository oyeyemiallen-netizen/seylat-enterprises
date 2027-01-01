import React, { useState } from 'react';
import { BellRing, Eye, Loader2, XCircle } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Order } from '../../../types';
import {
  formatDateTime, formatMoney, outstandingBalance, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_STYLES, toTime,
} from '../../../utils/format';
import * as ops from '../../../services/operations';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader } from './ui';
import { ConfirmPaymentButton } from './ConfirmPaymentButton';

/** Orders whose customer has said "I have made payment" and staff have not yet confirmed or rejected. */
export const isPaymentNotification = (o: Order) => o.paymentStatus === 'submitted' || o.paymentStatus === 'verifying';

/**
 * Payment notifications: every "I have made payment" from customers, live (no refresh needed).
 * Staff check the business account, then Confirm Payment or Reject Payment. Only staff with the
 * Payments permission can do either, and the database rules enforce the same. Payment status is
 * separate from delivery: confirming never moves an order into delivery by itself.
 */
export const PaymentNotificationsSection: React.FC<{ openOrder: (id: string) => void }> = ({ openOrder }) => {
  const { orders, storeProfile, may } = useApp();
  const sym = storeProfile.currencySymbol;
  const [tab, setTab] = useState<'waiting' | 'handled'>('waiting');
  const [search, setSearch] = useState('');
  const [rejecting, setRejecting] = useState<Order | null>(null);
  const allowed = may('payments.view');

  const q = search.trim().toLowerCase();
  const match = (o: Order) => !q || [o.orderNumber, o.customerName, o.customerPhone, o.paymentSubmission?.reference].some(v => v?.toLowerCase().includes(q));
  const waiting = orders.filter(isPaymentNotification).sort((a, b) => toTime(a.paymentSubmission?.submittedAt) - toTime(b.paymentSubmission?.submittedAt));
  const handled = orders
    .filter(o => o.paymentSubmission && !isPaymentNotification(o))
    .sort((a, b) => toTime(b.paymentSubmission?.submittedAt) - toTime(a.paymentSubmission?.submittedAt))
    .slice(0, 100);
  const list = (tab === 'waiting' ? waiting : handled).filter(match);

  if (!allowed) return null;

  return (
    <div>
      <SectionHeader title="Payment notifications" subtitle="Customers who say they have paid. Check the business account, then confirm or reject. This list updates by itself." />
      <div role="tablist" aria-label="Payment notifications" className="flex gap-1 mb-3">
        {([['waiting', `Waiting (${waiting.length})`], ['handled', 'Handled recently']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`px-3.5 min-h-[38px] rounded-xl text-sm font-bold ${tab === id ? 'bg-emerald-800 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mb-3"><SearchInput value={search} onChange={setSearch} placeholder="Search order, customer or reference" /></div>

      <Card>
        {list.length === 0 ? (
          <EmptyState icon={BellRing} title={q ? 'No match' : tab === 'waiting' ? 'No payment notifications waiting' : 'Nothing handled yet'} text={tab === 'waiting' && !q ? 'When a customer taps “I have made payment”, it appears here straight away.' : undefined} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto -mx-1">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="p-2">Customer</th><th className="p-2">Order ID</th><th className="p-2 text-right">Amount expected</th>
                    <th className="p-2">Payment date/time</th><th className="p-2">Payment status</th><th className="p-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map(o => (
                    <tr key={o.id} className="align-top">
                      <td className="p-2"><p className="font-semibold text-slate-900">{o.customerName}</p><p className="text-slate-500">{o.customerPhone}</p></td>
                      <td className="p-2"><button onClick={() => openOrder(o.id)} className="font-mono font-bold text-emerald-800 underline decoration-dotted">{o.orderNumber}</button></td>
                      <td className="p-2 text-right tabular-nums"><p className="font-bold">{formatMoney(outstandingBalance(o) || o.total, sym)}</p><Claim o={o} sym={sym} /></td>
                      <td className="p-2 whitespace-nowrap">{formatDateTime(o.paymentSubmission?.submittedAt)}</td>
                      <td className="p-2"><StatusPill o={o} /></td>
                      <td className="p-2"><Actions o={o} onReject={() => setRejecting(o)} onOpen={() => openOrder(o.id)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Phone cards */}
            <div className="md:hidden divide-y divide-slate-100 -my-2">
              {list.map(o => (
                <div key={o.id} className="py-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <div><p className="font-bold text-slate-900">{o.customerName}</p><button onClick={() => openOrder(o.id)} className="font-mono text-emerald-800 underline decoration-dotted">{o.orderNumber}</button></div>
                    <div className="text-right"><p className="font-extrabold tabular-nums">{formatMoney(outstandingBalance(o) || o.total, sym)}</p><p className="text-slate-500">{formatDateTime(o.paymentSubmission?.submittedAt)}</p></div>
                  </div>
                  <Claim o={o} sym={sym} />
                  <StatusPill o={o} />
                  <Actions o={o} onReject={() => setRejecting(o)} onOpen={() => openOrder(o.id)} />
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {rejecting && <RejectDialog order={rejecting} onClose={() => setRejecting(null)} />}
    </div>
  );
};

const Claim: React.FC<{ o: Order; sym: string }> = ({ o, sym }) => {
  const s = o.paymentSubmission;
  if (!s) return null;
  return (
    <p className="text-[11px] text-slate-500">
      Customer says: {PAYMENT_METHOD_LABELS[s.method]}{s.amount ? `, ${formatMoney(s.amount, sym)}` : ''}{s.reference ? `, ref ${s.reference}` : ''}{s.evidenceId ? ' · evidence uploaded' : ''}
    </p>
  );
};

const StatusPill: React.FC<{ o: Order }> = ({ o }) => (
  <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${PAYMENT_STATUS_STYLES[o.paymentStatus]}`}>
    {o.paymentStatus === 'rejected' ? 'Payment rejected' : PAYMENT_STATUS_LABELS[o.paymentStatus]}
  </span>
);

const Actions: React.FC<{ o: Order; onReject: () => void; onOpen: () => void }> = ({ o, onReject, onOpen }) => {
  const { may } = useApp();
  return isPaymentNotification(o) && (may('payments.confirm') || may('payments.reject')) ? (
    <div className="flex flex-wrap gap-1.5 md:justify-end">
      <ConfirmPaymentButton order={o} compact />
      {may('payments.reject') && <Btn small tone="danger" onClick={onReject}><XCircle className="w-3.5 h-3.5" /> Reject Payment</Btn>}
    </div>
  ) : (
    <div className="flex md:justify-end"><Btn small tone="ghost" onClick={onOpen}><Eye className="w-3.5 h-3.5" /> View order</Btn></div>
  );
};

/** Reject: the reason is shown to the customer, who can contact SEYLAT or send the notification again. */
const RejectDialog: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
  const { actor, runAction } = useApp();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!actor) return;
    setBusy(true);
    const ok = await runAction(() => ops.rejectPayment(order.id, reason, note, actor).then(() => true), `Payment rejected for ${order.orderNumber}. The customer has been told why.`);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal title={`Reject payment · ${order.orderNumber}`} onClose={() => !busy && onClose()}>
      <div className="space-y-3 text-xs">
        <p className="text-slate-600">Use this when the money is not in the account. The customer sees the reason and can contact Seylat Enterprises or send their notification again.</p>
        <label className="block">
          <span className="block font-semibold text-slate-700 mb-1">Reason (shown to the customer) *</span>
          <input autoFocus value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="e.g. No transfer found for this amount yet" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
        </label>
        <label className="block">
          <span className="block font-semibold text-slate-700 mb-1">Internal note (staff only)</span>
          <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
        </label>
        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <Btn tone="ghost" disabled={busy} onClick={onClose}>Cancel</Btn>
          <Btn tone="danger" disabled={busy || reason.trim().length < 3} onClick={submit}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />} Reject Payment
          </Btn>
        </div>
      </div>
    </Modal>
  );
};
