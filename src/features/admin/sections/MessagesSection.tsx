import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail, MessagesSquare, Phone, RotateCcw } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Conversation } from '../../../types';
import { newSupportId, sendAsStaff, setConversationStatus, watchConversation, watchRecentConversations } from '../../../services/support';
import { conversationTitle, INBOX_TABS, inInboxTab, InboxTab, shortWhen, topicLabel } from '../../../utils/support';
import { formatUnits } from '../../../utils/purchaseOptions';
import { formatMoney } from '../../../utils/format';
import { wholesaleUnitOf } from '../../../utils/wholesaleUnits';
import { AlertsCard } from '../../inbox/AlertsCard';
import { AttachmentCard, Composer, MessageThread } from '../../support/MessageThread';
import { Btn, EmptyState, SearchInput, SectionHeader } from './ui';

const HISTORY_PAGE = 100;

const EMPTY: Record<InboxTab, [string, string]> = {
  new: ['No new enquiries', 'Enquiries nobody has answered yet appear here straight away.'],
  unread: ['Nothing unread', 'You are up to date.'],
  active: ['No active conversations', 'Every enquiry has been resolved.'],
  replied: ['No replied conversations', 'Conversations waiting for the customer appear here.'],
  resolved: ['No resolved conversations', 'Enquiries you mark as resolved are kept here.'],
};

/**
 * Customer Messages: the customer care inbox. Only the owner and staff with the "support" permission can open
 * it, and the database refuses these conversations to everyone else.
 */
export const MessagesSection: React.FC = () => {
  const { support } = useApp();
  const [tab, setTab] = useState<InboxTab>('active');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Resolved conversations are loaded only when asked for.
  const [history, setHistory] = useState<Conversation[] | null>(null);
  const [historyMax, setHistoryMax] = useState(HISTORY_PAGE);
  const [historyFailed, setHistoryFailed] = useState(false);
  useEffect(() => {
    if (tab !== 'resolved') return;
    setHistoryFailed(false);
    return watchRecentConversations(historyMax, setHistory, err => { console.error('Conversation history', err); setHistoryFailed(true); });
  }, [tab, historyMax]);

  const source = tab === 'resolved' ? history ?? [] : support.conversations;
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return source.filter(c => inInboxTab(c, tab)
      && (!q || [c.customerName, c.customerPhone, c.customerEmail, c.product?.name, c.order?.orderNumber, c.lastText].some(v => v?.toLowerCase().includes(q))));
  }, [source, tab, search]);
  const loading = tab === 'resolved' ? !history && !historyFailed : support.status === 'loading';
  const failed = tab === 'resolved' ? historyFailed : support.status === 'unavailable';

  return (
    <div>
      <div className={selectedId ? 'hidden lg:block' : ''}>
        <SectionHeader title="Customer messages" subtitle="Enquiries from the shop. Replies reach the customer in the app. This list updates by itself." />
        <div className="mb-4 empty:hidden"><AlertsCard invite about="new customer messages" /></div>
      </div>
      <div className="grid lg:grid-cols-[340px_1fr] gap-4 items-start">
        <div className={selectedId ? 'hidden lg:block' : ''}>
          <div role="tablist" aria-label="Conversations" className="flex flex-wrap gap-1 mb-3">
            {INBOX_TABS.map(t => {
              const count = t.id === 'resolved' ? 0 : support.conversations.filter(c => inInboxTab(c, t.id)).length;
              return (
                <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={`px-3 min-h-[38px] rounded-xl text-xs font-bold flex items-center gap-1.5 ${tab === t.id ? 'bg-emerald-800 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}>
                  {t.label}
                  {count > 0 && <span className={`text-[10px] rounded-full px-1.5 tabular-nums ${t.id === 'new' || t.id === 'unread' ? 'bg-amber-400 text-amber-950' : tab === t.id ? 'bg-white/20' : 'bg-slate-100'}`}>{count}</span>}
                </button>
              );
            })}
          </div>
          <div className="mb-3 [&>input]:sm:w-full"><SearchInput value={search} onChange={setSearch} placeholder="Search customer, product or message" /></div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden lg:max-h-[calc(100vh-17rem)] lg:overflow-y-auto">
            {loading ? <p className="py-8 text-center text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
              : failed ? <p role="alert" className="p-4 text-xs text-rose-700">Customer messages could not be loaded. Check your connection, or ask the owner whether messaging has been switched on in the database.</p>
              : list.length === 0 ? <EmptyState icon={MessagesSquare} title={search ? 'No match' : EMPTY[tab][0]} text={search ? undefined : EMPTY[tab][1]} />
              : (
                <ul className="divide-y divide-slate-100">
                  {list.map(c => (
                    <li key={c.id}>
                      <button onClick={() => setSelectedId(c.id)} aria-current={c.id === selectedId} className={`w-full px-3.5 py-3 text-left ${c.id === selectedId ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}>
                        <span className="flex items-center justify-between gap-2">
                          <span className={`text-sm truncate ${c.staffUnread ? 'font-extrabold text-slate-950' : 'font-semibold text-slate-800'}`}>{c.customerName}</span>
                          <span className="text-[10px] text-slate-400 shrink-0" title={new Date(c.lastAt).toLocaleString()}>{shortWhen(c.lastAt)}</span>
                        </span>
                        <span className="block text-[11px] font-semibold text-emerald-800 truncate">{conversationTitle(c)}</span>
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 truncate">{c.lastFrom === 'staff' ? 'Customer care: ' : ''}{c.lastText}</span>
                          {c.staffUnread > 0 ? <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums shrink-0" aria-label={`${c.staffUnread} unread`}>{c.staffUnread}</span> : <StatusChip c={c} />}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            {tab === 'resolved' && (history?.length ?? 0) >= historyMax && (
              <button onClick={() => setHistoryMax(n => n + HISTORY_PAGE)} className="w-full min-h-[42px] text-xs font-bold text-emerald-800 border-t border-slate-100">Look further back</button>
            )}
          </div>
        </div>

        {selectedId ? (
          <ConversationPanel key={selectedId} id={selectedId} onBack={() => setSelectedId(null)} />
        ) : (
          <div className="hidden lg:block bg-white rounded-2xl border border-slate-200 shadow-sm"><EmptyState icon={MessagesSquare} title="Choose a conversation" text="Open one to read it and reply." /></div>
        )}
      </div>
    </div>
  );
};

const StatusChip: React.FC<{ c: Conversation }> = ({ c }) => {
  const [label, tone] = c.status === 'resolved' ? ['Resolved', 'bg-emerald-100 text-emerald-800'] : !c.lastStaffAt ? ['New', 'bg-amber-100 text-amber-900'] : c.lastFrom === 'staff' ? ['Replied', 'bg-sky-100 text-sky-800'] : ['Active', 'bg-slate-100 text-slate-700'];
  return <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${tone}`}>{label}</span>;
};

const ConversationPanel: React.FC<{ id: string; onBack: () => void }> = ({ id, onBack }) => {
  const { staffUser, runAction, allProducts, storeProfile } = useApp();
  // Watched by itself, so it stays open when it moves between tabs.
  const [c, setC] = useState<Conversation | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => watchConversation(id, setC, err => { console.error('Conversation', err); setFailed(true); }), [id]);

  if (failed) return <p role="alert" className="p-5 bg-white rounded-2xl border border-slate-200 text-xs text-rose-700">This conversation could not be opened.</p>;
  if (!c) return <p className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Opening…</p>;

  const product = c.product && allProducts.find(p => p.id === c.product!.id);
  const productNote = !c.product ? undefined
    : !product ? 'No longer in the shop'
    : `${product.needsPrice ? 'No price yet' : `${formatMoney(product.price, storeProfile.currencySymbol)} per ${wholesaleUnitOf(product).toLowerCase()}`} · ${product.active === false ? 'not on sale' : product.inStock && product.stockCount > 0 ? `${formatUnits(product.stockCount)} in stock` : 'out of stock'}`;

  const reply = async (text: string) => {
    if (!staffUser) return false;
    const messageId = newSupportId();
    return Boolean(await runAction(() => sendAsStaff(staffUser, c.id, { messageId, text }).then(() => true)));
  };
  const setStatus = async (status: Conversation['status']) => {
    if (!staffUser) return;
    setBusy(true);
    await runAction(() => setConversationStatus(c.id, status, staffUser.id), status === 'resolved' ? 'Marked as resolved' : 'Conversation reopened');
    setBusy(false);
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[calc(100dvh-7.5rem)] lg:h-[calc(100vh-9rem)] min-h-[420px]" aria-label={`Conversation with ${c.customerName}`}>
      <header className="p-3 border-b border-slate-200 space-y-2 shrink-0">
        <div className="flex items-start gap-1">
          <button onClick={onBack} aria-label="Back to conversations" className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center text-slate-700"><ArrowLeft className="w-5 h-5" /></button>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><span className="truncate">{c.customerName}</span> <StatusChip c={c} /></h2>
            <div className="flex flex-wrap gap-x-3 text-[11px] text-slate-600">
              {c.customerPhone && <a href={`tel:${c.customerPhone}`} className="flex items-center gap-1 hover:underline"><Phone className="w-3 h-3" /> {c.customerPhone}</a>}
              {c.customerEmail ? <a href={`mailto:${c.customerEmail}`} className="flex items-center gap-1 hover:underline break-all"><Mail className="w-3 h-3" /> {c.customerEmail}</a> : <span className="text-slate-400">No email</span>}
            </div>
            <p className="text-[11px] text-slate-500">{topicLabel(c.topic)} · started {new Date(c.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
          </div>
          {c.status === 'resolved'
            ? <Btn small disabled={busy} onClick={() => setStatus('open')}><RotateCcw className="w-3.5 h-3.5" /> Reopen</Btn>
            : <Btn small tone="primary" disabled={busy} onClick={() => setStatus('resolved')}><CheckCircle2 className="w-3.5 h-3.5" /> Resolve</Btn>}
        </div>
        {c.product && <AttachmentCard product={c.product} note={productNote} />}
        {c.order && <AttachmentCard order={c.order} />}
      </header>
      <div className="flex-1 overflow-y-auto bg-slate-100"><MessageThread conversation={c} side="staff" /></div>
      <div className="shrink-0"><Composer placeholder={c.status === 'resolved' ? 'Reply to reopen this conversation' : 'Type your reply'} onSend={reply} /></div>
    </section>
  );
};
