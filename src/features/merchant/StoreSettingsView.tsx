import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { bankDetails } from '../../utils/bankDetails';
import { 
  Store, 
  MapPin, 
  Phone, 
  Mail, 
  Bike, 
  Clock, 
  Save,
} from 'lucide-react';

export const StoreSettingsView: React.FC = () => {
  const { storeProfile, updateStoreProfile, isOwner } = useApp();

  const fromProfile = () => ({
    name: storeProfile.name,
    tagline: storeProfile.tagline,
    ownerName: storeProfile.ownerName,
    phone: storeProfile.phone,
    email: storeProfile.email,
    address: storeProfile.address,
    currency: storeProfile.currency || 'NGN',
    currencySymbol: storeProfile.currencySymbol || '₦',
    baseDeliveryFee: storeProfile.baseDeliveryFee.toString(),
    freeDeliveryThreshold: storeProfile.freeDeliveryThreshold.toString(),
    estimatedDeliveryMin: storeProfile.estimatedDeliveryMin.toString(),
    estimatedDeliveryMax: storeProfile.estimatedDeliveryMax.toString(),
    serviceRadiusKm: storeProfile.serviceRadiusKm.toString(),
    isOpen: storeProfile.isOpen,
    businessName: storeProfile.businessName || 'Seylat Enterprises',
    // Show the account customers actually see (the saved one, or the official default).
    bankName: bankDetails(storeProfile).bankName,
    bankAccountName: bankDetails(storeProfile).accountName,
    bankAccountNumber: bankDetails(storeProfile).accountNumber,
    paymentInstructions: storeProfile.paymentInstructions || '',
  });
  const [formData, setFormData] = useState(fromProfile);
  const [saving, setSaving] = useState(false);

  // Show the saved settings once they arrive from the database (or change elsewhere).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setFormData(fromProfile()), [storeProfile.updatedAt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const delivery = {
      baseDeliveryFee: Math.max(0, parseFloat(formData.baseDeliveryFee) || 0),
      freeDeliveryThreshold: Math.max(0, parseFloat(formData.freeDeliveryThreshold) || 0),
      estimatedDeliveryMin: Math.max(1, parseInt(formData.estimatedDeliveryMin) || 20),
      estimatedDeliveryMax: Math.max(1, parseInt(formData.estimatedDeliveryMax) || 35),
      serviceRadiusKm: Math.max(0, parseFloat(formData.serviceRadiusKm) || 0),
    };
    setSaving(true);
    // Admins may change delivery pricing only; the database rules enforce the same limit.
    if (!isOwner) {
      await updateStoreProfile(delivery);
      setSaving(false);
      return;
    }
    await updateStoreProfile({
      ...delivery,
      name: formData.name.trim(),
      tagline: formData.tagline.trim(),
      ownerName: formData.ownerName.trim(),
      phone: formData.phone.trim(),
      email: formData.email.trim(),
      address: formData.address.trim(),
      currency: formData.currency,
      currencySymbol: formData.currencySymbol,
      isOpen: formData.isOpen,
      businessName: formData.businessName.trim(),
      bankName: formData.bankName.trim(),
      bankAccountName: formData.bankAccountName.trim(),
      bankAccountNumber: formData.bankAccountNumber.replace(/\s+/g, ''),
      paymentInstructions: formData.paymentInstructions.trim().slice(0, 600),
    });
    setSaving(false);
  };

  return (
    <div className="min-h-full bg-slate-50 py-6 px-4 sm:px-6 pb-20">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Title */}
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display">
            Store settings
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isOwner
              ? 'Business details, delivery pricing and opening status.'
              : 'You can change delivery pricing. Business details are managed by the owner.'}
          </p>
        </div>

        {/* Settings Form */}
        <form onSubmit={handleSubmit} className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-sm space-y-5">
          {!isOwner && (
            <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5">Business details below are read-only for admins.</p>
          )}
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            Brand & Contact Information
          </h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Store Business Name *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Merchant Owner Name
              </label>
              <input
                type="text"
                value={formData.ownerName}
                onChange={e => setFormData({ ...formData, ownerName: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Store Tagline & Speciality
            </label>
            <input
              type="text"
              value={formData.tagline}
              onChange={e => setFormData({ ...formData, tagline: e.target.value })}
              className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Customer Support Phone
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Dispatch Email
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Physical Bakery / Hub Address
            </label>
            <input
              type="text"
              value={formData.address}
              onChange={e => setFormData({ ...formData, address: e.target.value })}
              className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none"
            />
          </div>

          <hr className="border-slate-100 my-4" />

          {/* Currency & Delivery Configuration */}
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            Currency & Delivery Economics
          </h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Store Operating Currency
              </label>
              <select
                value={formData.currency}
                onChange={e => {
                  const val = e.target.value;
                  const symbolMap: Record<string, string> = {
                    NGN: '₦',
                    USD: '$',
                    GBP: '£',
                    EUR: '€',
                  };
                  setFormData({
                    ...formData,
                    currency: val,
                    currencySymbol: symbolMap[val] || '$',
                  });
                }}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none font-bold"
              >
                <option value="NGN">₦ NGN - Nigerian Naira (Default)</option>
                <option value="USD">$ USD - US Dollar</option>
                <option value="GBP">£ GBP - British Pound</option>
                <option value="EUR">€ EUR - Euro</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Service Radius (km)
              </label>
              <input
                type="number"
                value={formData.serviceRadiusKm}
                onChange={e => setFormData({ ...formData, serviceRadiusKm: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Base Delivery Fee ({formData.currencySymbol})
              </label>
              <input
                type="number"
                step="any"
                value={formData.baseDeliveryFee}
                onChange={e => setFormData({ ...formData, baseDeliveryFee: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Free Delivery Above ({formData.currencySymbol})
              </label>
              <input
                type="number"
                step="any"
                value={formData.freeDeliveryThreshold}
                onChange={e => setFormData({ ...formData, freeDeliveryThreshold: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Min Estimated Delivery (mins)
              </label>
              <input
                type="number"
                value={formData.estimatedDeliveryMin}
                onChange={e => setFormData({ ...formData, estimatedDeliveryMin: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Max Estimated Delivery (mins)
              </label>
              <input
                type="number"
                value={formData.estimatedDeliveryMax}
                onChange={e => setFormData({ ...formData, estimatedDeliveryMax: e.target.value })}
                className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-slate-900 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          {/* Invoice & payment details: shown on every invoice. Payments are always confirmed by hand. */}
          <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/50 space-y-3">
            <div>
              <p className="text-sm font-extrabold text-emerald-950">Invoice & payment details</p>
              <p className="text-[11px] text-slate-600">Printed on every invoice so customers know where to pay. {isOwner ? '' : 'Only the owner can change these.'}</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-1">Business name on invoices</span>
                <input value={formData.businessName} onChange={e => setFormData({ ...formData, businessName: e.target.value })} placeholder="Seylat Enterprises" disabled={!isOwner} className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none disabled:opacity-60" />
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-1">Bank</span>
                <input value={formData.bankName} onChange={e => setFormData({ ...formData, bankName: e.target.value })} placeholder="e.g. GTBank" disabled={!isOwner} className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none disabled:opacity-60" />
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-1">Account name</span>
                <input value={formData.bankAccountName} onChange={e => setFormData({ ...formData, bankAccountName: e.target.value })} placeholder="e.g. Seylat Enterprises" disabled={!isOwner} className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none disabled:opacity-60" />
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-1">Account number</span>
                <input inputMode="numeric" value={formData.bankAccountNumber} onChange={e => setFormData({ ...formData, bankAccountNumber: e.target.value })} placeholder="10-digit account number" disabled={!isOwner} className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none disabled:opacity-60" />
              </label>
            </div>
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-1">Payment instructions (optional)</span>
              <textarea rows={3} value={formData.paymentInstructions} onChange={e => setFormData({ ...formData, paymentInstructions: e.target.value })} placeholder="e.g. Pay within 24 hours. Use your order number as the transfer narration." disabled={!isOwner} className="w-full text-xs sm:text-sm p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none disabled:opacity-60" />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-md active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving…' : 'Save settings'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
