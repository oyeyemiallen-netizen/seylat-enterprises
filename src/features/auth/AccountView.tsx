import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  User,
  MapPin,
  Package,
  LogOut,
  Plus,
  Trash2,
  ChevronRight,
  Bike,
  Phone,
  Mail,
  ShieldCheck,
  KeyRound,
  Settings,
  Pencil,
  Loader2,
  LayoutDashboard,
  Lock,
  Repeat,
  Bell, Megaphone, Headset,
} from 'lucide-react';
import { OrderHistoryView } from '../customer/OrderHistoryView';
import { TextField, PasswordField, FormMessage, passwordProblem } from '../../components/FormFields';
import { describeFirebaseError } from '../../services/firebase';
import { currentUserHasPassword, isGeneratedLoginEmail } from '../../services/auth';
import { ConfirmEmailCard } from './ConfirmEmailCard';
import { addressLine, formatDate, isLikelyEmail, isOrderOpen, normalizePhone } from '../../utils/format';
import { AddressFields, AddressForm, addressFromFields, addressProblem, emptyAddressFields, fieldsFromAddress } from '../customer/AddressForm';

type Section = 'profile' | 'addresses' | 'orders' | 'settings';

/** "Profile" tab: the customer's profile, saved addresses, order history and account settings. */
export const AccountView: React.FC = () => {
  const {
    authReady,
    currentUser,
    staffUser,
    requestSignOut,
    openAuth,
    orders,
    setActiveTab,
    addSavedAddress,
    updateSavedAddress,
    deleteSavedAddress,
    setDefaultAddress,
    updateCustomerProfile,
    changePassword,
    navigateTo,
    showToast,
    storeProfile,
    openSupport,
  } = useApp();

  const [section, setSection] = useState<Section>('profile');

  if (!authReady) {
    return (
      <div className="min-h-full flex items-center justify-center py-20 text-slate-500 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading your account…
      </div>
    );
  }

  if (staffUser) {
    return (
      <div className="min-h-full bg-slate-50 px-4 py-10">
        <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 font-display">Signed in as {staffUser.role === 'owner' ? 'owner' : 'admin'}</h3>
          <p className="text-xs text-slate-500">
            {staffUser.name} · staff accounts manage the store from the admin dashboard and cannot place customer orders.
          </p>
          <button
            onClick={() => navigateTo('/admin')}
            className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2"
          >
            <LayoutDashboard className="w-4 h-4" /> Open admin dashboard
          </button>
          <button onClick={() => requestSignOut()} className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm rounded-xl">
            Log out
          </button>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-full bg-slate-50 px-4 py-10 sm:py-14">
        <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col p-6 justify-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-3">
            <User className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 font-display">Your SEYLAT account</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
            Log in or create an account to place orders, track deliveries and save your addresses.
          </p>
          <div className="mt-4 flex justify-center">
            <StoreStatusBadge isOpen={storeProfile.isOpen} min={storeProfile.estimatedDeliveryMin} max={storeProfile.estimatedDeliveryMax} />
          </div>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              onClick={() => openAuth('login')}
              className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl transition-all shadow-md"
            >
              Log In
            </button>
            <button
              onClick={() => openAuth('register')}
              className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm rounded-xl transition-all"
            >
              Create Account
            </button>
            <button onClick={() => openSupport()} className="w-full min-h-[44px] text-emerald-800 font-bold text-sm flex items-center justify-center gap-1.5">
              <Headset className="w-4 h-4" /> Help &amp; Support
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeDeliveries = orders.filter(isOrderOpen);
  const defaultAddress = currentUser.savedAddresses.find(a => a.isDefault) || currentUser.savedAddresses[0];

  const tabs: { id: Section; label: string }[] = [
    { id: 'profile', label: 'Profile' },
    { id: 'addresses', label: `Addresses (${currentUser.savedAddresses.length})` },
    { id: 'orders', label: `Orders (${orders.length})` },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="min-h-full bg-slate-50 sm:py-6">
      <div className="w-full max-w-md mx-auto bg-white min-h-full sm:min-h-0 sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-sm flex flex-col overflow-hidden">
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-900 to-emerald-950 text-white flex items-center gap-3">
          <div className="w-12 h-12 rounded-full border-2 border-emerald-400 bg-emerald-800 shrink-0 flex items-center justify-center font-bold text-emerald-100 text-base">
            {currentUser.name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold font-display leading-tight truncate">{currentUser.name}</h2>
            <p className="text-xs text-emerald-300 truncate">{currentUser.email || currentUser.phone}</p>
          </div>
        </div>

        {/* Delivery details: where orders go and whether the store is delivering right now. */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-white flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setSection('addresses')}
            className="flex items-center gap-2 text-xs sm:text-sm text-left min-w-0"
          >
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold text-emerald-950 shrink-0">Deliver to:</span>
            <span className="text-slate-700 font-semibold underline underline-offset-2 truncate">
              {defaultAddress
                ? `${defaultAddress.street}${defaultAddress.unitApt ? `, ${defaultAddress.unitApt}` : ''}`
                : 'Add a delivery address'}
            </span>
          </button>
          <StoreStatusBadge isOpen={storeProfile.isOpen} min={storeProfile.estimatedDeliveryMin} max={storeProfile.estimatedDeliveryMax} />
        </div>

        <div className="flex border-b border-slate-200 bg-emerald-50/40 text-[11px] sm:text-xs font-bold text-slate-600 overflow-x-auto no-scrollbar" role="tablist">
          {tabs.map(t => (
            <button
              key={t.id}
              role="tab"
              aria-selected={section === t.id}
              onClick={() => setSection(t.id)}
              className={`flex-1 whitespace-nowrap px-2 py-3 border-b-2 transition-all ${
                section === t.id ? 'border-emerald-600 text-emerald-900 font-extrabold bg-white' : 'border-transparent hover:text-emerald-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 p-4 sm:p-5 space-y-4">
          {section === 'profile' && (
            <ProfileSection
              onOpen={setSection}
              activeDeliveries={activeDeliveries.length}
              onTrack={() => setActiveTab('tracking')}
            />
          )}

          {section === 'addresses' && (
            <AddressesSection
              onAdd={addSavedAddress}
              onUpdate={updateSavedAddress}
              onDelete={deleteSavedAddress}
              onSetDefault={setDefaultAddress}
            />
          )}

          {section === 'orders' && <OrderHistoryView />}

          {section === 'settings' && (
            <SettingsSection
              onChangePassword={async (current, next) => {
                await changePassword(current, next);
                showToast('Password changed');
              }}
              onLogout={() => requestSignOut()}
              onSaveEmail={email => updateCustomerProfile({ email }, 'Contact email updated')}
            />
          )}
        </div>
      </div>
    </div>
  );
};

const ProfileSection: React.FC<{ onOpen: (s: Section) => void; activeDeliveries: number; onTrack: () => void }> = ({ onOpen, activeDeliveries, onTrack }) => {
    const { currentUser, updateCustomerProfile, requestSignOut, support, openSupport, inbox, setActiveTab } = useApp();
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(currentUser!.name);
    const [phone, setPhone] = useState(currentUser!.phone);
    const [email, setEmail] = useState(currentUser!.email);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const save = async (e: React.FormEvent) => {
      e.preventDefault();
      setErr(null);
      if (name.trim().length < 2) return setErr('Enter your full name.');
      if (normalizePhone(phone).length < 10) return setErr('Enter a valid phone number.');
      if (email.trim() && !isLikelyEmail(email)) return setErr('That email address is not valid.');
      setSaving(true);
      const ok = await updateCustomerProfile({ name: name.trim(), phone: phone.trim(), email: email.trim().toLowerCase() });
      setSaving(false);
      if (ok) setEditing(false);
    };

    return (
      <div className="space-y-4">
        {editing ? (
          <form onSubmit={save} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
            <TextField label="Full name" icon={User} value={name} onChange={e => setName(e.target.value)} required />
            <TextField label="Phone number" icon={Phone} type="tel" value={phone} onChange={e => setPhone(e.target.value)} required hint={isGeneratedLoginEmail(currentUser!.authEmail) ? 'Changing this also changes the number you log in with.' : undefined} />
            <TextField label="Contact email" icon={Mail} type="email" value={email} onChange={e => setEmail(e.target.value)} />
            {err && <FormMessage kind="error">{err}</FormMessage>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(false)} className="px-4 py-2.5 text-xs font-bold text-slate-600">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2.5 bg-emerald-700 text-white text-xs font-bold rounded-xl disabled:opacity-60 flex items-center gap-1.5">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save
              </button>
            </div>
          </form>
        ) : (
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">Personal information</span>
              <button onClick={() => setEditing(true)} className="text-xs font-bold text-emerald-800 flex items-center gap-1 min-h-[32px]">
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            </div>
            <InfoRow icon={User} value={currentUser!.name} />
            <InfoRow icon={Phone} value={currentUser!.phone} />
            <InfoRow icon={Mail} value={currentUser!.email || 'No email added'} />
            <p className="text-[11px] text-slate-500">Customer since {formatDate(currentUser!.createdAt)}</p>
          </div>
        )}

        <ConfirmEmailCard />

        <div className="space-y-2">
          {activeDeliveries > 0 && (
            <MenuButton icon={Bike} label={`Track live delivery (${activeDeliveries})`} onClick={onTrack} highlight />
          )}
          <MenuButton icon={Package} label="My orders" onClick={() => onOpen('orders')} />
          <MenuButton icon={Bell} label={inbox.unreadNotifications > 0 ? `Notifications (${inbox.unreadNotifications} new)` : 'Notifications'} onClick={() => setActiveTab('notifications')} highlight={inbox.unreadNotifications > 0} />
          <MenuButton icon={Megaphone} label={inbox.unreadAnnouncements > 0 ? `Announcements (${inbox.unreadAnnouncements} new)` : 'Announcements'} onClick={() => setActiveTab('announcements')} highlight={inbox.unreadAnnouncements > 0} />
          <MenuButton icon={Headset} label={support.unread > 0 ? `Help & Support (${support.unread} new)` : 'Help & Support'} onClick={() => openSupport()} highlight={support.unread > 0} />
          <MenuButton icon={MapPin} label="Delivery addresses" onClick={() => onOpen('addresses')} />
          <MenuButton icon={Settings} label="Settings & password" onClick={() => onOpen('settings')} />
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={() => requestSignOut('switch')}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Repeat className="w-3.5 h-3.5" /> Switch account
            </button>
            <button
              onClick={() => requestSignOut()}
              className="min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100 text-xs font-bold text-rose-700 flex items-center justify-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Log out
            </button>
          </div>
        </div>
      </div>
    );
};

const InfoRow: React.FC<{ icon: React.ComponentType<{ className?: string }>; value: string }> = ({ icon: Icon, value }) => (
  <div className="flex items-center gap-2.5 text-xs text-slate-700">
    <Icon className="w-4 h-4 text-emerald-700 shrink-0" />
    <span className="break-all">{value}</span>
  </div>
);

const MenuButton: React.FC<{ icon: React.ComponentType<{ className?: string }>; label: string; onClick: () => void; highlight?: boolean }> = ({ icon: Icon, label, onClick, highlight }) => (
  <button
    onClick={onClick}
    className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
      highlight ? 'border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 text-emerald-950' : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
    }`}
  >
    <span className="flex items-center gap-2">
      <Icon className="w-4 h-4 text-emerald-700" />
      <span>{label}</span>
    </span>
    <ChevronRight className="w-4 h-4 text-slate-400" />
  </button>
);

const AddressesSection: React.FC<{
  onAdd: (a: import('../../types').DeliveryAddress) => Promise<void>;
  onUpdate: (a: import('../../types').DeliveryAddress) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSetDefault: (id: string) => Promise<void>;
}> = ({ onAdd, onUpdate, onDelete, onSetDefault }) => {
  const { currentUser } = useApp();
  // null: list only; 'new': adding; otherwise the id being edited.
  const [editing, setEditing] = useState<string | null>(null);
  const [fields, setFields] = useState<AddressFields>(emptyAddressFields);
  const [makeDefault, setMakeDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!currentUser) return null;
  const saved = currentUser.savedAddresses;

  const open = (id: string | null) => {
    setError(null);
    const a = id && id !== 'new' ? saved.find(x => x.id === id) : undefined;
    setFields(a ? fieldsFromAddress(a) : emptyAddressFields());
    setMakeDefault(a ? Boolean(a.isDefault) : saved.length === 0);
    setEditing(id);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = addressProblem(fields);
    if (problem) { setError(problem); return; }
    setBusy(true);
    if (editing === 'new') {
      await onAdd({ ...addressFromFields(fields, currentUser), isDefault: makeDefault });
    } else if (editing) {
      const base = saved.find(x => x.id === editing);
      await onUpdate({ ...addressFromFields(fields, currentUser, base), id: editing, isDefault: makeDefault || Boolean(base?.isDefault) });
    }
    setBusy(false);
    setEditing(null);
  };

  const form = (title: string, isDefaultAlready: boolean) => (
    <form onSubmit={submit} className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-200 space-y-3">
      <p className="text-xs font-bold text-emerald-950">{title}</p>
      <AddressForm value={fields} onChange={setFields} autoFocus />
      {!isDefaultAlready && (
        <label className="flex items-center gap-2 text-xs text-emerald-950">
          <input type="checkbox" checked={makeDefault} onChange={e => setMakeDefault(e.target.checked)} /> Make this my default delivery address
        </label>
      )}
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setEditing(null)} className="px-3 min-h-[40px] text-xs text-slate-500">Cancel</button>
        <button type="submit" disabled={busy} className="px-4 min-h-[40px] bg-emerald-700 disabled:bg-slate-400 text-white text-xs font-bold rounded-xl">{busy ? 'Saving…' : 'Save address'}</button>
      </div>
    </form>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Delivery addresses</span>
        {editing === null && saved.length < 20 && (
          <button onClick={() => open('new')} className="flex items-center gap-1 text-xs font-bold text-emerald-700 min-h-[36px]">
            <Plus className="w-3.5 h-3.5" /> Add address
          </button>
        )}
      </div>
      <p className="text-[11px] text-slate-500 -mt-2">Your name and phone number come from your profile, so you only add where to deliver.</p>

      {editing === 'new' && form('New address', saved.length === 0)}

      {saved.length === 0 && editing !== 'new' ? (
        <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
          No addresses saved yet. Add one here or at checkout.
        </div>
      ) : (
        saved.map(addr => editing === addr.id ? (
          <React.Fragment key={addr.id}>{form('Edit address', Boolean(addr.isDefault))}</React.Fragment>
        ) : (
          <div key={addr.id} className="p-3.5 bg-white rounded-2xl border border-slate-200/90 shadow-sm space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-1.5 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-px" />
                <span className="text-xs font-bold text-slate-900">{addr.label || addressLine(addr)}</span>
              </div>
              {addr.isDefault ? (
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full shrink-0">Default</span>
              ) : (
                <button onClick={() => addr.id && onSetDefault(addr.id)} className="text-[11px] text-slate-500 hover:text-emerald-700 underline shrink-0 min-h-[32px]">
                  Make default
                </button>
              )}
            </div>
            {addr.label && <p className="text-xs text-slate-600 pl-5">{addressLine(addr)}</p>}
            {addr.landmark && <p className="text-xs text-slate-500 pl-5">Landmark: {addr.landmark}</p>}
            {addr.deliveryNotes && <p className="text-[11px] text-emerald-900 bg-emerald-50/60 p-2 rounded-lg italic">"{addr.deliveryNotes}"</p>}
            <div className="flex justify-end gap-1">
              <button onClick={() => open(addr.id!)} disabled={editing !== null} className="text-xs text-emerald-700 hover:text-emerald-900 font-semibold flex items-center gap-1 min-h-[36px] px-2 disabled:opacity-40">
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
              <button onClick={() => addr.id && onDelete(addr.id)} disabled={editing !== null} className="text-xs text-slate-400 hover:text-rose-600 flex items-center gap-1 min-h-[36px] px-2 disabled:opacity-40">
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
};

/**
 * Promotional email is opt-in and can be switched off at any time. Order, payment and account
 * security emails are essential and are always sent, whatever this setting says.
 */
const EmailPreferences: React.FC = () => {
  const { currentUser, updateCustomerProfile } = useApp();
  const [saving, setSaving] = useState(false);
  if (!currentUser) return null;
  const on = currentUser.marketingEmails === true;
  const hasEmail = Boolean(currentUser.email?.trim());

  const toggle = async () => {
    setSaving(true);
    await updateCustomerProfile({ marketingEmails: !on }, !on ? 'You will receive offers and news by email' : 'Promotional emails switched off');
    setSaving(false);
  };

  return (
    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-900">
        <Mail className="w-4 h-4" /> Email preferences
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="text-xs text-slate-600">
          <p className="font-bold text-slate-900 text-sm">Offers and news</p>
          <p>Occasional promotions and new products from SEYLAT.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Promotional emails"
          disabled={saving}
          onClick={toggle}
          className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-emerald-600' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        Emails about your orders, payments and account security are always sent{hasEmail ? '' : ' once you add a contact email under Profile'}.
      </p>
    </div>
  );
};

const SettingsSection: React.FC<{
  onChangePassword: (current: string, next: string) => Promise<void>;
  onLogout: () => void;
  onSaveEmail: (email: string) => Promise<boolean>;
}> = ({ onChangePassword, onLogout }) => {
  const { currentUser } = useApp();
  const hasPassword = currentUserHasPassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => setDone(false), [current, next, confirm]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (hasPassword && !current) return setErr('Enter your current password.');
    const problem = passwordProblem(next);
    if (problem) return setErr(problem);
    if (next !== confirm) return setErr('New passwords do not match.');
    setBusy(true);
    try {
      await onChangePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(true);
    } catch (error) {
      setErr(describeFirebaseError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <EmailPreferences />
      <form onSubmit={submit} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3" noValidate>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-900">
          <KeyRound className="w-4 h-4" /> Change password
        </div>
        {hasPassword && (
          <PasswordField label="Current password" icon={Lock} value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" />
        )}
        <PasswordField label="New password" icon={Lock} value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" hint="At least 8 characters, with letters and numbers." />
        <PasswordField label="Confirm new password" icon={Lock} value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
        {err && <FormMessage kind="error">{err}</FormMessage>}
        {done && <FormMessage kind="success">Your password has been changed.</FormMessage>}
        <button type="submit" disabled={busy} className="w-full min-h-[44px] bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl disabled:opacity-60 flex items-center justify-center gap-1.5">
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Update password
        </button>
      </form>

      {currentUser && isGeneratedLoginEmail(currentUser.authEmail) && (
        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-[11px] text-amber-900">
          You log in with your phone number. Password reset by email isn't available for phone-only accounts, so keep your password safe.
        </div>
      )}

      <button
        onClick={() => onLogout()}
        className="w-full min-h-[44px] rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100 text-xs font-bold text-rose-700 flex items-center justify-center gap-1.5"
      >
        <LogOut className="w-3.5 h-3.5" /> Log out
      </button>
    </div>
  );
};

const StoreStatusBadge: React.FC<{ isOpen: boolean; min: number; max: number }> = ({ isOpen, min, max }) => (
  <span
    className={`self-start px-3 py-1.5 text-xs font-bold rounded-xl border ${
      isOpen ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'
    }`}
  >
    {isOpen ? `Open · delivery in ${min}–${max} min` : 'Store closed right now'}
  </span>
);
