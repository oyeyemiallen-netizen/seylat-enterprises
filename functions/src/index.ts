/**
 * SEYLAT email notifications. Each function reacts to a change the web app already makes
 * (a customer registers, an order is placed or moves on, a payment is recorded, stock falls),
 * so no web-app code has to remember to send email, and nobody can trigger one from a browser.
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as logger from 'firebase-functions/logger';
import { createHash } from 'node:crypto';
import {
  ADMIN_ALERT_EMAILS,
  APP_URL,
  DATABASE_ID,
  EMAIL_FROM,
  EMAIL_REPLY_TO,
  EMAIL_SENDING_ENABLED,
  EMAIL_TEST_RECIPIENT,
  GENERATED_EMAIL_DOMAIN,
  REGION,
  RESEND_API_KEY,
  TIME_ZONE,
} from './config';
import { DeliverySettings, deliver, recordNotSent, retryFailed } from './delivery';
import { AdminOrderEmail, CustomerOrderEmail, emailKey, planOrderCreated, planOrderUpdated, planStockAlert } from './plan';
import { EmailContext, TemplateDataError } from './templates/layout';
import { EmailMessage } from './templates/orderParts';
import * as customerMail from './templates/customer';
import * as adminMail from './templates/admin';
import { AlertCategory, alertAllCustomers, alertPeople, staffWith } from './push';
import { OwnerAlertRecord, ownerAlertText, planStaffAlerts, StaffAlertRecord, StaffArea, staffAlertText } from './staffAlerts';
import { AdminPermission, Order, Product, StoreProfile, UserProfile } from './types';

initializeApp();
const db = getFirestore(DATABASE_ID);
setGlobalOptions({ region: REGION, maxInstances: 5 });

const CATEGORY_LABELS: Record<string, string> = {
  provisions: 'Provisions & Cereals',
  noodles: 'Noodles & Pasta',
  snacks: 'Snacks & Chinchin',
  biscuits: 'Biscuits',
  'dairy-drinks': 'Milk & Drinks',
  bakery: 'Fresh Bread',
  sweets: 'Sweets & Chews',
};

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function settings(): DeliverySettings {
  return {
    enabled: EMAIL_SENDING_ENABLED.value(),
    testRecipient: EMAIL_TEST_RECIPIENT.value().trim(),
    from: EMAIL_FROM.value().trim(),
    replyTo: EMAIL_REPLY_TO.value().trim(),
    apiKey: RESEND_API_KEY.value().trim(),
  };
}

async function loadStore(): Promise<StoreProfile> {
  const snap = await db.doc('store/config').get();
  const s = (snap.data() ?? {}) as Partial<StoreProfile>;
  // Contact details come only from the owner's saved store settings; nothing is made up here.
  return {
    name: s.name ?? 'Seylat Enterprises',
    phone: s.phone ?? '',
    email: s.email ?? '',
    address: s.address ?? '',
    currencySymbol: s.currencySymbol ?? '₦',
    estimatedDeliveryMin: s.estimatedDeliveryMin ?? 0,
    estimatedDeliveryMax: s.estimatedDeliveryMax ?? 0,
    lowStockThreshold: s.lowStockThreshold,
    dailySummaryEmail: s.dailySummaryEmail === true,
  };
}

async function emailContext(): Promise<EmailContext> {
  return { store: await loadStore(), appUrl: APP_URL.value().trim(), timeZone: TIME_ZONE };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A real inbox: well-formed and not one of the generated sign-in addresses for phone-only accounts. */
function realEmail(value: string | undefined | null): string | null {
  const email = value?.trim().toLowerCase();
  return email && EMAIL_RE.test(email) && !email.endsWith(GENERATED_EMAIL_DOMAIN) ? email : null;
}

async function loadUser(uid: string): Promise<UserProfile | null> {
  const snap = await db.doc(`users/${uid}`).get();
  return snap.exists ? ({ ...(snap.data() as UserProfile), id: snap.id }) : null;
}

/** Active staff who look after `area`, plus any extra alert addresses. The owner always receives. */
async function staffRecipients(area: AdminPermission | 'owner-only'): Promise<string[]> {
  const snap = await db.collection('users').where('role', 'in', ['owner', 'admin']).get();
  const emails = snap.docs
    .map(d => d.data() as UserProfile)
    .filter(u => u.status === 'active')
    .filter(u => u.role === 'owner' || (area !== 'owner-only' && (u.permissions ?? []).includes(area)))
    .map(u => realEmail(u.email))
    .filter((e): e is string => Boolean(e));
  if (area !== 'owner-only') {
    for (const extra of ADMIN_ALERT_EMAILS.value().split(',')) {
      const e = realEmail(extra);
      if (e) emails.push(e);
    }
  }
  return [...new Set(emails)];
}

const recipientTag = (email: string) => createHash('sha256').update(email).digest('hex').slice(0, 12);

/** Builds and delivers one email; incomplete data is logged as "blocked" instead of being sent. */
async function sendOne(
  key: string,
  type: string,
  audience: 'customer' | 'admin',
  to: string | null,
  build: () => EmailMessage,
  refs: Record<string, string>
): Promise<void> {
  if (!to) {
    await recordNotSent(db, { key, type, audience, to: '', status: 'skipped', reason: 'No email address on file', refs });
    return;
  }
  let message: EmailMessage;
  try {
    message = build();
  } catch (e) {
    if (e instanceof TemplateDataError) {
      await recordNotSent(db, { key, type, audience, to, status: 'blocked', reason: e.message, refs });
      return;
    }
    throw e;
  }
  await deliver(db, { key, type, audience, to, message, refs }, settings());
}

const orderFrom = (id: string, data: unknown) => ({ ...(data as Order), id });

// ---------------------------------------------------------------------------
// Customer registration
// ---------------------------------------------------------------------------

export const onCustomerRegistered = onDocumentCreated(
  { document: 'users/{uid}', database: DATABASE_ID, secrets: [RESEND_API_KEY] },
  async event => {
    const profile = event.data?.data() as UserProfile | undefined;
    if (!profile || profile.role !== 'customer') return;
    const ctx = await emailContext();
    const customer = { ...profile, id: event.params.uid };
    await sendOne(
      emailKey('user', customer.id, 'welcome'),
      'customer_welcome',
      'customer',
      realEmail(customer.email),
      () => customerMail.welcomeEmail(customer, ctx),
      { userId: customer.id }
    );
  }
);

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

async function sendOrderEmails(order: Order, customerTypes: CustomerOrderEmail[], adminTypes: AdminOrderEmail[]): Promise<void> {
  if (!customerTypes.length && !adminTypes.length) return;
  const [ctx, customer] = await Promise.all([emailContext(), loadUser(order.customerId)]);
  const refs = { orderId: order.id, orderNumber: order.orderNumber ?? '' };

  for (const type of customerTypes) {
    const build: Record<CustomerOrderEmail, () => EmailMessage> = {
      received: () => customerMail.orderReceivedEmail(order, ctx),
      status: () => customerMail.statusUpdateEmail(order, ctx),
      dispatched: () => customerMail.dispatchedEmail(order, ctx),
      delivered: () => customerMail.deliveredEmail(order, ctx),
      cancelled: () => customerMail.cancelledEmail(order, ctx),
      payment: () => customerMail.paymentReceivedEmail(order, ctx),
    };
    // One status email per status, so a repeated trigger never mails the same update twice.
    const key = emailKey('order', order.id, 'customer', type === 'status' ? `status-${order.status}` : type);
    await sendOne(key, `customer_order_${type}`, 'customer', realEmail(customer?.email), build[type], refs);
  }

  if (adminTypes.length) {
    const recipients = await staffRecipients('orders');
    if (!recipients.length) logger.warn(`No admin email addresses on file for order ${order.id}`);
    for (const type of adminTypes) {
      const build: Record<AdminOrderEmail, () => EmailMessage> = {
        new_order: () => adminMail.adminNewOrderEmail(order, customer, ctx),
        payment: () => adminMail.adminPaymentEmail(order, customer, ctx),
        cancelled: () => adminMail.adminCancelledEmail(order, customer, ctx),
      };
      for (const to of recipients) {
        await sendOne(emailKey('order', order.id, 'admin', type, recipientTag(to)), `admin_order_${type}`, 'admin', to, build[type], refs);
      }
    }
  }
}

export const onOrderPlaced = onDocumentCreated(
  { document: 'orders/{orderId}', database: DATABASE_ID, secrets: [RESEND_API_KEY] },
  async event => {
    if (!event.data) return;
    const order = orderFrom(event.params.orderId, event.data.data());
    const plan = planOrderCreated(order);
    await sendOrderEmails(order, plan.customer, plan.admin);
  }
);

export const onOrderChanged = onDocumentUpdated(
  { document: 'orders/{orderId}', database: DATABASE_ID, secrets: [RESEND_API_KEY] },
  async event => {
    if (!event.data) return;
    const before = orderFrom(event.params.orderId, event.data.before.data());
    const after = orderFrom(event.params.orderId, event.data.after.data());
    const plan = planOrderUpdated(before, after);
    await sendOrderEmails(after, plan.customer, plan.admin);
  }
);

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

export const onStockChanged = onDocumentUpdated(
  { document: 'products/{productId}', database: DATABASE_ID, secrets: [RESEND_API_KEY] },
  async event => {
    if (!event.data) return;
    const before = { ...(event.data.before.data() as Product), id: event.params.productId };
    const after = { ...(event.data.after.data() as Product), id: event.params.productId };
    const ctx = await emailContext();
    const alert = planStockAlert(before, after, ctx.store.lowStockThreshold ?? 5);
    if (!alert) return;

    const category = CATEGORY_LABELS[after.category] ?? after.category;
    const threshold = after.lowStockThreshold ?? ctx.store.lowStockThreshold ?? 5;
    const recipients = [...new Set([...(await staffRecipients('inventory')), ...(await staffRecipients('products'))])];
    for (const to of recipients) {
      // The event id makes each crossing its own alert while repeated deliveries of the same event are ignored.
      await sendOne(
        emailKey('stock', after.id, alert, event.id, recipientTag(to)),
        `admin_${alert}`,
        'admin',
        to,
        () => (alert === 'out_of_stock' ? adminMail.adminOutOfStockEmail(after, category, ctx) : adminMail.adminLowStockEmail(after, threshold, category, ctx)),
        { productId: after.id }
      );
    }
  }
);

// ---------------------------------------------------------------------------
// Daily summary (owner opts in under Settings) and retries
// ---------------------------------------------------------------------------

/** Start of today in the business time zone, as an ISO string comparable with the app's timestamps. */
function startOfBusinessDay(now = new Date()): { iso: string; label: string } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); // YYYY-MM-DD
  const [y, m, d] = parts.split('-').map(Number);
  // Lagos is UTC+1 all year (no daylight saving).
  const start = new Date(Date.UTC(y, m - 1, d) - 60 * 60 * 1000);
  const label = now.toLocaleDateString('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' });
  return { iso: start.toISOString(), label };
}

export const dailyBusinessSummary = onSchedule(
  { schedule: '0 20 * * *', timeZone: TIME_ZONE, secrets: [RESEND_API_KEY] },
  async () => {
    const ctx = await emailContext();
    if (!ctx.store.dailySummaryEmail) {
      logger.info('Daily summary is switched off in store settings.');
      return;
    }
    const { iso: since, label } = startOfBusinessDay();
    const orders = db.collection('orders');
    const [created, delivered, cancelled, paid, pending, products] = await Promise.all([
      orders.where('createdAt', '>=', since).get(),
      orders.where('deliveredAt', '>=', since).get(),
      orders.where('cancelledAt', '>=', since).get(),
      orders.where('paidAt', '>=', since).get(),
      orders.where('status', '==', 'awaiting_transport_fee').get(),
      db.collection('products').get(),
    ]);

    const paidOrders = paid.docs.map(d => d.data() as Order).filter(o => o.paymentStatus === 'paid');
    const deliveredOrders = delivered.docs.map(d => d.data() as Order).filter(o => o.status === 'delivered');
    const sold = new Map<string, number>();
    for (const o of created.docs.map(d => d.data() as Order)) {
      if (o.status === 'cancelled') continue;
      for (const i of o.items ?? []) sold.set(i.product.name, (sold.get(i.product.name) ?? 0) + i.quantity);
    }
    const defaultThreshold = ctx.store.lowStockThreshold ?? 5;
    const lowStock = products.docs
      .map(d => d.data() as Product)
      .filter(p => p.active !== false && p.stockCount <= (p.lowStockThreshold ?? defaultThreshold))
      .sort((a, b) => a.stockCount - b.stockCount)
      .map(p => ({ name: p.name, stockCount: p.stockCount }));

    const summary: adminMail.DailySummary = {
      date: label,
      ordersReceived: created.size,
      ordersDelivered: deliveredOrders.length,
      ordersPending: pending.size,
      ordersCancelled: cancelled.docs.filter(d => (d.data() as Order).status === 'cancelled').length,
      paymentsVerified: paidOrders.length,
      paymentsValue: paidOrders.reduce((s, o) => s + o.total, 0),
      salesValue: deliveredOrders.reduce((s, o) => s + o.total, 0),
      bestSellers: [...sold.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, quantity]) => ({ name, quantity })),
      lowStock,
    };

    for (const to of await staffRecipients('owner-only')) {
      await sendOne(
        emailKey('daily-summary', since.slice(0, 10), recipientTag(to)),
        'admin_daily_summary',
        'admin',
        to,
        () => adminMail.adminDailySummaryEmail(summary, ctx),
        { date: label }
      );
    }
  }
);

export const retryFailedEmails = onSchedule({ schedule: 'every 30 minutes', secrets: [RESEND_API_KEY] }, async () => {
  const count = await retryFailed(db, settings());
  if (count) logger.info(`Retried ${count} email(s).`);
});

// ---------------------------------------------------------------------------
// Alerts on phones and computers. The app saves the announcement, notification or message; these pass it on
// to the devices of the people it is for, and to nobody else.
// ---------------------------------------------------------------------------

type Channel = 'announcements' | 'notifications';
interface InboxRecord { kind?: string; title?: string; body?: string; orderId?: string }

/** The same grouping as noticeCategory() in the web app. */
const categoryOf = (channel: Channel, kind = ''): AlertCategory =>
  channel === 'announcements' || kind === 'custom' ? 'announcements'
    : ['order_placed', 'processing', 'ready', 'out_for_delivery', 'delivered'].includes(kind) ? 'orders' : null;

const inboxAlert = (channel: Channel, id: string, m: InboxRecord) => ({
  title: m.title ?? 'Seylat Enterprises',
  body: m.body ?? '',
  tag: id,
  url: m.orderId ? `/?order=${m.orderId}` : `/?open=${channel}`,
});

const forEveryone = (channel: Channel) => onDocumentCreated({ document: `${channel}/{id}`, database: DATABASE_ID }, async event => {
  if (!event.data) return;
  const sent = await alertAllCustomers(db, inboxAlert(channel, event.params.id, event.data.data()));
  logger.info(`Alerted ${sent} device(s)`, { channel, id: event.params.id });
});

const forOneCustomer = (channel: Channel) => onDocumentCreated({ document: `users/{uid}/${channel}/{id}`, database: DATABASE_ID }, async event => {
  if (!event.data) return;
  const message = event.data.data() as InboxRecord;
  if (message.kind === 'support_reply') return; // pushSupportMessage sends that one
  await alertPeople(db, [event.params.uid], inboxAlert(channel, event.params.id, message), categoryOf(channel, message.kind));
});

export const pushAnnouncement = forEveryone('announcements');
export const pushNotification = forEveryone('notifications');
export const pushCustomerAnnouncement = forOneCustomer('announcements');
export const pushCustomerNotification = forOneCustomer('notifications');

export const pushSupportMessage = onDocumentCreated(
  { document: 'conversations/{conversationId}/messages/{messageId}', database: DATABASE_ID },
  async event => {
    if (!event.data) return;
    const { conversationId } = event.params;
    const message = event.data.data() as { from: 'customer' | 'staff'; text: string };
    const conversation = (await db.doc(`conversations/${conversationId}`).get()).data();
    if (!conversation) return;
    const base = { body: message.text, tag: `support-${conversationId}` };
    if (message.from === 'staff') {
      await alertPeople(db, [conversation.customerId as string], { ...base, title: 'Reply from customer care', url: `/?chat=${conversationId}` }, 'chat');
    } else {
      await alertPeople(db, await staffWith(db, 'support'), { ...base, title: `Message from ${conversation.customerName}`, url: `/admin?chat=${conversationId}` }, 'support');
    }
  }
);

/** Adds the staff alert for an order event if the customer's own phone did not. */
export const saveStaffAlerts = onDocumentWritten({ document: 'orders/{orderId}', database: DATABASE_ID }, async event => {
  if (!event.data?.after.exists) return;
  const { orderId } = event.params;
  const before = event.data.before.exists ? orderFrom(orderId, event.data.before.data()) : null;
  for (const { area, alert } of planStaffAlerts(before, orderFrom(orderId, event.data.after.data()))) {
    await db.doc(`staffAlerts/${area}/items/${alert.id}`).create({ ...alert, at: FieldValue.serverTimestamp() }).catch(e => {
      if (e.code !== 6) throw e; // 6: already there, which is the usual case
    });
  }
});

/** Order and payment alerts, to the devices of staff who look after them. Messages go through pushSupportMessage. */
export const pushStaffAlert = onDocumentCreated({ document: 'staffAlerts/{area}/items/{id}', database: DATABASE_ID }, async event => {
  const area = event.params.area as StaffArea;
  if (!event.data || area === 'support') return;
  if (area === 'staff') {
    const about = event.data.data() as OwnerAlertRecord;
    await alertPeople(db, await staffWith(db, area), { ...ownerAlertText(about), tag: event.params.id, url: '/admin?section=access' }, area);
    return;
  }
  const alert = event.data.data() as StaffAlertRecord;
  await alertPeople(db, await staffWith(db, area), {
    ...staffAlertText(alert), tag: event.params.id,
    url: area === 'payments' ? '/admin?section=payment-notifications' : `/admin?order=${alert.orderId}`,
  }, area);
});
