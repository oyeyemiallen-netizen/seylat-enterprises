import { collection, doc, getDoc, getDocs, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from './firebase';
import { SupportAgent, UserProfile } from '../types';
import { ms } from './time';

/**
 * Who is at the customer care desk.
 *
 * supportAgents/{uid}: one record per staff member, refreshed while their dashboard is open. Staff only.
 * supportDesk/status: just the last time anybody was online, and the last time somebody was signed in but away.
 * Customers see this one, so they never see the staff list.
 */
export const BEAT_MS = 60_000;
/** Somebody not heard from for this long has closed the app or lost their connection. */
export const FRESH_MS = 150_000;

const agents = () => collection(db, 'supportAgents');
const agentRef = (uid: string) => doc(db, 'supportAgents', uid);
const deskRef = () => doc(db, 'supportDesk', 'status');

const toAgent = (d: { data: (o?: { serverTimestamps: 'estimate' }) => Record<string, unknown> | undefined }): SupportAgent => {
  const a = d.data({ serverTimestamps: 'estimate' }) ?? {};
  return { uid: String(a.uid), name: String(a.name ?? ''), available: a.available === true, seenAt: ms(a.seenAt) ?? 0 };
};
export const isAgentHere = (a: SupportAgent, now = Date.now()) => now - a.seenAt < FRESH_MS;

const someoneElseOnline = async (uid: string) => (await getDocs(agents())).docs.map(toAgent).some(a => a.uid !== uid && a.available && isAgentHere(a));

/** Says "I am here" (or "here but away"). Called every minute while a customer care dashboard is open. */
export async function beat(staff: Pick<UserProfile, 'id' | 'name'>, available: boolean, changed: boolean): Promise<void> {
  // Only when somebody has just gone away does the desk need closing, and only if nobody else is on it.
  const closes = changed && !available && !(await someoneElseOnline(staff.id));
  const batch = writeBatch(db);
  batch.set(agentRef(staff.id), { uid: staff.id, name: staff.name, available, seenAt: serverTimestamp() });
  batch.set(deskRef(), {
    by: staff.id,
    ...(available ? { onlineAt: serverTimestamp() } : { awayAt: serverTimestamp() }),
    ...(closes ? { onlineAt: null } : {}),
  }, { merge: true });
  await batch.commit();
}

/** The availability this person chose last time. New staff start as available. */
export async function savedAvailability(uid: string): Promise<boolean> {
  const d = await getDoc(agentRef(uid));
  return d.exists() ? toAgent(d).available : true;
}

/** Signing out: customers should not wait for the last heartbeat to run out. Never holds up the sign-out. */
let onDesk = false;
export const setOnDesk = (value: boolean) => { onDesk = value; };
export async function leaveDesk(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !onDesk) return;
  onDesk = false;
  const leave = async () => {
    const closes = !(await someoneElseOnline(uid));
    const batch = writeBatch(db);
    batch.update(agentRef(uid), { seenAt: null });
    if (closes) batch.set(deskRef(), { by: uid, onlineAt: null, awayAt: null }, { merge: true });
    await batch.commit();
  };
  await Promise.race([leave().catch(err => console.error('Leaving the desk', err)), new Promise(r => setTimeout(r, 2000))]);
}

/** Every staff member who has opened customer care, live (staff only). */
export const watchAgents = (onData: (a: SupportAgent[]) => void, onError: (err: Error) => void) =>
  onSnapshot(agents(), s => onData(s.docs.map(toAgent)), onError);

export interface DeskTimes { onlineAt?: number; awayAt?: number }
export const watchDesk = (onData: (d: DeskTimes) => void, onError: (err: Error) => void) =>
  onSnapshot(deskRef(), s => {
    const d = s.data({ serverTimestamps: 'estimate' });
    onData({ onlineAt: ms(d?.onlineAt), awayAt: ms(d?.awayAt) });
  }, onError);
