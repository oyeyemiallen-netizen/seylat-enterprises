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

/** What a customer can choose on a product: a full unit (1), a half (0.5) or a quarter (0.25). */
export type Portion = 'full' | 'half' | 'quarter';
export type PurchaseOptions = Record<Portion, boolean>;

export interface Product {
  id: string;
  name: string;
  /** Manufacturer or brand, e.g. "Indomie". Optional. */
  brand?: string;
  category: ProductCategory;
  /** SP (Selling Price): the only product price. What customers see and pay. 0 with needsPrice means not set yet. */
  price: number;
  description: string;
  /** Wholesale unit the product is sold in, one of WHOLESALE_UNITS (Carton, Bag, Pack…). SEYLAT sells wholesale only. */
  unit: string;
  /** When staff last confirmed the wholesale unit in the product editor. Missing on units filled in by the wholesale migration. */
  unitCheckedAt?: string;
  imageUrl: string;
  inStock: boolean;
  /** Available stock in full units; selling a half takes 0.5, a quarter 0.25. */
  stockCount: number;
  /** Which quantities customers can buy. Missing means full only. Half and quarter prices come from `price`. */
  purchaseOptions?: PurchaseOptions;
  /** Least a customer may buy in one order, in full units (0.5 = half). Missing or 0 means no minimum. */
  minPerOrder?: number;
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
  /** Most a customer may order in one order (the normal purchasing limit). Missing means no limit. Staff can override it on an order. */
  maxPerOrder?: number;
  /** Where the product came from, e.g. "qb-pos-import" for the QuickBooks POS spreadsheet. */
  source?: string;
  /**
   * Set on a duplicate that was removed: the id of the product that was kept. The record stays in the
   * database, out of the shop and every admin list, so orders that used it keep working, the removal can
   * be undone, and importing the same spreadsheet again does not bring the duplicate back.
   */
  mergedInto?: string;
  mergedAt?: string;
}

export interface CartItem {
  /** Snapshot of the product. In an order this keeps the price agreed at checkout. */
  product: Product;
  /** Always in full units: one half bag is 0.5. */
  quantity: number;
  /** Set when the line was bought as halves or quarters. Missing means full. */
  portion?: Portion;
  specialInstructions?: string;
  /** Catalogue SP when staff set a special negotiated price on this line (product.price then holds the agreed price). */
  listPrice?: number;
  /** Why staff let this line go over the normal purchasing limit (quota or max per order). */
  overrideNote?: string;
}

/** An extra charge staff add to an order (e.g. loading, packaging), on top of products and transport. */
export interface OrderCharge {
  id: string;
  label: string;
  amount: number;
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
export type AdminPermission = 'orders' | 'payments' | 'discounts' | 'products' | 'inventory' | 'customers' | 'reports' | 'support' | 'announcements';
export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = ['orders', 'payments', 'discounts', 'products', 'inventory', 'customers', 'reports', 'support', 'announcements'];

/**
 * Job roles for staff (stored as role 'admin' plus staffRoles). One person can hold several: their access is
 * everything those roles include, and the owner can still tick or untick single areas. `permissions` on the
 * profile is the result, and it is what the database checks.
 */
export type JobRole = 'manager' | 'sales' | 'inventory' | 'support';
/** 'custom': access given area by area, outside any job role. */
export type StaffRole = JobRole | 'custom';

// Private business figures ('reports') are in none of them: the owner ticks those separately.
export const STAFF_ROLES: { id: JobRole; label: string; summary: string; permissions: AdminPermission[] }[] = [
  { id: 'manager', label: 'Admin / Manager', summary: 'Manages orders, confirms payments, gives discounts, manages products and prices, and manages customers.', permissions: ['orders', 'payments', 'discounts', 'products', 'customers'] },
  { id: 'sales', label: 'Sales staff', summary: 'Views and processes orders, sees the customer details needed for them, and messages customers about their orders.', permissions: ['orders', 'customers'] },
  { id: 'inventory', label: 'Inventory staff', summary: 'Updates stock, records incoming goods, sees stock movements and low-stock alerts, and shows or hides products.', permissions: ['inventory'] },
  { id: 'support', label: 'Customer care staff', summary: 'Answers customer messages and complaints, with the customer and order details they are about.', permissions: ['support'] },
];

/** The job roles a staff member holds. Accounts made before people could hold several have one, in staffRole. */
export const rolesOf = (p: { staffRoles?: JobRole[]; staffRole?: StaffRole }): JobRole[] =>
  p.staffRoles ?? (p.staffRole && p.staffRole !== 'custom' ? [p.staffRole] : []);

export const staffRoleLabel = (p: Pick<UserProfile, 'role' | 'staffRole' | 'staffRoles'>) =>
  p.role === 'owner' ? 'Owner'
  : p.role === 'customer' ? 'Customer'
  : STAFF_ROLES.filter(r => rolesOf(p).includes(r.id)).map(r => r.label).join(', ') || 'Custom access';

/** One thing an Acting Admin can be allowed to do. The database rules hold the same list (delegable()). */
export type DelegatedPermission =
  | 'orders.view' | 'orders.accept' | 'orders.edit' | 'orders.status' | 'orders.cancel' | 'orders.assign'
  | 'stock.view' | 'stock.receive' | 'stock.update' | 'stock.history'
  | 'products.add' | 'products.edit' | 'products.price' | 'products.available' | 'products.discount'
  | 'payments.view' | 'payments.evidence' | 'payments.confirm' | 'payments.reject' | 'payments.history'
  | 'delivery.view' | 'delivery.progress' | 'delivery.confirm'
  | 'customers.view' | 'customers.orders' | 'customers.reply'
  | 'finance.sales' | 'finance.records';

/** Temporary access on a staff member's profile. Written only by the owner; the rules check the times (ms). */
export interface ActiveDelegation {
  id: string;
  permissions: DelegatedPermission[];
  startsAt: number;
  endsAt: number;
  reason: string;
}

/** The permanent record of one Acting Admin appointment, at delegations/{id}. Owner only. */
export interface DelegationRecord extends ActiveDelegation {
  staffId: string;
  staffName: string;
  staffRoles?: JobRole[];
  /** 'active' also covers one that has not started, or has just run out and is not closed yet. */
  status: 'active' | 'revoked' | 'expired' | 'replaced';
  createdAt: number;
  createdBy: string;
  createdByName: string;
  endedAt?: number;
  endedBy?: string;
  endedByName?: string;
  /** When the owner marked its activity as reviewed. */
  reviewedAt?: number;
}

/**
 * What a person was working as when they did something: the one of their job roles it belongs to. 'staff' is for
 * things that belong to no single role, such as signing in.
 */
export type StaffPosition = 'owner' | 'acting' | 'staff' | StaffRole;

export type ActivityArea = 'orders' | 'payments' | 'delivery' | 'stock' | 'products' | 'prices' | 'customers' | 'messages' | 'staff' | 'security' | 'settings';

/** One line of the staff activity history, at staffActivity/{id}. Nobody can change or delete one. */
export interface StaffActivity {
  id: string;
  by: string;
  byName: string;
  role: StaffPosition;
  delegationId?: string;
  action: string;
  area: ActivityArea;
  summary: string;
  at: number;
  result: 'success' | 'failed';
  error?: string;
  reason?: string;
  productId?: string;
  productName?: string;
  orderId?: string;
  orderNumber?: string;
  customerName?: string;
  staffId?: string;
  staffName?: string;
  before?: string;
  after?: string;
  device?: string;
  /** Units of stock moved (negative: taken out). */
  quantity?: number;
}

/** Where one staff account is open, at staffSessions/{uid}. */
export interface StaffSession {
  uid: string;
  name: string;
  signedInAt?: number;
  seenAt: number;
  /** `closed` once the person signed out on that device. */
  devices: Record<string, { device: string; startedAt: number; seenAt: number; closed?: boolean }>;
}

/** Wrong passwords tried on one staff account within one hour, at loginAttempts/{key}_{hour}. */
export interface LoginAttempts {
  id: string;
  key: string;
  hour: number;
  count: number;
  at: number;
  device: string;
}

/** One staff sign-in, at loginActivity/{id}. Append-only; only the owner can read it. */
export interface LoginActivity {
  id: string;
  uid: string;
  name: string;
  role: UserRole;
  staffRoles?: JobRole[];
  /** On sign-ins from before people could hold several roles. */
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
  /** Admins only: their job roles. `permissions` holds everything these include, and any single areas added. */
  staffRoles?: JobRole[];
  /** Admins only: the one role of an account made before people could hold several. Read through rolesOf(). */
  staffRole?: StaffRole;
  /** Admins only: temporary Acting Admin access, set by the owner. Missing when there is none. */
  delegation?: ActiveDelegation;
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
  /** Set when an Acting Admin did it. */
  byRole?: 'acting';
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
  /** Sum of the extra charges below (0 or missing when none). Part of the total. */
  extraCharges?: number;
  charges?: OrderCharge[];
  /** Fixed charge for paying by bank transfer (0 for other methods). Part of the total. Missing on orders placed before it existed. */
  bankTransferCharge?: number;
  /** 'admin' when staff created the order on the customer's behalf. Missing means the customer placed it in the app. */
  source?: 'app' | 'admin';
  createdByStaff?: { uid: string; name: string };
  /** The order is for someone without an account (customerId starts with "guest-"). */
  guestCustomer?: boolean;
  /** Times staff edited the order's contents, and the last edit. Every edit is kept in orderEdits. */
  editCount?: number;
  lastEditAt?: string;
  lastEditBy?: string;
  lastEditByName?: string;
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
  /** Differences from the catalogue that staff read and agreed to when they sent the invoice. */
  differencesAccepted?: { items: string[]; by: string; byName: string; at: string };
  /** When the invoice (with the final amount) was issued to the customer. */
  invoiceIssuedAt?: string;
  /** What the customer reported after paying. Never confirms payment by itself. */
  paymentSubmission?: PaymentSubmission;
  /** The customer asked for the order to be cancelled. Only staff can cancel it or decline. */
  cancelRequest?: CancelRequest;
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

export interface CancelRequest {
  status: 'asked' | 'declined';
  reason: string;
  at: string;
  /** When staff declined, and what they told the customer. */
  answeredAt?: string;
  answeredBy?: string;
  answeredByName?: string;
  answer?: string;
}

/** The parts of an order an edit can change, as stored in an order edit record. */
export interface OrderSnapshot {
  items: { productId: string; name: string; quantity: number; price: number; listPrice?: number; unit?: string; portion?: Portion }[];
  subtotal: number;
  deliveryFee: number;
  extraCharges: number;
  charges: OrderCharge[];
  bankTransferCharge?: number;
  discount: number;
  total: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  address: string;
}

/** Permanent record of staff creating or editing an order, at orderEdits/{id}. Append-only. */
export interface OrderEditRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  kind: 'created' | 'edited';
  reason: string;
  before?: OrderSnapshot;
  after: OrderSnapshot;
  /** Stock moved by the edit: negative took units out of inventory, positive put them back. */
  stockChanges: { productId: string; productName: string; delta: number }[];
  /** Normal limits staff overrode, in words. */
  overrides: string[];
  /** Money already confirmed when the edit was made, and the balance or refund it left. */
  amountReceived: number;
  balanceDue: number;
  refundDue: number;
  by: string;
  byName: string;
  /** Set when it was done with temporary Acting Admin access. */
  byRole?: 'acting';
  at: string;
}

/**
 * A customer's special arrangement, at customerAgreements/{customerId}: negotiated prices used when staff
 * build or edit their orders, and quantity limits (quotas) that replace the normal max per order.
 */
export interface CustomerAgreement {
  customerId: string;
  customerName: string;
  specialPrices: { productId: string; productName: string; price: number }[];
  limits: { productId: string; productName: string; maxQty: number }[];
  note?: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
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
  /** Set when it was done with temporary Acting Admin access. */
  byRole?: 'acting';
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
  /** The part of this money that is the bank transfer charge. */
  transferChargePortion?: number;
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
  /** Set when it was done with temporary Acting Admin access. */
  byRole?: 'acting';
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
  /** Set when it was done with temporary Acting Admin access. */
  byRole?: 'acting';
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
  /** Set when it was done with temporary Acting Admin access. */
  byRole?: 'acting';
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

// ---------------------------------------------------------------------------
// Customer care messaging
// ---------------------------------------------------------------------------
export type SupportSide = 'customer' | 'staff';
export type SupportTopic = 'product' | 'order' | 'payment' | 'delivery' | 'complaint' | 'suggestion' | 'other';

/** The product a message is about, as it was when attached. */
export interface SupportProductRef {
  id: string;
  name: string;
  imageUrl: string;
  /** The listed price and unit when the customer asked. Not on announcements. */
  price?: number;
  unit?: string;
}
export interface SupportOrderRef { id: string; orderNumber: string }

/** conversations/{id}. Times are milliseconds in the app and server timestamps in the database. */
export interface Conversation {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  topic: SupportTopic;
  /** The latest product or order attached. */
  product?: SupportProductRef;
  order?: SupportOrderRef;
  status: 'open' | 'resolved';
  createdAt: number;
  lastAt: number;
  lastText: string;
  lastFrom: SupportSide;
  lastMessageId: string;
  lastCustomerAt?: number;
  lastStaffAt?: number;
  customerUnread: number;
  staffUnread: number;
  customerDeliveredAt?: number;
  customerReadAt?: number;
  staffDeliveredAt?: number;
  staffReadAt?: number;
  /** The staff member looking after it. Anyone in customer care can still reply. The customer sees the first name. */
  assignedTo?: string;
  assignedToName?: string;
}

/** supportAgents/{uid}: a staff member at the customer care desk. */
export interface SupportAgent {
  uid: string;
  name: string;
  available: boolean;
  seenAt: number;
}

/** conversations/{id}/messages/{id}. Never changed or removed once sent. */
export interface SupportMessage {
  id: string;
  from: SupportSide;
  senderId: string;
  senderName: string;
  text: string;
  at: number;
  product?: SupportProductRef;
  order?: SupportOrderRef;
  /** Not yet confirmed by the server. */
  pending: boolean;
}

// ---------------------------------------------------------------------------
// Announcements and notifications
// ---------------------------------------------------------------------------

/** The two customer inboxes. Support conversations are separate (see Conversation). */
export type InboxChannel = 'announcements' | 'notifications';
export type AnnouncementKind = 'new_product' | 'promotion' | 'discount' | 'price_change' | 'update';
/** Notifications the app writes by itself when an order or payment changes. */
export type OrderNoticeKind =
  | 'order_placed' | 'awaiting_payment' | 'payment_confirmed' | 'payment_partial' | 'payment_rejected' | 'payment_refunded'
  | 'processing' | 'ready' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'order_updated' | 'cancel_declined';
/** 'custom' is a notification staff wrote themselves; 'support_reply' is an answer in a chat. */
export type NoticeKind = OrderNoticeKind | 'support_reply' | 'custom';

/** One announcement or notification as a customer sees it. */
export interface InboxItem {
  id: string;
  channel: InboxChannel;
  /** everyone: one shared record for all customers. me: written for this customer only. */
  scope: 'everyone' | 'me';
  kind: AnnouncementKind | NoticeKind;
  title: string;
  body: string;
  products?: SupportProductRef[];
  orderId?: string;
  orderNumber?: string;
  conversationId?: string;
  at: number;
  read: boolean;
}

/** The permission an alert for staff belongs to. */
export type AlertArea = 'orders' | 'payments' | 'support' | 'staff';
/** What the owner is told about staff: a line of the activity history, or wrong passwords on a staff account. */
export type OwnerAlertKind =
  | 'delegation_started' | 'delegation_expired' | 'delegation_revoked' | 'signed_in' | 'new_device' | 'two_devices'
  | 'failed_sign_ins' | 'payment_confirmed' | 'price_changed' | 'stock_changed';
export type StaffAlertKind = 'new_order' | 'cancel_request' | 'payment_submitted' | 'enquiry' | 'complaint' | 'message' | OwnerAlertKind;

/** staffAlerts/{area}/items/{id}, before it has a time. */
export interface NewStaffAlert {
  id: string;
  area: AlertArea;
  kind: StaffAlertKind;
  /** The customer it is about; for the owner's staff alerts, the staff member. */
  customerName: string;
  activityId?: string;
  orderId?: string;
  orderNumber?: string;
  conversationId?: string;
  text?: string;
}
export interface StaffAlert extends NewStaffAlert { at: number }

/** What a person can make quiet. Customers have the first three, staff the rest ('orders' is in both). */
export type AlertCategory = 'orders' | 'chat' | 'announcements' | 'payments' | 'support' | 'reminders' | 'staff';
export interface AlertPrefs {
  sound: boolean;
  /** 0 to 1. */
  volume: number;
  muted: AlertCategory[];
}

/** What staff sent by hand, at sentMessages/{id}. Staff only, and permanent. */
export interface SentMessage {
  id: string;
  channel: InboxChannel;
  kind: AnnouncementKind | 'custom';
  audience: 'all' | 'selected';
  title: string;
  body: string;
  products?: SupportProductRef[];
  recipientIds?: string[];
  recipientNames?: string[];
  by: string;
  byName: string;
  at: number;
}
