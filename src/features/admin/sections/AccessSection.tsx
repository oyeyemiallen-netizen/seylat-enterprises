import React, { useMemo, useState } from 'react';
import { UserPlus, UserCheck, Loader2, UserMinus, Mail, Crown, History, Users, KeyRound } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import {
  AccountStatus, AdminPermission, ALL_ADMIN_PERMISSIONS, DelegationRecord, roleForPermissions, STAFF_ROLES, StaffRole, UserProfile,
} from '../../../types';
import { describeFirebaseError } from '../../../services/firebase';
import { saveStaffAccount } from '../../../services/delegation';
import { createStaffAccount, removeStaffAccess, sendStaffPasswordLink } from '../../../services/auth';
import { formatDate, formatDateTime, isLikelyEmail } from '../../../utils/format';
import { formatMs, permissionLabel } from '../../../utils/delegation';
import { TextField, FormMessage } from '../../../components/FormFields';
import { Btn, Card, EmptyState, Modal, SectionHeader } from './ui';
import { useAdmins, useLoginActivity } from './useAdminData';
import { StaffHelp, StaffTable, StatusChip } from './StaffTable';
import { AppointModal } from './AppointModal';
import { ActivityHistory, HistoryStart } from './ActivityHistory';
import { SecurityPanel } from './SecurityPanel';
import { useIdentityCheck } from './IdentityCheck';

const PERMISSION_LABELS: Record<AdminPermission, string> = {
  orders: 'Orders: view, set transport fees, process and update delivery',
  payments: 'Payments: verify and confirm customer payments, fund tracking',
  discounts: 'Discounts: give customers special discounts and discount orders before payment',
  products: 'Products & prices',
  inventory: 'Inventory: stock levels, movements, low-stock alerts',
  customers: 'Customers: view customer details',
  reports: 'Reports & analytics',
  support: 'Customer care: read and answer customer messages',
  announcements: 'Announcements & notifications: send messages to customers',
};

type Tab = 'staff' | 'history' | 'appointments' | 'security';
const TABS: { id: Tab; label: string }[] = [
  { id: 'staff', label: 'Staff' },
  { id: 'history', label: 'Activity history' },
  { id: 'appointments', label: 'Acting Admin record' },
  { id: 'security', label: 'Security' },
];
export interface AccessView extends HistoryStart { tab: Tab }

/**
 * STAFF MANAGEMENT / ADMIN DELEGATION, owner only: staff accounts and their permissions, appointing an Acting
 * Admin for a while, everything staff have done, and sign-in security. Every change here is also enforced by the
 * database rules: only an active owner can create, change or remove staff or give access, and nobody can change
 * or remove the owner account.
 */
export const AccessSection: React.FC<{ view?: AccessView }> = ({ view }) => {
  const { staffUser, office } = useApp();
  const admins = useAdmins(true);
  const logins = useLoginActivity(true);
  const [tab, setTab] = useState<Tab>(view?.tab ?? 'staff');
  const [history, setHistory] = useState<HistoryStart & { n: number }>({ by: view?.by, delegationId: view?.delegationId, n: 0 });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ id: string; part: 'details' | 'permissions' } | null>(null);
  const [appointing, setAppointing] = useState<{ person?: UserProfile } | null>(null);

  const lastLogin = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of logins.data) if (!m.has(a.uid)) m.set(a.uid, a.at);
    return m;
  }, [logins.data]);

  const staff = [...admins.data].sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'active' ? -1 : 1));
  const active = staff.filter(a => a.status === 'active');
  const edited = staff.find(a => a.id === editing?.id) ?? null;
  const showHistory = (start: HistoryStart) => { setHistory(h => ({ ...start, n: h.n + 1 })); setTab('history'); };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Staff Management / Admin Delegation"
        subtitle="Who works here, what each person may do, and everything they did."
        actions={<>
          <Btn onClick={() => setCreating(true)}><UserPlus className="w-4 h-4" /> Add Staff</Btn>
          <Btn tone="primary" onClick={() => setAppointing({})}><UserCheck className="w-4 h-4" /> Appoint Acting Admin</Btn>
        </>}
      />

      {office.status === 'unavailable' && <FormMessage kind="error">Some staff records could not be loaded. Check your connection and refresh the page.</FormMessage>}

      <div role="tablist" aria-label="Staff management" className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {TABS.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
            className={`px-3.5 min-h-[40px] text-sm font-bold rounded-xl whitespace-nowrap ${tab === x.id ? 'bg-emerald-800 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>{x.label}</button>
        ))}
      </div>

      {tab === 'staff' ? (
        <>
          {staffUser && (
            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <Avatar name={staffUser.name} owner />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{staffUser.name} <span className="text-[11px] font-semibold text-slate-500">(you)</span></p>
                <p className="text-[11px] text-slate-500 truncate">Account owner. No one else can change or remove this account.</p>
              </div>
              <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-amber-100 text-amber-900 flex items-center gap-1 whitespace-nowrap"><Crown className="w-3 h-3" /> Main Admin</span>
            </div>
          )}
          <Card title={`Staff accounts (${active.length} active)`} icon={Users}>
            {admins.loading ? <p className="text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
              : admins.error ? <p className="text-xs text-rose-700">{admins.error}</p>
              : staff.length === 0 ? <EmptyState icon={UserPlus} title="No staff accounts yet" text="Use “Add Staff” to invite a manager, sales, inventory or customer care staff member. You can then appoint one of them as Acting Admin." />
              : <StaffTable staff={staff} lastLogin={lastLogin} actions={{
                  edit: s => setEditing({ id: s.id, part: 'details' }),
                  permissions: s => setEditing({ id: s.id, part: 'permissions' }),
                  appoint: s => setAppointing({ person: s }),
                  activity: s => showHistory({ by: s.id }),
                }} />}
          </Card>
          <StaffHelp />
        </>
      ) : tab === 'history' ? <ActivityHistory key={history.n} start={history} />
        : tab === 'appointments' ? <Appointments onOpen={d => showHistory({ delegationId: d.id })} />
        : <SecurityPanel logins={logins} />}

      {creating && <CreateStaffModal onClose={() => setCreating(false)} />}
      {edited && editing && <EditStaffModal staff={edited} part={editing.part} lastLogin={lastLogin.get(edited.id)} onClose={() => setEditing(null)} />}
      {appointing && <AppointModal staff={active} person={appointing.person} onClose={() => setAppointing(null)} />}
    </div>
  );
};

/** Every appointment ever made: who, why, for how long, with what, and how it ended. */
const Appointments: React.FC<{ onOpen: (d: DelegationRecord) => void }> = ({ onOpen }) => {
  const { office, now } = useApp();
  const status = (d: DelegationRecord) => (d.status === 'revoked' ? 'Revoked' : d.status === 'replaced' ? 'Changed' : d.status === 'expired' || now >= d.endsAt ? 'Expired' : now < d.startsAt ? 'Not started' : 'Active');
  return (
    <Card title="Acting Admin record" icon={History}>
      {office.delegations.length === 0 ? <EmptyState icon={UserCheck} title="No one has been Acting Admin yet" /> : (
        <ul className="divide-y divide-slate-100 -my-3">
          {office.delegations.map(d => (
            <li key={d.id} className="py-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">{d.staffName} <span className={`ml-1 text-[11px] px-2 py-0.5 rounded-lg ${status(d) === 'Active' ? 'bg-amber-400 text-amber-950' : 'bg-slate-100 text-slate-700'}`}>{status(d)}</span></p>
                <Btn small onClick={() => onOpen(d)}><History className="w-3.5 h-3.5" /> What they did</Btn>
              </div>
              <p className="text-slate-700">{formatMs(d.startsAt)} to {formatMs(d.endsAt)}{d.status !== 'active' && d.status !== 'expired' && d.endedAt ? `, ended ${formatMs(d.endedAt)} by ${d.endedByName}` : ''}</p>
              <p className="text-slate-600">Reason: {d.reason}</p>
              <details><summary className="cursor-pointer font-semibold text-emerald-900">{d.permissions.length} permissions</summary><p className="mt-1 text-slate-700">{d.permissions.map(permissionLabel).join(', ')}</p></details>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

const Avatar: React.FC<{ name: string; owner?: boolean }> = ({ name, owner }) => (
  <span className={`w-9 h-9 rounded-xl text-sm font-extrabold flex items-center justify-center shrink-0 ${owner ? 'bg-amber-400 text-amber-950' : 'bg-emerald-700 text-white'}`}>
    {name.trim().charAt(0).toUpperCase() || '?'}
  </span>
);

/** Role presets plus the individual areas, which the owner can fine-tune ("custom"). */
const RolePicker: React.FC<{ perms: AdminPermission[]; onChange: (p: AdminPermission[]) => void }> = ({ perms, onChange }) => {
  const role: StaffRole = roleForPermissions(perms);
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-bold text-slate-700 mb-1">Role</legend>
      <div className="grid gap-2">
        {STAFF_ROLES.map(r => (
          <label key={r.id} className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${role === r.id ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 hover:bg-slate-50'}`}>
            <input type="radio" name="staff-role" className="mt-0.5" checked={role === r.id} onChange={() => onChange([...r.permissions])} />
            <span>
              <span className="block text-sm font-bold text-slate-900">{r.label}</span>
              <span className="block text-[11px] text-slate-500">{r.summary}</span>
            </span>
          </label>
        ))}
      </div>
      <details className="rounded-xl border border-slate-200 p-3" open={role === 'custom'}>
        <summary className="text-xs font-bold text-slate-700 cursor-pointer">
          Fine-tune access {role === 'custom' && <span className="text-amber-700">(custom)</span>}
        </summary>
        <div className="mt-2 space-y-1">
          {ALL_ADMIN_PERMISSIONS.map(p => (
            <label key={p} className="flex items-center gap-2 text-sm min-h-[32px]">
              <input type="checkbox" checked={perms.includes(p)} onChange={e => onChange(e.target.checked ? [...perms, p] : perms.filter(x => x !== p))} />
              {PERMISSION_LABELS[p]}
            </label>
          ))}
        </div>
      </details>
    </fieldset>
  );
};

const StatusPicker: React.FC<{ value: AccountStatus; onChange: (s: AccountStatus) => void }> = ({ value, onChange }) => (
  <label className="block">
    <span className="block text-xs font-bold text-slate-700 mb-1">Account status</span>
    <select value={value} onChange={e => onChange(e.target.value as AccountStatus)} className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white">
      <option value="active">Active: can sign in once they set a password</option>
      <option value="deactivated">Suspended: created, but cannot sign in yet</option>
    </select>
  </label>
);

const CreateStaffModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { actor, showToast } = useApp();
  const identity = useIdentityCheck();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [perms, setPerms] = useState<AdminPermission[]>([...STAFF_ROLES[1].permissions]);
  const [status, setStatus] = useState<AccountStatus>('active');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Enter the person\'s full name.');
    if (!isLikelyEmail(email)) return setError('Enter a valid email address. The password setup link is sent there.');
    if (perms.length === 0) return setError('Choose a role or at least one area of access.');
    if (!actor || !(await identity.ask('Creating a staff account'))) return;
    setBusy(true);
    try {
      await createStaffAccount({ name, email, phone, username, permissions: perms, staffRole: roleForPermissions(perms), status }, actor);
      showToast(`Account created. ${name.trim().split(' ')[0]} will get an email at ${email.trim()} to set their own password.`);
      onClose();
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Add staff" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <TextField label="Full name" value={name} onChange={e => setName(e.target.value)} required />
        <TextField label="Email address (their login)" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="off" />
        <div className="grid sm:grid-cols-2 gap-3">
          <TextField label="Phone number" type="tel" value={phone} onChange={e => setPhone(e.target.value)} />
          <TextField label="Username (optional)" value={username} onChange={e => setUsername(e.target.value)} autoComplete="off" hint="Can be used instead of the email to log in." />
        </div>
        <RolePicker perms={perms} onChange={setPerms} />
        <StatusPicker value={status} onChange={setStatus} />
        <FormMessage kind="success">
          No password is set here. They'll get a secure email link to choose their own password; nobody else ever sees it.
        </FormMessage>
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <div className="flex justify-end gap-2 pt-1">
          <Btn type="button" tone="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Create & send invitation</Btn>
        </div>
      </form>
      {identity.dialog}
    </Modal>
  );
};

const EditStaffModal: React.FC<{ staff: UserProfile; part: 'details' | 'permissions'; lastLogin?: string; onClose: () => void }> = ({ staff, part, lastLogin, onClose }) => {
  const { runAction, actor } = useApp();
  const identity = useIdentityCheck();
  const [name, setName] = useState(staff.name);
  const [phone, setPhone] = useState(staff.phone);
  const [perms, setPerms] = useState<AdminPermission[]>(staff.permissions ?? []);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (name.trim().length < 2) return setError('Enter their full name.');
    if (part === 'permissions' && perms.length === 0) return setError('Choose a role or at least one area. To stop all access, suspend the account instead.');
    if (!actor || (part === 'permissions' && !(await identity.ask('Changing what a staff member can do')))) return;
    setBusy(true);
    const ok = await runAction(
      () => saveStaffAccount(staff, { name: name.trim(), phone: phone.trim(), permissions: perms, staffRole: roleForPermissions(perms) }, actor).then(() => true),
      `${name.trim()}'s account saved`
    );
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title={part === 'permissions' ? `Permissions · ${staff.name}` : `Edit staff · ${staff.name}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <StatusChip status={staff.status} />
          <span>{staff.email}{staff.username ? ` · @${staff.username}` : ''}</span>
          <span>· added {formatDate(staff.createdAt)}</span>
          <span>· {lastLogin ? `last sign-in ${formatDateTime(lastLogin)}` : 'not signed in yet'}</span>
        </div>

        {part === 'permissions' ? (
          <>
            <p className="text-xs text-slate-600">Their normal, permanent access. For temporary access while you are away, use Appoint Acting Admin.</p>
            <RolePicker perms={perms} onChange={setPerms} />
          </>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            <TextField label="Full name" value={name} onChange={e => setName(e.target.value)} />
            <TextField label="Phone number" type="tel" value={phone} onChange={e => setPhone(e.target.value)} />
          </div>
        )}
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <div className="flex justify-end">
          <Btn tone="primary" disabled={busy} onClick={save}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save changes</Btn>
        </div>

        {part === 'details' && (
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <p className="text-xs font-bold text-slate-700">Login</p>
            <div className="flex flex-wrap gap-2">
              <Btn small onClick={() => runAction(() => sendStaffPasswordLink(staff.email), `Password reset link sent to ${staff.email}`)}>
                <KeyRound className="w-3.5 h-3.5" /> Send password reset link
              </Btn>
              <Btn small tone="danger" onClick={() => setRemoving(true)}><UserMinus className="w-3.5 h-3.5" /> Remove account permanently</Btn>
            </div>
            <p className="text-[11px] text-slate-500">The reset link lets them choose a new password themselves; you never see it.</p>
          </div>
        )}

        {removing && (
          <div className="p-3 rounded-2xl border border-rose-200 bg-rose-50 space-y-2">
            <p className="text-xs text-rose-900">
              {staff.name}'s staff account will be removed, for someone who has left. Their sign-in will no longer open anything. Orders, stock records and everything they did are kept. This cannot be undone; to give access again, create a new account. To stop access for now, use Suspend Account instead.
            </p>
            <div className="flex justify-end gap-2">
              <Btn small tone="ghost" onClick={() => setRemoving(false)}>Cancel</Btn>
              <Btn small tone="danger" onClick={async () => {
                if (!actor) return;
                const ok = await runAction(() => removeStaffAccess(staff, actor).then(() => true), `${staff.name}'s account has been removed`);
                if (ok) onClose();
              }}>Remove account</Btn>
            </div>
          </div>
        )}
      </div>
      {identity.dialog}
    </Modal>
  );
};
