import { ActiveDelegation, AdminPermission, DelegatedPermission, STAFF_ROLES, StaffPosition, staffRoleLabel, UserProfile } from '../types';
import { formatDateTime } from './format';

/** Acting Admin: the permissions an owner can lend for a while, in the groups they are chosen from. */

interface PermissionItem {
  id: DelegatedPermission;
  label: string;
  hint?: string;
  /** Switched on with it, because it cannot be used otherwise. */
  requires?: DelegatedPermission[];
  /** The normal permissions that already include it: one of a list is enough; a nested list means all of them. */
  areas: (AdminPermission | AdminPermission[])[];
}
export interface PermissionGroup { id: string; label: string; note?: string; sensitive?: boolean; items: PermissionItem[] }

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'orders', label: 'Orders', items: [
      { id: 'orders.view', label: 'View incoming orders', hint: 'With the customer details each order needs.', areas: ['orders', 'payments', 'discounts', 'reports', 'customers'] },
      { id: 'orders.accept', label: 'Accept and invoice orders', hint: 'Sets the transportation cost and sends the invoice.', requires: ['orders.view'], areas: ['orders'] },
      { id: 'orders.status', label: 'Update order status', hint: 'Processing and ready for delivery.', requires: ['orders.view'], areas: ['orders'] },
      { id: 'orders.edit', label: 'Edit and create orders', hint: 'Products, quantities, prices, charges and discounts on an order.', requires: ['orders.view'], areas: [['orders', 'discounts']] },
      { id: 'orders.assign', label: 'Assign orders for delivery', hint: 'Chooses who delivers.', requires: ['delivery.view'], areas: ['orders'] },
      { id: 'orders.cancel', label: 'Cancel orders', hint: 'Also answers cancellation requests.', requires: ['orders.view'], areas: ['orders'] },
    ],
  },
  {
    id: 'stock', label: 'Inventory', items: [
      { id: 'stock.view', label: 'View stock', areas: ['inventory', 'products'] },
      { id: 'stock.receive', label: 'Record incoming stock', hint: 'Can only add, never take out.', requires: ['stock.view'], areas: ['inventory'] },
      { id: 'stock.update', label: 'Update quantities', hint: 'Add, take out, correct and mark out of stock.', requires: ['stock.view'], areas: ['inventory'] },
      { id: 'stock.history', label: 'View stock movement history', requires: ['stock.view'], areas: ['inventory', 'products', 'reports'] },
    ],
  },
  {
    id: 'products', label: 'Products and prices', items: [
      { id: 'products.add', label: 'Add new products', areas: ['products'] },
      { id: 'products.edit', label: 'Edit product details', hint: 'Name, description, category, photo and purchase options.', areas: ['products'] },
      { id: 'products.price', label: 'Change prices', hint: 'Each product has one selling price, the wholesale price customers pay.', areas: ['products'] },
      { id: 'products.available', label: 'Show, hide or mark out of stock', areas: ['products', 'inventory'] },
      { id: 'products.discount', label: 'Apply order discounts', hint: 'Not permanent customer discounts.', requires: ['orders.view'], areas: ['discounts'] },
    ],
  },
  {
    id: 'payments', label: 'Payments', items: [
      { id: 'payments.view', label: 'View payment notifications', areas: ['payments'] },
      { id: 'payments.evidence', label: 'See payment evidence', hint: 'Screenshots and slips customers send.', requires: ['payments.view'], areas: ['payments', 'orders'] },
      { id: 'payments.confirm', label: 'Confirm payments', requires: ['payments.view', 'payments.evidence'], areas: ['payments'] },
      { id: 'payments.reject', label: 'Reject payments', requires: ['payments.view', 'payments.evidence'], areas: ['payments'] },
      { id: 'payments.history', label: 'View payment history', hint: 'Of orders not delivered yet. Past sales are under Financial.', requires: ['payments.view'], areas: ['payments', 'reports'] },
    ],
  },
  {
    id: 'delivery', label: 'Delivery', items: [
      { id: 'delivery.view', label: 'View deliveries and their charges', hint: 'Only paid orders on their way to a customer.', areas: ['orders', 'payments', 'discounts', 'reports', 'customers'] },
      { id: 'delivery.progress', label: 'Send orders out for delivery', requires: ['delivery.view'], areas: ['orders'] },
      { id: 'delivery.confirm', label: 'Confirm deliveries', requires: ['delivery.view'], areas: ['orders'] },
    ],
  },
  {
    id: 'customers', label: 'Customers', items: [
      { id: 'customers.view', label: 'View customer profiles', areas: ['customers'] },
      { id: 'customers.orders', label: "View customers' orders", hint: 'Orders not delivered yet.', requires: ['customers.view'], areas: ['customers'] },
      { id: 'customers.reply', label: 'Answer enquiries and complaints', areas: ['support'] },
    ],
  },
  {
    id: 'finance', label: 'Financial', sensitive: true,
    note: 'Private business figures. Leave these off unless this person really needs them. The Sales Statistics password is still asked for.', items: [
      { id: 'finance.sales', label: 'Sales statistics and revenue reports', areas: ['reports'] },
      { id: 'finance.records', label: 'Fund tracking and all payment records', requires: ['finance.sales'], areas: ['reports'] },
    ],
  },
];

const ITEMS = PERMISSION_GROUPS.flatMap(g => g.items);
const byId = new Map(ITEMS.map(i => [i.id, i]));
export const ALL_DELEGATED = ITEMS.map(i => i.id);
export const permissionLabel = (id: DelegatedPermission) => byId.get(id)?.label ?? id;
export const isFinancial = (id: DelegatedPermission) => id.startsWith('finance.');

/** Ready-made selections. None includes the financial permissions. */
export const PERMISSION_PRESETS: { id: string; label: string; permissions: DelegatedPermission[] }[] = [
  { id: 'daily', label: 'Daily running', permissions: ALL_DELEGATED.filter(p => !isFinancial(p) && !['orders.cancel', 'products.price', 'products.add', 'products.discount'].includes(p)) },
  { id: 'orders', label: 'Orders and delivery', permissions: ALL_DELEGATED.filter(p => /^(orders|delivery)\./.test(p) && p !== 'orders.edit' && p !== 'orders.cancel') },
  { id: 'stock', label: 'Stock only', permissions: ALL_DELEGATED.filter(p => p.startsWith('stock.')) },
];

/** Switches one permission, with what it needs (on) or what needs it (off). */
export function togglePermission(current: DelegatedPermission[], id: DelegatedPermission, on: boolean): DelegatedPermission[] {
  const next = new Set(current);
  if (on) {
    const add = (x: DelegatedPermission) => { next.add(x); byId.get(x)?.requires?.forEach(r => { if (!next.has(r)) add(r); }); };
    add(id);
  } else {
    const remove = (x: DelegatedPermission) => { next.delete(x); ITEMS.forEach(i => { if (next.has(i.id) && i.requires?.includes(x)) remove(i.id); }); };
    remove(id);
  }
  return ALL_DELEGATED.filter(p => next.has(p));
}

/** True when a person's normal permissions already include this. */
export const coveredBy = (id: DelegatedPermission, areas: AdminPermission[]) =>
  byId.get(id)!.areas.some(a => (Array.isArray(a) ? a.every(x => areas.includes(x)) : areas.includes(a)));

export type DelegationState = 'none' | 'scheduled' | 'active' | 'ended';

/** Where a person's temporary access stands at `now` (the database's clock). */
export const delegationState = (d: ActiveDelegation | undefined, now: number): DelegationState =>
  !d ? 'none' : now < d.startsAt ? 'scheduled' : now < d.endsAt ? 'active' : 'ended';

/** What they may do through it right now: nothing before the start or after the end. */
export const actingPermissions = (p: UserProfile | null | undefined, now: number): DelegatedPermission[] =>
  p?.role === 'admin' && p.status === 'active' && delegationState(p.delegation, now) === 'active' ? p.delegation!.permissions : [];

/** What someone is working as right now. For normal staff, each thing they do is recorded under one of their roles. */
export const positionOf = (p: UserProfile, now: number): 'owner' | 'acting' | 'staff' | 'customer' =>
  p.role === 'owner' ? 'owner' : p.role === 'customer' ? 'customer' : actingPermissions(p, now).length ? 'acting' : 'staff';

export const ACTING_LABEL = 'Acting Admin';
export const OWNER_LABEL = 'Main Admin';
/** The role something was done under. */
export const positionLabel = (role: StaffPosition) =>
  role === 'owner' ? OWNER_LABEL : role === 'acting' ? ACTING_LABEL : role === 'staff' ? 'All assigned roles'
  : STAFF_ROLES.find(r => r.id === role)?.label ?? 'Extra access';

/** What to call a person right now, with every role they hold. */
export const personLabel = (p: UserProfile, now: number) => {
  const position = positionOf(p, now);
  return position === 'owner' ? OWNER_LABEL : position === 'acting' ? ACTING_LABEL : staffRoleLabel(p);
};

/** "John — Acting Admin" when it was done with temporary access; otherwise the name alone. */
export const performedBy = (name: string | undefined, role?: string) => `${name ?? ''}${role === 'acting' ? ` — ${ACTING_LABEL}` : ''}`;

/** Short id shown for a staff account. */
export const staffIdOf = (uid: string) => `SE-${uid.slice(0, 6).toUpperCase()}`;

export const DAY_MS = 24 * 60 * 60_000;
/** The longest one appointment can last. It can be extended. */
export const MAX_DAYS = 90;

export const formatMs = (at: number | undefined) => (at ? formatDateTime(new Date(at).toISOString()) : '—');

/** "2 days 3 hours", "45 minutes". */
export function timeLeft(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const d = Math.floor(minutes / 1440), h = Math.floor((minutes % 1440) / 60), m = minutes % 60;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return (d ? [part(d, 'day'), part(h, 'hour')] : [part(h, 'hour'), part(m, 'minute')]).filter(Boolean).join(' ') || 'less than a minute';
}
