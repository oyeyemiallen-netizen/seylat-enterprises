/** Order details shared by the customer and admin emails. */
import { Order, OrderStatus, PaymentMethod, PaymentStatus } from '../types';
import { EmailContext, TemplateDataError, TotalsRow, itemsTable, money, need } from './layout';

export interface EmailMessage {
  subject: string;
  html: string;
  text: string;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash_on_delivery: 'Cash on delivery',
  pos_on_delivery: 'Card (POS) on delivery',
  bank_transfer: 'Bank transfer',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Awaiting payment',
  submitted: 'Payment submitted',
  verifying: 'Verification pending',
  partial: 'Partially paid',
  paid: 'Payment confirmed',
  rejected: 'Payment rejected',
  refunded: 'Refunded',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_transport_fee: 'Awaiting transportation fee',
  awaiting_payment: 'Awaiting payment',
  payment_verification: 'Payment verification pending',
  payment_confirmed: 'Payment confirmed',
  processing: 'Processing',
  ready: 'Ready for delivery',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function orderRef(order: Order): string {
  return need(order.orderNumber, 'order number');
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Same rules as the app's src/utils/purchaseOptions.ts. */
const PORTION_SIZE = { full: 1, half: 0.5, quarter: 0.25 } as const;
const countOf = (i: Order['items'][number]) => i.quantity / PORTION_SIZE[i.portion ?? 'full'];
const lineValue = (i: Order['items'][number]) => (Number.isInteger(i.quantity) ? i.product.price * i.quantity : Math.round(i.product.price * i.quantity));
const portionText = (i: Order['items'][number]) => {
  const unit = (i.product.unit || 'unit').toLowerCase();
  if (Number.isInteger(i.quantity)) return '';
  return ` – ${i.quantity === 0.5 ? `Half ${unit}` : i.quantity === 0.25 ? `Quarter ${unit}` : `${i.quantity} ${unit}${i.quantity > 1 ? 's' : ''}`}`;
};

/** Refuses to describe an order whose figures do not add up. */
export function checkOrderFigures(order: Order): void {
  need(order.items?.length ? order.items : null, 'ordered products');
  for (const item of order.items) {
    need(item.product?.name, 'product name');
    need(item.product?.price, `price of ${item.product?.name ?? 'a product'}`);
    if (!Number.isInteger(countOf(item)) || item.quantity <= 0) throw new TemplateDataError(`Invalid quantity for ${item.product.name}`);
  }
  for (const field of ['subtotal', 'deliveryFee', 'tip', 'discount', 'total'] as const) need(order[field], field);
  const itemsSum = round2(order.items.reduce((sum, i) => sum + lineValue(i), 0));
  if (round2(order.subtotal) !== itemsSum) {
    throw new TemplateDataError(`Subtotal ${order.subtotal} does not match the items (${itemsSum})`);
  }
  const expected = round2(order.subtotal + order.deliveryFee + order.tip + (order.extraCharges ?? 0) + (order.bankTransferCharge ?? 0) - order.discount);
  if (round2(order.total) !== expected) {
    throw new TemplateDataError(`Total ${order.total} does not match subtotal + delivery + tip + charges - discount (${expected})`);
  }
}

export function orderItemsTable(order: Order, ctx: EmailContext): string {
  checkOrderFigures(order);
  const totals: TotalsRow[] = [{ label: 'Product Subtotal', value: money(order.subtotal, ctx) }];
  totals.push({ label: 'Delivery Fee', value: order.deliveryFee === 0 ? 'Free' : money(order.deliveryFee, ctx) });
  for (const c of order.charges ?? []) totals.push({ label: c.label, value: money(c.amount, ctx) });
  if (order.bankTransferCharge) totals.push({ label: 'Bank Transfer Charge', value: money(order.bankTransferCharge, ctx) });
  if (order.tip > 0) totals.push({ label: 'Rider tip', value: money(order.tip, ctx) });
  if (order.discount > 0) totals.push({ label: 'Discount', value: `-${money(order.discount, ctx)}` });
  totals.push({ label: 'Grand Total', value: money(order.total, ctx), strong: true });

  return itemsTable(
    order.items.map(i => ({
      name: portionText(i) ? `${i.product.name}${portionText(i)}` : i.product.unit && !i.product.name.toLowerCase().includes(i.product.unit.toLowerCase()) ? `${i.product.name} (${i.product.unit})` : i.product.name,
      quantity: i.quantity,
      unitPrice: money(i.product.price, ctx),
      lineTotal: money(round2(lineValue(i)), ctx),
    })),
    totals
  );
}

export function addressText(order: Order): string {
  const a = need(order.deliveryAddress, 'delivery address');
  const parts = [need(a.street, 'delivery street'), a.unitApt, need(a.city, 'delivery city')].filter(Boolean);
  return parts.join(', ');
}

export function deliveryWindow(ctx: EmailContext): string | null {
  const { estimatedDeliveryMin: min, estimatedDeliveryMax: max } = ctx.store;
  return Number.isFinite(min) && Number.isFinite(max) && max > 0 ? `${min}–${max} minutes after dispatch` : null;
}
