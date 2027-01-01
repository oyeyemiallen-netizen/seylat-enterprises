import React, { useMemo } from 'react';
import { Package, Users, ShoppingBag, Clock, Truck, CheckCircle2, AlertTriangle, PackageX, Wallet, TrendingUp, Receipt, Loader2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { formatUnits } from '../../../utils/purchaseOptions';
import { formatDateTime, formatMoney, isOrderOpen, PAYMENT_STATUS_LABELS } from '../../../utils/format';
import { Card, SectionHeader, StatCard, StatusBadge, EmptyState } from './ui';
import { bestSellers, dailySeries, lowStockOf, outOfStockOf, salesSummary } from './metrics';
import { useCustomers } from './useAdminData';
import { StatsLockScreen } from './StatsLock';
import type { AdminSection } from '../AdminDashboard';

export const OverviewSection: React.FC<{ go: (s: AdminSection) => void; openOrder: (id: string) => void }> = ({ go, openOrder }) => {
  const { orders, allProducts, storeProfile, may, ordersLoaded, staffUser, stats } = useApp();
  const customers = useCustomers(may('customers.view'));
  const canStock = may('stock.view');
  const canProducts = may('products.add') || may('products.edit') || may('products.price') || may('products.available');
  const sym = storeProfile.currencySymbol;
  const threshold = storeProfile.lowStockThreshold ?? 5;

  const canOrders = may('orders.view');
  // Sales figures are financial. An Acting Admin sees that they are here only when the owner has allowed them.
  const canSales = may('finance.sales') || may('finance.records');
  // Sales figures: only while Sales Statistics is unlocked. Until then delivered orders are not even loaded.
  const showSales = canSales && stats.unlocked;
  const sales = useMemo(() => salesSummary(orders), [orders]);
  const series = useMemo(() => dailySeries(orders, 14), [orders]);
  const top = useMemo(() => bestSellers(orders), [orders]);
  const low = lowStockOf(allProducts, threshold);
  const out = outOfStockOf(allProducts);
  const pending = orders.filter(o => o.status === 'awaiting_transport_fee');
  const active = orders.filter(o => isOrderOpen(o) && o.status !== 'awaiting_transport_fee');
  const delivered = orders.filter(o => o.status === 'delivered');
  const recent = orders.slice(0, 8);
  const recentPayments = orders.filter(o => o.paymentStatus === 'paid').sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? '')).slice(0, 6);
  const maxDay = Math.max(1, ...series.map(d => d.total));

  return (
    <div className="space-y-5">
      <SectionHeader title={`Welcome, ${staffUser?.name.split(' ')[0] ?? ''}`} subtitle="Live figures from your SEYLAT database." />

      {!ordersLoaded && canOrders && (
        <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading orders…</p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        <StatCard label="Total products" value={allProducts.filter(p => p.active !== false).length} icon={Package} onClick={canProducts ? () => go('products') : undefined} />
        {may('customers.view') && <StatCard label="Customers" value={customers.loading ? '…' : customers.data.length} icon={Users} tone="sky" onClick={() => go('customers')} />}
        {canOrders && (
          <>
            {canSales && <StatCard label="Total orders" value={showSales ? orders.length : 'Locked'} icon={ShoppingBag} tone="slate" onClick={() => go('all-orders')} />}
            <StatCard label="New orders" value={pending.length} icon={Clock} tone="amber" onClick={() => go('pending-orders')} />
            <StatCard label="Active" value={active.length} icon={Truck} tone="sky" onClick={() => go('active-orders')} />
            {canSales && <StatCard label="Delivered" value={showSales ? delivered.length : 'Locked'} icon={CheckCircle2} onClick={() => go('delivered-orders')} />}
          </>
        )}
        <StatCard label="Out of stock" value={out.length} icon={PackageX} tone="rose" onClick={canStock ? () => go('inventory') : undefined} />
        <StatCard label="Low stock" value={low.length} icon={AlertTriangle} tone="amber" onClick={canStock ? () => go('inventory') : undefined} />
        {canSales && <StatCard label="Total sales" value={showSales ? formatMoney(sales.all.total, sym) : 'Locked'} icon={Wallet} />}
      </div>

      {canSales && !showSales && <StatsLockScreen note="Total, daily, weekly and monthly sales, best sellers and received payments." />}

      {showSales && (
        <div className="grid sm:grid-cols-3 gap-3">
          {([
            ['Today', sales.today],
            ['Last 7 days', sales.week],
            ['Last 30 days', sales.month],
          ] as const).map(([label, s]) => (
            <div key={label} className="bg-gradient-to-br from-emerald-800 to-emerald-950 text-white rounded-2xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">{label}</p>
              <p className="text-2xl font-extrabold tabular-nums mt-1">{formatMoney(s.total, sym)}</p>
              <p className="text-xs text-emerald-200">{s.count} delivered {s.count === 1 ? 'order' : 'orders'}</p>
            </div>
          ))}
        </div>
      )}

      <div className={showSales ? 'grid lg:grid-cols-3 gap-4' : 'hidden'}>
        {showSales && (
          <Card title="Sales, last 14 days" icon={TrendingUp} className="lg:col-span-2">
            <div className="flex items-end gap-1.5 h-40" role="img" aria-label="Daily delivered sales for the last 14 days">
              {series.map(d => (
                <div key={d.day.toISOString()} className="flex-1 flex flex-col items-center gap-1 h-full justify-end group">
                  <span className="text-[9px] text-slate-500 tabular-nums opacity-0 group-hover:opacity-100">{d.total ? formatMoney(d.total, sym) : ''}</span>
                  <div
                    className={`w-full rounded-t-md ${d.total ? 'bg-emerald-600' : 'bg-slate-100'}`}
                    style={{ height: `${Math.max(3, (d.total / maxDay) * 100)}%` }}
                    title={`${d.day.toLocaleDateString()}: ${formatMoney(d.total, sym)} (${d.count} orders)`}
                  />
                  <span className="text-[9px] text-slate-400">{d.day.getDate()}</span>
                </div>
              ))}
            </div>
          </Card>
        )}

        {showSales && (
          <Card title="Best sellers" icon={TrendingUp}>
            {top.length === 0 ? (
              <p className="text-xs text-slate-500">No confirmed orders yet.</p>
            ) : (
              <ol className="space-y-2 text-xs">
                {top.map((t, i) => (
                  <li key={t.id} className="flex items-center justify-between gap-2">
                    <span className="truncate"><span className="font-bold text-slate-400 mr-1.5">{i + 1}.</span>{t.name}</span>
                    <span className="font-bold tabular-nums shrink-0">{formatUnits(t.units)} sold</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {canOrders && (
          <Card title="Recent orders" icon={ShoppingBag} className="lg:col-span-2" actions={<button onClick={() => go('all-orders')} className="text-xs font-bold text-emerald-800">View all</button>}>
            {recent.length === 0 ? (
              <EmptyState icon={ShoppingBag} title="No orders yet" text="New customer orders appear here instantly." />
            ) : (
              <div className="divide-y divide-slate-100">
                {recent.map(o => (
                  <button key={o.id} onClick={() => openOrder(o.id)} className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg px-1">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">{o.orderNumber} · {o.customerName}</p>
                      <p className="text-[11px] text-slate-500">{formatDateTime(o.createdAt)}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold tabular-nums">{formatMoney(o.total, sym)}</span>
                      <StatusBadge status={o.status} />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>
        )}

        <Card title="Low-stock alerts" icon={AlertTriangle} actions={canStock ? <button onClick={() => go('inventory')} className="text-xs font-bold text-emerald-800">Inventory</button> : undefined}>
          {out.length + low.length === 0 ? (
            <p className="text-xs text-slate-500">All products are well stocked.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {[...out, ...low].slice(0, 10).map(p => (
                <li key={p.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{p.name}</span>
                  <span className={`font-bold tabular-nums shrink-0 ${p.stockCount <= 0 ? 'text-rose-700' : 'text-amber-700'}`}>
                    {p.stockCount <= 0 ? 'Out' : `${formatUnits(p.stockCount)} left`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {showSales && (
        <Card title="Recent payments" icon={Receipt}>
          {recentPayments.length === 0 ? (
            <p className="text-xs text-slate-500">No payments confirmed yet. Staff confirm payments by hand in Payments.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {recentPayments.map(o => (
                <div key={o.id} className="py-2 flex justify-between gap-2">
                  <span>{o.orderNumber} · {o.customerName}</span>
                  <span className="text-slate-500">{formatDateTime(o.paidAt)}</span>
                  <span className="font-bold tabular-nums">{formatMoney(o.total, sym)} · {PAYMENT_STATUS_LABELS[o.paymentStatus]}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
