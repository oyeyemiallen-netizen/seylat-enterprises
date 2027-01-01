import { useEffect, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { StaffSession, UserProfile } from '../types';
import { Actor, recordAlone } from '../services/activity';
import { DEFAULT_IDLE_MINUTES, deviceId, deviceSummary, HEARTBEAT_MS, isOnline, isReauthentication, openElsewhere, saveSession, watchIdleMinutes, watchMySession } from '../services/staffSessions';
import { noteExpiry } from '../services/delegation';
import { serverNow, setServerOffset } from '../services/time';
import { delegationState } from '../utils/delegation';

export interface OtherDevice { device: string; startedAt: number }

export interface StaffSessionState {
  /** Minutes without activity before this account is signed out. */
  idleMinutes: number;
  /** The owner's account is also open here. (A staff account is only ever open on one device.) */
  elsewhere: OtherDevice | null;
  /** Set once temporary access has just ended, until the person has read it. */
  ended: 'expired' | 'revoked' | null;
  dismissEnded: () => void;
}

/**
 * One staff account, one person: records every sign-in, closes an older session of the same staff account, and
 * tells the owner about sign-ins they should know of. Also writes down when temporary access runs out.
 */
export function useStaffSession(
  firebaseUser: FirebaseUser | null, staff: UserProfile | null, actor: Actor | null, now: number, signOutBecause: (why: string) => void
): StaffSessionState {
  const [idleMinutes, setIdleMinutes] = useState(DEFAULT_IDLE_MINUTES);
  const [elsewhere, setElsewhere] = useState<OtherDevice | null>(null);
  const [ended, setEnded] = useState<StaffSessionState['ended']>(null);
  const uid = staff?.id;
  // When this device signed in, from its own login. (The account's "last sign-in" also moves when another device
  // signs in, so it cannot tell the two apart.)
  const [signedInAt, setSignedInAt] = useState(0);
  useEffect(() => {
    setSignedInAt(0);
    if (!uid || !firebaseUser) return;
    let on = true;
    firebaseUser.getIdTokenResult()
      .then(t => { if (on) setSignedInAt(Number(t.claims.auth_time) * 1000); })
      .catch(err => console.error('Sign-in time', err));
    return () => { on = false; };
  }, [firebaseUser, uid]);

  const latest = useRef({ staff, actor, signOutBecause });
  latest.current = { staff, actor, signOutBecause };

  useEffect(() => (uid ? watchIdleMinutes(setIdleMinutes) : undefined), [uid]);

  useEffect(() => {
    setElsewhere(null);
    if (!uid || !signedInAt) return;
    let session: StaffSession | null = null;
    let sentAt: number | null = null;
    let registered = false;
    let left = false;

    const save = async (startedAt: number) => {
      const person = latest.current.staff;
      if (!person || left) return;
      sentAt = Date.now();
      await saveSession(person, session, startedAt, serverNow());
    };

    const register = async (before: StaffSession | null) => {
      const { staff: person, actor: me } = latest.current;
      if (!person || !me || me.role === 'customer') return;
      const mine = before?.devices[deviceId()];
      const open = openElsewhere(before, serverNow());
      const newDevice = Boolean(before && !mine);
      const device = deviceSummary();
      await save(signedInAt);
      if (left || (mine && !open.length && isReauthentication(signedInAt))) return; // only proved who they are again
      const action = newDevice ? 'new_device' : open.length ? 'two_devices' : 'signed_in';
      await recordAlone(me, {
        action, area: 'security', device,
        summary: newDevice ? `${person.name} signed in on a device not used before (${device})`
          : open.length ? `${person.name} signed in on ${device} while the account was still open on ${open[0].device}${person.role === 'owner' ? '' : '. The earlier session was closed'}`
          : `${person.name} signed in on ${device}`,
      }, { tellOwner: action !== 'signed_in' || me.role === 'acting' });
    };

    const stop = watchMySession(uid, (s, saved) => {
      if (!saved) return;
      session = s;
      if (sentAt !== null && s) {
        // The database's own time for something sent a moment ago shows how far this device's clock is out.
        setServerOffset(s.seenAt - (sentAt + Date.now()) / 2);
        sentAt = null;
      }
      const mine = s?.devices[deviceId()];
      if (!mine || mine.startedAt < signedInAt) {
        if (!registered) {
          registered = true;
          register(s).catch(err => console.error('Could not record this session', err));
        }
        return;
      }
      registered = true;
      const newer = Object.entries(s!.devices).filter(([id, d]) => id !== deviceId() && d.startedAt > mine.startedAt).sort((a, b) => b[1].startedAt - a[1].startedAt)[0]?.[1];
      if (latest.current.staff?.role === 'owner') {
        const other = openElsewhere(s, serverNow())[0];
        setElsewhere(other ? { device: other.device, startedAt: other.startedAt } : null);
      } else if (newer && !left) {
        left = true;
        latest.current.signOutBecause(`Your account was opened on another device (${newer.device}), so it was closed here. If that was not you, tell the owner now.`);
      }
    }, err => console.error('Session listener', err));

    const beat = () => {
      const mine = session?.devices[deviceId()];
      if (mine && document.visibilityState === 'visible' && !left) save(mine.startedAt).catch(err => console.error('Session', err));
    };
    const timer = window.setInterval(beat, HEARTBEAT_MS);
    const onVisible = () => { if (session && !isOnline(session, serverNow())) beat(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { left = true; stop(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [uid, signedInAt]);

  // The moment temporary access stops: say so, and write it down if it ran out.
  const state = delegationState(staff?.delegation, now);
  const was = useRef<{ uid?: string; state: string; id?: string }>({ state: 'none' });
  useEffect(() => {
    const before = was.current;
    was.current = { uid, state, id: staff?.delegation?.id };
    if (before.uid !== uid) setEnded(null);
    else if (before.state === 'active' && state !== 'active') setEnded(state === 'ended' ? 'expired' : 'revoked');
    else if (state === 'active') setEnded(null);
  }, [uid, state, staff?.delegation?.id]);

  const noted = useRef('');
  useEffect(() => {
    const id = staff?.delegation?.id;
    if (state !== 'ended' || !id || noted.current === id || staff?.role !== 'admin') return;
    const timer = window.setTimeout(() => {
      const { staff: person, actor: me } = latest.current;
      if (!person || !me || person.delegation?.id !== id) return;
      noted.current = id;
      noteExpiry(person, me).catch(err => console.error('Could not record that the access ended', err));
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [state, staff?.delegation?.id, staff?.role]);

  return { idleMinutes, elsewhere, ended, dismissEnded: () => setEnded(null) };
}
