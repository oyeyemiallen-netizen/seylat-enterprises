import React from 'react';
import {
  Bath, Candy, Cookie, CookingPot, Croissant, CupSoda, Donut, Droplets, Egg, Flame, LayoutGrid, LucideIcon, Milk, NotebookPen,
  Nut, Package, PencilRuler, Popcorn, Puzzle, Sandwich, Shapes, ShoppingBasket, ShowerHead, Soup, SprayCan, Utensils, Wheat,
} from 'lucide-react';
import { ALL_CATEGORY, UNCATEGORIZED } from '../../types';

interface Art {
  /** The main picture, then two small ones behind it. */
  icons: [LucideIcon, LucideIcon, LucideIcon];
  /** Panel colour, and the colour of the pictures on it. */
  panel: string;
  ink: string;
}

// Plain hex colours, so the panels look the same on older phones.
const ART: Record<string, Art> = {
  [ALL_CATEGORY]: { icons: [LayoutGrid, ShoppingBasket, Package], panel: '#fde68a', ink: '#065f46' },
  provisions: { icons: [Wheat, Egg, ShoppingBasket], panel: '#fef3c7', ink: '#b45309' },
  biscuits: { icons: [Cookie, Donut, Cookie], panel: '#fde3c8', ink: '#9a4a12' },
  snacks: { icons: [Popcorn, Nut, Donut], panel: '#ffe4d6', ink: '#c2410c' },
  noodles: { icons: [Soup, Utensils, CookingPot], panel: '#fef08a', ink: '#854d0e' },
  sweets: { icons: [Candy, Donut, Candy], panel: '#fce7f3', ink: '#be185d' },
  'dairy-drinks': { icons: [Milk, CupSoda, Droplets], panel: '#dbeafe', ink: '#1d4ed8' },
  bakery: { icons: [Croissant, Sandwich, Wheat], panel: '#f5e6d3', ink: '#7c4a1e' },
  'seasoning-and-spices': { icons: [CookingPot, Flame, Utensils], panel: '#fee2e2', ink: '#b91c1c' },
  'toiletries-and-personal-care': { icons: [Bath, ShowerHead, Droplets], panel: '#ccfbf1', ink: '#0f766e' },
  'household-and-cleaning': { icons: [SprayCan, Droplets, Bath], panel: '#d1fae5', ink: '#047857' },
  'stationery-and-toys': { icons: [NotebookPen, PencilRuler, Puzzle], panel: '#ede9fe', ink: '#6d28d9' },
  [UNCATEGORIZED]: { icons: [Package, Shapes, ShoppingBasket], panel: '#e2e8f0', ink: '#334155' },
};

// Categories staff add later are matched by the words in their name.
const BY_WORD: [RegExp, string][] = [
  [/spice|season|maggi|oil|cook/i, 'seasoning-and-spices'],
  [/noodle|pasta|spag|macaroni/i, 'noodles'],
  [/biscuit|cookie|cracker/i, 'biscuits'],
  [/sweet|candy|gum|chocolate/i, 'sweets'],
  [/drink|beverage|milk|juice|water|tea|coffee/i, 'dairy-drinks'],
  [/bread|cake|bak/i, 'bakery'],
  [/snack|chin|chips|nut/i, 'snacks'],
  [/soap|toilet|personal|beauty|cosmetic|baby/i, 'toiletries-and-personal-care'],
  [/house|clean|deterg|laundry/i, 'household-and-cleaning'],
  [/station|book|school|toy|office/i, 'stationery-and-toys'],
  [/provision|cereal|food|rice|grain|grocer/i, 'provisions'],
];

/** The picture panel of a category card. Decorative: the name always stands beside it as real text. */
export const CategoryArt: React.FC<{ id: string; label: string; className?: string }> = ({ id, label, className = '' }) => {
  const matched = ART[id] ?? ART[BY_WORD.find(([words]) => words.test(label))?.[1] ?? ''];
  // Nothing fits: the category's own first letter, so it still looks different from the others.
  const { icons: [Main, Left, Right], panel, ink } = matched ?? ART[UNCATEGORIZED];
  return (
    <span aria-hidden="true" className={`relative flex items-center justify-center overflow-hidden ${className}`} style={{ backgroundColor: panel, color: ink }}>
      <Left className="absolute -left-2 -bottom-2 w-12 h-12 -rotate-12" strokeWidth={1.5} style={{ opacity: 0.18 }} />
      <Right className="absolute -right-2 -top-2 w-12 h-12 rotate-12" strokeWidth={1.5} style={{ opacity: 0.18 }} />
      <span className="relative w-14 h-14 rounded-full flex items-center justify-center" style={{ backgroundColor: '#ffffff' }}>
        {matched ? <Main className="w-8 h-8" strokeWidth={1.9} /> : <span className="text-2xl font-extrabold font-display">{label.trim().charAt(0).toUpperCase()}</span>}
      </span>
    </span>
  );
};
