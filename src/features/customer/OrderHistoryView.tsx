import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Order } from '../../types';
import { itemLabel, lineValue } from '../../utils/purchaseOptions';
import { formatDateTime, isOrderOpen, ORDER_STATUS_LABELS, ORDER_STATUS_STYLES, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '../../utils/format';
import { ItemImage } from '../../components/ItemImage';
import { OrderDocumentModal } from '../orders/OrderDocumentModal';
import { canShowInvoice, canShowReceipt, OrderDocumentKind } from '../orders/orderDocument';
import { 
  Package, 
  Bike, 
  Receipt, 
  RotateCcw,
} from 'lucide-react';

interface OrderHistoryViewProps {
  onCloseDrawer?: () => void;
}

export const OrderHistoryView: React.FC<OrderHistoryViewProps> = ({ onCloseDrawer }) => {
  const { 
    orders, 
    currentUser, 
    storeProfile, 
    setActiveOrderId, 
    setActiveTab, 
    addToCart,
    showToast,
    ordersLoaded,
    products,
  } = useApp();

  const [openDoc, setOpenDoc] = useState<{ order: Order; kind: OrderDocumentKind } | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');

  // Firestore only ever sends a customer their own orders; this filter is a second guard.
  const userOrders = currentUser ? orders.filter(o => o.customerId === currentUser.id) : [];

  const filteredOrders = userOrders.filter(order => {
    if (statusFilter === 'active') return isOrderOpen(order);
    if (statusFilter === 'completed') return order.status === 'delivered';
    if (statusFilter === 'cancelled') return order.status === 'cancelled';
    return true;
  });

  const handleReorder = (order: Order) => {
    // Reordering uses today's catalogue prices and stock, not the old order's.
    let added = 0;
    order.items.forEach(item => {
      const live = products.find(p => p.id === item.product.id);
      if (live && addToCart(live, item.quantity)) added++;
    });
    if (added < order.items.length) showToast('Some items from that order could not be added', 'info');
    else showToast(`Items from ${order.orderNumber} added to your cart at today's prices`);
    if (onCloseDrawer) onCloseDrawer();
  };

  const handleTrack = (orderId: string) => {
    setActiveOrderId(orderId);
    setActiveTab('tracking');
    if (onCloseDrawer) onCloseDrawer();
  };

  return (
    <div className="space-y-4">
      {/* Header & Status Filter Pills */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            My Orders ({userOrders.length})
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
          {[
            { id: 'all', label: `All (${userOrders.length})` },
            { id: 'active', label: 'Current' },
            { id: 'completed', label: 'Delivered' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id as typeof statusFilter)}
              className={`px-3 py-2 font-semibold rounded-lg whitespace-nowrap transition-all ${
                statusFilter === f.id
                  ? 'bg-emerald-800 text-white font-bold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      {!ordersLoaded ? (
        <p className="text-xs text-slate-500 text-center py-6">Loading your orders…</p>
      ) : filteredOrders.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-xs font-bold text-slate-700">No orders match this filter</p>
          <p className="text-[11px] text-slate-500">
            {userOrders.length === 0 
              ? 'Your orders will appear here once you place one.'
              : 'Try selecting another status tab above.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map(order => {
            const isDelivered = order.status === 'delivered';
            const isRejected = order.status === 'cancelled';

            return (
              <div
                key={order.id}
                className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-sm space-y-3 hover:border-emerald-300 transition-colors"
              >
                {/* Order Top Bar */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-extrabold text-slate-900 font-mono text-sm">
                        {order.orderNumber}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">{formatDateTime(order.createdAt)}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {order.items.length} {order.items.length === 1 ? 'item' : 'items'} · {order.deliveryAddress.street}
                    </p>
                  </div>

                  {/* Status Badge */}
                  <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ring-1 shrink-0 ${ORDER_STATUS_STYLES[order.status]}`}>
                    {ORDER_STATUS_LABELS[order.status]}
                  </span>
                </div>

                {/* Items preview */}
                <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 text-xs text-slate-600 space-y-1">
                  {order.items.map((item, i) => (
                    <div key={i} className="flex items-center gap-2 text-[11px]">
                      <ItemImage product={item.product} className="w-9 h-9" />
                      <span className="flex-1 min-w-0 truncate font-medium">
                        {itemLabel(item)}
                      </span>
                      <span className="tabular-nums font-semibold text-slate-700 shrink-0">
                        {storeProfile.currencySymbol}{lineValue(item).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Rejection Note */}
                {isRejected && order.cancellationReason && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 p-2 rounded-lg italic">
                    Reason: {order.cancellationReason}
                  </p>
                )}
                <p className="text-[11px] text-slate-500">
                  {PAYMENT_METHOD_LABELS[order.paymentMethod]} · {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                  {isDelivered && order.deliveredAt ? ` · Delivered ${formatDateTime(order.deliveredAt)}` : ''}
                </p>

                {/* Order Footer & Actions */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Total</span>
                    <span className="text-sm font-extrabold text-slate-950 tabular-nums">
                      {storeProfile.currencySymbol}{order.total.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Invoice (once the transport cost is set) or official receipt (only after payment is confirmed) */}
                    {(canShowReceipt(order) || canShowInvoice(order)) && (
                      <button
                        onClick={() => setOpenDoc({ order, kind: canShowReceipt(order) ? 'receipt' : 'invoice' })}
                        className="px-3 min-h-[36px] rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors"
                        title={canShowReceipt(order) ? 'View official receipt' : 'View invoice'}
                      >
                        <Receipt className="w-3.5 h-3.5 text-slate-500" />
                        <span>{canShowReceipt(order) ? 'Receipt' : 'Invoice'}</span>
                      </button>
                    )}

                    {/* Live Tracking */}
                    {!isRejected && (
                      <button
                        onClick={() => handleTrack(order.id)}
                        className="px-3 min-h-[36px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 transition-all shadow-sm"
                      >
                        <Bike className="w-3.5 h-3.5" />
                        <span>{isDelivered ? 'Details' : 'Track'}</span>
                      </button>
                    )}

                    {/* Reorder items */}
                    <button
                      onClick={() => handleReorder(order)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:text-emerald-900 hover:bg-emerald-50 transition-colors"
                      title="Order these items again"
                      aria-label="Order these items again"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {openDoc && <OrderDocumentModal order={openDoc.order} kind={openDoc.kind} onClose={() => setOpenDoc(null)} />}
    </div>
  );
};
