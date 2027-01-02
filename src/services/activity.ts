import {
  collection, doc, documentId, DocumentData, getDoc, getDocs, limit, onSnapshot, orderBy, query, QueryConstraint, serverTimestamp, setDoc, startAfter, where, writeBatch,
  DocumentReference, QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db, describeFirebaseError } from './firebase';
import { ms, serverNow } from './time';
import { ActivityArea, JobRole, StaffActivity, StaffPosition } from '../types';
import { roleFor } from '../utils/roles';

/**
 * Staff activity history, at staffActivity/{id}: who did what, as what, when, and the values before and after.
 *
 * Every staff change is written together with its line here, in the same all-or-nothing write, and the database
 * refuses an order or product change by staff that comes without one. Nobody is asked who they are: the name, the
 * account and the role come from the login. The database also checks the name, the role ("Acting Admin", or one the
 * person really holds) and the time, so a line cannot be signed with somebody else's name. Lines can never be
 * changed or deleted, not even by the owner.
 */

/** The signed-in person, as they are recorded on everything they do. */
export interface Actor {
  uid: string;
  name: string;
  /** What they are working as right now. */
  role: 'owner' | 'acting' | 'staff' | 'customer';
  /** Staff: every job role they hold. Each thing they do is recorded under the one it belongs to. */
  roles?: JobRole[];
  /** The appointment they are acting under. */
  delegationId?: string;
}

/** Who did it, for the records kept with orders, payments and stock. */
export const signedBy = (actor: Actor) => ({
  by: actor.uid, byName: actor.name, ...(actor.role === 'acting' ? { byRole: 'acting' as const } : {}),
});

const roleOn = (actor: Actor, entry: Pick<StaffActivity, 'action' | 'area'>): StaffPosition | 'customer' =>
  (actor.role === 'staff' ? roleFor(actor.roles ?? [], entry.action, entry.area) : actor.role);

export type NewActivity = Omit<StaffActivity, 'id' | 'by' | 'byName' | 'role' | 'at' | 'result' | 'error' | 'device'> & { device?: string };

interface Writer { set: (ref: DocumentReference, data: object) => unknown }

// Ids count down, so the database's own order is newest first. Filtering by person, order or product then needs
// no extra index.
const FAR = 9_999_999_999_999;
export const activityIdAt = (at: number, tail: string) => `${String(FAR - Math.floor(at)).padStart(13, '0')}-${tail}`;
const newId = () => activityIdAt(serverNow(), doc(collection(db, 'staffActivity')).id.slice(-10));

const LIMITS: Partial<Record<keyof NewActivity, number>> = {
  summary: 300, reason: 300, before: 600, after: 600, productName: 200, orderNumber: 40, customerName: 120, staffName: 120, device: 80,
};

const clean = (entry: object) => Object.fromEntries(Object.entries(entry)
  .filter(([, v]) => v !== undefined && v !== '')
  .map(([k, v]) => {
    const max = LIMITS[k as keyof NewActivity];
    return [k, typeof v === 'string' && max && v.length > max ? `${v.slice(0, max - 1)}…` : v];
  }));

/** Owner alerts about something done on this very screen, which has already said so. They are listed, not announced again. */
export const ownAlerts = new Set<string>();

/**
 * Adds a line to a write that is about to be saved, and returns its id (put it on the order or product being
 * changed as `activityId`). `tellOwner` also puts it in the owner's alerts.
 */
export function recordActivity(w: Writer, actor: Actor, entry: NewActivity, { tellOwner = false, id = newId() } = {}): string {
  const data = clean(entry) as unknown as NewActivity;
  w.set(doc(db, 'staffActivity', id), {
    id, by: actor.uid, byName: actor.name, role: roleOn(actor, entry),
    ...(actor.delegationId ? { delegationId: actor.delegationId } : {}),
    ...data, result: 'success', at: serverTimestamp(),
  });
  if (tellOwner) {
    const alertId = `activity-${id}`;
    ownAlerts.add(alertId);
    w.set(doc(db, 'staffAlerts', 'staff', 'items', alertId), {
      id: alertId, kind: data.action, activityId: id, customerName: actor.name, text: data.summary, at: serverTimestamp(),
      ...(data.orderId && data.orderNumber ? { orderId: data.orderId, orderNumber: data.orderNumber } : {}),
    });
  }
  return id;
}

/** Records something that changes nothing else, such as signing in. */
export async function recordAlone(actor: Actor, entry: NewActivity, options?: { tellOwner?: boolean; id?: string }): Promise<void> {
  const batch = writeBatch(db);
  recordActivity(batch, actor, entry, options);
  await batch.commit();
}

/** Fills in the order number or product name of an attempt that failed before it could read them. */
async function named(entry: NewActivity): Promise<NewActivity> {
  const [path, id] = entry.orderId && !entry.orderNumber ? ['orders', entry.orderId] : entry.productId && !entry.productName ? ['products', entry.productId] : [];
  if (!path || !id) return entry;
  const d = await getDoc(doc(db, path, id)).then(s => s.data()).catch(() => undefined);
  if (!d) return entry;
  return path === 'orders' ? { ...entry, orderNumber: d.orderNumber, customerName: d.customerName } : { ...entry, productName: d.name };
}

/** Runs a change. If it is refused or fails, the attempt is recorded as failed. */
export async function attempt<T>(actor: Actor, entry: NewActivity, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (actor.role !== 'customer') {
      const id = newId();
      named(entry).then(known => setDoc(doc(db, 'staffActivity', id), {
        id, by: actor.uid, byName: actor.name, role: roleOn(actor, entry),
        ...(actor.delegationId ? { delegationId: actor.delegationId } : {}),
        ...clean(known), result: 'failed', error: describeFirebaseError(err).slice(0, 300), at: serverTimestamp(),
      })).catch(e => console.error('Could not record the failed attempt', e));
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Reading (owner only)
// ---------------------------------------------------------------------------

export interface ActivityFilter {
  by?: string;
  /** The role it was done under. */
  role?: StaffPosition;
  /** Any of these areas. */
  areas?: ActivityArea[];
  action?: string;
  productId?: string;
  orderNumber?: string;
  delegationId?: string;
  /** Milliseconds, both included. */
  from?: number;
  to?: number;
}

export interface ActivityPage { items: StaffActivity[]; more: boolean }

function activityQuery(filter: ActivityFilter, max: number, after?: string) {
  const same = (['by', 'role', 'action', 'productId', 'orderNumber', 'delegationId'] as const)
    .filter(k => filter[k]).map(k => where(k, '==', filter[k]));
  const areas = filter.areas?.length ? [filter.areas.length === 1 ? where('area', '==', filter.areas[0]) : where('area', 'in', filter.areas)] : [];
  const range: QueryConstraint[] = [
    ...(filter.to !== undefined ? [where(documentId(), '>=', activityIdAt(filter.to, ''))] : []),
    ...(filter.from !== undefined ? [where(documentId(), '<=', activityIdAt(filter.from, '~'))] : []),
  ];
  return query(
    collection(db, 'staffActivity'), ...same, ...areas, ...range, orderBy(documentId()), ...(after ? [startAfter(after)] : []), limit(max + 1)
  );
}

function toPage(docs: QueryDocumentSnapshot<DocumentData>[], max: number): ActivityPage {
  const items = docs.map(d => {
    const a = d.data({ serverTimestamps: 'estimate' });
    return { ...(a as StaffActivity), id: d.id, at: ms(a.at) ?? 0 };
  });
  return { items: items.slice(0, max), more: items.length > max };
}

/** The newest lines, live: a new one appears the moment somebody does something. */
export const watchActivity = (filter: ActivityFilter, max: number, onData: (page: ActivityPage) => void, onError: (err: Error) => void) =>
  onSnapshot(activityQuery(filter, max), s => onData(toPage(s.docs, max)), onError);

/** One page of the history, newest first. `after` is the last id of the page before. */
export const readActivity = async (filter: ActivityFilter, max: number, after?: string): Promise<ActivityPage> =>
  toPage((await getDocs(activityQuery(filter, max, after))).docs, max);
