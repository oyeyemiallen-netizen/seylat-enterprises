import { arrayUnion, collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { ms } from './time';
import { AlertArea, Conversation, NewStaffAlert, Order, StaffAlert, SupportTopic } from '../types';

/**
 * Alerts for staff, at staffAlerts/{area}/items/{id}. Each area is readable only with that permission.
 *
 * Whoever causes the event writes the alert straight after it (usually the customer), and the database accepts
 * it only when the order or message really says so. The id is worked out from the event, so one event can only
 * ever have one alert, however many times or from however many devices it is written.
 * No amounts are kept here: past sales stay behind the Sales Statistics password.
 */
const itemRef = (a: Pick<NewStaffAlert, 'area' | 'id'>) => doc(db, 'staffAlerts', a.area, 'items', a.id);
const stateRef = (uid: string) => doc(db, 'users', uid, 'state', 'staffAlerts');

const about = (o: Order) => ({ orderId: o.id, orderNumber: o.orderNumber, customerName: o.customerName });
export const newOrderAlert = (o: Order): NewStaffAlert => ({ id: `order-${o.id}`, area: 'orders', kind: 'new_order', ...about(o) });
export const cancelAlert = (o: Order): NewStaffAlert => ({ id: `cancel-${o.id}-${o.cancelRequest?.at}`, area: 'orders', kind: 'cancel_request', ...about(o) });
export const paymentAlert = (o: Order): NewStaffAlert => ({ id: `payment-${o.id}-${o.paymentSubmission?.submittedAt}`, area: 'payments', kind: 'payment_submitted', ...about(o) });
export const messageAlert = (m: { messageId: string; conversationId: string; customerName: string; text: string; first: boolean; topic?: SupportTopic }): NewStaffAlert => ({
  id: `message-${m.messageId}`, area: 'support', kind: !m.first ? 'message' : m.topic === 'complaint' ? 'complaint' : 'enquiry',
  conversationId: m.conversationId, customerName: m.customerName, text: m.text.slice(0, 140),
});
export const conversationAlert = (c: Conversation): NewStaffAlert =>
  messageAlert({ messageId: c.lastMessageId, conversationId: c.id, customerName: c.customerName, text: c.lastText, first: c.createdAt === c.lastCustomerAt, topic: c.topic });

/** What an order is waiting for staff to do, if anything. */
export function orderNeeds(o: Order): NewStaffAlert[] {
  return [
    ...(o.status === 'awaiting_transport_fee' && o.source !== 'admin' ? [newOrderAlert(o)] : []),
    ...(o.cancelRequest?.status === 'asked' && o.status !== 'cancelled' && o.status !== 'delivered' ? [cancelAlert(o)] : []),
    ...(o.paymentStatus === 'submitted' && o.paymentSubmission ? [paymentAlert(o)] : []),
  ];
}

const save = ({ area, ...alert }: NewStaffAlert) => setDoc(itemRef({ area, id: alert.id }), { ...alert, at: serverTimestamp() });

/**
 * Tells staff about something that has just been saved. Like the customer's notifications it runs afterwards and
 * never makes the order, payment or message fail; if it is lost, the next staff device to see the order adds it.
 */
export function alertStaff(alert: NewStaffAlert): void {
  save(alert).catch(err => console.error('Staff alert not saved', err));
}

/** Adds an alert that should be there and is not, e.g. because the customer's phone lost its connection. */
export async function addMissingAlert(alert: NewStaffAlert): Promise<void> {
  if ((await getDoc(itemRef(alert))).exists()) return;
  await save(alert).catch(() => undefined); // another device added it first, or it has been dealt with meanwhile
}

type OnError = (err: Error) => void;

/** The newest alerts of one area, live. */
export const watchStaffAlerts = (area: AlertArea, max: number, onData: (items: StaffAlert[]) => void, onError: OnError) =>
  onSnapshot(query(collection(db, 'staffAlerts', area, 'items'), orderBy('at', 'desc'), limit(max)), s => onData(s.docs.map(d => {
    const a = d.data({ serverTimestamps: 'estimate' });
    return { ...(a as NewStaffAlert), id: d.id, area, at: ms(a.at) ?? Date.now() };
  })), onError);

export interface ReadState { readIds: string[]; readAllAt: number }

/** What this staff member has read, the same on all their devices. */
export const watchStaffRead = (uid: string, onData: (s: ReadState) => void, onError: OnError) =>
  onSnapshot(stateRef(uid), s => {
    const d = s.data({ serverTimestamps: 'estimate' });
    onData({ readIds: (d?.readIds as string[]) ?? [], readAllAt: ms(d?.readAllAt) ?? 0 });
  }, onError);

/** `keep` is every alert still on the list: only those need remembering. */
export const markStaffRead = (uid: string, ids: string[], state: ReadState, keep: Set<string>) =>
  setDoc(stateRef(uid), {
    readIds: state.readIds.length > 300 ? [...new Set([...state.readIds.filter(id => keep.has(id)), ...ids])].slice(-300) : arrayUnion(...ids),
    at: serverTimestamp(),
  }, { merge: true });

export const markAllStaffRead = (uid: string) => setDoc(stateRef(uid), { readIds: [], readAllAt: serverTimestamp(), at: serverTimestamp() });
