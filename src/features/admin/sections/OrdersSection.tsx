import React, { useMemo, useState } from 'react';
import { ShoppingBag, Check, X, ChevronRight, Bike, Phone, MapPin, Wallet, AlertTriangle, Loader2, Download, FileText, ReceiptText, Truck, BadgePercent, PencilLine, Plus, History, Lock } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Order, OrderStatus } from '../../../types';
import {
  addressLine,
  downloadCsv,
  normalizePhone,
  formatDateTime,
  formatMoney,
  isOrderOpen,
  amountReceived,
  FULFILMENT_FLOW,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  outstandingBalance,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_STYLES,
  toTime,
} from '../../../utils/format';
import * as ops from '../../../services/operations';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader, StatusBadge } from './ui';
import { OrderDocumentModal } from '../../orders/OrderDocumentModal';
import { canShowInvoice, canShowReceipt, OrderDocumentKind } from '../../orders/orderDocument';
import { OrderDiscountEditor } from './OrderDiscountEditor';
import { ConfirmPaymentButton, PaymentConfirmedLabel } from './ConfirmPaymentButton';
import { OrderChat } from './OrderChat';
import { formatUnits, itemCount, itemLabel, lineValue, portionOf, quantityLabel } from '../../../utils/purchaseOptions';
import { BANK_TRANSFER_CHARGE_LABEL } from '../../../utils/transferCharge';
import { discountEditable, orderLevelLines, orderLineLabel, originalOrderAmount, productDiscount } from '../../../utils/discounts';
import { checkOrder } from '../../../utils/orderCheck';
import { performedBy } from '../../../utils/delegation';
import { OrderEditor } from './OrderEditor';
import { useOrderEdits } from './useAdminData';
import { OrderEditRecord, OrderSnapshot } from '../../../types';

export const orderEditable = (o: Order) => o.status !== 'cancelled' && o.paymentStatus !== 'refunded';

export type OrderView = 'pending' | 'active' | 'delivered' | 'cancelled' | 'all';

const VIEW_TITLES: Record<OrderView, { title: string; subtitle: string }> = {
  pending: { title: 'New orders', subtitle: 'Review each delivery address and enter the transportation cost. That issues the invoice and reserves the items.' },
  active: { title: 'Active orders', subtitle: 'Orders waiting for payment, being verified, processed or delivered.' },
  delivered: { title: 'Delivered orders', subtitle: 'Completed orders. Search by order number, customer or phone.' },
  cancelled: { title: 'Cancelled orders', subtitle: 'Rejected or cancelled orders and their reasons.' },
  all: { title: 'All orders', subtitle: 'Every order in the store.' },
};

const matchesView = (o: Order, view: OrderView) =>
  view === 'all' ||
  (view === 'pending' && o.status === 'awaiting_transport_fee') ||
  (view === 'active' && isOrderOpen(o) && o.status !== 'awaiting_transport_fee') ||
  (view === 'delivered' && o.status === 'delivered') ||
  (view === 'cancelled' && o.status === 'cancelled');

export const OrdersSection: React.FC<{ view: OrderView; openOrderId: string | null; setOpenOrderId: (id: string | null) => void }> = ({
  view,
  openOrderId,
  setOpenOrderId,
}) => {
  const { orders, storeProfile, may, ordersLoaded, stats } = useApp();
  const sym = storeProfile.currencySymbol;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'any'>('any');
  const [period, setPeriod] = useState<'any' | 'today' | '7' | '30'>('any');
  const [creating, setCreating] = useState(false);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const since = period === 'any' ? 0 : period === 'today' ? new Date().setHours(0, 0, 0, 0) : Date.now() - Number(period) * 864e5;
    return orders.filter(o =>
      matchesView(o, view) &&
      (statusFilter === 'any' || o.status === statusFilter) &&
      toTime(o.createdAt) >= since &&
      (!q || [o.orderNumber, o.customerName, o.customerPhone, o.deliveryAddress.street, o.customerEmail, o.deliveryAddress.landmark].some(v => v?.toLowerCase().includes(q)))
    );
  }, [orders, view, search, statusFilter, period]);

  const openOrder = orders.find(o => o.id === openOrderId) ?? null;
  const { title, subtitle } = VIEW_TITLES[view];

  const exportCsv = () =>
    downloadCsv(`seylat-${view}-orders.csv`, [
      ['Order', 'Date', 'Customer', 'Phone', 'Email', 'Delivery address', 'Landmark', 'Instructions', 'Status', 'Payment', 'Payment status', 'Items', 'Products', 'Transport', 'Bank transfer charge', 'Tip', 'Original amount', 'Discount', 'Total', 'Quantities ordered'],
      ...list.map(o => [o.orderNumber, formatDateTime(o.createdAt), o.customerName, o.customerPhone, o.customerEmail ?? '', addressLine(o.deliveryAddress), o.deliveryAddress.landmark ?? '', o.deliveryAddress.deliveryNotes ?? '', ORDER_STATUS_LABELS[o.status], PAYMENT_METHOD_LABELS[o.paymentMethod], PAYMENT_STATUS_LABELS[o.paymentStatus], itemCount(o.items), o.subtotal, o.deliveryFee, o.bankTransferCharge ?? 0, o.tip, originalOrderAmount(o), o.discount, o.total, o.items.map(itemLabel).join('; ')]),
    ]);

  return (
    <div>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            {may('orders.edit') && <Btn small tone="primary" onClick={() => setCreating(true)}><Plus className="w-3.5 h-3.5" /> Create New Order</Btn>}
            <Btn small onClick={exportCsv} disabled={!list.length}><Download className="w-3.5 h-3.5" /> Export CSV</Btn>
          </div>
        }
      />

      <div className="flex flex-col sm:flex-row flex-wrap gap-2 mb-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search order no., customer or phone" />
        {(view === 'all' || view === 'active') && (
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as OrderStatus | 'any')} className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white" aria-label="Filter by status">
            <option value="any">Any status</option>
            {[...ORDER_STATUS_FLOW, 'cancelled' as const].map(s => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
          </select>
        )}
        <select value={period} onChange={e => setPeriod(e.target.value as typeof period)} className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white" aria-label="Filter by date">
          <option value="any">Any date</option>
          <option value="today">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>

      {view === 'all' && !stats.unlocked && (
        <p className="mb-3 text-xs text-slate-500 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 shrink-0" /> Delivered orders are not listed while Sales Statistics is locked.</p>
      )}

      <Card>
        {!ordersLoaded ? (
          <p className="text-xs text-slate-500 flex items-center gap-1.5 py-6 justify-center"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading orders…</p>
        ) : list.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No orders here" text={search ? 'Nothing matches your search.' : undefined} />
        ) : (
          <div className="divide-y divide-slate-100 -my-2">
            {list.map(o => (
              <button key={o.id} onClick={() => setOpenOrderId(o.id)} className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 rounded-lg px-1">
                <div className="flex-1 min-w-0 grid sm:grid-cols-4 gap-x-3 gap-y-0.5 items-center">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold font-mono text-slate-900">{o.orderNumber}{o.source === 'admin' && <span className="ml-1.5 font-sans text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800">By staff</span>}{(o.editCount ?? 0) > 0 && <span className="ml-1 font-sans text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">Edited</span>}</p>
                    <p className="text-[11px] text-slate-500">{formatDateTime(o.createdAt)}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">{o.customerName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{o.customerPhone}</p>
                  </div>
                  <p className="text-xs text-slate-600">{formatUnits(itemCount(o.items))} {itemCount(o.items) <= 1 ? 'item' : 'items'} · <span className="font-bold text-slate-900 tabular-nums">{formatMoney(o.total, sym)}</span></p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <StatusBadge status={o.status} />
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${PAYMENT_STATUS_STYLES[o.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[o.paymentStatus]}</span>
                    {asksToCancel(o) && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">Asks to cancel</span>}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </Card>

      {openOrder && <OrderDetail order={openOrder} onClose={() => setOpenOrderId(null)} />}
      {creating && <OrderEditor mode="create" onClose={() => setCreating(false)} onCreated={id => setOpenOrderId(id)} />}
    </div>
  );
};

/** One order with every action staff can take on it. */
export const OrderDetail: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
  const { storeProfile, actor, runAction, allProducts, mergedProducts, can, may } = useApp();
  // Each step is allowed on its own, through normal permissions or temporary Acting Admin access.
  const canAccept = may('orders.accept');
  const canCancel = may('orders.cancel');
  const canAssign = may('orders.assign');
  const canMoveTo = (s: OrderStatus) => may(s === 'delivered' ? 'delivery.confirm' : s === 'out_for_delivery' ? 'delivery.progress' : 'orders.status');
  const sym = storeProfile.currencySymbol;
  const [busy, setBusy] = useState<string | null>(null);
  const [discounting, setDiscounting] = useState(false);
  const [editingOrder, setEditingOrder] = useState(false);
  const canEdit = may('orders.edit') && orderEditable(order);
  const edits = useOrderEdits(may('orders.view'), order.id);
  const canDiscount = may('products.discount') && discountEditable(order);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [answer, setAnswer] = useState('');
  const [restore, setRestore] = useState(true);
  const [fee, setFee] = useState(order.status === 'awaiting_transport_fee' ? '' : String(order.deliveryFee));
  const [openDoc, setOpenDoc] = useState<OrderDocumentKind | null>(null);
  const [courierName, setCourierName] = useState(order.courier?.name ?? '');
  const [courierPhone, setCourierPhone] = useState(order.courier?.phone ?? '');
  const [courierVehicle, setCourierVehicle] = useState(order.courier?.vehicle ?? '');

  const run = async (key: string, fn: () => Promise<unknown>, success: string) => {
    if (!actor) return;
    setBusy(key);
    await runAction(fn, success);
    setBusy(null);
  };

  // Fulfilment and delivery only, and only after the payment is confirmed in full.
  const idx = FULFILMENT_FLOW.indexOf(order.status);
  const next = order.paymentStatus === 'paid' && idx >= 0 && idx < FULFILMENT_FLOW.length - 1 ? FULFILMENT_FLOW[idx + 1] : null;
  const feeEditable = (order.status === 'awaiting_transport_fee' || order.status === 'awaiting_payment') && ['pending', 'rejected'].includes(order.paymentStatus);
  const feeValue = Number(fee);
  const feeValid = fee.trim() !== '' && Number.isFinite(feeValue) && feeValue >= 0;
  void ORDER_STATUS_FLOW;

  // Prices that differ from today's catalogue (expected after a price change; worth a look otherwise).
  const priceNotes = order.items
    .map(i => ({ item: i, live: allProducts.find(p => p.id === i.product.id) }))
    .filter(({ item, live }) => live && live.price !== item.product.price);

  // Stock check before the items are reserved (when the transport fee is first set).
  const shortages = order.status === 'awaiting_transport_fee' && !order.stockDeducted
    ? order.items.filter(i => {
        const live = [...allProducts, ...mergedProducts].find(p => p.id === i.product.id);
        // Full, half and quarter lines of a product share its stock.
        const needed = order.items.reduce((s, x) => (x.product.id === i.product.id ? s + x.quantity : s), 0);
        return !live || live.stockCount < needed;
      })
    : [];

  // Prices, names and amounts that differ from the shop. Staff must agree to them before the invoice goes out.
  const check = order.status === 'awaiting_transport_fee' && !order.stockDeducted
    ? checkOrder(order, [...allProducts, ...mergedProducts])
    : { invalid: [], review: [] };
  const [agreedTo, setAgreedTo] = useState('');
  const agreed = check.review.length === 0 || agreedTo === check.review.join('|');

  return (
    <Modal title={`Order ${order.orderNumber}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          <span className="text-xs text-slate-500">Placed {formatDateTime(order.createdAt)}</span>
          {order.stockDeducted && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800">Stock deducted</span>}
          {order.stockRestored && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">Stock restored</span>}
          {order.source === 'admin' && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800">Created by {order.createdByStaff?.name ?? 'staff'}{order.guestCustomer ? ' · customer without account' : ''}</span>}
          {(order.editCount ?? 0) > 0 && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">Edited {order.editCount}× · last by {order.lastEditByName} · {formatDateTime(order.lastEditAt)}</span>}
          {canEdit && <Btn small tone="primary" className="ml-auto" onClick={() => setEditingOrder(true)}><PencilLine className="w-3.5 h-3.5" /> Edit Order</Btn>}
        </div>

        {asksToCancel(order) && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-300 text-xs text-rose-950 space-y-2">
            <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {order.customerName} asks to cancel this order</p>
            <p>“{order.cancelRequest!.reason}” · {formatDateTime(order.cancelRequest!.at)}</p>
            {canCancel && !cancelling && (
              <>
                <input value={answer} onChange={e => setAnswer(e.target.value)} maxLength={300} placeholder="Message to the customer if you keep the order (optional)" aria-label="Message to the customer if you keep the order" className="w-full p-2.5 text-sm border border-rose-200 rounded-xl bg-white" />
                <div className="flex flex-wrap gap-2">
                  <Btn small tone="danger" disabled={busy !== null} onClick={() => { setReason('Cancelled at your request'); setCancelling(true); }}>Cancel the order</Btn>
                  <Btn small disabled={busy !== null} onClick={() => run('decline', () => ops.declineCancelRequest(order, answer, actor!), 'The order continues; the customer has been told')}>
                    {busy === 'decline' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Keep the order
                  </Btn>
                </div>
              </>
            )}
          </div>
        )}

        <PaymentConfirmedLabel order={order} />
        <ConfirmPaymentButton order={order} />
        <OrderChat order={order} />

        {canAccept && feeEditable && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
            <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5"><Truck className="w-4 h-4" /> {order.status === 'awaiting_transport_fee' ? 'Review the address and enter the transportation cost' : 'Correct the transportation cost (no payment received yet)'}</p>
            {shortages.length > 0 && (
              <p className="text-xs text-rose-800 flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> Not enough stock for: {shortages.map(s => s.product.name).join(', ')}. Restock first or cancel the order.</p>
            )}
            {check.invalid.length > 0 && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> This order cannot be invoiced</p>
                {check.invalid.map(t => <p key={t}>{t}</p>)}
                <p>It did not come from a normal checkout. Reject it, or correct it with Edit Order.</p>
              </div>
            )}
            {check.review.length > 0 && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> This order is different from your shop</p>
                <ul className="list-disc pl-5 space-y-0.5">{check.review.map(t => <li key={t}>{t}</li>)}</ul>
                <p>This is normal if you changed the product after the order, or agreed a special price. If not, reject the order.</p>
                <label className="flex items-start gap-2 font-semibold pt-1">
                  <input type="checkbox" checked={agreed} onChange={e => setAgreedTo(e.target.checked ? check.review.join('|') : '')} className="mt-0.5" />
                  <span>I have checked this. Send the invoice as ordered.</span>
                </label>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs">
                <span className="block font-semibold text-slate-700 mb-1">Transportation cost ({sym})</span>
                <input type="number" min={0} value={fee} onChange={e => setFee(e.target.value)} placeholder="e.g. 1500" className="w-36 p-2.5 border border-amber-300 rounded-xl bg-white tabular-nums" aria-label="Transportation cost" />
              </label>
              <div className="text-xs text-slate-700 pb-2">
                Products {formatMoney(order.subtotal, sym)}{order.tip > 0 ? ` + tip ${formatMoney(order.tip, sym)}` : ''}{order.discount > 0 ? ` − discount ${formatMoney(order.discount, sym)}` : ''} + transport {formatMoney(feeValid ? feeValue : 0, sym)} = <strong className="text-emerald-900">{formatMoney(order.subtotal + order.tip - order.discount + (feeValid ? feeValue : 0), sym)}</strong>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn tone="primary" disabled={busy !== null || !feeValid || shortages.length > 0 || check.invalid.length > 0 || !agreed} onClick={() => run('fee', () => ops.setTransportFee(order.id, feeValue, actor!, check.review), order.status === 'awaiting_transport_fee' ? `Invoice issued for ${order.orderNumber}; the customer can now pay` : 'Transportation cost updated; the invoice shows the new total')}>
                {busy === 'fee' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {order.status === 'awaiting_transport_fee' ? 'Save & send invoice' : 'Update invoice'}
              </Btn>
              {canCancel && order.status === 'awaiting_transport_fee' && (
                <Btn tone="secondary" disabled={busy !== null} onClick={() => setCancelling(true)}><X className="w-4 h-4" /> Reject order</Btn>
              )}
            </div>
          </div>
        )}

        {(canCancel || canMoveTo('processing')) && PRE_PAYMENT.includes(order.status) && order.status !== 'awaiting_transport_fee' && (
          <p className="text-xs p-3 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950">
            Processing and delivery start after the payment is confirmed (CONFIRM PAYMENT above, by staff allowed to confirm payments).
            {canCancel && <button className="ml-2 underline font-semibold" onClick={() => setCancelling(true)}>Cancel order</button>}
          </p>
        )}

        {next && (canCancel || FULFILMENT_FLOW.slice(idx + 1).some(canMoveTo)) && (
          <div className="flex flex-wrap gap-2">
            {canMoveTo(next) && <Btn tone="primary" disabled={busy !== null} onClick={() => run('advance', () => ops.advanceOrder(order, next, actor!), `Order moved to ${ORDER_STATUS_LABELS[next]}`)}>
              {busy === 'advance' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />} Mark as {ORDER_STATUS_LABELS[next]}
            </Btn>}
            {next !== 'delivered' && FULFILMENT_FLOW.slice(idx + 2).filter(canMoveTo).map(s => (
              <Btn key={s} small tone="ghost" disabled={busy !== null} onClick={() => run('advance', () => ops.advanceOrder(order, s, actor!), `Order moved to ${ORDER_STATUS_LABELS[s]}`)}>
                Skip to {ORDER_STATUS_LABELS[s]}
              </Btn>
            ))}
            {canCancel && <Btn tone="ghost" disabled={busy !== null} onClick={() => setCancelling(true)}>Cancel order</Btn>}
          </div>
        )}

        {cancelling && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
            <label className="block text-xs font-bold text-rose-900" htmlFor="cancel-reason">Reason (shown to the customer)</label>
            <input id="cancel-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Item out of stock, address outside delivery area" className="w-full p-2.5 text-sm border border-rose-200 rounded-xl bg-white" />
            {order.stockDeducted && !order.stockRestored && (
              <label className="flex items-center gap-2 text-xs text-rose-900">
                <input type="checkbox" checked={restore} onChange={e => setRestore(e.target.checked)} />
                Put the {formatUnits(order.items.reduce((s, i) => s + i.quantity, 0))} units back into stock (untick if the goods left the shop)
              </label>
            )}
            <div className="flex gap-2">
              <Btn tone="danger" small disabled={busy !== null || reason.trim().length < 3} onClick={async () => {
                await run('cancel', () => ops.cancelOrder(order.id, reason.trim(), restore, actor!), `Order ${order.orderNumber} cancelled`);
                setCancelling(false);
              }}>
                {busy === 'cancel' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Confirm cancellation
              </Btn>
              <Btn tone="ghost" small onClick={() => setCancelling(false)}>Keep order</Btn>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
            <p className="font-bold text-slate-900 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-emerald-700" /> Customer {order.guestCustomer ? '(no account)' : '(registered account)'}</p>
            <p className="font-semibold text-slate-900">{order.customerName}</p>
            <p><a className="text-emerald-800 font-semibold" href={`tel:${order.customerPhone}`}>{order.customerPhone}</a></p>
            {order.customerEmail ? <p className="break-all"><a className="text-emerald-800" href={`mailto:${order.customerEmail}`}>{order.customerEmail}</a></p> : <p className="text-slate-400">No email on the account</p>}
            <p className="font-bold text-slate-900 flex items-center gap-1.5 pt-2 border-t border-slate-200"><MapPin className="w-3.5 h-3.5 text-emerald-700" /> Deliver to</p>
            <p className="text-slate-800">{addressLine(order.deliveryAddress)}</p>
            {order.deliveryAddress.landmark && <p className="text-slate-600"><span className="font-semibold">Landmark:</span> {order.deliveryAddress.landmark}</p>}
            {order.deliveryAddress.deliveryNotes && <p className="text-slate-600"><span className="font-semibold">Instructions:</span> {order.deliveryAddress.deliveryNotes}</p>}
            {order.deliveryAddress.phone && normalizePhone(order.deliveryAddress.phone) !== normalizePhone(order.customerPhone) && (
              <p className="text-slate-500">Contact on delivery: {order.deliveryAddress.fullName} · <a className="text-emerald-800 font-semibold" href={`tel:${order.deliveryAddress.phone}`}>{order.deliveryAddress.phone}</a></p>
            )}
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
            <p className="font-bold text-slate-900 flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5 text-emerald-700" /> Payment</p>
            <p>{PAYMENT_METHOD_LABELS[order.paymentMethod]} · <span className={`font-bold px-1.5 py-0.5 rounded ${PAYMENT_STATUS_STYLES[order.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</span></p>
            <p className="text-slate-600">Received (verified): <strong className="tabular-nums">{formatMoney(amountReceived(order), sym)}</strong> · Outstanding: <strong className="tabular-nums">{formatMoney(outstandingBalance(order), sym)}</strong></p>
            {amountReceived(order) > order.total && order.status !== 'cancelled' && <p className="font-bold text-violet-800">Refundable difference after edit: {formatMoney(amountReceived(order) - order.total, sym)}</p>}
            {order.paymentSubmission && <p className="text-slate-500">Customer says: {PAYMENT_METHOD_LABELS[order.paymentSubmission.method]}, ref {order.paymentSubmission.reference}{order.paymentSubmission.evidenceId ? ' (evidence uploaded)' : ''}</p>}
            {order.paymentReference && order.paymentStatus === 'paid' && <p className="text-slate-500">Confirmed ref {order.paymentReference} by {order.paymentConfirmedByName} · {formatDateTime(order.paymentConfirmedAt)}</p>}
            <p className="text-[11px] text-slate-500">Confirm with the CONFIRM PAYMENT button above (staff with Payments access), or reject in Sales & Reports › Payments.</p>
            <div className="flex flex-wrap gap-2">
              {canShowInvoice(order) && <Btn small onClick={() => setOpenDoc('invoice')}><FileText className="w-3.5 h-3.5" /> Invoice</Btn>}
              {canShowReceipt(order) && <Btn small onClick={() => setOpenDoc('receipt')}><ReceiptText className="w-3.5 h-3.5" /> Receipt</Btn>}
            </div>
          </div>
        </div>

        {canAssign && order.status !== 'cancelled' && order.status !== 'delivered' && order.paymentStatus === 'paid' && (
          <div className="p-3 rounded-2xl border border-slate-200 text-xs space-y-2">
            <p className="font-bold text-slate-900 flex items-center gap-1.5"><Bike className="w-3.5 h-3.5 text-emerald-700" /> Courier {order.courier?.name ? `· ${order.courier.name}` : '(not assigned)'}</p>
            <div className="grid sm:grid-cols-3 gap-2">
              <input value={courierName} onChange={e => setCourierName(e.target.value)} placeholder="Rider name" className="p-2.5 border border-slate-200 rounded-xl" aria-label="Rider name" />
              <input value={courierPhone} onChange={e => setCourierPhone(e.target.value)} placeholder="Rider phone" type="tel" className="p-2.5 border border-slate-200 rounded-xl" aria-label="Rider phone" />
              <input value={courierVehicle} onChange={e => setCourierVehicle(e.target.value)} placeholder="Bike / plate (optional)" className="p-2.5 border border-slate-200 rounded-xl" aria-label="Vehicle" />
            </div>
            <Btn small tone="primary" disabled={busy !== null || courierName.trim().length < 2} onClick={() => run('courier', () => ops.assignCourier(order, { name: courierName, phone: courierPhone, vehicle: courierVehicle }, actor!), 'Courier assigned; the customer can see it now')}>
              {order.courier?.name ? 'Update courier' : 'Assign courier'}
            </Btn>
          </div>
        )}
        {(!canAssign || order.status === 'delivered') && order.courier?.name && (
          <p className="text-xs text-slate-600 flex items-center gap-1.5"><Bike className="w-3.5 h-3.5" /> {order.courier.name} <Phone className="w-3 h-3 ml-2" /> {order.courier.phone}</p>
        )}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <p className="text-xs font-bold text-slate-900">Items (prices as ordered)</p>
            {canDiscount && (
              <Btn small tone={order.discount > 0 ? 'secondary' : 'primary'} onClick={() => setDiscounting(true)}>
                <BadgePercent className="w-3.5 h-3.5" /> {order.discount > 0 ? 'Change discount' : 'Apply discount'}
              </Btn>
            )}
          </div>
          <div className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-2xl px-3">
            {order.items.map((i, k) => {
              const value = lineValue(i);
              // Product discounts are shown on the product's first line.
              const off = order.items.findIndex(x => x.product.id === i.product.id) === k ? productDiscount(order, i.product.id) : 0;
              return (
                <div key={k} className="py-2 flex justify-between gap-3">
                  <span>{itemLabel(i)} <span className="text-slate-500">@ {formatMoney(i.product.price, sym)}{portionOf(i) !== 'full' ? ` per ${(i.product.unit || 'unit').toLowerCase()}` : ''}</span>{i.listPrice !== undefined && i.listPrice !== i.product.price ? <span className="text-amber-800"> (special price; SP {formatMoney(i.listPrice, sym)})</span> : null}{i.overrideNote ? <span className="block text-[10px] text-amber-800">{i.overrideNote}</span> : null}{i.specialInstructions ? <em className="text-slate-500"> — {i.specialInstructions}</em> : null}</span>
                  {off > 0 ? (
                    <span className="tabular-nums shrink-0 text-right">
                      <span className="line-through text-slate-400 mr-1.5">{formatMoney(value, sym)}</span>
                      <span className="text-rose-700 mr-1.5">−{formatMoney(off, sym)}</span>
                      <strong>{formatMoney(value - off, sym)}</strong>
                    </span>
                  ) : (
                    <span className="tabular-nums font-semibold shrink-0">{formatMoney(value, sym)}</span>
                  )}
                </div>
              );
            })}
            <div className="py-2 space-y-0.5 text-slate-600">
              <div className="flex justify-between"><span>Product Subtotal</span><span className="tabular-nums">{formatMoney(order.subtotal, sym)}</span></div>
              {order.discount > 0 && (
                <>
                  {order.discount - orderLevelLines(order).reduce((s, l) => s + l.amount, 0) > 0 && (
                    <div className="flex justify-between text-rose-700"><span>Product discounts</span><span className="tabular-nums">−{formatMoney(order.discount - orderLevelLines(order).reduce((s, l) => s + l.amount, 0), sym)}</span></div>
                  )}
                  {orderLevelLines(order).map((l, k) => (
                    <div key={k} className="flex justify-between text-rose-700"><span>{orderLineLabel(l, sym)}</span><span className="tabular-nums">−{formatMoney(l.amount, sym)}</span></div>
                  ))}
                </>
              )}
              <div className="flex justify-between"><span>Delivery Fee</span><span className="tabular-nums">{order.status === 'awaiting_transport_fee' ? 'Not set yet' : formatMoney(order.deliveryFee, sym)}</span></div>
              {(order.charges ?? []).map(c => <div key={c.id} className="flex justify-between"><span>{c.label}</span><span className="tabular-nums">{formatMoney(c.amount, sym)}</span></div>)}
              {(order.bankTransferCharge ?? 0) > 0 && <div className="flex justify-between"><span>{BANK_TRANSFER_CHARGE_LABEL}</span><span className="tabular-nums">{formatMoney(order.bankTransferCharge!, sym)}</span></div>}
              {order.tip > 0 && <div className="flex justify-between"><span>Tip</span><span className="tabular-nums">{formatMoney(order.tip, sym)}</span></div>}
              <div className="flex justify-between font-extrabold text-slate-900 text-sm"><span>Grand Total</span><span className="tabular-nums">{formatMoney(order.total, sym)}</span></div>
            </div>
          </div>
          {order.discount > 0 && (
            <p className="text-[11px] text-slate-500 mt-1.5">
              Original amount {formatMoney(originalOrderAmount(order), sym)}, discount {formatMoney(order.discount, sym)}, final amount payable {formatMoney(order.total, sym)}.
              {order.discountUpdatedByName ? ` Discount set by ${order.discountUpdatedByName} · ${formatDateTime(order.discountUpdatedAt)}.` : (order.discountLines ?? []).some(l => l.source === 'customer') ? ' Account discount applied automatically.' : ''}
            </p>
          )}
          {priceNotes.length > 0 && (
            <p className="text-[11px] text-slate-500 mt-1.5">
              Current catalogue price differs for: {priceNotes.map(({ item, live }) => `${item.product.name} (ordered at ${formatMoney(item.product.price, sym)}, now ${formatMoney(live!.price, sym)})`).join('; ')}.
            </p>
          )}
        </div>

        {edits.data.length > 0 && <OrderChangeHistory edits={edits.data} sym={sym} />}

        <div>
          <p className="text-xs font-bold text-slate-900 mb-1.5">Timeline</p>
          <ol className="text-xs space-y-1.5">
            {order.statusHistory.map((h, k) => (
              <li key={k} className="flex flex-wrap gap-x-2">
                <span className="font-semibold w-32">{ORDER_STATUS_LABELS[h.status] ?? h.status}</span>
                <span className="text-slate-500">{formatDateTime(h.at)}</span>
                {h.byName && <span className="text-slate-500">by {performedBy(h.byName, h.byRole)}</span>}
                {h.note && <span className="text-slate-400 italic">· {h.note}</span>}
              </li>
            ))}
            {order.statusHistory.length === 0 && <li className="text-slate-500">No history recorded (older order).</li>}
          </ol>
        </div>
      </div>
      {openDoc && <OrderDocumentModal order={order} kind={openDoc} onClose={() => setOpenDoc(null)} />}
      {discounting && <OrderDiscountEditor order={order} onClose={() => setDiscounting(false)} />}
      {editingOrder && <OrderEditor mode="edit" order={order} onClose={() => setEditingOrder(false)} />}
    </Modal>
  );
};

const asksToCancel = (o: Order) => o.cancelRequest?.status === 'asked' && o.status !== 'cancelled' && o.status !== 'delivered';

const PRE_PAYMENT = ['awaiting_transport_fee', 'awaiting_payment', 'payment_verification'];

/** Every staff creation or edit of the order, with the order before and after. */
const OrderChangeHistory: React.FC<{ edits: OrderEditRecord[]; sym: string }> = ({ edits, sym }) => (
  <div>
    <p className="text-xs font-bold text-slate-900 mb-1.5 flex items-center gap-1.5"><History className="w-3.5 h-3.5 text-emerald-700" /> Change history (staff only)</p>
    <ol className="space-y-2">
      {[...edits].reverse().map(e => (
        <li key={e.id} className="p-2.5 rounded-xl border border-slate-200 text-[11px] space-y-1">
          <p className="font-semibold text-slate-900">{e.kind === 'created' ? 'Order created' : 'Order edited'} by {performedBy(e.byName, e.byRole)} · {formatDateTime(e.at)}</p>
          {e.reason && <p className="text-slate-600">Reason: {e.reason}</p>}
          {e.before ? <SnapshotDiff before={e.before} after={e.after} sym={sym} /> : <p className="text-slate-600">{e.after.items.map(i => `${snapLabel(i)} @ ${formatMoney(i.price, sym)}`).join(', ')} · total {formatMoney(e.after.total, sym)}</p>}
          {e.stockChanges.length > 0 && <p className="text-slate-500">Stock: {e.stockChanges.map(s => `${s.productName} ${s.delta > 0 ? '+' : ''}${formatUnits(s.delta)}`).join(', ')}</p>}
          {e.overrides.length > 0 && <p className="text-amber-800">Limits overridden: {e.overrides.join('; ')}</p>}
          {(e.balanceDue > 0 && e.amountReceived > 0) && <p className="text-amber-800">Paid {formatMoney(e.amountReceived, sym)}; balance {formatMoney(e.balanceDue, sym)}</p>}
          {e.refundDue > 0 && <p className="text-violet-800">Paid {formatMoney(e.amountReceived, sym)}; refundable {formatMoney(e.refundDue, sym)}</p>}
        </li>
      ))}
    </ol>
  </div>
);

const snapLabel = (i: OrderSnapshot['items'][number]) => `${i.name} – ${quantityLabel({ product: { unit: i.unit }, quantity: i.quantity })}`;

const SnapshotDiff: React.FC<{ before: OrderSnapshot; after: OrderSnapshot; sym: string }> = ({ before, after, sym }) => {
  const lines: string[] = [];
  const key = (i: OrderSnapshot['items'][number]) => `${i.productId}|${i.portion ?? 'full'}`;
  const b = new Map(before.items.map(i => [key(i), i]));
  const a = new Map(after.items.map(i => [key(i), i]));
  a.forEach((i, id) => {
    const o = b.get(id);
    if (!o) lines.push(`Added ${snapLabel(i)} @ ${formatMoney(i.price, sym)}`);
    else {
      if (o.quantity !== i.quantity) lines.push(`${snapLabel(o)} → ${snapLabel(i).slice(i.name.length + 3)}`);
      if (o.price !== i.price) lines.push(`${i.name}: price ${formatMoney(o.price, sym)} → ${formatMoney(i.price, sym)}`);
    }
  });
  b.forEach((o, id) => { if (!a.has(id)) lines.push(`Removed ${snapLabel(o)}`); });
  const money = (label: string, x: number, y: number) => { if (x !== y) lines.push(`${label}: ${formatMoney(x, sym)} → ${formatMoney(y, sym)}`); };
  money('Transportation', before.deliveryFee, after.deliveryFee);
  money('Extra charges', before.extraCharges, after.extraCharges);
  money(BANK_TRANSFER_CHARGE_LABEL, before.bankTransferCharge ?? 0, after.bankTransferCharge ?? 0);
  money('Discount', before.discount, after.discount);
  if (before.customerName !== after.customerName || before.customerPhone !== after.customerPhone || before.customerEmail !== after.customerEmail) lines.push(`Customer: ${before.customerName}, ${before.customerPhone} → ${after.customerName}, ${after.customerPhone}`);
  if (before.address !== after.address) lines.push(`Address: ${before.address} → ${after.address}`);
  money('Total', before.total, after.total);
  return <ul className="list-disc pl-4 text-slate-700">{lines.map((l, k) => <li key={k}>{l}</li>)}</ul>;
};
