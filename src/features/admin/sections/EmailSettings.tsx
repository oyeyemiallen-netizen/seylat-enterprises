import React, { useState } from 'react';
import { Mail, Loader2, CheckCircle2, AlertTriangle, Ban, Clock, MinusCircle } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { formatDateTime } from '../../../utils/format';
import { Card } from './ui';
import { MailLogEntry, useMailLog } from './useAdminData';

const TYPE_LABELS: Record<string, string> = {
  customer_welcome: 'Welcome',
  customer_order_received: 'Order received',
  customer_order_status: 'Order status update',
  customer_order_dispatched: 'Order dispatched',
  customer_order_delivered: 'Order delivered',
  customer_order_cancelled: 'Order cancelled',
  customer_order_payment: 'Payment confirmation',
  admin_order_new_order: 'New order alert',
  admin_order_payment: 'Payment notification',
  admin_order_cancelled: 'Cancellation alert',
  admin_low_stock: 'Low stock alert',
  admin_out_of_stock: 'Out of stock alert',
  admin_daily_summary: 'Daily summary',
};

const STATUS_STYLE: Record<MailLogEntry['status'], { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  sent: { label: 'Sent', cls: 'bg-emerald-50 text-emerald-800', icon: CheckCircle2 },
  failed: { label: 'Failed', cls: 'bg-rose-50 text-rose-800', icon: AlertTriangle },
  blocked: { label: 'Blocked', cls: 'bg-amber-50 text-amber-800', icon: Ban },
  skipped: { label: 'No address', cls: 'bg-slate-100 text-slate-700', icon: MinusCircle },
  disabled: { label: 'Not sent (off)', cls: 'bg-slate-100 text-slate-700', icon: MinusCircle },
  sending: { label: 'Sending', cls: 'bg-sky-50 text-sky-800', icon: Clock },
  pending: { label: 'Queued', cls: 'bg-sky-50 text-sky-800', icon: Clock },
};

/** Owner only: the optional daily summary switch and the email delivery log. */
export const EmailSettings: React.FC = () => {
  const { storeProfile, updateStoreProfile } = useApp();
  const [saving, setSaving] = useState(false);
  const log = useMailLog(true);
  const dailyOn = storeProfile.dailySummaryEmail === true;

  const toggleDaily = async () => {
    setSaving(true);
    await updateStoreProfile({ dailySummaryEmail: !dailyOn });
    setSaving(false);
  };

  return (
    <Card>
      <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-950 mb-1">
        <Mail className="w-4 h-4 text-emerald-700" /> Email notifications
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Customers get emails for registration, orders, payments, dispatch, delivery and cancellation. Staff with the matching
        permission get order, payment and stock alerts at the email on their account.
      </p>

      <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 mb-4">
        <div className="text-xs">
          <p className="font-bold text-slate-900 text-sm">Daily business summary</p>
          <p className="text-slate-500">Sent to you at 8:00 pm each day: orders, payments, sales, best sellers and low stock.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={dailyOn}
          aria-label="Daily business summary email"
          disabled={saving}
          onClick={toggleDaily}
          className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-60 ${dailyOn ? 'bg-emerald-600' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${dailyOn ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Delivery log (latest 50)</p>
      {log.loading ? (
        <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…</p>
      ) : log.error ? (
        <p className="text-xs text-rose-700">{log.error}</p>
      ) : log.data.length === 0 ? (
        <p className="text-xs text-slate-500">No emails yet. Entries appear here once the email service is deployed and something happens (a sign-up, an order).</p>
      ) : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {log.data.map(entry => {
            const st = STATUS_STYLE[entry.status] ?? STATUS_STYLE.pending;
            const Icon = st.icon;
            return (
              <li key={entry.id} className="p-3 text-xs bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">{TYPE_LABELS[entry.type] ?? entry.type}</span>
                  <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${st.cls}`}>
                    <Icon className="w-3 h-3" /> {st.label}
                  </span>
                </div>
                <p className="text-slate-600 truncate mt-0.5">
                  {entry.audience === 'admin' ? 'Staff' : 'Customer'} · {entry.to || 'no address'}
                  {entry.testRedirect && entry.deliveredTo ? ` → test inbox ${entry.deliveredTo}` : ''}
                </p>
                {entry.subject && <p className="text-slate-500 truncate">{entry.subject}</p>}
                <p className="text-slate-400 mt-0.5">
                  {formatDateTime(entry.sentAt || entry.createdAt)}
                  {entry.attempts > 1 ? ` · ${entry.attempts} attempts` : ''}
                </p>
                {entry.lastError && entry.status !== 'sent' && <p className="text-rose-700 mt-0.5">{entry.lastError}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};
