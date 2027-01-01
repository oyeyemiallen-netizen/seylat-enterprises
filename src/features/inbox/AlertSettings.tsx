import React, { useEffect, useState } from 'react';
import { LockKeyhole, Play, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AlertArea, AlertCategory } from '../../types';
import { onSoundReady, playSound, SoundKind, soundIsReady, soundIsSupported } from '../../utils/alertSound';
import { AlertsCard } from './AlertsCard';

interface Choice { id: AlertCategory; label: string; hint: string; sound: SoundKind; area?: AlertArea }

const CUSTOMER_CHOICES: Choice[] = [
  { id: 'chat', label: 'Chat replies', hint: 'When our staff answer you.', sound: 'reply' },
  { id: 'orders', label: 'Order progress', hint: 'Received, being packed, ready, dispatched and delivered.', sound: 'notice' },
  { id: 'announcements', label: 'Announcements and offers', hint: 'New products, promotions and news.', sound: 'notice' },
];
const STAFF_CHOICES: Choice[] = [
  { id: 'orders', label: 'Orders', hint: 'New orders and cancellation requests.', sound: 'order', area: 'orders' },
  { id: 'payments', label: 'Payments', hint: 'Customers who say they have paid.', sound: 'payment', area: 'payments' },
  { id: 'support', label: 'Customer messages', hint: 'New enquiries, messages and complaints.', sound: 'message', area: 'support' },
  { id: 'staff', label: 'Staff and security', hint: 'Acting Admin access, what they change, and unusual sign-ins.', sound: 'payment', area: 'staff' },
  { id: 'reminders', label: 'Reminders', hint: 'Every 15 minutes while something is still waiting.', sound: 'order' },
];

/** Sound, volume, what to be alerted about, and alerts on this device. Saved to the person's own account. */
export const AlertSettings: React.FC = () => {
  const { alertPrefs: prefs, setAlertPrefs, currentUser, staffAlerts } = useApp();
  const customer = Boolean(currentUser);
  const choices = customer ? CUSTOMER_CHOICES : STAFF_CHOICES.filter(c => !c.area || staffAlerts.areas.includes(c.area));
  // While the slider moves only the number changes; it is saved, and heard, when it is let go.
  const [volume, setVolume] = useState(prefs.volume);
  useEffect(() => setVolume(prefs.volume), [prefs.volume]);

  const saveVolume = () => {
    if (volume !== prefs.volume) setAlertPrefs({ volume });
    void playSound(customer ? 'reply' : 'order', volume);
  };

  return (
    <div className="space-y-3">
      <AlertsCard about={customer ? 'your orders, payments, announcements and replies' : 'new orders, payments and messages'} />

      <section aria-label="Sounds" className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <Switch on={prefs.sound} onChange={sound => setAlertPrefs({ sound })} label="Alert sounds" hint={soundIsSupported() ? 'Plays once for each new alert.' : 'This browser cannot play alert sounds.'} icon={prefs.sound ? Volume2 : VolumeX} />
        {prefs.sound && soundIsSupported() && (
          <label className="flex items-center gap-3 text-xs font-semibold text-slate-700">
            Volume
            <input
              type="range" min={10} max={100} step={5} value={Math.round(volume * 100)}
              onChange={e => setVolume(Number(e.target.value) / 100)} onPointerUp={saveVolume} onKeyUp={saveVolume}
              className="flex-1 min-w-0 h-9 accent-emerald-700" aria-label="Alert volume"
            />
            <span className="w-10 text-right tabular-nums">{Math.round(volume * 100)}%</span>
          </label>
        )}
        <p className="text-[11px] text-slate-500">Your phone's own volume and silent switch still apply.</p>
      </section>

      <section aria-label="What to alert me about" className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Alert me about</h3>
        <p className="text-xs text-slate-500 mt-0.5">Turning one off stops its sound and device alert. It still appears in your notifications.</p>
        <div className="mt-2 divide-y divide-slate-100">
          {choices.map(c => {
            const on = !prefs.muted.includes(c.id);
            return (
              <div key={c.id} className="py-3 flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <Switch on={on} onChange={next => setAlertPrefs({ muted: next ? prefs.muted.filter(m => m !== c.id) : [...prefs.muted, c.id] })} label={c.label} hint={c.hint} />
                </div>
                {prefs.sound && soundIsSupported() && (
                  <button type="button" onClick={() => void playSound(c.sound, prefs.volume)} aria-label={`Hear the sound for ${c.label.toLowerCase()}`} title="Hear the sound"
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 text-emerald-800 hover:bg-emerald-50 flex items-center justify-center shrink-0"><Play className="w-4 h-4" /></button>
                )}
              </div>
            );
          })}
          {customer && (
            <div className="py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900">Payments, invoices and cancellations</p>
                <p className="text-xs text-slate-500">Always on, because they are about your money.</p>
              </div>
              <LockKeyhole className="w-4 h-4 text-slate-400 mr-3 shrink-0" aria-label="Always on" />
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

const Switch: React.FC<{ on: boolean; onChange: (on: boolean) => void; label: string; hint?: string; icon?: React.FC<{ className?: string }> }> = ({ on, onChange, label, hint, icon: Icon }) => (
  <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="w-full min-h-[44px] flex items-center gap-3 text-left">
    {Icon && <Icon className="w-5 h-5 text-emerald-700 shrink-0" />}
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-bold text-slate-900">{label}</span>
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </span>
    <span aria-hidden="true" className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors ${on ? 'bg-emerald-700' : 'bg-slate-300'}`}>
      <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </span>
  </button>
);

/** Shown while the browser is still holding sounds back, which it does until the page has been tapped once. */
export const SoundNotice: React.FC = () => {
  const { alertPrefs } = useApp();
  const [ready, setReady] = useState(() => soundIsReady());
  useEffect(() => onSoundReady(() => setReady(soundIsReady())), []);
  if (ready || !alertPrefs.sound || !soundIsSupported()) return null;
  return (
    <button type="button" className="w-full mb-4 min-h-[44px] px-4 py-2 rounded-2xl border border-amber-300 bg-amber-50 text-left text-xs text-slate-800 flex items-center gap-2.5">
      <VolumeX className="w-4 h-4 text-amber-700 shrink-0" /> <span><strong className="text-emerald-950">Alert sounds are waiting.</strong> Tap here so new orders and messages can ring.</span>
    </button>
  );
};
