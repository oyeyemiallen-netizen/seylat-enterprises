import {
  arrayUnion, collection, doc, getDocFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, writeBatch,
  DocumentData, QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import { ms } from './time';
import { InboxChannel, InboxItem, Order, OrderNoticeKind, SentMessage, SupportProductRef } from '../types';
import { MAX_BODY, MAX_RECIPIENTS, MAX_TITLE, orderNoticeText, REPLY_TITLE } from '../utils/notices';

/**
 * Announcements and notifications.
 *
 * {announcements|notifications}/{id}             for every customer (one shared record each)
 * users/{uid}/{announcements|notifications}/{id} for one customer, readable by them alone
 * users/{uid}/state/inbox                        which shared ones this customer has read
 * sentMessages/{id}                              what staff sent by hand, and to whom (staff only)
 *
 * All of it is kept permanently. The database rules decide who may send and who may read.
 */
const sharedRef = (channel: InboxChannel, id: string) => doc(db, channel, id);
const privateRef = (uid: string, channel: InboxChannel, id: string) => doc(db, 'users', uid, channel, id);
const sentRef = (id: string) => doc(db, 'sentMessages', id);
const stateRef = (uid: string) => doc(db, 'users', uid, 'state', 'inbox');

/** An id chosen before sending, and kept for retries, so sending again can never create a second message. */
export const newMessageId = () => doc(collection(db, 'sentMessages')).id;

const toItem = (channel: InboxChannel, scope: InboxItem['scope']) => (d: QueryDocumentSnapshot<DocumentData>): InboxItem => {
  const m = d.data({ serverTimestamps: 'estimate' });
  return {
    id: d.id, channel, scope, kind: m.kind, title: m.title ?? '', body: m.body ?? '',
    ...(m.products?.length ? { products: m.products } : {}),
    ...(m.orderId ? { orderId: m.orderId, orderNumber: m.orderNumber } : {}),
    ...(m.conversationId ? { conversationId: m.conversationId } : {}),
    at: ms(m.at) ?? Date.now(),
    read: Boolean(m.readAt),
  };
};

type OnError = (err: Error) => void;

/** The newest messages for every customer, live. */
export const watchShared = (channel: InboxChannel, max: number, onData: (items: InboxItem[]) => void, onError: OnError) =>
  onSnapshot(query(collection(db, channel), orderBy('at', 'desc'), limit(max)), s => onData(s.docs.map(toItem(channel, 'everyone'))), onError);

/** The newest messages written for one customer, live. */
export const watchPrivate = (uid: string, channel: InboxChannel, max: number, onData: (items: InboxItem[]) => void, onError: OnError) =>
  onSnapshot(query(collection(db, 'users', uid, channel), orderBy('at', 'desc'), limit(max)), s => onData(s.docs.map(toItem(channel, 'me'))), onError);

/** Which shared messages this customer has read, live. */
export const watchReadIds = (uid: string, onData: (ids: string[]) => void, onError: OnError) =>
  onSnapshot(stateRef(uid), s => onData((s.data()?.readIds as string[]) ?? []), onError);

/**
 * Marks messages as read. `keep` is every shared message still on this customer's list: only those need
 * remembering, which stops the record growing for ever.
 */
export async function markInboxRead(uid: string, items: InboxItem[], readIds: string[], keep: Set<string>): Promise<void> {
  const unread = items.filter(i => !i.read);
  if (!unread.length) return;
  const batch = writeBatch(db);
  for (const i of unread) if (i.scope === 'me') batch.update(privateRef(uid, i.channel, i.id), { readAt: serverTimestamp() });
  const shared = unread.filter(i => i.scope === 'everyone').map(i => i.id);
  if (shared.length) {
    // Adding to the saved list keeps what another device marked meanwhile; it is trimmed once it is long.
    const next = readIds.length > 300 ? [...readIds.filter(id => keep.has(id)), ...shared] : arrayUnion(...shared);
    batch.set(stateRef(uid), { readIds: next, at: serverTimestamp() }, { merge: true });
  }
  await batch.commit();
}

// ---------------------------------------------------------------------------
// Sending (staff with the announcements permission)
// ---------------------------------------------------------------------------

export interface OutgoingMessage {
  /** From newMessageId(); the same id is used again when a send is retried. */
  id: string;
  channel: InboxChannel;
  kind: SentMessage['kind'];
  title: string;
  body: string;
  products: SupportProductRef[];
  /** null sends to every customer. */
  recipients: { id: string; name: string }[] | null;
}

const existsOnServer = (ref: ReturnType<typeof doc>) => getDocFromServer(ref).then(s => s.exists()).catch(() => false);

/** A retry of something that did arrive is refused by the database: that is a success, not an error. */
async function writeOnce(write: Promise<void>, ref: ReturnType<typeof doc>) {
  try {
    await write;
  } catch (err) {
    if (!(await existsOnServer(ref))) throw err;
  }
}

/** Sends to every customer, or privately to the chosen ones, and records what was sent. */
export async function sendToCustomers(out: OutgoingMessage, staff: { uid: string; name: string }): Promise<void> {
  const title = out.title.trim();
  const body = out.body.trim();
  if (!title || !body) throw new Error('Write a title and a message.');
  if (title.length > MAX_TITLE || body.length > MAX_BODY) throw new Error('That message is too long.');
  if (out.recipients && !out.recipients.length) throw new Error('Choose at least one customer.');
  if (out.recipients && out.recipients.length > MAX_RECIPIENTS) throw new Error(`Choose up to ${MAX_RECIPIENTS} customers, or send to all customers.`);

  const content = { kind: out.kind, title, body, ...(out.products.length ? { products: out.products } : {}) };
  const copy = () => ({ id: out.id, ...content, at: serverTimestamp() });
  const record = {
    id: out.id, channel: out.channel, ...content, audience: out.recipients ? 'selected' : 'all',
    ...(out.recipients ? { recipientIds: out.recipients.map(r => r.id), recipientNames: out.recipients.map(r => r.name) } : {}),
    by: staff.uid, byName: staff.name, at: serverTimestamp(),
  };

  if (!out.recipients) {
    const batch = writeBatch(db);
    batch.set(sentRef(out.id), record);
    batch.set(sharedRef(out.channel, out.id), copy());
    await writeOnce(batch.commit(), sentRef(out.id));
    return;
  }

  await writeOnce(setDoc(sentRef(out.id), record), sentRef(out.id));
  const results = await Promise.allSettled(out.recipients.map(r => {
    const ref = privateRef(r.id, out.channel, out.id);
    return writeOnce(setDoc(ref, copy()), ref);
  }));
  const missed = out.recipients.filter((_, i) => results[i].status === 'rejected');
  if (missed.length) {
    console.error('Not delivered', results.filter(r => r.status === 'rejected'));
    throw new Error(`Sent to ${out.recipients.length - missed.length} of ${out.recipients.length}. Not delivered to ${missed.slice(0, 3).map(m => m.name).join(', ')}${missed.length > 3 ? ' and others' : ''}. Press Send again to finish; nobody gets it twice.`);
  }
}

/** What staff sent by hand, newest first, live. */
export const watchSent = (max: number, onData: (list: SentMessage[]) => void, onError: OnError) =>
  onSnapshot(query(collection(db, 'sentMessages'), orderBy('at', 'desc'), limit(max)), s => onData(s.docs.map(d => {
    const m = d.data({ serverTimestamps: 'estimate' });
    return { ...(m as SentMessage), id: d.id, at: ms(m.at) ?? Date.now() };
  })), onError);

// ---------------------------------------------------------------------------
// Automatic order and payment notifications
// ---------------------------------------------------------------------------

/** Told when an automatic notification could not be saved, so staff know the customer was not told. */
let onNoticeFailed: ((order: Order) => void) | null = null;
export const setNoticeFailureHandler = (handler: typeof onNoticeFailed) => { onNoticeFailed = handler; };

/**
 * Tells the customer about a change that has just been saved to their order. It runs after the change and
 * never makes it fail: an order or payment must not be held up by a message about it.
 * `order` is the order as it is after the change.
 */
export function notifyOrder(order: Order, kind: OrderNoticeKind, detail?: string): void {
  if (order.guestCustomer || order.customerId.startsWith('guest-')) return; // no account to notify
  const ref = doc(collection(db, 'users', order.customerId, 'notifications'));
  setDoc(ref, {
    id: ref.id, kind, ...orderNoticeText(kind, order, detail), orderId: order.id, orderNumber: order.orderNumber, at: serverTimestamp(),
  }).catch(err => {
    console.error('Order notification not saved', err);
    onNoticeFailed?.(order);
  });
}

/** Keeps customer care's reply in the customer's notifications too. The reply itself is already in the chat. */
export function notifyReply(customerId: string, conversationId: string, messageId: string, text: string): void {
  const id = `reply-${messageId}`;
  setDoc(doc(db, 'users', customerId, 'notifications', id), {
    id, kind: 'support_reply', title: REPLY_TITLE, body: text.slice(0, 140), conversationId, at: serverTimestamp(),
  }).catch(err => console.error('Reply notification not saved', err));
}
