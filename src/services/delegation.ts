import { collection, deleteField, doc, onSnapshot, orderBy, limit, query, serverTimestamp, updateDoc, WriteBatch, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { AuthFlowError } from './auth';
import { activityIdAt, Actor, attempt, NewActivity, recordActivity } from './activity';
import { ms, serverNow } from './time';
import { AdminPermission, DelegatedPermission, DelegationRecord, rolesOf, UserProfile } from '../types';
import { formatMs, permissionLabel } from '../utils/delegation';
import { Access, accessOf, accessWords, rolesLabel } from '../utils/roles';
import { nowIso } from '../utils/format';

/**
 * Acting Admin appointments, made and ended by the owner only.
 *
 * What the person may do is on their own profile (users/{uid}.delegation), which only the owner can write and
 * the database reads on every request, together with its start and end time. delegations/{id} is the permanent
 * record of who was given what. Both are written in one step, with the line in the staff activity history.
 */
type Staff = Pick<UserProfile, 'id' | 'name' | 'staffRoles' | 'staffRole' | 'delegation'>;

export interface Appointment {
  permissions: DelegatedPermission[];
  startsAt: number;
  endsAt: number;
  reason: string;
}

const delegationRef = (id: string) => doc(db, 'delegations', id);
const words = (a: Pick<Appointment, 'permissions' | 'startsAt' | 'endsAt'>) =>
  `${formatMs(a.startsAt)} to ${formatMs(a.endsAt)}: ${a.permissions.map(permissionLabel).join(', ')}`;

function close(batch: WriteBatch, id: string, status: 'revoked' | 'expired' | 'replaced', owner: Actor) {
  batch.update(delegationRef(id), { status, endedAt: serverTimestamp(), endedBy: owner.uid, endedByName: owner.name });
}

/** Gives temporary access, or changes the access a person already has (the earlier appointment stays on record). */
export async function appointActingAdmin(staff: Staff, a: Appointment, owner: Actor): Promise<void> {
  const reason = a.reason.trim().slice(0, 300);
  const startsAt = Math.round(a.startsAt);
  const endsAt = Math.round(a.endsAt);
  if (!a.permissions.length) throw new AuthFlowError('Choose at least one permission.');
  if (reason.length < 3) throw new AuthFlowError('Write the reason for this appointment.');
  if (endsAt <= startsAt || endsAt <= serverNow()) throw new AuthFlowError('The end must be after the start, and in the future.');
  const ref = doc(collection(db, 'delegations'));
  const current = staff.delegation;
  const entry: NewActivity = {
    action: 'delegation_started', area: 'staff', staffId: staff.id, staffName: staff.name, reason,
    summary: current ? `Changed the Acting Admin access of ${staff.name}, now until ${formatMs(endsAt)}` : `Appointed ${staff.name} as Acting Admin until ${formatMs(endsAt)}`,
    before: current ? words(current) : undefined, after: words({ ...a, startsAt, endsAt }),
  };
  await attempt(owner, entry, async () => {
    const batch = writeBatch(db);
    if (current) close(batch, current.id, 'replaced', owner);
    batch.set(ref, {
      id: ref.id, staffId: staff.id, staffName: staff.name, staffRoles: rolesOf(staff), reason,
      permissions: a.permissions, startsAt, endsAt, status: 'active',
      createdAt: serverTimestamp(), createdBy: owner.uid, createdByName: owner.name,
    });
    batch.update(doc(db, 'users', staff.id), { delegation: { id: ref.id, permissions: a.permissions, startsAt, endsAt, reason }, updatedAt: nowIso() });
    recordActivity(batch, owner, { ...entry, delegationId: ref.id }, { tellOwner: true });
    await batch.commit();
  });
}

/** Ends temporary access at once. Everything done with it stays. */
export async function revokeDelegation(staff: Staff, owner: Actor): Promise<void> {
  const d = staff.delegation;
  if (!d) return;
  const entry: NewActivity = {
    action: 'delegation_revoked', area: 'staff', staffId: staff.id, staffName: staff.name, delegationId: d.id,
    summary: `Ended the Acting Admin access of ${staff.name}`, before: words(d), after: 'No temporary access',
  };
  await attempt(owner, entry, async () => {
    const batch = writeBatch(db);
    close(batch, d.id, 'revoked', owner);
    batch.update(doc(db, 'users', staff.id), { delegation: deleteField(), updatedAt: nowIso() });
    recordActivity(batch, owner, entry, { tellOwner: true });
    await batch.commit();
  });
}

/**
 * The time ran out. The database stopped the access by itself at that moment; this writes it down and tells the
 * owner. Whichever app notices first does it: the line has a fixed id, so it can only be written once.
 */
export async function noteExpiry(staff: Staff, by: Actor): Promise<void> {
  const d = staff.delegation;
  if (!d || serverNow() < d.endsAt) return;
  const batch = writeBatch(db);
  recordActivity(batch, by, {
    action: 'delegation_expired', area: 'staff', staffId: staff.id, staffName: staff.name, delegationId: d.id,
    summary: `The Acting Admin access of ${staff.name} ended automatically (time was up)`, before: words(d), after: 'No temporary access',
  }, { tellOwner: true, id: activityIdAt(d.endsAt, `expired-${d.id}`) });
  await batch.commit().catch(err => {
    if ((err as { code?: string })?.code !== 'permission-denied') throw err; // already written by the other app
  });
}

/** The owner's app tidies up an appointment whose time is over. */
export async function closeExpired(staff: Staff, owner: Actor): Promise<void> {
  const d = staff.delegation;
  if (!d || serverNow() < d.endsAt) return;
  await noteExpiry(staff, owner);
  const batch = writeBatch(db);
  close(batch, d.id, 'expired', owner);
  batch.update(doc(db, 'users', staff.id), { delegation: deleteField(), updatedAt: nowIso() });
  await batch.commit();
}

export const markReviewed = (delegationId: string) => updateDoc(delegationRef(delegationId), { reviewedAt: serverTimestamp() });

/** Every appointment ever made, newest first (owner only). */
export const watchDelegations = (max: number, onData: (d: DelegationRecord[]) => void, onError: (err: Error) => void) =>
  onSnapshot(query(collection(db, 'delegations'), orderBy('createdAt', 'desc'), limit(max)), s => onData(s.docs.map(x => {
    const d = x.data({ serverTimestamps: 'estimate' });
    return { ...(d as DelegationRecord), id: x.id, createdAt: ms(d.createdAt) ?? 0, endedAt: ms(d.endedAt), reviewedAt: ms(d.reviewedAt) };
  })), onError);

// ---------------------------------------------------------------------------
// Normal staff accounts (owner only)
// ---------------------------------------------------------------------------

const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));
/** Whether a change gives a person something they could not do before. The database then wants a recent sign-in. */
export const givesMore = (staff: UserProfile, permissions: AdminPermission[]) => permissions.some(p => !staff.permissions?.includes(p));

/** Changes a staff member's name and phone number. */
export async function saveStaffDetails(staff: UserProfile, next: { name: string; phone: string }, owner: Actor): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', staff.id), { ...next, updatedAt: nowIso() });
  recordActivity(batch, owner, {
    action: 'staff_edited', area: 'staff', staffId: staff.id, staffName: next.name, summary: `Edited the account of ${next.name}`,
    before: `${staff.name}, ${staff.phone || 'no phone'}`, after: `${next.name}, ${next.phone || 'no phone'}`,
  });
  await batch.commit();
}

/** Adds or removes a staff member's roles and permissions. It applies at once, also where they are signed in now. */
export async function saveStaffAccess(staff: UserProfile, next: Access, owner: Actor): Promise<void> {
  const before = accessOf(staff);
  if (same(before.roles, next.roles) && same(before.permissions, next.permissions)) return;
  const added = next.roles.filter(r => !before.roles.includes(r)), removed = before.roles.filter(r => !next.roles.includes(r));
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', staff.id), {
    staffRoles: next.roles, permissions: next.permissions, updatedAt: nowIso(), ...(staff.staffRole ? { staffRole: deleteField() } : {}),
  });
  recordActivity(batch, owner, {
    action: 'permissions_changed', area: 'staff', staffId: staff.id, staffName: staff.name,
    summary: `Changed the ${added.length || removed.length ? 'roles' : 'permissions'} of ${staff.name}${added.length ? `: added ${rolesLabel(added)}` : ''}${removed.length ? `${added.length ? '; ' : ': '}removed ${rolesLabel(removed)}` : ''}`,
    before: accessWords(before), after: accessWords(next),
  });
  await batch.commit();
}

/** Suspends an account (it is signed out everywhere and refused by the database at once) or lets it back in. */
export async function setStaffSuspended(staff: UserProfile, suspended: boolean, owner: Actor): Promise<void> {
  const batch = writeBatch(db);
  if (suspended && staff.delegation) close(batch, staff.delegation.id, serverNow() < staff.delegation.endsAt ? 'revoked' : 'expired', owner);
  batch.update(doc(db, 'users', staff.id), {
    status: suspended ? 'deactivated' : 'active', updatedAt: nowIso(), ...(suspended && staff.delegation ? { delegation: deleteField() } : {}),
  });
  recordActivity(batch, owner, {
    action: suspended ? 'staff_suspended' : 'staff_reactivated', area: 'staff', staffId: staff.id, staffName: staff.name,
    summary: suspended ? `Suspended the account of ${staff.name}` : `Reactivated the account of ${staff.name}`,
    before: suspended ? 'Active' : 'Suspended', after: suspended ? 'Suspended' : 'Active',
  });
  await batch.commit();
}
