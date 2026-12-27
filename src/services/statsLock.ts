import { deleteApp, initializeApp, FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword, EmailAuthProvider, inMemoryPersistence, initializeAuth, reauthenticateWithCredential,
  reauthenticateWithPopup, signInWithEmailAndPassword,
} from 'firebase/auth';
import { deleteDoc, doc, Firestore, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, googleProvider } from './firebase';
import { AuthFlowError, currentUserHasPassword, MIN_PASSWORD_LENGTH } from './auth';
import { nowIso } from '../utils/format';

/**
 * Sales Statistics password.
 *
 * The password belongs to a separate "lock" login in Firebase Authentication, so Google stores it hashed,
 * checks it on its own servers and slows down guessing. It is never written to the database or this app.
 * That login can do one thing only: write a short permit (statsUnlocks) for one staff member's current
 * sign-in. The database rules hand over delivered orders and the payment ledger, which every sales figure
 * is worked out from, only while such a permit is valid. Skipping the password screen therefore gains nothing.
 */
export interface StatsLockConfig {
  /** Uid of the lock login. A permit from any other (older) lock login is refused. */
  uid: string;
  loginEmail: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
}

export const statsLockRef = () => doc(db, 'security', 'salesStats');

/** Server-side life of a permit; it is renewed while the person is active. Must match the rules. */
export const PERMIT_MINUTES = 15;
export const STATS_IDLE_MINUTES = 10;

export interface StatsSession {
  renew: () => Promise<void>;
  end: () => Promise<void>;
}

const describe = (err: unknown): Error => {
  const code = (err as { code?: string })?.code ?? '';
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/invalid-login-credentials', 'auth/user-not-found'].includes(code)) {
    return new AuthFlowError('Incorrect Sales Statistics password.');
  }
  if (code === 'auth/user-mismatch') return new AuthFlowError('Choose the same Google account you are signed in with.');
  return err as Error;
};

/** A separate app instance kept in memory only, so the staff member's own sign-in is untouched. */
function lockApp(): FirebaseApp {
  return initializeApp(firebaseConfig, `stats-lock-${crypto.randomUUID()}`);
}

/** Checks the password on the server and, if right, permits this sign-in to read the sales data. */
export async function openStatsSession(config: StatsLockConfig, password: string): Promise<StatsSession> {
  const user = auth.currentUser;
  if (!user) throw new AuthFlowError('You are not signed in.');
  // auth_time identifies this sign-in, so a permit never works on another device or after logging out.
  const session = String((await user.getIdTokenResult()).claims.auth_time);
  const app = lockApp();
  try {
    const cred = await signInWithEmailAndPassword(initializeAuth(app, { persistence: inMemoryPersistence }), config.loginEmail, password);
    const lockDb: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
    const id = `${user.uid}_${session}`;
    const renew = () => setDoc(doc(lockDb, 'statsUnlocks', id), { uid: user.uid, session, lockUid: cred.user.uid, grantedAt: serverTimestamp() });
    await renew();
    let ended = false;
    return {
      renew,
      end: async () => {
        if (ended) return;
        ended = true;
        await deleteDoc(doc(lockDb, 'statsUnlocks', id)).catch(err => console.error('Could not remove the statistics permit; it expires by itself.', err));
        await deleteApp(app).catch(() => {});
      },
    };
  } catch (err) {
    await deleteApp(app).catch(() => {});
    throw describe(err);
  }
}

/**
 * Owner only: sets or replaces the password. The owner proves who they are again first, and the database
 * accepts the change only within five minutes of that. Replacing it ends every permit already given.
 */
export async function setStatsPassword(newPassword: string, ownerPassword: string, by: { uid: string; name: string }): Promise<void> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) throw new AuthFlowError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  const user = auth.currentUser;
  if (!user?.email) throw new AuthFlowError('You are not signed in.');
  try {
    if (currentUserHasPassword()) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, ownerPassword));
    else await reauthenticateWithPopup(user, googleProvider);
  } catch (err) {
    const e = describe(err);
    throw e.message === 'Incorrect Sales Statistics password.' ? new AuthFlowError('Your own login password is not correct.') : e;
  }
  await user.getIdToken(true);

  const app = lockApp();
  try {
    const loginEmail = `stats-${crypto.randomUUID()}@lock.seylat.app`;
    const cred = await createUserWithEmailAndPassword(initializeAuth(app, { persistence: inMemoryPersistence }), loginEmail, newPassword);
    const config: StatsLockConfig = { uid: cred.user.uid, loginEmail, updatedAt: nowIso(), updatedBy: by.uid, updatedByName: by.name };
    try {
      await setDoc(statsLockRef(), config);
    } catch (err) {
      await cred.user.delete().catch(() => {}); // don't leave an unused login behind
      throw err;
    }
  } finally {
    await deleteApp(app).catch(() => {});
  }
}
