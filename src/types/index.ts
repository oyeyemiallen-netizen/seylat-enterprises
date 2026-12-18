/**
 * A category id. Categories are editable by staff and stored in categories/{id}; "all" is the shop's
 * "everything" filter and "uncategorized" holds products no one has sorted yet.
 */
export type ProductCategory = string;

export const ALL_CATEGORY = 'all';
export const UNCATEGORIZED = 'uncategorized';

/** An editable product category, at categories/{id}. Renaming changes only the label, so products follow. */
export interface Category {
  id: string;
  label: string;
  /** Position in the shop's category list (lower first). */
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  name: string;
  /** Manufacturer or brand, e.g. "Indomie". Optional. */
  brand?: string;
  category: ProductCategory;
  /** SP (Selling Price): the only product price. What customers see and pay. 0 with needsPrice means not set yet. */
  price: number;
  description: string;
  unit: string; // e.g. "500g loaf", "12 oz bottle", "1 box"
  imageUrl: string;
  inStock: boolean;
  stockCount: number;
  prepTimeMinutes: number;
  badge?: string; // e.g. "Artisan Choice", "Farm Fresh", "Best Seller"
  featured?: boolean;
  /** false hides the product from customers without deleting it. Missing means active. */
  active?: boolean;
  /** Stock at or below this is "low stock". Missing means the store default. */
  lowStockThreshold?: number;
  createdAt?: string;
  updatedAt?: string;
  stockUpdatedAt?: string;
  /** DEMO DATA: sample product for testing, not a real SEYLAT product or price. Remove with "Delete demo products". */
  isDemo?: boolean;
  /** No confirmed selling price yet. Hidden from customers until staff set a price. */
  needsPrice?: boolean;
  /** Where the product came from, e.g. "qb-pos-import" for the QuickBooks POS spreadsheet. */
  source?: string;
  /** Staff classification: sold retail, wholesale (cartons, bulk) or both. Missing means retail. Admin-only for now. */
  saleType?: ProductSaleType;
}

export type ProductSaleType = 'retail' | 'wholesale' | 'both';
export const SALE_TYPE_LABELS: Record<ProductSaleType, string> = { retail: 'Retail', wholesale: 'Wholesale', both: 'Retail & wholesale' };
/** A product's classification; products saved before it existed count as retail. */
export const saleTypeOf = (p: Pick<Product, 'saleType'>): ProductSaleType => p.saleType ?? 'retail';

export interface CartItem {
  /** Snapshot of the product. In an order this keeps the price agreed at checkout. */
  product: Product;
  quantity: number;
  specialInstructions?: string;
}

/** The order lifecycle shown to customers and managed by admins. */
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
/**
 * Payment is always confirmed by hand; nothing here is set by a payment gateway.
 * pending: awaiting payment. submitted: the customer says they paid. verifying: staff are checking
 * the bank account. partial: some money confirmed, balance outstanding. paid: confirmed in full by
 * authorised staff. rejected: could not be verified. refunded: paid, then refunded.
 */
export type PaymentStatus = 'pending' | 'submitted' | 'verifying' | 'partial' | 'paid' | 'rejected' | 'refunded';

/**
 * A delivery address. On an order, fullName and phone are copied from the customer's registered
 * account at checkout; customers never type them again.
 */
export interface DeliveryAddress {
  id?: string;
  isDefault?: boolean;
  /** Optional name for a saved address, e.g. Home or Shop. */
  label?: string;
  fullName: string;
  phone: string;
  street: string;
  /** Older addresses: flat or landmark in one field. New addresses use landmark. */
  unitApt?: string;
  /** Landmark or nearby location (optional). */
  landmark?: string;
  city: string;
  postalCode: string;
  /** Extra delivery instructions (optional). */
  deliveryNotes?: string;
  dropOffType: 'leave_at_door' | 'hand_in_person' | 'meet_outside';
}

export type UserRole = 'customer' | 'admin' | 'owner';
export type AccountStatus = 'active' | 'deactivated';

/** Areas of the admin dashboard an owner can grant to an admin. */
export type AdminPermission = 'orders' | 'payments' | 'discounts' | 'products' | 'inventory' | 'customers' | 'reports';
export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = ['orders', 'payments', 'discounts', 'products', 'inventory', 'customers', 'reports'];

/**
 * Job roles for staff (stored as role 'admin' plus staffRole). Each role is a preset of permissions;
 * the owner can still tick or untick individual areas, which makes the role "custom".
 */
export type StaffRole = 'manager' | 'sales' | 'inventory' | 'custom';

export const STAFF_ROLES: { id: Exclude<StaffRole, 'custom'>; label: string; summary: string; permissions: AdminPermission[] }[] = [
  { id: 'manager', label: 'Admin / Manager', summary: 'Orders, payment confirmation, discounts, products and prices, inventory, customers and reports.', permissions: ['orders', 'payments', 'discounts', 'products', 'inventory', 'customers', 'reports'] },
  { id: 'sales', label: 'Sales staff', summary: 'Views and processes customer orders and sees the customer details needed for them.', permissions: ['orders', 'customers'] },
  { id: 'inventory', label: 'Inventory staff', summary: 'Updates stock, records stock movements and sees low-stock alerts.', permissions: ['inventory'] },
];

export const staffRoleLabel = (p: Pick<UserProfile, 'role' | 'staffRole'>) =>
  p.role === 'owner' ? 'Owner'
  : p.role === 'customer' ? 'Customer'
  : STAFF_ROLES.find(r => r.id === p.staffRole)?.label ?? 'Admin (custom access)';

/** Matches a set of permissions to a preset role, or "custom". */
export const roleForPermissions = (perms: AdminPermission[]): StaffRole =>
  STAFF_ROLES.find(r => r.permissions.length === perms.length && r.permissions.every(p => perms.includes(p)))?.id ?? 'custom';

/** One staff sign-in, at loginActivity/{id}. Append-only; only the owner can read it. */
export interface LoginActivity {
  id: string;
  uid: string;
  name: string;
  role: UserRole;
  staffRole?: StaffRole;
  method: 'password' | 'google';
  at: string;
  device: string;
}

/** A signed-in person's profile, stored in Firestore at users/{uid}. */
export interface UserProfile {
  id: string;
  role: UserRole;
  status: AccountStatus;
  name: string;
  /** Contact email; may be empty for phone-only customers. */
  email: string;
  phone: string;
  /** The email Firebase Auth signs this account in with (a generated one for phone-only accounts). */
  authEmail: string;
  savedAddresses: DeliveryAddress[];
  favoriteProductIds: string[];
  /** Opt-in to promotional email. Order, payment and security email are always sent. */
  marketingEmails?: boolean;
  createdAt: string;
  updatedAt?: string;
  /** Admins only: the areas they may manage. Owners have every permission. */
  permissions?: AdminPermission[];
  /** Admins only: their job role (a preset of permissions). */
  staffRole?: StaffRole;
  /** Admins only: login username, if one was set. */
  username?: string;
  createdBy?: string;
}

/** Kept for the customer-facing components that already use this name. */
export type CustomerUser = UserProfile;

export interface Courier {
  name: string;
  phone: string;
  vehicle?: string;
}

export interface OrderStatusChange {
  status: OrderStatus;
  at: string;
  by: string;
  byName?: string;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  createdAt: string;
  updatedAt?: string;
  items: CartItem[];
  status: OrderStatus;
  subtotal: number;
  deliveryFee: number;
  tip: number;
  /** Total discount on the products, in naira. Only staff with the discounts permission set it (or the customer's own account discount, applied automatically). */
  discount: number;
  total: number;
  /** How the discount is made up. Missing or empty when there is no discount. */
  discountLines?: DiscountLine[];
  discountUpdatedAt?: string;
  discountUpdatedBy?: string;
  discountUpdatedByName?: string;
  deliveryAddress: DeliveryAddress;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  /** When payment was confirmed by staff (same as paymentConfirmedAt). */
  paidAt?: string;
  /** Bank transfer reference, POS receipt number or cash note, recorded when payment is verified. */
  paymentReference?: string;
  /** Transportation cost, entered by staff after reviewing the address (stored in deliveryFee). */
  transportFeeSetAt?: string;
  transportFeeSetBy?: string;
  transportFeeSetByName?: string;
  /** When the invoice (with the final amount) was issued to the customer. */
  invoiceIssuedAt?: string;
  /** What the customer reported after paying. Never confirms payment by itself. */
  paymentSubmission?: PaymentSubmission;
  /** Shown to the customer when staff could not verify their payment. */
  paymentRejectionReason?: string;
  paymentConfirmedAt?: string;
  paymentConfirmedBy?: string;
  paymentConfirmedByName?: string;
  /** Official receipt number. Only exists once authorised staff have confirmed the full payment. */
  receiptNumber?: string;
  /** Money confirmed by staff so far (verified only; customer claims never count). */
  amountReceived?: number;
  estimatedDeliveryTimeMinutes: number;
  courier?: Courier;
  statusHistory: OrderStatusChange[];
  /** True once confirming the order has taken its items out of inventory. */
  stockDeducted: boolean;
  /** True once a cancelled order has put its items back into inventory. */
  stockRestored?: boolean;
  confirmedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  cancelledBy?: string;
}

export type DiscountType = 'percent' | 'fixed';

/** One part of an order's discount: off one product line, or off the whole order. */
export interface DiscountLine {
  scope: 'order' | 'product';
  /** For product lines: which product in the order. */
  productId?: string;
  productName?: string;
  type: DiscountType;
  /** Percent (1–100) or naira amount, as entered. */
  value: number;
  /** Naira taken off by this line, worked out from the value. */
  amount: number;
  /** customer: the customer's account discount, applied automatically. manual: added by staff on this order. */
  source: 'customer' | 'manual';
  /** Who gave it: the staff member who set the account discount or applied it to the order. */
  approvedBy: string;
  approvedByName: string;
}

/**
 * A registered customer's special discount, at customerDiscounts/{customerId}. Applied automatically
 * to the products in every order they place while active. Readable only by that customer and by
 * staff with the discounts permission; only those staff can create, change or remove it.
 */
export interface CustomerDiscount {
  customerId: string;
  customerName: string;
  type: DiscountType;
  value: number;
  active: boolean;
  createdAt: string;
  createdBy: string;
  createdByName: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
}

/** Permanent record of a discount given, at discountRecords/{id}. Append-only. Staff only. */
export interface DiscountRecord {
  id: string;
  kind: 'order' | 'account';
  /** order: applied (new), changed, removed, auto (account discount on a new order). account: assigned, changed, removed. */
  action: 'applied' | 'changed' | 'removed' | 'auto' | 'assigned';
  customerId: string;
  customerName: string;
  orderId?: string;
  orderNumber?: string;
  /** Order amount before any discount (products + transport + tip). */
  originalAmount?: number;
  /** Total discount on the order after this change. */
  discountAmount?: number;
  finalAmount?: number;
  lines?: DiscountLine[];
  /** For account discounts: the type and value set. */
  type?: DiscountType;
  value?: number;
  note?: string;
  /** The staff member who approved the discount. */
  approvedBy: string;
  approvedByName: string;
  /** Who wrote this record (the customer's own account for automatic discounts). */
  by: string;
  at: string;
}

export interface PaymentSubmission {
  method: PaymentMethod;
  /** Transfer reference, sender name or POS slip number the customer gives. */
  reference: string;
  amount?: number;
  note?: string;
  /** paymentEvidence/{id}, if the customer uploaded a screenshot or slip. */
  evidenceId?: string;
  submittedAt: string;
}

/** One entry in the payment history at paymentRecords/{id}. Append-only. Staff only. */
export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  action: 'submitted' | 'verifying' | 'confirmed' | 'rejected' | 'note' | 'refunded';
  /** For confirmed: the amount verified in this entry. For submitted: what the customer says they paid. Otherwise 0. */
  amount: number;
  /** Order total at the time of this entry. */
  orderTotal?: number;
  /** For confirmed entries: how much of the amount is product money and how much transport. */
  productPortion?: number;
  transportPortion?: number;
  /** Total confirmed for the order after this entry. */
  receivedAfter?: number;
  method?: PaymentMethod;
  reference?: string;
  evidenceId?: string;
  /** Internal note (not shown to customers), or the rejection reason. */
  note?: string;
  receiptNumber?: string;
  by: string;
  byName: string;
  at: string;
}

/** A payment screenshot or slip a customer uploaded, at paymentEvidence/{id}. For reference only. */
export interface PaymentEvidence {
  id: string;
  orderId: string;
  customerId: string;
  fileName: string;
  contentType: string;
  dataUrl: string;
  uploadedAt: string;
}

export type InventoryMovementType =
  | 'restock'
  | 'reduction'
  | 'correction'
  | 'order_deduction'
  | 'order_restoration'
  | 'initial';

export interface InventoryTransaction {
  id: string;
  productId: string;
  productName: string;
  type: InventoryMovementType;
  /** Change in units: positive adds stock, negative removes it. */
  delta: number;
  before: number;
  after: number;
  orderId?: string;
  orderNumber?: string;
  reason?: string;
  by: string;
  byName?: string;
  at: string;
}

export interface PriceChange {
  id: string;
  productId: string;
  productName: string;
  oldPrice: number;
  newPrice: number;
  by: string;
  byName?: string;
  at: string;
}

export interface StoreProfile {
  name: string;
  tagline: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  bannerUrl: string;
  currency: string;
  currencySymbol: string;
  baseDeliveryFee: number;
  freeDeliveryThreshold: number;
  estimatedDeliveryMin: number;
  estimatedDeliveryMax: number;
  serviceRadiusKm: number;
  isOpen: boolean;
  /** Default low-stock level for products without their own. */
  lowStockThreshold?: number;
  /** Registered business name shown on invoices and receipts, e.g. "Seylat Enterprises". */
  businessName?: string;
  /** Where customers pay. Shown on invoices. */
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  /** Extra payment instructions shown on invoices. */
  paymentInstructions?: string;
  /** Owner opt-in for the daily business summary email. */
  dailySummaryEmail?: boolean;
  updatedAt?: string;
}
