import { arrayUnion, collection, doc, runTransaction, writeBatch, DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import {
  CartItem,
  CustomerAgreement,
  DeliveryAddress,
  DiscountRecord,
  Order,
  OrderCharge,
  OrderEditRecord,
  OrderSnapshot,
  PaymentMethod,
  PaymentStatus,
  StoreProfile,
  UserProfile,
} from '../types';
import { countOf, formatUnits, isQuarterStep, lineValue, portionOf } from '../utils/purchaseOptions';
import { aboutOrder, Actor, historyEntry, inventoryEntry, newOrderNumber, OperationError, reserveStock } from './operations';
import { attempt, recordActivity, signedBy } from './activity';
import { notifyOrder } from './inbox';
import { computeDiscount, DiscountRequest, originalOrderAmount } from '../utils/discounts';
import { transferChargeAfterEdit, transferChargeFor } from '../utils/transferCharge';
import { addressLine, formatMoney, nowIso } from '../utils/format';

/**
 * Staff order management: editing an order's contents and charges, and creating orders on a customer's
 * behalf. Every change is one transaction: the order, the stock it moves, and a permanent record in
 * orderEdits with the order before and after. Editing never changes the delivery status, never marks
 * money as received, and never touches payment records already made.
 */

export const MAX_ORDER_LINES = 60;

/** What staff build in the order editor. */
export interface OrderDraft {
  items: CartItem[];
  /** Transportation cost. null: not set yet (the order waits for it, like an app order). */
  deliveryFee: number | null;
  charges: OrderCharge[];
  discountRequests: DiscountRequest[];
  tip: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  address: DeliveryAddress;
  paymentMethod: PaymentMethod;
  /** Normal limits staff chose to override, in words (kept in the edit record). */
  overrides: string[];
  /** Why the order was changed or created (kept in the edit record; not shown to the customer). */
  reason: string;
}

export interface DraftTotals {
  subtotal: number;
  discount: number;
  discountLines: ReturnType<typeof computeDiscount>['lines'];
  deliveryFee: number;
  extraCharges: number;
  /** Set from the payment method; staff do not type it. */
  bankTransferCharge: number;
  tip: number;
  total: number;
}

const whole = (n: number) => Math.round(Number.isFinite(n) ? n : 0);

/** Totals for a draft, worked out the same way as for app orders (discounts only ever come off products). */
export function draftTotals(draft: Pick<OrderDraft, 'items' | 'deliveryFee' | 'charges' | 'discountRequests' | 'tip'>, bankTransferCharge = 0): DraftTotals {
  const subtotal = whole(draft.items.reduce((s, i) => s + lineValue(i), 0));
  const { lines, total: discount } = computeDiscount(draft.items, draft.discountRequests);
  const deliveryFee = Math.max(0, whole(draft.deliveryFee ?? 0));
  const extraCharges = whole(draft.charges.reduce((s, c) => s + c.amount, 0));
  const tip = Math.max(0, whole(draft.tip));
  return { subtotal, discount, discountLines: lines, deliveryFee, extraCharges, bankTransferCharge, tip, total: subtotal + deliveryFee + tip + extraCharges + bankTransferCharge - discount };
}

/** An editable copy of an order. */
export function draftFromOrder(order: Order): OrderDraft {
  return {
    items: order.items.map(i => ({ ...i, product: { ...i.product } })),
    deliveryFee: order.status === 'awaiting_transport_fee' ? null : order.deliveryFee,
    charges: (order.charges ?? []).map(c => ({ ...c })),
    discountRequests: (order.discountLines ?? []).map(({ amount: _amount, ...r }) => r),
    tip: order.tip,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail ?? '',
    address: { ...order.deliveryAddress },
    paymentMethod: order.paymentMethod,
    overrides: [],
    reason: '',
  };
}

/** Money already verified for an order (legacy paid orders without amountReceived count as paid in full). */
const receivedOf = (o: Order) => (typeof o.amountReceived === 'number' ? o.amountReceived : o.paymentStatus === 'paid' ? o.total : 0);

/** What an edit does to the payment: the balance still to pay or the difference to refund. */
export function paymentImpact(order: Order, newTotal: number) {
  const received = receivedOf(order);
  const balanceDue = received > 0 || order.paymentStatus !== 'pending' ? Math.max(0, newTotal - received) : newTotal;
  const refundDue = Math.max(0, received - newTotal);
  // Extra money is never marked as paid: a paid order that now costs more becomes partly paid.
  const paymentStatus: PaymentStatus = order.paymentStatus === 'paid' && newTotal > received ? 'partial' : order.paymentStatus;
  return { received, balanceDue, refundDue, paymentStatus };
}

export function snapshotOf(o: { items: CartItem[]; subtotal: number; deliveryFee: number; extraCharges?: number; charges?: OrderCharge[]; bankTransferCharge?: number; discount: number; total: number; customerName: string; customerPhone: string; customerEmail?: string; deliveryAddress: DeliveryAddress }): OrderSnapshot {
  return {
    items: o.items.map(i => ({
      productId: i.product.id,
      name: i.product.name,
      quantity: i.quantity,
      ...(portionOf(i) !== 'full' ? { portion: portionOf(i) } : {}),
      price: i.product.price,
      ...(i.listPrice !== undefined && i.listPrice !== i.product.price ? { listPrice: i.listPrice } : {}),
      ...(i.product.unit ? { unit: i.product.unit } : {}),
    })),
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    extraCharges: o.extraCharges ?? 0,
    charges: o.charges ?? [],
    ...(o.bankTransferCharge ? { bankTransferCharge: o.bankTransferCharge } : {}),
    discount: o.discount,
    total: o.total,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    customerEmail: o.customerEmail ?? '',
    address: addressLine(o.deliveryAddress),
  };
}

/** Problems that stop a draft being saved. */
export function draftProblems(draft: OrderDraft, totals: DraftTotals): string[] {
  const p: string[] = [];
  if (draft.items.length === 0) p.push('Add at least one product.');
  if (draft.items.length > MAX_ORDER_LINES) p.push(`An order can have at most ${MAX_ORDER_LINES} lines.`);
  draft.items.forEach(i => {
    if (!(i.quantity > 0) || !Number.isInteger(countOf(i))) p.push(`Enter a quantity ${i.product.name} is sold in.`);
    if (!Number.isInteger(i.product.price) || i.product.price < 0) p.push(`Enter a whole naira price for ${i.product.name}.`);
  });
  draft.charges.forEach(c => {
    if (!c.label.trim()) p.push('Give every extra charge a name.');
    if (!Number.isInteger(c.amount) || c.amount <= 0) p.push(`Enter a whole naira amount above 0 for ${c.label.trim() || 'each extra charge'}.`);
  });
  if (draft.deliveryFee !== null && (!Number.isFinite(draft.deliveryFee) || draft.deliveryFee < 0)) p.push('Enter a transportation cost of 0 or more.');
  if (totals.discount > totals.subtotal) p.push('The discount cannot be more than the products are worth.');
  if (draft.customerName.trim().length < 2) p.push("Enter the customer's name.");
  if (draft.customerPhone.replace(/\D/g, '').length < 7) p.push("Enter the customer's phone number.");
  if (draft.address.street.trim().length < 3 || draft.address.city.trim().length < 2) p.push('Enter the delivery street and city.');
  return [...new Set(p)];
}

const qtyMap = (items: CartItem[]) => {
  const m = new Map<string, { qty: number; name: string }>();
  items.forEach(i => m.set(i.product.id, { qty: (m.get(i.product.id)?.qty ?? 0) + i.quantity, name: i.product.name }));
  return m;
};

const cleanItems = (items: CartItem[]): CartItem[] =>
  items.map(i => ({
    product: { ...i.product, price: whole(i.product.price) },
    quantity: i.quantity,
    ...(portionOf(i) !== 'full' ? { portion: portionOf(i) } : {}),
    ...(i.specialInstructions ? { specialInstructions: i.specialInstructions } : {}),
    ...(i.listPrice !== undefined && whole(i.listPrice) !== whole(i.product.price) ? { listPrice: whole(i.listPrice) } : {}),
    ...(i.overrideNote?.trim() ? { overrideNote: i.overrideNote.trim().slice(0, 200) } : {}),
  }));

const cleanCharges = (charges: OrderCharge[]): OrderCharge[] =>
  charges.map(c => ({ id: c.id, label: c.label.trim().slice(0, 60), amount: whole(c.amount) }));

const cleanAddress = (a: DeliveryAddress, name: string, phone: string): DeliveryAddress => JSON.parse(JSON.stringify({
  ...a,
  fullName: a.fullName?.trim() || name.trim(),
  phone: a.phone?.trim() || phone.trim(),
  street: a.street.trim(),
  city: a.city.trim(),
  landmark: a.landmark?.trim() || undefined,
  deliveryNotes: a.deliveryNotes?.trim() || undefined,
  postalCode: a.postalCode ?? '',
  dropOffType: a.dropOffType ?? 'hand_in_person',
}));

function customerNote(totals: { total: number }, impact: { received: number; balanceDue: number; refundDue: number }, sym = '₦') {
  return [
    `Your order was updated by Seylat Enterprises. New total: ${formatMoney(totals.total, sym)}.`,
    impact.received > 0 && impact.balanceDue > 0 ? `You have paid ${formatMoney(impact.received, sym)}; balance to pay: ${formatMoney(impact.balanceDue, sym)}.` : '',
    impact.refundDue > 0 ? `You have paid ${formatMoney(impact.received, sym)}; ${formatMoney(impact.refundDue, sym)} is due back to you.` : '',
  ].filter(Boolean).join(' ');
}

/**
 * Saves staff changes to an existing order. Stock moves only for orders whose items are reserved:
 * added units come out of inventory, removed units go back. The delivery status never changes.
 */
export async function saveOrderEdit(orderId: string, draft: OrderDraft, actor: Actor): Promise<void> {
  if (draft.reason.trim().length < 3) throw new OperationError('Say briefly why the order is being changed.');
  const { changed, text } = await attempt(actor, { action: 'order_edited', area: 'orders', summary: 'Edit an order', orderId, reason: draft.reason.trim() }, () => runTransaction(db, async tx => {
    const ref = doc(db, 'orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new OperationError('Order not found.');
    const order = snap.data() as Order;
    if (order.status === 'cancelled') throw new OperationError('Cancelled orders cannot be edited.');
    if (order.paymentStatus === 'refunded') throw new OperationError('Refunded orders cannot be edited.');

    // The transportation cost of an order still waiting for it is set with "Save & send invoice".
    const effective: OrderDraft = { ...draft, deliveryFee: order.status === 'awaiting_transport_fee' ? 0 : draft.deliveryFee ?? order.deliveryFee };
    const transferCharge = transferChargeAfterEdit(order, draft.paymentMethod);
    const totals = draftTotals(effective, transferCharge ?? 0);
    const problems = draftProblems(effective, totals);
    if (problems.length) throw new OperationError(problems.join(' '));

    const items = cleanItems(draft.items);
    const charges = cleanCharges(draft.charges);
    const address = cleanAddress(draft.address, draft.customerName, draft.customerPhone);

    // Stock: only while the order's items are out of inventory.
    const stockLive = order.stockDeducted && !order.stockRestored;
    const before = qtyMap(order.items);
    const after = qtyMap(items);
    const changedIds = [...new Set([...before.keys(), ...after.keys()])].filter(id => (after.get(id)?.qty ?? 0) !== (before.get(id)?.qty ?? 0));
    const productRefs = stockLive ? changedIds.map(id => doc(db, 'products', id)) : [];
    const productSnaps = await Promise.all(productRefs.map(r => tx.get(r)));
    const stockChanges: OrderEditRecord['stockChanges'] = [];
    const shortages: string[] = [];
    productSnaps.forEach((ps, k) => {
      const id = changedIds[k];
      const delta = (after.get(id)?.qty ?? 0) - (before.get(id)?.qty ?? 0); // units the order needs extra
      const name = after.get(id)?.name ?? before.get(id)?.name ?? id;
      if (!ps.exists()) { if (delta > 0) shortages.push(`${name} no longer exists`); return; }
      const stock = (ps.data() as { stockCount: number }).stockCount;
      if (delta > 0 && stock < delta) shortages.push(`${name}: ${formatUnits(stock)} in stock, ${formatUnits(delta)} more needed`);
      stockChanges.push({ productId: id, productName: name, delta: -delta });
    });
    if (shortages.length) throw new OperationError(`Not enough stock — ${shortages.join('; ')}. Restock first (Inventory) or lower the quantity.`);

    const impact = paymentImpact(order, totals.total);
    const oldSnap = snapshotOf(order);
    const newSnap = snapshotOf({ ...totals, items, charges, customerName: draft.customerName.trim(), customerPhone: draft.customerPhone.trim(), customerEmail: draft.customerEmail.trim(), deliveryAddress: address });
    const linesChanged = JSON.stringify(totals.discountLines) !== JSON.stringify(order.discountLines ?? []);
    if (JSON.stringify(oldSnap) === JSON.stringify(newSnap) && !linesChanged && draft.paymentMethod === order.paymentMethod) throw new OperationError('Nothing changed.');

    const at = nowIso();
    const activityId = recordActivity(tx, actor, {
      action: 'order_edited', area: 'orders', ...aboutOrder(order), reason: draft.reason.trim(), summary: `Edited order ${order.orderNumber}`,
      ...describeOrderChange(oldSnap, newSnap),
    });
    productSnaps.forEach((ps, k) => {
      if (!ps.exists()) return;
      const id = changedIds[k];
      const p = ps.data() as { id: string; name: string; stockCount: number };
      const delta = (after.get(id)?.qty ?? 0) - (before.get(id)?.qty ?? 0);
      const next = p.stockCount - delta;
      tx.update(productRefs[k], { stockCount: next, inStock: next > 0, stockUpdatedAt: at, updatedAt: at, activityId });
      const log = inventoryEntry(actor, { id, name: p.name }, delta > 0 ? 'order_deduction' : 'order_restoration', p.stockCount, next, {
        orderId, orderNumber: order.orderNumber, reason: `Order edited: ${delta > 0 ? `${formatUnits(delta)} added` : `${formatUnits(-delta)} removed`}`,
      });
      tx.set(log.ref, log.data);
    });

    const editCount = (order.editCount ?? 0) + 1;
    const changes = JSON.parse(JSON.stringify({
      items,
      subtotal: totals.subtotal,
      deliveryFee: totals.deliveryFee,
      extraCharges: totals.extraCharges,
      charges,
      ...(transferCharge !== undefined ? { bankTransferCharge: transferCharge } : {}),
      discount: totals.discount,
      discountLines: totals.discountLines,
      total: totals.total,
      customerName: draft.customerName.trim(),
      customerPhone: draft.customerPhone.trim(),
      customerEmail: draft.customerEmail.trim(),
      deliveryAddress: address,
      paymentMethod: draft.paymentMethod,
      paymentStatus: impact.paymentStatus,
      ...(linesChanged ? { discountUpdatedAt: at, discountUpdatedBy: actor.uid, discountUpdatedByName: actor.name } : {}),
      editCount,
      lastEditAt: at,
      lastEditBy: actor.uid,
      lastEditByName: actor.name,
      updatedAt: at,
    }));
    tx.update(ref, { ...changes, activityId, statusHistory: arrayUnion(historyEntry(actor, order.status, customerNote(totals, impact))) });

    if (linesChanged || totals.discount !== order.discount) {
      const recRef = doc(collection(db, 'discountRecords'));
      const record: DiscountRecord = {
        id: recRef.id, kind: 'order', action: totals.discount === 0 ? 'removed' : (order.discount ?? 0) === 0 ? 'applied' : 'changed',
        customerId: order.customerId, customerName: draft.customerName.trim(), orderId, orderNumber: order.orderNumber,
        originalAmount: originalOrderAmount(totals), discountAmount: totals.discount, finalAmount: totals.total,
        lines: totals.discountLines, approvedBy: actor.uid, approvedByName: actor.name, by: actor.uid, ...(actor.role === 'acting' ? { byRole: 'acting' as const } : {}), at,
        note: `Order edited: ${draft.reason.trim().slice(0, 250)}`,
      };
      tx.set(recRef, JSON.parse(JSON.stringify(record)));
    }

    writeEditRecord(tx, {
      orderId, orderNumber: order.orderNumber, customerId: order.customerId, kind: 'edited', reason: draft.reason,
      before: oldSnap, after: newSnap, stockChanges, overrides: draft.overrides,
      amountReceived: impact.received, balanceDue: impact.balanceDue, refundDue: impact.refundDue,
    }, actor, at);
    return { changed: { ...order, total: totals.total } as Order, text: customerNote(totals, impact) };
  }));
  notifyOrder(changed, 'order_updated', text.replace('Your order was', `Order ${changed.orderNumber} was`));
}

/** What an edit changed, in words: the lines and amounts that differ, before and after. */
function describeOrderChange(before: OrderSnapshot, after: OrderSnapshot): { before: string; after: string } {
  const line = (s: OrderSnapshot, name: string) => s.items.filter(i => i.name === name).map(i => `${formatUnits(i.quantity)} × ${name} at ${formatMoney(i.price, '₦')}`).join(' + ') || `no ${name}`;
  const names = [...new Set([...before.items, ...after.items].map(i => i.name))].filter(n => line(before, n) !== line(after, n));
  const amounts = ([['deliveryFee', 'Transportation'], ['extraCharges', 'Extra charges'], ['discount', 'Discount'], ['total', 'Total']] as const).filter(([k]) => before[k] !== after[k]);
  const details = ([['customerName', 'Customer'], ['customerPhone', 'Phone'], ['address', 'Address']] as const).filter(([k]) => before[k] !== after[k]);
  const words = (s: OrderSnapshot) => [
    ...amounts.map(([k, w]) => `${w} ${formatMoney(s[k], '₦')}`), ...names.map(n => line(s, n)), ...details.map(([k, w]) => `${w}: ${s[k]}`),
  ].join('; ');
  return { before: words(before), after: words(after) };
}

function writeEditRecord(
  tx: { set: (ref: DocumentReference, data: object) => unknown },
  data: Omit<OrderEditRecord, 'id' | 'by' | 'byName' | 'byRole' | 'at'>,
  actor: Actor,
  at: string
) {
  const ref = doc(collection(db, 'orderEdits'));
  const record: OrderEditRecord = {
    ...data,
    reason: data.reason.trim().slice(0, 500),
    overrides: data.overrides.map(o => o.slice(0, 200)).slice(0, 60),
    id: ref.id, ...signedBy(actor), at,
  };
  tx.set(ref, JSON.parse(JSON.stringify(record)));
}

/** Who a staff-created order is for: a registered customer, or someone without an account. */
export type OrderCustomer = { kind: 'registered'; profile: UserProfile } | { kind: 'guest' };

/**
 * Creates an order on a customer's behalf (offline or negotiated orders). With a transportation cost the
 * invoice is issued at once and the items are reserved, exactly as when staff set the fee on an app order;
 * without one, the order waits for it. Nothing is marked as paid.
 */
export async function createStaffOrder(draft: OrderDraft, customer: OrderCustomer, store: StoreProfile, actor: Actor): Promise<Order> {
  const totals = draftTotals(draft, transferChargeFor(draft.paymentMethod));
  const problems = draftProblems(draft, totals);
  if (problems.length) throw new OperationError(problems.join(' '));
  const items = cleanItems(draft.items);
  const charges = cleanCharges(draft.charges);
  const address = cleanAddress(draft.address, draft.customerName, draft.customerPhone);
  const ref = doc(collection(db, 'orders'));
  const customerId = customer.kind === 'registered' ? customer.profile.id : `guest-${ref.id}`;
  const invoiced = draft.deliveryFee !== null;
  const at = nowIso();
  const order: Order = {
    id: ref.id,
    orderNumber: newOrderNumber(),
    customerId,
    customerName: draft.customerName.trim(),
    customerPhone: draft.customerPhone.trim(),
    customerEmail: draft.customerEmail.trim(),
    createdAt: at,
    updatedAt: at,
    items,
    status: invoiced ? 'awaiting_payment' : 'awaiting_transport_fee',
    subtotal: totals.subtotal,
    deliveryFee: invoiced ? totals.deliveryFee : 0,
    tip: totals.tip,
    extraCharges: totals.extraCharges,
    charges,
    bankTransferCharge: totals.bankTransferCharge,
    discount: totals.discount,
    discountLines: totals.discountLines,
    total: totals.total,
    amountReceived: 0,
    deliveryAddress: address,
    paymentMethod: draft.paymentMethod,
    paymentStatus: 'pending',
    estimatedDeliveryTimeMinutes: Math.round((store.estimatedDeliveryMin + store.estimatedDeliveryMax) / 2),
    statusHistory: [{
      status: invoiced ? 'awaiting_payment' : 'awaiting_transport_fee', at, ...signedBy(actor),
      note: invoiced
        ? `Order created for you by Seylat Enterprises. Your invoice is ready: please pay ${formatMoney(totals.total, '₦')}.`
        : 'Order created for you by Seylat Enterprises. The transportation cost will be added after your address is reviewed.',
    }],
    stockDeducted: invoiced,
    source: 'admin',
    createdByStaff: { uid: actor.uid, name: actor.name },
    ...(customer.kind === 'guest' ? { guestCustomer: true } : {}),
    ...(invoiced ? { transportFeeSetAt: at, transportFeeSetBy: actor.uid, transportFeeSetByName: actor.name, invoiceIssuedAt: at } : {}),
  };

  const entry = {
    action: 'order_created', area: 'orders' as const, ...aboutOrder(order), reason: draft.reason.trim(),
    summary: `Created order ${order.orderNumber} for ${order.customerName}`, after: `${items.length} ${items.length === 1 ? 'product' : 'products'}, total ${formatMoney(order.total, '₦')}`,
  };
  await attempt(actor, entry, () => runTransaction(db, async tx => {
    const productRefs = invoiced ? items.map(i => doc(db, 'products', i.product.id)) : [];
    const productSnaps = await Promise.all(productRefs.map(r => tx.get(r)));
    const activityId = recordActivity(tx, actor, entry);
    if (invoiced) reserveStock(tx, order, order.id, productRefs, productSnaps, actor, at, activityId);
    tx.set(ref, { ...JSON.parse(JSON.stringify(order)), activityId });
    if (order.discount > 0) {
      const recRef = doc(collection(db, 'discountRecords'));
      const record: DiscountRecord = {
        id: recRef.id, kind: 'order', action: 'applied', customerId, customerName: order.customerName, orderId: order.id, orderNumber: order.orderNumber,
        originalAmount: originalOrderAmount(order), discountAmount: order.discount, finalAmount: order.total, lines: order.discountLines,
        approvedBy: actor.uid, approvedByName: actor.name, by: actor.uid, ...(actor.role === 'acting' ? { byRole: 'acting' as const } : {}), at, note: 'Order created by staff.',
      };
      tx.set(recRef, JSON.parse(JSON.stringify(record)));
    }
    writeEditRecord(tx, {
      orderId: order.id, orderNumber: order.orderNumber, customerId, kind: 'created', reason: draft.reason.trim() || 'Order created by staff',
      after: snapshotOf(order), stockChanges: invoiced ? [...qtyMap(items)].map(([productId, v]) => ({ productId, productName: v.name, delta: -v.qty })) : [],
      overrides: draft.overrides, amountReceived: 0, balanceDue: order.total, refundDue: 0,
    }, actor, at);
  }));
  notifyOrder(order, invoiced ? 'awaiting_payment' : 'order_placed');
  return order;
}

// ---------------------------------------------------------------------------
// Customer special arrangements (staff with the discounts permission)
// ---------------------------------------------------------------------------

export async function saveCustomerAgreement(
  customer: Pick<UserProfile, 'id' | 'name'>,
  data: Pick<CustomerAgreement, 'specialPrices' | 'limits' | 'note'>,
  actor: Actor
): Promise<void> {
  const specialPrices = data.specialPrices.filter(s => s.productId && Number.isInteger(s.price) && s.price >= 0);
  const limits = data.limits.filter(l => l.productId && isQuarterStep(l.maxQty) && l.maxQty > 0);
  if (specialPrices.length > 200 || limits.length > 200) throw new OperationError('An arrangement can list at most 200 products of each kind.');
  const agreement: CustomerAgreement = {
    customerId: customer.id,
    customerName: customer.name,
    specialPrices,
    limits,
    ...(data.note?.trim() ? { note: data.note.trim().slice(0, 500) } : {}),
    updatedAt: nowIso(),
    updatedBy: actor.uid,
    updatedByName: actor.name,
  };
  const batch = writeBatch(db);
  batch.set(doc(db, 'customerAgreements', customer.id), agreement);
  recordActivity(batch, actor, {
    action: 'customer_agreement', area: 'customers', customerName: customer.name, summary: `Saved the special arrangement for ${customer.name}`,
    after: `${specialPrices.length} special prices, ${limits.length} quantity limits`,
  });
  await batch.commit();
}

export async function removeCustomerAgreement(customer: Pick<UserProfile, 'id' | 'name'>, actor: Actor): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'customerAgreements', customer.id));
  recordActivity(batch, actor, { action: 'customer_agreement', area: 'customers', customerName: customer.name, summary: `Removed the special arrangement for ${customer.name}` });
  await batch.commit();
}
