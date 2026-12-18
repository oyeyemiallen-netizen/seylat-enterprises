/**
 * Customer emails: friendly but professional, about orders, payments and their account.
 * Nothing internal (stock levels, staff names, admin links) ever goes in these.
 */
import { Order, OrderStatus, UserProfile } from '../types';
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
import {
  EmailMessage,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  addressText,
  deliveryWindow,
  orderItemsTable,
  orderRef,
} from './orderParts';

function finish(subject: string, html: string): EmailMessage {
  assertComplete(subject, html);
  return { subject, html, text: htmlToText(html) };
}

const firstName = (name: string) => need(name, 'customer name').trim().split(/\s+/)[0];
const orderLink = (order: Order, ctx: EmailContext) => link(ctx, `/?order=${encodeURIComponent(order.id)}`);

const support = (ctx: EmailContext) => {
  const ways = [
    ctx.store.email?.trim() ? `email ${esc(ctx.store.email)}` : '',
    ctx.store.phone?.trim() ? `call ${esc(ctx.store.phone)}` : '',
  ].filter(Boolean);
  return paragraph(
    `<span style="color:#64748b;font-size:13px;">Need help? ${
      ways.length ? `Please ${ways.join(' or ')}` : 'Please contact our support team through the app'
    }, quoting your order reference where you have one.</span>`
  );
};

// A. Account registration
export function welcomeEmail(customer: UserProfile, ctx: EmailContext): EmailMessage {
  const subject = 'Welcome to Seylat Enterprises!';
  const html = renderLayout(
    {
      audience: 'customer',
      preheader: 'Your account is ready. Groceries and provisions delivered to your door.',
      heading: 'Welcome to Seylat Enterprises',
      greeting: `Dear ${firstName(customer.name)},`,
      body:
        paragraph('Thank you for registering. Your Seylat Enterprises account has been created successfully and is ready to use.') +
        paragraph('We deliver provisions, noodles, snacks, drinks, dairy and everyday essentials directly to your door.') +
        sectionTitle('How to order') +
        bulletList([
          'Browse products on the <strong>Home</strong> page, use the search bar, or open <strong>Categories</strong>.',
          'Add the items you want to your <strong>Cart</strong> and check out with your delivery address.',
          'Follow your order from your <strong>Profile</strong> page, from confirmation to delivery.',
        ]) +
        paragraph('Payment is made on delivery (cash or card) or by bank transfer, as you choose at checkout.'),
      cta: { label: 'START SHOPPING', url: link(ctx, '/') },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}

// B. Order confirmation (order received)
export function orderReceivedEmail(order: Order, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `Your Order Has Been Received – Order #${ref}`;
  const window = deliveryWindow(ctx);
  const html = renderLayout(
    {
      audience: 'customer',
      preheader: `We have received order #${ref} for ${money(order.total, ctx)}.`,
      heading: 'We have received your order',
      greeting: `Dear ${firstName(order.customerName)},`,
      body:
        paragraph(`Thank you for shopping with Seylat Enterprises. We have received your order <strong>#${esc(ref)}</strong>.`) +
        notice(
          'Please note: receiving your order does not yet mean it has been confirmed or dispatched. Our team will check availability and confirm it shortly, and we will email you at each step.',
          'warning'
        ) +
        sectionTitle('Order details') +
        infoTable([
          ['Order reference', `#${ref}`],
          ['Order date', dateTime(order.createdAt, ctx)],
          ['Payment method', PAYMENT_METHOD_LABELS[order.paymentMethod] ?? need(null, 'payment method')],
          ['Payment status', PAYMENT_STATUS_LABELS[order.paymentStatus] ?? need(null, 'payment status')],
          ['Delivery address', addressText(order)],
          ...(window ? ([['Expected delivery', `Usually ${window}`]] as [string, string][]) : []),
        ]) +
        sectionTitle('Items ordered') +
        orderItemsTable(order, ctx),
      cta: { label: 'VIEW MY ORDER', url: orderLink(order, ctx) },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}

const STATUS_COPY: Partial<Record<OrderStatus, { description: string; next: string }>> = {
  awaiting_payment: {
    description: 'We have reviewed your delivery address and added the transportation cost. Your invoice is ready and the items are reserved for you.',
    next: 'Open your order in the app to see the invoice and payment details. After paying, tap “I have paid” and send your reference. Our team confirms every payment by hand.',
  },
  payment_verification: {
    description: 'We have received your payment details. Your payment is not confirmed yet: our team is checking it.',
    next: 'You will get another update once the payment is confirmed or if we need anything from you.',
  },
  processing: {
    description: 'Your order is being picked and packed.',
    next: 'Once packing is complete, your order will be handed to a delivery rider.',
  },
  ready: {
    description: 'Your order is packed and ready for delivery.',
    next: 'A rider will collect it shortly. Please keep your phone nearby so they can reach you.',
  },
};

// C. Order status update (invoice ready, verification pending, processing, ready)
export function statusUpdateEmail(order: Order, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const copy = STATUS_COPY[order.status];
  if (!copy) throw new Error(`No status-update email for status "${order.status}"`);
  const subject = `Update on Your Seylat Enterprises Order – #${ref}`;
  const html = renderLayout(
    {
      audience: 'customer',
      preheader: `Order #${ref} is now: ${ORDER_STATUS_LABELS[order.status]}.`,
      heading: `Your order is now: ${ORDER_STATUS_LABELS[order.status]}`,
      greeting: `Dear ${firstName(order.customerName)},`,
      body:
        paragraph(copy.description) +
        infoTable([
          ['Order reference', `#${ref}`],
          ['Current status', ORDER_STATUS_LABELS[order.status]],
          ['Order total', money(order.total, ctx)],
        ]) +
        sectionTitle('What happens next') +
        paragraph(copy.next),
      cta: { label: 'TRACK MY ORDER', url: orderLink(order, ctx) },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}

// D. Payment confirmation (sent only after staff record the payment as received)
export function paymentReceivedEmail(order: Order, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `Payment Received – Order #${ref}`;
  const html = renderLayout(
    {
      audience: 'customer',
      preheader: `We have received your payment of ${money(order.total, ctx)} for order #${ref}.`,
      heading: 'Payment received',
      greeting: `Dear ${firstName(order.customerName)},`,
      body:
        paragraph(`We confirm that we have received and verified your payment for order <strong>#${esc(ref)}</strong>. Thank you.`) +
        infoTable([
          ['Amount paid', money(order.total, ctx)],
          ['Payment method', PAYMENT_METHOD_LABELS[order.paymentMethod]],
          ['Transaction reference', need(order.paymentReference, 'transaction reference')],
          ['Order reference', `#${ref}`],
          ['Payment date', dateTime(order.paidAt, ctx)],
          ['Balance remaining', money(0, ctx)],
        ]),
      cta: { label: 'VIEW MY ORDER', url: orderLink(order, ctx) },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}

// E. Order dispatch
export function dispatchedEmail(order: Order, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `Your Order Is on Its Way – #${ref}`;
  const window = deliveryWindow(ctx);
  const rows: [string, string][] = [
    ['Order reference', `#${ref}`],
    ['Delivering to', addressText(order)],
    ['Recipient', `${need(order.deliveryAddress.fullName, 'recipient name')} · ${need(order.deliveryAddress.phone, 'recipient phone')}`],
  ];
  if (window) rows.push(['Estimated arrival', `Within about ${ctx.store.estimatedDeliveryMax} minutes`]);
  if (order.courier?.name) rows.push(['Delivery rider', order.courier.name]);
  if (order.courier?.phone) rows.push(['Rider phone', order.courier.phone]);
  rows.push(['Amount due on delivery', order.paymentStatus === 'paid' ? `${money(0, ctx)} (already paid)` : money(order.total, ctx)]);

  const html = renderLayout(
    {
      audience: 'customer',
      preheader: `Order #${ref} has left our store and is on its way to you.`,
      heading: 'Your order is on its way',
      greeting: `Dear ${firstName(order.customerName)},`,
      body:
        paragraph(`Good news: order <strong>#${esc(ref)}</strong> has been dispatched and is on its way to you.`) +
        infoTable(rows) +
        paragraph('<br>Please keep your phone close so the rider can reach you on arrival.'),
      cta: { label: 'TRACK MY ORDER', url: orderLink(order, ctx) },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}

// F. Order delivery
export function deliveredEmail(order: Order, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `Your Order Has Been Delivered – #${ref}`;
  const html = renderLayout(
    {
      audience: 'customer',
      preheader: `Order #${ref} has been delivered. Thank you for shopping with us.`,
      heading: 'Your order has been delivered',
      greeting: `Dear ${firstName(order.customerName)},`,
      body:
        paragraph(`Order <strong>#${esc(ref)}</strong> was delivered on ${esc(dateTime(order.deliveredAt, ctx))}.`) +
        sectionTitle('Order summary') +
        orderItemsTable(order, ctx) +
        paragraph('<br>Thank you for choosing Seylat Enterprises. We appreciate your custom and look forward to serving you again.'),
      cta: { label: 'SHOP AGAIN', url: link(ctx, '/') },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}

// G. Order cancellation
export function cancelledEmail(order: Order, ctx: EmailContext): EmailMessage {
  const ref = orderRef(order);
  const subject = `Your Order Has Been Cancelled – #${ref}`;
  const rows: [string, string][] = [
    ['Order reference', `#${ref}`],
    ['Order total', money(order.total, ctx)],
    ['Cancelled on', dateTime(order.cancelledAt, ctx)],
  ];
  if (order.cancellationReason?.trim()) rows.push(['Reason', order.cancellationReason.trim()]);

  const refund =
    order.paymentStatus === 'paid' || order.paymentStatus === 'refunded'
      ? notice(
          order.paymentStatus === 'refunded'
            ? `Your payment of ${esc(money(order.total, ctx))} has been refunded.`
            : `You paid ${esc(money(order.total, ctx))} for this order. Our team will contact you to arrange your refund.`,
          'info'
        )
      : paragraph('No payment was taken for this order, so there is nothing to refund.');

  const html = renderLayout(
    {
      audience: 'customer',
      preheader: `Order #${ref} has been cancelled.`,
      heading: 'Your order has been cancelled',
      greeting: `Dear ${firstName(order.customerName)},`,
      body:
        paragraph(`We are writing to confirm that order <strong>#${esc(ref)}</strong> has been cancelled.`) +
        infoTable(rows) +
        refund +
        paragraph('We are sorry for any inconvenience. If you believe this is a mistake, please contact our support team.'),
      cta: { label: 'CONTINUE SHOPPING', url: link(ctx, '/') },
      after: support(ctx),
    },
    ctx
  );
  return finish(subject, html);
}
