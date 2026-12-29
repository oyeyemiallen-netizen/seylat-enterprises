import { AlertCategory } from '../types';
import { playSound, SoundKind } from '../utils/alertSound';
import { alertPrefs, wantsAlert } from './alertPrefs';
import { alertDevice } from './push';

const RUNG_KEY = 'seylat_rung';

/** True for the first caller only, whichever tab it is in and however often the page is reloaded. */
async function firstTime(id: string): Promise<boolean> {
  const claim = () => {
    try {
      const rung: string[] = JSON.parse(localStorage.getItem(RUNG_KEY) ?? '[]');
      if (rung.includes(id)) return false;
      localStorage.setItem(RUNG_KEY, JSON.stringify([...rung, id].slice(-300)));
    } catch { /* storage blocked: the page's own checks still apply */ }
    return true;
  };
  return navigator.locks ? navigator.locks.request('seylat-rung', claim) : claim();
}

/**
 * Raises one alert: its sound, and the alert on the device while the app is out of sight. The message itself is
 * already saved, so switching a category off only makes it quiet; it still appears in the person's list.
 */
export async function raiseAlert(uid: string, alert: {
  /** The saved notification or message this is about. The same id never sounds twice on this device. */
  id: string;
  category: AlertCategory | null;
  sound: SoundKind;
  device?: { title: string; body: string; url: string; tag?: string };
}): Promise<void> {
  if (!wantsAlert(alert.category)) return;
  const prefs = alertPrefs();
  const played = (await firstTime(`${uid}:${alert.id}`)) && prefs.sound && (await playSound(alert.sound, prefs.volume));
  if (alert.device) await alertDevice(uid, { tag: alert.id, ...alert.device, silent: played || !prefs.sound });
}
