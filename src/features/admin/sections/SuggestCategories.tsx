import React, { useMemo, useState } from 'react';
import { ChevronDown, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Category, Product } from '../../../types';
import { SUGGESTED_CATEGORIES, suggestCategory } from '../../../data/categorySuggestions';
import { createCategory, moveProductsToCategory } from '../../../services/operations';
import { Btn, Modal } from './ui';

interface Target {
  /** Category id (existing, or the id a new category will get). */
  id: string;
  label: string;
  isNew: boolean;
}

const SKIP = '';

/**
 * Suggests a category for every unsorted product from its name. Nothing is saved until staff press
 * Apply; every suggestion can be changed or left out, and new categories are created only if used.
 */
export const SuggestCategories: React.FC<{ products: Product[] }> = ({ products }) => {
  const [open, setOpen] = useState(false);
  if (products.length === 0) return null;
  return (
    <>
      <Btn small tone="primary" onClick={() => setOpen(true)}><Wand2 className="w-3.5 h-3.5" /> Suggest categories</Btn>
      {open && <SuggestModal products={products} onClose={() => setOpen(false)} />}
    </>
  );
};

const SuggestModal: React.FC<{ products: Product[]; onClose: () => void }> = ({ products, onClose }) => {
  const { actor, categories, categoriesSaved, runAction, showToast } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  // Every category a product can be put in: the existing ones, plus suggested ones that don't exist yet.
  const targets = useMemo(() => {
    const list: Target[] = categories.map(c => ({ id: c.id, label: c.label, isNew: false }));
    for (const s of Object.values(SUGGESTED_CATEGORIES)) {
      const exists = categories.some(c => c.id === s.id || c.label.toLowerCase() === s.label.toLowerCase());
      if (!exists) list.push({ id: s.id, label: s.label, isNew: true });
    }
    return list;
  }, [categories]);

  const resolve = (suggestedId: string, suggestedLabel: string) =>
    targets.find(t => t.id === suggestedId) ?? targets.find(t => t.label.toLowerCase() === suggestedLabel.toLowerCase());

  const initial = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of products) {
      const s = suggestCategory(p.name);
      m.set(p.id, s ? resolve(s.id, s.label)?.id ?? SKIP : SKIP);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, targets]);
  const [choice, setChoice] = useState<Map<string, string>>(initial);

  const setFor = (ids: string[], target: string) =>
    setChoice(prev => { const next = new Map(prev); ids.forEach(id => next.set(id, target)); return next; });

  // Group by the original suggestion so the list reads by aisle; each row shows its current choice.
  const groups = useMemo(() => {
    const g = new Map<string, Product[]>();
    for (const p of products) {
      const key = initial.get(p.id) ?? SKIP;
      g.set(key, [...(g.get(key) ?? []), p]);
    }
    return [...g.entries()]
      .sort(([a], [b]) => (a === SKIP ? 1 : b === SKIP ? -1 : (g.get(b)!.length - g.get(a)!.length)))
      .map(([key, items]) => ({ key, items: items.sort((x, y) => x.name.localeCompare(y.name)) }));
  }, [products, initial]);

  const accepted = [...choice.values()].filter(v => v !== SKIP).length;
  const newOnes = targets.filter(t => t.isNew && [...choice.values()].includes(t.id));
  const labelOf = (id: string) => targets.find(t => t.id === id)?.label ?? 'Leave unsorted';

  const apply = async () => {
    if (!actor) return;
    setBusy('Saving…');
    const ok = await runAction(async () => {
      // 1. Create only the new categories that will actually hold products.
      let current: Category[] = [...categories];
      let saved = categoriesSaved;
      const idFor = new Map<string, string>();
      for (const t of newOnes) {
        setBusy(`Creating “${t.label}”…`);
        const created = await createCategory(t.label, current, saved, actor);
        current = [...current, created];
        saved = true;
        idFor.set(t.id, created.id);
      }
      // 2. Move products, one batch per category.
      const byTarget = new Map<string, string[]>();
      for (const [productId, target] of choice) {
        if (target === SKIP) continue;
        const id = idFor.get(target) ?? target;
        byTarget.set(id, [...(byTarget.get(id) ?? []), productId]);
      }
      let done = 0;
      for (const [categoryId, ids] of byTarget) {
        setBusy(`Moving products… ${done}/${accepted}`);
        const label = current.find(c => c.id === categoryId)?.label ?? categoryId;
        await moveProductsToCategory(products.filter(p => ids.includes(p.id)).map(({ id, name }) => ({ id, name })), { id: categoryId, label }, actor);
        done += ids.length;
      }
      return true;
    });
    setBusy(null);
    if (ok) {
      showToast(`Sorted ${accepted} products${newOnes.length ? ` and created ${newOnes.length} new ${newOnes.length === 1 ? 'category' : 'categories'}` : ''}`);
      onClose();
    }
  };

  return (
    <Modal title="Suggested categories" onClose={() => !busy && onClose()} wide>
      <div className="space-y-4">
        <p className="text-xs text-slate-600 flex items-start gap-1.5">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Suggested from each product's name, for the {products.length} products not sorted yet. Check each group, change any product with its
            dropdown, or untick a group to leave it unsorted. <strong>Nothing is saved until you press Apply</strong>, and you can move products again at any time.
          </span>
        </p>

        <div className="space-y-2">
          {groups.map(({ key, items }) => {
            const target = targets.find(t => t.id === key);
            const included = items.filter(p => (choice.get(p.id) ?? SKIP) !== SKIP).length;
            const allIn = included === items.length;
            return (
              <details key={key || 'none'} className="group rounded-2xl border border-slate-200 bg-white/80 open:shadow-sm">
                <summary className="list-none cursor-pointer px-3 py-2.5 flex items-center gap-2.5">
                  {key !== SKIP && (
                    <input
                      type="checkbox"
                      checked={allIn}
                      ref={el => { if (el) el.indeterminate = included > 0 && !allIn; }}
                      onClick={e => e.stopPropagation()}
                      onChange={e => setFor(items.map(p => p.id), e.target.checked ? key : SKIP)}
                      aria-label={`Include all suggested for ${target?.label}`}
                    />
                  )}
                  <span className="flex-1 min-w-0">
                    <span className="text-sm font-bold text-slate-900">{key === SKIP ? 'No suggestion: left unsorted' : target?.label}</span>
                    {target?.isNew && <span className="ml-2 text-[10px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">New category</span>}
                    <span className="block text-[11px] text-slate-500 truncate">{items.slice(0, 6).map(p => p.name).join(' · ')}{items.length > 6 ? ' …' : ''}</span>
                  </span>
                  <span className="text-xs font-bold tabular-nums text-slate-600 whitespace-nowrap">{key === SKIP ? items.length : `${included}/${items.length}`}</span>
                  <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-slate-100 divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {items.map(p => (
                    <div key={p.id} className="px-3 py-1.5 flex items-center gap-2">
                      <span className="flex-1 min-w-0 text-xs text-slate-800 truncate" title={p.name}>{p.name}</span>
                      <select
                        value={choice.get(p.id) ?? SKIP}
                        onChange={e => setFor([p.id], e.target.value)}
                        className={`max-w-[48%] px-2 py-1 text-xs rounded-lg border bg-white ${(choice.get(p.id) ?? SKIP) === SKIP ? 'border-slate-200 text-slate-400' : 'border-emerald-200 text-emerald-900'}`}
                        aria-label={`Category for ${p.name}`}
                      >
                        <option value={SKIP}>Leave unsorted</option>
                        {targets.map(t => <option key={t.id} value={t.id}>{t.label}{t.isNew ? ' (new)' : ''}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
        </div>

        <div className="sticky bottom-0 -mx-5 -mb-5 px-5 py-3 bg-white/95 backdrop-blur border-t border-slate-100 flex flex-wrap items-center gap-3">
          <p className="flex-1 text-xs text-slate-600">
            <strong>{accepted}</strong> of {products.length} products will be sorted
            {newOnes.length > 0 && <> · creates {newOnes.map(t => `“${labelOf(t.id)}”`).join(', ')}</>}
          </p>
          <Btn onClick={onClose} disabled={!!busy}>Cancel</Btn>
          <Btn tone="primary" disabled={!!busy || accepted === 0} onClick={apply}>
            {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> {busy}</> : `Apply to ${accepted} products`}
          </Btn>
        </div>
      </div>
    </Modal>
  );
};
