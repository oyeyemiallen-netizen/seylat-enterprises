import React, { useState } from 'react';
import { KeyRound, Loader2, Lock, LockOpen } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { describeFirebaseError } from '../../../services/firebase';
import { currentUserHasPassword, MIN_PASSWORD_LENGTH } from '../../../services/auth';
import { STATS_IDLE_MINUTES } from '../../../services/statsLock';
import { Btn, Modal } from './ui';

const field = 'w-full p-2.5 text-sm border border-slate-200 rounded-xl bg-white';

/** Owner only: choose or replace the Sales Statistics password. */
const StatsPasswordModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { stats, showToast } = useApp();
  const [own, setOwn] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasPassword = currentUserHasPassword();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (next !== again) return setError('The two new passwords are not the same.');
    setBusy(true);
    setError(null);
    try {
      await stats.setPassword(next, own);
      showToast('Sales Statistics password saved. Enter it to unlock.');
      onClose();
    } catch (err) {
      setError(describeFirebaseError(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={stats.status === 'set' ? 'Change Sales Statistics password' : 'Set Sales Statistics password'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        <p className="text-slate-600">Choose a password that is different from your login password, and give it only to people who may see the business figures. If it is forgotten, you can set a new one here.</p>
        {hasPassword && (
          <label className="block font-bold text-slate-700">Your own login password
            <input type="password" autoComplete="current-password" required value={own} onChange={e => setOwn(e.target.value)} className={`${field} mt-1`} />
          </label>
        )}
        <label className="block font-bold text-slate-700">New Sales Statistics password
          <input type="password" autoComplete="new-password" required value={next} onChange={e => setNext(e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="block font-bold text-slate-700">Type it again
          <input type="password" autoComplete="new-password" required value={again} onChange={e => setAgain(e.target.value)} className={`${field} mt-1`} />
        </label>
        {!hasPassword && <p className="text-slate-500">Google will ask you to confirm it is you before the password is saved.</p>}
        {error && <p role="alert" className="font-semibold text-rose-700">{error}</p>}
        <Btn type="submit" tone="primary" disabled={busy} className="w-full">{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save password</Btn>
      </form>
    </Modal>
  );
};

/** The password screen shown in place of anything that reveals sales figures. */
export const StatsLockScreen: React.FC<{ title?: string; note?: string }> = ({ title = 'Sales Statistics', note }) => {
  const { stats, isOwner } = useApp();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await stats.unlock(password);
    } catch (err) {
      setError(describeFirebaseError(err));
      setBusy(false);
    }
    setPassword('');
  };

  return (
    <section aria-label={`${title} locked`} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center">
      <span className="w-11 h-11 mx-auto rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center"><Lock className="w-5 h-5" /></span>
      <h2 className="mt-3 text-sm font-extrabold text-slate-900">{title} is locked</h2>
      {note && <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">{note}</p>}
      {!stats.eligible ? (
        <p className="mt-1 text-xs text-slate-600">Only the owner or an authorised administrator can open this.</p>
      ) : stats.status === 'loading' ? (
        <p className="mt-3 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline" /> Loading…</p>
      ) : stats.status === 'unavailable' ? (
        <p className="mt-1 text-xs text-amber-800">The lock could not be checked. Check your connection; if this continues, the updated database rules still need to be published.</p>
      ) : stats.status === 'unset' ? (
        isOwner ? (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-slate-600">No password has been set yet. Set one to open the figures.</p>
            <Btn tone="primary" small onClick={() => setSettingUp(true)}><KeyRound className="w-3.5 h-3.5" /> Set password</Btn>
          </div>
        ) : <p className="mt-1 text-xs text-slate-600">The owner has not set the password yet.</p>
      ) : (
        <form onSubmit={submit} className="mt-4 max-w-xs mx-auto space-y-2">
          <input type="password" autoComplete="off" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Sales Statistics password" aria-label="Sales Statistics password" className={field} />
          {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
          <Btn type="submit" tone="primary" disabled={busy || !password} className="w-full">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LockOpen className="w-4 h-4" />} Unlock</Btn>
          {isOwner && <button type="button" onClick={() => setSettingUp(true)} className="text-xs font-bold text-emerald-800 min-h-[34px]">Forgot or change password</button>}
        </form>
      )}
      {settingUp && <div className="text-left"><StatsPasswordModal onClose={() => setSettingUp(false)} /></div>}
    </section>
  );
};

/** Renders its content only while unlocked. The content is not mounted before that, so it requests no data. */
export const StatsGate: React.FC<{ title?: string; note?: string; children: React.ReactNode }> = ({ title, note, children }) => {
  const { stats } = useApp();
  return stats.unlocked ? <>{children}</> : <StatsLockScreen title={title} note={note} />;
};

/** Shown across the admin while the figures are open. */
export const StatsUnlockedBar: React.FC = () => {
  const { stats, isOwner } = useApp();
  const [changing, setChanging] = useState(false);
  return (
    <>
      {stats.unlocked && (
        <div className="mb-4 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center gap-2">
          <LockOpen className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-[10rem]">Sales Statistics is unlocked. It locks after {STATS_IDLE_MINUTES} minutes without activity.</span>
          {isOwner && <Btn small tone="ghost" onClick={() => setChanging(true)}>Change password</Btn>}
          <Btn small onClick={() => stats.lock()}><Lock className="w-3.5 h-3.5" /> Lock now</Btn>
        </div>
      )}
      {changing && <StatsPasswordModal onClose={() => setChanging(false)} />}
    </>
  );
};
