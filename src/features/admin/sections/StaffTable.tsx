import React, { useState } from 'react';
import { Ban, CheckCircle2, History, IdCard, KeyRound, ListChecks, Loader2, Pencil, UserCheck, UserX } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { AccountStatus, AdminPermission, ALL_ADMIN_PERMISSIONS, rolesOf, STAFF_ROLES, UserProfile } from '../../../types';
import { revokeDelegation, setStaffSuspended } from '../../../services/delegation';
import { isOnline } from '../../../services/staffSessions';
import { ACTING_LABEL, delegationState, formatMs, permissionLabel, staffIdOf, timeLeft } from '../../../utils/delegation';
import { formatDateTime } from '../../../utils/format';
import { Btn, Modal } from './ui';

export const AREA_NAMES: Record<AdminPermission, string> = {
  orders: 'Orders', payments: 'Payments', discounts: 'Discounts', products: 'Products and prices', inventory: 'Inventory', customers: 'Customers',
  reports: 'Reports', support: 'Customer care', announcements: 'Announcements',
};

export interface StaffActions {
  profile: (s: UserProfile) => void;
  edit: (s: UserProfile) => void;
  permissions: (s: UserProfile) => void;
  appoint: (s: UserProfile) => void;
  activity: (s: UserProfile) => void;
}

/** Every staff account: a table on a computer, cards on a phone. */
export const StaffTable: React.FC<{ staff: UserProfile[]; lastLogin: Map<string, string>; actions: StaffActions }> = ({ staff, lastLogin, actions }) => {
  const { now, office } = useApp();
  const row = (s: UserProfile) => {
    const state = s.status === 'active' ? delegationState(s.delegation, now) : 'none';
    return {
      state,
      online: s.status === 'active' && isOnline(office.sessions.get(s.id), now),
      login: lastLogin.has(s.id) ? formatDateTime(lastLogin.get(s.id)!) : 'Never',
      expiry: state === 'active' || state === 'scheduled' ? formatMs(s.delegation!.endsAt) : '—',
    };
  };

  return (
    <>
      <div className="hidden lg:block overflow-x-auto -mx-4 -mt-2">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-slate-500 border-b border-slate-200">
              {['Staff name', 'Staff ID', 'Roles', 'Account status', 'Current access', 'Permissions', 'Last login', 'Access expiry'].map(h => <th key={h} className="px-2 first:pl-4 last:pr-4 py-2 font-semibold">{h}</th>)}
            </tr>
          </thead>
          {staff.map(s => {
            const r = row(s);
            return (
              <tbody key={s.id} className={`border-b border-slate-100 ${r.state === 'active' ? 'bg-amber-50/50' : ''}`}>
                <tr className="align-top">
                  <td className="pl-4 pr-2 pt-3"><button type="button" onClick={() => actions.profile(s)} className="text-sm font-bold text-slate-900 text-left hover:underline">{s.name}</button><Presence on={r.online} /></td>
                  <td className="px-2 pt-3 font-mono text-slate-600">{staffIdOf(s.id)}</td>
                  <td className="px-2 pt-3 max-w-[190px]"><RoleChips staff={s} acting={r.state === 'active'} /></td>
                  <td className="px-2 pt-3"><StatusChip status={s.status} /></td>
                  <td className="px-2 pt-3"><AccessChip state={r.state} /></td>
                  <td className="px-2 pt-3 max-w-[220px]"><Permissions s={s} acting={r.state === 'active' || r.state === 'scheduled'} /></td>
                  <td className="px-2 pt-3 whitespace-nowrap text-slate-600">{r.login}</td>
                  <td className="pl-2 pr-4 pt-3 whitespace-nowrap font-semibold">{r.expiry}{r.state === 'active' && <span className="block font-normal text-[11px] text-amber-800">{timeLeft(s.delegation!.endsAt - now)} left</span>}</td>
                </tr>
                <tr><td colSpan={8} className="px-4 pt-2 pb-3"><RowButtons s={s} state={r.state} actions={actions} /></td></tr>
              </tbody>
            );
          })}
        </table>
      </div>

      <ul className="lg:hidden space-y-3">
        {staff.map(s => {
          const r = row(s);
          return (
            <li key={s.id} className={`p-3.5 rounded-2xl border ${r.state === 'active' ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><button type="button" onClick={() => actions.profile(s)} className="text-sm font-extrabold text-slate-900 text-left">{s.name}</button><p className="text-xs text-slate-600 font-mono">{staffIdOf(s.id)}</p><Presence on={r.online} /></div>
                <div className="flex flex-col items-end gap-1 shrink-0"><StatusChip status={s.status} /><AccessChip state={r.state} /></div>
              </div>
              <div className="mt-2.5"><RoleChips staff={s} acting={r.state === 'active'} /></div>
              <dl className="grid grid-cols-2 gap-2 my-3 text-xs">
                <div><dt className="text-[11px] text-slate-500">Last login</dt><dd className="font-semibold">{r.login}</dd></div>
                <div><dt className="text-[11px] text-slate-500">Access expiry</dt><dd className="font-semibold">{r.expiry}</dd></div>
                <div className="col-span-2"><dt className="text-[11px] text-slate-500">Permissions</dt><dd><Permissions s={s} acting={r.state === 'active' || r.state === 'scheduled'} /></dd></div>
              </dl>
              <RowButtons s={s} state={r.state} actions={actions} />
            </li>
          );
        })}
      </ul>
    </>
  );
};

const RowButtons: React.FC<{ s: UserProfile; state: ReturnType<typeof delegationState>; actions: StaffActions }> = ({ s, state, actions }) => {
  const [confirming, setConfirming] = useState<'suspend' | 'revoke' | null>(null);
  const { runAction, actor } = useApp();
  const suspended = s.status !== 'active';
  const temporary = state === 'active' || state === 'scheduled';
  return (
    <div className="flex flex-wrap gap-1.5">
      <Btn small onClick={() => actions.profile(s)}><IdCard className="w-3.5 h-3.5" /> View Profile</Btn>
      <Btn small onClick={() => actions.permissions(s)}><ListChecks className="w-3.5 h-3.5" /> Edit Roles</Btn>
      <Btn small onClick={() => actions.edit(s)}><Pencil className="w-3.5 h-3.5" /> Edit Staff</Btn>
      {!suspended && <Btn small tone={temporary ? 'secondary' : 'primary'} onClick={() => actions.appoint(s)}><UserCheck className="w-3.5 h-3.5" /> {temporary ? 'Change or extend access' : 'Appoint Acting Admin'}</Btn>}
      <Btn small onClick={() => actions.activity(s)}><History className="w-3.5 h-3.5" /> View Activity</Btn>
      {suspended
        ? <Btn small tone="primary" onClick={() => actor && runAction(() => setStaffSuspended(s, false, actor), `${s.name} can sign in again`)}><CheckCircle2 className="w-3.5 h-3.5" /> Reactivate Account</Btn>
        : <Btn small onClick={() => setConfirming('suspend')}><Ban className="w-3.5 h-3.5 text-rose-600" /> Suspend Account</Btn>}
      {temporary && <Btn small tone="danger" onClick={() => setConfirming('revoke')}><UserX className="w-3.5 h-3.5" /> REVOKE ACCESS NOW</Btn>}
      {confirming === 'revoke' && <RevokeDialog staff={s} onClose={() => setConfirming(null)} />}
      {confirming === 'suspend' && <SuspendDialog staff={s} onClose={() => setConfirming(null)} />}
    </div>
  );
};

/** REVOKE ACCESS NOW: ends temporary access at once. No password is asked for, so nothing slows it down. */
export const RevokeDialog: React.FC<{ staff: UserProfile; onClose: () => void }> = ({ staff, onClose }) => {
  const { actor, runAction } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Revoke access of ${staff.name}?`} onClose={() => !busy && onClose()}>
      <p className="text-sm text-slate-700">
        {staff.name} loses all Acting Admin access immediately, on every device. {staff.permissions?.length ? 'They keep their normal staff access.' : ''} Everything they have done stays as it is, with their name on it.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Btn disabled={busy} onClick={onClose}>Keep access</Btn>
        <Btn tone="danger" disabled={busy} onClick={async () => {
          if (!actor) return;
          setBusy(true);
          const ok = await runAction(() => revokeDelegation(staff, actor).then(() => true), `${staff.name} is no longer Acting Admin`);
          setBusy(false);
          if (ok) onClose();
        }}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />} REVOKE ACCESS NOW</Btn>
      </div>
    </Modal>
  );
};

const SuspendDialog: React.FC<{ staff: UserProfile; onClose: () => void }> = ({ staff, onClose }) => {
  const { actor, runAction } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Suspend ${staff.name}?`} onClose={() => !busy && onClose()}>
      <p className="text-sm text-slate-700">
        {staff.name} is signed out everywhere and cannot sign in until you reactivate the account. Use this if you think somebody else knows their password.
        {staff.delegation ? ' Their Acting Admin access ends too.' : ''} Nothing they have done is deleted.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Btn disabled={busy} onClick={onClose}>Cancel</Btn>
        <Btn tone="danger" disabled={busy} onClick={async () => {
          if (!actor) return;
          setBusy(true);
          const ok = await runAction(() => setStaffSuspended(staff, true, actor).then(() => true), `${staff.name} is suspended and signed out everywhere`);
          setBusy(false);
          if (ok) onClose();
        }}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />} Suspend account</Btn>
      </div>
    </Modal>
  );
};

/** Every role a person holds. */
export const RoleChips: React.FC<{ staff: UserProfile; acting?: boolean }> = ({ staff, acting }) => {
  const roles = STAFF_ROLES.filter(r => rolesOf(staff).includes(r.id));
  const chip = 'inline-block text-[11px] font-bold px-2 py-0.5 rounded-lg whitespace-nowrap';
  return (
    <span className="flex flex-wrap gap-1">
      {acting && <span className={`${chip} bg-amber-400 text-amber-950`}>{ACTING_LABEL}</span>}
      {roles.map(r => <span key={r.id} className={`${chip} bg-emerald-100 text-emerald-900`}>{r.label}</span>)}
      {roles.length === 0 && <span className={`${chip} bg-slate-100 text-slate-700`}>Custom access</span>}
    </span>
  );
};

const Permissions: React.FC<{ s: UserProfile; acting: boolean }> = ({ s, acting }) => {
  const areas = ALL_ADMIN_PERMISSIONS.filter(p => s.permissions?.includes(p)).map(p => AREA_NAMES[p]);
  return (
    <div className="space-y-1">
      <p className="text-slate-700">{areas.join(', ') || 'None'}</p>
      {acting && (
        <details>
          <summary className="cursor-pointer font-bold text-amber-900">+ {s.delegation!.permissions.length} temporary</summary>
          <p className="mt-1 text-slate-700">{s.delegation!.permissions.map(permissionLabel).join(', ')}</p>
        </details>
      )}
    </div>
  );
};

const Presence: React.FC<{ on: boolean }> = ({ on }) => (on
  ? <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><span className="w-1.5 h-1.5 rounded-full bg-emerald-600" /> Signed in now</span>
  : null);

export const StatusChip: React.FC<{ status: AccountStatus }> = ({ status }) => (
  <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-lg ${status === 'active' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-800'}`}>
    {status === 'active' ? 'Active' : 'Suspended'}
  </span>
);

const AccessChip: React.FC<{ state: ReturnType<typeof delegationState> }> = ({ state }) => (
  <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-lg whitespace-nowrap ${state === 'active' ? 'bg-amber-400 text-amber-950' : state === 'scheduled' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
    {state === 'active' ? 'Delegated' : state === 'scheduled' ? 'Delegated, not started' : 'Normal'}
  </span>
);

export const StaffHelp: React.FC = () => (
  <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
    <KeyRound className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-700" />
    Every person signs in with their own login. Passwords are never shown to anyone: new staff and password resets get a secure link by email to set their own.
  </p>
);
