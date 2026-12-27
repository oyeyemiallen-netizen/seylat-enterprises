import React from 'react';
import { motion, MotionConfig } from 'motion/react';
import { House, LayoutGrid, UserRound, ShoppingCart, LucideIcon } from 'lucide-react';
import { useApp, AppTab } from '../context/AppContext';

type BottomTab = 'shop' | 'categories' | 'account' | 'cart';

const TABS: { id: BottomTab; label: string; icon: LucideIcon }[] = [
  { id: 'shop', label: 'Home', icon: House },
  { id: 'categories', label: 'Categories', icon: LayoutGrid },
  { id: 'account', label: 'Profile', icon: UserRound },
  { id: 'cart', label: 'Cart', icon: ShoppingCart },
];

/** Screens opened from inside a tab keep their parent tab highlighted. */
const highlightedTabFor = (tab: AppTab): BottomTab | null => {
  if (tab === 'tracking' || tab === 'support' || tab === 'announcements' || tab === 'notifications') return 'account';
  return tab;
};

export const MobileTabBar: React.FC = () => {
  const { activeTab, setActiveTab, cartCount, viewMode, support } = useApp();
  const highlighted = highlightedTabFor(activeTab);

  // Inside the desktop phone simulator the bar sticks to the bottom of the phone screen;
  // on real phones it is fixed to the bottom of the viewport.
  const isPhoneFrame = viewMode === 'mobile-frame';

  return (
    <MotionConfig reducedMotion="user">
      <nav
        aria-label="Main navigation"
        className={`${
          isPhoneFrame ? 'sticky' : 'fixed md:hidden'
        } bottom-0 left-0 right-0 z-40 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.625rem)] pointer-events-none`}
      >
        <div className="pointer-events-auto max-w-md mx-auto grid grid-cols-4 gap-1 p-1.5 rounded-[22px] bg-white/75 backdrop-blur-xl backdrop-saturate-150 border border-white/70 ring-1 ring-emerald-900/10 shadow-[0_10px_30px_-12px_rgba(6,78,59,0.45)]">
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = highlighted === id;
            const badge = id === 'cart' ? cartCount : id === 'account' ? support.unread : 0;
            const showBadge = badge > 0;

            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={showBadge ? id === 'cart' ? `${label}, ${badge} ${badge === 1 ? 'item' : 'items'}` : `${label}, ${badge} unread ${badge === 1 ? 'conversation' : 'conversations'}` : label}
                className={`relative flex flex-col items-center justify-center gap-1 h-14 min-w-[44px] rounded-2xl outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-emerald-600/60 ${
                  isActive ? 'text-emerald-800' : 'text-slate-500 hover:text-emerald-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="bottom-tab-highlight"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-2xl bg-gradient-to-b from-emerald-500/15 to-amber-300/25 ring-1 ring-emerald-600/20"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}

                <span className="relative">
                  <Icon
                    aria-hidden="true"
                    className={`w-[22px] h-[22px] transition-transform duration-200 ${
                      isActive ? 'stroke-[2.3] -translate-y-px' : 'stroke-[1.8]'
                    }`}
                  />
                  {showBadge && (
                    <motion.span
                      key={badge}
                      initial={{ scale: 0.6 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 600, damping: 22 }}
                      aria-hidden="true"
                      className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-emerald-950 text-[10px] font-extrabold leading-none tabular-nums flex items-center justify-center border-2 border-white shadow-sm"
                    >
                      {badge > 99 ? '99+' : badge}
                    </motion.span>
                  )}
                </span>

                <span
                  className={`relative text-[11px] leading-none tracking-tight ${
                    isActive ? 'font-extrabold' : 'font-semibold'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </MotionConfig>
  );
};
