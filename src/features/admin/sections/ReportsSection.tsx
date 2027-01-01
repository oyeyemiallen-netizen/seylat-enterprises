import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Tag } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { formatUnits } from '../../../utils/purchaseOptions';
import { downloadCsv, formatDateTime, formatMoney, PAYMENT_METHOD_LABELS } from '../../../utils/format';
import { performedBy } from '../../../utils/delegation';
import { PaymentMethod } from '../../../types';
import { Btn, Card, SectionHeader } from './ui';
import { bestSellers, dailySeries, salesSummary } from './metrics';
import { usePriceHistory } from './useAdminData';

export const ReportsSection: React.FC = () => {
  const { orders, storeProfile, can, may } = useApp();
  const sym = storeProfile.currencySymbol;
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const sales = useMemo(() => salesSummary(orders), [orders]);
  const series = useMemo(() => dailySeries(orders, days), [orders, days]);
  const top = useMemo(() => bestSellers(orders, 15), [orders]);
  const prices = usePriceHistory(can('reports') || may('products.price'), 100);

  const periodTotal = series.reduce((s, d) => s + d.total, 0);
  const periodCount = series.reduce((s, d) => s + d.count, 0);
  const byMethod = useMemo(() => {
    const m = new Map<PaymentMethod, number>();
    orders.filter(o => o.status === 'delivered').forEach(o => m.set(o.paymentMethod, (m.get(o.paymentMethod) ?? 0) + o.total));
    return [...m.entries()];
  }, [orders]);
  const cancelled = orders.filter(o => o.status === 'cancelled').length;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Reports"
        subtitle="Sales count delivered orders at the prices they were sold for."
        actions={
          <Btn small onClick={() => downloadCsv(`seylat-sales-${days}d.csv`, [['Date', 'Delivered orders', 'Sales'], ...series.map(d => [d.day.toLocaleDateString('en-NG'), d.count, d.total])])}>
            <Download className="w-3.5 h-3.5" /> Export daily sales
          </Btn>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {([['Today', sales.today], ['Last 7 days', sales.week], ['Last 30 days', sales.month], ['All time', sales.all]] as const).map(([l, s]) => (
          <div key={l} className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{l}</p>
            <p className="text-xl font-extrabold tabular-nums mt-1">{formatMoney(s.total, sym)}</p>
            <p className="text-[11px] text-slate-500">{s.count} orders · avg {formatMoney(s.count ? s.total / s.count : 0, sym)}</p>
          </div>
        ))}
      </div>

      <Card title="Daily sales" icon={BarChart3} actions={
        <select value={days} onChange={e => setDays(Number(e.target.value) as 7 | 30 | 90)} className="text-xs border border-slate-200 rounded-lg px-2 py-1.5" aria-label="Period">
          <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
        </select>
      }>
        <p className="text-xs text-slate-600 mb-2">{periodCount} delivered orders · <strong>{formatMoney(periodTotal, sym)}</strong></p>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
          {[...series].reverse().map(d => (
            <div key={d.day.toISOString()} className="py-1.5 flex items-center gap-3">
              <span className="w-24 text-slate-500">{d.day.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}</span>
              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-600" style={{ width: `${periodTotal ? (d.total / Math.max(...series.map(s => s.total), 1)) * 100 : 0}%` }} />
              </div>
              <span className="w-24 text-right tabular-nums font-semibold">{formatMoney(d.total, sym)}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Best sellers (confirmed orders)">
          {top.length === 0 ? <p className="text-xs text-slate-500">No confirmed orders yet.</p> : (
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[10px] uppercase text-slate-500"><th className="py-1">Product</th><th className="py-1 text-right">Units</th><th className="py-1 text-right">Revenue</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {top.map(t => <tr key={t.id}><td className="py-1.5">{t.name}</td><td className="py-1.5 text-right tabular-nums">{formatUnits(t.units)}</td><td className="py-1.5 text-right tabular-nums">{formatMoney(t.revenue, sym)}</td></tr>)}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Payments & cancellations">
          <div className="space-y-1.5 text-xs">
            {byMethod.length === 0 ? <p className="text-slate-500">No delivered orders yet.</p> : byMethod.map(([m, total]) => (
              <div key={m} className="flex justify-between"><span>{PAYMENT_METHOD_LABELS[m]}</span><span className="tabular-nums font-bold">{formatMoney(total, sym)}</span></div>
            ))}
            <div className="flex justify-between pt-2 border-t border-slate-100"><span>Cancelled orders</span><span className="font-bold">{cancelled} of {orders.length}</span></div>
          </div>
        </Card>
      </div>

      <Card title="Price change history" icon={Tag}>
        {prices.loading ? <p className="text-xs text-slate-500">Loading…</p> : prices.error ? <p className="text-xs text-rose-700">{prices.error}</p> : prices.data.length === 0 ? <p className="text-xs text-slate-500">No price changes recorded yet.</p> : (
          <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
            {prices.data.map(p => (
              <div key={p.id} className="py-1.5 flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{p.productName}</span>
                <span className="tabular-nums">{formatMoney(p.oldPrice, sym)} → <strong>{formatMoney(p.newPrice, sym)}</strong></span>
                <span className="text-slate-500">{formatDateTime(p.at)} · {performedBy(p.byName, p.byRole)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
