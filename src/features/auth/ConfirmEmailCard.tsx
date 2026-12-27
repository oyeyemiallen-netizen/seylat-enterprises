import React, { useEffect, useState } from 'react';
import { Loader2, MailCheck } from 'lucide-react';
import { emailNeedsConfirming, sendEmailConfirmation } from '../../services/auth';
import { describeFirebaseError } from '../../services/firebase';

/** Asks a customer who logs in with an email to confirm it, so a password reset really reaches them. */
export const ConfirmEmailCard: React.FC = () => {
  const [email, setEmail] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let open = true;
    emailNeedsConfirming().then(e => { if (open) setEmail(e); });
    return () => { open = false; };
  }, []);

  if (!email) return null;

  const send = async () => {
    setState('sending');
    setError(null);
    try {
      await sendEmailConfirmation();
      setState('sent');
    } catch (err) {
      setError(describeFirebaseError(err));
      setState('idle');
    }
  };

  return (
    <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50 flex flex-wrap items-center gap-3">
      <MailCheck className="w-5 h-5 text-amber-700 shrink-0" />
      <div className="flex-1 min-w-[180px] text-xs text-amber-950">
        <p className="font-bold text-sm">Confirm your email</p>
        <p className="break-words" aria-live="polite">
          {state === 'sent' ? `We sent a link to ${email}. Open it, and check your spam folder if you don't see it.` : `Confirm ${email} so you can reset your password if you forget it.`}
        </p>
        {error && <p role="alert" className="mt-1 font-semibold text-rose-700">{error}</p>}
      </div>
      {state !== 'sent' && (
        <button type="button" onClick={send} disabled={state === 'sending'} className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-60 flex items-center gap-1.5">
          {state === 'sending' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Send link
        </button>
      )}
    </div>
  );
};
