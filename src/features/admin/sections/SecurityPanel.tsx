import React, { useState } from 'react';
import { serverTimestamp, writeBatch } from 'firebase/firestore';
import { History, KeyRound, Loader2, ShieldAlert, TimerOff } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { LoginActivity, staffRoleLabel } from '../../../types';
import { db } from '../../../services/firebase';
import { recordActivity } from '../../../services/activity';
import { IDLE_CHOICES, policyRef, SUSPICIOUS_ATTEMPTS } from '../../../services/staffSessions';
import { formatDateTime } from '../../../utils/format';
import { formatMs } from '../../../utils/delegation';
import { Btn, Card, EmptyState } from './ui';
import { useIdentityCheck } from './IdentityCheck';

/** Automatic sign-out, wrong passwords and the list of sign-ins. Owner only. */
export const SecurityPanel: React.FC<{ logins: { data: LoginActivity[]; loading: boolean; error: string | null } }> = ({ logins }) => {
  const { session, actor, runAction, office } = useApp();
  const identity = useIdentityCheck();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = minutes ?? session.idleMinutes;
  const choices = IDLE_CHOICES.includes(session.idleMinutes) ? IDLE_CHOICES : [...IDLE_CHOICES, session.idleMinutes].sort((a, b) => a - b);
  const label = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`);

  const save = async () => {
    if (!actor || chosen === session.idleMinutes) return;
    if (!(await identity.ask('Changing the automatic sign-out'))) return;
    setBusy(true);
    const ok = await runAction(async () => {
      const batch = writeBatch(db);
      batch.set(policyRef(), { idleMinutes: chosen, updatedAt: serverTimestamp(), updatedBy: actor.uid, updatedByName: actor.name });
      recordActivity(batch, actor, {
        action: 'session_policy', area: 'security', summary: 'Changed the automatic sign-out for staff', before: label(session.idleMinutes), after: label(chosen),
      });
      await batch.commit();
      return true;
    }, `Staff are now signed out after ${label(chosen)} without activity`);
    setBusy(false);
    if (ok) setMinutes(null);
  };

  return (
    <div className="space-y-5">
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Card title="Automatic sign-out" icon={TimerOff}>
          <p className="text-sm text-slate-700 mb-3">Staff accounts, yours included, are signed out after this long without activity. Everyone is signed out after 12 hours in any case.</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={chosen} onChange={e => setMinutes(Number(e.target.value))} aria-label="Minutes without activity" className="p-2.5 text-sm font-semibold border border-slate-200 rounded-xl bg-white">
              {choices.map(m => <option key={m} value={m}>{label(m)}</option>)}
            </select>
            <Btn tone="primary" disabled={busy || chosen === session.idleMinutes} onClick={save}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</Btn>
          </div>
        </Card>

        <Card title="Wrong passwords on staff accounts" icon={ShieldAlert}>
          {office.attempts.length === 0 ? <p className="text-sm text-slate-600">None recorded. You are alerted after {SUSPICIOUS_ATTEMPTS} wrong passwords on one account within an hour.</p> : (
            <ul className="divide-y divide-slate-100 -my-2 max-h-64 overflow-y-auto text-xs">
              {office.attempts.map(a => (
                <li key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                  <span><strong className={a.count >= SUSPICIOUS_ATTEMPTS ? 'text-rose-700' : 'text-slate-900'}>{a.name}</strong> <span className="text-slate-600">· {a.count} wrong {a.count === 1 ? 'password' : 'passwords'} · {a.device}</span></span>
                  <span className="text-slate-500 whitespace-nowrap tabular-nums">{formatMs(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Sign-ins" icon={History}>
        {logins.loading ? <p className="text-xs text-slate-500">Loading…</p>
          : logins.error ? <p className="text-xs text-rose-700">{logins.error}</p>
          : logins.data.length === 0 ? <EmptyState icon={KeyRound} title="No sign-ins recorded yet" />
          : (
            <ul className="divide-y divide-slate-100 -my-2 max-h-[420px] overflow-y-auto text-xs">
              {logins.data.map(a => (
                <li key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{a.name} <span className="font-semibold text-slate-500">· {staffRoleLabel(a)}</span></p>
                    <p className="text-[11px] text-slate-500">{a.method === 'google' ? 'Google sign-in' : 'Password sign-in'} · {a.device}</p>
                  </div>
                  <p className="text-[11px] text-slate-600 tabular-nums whitespace-nowrap">{formatDateTime(a.at)}</p>
                </li>
              ))}
            </ul>
          )}
      </Card>
      {identity.dialog}
    </div>
  );
};
