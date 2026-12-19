import type { Product } from '../types';

/**
 * SEYLAT is a wholesale-only store: every product is sold in one of these units.
 * The unit is stored in Product.unit.
 */
export const WHOLESALE_UNITS = ['Carton', 'Pack', 'Bag', 'Crate', 'Bale', 'Sack', 'Bundle', 'Tin', 'Jar', 'Gallon', 'Keg'] as const;
export type WholesaleUnit = typeof WHOLESALE_UNITS[number];
export const DEFAULT_WHOLESALE_UNIT: WholesaleUnit = 'Carton';

/** Words or pack counts that mark a wholesale size, e.g. "Peak sachet by 21", "Milo Sachet carton", "Maggi star pcs X100". */
const WHOLESALE_HINT = /\b(ctn|carton|cartons|catron|cnt|crt|crate|crates|bag|bags|sack|bale|bundle)\b|\bby\s*\d+|\bx\s*\d+|\d+\s*x\b|\*\s*\d+/i;
/** Retail sizes as the owner defined them: roll, pcs (pieces) and dozen. Overridden by a wholesale pack in the name. */
const RETAIL_HINT = /\b(roll|rolls|pcs|pices|pieces|piece|pc|dozen)\b|\dpcs\b/i;
/** Half cartons are retail even when the name says ctn ("short bread half ctn"). */
const HALF_HINT = /\bhalf\b/i;

/** True when a product's name marks it as a retail size: roll, pcs, dozen or half. */
export function isRetailSizeName(name: string): boolean {
  return HALF_HINT.test(name) || (RETAIL_HINT.test(name) && !WHOLESALE_HINT.test(name));
}

const UNIT_WORDS: Array<[RegExp, WholesaleUnit]> = [
  [/\b(ctn|carton|cartons|catron|cnt)\b/i, 'Carton'],
  [/\b(crt|crate|crates)\b/i, 'Crate'],
  [/\b(bag|bags)\b/i, 'Bag'],
  [/\bsack\b/i, 'Sack'],
  [/\bbale\b/i, 'Bale'],
  [/\bbundle\b/i, 'Bundle'],
  [/\b(pack|packs|pkt|packet)\b/i, 'Pack'],
  [/\b(tin)\b/i, 'Tin'],
  [/\b(jar)\b/i, 'Jar'],
  [/\b(gallon|gal)\b/i, 'Gallon'],
  [/\bkeg\b/i, 'Keg'],
];

/** The wholesale unit a product's name points to, and whether the name says so plainly (sure) or it is the default guess. */
export function guessWholesaleUnit(name: string): { unit: WholesaleUnit; sure: boolean } {
  for (const [re, unit] of UNIT_WORDS) if (re.test(name)) return { unit, sure: true };
  return { unit: DEFAULT_WHOLESALE_UNIT, sure: false };
}

export const isWholesaleUnit = (unit: string | undefined): unit is WholesaleUnit =>
  Boolean(unit) && (WHOLESALE_UNITS as readonly string[]).includes(unit as string);

/** The unit shown to customers: the saved wholesale unit, or the default for records saved before units existed. */
export const wholesaleUnitOf = (p: Pick<Product, 'unit'>): WholesaleUnit => (isWholesaleUnit(p.unit) ? p.unit : DEFAULT_WHOLESALE_UNIT);

/** True when the unit was filled in by the wholesale migration as a default guess and nobody has confirmed it yet. */
export const unitNeedsCheck = (p: Pick<Product, 'unit' | 'name' | 'unitCheckedAt'>): boolean =>
  !p.unitCheckedAt && !guessWholesaleUnit(p.name).sure;
