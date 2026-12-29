import React, { useState } from 'react';
import {
  ArrowLeft, Bell, BellRing, CheckCheck, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Clock3, Loader2, LucideIcon, Megaphone, PackageCheck,
  MessageCircle, ReceiptText, RotateCcw, Settings, Truck, Wallet, XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ProductImage } from '../../components/ProductImage';
import { InboxChannel, InboxItem, NoticeKind, SupportProductRef } from '../../types';
import { announcementLabel } from '../../utils/notices';
import { AlertsCard } from './AlertsCard';
import { AlertSettings } from './AlertSettings';

const fullWhen = (at: number) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const COPY: Record<InboxChannel, { title: string; intro: string; icon: LucideIcon; empty: string; emptyText: string; signIn: string }> = {
  announcements: {
    title: 'Announcements', intro: 'New products, promotions, price changes and news from Seylat Enterprises.', icon: Megaphone,
    empty: 'No announcements yet', emptyText: 'News and offers will appear here.', signIn: 'Log in to read announcements from Seylat Enterprises.',
  },
  notifications: {
    title: 'Notifications', intro: 'Updates about your orders, payments, deliveries and chats.', icon: Bell,
    empty: 'No notifications yet', emptyText: 'When you place an order, every update appears here.', signIn: 'Log in to see updates about your orders.',
  },
};

/** The frame both inboxes share: sign-in, loading and error states, heading, "mark all as read" and history. */
const InboxPage: React.FC<{ channel: InboxChannel; children: (items: InboxItem[]) => React.ReactNode; top?: React.ReactNode }> = ({ channel, children, top }) => {
  const { authReady, currentUser, openAuth, inbox, setActiveTab } = useApp();
  const copy = COPY[channel];
  const Icon = copy.icon;
  const items = inbox[channel];
  const unread = channel === 'announcements' ? inbox.unreadAnnouncements : inbox.unreadNotifications;

  if (!authReady) return <Box><Loader2 className="w-5 h-5 animate-spin mx-auto text-emerald-700" /></Box>;
  if (!currentUser) {
    return (
      <Box>
        <Icon className="w-10 h-10 mx-auto text-emerald-700" />
        <h1 className="mt-3 text-lg font-bold text-slate-900 font-display">{copy.title}</h1>
        <p className="text-xs text-slate-500 mt-1">{copy.signIn}</p>
        <button onClick={() => openAuth('login')} className="mt-5 w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl">Log In</button>
      </Box>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
      <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-800 to-emerald-950 text-white shadow-lg">
        <button onClick={() => setActiveTab('account')} className="text-xs text-emerald-200 font-semibold flex items-center gap-1 min-h-[32px] -mt-2"><ArrowLeft className="w-4 h-4" /> Profile</button>
        <h1 className="text-xl font-bold font-display flex items-center gap-2">
          <Icon className="w-5 h-5 text-amber-300" /> {copy.title}
          {unread > 0 && <span className="text-[11px] font-extrabold bg-amber-400 text-emerald-950 rounded-full px-2 py-0.5 tabular-nums">{unread} new</span>}
        </h1>
        <p className="text-xs text-emerald-100/90 mt-1">{copy.intro}</p>
        {unread > 0 && (
          <button onClick={() => inbox.markRead(items)} className="mt-3 px-3.5 min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5">
            <CheckCheck className="w-4 h-4" /> Mark all as read
          </button>
        )}
      </div>
      {top}
      {inbox.status === 'loading' ? (
        <p className="py-10 text-center text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Loading…</p>
      ) : inbox.status === 'unavailable' ? (
        <div role="alert" className="p-6 text-center bg-white rounded-2xl border border-slate-200">
          <p className="text-sm font-bold text-slate-800">{copy.title} could not be loaded</p>
          <p className="text-xs text-slate-500 mt-1">Please check your connection and try again shortly.</p>
        </div>
      ) : items.length === 0 ? (
        <div className="py-10 px-4 text-center bg-white rounded-2xl border border-slate-200 shadow-sm">
          <Icon className="w-9 h-9 mx-auto text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-700">{copy.empty}</p>
          <p className="text-xs text-slate-500 mt-1">{copy.emptyText}</p>
        </div>
      ) : children(items)}
      {inbox.status === 'ready' && inbox.hasMore[channel] && (
        <button onClick={inbox.showMore} className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-bold text-emerald-800">Show older</button>
      )}
    </div>
  );
};

const Box: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-4 py-12"><div className="max-w-sm mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center">{children}</div></div>
);

const UnreadDot = () => <span className="w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-amber-100 shrink-0" role="img" aria-label="Unread" />;

export const AnnouncementsView: React.FC = () => {
  const { inbox, allProducts, setActiveTab, setSelectedProduct, showToast } = useApp();
  const [open, setOpen] = useState<string | null>(null);

  const openProduct = (ref: SupportProductRef) => {
    const product = allProducts.find(p => p.id === ref.id);
    if (!product || product.active === false) return showToast(`${ref.name} is no longer in the shop.`, 'info');
    setActiveTab('shop');
    setSelectedProduct(product);
  };

  return (
    <InboxPage channel="announcements">
      {items => (
        <ul className="space-y-3">
          {items.map(a => {
            const expanded = open === a.id;
            return (
              <li key={a.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${a.read ? 'border-slate-200' : 'border-amber-300'}`}>
                <button
                  onClick={() => { setOpen(expanded ? null : a.id); if (!a.read) inbox.markRead([a]); }}
                  aria-expanded={expanded}
                  className="w-full p-4 text-left flex items-start gap-3 hover:bg-emerald-50/40"
                >
                  {a.products?.[0] && !expanded && <span className="w-14 h-14 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0"><ProductImage src={a.products[0].imageUrl} alt="" className="w-full h-full object-cover" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">{announcementLabel(a.kind)}</span>
                      {!a.read && <UnreadDot />}
                    </span>
                    <span className={`block mt-1.5 text-sm break-words ${a.read ? 'font-bold text-slate-800' : 'font-extrabold text-slate-950'}`}>{a.title}</span>
                    {!expanded && <span className="block mt-0.5 text-xs text-slate-600 line-clamp-2 break-words">{a.body}</span>}
                    <time dateTime={new Date(a.at).toISOString()} className="block mt-1.5 text-[11px] text-slate-500">{fullWhen(a.at)}</time>
                  </span>
                  <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 mt-1 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                </button>
                {expanded && (
                  <div className="px-4 pb-4 space-y-3">
                    <p className="text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">{a.body}</p>
                    {a.products && (
                      <div className="grid grid-cols-2 gap-2.5">
                        {a.products.map(p => (
                          <button key={p.id} onClick={() => openProduct(p)} className="text-left rounded-xl border border-slate-200 overflow-hidden hover:border-emerald-400">
                            <span className="block aspect-square bg-slate-100"><ProductImage src={p.imageUrl} alt="" className="w-full h-full object-cover" /></span>
                            <span className="block p-2 text-xs font-bold text-slate-900 line-clamp-2">{p.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </InboxPage>
  );
};

const LOOK: Record<NoticeKind, [LucideIcon, string]> = {
  order_placed: [ReceiptText, 'bg-emerald-100 text-emerald-800'],
  awaiting_payment: [Wallet, 'bg-amber-100 text-amber-900'],
  payment_confirmed: [CheckCircle2, 'bg-emerald-100 text-emerald-800'],
  payment_partial: [Wallet, 'bg-amber-100 text-amber-900'],
  payment_rejected: [CircleAlert, 'bg-rose-100 text-rose-700'],
  payment_refunded: [RotateCcw, 'bg-slate-100 text-slate-700'],
  processing: [Clock3, 'bg-emerald-100 text-emerald-800'],
  ready: [PackageCheck, 'bg-emerald-100 text-emerald-800'],
  out_for_delivery: [Truck, 'bg-amber-100 text-amber-900'],
  delivered: [CheckCircle2, 'bg-emerald-100 text-emerald-800'],
  cancelled: [XCircle, 'bg-rose-100 text-rose-700'],
  cancel_declined: [ReceiptText, 'bg-amber-100 text-amber-900'],
  order_updated: [ReceiptText, 'bg-amber-100 text-amber-900'],
  support_reply: [MessageCircle, 'bg-emerald-100 text-emerald-800'],
  custom: [BellRing, 'bg-amber-100 text-amber-900'],
};

export const NotificationsView: React.FC = () => {
  const { inbox, setActiveOrderId, setActiveTab, openSupport } = useApp();
  const [settings, setSettings] = useState(false);
  const top = (
    <div className="space-y-3">
      {settings ? <AlertSettings /> : <AlertsCard about="your orders, payments, announcements and replies" />}
      <button onClick={() => setSettings(s => !s)} aria-expanded={settings} className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white text-xs font-bold text-emerald-900 flex items-center justify-center gap-2">
        <Settings className="w-4 h-4" /> {settings ? 'Close settings' : 'Sound & alert settings'}
      </button>
    </div>
  );
  return (
    <InboxPage channel="notifications" top={top}>
      {items => (
        <ul className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden divide-y divide-slate-100">
          {items.map(n => {
            const [Icon, tone] = LOOK[n.kind as NoticeKind] ?? LOOK.custom;
            return (
              <li key={n.id} className={n.read ? '' : 'bg-amber-50/60'}>
                <button
                  onClick={() => {
                    if (!n.read) inbox.markRead([n]);
                    if (n.conversationId) openSupport({ conversationId: n.conversationId });
                    else if (n.orderId) { setActiveOrderId(n.orderId); setActiveTab('tracking'); }
                  }}
                  className="w-full p-4 flex items-start gap-3 text-left hover:bg-emerald-50/50"
                >
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tone}`}><Icon className="w-[18px] h-[18px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={`text-sm break-words min-w-0 ${n.read ? 'font-semibold text-slate-800' : 'font-extrabold text-slate-950'}`}>{n.title}</span>
                      {!n.read && <UnreadDot />}
                    </span>
                    <span className="block mt-0.5 text-xs text-slate-600 whitespace-pre-wrap break-words">{n.body}</span>
                    <time dateTime={new Date(n.at).toISOString()} className="block mt-1 text-[11px] text-slate-500">{fullWhen(n.at)}</time>
                  </span>
                  {(n.orderId || n.conversationId) && <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-2.5" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </InboxPage>
  );
};
