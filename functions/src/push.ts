/**
 * Alerts to phones and computers through Firebase Cloud Messaging, for when the app is closed. Each device
 * that turned alerts on is one record in pushTokens (see src/services/push.ts in the web app).
 */
import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import * as logger from 'firebase-functions/logger';
import type { UserProfile } from './types';

export interface Alert {
  title: string;
  body: string;
  /** The same tag on the same device replaces the earlier alert, so nothing shows twice. */
  tag: string;
  /** Where tapping it goes, inside the app. */
  url: string;
}

/** FCM sends to at most 500 devices at a time. */
const BATCH = 500;
const DEAD_TOKEN = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);

const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The message FCM is given. Data only: public/push-sw.js in the web app decides how it looks. */
export function buildMessage(tokens: string[], alert: Alert): MulticastMessage {
  return {
    tokens,
    data: { title: short(alert.title, 120), body: short(alert.body.replace(/\s+/g, ' ').trim(), 180), tag: alert.tag, url: alert.url },
    webpush: { headers: { Urgency: 'high', TTL: '86400' } },
  };
}

async function send(devices: QueryDocumentSnapshot[], alert: Alert): Promise<number> {
  if (!devices.length) return 0;
  const result = await getMessaging().sendEachForMulticast(buildMessage(devices.map(d => d.get('token') as string), alert));
  // Devices that removed the app or turned alerts off in their settings are forgotten.
  const dead = devices.filter((_, i) => DEAD_TOKEN.has(result.responses[i].error?.code ?? ''));
  await Promise.all(dead.map(d => d.ref.delete()));
  const failed = result.failureCount - dead.length;
  if (failed) logger.warn(`${failed} alert(s) not accepted`, { codes: [...new Set(result.responses.map(r => r.error?.code).filter(Boolean))] });
  return result.successCount;
}

/** Alerts every device of these people. */
export async function alertPeople(db: Firestore, uids: string[], alert: Alert): Promise<number> {
  let sent = 0;
  for (let i = 0; i < uids.length; i += 30) { // "in" takes 30 values
    const devices = (await db.collection('pushTokens').where('uid', 'in', uids.slice(i, i + 30)).get()).docs;
    for (let j = 0; j < devices.length; j += BATCH) sent += await send(devices.slice(j, j + BATCH), alert);
  }
  return sent;
}

/** Alerts every customer device. */
export async function alertAllCustomers(db: Firestore, alert: Alert): Promise<number> {
  let sent = 0;
  let last: QueryDocumentSnapshot | undefined;
  for (;;) {
    let page = db.collection('pushTokens').where('side', '==', 'customer').limit(BATCH);
    if (last) page = page.startAfter(last);
    const { docs } = await page.get();
    sent += await send(docs, alert);
    if (docs.length < BATCH) return sent;
    last = docs[docs.length - 1];
  }
}

/** Active staff who may read customer messages. */
export async function supportStaff(db: Firestore): Promise<string[]> {
  const snap = await db.collection('users').where('role', 'in', ['owner', 'admin']).get();
  return snap.docs
    .filter(d => {
      const u = d.data() as UserProfile;
      return u.status === 'active' && (u.role === 'owner' || (u.permissions ?? []).includes('support'));
    })
    .map(d => d.id);
}
