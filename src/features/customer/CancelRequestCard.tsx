import React, { useState } from 'react';
import { Loader2, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order } from '../../types';
import { askToCancel, canAskToCancel } from '../../services/operations';
import { amountReceived, formatDateTime } from '../../utils/format';

/** Lets a customer ask for an order to be cancelled, and shows where the request stands. Only staff can cancel. */
export const CancelRequestCard: React.FC<{ order: Order }> = ({ order }) => {
  const { runAction } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const request = order.cancelRequest;

  if (order.status === 'cancelled' || order.status === 'delivered') return null;
  if (request?.status === 'asked') {
    return (
      <section className="p-4 rounded-2xl border border-amber-300 bg-amber-50 text-xs text-slate-800">
        <p className="text-sm font-bold text-emerald-950">You asked to cancel this order</p>
        <p className="mt-0.5">Sent {formatDateTime(request.at)}. Our staff will answer you here.</p>
        <p className="mt-1 text-slate-600">Your reason: {request.reason}</p>
      </section>
    );
  }

  const send = async () => {
    setBusy(true);
    const ok = await runAction(() => askToCancel(order, reason).then(() => true), 'Your request has been sent. We will answer you soon.');
    setBusy(false);
    if (ok) { setOpen(false); setReason(''); }
  };

  return (
    <>
      {request?.status === 'declined' && (
        <p className="p-3 rounded-2xl border border-slate-200 bg-white text-xs text-slate-700">
          <strong>Your order was not cancelled.</strong> {request.answer ?? 'It is continuing as normal.'}
        </p>
      )}
      {!canAskToCancel(order) ? null : !open ? (
        <button onClick={() => setOpen(true)} className="w-full min-h-[44px] rounded-2xl text-xs font-bold text-rose-700 flex items-center justify-center gap-1.5 hover:bg-rose-50">
          <XCircle className="w-4 h-4" /> Ask to cancel this order
        </button>
      ) : (
        <section className="p-4 bg-white rounded-2xl border border-rose-200 space-y-3">
          <label htmlFor="cancel-why" className="block text-sm font-bold text-slate-900">Why do you want to cancel?</label>
          <textarea id="cancel-why" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} rows={2} placeholder="e.g. I ordered the wrong quantity" className="w-full p-3 text-sm border border-slate-300 rounded-xl" />
          <p className="text-xs text-slate-600">Our staff will check and answer you. Your order continues until then.{amountReceived(order) > 0 ? ' You have already paid, so they will also contact you about your refund.' : ''}</p>
          <div className="flex gap-2">
            <button onClick={send} disabled={busy || reason.trim().length < 3} className="flex-1 min-h-[44px] rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5">
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Send request
            </button>
            <button onClick={() => setOpen(false)} className="px-4 min-h-[44px] rounded-xl bg-slate-100 text-slate-800 text-xs font-bold">Keep my order</button>
          </div>
        </section>
      )}
    </>
  );
};
