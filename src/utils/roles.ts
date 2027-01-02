import { ActivityArea, AdminPermission, ALL_ADMIN_PERMISSIONS, JobRole, rolesOf, STAFF_ROLES, StaffPosition, staffRoleLabel, UserProfile } from '../types';

/** The roles ticked for a person, and everything they may do. */
export interface Access {
  roles: JobRole[];
  permissions: AdminPermission[];
}

export const accessOf = (staff: UserProfile): Access => ({ roles: rolesOf(staff), permissions: staff.permissions ?? [] });
export const rolesLabel = (roles: JobRole[]) => staffRoleLabel({ role: 'admin', staffRoles: roles });
/** "Sales staff, Inventory staff (orders, inventory, customers)". */
export const accessWords = ({ roles, permissions }: Access) => `${rolesLabel(roles)} (${permissions.join(', ') || 'no access'})`;

const areasOf = (role: JobRole) => STAFF_ROLES.find(r => r.id === role)!.permissions;
const inOrder = (permissions: AdminPermission[]) => ALL_ADMIN_PERMISSIONS.filter(p => permissions.includes(p));

/** Everything these roles include together. */
export const permissionsOf = (roles: JobRole[]) => inOrder(roles.flatMap(areasOf));
/** The ticked roles that include an area. */
export const rolesWith = (roles: JobRole[], area: AdminPermission) => STAFF_ROLES.filter(r => roles.includes(r.id) && r.permissions.includes(area));

/** Adds a role with its permissions, or removes it with everything no other ticked role needs. */
export function toggleRole({ roles, permissions }: Access, role: JobRole, on: boolean): Access {
  const next = STAFF_ROLES.map(r => r.id).filter(id => (id === role ? on : roles.includes(id)));
  const shared = permissionsOf(next);
  return {
    roles: next,
    permissions: on ? inOrder([...permissions, ...areasOf(role)]) : permissions.filter(p => !areasOf(role).includes(p) || shared.includes(p)),
  };
}

export const toggleArea = ({ roles, permissions }: Access, area: AdminPermission, on: boolean): Access => ({
  roles, permissions: on ? inOrder([...permissions, area]) : permissions.filter(p => p !== area),
});

// Whose work each kind of action is, the closest role first.
const BY_AREA: Partial<Record<ActivityArea, JobRole[]>> = {
  orders: ['sales', 'manager'],
  delivery: ['sales', 'manager'],
  payments: ['manager'],
  stock: ['inventory', 'manager'],
  products: ['manager'],
  prices: ['manager'],
  customers: ['manager', 'sales'],
  messages: ['support', 'sales', 'manager'],
  settings: ['manager'],
};
const BY_ACTION: Record<string, JobRole[]> = {
  order_edited: ['manager'],
  order_created: ['manager'],
  discount_changed: ['manager'],
  availability_changed: ['inventory', 'manager'],
  order_message: ['sales', 'manager', 'support'],
  announcement_sent: [],
  notification_sent: [],
};

/**
 * The role an action is recorded under, for someone who may hold several: the one whose work it is. 'custom' when
 * it was done with an area given on its own, and 'staff' for what belongs to no single role, such as signing in.
 */
export function roleFor(roles: JobRole[], action: string, area: ActivityArea): StaffPosition {
  const whose = BY_ACTION[action] ?? BY_AREA[area];
  if (!whose) return roles.length > 1 ? 'staff' : roles[0] ?? 'custom';
  return whose.find(r => roles.includes(r)) ?? 'custom';
}
