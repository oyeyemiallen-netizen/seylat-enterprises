import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile as updateAuthProfile,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  updatePassword,
  linkWithCredential,
  EmailAuthProvider,
  User as FirebaseUser,
} from 'firebase/auth';
import { serverTimestamp, addDoc, collection, doc, getDoc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { auth, db, googleProvider, getStaffCreationAuth } from './firebase';
import { releaseDevice } from './push';
import { leaveDesk } from './supportDesk';
import { closeSession, countFailedSignIn, deviceSummary, markReauthentication } from './staffSessions';
import { Actor, recordActivity } from './activity';
import { AccountStatus, AdminPermission, DeliveryAddress, JobRole, LoginActivity, rolesOf, UserProfile, UserRole } from '../types';
import { isLikelyEmail, normalizePhone, nowIso } from '../utils/format';
import { accessWords } from '../utils/roles';

/** The business owner's Google account; the database rules recognise it for first-time setup. */
export const BOOTSTRAP_OWNER_EMAIL = 'oyeyemiallen@gmail.com';

/** Phone-only accounts get a generated sign-in email on this domain. It never receives mail. */
const PHONE_LOGIN_DOMAIN = 'phone.seylat.app';

const phoneAliasKey = (phone: string) => `phone_${normalizePhone(phone)}`;
const usernameAliasKey = (username: string) => `user_${username.trim().toLowerCase()}`;

export const isGeneratedLoginEmail = (email: string) => email.endsWith(`@${PHONE_LOGIN_DOMAIN}`);

export const MIN_PASSWORD_LENGTH = 8;

export class AuthFlowError extends Error {}

/**
 * Looks up a phone number or username. The database only shows the sign-in email of phone-only accounts
 * (a made-up address) and staff usernames; for a phone number that belongs to an account with a real email it
 * refuses, so nobody can turn a phone number into someone's email.
 */
async function readAlias(key: string): Promise<{ taken: boolean; authEmail?: string }> {
  try {
    const snap = await getDoc(doc(db, 'loginAliases', key));
    return snap.exists() ? { taken: true, authEmail: (snap.data() as { authEmail: string }).authEmail } : { taken: false };
  } catch (err) {
    if ((err as { code?: string })?.code === 'permission-denied') return { taken: true };
    throw err;
  }
}

/** Finds the Firebase sign-in email for whatever the person typed: an email, a phone number or a username. */
async function resolveLoginEmail(identifier: string): Promise<string> {
  const value = identifier.trim();
  if (isLikelyEmail(value)) return value.toLowerCase();

  const digits = normalizePhone(value);
  const key = digits.length >= 7 ? phoneAliasKey(value) : usernameAliasKey(value);
  const alias = await readAlias(key);
  if (!alias.taken) {
    throw new AuthFlowError(
      digits.length >= 7 ? 'No account uses this phone number.' : 'No account uses this username.'
    );
  }
  if (!alias.authEmail) throw new AuthFlowError('This phone number has an email on its account. Please use that email instead of the phone number.');
  return alias.authEmail;
}

export async function fetchProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

const WRONG_PASSWORD = ['auth/invalid-credential', 'auth/wrong-password', 'auth/invalid-login-credentials'];

/** Signs in with email, phone or username and returns the person's profile. */
export async function signInWithIdentifier(identifier: string, password: string): Promise<UserProfile | null> {
  const email = await resolveLoginEmail(identifier);
  const cred = await signInWithEmailAndPassword(auth, email, password).catch(err => {
    if (WRONG_PASSWORD.includes((err as { code?: string })?.code ?? '')) void countFailedSignIn(email);
    throw err;
  });
  const profile = await fetchProfile(cred.user.uid);
  if (profile?.status === 'deactivated') {
    await signOut(auth);
    throw new AuthFlowError('This account has been deactivated. Please contact SEYLAT.');
  }
  if (profile && isStaffRole(profile.role)) await recordStaffLogin(profile, 'password');
  return profile;
}

export interface CustomerRegistration {
  name: string;
  phone: string;
  email?: string;
  password: string;
  address: Pick<DeliveryAddress, 'street' | 'unitApt' | 'city' | 'deliveryNotes'>;
}

/** Creates a customer login and profile. The role is always 'customer'; the database rules enforce this. */
export async function registerCustomer(input: CustomerRegistration): Promise<UserProfile> {
  const phoneDigits = normalizePhone(input.phone);
  if (phoneDigits.length < 10) throw new AuthFlowError('Enter a valid phone number.');
  const email = input.email?.trim().toLowerCase() ?? '';
  if (email && !isLikelyEmail(email)) throw new AuthFlowError('That email address is not valid.');

  const aliasRef = doc(db, 'loginAliases', phoneAliasKey(input.phone));
  if ((await readAlias(aliasRef.id)).taken) {
    throw new AuthFlowError('An account with this phone number already exists. Try logging in instead.');
  }

  const authEmail = email || `p${phoneDigits}@${PHONE_LOGIN_DOMAIN}`;
  const cred = await createUserWithEmailAndPassword(auth, authEmail, input.password);
  const user = cred.user;
  const createdAt = nowIso();

  const profile: UserProfile = {
    id: user.uid,
    role: 'customer',
    status: 'active',
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    authEmail,
    savedAddresses: input.address.street.trim()
      ? [{
          id: `addr-${Date.now()}`,
          isDefault: true,
          fullName: input.name.trim(),
          phone: input.phone.trim(),
          street: input.address.street.trim(),
          unitApt: input.address.unitApt?.trim() || '',
          city: input.address.city.trim() || 'Lagos',
          postalCode: '',
          deliveryNotes: input.address.deliveryNotes?.trim() || '',
          dropOffType: 'hand_in_person',
        }]
      : [],
    favoriteProductIds: [],
    createdAt,
    updatedAt: createdAt,
  };

  try {
    await setDoc(doc(db, 'users', user.uid), profile);
    await setDoc(aliasRef, { uid: user.uid, authEmail, type: 'phone' });
  } catch (err) {
    // Don't leave a login behind without a profile.
    await deleteDoc(doc(db, 'users', user.uid)).catch(() => {});
    await user.delete().catch(() => {});
    throw err;
  }

  updateAuthProfile(user, { displayName: profile.name }).catch(() => {});
  if (email) sendEmailVerification(user).catch(() => {});
  return profile;
}

/** The signed-in person's email if they log in with it and have not confirmed it yet; otherwise null. */
export async function emailNeedsConfirming(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user?.email || user.emailVerified || isGeneratedLoginEmail(user.email)) return null;
  await user.reload().catch(() => {}); // they may have opened the link since signing in
  return user.emailVerified ? null : user.email;
}

export async function sendEmailConfirmation(): Promise<void> {
  if (auth.currentUser) await sendEmailVerification(auth.currentUser);
}

/** Sends a reset link. Phone-only accounts have no mailbox, so they are told to contact the store. */
export async function requestPasswordReset(identifier: string): Promise<void> {
  const email = await resolveLoginEmail(identifier);
  if (isGeneratedLoginEmail(email)) {
    throw new AuthFlowError(
      'This account was registered with a phone number only, so we cannot email a reset link. Please call SEYLAT to reset your password.'
    );
  }
  await sendPasswordResetEmail(auth, email);
}

const hasPasswordLogin = (user: FirebaseUser) => user.providerData.some(p => p.providerId === 'password');

/** Changes the signed-in person's password, or adds one if they only used Google so far. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw new AuthFlowError('You are not signed in.');
  if (hasPasswordLogin(user)) {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
    await updatePassword(user, newPassword);
  } else {
    await linkWithCredential(user, EmailAuthProvider.credential(user.email, newPassword));
  }
}

export const currentUserHasPassword = () => (auth.currentUser ? hasPasswordLogin(auth.currentUser) : false);

/** How long ago the signed-in person last proved who they are, in milliseconds. */
async function sinceSignIn(user: FirebaseUser): Promise<number> {
  return Date.now() - Number((await user.getIdTokenResult()).claims.auth_time) * 1000;
}
/** The database asks for a sign-in within five minutes; a minute is kept for filling in the form. */
export const recentlySignedIn = async () => Boolean(auth.currentUser && (await sinceSignIn(auth.currentUser)) < 4 * 60_000);

/** Proves that the person at the screen is the account's owner, before a sensitive change. */
export async function confirmIdentity(password: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw new AuthFlowError('You are not signed in.');
  try {
    if (hasPasswordLogin(user)) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    else await reauthenticateWithPopup(user, googleProvider);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (WRONG_PASSWORD.includes(code)) throw new AuthFlowError('Your own login password is not correct.');
    if (code === 'auth/user-mismatch') throw new AuthFlowError('Choose the same Google account you are signed in with.');
    throw err;
  }
  await user.getIdToken(true);
  markReauthentication(Number((await user.getIdTokenResult()).claims.auth_time) * 1000);
}

/**
 * Google sign-in for staff. The owner's verified Google account sets up the owner profile
 * the first time; anyone else must already have a staff profile.
 */
export async function signInStaffWithGoogle(): Promise<UserProfile> {
  const cred = await signInWithPopup(auth, googleProvider);
  const user = cred.user;
  let profile = await fetchProfile(user.uid);

  if (!profile && user.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL && user.emailVerified) {
    const createdAt = nowIso();
    profile = {
      id: user.uid,
      role: 'owner',
      status: 'active',
      name: user.displayName || 'SEYLAT Owner',
      email: user.email.toLowerCase(),
      phone: '',
      authEmail: user.email.toLowerCase(),
      savedAddresses: [],
      favoriteProductIds: [],
      createdAt,
      updatedAt: createdAt,
    };
    await setDoc(doc(db, 'users', user.uid), profile);
  }

  if (!profile || (profile.role !== 'admin' && profile.role !== 'owner')) {
    await signOut(auth);
    throw new AuthFlowError('This Google account does not have admin access.');
  }
  if (profile.status === 'deactivated') {
    await signOut(auth);
    throw new AuthFlowError('This admin account has been deactivated.');
  }
  await recordStaffLogin(profile, 'google');
  return profile;
}

/** Records a staff sign-in. Failing to record never blocks the sign-in itself. */
async function recordStaffLogin(profile: UserProfile, method: LoginActivity['method']) {
  const entry: Omit<LoginActivity, 'id'> = {
    uid: profile.id,
    name: profile.name,
    role: profile.role,
    ...(profile.role === 'admin' ? { staffRoles: rolesOf(profile) } : {}),
    method,
    at: nowIso(),
    device: deviceSummary(),
  };
  await addDoc(collection(db, 'loginActivity'), entry).catch(err => console.error('Could not record sign-in', err));
}

/** A long random password nobody ever sees; the new staff member replaces it through the setup link. */
function unguessablePassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)) + 'aA1!';
}

export interface NewStaffAccount {
  name: string;
  email: string;
  phone?: string;
  username?: string;
  staffRoles: JobRole[];
  permissions: AdminPermission[];
  status: AccountStatus;
}

/**
 * Owner only: creates a staff login without signing the owner out, then emails the new staff member a
 * secure link to choose their own password. No one, the owner included, ever sees or sets it.
 * The database rules allow only an active owner to write an admin profile.
 */
export async function createStaffAccount(input: NewStaffAccount, owner: Actor): Promise<UserProfile> {
  const email = input.email.trim().toLowerCase();
  if (!isLikelyEmail(email)) throw new AuthFlowError('Enter a valid email address for the admin.');
  const username = input.username?.trim().toLowerCase() || '';
  if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) {
    throw new AuthFlowError('Username can use 3–30 letters, numbers, dots, dashes or underscores.');
  }
  if (username && (await readAlias(usernameAliasKey(username))).taken) {
    throw new AuthFlowError('That username is already taken.');
  }

  const staffAuth = getStaffCreationAuth();
  const cred = await createUserWithEmailAndPassword(staffAuth, email, unguessablePassword());
  const newUid = cred.user.uid;
  await signOut(staffAuth);

  const createdAt = nowIso();
  const profile: UserProfile = {
    id: newUid,
    role: 'admin',
    status: input.status,
    name: input.name.trim(),
    email,
    phone: input.phone?.trim() || '',
    authEmail: email,
    savedAddresses: [],
    favoriteProductIds: [],
    permissions: input.permissions,
    staffRoles: input.staffRoles,
    createdAt,
    updatedAt: createdAt,
    createdBy: owner.uid,
    ...(username ? { username } : {}),
  };
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', newUid), profile);
  recordActivity(batch, owner, {
    action: 'staff_added', area: 'staff', staffId: newUid, staffName: profile.name, summary: `Created a staff account for ${profile.name}`,
    after: accessWords({ roles: input.staffRoles, permissions: input.permissions }),
  });
  await batch.commit();
  if (username) {
    await setDoc(doc(db, 'loginAliases', usernameAliasKey(username)), { uid: newUid, authEmail: email, type: 'username' });
  }
  await sendPasswordResetEmail(auth, email);
  return profile;
}

/**
 * Secure access recovery for a staff member: emails them a link to set a new password.
 * The owner never sees or chooses the password.
 */
export async function sendStaffPasswordLink(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

/**
 * Owner only: revokes a staff member's access for good (for someone who has left). Deletes their staff
 * profile and username login, so their sign-in no longer opens anything. Orders and logs they touched stay.
 */
export async function removeStaffAccess(staff: Pick<UserProfile, 'id' | 'username' | 'role' | 'name' | 'delegation'>, owner: Actor): Promise<void> {
  if (staff.role !== 'admin') throw new AuthFlowError('Only admin accounts can be removed.');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', staff.id));
  if (staff.username) batch.delete(doc(db, 'loginAliases', usernameAliasKey(staff.username)));
  if (staff.delegation) batch.update(doc(db, 'delegations', staff.delegation.id), { status: 'revoked', endedAt: serverTimestamp(), endedBy: owner.uid, endedByName: owner.name });
  recordActivity(batch, owner, {
    action: 'staff_removed', area: 'staff', staffId: staff.id, staffName: staff.name, summary: `Removed the staff account of ${staff.name}`,
  });
  await batch.commit();
}

/** Keeps the phone-number login working after a customer changes their phone. */
export async function movePhoneAlias(oldPhone: string, newPhone: string, uid: string, authEmail: string) {
  if (normalizePhone(oldPhone) === normalizePhone(newPhone)) return;
  const newRef = doc(db, 'loginAliases', phoneAliasKey(newPhone));
  if ((await readAlias(newRef.id)).taken) {
    throw new AuthFlowError('Another account already uses this phone number.');
  }
  await setDoc(newRef, { uid, authEmail, type: 'phone' });
  if (normalizePhone(oldPhone).length >= 7) {
    await deleteDoc(doc(db, 'loginAliases', phoneAliasKey(oldPhone))).catch(() => {});
  }
}

export const isStaffRole = (role?: UserRole | null) => role === 'admin' || role === 'owner';

/** Signs out, after taking this device off the person's alerts so the next person here never sees them. */
export const signOutEverywhere = async () => {
  await Promise.all([releaseDevice(), leaveDesk(), closeSession()]);
  await signOut(auth);
};
