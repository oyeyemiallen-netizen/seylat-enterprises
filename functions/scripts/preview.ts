/**
 * Renders every email template with the TEST fixtures into functions/email-previews/, plus an
 * index page, so the designs can be checked in a browser (desktop and phone widths) without sending.
 * Run: npm run preview
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as c from '../src/templates/customer';
import * as a from '../src/templates/admin';
import { EmailMessage } from '../src/templates/orderParts';
import { ctx, customer, later, order, product } from './fixtures';

const out = join(__dirname, '..', 'email-previews');
mkdirSync(out, { recursive: true });

const emails: [string, string, EmailMessage][] = [
  ['customer-welcome', 'Customer · A. Registration', c.welcomeEmail(customer, ctx)],
  ['customer-order-received', 'Customer · B. Order received', c.orderReceivedEmail(order, ctx)],
  ['customer-status-update', 'Customer · C. Status update', c.statusUpdateEmail(later.confirmed, ctx)],
  ['customer-payment', 'Customer · D. Payment confirmation', c.paymentReceivedEmail(later.paid, ctx)],
  ['customer-dispatched', 'Customer · E. Dispatch', c.dispatchedEmail(later.dispatched, ctx)],
  ['customer-delivered', 'Customer · F. Delivered', c.deliveredEmail(later.delivered, ctx)],
  ['customer-cancelled', 'Customer · G. Cancelled', c.cancelledEmail(later.cancelled, ctx)],
  ['admin-new-order', 'Admin · A. New order', a.adminNewOrderEmail(order, customer, ctx)],
  ['admin-payment', 'Admin · B. Payment', a.adminPaymentEmail(later.paid, customer, ctx)],
  ['admin-low-stock', 'Admin · C. Low stock', a.adminLowStockEmail(product, 5, 'Noodles & Pasta', ctx)],
  ['admin-out-of-stock', 'Admin · D. Out of stock', a.adminOutOfStockEmail({ ...product, stockCount: 0 }, 'Noodles & Pasta', ctx)],
  ['admin-cancelled', 'Admin · E. Cancellation', a.adminCancelledEmail(later.cancelled, customer, ctx)],
  [
    'admin-daily-summary',
    'Admin · F. Daily summary',
    a.adminDailySummaryEmail(
      {
        date: '10 December 2026',
        ordersReceived: 3,
        ordersDelivered: 2,
        ordersPending: 1,
        ordersCancelled: 0,
        paymentsVerified: 2,
        paymentsValue: 8200,
        salesValue: 8200,
        bestSellers: [{ name: 'Indomie Hungry Man Size', quantity: 8 }],
        lowStock: [{ name: 'Indomie Hungry Man Size', stockCount: 3 }],
      },
      ctx
    ),
  ],
];

const rows: string[] = [];
for (const [file, label, msg] of emails) {
  writeFileSync(join(out, `${file}.html`), msg.html);
  writeFileSync(join(out, `${file}.txt`), `Subject: ${msg.subject}\n\n${msg.text}\n`);
  rows.push(`<li><a href="${file}.html" target="preview">${label}</a><br><small>${msg.subject.replace(/</g, '&lt;')}</small></li>`);
}

writeFileSync(
  join(out, 'index.html'),
  `<!DOCTYPE html><html><head><meta charset="utf-8"><title>SEYLAT email previews (test data)</title>
<style>body{margin:0;font-family:Segoe UI,Arial,sans-serif;display:flex;height:100vh}nav{width:300px;overflow:auto;padding:16px;border-right:1px solid #ddd;font-size:14px}
li{margin:0 0 12px}small{color:#64748b}iframe{flex:1;border:0}</style></head>
<body><nav><h3>Email previews</h3><p><small>Rendered with TEST data only. Nothing is sent.</small></p><ol>${rows.join('')}</ol></nav>
<iframe name="preview" src="${emails[0][0]}.html"></iframe></body></html>`
);
console.log(`Wrote ${emails.length} previews to ${out}`);
