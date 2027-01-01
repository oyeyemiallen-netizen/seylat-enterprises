import React, { useEffect, useState } from 'react';
import { LogOut, Loader2, Repeat, ShieldCheck, UserRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { staffRoleLabel } from '../types';
import { ACTING_LABEL } from '../utils/delegation';

/**
 * Confirmation before signing out (or switching account). Signing out clears only this device's
 * sign-in; the account, orders, addresses and business data are untouched.
 */
export const SignOutDialog: React.FC = () => {
  const { signOutRequest, cancelSignOut, confirmSignOut, currentUser, staffUser, acting } = useApp();
  const [busy, setBusy] = useState(false);
  const person = staffUser ?? currentUser;

  useEffect(() => {
    if (!signOutRequest) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelSignOut();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [signOutRequest, cancelSignOut]);

  if (!signOutRequest || !person) return null;
  const switching = signOutRequest === 'switch';
  const staff = Boolean(staffUser);

  const go = async () => {
    setBusy(true);
    await confirmSignOut();
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-emerald-950/50 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={cancelSignOut} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="signout-title"
        aria-describedby="signout-text"
        className="relative w-full sm:max-w-sm bg-white/95 backdrop-blur-xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-white/60 p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6"
      >
        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mb-3">
          {switching ? <Repeat className="w-6 h-6" /> : <LogOut className="w-6 h-6" />}
        </div>
        <h2 id="signout-title" className="text-lg font-bold text-slate-900 font-display">
          {switching ? 'Switch account?' : 'Log out?'}
        </h2>

        <div className="mt-3 flex items-center gap-3 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100">
          <span className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            {staff ? <ShieldCheck className="w-4 h-4" /> : <UserRound className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{person.name}</p>
            <p className="text-[11px] font-semibold text-emerald-800">{acting ? ACTING_LABEL : staffRoleLabel(person)}</p>
          </div>
        </div>

        <p id="signout-text" className="mt-3 text-xs text-slate-600 leading-relaxed">
          {switching
            ? `You'll be signed out of this account first. Then sign in with the other account's own details${staff ? ' (staff accounts always need their password or Google sign-in again)' : ''}.`
            : `You'll need to sign in again to ${staff ? 'use the dashboard' : 'place orders or see your account'}.`}{' '}
          {staff ? 'Nothing in the business records changes.' : 'Your orders, addresses and cart are kept.'}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={cancelSignOut} className="min-h-[46px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-slate-700">
            Stay signed in
          </button>
          <button
            onClick={go}
            disabled={busy}
            autoFocus
            className="min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
            {switching ? 'Sign out & switch' : 'Log out'}
          </button>
        </div>
      </div>
    </div>
  );
};
