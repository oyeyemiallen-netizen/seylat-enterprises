import { collection, doc, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { ms } from './time';
import { LoginAttempts, StaffSession } from '../types';

/**
 * Where staff accounts are open, and wrong passwords tried on them.
 *
 * Each device a person signs in on is listed in staffSessions/{uid}. Signing in somewhere else closes the
 * earlier one for staff, so an account is never used in two places without its owner knowing.
 */
const DEVICE_KEY = 'seylat_device';

/** A random id for this browser, so a device that has not been used before can be told apart. */
export function deviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved) return saved;
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return 'unsaved';
  }
}

/** A short, non-identifying description of the browser and device. */
export function deviceSummary(): string {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Other';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
}

// Proving who you are again, before a sensitive change, renews the sign-in time without being a new sign-in.
const REAUTH_KEY = 'seylat_reauth';
export const markReauthentication = (at: number) => { try { localStorage.setItem(REAUTH_KEY, String(at)); } catch { /* recorded as a sign-in */ } };
export const isReauthentication = (at: number) => { try { return localStorage.getItem(REAUTH_KEY) === String(at); } catch { return false; } };

const sessionRef = (uid: string) => doc(db, 'staffSessions', uid);
/** How often an open app says it is still there. */
export const HEARTBEAT_MS = 5 * 60_000;
const isOpen = (d: StaffSession['devices'][string], now: number) => !d.closed && now - d.seenAt < 2 * HEARTBEAT_MS + 60_000;
/** Where an account is open right now, the latest sign-in first. */
export const openDevices = (s: StaffSession | undefined, now: number) => Object.values(s?.devices ?? {}).filter(d => isOpen(d, now)).sort((a, b) => b.startedAt - a.startedAt);
export const isOnline = (s: StaffSession | undefined, now: number) => openDevices(s, now).length > 0;
/** The other devices where this account is open right now, the latest sign-in first. */
export const openElsewhere = (s: StaffSession | null, now: number) =>
  Object.entries(s?.devices ?? {}).filter(([id, d]) => id !== deviceId() && isOpen(d, now)).map(([, d]) => d).sort((a, b) => b.startedAt - a.startedAt);

const toSession = (d: Record<string, unknown>): StaffSession => ({ ...(d as unknown as StaffSession), seenAt: ms(d.seenAt) ?? 0, signedInAt: ms(d.signedInAt) });

// The staff member whose session is open in this app, if any.
let openFor: string | null = null;

/** This person's own sessions. `saved` is false while this device's own change is still on its way. */
export const watchMySession = (uid: string, onData: (s: StaffSession | null, saved: boolean) => void, onError: (err: Error) => void) => {
  openFor = uid;
  return onSnapshot(sessionRef(uid), { includeMetadataChanges: true }, s => onData(s.exists() ? toSession(s.data()) : null, !s.metadata.hasPendingWrites && !s.metadata.fromCache), onError);
};

/** Every staff member's sessions (owner only). */
export const watchSessions = (onData: (s: StaffSession[]) => void, onError: (err: Error) => void) =>
  onSnapshot(collection(db, 'staffSessions'), s => onData(s.docs.map(d => toSession(d.data({ serverTimestamps: 'estimate' })))), onError);

/** Saves this device as open. `previous` keeps the other devices, the seven used last; for staff they are closed by it. */
export async function saveSession(person: { id: string; name: string; role?: string }, previous: StaffSession | null, startedAt: number, now: number): Promise<void> {
  const others = Object.entries(previous?.devices ?? {}).filter(([id]) => id !== deviceId()).sort((a, b) => b[1].seenAt - a[1].seenAt).slice(0, 7)
    .map(([id, d]) => [id, person.role === 'admin' ? { ...d, closed: true } : d] as const);
  await setDoc(sessionRef(person.id), {
    uid: person.id, name: person.name, seenAt: serverTimestamp(),
    devices: { ...Object.fromEntries(others), [deviceId()]: { device: deviceSummary(), startedAt, seenAt: now } },
  });
}

/** Signing out closes this device's session at once. Never holds up the sign-out itself. */
export async function closeSession(): Promise<void> {
  const uid = openFor;
  openFor = null;
  if (!uid || auth.currentUser?.uid !== uid) return;
  await Promise.race([
    updateDoc(sessionRef(uid), { [`devices.${deviceId()}.closed`]: true, seenAt: serverTimestamp() }).catch(() => undefined), // suspended meanwhile
    new Promise(resolve => setTimeout(resolve, 2000)),
  ]);
}

// ---------------------------------------------------------------------------
// Wrong passwords
// ---------------------------------------------------------------------------

async function emailKey(email: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Counts a wrong password. The database keeps it only when the address belongs to a staff account, so nothing is
 * stored about customers. Nobody is signed in at this point, so the count is all it accepts.
 */
export async function countFailedSignIn(email: string): Promise<void> {
  const key = await emailKey(email);
  const hour = Math.floor(Date.now() / 3_600_000);
  await setDoc(doc(db, 'loginAttempts', `${key}_${hour}`), { key, hour, count: increment(1), at: serverTimestamp(), device: deviceSummary() }, { merge: true })
    .catch(() => undefined); // not a staff account
}

/** The owner's app keeps the list of addresses to watch, as fingerprints. */
export async function watchStaffEmails(people: { id: string; authEmail: string }[], known: Map<string, string>): Promise<void> {
  for (const p of people) {
    const key = await emailKey(p.authEmail);
    if (known.get(key) !== p.id) await setDoc(doc(db, 'staffLoginKeys', key), { uid: p.id });
  }
}

export const watchLoginKeys = (onData: (byKey: Map<string, string>) => void, onError: (err: Error) => void) =>
  onSnapshot(collection(db, 'staffLoginKeys'), s => onData(new Map(s.docs.map(d => [d.id, d.data().uid as string]))), onError);

export const watchLoginAttempts = (onData: (a: LoginAttempts[]) => void, onError: (err: Error) => void) =>
  onSnapshot(query(collection(db, 'loginAttempts'), orderBy('hour', 'desc'), limit(40)), s => onData(s.docs.map(d => {
    const a = d.data({ serverTimestamps: 'estimate' });
    return { ...(a as LoginAttempts), id: d.id, at: ms(a.at) ?? 0 };
  })), onError);

/** This many wrong passwords in an hour are reported to the owner. */
export const SUSPICIOUS_ATTEMPTS = 5;

/** Puts them in the owner's alerts, once for each account and hour. */
export const alertAttempts = (a: LoginAttempts, name: string) =>
  setDoc(doc(db, 'staffAlerts', 'staff', 'items', `attempts-${a.id}`), {
    id: `attempts-${a.id}`, kind: 'failed_sign_ins', customerName: name, at: serverTimestamp(),
    text: `${a.count} wrong passwords were tried on the account of ${name} within an hour (${a.device})`,
  });

// ---------------------------------------------------------------------------
// Automatic sign-out
// ---------------------------------------------------------------------------

export const DEFAULT_IDLE_MINUTES = 30;
export const IDLE_CHOICES = [5, 10, 15, 30, 60, 120];
const policyRef = () => doc(db, 'security', 'sessionPolicy');

/** Minutes without activity before a staff account is signed out. */
export const watchIdleMinutes = (onData: (minutes: number) => void) =>
  onSnapshot(policyRef(), s => onData(Number(s.data()?.idleMinutes) || DEFAULT_IDLE_MINUTES), () => onData(DEFAULT_IDLE_MINUTES));
export { policyRef };
