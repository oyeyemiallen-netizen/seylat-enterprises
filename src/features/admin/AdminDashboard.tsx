import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Bell,
  Clock,
  Truck,
  CheckCircle2,
  ListOrdered,
  XCircle,
  Package,
  Boxes,
  Users,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Repeat,
  LayoutTemplate,
  BellRing,
  UserCog,
  Wallet,
  PiggyBank,
  BadgePercent,
  MessagesSquare,
  Megaphone,
  Send,
  LucideIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminPermission, DelegatedPermission } from '../../types';
import { positionLabel, positionOf } from '../../utils/delegation';
import { OverviewSection } from './sections/OverviewSection';
import { OrdersSection, OrderDetail, OrderView } from './sections/OrdersSection';
import { ProductsSection } from './sections/ProductsSection';
import { InventorySection } from './sections/InventorySection';
import { CustomersSection } from './sections/CustomersSection';
import { ReportsSection } from './sections/ReportsSection';
import { SettingsSection } from './sections/SettingsSection';
import { AccessSection, AccessView } from './sections/AccessSection';
import { AccessEndedNotice, OperatorPanel } from './sections/OperatorPanel';
import { ReturnSummary } from './sections/ReturnSummary';
import { PaymentsSection } from './sections/PaymentsSection';
import { FundTrackingSection } from './sections/FundTrackingSection';
import { DiscountsSection } from './sections/DiscountsSection';
import { HomepageSection } from './sections/HomepageSection';
import { isPaymentNotification, PaymentNotificationsSection } from './sections/PaymentNotificationsSection';
import { AlertsSection } from './sections/AlertsSection';
import { SoundNotice } from '../inbox/AlertSettings';
import type { StaffAlertItem } from '../../context/useStaffAlerts';
import { MessagesSection } from './sections/MessagesSection';
import { OutboxSection } from './sections/OutboxSection';
import { NoAccess } from './sections/ui';
import { StatsGate, StatsUnlockedBar } from './sections/StatsLock';

export type AdminSection =
  | 'dashboard'
  | 'alerts'
  | 'pending-orders'
  | 'active-orders'
  | 'delivered-orders'
  | 'all-orders'
  | 'cancelled-orders'
  | 'payments'
  | 'payment-notifications'
  | 'funds'
  | 'discounts'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'messages'
  | 'announcements'
  | 'notifications'
  | 'homepage'
  | 'reports'
  | 'access'
  | 'settings';

type Need = AdminPermission | DelegatedPermission;

interface NavItem {
  id: AdminSection;
  label: string;
  icon: LucideIcon;
  /** Any one of these permissions shows the item. Empty: everyone. Those with a dot can be lent to an Acting Admin. */
  needs: Need[];
  /** Only the owner sees this item. */
  ownerOnly?: boolean;
  /** Shown indented under this main item. */
  parent?: AdminSection;
}

const ORDER_READERS: Need[] = ['orders.view'];
/** What an Acting Admin may be given for products. The normal Products permission includes them all. */
const PRODUCT_STAFF: Need[] = ['products.add', 'products.edit', 'products.price', 'products.available'];

/**
 * The admin sidebar: business operations only, no shop navigation. Main items in order, each with
 * the screens that belong to it indented underneath (so every earlier screen is still one tap away).
 * Logout is the last item, after Settings.
 */
const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, needs: [] },
  { id: 'alerts', label: 'Alerts', icon: Bell, needs: [] },
  { id: 'active-orders', label: 'Active Orders', icon: Truck, needs: ['orders.view', 'delivery.view'] },
  { id: 'payment-notifications', label: 'Payment Notifications', icon: BellRing, needs: ['payments.view'], parent: 'active-orders' },
  { id: 'pending-orders', label: 'New Orders', icon: Clock, needs: ORDER_READERS, parent: 'active-orders' },
  { id: 'delivered-orders', label: 'Delivered Orders', icon: CheckCircle2, needs: ['orders', 'payments', 'discounts', 'reports', 'customers', 'finance.sales'] },
  { id: 'all-orders', label: 'All Orders', icon: ListOrdered, needs: ORDER_READERS },
  { id: 'cancelled-orders', label: 'Cancelled Orders', icon: XCircle, needs: ORDER_READERS, parent: 'all-orders' },
  { id: 'products', label: 'Product Management', icon: Package, needs: PRODUCT_STAFF },
  { id: 'inventory', label: 'Inventory Management', icon: Boxes, needs: ['stock.view'] },
  { id: 'customers', label: 'Customer Management', icon: Users, needs: ['customers.view'] },
  { id: 'discounts', label: 'Discounts', icon: BadgePercent, needs: ['discounts'], parent: 'customers' },
  { id: 'messages', label: 'Customer Messages', icon: MessagesSquare, needs: ['customers.reply'] },
  { id: 'announcements', label: 'Announcements', icon: Megaphone, needs: ['announcements'] },
  { id: 'notifications', label: 'Customer Notifications', icon: Send, needs: ['announcements'] },
  { id: 'homepage', label: 'Homepage Management', icon: LayoutTemplate, needs: ['products'] },
  { id: 'access', label: 'Staff Management', icon: UserCog, needs: [], ownerOnly: true },
  { id: 'reports', label: 'Sales & Reports', icon: BarChart3, needs: ['finance.sales'] },
  { id: 'payments', label: 'Payments', icon: Wallet, needs: ['payments.view'], parent: 'reports' },
  { id: 'funds', label: 'Fund Tracking', icon: PiggyBank, needs: ['finance.records'], parent: 'reports' },
  { id: 'settings', label: 'Settings', icon: Settings, needs: [] },
];

const ORDER_VIEWS: Partial<Record<AdminSection, OrderView>> = {
  'pending-orders': 'pending',
  'active-orders': 'active',
  'delivered-orders': 'delivered',
  'all-orders': 'all',
  'cancelled-orders': 'cancelled',
};

/**
 * The admin app. What appears here depends on the signed-in person's role and permissions,
 * and the database rules apply the same limits to every read and write, so a hidden button
 * is never the only thing standing in the way.
 */
export const AdminDashboard: React.FC = () => {
  const { staffUser, can, may, now, isOwner, acting, requestSignOut, storeProfile, orders, support, staffAlerts } = useApp();
  // Links in admin emails open a section or an order directly: /admin?section=inventory, /admin?order=<id>.
  const [linked] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const order = params.get('order');
    const chat = params.get('chat');
    const sectionParam = params.get('section') as AdminSection | null;
    if (order || chat || sectionParam) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    return { order, chat, section: chat ? 'messages' as const : sectionParam && NAV.some(n => n.id === sectionParam) ? sectionParam : null };
  });
  const holds = (need: Need) => (need.includes('.') ? may(need as DelegatedPermission) : can(need as AdminPermission));
  const alerted = staffAlerts.areas.length > 0;
  const allowed = (item: NavItem) => (item.ownerOnly ? isOwner : item.id === 'alerts' ? alerted : item.needs.length === 0 || item.needs.some(holds));
  const [section, setSection] = useState<AdminSection>(() => {
    if (linked.order) return 'all-orders';
    if (linked.section) return linked.section;
    const saved = sessionStorage.getItem('seylat_admin_section') as AdminSection | null;
    // Not a screen that the person signed in before had here, if this one may not open it.
    if (saved && NAV.some(n => n.id === saved && allowed(n))) return saved;
    // Customer care staff start in their inbox.
    return !isOwner && !acting && staffUser?.permissions?.length === 1 && can('support') ? 'messages' : 'dashboard';
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [openOrderId, setOpenOrderId] = useState<string | null>(linked.order);
  // The chat an alert opened. The number makes tapping the same alert again open it again.
  const [openChat, setOpenChat] = useState<{ id: string | null; n: number }>({ id: linked.chat, n: 0 });

  useEffect(() => sessionStorage.setItem('seylat_admin_section', section), [section]);

  // A main item shows when its own screen or any screen under it is allowed.
  // For an Acting Admin without the financial permission, "Payments" stands on its own instead of under "Sales & Reports".
  const headed = (item: NavItem) => !(acting && item.id === 'reports') || allowed(item);
  const visibleNav = NAV.filter(item => allowed(item) || (!item.parent && headed(item) && NAV.some(c => c.parent === item.id && allowed(c))));
  const target = (item: NavItem) => (allowed(item) ? item.id : NAV.find(c => c.parent === item.id && allowed(c))!.id);
  const current = NAV.find(n => n.id === section)!;
  const pendingCount = orders.filter(o => o.status === 'awaiting_transport_fee').length;
  const toVerifyCount = orders.filter(isPaymentNotification).length;

  const canConfirm = may('payments.view');
  const newOrders = may('orders.accept') ? pendingCount : 0;

  // Waiting notifications in the browser tab title, so they show even when the tab is in the background.
  useEffect(() => {
    const original = document.title;
    return () => { document.title = original; };
  }, []);
  useEffect(() => {
    const base = 'SEYLAT Admin';
    const waiting = [
      newOrders > 0 ? `(${newOrders}) New order${newOrders === 1 ? '' : 's'}` : '',
      canConfirm && toVerifyCount > 0 ? `(${toVerifyCount}) Payment notification${toVerifyCount === 1 ? '' : 's'}` : '',
      support.unread > 0 ? `(${support.unread}) Customer message${support.unread === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    document.title = [...waiting, base].join(' · ');
  }, [toVerifyCount, canConfirm, support.unread, newOrders]);

  const go = (s: AdminSection) => {
    if (s === 'messages') setOpenChat(c => ({ id: null, n: c.n }));
    setSection(s);
    setMenuOpen(false);
    document.getElementById('admin-main')?.scrollTo({ top: 0 });
  };

  // Staff Management can be opened on one person's or one appointment's activity.
  const [accessView, setAccessView] = useState<{ view?: AccessView; n: number }>({ n: 0 });
  const openAccess = (view?: AccessView) => { setAccessView(v => ({ view, n: v.n + 1 })); go('access'); };

  const goToChat = (id: string) => {
    go('messages');
    setOpenChat(c => ({ id, n: c.n + 1 }));
  };
  const openAlert = (a: StaffAlertItem) => {
    if (a.area === 'staff') openAccess({ tab: a.kind === 'failed_sign_ins' ? 'security' : 'history' });
    else if (a.conversationId) goToChat(a.conversationId);
    else if (a.kind === 'payment_submitted' && !a.done) go('payment-notifications');
    else if (orders.some(o => o.id === a.orderId)) setOpenOrderId(a.orderId!);
    else go('delivered-orders'); // delivered since; those open with the Sales Statistics password
  };

  // Alerts about the order on screen count as read.
  const { items: alertItems, markRead: markAlertsRead } = staffAlerts;
  useEffect(() => {
    if (openOrderId) markAlertsRead(alertItems.filter(a => a.orderId === openOrderId && !a.read));
  }, [openOrderId, alertItems, markAlertsRead]);

  // An alert was tapped while the dashboard was already open.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'seylat-open') return;
      const url = new URL(String(e.data.url), window.location.origin);
      if (!url.pathname.startsWith('/admin')) return;
      const chat = url.searchParams.get('chat');
      if (chat) return goToChat(chat);
      const order = url.searchParams.get('order');
      if (order) { go('dashboard'); setOpenOrderId(order); return; }
      const s = url.searchParams.get('section');
      if (s && NAV.some(n => n.id === s)) go(s as AdminSection);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  const openOrder = orders.find(o => o.id === openOrderId);
  const orderView = ORDER_VIEWS[section];

  const content = !allowed(current) ? (
    <NoAccess area={current.label.toLowerCase()} />
  ) : orderView === 'delivered' ? (
    <StatsGate title="Delivered Orders" note="Completed orders show what the business has sold, so they open with the Sales Statistics password.">
      <OrdersSection view={orderView} openOrderId={openOrderId} setOpenOrderId={setOpenOrderId} />
    </StatsGate>
  ) : orderView ? (
    <OrdersSection view={orderView} openOrderId={openOrderId} setOpenOrderId={setOpenOrderId} />
  ) : section === 'dashboard' ? (
    <>
      <ReturnSummary go={go} onHistory={delegationId => openAccess({ tab: 'history', delegationId })} onStaff={by => openAccess({ tab: 'history', by })} />
      <OverviewSection go={go} openOrder={setOpenOrderId} />
    </>
  ) : section === 'alerts' ? (
    <AlertsSection onOpen={openAlert} />
  ) : section === 'products' ? (
    <ProductsSection />
  ) : section === 'inventory' ? (
    <InventorySection />
  ) : section === 'customers' ? (
    <CustomersSection openOrder={setOpenOrderId} />
  ) : section === 'messages' ? (
    <MessagesSection key={openChat.n} openId={openChat.id} />
  ) : section === 'announcements' || section === 'notifications' ? (
    <OutboxSection key={section} channel={section} />
  ) : section === 'homepage' ? (
    <HomepageSection />
  ) : section === 'reports' ? (
    <StatsGate title="Sales & Reports"><ReportsSection /></StatsGate>
  ) : section === 'payments' ? (
    <PaymentsSection />
  ) : section === 'payment-notifications' ? (
    <PaymentNotificationsSection openOrder={setOpenOrderId} />
  ) : section === 'funds' ? (
    <StatsGate title="Fund Tracking"><FundTrackingSection /></StatsGate>
  ) : section === 'discounts' ? (
    <DiscountsSection />
  ) : section === 'access' ? (
    <AccessSection key={accessView.n} view={accessView.view} />
  ) : (
    <SettingsSection />
  );

  const navList = (
    <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
      {visibleNav.map(item => {
        const Icon = item.icon;
        const active = item.id === section;
        const child = visibleNav.some(p => p.id === item.parent);
        return (
          <button
            key={item.id}
            onClick={() => (item.id === 'access' ? openAccess() : go(target(item)))}
            aria-current={active ? 'page' : undefined}
            className={`w-full flex items-center gap-3 rounded-xl font-semibold transition-colors ${
              child ? 'pl-10 pr-3 min-h-[36px] text-[13px]' : 'px-3 min-h-[42px] text-sm'
            } ${active ? 'bg-emerald-500/15 text-white' : child ? 'text-emerald-100/65 hover:bg-white/5 hover:text-white' : 'text-emerald-100/85 hover:bg-white/5 hover:text-white'}`}
          >
            <Icon className={`${child ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 ${active ? 'text-emerald-300' : ''}`} />
            <span className="flex-1 text-left">{item.label}</span>
            {(item.id === 'payments' || item.id === 'payment-notifications') && toVerifyCount > 0 && (
              <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums">{toVerifyCount}</span>
            )}
            {item.id === 'alerts' && staffAlerts.unread > 0 && (
              <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums">{staffAlerts.unread > 99 ? '99+' : staffAlerts.unread}</span>
            )}
            {item.id === 'messages' && support.unread > 0 && (
              <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums">{support.unread}</span>
            )}
            {item.id === 'pending-orders' && pendingCount > 0 && (
              <span className="text-[10px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1.5 py-0.5 tabular-nums">{pendingCount}</span>
            )}
          </button>
        );
      })}
      <button
        onClick={() => requestSignOut()}
        className="w-full mt-2 flex items-center gap-3 px-3 min-h-[42px] rounded-xl text-sm font-bold text-rose-100 bg-rose-500/10 border border-rose-400/25 hover:bg-rose-500/20"
      >
        <LogOut className="w-4 h-4 shrink-0" /> <span className="flex-1 text-left">Logout</span>
      </button>
    </nav>
  );

  const position = staffUser && positionOf(staffUser, now);
  const footer = (
    <div className="p-3 border-t border-white/10 space-y-1">
      <div className="px-3 py-2 flex items-center gap-2.5" title="Signed in account">
        <span className="w-8 h-8 rounded-lg bg-amber-400 text-amber-950 text-xs font-extrabold flex items-center justify-center shrink-0">
          {(staffUser?.name ?? '?').trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">{staffUser?.name}</p>
          <p className="text-[11px] text-amber-300 font-semibold truncate">{position && position !== 'customer' ? positionLabel(position) : ''}</p>
        </div>
      </div>
      <button onClick={() => requestSignOut('switch')} className="w-full flex items-center gap-3 px-3 min-h-[40px] rounded-xl text-sm text-emerald-100/80 hover:bg-white/5">
        <Repeat className="w-4 h-4" /> Switch account
      </button>
    </div>
  );

  const bell = alerted && (
    <button onClick={() => go('alerts')} aria-label={staffAlerts.unread > 0 ? `Alerts, ${staffAlerts.unread} unread` : 'Alerts'} title="Alerts" className="relative min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/10">
      <Bell className="w-5 h-5" />
      {staffAlerts.unread > 0 && <span className="absolute top-1 right-0.5 min-w-[16px] text-center text-[9px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1 tabular-nums">{staffAlerts.unread > 99 ? '99+' : staffAlerts.unread}</span>}
    </button>
  );

  const brand = (
    <div className="px-5 h-16 flex items-center gap-2 border-b border-white/10 shrink-0">
      <span className="w-8 h-8 rounded-xl bg-emerald-500 text-emerald-950 font-extrabold flex items-center justify-center">S</span>
      <div>
        <p className="text-sm font-extrabold text-white leading-tight">{storeProfile.name}</p>
        <p className="text-[10px] text-emerald-300 uppercase tracking-wider">Admin</p>
      </div>
      <span className="ml-auto -mr-2 text-white">{bell}</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-gradient-to-b from-emerald-950 to-slate-950 h-screen sticky top-0">
        {brand}
        {navList}
        {footer}
      </aside>

      {/* Phone / tablet top bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-emerald-950 text-white h-14 px-3 flex items-center justify-between pt-[env(safe-area-inset-top)]">
        <button onClick={() => setMenuOpen(true)} aria-label="Open menu" className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/10">
          <Menu className="w-5 h-5" />
        </button>
        <p className="text-sm font-bold flex-1 min-w-0 truncate px-1">{current.label}</p>
        <div className="flex items-center shrink-0">
        {may('customers.reply') && (
          <button onClick={() => go('messages')} aria-label={`${support.unread} unread customer conversations`} className="relative min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/10">
            <MessagesSquare className="w-5 h-5" />
            {support.unread > 0 && <span className="absolute top-1.5 right-1.5 text-[9px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1 tabular-nums">{support.unread}</span>}
          </button>
        )}
        {canConfirm && (
          <button onClick={() => go('payment-notifications')} aria-label={`${toVerifyCount} payment notifications waiting`} className="relative min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/10">
            <Wallet className="w-5 h-5" />
            {toVerifyCount > 0 && <span className="absolute top-1.5 right-1.5 text-[9px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1 tabular-nums">{toVerifyCount}</span>}
          </button>
        )}
        {may('orders.view') && <button onClick={() => go('pending-orders')} aria-label={`${pendingCount} new orders waiting for a transport fee`} className="relative min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/10">
          <Clock className="w-5 h-5" />
          {pendingCount > 0 && <span className="absolute top-1.5 right-1.5 text-[9px] font-extrabold bg-amber-400 text-amber-950 rounded-full px-1 tabular-nums">{pendingCount}</span>}
        </button>}
        {bell}
        </div>
      </header>

      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-gradient-to-b from-emerald-950 to-slate-950 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between pr-2">
              {brand}
              <button onClick={() => setMenuOpen(false)} aria-label="Close menu" className="min-h-[44px] min-w-[44px] flex items-center justify-center text-emerald-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            {navList}
            {footer}
          </aside>
        </div>
      )}

      <main id="admin-main" className="flex-1 min-w-0 p-4 sm:p-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="max-w-6xl mx-auto"><OperatorPanel onActivity={by => openAccess({ tab: 'history', by })} /><StatsUnlockedBar />{alerted && <SoundNotice />}{content}</div>
      </main>

      <AccessEndedNotice />

      {/* Order details opened from the dashboard or a customer profile */}
      {openOrder && !orderView && <OrderDetail order={openOrder} onClose={() => setOpenOrderId(null)} />}
    </div>
  );
};
