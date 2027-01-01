import React, { useState } from 'react';
import { ArrowDown, ArrowUp, FolderPlus, Pencil, Tags, Trash2, Loader2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Category, UNCATEGORIZED } from '../../../types';
import { UNCATEGORIZED_LABEL } from '../../../data/categories';
import { createCategory, deleteCategory, moveCategory, renameCategory } from '../../../services/operations';
import { Btn, Card, Modal } from './ui';
import { SuggestCategories } from './SuggestCategories';

/**
 * Staff-editable categories: create, rename, reorder and delete. Products keep the category id,
 * so a rename shows everywhere at once; deleting moves the category's products somewhere else first.
 */
export const CategoryManager: React.FC<{ onShowCategory: (id: string) => void }> = ({ onShowCategory }) => {
  const { actor, categories, categoriesSaved, allProducts, runAction } = useApp();
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);

  const known = new Set(categories.map(c => c.id));
  const countIn = (id: string) => allProducts.filter(p => (id === UNCATEGORIZED ? !known.has(p.category) : p.category === id)).length;
  const uncategorized = countIn(UNCATEGORIZED);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !actor) return;
    setBusy(true);
    const ok = await runAction(() => createCategory(newName, categories, categoriesSaved, actor).then(() => true), `Category “${newName.trim()}” created`);
    setBusy(false);
    if (ok) setNewName('');
  };

  const saveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renaming || !actor) return;
    const ok = await runAction(() => renameCategory(renaming.id, renaming.value, categories, categoriesSaved, actor).then(() => true), 'Category renamed');
    if (ok) setRenaming(null);
  };

  return (
    <Card title="Categories" icon={Tags}>
      <p className="text-xs text-slate-500 mb-3">
        Customers browse by these categories. Rename, reorder or delete them freely; to move products, tick them in the list below and choose “Move to”.
      </p>
      <div className="divide-y divide-slate-100 -my-1">
        {categories.map((c, i) => (
          <div key={c.id} className="py-2 flex items-center gap-2">
            {renaming?.id === c.id ? (
              <form onSubmit={saveRename} className="flex-1 flex items-center gap-1.5">
                <input autoFocus value={renaming.value} onChange={e => setRenaming({ id: c.id, value: e.target.value })} maxLength={40} className="flex-1 min-w-0 px-2.5 py-1.5 text-sm border border-emerald-400 rounded-lg" aria-label={`New name for ${c.label}`} />
                <Btn small tone="primary" type="submit">Save</Btn>
                <Btn small tone="ghost" type="button" onClick={() => setRenaming(null)}>×</Btn>
              </form>
            ) : (
              <>
                <button onClick={() => onShowCategory(c.id)} className="flex-1 min-w-0 text-left text-sm font-semibold text-slate-900 hover:text-emerald-800 truncate" title="Show its products">
                  {c.label} <span className="text-[11px] font-normal text-slate-500 tabular-nums">· {countIn(c.id)}</span>
                </button>
                <Btn small tone="ghost" disabled={i === 0} onClick={() => actor && runAction(() => moveCategory(c.id, -1, categories, categoriesSaved, actor))} aria-label={`Move ${c.label} up`}><ArrowUp className="w-3.5 h-3.5" /></Btn>
                <Btn small tone="ghost" disabled={i === categories.length - 1} onClick={() => actor && runAction(() => moveCategory(c.id, 1, categories, categoriesSaved, actor))} aria-label={`Move ${c.label} down`}><ArrowDown className="w-3.5 h-3.5" /></Btn>
                <Btn small tone="ghost" onClick={() => setRenaming({ id: c.id, value: c.label })} aria-label={`Rename ${c.label}`}><Pencil className="w-3.5 h-3.5" /></Btn>
                <Btn small tone="ghost" onClick={() => setDeleting(c)} aria-label={`Delete ${c.label}`}><Trash2 className="w-3.5 h-3.5 text-rose-600" /></Btn>
              </>
            )}
          </div>
        ))}
        {uncategorized > 0 && (
          <div className="py-2 flex items-center gap-2">
            <button onClick={() => onShowCategory(UNCATEGORIZED)} className="flex-1 text-left text-sm font-semibold text-amber-800 hover:text-amber-950">
              {UNCATEGORIZED_LABEL} <span className="text-[11px] font-normal tabular-nums">· {uncategorized} waiting to be sorted</span>
            </button>
            <SuggestCategories products={allProducts.filter(p => !known.has(p.category))} />
          </div>
        )}
      </div>
      <form onSubmit={add} className="mt-3 flex items-center gap-2">
        <input value={newName} onChange={e => setNewName(e.target.value)} maxLength={40} placeholder="New category, e.g. Toiletries" className="flex-1 min-w-0 px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white" aria-label="New category name" />
        <Btn small tone="primary" type="submit" disabled={busy || newName.trim().length < 2}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderPlus className="w-3.5 h-3.5" />} Add
        </Btn>
      </form>

      {deleting && <DeleteCategoryModal category={deleting} count={countIn(deleting.id)} onClose={() => setDeleting(null)} />}
    </Card>
  );
};

const DeleteCategoryModal: React.FC<{ category: Category; count: number; onClose: () => void }> = ({ category, count, onClose }) => {
  const { actor, categories, categoriesSaved, allProducts, runAction } = useApp();
  const [moveTo, setMoveTo] = useState(UNCATEGORIZED);
  const [busy, setBusy] = useState(false);
  const others = categories.filter(c => c.id !== category.id);

  const confirm = async () => {
    if (!actor) return;
    setBusy(true);
    const moving = allProducts.filter(p => p.category === category.id).map(({ id, name }) => ({ id, name }));
    const target = moveTo === UNCATEGORIZED ? UNCATEGORIZED_LABEL : others.find(c => c.id === moveTo)?.label;
    const ok = await runAction(
      () => deleteCategory(category.id, moving, { id: moveTo, label: target ?? moveTo }, categories, categoriesSaved, actor).then(() => true),
      count ? `“${category.label}” deleted; ${count} products moved to ${target}` : `“${category.label}” deleted`
    );
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title={`Delete “${category.label}”?`} onClose={onClose}>
      <div className="space-y-4 text-sm text-slate-700">
        {count > 0 ? (
          <label className="block">
            <span className="block mb-1.5">Its <strong>{count}</strong> {count === 1 ? 'product moves' : 'products move'} to:</span>
            <select value={moveTo} onChange={e => setMoveTo(e.target.value)} className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white">
              <option value={UNCATEGORIZED}>{UNCATEGORIZED_LABEL}</option>
              {others.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
        ) : (
          <p>No products are in this category.</p>
        )}
        <p className="text-xs text-slate-500">No product is deleted. Customers stop seeing this category straight away.</p>
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Keep it</Btn>
          <Btn tone="danger" disabled={busy} onClick={confirm}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Delete category</Btn>
        </div>
      </div>
    </Modal>
  );
};
