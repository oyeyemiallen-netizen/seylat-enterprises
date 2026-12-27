import {
  collection, doc, getDocFromServer, increment, limit, limitToLast, onSnapshot, orderBy, query, serverTimestamp, Timestamp,
  updateDoc, where, writeBatch, DocumentData, QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import { Conversation, Order, Product, SupportMessage, SupportOrderRef, SupportProductRef, SupportSide, SupportTopic, UserProfile } from '../types';
import { PLACEHOLDER_IMAGE } from './productImages';

/**
 * Customer care messaging.
 *
 * conversations/{id} holds who it is with, what it is about, its status and a summary of the last message.
 * conversations/{id}/messages/{id} holds the messages, which can never be changed or removed. A message and the
 * conversation summary are always written together, and the database rules refuse one without the other.
 * Customers reach only their own conversations; staff need the "support" permission.
 */
export const MAX_MESSAGE_LENGTH = 2000;

const conversations = () => collection(db, 'conversations');
const conversationRef = (id: string) => doc(db, 'conversations', id);
const messageRef = (conversationId: string, id: string) => doc(db, 'conversations', conversationId, 'messages', id);

/** An id chosen before sending, and kept for retries, so sending twice can never create two messages. */
export const newSupportId = () => doc(conversations()).id;

export const ms = (v: unknown): number | undefined => (v instanceof Timestamp ? v.toMillis() : undefined);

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
  };
}

type OnError = (err: Error) => void;
const newestFirst = (list: Conversation[]) => list.sort((a, b) => b.lastAt - a.lastAt);

/** A customer's own conversations, live. */
export const watchCustomerConversations = (customerId: string, onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(query(conversations(), where('customerId', '==', customerId)), s => onData(newestFirst(s.docs.map(toConversation))), onError);

/** Every conversation that is not resolved, live (staff). */
export const watchOpenConversations = (onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(query(conversations(), where('status', '==', 'open')), s => onData(newestFirst(s.docs.map(toConversation))), onError);

/** The most recent conversations whatever their status (staff history). */
export const watchRecentConversations = (max: number, onData: (c: Conversation[]) => void, onError: OnError) =>
  onSnapshot(query(conversations(), orderBy('lastAt', 'desc'), limit(max)), s => onData(s.docs.map(toConversation)), onError);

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
      return { id: d.id, from: m.from, senderName: m.senderName, text: m.text, at: ms(m.at) ?? Date.now(), product: m.product, order: m.order, pending: d.metadata.hasPendingWrites };
    })),
    onError
  );

export const productRef = (p: Pick<Product, 'id' | 'name' | 'imageUrl'>): SupportProductRef => ({
  id: p.id,
  name: p.name,
  // Only links and references are kept; a photo stored inside the product itself would be too large.
  imageUrl: p.imageUrl && p.imageUrl.length <= 1000 ? p.imageUrl : PLACEHOLDER_IMAGE,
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
}

/** Customer care replies. The customer sees the first name only. */
export async function sendAsStaff(staff: UserProfile, conversationId: string, out: Outgoing): Promise<void> {
  const text = out.text.trim();
  await commitOnce(() => {
    const batch = writeBatch(db);
    batch.update(conversationRef(conversationId), {
      ...summary(out.messageId, 'staff', text), lastStaffAt: serverTimestamp(), status: 'open',
      customerUnread: increment(1), staffUnread: 0, staffReadAt: serverTimestamp(), staffDeliveredAt: serverTimestamp(),
    });
    batch.set(messageRef(conversationId, out.messageId), messageData({ ...out, text }, 'staff', staff.id, staff.name.trim().split(/\s+/)[0].slice(0, 60)));
    return batch.commit();
  }, conversationId, out.messageId);
}

/** The other side's messages have reached this person's app. */
export const markDelivered = (conversationId: string, side: SupportSide) =>
  updateDoc(conversationRef(conversationId), { [`${side}DeliveredAt`]: serverTimestamp() });

/** This person has the conversation open on screen. */
export const markRead = (conversationId: string, side: SupportSide) =>
  updateDoc(conversationRef(conversationId), { [`${side}Unread`]: 0, [`${side}ReadAt`]: serverTimestamp(), [`${side}DeliveredAt`]: serverTimestamp() });

export const setConversationStatus = (conversationId: string, status: Conversation['status'], staffId: string) =>
  updateDoc(conversationRef(conversationId), { status, statusAt: serverTimestamp(), statusBy: staffId });
