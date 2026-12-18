import React, { useEffect, useState } from 'react';
import { Check, Copy, Landmark } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { bankDetails } from '../utils/bankDetails';
import { formatMoney } from '../utils/format';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall back below
  }
  // Older phones and non-HTTPS pages: copy through a hidden text box.
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.appendChild(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  box.remove();
  return ok;
}

/**
 * Seylat Enterprises' bank account, with a Copy Account Number button. Used on the customer's
 * payment screen and in the admin Payments section, so both always show the same details.
 */
export const BankDetailsCard: React.FC<{
  /** Amount the customer should transfer; omit to show the account only. */
  amount?: number;
  orderNumber?: string;
  instruction?: string;
  compact?: boolean;
}> = ({ amount, orderNumber, instruction, compact }) => {
  const { storeProfile, showToast } = useApp();
  const bank = bankDetails(storeProfile);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    const ok = await copyText(bank.accountNumber);
    if (ok) {
      setCopied(true);
      showToast('Account number copied');
    } else {
      showToast(`Could not copy. The account number is ${bank.accountNumber}`, 'alert');
    }
  };

  return (
    <div className="rounded-2xl border border-amber-300/70 bg-gradient-to-br from-amber-50/90 via-white/80 to-emerald-50/80 backdrop-blur-md shadow-sm p-3.5 sm:p-4 text-xs">
      {instruction && <p className="font-semibold text-emerald-950 mb-2.5">{instruction}</p>}
      {amount !== undefined && (
        <div className="flex items-baseline justify-between gap-2 mb-3 p-2.5 rounded-xl bg-emerald-800 text-white">
          <span className="text-[11px] font-semibold text-emerald-100">Amount to transfer</span>
          <span className="text-lg sm:text-xl font-extrabold tabular-nums text-amber-300">{formatMoney(amount, storeProfile.currencySymbol)}</span>
        </div>
      )}
      <dl className={`grid gap-2 ${compact ? 'sm:grid-cols-3' : ''}`}>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Account name</dt>
          <dd className="font-extrabold text-slate-900 text-sm">{bank.accountName}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Bank name</dt>
          <dd className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5"><Landmark className="w-3.5 h-3.5 text-emerald-700" /> {bank.bankName}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Account number</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-extrabold text-lg tracking-wider text-emerald-950 select-all">{bank.accountNumber}</span>
            <button
              type="button"
              onClick={copy}
              aria-label="Copy account number"
              className={`min-h-[36px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-colors ${copied ? 'bg-emerald-700 text-white' : 'bg-amber-400 text-emerald-950 hover:bg-amber-300'}`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy account number'}
            </button>
          </dd>
          {copied && <p role="status" className="text-[11px] font-semibold text-emerald-800 mt-1">Account number copied. Paste it in your bank app.</p>}
        </div>
      </dl>
      {orderNumber && (
        <p className="mt-3 text-[11px] text-slate-600">Use <strong className="font-mono text-slate-900">{orderNumber}</strong> as the transfer narration/reference so we can match your payment.</p>
      )}
    </div>
  );
};
