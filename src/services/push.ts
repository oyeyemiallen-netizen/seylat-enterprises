import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { app, db } from './firebase';

/**
 * Alerts on the device itself.
 *
 * Two routes, one permission: while the app is open but out of sight (another tab, the screen off) the app
 * shows the alert; when it is closed, the server sends it through Firebase Cloud Messaging to the devices
 * saved in pushTokens. Both use the same tag for the same message, so it never shows twice.
 */
export type AlertState =
  | 'on'
  | 'off'
  /** Blocked in the browser's own settings; only the person can undo that. */
  | 'blocked'
  /** iPhone and iPad allow alerts only once the app is on the Home Screen. */
  | 'install-first'
  | 'unsupported';

const DEVICE_KEY = 'seylat_alert_device'; // the pushTokens id of this device
const OPTED_IN_KEY = 'seylat_alert_people'; // who turned alerts on here, so they come back at the next login

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage blocked */ }
};
const optedIn = (): string[] => { try { return JSON.parse(read(OPTED_IN_KEY) ?? '[]'); } catch { return []; } };
const setOptedIn = (uid: string, on: boolean) => write(OPTED_IN_KEY, JSON.stringify([...optedIn().filter(id => id !== uid), ...(on ? [uid] : [])].slice(-10)));

const hasNotifications = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;

export function alertState(uid: string): AlertState {
  if (!hasNotifications()) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return ios ? 'install-first' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && optedIn().includes(uid) ? 'on' : 'off';
}

const worker = async () => {
  await navigator.serviceWorker.register('/push-sw.js');
  return navigator.serviceWorker.ready;
};

async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

const deviceName = () => {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Other device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
};

/** Saves this device's address, so the server can reach it while the app is closed. */
async function registerDevice(uid: string, side: 'customer' | 'staff') {
  const registration = await worker();
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) return;
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: registration });
  if (!token) return;
  const id = await sha256(token);
  // The person may have signed out while the token was being fetched.
  if (!optedIn().includes(uid)) return;
  await setDoc(doc(db, 'pushTokens', id), { uid, token, side, device: deviceName(), at: serverTimestamp() });
  const before = read(DEVICE_KEY);
  write(DEVICE_KEY, id);
  if (before && before !== id) await deleteDoc(doc(db, 'pushTokens', before)).catch(() => undefined); // the old address is gone anyway
}

/**
 * Asks for permission (call it from a tap) and turns alerts on. If the device cannot be registered for alerts
 * while the app is closed, the ones shown while it is open still work.
 */
export async function turnOnAlerts(uid: string, side: 'customer' | 'staff'): Promise<AlertState> {
  if (!hasNotifications()) return alertState(uid);
  if ((await Notification.requestPermission()) !== 'granted') return alertState(uid);
  setOptedIn(uid, true);
  await worker();
  await registerDevice(uid, side).catch(err => console.error('Device not registered for alerts while closed', err));
  return 'on';
}

/** At login: people who turned alerts on here get them again, and a changed device address is saved. */
export async function resumeAlerts(uid: string, side: 'customer' | 'staff'): Promise<void> {
  if (alertState(uid) === 'on') await registerDevice(uid, side).catch(err => console.error('Device not registered for alerts while closed', err));
}

export async function turnOffAlerts(uid: string): Promise<void> {
  setOptedIn(uid, false);
  await releaseDevice();
}

/** Stops alerts to this device for whoever is signed in. Never holds up signing out for more than a moment. */
export async function releaseDevice(): Promise<void> {
  const id = read(DEVICE_KEY);
  if (!id) return;
  write(DEVICE_KEY, null);
  await Promise.race([
    deleteDoc(doc(db, 'pushTokens', id)).catch(err => console.error('Device not removed', err)),
    new Promise(resolve => setTimeout(resolve, 3000)),
  ]);
}

/** Shows an alert when the app is open but not being looked at. In front, the app shows its own message. */
export async function alertDevice(uid: string, message: { title: string; body: string; tag: string; url: string; silent?: boolean }): Promise<void> {
  if (document.visibilityState === 'visible' || alertState(uid) !== 'on') return;
  try {
    const registration = await worker();
    await registration.showNotification(message.title, {
      body: message.body.length > 180 ? `${message.body.slice(0, 179)}…` : message.body,
      icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', tag: message.tag, silent: Boolean(message.silent), data: { url: message.url },
    });
  } catch (err) {
    console.error('Alert not shown', err);
  }
}
