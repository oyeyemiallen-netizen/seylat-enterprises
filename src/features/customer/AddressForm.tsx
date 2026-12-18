import React, { useState } from 'react';
import { DeliveryAddress } from '../../types';

export interface AddressFields {
  label: string;
  street: string;
  city: string;
  landmark: string;
  deliveryNotes: string;
}

export const emptyAddressFields = (): AddressFields => ({ label: '', street: '', city: '', landmark: '', deliveryNotes: '' });

export const fieldsFromAddress = (a: DeliveryAddress): AddressFields => ({
  label: a.label ?? '',
  street: a.street ?? '',
  city: a.city ?? '',
  // Older addresses kept flat/landmark in one field.
  landmark: a.landmark ?? a.unitApt ?? '',
  deliveryNotes: a.deliveryNotes ?? '',
});

/** Turns the form into an address, with the name and phone taken from the customer's account. */
export const addressFromFields = (f: AddressFields, account: { name: string; phone: string }, base?: DeliveryAddress): DeliveryAddress => ({
  ...(base ?? {}),
  label: f.label.trim(),
  fullName: account.name,
  phone: account.phone,
  street: f.street.trim(),
  unitApt: '',
  landmark: f.landmark.trim(),
  city: f.city.trim() || 'Lagos',
  postalCode: base?.postalCode ?? '',
  deliveryNotes: f.deliveryNotes.trim(),
  dropOffType: base?.dropOffType ?? 'hand_in_person',
});

export const addressProblem = (f: AddressFields) =>
  f.street.trim().length < 4 ? 'Enter the delivery address (house number and street).' : null;

const input = 'w-full text-sm p-3 bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none';

/** Delivery details only: address, area, landmark and instructions. Personal details come from the account. */
export const AddressForm: React.FC<{
  value: AddressFields;
  onChange: (v: AddressFields) => void;
  showLabel?: boolean;
  autoFocus?: boolean;
}> = ({ value, onChange, showLabel = true, autoFocus }) => {
  const set = (k: keyof AddressFields) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  const [labelOpen] = useState(showLabel);
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="block text-[11px] font-semibold text-slate-600 mb-1">Delivery address</span>
        <input autoFocus={autoFocus} required value={value.street} onChange={set('street')} placeholder="House number and street" autoComplete="street-address" className={input} />
      </label>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-600 mb-1">Area / city</span>
          <input value={value.city} onChange={set('city')} placeholder="e.g. Ota" autoComplete="address-level2" className={input} />
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-600 mb-1">Landmark <span className="font-normal text-slate-400">(optional)</span></span>
          <input value={value.landmark} onChange={set('landmark')} placeholder="e.g. Opposite the church" className={input} />
        </label>
      </div>
      <label className="block">
        <span className="block text-[11px] font-semibold text-slate-600 mb-1">Delivery instructions <span className="font-normal text-slate-400">(optional)</span></span>
        <input value={value.deliveryNotes} onChange={set('deliveryNotes')} placeholder="e.g. Call when you arrive at the gate" className={input} />
      </label>
      {labelOpen && (
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-600 mb-1">Name this address <span className="font-normal text-slate-400">(optional)</span></span>
          <input value={value.label} onChange={set('label')} placeholder="e.g. Home, Shop, Hostel" maxLength={30} className={input} />
        </label>
      )}
    </div>
  );
};
