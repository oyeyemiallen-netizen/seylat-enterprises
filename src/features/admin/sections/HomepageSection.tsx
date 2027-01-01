import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ImageIcon, LayoutTemplate, Loader2, Lock, Star, StarOff, Tags, Upload } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Product } from '../../../types';
import { formatMoney, isProductForSale } from '../../../utils/format';
import { moveCategory, saveProductChanges } from '../../../services/operations';
import { compressImage } from '../../merchant/ProductEditorModal';
import { Btn, Card, SearchInput, SectionHeader } from './ui';
import { ProductImage } from '../../../components/ProductImage';

/**
 * Homepage management: what customers see first on the shop's Home tab. It edits the same data the
 * shop already reads (the banner and headline, the Featured row and the category order), so the
 * shop itself is unchanged. The owner edits the banner; staff with Products access edit the rest.
 */
export const HomepageSection: React.FC = () => {
  const { isOwner, can } = useApp();
  return (
    <div className="space-y-5">
      <SectionHeader title="Homepage management" subtitle="Choose what customers see on the shop's Home tab. Changes show in the shop straight away." />
      <HeroEditor editable={isOwner} />
      {can('products') && <FeaturedProducts />}
      {can('products') && <CategoryOrder />}
    </div>
  );
};

const HeroEditor: React.FC<{ editable: boolean }> = ({ editable }) => {
  const { storeProfile, updateStoreProfile } = useApp();
  const [tagline, setTagline] = useState(storeProfile.tagline);
  const [bannerUrl, setBannerUrl] = useState(storeProfile.bannerUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const changed = tagline.trim() !== storeProfile.tagline || bannerUrl !== storeProfile.bannerUrl;

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Choose an image file (PNG, JPG or WebP).');
    try {
      setError(null);
      setBannerUrl(await compressImage(file, 1400, 0.8));
    } catch {
      setError('That image could not be read. Try another one.');
    }
  };

  const save = async () => {
    if (!tagline.trim()) return setError('Enter a headline.');
    setBusy(true);
    await updateStoreProfile({ tagline: tagline.trim().slice(0, 160), bannerUrl });
    setBusy(false);
  };

  return (
    <Card title="Banner & headline" icon={LayoutTemplate} actions={!editable ? <span className="text-[11px] text-slate-500 flex items-center gap-1"><Lock className="w-3 h-3" /> Owner only</span> : undefined}>
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Preview, styled like the shop's Home banner */}
        <div className="rounded-2xl overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 p-4 text-white" aria-label="Banner preview">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">Preview</p>
          <p className="text-lg font-extrabold font-display leading-tight">{tagline || 'Your headline'}</p>
          <div className="mt-3 aspect-[16/9] rounded-xl overflow-hidden border border-emerald-400/20 bg-emerald-950/50">
            {bannerUrl ? <img src={bannerUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-emerald-300/60"><ImageIcon className="w-8 h-8" /></div>}
          </div>
        </div>
        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="block font-semibold text-slate-700 mb-1">Headline</span>
            <textarea value={tagline} onChange={e => setTagline(e.target.value)} disabled={!editable} rows={3} maxLength={160} className="w-full p-2.5 text-sm border border-slate-200 rounded-xl disabled:bg-slate-50" />
          </label>
          <label className="block">
            <span className="block font-semibold text-slate-700 mb-1">Banner image link</span>
            <input value={bannerUrl.startsWith('data:') ? '(uploaded image)' : bannerUrl} onChange={e => setBannerUrl(e.target.value.trim())} disabled={!editable || bannerUrl.startsWith('data:')} placeholder="https://…" className="w-full p-2.5 text-sm border border-slate-200 rounded-xl disabled:bg-slate-50" />
          </label>
          {editable && (
            <>
              <input ref={fileRef} type="file" accept="image/*" onChange={upload} className="hidden" />
              <div className="flex flex-wrap gap-2">
                <Btn small onClick={() => fileRef.current?.click()}><Upload className="w-3.5 h-3.5" /> Upload a banner</Btn>
                {bannerUrl !== storeProfile.bannerUrl && <Btn small tone="ghost" onClick={() => setBannerUrl(storeProfile.bannerUrl)}>Undo image change</Btn>}
              </div>
              {error && <p role="alert" className="text-rose-700">{error}</p>}
              <Btn tone="primary" disabled={busy || !changed} onClick={save}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save banner & headline</Btn>
            </>
          )}
        </div>
      </div>
    </Card>
  );
};

const FeaturedProducts: React.FC = () => {
  const { allProducts, actor, runAction, storeProfile } = useApp();
  const sym = storeProfile.currencySymbol;
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const featured = allProducts.filter(p => p.featured).sort((a, b) => a.name.localeCompare(b.name));
  const q = search.trim().toLowerCase();
  const candidates = useMemo(
    () => (q.length < 2 ? [] : allProducts.filter(p => !p.featured && isProductForSale(p) && p.name.toLowerCase().includes(q)).slice(0, 8)),
    [allProducts, q]
  );

  const toggle = async (p: Product) => {
    if (!actor) return;
    setBusyId(p.id);
    await runAction(() => saveProductChanges(p.id, { featured: !p.featured }, actor), p.featured ? `${p.name} removed from Featured` : `${p.name} added to Featured`);
    setBusyId(null);
  };

  const row = (p: Product, action: React.ReactNode) => (
    <div key={p.id} className="py-2 flex items-center gap-3">
      <ProductImage src={p.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
        <p className="text-[11px] text-slate-500">{formatMoney(p.price, sym)}{!isProductForSale(p) ? ' · not on sale (customers will not see it)' : ''}</p>
      </div>
      {action}
    </div>
  );

  return (
    <Card title={`Featured products (${featured.length})`} icon={Star}>
      <p className="text-xs text-slate-500 mb-3">Shown in the Featured row on the Home tab. The first one also appears on the banner.</p>
      {featured.length === 0 ? (
        <p className="text-xs text-slate-500 mb-3">No featured products yet. Search below to add some.</p>
      ) : (
        <div className="divide-y divide-slate-100 mb-3">
          {featured.map(p => row(p, (
            <Btn small tone="ghost" disabled={busyId !== null} onClick={() => toggle(p)} aria-label={`Remove ${p.name} from Featured`}>
              {busyId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <StarOff className="w-3.5 h-3.5" />} Remove
            </Btn>
          )))}
        </div>
      )}
      <SearchInput value={search} onChange={setSearch} placeholder="Search products to feature" />
      {q.length >= 2 && candidates.length === 0 && <p className="text-xs text-slate-500 mt-2">No product on sale matches “{search}”.</p>}
      {candidates.length > 0 && (
        <div className="divide-y divide-slate-100 mt-2 border border-slate-200 rounded-2xl px-3">
          {candidates.map(p => row(p, (
            <Btn small tone="primary" disabled={busyId !== null} onClick={() => toggle(p)} aria-label={`Feature ${p.name}`}>
              {busyId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Star className="w-3.5 h-3.5" />} Feature
            </Btn>
          )))}
        </div>
      )}
    </Card>
  );
};

const CategoryOrder: React.FC = () => {
  const { categories, categoriesSaved, runAction, actor } = useApp();
  const [busy, setBusy] = useState(false);
  const move = async (id: string, dir: -1 | 1) => {
    if (!actor) return;
    setBusy(true);
    await runAction(() => moveCategory(id, dir, categories, categoriesSaved, actor));
    setBusy(false);
  };
  return (
    <Card title="Category order" icon={Tags}>
      <p className="text-xs text-slate-500 mb-3">The order of the category buttons on the Home tab and in Categories. To add, rename or delete categories, use Product Management.</p>
      <ol className="divide-y divide-slate-100">
        {categories.map((c, i) => (
          <li key={c.id} className="py-1.5 flex items-center gap-2">
            <span className="w-6 text-[11px] text-slate-400 tabular-nums">{i + 1}.</span>
            <span className="flex-1 text-sm font-semibold text-slate-900">{c.label}</span>
            <Btn small tone="ghost" disabled={busy || i === 0} onClick={() => move(c.id, -1)} aria-label={`Move ${c.label} up`}><ArrowUp className="w-3.5 h-3.5" /></Btn>
            <Btn small tone="ghost" disabled={busy || i === categories.length - 1} onClick={() => move(c.id, 1)} aria-label={`Move ${c.label} down`}><ArrowDown className="w-3.5 h-3.5" /></Btn>
          </li>
        ))}
      </ol>
    </Card>
  );
};
