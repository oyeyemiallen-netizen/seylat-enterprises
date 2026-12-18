/**
 * Shared email layout and building blocks. Table-based HTML with inline styles, because that is
 * what Gmail, Outlook and phone mail apps render reliably. 600px wide on desktop, full width on phones.
 */
import { StoreProfile } from '../types';

export const BRAND = {
  green: '#065f46',
  greenDark: '#022c22',
  greenSoft: '#ecfdf5',
  yellow: '#f59e0b',
  yellowSoft: '#fffbeb',
  text: '#0f172a',
  muted: '#64748b',
  border: '#e2e8f0',
  bg: '#f4f6f5',
  danger: '#b91c1c',
  dangerSoft: '#fef2f2',
};

const FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Raised when an email would go out with missing or inconsistent information. Nothing is sent. */
export class TemplateDataError extends Error {}

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Stops the email if a required value is missing; returns the value otherwise. */
export function need<T>(value: T | null | undefined, field: string): T {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    throw new TemplateDataError(`Missing ${field}`);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new TemplateDataError(`Invalid number for ${field}`);
  return value;
}

export interface EmailContext {
  store: StoreProfile;
  appUrl: string;
  timeZone: string;
}

export function money(amount: number, ctx: EmailContext): string {
  need(amount, 'amount');
  const symbol = ctx.store.currencySymbol || '₦';
  return `${symbol}${amount.toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function dateTime(iso: string | undefined, ctx: EmailContext, withTime = true): string {
  const d = new Date(need(iso, 'date'));
  if (Number.isNaN(d.getTime())) throw new TemplateDataError('Invalid date');
  return d.toLocaleString('en-GB', {
    timeZone: ctx.timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: true } : {}),
  });
}

export function link(ctx: EmailContext, path: string): string {
  const base = need(ctx.appUrl, 'app address').replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

export function paragraph(html: string): string {
  return `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;color:${BRAND.text};">${html}</p>`;
}

export function sectionTitle(text: string): string {
  return `<p style="margin:22px 0 8px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${BRAND.green};">${esc(text)}</p>`;
}

/** Label/value rows. Values are escaped unless passed as { html }. */
export function infoTable(rows: [string, string | { html: string }][]): string {
  const body = rows
    .map(
      ([label, value]) => `<tr>
  <td style="padding:9px 12px;font-family:${FONT};font-size:13px;color:${BRAND.muted};border-bottom:1px solid ${BRAND.border};width:42%;vertical-align:top;">${esc(label)}</td>
  <td style="padding:9px 12px;font-family:${FONT};font-size:14px;color:${BRAND.text};font-weight:600;border-bottom:1px solid ${BRAND.border};vertical-align:top;">${typeof value === 'string' ? esc(value) : value.html}</td>
</tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid ${BRAND.border};border-radius:10px;">${body}</table>`;
}

export interface TotalsRow {
  label: string;
  value: string;
  strong?: boolean;
}

/** Products with quantity, unit price and line total, followed by the totals. */
export function itemsTable(
  items: { name: string; quantity: number; unitPrice: string; lineTotal: string }[],
  totals: TotalsRow[]
): string {
  const head = `<tr>
  <th align="left" style="padding:10px 12px;font-family:${FONT};font-size:12px;color:${BRAND.muted};font-weight:700;background:${BRAND.greenSoft};">Product</th>
  <th align="center" style="padding:10px 6px;font-family:${FONT};font-size:12px;color:${BRAND.muted};font-weight:700;background:${BRAND.greenSoft};">Qty</th>
  <th align="right" style="padding:10px 12px;font-family:${FONT};font-size:12px;color:${BRAND.muted};font-weight:700;background:${BRAND.greenSoft};">Price</th>
</tr>`;
  const rows = items
    .map(
      i => `<tr>
  <td style="padding:10px 12px;font-family:${FONT};font-size:14px;color:${BRAND.text};border-top:1px solid ${BRAND.border};">${esc(i.name)}<br><span style="font-size:12px;color:${BRAND.muted};">${esc(i.unitPrice)} each</span></td>
  <td align="center" style="padding:10px 6px;font-family:${FONT};font-size:14px;color:${BRAND.text};border-top:1px solid ${BRAND.border};">${i.quantity}</td>
  <td align="right" style="padding:10px 12px;font-family:${FONT};font-size:14px;color:${BRAND.text};border-top:1px solid ${BRAND.border};white-space:nowrap;">${esc(i.lineTotal)}</td>
</tr>`
    )
    .join('');
  const totalRows = totals
    .map(
      t => `<tr>
  <td colspan="2" align="right" style="padding:${t.strong ? '12px' : '6px'} 12px;font-family:${FONT};font-size:${t.strong ? '15px' : '13px'};color:${t.strong ? BRAND.text : BRAND.muted};font-weight:${t.strong ? 700 : 400};${t.strong ? `border-top:2px solid ${BRAND.green};` : ''}">${esc(t.label)}</td>
  <td align="right" style="padding:${t.strong ? '12px' : '6px'} 12px;font-family:${FONT};font-size:${t.strong ? '16px' : '14px'};color:${t.strong ? BRAND.green : BRAND.text};font-weight:700;white-space:nowrap;${t.strong ? `border-top:2px solid ${BRAND.green};` : ''}">${esc(t.value)}</td>
</tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid ${BRAND.border};">${head}${rows}<tr><td colspan="3" style="padding:4px;border-top:1px solid ${BRAND.border};"></td></tr>${totalRows}</table>`;
}

export function notice(text: string, tone: 'info' | 'warning' | 'danger' = 'info'): string {
  const colors = {
    info: [BRAND.greenSoft, BRAND.green],
    warning: [BRAND.yellowSoft, '#92400e'],
    danger: [BRAND.dangerSoft, BRAND.danger],
  }[tone];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;"><tr><td style="padding:12px 14px;background:${colors[0]};border-left:4px solid ${tone === 'warning' ? BRAND.yellow : colors[1]};font-family:${FONT};font-size:14px;line-height:1.55;color:${colors[1]};">${text}</td></tr></table>`;
}

export function button(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr><td style="border-radius:10px;background:${BRAND.green};">
  <a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:14px;font-weight:700;letter-spacing:.06em;color:#ffffff;text-decoration:none;border-radius:10px;border-bottom:3px solid ${BRAND.yellow};">${esc(label)}</a>
</td></tr></table>`;
}

export function bulletList(items: string[]): string {
  return `<ul style="margin:0 0 14px;padding-left:20px;font-family:${FONT};font-size:15px;line-height:1.6;color:${BRAND.text};">${items
    .map(i => `<li style="margin:0 0 6px;">${i}</li>`)
    .join('')}</ul>`;
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export interface LayoutInput {
  audience: 'customer' | 'admin';
  /** Short summary shown by mail apps next to the subject. */
  preheader: string;
  heading: string;
  greeting: string;
  body: string;
  cta?: { label: string; url: string };
  /** Shown after the button, e.g. support notes. */
  after?: string;
}

function contactLines(ctx: EmailContext): string {
  const s = ctx.store;
  const lines: string[] = [];
  if (s.phone?.trim()) lines.push(`Phone: ${esc(s.phone)}`);
  if (s.email?.trim()) lines.push(`Email: <a href="mailto:${esc(s.email)}" style="color:${BRAND.green};">${esc(s.email)}</a>`);
  if (s.address?.trim()) lines.push(esc(s.address));
  if (ctx.appUrl?.trim()) lines.push(`<a href="${esc(ctx.appUrl)}" style="color:${BRAND.green};">${esc(ctx.appUrl.replace(/^https?:\/\//, '').replace(/\/+$/, ''))}</a>`);
  return lines.join('<br>');
}

export function renderLayout(input: LayoutInput, ctx: EmailContext): string {
  const isAdmin = input.audience === 'admin';
  const year = new Date().getFullYear();
  const contacts = contactLines(ctx);

  const footer = isAdmin
    ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:.12em;color:${BRAND.text};">SEYLAT ENTERPRISES · OPERATIONS</p>
<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:1.6;color:${BRAND.muted};">Automated notification for authorised Seylat Enterprises staff. Do not forward to customers.</p>
<p style="margin:0;font-family:${FONT};font-size:12px;color:${BRAND.muted};">&copy; ${year} Seylat Enterprises. All rights reserved.</p>`
    : `<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:.12em;color:${BRAND.text};">SEYLAT ENTERPRISES</p>
<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:1.6;color:${BRAND.muted};">Thank you for choosing Seylat Enterprises.<br>For assistance, please contact our customer support team through the official support channels configured in the application.</p>
${contacts ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:1.6;color:${BRAND.muted};">${contacts}</p>` : ''}
<p style="margin:0;font-family:${FONT};font-size:12px;color:${BRAND.muted};">&copy; ${year} Seylat Enterprises. All rights reserved.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<title>${esc(input.heading)}</title>
<style>
  @media (max-width: 620px) {
    .container { width: 100% !important; }
    .pad { padding-left: 18px !important; padding-right: 18px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};">
<tr><td align="center" style="padding:24px 10px;">
  <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${BRAND.border};">
    <tr><td class="pad" style="background:${BRAND.greenDark};padding:22px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font-family:${FONT};font-size:22px;font-weight:800;letter-spacing:.14em;color:#ffffff;">SEYLAT<span style="color:${BRAND.yellow};">.</span></td>
        <td align="right" style="font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:.14em;color:${isAdmin ? BRAND.yellow : '#a7f3d0'};">${isAdmin ? 'ADMIN NOTIFICATION' : 'ENTERPRISES'}</td>
      </tr></table>
    </td></tr>
    <tr><td style="height:4px;background:${BRAND.yellow};font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr><td class="pad" style="padding:30px 32px 8px;">
      <h1 style="margin:0 0 18px;font-family:${FONT};font-size:22px;line-height:1.3;color:${BRAND.text};font-weight:700;">${esc(input.heading)}</h1>
      ${paragraph(esc(input.greeting))}
      ${input.body}
      ${input.cta ? button(input.cta.label, input.cta.url) : ''}
      ${input.after ?? ''}
    </td></tr>
    <tr><td class="pad" style="padding:22px 32px 28px;border-top:1px solid ${BRAND.border};background:#fafbfa;">
      ${footer}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** Plain-text alternative, for mail apps that do not show HTML (and for spam filters). */
export function htmlToText(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/i, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/<div style="display:none[\s\S]*?<\/div>/i, '')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, label) => `${label.replace(/<[^>]+>/g, '')} (${href})`)
    .replace(/<(br|\/p|\/tr|\/h1|\/li|\/table)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&copy;/g, '(c)')
    .split('\n')
    .map(line => line.replace(/\s{2,}/g, '  ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Last line of defence before sending: no unfilled values may reach a customer. */
export function assertComplete(subject: string, html: string): void {
  const visible = html.replace(/<[^>]+>/g, ' ');
  const problems = [/\{\{/, /\bundefined\b/, /\bNaN\b/, /\bnull\b/, /\[object Object\]/].filter(re => re.test(subject) || re.test(visible));
  if (problems.length) throw new TemplateDataError(`Email contains unfilled values (${problems.map(String).join(', ')})`);
}
