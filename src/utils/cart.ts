import type { CartItem, CustomerDiscount, DiscountLine, PaymentMethod, Product } from '../types';
import { accountDiscountLine, productsValue } from './discounts';
import { unitsLabel, unitWord } from './purchaseOptions';
import { transferChargeFor } from './transferCharge';
import { isRetailSizeName } from './wholesaleUnits';

export interface CartTotals {
  /** Different products in the cart. */
  lines: number;
  /** Exact amount across all products, never rounded: 1.5 + 0.25 = 1.75. */
  units: number;
  /** The same amount by selling unit: "1.5 cartons · 2 bags". */
  unitsText: string;
  products: number;
  /** The customer's own account discount, or null. */
  discount: DiscountLine | null;
  /** The bank transfer charge for the chosen payment method; null in the cart, where none is chosen yet. */
  transferCharge: number | null;
  /** What the order comes to before the delivery charge, which staff set after reviewing the address. */
  payable: number;
}

/**
 * Every figure in the order summary. The cart and the checkout both use this, and placing the order is
 * refused if its total comes out different, so the three can never disagree.
 */
export function cartTotals(cart: CartItem[], account: CustomerDiscount | null | undefined, method?: PaymentMethod): CartTotals {
  const products = productsValue(cart);
  const discount = accountDiscountLine(account, products);
  const transferCharge = method ? transferChargeFor(method) : null;
  const byUnit = new Map<string, { unit: string; n: number }>();
  for (const i of cart) {
    const word = unitWord(i.product.unit);
    byUnit.set(word, { unit: i.product.unit, n: (byUnit.get(word)?.n ?? 0) + i.quantity });
  }
  return {
    lines: cart.length,
    units: cart.reduce((s, i) => s + i.quantity, 0),
    unitsText: [...byUnit.values()].map(u => unitsLabel(u.n, u.unit)).join(' · '),
    products,
    discount,
    transferCharge,
    payable: products - (discount?.amount ?? 0) + (transferCharge ?? 0),
  };
}

/**
 * Cart sections. A product is retail when its name marks a retail size (roll, pieces, dozen, half), the
 * same test the admin product list uses. Buying half of a wholesale carton does not make it retail.
 */
export const isRetailProduct = (p: Pick<Product, 'name'>) => isRetailSizeName(p.name);
export const cartSections = (cart: CartItem[]) => [
  { id: 'wholesale', title: 'Wholesale Products', items: cart.filter(i => !isRetailProduct(i.product)) },
  { id: 'retail', title: 'Retail Products', items: cart.filter(i => isRetailProduct(i.product)) },
].filter(s => s.items.length > 0);
