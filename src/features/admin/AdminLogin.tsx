import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ShieldCheck, Lock, ArrowLeft, Loader2, UserRound, Store, LogOut } from 'lucide-react';
import { TextField, PasswordField, FormMessage } from '../../components/FormFields';
import { describeFirebaseError } from '../../services/firebase';
import { signOutEverywhere } from '../../services/auth';

/**
 * Staff login. Admin accounts are created only by the owner (Settings → Staff), never here.
 * After signing in, the role is read from the database; anyone without an admin or owner
 * profile is signed straight back out.
 */
export const AdminLogin: React.FC = () => {
  const { navigateTo, storeProfile, signIn, signInStaffWithGoogle, requestPasswordReset, currentUser, showToast } = useApp();

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'password' | 'google' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Enter your email or username and your password.');
      return;
    }
    setBusy('password');
    try {
      const profile = await signIn(identifier, password);
      if (!profile || (profile.role !== 'admin' && profile.role !== 'owner')) {
        await signOutEverywhere();
        setError('This account does not have admin access.');
      }
      setPassword('');
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy('google');
    try {
      await signInStaffWithGoogle();
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!identifier.trim()) {
      setError('Enter your email or username.');
      return;
    }
    setBusy('reset');
    try {
      await requestPasswordReset(identifier);
      setNotice('If that admin account exists, a reset link has been sent to its email inbox.');
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 flex items-center justify-center p-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 items-center justify-center mb-3">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-white font-display">{storeProfile.name} Admin</h1>
          <p className="text-xs text-emerald-200/80 mt-1">For SEYLAT staff only. Customers log in from the shop.</p>
        </div>

        <div className="bg-white rounded-3xl shadow-2xl p-5 sm:p-6 space-y-4">
          {currentUser && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>You're signed in as customer {currentUser.name}.</span>
              <button onClick={() => signOutEverywhere().then(() => showToast('Signed out', 'info'))} className="font-bold flex items-center gap-1 shrink-0 min-h-[32px]">
                <LogOut className="w-3.5 h-3.5" /> Sign out
              </button>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4" noValidate>
              <TextField
                label="Email or username"
                icon={UserRound}
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                autoComplete="username"
                required
              />
              <PasswordField
                label="Password"
                icon={Lock}
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <div className="flex justify-end -mt-2">
                <button type="button" onClick={() => { setMode('forgot'); setError(null); }} className="text-xs font-bold text-emerald-800 hover:underline py-1">
                  Forgot password?
                </button>
              </div>
              {error && <FormMessage kind="error">{error}</FormMessage>}
              <button
                type="submit"
                disabled={busy !== null}
                className="w-full min-h-[48px] bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2"
              >
                {busy === 'password' && <Loader2 className="w-4 h-4 animate-spin" />}
                Log in to dashboard
              </button>

              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="flex-1 h-px bg-slate-200" /> or <span className="flex-1 h-px bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={busy !== null}
                className="w-full min-h-[48px] border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 font-bold text-sm rounded-xl flex items-center justify-center gap-2"
              >
                {busy === 'google' ? <Loader2 className="w-4 h-4 animate-spin" /> : <span className="font-extrabold text-blue-600">G</span>}
                Owner: continue with Google
              </button>
              <p className="text-[11px] text-slate-500 text-center">
                Admins: use the email and password the owner gave you.
              </p>
            </form>
          ) : (
            <form onSubmit={handleForgot} className="space-y-4" noValidate>
              <p className="text-sm text-slate-600">We'll email a reset link to the address on your admin account.</p>
              <TextField label="Email or username" icon={UserRound} value={identifier} onChange={e => setIdentifier(e.target.value)} required />
              {error && <FormMessage kind="error">{error}</FormMessage>}
              {notice && <FormMessage kind="success">{notice}</FormMessage>}
              <button type="submit" disabled={busy !== null} className="w-full min-h-[48px] bg-emerald-700 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 disabled:opacity-60">
                {busy === 'reset' && <Loader2 className="w-4 h-4 animate-spin" />} Send reset link
              </button>
              <button type="button" onClick={() => { setMode('login'); setError(null); setNotice(null); }} className="w-full text-xs font-bold text-emerald-800 py-2">
                Back to log in
              </button>
            </form>
          )}
        </div>

        <button onClick={() => navigateTo('/')} className="w-full flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-200 hover:text-white py-2">
          <ArrowLeft className="w-3.5 h-3.5" /> <Store className="w-3.5 h-3.5" /> Back to the shop
        </button>
      </div>
    </div>
  );
};
