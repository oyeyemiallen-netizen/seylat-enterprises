import { arrayUnion, collection, doc, getDoc, runTransaction, updateDoc, writeBatch, setDoc, DocumentReference, WriteBatch } from 'firebase/firestore';
import { db } from './firebase';
import { guessWholesaleUnit } from '../utils/wholesaleUnits';
import { enabledPortions, formatUnits, isQuarterStep, countOf, lineValue, minUnits, portionLabel, portionOf, unitsLabel } from '../utils/purchaseOptions';
import {
  CartItem,
  CustomerAgreement,
  Courier,
  CustomerDiscount,
  DiscountRecord,
  DeliveryAddress,
  InventoryMovementType,
  Order,
  OrderStatus,
  OrderStatusChange,
  PaymentMethod,
  PaymentRecord,
  Category,
  Product,
  UNCATEGORIZED,
  StoreProfile,
  UserProfile,
} from '../types';
import { FULFILMENT_FLOW, formatMoney, hasConfirmedPrice, nowIso, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PRE_PAYMENT_STATUSES, splitReceived } from '../utils/format';
import { checkOrder } from '../utils/orderCheck';
import { notifyOrder } from './inbox';
import { alertStaff, cancelAlert, newOrderAlert, paymentAlert } from './staffAlerts';
import { Actor, attempt, recordActivity, recordAlone, signedBy } from './activity';
import { BANK_TRANSFER_CHARGE_LABEL, canSwitchPaymentMethod, transferChargeFor, transferChargeOf } from '../utils/transferCharge';
import { accountDiscountLine, computeDiscount, discountEditable, DiscountRequest, originalOrderAmount } from '../utils/discounts';

export class OperationError extends Error {}

export type { Actor };

const money = (n: number) => formatMoney(n, '₦');
/** The order a line of the staff activity history is about. */
export const aboutOrder = (o: Order) => ({ orderId: o.id, orderNumber: o.orderNumber, customerName: o.customerName });

/** Stock changes of this many units, or taking out half of what is left, are pointed out to the owner. */
const BIG_STOCK_CHANGE = 20;
export const isBigStockChange = (before: number, after: number) =>
  Math.abs(after - before) >= BIG_STOCK_CHANGE || (after < before && (after === 0 || before - after >= before / 2));

const inventoryLogRef = () => doc(collection(db, 'inventoryTransactions'));

export function inventoryEntry(
  actor: Actor,
  product: Pick<Product, 'id' | 'name'>,
  type: InventoryMovementType,
  before: number,
  after: number,
  extra: { orderId?: string; orderNumber?: string; reason?: string } = {},
  ref: DocumentReference = inventoryLogRef()
) {
  return {
    ref,
    data: {
      id: ref.id,
      productId: product.id,
      productName: product.name,
      type,
      delta: after - before,
      before,
      after,
      ...signedBy(actor),
      at: nowIso(),
      ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined && v !== '')),
    },
  };
}

export const historyEntry = (actor: Actor, status: OrderStatus, note?: string): OrderStatusChange => ({
  status,
  at: nowIso(),
  ...signedBy(actor),
  ...(note ? { note } : {}),
});

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export function newOrderNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `SY-${ymd}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export interface PlaceOrderInput {
  customer: UserProfile;
  cart: CartItem[];
  products: Product[];
  store: StoreProfile;
  address: DeliveryAddress;
  paymentMethod: PaymentMethod;
  tip: number;
  /** The total shown at checkout. The order is not placed at a different amount. */
  expectedTotal?: number;
}

/** Checks the cart against the live catalogue; returns problems a customer must fix before ordering. */
export function findCartProblems(cart: CartItem[], products: Product[], limits?: Map<string, number>): string[] {
  const byId = new Map(products.map(p => [p.id, p]));
  const ordered = new Map<string, number>();
  cart.forEach(i => ordered.set(i.product.id, (ordered.get(i.product.id) ?? 0) + i.quantity));
  const problems = new Set<string>();
  for (const item of cart) {
    const live = byId.get(item.product.id);
    const total = ordered.get(item.product.id) ?? 0; // full units, across full, half and quarter lines
    if (!live || live.active === false) problems.add(`${item.product.name} is no longer available.`);
    else if (!hasConfirmedPrice(live)) problems.add(`${live.name} has no price at the moment. Remove it to continue.`);
    else if (!live.inStock || live.stockCount <= 0) problems.add(`${live.name} is out of stock.`);
    else if (!enabledPortions(live).includes(portionOf(item))) problems.add(`${live.name} is no longer sold as a ${portionLabel(portionOf(item), live.unit).toLowerCase()}. Remove it and choose another quantity.`);
    else if (!(item.quantity > 0) || !Number.isInteger(countOf(item))) problems.add(`Choose the quantity of ${live.name} again.`);
    else if (total > live.stockCount) problems.add(`Only ${unitsLabel(live.stockCount, live.unit)} of ${live.name} left in stock.`);
    else if (total < minUnits(live)) problems.add(`The minimum order for ${live.name} is ${unitsLabel(minUnits(live), live.unit)}.`);
    else {
      // The customer's own quota replaces the normal max per order; staff can override either on the order.
      const max = limits?.get(live.id) ?? live.maxPerOrder;
      if (max !== undefined && max > 0 && total > max) problems.add(`You can order at most ${unitsLabel(max, live.unit)} of ${live.name} at a time. Contact Seylat Enterprises for a larger quantity.`);
    }
  }
  return [...problems];
}

/**
 * Creates the order at today's catalogue prices (SP). The prices are copied into the order and never
 * change after. The transportation cost is not known yet: staff enter it after reviewing the address,
 * so the order starts as "Awaiting transportation fee" with a transport cost of 0.
 */
export async function placeOrder(input: PlaceOrderInput): Promise<Order> {
  const problems = findCartProblems(input.cart, input.products, await readCustomerLimits(input.customer.id));
  if (problems.length) throw new OperationError(problems.join(' '));

  const byId = new Map(input.products.map(p => [p.id, p]));
  const items: CartItem[] = input.cart.map(item => {
    const live = byId.get(item.product.id)!;
    return {
      product: { ...live },
      quantity: item.quantity,
      ...(portionOf(item) !== 'full' ? { portion: portionOf(item) } : {}),
      ...(item.specialInstructions ? { specialInstructions: item.specialInstructions } : {}),
    };
  });

  const subtotal = Math.round(items.reduce((sum, i) => sum + lineValue(i), 0));
  const tip = Math.max(0, Math.round(input.tip));

  // The customer's special account discount, read fresh so the amount matches what the database
  // rules work out from the same record (the rules refuse the order otherwise).
  const accountLine = accountDiscountLine(await readCustomerDiscount(input.customer.id), subtotal);
  const discount = accountLine?.amount ?? 0;
  const bankTransferCharge = transferChargeFor(input.paymentMethod);
  const total = subtotal + tip + bankTransferCharge - discount;
  if (input.expectedTotal !== undefined && input.expectedTotal !== total) {
    throw new OperationError('A price or discount changed while you were checking out. Please check the new total, then submit again.');
  }

  const ref = doc(collection(db, 'orders'));
  const createdAt = nowIso();
  const order: Order = {
    id: ref.id,
    orderNumber: newOrderNumber(),
    customerId: input.customer.id,
    customerName: input.customer.name,
    customerPhone: input.customer.phone,
    customerEmail: input.customer.email || '',
    createdAt,
    updatedAt: createdAt,
    items,
    status: 'awaiting_transport_fee',
    subtotal,
    deliveryFee: 0,
    tip,
    bankTransferCharge,
    discount,
    total,
    ...(accountLine ? { discountLines: [accountLine] } : {}),
    amountReceived: 0,
    deliveryAddress: input.address,
    paymentMethod: input.paymentMethod,
    paymentStatus: 'pending',
    estimatedDeliveryTimeMinutes: Math.round((input.store.estimatedDeliveryMin + input.store.estimatedDeliveryMax) / 2),
    statusHistory: [{ status: 'awaiting_transport_fee', at: createdAt, by: input.customer.id, byName: input.customer.name, note: 'Order received. SEYLAT will review your address and add the transportation cost.' }],
    stockDeducted: false,
  };
  const batch = writeBatch(db);
  batch.set(ref, JSON.parse(JSON.stringify(order)));
  if (accountLine) {
    const recRef = doc(collection(db, 'discountRecords'));
    const record: DiscountRecord = {
      id: recRef.id, kind: 'order', action: 'auto', customerId: order.customerId, customerName: order.customerName,
      orderId: order.id, orderNumber: order.orderNumber, originalAmount: originalOrderAmount(order), discountAmount: discount, finalAmount: total,
      lines: [accountLine], approvedBy: accountLine.approvedBy, approvedByName: accountLine.approvedByName,
      note: 'Account discount applied automatically when the order was placed.', by: input.customer.id, at: createdAt,
    };
    batch.set(recRef, record);
  }
  await batch.commit();
  notifyOrder(order, 'order_placed');
  alertStaff(newOrderAlert(order));
  return order;
}

/** A customer's quantity limits from their special arrangement (customers may read only their own). */
export async function readCustomerLimits(customerId: string): Promise<Map<string, number>> {
  try {
    const snap = await getDoc(doc(db, 'customerAgreements', customerId));
    const limits = snap.exists() ? (snap.data() as CustomerAgreement).limits ?? [] : [];
    return new Map(limits.map(l => [l.productId, l.maxQty]));
  } catch {
    return new Map();
  }
}

/** A customer's account discount, or null. Customers may read only their own. */
export async function readCustomerDiscount(customerId: string): Promise<CustomerDiscount | null> {
  try {
    const snap = await getDoc(doc(db, 'customerDiscounts', customerId));
    return snap.exists() ? (snap.data() as CustomerDiscount) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Discounts (staff with the discounts permission only; the rules enforce the same)
// ---------------------------------------------------------------------------

/**
 * Sets an order's discount lines (empty removes every discount) and recalculates the total.
 * Only before any payment is submitted or confirmed. Every change is kept in discountRecords.
 */
export async function setOrderDiscount(orderId: string, requests: DiscountRequest[], actor: Actor, note?: string): Promise<void> {
  const changed = await attempt(actor, { action: 'discount_changed', area: 'orders', summary: 'Change the discount on an order', orderId }, () => runTransaction(db, async tx => {
    const orderRef = doc(db, 'orders', orderId);
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (!discountEditable(order)) throw new OperationError('Discounts can only be changed before a payment is submitted or confirmed.');
    const { lines, total: discount } = computeDiscount(order.items, requests);
    if (discount > order.subtotal) throw new OperationError('The discount cannot be more than the products are worth.');
    const before = order.discount ?? 0;
    const total = order.subtotal + order.deliveryFee + order.tip + (order.extraCharges ?? 0) + transferChargeOf(order) - discount;
    if (total < (order.amountReceived ?? 0)) throw new OperationError('The new total would be less than what the customer has already paid.');
    const at = nowIso();
    const sym = '₦';
    const action: DiscountRecord['action'] = discount === 0 ? 'removed' : before === 0 ? 'applied' : 'changed';
    const changed = discount !== before || JSON.stringify(lines) !== JSON.stringify(order.discountLines ?? []);
    if (!changed) throw new OperationError('Nothing changed.');
    const activityId = recordActivity(tx, actor, {
      action: 'discount_changed', area: 'orders', ...aboutOrder(order), reason: note?.trim(),
      summary: `${action === 'removed' ? 'Removed the discount from' : `${action === 'applied' ? 'Gave' : 'Changed'} a discount on`} order ${order.orderNumber}`,
      before: `Discount ${money(before)}, total ${money(order.total)}`, after: `Discount ${money(discount)}, total ${money(total)}`,
    });
    tx.update(orderRef, {
      activityId,
      discount,
      discountLines: lines,
      total,
      discountUpdatedAt: at,
      discountUpdatedBy: actor.uid,
      discountUpdatedByName: actor.name,
      updatedAt: at,
      statusHistory: arrayUnion(historyEntry(actor, order.status, discount === 0
        ? `Discount removed. New total: ${formatMoney(total, sym)}.`
        : `Discount of ${formatMoney(discount, sym)} ${before ? 'updated' : 'applied'}. New total: ${formatMoney(total, sym)}.`)),
    });
    const recRef = doc(collection(db, 'discountRecords'));
    const record: DiscountRecord = {
      id: recRef.id, kind: 'order', action, customerId: order.customerId, customerName: order.customerName,
      orderId, orderNumber: order.orderNumber, originalAmount: originalOrderAmount(order), discountAmount: discount, finalAmount: total,
      lines, approvedBy: actor.uid, approvedByName: actor.name, by: actor.uid, ...(actor.role === 'acting' ? { byRole: 'acting' as const } : {}), at,
      ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}),
    };
    tx.set(recRef, record);
    return { ...order, discount, total };
  }));
  notifyOrder(changed, 'order_updated', changed.discount === 0
    ? `The discount on order ${changed.orderNumber} was removed. New total: ${formatMoney(changed.total, '₦')}.`
    : `A discount of ${formatMoney(changed.discount, '₦')} was applied to order ${changed.orderNumber}. New total: ${formatMoney(changed.total, '₦')}.`);
}

/** Gives a registered customer a special discount (or changes it). Applies to their future orders. */
export async function saveCustomerDiscount(
  customer: Pick<UserProfile, 'id' | 'name'>,
  input: { type: CustomerDiscount['type']; value: number; active: boolean },
  existing: CustomerDiscount | null,
  actor: Actor,
  note?: string
): Promise<void> {
  if (!(input.value > 0)) throw new OperationError('Enter a discount above 0.');
  if (input.type === 'percent' && input.value > 100) throw new OperationError('A percentage cannot be more than 100%.');
  if (input.type === 'fixed' && !Number.isInteger(input.value)) throw new OperationError('Enter a whole naira amount.');
  const at = nowIso();
  const data: CustomerDiscount = {
    customerId: customer.id,
    customerName: customer.name,
    type: input.type,
    value: input.value,
    active: input.active,
    createdAt: existing?.createdAt ?? at,
    createdBy: existing?.createdBy ?? actor.uid,
    createdByName: existing?.createdByName ?? actor.name,
    updatedAt: at,
    updatedBy: actor.uid,
    updatedByName: actor.name,
  };
  const batch = writeBatch(db);
  batch.set(doc(db, 'customerDiscounts', customer.id), data);
  const recRef = doc(collection(db, 'discountRecords'));
  const record: DiscountRecord = {
    id: recRef.id, kind: 'account', action: existing ? 'changed' : 'assigned', customerId: customer.id, customerName: customer.name,
    type: input.type, value: input.value, approvedBy: actor.uid, approvedByName: actor.name, by: actor.uid, at,
    note: [input.active ? '' : 'Paused (not applied to new orders).', note?.trim().slice(0, 300) ?? ''].filter(Boolean).join(' ') || undefined,
  };
  batch.set(recRef, JSON.parse(JSON.stringify(record)));
  const rate = (d: Pick<CustomerDiscount, 'type' | 'value' | 'active'>) => `${d.type === 'percent' ? `${d.value}%` : money(d.value)}${d.active ? '' : ' (paused)'}`;
  recordActivity(batch, actor, {
    action: 'customer_discount', area: 'customers', customerName: customer.name, reason: note?.trim(),
    summary: `${existing ? 'Changed' : 'Gave'} a special discount for ${customer.name}`, before: existing ? rate(existing) : 'None', after: rate(input),
  });
  await batch.commit();
}

/** Removes a customer's account discount. Orders already placed keep theirs. */
export async function removeCustomerDiscount(existing: CustomerDiscount, actor: Actor, note?: string): Promise<void> {
  const at = nowIso();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'customerDiscounts', existing.customerId));
  const recRef = doc(collection(db, 'discountRecords'));
  const record: DiscountRecord = {
    id: recRef.id, kind: 'account', action: 'removed', customerId: existing.customerId, customerName: existing.customerName,
    type: existing.type, value: existing.value, approvedBy: actor.uid, approvedByName: actor.name, by: actor.uid, at,
    ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}),
  };
  batch.set(recRef, record);
  recordActivity(batch, actor, {
    action: 'customer_discount', area: 'customers', customerName: existing.customerName, reason: note?.trim(),
    summary: `Removed the special discount of ${existing.customerName}`, before: existing.type === 'percent' ? `${existing.value}%` : money(existing.value), after: 'None',
  });
  await batch.commit();
}

/**
 * Sets the transportation cost after staff review the delivery address, works out the final amount
 * and issues the invoice (status "Awaiting payment"). The first time, the items are reserved: taken out
 * of stock in the same transaction (put back if the order is cancelled). The fee can be corrected while
 * no payment has been confirmed.
 *
 * The first time, the order is also compared with the live catalogue. `accepted` lists the differences staff
 * have read and agreed to; any other difference stops the invoice.
 */
export async function setTransportFee(orderId: string, fee: number, actor: Actor, accepted: string[] = []): Promise<void> {
  if (!Number.isFinite(fee) || fee < 0) throw new OperationError('Enter a transportation cost of 0 or more.');
  const transport = Math.round(fee);
  const { changed, first, corrected } = await attempt(actor, { action: 'transport_set', area: 'orders', summary: 'Set the transportation cost of an order', orderId }, () => runTransaction(db, async tx => {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new OperationError('Order not found.');
    const order = orderSnap.data() as Order;
    const editable = order.status === 'awaiting_transport_fee' || order.status === 'awaiting_payment';
    if (!editable || !['pending', 'rejected'].includes(order.paymentStatus)) {
      throw new OperationError('The transportation cost can only be set before any payment is submitted or confirmed.');
    }

    const productRefs = order.items.map(i => doc(db, 'products', i.product.id));
    const productSnaps = order.stockDeducted ? [] : await Promise.all(productRefs.map(r => tx.get(r)));
    let differences: string[] = [];
    if (!order.stockDeducted) {
      const check = checkOrder(order, productSnaps.filter(s => s.exists()).map(s => s.data() as Product));
      if (check.invalid.length) throw new OperationError(`This order cannot be invoiced. ${check.invalid.join(' ')} Reject it, or correct it with Edit Order.`);
      if (check.review.some(r => !accepted.includes(r))) throw new OperationError(`Check this order against your shop first. ${check.review.join(' ')}`);
      differences = check.review;
    }
    const at = nowIso();
    const total = order.subtotal + transport + order.tip + (order.extraCharges ?? 0) + transferChargeOf(order) - order.discount;
    const first = order.status === 'awaiting_transport_fee';
    const activityId = recordActivity(tx, actor, {
      action: 'transport_set', area: 'orders', ...aboutOrder(order),
      summary: first ? `Accepted order ${order.orderNumber} and sent the invoice` : `Corrected the transportation cost of order ${order.orderNumber}`,
      before: first ? 'Transportation not set' : `Transportation ${money(order.deliveryFee)}, total ${money(order.total)}`,
      after: `Transportation ${money(transport)}, total ${money(total)}`,
    });
    if (!order.stockDeducted) reserveStock(tx, order, orderId, productRefs, productSnaps, actor, at, activityId);
    tx.update(orderRef, {
      activityId,
      deliveryFee: transport,
      total,
      status: 'awaiting_payment',
      stockDeducted: true,
      transportFeeSetAt: at,
      transportFeeSetBy: actor.uid,
      transportFeeSetByName: actor.name,
      ...(differences.length ? { differencesAccepted: { items: differences, by: actor.uid, byName: actor.name, at } } : {}),
      invoiceIssuedAt: at,
      updatedAt: at,
      ...(first || order.deliveryFee !== transport
        ? { statusHistory: arrayUnion(historyEntry(actor, 'awaiting_payment', first
            ? `Transportation cost set: ${transport}. Your invoice is ready. Please pay ${total} using the payment instructions on it.`
            : `Transportation cost corrected to ${transport}. Updated invoice total: ${total}.`)) }
        : {}),
    });
    return { changed: { ...order, deliveryFee: transport, total, status: 'awaiting_payment' } as Order, first, corrected: order.deliveryFee !== transport };
  }));
  if (first) notifyOrder(changed, 'awaiting_payment');
  else if (corrected) notifyOrder(changed, 'order_updated', `The transportation cost of order ${changed.orderNumber} is now ${formatMoney(transport, '₦')}. New total: ${formatMoney(changed.total, '₦')}.`);
}

/** Takes an order's items out of stock inside a transaction; fails if anything is short. */
export function reserveStock(
  tx: Parameters<Parameters<typeof runTransaction>[1]>[0],
  order: Order,
  orderId: string,
  productRefs: DocumentReference[],
  productSnaps: Awaited<ReturnType<Parameters<Parameters<typeof runTransaction>[1]>[0]['get']>>[],
  actor: Actor,
  at: string,
  /** The line in the staff activity history this belongs to. */
  activityId: string
) {
  const needed = new Map<string, number>();
  order.items.forEach(i => needed.set(i.product.id, (needed.get(i.product.id) ?? 0) + i.quantity));
  const shortages: string[] = [];
  const seen = new Set<string>();
  productSnaps.forEach((snap, idx) => {
    const id = order.items[idx].product.id;
    if (seen.has(id)) return;
    seen.add(id);
    if (!snap.exists()) { shortages.push(`${order.items[idx].product.name} no longer exists`); return; }
    const p = snap.data() as Product;
    if (p.stockCount < needed.get(id)!) shortages.push(`${p.name}: ${formatUnits(p.stockCount)} in stock, ${formatUnits(needed.get(id)!)} ordered`);
  });
  if (shortages.length) throw new OperationError(`Not enough stock — ${shortages.join('; ')}.`);
  seen.clear();
  productSnaps.forEach((snap, idx) => {
    const id = order.items[idx].product.id;
    if (seen.has(id)) return;
    seen.add(id);
    const p = snap.data() as Product;
    const after = p.stockCount - needed.get(id)!;
    tx.update(productRefs[idx], { stockCount: after, inStock: after > 0, stockUpdatedAt: at, updatedAt: at, activityId });
    const log = inventoryEntry(actor, p, 'order_deduction', p.stockCount, after, { orderId, orderNumber: order.orderNumber, reason: 'Reserved for order (transport fee set)' });
    tx.set(log.ref, log.data);
  });
}

/**
 * Moves an order through fulfilment and delivery (payment confirmed → processing → ready → out for
 * delivery → delivered). Delivery updates never change the payment status; fulfilment can only start
 * once the payment has been confirmed in full.
 */
export async function advanceOrder(order: Order, next: OrderStatus, actor: Actor, note?: string): Promise<void> {
  if (next === 'cancelled') throw new OperationError('Use cancel to cancel an order.');
  const from = FULFILMENT_FLOW.indexOf(order.status);
  const to = FULFILMENT_FLOW.indexOf(next);
  if (order.paymentStatus !== 'paid') throw new OperationError('Confirm the payment in full (Payments) before processing this order.');
  if (from === -1 || to <= from) throw new OperationError(`Cannot move an order from ${ORDER_STATUS_LABELS[order.status]} to ${ORDER_STATUS_LABELS[next]}.`);

  const at = nowIso();
  const delivery = next === 'out_for_delivery' || next === 'delivered';
  const entry = {
    action: next === 'delivered' ? 'delivery_confirmed' : 'status_changed', area: delivery ? 'delivery' as const : 'orders' as const, ...aboutOrder(order),
    summary: next === 'delivered' ? `Confirmed delivery of order ${order.orderNumber}` : `Moved order ${order.orderNumber} to ${ORDER_STATUS_LABELS[next]}`,
    before: ORDER_STATUS_LABELS[order.status], after: ORDER_STATUS_LABELS[next],
  };
  await attempt(actor, entry, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', order.id);
    const snap = await tx.get(ref);
    const current = snap.data() as Order | undefined;
    if (!current || current.status !== order.status) throw new OperationError('This order changed meanwhile. Please check it again.');
    tx.update(ref, {
      activityId: recordActivity(tx, actor, entry),
      status: next,
      updatedAt: at,
      ...(next === 'delivered' ? { deliveredAt: at, estimatedDeliveryTimeMinutes: 0 } : {}),
      statusHistory: arrayUnion(historyEntry(actor, next, note ?? CUSTOMER_STATUS_NOTES[next])),
    });
  }));
  if (next === 'processing' || next === 'ready' || next === 'out_for_delivery' || next === 'delivered') notifyOrder({ ...order, status: next }, next);
}

const CUSTOMER_STATUS_NOTES: Partial<Record<OrderStatus, string>> = {
  processing: 'Your order is being processed.',
  ready: 'Your order is packed and ready for delivery.',
  out_for_delivery: 'Your order has been dispatched.',
  delivered: 'Your order has been delivered.',
};

/**
 * Cancels an order. If its stock had been reserved and restoreStock is true, the units go back into
 * inventory once only (guarded by stockRestored inside the transaction). Payment records are kept.
 */
export async function cancelOrder(orderId: string, reason: string, restoreStock: boolean, actor: Actor): Promise<void> {
  const cancelled = await attempt(actor, { action: 'order_cancelled', area: 'orders', summary: 'Cancel an order', orderId, reason }, () => runTransaction(db, async tx => {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new OperationError('Order not found.');
    const order = orderSnap.data() as Order;
    if (order.status === 'delivered') throw new OperationError('Delivered orders cannot be cancelled.');
    if (order.status === 'cancelled') throw new OperationError('This order is already cancelled.');

    const shouldRestore = restoreStock && order.stockDeducted && !order.stockRestored;
    const at = nowIso();
    const ids = shouldRestore ? [...new Set(order.items.map(i => i.product.id))] : [];
    const refs = ids.map(id => doc(db, 'products', id));
    const snaps = await Promise.all(refs.map(r => tx.get(r)));
    const activityId = recordActivity(tx, actor, {
      action: 'order_cancelled', area: 'orders', ...aboutOrder(order), reason,
      summary: `Cancelled order ${order.orderNumber}${shouldRestore ? ' and put its items back in stock' : ''}`,
      before: ORDER_STATUS_LABELS[order.status], after: ORDER_STATUS_LABELS.cancelled,
    });
    if (shouldRestore) {
      snaps.forEach((snap, idx) => {
        if (!snap.exists()) return;
        const p = snap.data() as Product;
        const qty = order.items.filter(i => i.product.id === ids[idx]).reduce((s, i) => s + i.quantity, 0);
        const after = p.stockCount + qty;
        tx.update(refs[idx], { stockCount: after, inStock: true, stockUpdatedAt: at, updatedAt: at, activityId });
        const log = inventoryEntry(actor, p, 'order_restoration', p.stockCount, after, { orderId, orderNumber: order.orderNumber, reason: `Order cancelled: ${reason}` });
        tx.set(log.ref, log.data);
      });
    }

    tx.update(orderRef, {
      activityId,
      status: 'cancelled',
      cancellationReason: reason,
      cancelledAt: at,
      cancelledBy: actor.name,
      updatedAt: at,
      ...(shouldRestore ? { stockRestored: true } : {}),
      statusHistory: arrayUnion(historyEntry(actor, 'cancelled', reason)),
    });
    return { ...order, status: 'cancelled' } as Order;
  }));
  notifyOrder(cancelled, 'cancelled', reason);
}

/** Up to when a customer may ask for their order to be cancelled. */
export const canAskToCancel = (o: Order) =>
  !['out_for_delivery', 'delivered', 'cancelled'].includes(o.status) && o.cancelRequest?.status !== 'asked';

/** The customer asks for their order to be cancelled. The order carries on until staff decide. */
export async function askToCancel(order: Order, reason: string): Promise<void> {
  const text = reason.trim().slice(0, 300);
  if (text.length < 3) throw new OperationError('Tell us why you want to cancel.');
  if (!canAskToCancel(order)) throw new OperationError('This order can no longer be cancelled. Please chat with us.');
  const at = nowIso();
  const cancelRequest = { status: 'asked' as const, reason: text, at };
  await updateDoc(doc(db, 'orders', order.id), { cancelRequest, updatedAt: at });
  alertStaff(cancelAlert({ ...order, cancelRequest }));
}

/** Staff keep the order. The customer is told, with the staff member's words if they wrote any. */
export async function declineCancelRequest(order: Order, answer: string, actor: Actor): Promise<void> {
  const text = answer.trim().slice(0, 300);
  const at = nowIso();
  const entry = {
    action: 'cancel_declined', area: 'orders' as const, ...aboutOrder(order), reason: text,
    summary: `Declined the request to cancel order ${order.orderNumber}`, before: 'Customer asked to cancel', after: 'Order continues',
  };
  await attempt(actor, entry, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', order.id);
    const current = (await tx.get(ref)).data() as Order | undefined;
    if (current?.cancelRequest?.status !== 'asked' || current.status === 'cancelled') throw new OperationError('This request has already been answered.');
    tx.update(ref, {
      activityId: recordActivity(tx, actor, entry),
      cancelRequest: { ...current.cancelRequest, status: 'declined', answeredAt: at, answeredBy: actor.uid, answeredByName: actor.name, ...(text ? { answer: text } : {}) },
      updatedAt: at,
    });
  }));
  notifyOrder(order, 'cancel_declined', text);
}

export async function assignCourier(order: Order, courier: Courier, actor: Actor): Promise<void> {
  const words = (c?: Courier) => (c?.name ? [c.name, c.phone, c.vehicle].filter(Boolean).join(', ') : 'Nobody');
  const next = { name: courier.name.trim(), phone: courier.phone.trim(), vehicle: courier.vehicle?.trim() || '' };
  const entry = {
    action: 'courier_assigned', area: 'delivery' as const, ...aboutOrder(order),
    summary: `Assigned order ${order.orderNumber} to ${next.name} for delivery`, before: words(order.courier), after: words(next),
  };
  await attempt(actor, entry, async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), { courier: next, updatedAt: nowIso(), activityId: recordActivity(batch, actor, entry) });
    await batch.commit();
  });
}

// ---------------------------------------------------------------------------
// Payments: always confirmed by hand by authorised staff. Every step is written to the permanent
// payment history (paymentRecords), which cannot be edited or deleted.
// ---------------------------------------------------------------------------

const MAX_EVIDENCE_CHARS = 900_000;

function paymentRecord(
  tx: { set: (ref: DocumentReference, data: object) => unknown },
  order: Order,
  orderId: string,
  data: Omit<PaymentRecord, 'id' | 'orderId' | 'orderNumber' | 'customerId' | 'at' | 'orderTotal'>,
  at: string
) {
  const ref = doc(collection(db, 'paymentRecords'));
  const record: PaymentRecord = { id: ref.id, orderId, orderNumber: order.orderNumber, customerId: order.customerId, orderTotal: order.total, at, ...data };
  tx.set(ref, JSON.parse(JSON.stringify(record)));
}

export interface PaymentSubmissionInput {
  method: PaymentMethod;
  reference: string;
  amount?: number;
  note?: string;
  evidence?: { fileName: string; contentType: string; dataUrl: string };
}

/**
 * The customer tells SEYLAT they have paid, optionally with a screenshot or slip. This only moves the
 * payment to "Payment submitted"; it never confirms payment or counts the money as received.
 */
export async function submitPayment(order: Order, input: PaymentSubmissionInput, customer: Actor): Promise<void> {
  // The reference is optional: "I have made payment" works with one tap; details only help staff find it.
  const reference = input.reference.trim().slice(0, 120);
  if (input.evidence && input.evidence.dataUrl.length > MAX_EVIDENCE_CHARS) throw new OperationError('That file is too large. Upload a smaller screenshot or photo.');
  const at = nowIso();
  let evidenceId: string | undefined;
  if (input.evidence) {
    const evRef = doc(collection(db, 'paymentEvidence'));
    evidenceId = evRef.id;
    await setDoc(evRef, {
      id: evRef.id, orderId: order.id, customerId: customer.uid,
      fileName: input.evidence.fileName.slice(0, 120), contentType: input.evidence.contentType,
      dataUrl: input.evidence.dataUrl, uploadedAt: at,
    });
  }
  await runTransaction(db, async tx => {
    const ref = doc(db, 'orders', order.id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const current = snap.data() as Order;
    if (current.status !== 'awaiting_payment' || !['pending', 'rejected', 'partial'].includes(current.paymentStatus)) {
      throw new OperationError('Payment details can be sent once the invoice is ready and before the payment is being checked.');
    }
    // The amount to pay depends on the method, so it is changed on the order first (changePaymentMethod).
    if (canSwitchPaymentMethod(current) && input.method !== current.paymentMethod) {
      throw new OperationError('The way you are paying changed. Check the amount to pay, then send again.');
    }
    const submission = {
      method: input.method,
      reference,
      ...(input.amount && input.amount > 0 ? { amount: Math.round(input.amount) } : {}),
      ...(input.note?.trim() ? { note: input.note.trim().slice(0, 300) } : {}),
      ...(evidenceId ? { evidenceId } : {}),
      submittedAt: at,
    };
    tx.update(ref, {
      status: 'payment_verification',
      paymentStatus: 'submitted',
      paymentSubmission: submission,
      updatedAt: at,
      statusHistory: arrayUnion(historyEntry(customer, 'payment_verification', 'Payment notification sent. Seylat Enterprises will verify your payment shortly.')),
    });
    paymentRecord(tx, current, order.id, {
      action: 'submitted', amount: submission.amount ?? 0, method: input.method, reference,
      ...(evidenceId ? { evidenceId } : {}), ...(submission.note ? { note: submission.note } : {}),
      by: customer.uid, byName: customer.name,
    }, at);
  });
  alertStaff(paymentAlert({ ...order, paymentSubmission: { method: input.method, reference, submittedAt: at } }));
}

/**
 * The customer changes how they will pay, before paying. The bank transfer charge is set to match the
 * method (never added on top of itself) and the total follows, so staff always expect what the customer sees.
 */
export async function changePaymentMethod(orderId: string, method: PaymentMethod, customer: Actor): Promise<void> {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (!canSwitchPaymentMethod(order)) throw new OperationError('The payment method can only be changed before you pay.');
    if (order.paymentMethod === method) return;
    const before = transferChargeOf(order);
    const bankTransferCharge = transferChargeFor(method);
    const total = order.total - before + bankTransferCharge;
    const change = bankTransferCharge > before ? ` ${BANK_TRANSFER_CHARGE_LABEL} of ${formatMoney(bankTransferCharge, '₦')} added.`
      : bankTransferCharge < before ? ` ${BANK_TRANSFER_CHARGE_LABEL} of ${formatMoney(before, '₦')} removed.` : '';
    const at = nowIso();
    tx.update(ref, {
      paymentMethod: method, bankTransferCharge, total, updatedAt: at,
      statusHistory: arrayUnion(historyEntry(customer, order.status, `Payment method changed to ${PAYMENT_METHOD_LABELS[method]}.${change} New total: ${formatMoney(total, '₦')}.`)),
    });
  });
}

/** Staff mark that they are checking the account ("Verification pending"). */
export async function startVerification(orderId: string, actor: Actor): Promise<void> {
  await attempt(actor, { action: 'payment_checking', area: 'payments', summary: 'Start checking a payment', orderId }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (order.paymentStatus !== 'submitted') throw new OperationError('Only submitted payments can be moved to verification.');
    const at = nowIso();
    const activityId = recordActivity(tx, actor, {
      action: 'payment_checking', area: 'payments', ...aboutOrder(order), summary: `Started checking the payment for order ${order.orderNumber}`,
      before: PAYMENT_STATUS_LABELS.submitted, after: PAYMENT_STATUS_LABELS.verifying,
    });
    tx.update(ref, { paymentStatus: 'verifying', updatedAt: at, activityId });
    paymentRecord(tx, order, orderId, { action: 'verifying', amount: 0, ...signedBy(actor) }, at);
  }));
}

const refKey = (reference: string) => reference.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 100);

export interface ConfirmPaymentInput {
  amount: number;
  method: PaymentMethod;
  reference: string;
  note?: string;
}

/**
 * Records money that authorised staff have physically verified (bank account, POS slip or cash).
 * Confirming the full amount marks the payment "Payment confirmed", issues the official receipt and moves
 * the order to "Payment confirmed"; less than the full amount marks it "Partially paid". A bank or POS
 * reference can only ever be confirmed once (paymentRefs/{reference}), so the same transfer cannot be
 * counted twice. Never changes delivery status.
 */
export async function confirmPayment(orderId: string, input: ConfirmPaymentInput, actor: Actor): Promise<{ fullyPaid: boolean; receiptNumber?: string }> {
  const amount = Math.round(input.amount);
  const reference = input.reference.trim().slice(0, 120);
  if (!Number.isFinite(amount) || amount <= 0) throw new OperationError('Enter the amount you confirmed in the account.');
  if (input.method !== 'cash_on_delivery' && refKey(reference).length < 3) throw new OperationError('Enter the bank or POS reference you checked.');
  const { changed, fullyPaid, receiptNumber } = await attempt(actor, { action: 'payment_confirmed', area: 'payments', summary: `Confirm a payment of ${money(amount)}`, orderId }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (order.paymentStatus === 'paid') throw new OperationError('This payment has already been confirmed.');
    if (order.status === 'cancelled' || order.status === 'awaiting_transport_fee') throw new OperationError('Set the transportation cost and issue the invoice first.');
    const before = order.amountReceived ?? 0;
    const outstanding = order.total - before;
    if (amount > outstanding) throw new OperationError(`That is more than the outstanding balance (${outstanding}).`);

    const key = input.method === 'cash_on_delivery' ? '' : refKey(reference);
    const keyRef = key ? doc(db, 'paymentRefs', key) : null;
    if (keyRef) {
      const used = await tx.get(keyRef);
      if (used.exists()) throw new OperationError(`Reference "${reference}" was already confirmed for order ${used.data().orderNumber}. The same payment cannot be counted twice.`);
    }

    const at = nowIso();
    const after = before + amount;
    const fullyPaid = after >= order.total;
    const receiptNumber = fullyPaid ? `RCT-${order.orderNumber.replace(/^[A-Z]+-/, '')}` : undefined;
    const portions = splitReceived(order, after);
    const prior = splitReceived(order, before);
    const activityId = recordActivity(tx, actor, {
      action: 'payment_confirmed', area: 'payments', ...aboutOrder(order), reason: input.note?.trim(),
      summary: `Confirmed ${fullyPaid ? 'payment' : 'part payment'} of ${money(amount)} for order ${order.orderNumber}`,
      before: `${PAYMENT_STATUS_LABELS[order.paymentStatus]}, received ${money(before)}`,
      after: `${PAYMENT_STATUS_LABELS[fullyPaid ? 'paid' : 'partial']}, received ${money(after)} of ${money(order.total)}`,
    }, { tellOwner: actor.role === 'acting' });
    if (keyRef) tx.set(keyRef, { orderId, orderNumber: order.orderNumber, amount, by: actor.uid, at });
    tx.update(ref, {
      activityId,
      amountReceived: after,
      paymentStatus: fullyPaid ? 'paid' : 'partial',
      paymentMethod: input.method,
      paymentReference: reference,
      updatedAt: at,
      ...(fullyPaid
        ? {
            status: PRE_PAYMENT_STATUSES.includes(order.status) ? 'payment_confirmed' : order.status,
            paidAt: at,
            paymentConfirmedAt: at,
            paymentConfirmedBy: actor.uid,
            paymentConfirmedByName: actor.name,
            receiptNumber,
            statusHistory: arrayUnion(historyEntry(actor, 'payment_confirmed', 'Payment confirmed. Your official receipt is ready.')),
          }
        : {
            // An order already being fulfilled (edited after payment) keeps its delivery status.
            status: PRE_PAYMENT_STATUSES.includes(order.status) ? 'awaiting_payment' : order.status,
            statusHistory: arrayUnion(historyEntry(actor, PRE_PAYMENT_STATUSES.includes(order.status) ? 'awaiting_payment' : order.status, `Part payment of ${amount} confirmed. Balance to pay: ${order.total - after}.`)),
          }),
    });
    paymentRecord(tx, order, orderId, {
      action: 'confirmed', amount, method: input.method, reference,
      productPortion: portions.product - prior.product, transportPortion: portions.transport - prior.transport,
      ...(transferChargeOf(order) ? { transferChargePortion: portions.transferCharge - prior.transferCharge } : {}),
      receivedAfter: after, ...(receiptNumber ? { receiptNumber } : {}),
      ...(input.note?.trim() ? { note: input.note.trim().slice(0, 500) } : {}),
      ...signedBy(actor),
    }, at);
    return {
      fullyPaid, receiptNumber,
      changed: {
        ...order, amountReceived: after, paymentStatus: fullyPaid ? 'paid' : 'partial',
        status: !PRE_PAYMENT_STATUSES.includes(order.status) ? order.status : fullyPaid ? 'payment_confirmed' : 'awaiting_payment',
      } as Order,
    };
  }));
  notifyOrder(changed, fullyPaid ? 'payment_confirmed' : 'payment_partial');
  return { fullyPaid, receiptNumber };
}

/** Staff could not verify the payment. The reason is shown to the customer, who can send details again. */
export async function rejectPayment(orderId: string, reason: string, internalNote: string, actor: Actor): Promise<void> {
  if (reason.trim().length < 3) throw new OperationError('Give the customer a short reason.');
  const rejected = await attempt(actor, { action: 'payment_rejected', area: 'payments', summary: 'Reject a payment', orderId, reason: reason.trim() }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (order.paymentStatus !== 'submitted' && order.paymentStatus !== 'verifying') throw new OperationError('Only submitted payments can be rejected.');
    const at = nowIso();
    const paymentStatus = (order.amountReceived ?? 0) > 0 ? 'partial' as const : 'rejected' as const;
    tx.update(ref, {
      activityId: recordActivity(tx, actor, {
        action: 'payment_rejected', area: 'payments', ...aboutOrder(order), reason: reason.trim(), summary: `Rejected the payment for order ${order.orderNumber}`,
        before: PAYMENT_STATUS_LABELS[order.paymentStatus], after: PAYMENT_STATUS_LABELS[paymentStatus],
      }),
      paymentStatus,
      status: 'awaiting_payment',
      paymentRejectionReason: reason.trim().slice(0, 300),
      updatedAt: at,
      statusHistory: arrayUnion(historyEntry(actor, 'awaiting_payment', `Payment could not be verified: ${reason.trim()}`)),
    });
    paymentRecord(tx, order, orderId, { action: 'rejected', amount: 0, note: [reason.trim(), internalNote.trim()].filter(Boolean).join(' — Internal: '), reference: order.paymentSubmission?.reference, ...signedBy(actor) }, at);
    return { ...order, status: 'awaiting_payment' } as Order;
  }));
  notifyOrder(rejected, 'payment_rejected', reason.trim().slice(0, 300));
}

/** An internal verification note (never shown to the customer). */
export async function addPaymentNote(order: Order, note: string, actor: Actor): Promise<void> {
  if (note.trim().length < 2) throw new OperationError('Write the note first.');
  const batch = writeBatch(db);
  paymentRecord(batch, order, order.id, { action: 'note', amount: 0, note: note.trim().slice(0, 500), ...signedBy(actor) }, nowIso());
  recordActivity(batch, actor, { action: 'payment_note', area: 'payments', ...aboutOrder(order), summary: `Wrote a payment note on order ${order.orderNumber}`, after: note.trim() });
  await batch.commit();
}

/** Marks a confirmed payment on a cancelled order as refunded. The original confirmation stays in the history. */
export async function refundPayment(orderId: string, note: string, actor: Actor): Promise<void> {
  const refunded = await attempt(actor, { action: 'payment_refunded', area: 'payments', summary: 'Mark a payment as refunded', orderId }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (order.status !== 'cancelled' || !['paid', 'partial'].includes(order.paymentStatus)) throw new OperationError('Only payments on cancelled orders can be refunded.');
    const at = nowIso();
    const activityId = recordActivity(tx, actor, {
      action: 'payment_refunded', area: 'payments', ...aboutOrder(order), reason: note.trim(), summary: `Marked the payment of ${money(order.amountReceived ?? 0)} for order ${order.orderNumber} as refunded`,
      before: PAYMENT_STATUS_LABELS[order.paymentStatus], after: PAYMENT_STATUS_LABELS.refunded,
    });
    tx.update(ref, { paymentStatus: 'refunded', updatedAt: at, activityId });
    paymentRecord(tx, order, orderId, { action: 'refunded', amount: order.amountReceived ?? 0, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}), ...signedBy(actor) }, at);
    return { ...order, paymentStatus: 'refunded' } as Order;
  }));
  notifyOrder(refunded, 'payment_refunded');
}

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

export type StockAdjustment = 'restock' | 'reduction' | 'correction';

/** Adds, removes or corrects stock and records the movement, in one transaction. */
export async function adjustStock(productId: string, kind: StockAdjustment, quantity: number, reason: string, actor: Actor): Promise<number> {
  if (!Number.isFinite(quantity) || quantity < 0 || !isQuarterStep(quantity)) {
    throw new OperationError('Enter a whole number, or a part in quarters (0.25, 0.5 or 0.75).');
  }
  return attempt(actor, { action: 'stock_changed', area: 'stock', summary: `${kind === 'restock' ? 'Add' : kind === 'reduction' ? 'Take out' : 'Set the count to'} ${formatUnits(quantity)}`, productId, reason }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'products', productId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Product not found.');
    const p = snap.data() as Product;
    const after = kind === 'restock' ? p.stockCount + quantity : kind === 'reduction' ? p.stockCount - quantity : quantity;
    if (after < 0) throw new OperationError(`Cannot remove ${formatUnits(quantity)}; only ${formatUnits(p.stockCount)} in stock.`);
    if (after === p.stockCount) throw new OperationError('That would not change the stock level.');
    const at = nowIso();
    const delta = after - p.stockCount;
    const activityId = recordActivity(tx, actor, {
      action: 'stock_changed', area: 'stock', productId, productName: p.name, reason, quantity: delta,
      summary: kind === 'correction' ? `Corrected the stock of ${p.name} to ${unitsLabel(after, p.unit)}`
        : `${kind === 'restock' ? 'Added' : 'Took out'} ${unitsLabel(Math.abs(delta), p.unit)} of ${p.name}`,
      before: `${formatUnits(p.stockCount)} in stock`, after: `${formatUnits(after)} in stock`,
    }, { tellOwner: actor.role === 'acting' && isBigStockChange(p.stockCount, after) });
    tx.update(ref, { stockCount: after, inStock: after > 0, stockUpdatedAt: at, updatedAt: at, activityId });
    const log = inventoryEntry(actor, p, kind, p.stockCount, after, { reason });
    tx.set(log.ref, log.data);
    return after;
  }));
}

// ---------------------------------------------------------------------------
// Products and prices
// ---------------------------------------------------------------------------

function addProductWrites(batch: WriteBatch, product: Product, actor: Actor, at: string, activityId: string) {
  batch.set(doc(db, 'products', product.id), JSON.parse(JSON.stringify({ ...product, activityId, active: product.active ?? true, createdAt: at, updatedAt: at, stockUpdatedAt: at })));
  if (product.stockCount > 0) {
    const log = inventoryEntry(actor, product, 'initial', 0, product.stockCount, { reason: product.isDemo ? 'Opening stock (demo data)' : 'Opening stock' });
    batch.set(log.ref, log.data);
  }
}

/** Creates a product and records its opening stock, in one step. */
export async function createProduct(product: Product, actor: Actor): Promise<void> {
  const entry = {
    action: 'product_added', area: 'products' as const, productId: product.id, productName: product.name, quantity: product.stockCount,
    summary: `Added the product ${product.name}`, after: `${product.needsPrice ? 'No price yet' : money(product.price)}, ${unitsLabel(product.stockCount, product.unit)} in stock`,
  };
  await attempt(actor, entry, async () => {
    const batch = writeBatch(db);
    addProductWrites(batch, product, actor, nowIso(), recordActivity(batch, actor, entry));
    await batch.commit();
  });
}

/** Removes a product. Past orders keep their own copy; the stock history is kept. */
export async function deleteProduct(product: Product, actor: Actor): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'products', product.id));
  recordActivity(batch, actor, {
    action: 'product_deleted', area: 'products', productId: product.id, productName: product.name,
    summary: `Deleted the product ${product.name}`, before: `${money(product.price)}, ${unitsLabel(product.stockCount, product.unit)} in stock`,
  });
  await batch.commit();
}

/**
 * A product name without the differences that do not matter: capitals, spaces and punctuation, and
 * "by 24", "x24" and "*24" written differently. Sizes, counts and flavours still tell products apart.
 */
export const productNameKey = (name: string) =>
  name.toLowerCase().replace(/[×✕*]/g, 'x').replace(/\bby\b/g, 'x').replace(/(\d)\.(?=\d)/g, '$1_').replace(/[^\p{L}\p{N}_]+/gu, '');

/** Another product that already has this name, if any. Removed duplicates count too when they are passed in. */
export const findSameName = (name: string, products: Product[], exceptId?: string) => {
  const key = productNameKey(name);
  return key ? products.find(p => p.id !== exceptId && productNameKey(p.name) === key) : undefined;
};

const sameName = (a: string, b: string) => productNameKey(a) === productNameKey(b);

/**
 * Removes duplicates of a product: each leaves the shop and the admin lists and points to the one kept.
 * The kept product is not changed. Orders keep their own copy of what was bought and are not touched.
 */
export async function removeDuplicates(keepId: string, duplicateIds: string[], actor: Actor): Promise<void> {
  await runTransaction(db, async tx => {
    if (duplicateIds.includes(keepId)) throw new OperationError('The product being kept cannot also be removed.');
    const snaps = await Promise.all([keepId, ...duplicateIds].map(id => tx.get(doc(db, 'products', id))));
    if (snaps.some(s => !s.exists())) throw new OperationError('One of these products no longer exists.');
    if ((snaps[0].data() as Product).mergedInto) throw new OperationError('The product being kept was itself removed as a duplicate.');
    const at = nowIso();
    const names = snaps.map(s => (s.data() as Product).name);
    const activityId = recordActivity(tx, actor, {
      action: 'duplicates_removed', area: 'products', productId: keepId, productName: names[0], summary: `Removed duplicates of ${names[0]}`, before: names.slice(1).join(', '),
    });
    snaps.slice(1).forEach(s => tx.update(s.ref, { mergedInto: keepId, mergedAt: at, active: false, featured: false, updatedAt: at, activityId }));
  });
}

/**
 * Adds the demo products that are not in the catalogue yet, all in one batch. A demo product is skipped
 * if its id is taken or any existing product (demo or genuine) already has the same name, so nothing is
 * overwritten or duplicated.
 */
export async function addDemoProducts(
  demo: Product[],
  existing: Product[],
  actor: Actor
): Promise<{ added: number; skipped: string[] }> {
  const toAdd = demo.filter(d => !existing.some(e => e.id === d.id || sameName(e.name, d.name)));
  const skipped = demo.filter(d => !toAdd.includes(d)).map(d => d.name);
  if (toAdd.length) {
    const batch = writeBatch(db);
    const at = nowIso();
    const activityId = recordActivity(batch, actor, { action: 'product_added', area: 'products', summary: `Added ${toAdd.length} demo products` });
    for (const p of toAdd) addProductWrites(batch, p, actor, at, activityId);
    await batch.commit();
  }
  return { added: toAdd.length, skipped };
}

/** Deletes every demo product. Genuine products are never touched. */
export async function deleteDemoProducts(products: Product[], actor: Actor): Promise<number> {
  const demo = products.filter(p => p.isDemo === true);
  for (let i = 0; i < demo.length; i += 200) {
    const batch = writeBatch(db);
    recordActivity(batch, actor, { action: 'product_deleted', area: 'products', summary: `Deleted ${demo.slice(i, i + 200).length} demo products` });
    for (const p of demo.slice(i, i + 200)) {
      batch.delete(doc(db, 'products', p.id));
    }
    await batch.commit();
  }
  return demo.length;
}

/**
 * Saves product edits. A price change is written to price history; a stock change is
 * written to the inventory log as a correction. Orders already placed keep their own copy
 * of the old price.
 */
export async function saveProductChanges(productId: string, updates: Partial<Product>, actor: Actor): Promise<void> {
  await attempt(actor, { action: 'product_edited', area: 'products', summary: `Edit ${updates.name ?? 'a product'}`, productId }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'products', productId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Product not found.');
    const before = snap.data() as Product;
    const at = nowIso();
    // Only what is really different is written: someone allowed to change prices alone changes nothing else.
    const clean = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(updates)) as Partial<Product>)
      .filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k as keyof Product]))) as Partial<Product>;
    // Setting a real price confirms it, so an imported product waiting for a price can go on sale.
    if (typeof updates.price === 'number' && updates.price > 0 && before.needsPrice) clean.needsPrice = false;
    const stockChanged = typeof updates.stockCount === 'number' && updates.stockCount !== before.stockCount;
    const { entry, tellOwner } = describeProductChange(before, clean);
    if (!entry) return; // nothing changed
    const activityId = recordActivity(tx, actor, entry, { tellOwner: tellOwner && actor.role === 'acting' });
    tx.update(ref, { ...clean, activityId, updatedAt: at, ...(stockChanged ? { stockUpdatedAt: at } : {}) });

    if (typeof updates.price === 'number' && updates.price !== before.price) {
      const priceRef = doc(collection(db, 'priceHistory'));
      tx.set(priceRef, {
        id: priceRef.id,
        productId,
        productName: updates.name ?? before.name,
        oldPrice: before.price,
        newPrice: updates.price,
        ...signedBy(actor),
        at,
      });
    }
    if (stockChanged) {
      const log = inventoryEntry(actor, before, 'correction', before.stockCount, updates.stockCount!, { reason: 'Edited in product form' });
      tx.set(log.ref, log.data);
    }
  }));
}

const FIELD_WORDS: Partial<Record<keyof Product, string>> = {
  name: 'Name', brand: 'Brand', description: 'Description', category: 'Category', unit: 'Unit', imageUrl: 'Photo', badge: 'Badge', featured: 'Featured',
  active: 'Shown in shop', inStock: 'In stock', price: 'Price', stockCount: 'Stock', lowStockThreshold: 'Low stock at', minPerOrder: 'Minimum per order',
  maxPerOrder: 'Maximum per order', purchaseOptions: 'Purchase options', prepTimeMinutes: 'Preparation time', needsPrice: 'Needs a price',
};

/** The line for an edited product: which fields changed, from what to what. */
function describeProductChange(before: Product, changes: Partial<Product>) {
  const keys = (Object.keys(changes) as (keyof Product)[]).filter(k => FIELD_WORDS[k] && !(k === 'needsPrice' && changes.price !== undefined));
  if (!Object.keys(changes).length) return { entry: null, tellOwner: false };
  const show = (k: keyof Product, p: Partial<Product>) => {
    const v = p[k];
    if (k === 'price') return p.price ? money(p.price) : 'no price';
    if (k === 'imageUrl') return v ? 'photo' : 'none';
    if (k === 'purchaseOptions') return Object.entries((v as Record<string, boolean>) ?? { full: true }).filter(([, on]) => on).map(([n]) => n).join(', ');
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    if (k === 'stockCount') return formatUnits(Number(v));
    return v === undefined || v === '' ? 'none' : String(v).slice(0, 120);
  };
  const list = (p: Partial<Product>) => keys.map(k => `${FIELD_WORDS[k]}: ${show(k, p)}`).join('; ');
  const price = changes.price !== undefined, stock = changes.stockCount !== undefined;
  const visible = changes.active !== undefined || changes.inStock !== undefined;
  const only = (...allowed: (keyof Product)[]) => keys.every(k => allowed.includes(k));
  const action = price ? 'price_changed' : stock && only('stockCount', 'inStock') ? 'stock_changed' : visible && only('active', 'inStock') ? 'availability_changed' : 'product_edited';
  const summary = price ? `Changed the price of ${before.name} from ${show('price', before)} to ${show('price', changes)}`
    : action === 'stock_changed' ? `Corrected the stock of ${before.name} to ${show('stockCount', changes)}`
    : action === 'availability_changed' ? (changes.active === false ? `Hid ${before.name} from the shop` : changes.active ? `Put ${before.name} back in the shop` : `Marked ${before.name} as ${changes.inStock ? 'in stock' : 'out of stock'}`)
    : `Edited ${before.name}`;
  return {
    entry: {
      action, area: price ? 'prices' as const : action === 'stock_changed' || action === 'availability_changed' ? 'stock' as const : 'products' as const,
      productId: before.id, productName: before.name, summary, before: list(before), after: list(changes),
      ...(stock ? { quantity: changes.stockCount! - before.stockCount } : {}),
    },
    tellOwner: price || (action === 'stock_changed' && isBigStockChange(before.stockCount, changes.stockCount!)),
  };
}

// The database checks each product against its own line, and allows about twenty look-ups in one write.
const PRICES_PER_WRITE = 10;

/**
 * Sets the selling price (SP) of many products at once, in batches. Each change is written to price
 * history. A price above 0 confirms it (the product can go on sale); null clears it, which hides the
 * product from customers until a price is entered again.
 */
export async function setSellingPrices(changes: { product: Product; price: number | null }[], actor: Actor): Promise<number> {
  for (const c of changes) {
    if (c.price !== null && (!Number.isFinite(c.price) || c.price <= 0)) throw new OperationError('Enter a selling price above 0, or leave it blank.');
  }
  const todo = changes.filter(c => (c.price === null ? hasPrice(c.product) : c.price !== c.product.price || c.product.needsPrice));
  const single = todo.length === 1;
  const tellOwner = actor.role === 'acting';
  const save = async (part: typeof todo) => {
    const batch = writeBatch(db);
    const at = nowIso();
    for (const { product, price } of part) {
      const newPrice = price === null ? 0 : Math.round(price);
      const words = (n: number) => (n > 0 ? money(n) : 'no price');
      const activityId = recordActivity(batch, actor, {
        action: 'price_changed', area: 'prices', productId: product.id, productName: product.name,
        summary: `Changed the price of ${product.name} from ${words(product.needsPrice ? 0 : product.price)} to ${words(newPrice)}`,
        before: words(product.needsPrice ? 0 : product.price), after: words(newPrice),
      }, { tellOwner: tellOwner && single });
      batch.update(doc(db, 'products', product.id), { price: newPrice, needsPrice: price === null, updatedAt: at, activityId });
      if (newPrice !== product.price) {
        const ref = doc(collection(db, 'priceHistory'));
        batch.set(ref, { id: ref.id, productId: product.id, productName: product.name, oldPrice: product.price, newPrice, ...signedBy(actor), at });
      }
    }
    await batch.commit();
  };
  const parts = Array.from({ length: Math.ceil(todo.length / PRICES_PER_WRITE) }, (_, i) => todo.slice(i * PRICES_PER_WRITE, (i + 1) * PRICES_PER_WRITE));
  await attempt(actor, { action: 'price_changed', area: 'prices', summary: `Change the price of ${single ? todo[0].product.name : `${todo.length} products`}`, ...(single ? { productId: todo[0].product.id, productName: todo[0].product.name } : {}) }, async () => {
    for (let i = 0; i < parts.length; i += 4) await Promise.all(parts.slice(i, i + 4).map(save));
  });
  // One alert for the whole list, not one for every product.
  if (tellOwner && todo.length > 1) {
    await recordAlone(actor, { action: 'price_changed', area: 'prices', summary: `Changed the prices of ${todo.length} products` }, { tellOwner: true }).catch(err => console.error('Price alert', err));
  }
  return todo.length;
}

const hasPrice = (p: Product) => !p.needsPrice && p.price > 0;

// ---------------------------------------------------------------------------
// Categories (editable; products store the category id, so renaming never touches products)
// ---------------------------------------------------------------------------

export const categoryIdFromLabel = (label: string) =>
  label.trim().toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'category';

const cleanLabel = (label: string) => {
  const value = label.trim().replace(/\s+/g, ' ');
  if (value.length < 2 || value.length > 40) throw new OperationError('A category name needs 2 to 40 characters.');
  return value;
};

/**
 * Saves the starting categories to the database the first time staff edit categories, so from then
 * on every category (including the defaults) can be renamed, reordered or deleted.
 */
async function ensureCategoriesSaved(current: Category[], saved: boolean) {
  if (saved) return;
  const batch = writeBatch(db);
  const at = nowIso();
  for (const c of current) batch.set(doc(db, 'categories', c.id), { id: c.id, label: c.label, order: c.order, createdAt: at, updatedAt: at });
  await batch.commit();
}

export async function createCategory(label: string, current: Category[], saved: boolean, actor: Actor): Promise<Category> {
  const name = cleanLabel(label);
  if (current.some(c => c.label.toLowerCase() === name.toLowerCase())) throw new OperationError(`There is already a category called "${name}".`);
  await ensureCategoriesSaved(current, saved);
  let id = categoryIdFromLabel(name);
  if (id === UNCATEGORIZED || id === 'all' || current.some(c => c.id === id)) id = `${id}-${Date.now().toString(36)}`;
  const at = nowIso();
  const category: Category = { id, label: name, order: Math.max(0, ...current.map(c => c.order)) + 10, createdAt: at, updatedAt: at };
  const batch = writeBatch(db);
  batch.set(doc(db, 'categories', id), category);
  recordActivity(batch, actor, { action: 'category_changed', area: 'products', summary: `Created the category ${name}`, after: name });
  await batch.commit();
  return category;
}

export async function renameCategory(id: string, label: string, current: Category[], saved: boolean, actor: Actor): Promise<void> {
  const name = cleanLabel(label);
  if (current.some(c => c.id !== id && c.label.toLowerCase() === name.toLowerCase())) throw new OperationError(`There is already a category called "${name}".`);
  await ensureCategoriesSaved(current, saved);
  const before = current.find(c => c.id === id)?.label;
  const batch = writeBatch(db);
  batch.set(doc(db, 'categories', id), { label: name, updatedAt: nowIso() }, { merge: true });
  recordActivity(batch, actor, { action: 'category_changed', area: 'products', summary: `Renamed the category ${before} to ${name}`, before, after: name });
  await batch.commit();
}

/** Moves a category one place up or down in the shop's list. */
export async function moveCategory(id: string, direction: -1 | 1, current: Category[], saved: boolean, actor: Actor): Promise<void> {
  const i = current.findIndex(c => c.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= current.length) return;
  await ensureCategoriesSaved(current, saved);
  const batch = writeBatch(db);
  const at = nowIso();
  // Re-number everything so the order is always clean (10, 20, 30...).
  const reordered = [...current];
  [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
  reordered.forEach((c, k) => batch.set(doc(db, 'categories', c.id), { order: (k + 1) * 10, updatedAt: at }, { merge: true }));
  recordActivity(batch, actor, {
    action: 'category_changed', area: 'products', summary: `Moved the category ${current[i].label} ${direction < 0 ? 'up' : 'down'}`, before: `Place ${i + 1}`, after: `Place ${j + 1}`,
  });
  await batch.commit();
}


/** Puts products into a category (in batches, so hundreds of products can be moved at once). */
export async function moveProductsToCategory(products: Pick<Product, 'id' | 'name'>[], category: { id: string; label: string }, actor: Actor): Promise<void> {
  const at = nowIso();
  for (let i = 0; i < products.length; i += 400) {
    const batch = writeBatch(db);
    const part = products.slice(i, i + 400);
    const entry = {
      action: 'category_moved', area: 'products' as const, ...(part.length === 1 ? { productId: part[0].id, productName: part[0].name } : {}),
      summary: `Moved ${part.length === 1 ? part[0].name : `${part.length} products`} to ${category.label}`, before: part.map(p => p.name).join(', '), after: category.label,
    };
    await attempt(actor, entry, () => {
      const activityId = recordActivity(batch, actor, entry);
      for (const p of part) batch.update(doc(db, 'products', p.id), { category: category.id, updatedAt: at, activityId });
      return batch.commit();
    });
  }
}

/**
 * Deletes a category. Its products are moved to another category (or Uncategorized) first, so no
 * product is ever lost or left pointing at a category that no longer exists.
 */
export async function deleteCategory(id: string, products: Pick<Product, 'id' | 'name'>[], moveTo: { id: string; label: string }, current: Category[], saved: boolean, actor: Actor): Promise<void> {
  if (moveTo.id === id) throw new OperationError('Choose a different category for its products.');
  await ensureCategoriesSaved(current, saved);
  await moveProductsToCategory(products, moveTo, actor);
  const label = current.find(c => c.id === id)?.label ?? id;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'categories', id));
  recordActivity(batch, actor, { action: 'category_changed', area: 'products', summary: `Deleted the category ${label}`, before: `${label}, ${products.length} products`, after: `Products moved to ${moveTo.label}` });
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Spreadsheet import (QuickBooks POS item export)
// ---------------------------------------------------------------------------

export interface ImportRow {
  /** Item name exactly as in the spreadsheet. */
  name: string;
  /** Regular Price from the spreadsheet: the starting selling price (SP). 0 or missing means no confirmed price. */
  regularPrice: number | null;
}

export const importKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Stable id from the name, so importing the same file again finds the same documents. */
export function importProductId(name: string): string {
  const key = importKey(name);
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (Math.imul(31, hash) + key.charCodeAt(i)) | 0;
  const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'item';
  return `qb-${slug}-${(hash >>> 0).toString(36)}`;
}

export interface ImportPlan {
  toAdd: ImportRow[];
  /** Already in the catalogue (same name, ignoring case and spacing), so left untouched. */
  existing: string[];
  /** Repeated inside the file itself; only the first row is used. */
  repeatedInFile: { name: string; kept: ImportRow; ignored: ImportRow[] }[];
}

/** Works out what an import would add, without writing anything. */
export function planImport(rows: ImportRow[], catalogue: Product[]): ImportPlan {
  const inCatalogue = new Set(catalogue.map(p => productNameKey(p.name)));
  const idsInCatalogue = new Set(catalogue.map(p => p.id));
  const seen = new Map<string, { kept: ImportRow; ignored: ImportRow[] }>();
  const toAdd: ImportRow[] = [];
  const existing: string[] = [];
  for (const row of rows) {
    const key = productNameKey(row.name);
    if (!key) continue;
    const prior = seen.get(key);
    if (prior) { prior.ignored.push(row); continue; }
    seen.set(key, { kept: row, ignored: [] });
    if (inCatalogue.has(key) || idsInCatalogue.has(importProductId(row.name))) existing.push(row.name);
    else toAdd.push(row);
  }
  const repeatedInFile = [...seen.values()].filter(v => v.ignored.length).map(v => ({ name: v.kept.name, ...v }));
  return { toAdd, existing, repeatedInFile };
}

export const IMPORT_PLACEHOLDER_IMAGE = '/images/product-placeholder.svg';

/**
 * Adds the planned products. Each one keeps its original name, goes to Uncategorized, has 0 stock
 * (the spreadsheet has no stock levels) and keeps its Regular Price as the starting selling price.
 * Items without a price are saved with needsPrice, hidden from customers until a price is set.
 * Cost columns in the file are ignored: SP is the only price the app keeps.
 */
export async function importProducts(plan: ImportPlan, actor: Actor, source = 'qb-pos-import'): Promise<number> {
  const at = nowIso();
  let written = 0;
  for (let i = 0; i < plan.toAdd.length; i += 200) {
    const batch = writeBatch(db);
    const activityId = recordActivity(batch, actor, { action: 'product_added', area: 'products', summary: `Imported ${plan.toAdd.slice(i, i + 200).length} products from a file` });
    for (const row of plan.toAdd.slice(i, i + 200)) {
      const id = importProductId(row.name);
      const priced = typeof row.regularPrice === 'number' && row.regularPrice > 0;
      const product: Product = {
        id,
        name: row.name.trim(),
        category: UNCATEGORIZED,
        price: priced ? Math.round(row.regularPrice!) : 0,
        description: '',
        unit: guessWholesaleUnit(row.name).unit,
        imageUrl: IMPORT_PLACEHOLDER_IMAGE,
        inStock: false,
        stockCount: 0,
        prepTimeMinutes: 5,
        active: true,
        source,
        ...(priced ? {} : { needsPrice: true }),
      };
      batch.set(doc(db, 'products', id), { ...product, activityId, createdAt: at, updatedAt: at, stockUpdatedAt: at });
      written++;
    }
    await batch.commit();
  }
  return written;
}

/** Lets a customer use their account, or stops them (staff with the normal customers permission). */
export async function setCustomerActive(customer: Pick<UserProfile, 'id' | 'name'>, active: boolean, actor: Actor): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', customer.id), { status: active ? 'active' : 'deactivated', updatedAt: nowIso() });
  recordActivity(batch, actor, {
    action: active ? 'customer_reactivated' : 'customer_deactivated', area: 'customers', customerName: customer.name,
    summary: `${active ? 'Reactivated' : 'Deactivated'} the customer account of ${customer.name}`,
    before: active ? 'Deactivated' : 'Active', after: active ? 'Active' : 'Deactivated',
  });
  await batch.commit();
}
