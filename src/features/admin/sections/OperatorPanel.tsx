import React, { useState } from 'react';
import { ChevronDown, Clock, History, MonitorSmartphone, ShieldCheck, TriangleAlert, UserCheck, UserX } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { UserProfile } from '../../../types';
import { isOnline } from '../../../services/staffSessions';
import { ACTING_LABEL, delegationState, formatMs, OWNER_LABEL, PERMISSION_GROUPS, positionLabel, positionOf, timeLeft } from '../../../utils/delegation';
import { Fact } from './AppointModal';
import { RevokeDialog } from './StaffTable';
import { Btn, Modal } from './ui';

/** Who is using this screen right now, at the top of the admin. Names the real person, never the account owner. */
export const OperatorPanel: React.FC<{ onActivity: (staffId: string) => void }> = ({ onActivity }) => {
  const { staffUser, isOwner, acting, now, storeProfile, office, session } = useApp();
  const [open, setOpen] = useState(false);
  const [revoking, setRevoking] = useState<UserProfile | null>(null);
  if (!staffUser) return null;

  if (acting) {
    return (
      <section aria-label="Current operator" className="mb-4 rounded-2xl border-2 border-amber-400 bg-emerald-950 text-white overflow-hidden">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full p-3.5 sm:px-4 text-left flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-amber-400 text-amber-950 flex items-center justify-center shrink-0"><UserCheck className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs sm:text-sm font-extrabold text-amber-300">TEMPORARY ADMIN SESSION ACTIVE</span>
            <span className="block text-sm sm:text-base font-bold">Current Operator: {staffUser.name}</span>
            <span className="block text-xs text-emerald-100">Role: {ACTING_LABEL} · Account Owner: {OWNER_LABEL} · Session Status: Active · {timeLeft(acting.endsAt - now)} left</span>
          </span>
          <ChevronDown className={`w-5 h-5 shrink-0 text-emerald-200 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div className="bg-white text-slate-900 p-4 space-y-4">
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3">
              <Fact label="Business">{storeProfile.businessName || 'Seylat Enterprises'}</Fact>
              <Fact label="Account Owner">{OWNER_LABEL}</Fact>
              <Fact label="Current Operator">{staffUser.name}</Fact>
              <Fact label="Assigned Position">{ACTING_LABEL}</Fact>
              <Fact label="Access Type">Temporary Delegated Access</Fact>
              <Fact label="Status">Active</Fact>
              <Fact label="Delegation Start">{formatMs(acting.startsAt)}</Fact>
              <Fact label="Delegation Expiry">{formatMs(acting.endsAt)}</Fact>
            </dl>
            <div className="text-xs">
              <p className="font-bold text-slate-900 mb-1">What you may do until then</p>
              {PERMISSION_GROUPS.filter(g => g.items.some(i => acting.permissions.includes(i.id))).map(g => (
                <p key={g.id} className="py-0.5 text-slate-700"><strong>{g.label}:</strong> {g.items.filter(i => acting.permissions.includes(i.id)).map(i => i.label.toLowerCase()).join(', ')}</p>
              ))}
              <p className="mt-2 text-slate-600 flex items-start gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" /> Everything you do is recorded as “{staffUser.name} — {ACTING_LABEL}”.</p>
            </div>
          </div>
        )}
      </section>
    );
  }

  const helpers = isOwner ? office.staff.filter(s => s.status === 'active' && ['active', 'scheduled'].includes(delegationState(s.delegation, now))) : [];
  const scheduled = !isOwner && delegationState(staffUser.delegation, now) === 'scheduled' ? staffUser.delegation! : null;
  const position = positionOf(staffUser, now);

  return (
    <section aria-label="Current operator" className="mb-4 space-y-2">
      <p className="px-3.5 min-h-[40px] py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center gap-x-2">
        <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
        <span>Current operator: <strong className="text-slate-950">{staffUser.name}</strong> · {position === 'customer' ? '' : positionLabel(position)}</span>
        {scheduled && <span className="text-amber-900 font-semibold">· Your {ACTING_LABEL} access starts {formatMs(scheduled.startsAt)}</span>}
      </p>

      {session.elsewhere && (
        <p role="alert" className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
          <MonitorSmartphone className="w-4 h-4 shrink-0 text-amber-700" />
          <span>Your own account is also open on <strong>{session.elsewhere.device}</strong>, signed in {formatMs(session.elsewhere.startedAt)}. If that is not you, change your password now. Give staff their own login instead of sharing yours.</span>
        </p>
      )}

      {helpers.map(s => {
        const running = delegationState(s.delegation, now) === 'active';
        return (
          <div key={s.id} className="p-3 sm:px-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="w-9 h-9 rounded-xl bg-amber-400 text-amber-950 flex items-center justify-center shrink-0">{running ? <UserCheck className="w-[18px] h-[18px]" /> : <Clock className="w-[18px] h-[18px]" />}</span>
            <p className="flex-1 min-w-[180px] text-xs text-slate-700">
              <strong className="block text-sm text-slate-950">{s.name} — {ACTING_LABEL}</strong>
              {running ? `Until ${formatMs(s.delegation!.endsAt)} (${timeLeft(s.delegation!.endsAt - now)} left) · ${isOnline(office.sessions.get(s.id), now) ? 'signed in now' : 'not signed in now'}` : `Starts ${formatMs(s.delegation!.startsAt)}, until ${formatMs(s.delegation!.endsAt)}`}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Btn small onClick={() => onActivity(s.id)}><History className="w-3.5 h-3.5" /> View activity</Btn>
              <Btn small tone="danger" onClick={() => setRevoking(s)}><UserX className="w-3.5 h-3.5" /> REVOKE ACCESS NOW</Btn>
            </div>
          </div>
        );
      })}
      {revoking && <RevokeDialog staff={revoking} onClose={() => setRevoking(null)} />}
    </section>
  );
};

/** Shown to an Acting Admin the moment their access ends, whatever they were doing. */
export const AccessEndedNotice: React.FC = () => {
  const { session, staffUser, requestSignOut } = useApp();
  if (!session.ended || !staffUser) return null;
  const normal = Boolean(staffUser.permissions?.length);
  return (
    <Modal title="Your Acting Admin access has ended" onClose={session.dismissEnded}>
      <p className="text-sm text-slate-700 flex items-start gap-2.5">
        <TriangleAlert className="w-5 h-5 text-amber-600 shrink-0" />
        <span>
          {session.ended === 'expired' ? 'The period the Main Admin gave you is over.' : 'The Main Admin has ended or changed your temporary access.'} Everything you did is saved under your name.
          {normal ? ' You still have your normal staff access.' : ' This account has no other access.'}
        </span>
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Btn onClick={() => { session.dismissEnded(); requestSignOut(); }}>Log out</Btn>
        <Btn tone="primary" onClick={session.dismissEnded}>{normal ? 'Continue with normal access' : 'Close'}</Btn>
      </div>
    </Modal>
  );
};
