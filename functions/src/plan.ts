/**
 * Which emails a database change should produce. Pure functions, so the rules can be tested
 * without Firebase (see scripts/test.ts).
 */
import { Order, Product } from './types';

export type CustomerOrderEmail = 'received' | 'status' | 'dispatched' | 'delivered' | 'cancelled' | 'payment';
export type AdminOrderEmail = 'new_order' | 'payment' | 'cancelled';

export interface OrderEmailPlan {
  customer: CustomerOrderEmail[];
  admin: AdminOrderEmail[];
}

export function planOrderCreated(order: Order): OrderEmailPlan {
  if (order.status !== 'awaiting_transport_fee') return { customer: [], admin: [] };
  return { customer: ['received'], admin: ['new_order'] };
}

export function planOrderUpdated(before: Order, after: Order): OrderEmailPlan {
  const plan: OrderEmailPlan = { customer: [], admin: [] };

  if (before.status !== after.status) {
    switch (after.status) {
      case 'awaiting_payment': // transportation cost added, invoice ready
      case 'payment_verification':
      case 'processing':
      case 'ready':
        plan.customer.push('status');
        break;
      case 'out_for_delivery':
        plan.customer.push('dispatched');
        break;
      case 'delivered':
        plan.customer.push('delivered');
        break;
      case 'cancelled':
        plan.customer.push('cancelled');
        plan.admin.push('cancelled');
        break;
      default:
        break; // payment_confirmed is covered by the payment email below
    }
  }

  // Payment emails go out only when staff record the payment as received (verified).
  if (before.paymentStatus !== 'paid' && after.paymentStatus === 'paid') {
    plan.customer.push('payment');
    plan.admin.push('payment');
  }
  return plan;
}

export type StockAlert = 'out_of_stock' | 'low_stock';

/** Fires once when stock crosses a line, not on every sale below it. */
export function planStockAlert(before: Product, after: Product, storeDefaultThreshold = 5): StockAlert | null {
  if (after.active === false) return null;
  const was = Number(before.stockCount);
  const now = Number(after.stockCount);
  if (!Number.isFinite(was) || !Number.isFinite(now) || now >= was) return null;
  if (was > 0 && now <= 0) return 'out_of_stock';
  const threshold = after.lowStockThreshold ?? storeDefaultThreshold;
  if (was > threshold && now > 0 && now <= threshold) return 'low_stock';
  return null;
}

/** Firestore document id for an email's log entry. One id = at most one email, ever. */
export function emailKey(...parts: string[]): string {
  return parts
    .join('__')
    .replace(/[^A-Za-z0-9_\-]/g, '-')
    .slice(0, 400);
}
