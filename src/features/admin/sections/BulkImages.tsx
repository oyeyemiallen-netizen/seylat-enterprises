import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Images, Loader2, Search, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Product } from '../../../types';
import { ProductImage } from '../../../components/ProductImage';
import {
  ACCEPT_ATTRIBUTE, fingerprintIn, isPlaceholderImage, prepareProductImage, PreparedImage, productsWithImage, replaceProductImage,
} from '../../../services/productImages';
import { matchImageName, searchProducts } from '../../../utils/imageMatching';
import { describeFirebaseError } from '../../../services/firebase';
import { formatMoney, hasConfirmedPrice } from '../../../utils/format';
import { Btn, Modal } from './ui';

/** One chosen picture, and what the admin decided about it. Nothing is saved until "Save" is pressed. */
interface Row {
  key: number;
  file: string;
  image?: PreparedImage;
  error?: string;
  productId?: string;
  by?: 'name' | 'you';
  suggestions: string[];
  /** The picture the admin agreed to replace. If the product gets another one meanwhile, the question comes back. */
  replaces?: string;
  /** The admin agreed to show this picture on a second product. */
  shareOk?: boolean;
  saved?: boolean;
  failed?: string;
}

type State = 'unmatched' | 'check' | 'ready' | 'saved' | 'there' | 'unusable';
const MAX_AT_ONCE = 100;
const STATE_LABEL: Record<State, string> = { unmatched: 'Not matched', check: 'Needs your answer', ready: 'Ready', saved: 'Saved', there: 'Already there', unusable: 'Cannot be used' };
const STATE_STYLE: Record<State, string> = {
  unmatched: 'bg-slate-100 text-slate-700',
  check: 'bg-amber-100 text-amber-900',
  ready: 'bg-emerald-100 text-emerald-900',
  saved: 'bg-emerald-700 text-white',
  there: 'bg-slate-100 text-slate-700',
  unusable: 'bg-rose-100 text-rose-800',
};

/**
 * Adds many product pictures in one go. Every picture is shown next to the product it will go to. A file is matched
 * by itself only when its name is exactly a product's name; otherwise the admin picks the product. A product that has
 * a picture already keeps it unless the admin ticks that one. Only pictures change: never names, prices or stock.
 */
export const BulkImages: React.FC = () => {
  const { allProducts, actor, showToast, storeProfile, categoryLabel } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const run = useRef(0); // closing the window stops pictures that are still being read
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [reading, setReading] = useState<{ done: number; of: number } | null>(null);
  const [saving, setSaving] = useState<{ done: number; of: number; key: number } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [view, setView] = useState<'all' | State>('all');
  const [leaving, setLeaving] = useState(false);

  const byId = useMemo(() => new Map(allProducts.map(p => [p.id, p])), [allProducts]);
  // The newest catalogue, for the checks made just before each picture is saved.
  const latest = useRef(allProducts);
  useEffect(() => { latest.current = allProducts; }, [allProducts]);

  const change = (key: number, updates: Partial<Row>) => setRows(prev => prev.map(r => (r.key === key ? { ...r, ...updates } : r)));

  const addFiles = async (files: File[]) => {
    if (files.length === 0 || reading || saving) return;
    setOpen(true);
    setLeaving(false);
    const mine = ++run.current;
    const room = Math.max(0, MAX_AT_ONCE - rows.length);
    const taken = files.slice(0, room);
    const said: string[] = [];
    if (files.length > taken.length) said.push(`Only ${MAX_AT_ONCE} pictures fit at once. ${files.length - taken.length} were left out: save these first, then add the rest.`);
    const seen = new Set(rows.flatMap(r => (r.image ? [r.image.fingerprint] : [])));
    const repeated: string[] = [];
    setReading({ done: 0, of: taken.length });
    for (let i = 0; i < taken.length; i++) {
      const file = taken[i];
      let row: Row = { key: nextKey.current++, file: file.name, suggestions: [] };
      try {
        const image = await prepareProductImage(file);
        if (run.current !== mine) return;
        if (seen.has(image.fingerprint)) { repeated.push(file.name); setReading({ done: i + 1, of: taken.length }); continue; }
        seen.add(image.fingerprint);
        const match = matchImageName(file.name, latest.current);
        row = { ...row, image, productId: match.exact?.id, by: match.exact ? 'name' : undefined, suggestions: match.suggestions.map(p => p.id) };
      } catch (err) {
        row.error = err instanceof Error ? err.message : 'Could not read that image.';
      }
      if (run.current !== mine) return;
      setRows(prev => [...prev, row]);
      setReading({ done: i + 1, of: taken.length });
    }
    if (repeated.length) said.push(`The same picture was chosen more than once, so the repeats were left out: ${repeated.join(', ')}.`);
    setNotes(said);
    setReading(null);
  };

  /** Everything that stops a picture from being saved, in words. */
  const questionsOf = (r: Row, all: Row[], products: Product[]): { state: State; product?: Product; clash?: Row; replacing?: boolean; alsoOn: Product[] } => {
    const product = products.find(p => p.id === r.productId);
    if (r.saved) return { state: 'saved', product, alsoOn: [] };
    if (r.error || !r.image) return { state: 'unusable', alsoOn: [] };
    if (!product) return { state: 'unmatched', alsoOn: [] };
    if (fingerprintIn(product.imageUrl) === r.image.fingerprint) return { state: 'there', product, alsoOn: [] };
    const clash = all.find(o => o.key !== r.key && !o.saved && o.image && o.productId === product.id);
    const replacing = !isPlaceholderImage(product.imageUrl);
    const alsoOn = productsWithImage(products, r.image.fingerprint, product.id);
    const ok = !clash && (!replacing || r.replaces === product.imageUrl) && (alsoOn.length === 0 || r.shareOk);
    return { state: ok ? 'ready' : 'check', product, clash, replacing, alsoOn };
  };
  // The picture being saved right now shows on its product a moment before the save is confirmed: still "Ready" here.
  const looked = rows.map(r => ({ r, q: saving?.key === r.key ? { state: 'ready' as const, product: byId.get(r.productId ?? ''), alsoOn: [] } : questionsOf(r, rows, allProducts) }));
  const count = (s: State) => looked.filter(x => x.q.state === s).length;
  const ready = count('ready');
  const waiting = count('unmatched') + count('check');
  const unsaved = ready + waiting;
  const shown = looked.filter(x => view === 'all' || x.q.state === view);
  const busy = Boolean(reading || saving);

  const close = () => {
    if (saving) return;
    if (unsaved > 0) setLeaving(true); else discard();
  };
  const discard = () => {
    run.current++;
    setOpen(false); setRows([]); setNotes([]); setView('all'); setLeaving(false); setReading(null);
  };

  const save = async () => {
    if (!actor || busy) return;
    if (!navigator.onLine) { showToast('You are offline. Connect to the internet, then save again.', 'alert'); return; }
    const going = looked.filter(x => x.q.state === 'ready').map(x => x.r);
    let done = 0;
    let stopped = 0;
    for (const r of going) {
      setSaving({ done: done + stopped, of: going.length, key: r.key });
      // Checked again now: someone else may have given the product a picture since this list was made.
      const q = questionsOf(r, rows, latest.current);
      if (q.state !== 'ready' || !q.product || !r.image) { stopped++; continue; }
      try {
        await replaceProductImage(q.product, r.image, actor);
        change(r.key, { saved: true, failed: undefined });
        done++;
      } catch (err) {
        console.error(err);
        change(r.key, { failed: describeFirebaseError(err) });
        stopped++;
      }
    }
    setSaving(null);
    setView('all');
    showToast(stopped ? `${done} ${done === 1 ? 'picture' : 'pictures'} saved, ${stopped} not saved. Each one says why.` : `${done} ${done === 1 ? 'picture' : 'pictures'} saved`, stopped ? 'alert' : undefined);
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        aria-label="Choose several product pictures"
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; addFiles(files); }}
      />
      <Btn onClick={() => setOpen(true)}><Images className="w-4 h-4" /> Add many pictures</Btn>

      {open && (
        <Modal title="Add many product pictures" onClose={close} wide>
          <div
            className="space-y-4 text-sm text-slate-700"
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}
          >
            {rows.length === 0 && !reading ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-9 text-center">
                <Images className="w-10 h-10 mx-auto text-emerald-700" strokeWidth={1.5} />
                <p className="mt-3 text-base font-bold text-slate-900">Choose the pictures to add</p>
                <p className="mt-1 text-xs text-slate-600 max-w-sm mx-auto">You check which product each picture belongs to before anything is saved. Name a file exactly like the product and it is matched for you.</p>
                <Btn tone="primary" className="mt-4" onClick={() => input.current?.click()}><Upload className="w-4 h-4" /> Choose pictures</Btn>
                <p className="mt-3 text-[11px] text-slate-500">JPG, JPEG, PNG or WEBP. Up to {MAX_AT_ONCE} at once. On a computer you can also drop them here.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {(['all', 'unmatched', 'check', 'ready', 'saved', 'there', 'unusable'] as const).filter(s => s === 'all' || count(s) > 0).map(s => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setView(s)}
                      aria-pressed={view === s}
                      className={`min-h-[36px] px-3 rounded-full text-xs font-bold border ${view === s ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                    >
                      {s === 'all' ? 'All' : STATE_LABEL[s]} ({s === 'all' ? rows.length : count(s)})
                    </button>
                  ))}
                  <Btn small className="ml-auto" disabled={busy} onClick={() => input.current?.click()}><Upload className="w-3.5 h-3.5" /> Add more</Btn>
                </div>

                {notes.map(n => <p key={n} className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950">{n}</p>)}

                <ul className="space-y-3">
                  {shown.map(({ r, q }) => (
                    <li key={r.key} className={`rounded-2xl border p-3 ${q.state === 'check' ? 'border-amber-300' : 'border-slate-200'} ${saving?.key === r.key ? 'ring-2 ring-emerald-500' : ''}`}>
                      <PictureRow
                        row={r}
                        q={q}
                        locked={Boolean(saving) || Boolean(r.saved)}
                        products={allProducts}
                        suggestions={r.suggestions.map(id => byId.get(id)).filter((p): p is Product => Boolean(p))}
                        describe={p => `${hasConfirmedPrice(p) ? formatMoney(p.price, storeProfile.currencySymbol) : 'No price yet'} · ${categoryLabel(p.category)}${p.active === false ? ' · hidden' : ''}`}
                        onPick={id => change(r.key, { productId: id, by: 'you', replaces: undefined, shareOk: undefined, failed: undefined })}
                        onClear={() => change(r.key, { productId: undefined, by: undefined, replaces: undefined, shareOk: undefined, failed: undefined })}
                        onReplace={on => change(r.key, { replaces: on ? q.product?.imageUrl : undefined })}
                        onShare={on => change(r.key, { shareOk: on })}
                        onRemove={() => setRows(prev => prev.filter(x => x.key !== r.key))}
                      />
                    </li>
                  ))}
                  {reading && (
                    <li className="rounded-2xl border border-slate-200 p-4 flex items-center justify-center gap-2 text-xs font-bold text-emerald-800" role="status">
                      <Loader2 className="w-4 h-4 animate-spin" /> Getting picture {Math.min(reading.done + 1, reading.of)} of {reading.of} ready…
                    </li>
                  )}
                </ul>

                <div className="sticky -bottom-5 -mx-5 -mb-5 px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center gap-2">
                  {leaving ? (
                    <>
                      <p className="w-full sm:w-auto sm:flex-1 text-xs font-semibold text-slate-900">{unsaved} {unsaved === 1 ? 'picture is' : 'pictures are'} not saved. Close anyway?</p>
                      <Btn onClick={() => setLeaving(false)} className="flex-1 sm:flex-none">Keep working</Btn>
                      <Btn tone="danger" onClick={discard} className="flex-1 sm:flex-none">Close without saving</Btn>
                    </>
                  ) : (
                    <>
                      <p className="w-full sm:w-auto sm:flex-1 text-xs text-slate-600" role="status">
                        {saving ? `Saving ${saving.done + 1} of ${saving.of}. Keep this page open.` : unsaved === 0 ? 'Nothing is waiting to be saved.' : waiting === 0 ? 'Only the pictures change. Prices and stock stay as they are.' : `${waiting} ${waiting === 1 ? 'picture still needs you. It is' : 'pictures still need you. They are'} not saved until you answer.`}
                      </p>
                      <Btn disabled={Boolean(saving)} onClick={close}>{unsaved ? 'Cancel' : 'Close'}</Btn>
                      <Btn tone="primary" disabled={busy || ready === 0} onClick={save} className="flex-1 sm:flex-none whitespace-nowrap">
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {saving ? 'Saving…' : ready === 0 ? 'Save pictures' : `Save ${ready} ${ready === 1 ? 'picture' : 'pictures'}`}
                      </Btn>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
};

const PictureRow: React.FC<{
  row: Row;
  q: { state: State; product?: Product; clash?: Row; replacing?: boolean; alsoOn: Product[] };
  locked: boolean;
  products: Product[];
  suggestions: Product[];
  describe: (p: Product) => string;
  onPick: (id: string) => void;
  onClear: () => void;
  onReplace: (on: boolean) => void;
  onShare: (on: boolean) => void;
  onRemove: () => void;
}> = ({ row, q, locked, products, suggestions, describe, onPick, onClear, onReplace, onShare, onRemove }) => {
  const [text, setText] = useState('');
  const [big, setBig] = useState(false);
  const found = useMemo(() => searchProducts(text, products), [text, products]);
  const { product } = q;
  const pick = (id: string) => { setText(''); onPick(id); };

  const option = (p: Product) => (
    <button key={p.id} type="button" onClick={() => pick(p.id)} className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-1.5 text-left rounded-lg hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600">
      <ProductImage src={p.imageUrl} alt="" className="w-9 h-9 shrink-0 rounded-md object-cover bg-slate-100 border border-slate-200" />
      <span className="min-w-0">
        <span className="block text-xs font-bold text-slate-900 break-words">{p.name}</span>
        <span className="block text-[11px] text-slate-500">{describe(p)}</span>
      </span>
    </button>
  );

  return (
    <div className={big ? 'space-y-2' : 'grid grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[128px_minmax(0,1fr)] gap-x-3 gap-y-2'}>
      {row.image ? (
        <button type="button" onClick={() => setBig(!big)} aria-label={big ? 'Show the picture smaller' : 'Show the picture bigger'} className={`self-start rounded-xl overflow-hidden border border-slate-200 bg-white ${big ? 'w-full' : 'w-24 h-20 sm:w-32 sm:h-28 sm:row-span-2'}`}>
          <img src={row.image.dataUrl} alt={`Picture from ${row.file}`} className={`w-full object-contain ${big ? 'max-h-[50vh]' : 'h-full'}`} />
        </button>
      ) : (
        <div className="w-24 h-20 sm:w-32 sm:h-28 sm:row-span-2 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center"><AlertTriangle className="w-6 h-6 text-rose-600" /></div>
      )}

        <div className="min-w-0 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${STATE_STYLE[q.state]}`}>{STATE_LABEL[q.state]}</span>
            <p className="mt-1 text-[11px] text-slate-500 break-all">{row.file}</p>
          </div>
          {!locked && (
            <button type="button" onClick={onRemove} aria-label={`Leave out ${row.file}`} title="Leave this picture out" className="shrink-0 w-10 h-10 -mt-1.5 -mr-1.5 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

      <div className={`min-w-0 space-y-2 ${big ? '' : 'col-span-2 sm:col-span-1 sm:col-start-2'}`}>

        {row.error && <p className="text-xs text-rose-700 font-semibold">{row.error}</p>}
        {row.failed && <p role="alert" className="text-xs text-rose-700 font-semibold">Not saved: {row.failed}</p>}

        {!row.error && product && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
            {row.saved ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" /> : <Check className="w-4 h-4 shrink-0 text-emerald-700" />}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900 break-words">{product.name}</p>
              <p className="text-[11px] text-slate-500">{describe(product)}{row.by === 'name' && !row.saved ? ' · matched by file name' : ''}</p>
            </div>
            {!locked && <button type="button" onClick={onClear} className="shrink-0 min-h-[36px] px-2 text-xs font-bold text-emerald-800 hover:underline">Change</button>}
          </div>
        )}

        {!row.error && !product && !locked && (
          <div className="space-y-1.5">
            {suggestions.length > 0 && !text && (
              <div>
                <p className="text-[11px] font-semibold text-slate-600">Could it be one of these? Tap the right one.</p>
                <div className="mt-1 rounded-xl border border-slate-200 p-1">{suggestions.map(option)}</div>
              </div>
            )}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="Type the product name"
                aria-label={`Product for ${row.file}`}
                className="w-full min-h-[44px] pl-9 pr-9 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              />
              {text && <button type="button" onClick={() => setText('')} aria-label="Clear" className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-500"><X className="w-4 h-4" /></button>}
            </div>
            {text.trim() && (
              <div className="rounded-xl border border-slate-200 p-1 max-h-60 overflow-y-auto">
                {found.length ? found.map(option) : <p className="px-3 py-3 text-xs text-slate-500">No product has that name.</p>}
              </div>
            )}
          </div>
        )}

        {q.clash && <p className="text-xs text-amber-900 font-semibold">“{q.clash.file}” is also set for this product. Change one of them or leave one out.</p>}
        {q.state === 'there' && <p className="text-xs text-slate-600">This product already shows this picture, so there is nothing to save.</p>}
        {q.replacing && product && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 flex gap-3 items-center">
            <ProductImage src={product.imageUrl} alt={`The picture ${product.name} has now`} className="w-16 h-14 shrink-0 rounded-lg object-cover bg-white border border-amber-200" />
            <div className="min-w-0 text-xs text-amber-950">
              <p>This product already has this picture.</p>
              <label className="mt-1 min-h-[32px] flex items-center gap-2 font-bold cursor-pointer">
                <input type="checkbox" disabled={locked} checked={row.replaces === product.imageUrl} onChange={e => onReplace(e.target.checked)} className="w-4 h-4 accent-emerald-700" />
                Replace it with the new one
              </label>
            </div>
          </div>
        )}
        {q.alsoOn.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
            <p>The same picture is already on {q.alsoOn.slice(0, 3).map(p => p.name).join(', ')}.</p>
            <label className="mt-1 min-h-[32px] flex items-center gap-2 font-bold cursor-pointer">
              <input type="checkbox" disabled={locked} checked={Boolean(row.shareOk)} onChange={e => onShare(e.target.checked)} className="w-4 h-4 accent-emerald-700" />
              It is right for this product too
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
