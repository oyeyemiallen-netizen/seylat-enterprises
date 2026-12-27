import React, { useMemo, useState } from 'react';
import { Users, Loader2, Phone, Mail, MapPin, ChevronRight, Ban, CheckCircle2 } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { useApp } from '../../../context/AppContext';
import { UserProfile } from '../../../types';
import { db } from '../../../services/firebase';
import { isGeneratedLoginEmail } from '../../../services/auth';
import { formatDate, formatDateTime, formatMoney, nowIso } from '../../../utils/format';
import { Btn, Card, EmptyState, Modal, SearchInput, SectionHeader, StatusBadge } from './ui';
import { useCustomerAgreements, useCustomers } from './useAdminData';
import { CustomerAgreementPanel } from './CustomerAgreementPanel';

/**
 * Customer list. Profiles hold no password or login secret (Firebase Auth keeps those),
 * so nothing sensitive can be shown here.
 */
export const CustomersSection: React.FC<{ openOrder: (id: string) => void }> = ({ openOrder }) => {
  const { orders, storeProfile, stats: statsLock } = useApp();
  const customers = useCustomers(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<UserProfile | null>(null);
  const sym = storeProfile.currencySymbol;

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; spent: number; last?: string }>();
    orders.forEach(o => {
      const s = m.get(o.customerId) ?? { count: 0, spent: 0 };
      s.count++;
      if (o.status === 'delivered') s.spent += o.total;
      if (!s.last || o.createdAt > s.last) s.last = o.createdAt;
      m.set(o.customerId, s);
    });
    return m;
  }, [orders]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.data
      .filter(c => !q || [c.name, c.phone, c.email].some(v => v?.toLowerCase().includes(q)))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }, [customers.data, search]);

  const live = selected ? customers.data.find(c => c.id === selected.id) ?? selected : null;

  return (
    <div>
      <SectionHeader title="Customers" subtitle={`${customers.data.length} registered customers. Passwords are never visible to staff.`} />
      <div className="mb-3"><SearchInput value={search} onChange={setSearch} placeholder="Search name, phone or email" /></div>
      <Card>
        {customers.loading ? <p className="text-xs text-slate-500 py-6 text-center"><Loader2 className="w-3.5 h-3.5 animate-spin inline" /> Loading…</p>
          : customers.error ? <p className="text-xs text-rose-700">{customers.error}</p>
          : list.length === 0 ? <EmptyState icon={Users} title={search ? 'No customers match' : 'No customers yet'} />
          : (
            <div className="divide-y divide-slate-100 -my-2">
              {list.map(c => {
                const s = stats.get(c.id);
                return (
                  <button key={c.id} onClick={() => setSelected(c)} className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 rounded-lg px-1">
                    <span className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0">{c.name.slice(0, 2).toUpperCase()}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {c.name} {c.status === 'deactivated' && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 ml-1">Deactivated</span>}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{c.phone}{c.email ? ` · ${c.email}` : ''}</p>
                    </div>
                    <div className="text-right text-[11px] text-slate-500 shrink-0 hidden sm:block">
                      <p><strong className="text-slate-900">{s?.count ?? 0}</strong> {statsLock.unlocked ? <>orders · {formatMoney(s?.spent ?? 0, sym)}</> : 'undelivered orders'}</p>
                      <p>Joined {formatDate(c.createdAt)}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}
      </Card>

      {live && <CustomerDetail customer={live} onClose={() => setSelected(null)} openOrder={id => { setSelected(null); openOrder(id); }} />}
    </div>
  );
};

const CustomerDetail: React.FC<{ customer: UserProfile; onClose: () => void; openOrder: (id: string) => void }> = ({ customer, onClose, openOrder }) => {
  const { orders, storeProfile, runAction, can, stats } = useApp();
  const [busy, setBusy] = useState(false);
  const agreements = useCustomerAgreements(can('discounts'));
  const agreement = agreements.data.find(a => a.customerId === customer.id) ?? null;
  const theirOrders = orders.filter(o => o.customerId === customer.id);
  const deactivated = customer.status === 'deactivated';

  const toggle = async () => {
    setBusy(true);
    await runAction(
      () => updateDoc(doc(db, 'users', customer.id), { status: deactivated ? 'active' : 'deactivated', updatedAt: nowIso() }),
      deactivated ? `${customer.name} can use their account again` : `${customer.name}'s account is deactivated`
    );
    setBusy(false);
  };

  return (
    <Modal title={customer.name} onClose={onClose} wide>
      <div className="space-y-4 text-xs">
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
            <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-emerald-700" /> <a href={`tel:${customer.phone}`} className="font-semibold">{customer.phone}</a></p>
            <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-emerald-700" /> {customer.email || 'No email'}</p>
            <p className="text-slate-500">Logs in with {isGeneratedLoginEmail(customer.authEmail) ? 'phone number' : 'phone number or email'} · Joined {formatDate(customer.createdAt)}</p>
            <p className={`font-bold ${deactivated ? 'text-rose-700' : 'text-emerald-700'}`}>{deactivated ? 'Account deactivated' : 'Account active'}</p>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
            <p className="font-bold text-slate-900">Saved addresses</p>
            {customer.savedAddresses.length === 0 ? <p className="text-slate-500">None</p> : customer.savedAddresses.map(a => (
              <p key={a.id} className="flex gap-1.5"><MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" /> {a.street}{a.unitApt ? `, ${a.unitApt}` : ''}, {a.city}{a.isDefault ? ' (default)' : ''}</p>
            ))}
          </div>
        </div>

        <Btn tone={deactivated ? 'primary' : 'danger'} small disabled={busy} onClick={toggle}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : deactivated ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
          {deactivated ? 'Reactivate account' : 'Deactivate account'}
        </Btn>
        {!deactivated && <p className="text-[11px] text-slate-500 -mt-2">A deactivated customer is signed out and cannot log in or order until reactivated.</p>}

        {can('discounts') && <CustomerAgreementPanel customer={customer} agreement={agreement} />}

        <div>
          <p className="font-bold text-slate-900 mb-1.5">Order history ({theirOrders.length})</p>
          {!stats.unlocked && <p className="text-[11px] text-slate-500 mb-1.5">Delivered orders are not listed while Sales Statistics is locked.</p>}
          {theirOrders.length === 0 ? <p className="text-slate-500">No orders yet.</p> : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl px-3">
              {theirOrders.map(o => (
                <button key={o.id} onClick={() => openOrder(o.id)} className="w-full py-2 flex items-center justify-between gap-2 text-left">
                  <span><strong className="font-mono">{o.orderNumber}</strong> · {formatDateTime(o.createdAt)}</span>
                  <span className="flex items-center gap-2"><span className="tabular-nums font-bold">{formatMoney(o.total, storeProfile.currencySymbol)}</span><StatusBadge status={o.status} /></span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
