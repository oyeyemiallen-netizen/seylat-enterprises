import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { X, Mail, Lock, User, Phone, MapPin, ArrowRight, Loader2, KeyRound, Building2 } from 'lucide-react';
import { TextField, PasswordField, FormMessage, passwordProblem } from '../../components/FormFields';
import { describeFirebaseError } from '../../services/firebase';
import { isLikelyEmail, normalizePhone } from '../../utils/format';

type Mode = 'login' | 'register' | 'forgot';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    setIsAuthModalOpen,
    authModalMode,
    setAuthModalMode,
    signIn,
    registerCustomer,
    requestPasswordReset,
    navigateTo,
    storeProfile,
  } = useApp();

  const [mode, setMode] = useState<Mode>(authModalMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Login
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Registration
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regStreet, setRegStreet] = useState('');
  const [regApt, setRegApt] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regNotes, setRegNotes] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isAuthModalOpen) {
      setMode(authModalMode);
      setError(null);
      setNotice(null);
      setFieldErrors({});
    }
  }, [isAuthModalOpen, authModalMode]);

  if (!isAuthModalOpen) return null;

  const close = () => {
    if (!busy) setIsAuthModalOpen(false);
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next !== 'forgot') setAuthModalMode(next);
    setError(null);
    setNotice(null);
    setFieldErrors({});
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Enter your phone number or email and your password.');
      return;
    }
    setBusy(true);
    try {
      const result = await signIn(identifier, password);
      setPassword('');
      setIsAuthModalOpen(false);
      // Staff who use the customer login are taken to their dashboard.
      if (result && (result.role === 'admin' || result.role === 'owner')) navigateTo('/admin');
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problems: Record<string, string> = {};
    if (regName.trim().length < 2) problems.name = 'Enter your full name.';
    if (normalizePhone(regPhone).length < 10) problems.phone = 'Enter a valid phone number.';
    if (regEmail.trim() && !isLikelyEmail(regEmail)) problems.email = 'That email address is not valid.';
    if (regStreet.trim().length < 4) problems.street = 'Enter your delivery address.';
    const pwProblem = passwordProblem(regPassword);
    if (pwProblem) problems.password = pwProblem;
    if (regConfirm !== regPassword) problems.confirm = 'Passwords do not match.';
    setFieldErrors(problems);
    if (Object.keys(problems).length) return;

    setBusy(true);
    try {
      await registerCustomer({
        name: regName,
        phone: regPhone,
        email: regEmail,
        password: regPassword,
        address: { street: regStreet, unitApt: regApt, city: regCity, deliveryNotes: regNotes },
      });
      setRegPassword('');
      setRegConfirm('');
      setIsAuthModalOpen(false);
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!identifier.trim()) {
      setError('Enter the email or phone number on your account.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(identifier);
      setNotice('If that account exists, a password reset link is on its way to its email inbox. Check your spam folder too.');
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'login' ? 'Log in to your account' : mode === 'register' ? 'Create your account' : 'Reset your password';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={close} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] z-10 animate-in zoom-in-95 duration-200 border border-emerald-900/10"
      >
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-900 to-emerald-950 text-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-semibold mb-0.5">
              <span>{storeProfile.name}</span>
            </div>
            <h2 id="auth-title" className="text-lg font-bold font-display">{title}</h2>
          </div>
          <button
            onClick={close}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-emerald-300 hover:text-white hover:bg-emerald-800/50 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode !== 'forgot' && (
          <div className="flex p-1 bg-emerald-50/60 border-b border-emerald-100" role="tablist">
            {(['login', 'register'] as const).map(m => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all ${
                  mode === m ? 'bg-white text-emerald-950 shadow-sm' : 'text-slate-600 hover:text-emerald-900'
                }`}
              >
                {m === 'login' ? 'Log In' : 'Create Account'}
              </button>
            ))}
          </div>
        )}

        <div className="overflow-y-auto p-4 sm:p-5 no-scrollbar flex-1">
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4" noValidate>
              <TextField
                label="Phone number or email"
                icon={Mail}
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                autoComplete="username"
                inputMode="email"
                placeholder="0803 123 4567 or you@email.com"
                required
              />
              <PasswordField
                label="Password"
                icon={Lock}
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <div className="flex justify-end -mt-2">
                <button type="button" onClick={() => switchMode('forgot')} className="text-xs font-bold text-emerald-800 hover:underline py-1">
                  Forgot password?
                </button>
              </div>
              {error && <FormMessage kind="error">{error}</FormMessage>}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-md"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                <span>{busy ? 'Logging in…' : 'Log In'}</span>
              </button>
              <p className="text-center text-xs text-slate-600">
                New to {storeProfile.name}?{' '}
                <button type="button" onClick={() => switchMode('register')} className="font-bold text-emerald-800 hover:underline">
                  Create an account
                </button>
              </p>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5" noValidate>
              <TextField label="Full name" icon={User} value={regName} onChange={e => setRegName(e.target.value)} autoComplete="name" required error={fieldErrors.name} />
              <TextField
                label="Phone number"
                icon={Phone}
                type="tel"
                value={regPhone}
                onChange={e => setRegPhone(e.target.value)}
                autoComplete="tel"
                placeholder="0803 123 4567"
                required
                error={fieldErrors.phone}
                hint={regEmail.trim() ? "We call this number about your delivery." : "You log in with this number."}
              />
              <TextField
                label="Email address"
                icon={Mail}
                type="email"
                value={regEmail}
                onChange={e => setRegEmail(e.target.value)}
                autoComplete="email"
                placeholder="Optional, needed to reset your password by email"
                error={fieldErrors.email}
                hint={regEmail.trim() ? "You log in with this email." : undefined}
              />
              <TextField label="Delivery address" icon={MapPin} value={regStreet} onChange={e => setRegStreet(e.target.value)} autoComplete="street-address" placeholder="House number and street" required error={fieldErrors.street} />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Flat / landmark" icon={Building2} value={regApt} onChange={e => setRegApt(e.target.value)} placeholder="Optional" />
                <TextField label="City / area" value={regCity} onChange={e => setRegCity(e.target.value)} autoComplete="address-level2" placeholder="e.g. Ikeja" />
              </div>
              <TextField label="Delivery notes" value={regNotes} onChange={e => setRegNotes(e.target.value)} placeholder="Optional, e.g. call on arrival" />
              <PasswordField
                label="Password"
                icon={Lock}
                value={regPassword}
                onChange={e => setRegPassword(e.target.value)}
                autoComplete="new-password"
                required
                error={fieldErrors.password}
                hint="At least 8 characters, with letters and numbers."
              />
              <PasswordField
                label="Confirm password"
                icon={KeyRound}
                value={regConfirm}
                onChange={e => setRegConfirm(e.target.value)}
                autoComplete="new-password"
                required
                error={fieldErrors.confirm}
              />
              {error && <FormMessage kind="error">{error}</FormMessage>}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-md"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                <span>{busy ? 'Creating account…' : 'Create Account'}</span>
              </button>
              <p className="text-center text-[11px] text-slate-500">Your password is stored securely by Google Firebase and is never visible to SEYLAT staff.</p>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4" noValidate>
              <p className="text-sm text-slate-600">Enter the email or phone number on your account and we'll email you a link to set a new password.</p>
              <TextField
                label="Phone number or email"
                icon={Mail}
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                autoComplete="username"
                required
              />
              {error && <FormMessage kind="error">{error}</FormMessage>}
              {notice && <FormMessage kind="success">{notice}</FormMessage>}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-all"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send reset link</span>
              </button>
              <button type="button" onClick={() => switchMode('login')} className="w-full text-xs font-bold text-emerald-800 hover:underline py-2">
                Back to log in
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
