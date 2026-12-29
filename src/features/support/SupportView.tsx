import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Headset, Loader2, MessageCirclePlus, MessagesSquare, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Conversation, SupportOrderRef, SupportProductRef, SupportTopic } from '../../types';
import { MAX_MESSAGE_LENGTH, newSupportId, orderRef, sendAsCustomer, startConversation } from '../../services/support';
import { conversationTitle, enquiryStatus, shortWhen, SUPPORT_TOPICS } from '../../utils/support';
import { DeskState, useDeskState } from '../../context/useSupportDesk';
import { DESK_TEXT, DeskStatus } from './DeskStatus';
import { AttachmentCard, Composer, MessageThread } from './MessageThread';

type Screen = { kind: 'list' } | { kind: 'new'; topic: SupportTopic; product?: SupportProductRef; order?: SupportOrderRef } | { kind: 'thread'; id: string };

/** Chat with us: the customer's conversations with customer care, and new enquiries. */
export const SupportView: React.FC = () => {
  const { currentUser, authReady, openAuth, support, supportTarget, openSupport, setActiveTab } = useApp();
  const [screen, setScreen] = useState<Screen>({ kind: 'list' });
  const desk = useDeskState();

  // "Ask about this product / order": continue the open conversation about it, or start a new one with it attached.
  useEffect(() => {
    if (!supportTarget || !currentUser || support.status === 'loading') return;
    const { product, order, conversationId } = supportTarget;
    if (conversationId) {
      if (support.conversations.some(c => c.id === conversationId)) setScreen({ kind: 'thread', id: conversationId });
      openSupport(null);
      return;
    }
    const existing = support.conversations.find(c => c.status === 'open' && (product ? c.product?.id === product.id : order ? c.order?.id === order.id : false));
    setScreen(existing ? { kind: 'thread', id: existing.id } : { kind: 'new', topic: product ? 'product' : 'order', product, order });
    openSupport(null);
  }, [supportTarget, currentUser, support.status, support.conversations, openSupport]);

  if (!authReady) return <Centered><Loader2 className="w-5 h-5 animate-spin mx-auto text-emerald-700" /></Centered>;

  if (!currentUser) {
    return (
      <Centered>
        <Headset className="w-10 h-10 mx-auto text-emerald-700" />
        <h1 className="mt-3 text-lg font-bold text-slate-900 font-display">Chat with us</h1>
        <DeskStatus state={desk} className="mt-1 text-xs text-slate-700" />
        <p className="text-sm text-slate-600 mt-2">Log in to chat with our staff. Your messages and their replies are kept in your account.</p>
        {supportTarget?.product && <div className="mt-4"><AttachmentCard product={supportTarget.product} /></div>}
        <button onClick={() => openAuth('login')} className="mt-5 w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl">Log In</button>
        <button onClick={() => openAuth('register')} className="mt-2 w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm rounded-xl">Create Account</button>
      </Centered>
    );
  }

  if (support.status === 'loading') return <Centered><p className="text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Loading your messages…</p></Centered>;
  if (support.status === 'unavailable') {
    return (
      <Centered>
        <Headset className="w-10 h-10 mx-auto text-slate-300" />
        <p className="mt-3 text-sm font-bold text-slate-800">Messages are not available right now</p>
        <p className="text-xs text-slate-500 mt-1">Please check your connection and try again shortly.</p>
      </Centered>
    );
  }

  if (screen.kind === 'thread') {
    const conversation = support.conversations.find(c => c.id === screen.id);
    return conversation
      ? <Thread conversation={conversation} desk={desk} onBack={() => setScreen({ kind: 'list' })} />
      : <Centered><Loader2 className="w-5 h-5 animate-spin mx-auto text-emerald-700" /></Centered>;
  }

  if (screen.kind === 'new') {
    return <NewEnquiry start={screen} desk={desk} onBack={() => setScreen({ kind: 'list' })} onSent={id => setScreen({ kind: 'thread', id })} />;
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
      <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-800 to-emerald-950 text-white shadow-lg">
        <button onClick={() => setActiveTab('account')} className="text-xs text-emerald-200 font-semibold flex items-center gap-1 min-h-[32px] -mt-2"><ArrowLeft className="w-4 h-4" /> Profile</button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-bold font-display">Chat with us</h1>
          <DeskStatus state={desk} className="text-xs bg-white/15 rounded-full px-2.5 py-1" />
        </div>
        <p className="text-sm text-emerald-50 mt-1.5">{DESK_TEXT[desk]}</p>
        <button onClick={() => setScreen({ kind: 'new', topic: 'product' })} className="mt-4 px-4 min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 text-sm font-extrabold flex items-center gap-2">
          <MessageCirclePlus className="w-5 h-5" /> Start a new chat
        </button>
      </div>

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <h2 className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-100">Your conversations</h2>
        {support.conversations.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <MessagesSquare className="w-9 h-9 mx-auto text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">No messages yet</p>
            <p className="text-xs text-slate-500 mt-1">Start a chat and our staff will reply here.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {support.conversations.map(c => (
              <li key={c.id}>
                <button onClick={() => setScreen({ kind: 'thread', id: c.id })} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-emerald-50/50">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={`text-sm truncate ${c.customerUnread ? 'font-extrabold text-slate-950' : 'font-semibold text-slate-800'}`}>{conversationTitle(c)}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">{shortWhen(c.lastAt)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2 mt-0.5">
                      <span className={`text-xs truncate ${c.customerUnread ? 'font-semibold text-slate-700' : 'text-slate-500'}`}>{c.lastFrom === 'customer' ? 'You: ' : `${c.assignedToName ?? 'Customer care'}: `}{c.lastText}</span>
                      {c.customerUnread > 0 ? (
                        <span className="text-[10px] font-extrabold bg-amber-400 text-emerald-950 rounded-full min-w-[18px] text-center px-1 py-0.5 tabular-nums shrink-0" aria-label={`${c.customerUnread} unread`}>{c.customerUnread}</span>
                      ) : c.status === 'resolved' ? <ResolvedChip /> : null}
                    </span>
                    {c.status !== 'resolved' && <span className={`block mt-1 text-[11px] font-bold ${c.lastFrom === 'staff' ? 'text-emerald-700' : 'text-slate-500'}`}>{enquiryStatus(c)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

const Centered: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-4 py-12"><div className="max-w-sm mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center">{children}</div></div>
);

const QUICK_QUESTIONS = ['Is this available now?', 'Can I get a better price if I buy more?', 'How much is delivery to my area?'];

const ResolvedChip = () => <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-0.5 shrink-0"><CheckCircle2 className="w-3 h-3" /> Resolved</span>;

const NewEnquiry: React.FC<{ start: Extract<Screen, { kind: 'new' }>; desk: DeskState; onBack: () => void; onSent: (id: string) => void }> = ({ start, desk, onBack, onSent }) => {
  const { currentUser, orders, runAction } = useApp();
  const [topic, setTopic] = useState<SupportTopic>(start.topic);
  const [product, setProduct] = useState(start.product);
  const [order, setOrder] = useState(start.order);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // The same ids are used if sending has to be tried again, so the enquiry can only be created once.
  const ids = useRef({ conversation: newSupportId(), message: newSupportId() });
  const sending = useRef(false);
  const aboutOrder = topic === 'order' || topic === 'payment' || topic === 'delivery';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !text.trim() || sending.current) return;
    sending.current = true;
    setBusy(true);
    const { conversation, message } = ids.current;
    const ok = await runAction(
      () => startConversation(currentUser, conversation, topic, { messageId: message, text, product, order: aboutOrder ? order : undefined }).then(() => true),
      'Message sent. Our staff will reply here.'
    );
    sending.current = false;
    setBusy(false);
    if (ok) onSent(conversation);
  };

  return (
    <form onSubmit={submit} className="max-w-2xl mx-auto px-4 py-5 space-y-4">
      <div className="flex items-center gap-1">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="min-h-[44px] min-w-[44px] -ml-3 flex items-center justify-center text-slate-700"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="text-lg font-bold text-slate-900 font-display">{product ? 'Ask about this product' : 'New chat'}</h1>
        <DeskStatus state={desk} className="ml-auto text-xs text-slate-700" />
      </div>
      {product && <AttachmentCard product={product} onRemove={() => setProduct(undefined)} />}
      <fieldset>
        <legend className="text-xs font-bold text-slate-700 mb-2">What is it about?</legend>
        <div className="flex flex-wrap gap-2">
          {SUPPORT_TOPICS.map(t => (
            <button key={t.id} type="button" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}
              className={`px-3 min-h-[38px] rounded-xl text-xs font-bold border ${topic === t.id ? 'bg-emerald-800 border-emerald-800 text-white' : 'bg-white border-slate-200 text-slate-700'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>
      {aboutOrder && orders.length > 0 && (
        <label className="block">
          <span className="block text-xs font-bold text-slate-700 mb-1">Which order? (optional)</span>
          <select value={order?.id ?? ''} onChange={e => { const o = orders.find(x => x.id === e.target.value); setOrder(o && orderRef(o)); }} className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white">
            <option value="">No particular order</option>
            {orders.map(o => <option key={o.id} value={o.id}>{o.orderNumber} · {new Date(o.createdAt).toLocaleDateString()}</option>)}
          </select>
        </label>
      )}
      {product && !text && (
        <div>
          <p className="text-xs font-bold text-slate-700 mb-2">Tap a question, or write your own below</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_QUESTIONS.map(q => (
              <button key={q} type="button" onClick={() => setText(q)} className="px-3 min-h-[40px] rounded-xl text-xs font-semibold border border-amber-300 bg-amber-50 text-emerald-950 text-left">{q}</button>
            ))}
          </div>
        </div>
      )}
      <label className="block">
        <span className="block text-xs font-bold text-slate-700 mb-1">Your message</span>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={5} maxLength={MAX_MESSAGE_LENGTH} autoFocus
          placeholder={product ? 'e.g. Is this available? What sizes do you have?' : 'Tell us how we can help…'}
          className="w-full p-3 text-base sm:text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
      </label>
      <button type="submit" disabled={busy || !text.trim()} className="w-full min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-sm font-bold flex items-center justify-center gap-2">
        {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : <><Send className="w-4 h-4" /> Send message</>}
      </button>
    </form>
  );
};

const Thread: React.FC<{ conversation: Conversation; desk: DeskState; onBack: () => void }> = ({ conversation: c, desk, onBack }) => {
  const { currentUser, runAction, viewMode, allProducts, setActiveTab, setSelectedProduct } = useApp();
  const send = async (text: string) => {
    if (!currentUser) return false;
    const messageId = newSupportId();
    return Boolean(await runAction(() => sendAsCustomer(currentUser, c.id, { messageId, text }).then(() => true)));
  };
  return (
    <div className={`max-w-2xl mx-auto flex flex-col bg-slate-100 ${viewMode === 'mobile-frame' ? 'min-h-[34rem]' : 'min-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] md:min-h-[calc(100dvh-4rem)]'}`}>
      <div className="sticky top-14 sm:top-16 z-20 bg-white border-b border-slate-200 px-2 py-1.5 flex items-center gap-1">
        <button onClick={onBack} aria-label="Back to conversations" className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-700"><ArrowLeft className="w-5 h-5" /></button>
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-bold text-slate-900 truncate">{conversationTitle(c)}</h1>
          <p className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2">
            <span>{c.assignedToName ? `${c.assignedToName} is helping you` : 'Seylat customer care'}</span>
            <DeskStatus state={desk} />
          </p>
        </div>
        {c.status === 'resolved' && <ResolvedChip />}
      </div>
      <div className="flex-1">
        <MessageThread conversation={c} side="customer" onOpenProduct={p => {
          const product = allProducts.find(x => x.id === p.id);
          if (product) { setActiveTab('shop'); setSelectedProduct(product); }
        }} />
      </div>
      <div className={`sticky z-20 ${viewMode === 'mobile-frame' ? 'bottom-[5.25rem]' : 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-0'}`}>
        {c.status === 'open' && c.lastFrom === 'customer' && (desk === 'offline' || desk === 'unavailable') && <p className="px-3 py-2 text-xs text-center text-amber-950 bg-amber-50 border-t border-amber-200">{desk === 'offline' ? 'Nobody is online right now. We have your message and will reply here.' : 'Our staff are busy. We have your message and will reply soon.'}</p>}
        {c.status === 'resolved' && <p className="px-3 py-2 text-[11px] text-center text-emerald-900 bg-emerald-50 border-t border-emerald-100">This enquiry was marked as resolved. Send a message to open it again.</p>}
        <Composer placeholder="Type a message" onSend={send} />
      </div>
    </div>
  );
};
