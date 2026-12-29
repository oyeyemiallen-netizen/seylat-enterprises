/**
 * Alert sounds, made in the browser so there is nothing to download. Each kind sounds different, so people can
 * tell a new order from a chat message without looking. A sound plays once and stops; it never repeats itself.
 */
export type SoundKind =
  /** Staff: a new order, or something an order needs. The longest and loudest. */
  | 'order'
  /** Staff: a customer says they have paid. */
  | 'payment'
  /** Staff: a customer wrote. */
  | 'message'
  /** Customer: customer care replied. */
  | 'reply'
  /** Customer: anything else. */
  | 'notice';

/** [pitch, starts at, lasts] in Hz and seconds. */
type Note = [number, number, number];
const again = (notes: Note[], times: number, every: number): Note[] =>
  Array.from({ length: times }, (_, i) => notes.map(([f, at, long]): Note => [f, at + i * every, long])).flat();

const SOUNDS: Record<SoundKind, { notes: Note[]; wave: OscillatorType; loud: number; rank: number }> = {
  order: { notes: again([[784, 0, 0.18], [988, 0.18, 0.18], [1175, 0.36, 0.4]], 3, 0.95), wave: 'triangle', loud: 0.6, rank: 4 },
  payment: { notes: [[1047, 0, 0.14], [1319, 0.13, 0.14], [1568, 0.26, 0.5]], wave: 'triangle', loud: 0.5, rank: 3 },
  message: { notes: again([[659, 0, 0.14], [880, 0.15, 0.28]], 2, 0.55), wave: 'sine', loud: 0.5, rank: 2 },
  reply: { notes: [[523, 0, 0.12], [784, 0.12, 0.35]], wave: 'sine', loud: 0.5, rank: 2 },
  notice: { notes: [[880, 0, 0.5], [1320, 0.04, 0.4]], wave: 'sine', loud: 0.3, rank: 1 },
};

let ctx: AudioContext | null = null;
let failed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(f => f());

function context(): AudioContext | null {
  if (ctx || failed) return ctx;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  try {
    ctx = Ctx ? new Ctx() : null;
  } catch {
    ctx = null;
  }
  failed = !ctx;
  ctx?.addEventListener('statechange', changed);
  return ctx;
}

/** Browsers keep a page silent until the person has tapped or typed once. */
export const soundIsReady = () => context()?.state === 'running';
export const soundIsSupported = () => Boolean(context());
export const onSoundReady = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

// A sound that came while the page was still silent plays at the first tap, unless it is old by then.
let missed: { kind: SoundKind; volume: number; at: number } | null = null;
async function unlock() {
  const c = context();
  if (!c || c.state === 'running') return;
  await c.resume().catch(() => undefined);
  if (missed && Date.now() - missed.at < 60_000 && soundIsReady()) start(missed.kind, missed.volume);
  missed = null;
}
for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, () => void unlock(), { passive: true });

let last = { at: 0, rank: 0 };

function start(kind: SoundKind, volume: number) {
  const c = context();
  if (!c) return;
  const { notes, wave, loud, rank } = SOUNDS[kind];
  last = { at: Date.now(), rank };
  for (const [pitch, at, long] of notes) {
    const from = c.currentTime + 0.02 + at;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = wave;
    osc.frequency.value = pitch;
    gain.gain.setValueAtTime(0.0001, from);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud * volume), from + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, from + long);
    osc.connect(gain).connect(c.destination);
    osc.start(from);
    osc.stop(from + long);
  }
}

/** Plays a sound now. False when the browser would not let it. */
export async function playSound(kind: SoundKind, volume: number): Promise<boolean> {
  const c = context();
  if (!c || volume <= 0) return false;
  // Several things arriving together make one sound: the most important.
  if (Date.now() - last.at < 1500 && SOUNDS[kind].rank <= last.rank) return true;
  if (c.state !== 'running') await Promise.race([c.resume().catch(() => undefined), new Promise(r => setTimeout(r, 300))]);
  if (c.state !== 'running') {
    missed = { kind, volume, at: Date.now() };
    changed();
    return false;
  }
  start(kind, volume);
  return true;
}
