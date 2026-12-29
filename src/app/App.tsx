/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppProvider, useApp, AppTab } from '../context/AppContext';
import { Header } from '../components/Header';
import { MobileTabBar } from '../components/MobileTabBar';
import { DeviceFrameWrapper } from '../components/DeviceFrameWrapper';
import { ToastContainer } from '../components/ToastContainer';
import { SignOutDialog } from '../components/SignOutDialog';
import { Storefront } from '../features/customer/Storefront';
import { ChatButton } from '../features/support/ChatButton';
import { CategoriesView } from '../features/customer/CategoriesView';
import { CartView } from '../features/customer/CartView';
import { LiveTrackingView } from '../features/customer/LiveTrackingView';
import { SupportView } from '../features/support/SupportView';
import { AnnouncementsView, NotificationsView } from '../features/inbox/InboxViews';
import { AccountView } from '../features/auth/AccountView';
import { AuthModal } from '../features/auth/AuthModal';

import { AdminLogin } from '../features/admin/AdminLogin';
import { AdminDashboard } from '../features/admin/AdminDashboard';
import { Loader2 } from 'lucide-react';

/** The bottom-navigation tabs stay mounted once opened, so switching back keeps their state. */
const PERSISTENT_TABS: { id: AppTab; render: () => React.ReactNode }[] = [
  { id: 'shop', render: () => <Storefront /> },
  { id: 'categories', render: () => <CategoriesView /> },
  { id: 'account', render: () => <AccountView /> },
  { id: 'cart', render: () => <CartView /> },
];

/** The element that scrolls the customer screens: the phone frame on desktop, the page otherwise. */
const getScrollContainer = (): HTMLElement | null =>
  document.getElementById('app-scroll-container') ?? (document.scrollingElement as HTMLElement | null);

const MainAppContent: React.FC = () => {
  const { activeTab, currentRoute, authReady, staffUser, viewMode, navigateTo } = useApp();
  const [visitedTabs, setVisitedTabs] = useState<Set<AppTab>>(() => new Set([activeTab]));

  // Remember each tab's scroll position and restore it when the customer returns.
  const scrollPositions = useRef<Partial<Record<AppTab, number>>>({});
  const previousTab = useRef<AppTab>(activeTab);

  useEffect(() => {
    setVisitedTabs(prev => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);

  useLayoutEffect(() => {
    if (previousTab.current === activeTab) return;
    previousTab.current = activeTab;
    const container = getScrollContainer();
    if (container) container.scrollTop = scrollPositions.current[activeTab] ?? 0;
  }, [activeTab]);

  useEffect(() => {
    const container = getScrollContainer();
    if (!container) return;
    const target: HTMLElement | Window = container === document.scrollingElement ? window : container;
    const onScroll = () => {
      scrollPositions.current[previousTab.current] = container.scrollTop;
    };
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => target.removeEventListener('scroll', onScroll);
  }, [viewMode, currentRoute]);

  // Staff work in the admin app only: a signed-in admin or owner who opens the shop address is taken
  // to the dashboard, so the customer shopping screens and bottom navigation never show for staff.
  const staffInShop = Boolean(staffUser) && currentRoute !== '/admin';
  useEffect(() => {
    if (staffInShop) navigateTo('/admin');
  }, [staffInShop, navigateTo]);

  // Route: /admin. Only an active admin or owner profile reaches the dashboard; the database
  // rules check the same role again on every read and write.
  if (currentRoute === '/admin' || staffInShop) {
    if (!authReady) {
      return (
        <div className="min-h-screen flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Checking your access…
        </div>
      );
    }
    return staffUser ? <AdminDashboard /> : <AdminLogin />;
  }

  return (
    <DeviceFrameWrapper>
      <div className="min-h-full flex flex-col bg-slate-50 text-slate-900 relative">
        <Header />

        <main
          className={`flex-1 ${
            viewMode === 'mobile-frame' ? '' : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0'
          }`}
        >
          {PERSISTENT_TABS.map(({ id, render }) =>
            visitedTabs.has(id) || activeTab === id ? (
              <div key={id} hidden={activeTab !== id} className="min-h-full">
                {render()}
              </div>
            ) : null
          )}
          {activeTab === 'tracking' && <LiveTrackingView />}
          {activeTab === 'support' && <SupportView />}
          {activeTab === 'announcements' && <AnnouncementsView />}
          {activeTab === 'notifications' && <NotificationsView />}
        </main>

        <AuthModal />
        <ChatButton />
        <MobileTabBar />
      </div>
    </DeviceFrameWrapper>
  );
};

export default function App() {
  return (
    <AppProvider>
      <ToastContainer />
      <MainAppContent />
      <SignOutDialog />
    </AppProvider>
  );
}
