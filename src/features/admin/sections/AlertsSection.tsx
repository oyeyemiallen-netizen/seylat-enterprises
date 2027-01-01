import React, { useState } from 'react';
import { Bell, Boxes, LogIn, ShieldAlert, Tag, UserCheck, UserX, CheckCheck, CheckCircle2, ChevronRight, CircleAlert, Loader2, LucideIcon, MessageCircle, MessageCirclePlus, Settings, ShoppingBag, Wallet, XCircle } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { StaffAlertItem } from '../../../context/useStaffAlerts';
import { StaffAlertKind } from '../../../types';
import { staffAlertText } from '../../../utils/notices';
import { AlertSettings } from '../../inbox/AlertSettings';
import { Btn, EmptyState, SectionHeader } from './ui';

const LOOK: Record<StaffAlertKind, [LucideIcon, string]> = {
  new_order: [ShoppingBag, 'bg-emerald-100 text-emerald-800'],
  payment_submitted: [Wallet, 'bg-amber-100 text-amber-900'],
  cancel_request: [XCircle, 'bg-rose-100 text-rose-700'],
  complaint: [CircleAlert, 'bg-rose-100 text-rose-700'],
  enquiry: [MessageCirclePlus, 'bg-emerald-100 text-emerald-800'],
  message: [MessageCircle, 'bg-slate-100 text-slate-700'],
  delegation_started: [UserCheck, 'bg-emerald-100 text-emerald-800'],
  delegation_expired: [UserX, 'bg-slate-100 text-slate-700'],
  delegation_revoked: [UserX, 'bg-slate-100 text-slate-700'],
  signed_in: [LogIn, 'bg-emerald-100 text-emerald-800'],
  new_device: [ShieldAlert, 'bg-amber-100 text-amber-900'],
  two_devices: [ShieldAlert, 'bg-amber-100 text-amber-900'],
  failed_sign_ins: [ShieldAlert, 'bg-rose-100 text-rose-700'],
  payment_confirmed: [Wallet, 'bg-emerald-100 text-emerald-800'],
  price_changed: [Tag, 'bg-amber-100 text-amber-900'],
  stock_changed: [Boxes, 'bg-amber-100 text-amber-900'],
};

/** Every alert this staff member may see, newest first, with their own read marks and alert settings. */
export const AlertsSection: React.FC<{ onOpen: (a: StaffAlertItem) => void }> = ({ onOpen }) => {
  const { staffAlerts: alerts, isOwner } = useApp();
  const [settings, setSettings] = useState(false);
  const [show, setShow] = useState<'all' | 'unread'>('all');
  const unread = alerts.items.filter(a => !a.read && !a.done);
  const list = show === 'unread' ? unread : alerts.items;

  return (
    <div className="max-w-3xl">
      <SectionHeader
        title="Alerts"
        subtitle={isOwner ? 'New orders, payments, customer messages and staff activity, as they happen.' : 'New orders, payments and customer messages, as they happen.'}
        actions={<>
          {unread.length > 0 && <Btn small onClick={alerts.markAllRead}><CheckCheck className="w-4 h-4" /> Mark all as read</Btn>}
          <Btn small tone={settings ? 'primary' : 'secondary'} aria-expanded={settings} onClick={() => setSettings(s => !s)}><Settings className="w-4 h-4" /> Sound & alert settings</Btn>
        </>}
      />
      {settings && <div className="mb-5"><AlertSettings /></div>}

      {alerts.areas.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200"><EmptyState icon={Bell} title="No alerts for your account" text="Alerts go to staff who handle orders, payments or customer messages. The owner can give you one of these in Staff Management." /></div>
      ) : (
        <>
          <div role="tablist" aria-label="Alerts" className="flex gap-1 mb-3">
            {([['all', 'All'], ['unread', `Unread (${unread.length})`]] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={show === id} onClick={() => setShow(id)}
                className={`px-3.5 min-h-[38px] rounded-xl text-sm font-bold ${show === id ? 'bg-emerald-800 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}>{label}</button>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {alerts.status === 'loading' ? <p className="py-10 text-center text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Loading…</p>
              : alerts.status === 'unavailable' ? <p role="alert" className="p-5 text-xs text-rose-700">Alerts could not be loaded. Check your connection. New orders, payments and messages still appear in their own sections.</p>
              : list.length === 0 ? <EmptyState icon={Bell} title={show === 'unread' ? 'Nothing unread' : 'No alerts yet'} text={show === 'unread' ? undefined : 'New orders, payments and messages will appear here.'} />
              : (
                <ul className="divide-y divide-slate-100">
                  {list.map(a => {
                    const [Icon, tone] = LOOK[a.kind];
                    const { title, body } = staffAlertText(a);
                    const fresh = !a.read && !a.done;
                    return (
                      <li key={a.id} className={fresh ? 'bg-amber-50/60' : ''}>
                        <button onClick={() => { alerts.markRead([a]); onOpen(a); }} className="w-full p-4 flex items-start gap-3 text-left hover:bg-emerald-50/50">
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tone}`}><Icon className="w-[18px] h-[18px]" /></span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className={`text-sm ${fresh ? 'font-extrabold text-slate-950' : 'font-semibold text-slate-800'}`}>{title}</span>
                              {fresh && <span className="w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-amber-100 shrink-0" role="img" aria-label="Unread" />}
                              {a.done && <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-0.5"><CheckCircle2 className="w-3 h-3" /> Done</span>}
                            </span>
                            <span className="block mt-0.5 text-xs text-slate-600 break-words">{body}</span>
                            <time dateTime={new Date(a.at).toISOString()} className="block mt-1 text-[11px] text-slate-500">{new Date(a.at).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-2.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            {show === 'all' && alerts.hasMore && <button onClick={alerts.showMore} className="w-full min-h-[44px] text-xs font-bold text-emerald-800 border-t border-slate-100">Show older</button>}
          </div>
        </>
      )}
    </div>
  );
};
