import React, { useRef, useState } from 'react';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { importProducts, ImportPlan, ImportRow, planImport } from '../../../services/operations';
import { readSpreadsheet } from '../../../utils/spreadsheet';
import { formatMoney } from '../../../utils/format';
import { Btn, Modal } from './ui';

const toNumber = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v.replace(/[₦,\s]/g, '')))) return Number(v.replace(/[₦,\s]/g, ''));
  return null;
};

/** Finds the columns by their header names, so column order in the export doesn't matter. */
function rowsFromSheet(sheet: (string | number | null)[][]): ImportRow[] {
  const headerAt = sheet.findIndex(r => r.some(c => typeof c === 'string' && /item\s*name|product\s*name|^name$/i.test(c.trim())));
  if (headerAt < 0) throw new Error('Could not find an “Item Name” column in this file.');
  const header = sheet[headerAt].map(c => String(c ?? '').trim().toLowerCase());
  const nameCol = header.findIndex(h => /item\s*name|product\s*name|^name$/.test(h));
  const priceCol = header.findIndex(h => /regular\s*price|selling\s*price|^price$/.test(h));
  return sheet.slice(headerAt + 1)
    .map(r => ({
      name: String(r[nameCol] ?? '').trim(),
      regularPrice: priceCol >= 0 ? toNumber(r[priceCol]) : null,
    }))
    .filter(r => r.name !== '');
}

/**
 * Imports a QuickBooks POS item export (or any sheet with an Item Name column). Shows exactly what will
 * be added before writing, and never adds a product whose name is already in the catalogue.
 */
export const ImportProducts: React.FC = () => {
  const { allProducts, mergedProducts, actor, runAction, storeProfile, showToast } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sym = storeProfile.currencySymbol;

  const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setFileName(file.name);
    try {
      const rows = rowsFromSheet(await readSpreadsheet(file));
      if (rows.length === 0) throw new Error('No product rows were found in this file.');
      setPlan(planImport(rows, [...allProducts, ...mergedProducts]));
    } catch (err) {
      setPlan(null);
      setError(err instanceof Error ? err.message : 'Could not read this file.');
    }
  };

  const run = async () => {
    if (!plan || !actor) return;
    setBusy(true);
    const added = await runAction(() => importProducts(plan, actor));
    setBusy(false);
    if (added !== undefined) {
      showToast(`Imported ${added} products into Uncategorized`);
      setPlan(null);
    }
  };

  const unpriced = plan?.toAdd.filter(r => !(r.regularPrice && r.regularPrice > 0)) ?? [];

  return (
    <>
      <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={choose} />
      <Btn onClick={() => input.current?.click()}><FileSpreadsheet className="w-4 h-4" /> Import spreadsheet</Btn>
      {error && (
        <Modal title="Could not import" onClose={() => setError(null)}>
          <p className="text-sm text-rose-700">{error}</p>
        </Modal>
      )}
      {plan && (
        <Modal title={`Import “${fileName}”`} onClose={() => setPlan(null)} wide>
          <div className="space-y-4 text-sm text-slate-700">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Stat label="New products" value={plan.toAdd.length} tone="emerald" />
              <Stat label="Already in catalogue (skipped)" value={plan.existing.length} />
              <Stat label="Repeated in file (skipped)" value={plan.repeatedInFile.reduce((n, d) => n + d.ignored.length, 0)} />
              <Stat label="No price yet" value={unpriced.length} tone="amber" />
            </div>
            <ul className="text-xs text-slate-600 space-y-1 list-disc pl-5">
              <li>Names are kept exactly as spelled in the file.</li>
              <li>The <strong>Regular Price</strong> becomes the starting SP (selling price); you can change any price afterwards.</li>
              <li>Items with no price are saved but stay hidden from customers until you set a price.</li>
              <li>Cost columns (such as <strong>Average Unit Cost</strong>) are ignored. The app keeps one price only: the SP (selling price).</li>
              <li>The file has no stock levels or categories, so products start in <strong>Uncategorized</strong> with <strong>0 in stock</strong>. Customers see a product once it has a price, a category is optional, and stock is above 0.</li>
            </ul>
            {plan.repeatedInFile.length > 0 && (
              <details className="rounded-xl border border-slate-200 p-3">
                <summary className="text-xs font-bold cursor-pointer">Names that appear more than once in the file ({plan.repeatedInFile.length})</summary>
                <ul className="mt-2 text-xs space-y-1">
                  {plan.repeatedInFile.map(d => (
                    <li key={d.name}>
                      <strong>{d.kept.name}</strong> at {d.kept.regularPrice ? formatMoney(d.kept.regularPrice, sym) : 'no price'} kept
                      {d.ignored.some(x => x.regularPrice !== d.kept.regularPrice || x.name !== d.kept.name) && (
                        <span className="text-amber-700"> · also listed as {d.ignored.map(x => `“${x.name}” at ${x.regularPrice ? formatMoney(x.regularPrice, sym) : 'no price'}`).join(', ')}: check this price</span>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {plan.toAdd.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 sticky top-0"><tr><th className="text-left px-3 py-2">Product name</th><th className="text-right px-3 py-2">SP (selling price)</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {plan.toAdd.slice(0, 200).map(r => (
                      <tr key={r.name}>
                        <td className="px-3 py-1.5">{r.name}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.regularPrice && r.regularPrice > 0 ? formatMoney(r.regularPrice, sym) : <span className="text-amber-700 font-semibold">needs price</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {plan.toAdd.length > 200 && <p className="px-3 py-2 text-[11px] text-slate-500">…and {plan.toAdd.length - 200} more.</p>}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setPlan(null)}>Cancel</Btn>
              <Btn tone="primary" disabled={busy || plan.toAdd.length === 0} onClick={run}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {plan.toAdd.length ? `Import ${plan.toAdd.length} products` : 'Nothing new to import'}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

const Stat: React.FC<{ label: string; value: number; tone?: 'emerald' | 'amber' }> = ({ label, value, tone }) => (
  <div className={`p-3 rounded-xl border ${tone === 'emerald' ? 'bg-emerald-50 border-emerald-200' : tone === 'amber' ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
    <p className="text-lg font-extrabold tabular-nums text-slate-900">{value}</p>
    <p className="text-[11px] text-slate-600 leading-tight">{label}</p>
  </div>
);
