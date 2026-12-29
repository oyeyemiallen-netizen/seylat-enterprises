import React, { useState } from 'react';
import { FileText, Landmark, Loader2, ReceiptText, ShieldCheck, Upload, AlertTriangle, Clock, BellRing, Phone, Mail, MessageCircle, ChevronDown } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order, PaymentMethod } from '../../types';
import { amountReceived, formatDateTime, formatMoney, outstandingBalance, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_STYLES } from '../../utils/format';
import { changePaymentMethod, submitPayment } from '../../services/operations';
import { BANK_TRANSFER_CHARGE, BANK_TRANSFER_CHARGE_LABEL, canSwitchPaymentMethod } from '../../utils/transferCharge';
import { readEvidenceFile } from '../../utils/evidenceFile';
import { canShowInvoice, canShowReceipt, OrderDocumentKind } from '../orders/orderDocument';
import { OrderDocumentModal } from '../orders/OrderDocumentModal';
import { BankDetailsCard } from '../../components/BankDetailsCard';

/**
 * The customer's view of paying for an order: invoice, payment instructions, sending payment details
 * (with optional evidence) and the official receipt once SEYLAT staff confirm the payment.
 */
export const OrderPaymentPanel: React.FC<{ order: Order }> = ({ order }) => {
  const { storeProfile, actor, runAction } = useApp();
  const sym = storeProfile.currencySymbol;
  const [doc, setDoc] = useState<OrderDocumentKind | null>(null);
  const [form, setForm] = useState(false);
  const [otherMethod, setMethod] = useState<PaymentMethod>(order.paymentMethod);
  // While it can be switched, the method is the order's own, so the amount shown is always the amount due.
  const switchable = canSwitchPaymentMethod(order);
  const method = switchable ? order.paymentMethod : otherMethod;
  const [switching, setSwitching] = useState(false);
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [sentNow, setSentNow] = useState(false);
  const balance = outstandingBalance(order);
  const received = amountReceived(order);
  const canSubmit = order.status === 'awaiting_payment' && ['pending', 'rejected', 'partial'].includes(order.paymentStatus);

  const switchTo = async (m: PaymentMethod) => {
    if (!actor || m === order.paymentMethod || switching) return;
    setSwitching(true);
    await runAction(() => changePaymentMethod(order.id, m, actor).then(() => true), `You will pay by ${PAYMENT_METHOD_LABELS[m].toLowerCase()}. The total has been updated.`);
    setSwitching(false);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setBusy(true);
    setFileError(null);
    let evidence;
    try {
      evidence = file ? await readEvidenceFile(file) : undefined;
    } catch (err) {
      setFileError((err as Error).message);
      setBusy(false);
      return;
    }
    const ok = await runAction(
      () => submitPayment(order, { method, reference, amount: amount ? Number(amount) : undefined, note, evidence }, actor).then(() => true),
      'Your payment notification has been sent successfully. Seylat Enterprises will verify your payment shortly.'
    );
    setBusy(false);
    if (ok) { setForm(false); setDetails(false); setSentNow(true); setReference(''); setAmount(''); setNote(''); setFile(null); }
  };

  return (
    <section className="p-4 bg-white/90 backdrop-blur rounded-2xl border border-emerald-100 shadow-sm space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5"><Landmark className="w-3.5 h-3.5" /> Payment</h2>
        <span className={`font-bold px-2 py-0.5 rounded ${PAYMENT_STATUS_STYLES[order.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</span>
      </div>

      {order.status === 'awaiting_transport_fee' && (
        <p className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex gap-2">
          <Clock className="w-4 h-4 shrink-0" />
          SEYLAT is reviewing your delivery address to calculate the transportation cost. Your invoice will appear here; please don't pay until you receive it.
        </p>
      )}

      {canShowInvoice(order) && order.status !== 'cancelled' && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2 rounded-xl bg-slate-50">
            <p className="text-[10px] text-slate-500">Products{order.discount > 0 ? ' (after discount)' : ''}</p>
            <p className="font-bold tabular-nums">{formatMoney(order.subtotal - order.discount, sym)}</p>
            {order.discount > 0 && <p className="text-[10px] text-emerald-700 tabular-nums"><span className="line-through text-slate-400">{formatMoney(order.subtotal, sym)}</span> −{formatMoney(order.discount, sym)}</p>}
          </div>
          <div className="p-2 rounded-xl bg-slate-50"><p className="text-[10px] text-slate-500">Transport{order.extraCharges ? ' & charges' : ''}</p><p className="font-bold tabular-nums">{formatMoney(order.deliveryFee + (order.extraCharges ?? 0), sym)}</p>{(order.bankTransferCharge ?? 0) > 0 && <p className="text-[10px] text-slate-600 tabular-nums">+ {formatMoney(order.bankTransferCharge!, sym)} {BANK_TRANSFER_CHARGE_LABEL}</p>}</div>
          <div className="p-2 rounded-xl bg-emerald-50"><p className="text-[10px] text-emerald-800">{balance > 0 ? 'To pay' : 'Paid'}</p><p className="font-extrabold tabular-nums text-emerald-950">{formatMoney(balance > 0 ? balance : received, sym)}</p></div>
        </div>
      )}

      {switchable && (
        <fieldset disabled={switching} className="space-y-1.5">
          <legend className="font-semibold text-slate-700 mb-1.5">How will you pay?</legend>
          <div className="grid grid-cols-3 gap-2">
            {(['bank_transfer', 'pos_on_delivery', 'cash_on_delivery'] as PaymentMethod[]).map(m => (
              <button key={m} type="button" aria-pressed={order.paymentMethod === m} onClick={() => switchTo(m)}
                className={`min-h-[44px] px-2 rounded-xl border font-bold disabled:opacity-60 ${order.paymentMethod === m ? 'border-emerald-700 bg-emerald-50 text-emerald-950' : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'}`}>
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">{BANK_TRANSFER_CHARGE_LABEL}: {formatMoney(BANK_TRANSFER_CHARGE, sym)}, added once when you pay by bank transfer. There is no charge for the other ways.</p>
        </fieldset>
      )}

      {/* Where to pay: shown while the order is awaiting payment. Orders with a chosen method show it for transfers only. */}
      {canSubmit && balance > 0 && (!switchable || order.paymentMethod === 'bank_transfer') && (
        <BankDetailsCard
          amount={balance}
          orderNumber={order.orderNumber}
          instruction={order.paymentStatus === 'partial'
            ? 'Please transfer the remaining balance to the Seylat Enterprises account details below.'
            : 'Please transfer the total order amount to the Seylat Enterprises account details below.'}
        />
      )}

      {order.paymentStatus === 'rejected' && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
          <p className="flex gap-2 font-bold"><AlertTriangle className="w-4 h-4 shrink-0" /> Payment rejected</p>
          <p>We could not verify your payment{order.paymentRejectionReason ? `: ${order.paymentRejectionReason}` : ''}. If you have paid, contact Seylat Enterprises for clarification, or send your payment notification again.</p>
          <ContactButtons orderNumber={order.orderNumber} />
        </div>
      )}
      {order.paymentStatus === 'partial' && (
        <p className="p-2.5 rounded-xl bg-yellow-50 border border-yellow-200 text-yellow-950">
          {formatMoney(received, sym)} confirmed. Please pay the balance of <strong>{formatMoney(balance, sym)}</strong>.
        </p>
      )}
      {(order.paymentStatus === 'submitted' || order.paymentStatus === 'verifying') && (
        <div role="status" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
          <p className="flex gap-2 font-bold"><ShieldCheck className="w-4 h-4 shrink-0" /> {order.paymentStatus === 'verifying' ? 'Your payment is being verified' : 'Payment notification sent – awaiting confirmation'}</p>
          <p>{sentNow ? 'Your payment notification has been sent successfully. Seylat Enterprises will verify your payment shortly.' : `Sent ${formatDateTime(order.paymentSubmission?.submittedAt)}. Seylat Enterprises will verify your payment shortly.`}{order.paymentSubmission?.reference ? ` Reference: ${order.paymentSubmission.reference}.` : ''}</p>
          <p className="text-[11px] text-amber-800">Your order is not marked as paid until staff confirm the money has arrived.</p>
        </div>
      )}
      {canShowReceipt(order) && (
        <p className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" /> Payment confirmed {formatDateTime(order.paymentConfirmedAt)}. Receipt {order.receiptNumber}.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {canShowInvoice(order) && (
          <button onClick={() => setDoc('invoice')} className="min-h-[40px] px-3 rounded-xl border border-emerald-200 bg-white text-emerald-900 font-bold flex items-center gap-1.5 hover:bg-emerald-50">
            <FileText className="w-4 h-4" /> View / download invoice
          </button>
        )}
        {canShowReceipt(order) && (
          <button onClick={() => setDoc('receipt')} className="min-h-[40px] px-3 rounded-xl bg-emerald-700 text-white font-bold flex items-center gap-1.5 hover:bg-emerald-800">
            <ReceiptText className="w-4 h-4" /> View / download receipt
          </button>
        )}
      </div>

      {/* The customer tells SEYLAT they have paid. This never confirms the payment. */}
      {canSubmit && balance > 0 && !form && (
        <button onClick={() => setForm(true)} className="w-full min-h-[52px] px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-emerald-950 text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-md shadow-amber-900/10 active:scale-[0.99]">
          <BellRing className="w-5 h-5" /> I HAVE MADE PAYMENT
        </button>
      )}

      {canSubmit && form && (
        <form onSubmit={send} className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100 space-y-2.5">
          <p className="font-bold text-emerald-950 text-sm">Notify Seylat Enterprises that you have paid {formatMoney(balance, sym)}?</p>
          <p className="text-slate-600">We'll check the account and confirm. Adding your transfer reference or a screenshot helps us find it faster.</p>
          <button type="button" onClick={() => setDetails(d => !d)} aria-expanded={details} className="flex items-center gap-1 font-semibold text-emerald-800 min-h-[32px]">
            <ChevronDown className={`w-4 h-4 transition-transform ${details ? 'rotate-180' : ''}`} /> {details ? 'Hide payment details' : 'Add payment details (optional)'}
          </button>
          {details && <>
          {!switchable && <label className="block">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">How you paid</span>
            <select value={method} onChange={e => setMethod(e.target.value as PaymentMethod)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-white">
              {(['bank_transfer', 'pos_on_delivery', 'cash_on_delivery'] as PaymentMethod[]).map(m => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
            </select>
          </label>}
          <label className="block">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">Transfer reference, sender name or POS slip number</span>
            <input value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. FT2412130045 / John Ade" className="w-full p-2.5 border border-slate-200 rounded-xl bg-white" />
          </label>
          <label className="block">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">Amount you paid ({sym})</span>
            <input type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(balance)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-white tabular-nums" />
          </label>
          <label className="block">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">Payment screenshot or slip (optional)</span>
            <span className="flex items-center gap-2 p-2.5 border border-dashed border-emerald-300 rounded-xl bg-white cursor-pointer">
              <Upload className="w-4 h-4 text-emerald-700" />
              <span className="truncate">{file ? file.name : 'Choose an image or PDF'}</span>
              <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={e => setFile(e.target.files?.[0] ?? null)} />
            </span>
          </label>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note for SEYLAT (optional)" className="w-full p-2.5 border border-slate-200 rounded-xl bg-white" />
          </>}
          {fileError && <p className="text-rose-700">{fileError}</p>}
          <p className="text-[11px] text-slate-500">This does not confirm your payment. SEYLAT staff check the account by hand and then confirm it.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white font-bold flex items-center gap-1.5 disabled:bg-slate-400">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />} Send payment notification
            </button>
            <button type="button" onClick={() => setForm(false)} className="min-h-[40px] px-3 rounded-xl text-slate-600">Cancel</button>
          </div>
        </form>
      )}

      {doc && <OrderDocumentModal order={order} kind={doc} onClose={() => setDoc(null)} />}
    </section>
  );
};

/** Ways to reach Seylat Enterprises about a payment (phone, WhatsApp, email from Store settings). */
const ContactButtons: React.FC<{ orderNumber: string }> = ({ orderNumber }) => {
  const { storeProfile } = useApp();
  const digits = (storeProfile.phone ?? '').replace(/[^\d]/g, '').replace(/^0/, '234');
  const message = encodeURIComponent(`Hello Seylat Enterprises, I'm asking about the payment for order ${orderNumber}.`);
  const cls = 'min-h-[40px] px-3 rounded-xl bg-white border border-rose-200 text-rose-900 font-bold flex items-center gap-1.5 hover:bg-rose-100';
  return (
    <div className="flex flex-wrap gap-2">
      {digits && <a href={`tel:+${digits}`} className={cls}><Phone className="w-4 h-4" /> Call</a>}
      {digits && <a href={`https://wa.me/${digits}?text=${message}`} target="_blank" rel="noopener noreferrer" className={cls}><MessageCircle className="w-4 h-4" /> WhatsApp</a>}
      {storeProfile.email && <a href={`mailto:${storeProfile.email}?subject=${encodeURIComponent(`Payment for order ${orderNumber}`)}`} className={cls}><Mail className="w-4 h-4" /> Email</a>}
    </div>
  );
};

/** The customer's notifications for one order, newest first, from its recorded history. */
export const OrderUpdates: React.FC<{ order: Order }> = ({ order }) => {
  const updates = [...order.statusHistory].filter(h => h.note).reverse();
  if (!updates.length) return null;
  return (
    <section className="p-4 bg-white/90 backdrop-blur rounded-2xl border border-slate-200 shadow-sm">
      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">Updates</h2>
      <ol className="space-y-2 text-xs">
        {updates.map((h, i) => (
          <li key={i} className="flex gap-2">
            <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${i === 0 ? 'bg-amber-400' : 'bg-emerald-300'}`} />
            <div><p className="text-slate-800">{h.note}</p><p className="text-[10px] text-slate-400">{formatDateTime(h.at)}</p></div>
          </li>
        ))}
      </ol>
    </section>
  );
};
