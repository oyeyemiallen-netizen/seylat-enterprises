import React, { useState } from 'react';
import { BadgeCheck, Loader2, ShieldCheck } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Order, PaymentMethod } from '../../../types';
import { formatDateTime, formatMoney, outstandingBalance, PAYMENT_METHOD_LABELS } from '../../../utils/format';
import { bankDetails } from '../../../utils/bankDetails';
import { BANK_TRANSFER_CHARGE_LABEL, transferChargeFor } from '../../../utils/transferCharge';
import * as ops from '../../../services/operations';
import { Btn, Modal } from './ui';

/** Orders whose payment can be confirmed: invoice issued, not cancelled, not yet paid in full. */
export const canConfirmPayment = (o: Order) =>
  ['awaiting_payment', 'payment_verification'].includes(o.status)
  && !['paid', 'refunded'].includes(o.paymentStatus)
  && outstandingBalance(o) > 0;

/** Green label shown once a payment has been confirmed by staff. */
export const PaymentConfirmedLabel: React.FC<{ order: Order }> = ({ order }) =>
  order.paymentStatus === 'paid' ? (
    <div className="p-3 rounded-2xl bg-emerald-600 text-white flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex items-center gap-1.5 text-sm font-extrabold tracking-wide"><BadgeCheck className="w-5 h-5" /> PAYMENT CONFIRMED</span>
      {order.paymentConfirmedAt && (
        <span className="text-xs text-emerald-50">{formatDateTime(order.paymentConfirmedAt)}{order.paymentConfirmedByName ? ` · by ${order.paymentConfirmedByName}` : ''}{order.receiptNumber ? ` · receipt ${order.receiptNumber}` : ''}</span>
      )}
    </div>
  ) : null;

/**
 * CONFIRM PAYMENT for one order, from its order details. Nothing changes until staff answer YES in the
 * dialog. Uses the same confirmation as the Payments section (ops.confirmPayment): it can happen only
 * once, a bank/POS reference can be used only once, who confirmed it and when are saved, an entry is
 * added to the permanent payment history, and the delivery steps are not touched. The database rules
 * allow it only for staff with the Payments permission, or an Acting Admin given it.
 */
export const ConfirmPaymentButton: React.FC<{ order: Order; compact?: boolean }> = ({ order, compact }) => {
  const { may, actor, runAction, storeProfile } = useApp();
  const sym = storeProfile.currencySymbol;
  const balance = outstandingBalance(order);
  // Details from a payment that was turned down do not describe the next one.
  const reported = order.paymentStatus === 'rejected' ? undefined : order.paymentSubmission;
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>(reported?.method ?? order.paymentMethod);
  const [amount, setAmount] = useState(String(balance));
  const [reference, setReference] = useState(reported?.reference ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (!may('payments.confirm') || !canConfirmPayment(order)) return null;

  const amountNum = Math.round(Number(amount));
  const needsRef = method !== 'cash_on_delivery';
  const problem = !Number.isFinite(amountNum) || amountNum <= 0 ? 'Enter the amount you received.'
    : amountNum > balance ? `That is more than the ${formatMoney(balance, sym)} still owed.`
    : needsRef && reference.trim().length < 3 ? 'Enter the bank or POS reference you checked.'
    : null;
  const bank = bankDetails(storeProfile);

  // Filled in as the order stands now: the invoice may have been sent or corrected since this page opened.
  const start = () => {
    setAmount(String(balance));
    setMethod(reported?.method ?? order.paymentMethod);
    setReference(reported?.reference ?? '');
    setOpen(true);
  };

  const confirm = async () => {
    if (!actor || problem) return;
    setBusy(true);
    const result = await runAction(
      () => ops.confirmPayment(order.id, { amount: amountNum, method, reference, note }, actor),
      amountNum >= balance
        ? `Payment confirmed for order ${order.orderNumber}. Status: Paid. Receipt issued.`
        : `Part payment of ${formatMoney(amountNum, sym)} confirmed for ${order.orderNumber}. ${formatMoney(balance - amountNum, sym)} still owed.`
    );
    setBusy(false);
    if (result) setOpen(false);
  };

  return (
    <>
      {compact ? (
        <Btn small tone="primary" onClick={start}><ShieldCheck className="w-3.5 h-3.5" /> Confirm Payment</Btn>
      ) : (
        <button
          type="button"
          onClick={start}
          className="w-full min-h-[48px] px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-sm"
        >
          <ShieldCheck className="w-5 h-5" /> CONFIRM PAYMENT · {formatMoney(balance, sym)}
        </button>
      )}
      {open && (
        <Modal title="Confirm payment" onClose={() => !busy && setOpen(false)}>
          <div className="space-y-3 text-xs">
            <p className="text-base font-bold text-slate-900">Have you verified that this payment was received?</p>
            <p className="text-slate-600">
              Order <strong className="font-mono">{order.orderNumber}</strong> · {order.customerName}. Check the money is actually in the
              {method === 'bank_transfer' ? <> {bank.bankName} account <strong>{bank.accountNumber}</strong> ({bank.accountName})</> : method === 'pos_on_delivery' ? ' POS settlement' : ' cash you received'} before confirming.
              A customer's upload or "I have paid" is not proof on its own.
            </p>
            {order.paymentSubmission && (
              <p className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                Customer says: {PAYMENT_METHOD_LABELS[order.paymentSubmission.method]}{order.paymentSubmission.amount ? `, ${formatMoney(order.paymentSubmission.amount, sym)}` : ''}, ref {order.paymentSubmission.reference || '—'}{order.paymentSubmission.evidenceId ? ' (evidence uploaded: view it in Sales & Reports › Payments)' : ''}.
              </p>
            )}
            <div className="grid sm:grid-cols-2 gap-2">
              <label className="block">
                <span className="block font-semibold text-slate-700 mb-1">Amount received ({sym})</span>
                <input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))} className="w-full p-2.5 text-sm border border-slate-200 rounded-xl tabular-nums" />
              </label>
              <label className="block">
                <span className="block font-semibold text-slate-700 mb-1">Paid by</span>
                <select value={method} onChange={e => setMethod(e.target.value as PaymentMethod)} className="w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white">
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(m => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="block font-semibold text-slate-700 mb-1">{needsRef ? 'Bank / POS reference you checked' : 'Reference (optional)'}</span>
                <input value={reference} onChange={e => setReference(e.target.value)} maxLength={120} placeholder="e.g. transaction reference or sender name" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
              </label>
              <label className="block sm:col-span-2">
                <span className="block font-semibold text-slate-700 mb-1">Internal note (optional)</span>
                <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} className="w-full p-2.5 text-sm border border-slate-200 rounded-xl" />
              </label>
            </div>
            {amountNum > 0 && amountNum < balance && !problem && <p className="text-amber-800">This is less than the full {formatMoney(balance, sym)}: it will be recorded as a part payment and the order stays awaiting payment.</p>}
            {(order.bankTransferCharge ?? 0) > 0 && <p className="text-slate-600">The total of {formatMoney(order.total, sym)} includes the {BANK_TRANSFER_CHARGE_LABEL} of {formatMoney(order.bankTransferCharge!, sym)}.</p>}
            {order.bankTransferCharge !== undefined && transferChargeFor(method) !== order.bankTransferCharge && (
              <p className="text-amber-800">The invoice {order.bankTransferCharge ? 'includes' : 'does not include'} the {BANK_TRANSFER_CHARGE_LABEL}. If the customer should pay a different total, change the payment method with Edit Order before confirming.</p>
            )}
            {problem && amount !== '' && <p role="alert" className="text-rose-700">{problem}</p>}
            <p className="text-slate-500">Confirming records your name and the time, issues the receipt when paid in full, and does not change delivery. It cannot be undone here.</p>
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <Btn tone="ghost" disabled={busy} onClick={() => setOpen(false)}>CANCEL</Btn>
              <Btn tone="primary" disabled={busy || Boolean(problem)} onClick={confirm}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} YES, CONFIRM PAYMENT
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
