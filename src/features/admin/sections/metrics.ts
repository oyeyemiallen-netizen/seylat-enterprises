import { Order, Product } from '../../../types';
import { lineValue } from '../../../utils/purchaseOptions';
import { toTime } from '../../../utils/format';

const DAY = 24 * 60 * 60 * 1000;

/** Sales are counted when an order is delivered, at the order's own prices. */
export const isCompletedSale = (o: Order) => o.status === 'delivered';

const saleTime = (o: Order) => toTime(o.deliveredAt) || toTime(o.createdAt);

export function salesSince(orders: Order[], sinceMs: number) {
  const list = orders.filter(o => isCompletedSale(o) && saleTime(o) >= sinceMs);
  return { count: list.length, total: list.reduce((s, o) => s + o.total, 0), goods: list.reduce((s, o) => s + o.subtotal - (o.discount ?? 0), 0) };
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function salesSummary(orders: Order[]) {
  const now = Date.now();
  return {
    today: salesSince(orders, startOfToday()),
    week: salesSince(orders, now - 7 * DAY),
    month: salesSince(orders, now - 30 * DAY),
    all: salesSince(orders, 0),
  };
}

/** Revenue per day for the last `days` days, oldest first. */
export function dailySeries(orders: Order[], days: number) {
  const start = startOfToday() - (days - 1) * DAY;
  const buckets = Array.from({ length: days }, (_, i) => ({ day: new Date(start + i * DAY), total: 0, count: 0 }));
  orders.forEach(o => {
    if (!isCompletedSale(o)) return;
    const idx = Math.floor((saleTime(o) - start) / DAY);
    if (idx >= 0 && idx < days) {
      buckets[idx].total += o.total;
      buckets[idx].count += 1;
    }
  });
  return buckets;
}

/** Units and revenue per product across orders that were not cancelled. */
export function bestSellers(orders: Order[], max = 5) {
  const map = new Map<string, { id: string; name: string; units: number; revenue: number }>();
  orders.forEach(o => {
    if (o.status === 'cancelled' || o.status === 'awaiting_transport_fee') return;
    o.items.forEach(i => {
      const row = map.get(i.product.id) ?? { id: i.product.id, name: i.product.name, units: 0, revenue: 0 };
      row.units += i.quantity;
      row.revenue += lineValue(i);
      map.set(i.product.id, row);
    });
  });
  return [...map.values()].sort((a, b) => b.units - a.units).slice(0, max);
}

export const lowStockOf = (products: Product[], storeDefault: number) =>
  products
    .filter(p => p.active !== false && p.stockCount > 0 && p.stockCount <= (p.lowStockThreshold ?? storeDefault))
    .sort((a, b) => a.stockCount - b.stockCount);

export const outOfStockOf = (products: Product[]) => products.filter(p => p.active !== false && (p.stockCount <= 0 || !p.inStock));
