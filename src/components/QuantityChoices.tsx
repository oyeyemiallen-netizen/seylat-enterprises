import React from 'react';
import { useApp } from '../context/AppContext';
import { Product } from '../types';
import { lineValue, quickAmounts, QUICK_LABELS, unitWord } from '../utils/purchaseOptions';

interface Props {
  product: Product;
  /** The exact amount chosen now, in whole units. */
  value: number;
  /** Least and most that can be chosen, in whole units. */
  least: number;
  most: number;
  onPick: (units: number) => void;
  /** Smaller buttons without prices, for the cart. */
  compact?: boolean;
}

/** ¼, ½, ¾ and 1 as buttons, each with its price. Shown only for products staff sell in parts; larger amounts use [-], [+] or typing. */
export const QuantityChoices: React.FC<Props> = ({ product, value, least, most, onPick, compact }) => {
  const { storeProfile } = useApp();
  const amounts = quickAmounts(product);
  if (amounts.length < 2) return null;
  return (
    <div role="radiogroup" aria-label={`Quick quantities of ${product.name}`} className={compact ? 'flex flex-wrap gap-1.5' : `grid gap-2 ${amounts.length === 4 ? 'grid-cols-4' : 'grid-cols-2'}`}>
      {amounts.map(n => {
        const why = n > most ? 'Not enough stock' : n < least ? 'Below minimum' : '';
        const on = value === n;
        const price = `${storeProfile.currencySymbol}${lineValue({ product, quantity: n }).toLocaleString()}`;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${n} ${unitWord(product.unit)}, ${price}`}
            disabled={Boolean(why)}
            title={why || undefined}
            onClick={() => onPick(n)}
            className={`rounded-xl border-2 text-center transition-colors disabled:opacity-40 ${compact ? 'min-h-[40px] min-w-[48px] px-3' : 'min-h-[68px] px-1 py-2'} ${on ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200 bg-white hover:border-emerald-400'}`}
          >
            <span className={`block font-extrabold text-slate-900 ${compact ? 'text-sm' : 'text-base leading-tight'}`}>{QUICK_LABELS[n]}{n === 1 && !compact ? ' whole' : ''}</span>
            {!compact && <span className="block text-xs sm:text-sm font-bold text-emerald-800 tabular-nums">{price}</span>}
            {!compact && why && <span className="block text-[11px] leading-tight text-rose-700">{why}</span>}
          </button>
        );
      })}
    </div>
  );
};
