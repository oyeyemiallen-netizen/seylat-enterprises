import React, { useEffect, useRef, useState } from 'react';
import { parseQuantity } from '../utils/purchaseOptions';

interface QuantityInputProps {
  value: number;
  /** Most the customer may have (available stock). */
  max: number;
  /** Called with a whole number from 1 to max once the customer finishes typing. */
  onCommit: (quantity: number) => void;
  /** Called when the typed number is more than the stock; the quantity is then set to max. */
  onOverStock?: (requested: number, max: number) => void;
  /** Called with full units when a part is typed: "0.5" or "1/2" gives 0.5, "1.5" gives 1.5. */
  onFraction: (units: number) => void;
  label: string;
  className?: string;
}

/**
 * The middle number of a [-] [n] [+] stepper, editable by tapping and typing. A whole
 * number is a count; a part (0.5, 1/2, 1½) is passed on as full units, so half or quarter can be chosen. Zero or an empty box goes back to the previous quantity (use [-] or remove to take
 * an item out), and anything above the stock is capped with a notice.
 */
export const QuantityInput: React.FC<QuantityInputProps> = ({ value, max, onCommit, onOverStock, onFraction, label, className = '' }) => {
  const [draft, setDraft] = useState(String(value));
  const editing = useRef(false);
  const ref = useRef<HTMLInputElement>(null);

  // Follow changes made by [-]/[+] or elsewhere, unless the customer is typing.
  useEffect(() => {
    if (!editing.current) setDraft(String(value));
  }, [value]);

  const commit = () => {
    editing.current = false;
    const n = parseQuantity(draft);
    if (n > 0 && !Number.isInteger(n)) {
      setDraft(String(value));
      onFraction(n);
      return;
    }
    if (!Number.isFinite(n) || n < 1) {
      setDraft(String(value));
      return;
    }
    let next = n;
    if (max >= 1 && n > max) {
      next = max;
      onOverStock?.(n, max);
    }
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  const width = Math.max(2, draft.length) + 1.5;

  return (
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      enterKeyHint="done"
      autoComplete="off"
      aria-label={label}
      value={draft}
      maxLength={7}
      onClick={e => e.stopPropagation()}
      onFocus={e => {
        editing.current = true;
        const el = e.currentTarget;
        // Select the number so typing replaces it (deferred for iOS Safari).
        setTimeout(() => el.select(), 0);
      }}
      onChange={e => setDraft(e.target.value.replace(/[^\d.,/¼½¾ ]/g, ''))}
      onBlur={commit}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter') ref.current?.blur();
        if (e.key === 'Escape') {
          editing.current = false;
          setDraft(String(value));
          setTimeout(() => ref.current?.blur(), 0);
        }
      }}
      style={{ width: `${width}ch` }}
      // 16px text on phones stops iOS zooming in when the box is tapped.
      className={`text-center font-bold tabular-nums text-slate-900 bg-white/80 border border-transparent rounded-lg min-h-[34px] px-0.5 text-base sm:text-xs focus:outline-none focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-amber-300/60 hover:border-emerald-200 transition-colors ${className}`}
    />
  );
};
