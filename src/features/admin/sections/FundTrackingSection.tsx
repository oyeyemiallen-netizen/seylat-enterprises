import React, { useMemo, useState } from 'react';
import { Banknote, CircleDollarSign, Clock, FileSpreadsheet, FileText, Hourglass, Landmark, Loader2, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Order, PaymentRecord, PaymentStatus } from '../../../types';
import {
  amountReceived, formatDate, formatDateTime, formatMoney, outstandingBalance, PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS, PAYMENT_STATUS_STYLES, splitReceived, toTime, transactionId,
} from '../../../utils/format';
import { downloadXlsx } from '../../../utils/xlsx';
import { printOrderDocument } from '../../orders/orderDocument';
import { usePaymentRecords } from './useAdminData';
import { Card, EmptyState, SearchInput, SectionHeader, StatCard } from './ui';

type Period = 'all' | 'today' | 'week' | 'month' | 'custom';
type Grouping = 'daily' | 'weekly' | 'monthly';
type View = 'transactions' | 'transport' | 'collections';

const DAY = 864e5;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfWeek = (t: number) => { const d = new Date(startOfDay(t)); const dow = (d.getDay() + 6) % 7; return d.getTime() - dow * DAY; };
const startOfMonth = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };

/** One order's financial record (linked to the order by its unique order id). */
export interface FundRow {
  order: Order;
  txn: string;
  productAmount: number;
  transport: number;
  transferCharge: number;
  expected: number;
  received: number;
  receivedProduct: number;
  receivedTransport: number;
  receivedTransferCharge: number;
  outstanding: number;
  outstandingTransport: number;
  paymentDate?: string;
}

function toRow(o: Order, records: PaymentRecord[]): FundRow {
  const feeSet = o.status !== 'awaiting_transport_fee';
  const cancelled = o.status === 'cancelled';
  const received = o.paymentStatus === 'refunded' ? 0 : amountReceived(o);
  const split = splitReceived(o, received);
  const lastConfirmed = records.filter(r => r.orderId === o.id && r.action === 'confirmed').sort((a, b) => toTime(b.at) - toTime(a.at))[0];
  const transport = feeSet ? o.deliveryFee : 0;
  return {
    order: o,
    txn: transactionId(o),
    productAmount: o.total - o.deliveryFee - (o.bankTransferCharge ?? 0),
    transport,
    transferCharge: o.bankTransferCharge ?? 0,
    // Cancelled orders are no longer expected to be paid; what was received is still shown.
    expected: cancelled || !feeSet ? 0 : o.total,
    received,
    receivedProduct: split.product,
    receivedTransport: split.transport,
    receivedTransferCharge: split.transferCharge,
    outstanding: outstandingBalance(o),
    outstandingTransport: cancelled || !feeSet ? 0 : Math.max(0, transport - split.transport),
    paymentDate: o.paymentConfirmedAt ?? lastConfirmed?.at,
  };
}

/**
 * Fund tracking: money expected, verified and outstanding, kept apart from orders, delivery and
 * inventory. Only staff-confirmed payments count as received; customer claims never do.
 */
export const FundTrackingSection: React.FC = () => {
  const { orders, storeProfile, can, ordersLoaded } = useApp();
  const sym = storeProfile.currencySymbol || '₦';
  const m = (n: number) => formatMoney(n, sym);
  const allowed = can('payments') || can('reports');
  const ledger = usePaymentRecords(allowed);
  const [period, setPeriod] = useState<Period>('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<PaymentStatus | 'any'>('any');
  const [view, setView] = useState<View>('transactions');
  const [grouping, setGrouping] = useState<Grouping>('daily');

  const range = useMemo(() => {
    const now = Date.now();
    if (period === 'today') return { start: startOfDay(now), end: Infinity };
    if (period === 'week') return { start: startOfWeek(now), end: Infinity };
    if (period === 'month') return { start: startOfMonth(now), end: Infinity };
    if (period === 'custom') return { start: from ? new Date(from + 'T00:00').getTime() : 0, end: to ? new Date(to + 'T23:59:59').getTime() : Infinity };
    return { start: 0, end: Infinity };
  }, [period, from, to]);
  const inRange = (iso?: string) => { const t = toTime(iso); return t >= range.start && t <= range.end; };
  const rangeLabel = period === 'all' ? 'All time' : period === 'today' ? 'Today' : period === 'week' ? 'This week' : period === 'month' ? 'This month' : `${from || 'start'} to ${to || 'today'}`;

  const rows = useMemo(() => orders.filter(o => inRange(o.createdAt)).map(o => toRow(o, ledger.data)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, ledger.data, range]);
  const q = search.trim().toLowerCase();
  const shown = rows.filter(r => (status === 'any' || r.order.paymentStatus === status)
    && (!q || [r.txn, r.order.orderNumber, r.order.id, r.order.customerName, r.order.customerPhone, r.order.paymentReference].some(v => v?.toLowerCase().includes(q))));

  const sum = (f: (r: FundRow) => number, list = rows) => list.reduce((s, r) => s + f(r), 0);
  const pending = rows.filter(r => r.order.paymentStatus === 'submitted' || r.order.paymentStatus === 'verifying');
  const verifiedEntries = ledger.data.filter(r => r.action === 'confirmed' && inRange(r.at));
  const totals = {
    expected: sum(r => r.expected),
    received: sum(r => r.received),
    pendingCount: pending.length,
    pendingAmount: sum(r => r.order.paymentSubmission?.amount ?? r.outstanding, pending),
    verifiedCount: verifiedEntries.length,
    verifiedAmount: verifiedEntries.reduce((s, r) => s + r.amount, 0),
    outstanding: sum(r => r.outstanding),
    productExpected: sum(r => (r.expected ? r.productAmount : 0)),
    productReceived: sum(r => r.receivedProduct),
    transportExpected: sum(r => (r.expected ? r.transport : 0)),
    transportReceived: sum(r => r.receivedTransport),
    transportOutstanding: sum(r => r.outstandingTransport),
    chargeExpected: sum(r => (r.expected ? r.transferCharge : 0)),
    chargeReceived: sum(r => r.receivedTransferCharge),
    chargeOutstanding: sum(r => (r.expected ? Math.max(0, r.transferCharge - r.receivedTransferCharge) : 0)),
  };

  // Collections: verified money by the date it was confirmed (refunds shown separately).
  const collections = useMemo(() => {
    const key = (t: number) => (grouping === 'daily' ? startOfDay(t) : grouping === 'weekly' ? startOfWeek(t) : startOfMonth(t));
    const map = new Map<number, { start: number; count: number; product: number; transport: number; charge: number; total: number; refunds: number }>();
    for (const r of ledger.data) {
      if ((r.action !== 'confirmed' && r.action !== 'refunded') || !inRange(r.at)) continue;
      const k = key(toTime(r.at));
      const g = map.get(k) ?? { start: k, count: 0, product: 0, transport: 0, charge: 0, total: 0, refunds: 0 };
      if (r.action === 'confirmed') {
        g.count += 1; g.total += r.amount;
        g.product += r.productPortion ?? r.amount; g.transport += r.transportPortion ?? 0; g.charge += r.transferChargePortion ?? 0;
      } else g.refunds += r.amount;
      map.set(k, g);
    }
    return [...map.values()].sort((a, b) => b.start - a.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledger.data, grouping, range]);
  const periodLabel = (t: number) => grouping === 'daily' ? formatDate(new Date(t).toISOString())
    : grouping === 'weekly' ? `Week of ${formatDate(new Date(t).toISOString())}`
    : new Date(t).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });

  const txnHeader = ['Transaction ID', 'Order ID', 'Order no.', 'Customer', 'Phone', 'Product amount (₦)', 'Transportation (₦)', 'Bank transfer charge (₦)', 'Total expected (₦)', 'Amount received (₦)', 'Outstanding (₦)', 'Payment method', 'Payment date', 'Verification status', 'Confirmed by'];
  const txnRow = (r: FundRow) => [r.txn, r.order.id, r.order.orderNumber, r.order.customerName, r.order.customerPhone, r.productAmount, r.transport, r.transferCharge, r.expected, r.received, r.outstanding, PAYMENT_METHOD_LABELS[r.order.paymentMethod], r.paymentDate ? formatDateTime(r.paymentDate) : '', PAYMENT_STATUS_LABELS[r.order.paymentStatus], r.order.paymentConfirmedByName ?? ''];

  const exportExcel = () => downloadXlsx(`seylat-fund-tracking-${new Date().toISOString().slice(0, 10)}`, [
    { name: 'Summary', rows: [
      ['SEYLAT fund tracking', rangeLabel], ['Generated', formatDateTime(new Date().toISOString())], [],
      ['Measure', 'Amount (₦)'],
      ['Total amount expected', totals.expected], ['Total amount received (verified)', totals.received],
      ['Pending payments (unverified, not counted)', totals.pendingAmount], ['Verified payments (count)', totals.verifiedCount],
      ['Outstanding balances', totals.outstanding], [],
      ['Product sales expected', totals.productExpected], ['Product sales received', totals.productReceived], [],
      ['Transportation expected', totals.transportExpected], ['Transportation received', totals.transportReceived], ['Transportation outstanding', totals.transportOutstanding], [],
      ['Bank transfer charges expected', totals.chargeExpected], ['Bank transfer charges received', totals.chargeReceived],
    ] },
    { name: 'Transactions', rows: [txnHeader, ...shown.map(txnRow)] },
    { name: 'Transportation', rows: [['Order no.', 'Customer', 'Transportation charged (₦)', 'Transportation received (₦)', 'Transportation outstanding (₦)', 'Verification status'], ...rows.filter(r => r.transport > 0).map(r => [r.order.orderNumber, r.order.customerName, r.transport, r.receivedTransport, r.outstandingTransport, PAYMENT_STATUS_LABELS[r.order.paymentStatus]])] },
    { name: `Collections (${grouping})`, rows: [['Period', 'Verified payments', 'Product sales (₦)', 'Transportation (₦)', 'Bank transfer charge (₦)', 'Total collected (₦)', 'Refunds (₦)'], ...collections.map(c => [periodLabel(c.start), c.count, c.product, c.transport, c.charge, c.total, c.refunds])] },
  ]);

  const exportPdf = () => {
    const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const table = (head: string[], body: (string | number)[][]) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td${typeof c === 'number' ? ' class="n"' : ''}>${esc(typeof c === 'number' ? m(c) : c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">No records</td></tr>`}</tbody></table>`;
    printOrderDocument(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>SEYLAT fund tracking</title><style>
      body{font-family:Inter,system-ui,sans-serif;color:#0f172a;margin:24px;font-size:11px} h1{color:#064e3b;margin:0} h2{color:#065f46;font-size:13px;margin:18px 0 6px;border-bottom:2px solid #fcd34d;padding-bottom:3px}
      .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px} .k{border:1px solid #d1fae5;border-radius:10px;padding:8px;background:#f0fdf4} .k b{display:block;font-size:14px}
      table{width:100%;border-collapse:collapse} th{background:#fef3c7;text-align:left;padding:5px;font-size:10px} td{padding:4px 5px;border-bottom:1px solid #e2e8f0} .n{text-align:right;white-space:nowrap}
      @page{size:A4 landscape;margin:12mm}</style></head><body>
      <h1>${esc(storeProfile.businessName || 'Seylat Enterprises')} · Fund tracking</h1><div>${esc(rangeLabel)} · generated ${esc(formatDateTime(new Date().toISOString()))} · only staff-verified payments count as received</div>
      <div class="grid">${[['Total expected', totals.expected], ['Total received (verified)', totals.received], ['Outstanding', totals.outstanding], ['Pending (unverified)', totals.pendingAmount], ['Product sales received', totals.productReceived], ['Transportation received', totals.transportReceived], ['Bank transfer charges received', totals.chargeReceived]].map(([l, v]) => `<div class="k">${esc(l)}<b>${esc(m(v as number))}</b></div>`).join('')}</div>
      <h2>Collections (${grouping})</h2>${table(['Period', 'Payments', 'Product sales', 'Transportation', 'Bank charge', 'Total collected', 'Refunds'], collections.map(c => [periodLabel(c.start), String(c.count), c.product, c.transport, c.charge, c.total, c.refunds]))}
      <h2>Transportation</h2>${table(['Order', 'Customer', 'Charged', 'Received', 'Outstanding'], rows.filter(r => r.transport > 0).map(r => [r.order.orderNumber, r.order.customerName, r.transport, r.receivedTransport, r.outstandingTransport]))}
      <h2>Transactions</h2>${table(['Transaction', 'Order', 'Customer', 'Phone', 'Products', 'Transport', 'Bank charge', 'Expected', 'Received', 'Outstanding', 'Method', 'Paid on', 'Status'], shown.map(r => [r.txn, r.order.orderNumber, r.order.customerName, r.order.customerPhone, r.productAmount, r.transport, r.transferCharge, r.expected, r.received, r.outstanding, PAYMENT_METHOD_LABELS[r.order.paymentMethod], r.paymentDate ? formatDateTime(r.paymentDate) : '—', PAYMENT_STATUS_LABELS[r.order.paymentStatus]]))}
      </body></html>`);
  };

  if (!allowed) return null;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Fund Tracking"
        subtitle="Money expected, received and outstanding. Only payments confirmed by staff count as received."
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={exportExcel} className="min-h-[38px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-800"><FileSpreadsheet className="w-4 h-4" /> Excel</button>
            <button onClick={exportPdf} className="min-h-[38px] px-3 rounded-xl bg-amber-400 text-emerald-950 text-xs font-extrabold flex items-center gap-1.5 hover:bg-amber-300"><FileText className="w-4 h-4" /> PDF</button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {(['today', 'week', 'month', 'all', 'custom'] as Period[]).map(p => (
          <button key={p} onClick={() => setPeriod(p)} className={`px-3 min-h-[36px] rounded-xl text-xs font-bold ${period === p ? 'bg-emerald-800 text-white' : 'bg-white/80 border border-slate-200 text-slate-700 hover:bg-emerald-50'}`}>
            {{ today: 'Today', week: 'This week', month: 'This month', all: 'All time', custom: 'Dates…' }[p]}
          </button>
        ))}
        {period === 'custom' && (
          <span className="flex items-center gap-1.5 text-xs">
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="p-2 border border-slate-200 rounded-xl bg-white" aria-label="From date" />
            to
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className="p-2 border border-slate-200 rounded-xl bg-white" aria-label="To date" />
          </span>
        )}
        {(!ordersLoaded || ledger.loading) && <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard label="Total amount expected" value={m(totals.expected)} icon={Landmark} tone="sky" />
        <StatCard label="Total amount received" value={m(totals.received)} icon={Wallet} tone="emerald" />
        <StatCard label={`Pending payments (${totals.pendingCount})`} value={m(totals.pendingAmount)} icon={Hourglass} tone="amber" />
        <StatCard label={`Verified payments (${totals.verifiedCount})`} value={m(totals.verifiedAmount)} icon={ShieldCheck} tone="emerald" />
        <StatCard label="Outstanding balances" value={m(totals.outstanding)} icon={Clock} tone="rose" />
        <StatCard label="Transportation collected" value={m(totals.transportReceived)} icon={Truck} tone="slate" />
      </div>
      <p className="text-[11px] text-slate-500 -mt-1">{rangeLabel}, by order date (verified payments by confirmation date). Pending payments are customer claims not yet checked and are never counted as received.{totals.chargeExpected > 0 ? ` Bank transfer charges: ${m(totals.chargeReceived)} received of ${m(totals.chargeExpected)}, kept apart from product sales.` : ''}</p>

      <div className="grid sm:grid-cols-2 gap-3">
        <Card title="Product sales" icon={CircleDollarSign}>
          <dl className="grid grid-cols-3 gap-2 text-xs text-center">
            <div><dt className="text-slate-500">Expected</dt><dd className="font-extrabold tabular-nums">{m(totals.productExpected)}</dd></div>
            <div><dt className="text-slate-500">Received</dt><dd className="font-extrabold tabular-nums text-emerald-800">{m(totals.productReceived)}</dd></div>
            <div><dt className="text-slate-500">Outstanding</dt><dd className="font-extrabold tabular-nums text-rose-700">{m(Math.max(0, totals.outstanding - totals.transportOutstanding - totals.chargeOutstanding))}</dd></div>
          </dl>
        </Card>
        <Card title="Transportation (kept separate)" icon={Truck}>
          <dl className="grid grid-cols-3 gap-2 text-xs text-center">
            <div><dt className="text-slate-500">Expected</dt><dd className="font-extrabold tabular-nums">{m(totals.transportExpected)}</dd></div>
            <div><dt className="text-slate-500">Received</dt><dd className="font-extrabold tabular-nums text-emerald-800">{m(totals.transportReceived)}</dd></div>
            <div><dt className="text-slate-500">Outstanding</dt><dd className="font-extrabold tabular-nums text-rose-700">{m(totals.transportOutstanding)}</dd></div>
          </dl>
        </Card>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {([['transactions', 'Transactions'], ['transport', 'Transportation per order'], ['collections', 'Collections']] as [View, string][]).map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} className={`px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap ${view === id ? 'bg-emerald-800 text-white' : 'bg-white/80 border border-slate-200 text-slate-700'}`}>{label}</button>
        ))}
      </div>

      {view === 'transactions' && (
        <Card>
          <div className="flex flex-col sm:flex-row gap-2 mb-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search customer, phone, transaction or order ID" />
            <select value={status} onChange={e => setStatus(e.target.value as PaymentStatus | 'any')} className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white" aria-label="Verification status">
              <option value="any">Any status</option>
              {(Object.keys(PAYMENT_STATUS_LABELS) as PaymentStatus[]).map(s => <option key={s} value={s}>{PAYMENT_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
          {shown.length === 0 ? <EmptyState icon={Banknote} title="No transactions" text="Orders in the selected period appear here." /> : (
            <>
              <div className="hidden md:block overflow-x-auto -mx-4">
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-amber-200">
                    {['Transaction', 'Customer', 'Products', 'Transport', 'Bank charge', 'Expected', 'Received', 'Outstanding', 'Method · date', 'Status'].map(h => <th key={h} className="px-3 py-2 whitespace-nowrap">{h}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {shown.map(r => (
                      <tr key={r.order.id} className="hover:bg-emerald-50/40">
                        <td className="px-3 py-2"><p className="font-mono font-bold">{r.txn}</p><p className="text-[10px] text-slate-500 font-mono" title={`Order ID ${r.order.id}`}>{r.order.orderNumber}</p></td>
                        <td className="px-3 py-2"><p className="font-semibold">{r.order.customerName}</p><p className="text-[10px] text-slate-500">{r.order.customerPhone}</p></td>
                        <td className="px-3 py-2 tabular-nums text-right">{m(r.productAmount)}</td>
                        <td className="px-3 py-2 tabular-nums text-right">{r.order.status === 'awaiting_transport_fee' ? '—' : m(r.transport)}</td>
                        <td className="px-3 py-2 tabular-nums text-right">{r.transferCharge ? m(r.transferCharge) : '—'}</td>
                        <td className="px-3 py-2 tabular-nums text-right font-semibold">{m(r.expected)}</td>
                        <td className="px-3 py-2 tabular-nums text-right text-emerald-800 font-semibold">{m(r.received)}</td>
                        <td className="px-3 py-2 tabular-nums text-right text-rose-700">{m(r.outstanding)}</td>
                        <td className="px-3 py-2"><p>{PAYMENT_METHOD_LABELS[r.order.paymentMethod]}</p><p className="text-[10px] text-slate-500">{r.paymentDate ? formatDateTime(r.paymentDate) : '—'}</p></td>
                        <td className="px-3 py-2"><span className={`text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap ${PAYMENT_STATUS_STYLES[r.order.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[r.order.paymentStatus]}</span>{r.order.paymentConfirmedByName && <p className="text-[10px] text-slate-500 mt-0.5">by {r.order.paymentConfirmedByName}</p>}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t-2 border-emerald-200 font-extrabold text-xs">
                    <td className="px-3 py-2" colSpan={2}>{shown.length} transactions</td>
                    <td className="px-3 py-2 text-right tabular-nums">{m(sum(r => r.productAmount, shown))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{m(sum(r => r.transport, shown))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{m(sum(r => r.transferCharge, shown))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{m(sum(r => r.expected, shown))}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-800">{m(sum(r => r.received, shown))}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-700">{m(sum(r => r.outstanding, shown))}</td>
                    <td colSpan={2} />
                  </tr></tfoot>
                </table>
              </div>
              <div className="md:hidden divide-y divide-slate-100 -my-2">
                {shown.map(r => (
                  <div key={r.order.id} className="py-3 text-xs space-y-1">
                    <div className="flex justify-between gap-2"><span className="font-mono font-bold">{r.txn}</span><span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${PAYMENT_STATUS_STYLES[r.order.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[r.order.paymentStatus]}</span></div>
                    <p>{r.order.customerName} · {r.order.customerPhone} · <span className="font-mono text-slate-500">{r.order.orderNumber}</span></p>
                    <div className="grid grid-cols-3 gap-1 text-center bg-slate-50 rounded-xl p-1.5">
                      <div><p className="text-[10px] text-slate-500">Expected</p><p className="font-bold tabular-nums">{m(r.expected)}</p></div>
                      <div><p className="text-[10px] text-slate-500">Received</p><p className="font-bold tabular-nums text-emerald-800">{m(r.received)}</p></div>
                      <div><p className="text-[10px] text-slate-500">Owed</p><p className="font-bold tabular-nums text-rose-700">{m(r.outstanding)}</p></div>
                    </div>
                    <p className="text-slate-500">Products {m(r.productAmount)} · transport {m(r.transport)}{r.transferCharge ? ` · bank transfer charge ${m(r.transferCharge)}` : ''} · {PAYMENT_METHOD_LABELS[r.order.paymentMethod]}{r.paymentDate ? ` · ${formatDateTime(r.paymentDate)}` : ''}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {view === 'transport' && (
        <Card title="Transportation charges per order" icon={Truck}>
          {rows.filter(r => r.order.status !== 'awaiting_transport_fee').length === 0 ? <EmptyState icon={Truck} title="No transportation charges in this period" /> : (
            <div className="divide-y divide-slate-100 -my-2 text-xs">
              {rows.filter(r => r.order.status !== 'awaiting_transport_fee').map(r => (
                <div key={r.order.id} className="py-2.5 grid grid-cols-2 sm:grid-cols-5 gap-x-3 gap-y-0.5 items-center">
                  <div><p className="font-mono font-bold">{r.order.orderNumber}</p><p className="text-[10px] text-slate-500">{r.order.customerName}</p></div>
                  <p className="tabular-nums"><span className="text-slate-500 sm:hidden">Charged </span>{m(r.transport)}</p>
                  <p className="tabular-nums text-emerald-800"><span className="text-slate-500 sm:hidden">Received </span>{m(r.receivedTransport)}</p>
                  <p className="tabular-nums text-rose-700"><span className="text-slate-500 sm:hidden">Outstanding </span>{m(r.outstandingTransport)}</p>
                  <span className={`justify-self-start text-[10px] font-bold px-1.5 py-0.5 rounded ${PAYMENT_STATUS_STYLES[r.order.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[r.order.paymentStatus]}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-slate-500 mt-3">When an order is part-paid, the money received is split between products, transportation and any bank transfer charge in proportion to the invoice.</p>
        </Card>
      )}

      {view === 'collections' && (
        <Card title="Collections (verified payments)" icon={Wallet} actions={
          <select value={grouping} onChange={e => setGrouping(e.target.value as Grouping)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white" aria-label="Group collections">
            <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
          </select>
        }>
          {ledger.error ? <p className="text-xs text-rose-700">{ledger.error}</p> : collections.length === 0 ? <EmptyState icon={Wallet} title="No verified payments in this period" /> : (
            <div className="overflow-x-auto -mx-4">
              <table className="w-full text-xs">
                <thead><tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-amber-200">
                  {['Period', 'Payments', 'Product sales', 'Transportation', 'Bank charge', 'Total collected', 'Refunds'].map(h => <th key={h} className="px-3 py-2 whitespace-nowrap">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {collections.map(c => (
                    <tr key={c.start}>
                      <td className="px-3 py-2 font-semibold whitespace-nowrap">{periodLabel(c.start)}</td>
                      <td className="px-3 py-2 tabular-nums">{c.count}</td>
                      <td className="px-3 py-2 tabular-nums">{m(c.product)}</td>
                      <td className="px-3 py-2 tabular-nums">{m(c.transport)}</td>
                      <td className="px-3 py-2 tabular-nums">{m(c.charge)}</td>
                      <td className="px-3 py-2 tabular-nums font-extrabold text-emerald-800">{m(c.total)}</td>
                      <td className="px-3 py-2 tabular-nums text-violet-800">{c.refunds ? m(c.refunds) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
