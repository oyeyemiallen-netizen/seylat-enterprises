import { useCallback, useEffect, useRef, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';
import { Actor, recordAlone } from '../services/activity';
import { openStatsSession, setStatsPassword, STATS_IDLE_MINUTES, statsLockRef, StatsLockConfig, StatsSession } from '../services/statsLock';

export interface StatsLock {
  /** The owner, or an admin given the private business figures. Nobody else can unlock, even with the password. */
  eligible: boolean;
  /** loading, or 'unavailable' while the database does not have the lock's rules yet. */
  status: 'loading' | 'unset' | 'set' | 'unavailable';
  unlocked: boolean;
  unlock: (password: string) => Promise<void>;
  lock: () => Promise<void>;
  setPassword: (newPassword: string, ownerPassword: string) => Promise<void>;
}

const IDLE_MS = STATS_IDLE_MINUTES * 60_000;
const RENEW_MS = 5 * 60_000;

const note = (actor: Actor, action: string, summary: string) =>
  recordAlone(actor, { action, area: 'security', summary }).catch(err => console.error('Activity record', err));

/** Keeps Sales Statistics locked until the password is entered; locks again on logout, inactivity or reload. */
export function useStatsLock(person: Actor | null, eligible: boolean, notify: (message: string) => void): StatsLock {
  const [config, setConfig] = useState<StatsLockConfig | null>(null);
  const [status, setStatus] = useState<StatsLock['status']>('loading');
  const [unlocked, setUnlocked] = useState(false);
  const session = useRef<StatsSession | null>(null);
  const uid = person?.uid;
  const current = useRef(uid);
  current.current = uid;

  const lock = useCallback(async () => {
    const s = session.current;
    session.current = null;
    setUnlocked(false);
    await s?.end();
  }, []);

  useEffect(() => {
    setConfig(null);
    setStatus('loading');
    if (!uid || !eligible) return;
    const stop = onSnapshot(
      statsLockRef(),
      snap => {
        setConfig(snap.exists() ? (snap.data() as StatsLockConfig) : null);
        setStatus(snap.exists() ? 'set' : 'unset');
      },
      err => {
        console.error('Statistics lock', err);
        setStatus('unavailable');
      }
    );
    // Runs on logout, on switching account and when access is taken away.
    return () => { stop(); void lock(); };
  }, [uid, eligible, lock]);

  // A new password ends the current unlock everywhere.
  const lockUid = config?.uid;
  useEffect(() => { void lock(); }, [lockUid, lock]);

  useEffect(() => {
    if (!unlocked) return;
    let last = Date.now();
    let renewed = Date.now();
    const touch = () => {
      // After a sleep, the first tap must lock rather than count as activity.
      if (Date.now() - last <= IDLE_MS) last = Date.now();
      else check();
    };
    const check = () => {
      const now = Date.now();
      if (now - last > IDLE_MS) {
        void lock();
        notify(`Sales Statistics locked after ${STATS_IDLE_MINUTES} minutes without activity.`);
      } else if (now - renewed > RENEW_MS) {
        renewed = now;
        session.current?.renew().catch(err => {
          console.error('Statistics permit', err);
          void lock();
        });
      }
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach(e => window.addEventListener(e, touch, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 15_000);
    return () => {
      events.forEach(e => window.removeEventListener(e, touch, { capture: true }));
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(timer);
    };
  }, [unlocked, lock, notify]);

  const unlock = async (password: string) => {
    if (!config || !eligible) throw new Error('Sales Statistics cannot be unlocked from this account.');
    await lock();
    const opened = await openStatsSession(config, password);
    if (current.current !== uid) return void opened.end(); // signed out while it was being checked
    session.current = opened;
    setUnlocked(true);
    if (person) note(person, 'stats_opened', 'Opened Sales Statistics with the password');
  };

  const setPassword = async (newPassword: string, ownerPassword: string) => {
    if (!person) return;
    await lock();
    await setStatsPassword(newPassword, ownerPassword, person);
    note(person, 'stats_password', 'Set a new Sales Statistics password');
  };

  return { eligible, status, unlocked: unlocked && eligible, unlock, lock, setPassword };
}
