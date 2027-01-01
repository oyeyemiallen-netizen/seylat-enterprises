import React, { useState } from 'react';
import { Loader2, KeyRound } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { positionLabel, positionOf } from '../../../utils/delegation';
import { describeFirebaseError } from '../../../services/firebase';
import { StoreSettingsView } from '../../merchant/StoreSettingsView';
import { PasswordField, FormMessage, passwordProblem } from '../../../components/FormFields';
import { Btn, Card, SectionHeader } from './ui';
import { EmailSettings } from './EmailSettings';
import { AlertSettings } from '../../inbox/AlertSettings';

export const SettingsSection: React.FC = () => {
  const { isOwner, can, staffUser, staffAlerts, now } = useApp();
  const position = staffUser ? positionOf(staffUser, now) : 'customer';
  return (
    <div className="space-y-6">
      <SectionHeader title="Settings" subtitle={`Signed in as ${staffUser?.name} (${position === 'customer' ? '' : positionLabel(position)}).${isOwner ? ' Staff accounts are in Staff Management.' : ''}`} />
      {(isOwner || can('products')) && <div className="-mx-4 sm:-mx-6"><StoreSettingsView /></div>}
      {isOwner && <EmailSettings />}
      {staffAlerts.areas.length > 0 && <AlertSettings />}
      <MyPassword />
    </div>
  );
};

const MyPassword: React.FC = () => {
  const { changePassword, showToast } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const pw = passwordProblem(next);
    if (pw) return setError(pw);
    if (next !== confirm) return setError('New passwords do not match.');
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm('');
      showToast('Password changed');
    } catch (err) {
      setError(describeFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="My password" icon={KeyRound}>
      <form onSubmit={submit} className="grid sm:grid-cols-3 gap-3 items-start" noValidate>
        <PasswordField label="Current password" value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" hint="Leave empty if you only use Google." />
        <PasswordField label="New password" value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" />
        <PasswordField label="Confirm new password" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
        {error && <div className="sm:col-span-3"><FormMessage kind="error">{error}</FormMessage></div>}
        <div className="sm:col-span-3"><Btn type="submit" tone="primary" disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Change password</Btn></div>
      </form>
    </Card>
  );
};
