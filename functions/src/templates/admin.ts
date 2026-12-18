/**
 * Admin emails: formal, operational and information-dense, each with a direct dashboard link.
 * Customer passwords and sign-in details are never part of these (the database holds none).
 */
import { Order, Product, UserProfile } from '../types';
import {
  EmailContext,
  assertComplete,
  bulletList,
  dateTime,
  esc,
  htmlToText,
  infoTable,
  link,
  money,
  need,
  notice,
  paragraph,
  renderLayout,
  sectionTitle,
} from './layout';
import { EmailMessage, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, addressText, orderItemsTable, orderRef } from './orderParts';

function finish(subject: string, html: string): EmailMessage {
  assertComplete(subject, html);
  return { subject, html, text: htmlToText(html) };
}

const dashboardOrder = (order: Order, ctx: EmailContext) => link(ctx, `/admin?order=${encodeURIComponent(order.id)}`);
const contactEmail = (customer: UserProfile | null) => customer?.email?.trim() || 'Not provided';

function customerRows(order: Order, customer: UserProfile | null): [string, string][] {
  return [
    ['Customer name', need(order.customerName, 'customer name')],
    ['Customer phone', need(order.customerPhone || order.deliveryAddress?.phone, 'customer phone')],
    ['Customer email', contactEmail(customer)],
  ];
}

// A. New order alert
export function adminNewOrderEmail(order: Order, customer: UserProfile | null, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `NEW ORDER RECEIVED – #${ref}`;
  const html = renderLayout(
    {
      audience: 'admin',
      preheader: `${order.customerName} · ${money(order.total, ctx)} · awaiting acceptance`,
      heading: `New order #${ref}`,
      greeting: 'Team,',
      body:
        paragraph('A customer has placed a new order. It is <strong>pending</strong> until accepted in the dashboard; stock is deducted on acceptance.') +
        infoTable([
          ['Order reference', `#${ref}`],
          ['Order date and time', dateTime(order.createdAt, ctx)],
          ...customerRows(order, customer),
          ['Delivery address', addressText(order)],
          ...(order.deliveryAddress.deliveryNotes?.trim() ? ([['Delivery notes', order.deliveryAddress.deliveryNotes.trim()]] as [string, string][]) : []),
          ['Payment method', PAYMENT_METHOD_LABELS[order.paymentMethod]],
          ['Payment status', PAYMENT_STATUS_LABELS[order.paymentStatus]],
          ['Order total', money(order.total, ctx)],
        ]) +
        sectionTitle('Items') +
        orderItemsTable(order, ctx),
      cta: { label: 'VIEW ORDER IN DASHBOARD', url: dashboardOrder(order, ctx) },
    },
    ctx
  );
  return finish(subject, html);
}

// B. Payment notification
export function adminPaymentEmail(order: Order, customer: UserProfile | null, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `PAYMENT RECEIVED – ORDER #${ref}`;
  const html = renderLayout(
    {
      audience: 'admin',
      preheader: `${money(order.total, ctx)} recorded for order #${ref}`,
      heading: `Payment recorded for order #${ref}`,
      greeting: 'Team,',
      body:
        paragraph('A payment has been verified and recorded against the order below.') +
        infoTable([
          ['Order reference', `#${ref}`],
          ...customerRows(order, customer),
          ['Amount received', money(order.total, ctx)],
          ['Payment method', PAYMENT_METHOD_LABELS[order.paymentMethod]],
          ['Transaction reference', need(order.paymentReference, 'transaction reference')],
          ['Payment timestamp', dateTime(order.paidAt, ctx)],
        ]),
      cta: { label: 'VIEW ORDER IN DASHBOARD', url: dashboardOrder(order, ctx) },
    },
    ctx
  );
  return finish(subject, html);
}

// C. Low inventory alert
export function adminLowStockEmail(product: Product, threshold: number, categoryLabel: string, ctx: EmailContext): EmailMessage {
  const name = need(product.name, 'product name');
  const subject = `LOW STOCK ALERT – ${name}`;
  const html = renderLayout(
    {
      audience: 'admin',
      preheader: `${name}: ${product.stockCount} left (threshold ${threshold})`,
      heading: 'Low stock alert',
      greeting: 'Team,',
      body:
        paragraph(`<strong>${esc(name)}</strong> has reached its low-stock threshold.`) +
        infoTable([
          ['Product', name],
          ['Category', categoryLabel],
          ['Current stock', `${need(product.stockCount, 'stock count')} ${product.stockCount === 1 ? 'unit' : 'units'}`],
          ['Low-stock threshold', `${threshold} units`],
          ['Selling price', money(product.price, ctx)],
        ]) +
        sectionTitle('Suggested action') +
        bulletList(['Confirm the physical count on the shelf.', 'Reorder from the supplier, then record the restock under Inventory.']),
      cta: { label: 'OPEN INVENTORY', url: link(ctx, '/admin?section=inventory') },
    },
    ctx
  );
  return finish(subject, html);
}

// D. Out-of-stock alert
export function adminOutOfStockEmail(product: Product, categoryLabel: string, ctx: EmailContext): EmailMessage {
  const name = need(product.name, 'product name');
  const subject = `OUT OF STOCK – ${name}`;
  const html = renderLayout(
    {
      audience: 'admin',
      preheader: `${name} is out of stock and can no longer be ordered.`,
      heading: 'Product out of stock',
      greeting: 'Team,',
      body:
        notice(`<strong>${esc(name)}</strong> now has 0 units. Customers can no longer add it to their cart.`, 'danger') +
        infoTable([
          ['Product', name],
          ['Category', categoryLabel],
          ['Current stock', '0 units'],
          ['Selling price', money(product.price, ctx)],
        ]) +
        sectionTitle('Suggested action') +
        bulletList(['Restock as soon as possible and record it under Inventory.', 'If it will not be restocked, hide the product under Products.']),
      cta: { label: 'OPEN INVENTORY', url: link(ctx, '/admin?section=inventory') },
    },
    ctx
  );
  return finish(subject, html);
}

// E. Order cancellation alert
export function adminCancelledEmail(order: Order, customer: UserProfile | null, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `ORDER CANCELLED – #${ref}`;
  const stock = !order.stockDeducted
    ? 'Not applicable (stock had not been deducted)'
    : order.stockRestored
      ? 'Restored to inventory'
      : 'NOT restored (goods had left the store)';
  const html = renderLayout(
    {
      audience: 'admin',
      preheader: `Order #${ref} (${money(order.total, ctx)}) was cancelled.`,
      heading: `Order #${ref} cancelled`,
      greeting: 'Team,',
      body:
        infoTable([
          ['Order reference', `#${ref}`],
          ...customerRows(order, customer),
          ['Order value', money(order.total, ctx)],
          ['Payment status', PAYMENT_STATUS_LABELS[order.paymentStatus]],
          ['Cancelled at', dateTime(order.cancelledAt, ctx)],
          ['Reason', order.cancellationReason?.trim() || 'Not recorded'],
          ['Inventory restoration', stock],
        ]) +
        (order.paymentStatus === 'paid' ? notice('This order was paid. Arrange the refund, then mark it as refunded in the dashboard.', 'warning') : ''),
      cta: { label: 'VIEW ORDER IN DASHBOARD', url: dashboardOrder(order, ctx) },
    },
    ctx
  );
  return finish(subject, html);
}

// F. Daily business summary (owner, optional)
export interface DailySummary {
  date: string;
  ordersReceived: number;
  ordersDelivered: number;
  ordersPending: number;
  ordersCancelled: number;
  paymentsVerified: number;
  paymentsValue: number;
  salesValue: number;
  bestSellers: { name: string; quantity: number }[];
  lowStock: { name: string; stockCount: number }[];
}

export function adminDailySummaryEmail(s: DailySummary, ctx: EmailContext): EmailMessage {
  const subject = `DAILY BUSINESS SUMMARY – ${s.date}`;
  const list = (rows: string[], empty: string) => (rows.length ? bulletList(rows) : paragraph(`<span style="color:#64748b;">${empty}</span>`));
  const html = renderLayout(
    {
      audience: 'admin',
      preheader: `${s.ordersReceived} orders · ${money(s.salesValue, ctx)} sales · ${s.lowStock.length} low-stock items`,
      heading: `Daily summary – ${s.date}`,
      greeting: 'Good evening,',
      body:
        paragraph('Figures below are taken directly from the order and product records in the database.') +
        infoTable([
          ['Orders received today', String(s.ordersReceived)],
          ['Orders delivered today', String(s.ordersDelivered)],
          ['Orders still pending (all days)', String(s.ordersPending)],
          ['Orders cancelled today', String(s.ordersCancelled)],
          ['Payments verified today', `${s.paymentsVerified} (${money(s.paymentsValue, ctx)})`],
          ['Total sales today (delivered orders)', money(s.salesValue, ctx)],
        ]) +
        sectionTitle('Best-selling products today') +
        list(s.bestSellers.map(b => `${esc(b.name)} – ${b.quantity} sold`), 'No items sold today.') +
        sectionTitle('Low-stock products') +
        list(s.lowStock.map(p => `${esc(p.name)} – ${p.stockCount} left`), 'No products are low on stock.'),
      cta: { label: 'OPEN DASHBOARD', url: link(ctx, '/admin') },
    },
    ctx
  );
  return finish(subject, html);
}
