import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Loader2, Megaphone, Search, Send, Users, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { AnnouncementKind, InboxChannel, SentMessage, SupportProductRef } from '../../../types';
import { newMessageId, sendToCustomers, watchSent } from '../../../services/inbox';
import { recordAlone } from '../../../services/activity';
import { productRef } from '../../../services/support';
import { ProductImage } from '../../../components/ProductImage';
import { ANNOUNCEMENT_KINDS, announcementLabel, MAX_BODY, MAX_PRODUCTS, MAX_RECIPIENTS, MAX_TITLE } from '../../../utils/notices';
import { useCustomers } from './useAdminData';
import { Btn, Card, EmptyState, Modal, SectionHeader } from './ui';

const PAGE = 100;
const when = (at: number) => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const audienceText = (m: Pick<SentMessage, 'audience' | 'recipientNames'>) =>
  m.audience === 'all' ? 'All customers' : m.recipientNames!.length === 1 ? m.recipientNames![0] : `${m.recipientNames!.length} chosen customers`;

const COPY: Record<InboxChannel, { title: string; subtitle: string; one: string; titleHint: string; bodyHint: string; empty: string }> = {
  announcements: {
    title: 'Announcements', subtitle: 'News for your customers: new products, promotions, discounts, price changes and business updates.', one: 'announcement',
    titleHint: 'e.g. New stock has arrived', bodyHint: 'Write your announcement…', empty: 'No announcements sent yet',
  },
  notifications: {
    title: 'Customer Notifications', subtitle: 'Send a notification yourself. Order and payment notifications are sent to the customer automatically.', one: 'notification',
    titleHint: 'e.g. We are closed on Monday', bodyHint: 'Write your notification…', empty: 'No notifications sent by staff yet',
  },
};

/**
 * Sending to customers, and the history of what was sent. The owner and staff with the "announcements"
 * permission only; the database refuses everyone else.
 */
export const OutboxSection: React.FC<{ channel: InboxChannel }> = ({ channel }) => {
  const copy = COPY[channel];
  const [sent, setSent] = useState<SentMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [max, setMax] = useState(PAGE);
  const [open, setOpen] = useState<SentMessage | null>(null);
  useEffect(() => {
    setFailed(false);
    return watchSent(max, setSent, err => { console.error('Sent messages', err); setFailed(true); });
  }, [max]);
  const list = (sent ?? []).filter(m => m.channel === channel);

  return (
    <div>
      <SectionHeader title={copy.title} subtitle={copy.subtitle} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
        <Composer channel={channel} />
        <Card title={`Sent ${copy.title.toLowerCase().replace('customer ', '')}`} icon={channel === 'announcements' ? Megaphone : BellRing}>
          {failed ? <p role="alert" className="text-xs text-rose-700">The history could not be loaded. Check your connection, or ask the owner whether this has been switched on in the database.</p>
            : !sent ? <p className="py-6 text-center text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
            : list.length === 0 ? <EmptyState icon={channel === 'announcements' ? Megaphone : BellRing} title={copy.empty} text="Everything you send is kept here with its date and time." />
            : (
              <ul className="divide-y divide-slate-100 -my-2">
                {list.map(m => (
                  <li key={m.id}>
                    <button onClick={() => setOpen(m)} className="w-full py-3 px-1 flex gap-3 text-left hover:bg-slate-50 rounded-lg">
                      {m.products?.[0] && <span className="w-12 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0"><ProductImage src={m.products[0].imageUrl} alt="" className="w-full h-full object-cover" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-slate-900 truncate">{m.title}</span>
                        <span className="block text-xs text-slate-500 truncate">{m.body}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                          <span className="font-bold text-emerald-800 bg-emerald-50 rounded-full px-2 py-0.5">{audienceText(m)}</span>
                          {channel === 'announcements' && <span>{announcementLabel(m.kind)}</span>}
                          <time dateTime={new Date(m.at).toISOString()}>{when(m.at)}</time>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {(sent?.length ?? 0) >= max && <button onClick={() => setMax(n => n + PAGE)} className="w-full mt-3 min-h-[40px] text-xs font-bold text-emerald-800">Look further back</button>}
        </Card>
      </div>
      {open && (
        <Modal title={open.title} onClose={() => setOpen(null)}>
          <p className="text-xs text-slate-500">{when(open.at)} · sent by {open.byName}{channel === 'announcements' ? ` · ${announcementLabel(open.kind)}` : ''}</p>
          <p className="mt-3 text-sm text-slate-800 whitespace-pre-wrap break-words">{open.body}</p>
          {open.products && <div className="mt-4 grid grid-cols-3 gap-2">{open.products.map(p => <ProductTile key={p.id} p={p} />)}</div>}
          <p className="mt-4 text-xs font-bold text-slate-700">Sent to</p>
          <p className="text-xs text-slate-600 break-words">{open.audience === 'all' ? 'All customers' : open.recipientNames!.join(', ')}</p>
        </Modal>
      )}
    </div>
  );
};

const ProductTile: React.FC<{ p: SupportProductRef; onRemove?: () => void }> = ({ p, onRemove }) => (
  <div className="relative rounded-xl border border-slate-200 overflow-hidden">
    <span className="block aspect-square bg-slate-100"><ProductImage src={p.imageUrl} alt="" className="w-full h-full object-cover" /></span>
    <span className="block p-1.5 text-[11px] font-semibold text-slate-800 line-clamp-2">{p.name}</span>
    {onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${p.name}`} className="absolute top-1 right-1 w-8 h-8 rounded-full bg-white/95 shadow flex items-center justify-center text-slate-700"><X className="w-4 h-4" /></button>}
  </div>
);

const input = 'w-full px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100';

/** A search box with a list to pick from. */
function Picker<T extends { id: string }>({ label, placeholder, options, text, onPick, row }: {
  label: string; placeholder: string; options: T[]; text: (o: T) => string; onPick: (o: T) => void; row: (o: T) => React.ReactNode;
}) {
  const [q, setQ] = useState('');
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? options.filter(o => words.every(w => text(o).toLowerCase().includes(w))).slice(0, 8) : [];
  return (
    <div>
      <span className="relative block">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} aria-label={label} placeholder={placeholder} className={`${input} pl-9`} />
      </span>
      {words.length > 0 && (
        <ul className="mt-1 rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-64 overflow-y-auto">
          {found.length === 0 ? <li className="p-3 text-xs text-slate-500">Nothing matches</li>
            : found.map(o => <li key={o.id}><button type="button" onClick={() => { onPick(o); setQ(''); }} className="w-full min-h-[44px] px-3 py-2 text-left flex items-center gap-2.5 hover:bg-emerald-50">{row(o)}</button></li>)}
        </ul>
      )}
    </div>
  );
}

const Composer: React.FC<{ channel: InboxChannel }> = ({ channel }) => {
  const { actor, can, allProducts, runAction } = useApp();
  const copy = COPY[channel];
  const [kind, setKind] = useState<AnnouncementKind>('new_product');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [products, setProducts] = useState<SupportProductRef[]>([]);
  const [everyone, setEveryone] = useState(true);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  // Kept until the message has gone out, so sending again after a failure cannot send it twice.
  const id = useRef(newMessageId());
  const locked = useRef(false);

  // Choosing customers needs the customers permission; sending to everyone does not.
  const mayChoose = can('customers');
  const customers = useCustomers(mayChoose && !everyone);
  const active = useMemo(() => customers.data.filter(c => c.status !== 'deactivated'), [customers.data]);
  const ready = title.trim() && body.trim() && (everyone || people.length > 0);

  // Any change to the message makes it a new one.
  const edit = <T,>(set: (v: T) => void) => (v: T) => { id.current = newMessageId(); set(v); };

  const send = async () => {
    if (!actor || !ready || locked.current) return;
    locked.current = true;
    setBusy(true);
    const ok = await runAction(
      () => sendToCustomers({ id: id.current, channel, kind: channel === 'announcements' ? kind : 'custom', title, body, products, recipients: everyone ? null : people }, actor)
        .then(() => recordAlone(actor, {
          action: channel === 'announcements' ? 'announcement_sent' : 'notification_sent', area: 'messages',
          summary: `Sent “${title.trim()}” to ${everyone ? 'every customer' : people.length === 1 ? people[0].name : `${people.length} customers`}`,
        }).catch(err => console.error('Activity record', err)))
        .then(() => true),
      channel === 'announcements' ? 'Announcement sent' : 'Notification sent'
    );
    locked.current = false;
    setBusy(false);
    setConfirming(false);
    if (!ok) return;
    id.current = newMessageId();
    setTitle(''); setBody(''); setProducts([]); setPeople([]); setEveryone(true);
  };

  const target = everyone ? 'all customers' : people.length === 1 ? people[0].name : `${people.length} chosen customers`;

  return (
    <Card title={`New ${copy.one}`} icon={Send}>
      <form onSubmit={e => { e.preventDefault(); if (ready) setConfirming(true); }} className="space-y-4">
        {channel === 'announcements' && (
          <fieldset>
            <legend className="text-xs font-bold text-slate-700 mb-1.5">What is it about?</legend>
            <div className="flex flex-wrap gap-1.5">
              {ANNOUNCEMENT_KINDS.map(k => (
                <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => edit(setKind)(k.id)}
                  className={`px-3 min-h-[38px] rounded-xl text-xs font-bold border ${kind === k.id ? 'bg-emerald-800 border-emerald-800 text-white' : 'bg-white border-slate-200 text-slate-700'}`}>{k.label}</button>
              ))}
            </div>
          </fieldset>
        )}
        <label className="block">
          <span className="block text-xs font-bold text-slate-700 mb-1">Title</span>
          <input value={title} onChange={e => edit(setTitle)(e.target.value)} maxLength={MAX_TITLE} placeholder={copy.titleHint} className={input} />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-slate-700 mb-1">Message</span>
          <textarea value={body} onChange={e => edit(setBody)(e.target.value)} maxLength={MAX_BODY} rows={5} placeholder={copy.bodyHint} className={input} />
        </label>
        {channel === 'announcements' && (
          <div>
            <p className="text-xs font-bold text-slate-700 mb-1">Product pictures (optional, up to {MAX_PRODUCTS})</p>
            {products.length > 0 && <div className="grid grid-cols-3 gap-2 mb-2">{products.map(p => <ProductTile key={p.id} p={p} onRemove={() => edit(setProducts)(products.filter(x => x.id !== p.id))} />)}</div>}
            {products.length < MAX_PRODUCTS && (
              <Picker label="Find a product" placeholder="Search for a product to attach" options={allProducts.filter(p => p.active !== false && !products.some(x => x.id === p.id))} text={p => p.name}
                onPick={p => edit(setProducts)([...products, productRef(p)])}
                row={p => <><span className="w-9 h-9 rounded-lg overflow-hidden bg-slate-100 shrink-0"><ProductImage src={p.imageUrl} alt="" className="w-full h-full object-cover" /></span><span className="text-xs font-semibold text-slate-800">{p.name}</span></>} />
            )}
          </div>
        )}
        <fieldset>
          <legend className="text-xs font-bold text-slate-700 mb-1.5">Who gets it?</legend>
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map(all => (
              <button key={String(all)} type="button" aria-pressed={everyone === all} disabled={!all && !mayChoose} onClick={() => edit(setEveryone)(all)}
                className={`min-h-[42px] px-2 rounded-xl text-xs font-bold border disabled:opacity-50 ${everyone === all ? 'bg-emerald-800 border-emerald-800 text-white' : 'bg-white border-slate-200 text-slate-700'}`}>
                {all ? 'All customers' : 'Choose customers'}
              </button>
            ))}
          </div>
          {!mayChoose && <p className="mt-1.5 text-[11px] text-slate-500">Choosing customers also needs the customers permission.</p>}
          {!everyone && (
            <div className="mt-2.5 space-y-2">
              {people.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {people.map(p => (
                    <li key={p.id} className="text-xs font-bold bg-amber-100 text-emerald-950 rounded-full pl-3 flex items-center">
                      {p.name}
                      <button type="button" onClick={() => edit(setPeople)(people.filter(x => x.id !== p.id))} aria-label={`Remove ${p.name}`} className="w-8 h-8 flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
              {customers.error ? <p role="alert" className="text-xs text-rose-700">{customers.error}</p>
                : customers.loading ? <p className="text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading customers…</p>
                : people.length < MAX_RECIPIENTS && (
                  <Picker label="Find a customer" placeholder="Search name, phone or email" options={active.filter(c => !people.some(p => p.id === c.id))} text={c => `${c.name} ${c.phone} ${c.email}`}
                    onPick={c => edit(setPeople)([...people, { id: c.id, name: c.name }])}
                    row={c => <span className="min-w-0"><span className="block text-xs font-bold text-slate-900 truncate">{c.name}</span><span className="block text-[11px] text-slate-500 truncate">{c.phone}</span></span>} />
                )}
            </div>
          )}
        </fieldset>
        <Btn type="submit" tone="primary" disabled={!ready || busy} className="w-full"><Send className="w-4 h-4" /> Send {copy.one}</Btn>
      </form>
      {confirming && (
        <Modal title={`Send this ${copy.one}?`} onClose={() => { if (!busy) setConfirming(false); }}>
          <p className="text-xs font-bold text-emerald-800 flex items-center gap-1.5"><Users className="w-4 h-4" /> To {target}</p>
          <div className="mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <p className="text-sm font-extrabold text-slate-950 break-words">{title.trim()}</p>
            <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap break-words">{body.trim()}</p>
            {products.length > 0 && <p className="mt-2 text-xs text-slate-500">With {products.length} product {products.length === 1 ? 'picture' : 'pictures'}</p>}
          </div>
          <p className="mt-3 text-xs text-slate-500">Once sent, it cannot be changed or taken back.</p>
          <div className="mt-4 flex justify-end gap-2">
            <Btn onClick={() => setConfirming(false)} disabled={busy}>Go back</Btn>
            <Btn tone="primary" onClick={send} disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send now</Btn>
          </div>
        </Modal>
      )}
    </Card>
  );
};
