import React from 'react';
import { Lock } from 'lucide-react';
import { AdminPermission, ALL_ADMIN_PERMISSIONS, STAFF_ROLES } from '../../../types';
import { Access, permissionsOf, rolesWith, toggleArea, toggleRole } from '../../../utils/roles';

const AREAS: Record<Exclude<AdminPermission, 'reports'>, string> = {
  orders: 'Orders: view, set transport fees, process, update delivery, and message customers about their orders',
  payments: 'Payments: check and confirm customer payments',
  discounts: 'Discounts: customer discounts and discounts on orders before payment',
  products: 'Products and prices',
  inventory: 'Inventory: stock levels, movements, low-stock alerts, and showing or hiding products',
  customers: 'Customers: view customer details',
  support: 'Customer care: read and answer all customer messages',
  announcements: 'Announcements and notifications: send messages to customers',
};
const box = (on: boolean) => `flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${on ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 hover:bg-slate-50'}`;

/**
 * The roles one person has: any number of them. Ticking a role adds everything it includes, and unticking it takes
 * that away again, except what another ticked role also needs. Single areas can still be added or left out.
 */
export const RolePicker: React.FC<{ value: Access; onChange: (a: Access) => void }> = ({ value, onChange }) => {
  const { roles, permissions } = value;
  const included = permissionsOf(roles);
  const extra = permissions.filter(p => p !== 'reports' && !included.includes(p));
  const missing = included.filter(p => !permissions.includes(p));
  const changed = [extra.length ? `${extra.length} added` : '', missing.length ? `${missing.length} left out` : ''].filter(Boolean).join(', ');

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="text-xs font-bold text-slate-700">Roles</legend>
        <p className="text-[11px] text-slate-500 mb-2">Tick every role this person does. They can do everything the ticked roles include.</p>
        <div className="grid gap-2">
          {STAFF_ROLES.map(r => {
            const on = roles.includes(r.id);
            return (
              <label key={r.id} className={box(on)}>
                <input type="checkbox" className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-700" checked={on} onChange={e => onChange(toggleRole(value, r.id, e.target.checked))} />
                <span>
                  <span className="block text-sm font-bold text-slate-900">{r.label}</span>
                  <span className="block text-[11px] text-slate-600">{r.summary}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-xs font-bold text-slate-700 mb-1">Private business figures</legend>
        <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${permissions.includes('reports') ? 'border-amber-400 bg-amber-50' : 'border-slate-200 hover:bg-slate-50'}`}>
          <input type="checkbox" className="mt-0.5 w-4 h-4 shrink-0 accent-amber-600" checked={permissions.includes('reports')} onChange={e => onChange(toggleArea(value, 'reports', e.target.checked))} />
          <span>
            <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-amber-700" /> Sales statistics and financial reports</span>
            <span className="block text-[11px] text-slate-600">In none of the roles. Tick it only for someone you trust with your sales figures; the Sales Statistics password is still asked for.</span>
          </span>
        </label>
      </fieldset>

      <details className="rounded-xl border border-slate-200 p-3" open={roles.length === 0 && permissions.length > 0 ? true : undefined}>
        <summary className="text-xs font-bold text-slate-700 cursor-pointer">Change single permissions {changed && <span className="text-amber-700">({changed})</span>}</summary>
        <div className="mt-2 space-y-1">
          {ALL_ADMIN_PERMISSIONS.filter((p): p is keyof typeof AREAS => p !== 'reports').map(p => {
            const from = rolesWith(roles, p).map(r => r.label).join(', ');
            return (
              <label key={p} className="flex items-start gap-2 text-sm py-1">
                <input type="checkbox" className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-700" checked={permissions.includes(p)} onChange={e => onChange(toggleArea(value, p, e.target.checked))} />
                <span>{AREAS[p]}{from && <span className="block text-[11px] text-slate-500">{permissions.includes(p) ? 'From' : 'Left out of'} {from}</span>}</span>
              </label>
            );
          })}
        </div>
      </details>
    </div>
  );
};
