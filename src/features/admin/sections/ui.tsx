import React, { useEffect, useRef } from 'react';
import { X, LucideIcon } from 'lucide-react';
import { OrderStatus } from '../../../types';
import { ORDER_STATUS_LABELS, ORDER_STATUS_STYLES } from '../../../utils/format';

export const SectionHeader: React.FC<{ title: string; subtitle?: string; actions?: React.ReactNode }> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
    <div>
      <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display">{title}</h1>
      {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const Card: React.FC<{ title?: string; icon?: LucideIcon; actions?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  title,
  icon: Icon,
  actions,
  className = '',
  children,
}) => (
  <section className={`bg-white rounded-2xl border border-slate-200 shadow-sm ${className}`}>
    {title && (
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          {Icon && <Icon className="w-4 h-4 text-emerald-700" />}
          {title}
        </h2>
        {actions}
      </div>
    )}
    <div className="p-4">{children}</div>
  </section>
);

export const StatCard: React.FC<{ label: string; value: React.ReactNode; icon: LucideIcon; tone?: 'emerald' | 'amber' | 'rose' | 'sky' | 'slate'; onClick?: () => void }> = ({
  label,
  value,
  icon: Icon,
  tone = 'emerald',
  onClick,
}) => {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
    sky: 'bg-sky-50 text-sky-700',
    slate: 'bg-slate-100 text-slate-700',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`text-left bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-start justify-between gap-3 ${onClick ? 'hover:border-emerald-300 transition-colors' : ''}`}
    >
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
        <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1 truncate">{value}</p>
      </div>
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}>
        <Icon className="w-4.5 h-4.5 w-[18px] h-[18px]" />
      </span>
    </Tag>
  );
};

export const StatusBadge: React.FC<{ status: OrderStatus }> = ({ status }) => (
  <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ring-1 whitespace-nowrap ${ORDER_STATUS_STYLES[status]}`}>
    {ORDER_STATUS_LABELS[status]}
  </span>
);

export const EmptyState: React.FC<{ icon: LucideIcon; title: string; text?: string; action?: React.ReactNode }> = ({ icon: Icon, title, text, action }) => (
  <div className="py-10 text-center">
    <Icon className="w-9 h-9 text-slate-300 mx-auto mb-2" />
    <p className="text-sm font-bold text-slate-700">{title}</p>
    {text && <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">{text}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ title, onClose, children, wide }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Escape closes only the top dialog when one is opened over another.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const open = document.querySelectorAll('[role="dialog"]');
      if (open[open.length - 1] === dialogRef.current) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="absolute inset-0" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] flex flex-col`}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-base font-bold text-slate-900 font-display">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

export const SearchInput: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string }> = ({ value, onChange, placeholder }) => (
  <input
    type="search"
    value={value}
    onChange={e => onChange(e.target.value)}
    placeholder={placeholder}
    className="w-full sm:w-72 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
  />
);

export const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'danger' | 'ghost'; small?: boolean }> = ({
  tone = 'secondary',
  small,
  className = '',
  ...props
}) => {
  const tones = {
    primary: 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm',
    secondary: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white',
    ghost: 'text-slate-600 hover:bg-slate-100',
  };
  return (
    <button
      {...props}
      className={`${small ? 'min-h-[34px] px-3 text-xs' : 'min-h-[42px] px-4 text-sm'} font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${tones[tone]} ${className}`}
    />
  );
};

export const NoAccess: React.FC<{ area: string }> = ({ area }) => (
  <div className="p-10 text-center text-sm text-slate-600">
    <p className="font-bold text-slate-900">No access to {area}</p>
    <p className="text-xs mt-1">Ask the owner to grant you the "{area}" permission.</p>
  </div>
);
