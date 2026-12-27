import React, { useEffect, useState } from 'react';
import { itemLabel, lineKey, lineValue } from '../../utils/purchaseOptions';
import { useApp } from '../../context/AppContext';
import { DeliveryAddress, PaymentMethod } from '../../types';
import { X, CreditCard, Banknote, Landmark, User, AlertTriangle, MapPin, Pencil, Plus, Star, Phone, Mail, Check } from 'lucide-react';
import { findCartProblems, readCustomerLimits } from '../../services/operations';
import { addressLine, normalizePhone } from '../../utils/format';
import { accountDiscountLine, orderLineLabel } from '../../utils/discounts';
import { AddressFields, AddressForm, addressFromFields, addressProblem, emptyAddressFields, fieldsFromAddress } from './AddressForm';

interface CheckoutModalProps {
  tipAmount: number;
  onClose: () => void;
}

type Choice = { kind: 'saved'; id: string } | { kind: 'new' } | { kind: 'edit'; id: string };
const MAX_SAVED = 20;

/**
 * Checkout for registered customers. Name, phone and email come from the account and are never asked
 * for again; the customer only picks or enters where the order should go.
 */
export const CheckoutModal: React.FC<CheckoutModalProps> = ({ tipAmount, onClose }) => {
  const {
    cart,
    allProducts,
    cartSubtotal,
    storeProfile,
    placeOrder,
    currentUser,
    openAuth,
    addSavedAddress,
    updateSavedAddress,
    setDefaultAddress,
    updateCustomerProfile,
    setActiveTab,
    myDiscount,
  } = useApp();

  const saved = currentUser?.savedAddresses ?? [];
  const firstChoice = (): Choice => {
    const def = saved.find(a => a.isDefault) ?? saved[0];
    return def?.id ? { kind: 'saved', id: def.id } : { kind: 'new' };
  };
  const [choice, setChoice] = useState<Choice>(firstChoice);
  const [fields, setFields] = useState<AddressFields>(emptyAddressFields);
  const [saveNew, setSaveNew] = useState(true);
  const [makeDefault, setMakeDefault] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  // Only asked for when the account has no usable phone number (the rider needs one).
  const accountPhoneOk = normalizePhone(currentUser?.phone ?? '').length >= 10;
  const [phone, setPhone] = useState('');

  // Pick the default address once the account has loaded.
  useEffect(() => {
    setChoice(firstChoice());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // A saved address that disappears (deleted elsewhere) falls back to the default.
  useEffect(() => {
    if (choice.kind !== 'new' && !saved.some(a => a.id === choice.id)) setChoice(firstChoice());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.length]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // The customer's own quotas (special arrangement) replace products' normal max per order.
  const [limits, setLimits] = useState<Map<string, number> | undefined>(undefined);
  useEffect(() => {
    if (!currentUser?.id) return;
    let live = true;
    readCustomerLimits(currentUser.id).then(m => { if (live) setLimits(m); });
    return () => { live = false; };
  }, [currentUser?.id]);
  const stockProblems = findCartProblems(cart, allProducts, limits);

  // The transportation cost is set by staff after reviewing the address, then sent on the invoice.
  // The customer's own account discount (set by SEYLAT staff), applied automatically to the products.
  const accountDiscount = accountDiscountLine(myDiscount, Math.round(cartSubtotal));
  const finalTotal = cartSubtotal + tipAmount - (accountDiscount?.amount ?? 0);

  const startNew = () => {
    setFields(emptyAddressFields());
    setSaveNew(saved.length < MAX_SAVED);
    setMakeDefault(saved.length === 0);
    setChoice({ kind: 'new' });
  };
  const startEdit = (a: DeliveryAddress) => {
    setFields(fieldsFromAddress(a));
    setMakeDefault(Boolean(a.isDefault));
    setChoice({ kind: 'edit', id: a.id! });
  };

  const saveEdit = async () => {
    if (!currentUser || choice.kind !== 'edit') return;
    const problem = addressProblem(fields);
    if (problem) { setFormError(problem); return; }
    const base = saved.find(a => a.id === choice.id);
    setSavingEdit(true);
    await updateSavedAddress({ ...addressFromFields(fields, currentUser, base), id: choice.id, isDefault: makeDefault || Boolean(base?.isDefault) });
    setSavingEdit(false);
    setFormError(null);
    setChoice({ kind: 'saved', id: choice.id });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!currentUser) {
      openAuth('login');
      return;
    }
    if (choice.kind === 'edit') {
      setFormError('Save or cancel your address changes first.');
      return;
    }
    let phoneForOrder = currentUser.phone;
    if (!accountPhoneOk) {
      if (normalizePhone(phone).length < 10) {
        setFormError('Add a phone number so the rider can reach you. It is saved to your account.');
        return;
      }
      phoneForOrder = phone.trim();
    }
    let address: DeliveryAddress;
    if (choice.kind === 'saved') {
      const picked = saved.find(a => a.id === choice.id);
      if (!picked) { setFormError('Choose a delivery address.'); return; }
      address = { ...picked, fullName: currentUser.name, phone: phoneForOrder };
    } else {
      const problem = addressProblem(fields);
      if (problem) { setFormError(problem); return; }
      address = addressFromFields(fields, { name: currentUser.name, phone: phoneForOrder });
    }
    if (stockProblems.length) {
      setFormError(stockProblems.join(' '));
      return;
    }
    setIsSubmitting(true);
    if (!accountPhoneOk) {
      const ok = await updateCustomerProfile({ phone: phoneForOrder }, 'Phone number saved to your account');
      if (!ok) { setIsSubmitting(false); return; }
    }
    // The order keeps its own copy of the address, so later edits never change past orders.
    const { id: _id, isDefault: _def, ...orderAddress } = address;
    void _id; void _def;
    const order = await placeOrder(orderAddress, paymentMethod, tipAmount);
    if (order && choice.kind === 'new' && saveNew && saved.length < MAX_SAVED) {
      await addSavedAddress({ ...orderAddress, isDefault: makeDefault || saved.length === 0 });
    }
    setIsSubmitting(false);
    if (order) onClose();
  };

  const selectedSaved = choice.kind === 'saved' ? saved.find(a => a.id === choice.id) : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200 border border-emerald-900/10">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-900 to-emerald-950 text-white flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold font-display">Checkout</h2>
            <p className="text-xs text-emerald-300">{storeProfile.name} · Pay after you receive your invoice</p>
          </div>
          <button onClick={onClose} aria-label="Close checkout" className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-emerald-300 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!currentUser && (
          <div className="bg-emerald-50 px-4 py-2.5 border-b border-emerald-200 flex items-center justify-between text-xs text-emerald-950">
            <span className="flex items-center gap-1.5 font-medium"><User className="w-4 h-4 text-emerald-700" /> Log in to place your order</span>
            <button onClick={() => openAuth('login')} className="text-emerald-700 font-bold hover:underline min-h-[36px]">Log in / Create account</button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-5 space-y-5 no-scrollbar flex-1">
          {currentUser && (
            <>
              {/* Account details: read from the account, never typed again */}
              <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-emerald-950">Your details</span>
                  <button type="button" onClick={() => { onClose(); setActiveTab('account'); }} className="text-[11px] font-semibold text-emerald-700 hover:underline min-h-[32px]">Change in Profile</button>
                </div>
                <p className="font-bold text-slate-900 flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-emerald-700" /> {currentUser.name}</p>
                {accountPhoneOk && <p className="text-slate-600 flex items-center gap-1.5 mt-0.5"><Phone className="w-3.5 h-3.5 text-emerald-700" /> {currentUser.phone}</p>}
                {currentUser.email && <p className="text-slate-600 flex items-center gap-1.5 mt-0.5 break-all"><Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0" /> {currentUser.email}</p>}
                {!accountPhoneOk && (
                  <label className="block mt-2">
                    <span className="block text-[11px] font-semibold text-amber-900 mb-1">Your account has no phone number. Add one for the rider (saved to your account)</span>
                    <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="080..." autoComplete="tel" className="w-full text-sm p-3 bg-white border border-amber-300 rounded-xl focus:border-emerald-600 focus:outline-none" />
                  </label>
                )}
              </div>

              {/* Delivery address: the only thing the customer chooses */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-950">Deliver to</span>
                  {storeProfile.serviceRadiusKm > 0 && <span className="text-[11px] text-emerald-700">Within {storeProfile.serviceRadiusKm}km</span>}
                </div>

                {saved.map(a => {
                  const isPicked = choice.kind === 'saved' && choice.id === a.id;
                  const isEditing = choice.kind === 'edit' && choice.id === a.id;
                  if (isEditing) {
                    return (
                      <div key={a.id} className="p-3 rounded-2xl border-2 border-emerald-600 bg-emerald-50/40 space-y-3">
                        <p className="text-xs font-bold text-emerald-950">Edit address</p>
                        <AddressForm value={fields} onChange={setFields} />
                        {!a.isDefault && (
                          <label className="flex items-center gap-2 text-xs text-emerald-950">
                            <input type="checkbox" checked={makeDefault} onChange={e => setMakeDefault(e.target.checked)} /> Make this my default address
                          </label>
                        )}
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => { setFormError(null); setChoice({ kind: 'saved', id: a.id! }); }} className="px-3 min-h-[40px] text-xs font-semibold text-slate-600">Cancel</button>
                          <button type="button" disabled={savingEdit} onClick={saveEdit} className="px-4 min-h-[40px] bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs font-bold rounded-xl">{savingEdit ? 'Saving…' : 'Save changes'}</button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={a.id} className={`rounded-2xl border transition-all ${isPicked ? 'border-emerald-600 bg-emerald-50/50 shadow-sm' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                      <button type="button" onClick={() => setChoice({ kind: 'saved', id: a.id! })} className="w-full text-left p-3 flex items-start gap-2.5" aria-pressed={isPicked}>
                        <span className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${isPicked ? 'border-emerald-700 bg-emerald-700' : 'border-slate-300'}`}>{isPicked && <span className="w-1.5 h-1.5 bg-white rounded-full" />}</span>
                        <span className="min-w-0 text-xs">
                          <span className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <MapPin className="w-3.5 h-3.5 text-emerald-700" /> {a.label || addressLine(a)}
                            {a.isDefault && <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded-full">Default</span>}
                          </span>
                          {a.label && <span className="block text-slate-600 mt-0.5">{addressLine(a)}</span>}
                          {a.landmark && <span className="block text-slate-500 mt-0.5">Landmark: {a.landmark}</span>}
                          {a.deliveryNotes && <span className="block text-slate-500 italic mt-0.5">“{a.deliveryNotes}”</span>}
                        </span>
                      </button>
                      {isPicked && (
                        <div className="flex justify-end gap-1 px-2 pb-2 -mt-1">
                          {!a.isDefault && (
                            <button type="button" onClick={() => setDefaultAddress(a.id!)} className="px-2.5 min-h-[34px] text-[11px] font-semibold text-slate-600 hover:text-emerald-800 flex items-center gap-1"><Star className="w-3.5 h-3.5" /> Set as default</button>
                          )}
                          <button type="button" onClick={() => startEdit(a)} className="px-2.5 min-h-[34px] text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 flex items-center gap-1"><Pencil className="w-3.5 h-3.5" /> Edit</button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {choice.kind === 'new' ? (
                  <div className={`p-3 rounded-2xl space-y-3 ${saved.length ? 'border-2 border-emerald-600 bg-emerald-50/40' : 'border border-slate-200'}`}>
                    {saved.length > 0 && <p className="text-xs font-bold text-emerald-950">New address</p>}
                    <AddressForm value={fields} onChange={setFields} showLabel={saveNew} autoFocus={saved.length > 0} />
                    {saved.length < MAX_SAVED && (
                      <label className="flex items-center gap-2 text-xs text-emerald-950">
                        <input type="checkbox" checked={saveNew} onChange={e => setSaveNew(e.target.checked)} /> Save this address for future orders
                      </label>
                    )}
                    {saveNew && saved.length > 0 && (
                      <label className="flex items-center gap-2 text-xs text-emerald-950">
                        <input type="checkbox" checked={makeDefault} onChange={e => setMakeDefault(e.target.checked)} /> Make it my default address
                      </label>
                    )}
                    {saved.length > 0 && (
                      <div className="flex justify-end">
                        <button type="button" onClick={() => setChoice(firstChoice())} className="px-3 min-h-[36px] text-xs font-semibold text-slate-600">Use a saved address instead</button>
                      </div>
                    )}
                  </div>
                ) : (
                  <button type="button" onClick={startNew} disabled={choice.kind === 'edit'} className="w-full p-3 rounded-2xl border border-dashed border-emerald-300 text-xs font-bold text-emerald-800 hover:bg-emerald-50 flex items-center justify-center gap-1.5 min-h-[44px] disabled:opacity-50">
                    <Plus className="w-4 h-4" /> Deliver to a new address
                  </button>
                )}
                {selectedSaved && <p className="text-[11px] text-slate-500 flex items-center gap-1"><Check className="w-3.5 h-3.5 text-emerald-700" /> We deliver to this address and call {accountPhoneOk ? currentUser.phone : 'the number above'} if needed.</p>}
              </div>
            </>
          )}

          {/* Payment Method */}
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-emerald-950 mb-1">
              How you plan to pay
            </span>
            <p className="text-[11px] text-slate-500 mb-2">You pay after we send your invoice. SEYLAT staff confirm every payment by hand before your order is processed.</p>
            <div className="space-y-2">
              {[
                { id: 'bank_transfer', title: 'Bank transfer', subtitle: "Transfer the invoice amount to SEYLAT's account", icon: Landmark },
                { id: 'pos_on_delivery', title: 'Card / POS in person', subtitle: 'Pay by card at SEYLAT before dispatch', icon: CreditCard },
                { id: 'cash_on_delivery', title: 'Cash in person', subtitle: 'Pay cash at SEYLAT before dispatch', icon: Banknote },
              ].map(pay => {
                const Icon = pay.icon;
                const isSelected = paymentMethod === pay.id;
                return (
                  <label
                    key={pay.id}
                    onClick={() => setPaymentMethod(pay.id as PaymentMethod)}
                    className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'border-emerald-700 bg-emerald-50/50 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        isSelected ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">{pay.title}</p>
                        <p className="text-[11px] text-slate-500">{pay.subtitle}</p>
                      </div>
                    </div>
                    <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                      isSelected ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300'
                    }`}>
                      {isSelected && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Total Breakdown Summary */}
          <div className="p-3.5 bg-emerald-50/50 rounded-2xl border border-emerald-100 text-xs space-y-1.5">
            <ul className="space-y-1 pb-2 border-b border-emerald-200" aria-label="Items in this order">
              {cart.map(i => (
                <li key={lineKey(i)} className="flex justify-between gap-3 text-slate-800">
                  <span>{itemLabel(i)}</span>
                  <span className="tabular-nums shrink-0">{storeProfile.currencySymbol}{lineValue(i).toLocaleString()}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between text-slate-600">
              <span>Goods Subtotal</span>
              <span className="tabular-nums font-medium">{storeProfile.currencySymbol}{cartSubtotal.toLocaleString()}</span>
            </div>
            {accountDiscount && (
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>{orderLineLabel(accountDiscount, storeProfile.currencySymbol, true)}</span>
                <span className="tabular-nums">−{storeProfile.currencySymbol}{accountDiscount.amount.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Transportation</span>
              <span className="font-medium text-amber-800">Added by SEYLAT after review</span>
            </div>
            {tipAmount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Courier Tip</span>
                <span className="tabular-nums font-medium">{storeProfile.currencySymbol}{tipAmount.toLocaleString()}</span>
              </div>
            )}
            <div className="pt-2 border-t border-emerald-200 flex justify-between font-extrabold text-sm text-emerald-950">
              <span>Total so far</span>
              <span className="tabular-nums">{storeProfile.currencySymbol}{finalTotal.toLocaleString()}</span>
            </div>
          </div>

          {stockProblems.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <div>{stockProblems.map(p => <p key={p}>{p}</p>)}<p className="mt-1 font-semibold">Update your cart to continue.</p></div>
            </div>
          )}
          {formError && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{formError}</div>
          )}

          {/* Submit CTA */}
          <button
            type="submit"
            disabled={isSubmitting || stockProblems.length > 0}
            className="w-full min-h-[48px] py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.99] shadow-lg shadow-emerald-900/15"
          >
            {isSubmitting ? (
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Submitting your order…</span>
              </div>
            ) : (
              <div className="flex items-center justify-between w-full">
                <span>{currentUser ? 'Submit order' : 'Log in to place order'}</span>
                <span className="tabular-nums">{storeProfile.currencySymbol}{finalTotal.toLocaleString()}</span>
              </div>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
