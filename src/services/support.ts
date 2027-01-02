import {
  collection, doc, getDocFromServer, increment, limit, limitToLast, onSnapshot, orderBy, query, serverTimestamp,
  updateDoc, where, writeBatch, DocumentData, QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import { Conversation, Order, Product, SupportMessage, SupportOrderRef, SupportProductRef, SupportSide, SupportTopic, UserProfile } from '../types';
import { PLACEHOLDER_IMAGE } from './productImages';
import { alertStaff, messageAlert } from './staffAlerts';
import { notifyReply } from './inbox';
import { Actor, recordActivity } from './activity';
import { ms } from './time';

/**
 * Customer care messaging.
 *
 * conversations/{id} holds who it is with, what it is about, its status and a summary of the last message.
 * conversations/{id}/messages/{id} holds the messages, which can never be changed or removed. A message and the
 * conversation summary are always written together, and the database rules refuse one without the other.
 * Customers reach only their own conversations. Staff with the "support" permission reach them all; staff who
 * handle orders reach only the ones about an order.
 */
export const MAX_MESSAGE_LENGTH = 2000;

const conversations = () => collection(db, 'conversations');
const conversationRef = (id: string) => doc(db, 'conversations', id);
const messageRef = (conversationId: string, id: string) => doc(db, 'conversations', conversationId, 'messages', id);

/** Which conversations a staff member may open. The database rules hold the same list of topics. */
export type ChatScope = 'all' | 'orders';
const ORDER_TOPICS: SupportTopic[] = ['order', 'payment', 'delivery'];
const within = (scope: ChatScope) => (scope === 'orders' ? [where('topic', 'in', ORDER_TOPICS)] : []);

/** An id chosen before sending, and kept for retries, so sending twice can never create two messages. */
export const newSupportId = () => doc(conversations()).id;

function toConversation(d: QueryDocumentSnapshot<DocumentData>): Conversation {
  const c = d.data({ serverTimestamps: 'estimate' });
  return {
    id: d.id,
    customerId: c.customerId,
    customerName: c.customerName ?? '',
    customerPhone: c.customerPhone ?? '',
    customerEmail: c.customerEmail ?? '',
    topic: c.topic,
    product: c.product,
    order: c.order,
    status: c.status,
    createdAt: ms(c.createdAt) ?? 0,
    lastAt: ms(c.lastAt) ?? 0,
    lastText: c.lastText ?? '',
    lastFrom: c.lastFrom,
    lastMessageId: c.lastMessageId,
    lastCustomerAt: ms(c.lastCustomerAt),
    lastStaffAt: ms(c.lastStaffAt),
    customerUnread: c.customerUnread ?? 0,
    staffUnread: c.staffUnread ?? 0,
    customerDeliveredAt: ms(c.customerDeliveredAt),
    customerReadAt: ms(c.customerReadAt),
    staffDeliveredAt: ms(c.staffDeliveredAt),
    staffReadAt: ms(c.staffReadAt),
    assignedTo: c.assignedTo ?? undefined,
    assignedToName: c.assignedToName ?? undefined,
  };
}

type OnError = (err: Error) => void;
const newestFirst = (list: Conversation[]) => list.sort((a, b) => b.lastAt - a.lastAt);

/** A customer's own conversations, live. */
export const watchCustomerConversations = (customerId: string, onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(query(conversations(), where('customerId', '==', customerId)), s => onData(newestFirst(s.docs.map(toConversation))), onError);

/** Every conversation that is not resolved, live (staff). */
export const watchOpenConversations = (scope: ChatScope, onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(query(conversations(), where('status', '==', 'open'), ...within(scope)), s => onData(newestFirst(s.docs.map(toConversation))), onError);

/** The most recent conversations whatever their status (staff history). Order staff get theirs in one go. */
export const watchRecentConversations = (scope: ChatScope, max: number, onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(
    scope === 'all' ? query(conversations(), orderBy('lastAt', 'desc'), limit(max)) : query(conversations(), ...within(scope), limit(500)),
    s => onData(newestFirst(s.docs.map(toConversation))), onError
  );

/** One customer's conversations that this staff member may open, live. */
export const watchConversationsWith = (customerId: string, scope: ChatScope, onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(query(conversations(), where('customerId', '==', customerId), ...within(scope)), s => onData(newestFirst(s.docs.map(toConversation))), onError);

/** One conversation, live. */
export const watchConversation = (id: string, onData: (c: Conversation) => void, onError: OnError) =>
  onSnapshot(conversationRef(id), s => { if (s.exists()) onData(toConversation(s)); }, onError);

/** The latest messages of one conversation, oldest first, live. */
export const watchMessages = (conversationId: string, max: number, onData: (m: SupportMessage[]) => void, onError: OnError) =>
  onSnapshot(
    query(collection(db, 'conversations', conversationId, 'messages'), orderBy('at'), limitToLast(max)),
    { includeMetadataChanges: true }, // so "Sending…" turns into "Sent" once the server has it
    s => onData(s.docs.map(d => {
      const m = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, from: m.from, senderId: m.senderId, senderName: m.senderName, text: m.text, at: ms(m.at) ?? Date.now(), product: m.product, order: m.order, pending: d.metadata.hasPendingWrites };
    })),
    onError
  );

export const productRef = (p: Pick<Product, 'id' | 'name' | 'imageUrl'>): SupportProductRef => ({
  id: p.id,
  name: p.name,
  // Only links and references are kept; a photo stored inside the product itself would be too large.
  imageUrl: p.imageUrl && p.imageUrl.length <= 1000 ? p.imageUrl : PLACEHOLDER_IMAGE,
});
/** A product a customer asks about, with the price they were looking at. */
export const enquiryRef = (p: Pick<Product, 'id' | 'name' | 'imageUrl' | 'price' | 'needsPrice' | 'unit'>): SupportProductRef => ({
  ...productRef(p),
  ...(!p.needsPrice && p.price > 0 ? { price: p.price, unit: p.unit } : {}),
});
export const orderRef = (o: Pick<Order, 'id' | 'orderNumber'>): SupportOrderRef => ({ id: o.id, orderNumber: o.orderNumber });

const summary = (messageId: string, from: SupportSide, text: string) => ({
  lastMessageId: messageId, lastFrom: from, lastText: text.slice(0, 140), lastAt: serverTimestamp(),
});

/** If an earlier attempt did reach the server, the retry is refused; that is a success, not an error. */
async function commitOnce(commit: () => Promise<void>, conversationId: string, messageId: string) {
  try {
    await commit();
  } catch (err) {
    const saved = await getDocFromServer(messageRef(conversationId, messageId)).then(s => s.exists()).catch(() => false);
    if (!saved) throw err;
  }
}

interface Outgoing {
  messageId: string;
  text: string;
  product?: SupportProductRef;
  order?: SupportOrderRef;
}

const messageData = (o: Outgoing, from: SupportSide, senderId: string, senderName: string) => ({
  id: o.messageId, from, senderId, senderName, text: o.text, at: serverTimestamp(),
  ...(o.product ? { product: o.product } : {}),
  ...(o.order ? { order: o.order } : {}),
});

const contactOf = (p: UserProfile) => ({ customerName: p.name, customerPhone: p.phone, customerEmail: p.email ?? '' });

/** Starts a new enquiry with its first message. */
export async function startConversation(customer: UserProfile, conversationId: string, topic: SupportTopic, out: Outgoing): Promise<void> {
  const text = out.text.trim();
  await commitOnce(() => {
    const batch = writeBatch(db);
    batch.set(conversationRef(conversationId), {
      id: conversationId, customerId: customer.id, ...contactOf(customer), topic, status: 'open', createdAt: serverTimestamp(),
      ...summary(out.messageId, 'customer', text), lastCustomerAt: serverTimestamp(), staffUnread: 1, customerUnread: 0,
      ...(out.product ? { product: out.product } : {}),
      ...(out.order ? { order: out.order } : {}),
    });
    batch.set(messageRef(conversationId, out.messageId), messageData({ ...out, text }, 'customer', customer.id, customer.name));
    return batch.commit();
  }, conversationId, out.messageId);
  alertStaff(messageAlert({ messageId: out.messageId, conversationId, customerName: customer.name, text, first: true, topic }));
}

/** The customer continues a conversation. Writing in a resolved one opens it again. */
export async function sendAsCustomer(customer: UserProfile, conversationId: string, out: Outgoing): Promise<void> {
  const text = out.text.trim();
  await commitOnce(() => {
    const batch = writeBatch(db);
    batch.update(conversationRef(conversationId), {
      ...contactOf(customer), ...summary(out.messageId, 'customer', text), lastCustomerAt: serverTimestamp(), status: 'open',
      staffUnread: increment(1), customerUnread: 0, customerReadAt: serverTimestamp(), customerDeliveredAt: serverTimestamp(),
      ...(out.product ? { product: out.product } : {}),
      ...(out.order ? { order: out.order } : {}),
    });
    batch.set(messageRef(conversationId, out.messageId), messageData({ ...out, text }, 'customer', customer.id, customer.name));
    return batch.commit();
  }, conversationId, out.messageId);
  alertStaff(messageAlert({ messageId: out.messageId, conversationId, customerName: customer.name, text, first: false }));
}

type Talk = Pick<Conversation, 'id' | 'customerId' | 'customerName'> & { order?: SupportOrderRef };
const aboutOrder = (c: Talk) => (c.order ? { orderId: c.order.id, orderNumber: c.order.orderNumber } : {});

/** What customers see of a staff member. */
export const firstName = (name: string) => name.trim().split(' ')[0].slice(0, 60);

const assignment = (to: { id: string; name: string } | null, by: string) => ({
  assignedTo: to?.id ?? null, assignedToName: to ? firstName(to.name) : null, assignedAt: serverTimestamp(), assignedBy: by,
});

/** Gives a conversation to a staff member, or back to everyone. The database accepts only active customer care staff. */
export async function assignConversation(c: Talk, to: { id: string; name: string } | null, actor: Actor): Promise<void> {
  const batch = writeBatch(db);
  batch.update(conversationRef(c.id), assignment(to, actor.uid));
  recordActivity(batch, actor, {
    action: 'conversation_assigned', area: 'messages', customerName: c.customerName, ...aboutOrder(c),
    summary: to ? `Gave the conversation with ${c.customerName} to ${to.name}` : `Opened the conversation with ${c.customerName} to everyone in customer care`,
  });
  await batch.commit();
}

/**
 * Customer care replies. The customer sees the first name only. With `claim`, a conversation nobody has yet
 * becomes this person's; if a colleague took it a moment earlier, the reply is still sent and stays theirs.
 * `fromOrder`: written on the order's own screen, as part of handling that order.
 */
export async function sendAsStaff(actor: Actor, conversation: Talk, out: Outgoing, claim = false, fromOrder = false): Promise<void> {
  const conversationId = conversation.id;
  try {
    await replyAsStaff(actor, conversation, out, claim, fromOrder);
  } catch (err) {
    if (!claim || (err as { code?: string })?.code !== 'permission-denied') throw err;
    await replyAsStaff(actor, conversation, out, false, fromOrder);
  }
  notifyReply(conversation.customerId, conversationId, out.messageId, out.text.trim());
}

async function replyAsStaff(actor: Actor, c: Talk, out: Outgoing, claim: boolean, fromOrder: boolean): Promise<void> {
  const conversationId = c.id;
  const text = out.text.trim();
  await commitOnce(() => {
    const batch = writeBatch(db);
    batch.update(conversationRef(conversationId), {
      ...summary(out.messageId, 'staff', text), lastStaffAt: serverTimestamp(), status: 'open',
      customerUnread: increment(1), staffUnread: 0, staffReadAt: serverTimestamp(), staffDeliveredAt: serverTimestamp(),
      ...(claim ? assignment({ id: actor.uid, name: actor.name }, actor.uid) : {}),
    });
    batch.set(messageRef(conversationId, out.messageId), messageData({ ...out, text }, 'staff', actor.uid, firstName(actor.name)));
    // The words stay in the conversation.
    recordActivity(batch, actor, {
      action: fromOrder ? 'order_message' : 'message_replied', area: 'messages', customerName: c.customerName, ...aboutOrder(c),
      summary: fromOrder && c.order ? `Wrote to ${c.customerName} about order ${c.order.orderNumber}` : `Replied to ${c.customerName} in customer messages`,
    });
    return batch.commit();
  }, conversationId, out.messageId);
}

/** Staff who handle orders write first, about one order. The customer gets it in their messages and can answer there. */
export async function messageAboutOrder(actor: Actor, order: Order, conversationId: string, out: Outgoing): Promise<void> {
  const text = out.text.trim();
  await commitOnce(() => {
    const batch = writeBatch(db);
    batch.set(conversationRef(conversationId), {
      id: conversationId, customerId: order.customerId, customerName: order.customerName, customerPhone: order.customerPhone, customerEmail: order.customerEmail ?? '',
      topic: 'order', order: orderRef(order), status: 'open', createdAt: serverTimestamp(),
      ...summary(out.messageId, 'staff', text), lastStaffAt: serverTimestamp(), customerUnread: 1, staffUnread: 0,
    });
    batch.set(messageRef(conversationId, out.messageId), messageData({ messageId: out.messageId, text }, 'staff', actor.uid, firstName(actor.name)));
    recordActivity(batch, actor, {
      action: 'order_message', area: 'messages', customerName: order.customerName, orderId: order.id, orderNumber: order.orderNumber,
      summary: `Wrote to ${order.customerName} about order ${order.orderNumber}`,
    });
    return batch.commit();
  }, conversationId, out.messageId);
  notifyReply(order.customerId, conversationId, out.messageId, text);
}

/** The other side's messages have reached this person's app. */
export const markDelivered = (conversationId: string, side: SupportSide) =>
  updateDoc(conversationRef(conversationId), { [`${side}DeliveredAt`]: serverTimestamp() });

/** This person has the conversation open on screen. */
export const markRead = (conversationId: string, side: SupportSide) =>
  updateDoc(conversationRef(conversationId), { [`${side}Unread`]: 0, [`${side}ReadAt`]: serverTimestamp(), [`${side}DeliveredAt`]: serverTimestamp() });

export async function setConversationStatus(c: Talk, status: Conversation['status'], actor: Actor): Promise<void> {
  const batch = writeBatch(db);
  batch.update(conversationRef(c.id), { status, statusAt: serverTimestamp(), statusBy: actor.uid });
  recordActivity(batch, actor, {
    action: 'conversation_status', area: 'messages', customerName: c.customerName, ...aboutOrder(c),
    summary: `${status === 'resolved' ? 'Resolved' : 'Reopened'} the conversation with ${c.customerName}`,
    before: status === 'resolved' ? 'Open' : 'Resolved', after: status === 'resolved' ? 'Resolved' : 'Open',
  });
  await batch.commit();
}
