import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Bike, MapPin, Phone, CheckCircle2, Circle, Store, XCircle, Receipt, Clock, Loader2, Headset } from 'lucide-react';
import {
  addressLine,
  formatDateTime,
  isOrderOpen,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  statusReachedAt,
} from '../../utils/format';
import { OrderPaymentPanel, OrderUpdates } from './OrderPaymentPanel';
import { ItemImage } from '../../components/ItemImage';
import { AlertsCard } from '../inbox/AlertsCard';
import { CancelRequestCard } from './CancelRequestCard';
import { orderRef } from '../../services/support';
import { itemLabel, lineValue } from '../../utils/purchaseOptions';
import { BANK_TRANSFER_CHARGE_LABEL } from '../../utils/transferCharge';
import { orderLevelLines, orderLineLabel, productDiscount } from '../../utils/discounts';

const STEP_HINTS: Record<string, string> = {
  awaiting_transport_fee: 'Order received. We are reviewing your address to add the transportation cost.',
  awaiting_payment: 'Your invoice is ready. Please pay using the payment instructions.',
  payment_verification: 'Payment details received. SEYLAT is verifying your payment.',
  payment_confirmed: 'Payment confirmed. Your order will be processed shortly.',
  processing: 'We are packing your items.',
  ready: 'Packed and waiting for a rider.',
  out_for_delivery: 'A rider is on the way to you.',
  delivered: 'Delivered. Enjoy!',
};

/**
 * Order tracking. Every step shown here comes from the order's status history in the database,
 * which only SEYLAT staff can change, so the customer sees exactly what the store has recorded.
 */
export const LiveTrackingView: React.FC = () => {
  const { orders, ordersLoaded, activeOrderId, setActiveOrderId, activeOrder, storeProfile, setActiveTab, currentUser, openAuth, openSupport, inbox } = useApp();

  // Updates about the order on screen count as read.
  const shownId = (orders.find(o => o.id === activeOrderId) ?? activeOrder ?? orders[0])?.id;
  const { notifications, markRead } = inbox;
  useEffect(() => {
    if (!shownId) return;
    const mark = () => { if (document.visibilityState === 'visible') markRead(notifications.filter(n => n.orderId === shownId && !n.read)); };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [shownId, notifications, markRead]);

  if (!currentUser) {
    return (
      <div className="p-8 text-center max-w-md mx-auto">
        <Store className="w-12 h-12 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">Log in to track your orders</h2>
        <button onClick={() => openAuth('login')} className="mt-4 px-5 py-3 bg-emerald-700 text-white text-xs font-bold rounded-xl">
          Log In
        </button>
      </div>
    );
  }

  if (!ordersLoaded) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading your orders…
      </div>
    );
  }

  const order = orders.find(o => o.id === activeOrderId) ?? activeOrder ?? orders[0];

  if (!order) {
    return (
      <div className="p-8 text-center max-w-md mx-auto">
        <Store className="w-12 h-12 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">No orders yet</h2>
        <p className="text-xs text-slate-500 mt-1">When you place an order you can follow it here.</p>
        <button onClick={() => setActiveTab('shop')} className="mt-4 px-5 py-3 bg-emerald-700 text-white text-xs font-bold rounded-xl">
          Start Shopping
        </button>
      </div>
    );
  }

  const cancelled = order.status === 'cancelled';
  const currentIndex = ORDER_STATUS_FLOW.indexOf(order.status);
  const openOrders = orders.filter(isOrderOpen);
  const switchable = openOrders.some(o => o.id === order.id) ? openOrders : [order, ...openOrders];

  return (
    <div className="min-h-full bg-slate-50 pb-12">
      {switchable.length > 1 && (
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-xs font-semibold text-slate-500 shrink-0">Orders:</span>
          {switchable.map(o => (
            <button
              key={o.id}
              onClick={() => setActiveOrderId(o.id)}
              className={`px-3 min-h-[36px] text-xs rounded-lg whitespace-nowrap font-medium transition-all ${
                o.id === order.id ? 'bg-emerald-800 text-white font-bold' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {o.orderNumber} · {ORDER_STATUS_LABELS[o.status]}
            </button>
          ))}
        </div>
      )}

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {/* Summary */}
        <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-800 to-emerald-950 text-white shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-300 font-semibold">Order {order.orderNumber}</p>
              <h1 className="text-xl font-bold font-display mt-0.5">{ORDER_STATUS_LABELS[order.status]}</h1>
              <p className="text-xs text-emerald-100/90 mt-1">
                {cancelled ? `Cancelled${order.cancellationReason ? `: ${order.cancellationReason}` : ''}` : STEP_HINTS[order.status]}
              </p>
            </div>
            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ring-1 shrink-0 ${ORDER_STATUS_STYLES[order.status]}`}>
              {ORDER_STATUS_LABELS[order.status]}
            </span>
          </div>
          {isOrderOpen(order) && ['processing', 'ready', 'out_for_delivery'].includes(order.status) && (
            <p className="mt-3 text-xs text-emerald-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Usual delivery time: {storeProfile.estimatedDeliveryMin}–{storeProfile.estimatedDeliveryMax} minutes after dispatch
            </p>
          )}
          <p className="mt-2 text-[11px] text-emerald-300">Placed {formatDateTime(order.createdAt)}</p>
        </div>

        {/* Steps */}
        <section className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-3">Progress</h2>
          {cancelled ? (
            <div className="flex items-start gap-3 text-sm">
              <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <div>
                <p className="font-bold text-rose-800">Order cancelled</p>
                <p className="text-xs text-slate-500">{formatDateTime(order.cancelledAt)}{order.cancellationReason ? ` · ${order.cancellationReason}` : ''}</p>
              </div>
            </div>
          ) : (
            <ol className="space-y-0">
              {ORDER_STATUS_FLOW.map((status, idx) => {
                const done = idx <= currentIndex;
                const at = statusReachedAt(order, status);
                return (
                  <li key={status} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      {done ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <Circle className="w-5 h-5 text-slate-300" />}
                      {idx < ORDER_STATUS_FLOW.length - 1 && <span className={`w-px flex-1 min-h-[18px] ${idx < currentIndex ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
                    </div>
                    <div className="pb-3">
                      <p className={`text-sm font-semibold ${done ? 'text-slate-900' : 'text-slate-400'}`}>{ORDER_STATUS_LABELS[status]}</p>
                      {done && at && <p className="text-[11px] text-slate-500">{formatDateTime(at)}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Rider */}
        {order.courier?.name && (
          <section className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Bike className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{order.courier.name}</p>
                <p className="text-[11px] text-slate-500 truncate">Your rider{order.courier.vehicle ? ` · ${order.courier.vehicle}` : ''}</p>
              </div>
            </div>
            {order.courier.phone && (
              <a href={`tel:${order.courier.phone}`} className="min-h-[40px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0">
                <Phone className="w-3.5 h-3.5" /> Call
              </a>
            )}
          </section>
        )}

        <OrderPaymentPanel order={order} />
        <OrderUpdates order={order} />
        <AlertsCard invite about="this order, payments and replies" />
        <button onClick={() => openSupport({ order: orderRef(order) })} className="w-full min-h-[46px] rounded-2xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-emerald-950 text-xs font-bold flex items-center justify-center gap-2">
          <Headset className="w-4 h-4 text-emerald-700" /> Ask customer care about this order
        </button>
        <CancelRequestCard key={order.id} order={order} />

        {/* Address */}
        <section className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs">
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-px" />
            <div>
              <p className="font-bold text-slate-900">{order.deliveryAddress.fullName} · {order.deliveryAddress.phone}</p>
              <p className="text-slate-600">
                {addressLine(order.deliveryAddress)}
              </p>
              {order.deliveryAddress.landmark && <p className="text-slate-500 mt-0.5">Landmark: {order.deliveryAddress.landmark}</p>}
              {order.deliveryAddress.deliveryNotes && <p className="text-slate-500 italic mt-0.5">"{order.deliveryAddress.deliveryNotes}"</p>}
            </div>
          </div>
        </section>

        {/* Items */}
        <section className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5" /> Items
          </h2>
          <div className="divide-y divide-slate-100 text-xs">
            {order.items.map((item, i) => {
              const value = lineValue(item);
              const off = order.items.findIndex(x => x.product.id === item.product.id) === i ? productDiscount(order, item.product.id) : 0;
              return (
                <div key={i} className="py-2 flex items-center gap-3">
                  <ItemImage product={item.product} className="w-10 h-10" />
                  <span className="flex-1 min-w-0 text-slate-800">{itemLabel(item)}</span>
                  {off > 0 ? (
                    <span className="tabular-nums text-right shrink-0">
                      <span className="line-through text-slate-400 mr-1.5" aria-label="Original price">{storeProfile.currencySymbol}{value.toLocaleString()}</span>
                      <span className="text-emerald-700 mr-1.5">−{storeProfile.currencySymbol}{off.toLocaleString()}</span>
                      <span className="font-semibold">{storeProfile.currencySymbol}{(value - off).toLocaleString()}</span>
                    </span>
                  ) : (
                    <span className="tabular-nums font-semibold">{storeProfile.currencySymbol}{value.toLocaleString()}</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-200 space-y-1 text-xs text-slate-600">
            <div className="flex justify-between"><span>Product Subtotal</span><span className="tabular-nums">{storeProfile.currencySymbol}{order.subtotal.toLocaleString()}</span></div>
            {order.discount > 0 && (() => {
              const orderLines = orderLevelLines(order);
              const productOff = order.discount - orderLines.reduce((s, l) => s + l.amount, 0);
              return (
                <>
                  {productOff > 0 && <div className="flex justify-between text-emerald-700 font-semibold"><span>Product discounts</span><span className="tabular-nums">−{storeProfile.currencySymbol}{productOff.toLocaleString()}</span></div>}
                  {orderLines.map((l, k) => (
                    <div key={k} className="flex justify-between text-emerald-700 font-semibold"><span>{orderLineLabel(l, storeProfile.currencySymbol, true)}</span><span className="tabular-nums">−{storeProfile.currencySymbol}{l.amount.toLocaleString()}</span></div>
                  ))}
                </>
              );
            })()}
            <div className="flex justify-between"><span>Delivery Fee</span><span className="tabular-nums">{order.status === 'awaiting_transport_fee' ? 'Being calculated' : `${storeProfile.currencySymbol}${order.deliveryFee.toLocaleString()}`}</span></div>
            {(order.charges ?? []).map(c => <div key={c.id} className="flex justify-between"><span>{c.label}</span><span className="tabular-nums">{storeProfile.currencySymbol}{c.amount.toLocaleString()}</span></div>)}
            {(order.bankTransferCharge ?? 0) > 0 && <div className="flex justify-between"><span>{BANK_TRANSFER_CHARGE_LABEL}</span><span className="tabular-nums">{storeProfile.currencySymbol}{order.bankTransferCharge!.toLocaleString()}</span></div>}
            {order.tip > 0 && <div className="flex justify-between"><span>Rider tip</span><span className="tabular-nums">{storeProfile.currencySymbol}{order.tip.toLocaleString()}</span></div>}
            <div className="flex justify-between font-extrabold text-sm text-slate-950 pt-1"><span>Grand Total</span><span className="tabular-nums">{storeProfile.currencySymbol}{order.total.toLocaleString()}</span></div>
            {(order.editCount ?? 0) > 0 && <p className="text-[11px] text-slate-500 pt-1">Updated by Seylat Enterprises on {new Date(order.lastEditAt ?? order.updatedAt ?? '').toLocaleString()}.</p>}
            {(order.amountReceived ?? 0) > order.total && order.status !== 'cancelled' && <p className="text-[11px] font-semibold text-violet-800">{storeProfile.currencySymbol}{((order.amountReceived ?? 0) - order.total).toLocaleString()} is due back to you after the update.</p>}
          </div>
        </section>
      </div>
    </div>
  );
};
