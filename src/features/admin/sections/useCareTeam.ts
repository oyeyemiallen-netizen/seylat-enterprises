import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { SupportAgent } from '../../../types';
import { isAgentHere, watchAgents } from '../../../services/supportDesk';
import { actingPermissions } from '../../../utils/delegation';
import { useAdmins } from './useAdminData';

export type Presence = 'online' | 'away' | 'offline';
export interface CareMember { id: string; name: string; presence: Presence }

/**
 * Staff a conversation can be given to: this person, everyone who has opened customer care, and for the owner
 * also staff who may answer customers but have not opened it yet.
 */
export function useCareTeam(): CareMember[] {
  const { staffUser, support } = useApp();
  const everything = support.scope === 'all';
  const [agents, setAgents] = useState<SupportAgent[]>([]);
  const [now, setNow] = useState(Date.now());
  const isOwner = staffUser?.role === 'owner';
  const admins = useAdmins(isOwner);

  // Order staff answer about orders but are not at the customer care desk, so they do not see who is.
  useEffect(() => (everything ? watchAgents(a => { setAgents(a); setNow(Date.now()); }, err => console.error('Customer care team', err)) : undefined), [everything]);
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);

  return useMemo(() => {
    const byId = new Map<string, CareMember>();
    const presence = (a?: SupportAgent): Presence => (!a || !isAgentHere(a, now) ? 'offline' : a.available ? 'online' : 'away');
    // The owner sees who is still allowed; others see everyone who has been here, and the database checks the rest.
    const allowed = isOwner && !admins.loading ? new Set(admins.data.filter(p => p.status === 'active' && (p.permissions?.includes('support') || actingPermissions(p, now).includes('customers.reply'))).map(p => p.id)) : null;
    for (const a of agents) if (!allowed || allowed.has(a.uid) || a.uid === staffUser?.id) byId.set(a.uid, { id: a.uid, name: a.name, presence: presence(a) });
    if (allowed) for (const p of admins.data) if (allowed.has(p.id) && !byId.has(p.id)) byId.set(p.id, { id: p.id, name: p.name, presence: 'offline' });
    if (staffUser && !byId.has(staffUser.id)) byId.set(staffUser.id, { id: staffUser.id, name: staffUser.name, presence: 'online' });
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [agents, admins.data, admins.loading, isOwner, staffUser, now]);
}
