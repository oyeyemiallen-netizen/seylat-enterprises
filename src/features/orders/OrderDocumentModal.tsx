import React, { useMemo } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Order } from '../../types';
import { buildOrderDocument, downloadOrderDocument, invoiceNumber, OrderDocumentKind, printOrderDocument } from './orderDocument';

/** Shows an order's invoice or official receipt, with Save as PDF and Download. */
export const OrderDocumentModal: React.FC<{ order: Order; kind: OrderDocumentKind; onClose: () => void }> = ({ order, kind, onClose }) => {
  const { storeProfile } = useApp();
  const html = useMemo(() => {
    try { return buildOrderDocument(order, kind, storeProfile); } catch (e) { return null; }
  }, [order, kind, storeProfile]);
  const docNo = kind === 'invoice' ? invoiceNumber(order) : order.receiptNumber ?? '';
  const label = kind === 'invoice' ? 'Invoice' : 'Receipt';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`${label} ${docNo}`}>
      <div className="w-full max-w-3xl h-[94vh] bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-emerald-900/10">
        <div className="px-4 py-3 bg-gradient-to-r from-emerald-900 to-emerald-950 text-white flex items-center gap-2">
          <p className="flex-1 text-sm font-bold">{label} <span className="font-mono text-amber-200">{docNo}</span></p>
          {html && (
            <>
              <button onClick={() => printOrderDocument(html)} className="min-h-[40px] px-3 rounded-xl bg-amber-400 text-emerald-950 text-xs font-extrabold flex items-center gap-1.5 hover:bg-amber-300">
                <Printer className="w-4 h-4" /> Save as PDF / Print
              </button>
              <button onClick={() => downloadOrderDocument(html, `${docNo}.html`)} className="min-h-[40px] px-3 rounded-xl bg-white/10 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-white/20" title="Download a copy that opens in any browser">
                <Download className="w-4 h-4" /> <span className="hidden sm:inline">Download</span>
              </button>
            </>
          )}
          <button onClick={onClose} aria-label="Close" className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-emerald-200 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        {html ? (
          <iframe title={`${label} ${docNo}`} srcDoc={html} className="flex-1 w-full bg-slate-100" />
        ) : (
          <p className="p-6 text-sm text-slate-600">
            {kind === 'receipt' ? 'The official receipt is issued after SEYLAT staff confirm your payment.' : 'Your invoice will be ready once SEYLAT adds the transportation cost.'}
          </p>
        )}
      </div>
    </div>
  );
};
