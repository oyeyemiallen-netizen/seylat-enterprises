import React, { useEffect, useState } from 'react';
import { History, ListChecks, Loader2, MonitorSmartphone, Pencil } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ALL_ADMIN_PERMISSIONS, StaffActivity, UserProfile } from '../../../types';
import { watchActivity } from '../../../services/activity';
import { describeFirebaseError } from '../../../services/firebase';
import { openDevices } from '../../../services/staffSessions';
import { ACTING_LABEL, delegationState, formatMs, staffIdOf } from '../../../utils/delegation';
import { formatDateTime } from '../../../utils/format';
import { ActivityLines } from './ActivityHistory';
import { Fact } from './AppointModal';
import { AREA_NAMES, RoleChips, StaffActions, StatusChip } from './StaffTable';
import { Btn, Modal } from './ui';

const RECENT = 10;

/** STAFF PROFILE: one person's account, what they may do, where they are signed in and what they did last, all live. */
export const StaffProfile: React.FC<{ staff: UserProfile; lastLogin?: string; actions: Pick<StaffActions, 'edit' | 'permissions' | 'activity'>; onClose: () => void }> = ({ staff, lastLogin, actions, onClose }) => {
  const { office, now } = useApp();
  const [recent, setRecent] = useState<StaffActivity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setRecent(null); setError(null);
    return watchActivity({ by: staff.id }, RECENT, p => setRecent(p.items), err => { console.error('Recent activity', err); setError(describeFirebaseError(err)); });
  }, [staff.id]);

  const session = office.sessions.get(staff.id);
  const open = staff.status === 'active' ? openDevices(session, now) : [];
  const temporary = staff.status === 'active' ? delegationState(staff.delegation, now) : 'none';
  const areas = ALL_ADMIN_PERMISSIONS.filter(p => staff.permissions?.includes(p));

  return (
    <Modal title={`Staff profile · ${staff.name}`} onClose={onClose} wide>
      <div className="space-y-5">
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-3.5">
          <Fact label="Full name">{staff.name}</Fact>
          <Fact label="Staff ID"><span className="font-mono">{staffIdOf(staff.id)}</span></Fact>
          <Fact label="Account status"><StatusChip status={staff.status} /></Fact>
          <Fact label="Account created">{formatDateTime(staff.createdAt)}</Fact>
          <Fact label="Last login">{lastLogin ? formatDateTime(lastLogin) : 'Not signed in yet'}</Fact>
          <Fact label="Session now">
            {staff.status !== 'active' ? 'Suspended: cannot sign in'
              : open.length ? <span className="text-emerald-800">Signed in now</span>
              : session ? <>Signed out<span className="block text-[11px] font-normal text-slate-500">Last seen {formatMs(session.seenAt)}</span></> : 'Signed out'}
            {open.map(d => <span key={d.startedAt} className="text-[11px] font-normal text-slate-500 flex items-start gap-1"><MonitorSmartphone className="w-3 h-3 mt-0.5 shrink-0" /> {d.device}, since {formatMs(d.startedAt)}</span>)}
          </Fact>
          <Fact label="Email (login)"><span className="break-all">{staff.email}</span></Fact>
          <Fact label="Phone">{staff.phone || 'None'}</Fact>
          {(temporary === 'active' || temporary === 'scheduled') && <Fact label={ACTING_LABEL}>{temporary === 'active' ? 'Now' : `From ${formatMs(staff.delegation!.startsAt)}`}, until {formatMs(staff.delegation!.endsAt)}</Fact>}
        </dl>

        <section className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/50">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-52">
              <h3 className="text-xs font-bold text-slate-700 mb-1.5">Assigned roles</h3>
              <RoleChips staff={staff} />
              <p className="mt-2 text-xs text-slate-700">Can use: {areas.map(p => AREA_NAMES[p]).join(', ') || 'nothing'}.{!areas.includes('reports') && ' Cannot see sales statistics or financial reports.'}</p>
            </div>
            <Btn small tone="primary" onClick={() => actions.permissions(staff)}><ListChecks className="w-3.5 h-3.5" /> Edit Roles</Btn>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><History className="w-4 h-4 text-emerald-700" /> Recent activities</h3>
            <Btn small tone="ghost" onClick={() => actions.activity(staff)}>View everything</Btn>
          </div>
          {error ? <p role="alert" className="py-3 text-xs text-rose-700">{error}</p>
            : !recent ? <p className="py-4 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Loading…</p>
            : recent.length === 0 ? <p className="py-3 text-xs text-slate-500">Nothing recorded yet. Everything they do appears here by itself.</p>
            : <ActivityLines items={recent} />}
        </section>

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
          <Btn small onClick={() => actions.edit(staff)}><Pencil className="w-3.5 h-3.5" /> Edit name, phone or password link</Btn>
        </div>
      </div>
    </Modal>
  );
};
