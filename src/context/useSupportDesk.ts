import { useCallback, useEffect, useRef, useState } from 'react';
import { UserProfile } from '../types';
import { beat, BEAT_MS, DeskTimes, FRESH_MS, savedAvailability, setOnDesk, watchDesk } from '../services/supportDesk';

export interface SupportDesk {
  /** This staff member's own choice: ready for customers, or away. null while it is not known, or not customer care. */
  available: boolean | null;
  setAvailable: (value: boolean) => void;
}

/** Keeps a customer care staff member shown as online while their dashboard is open. */
export function useSupportDesk(staff: UserProfile | null): SupportDesk {
  const [available, setChoice] = useState<boolean | null>(null);
  const last = useRef<boolean | null>(null);
  const id = staff?.id, name = staff?.name;

  useEffect(() => {
    setChoice(null);
    last.current = null;
    if (!id) return;
    let stopped = false;
    savedAvailability(id).catch(() => true).then(v => { if (!stopped) setChoice(v); });
    return () => { stopped = true; };
  }, [id]);

  useEffect(() => {
    if (!id || !name || available === null) return;
    setOnDesk(true);
    const send = () => {
      const changed = last.current !== available;
      beat({ id, name }, available, changed).then(() => { last.current = available; }).catch(err => console.error('Desk status', err));
    };
    send();
    const timer = window.setInterval(send, BEAT_MS);
    return () => { window.clearInterval(timer); setOnDesk(false); };
  }, [id, name, available]);

  return { available, setAvailable: useCallback((v: boolean) => setChoice(v), []) };
}

export type DeskState = 'checking' | 'online' | 'unavailable' | 'offline';

/**
 * Whether customer care is there, for customers. A phone's clock can be wrong, so a time counts as recent if it
 * is recent by that clock, or if it was seen changing just now; and never for longer than a missed heartbeat.
 */
export function useDeskState(): DeskState {
  const [desk, setDesk] = useState<DeskTimes | null>(null);
  const changes = useRef<Record<keyof DeskTimes, { value?: number; at: number; live: boolean }>>({ onlineAt: { at: 0, live: false }, awayAt: { at: 0, live: false } });
  const first = useRef(true);
  const [, tick] = useState(0);

  useEffect(() => {
    first.current = true;
    const stop = watchDesk(d => {
      for (const k of ['onlineAt', 'awayAt'] as const) {
        if (first.current || changes.current[k].value !== d[k]) changes.current[k] = { value: d[k], at: Date.now(), live: !first.current };
      }
      first.current = false;
      setDesk(d);
    }, err => { console.error('Desk status', err); setDesk({}); });
    const timer = window.setInterval(() => tick(n => n + 1), 20_000);
    return () => { stop(); window.clearInterval(timer); };
  }, []);

  if (!desk) return 'checking';
  const fresh = (k: keyof DeskTimes) => {
    const c = changes.current[k];
    return c.value !== undefined && Date.now() - c.at < FRESH_MS && (c.live || Date.now() - c.value < FRESH_MS);
  };
  return fresh('onlineAt') ? 'online' : fresh('awayAt') ? 'unavailable' : 'offline';
}
