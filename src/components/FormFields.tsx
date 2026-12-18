import React, { useId, useState } from 'react';
import { Eye, EyeOff, LucideIcon, AlertCircle, CheckCircle2 } from 'lucide-react';

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: LucideIcon;
  hint?: string;
  error?: string | null;
}

const inputClass =
  'w-full text-sm py-3 rounded-xl border bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors';

export const TextField: React.FC<FieldProps> = ({ label, icon: Icon, hint, error, className, ...props }) => {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-bold text-slate-700 mb-1.5">
        {label}
        {props.required && <span className="text-rose-600"> *</span>}
      </label>
      <div className="relative">
        {Icon && <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />}
        <input
          id={id}
          {...props}
          aria-invalid={Boolean(error)}
          className={`${inputClass} ${Icon ? 'pl-10' : 'pl-3.5'} pr-3.5 ${
            error ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-100'
          }`}
        />
      </div>
      {error ? (
        <p className="mt-1 text-[11px] font-semibold text-rose-700">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
};

export const PasswordField: React.FC<FieldProps> = ({ label, icon: Icon, hint, error, className, ...props }) => {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-bold text-slate-700 mb-1.5">
        {label}
        {props.required && <span className="text-rose-600"> *</span>}
      </label>
      <div className="relative">
        {Icon && <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />}
        <input
          id={id}
          {...props}
          type={visible ? 'text' : 'password'}
          aria-invalid={Boolean(error)}
          className={`${inputClass} ${Icon ? 'pl-10' : 'pl-3.5'} pr-12 ${
            error ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-100'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {error ? (
        <p className="mt-1 text-[11px] font-semibold text-rose-700">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
};

export const FormMessage: React.FC<{ kind: 'error' | 'success'; children: React.ReactNode }> = ({ kind, children }) => (
  <div
    role={kind === 'error' ? 'alert' : 'status'}
    className={`flex items-start gap-2 p-3 rounded-xl text-xs font-medium border ${
      kind === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
    }`}
  >
    {kind === 'error' ? <AlertCircle className="w-4 h-4 shrink-0 mt-px" /> : <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" />}
    <span>{children}</span>
  </div>
);

/** Returns a reason the password is not acceptable, or null. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Use both letters and numbers.';
  return null;
}
