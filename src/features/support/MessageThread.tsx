import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, ChevronRight, Clock3, Loader2, Receipt as ReceiptIcon, Send, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ProductImage } from '../../components/ProductImage';
import { Conversation, SupportMessage, SupportOrderRef, SupportProductRef, SupportSide } from '../../types';
import { MAX_MESSAGE_LENGTH, markRead, watchMessages } from '../../services/support';
import { formatMoney } from '../../utils/format';
import { clock, dayLabel, RECEIPT_LABELS, receiptOf } from '../../utils/support';

const PAGE = 100;

/** The product or order a message or conversation is about. */
export const AttachmentCard: React.FC<{
  product?: SupportProductRef;
  order?: SupportOrderRef;
  /** Extra line, e.g. the current price. */
  note?: string;
  onOpen?: () => void;
  onRemove?: () => void;
}> = ({ product, order, note, onOpen, onRemove }) => {
  const { storeProfile } = useApp();
  if (!product && !order) return null;
  const asked = product?.price ? `${formatMoney(product.price, storeProfile.currencySymbol)}${product.unit ? ` per ${product.unit.toLowerCase()}` : ''}` : undefined;
  const body = (
    <>
      {product ? (
        <span className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 shrink-0"><ProductImage src={product.imageUrl} alt="" className="w-full h-full object-cover" /></span>
      ) : (
        <span className="w-11 h-11 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><ReceiptIcon className="w-5 h-5" /></span>
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700">{product ? 'Product' : 'Order'}</span>
        <span className="block text-xs font-bold text-slate-900 truncate">{product ? product.name : order!.orderNumber}</span>
        {product && (note ? <span className="block text-[11px] text-slate-600 truncate">{note} · ID {product.id}</span> : asked && <span className="block text-xs font-semibold text-slate-600">{asked}</span>)}
      </span>
    </>
  );
  const cls = 'w-full flex items-center gap-2.5 p-2 rounded-xl bg-white border border-emerald-200';
  return onOpen ? (
    <button type="button" onClick={onOpen} className={`${cls} hover:bg-emerald-50`}>{body}<ChevronRight className="w-4 h-4 text-slate-400 shrink-0" /></button>
  ) : (
    <div className={cls}>
      {body}
      {onRemove && <button type="button" onClick={onRemove} aria-label="Remove attachment" className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>}
    </div>
  );
};

const ReceiptMark: React.FC<{ message: SupportMessage; conversation: Conversation; side: SupportSide }> = ({ message, conversation, side }) => {
  const r = receiptOf(message, conversation, side);
  const Icon = r === 'sending' ? Clock3 : r === 'sent' ? Check : CheckCheck;
  return <span className={`inline-flex items-center gap-0.5 ${r === 'read' ? 'text-amber-300 font-bold' : ''}`}><Icon className="w-3 h-3" /> {RECEIPT_LABELS[r]}</span>;
};

/**
 * One conversation's messages, live. While it is open on screen the other side's messages are marked as read,
 * and the notifier is told not to announce them.
 */
export const MessageThread: React.FC<{
  conversation: Conversation;
  side: SupportSide;
  onOpenProduct?: (p: SupportProductRef) => void;
}> = ({ conversation, side, onOpenProduct }) => {
  const { support, actor: me } = useApp();
  const { setViewing } = support;
  const [messages, setMessages] = useState<SupportMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [max, setMax] = useState(PAGE);
  const end = useRef<HTMLDivElement>(null);
  const id = conversation.id;

  useEffect(() => { setMessages(null); setMax(PAGE); }, [id]);
  useEffect(() => {
    setFailed(false);
    return watchMessages(id, max, setMessages, err => { console.error('Messages listener', err); setFailed(true); });
  }, [id, max]);

  useEffect(() => { setViewing(id); return () => setViewing(null); }, [id, setViewing]);

  // Read receipts: only while the conversation is really visible.
  const unread = side === 'customer' ? conversation.customerUnread : conversation.staffUnread;
  useEffect(() => {
    const mark = () => {
      if (unread > 0 && document.visibilityState === 'visible') markRead(id, side).catch(err => console.error('Read receipt', err));
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [id, side, unread, conversation.lastMessageId]);

  const newest = messages?.[messages.length - 1]?.id;
  useEffect(() => { if (newest) end.current?.scrollIntoView({ block: 'nearest' }); }, [newest]);

  const days = useMemo(() => {
    const out: { label: string; items: SupportMessage[] }[] = [];
    for (const m of messages ?? []) {
      const label = dayLabel(m.at);
      if (out[out.length - 1]?.label === label) out[out.length - 1].items.push(m);
      else out.push({ label, items: [m] });
    }
    return out;
  }, [messages]);

  if (failed) return <p role="alert" className="p-6 text-center text-xs text-rose-700">These messages could not be loaded. Check your connection and open the conversation again.</p>;
  if (!messages) return <p className="p-6 text-center text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Loading messages…</p>;

  return (
    <div className="p-3 sm:p-4 space-y-3" role="log" aria-label="Messages" aria-live="polite">
      {messages.length >= max && (
        <button type="button" onClick={() => setMax(n => n + PAGE)} className="mx-auto block px-3 min-h-[36px] text-xs font-bold text-emerald-800">Show earlier messages</button>
      )}
      {days.map(day => (
        <div key={day.label} className="space-y-2">
          <p className="text-center"><span className="text-[10px] font-bold text-slate-500 bg-slate-200/70 rounded-full px-2.5 py-0.5">{day.label}</span></p>
          {day.items.map(m => {
            const mine = m.from === side;
            // Several staff can answer the same customer: only your own messages say "You".
            const sender = mine ? (m.from === 'customer' || m.senderId === me?.uid ? 'You' : m.senderName) : m.from === 'staff' ? `${m.senderName} · Customer care` : m.senderName;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3 py-2 shadow-sm ${mine ? 'bg-emerald-800 text-white rounded-br-md' : 'bg-white text-slate-900 border border-slate-200 rounded-bl-md'}`}>
                  <p className={`text-[11px] font-bold ${mine ? 'text-amber-300' : 'text-emerald-800'}`}>{sender}</p>
                  {(m.product || m.order) && (
                    <div className="my-1.5 space-y-1.5">
                      {m.product && <AttachmentCard product={m.product} onOpen={onOpenProduct ? () => onOpenProduct(m.product!) : undefined} />}
                      {m.order && <AttachmentCard order={m.order} />}
                    </div>
                  )}
                  <p className="text-sm whitespace-pre-wrap break-words">{m.text}</p>
                  <p className={`text-[10px] mt-1 flex items-center justify-end gap-1.5 ${mine ? 'text-emerald-200' : 'text-slate-400'}`}>
                    <time dateTime={new Date(m.at).toISOString()} title={new Date(m.at).toLocaleString()}>{clock(m.at)}</time>
                    {mine && <ReceiptMark message={m} conversation={conversation} side={side} />}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <div ref={end} className={side === 'customer' ? 'scroll-mb-48' : ''} />
    </div>
  );
};

/** Message box. The text is kept if sending fails. */
export const Composer: React.FC<{ placeholder: string; onSend: (text: string) => Promise<boolean>; autoFocus?: boolean }> = ({ placeholder, onSend, autoFocus }) => {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const ready = text.trim().length > 0;

  const send = async () => {
    const sending = text;
    if (!sending.trim()) return;
    setText(''); // cleared at once, so a second tap has nothing to send
    box.current?.focus();
    if (!(await onSend(sending))) setText(now => (now.trim() ? `${sending}\n${now}` : sending));
  };

  return (
    <form onSubmit={e => { e.preventDefault(); void send(); }} className="flex items-end gap-2 p-2.5 bg-white border-t border-slate-200">
      <textarea
        ref={box}
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          // Enter sends on a computer; on a phone it makes a new line and the button sends.
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); void send(); }
        }}
        rows={Math.min(5, Math.max(1, text.split('\n').length))}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        className="flex-1 min-w-0 resize-none px-3.5 py-2.5 text-base sm:text-sm rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
      />
      <button type="submit" disabled={!ready} aria-label="Send message" className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white flex items-center justify-center shrink-0">
        <Send className="w-5 h-5" />
      </button>
    </form>
  );
};
