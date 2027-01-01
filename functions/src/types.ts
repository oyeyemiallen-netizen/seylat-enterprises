/**
 * The parts of the app's data model the email system reads. Kept in step with src/types/index.ts
 * in the web app (the functions package is built separately, so it cannot import that file).
 */
export type OrderStatus =
  | 'awaiting_transport_fee'
  | 'awaiting_payment'
  | 'payment_verification'
  | 'payment_confirmed'
  | 'processing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'cash_on_delivery' | 'pos_on_delivery' | 'bank_transfer';
export type PaymentStatus = 'pending' | 'submitted' | 'verifying' | 'partial' | 'paid' | 'rejected' | 'refunded';
export type UserRole = 'customer' | 'admin' | 'owner';
export type AdminPermission = 'orders' | 'payments' | 'discounts' | 'products' | 'inventory' | 'customers' | 'reports' | 'support' | 'announcements';

export interface Product {
  id: string;
  name: string;
  brand?: string;
  category: string;
  price: number;
  unit: string;
  inStock: boolean;
  stockCount: number;
  active?: boolean;
  lowStockThreshold?: number;
}

export interface OrderItem {
  product: { id: string; name: string; price: number; unit?: string; brand?: string };
  /** In full units: one half bag is 0.5. */
  quantity: number;
  /** Missing means full units. */
  portion?: 'full' | 'half' | 'quarter';
}

export interface DeliveryAddress {
  fullName: string;
  phone: string;
  street: string;
  unitApt?: string;
  city: string;
  postalCode?: string;
  deliveryNotes?: string;
}

export interface Courier {
  name: string;
  phone: string;
  vehicle?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  createdAt: string;
  items: OrderItem[];
  status: OrderStatus;
  subtotal: number;
  deliveryFee: number;
  tip: number;
  /** Extra charges staff added, and the fixed bank transfer charge. Missing when there are none. */
  extraCharges?: number;
  charges?: { label: string; amount: number }[];
  bankTransferCharge?: number;
  discount: number;
  total: number;
  deliveryAddress: DeliveryAddress;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  source?: 'app' | 'admin';
  cancelRequest?: { status: 'asked' | 'declined'; at: string };
  paymentSubmission?: { submittedAt: string };
  paidAt?: string;
  paymentReference?: string;
  estimatedDeliveryTimeMinutes?: number;
  courier?: Courier;
  stockDeducted?: boolean;
  stockRestored?: boolean;
  confirmedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
}

export interface UserProfile {
  id: string;
  role: UserRole;
  status: 'active' | 'deactivated';
  name: string;
  email: string;
  phone: string;
  permissions?: AdminPermission[];
  /** Temporary Acting Admin access (see src/utils/delegation.ts in the web app). */
  delegation?: { permissions: string[]; startsAt: number; endsAt: number };
  /** Customer's choice about promotional email. Order, payment and security email ignore it. */
  marketingEmails?: boolean;
}

export interface StoreProfile {
  name: string;
  phone: string;
  email: string;
  address: string;
  currencySymbol: string;
  estimatedDeliveryMin: number;
  estimatedDeliveryMax: number;
  lowStockThreshold?: number;
  /** Owner's switch for the optional daily business summary email. */
  dailySummaryEmail?: boolean;
}
