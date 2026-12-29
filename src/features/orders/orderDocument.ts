import { Order, StoreProfile } from '../../types';
import { bankDetails } from '../../utils/bankDetails';
import { BANK_TRANSFER_CHARGE, BANK_TRANSFER_CHARGE_LABEL } from '../../utils/transferCharge';
import { orderLevelLines, orderLineLabel, originalOrderAmount, productDiscount } from '../../utils/discounts';
import { amountReceived, formatDateTime, formatMoney, outstandingBalance, PAYMENT_METHOD_LABELS } from '../../utils/format';
import { formatUnits, lineValue, portionOf, quantityLabel } from '../../utils/purchaseOptions';
import { isWholesaleUnit } from '../../utils/wholesaleUnits';

export type OrderDocumentKind = 'invoice' | 'receipt';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The invoice is available once staff set the transportation cost. */
export const canShowInvoice = (o: Order) => o.status !== 'awaiting_transport_fee' && Boolean(o.invoiceIssuedAt || o.transportFeeSetAt);

/** The official receipt exists only after authorised staff confirmed the payment in full. */
export const canShowReceipt = (o: Order) => o.paymentStatus === 'paid' && Boolean(o.receiptNumber && o.paymentConfirmedAt);

export const invoiceNumber = (o: Order) => `INV-${o.orderNumber.replace(/^[A-Z]+-/, '')}`;

/**
 * A complete, printable HTML document for an order's invoice or official receipt. Uses inline styles so
 * it looks the same on screen, when printed, and when saved as PDF.
 */
export function buildOrderDocument(order: Order, kind: OrderDocumentKind, store: StoreProfile): string {
  if (kind === 'receipt' && !canShowReceipt(order)) throw new Error('A receipt is only issued after the payment has been confirmed.');
  if (kind === 'invoice' && !canShowInvoice(order)) throw new Error('The invoice is issued once the transportation cost has been set.');
  const sym = store.currencySymbol || '₦';
  const m = (n: number) => esc(formatMoney(n, sym));
  const business = store.businessName || 'Seylat Enterprises';
  const a = order.deliveryAddress;
  const title = kind === 'invoice' ? 'INVOICE' : 'OFFICIAL PAYMENT RECEIPT';
  const docNo = kind === 'invoice' ? invoiceNumber(order) : order.receiptNumber!;
  const received = amountReceived(order);
  const balance = outstandingBalance(order);

  const rows = order.items.map((i, k) => {
    const value = lineValue(i);
    const off = order.items.findIndex(x => x.product.id === i.product.id) === k ? productDiscount(order, i.product.id) : 0;
    return `
    <tr>
      <td>${esc(i.product.name)}${isWholesaleUnit(i.product.unit) ? `<div class="muted">${portionOf(i) === 'full' ? `Per ${esc(i.product.unit.toLowerCase())}` : esc(quantityLabel(i))}</div>` : ''}</td>
      <td class="num">${formatUnits(i.quantity)}</td>
      <td class="num">${m(i.product.price)}</td>
      <td class="num">${off > 0 ? `<s class="muted">${m(value)}</s><div class="muted">−${m(off)} discount</div><strong>${m(value - off)}</strong>` : m(value)}</td>
    </tr>`;
  }).join('');
  const orderLines = orderLevelLines(order);
  const productOff = order.discount - orderLines.reduce((s, l) => s + l.amount, 0);

  // The same account the app shows on the payment screens.
  const bank = bankDetails(store);
  const bankLines = [
    `<div><span class="muted">Account name:</span> <strong>${esc(bank.accountName)}</strong></div>`,
    `<div><span class="muted">Bank name:</span> <strong>${esc(bank.bankName)}</strong></div>`,
    `<div><span class="muted">Account number:</span> <strong class="mono">${esc(bank.accountNumber)}</strong></div>`,
  ].join('');

  // Orders from before the transfer charge have no such figure, and keep the bank details they always showed.
  const inPerson = order.bankTransferCharge !== undefined && order.paymentMethod !== 'bank_transfer';

  const paymentBlock = kind === 'invoice' ? `
    <div class="box pay">
      <h3>Payment instructions</h3>
      <p>${inPerson ? `This total is for paying in person (${esc(PAYMENT_METHOD_LABELS[order.paymentMethod])}).` : 'Please transfer the total order amount to the Seylat Enterprises account details below.'}</p>
      ${balance > 0 ? `<p><strong>Amount to pay: ${m(balance)}</strong>${received > 0 ? ` <span class="muted">(${m(received)} already confirmed)</span>` : ''}</p>` : '<p><strong>Paid in full.</strong></p>'}
      ${inPerson ? `<p class="muted">To pay by bank transfer instead, choose it on your order in the app first. A ${BANK_TRANSFER_CHARGE_LABEL} of ${m(BANK_TRANSFER_CHARGE)} is added and your invoice is updated.</p>` : bankLines || '<p class="muted">Contact SEYLAT for the payment account details.</p>'}
      <p>Use <strong class="mono">${esc(order.orderNumber)}</strong> as your payment reference.</p>
      ${store.paymentInstructions ? `<p>${esc(store.paymentInstructions).replace(/\n/g, '<br>')}</p>` : ''}
      <p class="muted">After paying, open your order in the SEYLAT app and send your payment details. Your payment stays pending until SEYLAT staff have checked the account and confirmed it. Your official receipt is issued after confirmation.</p>
    </div>` : `
    <div class="box paid">
      <h3>Payment confirmed</h3>
      <div><span class="muted">Amount paid:</span> <strong>${m(received || order.total)}</strong></div>
      <div><span class="muted">Payment method:</span> ${esc(PAYMENT_METHOD_LABELS[order.paymentMethod])}</div>
      ${order.paymentReference ? `<div><span class="muted">Payment reference:</span> <span class="mono">${esc(order.paymentReference)}</span></div>` : ''}
      <div><span class="muted">Confirmed on:</span> ${esc(formatDateTime(order.paymentConfirmedAt))}</div>
      ${order.paymentConfirmedByName ? `<div><span class="muted">Confirmed by:</span> ${esc(order.paymentConfirmedByName)}</div>` : ''}
    </div>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} ${esc(docNo)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  *{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;background:#f1f5f2;font-size:13px;line-height:1.45}
  .page{max-width:760px;margin:16px auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 8px 30px rgba(6,78,59,.12);border:1px solid #d1fae5}
  .head{background:linear-gradient(135deg,#064e3b,#047857);color:#fff;padding:22px 26px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
  .head h1{margin:0;font-size:22px;letter-spacing:.5px} .head .tag{color:#fde68a;font-weight:700;font-size:12px;letter-spacing:2px}
  .head .right{text-align:right} .head .docno{font-family:ui-monospace,Menlo,monospace;font-size:15px;font-weight:700;color:#fde68a}
  .body{padding:22px 26px} .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px}
  .box{border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px} .box h3{margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#065f46}
  .pay{background:#fffbeb;border-color:#fcd34d} .paid{background:#ecfdf5;border-color:#6ee7b7}
  table{width:100%;border-collapse:collapse;margin:6px 0 12px} th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.8px;color:#475569;border-bottom:2px solid #a7f3d0;padding:8px 6px}
  td{padding:8px 6px;border-bottom:1px solid #f1f5f9;vertical-align:top} .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .totals{margin-left:auto;width:min(320px,100%)} .totals div{display:flex;justify-content:space-between;padding:3px 0}
  .totals .grand{border-top:2px solid #065f46;margin-top:6px;padding-top:8px;font-size:16px;font-weight:800;color:#064e3b}
  .muted{color:#64748b;font-size:12px} .mono{font-family:ui-monospace,Menlo,monospace} p{margin:6px 0}
  .stamp{display:inline-block;margin-top:6px;padding:4px 10px;border:2px solid #fde68a;border-radius:8px;color:#fde68a;font-weight:800;font-size:11px;letter-spacing:1.5px}
  .foot{padding:14px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center}
  @media (max-width:560px){.grid{grid-template-columns:1fr}.head .right{text-align:left}}
  @media print{body{background:#fff}.page{box-shadow:none;margin:0;border:none;border-radius:0;max-width:none}}
</style></head><body><div class="page">
  <div class="head">
    <div>
      <div class="tag">${esc(title)}</div>
      <h1>${esc(business)}</h1>
      <div>${esc(store.address || '')}</div>
      <div>${[store.phone, store.email].filter(Boolean).map(esc).join(' · ')}</div>
    </div>
    <div class="right">
      <div class="muted" style="color:#a7f3d0">${kind === 'invoice' ? 'Invoice no.' : 'Receipt no.'}</div>
      <div class="docno">${esc(docNo)}</div>
      <div style="margin-top:6px">Order <strong class="mono">${esc(order.orderNumber)}</strong></div>
      <div>${esc(formatDateTime(kind === 'invoice' ? order.invoiceIssuedAt || order.transportFeeSetAt : order.paymentConfirmedAt))}</div>
      ${kind === 'receipt' ? '<div class="stamp">PAID</div>' : ''}
    </div>
  </div>
  <div class="body">
    <div class="grid">
      <div class="box"><h3>Customer</h3>
        <div><strong>${esc(order.customerName)}</strong></div>
        <div>${esc(order.customerPhone)}</div>
        ${order.customerEmail ? `<div>${esc(order.customerEmail)}</div>` : ''}
      </div>
      <div class="box"><h3>Deliver to</h3>
        <div><strong>${esc(a.fullName)}</strong> · ${esc(a.phone)}</div>
        <div>${esc(a.street)}${a.unitApt ? `, ${esc(a.unitApt)}` : ''}</div>
        <div>${esc(a.city)}</div>
        ${a.landmark ? `<div class="muted">Landmark: ${esc(a.landmark)}</div>` : ''}
        ${a.deliveryNotes ? `<div class="muted">Instructions: ${esc(a.deliveryNotes)}</div>` : ''}
      </div>
    </div>
    <table>
      <thead><tr><th>Product</th><th class="num">Qty</th><th class="num">SP (unit)</th><th class="num">Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="totals">
      <div><span>Product Subtotal</span><span class="num">${m(order.subtotal)}</span></div>
      <div><span>Delivery Fee</span><span class="num">${m(order.deliveryFee)}</span></div>
      ${(order.charges ?? []).map(c => `<div><span>${esc(c.label)}</span><span class="num">${m(c.amount)}</span></div>`).join('')}
      ${order.bankTransferCharge ? `<div><span>${BANK_TRANSFER_CHARGE_LABEL}</span><span class="num">${m(order.bankTransferCharge)}</span></div>` : ''}
      ${order.tip > 0 ? `<div><span>Courier tip</span><span class="num">${m(order.tip)}</span></div>` : ''}
      ${productOff > 0 ? `<div><span>Product discounts</span><span class="num">-${m(productOff)}</span></div>` : ''}
      ${orderLines.map(l => `<div><span>${esc(orderLineLabel(l, sym))}</span><span class="num">-${m(l.amount)}</span></div>`).join('')}
      ${order.discount > 0 ? `<div class="muted"><span>Original amount ${m(originalOrderAmount(order))}</span><span class="num">You save ${m(order.discount)}</span></div>` : ''}
      <div class="grand"><span>${kind === 'invoice' ? 'Grand Total' : 'Grand Total paid'}</span><span class="num">${m(order.total)}</span></div>
    </div>
    ${paymentBlock}
  </div>
  <div class="foot">${esc(business)} · ${kind === 'invoice' ? 'This invoice is not a receipt. Payment is confirmed only by SEYLAT staff.' : 'This receipt was issued after SEYLAT staff verified the payment.'}</div>
</div></body></html>`;
}

/** Opens the print dialog for the document, where it can be saved as a PDF. */
export function printOrderDocument(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1000);
  }, 250);
}

/** Saves the document as an HTML file that opens in any browser. */
export function downloadOrderDocument(html: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
