import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where, limit as limitTo } from 'firebase/firestore';
import { db } from '../../../services/firebase';
import { CustomerAgreement, CustomerDiscount, DiscountRecord, InventoryTransaction, LoginActivity, OrderEditRecord, PaymentRecord, PriceChange, UserProfile } from '../../../types';

interface Live<T> {
  data: T[];
  loading: boolean;
  error: string | null;
}

function useLiveQuery<T>(build: (() => ReturnType<typeof query>) | null, deps: unknown[]): Live<T> {
  const [state, setState] = useState<Live<T>>({ data: [], loading: Boolean(build), error: null });
  useEffect(() => {
    if (!build) {
      setState({ data: [], loading: false, error: null });
      return;
    }
    setState(s => ({ ...s, loading: true }));
    return onSnapshot(
      build(),
      snap => setState({ data: snap.docs.map(d => ({ ...(d.data() as T), id: d.id })), loading: false, error: null }),
      err => {
        console.error(err);
        setState({ data: [], loading: false, error: err.code === 'permission-denied' ? 'You do not have permission to view this.' : err.message });
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Customer profiles only (the rules refuse a staff member listing other staff unless they are the owner). */
export const useCustomers = (enabled: boolean) =>
  useLiveQuery<UserProfile>(enabled ? () => query(collection(db, 'users'), where('role', '==', 'customer')) : null, [enabled]);

/** Admin profiles, for the owner's staff management. */
export const useAdmins = (enabled: boolean) =>
  useLiveQuery<UserProfile>(enabled ? () => query(collection(db, 'users'), where('role', '==', 'admin')) : null, [enabled]);

export const useInventoryLog = (enabled: boolean, productId?: string, max = 200) =>
  useLiveQuery<InventoryTransaction>(
    enabled
      ? () =>
          productId
            ? query(collection(db, 'inventoryTransactions'), where('productId', '==', productId), limitTo(max))
            : query(collection(db, 'inventoryTransactions'), orderBy('at', 'desc'), limitTo(max))
      : null,
    [enabled, productId, max]
  );

export const usePriceHistory = (enabled: boolean, max = 200) =>
  useLiveQuery<PriceChange>(enabled ? () => query(collection(db, 'priceHistory'), orderBy('at', 'desc'), limitTo(max)) : null, [enabled, max]);

export interface MailLogEntry {
  id: string;
  type: string;
  audience: 'customer' | 'admin';
  to: string;
  deliveredTo?: string;
  testRedirect?: boolean;
  subject?: string;
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'disabled' | 'blocked' | 'skipped';
  attempts: number;
  lastError?: string | null;
  createdAt: string;
  sentAt?: string;
  refs?: Record<string, string>;
}

/** The latest emails the server sent, skipped or failed to send (owner only). */
export const useMailLog = (enabled: boolean, max = 50) =>
  useLiveQuery<MailLogEntry>(enabled ? () => query(collection(db, 'mailLog'), orderBy('createdAt', 'desc'), limitTo(max)) : null, [enabled, max]);

/** Purchase costs, keyed by product id (staff with products or reports access only). */

/** Recent staff sign-ins, newest first (owner only). */
export const useLoginActivity = (enabled: boolean, max = 100) =>
  useLiveQuery<LoginActivity>(enabled ? () => query(collection(db, 'loginActivity'), orderBy('at', 'desc'), limitTo(max)) : null, [enabled, max]);

/** The permanent payment history, newest first (staff allowed to handle payments or see reports). */
export const usePaymentRecords = (enabled: boolean, orderId?: string) =>
  useLiveQuery<PaymentRecord>(
    enabled ? () => (orderId ? query(collection(db, 'paymentRecords'), where('orderId', '==', orderId)) : query(collection(db, 'paymentRecords'), orderBy('at', 'desc'), limitTo(2000))) : null,
    [enabled, orderId]
  );

/** Customers' special account discounts (staff with the discounts permission). */
export const useCustomerDiscounts = (enabled: boolean) =>
  useLiveQuery<CustomerDiscount>(enabled ? () => query(collection(db, 'customerDiscounts')) : null, [enabled]);

/** The permanent discount history, newest first. */
export const useDiscountRecords = (enabled: boolean, max = 1000) =>
  useLiveQuery<DiscountRecord>(enabled ? () => query(collection(db, 'discountRecords'), orderBy('at', 'desc'), limitTo(max)) : null, [enabled, max]);

/** Staff changes to one order (created / edited), oldest first. */
export const useOrderEdits = (enabled: boolean, orderId: string) => {
  const live = useLiveQuery<OrderEditRecord>(enabled ? () => query(collection(db, 'orderEdits'), where('orderId', '==', orderId)) : null, [enabled, orderId]);
  return { ...live, data: [...live.data].sort((a, b) => a.at.localeCompare(b.at)) };
};

/** Customers' special arrangements (negotiated prices and quantity limits). */
export const useCustomerAgreements = (enabled: boolean) =>
  useLiveQuery<CustomerAgreement & { id: string }>(enabled ? () => query(collection(db, 'customerAgreements')) : null, [enabled]);
