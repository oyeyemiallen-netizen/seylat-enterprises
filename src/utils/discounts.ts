import { CartItem, CustomerDiscount, DiscountLine, DiscountType, Order } from '../types';
import { lineValue } from './purchaseOptions';

/**
 * Discount arithmetic, shared by the shop, the admin screens and the database rules (which repeat
 * the account-discount formula exactly, so a customer cannot change the amount).
 * Discounts only ever come off the products: the transportation cost is never discounted.
 */

/** Naira off a base amount. Percent rounds down (never more than the stated percent); fixed is capped at the base. */
export function discountAmount(base: number, type: DiscountType, value: number): number {
  if (!(base > 0) || !(value > 0)) return 0;
  if (type === 'percent') return Math.floor((base * Math.min(value, 100)) / 100);
  return Math.min(Math.round(value), base);
}

/** The products' value in an order or cart. */
export const productsValue = (items: CartItem[]) => Math.round(items.reduce((s, i) => s + lineValue(i), 0));

/** Value of one product's lines in an order. */
export const productLineValue = (items: CartItem[], productId: string) =>
  Math.round(items.filter(i => i.product.id === productId).reduce((s, i) => s + lineValue(i), 0));

/** What a staff member (or the customer's account discount) asks for, before the amounts are worked out. */
export type DiscountRequest = Omit<DiscountLine, 'amount'>;

/**
 * Works out every line's amount. Product discounts come off their own line first; whole-order
 * discounts come off what is left. The total never exceeds the products' value.
 */
export function computeDiscount(items: CartItem[], requests: DiscountRequest[]): { lines: DiscountLine[]; total: number } {
  const subtotal = productsValue(items);
  const lines: DiscountLine[] = [];
  let used = 0;
  const usedOnProduct = new Map<string, number>();
  for (const r of requests.filter(r => r.scope === 'product' && r.productId)) {
    const base = productLineValue(items, r.productId!) - (usedOnProduct.get(r.productId!) ?? 0);
    const amount = Math.min(discountAmount(base, r.type, r.value), subtotal - used);
    if (amount <= 0) continue;
    used += amount;
    usedOnProduct.set(r.productId!, (usedOnProduct.get(r.productId!) ?? 0) + amount);
    lines.push({ ...r, amount });
  }
  for (const r of requests.filter(r => r.scope === 'order')) {
    const amount = discountAmount(subtotal - used, r.type, r.value);
    if (amount <= 0) continue;
    used += amount;
    lines.push({ ...r, amount });
  }
  return { lines, total: used };
}

/** The customer's account discount as an order line, or null when it gives nothing. Must match firestore.rules. */
export function accountDiscountLine(discount: CustomerDiscount | null | undefined, subtotal: number): DiscountLine | null {
  if (!discount?.active) return null;
  const amount = discountAmount(subtotal, discount.type, discount.value);
  if (amount <= 0) return null;
  return {
    scope: 'order',
    type: discount.type,
    value: discount.value,
    amount,
    source: 'customer',
    approvedBy: discount.updatedBy,
    approvedByName: discount.updatedByName,
  };
}

/** Order amount before any discount. */
export const originalOrderAmount = (o: Pick<Order, 'subtotal' | 'deliveryFee' | 'tip' | 'extraCharges' | 'bankTransferCharge'>) => o.subtotal + o.deliveryFee + o.tip + (o.extraCharges ?? 0) + (o.bankTransferCharge ?? 0);

/** Discount on one product in an order (product-level lines only). */
export const productDiscount = (o: Pick<Order, 'discountLines'>, productId: string) =>
  (o.discountLines ?? []).filter(l => l.scope === 'product' && l.productId === productId).reduce((s, l) => s + l.amount, 0);

/** Whole-order discount lines. */
export const orderLevelLines = (o: Pick<Order, 'discountLines'>) => (o.discountLines ?? []).filter(l => l.scope === 'order');

/** "10%" or "₦500". */
export const describeDiscount = (type: DiscountType, value: number, sym: string) =>
  type === 'percent' ? `${value}%` : `${sym}${Math.round(value).toLocaleString()}`;

/** Label for a whole-order line, e.g. "Your account discount (10%)". */
export const orderLineLabel = (l: DiscountLine, sym: string, forCustomer = false) =>
  `${l.source === 'customer' ? (forCustomer ? 'Your account discount' : 'Account discount') : 'Discount'} (${describeDiscount(l.type, l.value, sym)}${l.scope === 'order' ? ' off products' : ''})`;

/** Discounts can be added, changed or removed until a payment is submitted or confirmed. */
export const discountEditable = (o: Pick<Order, 'status' | 'paymentStatus'>) =>
  (o.status === 'awaiting_transport_fee' || o.status === 'awaiting_payment') && (o.paymentStatus === 'pending' || o.paymentStatus === 'rejected');

/** Checks a value someone typed. Returns a problem, or null. */
export function discountValueProblem(type: DiscountType, raw: string): string | null {
  const v = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(v) || v <= 0) return 'Enter a discount above 0.';
  if (type === 'percent' && v > 100) return 'A percentage cannot be more than 100%.';
  if (type === 'percent' && !/^\d+(\.\d{1,2})?$/.test(raw.trim())) return 'Use at most 2 decimal places.';
  if (type === 'fixed' && !Number.isInteger(v)) return 'Enter a whole naira amount.';
  return null;
}
