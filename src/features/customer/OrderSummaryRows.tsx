import React from 'react';
import { CartTotals } from '../../utils/cart';
import { orderLineLabel } from '../../utils/discounts';
import { formatUnits } from '../../utils/purchaseOptions';

const Row: React.FC<{ label: React.ReactNode; note?: string; children: React.ReactNode; strong?: boolean }> = ({ label, note, children, strong }) => (
  <div className="flex items-start justify-between gap-4">
    <dt className={strong ? 'font-semibold text-slate-900' : 'text-slate-600'}>
      {label}
      {note && <span className="block text-xs text-slate-500">{note}</span>}
    </dt>
    <dd className={`text-right tabular-nums shrink-0 max-w-[55%] ${strong ? 'font-bold text-slate-900' : 'font-medium text-slate-900'}`}>{children}</dd>
  </div>
);

/** The order summary figures, the same in the cart and at checkout. Delivery is always its own line. */
export const OrderSummaryRows: React.FC<{ totals: CartTotals; symbol: string }> = ({ totals: t, symbol }) => {
  const money = (n: number) => `${symbol}${n.toLocaleString()}`;
  return (
    <dl className="space-y-2.5 text-sm">
      <Row label="Product lines">{t.lines}</Row>
      <Row label="Total quantity" note={t.unitsText}>{formatUnits(t.units)}</Row>
      <div className="border-t border-slate-200" />
      <Row label="Product cost" strong>{money(t.products)}</Row>
      <Row label={t.discount ? orderLineLabel(t.discount, symbol, true) : 'Discounts'}>
        {t.discount ? <span className="text-emerald-700 font-bold">−{money(t.discount.amount)}</span> : <span className="text-slate-500">None</span>}
      </Row>
      <Row label="Delivery charges" note="Not included in product cost"><span className="text-amber-800">Set after we review your address</span></Row>
      <div className="border-t-2 border-amber-400 pt-3">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="font-bold text-emerald-950">Amount payable</dt>
          <dd className="text-2xl font-extrabold text-emerald-800 tabular-nums font-display" data-payable>{money(t.payable)}</dd>
        </div>
        <p className="text-xs text-slate-500 mt-1">Plus delivery. Your invoice shows the final amount before you pay.</p>
      </div>
    </dl>
  );
};
