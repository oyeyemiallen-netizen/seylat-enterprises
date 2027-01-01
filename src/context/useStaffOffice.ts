import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../services/firebase';
import { DelegationRecord, LoginAttempts, StaffSession, UserProfile } from '../types';
import type { Actor } from '../services/activity';
import { closeExpired, watchDelegations } from '../services/delegation';
import { alertAttempts, SUSPICIOUS_ATTEMPTS, watchLoginAttempts, watchLoginKeys, watchSessions, watchStaffEmails } from '../services/staffSessions';
import { delegationState } from '../utils/delegation';

/** What the owner's app knows about the staff. Empty for everybody else. */
export interface StaffOffice {
  status: 'off' | 'loading' | 'ready' | 'unavailable';
  staff: UserProfile[];
  delegations: DelegationRecord[];
  sessions: Map<string, StaffSession>;
  /** Wrong passwords, newest first, with whose account it was. */
  attempts: (LoginAttempts & { name: string })[];
}

export function useStaffOffice(owner: UserProfile | null, actor: Actor | null, now: number): StaffOffice {
  const [staff, setStaff] = useState<UserProfile[] | null>(null);
  const [delegations, setDelegations] = useState<DelegationRecord[]>([]);
  const [sessions, setSessions] = useState<Map<string, StaffSession>>(new Map());
  const [keys, setKeys] = useState<Map<string, string> | null>(null);
  const [rawAttempts, setAttempts] = useState<LoginAttempts[]>([]);
  const [failed, setFailed] = useState(false);
  const uid = owner?.id;

  useEffect(() => {
    setStaff(null); setDelegations([]); setSessions(new Map()); setKeys(null); setAttempts([]); setFailed(false);
    if (!uid) return;
    const oops = (what: string) => (err: Error) => { console.error(what, err); setFailed(true); };
    const stops = [
      onSnapshot(query(collection(db, 'users'), where('role', '==', 'admin')), s => setStaff(s.docs.map(d => ({ ...(d.data() as UserProfile), id: d.id }))), oops('Staff listener')),
      watchDelegations(100, setDelegations, oops('Delegations listener')),
      watchSessions(list => setSessions(new Map(list.map(s => [s.uid, s]))), oops('Sessions listener')),
      watchLoginKeys(setKeys, oops('Login keys listener')),
      watchLoginAttempts(setAttempts, oops('Login attempts listener')),
    ];
    return () => stops.forEach(stop => stop());
  }, [uid]);

  const latest = useRef({ actor });
  latest.current = { actor };

  // Appointments whose time is over are closed and recorded.
  const over = (staff ?? []).filter(p => delegationState(p.delegation, now) === 'ended');
  const overKey = over.map(p => p.delegation!.id).join(' ');
  const closing = useRef(new Set<string>());
  useEffect(() => {
    if (!overKey) return;
    const timer = window.setTimeout(() => {
      const me = latest.current.actor;
      if (!me) return;
      for (const p of over) {
        if (closing.current.has(p.delegation!.id)) continue;
        closing.current.add(p.delegation!.id);
        closeExpired(p, me).catch(err => console.error('Could not close an expired appointment', err));
      }
    }, 5000); // the staff member's own app records it first when it is open
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overKey]);

  // The addresses to count wrong passwords for: every staff account and the owner's own.
  useEffect(() => {
    if (!owner || !staff || !keys) return;
    watchStaffEmails([owner, ...staff].filter(p => p.authEmail), keys).catch(err => console.error('Login watch list', err));
  }, [owner, staff, keys]);

  const attempts = useMemo(() => {
    const names = new Map([...(owner ? [owner] : []), ...(staff ?? [])].map(p => [p.id, p.name]));
    return rawAttempts.map(a => ({ ...a, name: names.get(keys?.get(a.key) ?? '') ?? 'a former staff account' }));
  }, [rawAttempts, keys, staff, owner]);

  const told = useRef(new Set<string>());
  useEffect(() => {
    if (!staff || !keys) return;
    for (const a of attempts) {
      if (a.count < SUSPICIOUS_ATTEMPTS || told.current.has(a.id)) continue;
      told.current.add(a.id);
      alertAttempts(a, a.name).catch(() => undefined); // already in the alerts
    }
  }, [attempts, staff, keys]);

  return {
    status: !uid ? 'off' : failed ? 'unavailable' : staff ? 'ready' : 'loading',
    staff: staff ?? [], delegations, sessions, attempts,
  };
}
