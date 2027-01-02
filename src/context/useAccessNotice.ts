import { useEffect, useRef } from 'react';
import { staffRoleLabel, UserProfile } from '../types';

/** Tells staff, while they are working, that the Main Admin has just changed what they may do. */
export function useAccessNotice(staff: UserProfile | null, notify: (message: string, type?: 'success' | 'info' | 'alert') => void): void {
  const person = staff?.role === 'admin' ? staff : null;
  const access = person ? `${staffRoleLabel(person)}|${[...(person.permissions ?? [])].sort().join()}` : '';
  const before = useRef({ id: '', access: '' });
  useEffect(() => {
    const was = before.current;
    before.current = { id: person?.id ?? '', access };
    if (person && was.id === person.id && was.access !== access) notify(`The Main Admin changed your access. Your roles now: ${staffRoleLabel(person)}.`, 'info');
  }, [person, access, notify]);
}
