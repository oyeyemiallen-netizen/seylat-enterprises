import { Product } from '../../types';

const normalize = (text: string | undefined) =>
  (text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Case-insensitive, partial-word search over the live catalogue. Every word typed must match
 * the product's name, brand, category or description; results are ordered by how well they match
 * (a name that starts with the query beats a word buried in the description).
 */
export function searchProducts(products: Product[], rawQuery: string, categoryLabel: (id: string) => string = id => id): Product[] {
  const query = normalize(rawQuery);
  if (!query) return [];
  const terms = query.split(' ');

  const scored: { product: Product; score: number }[] = [];
  for (const product of products) {
    const name = normalize(product.name);
    const brand = normalize(product.brand);
    const category = `${normalize(categoryLabel(product.category))} ${normalize(product.category.replace('-', ' '))}`;
    const description = normalize(product.description);
    const nameWords = name.split(/[^a-z0-9]+/);

    let score = 0;
    let everyTermMatches = true;
    for (const term of terms) {
      let best = 0;
      if (name.startsWith(term)) best = 100;
      else if (nameWords.some(w => w.startsWith(term))) best = 80;
      else if (name.includes(term)) best = 60;
      if (brand && brand.includes(term)) best = Math.max(best, brand.startsWith(term) ? 70 : 50);
      if (category.includes(term)) best = Math.max(best, 40);
      if (description.includes(term)) best = Math.max(best, 20);
      if (best === 0) {
        everyTermMatches = false;
        break;
      }
      score += best;
    }
    if (!everyTermMatches) continue;
    if (name === query) score += 200; // exact name
    else if (name.includes(query)) score += 30; // whole phrase in the name
    scored.push({ product, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .map(s => s.product);
}
