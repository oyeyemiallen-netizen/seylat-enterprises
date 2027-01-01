import { Timestamp } from 'firebase/firestore';

/** A database time in milliseconds, or undefined when there is none. */
export const ms = (v: unknown): number | undefined => (v instanceof Timestamp ? v.toMillis() : undefined);

// How far this device's clock is from the database's. Temporary access starts and ends on the database's clock,
// so a phone with the wrong time still shows it correctly.
let offset = 0;
export const setServerOffset = (difference: number) => { offset = difference; };
/** The time on the database's clock, in milliseconds. */
export const serverNow = () => Date.now() + offset;
