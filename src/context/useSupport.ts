import { useCallback, useEffect, useRef, useState } from 'react';
import { Conversation, SupportSide } from '../types';
import { ChatScope, markDelivered, watchCustomerConversations, watchOpenConversations } from '../services/support';
import { conversationTitle } from '../utils/support';
import { raiseAlert } from '../services/alerts';
import { wantsAlert } from '../services/alertPrefs';

export interface Support {
  /** Which side this person is on, or null when messaging is not for them. */
  side: SupportSide | null;
  /** Staff: every conversation, or only those about an order. */
  scope: ChatScope;
  /** The customer's own conversations, or for customer care every one that is not resolved. */
  conversations: Conversation[];
  status: 'loading' | 'ready' | 'unavailable';
  /** Conversations with messages this person has not read. */
  unread: number;
  /** Tells the notifier which conversation is on screen, so it does not announce what is already visible. */
  setViewing: (id: string | null) => void;
}

const REMIND_AFTER_MS = 15 * 60_000;
type Notify = (message: string, type?: 'success' | 'info' | 'alert') => void;

const unreadOf = (c: Conversation, side: SupportSide) => (side === 'customer' ? c.customerUnread : c.staffUnread);

/** Live conversations, delivery receipts and in-app notifications for customers and customer care staff. */
export function useSupport(uid: string | undefined, side: SupportSide | null, scope: ChatScope, notify: Notify): Support {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [status, setStatus] = useState<Support['status']>('loading');
  const viewing = useRef<string | null>(null);
  const setViewing = useCallback((id: string | null) => { viewing.current = id; }, []);

  useEffect(() => {
    setConversations([]);
    setStatus('loading');
    if (!uid || !side) return;
    let seen: Map<string, string> | null = null;
    const receipts = new Set<string>();

    const onData = (list: Conversation[]) => {
      const waiting = list.filter(c => c.lastFrom !== side && unreadOf(c, side) > 0);
      for (const c of waiting) {
        if (receipts.has(c.lastMessageId)) continue;
        receipts.add(c.lastMessageId);
        const at = side === 'customer' ? c.customerDeliveredAt : c.staffDeliveredAt;
        if (!at || at < c.lastAt) markDelivered(c.id, side).catch(err => console.error('Delivery receipt', err));
      }
      if (!seen) {
        // Staff see what was already waiting in the list; a customer is told once that replies came in.
        if (side === 'customer' && waiting.length) {
          notify(`You have ${waiting.length === 1 ? 'a new reply' : `${waiting.length} new replies`} from customer care.`, 'info');
          void raiseAlert(uid, { id: `message-${waiting[0].lastMessageId}`, category: 'chat', sound: 'reply' });
        }
      } else {
        const fresh = waiting.filter(c => seen!.get(c.id) !== c.lastMessageId && !(viewing.current === c.id && document.visibilityState === 'visible'));
        for (const c of fresh) {
          if (side === 'customer') notify(`New reply from customer care about ${conversationTitle(c)}.`, 'info');
          else notify(`${c.lastStaffAt ? 'New reply' : 'New enquiry'} from ${c.customerName}: ${c.lastText}`, 'alert');
          void raiseAlert(uid, {
            id: `message-${c.lastMessageId}`, category: side === 'customer' ? 'chat' : 'support', sound: side === 'customer' ? 'reply' : 'message',
            device: {
              title: side === 'customer' ? 'Reply from customer care' : `Message from ${c.customerName}`,
              body: c.lastText, tag: `support-${c.id}`, url: side === 'customer' ? `/?chat=${c.id}` : `/admin?chat=${c.id}`,
            },
          });
        }
      }
      seen = new Map([...(seen ?? []), ...list.map(c => [c.id, c.lastMessageId] as const)]);
      setConversations(list);
      setStatus('ready');
    };
    const onError = (err: Error) => {
      console.error('Conversations listener', err);
      setStatus('unavailable');
    };
    return side === 'customer' ? watchCustomerConversations(uid, onData, onError) : watchOpenConversations(scope, onData, onError);
  }, [uid, side, scope, notify]);

  // Customer care: a reminder every 15 minutes while a customer has been waiting that long.
  const latest = useRef(conversations);
  latest.current = conversations;
  useEffect(() => {
    if (side !== 'staff' || !uid) return;
    const timer = window.setInterval(() => {
      const late = latest.current.filter(c => c.staffUnread > 0 && Date.now() - (c.lastCustomerAt ?? c.lastAt) > REMIND_AFTER_MS).length;
      if (!late || !wantsAlert('reminders')) return;
      notify(`Reminder: ${late} unread customer ${late === 1 ? 'conversation has' : 'conversations have'} been waiting over 15 minutes.`, 'alert');
      void raiseAlert(uid, { id: `remind-messages-${Math.floor(Date.now() / REMIND_AFTER_MS)}`, category: 'reminders', sound: 'message' });
    }, REMIND_AFTER_MS);
    return () => window.clearInterval(timer);
  }, [side, uid, notify]);

  return { side, scope, conversations, status, unread: side ? conversations.filter(c => unreadOf(c, side) > 0).length : 0, setViewing };
}
