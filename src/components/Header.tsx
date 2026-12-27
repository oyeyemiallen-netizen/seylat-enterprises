import React from 'react';
import { useApp } from '../context/AppContext';
import { ShoppingBag, User, ShieldCheck, Headset, Bell, Megaphone, LucideIcon } from 'lucide-react';

const IconButton: React.FC<{ icon: LucideIcon; label: string; unread: number; onClick: () => void; active?: boolean }> = ({ icon: Icon, label, unread, onClick, active }) => (
  <button
    onClick={onClick}
    aria-label={unread > 0 ? `${label}, ${unread} unread` : label}
    aria-current={active ? 'page' : undefined}
    title={label}
    className={`relative min-h-[40px] min-w-[36px] flex items-center justify-center rounded-xl text-emerald-900 hover:bg-emerald-50 ${active ? 'bg-emerald-50' : ''}`}
  >
    <Icon className="w-5 h-5" />
    {unread > 0 && (
      <span aria-hidden="true" className="absolute top-0 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-emerald-950 text-[9px] font-extrabold flex items-center justify-center border border-white tabular-nums">{unread > 99 ? '99+' : unread}</span>
    )}
  </button>
);

export const Header: React.FC = () => {
  const { 
    storeProfile, 
    activeTab, 
    setActiveTab, 
    cartCount, 
    cartSubtotal, 
    setIsCartOpen,
    orders,
    currentUser,
    setIsAccountDrawerOpen,
    openAuth,
    navigateTo,
    staffUser,
    support,
    openSupport,
    inbox,
    viewMode
  } = useApp();
  // On a phone the profile and cart are also in the bottom bar, so the top bar leaves room for the inboxes.
  const phone = viewMode === 'mobile-frame';

  const activeDeliveriesCount = orders.filter(
    o => o.status !== 'delivered' && o.status !== 'cancelled'
  ).length;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-emerald-950/10 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Brand title, one line wordmark */}
        <button 
          onClick={() => setActiveTab('shop')}
          className="text-left group flex items-baseline gap-2 whitespace-nowrap shrink-0"
        >
          <span className="text-lg sm:text-xl font-extrabold tracking-tight text-emerald-950 group-hover:text-emerald-700 transition-colors font-display">
            {storeProfile.name}
          </span>
          <span className="hidden lg:inline text-xs text-emerald-700/70 font-semibold">
            Fresh Local Goods
          </span>
        </button>

        {/* Zone 2: 4 concise single-line nav tabs */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            onClick={() => setActiveTab('shop')}
            className={`whitespace-nowrap transition-colors py-1 relative ${
              activeTab === 'shop' 
                ? 'text-emerald-950 font-bold' 
                : 'text-slate-600 hover:text-emerald-900'
            }`}
          >
            Storefront
            {activeTab === 'shop' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600 rounded-full" />
            )}
          </button>

          <button
            onClick={() => setActiveTab('tracking')}
            className={`whitespace-nowrap transition-colors py-1 relative flex items-center gap-1.5 ${
              activeTab === 'tracking' 
                ? 'text-emerald-950 font-bold' 
                : 'text-slate-600 hover:text-emerald-900'
            }`}
          >
            <span>Live Tracker</span>
            {activeDeliveriesCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            )}
            {activeTab === 'tracking' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600 rounded-full" />
            )}
          </button>

        </nav>

        {/* Zone 3: Primary Action & Customer Account */}
        <div className={`flex items-center shrink-0 ${phone ? 'gap-1' : 'gap-1 sm:gap-3'}`}>
          {currentUser && (
            <>
              <IconButton icon={Megaphone} label="Announcements" unread={inbox.unreadAnnouncements} active={activeTab === 'announcements'} onClick={() => setActiveTab('announcements')} />
              <IconButton icon={Bell} label="Notifications" unread={inbox.unreadNotifications} active={activeTab === 'notifications'} onClick={() => setActiveTab('notifications')} />
            </>
          )}
          {!staffUser && <IconButton icon={Headset} label="Help and support" unread={support.unread} active={activeTab === 'support'} onClick={() => openSupport()} />}

          {/* Customer Auth Button */}
          {currentUser ? (
            <button
              onClick={() => setIsAccountDrawerOpen(true)}
              className={`${phone ? 'hidden' : 'hidden md:flex'} items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 transition-colors text-xs font-bold text-emerald-950`}
              aria-label="Open Customer Account"
            >
              <div className="w-6 h-6 rounded-full overflow-hidden bg-emerald-700 text-white flex items-center justify-center text-[10px] shrink-0 font-bold">
                {currentUser.name.slice(0, 1)}
              </div>
              <span className="hidden sm:inline truncate max-w-[90px]">{currentUser.name.split(' ')[0]}</span>
            </button>
          ) : (
            <button
              onClick={() => openAuth('login')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-colors border border-emerald-200"
            >
              <User className="w-3.5 h-3.5" />
              <span>Log In</span>
            </button>
          )}

          {/* Staff only: shortcut to the admin dashboard */}
          {staffUser && (
          <button
            onClick={() => navigateTo('/admin')}
            className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-bold rounded-xl transition-all border shadow-xs bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-700"
            title="Open the admin dashboard"
            aria-label="Admin Portal"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Admin</span>
          </button>
          )}

          {/* Cart Bag CTA */}
          <button
            onClick={() => setIsCartOpen(true)}
            className="flex items-center gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-all shadow-sm active:scale-[0.98] whitespace-nowrap shrink-0"
            aria-label="Open cart"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="hidden xs:inline">Cart</span>
            {cartCount > 0 && (
              <span className="ml-0.5 sm:ml-1 pl-1.5 sm:pl-2 border-l border-emerald-600 tabular-nums">
                {cartCount}{!phone && <span className="hidden md:inline"> · {storeProfile.currencySymbol || '₦'}{cartSubtotal.toLocaleString()}</span>}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
