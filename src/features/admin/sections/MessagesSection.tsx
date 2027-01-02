import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail, MessagesSquare, Phone, RotateCcw } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Conversation } from '../../../types';
import { assignConversation, newSupportId, sendAsStaff, setConversationStatus, watchConversation, watchConversationsWith, watchRecentConversations } from '../../../services/support';
import { conversationTitle, INBOX_TABS, inInboxTab, InboxTab, shortWhen, topicLabel } from '../../../utils/support';
import { formatUnits } from '../../../utils/purchaseOptions';
import { formatMoney } from '../../../utils/format';
import { wholesaleUnitOf } from '../../../utils/wholesaleUnits';
import { AlertsCard } from '../../inbox/AlertsCard';
import { AttachmentCard, Composer, MessageThread } from '../../support/MessageThread';
import { OrderGlance } from './OrderChat';
import { CareMember, Presence, useCareTeam } from './useCareTeam';
import { Btn, EmptyState, SearchInput, SectionHeader } from './ui';

const HISTORY_PAGE = 100;
/** A phone number without its country code or leading 0, so 0803… and +234 803… find each other. */
const localDigits = (text: string) => text.replace(/\D/g, '').replace(/^(234|0)/, '');

const EMPTY: Record<InboxTab, [string, string]> = {
  new: ['No new enquiries', 'Enquiries nobody has answered yet appear here straight away.'],
  unread: ['Nothing unread', 'You are up to date.'],
  active: ['No active conversations', 'Every enquiry has been resolved.'],
  replied: ['No replied conversations', 'Conversations waiting for the customer appear here.'],
  resolved: ['No resolved conversations', 'Enquiries you mark as resolved are kept here.'],
};

/**
 * Customer Messages: the customer care inbox. Staff with the "support" permission see every conversation; staff who
 * handle orders see only the ones about an order. The database refuses the rest, and everyone else.
 */
export const MessagesSection: React.FC<{
  /** Opens this conversation, e.g. from an alert. */
  openId?: string | null;
}> = ({ openId = null }) => {
  const { support, supportDesk, staffUser } = useApp();
  const team = useCareTeam();
  const [whose, setWhose] = useState<'all' | 'mine' | 'none'>('all');
  const [tab, setTab] = useState<InboxTab>('active');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(openId);
  useEffect(() => { if (openId) setSelectedId(openId); }, [openId]);

  const q = search.trim().toLowerCase();
  const searching = q.length > 0;
  const needsHistory = tab === 'resolved' || searching;

  // Resolved conversations are loaded only when asked for, or when searching.
  const [history, setHistory] = useState<Conversation[] | null>(null);
  const [historyMax, setHistoryMax] = useState(HISTORY_PAGE);
  const [historyFailed, setHistoryFailed] = useState(false);
  useEffect(() => {
    if (!needsHistory) return;
    setHistoryFailed(false);
    return watchRecentConversations(support.scope, historyMax, setHistory, err => { console.error('Conversation history', err); setHistoryFailed(true); });
  }, [needsHistory, historyMax, support.scope]);

  // A search looks through every conversation, whichever list is open.
  const list = useMemo(() => {
    const source = searching
      ? [...new Map([...(history ?? []), ...support.conversations].map(c => [c.id, c])).values()].sort((a, b) => b.lastAt - a.lastAt)
      : tab === 'resolved' ? history ?? [] : support.conversations;
    const digits = localDigits(q);
    const found = (c: Conversation) =>
      [c.customerName, c.customerPhone, c.customerEmail, c.product?.name, c.order?.orderNumber, c.lastText, c.assignedToName, topicLabel(c.topic)].some(v => v?.toLowerCase().includes(q))
      || (/^[+\d\s()-]+$/.test(q) && digits.length >= 3 && localDigits(c.customerPhone).includes(digits));
    return source.filter(c => (searching ? found(c) : inInboxTab(c, tab))
      && (whose === 'all' || (whose === 'mine' ? c.assignedTo === staffUser?.id : !c.assignedTo)));
  }, [history, support.conversations, tab, q, searching, whose, staffUser?.id]);
  const loading = tab === 'resolved' ? !history && !historyFailed : support.status === 'loading';
  const failed = tab === 'resolved' ? historyFailed : support.status === 'unavailable';

  return (
    <div>
      <div className={selectedId ? 'hidden lg:block' : ''}>
        <SectionHeader title="Customer messages" subtitle={`${support.scope === 'orders' ? 'Chats about orders, payments and delivery.' : 'Live chats from the shop.'} Replies reach the customer in the app straight away.`} />
        {supportDesk.available !== null && (
          <div className="mb-4 p-3 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
            <p className="flex-1 min-w-[200px] text-xs text-slate-600">
              <span className="block text-sm font-bold text-slate-900 flex items-center gap-1.5"><Dot presence={supportDesk.available ? 'online' : 'away'} /> You are {supportDesk.available ? 'online' : 'away'}</span>
              {supportDesk.available ? 'Customers see that customer care is online while this dashboard is open.' : 'Messages still arrive. Customers see "busy" unless a colleague is online.'}
            </p>
            <Btn small tone={supportDesk.available ? 'secondary' : 'primary'} onClick={() => supportDesk.setAvailable(!supportDesk.available)}>{supportDesk.available ? 'Set me as away' : 'I am available'}</Btn>
          </div>
        )}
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
          <div className="mb-3 [&>input]:sm:w-full"><SearchInput value={search} onChange={setSearch} placeholder="Search all chats: name, phone, order…" /></div>
          <select value={whose} onChange={e => setWhose(e.target.value as typeof whose)} aria-label="Whose conversations" className="w-full mb-3 px-3 min-h-[40px] text-xs font-semibold rounded-xl border border-slate-200 bg-white">
            <option value="all">Everyone's conversations</option>
            <option value="mine">Given to me</option>
            <option value="none">Not given to anyone</option>
          </select>
          {searching && <p className="mb-2 text-[11px] text-slate-500">Searching every list, including resolved.</p>}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden lg:max-h-[calc(100vh-17rem)] lg:overflow-y-auto">
            {loading ? <p className="py-8 text-center text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
              : failed ? <p role="alert" className="p-4 text-xs text-rose-700">Customer messages could not be loaded. Check your connection, or ask the owner whether messaging has been switched on in the database.</p>
              : list.length === 0 ? <EmptyState icon={MessagesSquare} title={searching || whose !== 'all' ? 'No match' : EMPTY[tab][0]} text={searching || whose !== 'all' ? undefined : EMPTY[tab][1]} />
              : (
                <ul className="divide-y divide-slate-100">
                  {list.map(c => (
                    <li key={c.id}>
                      <button onClick={() => setSelectedId(c.id)} aria-current={c.id === selectedId} className={`w-full px-3.5 py-3 text-left ${c.id === selectedId ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}>
                        <span className="flex items-center justify-between gap-2">
                          <span className={`text-sm truncate ${c.staffUnread ? 'font-extrabold text-slate-950' : 'font-semibold text-slate-800'}`}>{c.customerName}</span>
                          <span className="text-[10px] text-slate-400 shrink-0" title={new Date(c.lastAt).toLocaleString()}>{shortWhen(c.lastAt)}</span>
                        </span>
                        <span className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-emerald-800 truncate">{conversationTitle(c)}</span>
                          {c.assignedToName && <span className="shrink-0 text-slate-500">{c.assignedTo === staffUser?.id ? 'You' : c.assignedToName}</span>}
                        </span>
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 truncate">{c.lastFrom === 'staff' ? 'Reply: ' : ''}{c.lastText}</span>
                          {c.staffUnread > 0 ? <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums shrink-0" aria-label={`${c.staffUnread} unread`}>{c.staffUnread}</span> : <StatusChip c={c} />}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            {needsHistory && support.scope === 'all' && (history?.length ?? 0) >= historyMax && (
              <button onClick={() => setHistoryMax(n => n + HISTORY_PAGE)} className="w-full min-h-[42px] text-xs font-bold text-emerald-800 border-t border-slate-100">Look further back</button>
            )}
          </div>
        </div>

        {selectedId ? (
          <ConversationPanel key={selectedId} id={selectedId} team={team} onBack={() => setSelectedId(null)} onOpen={setSelectedId} />
        ) : (
          <div className="hidden lg:block bg-white rounded-2xl border border-slate-200 shadow-sm"><EmptyState icon={MessagesSquare} title="Choose a conversation" text="Open one to read it and reply." /></div>
        )}
      </div>
    </div>
  );
};

const PRESENCE_LABEL: Record<Presence, string> = { online: 'online', away: 'away', offline: 'offline' };
const Dot: React.FC<{ presence: Presence }> = ({ presence }) => <span aria-hidden="true" className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${presence === 'online' ? 'bg-green-500' : presence === 'away' ? 'bg-amber-500' : 'bg-slate-400'}`} />;

const StatusChip: React.FC<{ c: Conversation }> = ({ c }) => {
  const [label, tone] = c.status === 'resolved' ? ['Resolved', 'bg-emerald-100 text-emerald-800'] : !c.lastStaffAt ? ['New', 'bg-amber-100 text-amber-900'] : c.lastFrom === 'staff' ? ['Replied', 'bg-sky-100 text-sky-800'] : ['Active', 'bg-slate-100 text-slate-700'];
  return <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${tone}`}>{label}</span>;
};

const ConversationPanel: React.FC<{ id: string; team: CareMember[]; onBack: () => void; onOpen: (id: string) => void }> = ({ id, team, onBack, onOpen }) => {
  const { staffUser, actor, runAction, allProducts, storeProfile, support } = useApp();
  // Watched by itself, so it stays open when it moves between tabs.
  const [c, setC] = useState<Conversation | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => watchConversation(id, setC, err => { console.error('Conversation', err); setFailed(true); }), [id]);

  // The same customer's other conversations.
  const customerId = c?.customerId;
  const [others, setOthers] = useState<Conversation[]>([]);
  useEffect(() => {
    if (!customerId) return;
    return watchConversationsWith(customerId, support.scope, all => setOthers(all.filter(x => x.id !== id)), err => console.error('Customer history', err));
  }, [customerId, id, support.scope]);

  if (failed) return <p role="alert" className="p-5 bg-white rounded-2xl border border-slate-200 text-xs text-rose-700">This conversation could not be opened.</p>;
  if (!c) return <p className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Opening…</p>;

  const product = c.product && allProducts.find(p => p.id === c.product!.id);
  const productNote = !c.product ? undefined
    : !product ? 'No longer in the shop'
    : `${product.needsPrice ? 'No price yet' : `${formatMoney(product.price, storeProfile.currencySymbol)} per ${wholesaleUnitOf(product).toLowerCase()}`} · ${product.active === false ? 'not on sale' : product.inStock && product.stockCount > 0 ? `${formatUnits(product.stockCount)} in stock` : 'out of stock'}`;

  const reply = async (text: string) => {
    if (!actor) return false;
    const messageId = newSupportId();
    return Boolean(await runAction(() => sendAsStaff(actor, c, { messageId, text }, !c.assignedTo).then(() => true)));
  };
  const assign = async (to: string) => {
    if (!staffUser || !actor) return;
    const member = team.find(m => m.id === to) ?? null;
    if (to && !member) return;
    setBusy(true);
    await runAction(() => assignConversation(c, member, actor), member ? `Given to ${member.id === staffUser.id ? 'you' : member.name}` : 'Open to everyone in customer care');
    setBusy(false);
  };
  const setStatus = async (status: Conversation['status']) => {
    if (!actor) return;
    setBusy(true);
    await runAction(() => setConversationStatus(c, status, actor), status === 'resolved' ? 'Marked as resolved' : 'Conversation reopened');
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
        <label className="flex items-center gap-2 text-xs text-slate-700">
          <span className="font-semibold shrink-0">Handled by</span>
          <select value={c.assignedTo ?? ''} disabled={busy} onChange={e => assign(e.target.value)} className="flex-1 min-w-0 px-2.5 min-h-[38px] rounded-xl border border-slate-200 bg-white font-semibold">
            <option value="">Nobody yet</option>
            {c.assignedTo && !team.some(m => m.id === c.assignedTo) && <option value={c.assignedTo}>{c.assignedToName}</option>}
            {team.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === staffUser?.id ? ' (you)' : ''} · {PRESENCE_LABEL[m.presence]}</option>)}
          </select>
        </label>
        {others.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-emerald-800 min-h-[28px] flex items-center">▸ {others.length} other {others.length === 1 ? 'conversation' : 'conversations'} with this customer</summary>
            <ul className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {others.map(o => (
                <li key={o.id}>
                  <button type="button" onClick={() => onOpen(o.id)} className="w-full px-3 py-2 text-left hover:bg-slate-50">
                    <span className="flex justify-between gap-2"><span className="font-semibold truncate">{conversationTitle(o)}</span><span className="text-slate-500 shrink-0">{shortWhen(o.lastAt)}</span></span>
                    <span className="flex justify-between gap-2 text-slate-500"><span className="truncate">{o.lastText}</span><StatusChip c={o} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {c.product && <AttachmentCard product={c.product} note={productNote} />}
        {c.order && <OrderGlance order={c.order} />}
      </header>
      <div className="flex-1 overflow-y-auto bg-slate-100"><MessageThread conversation={c} side="staff" /></div>
      <div className="shrink-0"><Composer placeholder={c.status === 'resolved' ? 'Reply to reopen this conversation' : 'Type your reply'} onSend={reply} /></div>
    </section>
  );
};
