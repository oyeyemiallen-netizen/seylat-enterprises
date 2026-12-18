/**
 * TEST DATA ONLY: used by the preview and test scripts. Never written to the database and never
 * emailed to anyone. Uses example.com addresses (reserved for testing) and a 555 test phone number.
 */
import { EmailContext } from '../src/templates/layout';
import { Order, Product, UserProfile } from '../src/types';

export const ctx: EmailContext = {
  store: {
    name: 'SEYLAT',
    phone: '',
    email: 'support@example.com',
    address: '',
    currencySymbol: '₦',
    estimatedDeliveryMin: 20,
    estimatedDeliveryMax: 35,
    lowStockThreshold: 5,
  },
  appUrl: 'https://shop.example.com',
  timeZone: 'Africa/Lagos',
};

export const customer: UserProfile = {
  id: 'test-customer-1',
  role: 'customer',
  status: 'active',
  name: 'Test Customer',
  email: 'test.customer@example.com',
  phone: '2348005550101',
};

export const order: Order = {
  id: 'test-order-1',
  orderNumber: 'SY-261210-TEST',
  customerId: customer.id,
  customerName: customer.name,
  customerPhone: customer.phone,
  createdAt: '2026-12-10T09:15:00.000Z',
  items: [
    { product: { id: 'prod-indomie-hungryman', name: 'Indomie Hungry Man Size', price: 450, unit: '200g pack' }, quantity: 4 },
    { product: { id: 'prod-hollandia-milk-120g', name: 'Hollandia Evaporated Milk (120g Tin)', price: 900, unit: '120g tin' }, quantity: 2 },
  ],
  status: 'awaiting_transport_fee',
  subtotal: 3600,
  deliveryFee: 500,
  tip: 0,
  discount: 0,
  total: 4100,
  deliveryAddress: {
    fullName: 'Test Customer',
    phone: '2348005550101',
    street: '1 Test Street',
    city: 'Test City',
    deliveryNotes: 'Call on arrival',
  },
  paymentMethod: 'bank_transfer',
  paymentStatus: 'pending',
};

export const product: Product = {
  id: 'prod-indomie-hungryman',
  name: 'Indomie Hungry Man Size',
  brand: 'Indomie',
  category: 'noodles',
  price: 450,
  unit: '200g pack',
  inStock: true,
  stockCount: 3,
  lowStockThreshold: 5,
};

export const later = {
  confirmed: { ...order, status: 'awaiting_payment' as const, confirmedAt: '2026-12-10T09:20:00.000Z', stockDeducted: true },
  paid: { ...order, status: 'payment_confirmed' as const, paymentStatus: 'paid' as const, paidAt: '2026-12-10T09:25:00.000Z', paymentReference: 'TRF-TEST-0001' },
  dispatched: {
    ...order,
    status: 'out_for_delivery' as const,
    paymentStatus: 'paid' as const,
    paidAt: '2026-12-10T09:25:00.000Z',
    paymentReference: 'TRF-TEST-0001',
    courier: { name: 'Test Rider', phone: '2348005550199' },
  },
  delivered: { ...order, status: 'delivered' as const, deliveredAt: '2026-12-10T10:05:00.000Z', paymentStatus: 'paid' as const },
  cancelled: {
    ...order,
    status: 'cancelled' as const,
    cancelledAt: '2026-12-10T09:40:00.000Z',
    cancellationReason: 'Delivery address outside our service area',
    stockDeducted: true,
    stockRestored: true,
  },
};
