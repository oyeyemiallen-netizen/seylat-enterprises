import React, { useEffect, useState } from 'react';
import { BellRing, Loader2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AlertState, alertState, turnOffAlerts, turnOnAlerts } from '../../services/push';

const DISMISSED_KEY = 'seylat_alerts_card_dismissed';

/**
 * Turns alerts on this device on or off. The browser's permission question only appears after the person taps
 * the button, so nobody is asked out of the blue.
 */
export const AlertsCard: React.FC<{
  /** What the alerts are about, e.g. "orders, payments and replies". */
  about: string;
  /** Only an invitation: hidden once alerts are on, can't be turned on, or the person closed it. */
  invite?: boolean;
}> = ({ about, invite }) => {
  const { profile, currentUser, showToast } = useApp();
  const uid = profile?.id ?? '';
  const [state, setState] = useState<AlertState>(() => alertState(uid));
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(() => { try { return Boolean(localStorage.getItem(DISMISSED_KEY)); } catch { return false; } });

  useEffect(() => {
    const check = () => setState(alertState(uid)); // the permission can change in the browser's settings
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [uid]);

  if (!uid || (invite && (dismissed || state !== 'off'))) return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const next = await turnOnAlerts(uid, currentUser ? 'customer' : 'staff');
      setState(next);
      if (next === 'on') showToast('Alerts are on for this device.');
    } catch (err) {
      console.error('Alerts', err);
      showToast('Alerts could not be turned on. Please try again.', 'alert');
    }
    setBusy(false);
  };
  const turnOff = async () => {
    setBusy(true);
    await turnOffAlerts(uid);
    setState(alertState(uid));
    setBusy(false);
    showToast('Alerts are off for this device.', 'info');
  };
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* storage blocked */ }
  };

  const text: Record<AlertState, string> = {
    on: `This device gets alerts about ${about}.`,
    off: `Get an alert on this device about ${about}.`,
    blocked: 'Alerts are blocked for this site. Allow notifications for it in your browser or phone settings, then come back here.',
    'install-first': 'To get alerts on iPhone or iPad: tap Share, choose "Add to Home Screen", then open Seylat from your Home Screen.',
    unsupported: 'This browser cannot show alerts. Your messages are still kept here.',
  };

  return (
    <section aria-label="Alerts on this device" className="p-3.5 rounded-2xl border border-amber-300 bg-amber-50 flex items-start gap-3">
      <span className="w-9 h-9 rounded-xl bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0"><BellRing className="w-[18px] h-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-emerald-950">Alerts on this device</p>
        <p className="text-xs text-slate-700 mt-0.5">{text[state]}</p>
        {state === 'off' && (
          <button type="button" onClick={turnOn} disabled={busy} className="mt-2.5 px-4 min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5">
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Turn on alerts
          </button>
        )}
        {state === 'on' && (
          <button type="button" onClick={turnOff} disabled={busy} className="mt-1 min-h-[36px] text-xs font-bold text-emerald-800 underline underline-offset-2">Turn off</button>
        )}
      </div>
      {invite && <button type="button" onClick={dismiss} aria-label="Not now" className="min-h-[36px] min-w-[36px] -mt-1.5 -mr-1.5 flex items-center justify-center text-slate-500 hover:text-slate-800"><X className="w-4 h-4" /></button>}
    </section>
  );
};
