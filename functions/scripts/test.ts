/**
 * Tests for the email system, run against an in-memory database and a fake email service.
 * Nothing is sent and nothing touches the real database. Run: npm test
 */
process.env.EMAIL_BACKOFF_MS = '1';

import assert from 'node:assert/strict';
import * as c from '../src/templates/customer';
import * as a from '../src/templates/admin';
import { TemplateDataError } from '../src/templates/layout';
import { planOrderCreated, planOrderUpdated, planStockAlert } from '../src/plan';
import { DeliverySettings, deliver, retryFailed, MAX_ATTEMPTS } from '../src/delivery';
import { ctx, customer, later, order, product } from './fixtures';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${(e as Error).message}`);
  }
}

// --- A tiny in-memory stand-in for the Firestore calls delivery.ts makes -------------------------
class FakeDb {
  docs = new Map<string, Record<string, unknown>>();
  collection(name: string) {
    const db = this;
    return {
      doc: (id: string) => db.ref(`${name}/${id}`, id),
      where: (field: string, op: string, values: unknown[]) => ({
        limit: () => ({
          get: async () => ({
            docs: [...db.docs.entries()]
              .filter(([path, d]) => path.startsWith(`${name}/`) && op === 'in' && values.includes(d[field]))
              .map(([path, d]) => ({ data: () => ({ ...d }), ref: db.ref(path, path.split('/')[1]) })),
          }),
        }),
      }),
    };
  }
  ref(path: string, id: string) {
    const db = this;
    return {
      id,
      path,
      create: async (data: Record<string, unknown>) => {
        if (db.docs.has(path)) throw Object.assign(new Error('exists'), { code: 6 });
        db.docs.set(path, { ...data });
      },
      update: async (data: Record<string, unknown>) => {
        db.docs.set(path, { ...db.docs.get(path), ...data });
      },
    };
  }
  async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
    const tx = {
      get: async (ref: { path: string }) => ({ data: () => this.docs.get(ref.path) }),
      update: (ref: { path: string }, data: Record<string, unknown>) => this.docs.set(ref.path, { ...this.docs.get(ref.path), ...data }),
    };
    return fn(tx);
  }
}

/** Fake Resend: returns the queued responses in order and records each request. */
function fakeResend(...statuses: number[]) {
  const calls: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const send = async (_url: string, init: RequestInit) => {
    calls.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    const status = statuses.length ? statuses.shift()! : 200;
    if (status === 0) throw new Error('ECONNRESET');
    return new Response(JSON.stringify(status === 200 ? { id: `re_${calls.length}` } : { message: `error ${status}` }), { status });
  };
  return { send, calls };
}

const settings = (over: Partial<DeliverySettings> = {}): DeliverySettings => ({
  enabled: true,
  testRecipient: '',
  from: 'Seylat Enterprises <orders@example.com>',
  replyTo: '',
  apiKey: 'test-key-not-real',
  ...over,
});

const outgoing = (key = 'order__test-order-1__customer__received') => ({
  key,
  type: 'customer_order_received',
  audience: 'customer' as const,
  to: customer.email,
  message: c.orderReceivedEmail(order, ctx),
});

async function main() {
  console.log('\nSubjects and content');
  await test('every subject line matches the specification', () => {
    const ref = order.orderNumber;
    assert.equal(c.welcomeEmail(customer, ctx).subject, 'Welcome to Seylat Enterprises!');
    assert.equal(c.orderReceivedEmail(order, ctx).subject, `Your Order Has Been Received – Order #${ref}`);
    assert.equal(c.statusUpdateEmail(later.confirmed, ctx).subject, `Update on Your Seylat Enterprises Order – #${ref}`);
    assert.equal(c.paymentReceivedEmail(later.paid, ctx).subject, `Payment Received – Order #${ref}`);
    assert.equal(c.dispatchedEmail(later.dispatched, ctx).subject, `Your Order Is on Its Way – #${ref}`);
    assert.equal(c.deliveredEmail(later.delivered, ctx).subject, `Your Order Has Been Delivered – #${ref}`);
    assert.equal(c.cancelledEmail(later.cancelled, ctx).subject, `Your Order Has Been Cancelled – #${ref}`);
    assert.equal(a.adminNewOrderEmail(order, customer, ctx).subject, `NEW ORDER RECEIVED – #${ref}`);
    assert.equal(a.adminPaymentEmail(later.paid, customer, ctx).subject, `PAYMENT RECEIVED – ORDER #${ref}`);
    assert.equal(a.adminLowStockEmail(product, 5, 'Noodles & Pasta', ctx).subject, `LOW STOCK ALERT – ${product.name}`);
    assert.equal(a.adminOutOfStockEmail({ ...product, stockCount: 0 }, 'Noodles & Pasta', ctx).subject, `OUT OF STOCK – ${product.name}`);
    assert.equal(a.adminCancelledEmail(later.cancelled, customer, ctx).subject, `ORDER CANCELLED – #${ref}`);
  });

  await test('order received shows name, items, quantities, prices, totals, address and the not-yet-confirmed note', () => {
    const { html, text } = c.orderReceivedEmail(order, ctx);
    for (const s of ['Dear Test,', '#SY-261210-TEST', 'Indomie Hungry Man Size', '₦450 each', '₦1,800', '₦3,600', '₦500', '₦4,100', '1 Test Street, Test City', 'Awaiting payment', 'VIEW MY ORDER', 'does not yet mean it has been confirmed or dispatched'])
      assert.ok(html.includes(s) || text.includes(s), `missing "${s}"`);
    assert.ok(html.includes('https://shop.example.com/?order=test-order-1'), 'order link');
  });

  await test('admin new-order alert has customer contacts, items and the dashboard button', () => {
    const { html } = a.adminNewOrderEmail(order, customer, ctx);
    for (const s of ['Test Customer', '2348005550101', 'test.customer@example.com', '₦4,100', 'VIEW ORDER IN DASHBOARD', 'https://shop.example.com/admin?order=test-order-1', 'Call on arrival'])
      assert.ok(html.includes(s), `missing "${s}"`);
  });

  await test('customer emails never contain admin links or staff-only wording', () => {
    for (const m of [c.orderReceivedEmail(order, ctx), c.cancelledEmail(later.cancelled, ctx), c.paymentReceivedEmail(later.paid, ctx), c.dispatchedEmail(later.dispatched, ctx)]) {
      assert.ok(!m.html.includes('/admin'), 'admin link in customer email');
      assert.ok(!/inventory|stock restored|restoration/i.test(m.text), 'inventory detail in customer email');
    }
  });

  await test('footer uses only saved store contacts and never invents a phone number', () => {
    const { html } = c.welcomeEmail(customer, ctx); // fixture store has an email but no phone/address
    assert.ok(html.includes('support@example.com'));
    assert.ok(!html.includes('Phone:'));
    assert.ok(html.includes('SEYLAT ENTERPRISES') && html.includes('All rights reserved'));
  });

  await test('cancellation explains refunds only when the order was paid', () => {
    assert.ok(c.cancelledEmail(later.cancelled, ctx).text.includes('No payment was taken'));
    assert.ok(c.cancelledEmail({ ...later.cancelled, paymentStatus: 'paid' }, ctx).text.includes('arrange your refund'));
  });

  console.log('\nRefusing incomplete or wrong information');
  await test('a wrong total blocks the email', () => {
    assert.throws(() => c.orderReceivedEmail({ ...order, total: 9999 }, ctx), TemplateDataError);
  });
  await test('a subtotal that does not match the items blocks the email', () => {
    assert.throws(() => a.adminNewOrderEmail({ ...order, subtotal: 100, total: 600 }, customer, ctx), TemplateDataError);
  });
  await test('a missing customer name blocks the email', () => {
    assert.throws(() => c.orderReceivedEmail({ ...order, customerName: '' }, ctx), TemplateDataError);
  });
  await test('payment confirmation needs a transaction reference', () => {
    assert.throws(() => c.paymentReceivedEmail({ ...later.paid, paymentReference: undefined }, ctx), TemplateDataError);
  });
  await test('a missing delivery address blocks the email', () => {
    assert.throws(() => c.dispatchedEmail({ ...later.dispatched, deliveryAddress: { ...order.deliveryAddress, street: '' } }, ctx), TemplateDataError);
  });
  await test('no rendered email contains unfilled values', () => {
    for (const m of [c.welcomeEmail(customer, ctx), c.orderReceivedEmail(order, ctx), c.deliveredEmail(later.delivered, ctx), a.adminCancelledEmail(later.cancelled, null, ctx)]) {
      assert.ok(!/\{\{|undefined|NaN|\bnull\b/.test(m.subject + m.text), m.subject);
    }
  });

  console.log('\nWhen emails are triggered');
  await test('a new order mails the customer and the admins', () => {
    assert.deepEqual(planOrderCreated(order), { customer: ['received'], admin: ['new_order'] });
  });
  await test('status changes map to the right customer email', () => {
    assert.deepEqual(planOrderUpdated(order, later.confirmed).customer, ['status']);
    assert.deepEqual(planOrderUpdated(later.confirmed, later.dispatched).customer, ['dispatched', 'payment']);
    assert.deepEqual(planOrderUpdated(later.dispatched, { ...later.dispatched, status: 'delivered' }).customer, ['delivered']);
    assert.deepEqual(planOrderUpdated(order, later.cancelled), { customer: ['cancelled'], admin: ['cancelled'] });
  });
  await test('payment emails only when payment becomes verified (paid)', () => {
    assert.deepEqual(planOrderUpdated(later.confirmed, later.paid), { customer: ['payment'], admin: ['payment'] });
    assert.deepEqual(planOrderUpdated(later.paid, { ...later.paid, courier: { name: 'X', phone: '1' } }), { customer: [], admin: [] });
  });
  await test('an unrelated edit (courier, notes) sends nothing', () => {
    assert.deepEqual(planOrderUpdated(later.confirmed, { ...later.confirmed, courier: { name: 'X', phone: '1' } }), { customer: [], admin: [] });
  });
  await test('stock alerts fire once when crossing the line, not on every sale', () => {
    assert.equal(planStockAlert({ ...product, stockCount: 8 }, { ...product, stockCount: 5 }), 'low_stock');
    assert.equal(planStockAlert({ ...product, stockCount: 5 }, { ...product, stockCount: 4 }), null);
    assert.equal(planStockAlert({ ...product, stockCount: 2 }, { ...product, stockCount: 0 }), 'out_of_stock');
    assert.equal(planStockAlert({ ...product, stockCount: 0 }, { ...product, stockCount: 10 }), null);
    assert.equal(planStockAlert({ ...product, stockCount: 9 }, { ...product, stockCount: 0, active: false }), null);
  });

  console.log('\nDelivery, duplicates, retries and logging');
  await test('a sent email is logged with its provider id and idempotency key', async () => {
    const db = new FakeDb();
    const resend = fakeResend(200);
    assert.equal(await deliver(db as never, outgoing(), settings(), resend.send), 'sent');
    const log = db.docs.get('mailLog/order__test-order-1__customer__received')!;
    assert.equal(log.status, 'sent');
    assert.equal(log.providerId, 're_1');
    assert.equal(resend.calls[0].headers['Idempotency-Key'], 'order__test-order-1__customer__received');
    assert.deepEqual(resend.calls[0].body.to, ['test.customer@example.com']);
  });
  await test('the same email triggered twice is sent once', async () => {
    const db = new FakeDb();
    const resend = fakeResend(200, 200);
    await deliver(db as never, outgoing(), settings(), resend.send);
    assert.equal(await deliver(db as never, outgoing(), settings(), resend.send), 'duplicate');
    assert.equal(resend.calls.length, 1);
  });
  await test('temporary failures (500, network) are retried and then succeed', async () => {
    const db = new FakeDb();
    const resend = fakeResend(500, 0, 200);
    assert.equal(await deliver(db as never, outgoing(), settings(), resend.send), 'sent');
    assert.equal(db.docs.get('mailLog/order__test-order-1__customer__received')!.attempts, 3);
  });
  await test('a permanent failure (422) is logged and not retried', async () => {
    const db = new FakeDb();
    const resend = fakeResend(422);
    assert.equal(await deliver(db as never, outgoing(), settings(), resend.send), 'failed');
    const log = db.docs.get('mailLog/order__test-order-1__customer__received')!;
    assert.equal(resend.calls.length, 1);
    assert.equal(log.retryable, false);
    assert.match(String(log.lastError), /422/);
  });
  await test('the scheduled retry resends emails that failed temporarily, up to the limit', async () => {
    const db = new FakeDb();
    await deliver(db as never, outgoing(), settings(), fakeResend(503, 503, 503).send);
    const path = 'mailLog/order__test-order-1__customer__received';
    assert.equal(db.docs.get(path)!.status, 'failed');
    db.docs.set(path, { ...db.docs.get(path), nextRetryAt: '2000-01-01T00:00:00.000Z' });
    const resend = fakeResend(200);
    assert.equal(await retryFailed(db as never, settings(), resend.send), 1);
    assert.equal(db.docs.get(path)!.status, 'sent');
    assert.ok(MAX_ATTEMPTS >= 4);
  });
  await test('with sending switched off, nothing is sent but the email is logged', async () => {
    const db = new FakeDb();
    const resend = fakeResend(200);
    assert.equal(await deliver(db as never, outgoing(), settings({ enabled: false }), resend.send), 'disabled');
    assert.equal(resend.calls.length, 0);
  });
  await test('test mode redirects every email to the test inbox', async () => {
    const db = new FakeDb();
    const resend = fakeResend(200);
    await deliver(db as never, outgoing(), settings({ testRecipient: 'owner-test@example.com' }), resend.send);
    assert.deepEqual(resend.calls[0].body.to, ['owner-test@example.com']);
    const log = db.docs.get('mailLog/order__test-order-1__customer__received')!;
    assert.equal(log.to, 'test.customer@example.com');
    assert.equal(log.testRedirect, true);
  });
  await test('a missing API key fails safely without calling the service', async () => {
    const db = new FakeDb();
    const resend = fakeResend(200);
    assert.equal(await deliver(db as never, outgoing(), settings({ apiKey: '' }), resend.send), 'failed');
    assert.equal(resend.calls.length, 0);
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main();
