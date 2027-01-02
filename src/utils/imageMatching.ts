import type { Product } from '../types';

/**
 * Helps match picture files to products by name. A file is only matched by itself when its name is exactly the
 * name of one product. Anything less certain is a suggestion for a person to accept: pictures never land on a
 * product because of a guess.
 */
type Named = Pick<Product, 'id' | 'name'>;

const clean = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const withoutExtension = (file: string) => file.replace(/\.(jpe?g|png|webp)$/i, '');
// A second download of the same file gets " (1)" at the end.
const withoutCopyMark = (name: string) => name.replace(/\s*\(\d{1,2}\)\s*$/, '');

const SAME_WORD: Record<string, string> = { ctn: 'carton', cnt: 'carton', cartons: 'carton', pcs: 'pieces', pc: 'pieces', biscuits: 'biscuit', wafers: 'wafer', cubes: 'cube', bites: 'bite', flutes: 'flute' };
const SMALL_WORDS = new Set(['by', 'x', 'of', 'the', 'and', 'with', 'image', 'picture', 'photo', 'img', 'dsc', 'pic', 'copy', 'final', 'new']);
const words = (s: string) => [...new Set(clean(s).replace(/(\d)\s+(g|kg|ml|cl|l)\b/g, '$1$2').split(' ').filter(w => w && !SMALL_WORDS.has(w)).map(w => SAME_WORD[w] ?? w))];

export interface ImageMatch<T extends Named> {
  /** The one product with exactly this name. */
  exact: T | null;
  /** Products that look alike, best first. Never applied by themselves. */
  suggestions: T[];
}

export function matchImageName<T extends Named>(fileName: string, products: T[]): ImageMatch<T> {
  const name = withoutExtension(fileName);
  const same = products.filter(p => clean(p.name) === clean(name) || clean(p.name) === clean(withoutCopyMark(name)));
  const file = words(withoutCopyMark(name));
  // A word many products share ("chocolate") says less about which one it is than a rare one ("yumm").
  const named = file.length === 0 ? [] : products.map(p => ({ p, own: words(p.name) }));
  const uses = new Map(file.map(w => [w, named.filter(x => x.own.includes(w)).length]));
  const suggestions = named
    .map(({ p, own }) => {
      const shared = own.filter(w => file.includes(w));
      // Shared numbers alone (a camera's file number, a pack size) say nothing about which product it is.
      if (!shared.some(w => /[a-z]{3}/.test(w) && w !== 'carton')) return { p, score: 0, rare: 0 };
      return { p, score: (2 * shared.length) / (own.length + file.length), rare: shared.reduce((n, w) => n + 1 / uses.get(w)!, 0) };
    })
    .filter(x => x.score >= 0.4)
    .sort((a, b) => b.score + b.rare - a.score - a.rare || a.p.name.localeCompare(b.p.name))
    .slice(0, 3)
    .map(x => x.p);
  return { exact: same.length === 1 ? same[0] : null, suggestions };
}

/** Products for a typed search: every word must appear. Names that start with it come first. */
export function searchProducts<T extends Named & { brand?: string }>(query: string, products: T[], max = 8): T[] {
  const q = clean(query);
  if (!q) return [];
  const parts = q.split(' ');
  return products
    .filter(p => { const t = clean(`${p.name} ${p.brand ?? ''}`); return parts.every(w => t.includes(w)); })
    .sort((a, b) => Number(clean(b.name).startsWith(q)) - Number(clean(a.name).startsWith(q)) || a.name.localeCompare(b.name))
    .slice(0, max);
}
