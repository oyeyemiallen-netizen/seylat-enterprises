import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/**
 * "Chat with us", on every customer screen except the chat itself. It keeps clear of the bottom bar, the cart bar
 * and checkout, and shrinks to a round button while the customer scrolls down, so it covers as little as possible.
 */
export const ChatButton: React.FC = () => {
  const { activeTab, cartCount, viewMode, support, openSupport, staffUser } = useApp();
  const [small, setSmall] = useState(false);

  useEffect(() => {
    // Listens in the capture phase, so it works for the page and for the phone frame's own scrolling.
    const onScroll = (e: Event) => {
      const el = e.target === document ? document.scrollingElement : e.target;
      if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 200) setSmall(el.scrollTop > 120);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);
  useEffect(() => setSmall(false), [activeTab]);

  if (activeTab === 'support' || staffUser) return null;

  const frame = viewMode === 'mobile-frame';
  // The cart bar on Home and the total on the Cart page sit just above the bottom bar.
  const raised = cartCount > 0 && (activeTab === 'shop' || activeTab === 'cart');
  const place = frame
    ? `sticky ${raised ? 'bottom-[11.25rem]' : 'bottom-[6.25rem]'} h-0 flex justify-end items-end pr-4`
    : `fixed right-4 md:right-6 ${raised ? 'bottom-[calc(11.25rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(6.25rem+env(safe-area-inset-bottom))]'} md:bottom-6`;

  return (
    <div className={`${place} z-30 pointer-events-none`}>
      <button
        type="button"
        onClick={() => openSupport()}
        aria-label={support.unread > 0 ? `Chat with us, ${support.unread} unread` : 'Chat with us'}
        className={`pointer-events-auto relative h-14 shrink-0 rounded-full bg-[#fbbf24] hover:bg-[#fcd34d] text-[#022c22] border-2 border-white shadow-lg flex items-center justify-center gap-2 font-extrabold text-sm active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#065f46] ${small ? 'w-14' : 'px-5'}`}
      >
        <MessageCircle className="w-6 h-6 shrink-0" />
        {!small && <span className="whitespace-nowrap">Chat with us</span>}
        {support.unread > 0 && (
          <span aria-hidden="true" className="absolute -top-1.5 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-[#065f46] text-white text-xs font-extrabold tabular-nums flex items-center justify-center border-2 border-white">{support.unread > 99 ? '99+' : support.unread}</span>
        )}
      </button>
    </div>
  );
};
