import React, { useMemo, useState } from 'react';
import {
  UserPlus, ShieldCheck, Loader2, Ban, CheckCircle2, UserMinus, Mail, Crown, History, Users, KeyRound, Lock,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { useApp } from '../../../context/AppContext';
import {
  AccountStatus, AdminPermission, ALL_ADMIN_PERMISSIONS, roleForPermissions, STAFF_ROLES, StaffRole, staffRoleLabel, UserProfile,
} from '../../../types';
import { db, describeFirebaseError } from '../../../services/firebase';
import { createStaffAccount, removeStaffAccess, sendStaffPasswordLink } from '../../../services/auth';
import { formatDate, formatDateTime, isLikelyEmail, nowIso } from '../../../utils/format';
import { TextField, FormMessage } from '../../../components/FormFields';
import { Btn, Card, EmptyState, Modal, SectionHeader } from './ui';
import { useAdmins, useLoginActivity } from './useAdminData';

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

/**
 * Owner only. Staff accounts, their roles and permissions, access recovery and sign-in activity.
 * Every change here is also enforced by the database rules: only an active owner can create, change
 * or remove staff, and nobody can change or remove the owner account.
 */
export const AccessSection: React.FC = () => {
  const { staffUser } = useApp();
  const admins = useAdmins(true);
  const activity = useLoginActivity(true);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const lastLogin = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of activity.data) if (!m.has(a.uid)) m.set(a.uid, a.at);
    return m;
  }, [activity.data]);

  const staff = [...admins.data].sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'active' ? -1 : 1));
  const activeCount = staff.filter(a => a.status === 'active').length;
  const editing = staff.find(a => a.id === editingId) ?? null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="User & Access Management"
        subtitle="Create staff accounts, choose what each person can do, and revoke access when someone leaves."
        actions={<Btn tone="primary" onClick={() => setCreating(true)}><UserPlus className="w-4 h-4" /> Create account</Btn>}
      />

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {STAFF_ROLES.map(r => (
          <div key={r.id} className="p-4 rounded-2xl bg-white/80 backdrop-blur border border-emerald-100 shadow-sm">
            <p className="text-sm font-extrabold text-emerald-950">{r.label}</p>
            <p className="text-xs text-slate-600 mt-1">{r.summary}</p>
            <p className="text-[11px] font-bold text-amber-700 mt-2">{staff.filter(a => a.staffRole === r.id && a.status === 'active').length} active</p>
          </div>
        ))}
      </div>

      <Card title={`Staff accounts (${activeCount} active)`} icon={Users}>
        <div className="divide-y divide-slate-100 -my-2">
          {staffUser && (
            <div className="py-3 flex items-center gap-3">
              <Avatar name={staffUser.name} owner />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{staffUser.name} <span className="text-[11px] font-semibold text-slate-500">(you)</span></p>
                <p className="text-[11px] text-slate-500 truncate">{staffUser.email}</p>
              </div>
              <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-amber-100 text-amber-900 flex items-center gap-1"><Crown className="w-3 h-3" /> Owner</span>
              <span className="hidden sm:flex text-[11px] text-slate-400 items-center gap-1" title="The owner account cannot be changed or removed by anyone else"><Lock className="w-3 h-3" /> Protected</span>
            </div>
          )}
          {admins.loading ? (
            <p className="py-4 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
          ) : admins.error ? (
            <p className="py-4 text-xs text-rose-700">{admins.error}</p>
          ) : staff.length === 0 ? (
            <div className="py-2"><EmptyState icon={UserPlus} title="No staff accounts yet" text="Use “Create account” to invite a manager, sales, inventory or customer care staff member." /></div>
          ) : staff.map(a => (
            <button key={a.id} onClick={() => setEditingId(a.id)} className={`w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 rounded-xl px-1 ${a.status === 'deactivated' ? 'opacity-60' : ''}`}>
              <Avatar name={a.name} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{a.name}</p>
                <p className="text-[11px] text-slate-500 truncate">
                  {a.email}{a.username ? ` · @${a.username}` : ''} · {lastLogin.has(a.id) ? `last sign-in ${formatDateTime(lastLogin.get(a.id)!)}` : 'not signed in yet'}
                </p>
              </div>
              <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-100 whitespace-nowrap">{staffRoleLabel(a)}</span>
              <StatusChip status={a.status} />
            </button>
          ))}
        </div>
      </Card>

      <Card title="Sign-in activity" icon={History}>
        {activity.loading ? (
          <p className="text-xs text-slate-500">Loading…</p>
        ) : activity.error ? (
          <p className="text-xs text-rose-700">{activity.error}</p>
        ) : activity.data.length === 0 ? (
          <p className="text-xs text-slate-500">No staff sign-ins recorded yet. Each owner and staff sign-in is listed here from now on.</p>
        ) : (
          <div className="divide-y divide-slate-100 -my-2 max-h-[420px] overflow-y-auto">
            {activity.data.map(a => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate">{a.name} <span className="font-semibold text-slate-500">· {staffRoleLabel(a)}</span></p>
                  <p className="text-[11px] text-slate-500">{a.method === 'google' ? 'Google sign-in' : 'Password sign-in'} · {a.device}</p>
                </div>
                <p className="text-[11px] text-slate-600 tabular-nums whitespace-nowrap">{formatDateTime(a.at)}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-700" />
        Passwords are never shown to anyone. New staff and password resets get a secure link by email to set their own password.
        Staff are signed out automatically after 30 minutes without activity, and after 12 hours in total.
      </p>

      {creating && <CreateStaffModal onClose={() => setCreating(false)} />}
      {editing && <EditStaffModal staff={editing} lastLogin={lastLogin.get(editing.id)} onClose={() => setEditingId(null)} />}
    </div>
  );
};

const Avatar: React.FC<{ name: string; owner?: boolean }> = ({ name, owner }) => (
  <span className={`w-9 h-9 rounded-xl text-sm font-extrabold flex items-center justify-center shrink-0 ${owner ? 'bg-amber-400 text-amber-950' : 'bg-emerald-700 text-white'}`}>
    {name.trim().charAt(0).toUpperCase() || '?'}
  </span>
);

const StatusChip: React.FC<{ status: AccountStatus }> = ({ status }) => (
  <span className={`text-[10px] font-extrabold uppercase tracking-wide px-2 py-1 rounded-lg ${status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
    {status === 'active' ? 'Active' : 'Deactivated'}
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
      <option value="deactivated">Deactivated: created, but cannot sign in yet</option>
    </select>
  </label>
);

const CreateStaffModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { staffUser, showToast } = useApp();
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
    if (!staffUser) return;
    setBusy(true);
    try {
      await createStaffAccount({ name, email, phone, username, permissions: perms, staffRole: roleForPermissions(perms), status }, staffUser.id);
      showToast(`Account created. ${name.trim().split(' ')[0]} will get an email at ${email.trim()} to set their own password.`);
      onClose();
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Create staff account" onClose={onClose}>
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
    </Modal>
  );
};

const EditStaffModal: React.FC<{ staff: UserProfile; lastLogin?: string; onClose: () => void }> = ({ staff, lastLogin, onClose }) => {
  const { runAction } = useApp();
  const [name, setName] = useState(staff.name);
  const [phone, setPhone] = useState(staff.phone);
  const [perms, setPerms] = useState<AdminPermission[]>(staff.permissions ?? []);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'remove' | 'deactivate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deactivated = staff.status === 'deactivated';

  const save = async () => {
    setError(null);
    if (name.trim().length < 2) return setError('Enter their full name.');
    if (perms.length === 0) return setError('Choose a role or at least one area. To stop all access, deactivate the account instead.');
    setBusy(true);
    const ok = await runAction(
      () => updateDoc(doc(db, 'users', staff.id), { name: name.trim(), phone: phone.trim(), permissions: perms, staffRole: roleForPermissions(perms), updatedAt: nowIso() }).then(() => true),
      `${name.trim()}'s account saved`
    );
    setBusy(false);
    if (ok) onClose();
  };

  const setStatus = async (next: AccountStatus) => {
    setConfirm(null);
    await runAction(
      () => updateDoc(doc(db, 'users', staff.id), { status: next, updatedAt: nowIso() }),
      next === 'active' ? `${staff.name} can sign in again` : `${staff.name} is deactivated and signed out everywhere`
    );
  };

  return (
    <Modal title={staff.name} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <StatusChip status={staff.status} />
          <span>{staff.email}{staff.username ? ` · @${staff.username}` : ''}</span>
          <span>· added {formatDate(staff.createdAt)}</span>
          <span>· {lastLogin ? `last sign-in ${formatDateTime(lastLogin)}` : 'not signed in yet'}</span>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <TextField label="Full name" value={name} onChange={e => setName(e.target.value)} />
          <TextField label="Phone number" type="tel" value={phone} onChange={e => setPhone(e.target.value)} />
        </div>
        <RolePicker perms={perms} onChange={setPerms} />
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <div className="flex justify-end">
          <Btn tone="primary" disabled={busy} onClick={save}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save changes</Btn>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2">
          <p className="text-xs font-bold text-slate-700">Access</p>
          <div className="flex flex-wrap gap-2">
            <Btn small onClick={() => runAction(() => sendStaffPasswordLink(staff.email), `Password reset link sent to ${staff.email}`)}>
              <KeyRound className="w-3.5 h-3.5" /> Send password reset link
            </Btn>
            {deactivated ? (
              <Btn small tone="primary" onClick={() => setStatus('active')}><CheckCircle2 className="w-3.5 h-3.5" /> Reactivate</Btn>
            ) : (
              <Btn small onClick={() => setConfirm('deactivate')}><Ban className="w-3.5 h-3.5" /> Deactivate</Btn>
            )}
            <Btn small tone="danger" onClick={() => setConfirm('remove')}><UserMinus className="w-3.5 h-3.5" /> Revoke access permanently</Btn>
          </div>
          <p className="text-[11px] text-slate-500">
            The reset link lets them choose a new password themselves; you never see it. Deactivating stops their access at once and can be undone.
          </p>
        </div>

        {confirm && (
          <div className="p-3 rounded-2xl border border-rose-200 bg-rose-50 space-y-2">
            <p className="text-xs text-rose-900">
              {confirm === 'deactivate'
                ? `${staff.name} will be signed out on every device and won't be able to sign in until you reactivate them.`
                : `${staff.name}'s staff account will be removed (for someone who has left). Their sign-in will no longer open anything. Orders, stock records and activity they were part of are kept. This can't be undone; to give access again, create a new account.`}
            </p>
            <div className="flex justify-end gap-2">
              <Btn small tone="ghost" onClick={() => setConfirm(null)}>Cancel</Btn>
              {confirm === 'deactivate' ? (
                <Btn small tone="danger" onClick={() => setStatus('deactivated')}>Deactivate</Btn>
              ) : (
                <Btn small tone="danger" onClick={async () => {
                  const ok = await runAction(() => removeStaffAccess(staff).then(() => true), `${staff.name}'s access has been revoked`);
                  if (ok) onClose();
                }}>Revoke access</Btn>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
