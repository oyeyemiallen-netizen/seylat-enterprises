import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2, LockKeyhole, ShieldCheck, TriangleAlert, UserCheck } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { DelegatedPermission, staffRoleLabel, UserProfile } from '../../../types';
import { appointActingAdmin } from '../../../services/delegation';
import { serverNow } from '../../../services/time';
import {
  ACTING_LABEL, coveredBy, DAY_MS, delegationState, formatMs, isFinancial, MAX_DAYS, PERMISSION_GROUPS, PERMISSION_PRESETS, permissionLabel,
  staffIdOf, timeLeft, togglePermission,
} from '../../../utils/delegation';
import { FormMessage } from '../../../components/FormFields';
import { Btn, Modal } from './ui';
import { useIdentityCheck } from './IdentityCheck';

const STEPS = ['Person', 'Period', 'Permissions', 'Review'] as const;
const REASONS = ['Main Admin is travelling', 'Main Admin is on leave', 'Main Admin is unavailable today'];
type Length = 'day' | 'days' | 'week' | 'custom';

const pad = (n: number) => String(n).padStart(2, '0');
/** Milliseconds as the value of a date and time field, in this device's time zone. */
const toField = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromField = (v: string) => (v ? new Date(v).getTime() : NaN);

/**
 * Appoint Acting Admin: choose the person, why, for how long and exactly what they may do, then review and
 * confirm. Nothing is ticked beforehand. For somebody who already has temporary access it changes or extends it.
 */
export const AppointModal: React.FC<{ staff: UserProfile[]; person?: UserProfile; onClose: () => void }> = ({ staff, person, onClose }) => {
  const { actor, runAction } = useApp();
  const identity = useIdentityCheck();
  const running = person?.delegation && delegationState(person.delegation, serverNow()) !== 'ended' ? person.delegation : undefined;
  const [step, setStep] = useState(person ? 1 : 0);
  const [id, setId] = useState(person?.id ?? '');
  const [reason, setReason] = useState(running?.reason ?? '');
  const [startNow, setStartNow] = useState(!running || running.startsAt <= serverNow());
  const [start, setStart] = useState(toField(running && running.startsAt > serverNow() ? running.startsAt : serverNow() + 60 * 60_000));
  const [length, setLength] = useState<Length>(running ? 'custom' : 'day');
  const [days, setDays] = useState('3');
  const [end, setEnd] = useState(toField(running?.endsAt ?? serverNow() + DAY_MS));
  const [permissions, setPermissions] = useState<DelegatedPermission[]>(running?.permissions ?? []);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  const chosen = staff.find(s => s.id === id) ?? person;
  const normal = chosen?.permissions ?? [];
  // From the start of this minute, so it is in force as soon as it is saved.
  const startsAt = startNow ? Math.floor(serverNow() / 60_000) * 60_000 : fromField(start);
  const wholeDays = Math.floor(Number(days));
  const endsAt = length === 'day' ? startsAt + DAY_MS : length === 'week' ? startsAt + 7 * DAY_MS : length === 'days' ? startsAt + wholeDays * DAY_MS : fromField(end);

  const problem = step === 0
    ? !chosen ? 'Choose a staff member.' : reason.trim().length < 3 ? 'Write why you are appointing them.' : null
    : step === 1
      ? !Number.isFinite(startsAt) ? 'Choose when it starts.'
        : reason.trim().length < 3 ? 'Write why you are appointing them.'
        : length === 'days' && !(wholeDays >= 1) ? 'Enter the number of days.'
        : !Number.isFinite(endsAt) ? 'Choose when it ends.'
        : endsAt <= startsAt ? 'It must end after it starts.'
        : endsAt <= serverNow() ? 'The end is already in the past.'
        : endsAt - startsAt > MAX_DAYS * DAY_MS ? `One appointment can last up to ${MAX_DAYS} days. You can extend it later.`
        : null
      : step === 2 ? (permissions.length ? null : 'Switch on at least one permission.')
      : agreed ? null : 'Tick the box to confirm.';
  const financial = permissions.filter(isFinancial);

  const confirm = async () => {
    if (!chosen || !actor) return;
    if (!(await identity.ask(running ? 'Changing Acting Admin access' : 'Appointing an Acting Admin'))) return;
    setBusy(true);
    const ok = await runAction(
      () => appointActingAdmin(chosen, { permissions, startsAt, endsAt, reason }, actor).then(() => true),
      running ? `The access of ${chosen.name} was changed` : `${chosen.name} ${startNow ? 'is now' : 'will be'} ${ACTING_LABEL} ${startNow ? '' : `from ${formatMs(startsAt)} `}until ${formatMs(endsAt)}`
    );
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title={running ? `Change access · ${chosen?.name}` : 'Appoint Acting Admin'} onClose={() => !busy && onClose()} wide>
      <ol className="grid grid-cols-4 gap-1.5 mb-5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}>
            <span className={`block h-1.5 rounded-full ${i <= step ? 'bg-emerald-600' : 'bg-slate-200'}`} />
            <span className={`block mt-1 text-[11px] font-bold ${i === step ? 'text-emerald-900' : 'text-slate-500'}`}>{i + 1}. {s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="space-y-4">
          <fieldset>
            <legend className="text-xs font-bold text-slate-700 mb-1.5">Who takes over?</legend>
            {staff.length === 0 ? <p className="text-sm text-slate-600">There is no active staff account yet. Add the staff member first; they sign in with their own login.</p> : (
              <div className="grid sm:grid-cols-2 gap-2">
                {staff.map(s => (
                  <label key={s.id} className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer ${id === s.id ? 'border-emerald-600 bg-emerald-50/60' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <input type="radio" name="acting-person" checked={id === s.id} onChange={() => setId(s.id)} />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-slate-900 truncate">{s.name}</span>
                      <span className="block text-[11px] text-slate-500">{staffRoleLabel(s)} · {staffIdOf(s.id)}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <Reason value={reason} onChange={setReason} />
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          {person && <Reason value={reason} onChange={setReason} />}
          <fieldset>
            <legend className="text-xs font-bold text-slate-700 mb-1.5">Starts</legend>
            <div className="flex flex-wrap items-center gap-2">
              <Choice name="acting-start" on={startNow} onPick={() => setStartNow(true)}>Now</Choice>
              <Choice name="acting-start" on={!startNow} onPick={() => setStartNow(false)}>Later</Choice>
              {!startNow && <input type="datetime-local" value={start} min={toField(serverNow())} onChange={e => setStart(e.target.value)} aria-label="Start date and time" className="p-2.5 text-sm border border-slate-200 rounded-xl" />}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs font-bold text-slate-700 mb-1.5">Ends after</legend>
            <div className="flex flex-wrap items-center gap-2">
              <Choice name="acting-end" on={length === 'day'} onPick={() => setLength('day')}>One day</Choice>
              <Choice name="acting-end" on={length === 'days'} onPick={() => setLength('days')}>Several days</Choice>
              <Choice name="acting-end" on={length === 'week'} onPick={() => setLength('week')}>One week</Choice>
              <Choice name="acting-end" on={length === 'custom'} onPick={() => setLength('custom')}>Exact date and time</Choice>
              {length === 'days' && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="number" min={1} max={MAX_DAYS} value={days} onChange={e => setDays(e.target.value)} aria-label="Number of days" className="w-20 p-2.5 border border-slate-200 rounded-xl tabular-nums" /> days
                </label>
              )}
              {length === 'custom' && <input type="datetime-local" value={end} min={toField(serverNow())} onChange={e => setEnd(e.target.value)} aria-label="Expiry date and time" className="p-2.5 text-sm border border-slate-200 rounded-xl" />}
            </div>
          </fieldset>
          {!problem && (
            <p className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-950">
              From <strong>{startNow ? 'now' : formatMs(startsAt)}</strong> until <strong>{formatMs(endsAt)}</strong> ({timeLeft(endsAt - startsAt)}). The access stops by itself at that time.
            </p>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700">Quick choice:</span>
            {PERMISSION_PRESETS.map(p => <Btn key={p.id} small onClick={() => setPermissions(p.permissions)}>{p.label}</Btn>)}
            <Btn small tone="ghost" disabled={!permissions.length} onClick={() => setPermissions([])}>Clear all</Btn>
            <span className="ml-auto text-xs font-bold text-emerald-900 tabular-nums">{permissions.length} on</span>
          </div>
          {PERMISSION_GROUPS.map(g => (
            <fieldset key={g.id} className={`rounded-2xl border p-3 ${g.sensitive ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200'}`}>
              <legend className="px-1.5 text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">{g.sensitive && <LockKeyhole className="w-3.5 h-3.5 text-amber-700" />}{g.label}</legend>
              {g.note && <p className="text-xs text-amber-950 mb-2">{g.note}</p>}
              <div className="grid sm:grid-cols-2 gap-x-4">
                {g.items.map(i => {
                  const has = coveredBy(i.id, normal);
                  const on = permissions.includes(i.id);
                  return (
                    <label key={i.id} className="flex items-start gap-2.5 py-2 cursor-pointer min-h-[40px]">
                      <input type="checkbox" checked={on} onChange={e => setPermissions(togglePermission(permissions, i.id, e.target.checked))} className="mt-0.5 w-4 h-4 accent-emerald-700" />
                      <span className="text-sm text-slate-900 leading-snug">
                        {i.label}
                        {has && <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 whitespace-nowrap">already in their normal access</span>}
                        {i.hint && <span className="block text-[11px] text-slate-500">{i.hint}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <p className="text-xs text-slate-500">
            An Acting Admin can never create staff, change anyone's access, change bank details or store settings, refund, send announcements, delete products or orders, or touch your account. Those stay with you.
          </p>
        </div>
      )}

      {step === 3 && chosen && (
        <div className="space-y-4 text-sm">
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <Fact label="Staff member">{chosen.name} <span className="text-slate-500">({staffIdOf(chosen.id)})</span></Fact>
            <Fact label="Position">{ACTING_LABEL}</Fact>
            <Fact label="Starts">{startNow ? 'Now' : formatMs(startsAt)}</Fact>
            <Fact label="Expires">{formatMs(endsAt)}</Fact>
            <Fact label="Reason" wide>{reason.trim()}</Fact>
          </dl>
          <div>
            <p className="text-xs font-bold text-slate-700 mb-1.5">They will be allowed to ({permissions.length})</p>
            {PERMISSION_GROUPS.filter(g => g.items.some(i => permissions.includes(i.id))).map(g => (
              <p key={g.id} className="py-1 text-slate-800"><strong>{g.label}:</strong> {g.items.filter(i => permissions.includes(i.id)).map(i => i.label.toLowerCase()).join(', ')}</p>
            ))}
          </div>
          {financial.length > 0 && (
            <p className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex gap-2">
              <TriangleAlert className="w-5 h-5 shrink-0 text-amber-700" />
              <span>This includes private business figures: {financial.map(permissionLabel).join(' and ').toLowerCase()}. They still need the Sales Statistics password.</span>
            </p>
          )}
          <p className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex gap-2">
            <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-700" />
            <span>{chosen.name.split(' ')[0]} uses their own login. Everything they do is recorded under their own name as {ACTING_LABEL}. You can end this at any time.</span>
          </p>
          <label className="flex items-start gap-2.5 font-semibold text-slate-900">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-emerald-700" />
            I have checked this and I approve these permissions for this period.
          </label>
        </div>
      )}

      {problem && step !== 3 && step !== 0 && reason.trim() !== '' && <div className="mt-4"><FormMessage kind="error">{problem}</FormMessage></div>}
      <div className="mt-5 flex items-center justify-between gap-2">
        {step > (person ? 1 : 0) ? <Btn tone="ghost" disabled={busy} onClick={() => setStep(step - 1)}><ArrowLeft className="w-4 h-4" /> Back</Btn> : <Btn tone="ghost" onClick={onClose}>Cancel</Btn>}
        {step < 3
          ? <Btn tone="primary" disabled={Boolean(problem)} onClick={() => { setAgreed(false); setStep(step + 1); }}>Continue <ArrowRight className="w-4 h-4" /></Btn>
          : <Btn tone="primary" disabled={Boolean(problem) || busy} onClick={confirm}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : running ? <Check className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />} {running ? 'Save the new access' : 'Confirm appointment'}</Btn>}
      </div>
      {identity.dialog}
    </Modal>
  );
};

const Reason: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => (
  <div>
    <label htmlFor="acting-reason" className="block text-xs font-bold text-slate-700 mb-1.5">Why? (kept on record)</label>
    <input id="acting-reason" value={value} onChange={e => onChange(e.target.value)} maxLength={300} placeholder="e.g. I am travelling until Friday" className="w-full p-3 text-sm border border-slate-200 rounded-xl" />
    <div className="flex flex-wrap gap-1.5 mt-2">
      {REASONS.map(r => <button key={r} type="button" onClick={() => onChange(r)} className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800">{r}</button>)}
    </div>
  </div>
);

const Choice: React.FC<{ name: string; on: boolean; onPick: () => void; children: React.ReactNode }> = ({ name, on, onPick, children }) => (
  <label className={`min-h-[42px] px-4 rounded-xl border-2 text-sm font-bold flex items-center cursor-pointer ${on ? 'border-emerald-600 bg-emerald-50 text-emerald-950' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
    <input type="radio" name={name} checked={on} onChange={onPick} className="sr-only" />{children}
  </label>
);

export const Fact: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label, wide, children }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <dt className="text-[11px] font-semibold text-slate-500">{label}</dt>
    <dd className="text-sm font-bold text-slate-900 break-words">{children}</dd>
  </div>
);
