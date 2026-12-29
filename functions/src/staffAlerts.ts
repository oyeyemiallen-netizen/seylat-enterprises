/**
 * Alerts for staff about orders and payments. The web app saves them (src/services/staffAlerts.ts); this makes
 * sure of it when the customer's phone lost its connection straight after ordering or paying. The ids are the
 * same as the app's, so an event can never have two alerts. Pure functions, so they can be tested on their own.
 */
import { Order } from './types';

export type StaffArea = 'orders' | 'payments' | 'support';

export interface StaffAlertRecord {
  id: string;
  kind: 'new_order' | 'cancel_request' | 'payment_submitted';
  orderId: string;
  orderNumber: string;
  customerName: string;
}

export function planStaffAlerts(before: Order | null, after: Order): { area: StaffArea; alert: StaffAlertRecord }[] {
  const about = { orderId: after.id, orderNumber: after.orderNumber, customerName: after.customerName };
  const plan: { area: StaffArea; alert: StaffAlertRecord }[] = [];
  if (!before && after.status === 'awaiting_transport_fee' && after.source !== 'admin') {
    plan.push({ area: 'orders', alert: { id: `order-${after.id}`, kind: 'new_order', ...about } });
  }
  if (after.cancelRequest?.status === 'asked' && before?.cancelRequest?.at !== after.cancelRequest.at) {
    plan.push({ area: 'orders', alert: { id: `cancel-${after.id}-${after.cancelRequest.at}`, kind: 'cancel_request', ...about } });
  }
  if (after.paymentStatus === 'submitted' && before?.paymentStatus !== 'submitted' && after.paymentSubmission) {
    plan.push({ area: 'payments', alert: { id: `payment-${after.id}-${after.paymentSubmission.submittedAt}`, kind: 'payment_submitted', ...about } });
  }
  return plan;
}

/** The same words as staffAlertText() in the web app. */
export function staffAlertText(a: StaffAlertRecord): { title: string; body: string } {
  switch (a.kind) {
    case 'new_order': return { title: 'New order', body: `${a.customerName} placed order ${a.orderNumber}. Check the address and add the transportation cost.` };
    case 'cancel_request': return { title: 'Cancellation request', body: `${a.customerName} asks to cancel order ${a.orderNumber}.` };
    case 'payment_submitted': return { title: 'Payment to confirm', body: `${a.customerName} says order ${a.orderNumber} is paid. Check the account, then confirm.` };
  }
}
