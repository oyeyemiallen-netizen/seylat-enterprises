import React, { useEffect, useRef, useState } from 'react';
import { parseQuantity } from '../utils/purchaseOptions';

interface QuantityInputProps {
  /** The exact amount in full units: 0.5, 1, 1.5… */
  value: number;
  /** Called with the exact amount typed. The parent accepts it, or says why not and keeps the old amount. */
  onCommit: (units: number) => void;
  label: string;
  className?: string;
  /** Lets the staff order editor find its quantity boxes. */
  'data-qty'?: boolean;
}

/**
 * The middle number of a [-] [n] [+] stepper, editable by tapping and typing. Takes decimals and fractions
 * (0.25, 0.5, 1.5, 1/2, ½) and never rounds them. Zero or an empty box goes back to the previous amount
 * (use [-] or remove to take an item out).
 */
export const QuantityInput: React.FC<QuantityInputProps> = ({ value, onCommit, label, className = '', 'data-qty': dataQty }) => {
  const [draft, setDraft] = useState(String(value));
  const editing = useRef(false);
  const ref = useRef<HTMLInputElement>(null);

  // Follow changes made by [-]/[+] or elsewhere, unless the customer is typing.
  useEffect(() => {
    if (!editing.current) setDraft(String(value));
  }, [value]);

  const commit = () => {
    if (!editing.current) return;
    editing.current = false;
    const n = parseQuantity(draft);
    // Shows the saved amount; an accepted change comes back through `value`.
    setDraft(String(value));
    if (n > 0 && n !== value) onCommit(n);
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
      data-qty={dataQty || undefined}
      value={draft}
      maxLength={7}
      onClick={e => e.stopPropagation()}
      onFocus={e => {
        editing.current = true;
        const el = e.currentTarget;
        // Select the number so typing replaces it (deferred for iOS Safari).
        setTimeout(() => el.select(), 0);
      }}
      onChange={e => {
        editing.current = true;
        setDraft(e.target.value.replace(/[^\d.,/¼½¾ ]/g, ''));
      }}
      onBlur={commit}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          commit();
          ref.current?.blur();
        }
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
