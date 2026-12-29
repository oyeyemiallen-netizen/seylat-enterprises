import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { AlertCategory, AlertPrefs } from '../types';

/**
 * How one person wants to be alerted, at users/{uid}/state/alertPrefs, so it is the same on every device they
 * use. Choosing alerts on the device itself is per device (see push.ts), because each phone asks for permission.
 */
export const DEFAULT_PREFS: AlertPrefs = { sound: true, volume: 0.7, muted: [] };

const ref = (uid: string) => doc(db, 'users', uid, 'state', 'alertPrefs');

// The latest settings, for the code that raises alerts outside React.
let current = DEFAULT_PREFS;
export const alertPrefs = () => current;
/** `null`: something the person can't switch off, such as payment and cancellation notices. */
export const wantsAlert = (category: AlertCategory | null) => category === null || !current.muted.includes(category);

export function watchAlertPrefs(uid: string, onData: (p: AlertPrefs) => void): () => void {
  current = DEFAULT_PREFS;
  onData(current);
  const stop = onSnapshot(ref(uid), s => {
    const p = s.data() as Partial<AlertPrefs> | undefined;
    current = {
      sound: p?.sound !== false,
      volume: typeof p?.volume === 'number' ? Math.min(1, Math.max(0, p.volume)) : DEFAULT_PREFS.volume,
      muted: Array.isArray(p?.muted) ? p.muted : [],
    };
    onData(current);
  }, err => console.error('Alert settings listener', err));
  return () => { stop(); current = DEFAULT_PREFS; };
}

export const saveAlertPrefs = (uid: string, prefs: AlertPrefs) => setDoc(ref(uid), { ...prefs, at: serverTimestamp() });
