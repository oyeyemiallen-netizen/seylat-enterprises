import type { CartItem, Portion, Product, PurchaseOptions } from '../types';
import { isWholesaleUnit } from './wholesaleUnits';

/**
 * Full, half and quarter purchases.
 *
 * A product has one record, one selling price and one stock figure, all for its full unit (one carton,
 * one bag…). Staff choose which options it is sold in; without a choice it is sold in full only, because
 * many products cannot be divided.
 *
 * On a cart or order line, `portion` says what was chosen and `quantity` is always counted in full units:
 * three half bags are { portion: 'half', quantity: 1.5 }. Stock can therefore be added and taken away
 * directly, and lines saved before options existed (no portion) are full units.
 */
export const PORTIONS: readonly Portion[] = ['full', 'half', 'quarter'];
export const PORTION_SIZE: Record<Portion, number> = { full: 1, half: 0.5, quarter: 0.25 };
export const PORTION_NAMES: Record<Portion, string> = { full: 'Full', half: 'Half', quarter: 'Quarter' };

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

/** What a line costs before discounts. Every total in the app is built from this. */
export const lineValue = (i: { product: { price: number }; quantity: number; portion?: Portion }) => portionPrice(i.product.price, portionOf(i)) * countOf(i);

/** Total of a product across lines, in full units. */
export const unitsOf = (items: Line[], productId: string) => items.reduce((s, i) => (i.product.id === productId ? s + i.quantity : s), 0);

/** Items as a customer counts them: two half bags are two items. */
export const itemCount = (items: Line[]) => items.reduce((s, i) => s + countOf(i), 0);

/** Stock is kept to the nearest quarter unit. */
export const toQuarter = (n: number) => Math.round(n * 4) / 4;
export const isQuarterStep = (n: number) => Number.isFinite(n) && Number.isInteger(n * 4);

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
/** 19.75 → "19¾", 0.5 → "½", 20 → "20". */
export function formatUnits(n: number): string {
  const abs = Math.abs(n);
  const f = FRACTIONS[String(abs % 1)];
  if (!f) return String(n);
  const w = Math.floor(abs);
  return `${n < 0 ? '−' : ''}${w || ''}${f}`;
}

/** "carton", or "unit" on old records without a wholesale unit. */
export const unitWord = (unit: string | undefined) => (isWholesaleUnit(unit) ? unit.toLowerCase() : 'unit');
const plural = (word: string, n: number) => (n > 1 ? `${word}s` : word);

/** "Half bag", "Quarter carton", "Full carton". */
export const portionLabel = (portion: Portion, unit: string | undefined) => `${PORTION_NAMES[portion]} ${unitWord(unit)}`;

/** An amount in full units: "½ carton", "2 cartons". */
export const unitsLabel = (n: number, unit: string | undefined) => `${formatUnits(n)} ${plural(unitWord(unit), n)}`;

/** Exactly what was bought: "Half bag", "3 × half bag", "2 cartons", or "2 full cartons" when it is also sold in parts. */
export function quantityLabel(i: { product: Pick<Product, 'purchaseOptions'> & { unit?: string }; quantity: number; portion?: Portion }): string {
  const portion = portionOf(i);
  const n = countOf(i);
  if (portion === 'full') return `${formatUnits(n)} ${soldInParts(i.product) ? 'full ' : ''}${plural(unitWord(i.product.unit), n)}`;
  const label = portionLabel(portion, i.product.unit);
  return n === 1 ? label : `${n} × ${label.toLowerCase()}`;
}

/** "Rice – Half bag" */
export const itemLabel = (i: Line) => `${i.product.name} – ${quantityLabel(i)}`;

/** Least a customer may buy in one order, in full units. Missing or 0 means one of the smallest option. */
export const minUnits = (p: Pick<Product, 'purchaseOptions' | 'minPerOrder'>) => {
  const list = enabledPortions(p);
  return Math.max(p.minPerOrder ?? 0, PORTION_SIZE[list[list.length - 1]]);
};

/** How many of an option can still be added, given what is already taken up (both in full units). */
export const maxCount = (stock: number, taken: number, portion: Portion) => Math.max(0, Math.floor((stock - taken) / PORTION_SIZE[portion]));

/** Fewest of an option that reaches the product's minimum, given what is already in the cart. */
export const startCount = (p: Product, taken: number, portion: Portion) =>
  Math.max(1, Math.ceil((minUnits(p) - taken) / PORTION_SIZE[portion]));

/** Enough stock for the smallest purchase allowed. */
export const canBeBought = (p: Product) => p.stockCount >= minUnits(p);
