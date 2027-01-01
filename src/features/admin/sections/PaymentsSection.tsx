import React, { useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { BadgeCheck, ChevronRight, Eye, FileText, Loader2, MessageSquarePlus, ReceiptText, ShieldAlert, ShieldCheck, Undo2, Wallet, XCircle } from 'lucide-react';
import { db } from '../../../services/firebase';
import { isSafeEvidence } from '../../../utils/evidenceFile';
import { useApp } from '../../../context/AppContext';
import { Order, PaymentEvidence, PaymentMethod, PaymentRecord } from '../../../types';
import {
  amountReceived, formatDateTime, formatMoney, outstandingBalance, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_STYLES, toTime, transactionId,
} from '../../../utils/format';
import * as ops from '../../../services/operations';
import { usePaymentRecords } from './useAdminData';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader, StatusBadge } from './ui';
import { StatsLockScreen } from './StatsLock';
import { OrderDocumentModal } from '../../orders/OrderDocumentModal';
import { canShowInvoice, canShowReceipt, OrderDocumentKind } from '../../orders/orderDocument';
import { BankDetailsCard } from '../../../components/BankDetailsCard';
import { bankDetails } from '../../../utils/bankDetails';
import { performedBy } from '../../../utils/delegation';

type Tab = 'verify' | 'awaiting' | 'confirmed' | 'history';

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'verify', label: 'To verify', hint: 'Customers say they have paid. Check the business account, then confirm or reject.' },
  { id: 'awaiting', label: 'Awaiting payment', hint: 'Invoices issued and not yet paid in full.' },
  { id: 'confirmed', label: 'Confirmed', hint: 'Payments confirmed by staff, with who confirmed them and when.' },
  { id: 'history', label: 'Payment history', hint: 'Every payment step ever recorded. Entries cannot be edited or deleted.' },
];

const RECORD_LABELS: Record<PaymentRecord['action'], string> = {
  submitted: 'Customer sent payment details',
  verifying: 'Verification started',
  confirmed: 'Payment confirmed',
  rejected: 'Payment rejected',
  note: 'Internal note',
  refunded: 'Refunded',
};

/**
 * Manual payment verification. Nothing here is automatic: staff check the bank account (or POS slip /
 * cash) themselves, then confirm or reject. Only staff with the Payments permission can do this, and
 * the database rules enforce the same.
 */
export const PaymentsSection: React.FC = () => {
  const { orders, storeProfile, may, stats } = useApp();
  const sym = storeProfile.currencySymbol;
  const [tab, setTab] = useState<Tab>('verify');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  // The whole ledger is a financial record. Without it, each open payment still shows its own history.
  const ledger = may('finance.records');
  const tabs = TABS.filter(t => t.id !== 'history' || ledger);
  const history = usePaymentRecords(ledger && tab === 'history' && stats.unlocked);

  const lists = useMemo(() => ({
    verify: orders.filter(o => o.paymentStatus === 'submitted' || o.paymentStatus === 'verifying'),
    awaiting: orders.filter(o => o.status === 'awaiting_payment' && ['pending', 'rejected', 'partial'].includes(o.paymentStatus)),
    confirmed: orders.filter(o => o.paymentStatus === 'paid' || o.paymentStatus === 'refunded').sort((a, b) => toTime(b.paymentConfirmedAt) - toTime(a.paymentConfirmedAt)),
  }), [orders]);

  const q = search.trim().toLowerCase();
  const match = (o: Order) => !q || [o.orderNumber, transactionId(o), o.customerName, o.customerPhone, o.paymentSubmission?.reference, o.paymentReference].some(v => v?.toLowerCase().includes(q));
  const list = tab === 'history' ? [] : lists[tab].filter(match);
  const open = orders.find(o => o.id === openId) ?? null;

  return (
    <div>
      <SectionHeader title="Payments" subtitle="Verify customer payments by hand. Uploading evidence never confirms a payment; only authorised staff can." />

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mb-3">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap ${tab === t.id ? 'bg-emerald-800 text-white' : 'bg-white/80 border border-slate-200 text-slate-700 hover:bg-emerald-50'}`}>
            {t.label}{t.id !== 'history' && <span className={`ml-1.5 px-1.5 rounded ${tab === t.id ? 'bg-amber-400 text-emerald-950' : 'bg-slate-100'}`}>{lists[t.id].length}</span>}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500 mb-3">{TABS.find(t => t.id === tab)!.hint}</p>
      {(tab === 'awaiting' || tab === 'verify') && (
        <div className="mb-3">
          <BankDetailsCard compact instruction="Customers are asked to transfer to this account. Check it for each payment before confirming." />
        </div>
      )}
      {tab !== 'history' && <div className="mb-3"><SearchInput value={search} onChange={setSearch} placeholder="Search order, transaction, customer, phone or reference" /></div>}

      {tab === 'confirmed' && !stats.unlocked && <p className="mb-3 text-xs text-slate-500">Payments for delivered orders are not listed while Sales Statistics is locked.</p>}

      {tab === 'history' && !stats.unlocked ? <StatsLockScreen title="Payment history" /> : <Card>
        {tab === 'history' ? (
          history.loading ? <p className="py-6 text-center text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline" /> Loading…</p>
          : history.error ? <p className="py-6 text-center text-xs text-rose-700">{history.error}</p>
          : history.data.length === 0 ? <EmptyState icon={Wallet} title="No payment activity yet" />
          : <RecordList records={history.data} sym={sym} showOrder />
        ) : list.length === 0 ? (
          <EmptyState icon={Wallet} title={tab === 'verify' ? 'No payments waiting for verification' : 'Nothing here'} />
        ) : (
          <div className="divide-y divide-slate-100 -my-2">
            {list.map(o => (
              <button key={o.id} onClick={() => setOpenId(o.id)} className="w-full py-3 px-1 flex items-center gap-3 text-left hover:bg-emerald-50/50 rounded-lg">
                <div className="flex-1 min-w-0 grid sm:grid-cols-4 gap-x-3 gap-y-0.5 items-center text-xs">
                  <div><p className="font-extrabold font-mono text-slate-900">{o.orderNumber}</p><p className="text-[11px] text-slate-500 font-mono">{transactionId(o)}</p></div>
                  <div className="min-w-0"><p className="font-semibold truncate">{o.customerName}</p><p className="text-[11px] text-slate-500">{o.customerPhone}</p></div>
                  <div>
                    <p className="font-bold tabular-nums">{formatMoney(o.total, sym)}</p>
                    <p className="text-[11px] text-slate-500">{o.paymentStatus === 'paid' ? `Confirmed ${formatDateTime(o.paymentConfirmedAt)}` : `Outstanding ${formatMoney(outstandingBalance(o), sym)}`}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${PAYMENT_STATUS_STYLES[o.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[o.paymentStatus]}</span>
                    {o.paymentSubmission && o.paymentStatus !== 'paid' && <span className="text-[10px] text-slate-500 truncate">ref {o.paymentSubmission.reference}</span>}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </Card>}

      {open && <PaymentReview order={open} onClose={() => setOpenId(null)} />}
    </div>
  );
};

const RecordList: React.FC<{ records: PaymentRecord[]; sym: string; showOrder?: boolean }> = ({ records, sym, showOrder }) => (
  <ol className="divide-y divide-slate-100 text-xs -my-2">
    {[...records].sort((a, b) => toTime(b.at) - toTime(a.at)).map(r => (
      <li key={r.id} className="py-2.5 flex flex-wrap gap-x-3 gap-y-0.5">
        <span className={`font-bold ${r.action === 'confirmed' ? 'text-emerald-800' : r.action === 'rejected' ? 'text-rose-700' : r.action === 'refunded' ? 'text-violet-800' : 'text-slate-800'}`}>{RECORD_LABELS[r.action]}</span>
        {showOrder && <span className="font-mono text-slate-600">{r.orderNumber}</span>}
        {r.amount > 0 && <span className="tabular-nums font-semibold">{formatMoney(r.amount, sym)}</span>}
        {r.action === 'confirmed' && ((r.transportPortion ?? 0) > 0 || (r.transferChargePortion ?? 0) > 0) && <span className="text-slate-500">(products {formatMoney(r.productPortion ?? 0, sym)} · transport {formatMoney(r.transportPortion ?? 0, sym)}{r.transferChargePortion ? ` · bank transfer charge ${formatMoney(r.transferChargePortion, sym)}` : ''})</span>}
        {r.method && <span className="text-slate-500">{PAYMENT_METHOD_LABELS[r.method]}</span>}
        {r.reference && <span className="text-slate-500">ref <span className="font-mono">{r.reference}</span></span>}
        {r.receiptNumber && <span className="text-emerald-800 font-semibold">{r.receiptNumber}</span>}
        <span className="text-slate-400 w-full sm:w-auto sm:ml-auto">{formatDateTime(r.at)} · {performedBy(r.byName, r.byRole)}</span>
        {r.note && <span className="w-full text-slate-600 italic">“{r.note}”</span>}
      </li>
    ))}
  </ol>
);

const PaymentReview: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
  const { storeProfile, actor, runAction, can, may } = useApp();
  const sym = storeProfile.currencySymbol;
  const mayConfirm = may('payments.confirm');
  const mayReject = may('payments.reject');
  const allowed = mayConfirm || mayReject;
  const mayRead = may('payments.history');
  const records = usePaymentRecords(mayRead, order.id);
  const balance = outstandingBalance(order);
  const sub = order.paymentSubmission;
  const [amount, setAmount] = useState(String(sub?.amount && sub.amount <= balance ? sub.amount : balance));
  const [method, setMethod] = useState<PaymentMethod>(sub?.method ?? order.paymentMethod);
  const [reference, setReference] = useState(sub?.reference ?? '');
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [newNote, setNewNote] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<PaymentEvidence | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<OrderDocumentKind | null>(null);
  const canConfirm = mayConfirm && !['paid', 'refunded'].includes(order.paymentStatus) && !['awaiting_transport_fee', 'cancelled'].includes(order.status) && balance > 0;
  const amountNum = Number(amount);

  const run = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    const res = await runAction(fn, msg);
    setBusy(null);
    return res;
  };

  const loadEvidence = async (id: string) => {
    setEvidenceError(null);
    try {
      const snap = await getDoc(doc(db, 'paymentEvidence', id));
      if (snap.exists()) setEvidence(snap.data() as PaymentEvidence); else setEvidenceError('Evidence not found.');
    } catch {
      setEvidenceError('Could not load the evidence.');
    }
  };

  return (
    <Modal title={`Payment · ${order.orderNumber}`} onClose={onClose} wide>
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          <span className={`font-bold px-2 py-0.5 rounded ${PAYMENT_STATUS_STYLES[order.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</span>
          <span className="font-mono text-slate-500">{transactionId(order)}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            ['Products', order.total - order.deliveryFee - (order.bankTransferCharge ?? 0)],
            ['Transportation', order.deliveryFee],
            ...(order.bankTransferCharge ? [['Bank Transfer Charge', order.bankTransferCharge]] : []),
            ['Received (verified)', amountReceived(order)],
            ['Outstanding', balance],
          ].map(([l, v]) => (
            <div key={l as string} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200"><p className="text-[10px] text-slate-500">{l}</p><p className="font-extrabold tabular-nums text-sm">{formatMoney(v as number, sym)}</p></div>
          ))}
        </div>
        <p className="text-slate-600">{order.customerName} · <a className="text-emerald-800 font-semibold" href={`tel:${order.customerPhone}`}>{order.customerPhone}</a> · invoice total <strong>{formatMoney(order.total, sym)}</strong></p>

        {sub && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
            <p className="font-bold text-amber-950">Customer’s payment details (not verified)</p>
            <p>{PAYMENT_METHOD_LABELS[sub.method]} · reference <span className="font-mono font-semibold">{sub.reference}</span>{sub.amount ? ` · says paid ${formatMoney(sub.amount, sym)}` : ''}</p>
            <p className="text-slate-600">Sent {formatDateTime(sub.submittedAt)}{sub.note ? ` · “${sub.note}”` : ''}</p>
            {sub.evidenceId && (
              evidence ? (
                !isSafeEvidence(evidence)
                  ? <p role="alert" className="font-semibold text-rose-700">This upload is not a real photo or PDF, so it was not opened. Ask the customer to send it again.</p>
                  : evidence.contentType === 'application/pdf'
                  ? <a href={evidence.dataUrl} download={`${evidence.fileName.replace(/\.\w+$/, '') || 'payment'}.pdf`} className="inline-flex items-center gap-1 text-emerald-800 font-bold underline"><FileText className="w-3.5 h-3.5" /> Open {evidence.fileName}</a>
                  : <a href={evidence.dataUrl} target="_blank" rel="noreferrer"><img src={evidence.dataUrl} alt="Payment evidence uploaded by the customer" className="mt-1 max-h-80 rounded-xl border border-amber-200" /></a>
              ) : (
                may('payments.evidence')
                  ? <Btn small onClick={() => loadEvidence(sub.evidenceId!)}><Eye className="w-3.5 h-3.5" /> View uploaded evidence</Btn>
                  : <p className="text-slate-600">The customer uploaded evidence. Your access does not include opening it.</p>
              )
            )}
            {evidenceError && <p className="text-rose-700">{evidenceError}</p>}
          </div>
        )}

        {!allowed && <p className="p-3 rounded-xl bg-slate-100 text-slate-700 flex gap-2"><ShieldAlert className="w-4 h-4 shrink-0" /> Your access does not include confirming or rejecting payments.</p>}

        {allowed && order.paymentStatus === 'submitted' && (
          <Btn disabled={busy !== null} onClick={() => run('verify', () => ops.startVerification(order.id, actor!), 'Marked as verification pending')}>
            {busy === 'verify' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} I’m checking the account now
          </Btn>
        )}

        {canConfirm && (
          <form
            onSubmit={async e => {
              e.preventDefault();
              await run('confirm', () => ops.confirmPayment(order.id, { amount: amountNum, method, reference, note }, actor!),
                amountNum >= balance ? `Payment confirmed for ${order.orderNumber}; receipt issued` : `Part payment of ${formatMoney(amountNum, sym)} confirmed`);
            }}
            className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2"
          >
            <p className="font-bold text-emerald-950 flex items-center gap-1.5"><BadgeCheck className="w-4 h-4" /> Confirm money you have verified</p>
            <p className="text-slate-600">Check {bankDetails(storeProfile).bankName} · {bankDetails(storeProfile).accountName} · <span className="font-mono font-semibold">{bankDetails(storeProfile).accountNumber}</span> for {formatMoney(balance, sym)}{sub?.reference ? `, reference ${sub.reference}` : ''}.</p>
            <div className="grid sm:grid-cols-3 gap-2">
              <label><span className="block font-semibold text-slate-700 mb-1">Amount received ({sym})</span>
                <input type="number" min={1} max={balance} value={amount} onChange={e => setAmount(e.target.value)} className="w-full p-2.5 border border-emerald-200 rounded-xl bg-white tabular-nums" /></label>
              <label><span className="block font-semibold text-slate-700 mb-1">Method</span>
                <select value={method} onChange={e => setMethod(e.target.value as PaymentMethod)} className="w-full p-2.5 border border-emerald-200 rounded-xl bg-white">
                  {(['bank_transfer', 'pos_on_delivery', 'cash_on_delivery'] as PaymentMethod[]).map(m => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                </select></label>
              <label><span className="block font-semibold text-slate-700 mb-1">Bank / POS reference{method === 'cash_on_delivery' ? ' (optional)' : ''}</span>
                <input value={reference} onChange={e => setReference(e.target.value)} className="w-full p-2.5 border border-emerald-200 rounded-xl bg-white font-mono" /></label>
            </div>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Internal verification note (optional, staff only)" className="w-full p-2.5 border border-emerald-200 rounded-xl bg-white" />
            <label className="flex items-start gap-2 font-semibold text-emerald-950">
              <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} className="mt-0.5" />
              I have checked the business account (or POS slip / cash) myself and this money has arrived.
            </label>
            <p className="text-slate-600">
              {Number.isFinite(amountNum) && amountNum > 0 && amountNum < balance
                ? `This records a part payment. ${formatMoney(balance - amountNum, sym)} will still be outstanding and no receipt is issued yet.`
                : 'Confirming the full balance marks the payment as confirmed and issues the official receipt. It does not change delivery.'}
            </p>
            <Btn tone="primary" type="submit" disabled={busy !== null || !checked || !(amountNum > 0 && amountNum <= balance)}>
              {busy === 'confirm' && <Loader2 className="w-4 h-4 animate-spin" />} Confirm payment
            </Btn>
          </form>
        )}

        {mayReject && (order.paymentStatus === 'submitted' || order.paymentStatus === 'verifying') && (
          rejecting ? (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
              <label className="block font-bold text-rose-900">Reason shown to the customer</label>
              <input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. No transfer with this reference has arrived yet" className="w-full p-2.5 border border-rose-200 rounded-xl bg-white" />
              <input value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="Internal note (staff only, optional)" className="w-full p-2.5 border border-rose-200 rounded-xl bg-white" />
              <div className="flex gap-2">
                <Btn tone="danger" small disabled={busy !== null || reason.trim().length < 3} onClick={async () => {
                  const ok = await run('reject', () => ops.rejectPayment(order.id, reason, newNote, actor!).then(() => true), 'Payment rejected; the customer has been told why');
                  if (ok) { setRejecting(false); setNewNote(''); }
                }}>{busy === 'reject' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Reject payment</Btn>
                <Btn tone="ghost" small onClick={() => setRejecting(false)}>Back</Btn>
              </div>
            </div>
          ) : (
            <Btn tone="ghost" onClick={() => setRejecting(true)}><XCircle className="w-4 h-4 text-rose-600" /> Reject: could not verify</Btn>
          )
        )}

        {order.paymentStatus === 'paid' && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <p className="font-bold text-emerald-950 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> Confirmed by {order.paymentConfirmedByName} on {formatDateTime(order.paymentConfirmedAt)}</p>
            <p className="text-slate-600">Receipt {order.receiptNumber} · {PAYMENT_METHOD_LABELS[order.paymentMethod]}{order.paymentReference ? ` · ref ${order.paymentReference}` : ''}. A confirmed payment cannot be confirmed again.</p>
          </div>
        )}

        {can('payments') && order.status === 'cancelled' && (order.paymentStatus === 'paid' || order.paymentStatus === 'partial') && (
          <div className="p-3 rounded-2xl border border-violet-200 bg-violet-50 space-y-2">
            <p className="font-bold text-violet-950">This order was cancelled after {formatMoney(amountReceived(order), sym)} was received.</p>
            <input value={refundNote} onChange={e => setRefundNote(e.target.value)} placeholder="Refund note, e.g. transfer reference" className="w-full p-2.5 border border-violet-200 rounded-xl bg-white" />
            <Btn small disabled={busy !== null} onClick={() => run('refund', () => ops.refundPayment(order.id, refundNote, actor!), 'Recorded as refunded')}><Undo2 className="w-3.5 h-3.5" /> Record refund</Btn>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {canShowInvoice(order) && <Btn small onClick={() => setOpenDoc('invoice')}><FileText className="w-3.5 h-3.5" /> Invoice</Btn>}
          {canShowReceipt(order) && <Btn small onClick={() => setOpenDoc('receipt')}><ReceiptText className="w-3.5 h-3.5" /> Receipt</Btn>}
        </div>

        {(allowed || mayRead) && (
          <div>
            <p className="font-bold text-slate-900 mb-1.5">Verification notes & payment history</p>
            {allowed && <div className="flex gap-2 mb-2">
              <input value={newNote && !rejecting ? newNote : ''} onChange={e => setNewNote(e.target.value)} placeholder="Add an internal note (staff only)" className="flex-1 p-2.5 border border-slate-200 rounded-xl" />
              <Btn small disabled={busy !== null || rejecting || newNote.trim().length < 2} onClick={async () => {
                const ok = await run('note', () => ops.addPaymentNote(order, newNote, actor!).then(() => true), 'Note added');
                if (ok) setNewNote('');
              }}><MessageSquarePlus className="w-3.5 h-3.5" /> Add</Btn>
            </div>}
            {mayRead && <div className="border border-slate-200 rounded-2xl px-3 py-2">
              {records.loading ? <p className="text-slate-500 py-2">Loading…</p> : records.data.length === 0 ? <p className="text-slate-500 py-2">No payment activity yet.</p> : <RecordList records={records.data} sym={sym} />}
            </div>}
          </div>
        )}
      </div>
      {openDoc && <OrderDocumentModal order={order} kind={openDoc} onClose={() => setOpenDoc(null)} />}
    </Modal>
  );
};
