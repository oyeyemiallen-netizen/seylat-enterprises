import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Conversation, InboxChannel, InboxItem, UserProfile } from '../types';
import { markInboxRead, watchPrivate, watchReadIds, watchShared } from '../services/inbox';
import { raiseAlert } from '../services/alerts';
import { noticeCategory } from '../utils/notices';
import { toTime } from '../utils/format';

export interface Inbox {
  status: 'loading' | 'ready' | 'unavailable';
  announcements: InboxItem[];
  notifications: InboxItem[];
  unreadAnnouncements: number;
  unreadNotifications: number;
  /** Older messages may exist beyond what is loaded. */
  hasMore: Record<InboxChannel, boolean>;
  showMore: () => void;
  markRead: (items: InboxItem[]) => void;
}

const PAGE = 50;
const CHANNELS: InboxChannel[] = ['announcements', 'notifications'];
type Source = `${InboxChannel}:${InboxItem['scope']}`;
const SOURCES: Source[] = ['announcements:everyone', 'announcements:me', 'notifications:everyone', 'notifications:me'];
type Notify = (message: string, type?: 'success' | 'info' | 'alert') => void;

const urlOf = (i: InboxItem) => (i.orderId ? `/?order=${i.orderId}` : `/?open=${i.channel}`);

/**
 * A signed-in customer's announcements and notifications, live, with what they have read. `chats` are their
 * conversations: a reply read in the chat counts as read here too.
 */
export function useInbox(customer: UserProfile | null, chats: Conversation[], notify: Notify): Inbox {
  const uid = customer?.id;
  const [lists, setLists] = useState<Partial<Record<Source, InboxItem[]>>>({});
  const [readIds, setReadIds] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [max, setMax] = useState(PAGE);

  useEffect(() => {
    setLists({});
    setReadIds(null);
    setFailed(false);
    setMax(PAGE);
  }, [uid]);

  // Messages already seen by this page, so only ones arriving from now on are announced.
  const known = useRef<{ uid?: string; bySource: Map<Source, { ids: Set<string>; newest: number }> }>({ bySource: new Map() });
  useEffect(() => {
    if (!uid) return;
    if (known.current.uid !== uid) known.current = { uid, bySource: new Map() };
    const onError = (err: Error) => { console.error('Inbox listener', err); setFailed(true); };
    const receive = (source: Source) => (items: InboxItem[]) => {
      const seen = known.current.bySource.get(source);
      if (seen) {
        // Loading further back also brings unseen ids; those are older, so they are not announced.
        for (const i of items.filter(i => !seen.ids.has(i.id) && i.at >= seen.newest)) {
          if (i.kind === 'support_reply') continue; // useSupport announces replies, and knows which chat is open
          // Order changes already have their own message in the app.
          if (!i.orderId) notify(i.channel === 'announcements' ? `New announcement: ${i.title}` : i.title, 'info');
          void raiseAlert(uid, { id: i.id, category: noticeCategory(i), sound: 'notice', device: { title: i.title, body: i.body, url: urlOf(i) } });
        }
      }
      known.current.bySource.set(source, {
        ids: new Set([...(seen?.ids ?? []), ...items.map(i => i.id)]),
        newest: Math.max(seen?.newest ?? 0, ...items.map(i => i.at)),
      });
      setLists(prev => ({ ...prev, [source]: items }));
    };
    const stops = CHANNELS.flatMap(channel => [
      watchShared(channel, max, receive(`${channel}:everyone`), onError),
      watchPrivate(uid, channel, max, receive(`${channel}:me`), onError),
    ]);
    return () => stops.forEach(stop => stop());
  }, [uid, max, notify]);

  useEffect(() => {
    if (!uid) return;
    return watchReadIds(uid, setReadIds, err => { console.error('Read list listener', err); setFailed(true); });
  }, [uid]);

  const joined = toTime(customer?.createdAt ?? '') || 0;
  const { announcements, notifications } = useMemo(() => {
    const read = new Set(readIds ?? []);
    const merge = (channel: InboxChannel) => {
      const everyone = (lists[`${channel}:everyone`] ?? []).map(i => ({ ...i, read: read.has(i.id) || i.at < joined })); // sent before they joined: history, not news
      return [...everyone, ...(lists[`${channel}:me`] ?? [])].sort((a, b) => b.at - a.at);
    };
    return { announcements: merge('announcements'), notifications: merge('notifications') };
  }, [lists, readIds, joined]);

  const latest = useRef({ readIds: [] as string[], keep: new Set<string>() });
  latest.current = { readIds: readIds ?? [], keep: new Set([...announcements, ...notifications].filter(i => i.scope === 'everyone').map(i => i.id)) };
  const markRead = useCallback((items: InboxItem[]) => {
    if (!uid) return;
    markInboxRead(uid, items, latest.current.readIds, latest.current.keep).catch(err => console.error('Mark as read', err));
  }, [uid]);

  useEffect(() => {
    const seen = new Set(chats.filter(c => c.customerUnread === 0).map(c => c.id));
    markRead(notifications.filter(i => i.conversationId && !i.read && seen.has(i.conversationId)));
  }, [chats, notifications, markRead]);

  const ready = readIds !== null && SOURCES.every(s => lists[s]);
  const full = (channel: InboxChannel) => [lists[`${channel}:everyone`], lists[`${channel}:me`]].some(l => (l?.length ?? 0) >= max);
  return {
    status: failed ? 'unavailable' : ready ? 'ready' : 'loading',
    announcements, notifications,
    unreadAnnouncements: ready ? announcements.filter(i => !i.read).length : 0,
    unreadNotifications: ready ? notifications.filter(i => !i.read).length : 0,
    hasMore: { announcements: full('announcements'), notifications: full('notifications') },
    showMore: useCallback(() => setMax(n => n + PAGE), []),
    markRead,
  };
}
