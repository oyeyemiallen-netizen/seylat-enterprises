import { canBeBought } from './purchaseOptions';
import { DeliveryAddress, Order, OrderStatus, PaymentMethod, PaymentStatus, Product } from '../types';

export const nowIso = () => new Date().toISOString();

/** Formats an ISO date for display; leaves older free-text dates (e.g. "12 mins ago") as they are. */
export function formatDateTime(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const toTime = (value?: string) => {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
};

export function formatMoney(amount: number, symbol = '₦'): string {
  return `${symbol}${Math.round(amount).toLocaleString('en-NG')}`;
}

/** Every order status, in order. Payment stages come first; fulfilment starts once payment is confirmed. */
export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'awaiting_transport_fee',
  'awaiting_payment',
  'payment_verification',
  'payment_confirmed',
  'processing',
  'ready',
  'out_for_delivery',
  'delivered',
];

/** Fulfilment and delivery stages staff move an order through after payment is confirmed. */
export const FULFILMENT_FLOW: OrderStatus[] = ['payment_confirmed', 'processing', 'ready', 'out_for_delivery', 'delivered'];

export const PRE_PAYMENT_STATUSES: OrderStatus[] = ['awaiting_transport_fee', 'awaiting_payment', 'payment_verification'];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_transport_fee: 'Awaiting transportation fee',
  awaiting_payment: 'Awaiting payment',
  payment_verification: 'Payment notification sent – awaiting confirmation',
  payment_confirmed: 'Payment confirmed',
  processing: 'Processing',
  ready: 'Ready for delivery',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  awaiting_transport_fee: 'bg-amber-100 text-amber-900 ring-amber-300/60',
  awaiting_payment: 'bg-yellow-100 text-yellow-900 ring-yellow-300/60',
  payment_verification: 'bg-orange-100 text-orange-900 ring-orange-300/60',
  payment_confirmed: 'bg-sky-100 text-sky-900 ring-sky-300/60',
  processing: 'bg-indigo-100 text-indigo-900 ring-indigo-300/60',
  ready: 'bg-violet-100 text-violet-900 ring-violet-300/60',
  out_for_delivery: 'bg-emerald-100 text-emerald-900 ring-emerald-300/60',
  delivered: 'bg-emerald-700 text-white ring-emerald-800/60',
  cancelled: 'bg-rose-100 text-rose-800 ring-rose-300/60',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash_on_delivery: 'Cash (paid in person)',
  pos_on_delivery: 'Card / POS (paid in person)',
  bank_transfer: 'Bank transfer',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Awaiting payment',
  submitted: 'Payment notification sent – awaiting confirmation',
  verifying: 'Payment being verified',
  partial: 'Partially paid',
  paid: 'Payment confirmed',
  rejected: 'Payment rejected',
  refunded: 'Refunded',
};

export const PAYMENT_STATUS_STYLES: Record<PaymentStatus, string> = {
  pending: 'bg-slate-100 text-slate-700',
  submitted: 'bg-amber-100 text-amber-900',
  verifying: 'bg-orange-100 text-orange-900',
  partial: 'bg-yellow-100 text-yellow-900',
  paid: 'bg-emerald-100 text-emerald-900',
  rejected: 'bg-rose-100 text-rose-800',
  refunded: 'bg-violet-100 text-violet-900',
};

/** Money confirmed by staff for an order. Unverified claims never count. */
export const amountReceived = (o: Order) => (o.paymentStatus === 'paid' && !o.amountReceived ? o.total : o.amountReceived ?? 0);

/** What is still owed. Nothing is owed before the transport fee is set or on cancelled orders. */
export const outstandingBalance = (o: Order) =>
  o.status === 'cancelled' || o.status === 'awaiting_transport_fee' || o.paymentStatus === 'refunded' ? 0 : Math.max(0, o.total - amountReceived(o));

/**
 * Splits received money between product sales, transport and the bank transfer charge, in proportion to
 * the order amounts, so each can be reported separately from product revenue.
 */
export function splitReceived(o: Pick<Order, 'total' | 'deliveryFee' | 'bankTransferCharge'>, received: number) {
  if (o.total <= 0 || received <= 0) return { product: 0, transport: 0, transferCharge: 0 };
  const transport = Math.round((received * o.deliveryFee) / o.total);
  const transferCharge = Math.round((received * (o.bankTransferCharge ?? 0)) / o.total);
  return { product: received - transport - transferCharge, transport, transferCharge };
}

/** Transaction id of an order's financial record. */
export const transactionId = (o: Pick<Order, 'orderNumber'>) => `TXN-${o.orderNumber.replace(/^[A-Z]+-/, '')}`;

export const isOrderOpen = (o: Order) => o.status !== 'delivered' && o.status !== 'cancelled';

/** Maps status values written by the earlier version of the app onto the current lifecycle. */
const LEGACY_STATUS: Record<string, OrderStatus> = {
  pending: 'awaiting_transport_fee',
  confirmed: 'payment_confirmed',
  preparing: 'processing',
  dispatched: 'out_for_delivery',
  near_doorstep: 'out_for_delivery',
  rejected: 'cancelled',
};

/** Every stored status, current or old, except delivered: what staff may read while Sales Statistics is locked. */
export const UNDELIVERED_STATUSES: string[] = [
  'awaiting_transport_fee', 'awaiting_payment', 'payment_verification', 'payment_confirmed', 'processing',
  'ready', 'out_for_delivery', 'cancelled', ...Object.keys(LEGACY_STATUS),
];

/** Brings an order document from Firestore into the current shape, whatever version wrote it. */
export function normalizeOrder(raw: Record<string, unknown>, id: string): Order {
  const o = raw as unknown as Omit<Order, 'paymentStatus' | 'paymentMethod'> & { rejectionReason?: string; paymentStatus?: string; paymentMethod?: string };
  const status = (LEGACY_STATUS[o.status as string] ?? o.status ?? 'awaiting_transport_fee') as OrderStatus;
  const known: PaymentStatus[] = ['pending', 'submitted', 'verifying', 'partial', 'paid', 'rejected', 'refunded'];
  const paymentStatus: PaymentStatus =
    o.paymentStatus === 'confirmed' || o.paymentStatus === 'paid_on_delivery' ? 'paid'
      : known.includes(o.paymentStatus as PaymentStatus) ? (o.paymentStatus as PaymentStatus) : 'pending';
  const paymentMethod: PaymentMethod =
    o.paymentMethod === 'pos_on_delivery' || o.paymentMethod === 'bank_transfer' ? o.paymentMethod
      : o.paymentMethod === 'card' || o.paymentMethod === 'apple_pay' ? 'pos_on_delivery'
      : 'cash_on_delivery';

  return {
    ...o,
    id: o.id || id,
    status,
    paymentStatus,
    paymentMethod,
    customerId: o.customerId ?? '',
    customerName: o.customerName ?? o.deliveryAddress?.fullName ?? 'Customer',
    customerPhone: o.customerPhone ?? o.deliveryAddress?.phone ?? '',
    items: Array.isArray(o.items) ? o.items : [],
    statusHistory: Array.isArray(o.statusHistory) ? o.statusHistory : [],
    stockDeducted: Boolean(o.stockDeducted),
    cancellationReason: o.cancellationReason ?? o.rejectionReason,
    tip: o.tip ?? 0,
    discount: o.discount ?? 0,
    deliveryFee: o.deliveryFee ?? 0,
  };
}

/** When the order reached a status, from its history. */
export const statusReachedAt = (order: Order, status: OrderStatus) =>
  order.statusHistory.find(h => h.status === status)?.at;

export const isProductActive = (p: Product) => p.active !== false;

/** Has a confirmed selling price (imported items without one stay hidden until staff price them). */
export const hasConfirmedPrice = (p: Product) => p.needsPrice !== true && p.price > 0;

export const isProductAvailable = (p: Product) => isProductActive(p) && hasConfirmedPrice(p) && p.inStock && canBeBought(p);

/** What customers may see and buy. */
export const isProductForSale = isProductAvailable;

export const lowStockLevel = (p: Product, storeDefault = 5) => p.lowStockThreshold ?? storeDefault;

export const isLowStock = (p: Product, storeDefault = 5) =>
  p.stockCount > 0 && p.stockCount <= lowStockLevel(p, storeDefault);

export const isOutOfStock = (p: Product) => !p.inStock || p.stockCount <= 0;

/** Digits-only phone key, with Nigerian local numbers (0803...) turned into 234803... */
export function normalizePhone(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) digits = '234' + digits.slice(1);
  return digits;
}

export const isLikelyEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escape = (cell: string | number) => {
    const text = String(cell ?? '');
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = rows.map(r => r.map(escape).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * The in-app notification a customer gets when their order or payment changes, or null when there
 * is nothing to tell them. Compares the order before and after a live update.
 */
export function customerOrderNotice(before: Order, after: Order, symbol = '₦'): string | null {
  const n = after.orderNumber;
  if (before.paymentStatus !== after.paymentStatus) {
    switch (after.paymentStatus) {
      case 'paid': return `Payment confirmed for order ${n}. Your official receipt is ready.`;
      case 'partial': return `Part payment confirmed for order ${n}. Balance to pay: ${formatMoney(outstandingBalance(after), symbol)}.`;
      case 'rejected': return `We could not verify your payment for order ${n}${after.paymentRejectionReason ? `: ${after.paymentRejectionReason}` : ''}. Please check and send your payment details again.`;
      // The customer's own tap already shows the confirmation message.
      case 'submitted': return null;
      case 'verifying': return `SEYLAT is verifying your payment for order ${n}.`;
      case 'refunded': return `Your payment for order ${n} has been refunded.`;
      default: break;
    }
  }
  if ((before.discount ?? 0) !== (after.discount ?? 0)) {
    return after.discount > 0
      ? `A discount of ${formatMoney(after.discount, symbol)} has been applied to order ${n}. New total: ${formatMoney(after.total, symbol)}.`
      : `The discount on order ${n} was removed. New total: ${formatMoney(after.total, symbol)}.`;
  }
  if (before.cancelRequest?.status === 'asked' && after.cancelRequest?.status === 'declined') {
    return `Order ${n} was not cancelled${after.cancelRequest.answer ? `: ${after.cancelRequest.answer}` : ''}.`;
  }
  if (before.status === after.status) {
    // Changing the payment method is the customer's own tap, which already shows its message.
    if (after.status === 'awaiting_payment' && before.deliveryFee !== after.deliveryFee) return `Transportation cost updated for order ${n}. New invoice total: ${formatMoney(after.total, symbol)}.`;
    if (after.status === 'awaiting_payment' && before.total !== after.total && before.paymentMethod === after.paymentMethod) return `Order ${n} was updated. New total: ${formatMoney(after.total, symbol)}.`;
    return null;
  }
  switch (after.status) {
    case 'awaiting_payment':
      return before.status === 'awaiting_transport_fee'
        ? `Transportation cost added to order ${n}. Your invoice is ready: ${formatMoney(after.total, symbol)} to pay.`
        : null;
    case 'processing': return `Order ${n} is being processed.`;
    case 'ready': return `Order ${n} is packed and ready for delivery.`;
    case 'out_for_delivery': return `Order ${n} has been dispatched.`;
    case 'delivered': return `Order ${n} has been delivered. Thank you for shopping with SEYLAT!`;
    case 'cancelled': return `Order ${n} was cancelled${after.cancellationReason ? `: ${after.cancellationReason}` : ''}.`;
    default: return null;
  }
}

/** The address part of a delivery address, one line: street, flat, area. */
export function addressLine(a: Pick<DeliveryAddress, 'street' | 'unitApt' | 'city'>): string {
  return [a.street, a.unitApt, a.city].map(s => s?.trim()).filter(Boolean).join(', ');
}
