import type { CartItem, Portion, Product, PurchaseOptions } from '../types';
import { isWholesaleUnit } from './wholesaleUnits';

/**
 * Full, half and quarter purchases.
 *
 * A product has one record, one selling price and one stock figure, all for its full unit (one carton,
 * one bag…). Staff choose which options it is sold in; without a choice it is sold in full only, because
 * many products cannot be divided.
 *
 * On a cart or order line, `quantity` is the exact amount in full units, as the customer typed it (0.5, 1.5…).
 * `portion` follows from it: the largest option that makes up the amount, so 1.5 is { portion: 'half', quantity: 1.5 }. Stock can therefore be added and taken away
 * directly, and lines saved before options existed (no portion) are full units.
 */
export const PORTIONS: readonly Portion[] = ['full', 'half', 'quarter'];
export const PORTION_SIZE: Record<Portion, number> = { full: 1, half: 0.5, quarter: 0.25 };
export const PORTION_NAMES: Record<Portion, string> = { full: 'Whole', half: 'Half', quarter: 'Quarter' };

type Line = Pick<CartItem, 'product' | 'quantity' | 'portion'>;

export const portionOf = (i: Pick<CartItem, 'portion'>): Portion => (i.portion && i.portion in PORTION_SIZE ? i.portion : 'full');

/** Cart and order lines are kept apart by product and option. */
export const lineKey = (i: Line) => `${i.product.id}|${portionOf(i)}`;

/** The options a product is sold in, largest first. Never empty. */
export function enabledPortions(p: { purchaseOptions?: PurchaseOptions }): Portion[] {
  const o = p.purchaseOptions;
  const list = o ? PORTIONS.filter(x => o[x] === true) : [];
  return list.length ? list : ['full'];
}

export const soldInParts = (p: { purchaseOptions?: PurchaseOptions }) => enabledPortions(p).some(x => x !== 'full');

/** Price of one full, half or quarter, in whole naira, from the product's selling price. */
export const portionPrice = (price: number, portion: Portion) => (portion === 'full' ? price : Math.round(price * PORTION_SIZE[portion]));

/** How many of the chosen option a line holds: 3 for three half bags. */
export const countOf = (i: Pick<CartItem, 'quantity' | 'portion'>) => Math.round((i.quantity / PORTION_SIZE[portionOf(i)]) * 1000) / 1000;

/** What a line costs before discounts: price × exact quantity, in whole naira. Every total in the app is built from this. */
export const lineValue = (i: { product: { price: number }; quantity: number }) =>
  Number.isInteger(i.quantity) ? i.product.price * i.quantity : Math.round(i.product.price * i.quantity);

/** Total of a product across lines, in full units. */
export const unitsOf = (items: Line[], productId: string) => items.reduce((s, i) => (i.product.id === productId ? s + i.quantity : s), 0);

/** The exact amount in a cart or order, for badges and lists. Never rounded: half a carton shows as 0.5. */
export const itemCount = (items: Line[]) => items.reduce((s, i) => s + i.quantity, 0);

/** Stock is kept to the nearest quarter unit. */
export const toQuarter = (n: number) => Math.round(n * 4) / 4;
export const isQuarterStep = (n: number) => Number.isFinite(n) && Number.isInteger(n * 4);

/** An amount as a plain number: 19.75, 0.5, 20. */
export const formatUnits = (n: number) => String(Math.round(n * 1000) / 1000);

/** "carton", or "unit" on old records without a wholesale unit. */
export const unitWord = (unit: string | undefined) => (isWholesaleUnit(unit) ? unit.toLowerCase() : 'unit');
const plural = (word: string, n: number) => (n > 1 ? `${word}s` : word);

/** "Half bag", "Quarter carton", "Full carton". */
export const portionLabel = (portion: Portion, unit: string | undefined) => `${PORTION_NAMES[portion]} ${unitWord(unit)}`;

/** An amount in full units: "0.5 carton", "2 cartons". */
export const unitsLabel = (n: number, unit: string | undefined) => `${formatUnits(n)} ${plural(unitWord(unit), n)}`;

/** Exactly what was bought: "Half bag", "Quarter bag", "1.5 bags", "2 cartons", or "2 whole cartons" when it is also sold in parts. */
export function quantityLabel(i: { product: Pick<Product, 'purchaseOptions'> & { unit?: string }; quantity: number }): string {
  if (i.quantity === 0.5) return portionLabel('half', i.product.unit);
  if (i.quantity === 0.25) return portionLabel('quarter', i.product.unit);
  const full = Number.isInteger(i.quantity) && soldInParts(i.product) ? 'whole ' : '';
  return `${formatUnits(i.quantity)} ${full}${plural(unitWord(i.product.unit), i.quantity)}`;
}

/** "Rice – Half bag" */
export const itemLabel = (i: Line) => `${i.product.name} – ${quantityLabel(i)}`;

/** Least a customer may buy in one order, in full units. Missing or 0 means one of the smallest option. */
export const minUnits = (p: Pick<Product, 'purchaseOptions' | 'minPerOrder'>) => {
  const list = enabledPortions(p);
  return Math.max(p.minPerOrder ?? 0, PORTION_SIZE[list[list.length - 1]]);
};

/** The smallest amount a product is sold in, which is also what [-] and [+] change it by. */
export const stepOf = (p: { purchaseOptions?: PurchaseOptions }) => {
  const list = enabledPortions(p);
  return PORTION_SIZE[list[list.length - 1]];
};

/** Most a customer can still take, in full units, given what is already taken up. */
export const mostUnits = (p: Pick<Product, 'stockCount' | 'purchaseOptions'>, taken = 0) => {
  const step = stepOf(p);
  return Math.max(0, Math.floor((p.stockCount - taken) / step) * step);
};

/** The next amount up or down for [+] and [-]. Below the minimum it is 0, which takes the item out. */
export const nextUp = (p: Product, units: number) => (Math.floor(units / stepOf(p)) + 1) * stepOf(p);
export const nextDown = (p: Product, units: number) => {
  const n = (Math.ceil(units / stepOf(p)) - 1) * stepOf(p);
  return n < minUnits(p) ? 0 : n;
};

/** A line changed to an exact amount, with the option that amount is made of. */
export function withUnits<T extends { quantity: number; portion?: Portion }>(line: T, p: { purchaseOptions?: PurchaseOptions }, units: number): T {
  const { portion: old, ...rest } = line;
  const portion = portionForUnits(p, units) ?? old ?? 'full';
  return { ...rest, quantity: units, ...(portion !== 'full' ? { portion } : {}) } as T;
}

/** Reads a typed quantity: "3", "0.5", "1/2", "1 1/2", "½", "1½". NaN when it is not a quantity. */
export function parseQuantity(text: string): number {
  const t = text.trim().replace(',', '.').replace('¼', ' 1/4').replace('½', ' 1/2').replace('¾', ' 3/4').trim();
  const m = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[3]) ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : NaN;
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

/** The largest option a product offers that makes up an amount exactly: 0.5 → half, 1.5 → halves. */
export const portionForUnits = (p: { purchaseOptions?: PurchaseOptions }, units: number): Portion | undefined =>
  units > 0 ? enabledPortions(p).find(x => Number.isInteger(units / PORTION_SIZE[x])) : undefined;

/** The amounts offered as buttons, smallest first: ¼, ½, ¾ and 1, as far as the product is sold that way. */
export const QUICK_LABELS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: '1' };
export const quickAmounts = (p: { purchaseOptions?: PurchaseOptions }) => [0.25, 0.5, 0.75, 1].filter(n => portionForUnits(p, n));
/** "¼ · ½ · ¾ · 1" */
export const quickText = (p: { purchaseOptions?: PurchaseOptions }) => quickAmounts(p).map(n => QUICK_LABELS[n]).join(' · ');

/** Why an amount cannot be bought, e.g. "Milo is sold in full cartons only." */
export const cannotDivideText = (p: Pick<Product, 'name' | 'unit' | 'purchaseOptions'>) => {
  const names = enabledPortions(p).map(x => PORTION_NAMES[x].toLowerCase());
  return names.length === 1
    ? `${p.name} is sold in ${names[0]} ${unitWord(p.unit)}s only.`
    : `${p.name} is sold as ${names.join(', ').replace(/, ([^,]*)$/, ' or $1')} ${unitWord(p.unit)}s. Please enter an amount that fits.`;
};

/** Enough stock for the smallest purchase allowed. */
export const canBeBought = (p: Product) => p.stockCount >= minUnits(p);
