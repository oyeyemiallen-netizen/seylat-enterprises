import React, { useCallback, useRef, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { currentUserHasPassword, recentlySignedIn } from '../../../services/auth';
import { describeFirebaseError } from '../../../services/firebase';
import { FormMessage, PasswordField } from '../../../components/FormFields';
import { Btn, Modal } from './ui';

/**
 * Asks the person at the screen to prove who they are before a sensitive change. Skipped when they signed in less
 * than four minutes ago. The database asks for the same, so leaving this out would only make the change fail.
 *
 *   const identity = useIdentityCheck();
 *   if (!(await identity.ask('Appointing an Acting Admin'))) return;
 *   ... {identity.dialog}
 */
export function useIdentityCheck(): { ask: (what: string) => Promise<boolean>; dialog: React.ReactNode } {
  const [what, setWhat] = useState<string | null>(null);
  const answer = useRef<((ok: boolean) => void) | null>(null);

  const ask = useCallback(async (reason: string) => {
    if (await recentlySignedIn().catch(() => false)) return true;
    setWhat(reason);
    return new Promise<boolean>(resolve => { answer.current = resolve; });
  }, []);
  const finish = useCallback((ok: boolean) => {
    setWhat(null);
    answer.current?.(ok);
    answer.current = null;
  }, []);

  return { ask, dialog: what ? <IdentityDialog what={what} onDone={finish} /> : null };
}

const IdentityDialog: React.FC<{ what: string; onDone: (ok: boolean) => void }> = ({ what, onDone }) => {
  const { confirmIdentity, staffUser, stats } = useApp();
  const byPassword = currentUserHasPassword();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useCallback(() => onDone(false), [onDone]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await confirmIdentity(password);
      onDone(true);
    } catch (err) {
      setError(describeFirebaseError(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Confirm it is you" onClose={cancel}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-700 flex items-start gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
          <span>{what} is a sensitive change. Confirm that you are <strong>{staffUser?.name}</strong> to continue.</span>
        </p>
        {byPassword && <PasswordField label="Your own login password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" autoFocus required />}
        {stats.unlocked && <p className="text-xs text-slate-500">Sales Statistics locks again when you confirm.</p>}
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <div className="flex justify-end gap-2 pt-1">
          <Btn type="button" tone="ghost" disabled={busy} onClick={cancel}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy || (byPassword && !password)}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} {byPassword ? 'Confirm' : 'Confirm with Google'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
};
