import React, { useRef, useState } from 'react';
import { Camera, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { Product } from '../../../types';
import {
  ACCEPT_ATTRIBUTE, isPlaceholderImage, prepareProductImage, PreparedImage, removeProductImage, replaceProductImage, sameImageNote,
} from '../../../services/productImages';
import { ProductImage } from '../../../components/ProductImage';
import { Btn, Modal } from './ui';

/**
 * The product's picture in the product list. Staff with product access tap it to upload, replace or remove the
 * photo straight away, with a preview first. Only the image changes: name, price, stock and category stay as they are.
 */
export const ProductImageQuickEdit: React.FC<{ product: Product; canEdit: boolean }> = ({ product, canEdit }) => {
  const { actor, runAction, allProducts } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PreparedImage | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasImage = !isPlaceholderImage(product.imageUrl);
  const same = pending && sameImageNote(allProducts, pending, product.id);

  const thumb = <ProductImage src={product.imageUrl} alt="" className="w-12 h-12 rounded-xl object-cover bg-slate-100" />;
  if (!canEdit) return <div className="shrink-0">{thumb}</div>;

  const close = () => { if (busy) return; setOpen(false); setPending(null); setError(null); };
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setOpen(true);
    setError(null);
    setPreparing(true);
    prepareProductImage(file).then(setPending).catch(err => setError(err.message)).finally(() => setPreparing(false));
  };
  const save = async () => {
    if (!actor || !pending) return;
    setBusy(true);
    const ok = await runAction(() => replaceProductImage(product, pending, actor).then(() => true), `Image saved for ${product.name}`);
    setBusy(false);
    if (ok) { setOpen(false); setPending(null); }
  };
  const remove = async () => {
    if (!actor) return;
    setBusy(true);
    const ok = await runAction(() => removeProductImage(product, actor).then(() => true), `Image removed from ${product.name}`);
    setBusy(false);
    if (ok) setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => (hasImage ? setOpen(true) : input.current?.click())}
        className="relative shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        aria-label={hasImage ? `Change image of ${product.name}` : `Upload image for ${product.name}`}
        title={hasImage ? 'Change image' : 'Upload image'}
      >
        {thumb}
        <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center border-2 border-white ${hasImage ? 'bg-slate-700' : 'bg-emerald-600'}`}>
          <Camera className="w-2.5 h-2.5 text-white" />
        </span>
      </button>
      <input ref={input} type="file" accept={ACCEPT_ATTRIBUTE} onChange={pick} className="hidden" aria-label={`Choose image for ${product.name}`} />

      {open && (
        <Modal title={`Product image · ${product.name}`} onClose={close}>
          <div className="space-y-3 text-xs">
            <div className="relative aspect-square max-w-[280px] mx-auto rounded-2xl overflow-hidden border border-slate-200 bg-white">
              {pending ? (
                <img src={pending.dataUrl} alt="New image preview" className="w-full h-full object-contain bg-white" />
              ) : (
                <ProductImage src={product.imageUrl} eager alt="Current image" className="w-full h-full object-cover" />
              )}
              {preparing && <div className="absolute inset-0 bg-white/80 flex items-center justify-center gap-1.5 font-bold text-emerald-800"><Loader2 className="w-4 h-4 animate-spin" /> Optimising…</div>}
              {pending && <span className="absolute top-2 left-2 text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">Preview, not saved yet</span>}
            </div>
            {pending && <p className="text-center text-slate-500">Compressed to {Math.round(pending.bytes / 1024)} KB · {pending.width}×{pending.height}</p>}
            {same && <p className="text-center text-amber-900 font-semibold">{same.text}</p>}
            {error && <p role="alert" className="text-rose-600 font-semibold text-center">{error}</p>}
            <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
              {pending ? (
                <>
                  <Btn tone="ghost" disabled={busy} onClick={() => setPending(null)}>Cancel</Btn>
                  <Btn tone="ghost" disabled={busy || preparing} onClick={() => input.current?.click()}><RefreshCw className="w-4 h-4" /> Choose another</Btn>
                  <Btn tone="primary" disabled={busy || preparing || Boolean(same?.onThis)} onClick={save}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Save image</Btn>
                </>
              ) : (
                <>
                  {hasImage && <Btn tone="danger" disabled={busy || preparing} onClick={remove}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Remove image</Btn>}
                  <Btn tone="primary" disabled={busy || preparing} onClick={() => input.current?.click()}>{hasImage ? <RefreshCw className="w-4 h-4" /> : <Upload className="w-4 h-4" />} {hasImage ? 'Replace image' : 'Upload Product Image'}</Btn>
                </>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
