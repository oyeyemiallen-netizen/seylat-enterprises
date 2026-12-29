import { Timestamp } from 'firebase/firestore';

/** A database time in milliseconds, or undefined when there is none. */
export const ms = (v: unknown): number | undefined => (v instanceof Timestamp ? v.toMillis() : undefined);
