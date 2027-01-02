import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Product,
  Category,
  UNCATEGORIZED,
  CartItem,
  Order,
  StoreProfile,
  ProductCategory,
  DeliveryAddress,
  UserProfile,
  AdminPermission,
  ALL_ADMIN_PERMISSIONS,
  PaymentMethod,
  CustomerDiscount,
  SupportOrderRef,
  SupportProductRef,
  Portion,
  AlertPrefs,
  ActiveDelegation,
  DelegatedPermission,
  rolesOf,
} from '../types';
import { INITIAL_STORE_PROFILE } from '../data/initialData';
import { DEFAULT_CATEGORIES, UNCATEGORIZED_LABEL } from '../data/categories';
import { db, auth, describeFirebaseError } from '../services/firebase';
import { collection, onSnapshot, doc, updateDoc, query, where, writeBatch } from 'firebase/firestore';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import * as authService from '../services/auth';
import * as ops from '../services/operations';
import { customerOrderNotice, isProductAvailable, isProductForSale, normalizeOrder, nowIso, toTime, UNDELIVERED_STATUSES } from '../utils/format';
import { actingPermissions, coveredBy, positionOf } from '../utils/delegation';
import { useAccessNotice } from './useAccessNotice';
import { cannotDivideText, itemCount, lineValue, minUnits, mostUnits, portionForUnits, quantityLabel, unitsLabel, unitsOf, withUnits } from '../utils/purchaseOptions';
import { StatsLock, useStatsLock } from './useStatsLock';
import { SupportDesk, useSupportDesk } from './useSupportDesk';
import { Support, useSupport } from './useSupport';
import { ChatScope } from '../services/support';
import { Inbox, useInbox } from './useInbox';
import { StaffAlerts, useStaffAlerts } from './useStaffAlerts';
import { DEFAULT_PREFS, saveAlertPrefs, watchAlertPrefs } from '../services/alertPrefs';
import { setNoticeFailureHandler } from '../services/inbox';
import { resumeAlerts } from '../services/push';
import { recordActivity } from '../services/activity';
import { serverNow } from '../services/time';
import { StaffSessionState, useStaffSession } from './useStaffSession';
import { StaffOffice, useStaffOffice } from './useStaffOffice';

interface Toast {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'alert';
}

/**
 * Screens of the customer app.
 * The bottom navigation shows 'shop' (Home), 'categories', 'account' (You) and 'cart'.
 * 'tracking', 'support', 'announcements' and 'notifications' are reached from inside those screens or the top bar.
 */
export type AppTab = 'shop' | 'categories' | 'account' | 'cart' | 'tracking' | 'support' | 'announcements' | 'notifications';

const APP_TABS: AppTab[] = ['shop', 'categories', 'account', 'cart', 'tracking', 'support', 'announcements', 'notifications'];

type ToastType = 'success' | 'info' | 'alert';

/** conversationId opens a chat the customer already has. */
export interface SupportTarget { product?: SupportProductRef; order?: SupportOrderRef; conversationId?: string }

interface AppContextType {
  // Routing between the customer app ('/') and the admin app ('/admin')
  currentRoute: string;
  navigateTo: (route: string) => void;

  // Session
  /** False until Firebase has said whether someone is signed in and their profile has loaded. */
  authReady: boolean;
  /** The signed-in person's profile, whatever their role. */
  profile: UserProfile | null;
  /** The signed-in customer, or null when nobody (or a staff member) is signed in. */
  currentUser: UserProfile | null;
  /** The signed-in admin or owner, or null. */
  staffUser: UserProfile | null;
  isOwner: boolean;
  can: (area: AdminPermission) => boolean;
  /** One single thing this person may do now, through their normal permissions or temporary Acting Admin access. */
  may: (item: DelegatedPermission) => boolean;
  /** Temporary Acting Admin access that is in force now, or null. */
  acting: ActiveDelegation | null;
  /** The database's time, moved on every half minute while temporary access is around. */
  now: number;
  session: StaffSessionState;
  /** The owner's view of the staff: accounts, appointments, sessions and wrong passwords. */
  office: StaffOffice;
  /** Makes the signed-in person prove who they are again. Locks Sales Statistics. */
  confirmIdentity: (password: string) => Promise<void>;
  /** The Sales Statistics password lock. Delivered orders are not in `orders` for staff while it is locked. */
  stats: StatsLock;
  /** Customer care messages for this person: their own as a customer, all open ones as customer care staff. */
  support: Support;
  /** The customer's announcements and notifications. */
  inbox: Inbox;
  /** Staff: new orders, payments and messages. */
  staffAlerts: StaffAlerts;
  /** How this person wants to be alerted: sound, volume and what about. */
  alertPrefs: AlertPrefs;
  setAlertPrefs: (changes: Partial<AlertPrefs>) => void;
  /** Customer care staff: whether customers see them as available. */
  supportDesk: SupportDesk;
  /** What Chat with us should open with, until that screen has picked it up. */
  supportTarget: SupportTarget | null;
  /** Opens Chat with us, optionally about a product or order. null clears a target already handled. */
  openSupport: (target?: SupportTarget | null) => void;
  /** An actor record for audit fields. */
  actor: ops.Actor | null;
  /** The signed-in customer's own special discount (applied automatically to their orders), or null. */
  myDiscount: CustomerDiscount | null;

  signIn: (identifier: string, password: string) => Promise<UserProfile | null>;
  registerCustomer: (input: authService.CustomerRegistration) => Promise<UserProfile>;
  signInStaffWithGoogle: () => Promise<UserProfile>;
  requestPasswordReset: (identifier: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Asks the person to confirm before signing out. "switch" explains how to change to another account. */
  requestSignOut: (mode?: 'logout' | 'switch') => void;
  signOutRequest: 'logout' | 'switch' | null;
  cancelSignOut: () => void;
  confirmSignOut: () => Promise<void>;

  // Customer account
  updateCustomerProfile: (updates: Partial<Pick<UserProfile, 'name' | 'email' | 'phone' | 'savedAddresses' | 'favoriteProductIds' | 'marketingEmails'>>, successMessage?: string) => Promise<boolean>;
  addSavedAddress: (address: DeliveryAddress) => Promise<void>;
  updateSavedAddress: (address: DeliveryAddress) => Promise<void>;
  deleteSavedAddress: (addressId: string) => Promise<void>;
  setDefaultAddress: (addressId: string) => Promise<void>;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalMode: 'login' | 'register';
  setAuthModalMode: (mode: 'login' | 'register') => void;
  openAuth: (mode?: 'login' | 'register') => void;
  isAccountDrawerOpen: boolean;
  setIsAccountDrawerOpen: (open: boolean) => void;

  // Store settings
  storeProfile: StoreProfile;
  updateStoreProfile: (updates: Partial<StoreProfile>) => Promise<boolean>;

  // Catalogue
  /** Every product, including deactivated ones (staff screens). */
  allProducts: Product[];
  /** Removed duplicates: shown nowhere, used only to stop them being added again. */
  mergedProducts: Product[];
  /** Editable categories, in shop order (from the database, or the defaults until staff save any). */
  categories: Category[];
  /** True once categories have been saved to the database at least once. */
  categoriesSaved: boolean;
  categoryLabel: (id: string) => string;
  /** Products customers can see. */
  products: Product[];
  productsLoaded: boolean;

  // Cart
  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  /** Products whose price changed since they were added, with the price at that time. */
  cartOldPrices: Map<string, number>;
  /** Adds a number of full units, halves or quarters. Returns false when nothing could be added. */
  /** Quantities are exact amounts in full units: 0.5 is half a carton. */
  addToCart: (product: Product, units?: number, instructions?: string) => boolean;
  /** Sets the exact quantity of a product; 0 takes it out. Returns why when it cannot be changed. */
  setCartUnits: (productId: string, units: number) => string | null;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;

  // Orders
  /** The customer's own orders, or every order for staff who may see them. */
  orders: Order[];
  ordersLoaded: boolean;
  activeOrderId: string | null;
  setActiveOrderId: (id: string | null) => void;
  activeOrder: Order | undefined;
  /** `expectedTotal` is what the customer saw at checkout; the order is refused if it comes out different. */
  placeOrder: (address: DeliveryAddress, paymentMethod: PaymentMethod, expectedTotal: number) => Promise<Order | null>;

  // Customer UI navigation
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  activeCategory: ProductCategory;
  setActiveCategory: (cat: ProductCategory) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedProduct: Product | null;
  setSelectedProduct: (p: Product | null) => void;

  // Device simulation wrapper
  viewMode: 'responsive' | 'mobile-frame';
  setViewMode: (mode: 'responsive' | 'mobile-frame') => void;
  deviceType: 'iphone' | 'android';
  setDeviceType: (device: 'iphone' | 'android') => void;

  // Notifications
  toasts: Toast[];
  showToast: (message: string, type?: ToastType) => void;
  dismissToast: (id: string) => void;

  /** Runs a staff or customer action, shows a toast on success or a readable error on failure. */
  runAction: <T>(action: () => Promise<T>, successMessage?: string) => Promise<T | undefined>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

/** Automatic sign-out: staff after the idle time the owner chose (30 minutes) or 12 hours in total, customers after 30 idle days. */
const SESSION = {
  staffMaxMs: 12 * 60 * 60_000,
  customerIdleMs: 30 * 24 * 60 * 60_000,
  activityKey: 'seylat_last_activity',
};

/** Paid orders on their way to a customer. */
const DELIVERY_STATUSES: Order['status'][] = ['payment_confirmed', 'processing', 'ready', 'out_for_delivery'];

const STORAGE_KEYS = {
  CART: 'seylat_cart_v2',
  ACTIVE_ORDER: 'seylat_active_order_v2',
};

const isAdminPath = () => {
  if (typeof window === 'undefined') return false;
  const { pathname, hash } = window.location;
  return pathname.startsWith('/admin') || hash.startsWith('#/admin') || hash === '#admin';
};

/** The screen named in an alert's link, if it is one an alert may open. */
const alertScreen = (search: string): AppTab | null => {
  if (new URLSearchParams(search).get('chat')) return 'support';
  const open = new URLSearchParams(search).get('open');
  return open === 'announcements' || open === 'notifications' || open === 'support' ? open : null;
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // -------------------------------------------------------------
  // Routing
  // -------------------------------------------------------------
  const [currentRoute, setCurrentRoute] = useState<string>(() => (isAdminPath() ? '/admin' : '/'));

  const navigateTo = useCallback((route: string) => {
    setCurrentRoute(route);
    window.history.pushState(window.history.state, '', route === '/admin' ? '/admin' : '/');
  }, []);

  useEffect(() => {
    const handlePopState = () => setCurrentRoute(isAdminPath() ? '/admin' : '/');
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  // -------------------------------------------------------------
  // Toasts
  // -------------------------------------------------------------
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 5);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), type === 'alert' ? 5200 : 3200);
  }, []);

  const dismissToast = (id: string) => setToasts(prev => prev.filter(t => t.id !== id));

  const runAction = useCallback(async <T,>(action: () => Promise<T>, successMessage?: string) => {
    try {
      const result = await action();
      if (successMessage) showToast(successMessage);
      return result;
    } catch (err) {
      console.error(err);
      showToast(describeFirebaseError(err), 'alert');
      return undefined;
    }
  }, [showToast]);

  // -------------------------------------------------------------
  // Session: Firebase Auth user + Firestore profile (role, status, permissions)
  // -------------------------------------------------------------
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileResolved, setProfileResolved] = useState(false);

  useEffect(() => onAuthStateChanged(auth, user => {
    setFirebaseUser(user);
    setAuthResolved(true);
  }), []);

  // The profile is watched live, so a role, permission or deactivation change applies at once.
  useEffect(() => {
    setProfile(null);
    if (!firebaseUser) {
      setProfileResolved(true);
      return;
    }
    setProfileResolved(false);
    return onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      { includeMetadataChanges: true },
      snap => {
        // Just after sign-up the profile exists only locally until the server saves it. Waiting for
        // the saved copy keeps role-based reads from running before the database knows the role.
        if (snap.metadata.hasPendingWrites) return;
        const data = snap.exists() ? (snap.data() as UserProfile) : null;
        if (data?.status === 'deactivated') {
          showToast('This account has been deactivated. Please contact SEYLAT.', 'alert');
          authService.signOutEverywhere();
          return;
        }
        setProfile(data);
        setProfileResolved(true);
      },
      err => {
        console.error('Profile listener', err);
        setProfileResolved(true);
      }
    );
  }, [firebaseUser, showToast]);

  const authReady = authResolved && profileResolved;
  const isStaff = authService.isStaffRole(profile?.role);
  const currentUser = profile?.role === 'customer' ? profile : null;
  const staffUser = isStaff ? profile : null;
  const isOwner = profile?.role === 'owner';
  const can = useCallback(
    (area: AdminPermission) => isOwner || (profile?.role === 'admin' && (profile.permissions ?? []).includes(area)),
    [isOwner, profile]
  );
  // Temporary access starts and stops by the database's clock.
  const [now, setNow] = useState(serverNow);
  const delegation = profile?.role === 'admin' ? profile.delegation : undefined;
  const watchClock = Boolean(delegation) || isOwner;
  useEffect(() => {
    setNow(serverNow());
    if (!watchClock) return;
    const timer = window.setInterval(() => setNow(serverNow()), 30_000);
    const next = [delegation?.startsAt, delegation?.endsAt].filter((t): t is number => Boolean(t) && t! > serverNow()).map(t => t - serverNow()).filter(t => t < 24 * 60 * 60_000);
    const exact = next.map(t => window.setTimeout(() => setNow(serverNow()), t + 50));
    return () => { window.clearInterval(timer); exact.forEach(t => window.clearTimeout(t)); };
  }, [watchClock, delegation]);
  const acting = delegation && actingPermissions(profile, now).length ? delegation : null;
  const may = useCallback(
    (item: DelegatedPermission) => isOwner || (profile?.role === 'admin' && (coveredBy(item, profile.permissions ?? []) || Boolean(acting?.permissions.includes(item)))),
    [isOwner, profile, acting]
  );
  const position = profile ? positionOf(profile, now) : null;
  const actor = useMemo<ops.Actor | null>(
    () => (profile && position ? {
      uid: profile.id, name: profile.name, role: position,
      ...(position === 'staff' ? { roles: rolesOf(profile) } : {}), ...(acting ? { delegationId: acting.id } : {}),
    } : null),
    [profile, position, acting]
  );

  const notifyLocked = useCallback((message: string) => showToast(message, 'info'), [showToast]);
  const stats = useStatsLock(isStaff ? actor : null, isStaff && (may('finance.sales') || may('finance.records')), notifyLocked);

  const signOutBecause = useCallback((why: string) => {
    authService.signOutEverywhere().then(() => showToast(why, 'alert'));
  }, [showToast]);
  const session = useStaffSession(firebaseUser, staffUser, actor, now, signOutBecause);
  const office = useStaffOffice(isOwner ? profile : null, actor, now);
  // Somebody just appointed starts at once, not at the next tick of the clock.
  const appointments = office.staff.map(s => s.delegation?.id ?? '').join(' ');
  useEffect(() => setNow(serverNow()), [appointments]);
  const confirmIdentity = async (password: string) => {
    await authService.confirmIdentity(password);
    // The statistics permit belongs to the sign-in before this one.
    if (stats.unlocked) await stats.lock();
  };

  // Customer care answers everything; order staff only what is about an order.
  const chats: ChatScope = may('customers.reply') ? 'all' : 'orders';
  const support = useSupport(profile?.id, currentUser ? 'customer' : staffUser && (chats === 'all' || can('orders')) ? 'staff' : null, chats, showToast);
  useAccessNotice(staffUser, showToast);

  const supportDesk = useSupportDesk(staffUser && may('customers.reply') ? staffUser : null);

  const inbox = useInbox(currentUser, support.conversations, showToast);

  const alertUserId = profile?.id;
  const [alertPrefs, setPrefs] = useState<AlertPrefs>(DEFAULT_PREFS);
  useEffect(() => (alertUserId ? watchAlertPrefs(alertUserId, setPrefs) : undefined), [alertUserId]);
  const setAlertPrefs = (changes: Partial<AlertPrefs>) => {
    if (!alertUserId) return;
    const next = { ...alertPrefs, ...changes };
    setPrefs(next);
    saveAlertPrefs(alertUserId, next).catch(err => {
      console.error('Alert settings', err);
      setPrefs(alertPrefs);
      showToast('Your alert settings could not be saved. Please try again.', 'alert');
    });
  };

  // Alerts on this device come back for people who turned them on here.
  const alertSide = currentUser ? 'customer' : staffUser ? 'staff' : null;
  const alertUid = profile?.id;
  useEffect(() => {
    if (alertUid && alertSide) void resumeAlerts(alertUid, alertSide);
  }, [alertUid, alertSide]);

  useEffect(() => {
    if (!isStaff) return;
    setNoticeFailureHandler(order => showToast(`Order ${order.orderNumber} was saved, but the customer's notification could not be sent. Please tell them yourself.`, 'alert'));
    return () => setNoticeFailureHandler(null);
  }, [isStaff, showToast]);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const openAuth = (mode: 'login' | 'register' = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const signIn = async (identifier: string, password: string) => {
    const result = await authService.signInWithIdentifier(identifier, password);
    showToast(`Welcome back${result?.name ? `, ${result.name.split(' ')[0]}` : ''}!`);
    return result;
  };

  const registerCustomer = async (input: authService.CustomerRegistration) => {
    const created = await authService.registerCustomer(input);
    showToast(`Welcome to SEYLAT, ${created.name.split(' ')[0]}!`);
    return created;
  };

  const signInStaffWithGoogle = async () => {
    const result = await authService.signInStaffWithGoogle();
    showToast(`Signed in as ${result.name}`);
    return result;
  };

  const logout = async () => {
    await stats.lock();
    await authService.signOutEverywhere();
    setActiveOrderId(null);
    showToast('You have been signed out', 'info');
  };

  // -------------------------------------------------------------
  // Store settings
  // -------------------------------------------------------------
  const [storeProfile, setStoreProfile] = useState<StoreProfile>(INITIAL_STORE_PROFILE);
  const storeSymbolRef = useRef('₦');
  storeSymbolRef.current = storeProfile.currencySymbol;

  useEffect(() => onSnapshot(
    doc(db, 'store', 'config'),
    snap => {
      // Until the owner saves settings once, the app shows the defaults that ship with it.
      setStoreProfile(snap.exists() ? { ...INITIAL_STORE_PROFILE, ...(snap.data() as StoreProfile) } : INITIAL_STORE_PROFILE);
    },
    err => console.error('Store settings listener', err)
  ), []);

  const updateStoreProfile = async (updates: Partial<StoreProfile>) => {
    const ok = await runAction(async () => {
      const ref = doc(db, 'store', 'config');
      const payload = { ...updates, updatedAt: nowIso() };
      const batch = writeBatch(db);
      if (isOwner) batch.set(ref, { ...storeProfile, ...payload }, { merge: true });
      else batch.update(ref, payload);
      const changed = (Object.keys(updates) as (keyof StoreProfile)[]).filter(k => JSON.stringify(updates[k]) !== JSON.stringify(storeProfile[k]));
      if (actor) {
        const words = (s: Partial<StoreProfile>) => changed.map(k => `${k}: ${typeof s[k] === 'object' ? 'changed' : String(s[k] ?? 'none').slice(0, 80)}`).join('; ');
        recordActivity(batch, actor, { action: 'settings_changed', area: 'settings', summary: 'Changed the store settings', before: words(storeProfile), after: words(updates) });
      }
      await batch.commit();
      return true;
    }, 'Store settings saved');
    return Boolean(ok);
  };

  // -------------------------------------------------------------
  // Catalogue (one shared collection: the admin edits exactly what customers see)
  // -------------------------------------------------------------
  const [productRecords, setProductRecords] = useState<Product[]>([]);
  // Removed duplicates are kept in the database only so old orders and imports still recognise them.
  const allProducts = useMemo(() => productRecords.filter(p => !p.mergedInto), [productRecords]);
  const mergedProducts = useMemo(() => productRecords.filter(p => p.mergedInto), [productRecords]);
  const [productsLoaded, setProductsLoaded] = useState(false);

  useEffect(() => onSnapshot(
    collection(db, 'products'),
    snapshot => {
      setProductRecords(snapshot.docs.map(d => ({ ...(d.data() as Product), id: d.id })));
      setProductsLoaded(true);
    },
    err => {
      console.error('Products listener', err);
      setProductsLoaded(true);
    }
  ), []);

  // Customers see only products that are for sale: active, priced and in stock.
  const products = useMemo(() => allProducts.filter(isProductForSale), [allProducts]);

  const [savedCategories, setSavedCategories] = useState<Category[] | null>(null);
  useEffect(() => onSnapshot(
    collection(db, 'categories'),
    snap => setSavedCategories(snap.empty ? null : snap.docs.map(d => ({ ...(d.data() as Category), id: d.id }))),
    err => console.error('Categories listener', err)
  ), []);
  const categories = useMemo(
    () => [...(savedCategories ?? DEFAULT_CATEGORIES)].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)),
    [savedCategories]
  );
  const categoryLabel = useCallback(
    (id: string) => categories.find(c => c.id === id)?.label ?? (id === UNCATEGORIZED || !id ? UNCATEGORIZED_LABEL : id),
    [categories]
  );
  const productById = useMemo(() => new Map(productRecords.map(p => [p.id, p])), [productRecords]);

  // -------------------------------------------------------------
  // Cart: saved on the device, always priced from the live catalogue
  // -------------------------------------------------------------
  const readSavedCart = (saved: string | null): CartItem[] => {
    try {
      // One line per product: carts saved with separate full, half and quarter lines are joined.
      const lines = new Map<string, CartItem>();
      for (const line of saved ? (JSON.parse(saved) as CartItem[]) : []) {
        const same = lines.get(line.product.id);
        lines.set(line.product.id, same ? { ...same, quantity: same.quantity + line.quantity } : line);
      }
      return [...lines.values()];
    } catch {
      return [];
    }
  };
  const [cartLines, setCartLines] = useState<CartItem[]>(() => {
    try {
      return readSavedCart(localStorage.getItem(STORAGE_KEYS.CART));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(cartLines));
    } catch {
      // Storage full or blocked; the cart still works for this visit.
    }
  }, [cartLines]);

  // Two open tabs share one cart, so neither saves an old copy over the other's changes.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.CART) setCartLines(readSavedCart(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // A price or stock change in the catalogue shows up in the cart straight away.
  const cart = useMemo(
    () => cartLines.map(line => {
      const product = productById.get(line.product.id) ?? line.product;
      return { ...withUnits(line, product, line.quantity), product };
    }),
    [cartLines, productById]
  );
  const cartOldPrices = useMemo(
    () => new Map(cartLines.filter(l => (productById.get(l.product.id)?.price ?? l.product.price) !== l.product.price).map(l => [l.product.id, l.product.price])),
    [cartLines, productById]
  );

  const addToCart = (product: Product, units = 1, instructions?: string): boolean => {
    const live = productById.get(product.id) ?? product;
    if (!isProductAvailable(live)) {
      showToast('Sorry, this item is out of stock', 'alert');
      return false;
    }
    if (!portionForUnits(live, units)) {
      showToast(cannotDivideText(live), 'alert');
      return false;
    }
    const inCart = unitsOf(cartLines, live.id);
    const allowed = Math.min(units, mostUnits(live, inCart));
    if (allowed <= 0) {
      showToast(`Only ${unitsLabel(live.stockCount, live.unit)} of ${live.name} available`, 'alert');
      return false;
    }
    setCartLines(prev =>
      prev.some(item => item.product.id === live.id)
        ? prev.map(item =>
            item.product.id === live.id
              ? { ...withUnits(item, live, item.quantity + allowed), product: live, specialInstructions: instructions || item.specialInstructions }
              : item
          )
        : [...prev, withUnits<CartItem>({ product: live, quantity: allowed, ...(instructions ? { specialInstructions: instructions } : {}) }, live, allowed)]
    );
    const added = `Added ${live.name} – ${quantityLabel({ product: live, quantity: allowed })}`;
    showToast(allowed < units ? `${added}. That is all we have in stock` : `${added} to your cart`, allowed < units ? 'info' : 'success');
    return true;
  };

  const removeFromCart = (productId: string) => setCartLines(prev => prev.filter(item => item.product.id !== productId));

  const setCartUnits = (productId: string, units: number): string | null => {
    if (units <= 0) {
      removeFromCart(productId);
      return null;
    }
    const live = productById.get(productId) ?? cartLines.find(item => item.product.id === productId)?.product;
    if (!live) return null;
    const why = !portionForUnits(live, units)
      ? cannotDivideText(live)
      : units > live.stockCount
        ? `Only ${unitsLabel(live.stockCount, live.unit)} of ${live.name} available.`
        : units < minUnits(live)
          ? `The minimum order for ${live.name} is ${unitsLabel(minUnits(live), live.unit)}.`
          : null;
    if (why) {
      showToast(why, 'alert');
      return why;
    }
    setCartLines(prev => prev.map(item => (item.product.id === productId ? withUnits(item, live, units) : item)));
    return null;
  };

  const clearCart = () => setCartLines([]);

  const cartCount = itemCount(cart);
  const cartSubtotal = cart.reduce((acc, item) => acc + lineValue(item), 0);

  // -------------------------------------------------------------
  // Orders: customers read their own; staff with order access read all
  // -------------------------------------------------------------
  // Delivered orders are what every sales figure is worked out from. Staff load them only while Sales
  // Statistics is unlocked, and the database refuses them otherwise.
  const [baseOrders, setOrders] = useState<Order[]>([]);
  const [deliveredOrders, setDeliveredOrders] = useState<Order[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [activeOrderId, setActiveOrderIdState] = useState<string | null>(() => localStorage.getItem(STORAGE_KEYS.ACTIVE_ORDER));
  const setActiveOrderId = (id: string | null) => {
    setActiveOrderIdState(id);
    try {
      if (id) localStorage.setItem(STORAGE_KEYS.ACTIVE_ORDER, id);
      else localStorage.removeItem(STORAGE_KEYS.ACTIVE_ORDER);
    } catch {
      // ignore
    }
  };

  const staffSeesAllOrders = isStaff && (may('orders.view') || may('payments.view') || may('customers.orders'));
  // An Acting Admin given only deliveries sees paid orders on their way to a customer, nothing else.
  const staffSeesDeliveries = isStaff && !staffSeesAllOrders && may('delivery.view');
  const staffSeesDelivered = isStaff && (may('finance.sales') || can('orders') || can('payments') || can('discounts') || can('customers'));
  const profileId = profile?.id;

  useEffect(() => {
    setDeliveredOrders([]);
    if (!staffSeesDelivered || !stats.unlocked) return;
    return onSnapshot(
      query(collection(db, 'orders'), where('status', '==', 'delivered')),
      snap => setDeliveredOrders(snap.docs.map(d => normalizeOrder(d.data(), d.id))),
      err => {
        console.error('Delivered orders listener', err);
        showToast('The sales figures could not be loaded, so Sales Statistics was locked.', 'alert');
        void stats.lock();
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, staffSeesDelivered, stats.unlocked]);

  const orders = useMemo(() => {
    if (!deliveredOrders.length) return baseOrders;
    // An order being marked delivered can be in both lists for a moment; the delivered copy is newer.
    const delivered = new Set(deliveredOrders.map(o => o.id));
    return [...deliveredOrders, ...baseOrders.filter(o => !delivered.has(o.id))].sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt));
  }, [baseOrders, deliveredOrders]);

  const alertAreas = !isStaff ? '' : [
    can('orders') || acting?.permissions.includes('orders.view') ? 'orders' : '',
    can('payments') || acting?.permissions.includes('payments.view') ? 'payments' : '',
    may('customers.reply') ? 'support' : '',
    isOwner ? 'staff' : '',
  ].filter(Boolean).join(',');
  const staffAlerts = useStaffAlerts(staffUser?.id, alertAreas, orders, ordersLoaded, support, showToast);

  // A customer's own account discount (only they and discount staff can read it).
  const [myDiscount, setMyDiscount] = useState<CustomerDiscount | null>(null);
  const customerId = currentUser?.id;
  useEffect(() => {
    setMyDiscount(null);
    if (!customerId) return;
    return onSnapshot(
      doc(db, 'customerDiscounts', customerId),
      snap => setMyDiscount(snap.exists() ? (snap.data() as CustomerDiscount) : null),
      () => setMyDiscount(null)
    );
  }, [customerId]);

  // Customers get an in-app notification whenever their order or payment moves on.
  const lastSeenOrders = useRef<Map<string, Order> | null>(null);
  useEffect(() => {
    lastSeenOrders.current = null;
    setOrders([]);
    setOrdersLoaded(false);
    if (!profileId) {
      setOrdersLoaded(true);
      return;
    }
    const source = staffSeesAllOrders || staffSeesDeliveries
      ? query(collection(db, 'orders'), where('status', 'in', staffSeesAllOrders ? UNDELIVERED_STATUSES : DELIVERY_STATUSES))
      : query(collection(db, 'orders'), where('customerId', '==', profileId));
    return onSnapshot(
      source,
      snapshot => {
        const loaded = snapshot.docs.map(d => normalizeOrder(d.data(), d.id));
        loaded.sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt));
        if (!isStaff) {
          const seen = lastSeenOrders.current;
          if (seen) {
            for (const o of loaded) {
              const prev = seen.get(o.id);
              const notice = prev ? customerOrderNotice(prev, o, storeSymbolRef.current) : null;
              if (notice) showToast(notice, o.paymentStatus === 'rejected' || o.status === 'cancelled' ? 'alert' : 'info');
            }
          }
          lastSeenOrders.current = new Map(loaded.map(o => [o.id, o]));
        }
        setOrders(loaded);
        setOrdersLoaded(true);
      },
      err => {
        console.error('Orders listener', err);
        setOrdersLoaded(true);
      }
    );
  }, [profileId, isStaff, staffSeesAllOrders, staffSeesDeliveries]);

  const activeOrder = orders.find(o => o.id === activeOrderId) ?? orders.find(o => o.status !== 'delivered' && o.status !== 'cancelled');

  const placeOrder = async (address: DeliveryAddress, paymentMethod: PaymentMethod, expectedTotal: number) => {
    if (!currentUser) {
      openAuth('login');
      showToast('Please log in or create an account to place your order', 'info');
      return null;
    }
    const order = await runAction(() => ops.placeOrder({
      customer: currentUser,
      cart,
      products: allProducts,
      store: storeProfile,
      address,
      paymentMethod,
      tip: 0, // no longer asked for; the field stays because earlier orders have one
      expectedTotal,
    }));
    if (!order) return null;
    setActiveOrderId(order.id);
    clearCart();
    setActiveTab('tracking');
    showToast(`Order ${order.orderNumber} received. We'll review your address, add the transportation cost and send your invoice.`);
    return order;
  };

  // -------------------------------------------------------------
  // Customer profile and addresses (saved to Firestore)
  // -------------------------------------------------------------
  const updateCustomerProfile: AppContextType['updateCustomerProfile'] = async (updates, successMessage = 'Profile updated') => {
    if (!profile) return false;
    const ok = await runAction(async () => {
      if (updates.phone !== undefined && updates.phone !== profile.phone) {
        await authService.movePhoneAlias(profile.phone, updates.phone, profile.id, profile.authEmail);
      }
      await updateDoc(doc(db, 'users', profile.id), JSON.parse(JSON.stringify({ ...updates, updatedAt: nowIso() })));
      return true;
    }, successMessage);
    return Boolean(ok);
  };

  const addSavedAddress = async (address: DeliveryAddress) => {
    if (!profile) return;
    const withId: DeliveryAddress = {
      ...address,
      id: address.id || `addr-${Date.now()}`,
      isDefault: profile.savedAddresses.length === 0 ? true : Boolean(address.isDefault),
    };
    const next = (withId.isDefault ? profile.savedAddresses.map(a => ({ ...a, isDefault: false })) : [...profile.savedAddresses]);
    next.push(withId);
    await updateCustomerProfile({ savedAddresses: next }, 'Delivery address saved');
  };

  const updateSavedAddress = async (address: DeliveryAddress) => {
    if (!profile || !address.id) return;
    let next = profile.savedAddresses.map(a => (a.id === address.id ? { ...a, ...address } : a));
    if (address.isDefault) next = next.map(a => ({ ...a, isDefault: a.id === address.id }));
    if (!next.some(a => a.isDefault) && next.length) next[0] = { ...next[0], isDefault: true };
    await updateCustomerProfile({ savedAddresses: next }, 'Delivery address updated');
  };

  const deleteSavedAddress = async (addressId: string) => {
    if (!profile) return;
    const next = profile.savedAddresses.filter(a => a.id !== addressId);
    if (next.length > 0 && !next.some(a => a.isDefault)) next[0] = { ...next[0], isDefault: true };
    await updateCustomerProfile({ savedAddresses: next }, 'Address removed');
  };

  const setDefaultAddress = async (addressId: string) => {
    if (!profile) return;
    await updateCustomerProfile(
      { savedAddresses: profile.savedAddresses.map(a => ({ ...a, isDefault: a.id === addressId })) },
      'Default address updated'
    );
  };

  // -------------------------------------------------------------
  // Customer tabs, with browser/device back-button support
  // -------------------------------------------------------------
  // "View my order" links in customer emails: /?order=<id> opens that order's tracking screen.
  const [emailOrderLink] = useState<string | null>(() =>
    window.location.pathname.startsWith('/admin') ? null : new URLSearchParams(window.location.search).get('order')
  );
  // Alerts on the device open their own screen: /?open=notifications.
  const [activeTab, setActiveTab] = useState<AppTab>(() => (emailOrderLink ? 'tracking' : alertScreen(window.location.search) ?? 'shop'));
  useEffect(() => {
    if (!alertScreen(window.location.search)) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
  }, []);
  useEffect(() => {
    // An alert was tapped while the app was already open.
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'seylat-open') return;
      const url = new URL(String(e.data.url), window.location.origin);
      if (url.pathname.startsWith('/admin')) return; // the admin dashboard handles its own
      const chat = url.searchParams.get('chat');
      if (chat) return openSupport({ conversationId: chat });
      const order = url.searchParams.get('order');
      if (order) setActiveOrderId(order);
      setActiveTab(order ? 'tracking' : alertScreen(url.search) ?? 'shop');
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const isRestoringTabFromHistory = useRef(false);

  useEffect(() => {
    if (!emailOrderLink) return;
    setActiveOrderId(emailOrderLink);
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailOrderLink]);

  useEffect(() => {
    // The order is only readable by its owner, so ask a signed-out visitor to log in first.
    if (emailOrderLink && authReady && !firebaseUser) openAuth('login');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailOrderLink, authReady]);

  useEffect(() => {
    const initialState = window.history.state;
    window.history.replaceState({ ...(initialState ?? {}), tab: activeTab }, '');

    const handleTabPopState = (event: PopStateEvent) => {
      const tab = event.state?.tab as AppTab | undefined;
      if (tab && APP_TABS.includes(tab)) {
        isRestoringTabFromHistory.current = true;
        setActiveTab(tab);
      }
    };
    window.addEventListener('popstate', handleTabPopState);
    return () => window.removeEventListener('popstate', handleTabPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isRestoringTabFromHistory.current) {
      isRestoringTabFromHistory.current = false;
      return;
    }
    if (window.history.state?.tab !== activeTab) {
      window.history.pushState({ tab: activeTab }, '');
    }
  }, [activeTab]);

  const isCartOpen = activeTab === 'cart';
  const setIsCartOpen = (open: boolean) => {
    if (open) setActiveTab('cart');
    else setActiveTab(prev => (prev === 'cart' ? 'shop' : prev));
  };

  const isAccountDrawerOpen = activeTab === 'account';
  const setIsAccountDrawerOpen = (open: boolean) => {
    if (open) setActiveTab('account');
    else setActiveTab(prev => (prev === 'account' ? 'shop' : prev));
  };
  const [activeCategory, setActiveCategory] = useState<ProductCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const [supportTarget, setSupportTarget] = useState<SupportTarget | null>(() => {
    // Tapping an alert about a reply opens that chat: /?chat=<id>.
    const chat = window.location.pathname.startsWith('/admin') ? null : new URLSearchParams(window.location.search).get('chat');
    return chat ? { conversationId: chat } : null;
  });
  const openSupport = useCallback((target?: SupportTarget | null) => {
    setSupportTarget(target ?? null);
    if (target === null) return;
    setSelectedProduct(null);
    setActiveTab('support');
  }, []);

  // -------------------------------------------------------------
  // Device frame (desktop preview of the phone app)
  // -------------------------------------------------------------
  const [viewMode, setViewMode] = useState<'responsive' | 'mobile-frame'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'responsive' : 'mobile-frame'
  );
  const [deviceType, setDeviceType] = useState<'iphone' | 'android'>('iphone');

  // -------------------------------------------------------------
  // Signing out (with confirmation) and automatic session expiry
  // -------------------------------------------------------------
  const [signOutRequest, setSignOutRequest] = useState<'logout' | 'switch' | null>(null);
  const requestSignOut = useCallback((mode: 'logout' | 'switch' = 'logout') => setSignOutRequest(mode), []);
  const cancelSignOut = useCallback(() => setSignOutRequest(null), []);

  /**
   * Ends the session on this device. Only the sign-in is cleared: the account, its orders and
   * addresses stay in the database, and the cart stays on this device.
   */
  const confirmSignOut = async () => {
    const wasStaff = isStaff;
    setSignOutRequest(null);
    await logout();
    // Customers land on the login screen; staff on /admin see the admin login automatically.
    if (!wasStaff || currentRoute !== '/admin') {
      setActiveTab('account');
      openAuth('login');
    }
  };

  useEffect(() => {
    if (!firebaseUser || !profile) return;
    const staff = authService.isStaffRole(profile.role);
    const idleLimit = staff ? session.idleMinutes * 60_000 : SESSION.customerIdleMs;
    const signedInAt = toTime(firebaseUser.metadata.lastSignInTime ?? '') || Date.now();
    let lastWrite = 0;

    const touch = () => {
      const now = Date.now();
      if (now - lastWrite < 15_000) return;
      lastWrite = now;
      localStorage.setItem(SESSION.activityKey, String(now));
    };
    const lastActivity = () => Math.max(Number(localStorage.getItem(SESSION.activityKey)) || 0, signedInAt);

    const check = () => {
      const now = Date.now();
      const idle = now - lastActivity();
      const tooLong = staff && now - signedInAt > SESSION.staffMaxMs;
      if (idle > idleLimit || tooLong) {
        const why = tooLong ? '12 hours' : staff ? `${session.idleMinutes} minutes without activity` : '30 days without activity';
        localStorage.removeItem(SESSION.activityKey);
        authService.signOutEverywhere().then(() => showToast(`For your security you were signed out after ${why}. Please sign in again.`, 'info'));
      }
    };

    check();
    touch();
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach(e => window.addEventListener(e, touch, { passive: true }));
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(check, 30_000);
    return () => {
      events.forEach(e => window.removeEventListener(e, touch));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [firebaseUser, profile?.id, profile?.role, session.idleMinutes, showToast]);

  return (
    <AppContext.Provider
      value={{
        currentRoute,
        navigateTo,
        authReady,
        profile,
        currentUser,
        staffUser,
        isOwner,
        can,
        may,
        acting,
        now,
        session,
        office,
        confirmIdentity,
        actor,
        stats,
        support,
        inbox,
        staffAlerts,
        alertPrefs,
        setAlertPrefs,
        supportDesk,
        supportTarget,
        openSupport,
        myDiscount,
        signIn,
        registerCustomer,
        signInStaffWithGoogle,
        requestPasswordReset: authService.requestPasswordReset,
        changePassword: authService.changePassword,
        logout,
        requestSignOut,
        signOutRequest,
        cancelSignOut,
        confirmSignOut,
        updateCustomerProfile,
        addSavedAddress,
        updateSavedAddress,
        deleteSavedAddress,
        setDefaultAddress,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authModalMode,
        setAuthModalMode,
        openAuth,
        isAccountDrawerOpen,
        setIsAccountDrawerOpen,
        storeProfile,
        updateStoreProfile,
        allProducts,
        mergedProducts,
        categories,
        categoriesSaved: savedCategories !== null,
        categoryLabel,
        products,
        productsLoaded,
        cart,
        cartCount,
        cartSubtotal,
        cartOldPrices,
        addToCart,
        setCartUnits,
        removeFromCart,
        clearCart,
        isCartOpen,
        setIsCartOpen,
        orders,
        ordersLoaded,
        activeOrderId,
        setActiveOrderId,
        activeOrder,
        placeOrder,
        activeTab,
        setActiveTab,
        activeCategory,
        setActiveCategory,
        searchQuery,
        setSearchQuery,
        selectedProduct,
        setSelectedProduct,
        viewMode,
        setViewMode,
        deviceType,
        setDeviceType,
        toasts,
        showToast,
        dismissToast,
        runAction,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export { ALL_ADMIN_PERMISSIONS };

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
