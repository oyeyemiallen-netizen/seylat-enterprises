import { Conversation, SupportMessage, SupportSide, SupportTopic } from '../types';

export const SUPPORT_TOPICS: { id: SupportTopic; label: string }[] = [
  { id: 'product', label: 'Product, price or availability' },
  { id: 'order', label: 'My order' },
  { id: 'payment', label: 'Payment' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'complaint', label: 'Complaint' },
  { id: 'suggestion', label: 'Suggestion' },
  { id: 'other', label: 'Something else' },
];
export const topicLabel = (t: SupportTopic) => SUPPORT_TOPICS.find(x => x.id === t)?.label ?? 'Enquiry';

export const conversationTitle = (c: Pick<Conversation, 'product' | 'order' | 'topic'>) =>
  c.product?.name ?? (c.order ? `Order ${c.order.orderNumber}` : topicLabel(c.topic));

export type Receipt = 'sending' | 'sent' | 'delivered' | 'read';
export const RECEIPT_LABELS: Record<Receipt, string> = { sending: 'Sending…', sent: 'Sent', delivered: 'Delivered', read: 'Read' };

/** How far one of my messages has got with the other side. */
export function receiptOf(m: Pick<SupportMessage, 'at' | 'pending'>, c: Conversation, mine: SupportSide): Receipt {
  if (m.pending) return 'sending';
  const read = mine === 'customer' ? c.staffReadAt : c.customerReadAt;
  const delivered = mine === 'customer' ? c.staffDeliveredAt : c.customerDeliveredAt;
  return read && read >= m.at ? 'read' : delivered && delivered >= m.at ? 'delivered' : 'sent';
}

/** Where an enquiry stands, for the customer: answered, or how far their last message has got. */
export function enquiryStatus(c: Conversation): string {
  if (c.lastFrom === 'staff') return 'Replied';
  const got = receiptOf({ at: c.lastAt, pending: false }, c, 'customer');
  return got === 'read' ? 'Read by customer care' : RECEIPT_LABELS[got];
}

export type InboxTab = 'new' | 'unread' | 'active' | 'replied' | 'resolved';
export const INBOX_TABS: { id: InboxTab; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'unread', label: 'Unread' },
  { id: 'active', label: 'Active' },
  { id: 'replied', label: 'Replied' },
  { id: 'resolved', label: 'Resolved' },
];

export function inInboxTab(c: Conversation, tab: InboxTab): boolean {
  if (tab === 'resolved') return c.status === 'resolved';
  if (c.status !== 'open') return false;
  if (tab === 'new') return !c.lastStaffAt; // nobody has replied yet
  if (tab === 'unread') return c.staffUnread > 0;
  if (tab === 'replied') return c.lastFrom === 'staff';
  return true;
}

/** Short time for lists: today's time, "Yesterday", or the date. */
export function shortWhen(at: number, now = Date.now()): string {
  const d = new Date(at);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return clock(at);
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
}
export const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const dayLabel = (at: number, now = Date.now()) => {
  const w = shortWhen(at, now);
  return w === clock(at) ? 'Today' : w;
};
