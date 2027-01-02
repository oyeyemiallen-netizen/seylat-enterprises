import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, MessagesSquare } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useApp } from '../../../context/AppContext';
import { db } from '../../../services/firebase';
import { messageAboutOrder, newSupportId, sendAsStaff, watchConversationsWith } from '../../../services/support';
import { Conversation, Order, SupportOrderRef } from '../../../types';
import { addressLine, formatDateTime, formatMoney, normalizeOrder, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../../utils/format';
import { quantityLabel } from '../../../utils/purchaseOptions';
import { AttachmentCard, Composer, MessageThread } from '../../support/MessageThread';

/** The order a customer is writing about, for whoever answers them. Customer care can open this order and no others. */
export const OrderGlance: React.FC<{ order: SupportOrderRef }> = ({ order: ref }) => {
  const { storeProfile } = useApp();
  const [order, setOrder] = useState<Order | null>(null);
  useEffect(() => {
    setOrder(null);
    return onSnapshot(doc(db, 'orders', ref.id), s => setOrder(s.exists() ? normalizeOrder(s.data(), s.id) : null), () => setOrder(null)); // delivered, and not theirs to open
  }, [ref.id]);
  if (!order) return <AttachmentCard order={ref} />;
  return (
    <details className="rounded-xl border border-emerald-200 text-xs">
      <summary className="cursor-pointer px-3 py-2 min-h-[40px] flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
        <strong className="font-mono text-slate-900">{order.orderNumber}</strong>
        <span className="font-semibold text-emerald-900">{ORDER_STATUS_LABELS[order.status]}</span>
        <span className="text-slate-600">{PAYMENT_STATUS_LABELS[order.paymentStatus]}</span>
        <span className="ml-auto font-bold tabular-nums">{formatMoney(order.total, storeProfile.currencySymbol)}</span>
      </summary>
      <div className="px-3 pb-2.5 space-y-1.5 max-h-44 overflow-y-auto text-slate-700">
        <ul className="divide-y divide-slate-100">
          {order.items.map((i, n) => <li key={n} className="py-1 flex justify-between gap-3"><span>{i.product.name}</span><span className="shrink-0 font-semibold">{quantityLabel(i)}</span></li>)}
        </ul>
        <p>Placed {formatDateTime(order.createdAt)}. Deliver to {addressLine(order.deliveryAddress)}.</p>
        {order.courier?.name && <p>Courier: {order.courier.name} {order.courier.phone}</p>}
      </div>
    </details>
  );
};

/** Messages with the customer about this order, on the order's own screen. Staff can write first. */
export const OrderChat: React.FC<{ order: Order }> = ({ order }) => {
  const { support, actor, can, runAction } = useApp();
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<Conversation | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  // Kept until the conversation exists, so sending twice can never start two.
  const newId = useRef(newSupportId());
  const allowed = support.side === 'staff' && can('orders') && !order.guestCustomer;

  useEffect(() => {
    if (!open || !allowed) return;
    setFailed(false);
    return watchConversationsWith(order.customerId, support.scope, all => {
      const mine = all.filter(c => c.order?.id === order.id);
      setChat(mine.find(c => c.status === 'open') ?? mine[0] ?? null);
    }, err => { console.error('Order messages', err); setFailed(true); });
  }, [open, allowed, order.customerId, order.id, support.scope]);

  if (!allowed) return null;
  const waiting = support.conversations.find(c => c.order?.id === order.id)?.staffUnread ?? 0;
  const first = order.customerName.split(' ')[0];

  const send = async (text: string) => {
    if (!actor) return false;
    const out = { messageId: newSupportId(), text };
    return Boolean(await runAction(() => (chat
      ? sendAsStaff(actor, chat, out, !chat.assignedTo, true)
      : messageAboutOrder(actor, order, newId.current, out)).then(() => true)));
  };

  return (
    <section className="rounded-2xl border border-slate-200 overflow-hidden">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full px-3.5 min-h-[46px] flex items-center gap-2 text-left text-xs font-bold text-slate-900 hover:bg-slate-50">
        <MessagesSquare className="w-4 h-4 text-emerald-700" /> Message {first} about this order
        {waiting > 0 && <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums">{waiting} new</span>}
        <ChevronDown className={`ml-auto w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-slate-200">
          {failed ? <p role="alert" className="p-4 text-xs text-rose-700">The messages could not be loaded. Check your connection and open this again.</p>
            : chat === undefined ? <p className="p-4 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
            : <>
              {chat ? <div className="max-h-72 overflow-y-auto bg-slate-100"><MessageThread conversation={chat} side="staff" /></div>
                : <p className="px-3.5 pt-3 text-xs text-slate-600">No messages about this order yet. {first} gets yours in the app and can answer there.</p>}
              <Composer placeholder={`Write to ${first}`} onSend={send} />
            </>}
        </div>
      )}
    </section>
  );
};
