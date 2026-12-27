import React from 'react';
import { ChevronRight } from 'lucide-react';
import { ALL_CATEGORY } from '../../types';
import { CategoryArt } from './CategoryArt';
import { ShopCategory } from './useShopCategories';

const countText = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'product' : 'products'}`;

/**
 * Category cards. The name is dark text on a plain white panel under the picture, never on top of it, so it is
 * readable whether or not anything else has loaded. Names wrap instead of being cut; every card is as tall as the tallest.
 * Sized by its own width, so it also fits inside the phone frame.
 */
export const CategoryGrid: React.FC<{ categories: ShopCategory[]; onOpen: (id: string) => void }> = ({ categories, onOpen }) => {
  const all = categories.find(c => c.id === ALL_CATEGORY);
  const rest = categories.filter(c => c.id !== ALL_CATEGORY);
  const card = 'w-full overflow-hidden rounded-2xl border border-[#d1e7dc] bg-white text-left shadow-sm transition active:scale-[0.98] hover:border-[#047857] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]';
  return (
    <div className="@container">
      {all && (
        <button type="button" id={`category-card-${all.id}`} onClick={() => onOpen(all.id)} className={`${card} flex items-stretch mb-3 @xl:mb-4`}>
          <CategoryArt id={all.id} label={all.label} className="w-24 shrink-0" />
          <span className="flex-1 min-w-0 px-4 py-4">
            <span className="block text-lg font-extrabold font-display leading-tight text-[#022c22]">{all.label}</span>
            <span className="block mt-0.5 text-[13px] text-[#475569] tabular-nums">{countText(all.count)}</span>
          </span>
          <ChevronRight className="w-5 h-5 self-center mr-4 shrink-0 text-[#047857]" />
        </button>
      )}
      <ul className="grid grid-cols-2 auto-rows-fr gap-3 @xl:grid-cols-3 @xl:gap-4 @4xl:grid-cols-4">
        {rest.map(cat => (
          <li key={cat.id}>
            <button type="button" id={`category-card-${cat.id}`} onClick={() => onOpen(cat.id)} className={`${card} h-full flex flex-col`}>
              <CategoryArt id={cat.id} label={cat.label} className="w-full h-24 @xl:h-32 shrink-0 border-b-4 border-[#fbbf24]" />
              <span className="flex-1 w-full px-3 py-3 @xl:px-4">
                <span className="block text-base @xl:text-lg font-extrabold font-display leading-tight text-[#022c22] [overflow-wrap:anywhere]">{cat.label}</span>
                <span className="block mt-1 text-[13px] text-[#475569] tabular-nums">{countText(cat.count)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
