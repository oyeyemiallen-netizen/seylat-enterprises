/**
 * Sending, the delivery log and retries.
 *
 * Every email gets a log entry in the `mailLog` collection whose id is the email's key. Creating that
 * entry is the "claim": if it already exists the email was handled before, so a trigger that fires twice
 * (Firestore guarantees at-least-once) cannot send a duplicate. Resend also receives the key as its
 * Idempotency-Key, which covers a crash between sending and writing the result.
 */
import { DocumentReference, Firestore } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { EmailMessage } from './templates/orderParts';

export const MAIL_LOG = 'mailLog';
export const MAX_ATTEMPTS = 6;
const IN_CALL_TRIES = 3;
/** Customers' addresses stay in the owner-only mail log, never in the server logs. */
const maskEmails = (text: string) => text.replace(/[^\s@<>"']+@[^\s@<>"']+/g, '[email]');

const BACKOFF_MS = Number(process.env.EMAIL_BACKOFF_MS ?? 1000);

export type MailStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'disabled' | 'blocked' | 'skipped';

export interface DeliverySettings {
  enabled: boolean;
  /** When set, every email goes here instead of its real recipient. */
  testRecipient: string;
  from: string;
  replyTo: string;
  apiKey: string;
}

export interface OutgoingEmail {
  key: string;
  type: string;
  audience: 'customer' | 'admin';
  to: string;
  message: EmailMessage;
  refs?: Record<string, string>;
}

export type SendFn = (url: string, init: RequestInit) => Promise<Response>;

const nowIso = () => new Date().toISOString();
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Records an email that will not be sent (missing address, incomplete data), so it is visible in the log. */
export async function recordNotSent(
  db: Firestore,
  entry: { key: string; type: string; audience: string; to: string; status: 'blocked' | 'skipped'; reason: string; refs?: Record<string, string> }
): Promise<void> {
  try {
    await db.collection(MAIL_LOG).doc(entry.key).create({
      type: entry.type,
      audience: entry.audience,
      to: entry.to,
      status: entry.status,
      lastError: entry.reason,
      refs: entry.refs ?? {},
      attempts: 0,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    logger.warn(`Email ${entry.key} ${entry.status}: ${maskEmails(entry.reason ?? '')}`);
  } catch (e) {
    if (!isAlreadyExists(e)) throw e;
  }
}

function isAlreadyExists(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code;
  return code === 6 || code === 'already-exists' || code === 'ALREADY_EXISTS';
}

/** Claims, sends (with retries) and logs one email. Returns what happened. */
export async function deliver(db: Firestore, email: OutgoingEmail, settings: DeliverySettings, send: SendFn = fetch): Promise<MailStatus | 'duplicate'> {
  const ref = db.collection(MAIL_LOG).doc(email.key);
  const deliveredTo = settings.testRecipient || email.to;
  try {
    await ref.create({
      type: email.type,
      audience: email.audience,
      to: email.to,
      deliveredTo,
      testRedirect: Boolean(settings.testRecipient),
      subject: email.message.subject,
      html: email.message.html,
      text: email.message.text,
      refs: email.refs ?? {},
      status: 'sending',
      attempts: 0,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    if (isAlreadyExists(e)) {
      logger.info(`Email ${email.key} already handled; not sending again.`);
      return 'duplicate';
    }
    throw e;
  }

  if (!settings.enabled) {
    await ref.update({ status: 'disabled', lastError: 'Sending is switched off (EMAIL_SENDING_ENABLED=false)', updatedAt: nowIso() });
    return 'disabled';
  }

  return attemptSend(ref, { to: deliveredTo, subject: email.message.subject, html: email.message.html, text: email.message.text, type: email.type }, settings, IN_CALL_TRIES, 0, send);
}

interface StoredEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  type: string;
}

interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
  retryable?: boolean;
}

async function sendViaResend(key: string, mail: StoredEmail, settings: DeliverySettings, send: SendFn): Promise<SendResult> {
  if (!settings.apiKey) return { ok: false, error: 'RESEND_API_KEY is not set', retryable: false };
  if (!settings.from) return { ok: false, error: 'EMAIL_FROM is not set', retryable: false };
  try {
    const res = await send('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': key.slice(0, 256),
      },
      body: JSON.stringify({
        from: settings.from,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        ...(settings.replyTo ? { reply_to: settings.replyTo } : {}),
        tags: [{ name: 'type', value: mail.type.replace(/[^A-Za-z0-9_-]/g, '_') }],
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok) return { ok: true, id: body.id };
    // 429 (rate limit) and 5xx are temporary; other 4xx are configuration or data problems.
    return {
      ok: false,
      error: `Resend ${res.status}: ${body.message ?? body.name ?? res.statusText}`,
      retryable: res.status === 429 || res.status >= 500,
    };
  } catch (e) {
    return { ok: false, error: `Network error: ${(e as Error).message}`, retryable: true };
  }
}

/** Tries to send up to `tries` times now; on failure leaves the entry for the scheduled retry. */
export async function attemptSend(
  ref: DocumentReference,
  mail: StoredEmail,
  settings: DeliverySettings,
  tries: number,
  attemptsSoFar: number,
  send: SendFn = fetch
): Promise<MailStatus> {
  let attempts = attemptsSoFar;
  let last: SendResult = { ok: false, error: 'not attempted', retryable: true };
  for (let i = 0; i < tries && attempts < MAX_ATTEMPTS; i++) {
    if (i > 0) await sleep(BACKOFF_MS * 2 ** i); // 2s, 4s
    attempts++;
    last = await sendViaResend(ref.id, mail, settings, send);
    if (last.ok) {
      await ref.update({ status: 'sent', providerId: last.id ?? '', attempts, sentAt: nowIso(), updatedAt: nowIso(), lastError: null });
      logger.info(`Email ${ref.id} sent`);
      return 'sent';
    }
    if (!last.retryable) break;
  }
  const willRetry = Boolean(last.retryable) && attempts < MAX_ATTEMPTS;
  await ref.update({
    status: 'failed',
    attempts,
    lastError: last.error ?? 'Unknown error',
    retryable: willRetry,
    nextRetryAt: willRetry ? new Date(Date.now() + 15 * 60_000 * attempts).toISOString() : null,
    updatedAt: nowIso(),
  });
  logger.error(`Email ${ref.id} failed after ${attempts} attempt(s): ${maskEmails(last.error ?? 'Unknown error')}`);
  return 'failed';
}

/** Scheduled job: retries emails that failed for temporary reasons. */
export async function retryFailed(db: Firestore, settings: DeliverySettings, send: SendFn = fetch): Promise<number> {
  if (!settings.enabled) return 0;
  // 'sending' entries older than 15 minutes belong to a run that crashed mid-send.
  const snap = await db.collection(MAIL_LOG).where('status', 'in', ['failed', 'sending']).limit(100).get();
  const now = nowIso();
  const stuckBefore = new Date(Date.now() - 15 * 60_000).toISOString();
  let retried = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    if ((d.attempts ?? 0) >= MAX_ATTEMPTS) continue;
    if (d.status === 'failed' && (!d.retryable || (d.nextRetryAt && d.nextRetryAt > now))) continue;
    if (d.status === 'sending' && !(d.updatedAt < stuckBefore)) continue;
    // Claim it so two overlapping runs cannot both send it.
    const claimed = await db.runTransaction(async tx => {
      const fresh = (await tx.get(doc.ref)).data();
      if (fresh?.status !== d.status || fresh?.updatedAt !== d.updatedAt) return false;
      tx.update(doc.ref, { status: 'sending', updatedAt: nowIso() });
      return true;
    });
    if (!claimed) continue;
    await attemptSend(doc.ref, { to: d.deliveredTo, subject: d.subject, html: d.html, text: d.text, type: d.type }, settings, 1, d.attempts ?? 0, send);
    retried++;
  }
  return retried;
}
