import { AlertCategory, AnnouncementKind, InboxItem, NewStaffAlert, Order, OrderNoticeKind } from '../types';
import { formatMoney, outstandingBalance } from './format';

export const ANNOUNCEMENT_KINDS: { id: AnnouncementKind; label: string }[] = [
  { id: 'new_product', label: 'New product' },
  { id: 'promotion', label: 'Promotion' },
  { id: 'discount', label: 'Discount' },
  { id: 'price_change', label: 'Price change' },
  { id: 'update', label: 'Business update' },
];
export const announcementLabel = (kind: string) => ANNOUNCEMENT_KINDS.find(k => k.id === kind)?.label ?? 'Announcement';

export const MAX_TITLE = 100;
export const MAX_BODY = 2000;
export const MAX_PRODUCTS = 6;
export const MAX_RECIPIENTS = 200;

/** The words of an automatic order or payment notification. `order` is the order after the change. */
export function orderNoticeText(kind: OrderNoticeKind, order: Order, detail = '', symbol = '₦'): { title: string; body: string } {
  const n = order.orderNumber;
  const money = (v: number) => formatMoney(v, symbol);
  switch (kind) {
    case 'order_placed': return order.source === 'admin'
      ? { title: 'Order created for you', body: `Seylat Enterprises created order ${n} for you. The transportation cost will be added after your address is reviewed.` }
      : { title: 'Order received', body: `We have received order ${n}. We will review your address, add the transportation cost and send your invoice.` };
    case 'awaiting_payment': return { title: 'Awaiting your payment', body: `The invoice for order ${n} is ready: ${money(outstandingBalance(order))} to pay. Open the order to see how to pay.` };
    case 'payment_confirmed': return { title: 'Payment confirmed', body: `We have received and confirmed your payment for order ${n}. Your official receipt is ready.` };
    case 'payment_partial': return { title: 'Part payment confirmed', body: `We have confirmed part of your payment for order ${n}. Balance to pay: ${money(outstandingBalance(order))}.` };
    case 'payment_rejected': return { title: 'Payment not verified', body: `We could not verify your payment for order ${n}${detail ? `: ${detail.replace(/[.\s]+$/, '')}` : ''}. Please check and send your payment details again.` };
    case 'payment_refunded': return { title: 'Payment refunded', body: `Your payment for order ${n} has been refunded.` };
    case 'processing': return { title: 'Order being processed', body: `We are packing order ${n}.` };
    case 'ready': return { title: 'Ready for delivery', body: `Order ${n} is packed and ready for delivery.` };
    case 'out_for_delivery': return { title: 'Order dispatched', body: `Order ${n} is on its way to you.` };
    case 'delivered': return { title: 'Order delivered', body: `Order ${n} has been delivered. Thank you for shopping with Seylat Enterprises.` };
    case 'cancelled': return { title: 'Order cancelled', body: `Order ${n} was cancelled${detail ? `: ${detail.replace(/[.\s]+$/, '')}` : ''}.` };
    case 'cancel_declined': return { title: 'Your order continues', body: `We could not cancel order ${n}${detail ? `: ${detail.replace(/[.\s]+$/, '')}` : ''}. Chat with us if you have a question.` };
    case 'order_updated': return { title: 'Order updated', body: detail || `Order ${n} was updated. New total: ${money(order.total)}.` };
  }
}

export const REPLY_TITLE = 'Reply from customer care';

/** What a customer's notification counts as in their alert settings. null: always alerts (money and cancellations). */
export function noticeCategory(i: Pick<InboxItem, 'kind' | 'channel'>): AlertCategory | null {
  if (i.channel === 'announcements' || i.kind === 'custom') return 'announcements';
  if (i.kind === 'support_reply') return 'chat';
  return ['order_placed', 'processing', 'ready', 'out_for_delivery', 'delivered'].includes(i.kind) ? 'orders' : null;
}

/** The words of an alert for staff. The same wording is used for alerts sent while the app is closed (functions/src/staffAlerts.ts). */
export function staffAlertText(a: NewStaffAlert): { title: string; body: string } {
  switch (a.kind) {
    case 'new_order': return { title: 'New order', body: `${a.customerName} placed order ${a.orderNumber}. Check the address and add the transportation cost.` };
    case 'cancel_request': return { title: 'Cancellation request', body: `${a.customerName} asks to cancel order ${a.orderNumber}.` };
    case 'payment_submitted': return { title: 'Payment to confirm', body: `${a.customerName} says order ${a.orderNumber} is paid. Check the account, then confirm.` };
    case 'complaint': return { title: 'Customer complaint', body: `${a.customerName}: ${a.text}` };
    case 'enquiry': return { title: 'New enquiry', body: `${a.customerName}: ${a.text}` };
    case 'message': return { title: 'New message', body: `${a.customerName}: ${a.text}` };
    case 'delegation_started': return { title: 'Acting Admin appointed', body: `${a.text}.` };
    case 'delegation_expired': return { title: 'Acting Admin access expired', body: `${a.text}.` };
    case 'delegation_revoked': return { title: 'Acting Admin access ended', body: `${a.text}.` };
    case 'signed_in': return { title: 'Acting Admin signed in', body: `${a.text}.` };
    case 'new_device': return { title: 'New device', body: `${a.text}. If you do not expect this, suspend the account.` };
    case 'two_devices': return { title: 'Account opened on two devices', body: `${a.text}.` };
    case 'failed_sign_ins': return { title: 'Wrong passwords', body: `${a.text}. If it was not them, suspend the account.` };
    case 'payment_confirmed': return { title: 'Payment confirmed by Acting Admin', body: `${a.customerName}: ${a.text}.` };
    case 'price_changed': return { title: 'Price changed by Acting Admin', body: `${a.customerName}: ${a.text}.` };
    case 'stock_changed': return { title: 'Large stock change by Acting Admin', body: `${a.customerName}: ${a.text}.` };
  }
}
