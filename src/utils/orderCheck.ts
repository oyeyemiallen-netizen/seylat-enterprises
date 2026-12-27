import { Order, Product } from '../types';
import { formatMoney } from './format';
import { isQuarterStep, lineValue, portionForUnits, quantityLabel } from './purchaseOptions';

/**
 * Compares an order with the catalogue before its invoice is sent. Checkout always uses catalogue prices,
 * but the order is sent by the customer's own device and the database cannot work a whole order out again,
 * so nothing is invoiced or taken from stock until this has been checked.
 *
 * `invalid`: could never come from checkout or the order editor, so the order must not be invoiced.
 * `review`: can have a good reason (the price or name changed after the order, or staff agreed a special
 * price), so staff may accept it after reading it.
 */
export function checkOrder(order: Pick<Order, 'items' | 'subtotal'>, products: Product[]): { invalid: string[]; review: string[] } {
  const invalid = new Set<string>();
  const review = new Set<string>();
  const byId = new Map(products.map(p => [p.id, p]));
  const price = (n: number) => formatMoney(n, '₦');

  for (const i of order.items) {
    const { name } = i.product;
    if (!(i.quantity > 0) || !isQuarterStep(i.quantity)) invalid.add(`${name} has an impossible quantity (${i.quantity}).`);
    if (!Number.isFinite(i.product.price) || i.product.price < 0) invalid.add(`${name} has an impossible price.`);
    const live = byId.get(i.product.id);
    if (!live) continue; // reported by the stock check
    if (live.name !== name) review.add(`Named “${name}” in this order, but this product is “${live.name}” in your shop.`);
    if (live.price !== i.product.price) review.add(`${live.name}: ${price(i.product.price)} in this order, ${price(live.price)} in your shop now.`);
    if (live.unit !== i.product.unit) review.add(`${live.name}: sold per ${i.product.unit} in this order, per ${live.unit} in your shop now.`);
    if (!portionForUnits(live, i.quantity)) review.add(`${live.name}: ordered ${quantityLabel(i).toLowerCase()}, which your shop does not offer now.`);
  }
  const sum = order.items.reduce((s, i) => s + lineValue(i), 0);
  if (!(Math.abs(sum - order.subtotal) < 1)) invalid.add(`The products add up to ${price(sum)}, but the order says ${price(order.subtotal)}.`);
  return { invalid: [...invalid], review: [...review] };
}
