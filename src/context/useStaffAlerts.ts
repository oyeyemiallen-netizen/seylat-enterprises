import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertArea, NewStaffAlert, Order, StaffAlert } from '../types';
import { addMissingAlert, conversationAlert, markAllStaffRead, markStaffRead, orderNeeds, ReadState, watchStaffAlerts, watchStaffRead } from '../services/staffAlerts';
import { ownAlerts } from '../services/activity';
import { raiseAlert } from '../services/alerts';
import { wantsAlert } from '../services/alertPrefs';
import { staffAlertText } from '../utils/notices';
import { toTime } from '../utils/format';
import type { Support } from './useSupport';

export interface StaffAlertItem extends StaffAlert {
  read: boolean;
  /** Dealt with by somebody: nothing left to do, so it does not count as unread for anyone. */
  done: boolean;
}

export interface StaffAlerts {
  status: 'loading' | 'ready' | 'unavailable';
  /** The areas this person gets alerts for. */
  areas: AlertArea[];
  items: StaffAlertItem[];
  unread: number;
  hasMore: boolean;
  showMore: () => void;
  markRead: (items: StaffAlertItem[]) => void;
  markAllRead: () => void;
}

const PAGE = 50;
const REMIND_AFTER_MS = 15 * 60_000;
/** Time for the customer's own device to write the alert before a staff device adds it. */
const GRACE_MS = 8000;
type Notify = (message: string, type?: 'success' | 'info' | 'alert') => void;

/** Orders, payments and messages staff should know about, live, with what this person has read. */
export function useStaffAlerts(
  uid: string | undefined, areaList: string, orders: Order[], ordersLoaded: boolean, support: Support, notify: Notify
): StaffAlerts {
  const areas = useMemo(() => (areaList ? (areaList.split(',') as AlertArea[]) : []), [areaList]);
  const [lists, setLists] = useState<Partial<Record<AlertArea, StaffAlert[]>>>({});
  const [state, setState] = useState<ReadState | null>(null);
  const [failed, setFailed] = useState(false);
  const [max, setMax] = useState(PAGE);

  useEffect(() => { setLists({}); setState(null); setFailed(false); setMax(PAGE); }, [uid, areaList]);

  // Alerts this page has already shown, so only ones arriving from now on are announced.
  const known = useRef<{ key: string; byArea: Map<AlertArea, { ids: Set<string>; newest: number }> }>({ key: '', byArea: new Map() });
  useEffect(() => {
    if (!uid) return;
    const key = `${uid}:${areaList}`;
    if (known.current.key !== key) known.current = { key, byArea: new Map() };
    const stops = areas.map(area => watchStaffAlerts(area, max, items => {
      const seen = known.current.byArea.get(area);
      if (seen && area !== 'support') { // chat messages are announced by useSupport, which knows which chat is open
        for (const a of items.filter(i => !seen.ids.has(i.id) && i.at >= seen.newest && !ownAlerts.has(i.id))) {
          const { title, body } = staffAlertText(a);
          notify(`${title}: ${body}`, 'alert');
          void raiseAlert(uid, {
            id: a.id, category: area, sound: area === 'orders' ? 'order' : 'payment',
            device: { title, body, url: area === 'payments' ? '/admin?section=payment-notifications' : area === 'staff' ? '/admin?section=access' : `/admin?order=${a.orderId}` },
          });
        }
      }
      known.current.byArea.set(area, { ids: new Set([...(seen?.ids ?? []), ...items.map(i => i.id)]), newest: Math.max(seen?.newest ?? 0, ...items.map(i => i.at)) });
      setLists(prev => ({ ...prev, [area]: items }));
    }, err => { console.error('Staff alerts listener', err); setFailed(true); }));
    return () => stops.forEach(stop => stop());
  }, [uid, areas, areaList, max, notify]);

  useEffect(() => {
    if (!uid || !areaList) return;
    return watchStaffRead(uid, setState, err => { console.error('Staff read list', err); setFailed(true); });
  }, [uid, areaList]);

  // Everything waiting for this person's areas, straight from the orders and chats themselves.
  const needs = useMemo<NewStaffAlert[]>(() => [
    ...orders.flatMap(orderNeeds),
    ...(support.side === 'staff' ? support.conversations.filter(c => c.staffUnread > 0 && c.lastFrom === 'customer').map(conversationAlert) : []),
  ].filter(n => areas.includes(n.area)), [orders, support.side, support.conversations, areas]);

  // An alert that never arrived is added from the order or chat it is about.
  const tried = useRef(new Set<string>());
  const missing = useRef<() => NewStaffAlert[]>(() => []);
  missing.current = () => needs.filter(n => lists[n.area] && !lists[n.area]!.some(i => i.id === n.id) && !tried.current.has(n.id));
  const missingKey = missing.current().map(n => n.id).join(' ');
  useEffect(() => {
    if (!missingKey) return;
    const timer = window.setTimeout(() => {
      for (const n of missing.current().slice(0, 25)) {
        tried.current.add(n.id);
        addMissingAlert(n).catch(err => console.error('Missing staff alert', err));
      }
    }, GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [missingKey]);

  // A reminder every 15 minutes while an order or payment has been waiting that long.
  const waiting = useRef(orders);
  waiting.current = orders;
  useEffect(() => {
    if (!uid || !areas.some(a => a === 'orders' || a === 'payments')) return;
    const timer = window.setInterval(() => {
      const late = waiting.current.filter(o => orderNeeds(o).some(n => areas.includes(n.area)
        && Date.now() - toTime(n.kind === 'new_order' ? o.createdAt : n.kind === 'cancel_request' ? o.cancelRequest?.at : o.paymentSubmission?.submittedAt) > REMIND_AFTER_MS)).length;
      if (!late || !wantsAlert('reminders')) return;
      notify(`Reminder: ${late} ${late === 1 ? 'order has' : 'orders have'} been waiting for you for over 15 minutes.`, 'alert');
      void raiseAlert(uid, { id: `remind-orders-${Math.floor(Date.now() / REMIND_AFTER_MS)}`, category: 'reminders', sound: 'order' });
    }, REMIND_AFTER_MS);
    return () => window.clearInterval(timer);
  }, [uid, areas, notify]);

  const items = useMemo(() => {
    const open = new Set(needs.map(n => n.id));
    const unreadChats = new Set(support.conversations.filter(c => c.staffUnread > 0).map(c => c.id));
    const isDone = (a: StaffAlert) => (a.area === 'staff' ? false : a.area === 'support'
      ? support.status === 'ready' && !unreadChats.has(a.conversationId ?? '')
      : ordersLoaded && !open.has(a.id));
    const read = new Set(state?.readIds ?? []);
    return areas.flatMap(area => lists[area] ?? [])
      .map(a => ({ ...a, read: read.has(a.id) || a.at <= (state?.readAllAt ?? 0), done: isDone(a) }))
      .sort((a, b) => b.at - a.at);
  }, [areas, lists, state, needs, ordersLoaded, support.conversations, support.status]);

  const latest = useRef({ state, items });
  latest.current = { state, items };
  const markRead = useCallback((list: StaffAlertItem[]) => {
    const ids = list.filter(i => !i.read).map(i => i.id);
    if (!uid || !ids.length || !latest.current.state) return;
    markStaffRead(uid, ids, latest.current.state, new Set(latest.current.items.map(i => i.id))).catch(err => console.error('Mark alert as read', err));
  }, [uid]);
  const markAllRead = useCallback(() => {
    if (uid) markAllStaffRead(uid).catch(err => console.error('Mark all alerts as read', err));
  }, [uid]);

  const ready = areas.length === 0 || (state !== null && areas.every(a => lists[a]));
  return {
    status: failed ? 'unavailable' : ready ? 'ready' : 'loading',
    areas, items,
    unread: ready ? items.filter(i => !i.read && !i.done).length : 0,
    hasMore: areas.some(a => (lists[a]?.length ?? 0) >= max),
    showMore: useCallback(() => setMax(n => n + PAGE), []),
    markRead, markAllRead,
  };
}
