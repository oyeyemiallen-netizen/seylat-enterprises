import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut,
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  getDocFromServer,
  collection,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  orderBy
} from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

/**
 * Robot protection (Firebase App Check). It starts once the site's reCAPTCHA key is filled in as
 * "recaptchaSiteKey" in firebase-applet-config.json; the key is public, not a secret. Switch on "Enforce"
 * in the Firebase console only after the live site has been seen sending verified requests.
 */
const protect = (target: typeof app) => {
  if (firebaseConfig.recaptchaSiteKey) {
    initializeAppCheck(target, { provider: new ReCaptchaEnterpriseProvider(firebaseConfig.recaptchaSiteKey), isTokenAutoRefreshEnabled: true });
  }
  return target;
};
protect(app);

// Initialize Cloud Firestore with specified Database ID
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Initialize Firebase Authentication
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

/**
 * A second, separate Firebase Auth instance. The owner uses it to create an admin's login
 * without being signed out of their own session.
 */
export const getStaffCreationAuth = () => {
  const name = 'staff-account-creation';
  const secondaryApp = getApps().some(a => a.name === name) ? getApp(name) : protect(initializeApp(firebaseConfig, name));
  return getAuth(secondaryApp);
};

/** Turns a Firebase error into a short message a customer or admin can act on. */
export function describeFirebaseError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return 'Incorrect login details. Check your phone/email and password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters.';
    case 'auth/invalid-email':
      return 'That email address is not valid.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
    case 'unavailable':
      return 'Network problem. Check your internet connection and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in window was closed before finishing.';
    case 'auth/operation-not-allowed':
      return 'Creating accounts with a password is switched off for this store right now. Please try again later or contact SEYLAT.';
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not enabled for this web address yet. Add it under Firebase Authentication > Settings > Authorized domains.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then click the button again.';
    case 'auth/requires-recent-login':
      return 'For your security, log out and log in again, then retry.';
    case 'permission-denied':
      return 'You do not have permission to do that.';
    default:
      return error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';
  }
}

// Initial connection verification test
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline or pending connection check.');
    }
    return false;
  }
}
