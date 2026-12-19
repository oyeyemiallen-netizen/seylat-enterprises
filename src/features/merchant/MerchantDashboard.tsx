import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Product, Order, OrderStatus } from '../../types';
import { ProductEditorModal } from './ProductEditorModal';
import { 
  Package, 
  Bike, 
  DollarSign, 
  Plus, 
  Edit3, 
  Trash2, 
  Clock, 
  CheckCircle, 
  MapPin, 
  Phone, 
  Power,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  AlertTriangle,
  Layers,
  Search,
  ArrowUpRight
} from 'lucide-react';
import { ProductImage } from '../../components/ProductImage';
import { wholesaleUnitOf } from '../../utils/wholesaleUnits';

export const MerchantDashboard: React.FC = () => {
  const { 
    products, 
    orders, 
    updateOrderStatus, 
    deleteProduct, 
    toggleProductStock, 
    adjustProductStock,
    setProductStock,
    storeProfile,
    updateStoreProfile,
    setActiveTab,
    setActiveOrderId,
    isAddInventoryOpen,
    setIsAddInventoryOpen
  } = useApp();

  const [activeSection, setActiveSection] = useState<'inventory' | 'orders'>('inventory');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'active' | 'delivered'>('all');
  const [inventorySearch, setInventorySearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  // Sync external add inventory trigger
  useEffect(() => {
    if (isAddInventoryOpen) {
      setEditingProduct(null);
      setIsEditorOpen(true);
      setIsAddInventoryOpen(false);
    }
  }, [isAddInventoryOpen, setIsAddInventoryOpen]);

  // Metrics
  const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);
  const activeOrders = orders.filter(o => o.status !== 'delivered');
  const inStockCount = products.filter(p => p.inStock && p.stockCount > 0).length;
  const lowStockCount = products.filter(p => p.stockCount > 0 && p.stockCount <= 5).length;
  const outOfStockCount = products.filter(p => !p.inStock || p.stockCount === 0).length;
  const totalStockUnits = products.reduce((acc, p) => acc + (p.stockCount || 0), 0);

  const filteredOrders = orders.filter(o => {
    if (orderStatusFilter === 'active') return o.status !== 'delivered';
    if (orderStatusFilter === 'delivered') return o.status === 'delivered';
    return true;
  });

  const filteredInventory = products.filter(p => {
    if (!inventorySearch.trim()) return true;
    const q = inventorySearch.toLowerCase();
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const getNextStatusAction = (currentStatus: OrderStatus): { label: string; nextStatus: OrderStatus } | null => {
    switch (currentStatus) {
      case 'pending':
        return { label: 'Accept Order', nextStatus: 'confirmed' };
      case 'confirmed':
        return { label: 'Start Packing Goods', nextStatus: 'preparing' };
      case 'preparing':
        return { label: 'Dispatch to Courier', nextStatus: 'dispatched' };
      case 'dispatched':
        return { label: 'Courier Approaching', nextStatus: 'near_doorstep' };
      case 'near_doorstep':
        return { label: 'Mark Delivered', nextStatus: 'delivered' };
      default:
        return null;
    }
  };

  return (
    <div className="min-h-full bg-slate-50 pb-16">
      {/* Merchant Top Bar */}
      <section className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display">
                Seller Command Center
              </h1>
              <span className="text-xs text-emerald-800 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                {storeProfile.name}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage inventory quantities, add new goods, and track live order fulfillment.
            </p>
          </div>

          {/* Quick Header Actions: Store Open Toggle & Add Inventory Button */}
          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              onClick={() => {
                setEditingProduct(null);
                setIsEditorOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-emerald-900/15 active:scale-95"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Add Inventory</span>
            </button>

            <button
              onClick={() => updateStoreProfile({ isOpen: !storeProfile.isOpen })}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                storeProfile.isOpen
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                  : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{storeProfile.isOpen ? 'Store Active' : 'Store Paused'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Merchant KPI Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Total Inventory</span>
              <Layers className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
              {totalStockUnits} <span className="text-xs font-normal text-slate-400">units</span>
            </p>
            <span className="text-[11px] text-emerald-700 font-medium">
              across {products.length} listed goods
            </span>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Stock Status</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                {inStockCount}
              </span>
              <span className="text-xs text-slate-500 font-medium">healthy</span>
            </div>
            <span className="text-[11px] text-slate-500 font-medium">
              {lowStockCount > 0 && <span className="text-amber-700 font-bold">{lowStockCount} low stock · </span>}
              {outOfStockCount > 0 && <span className="text-rose-600 font-bold">{outOfStockCount} sold out</span>}
              {lowStockCount === 0 && outOfStockCount === 0 && 'All items well supplied'}
            </span>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Active Deliveries</span>
              <Bike className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
              {activeOrders.length}
            </p>
            <span className="text-[11px] text-emerald-700 font-medium">
              Live in dispatch pipeline
            </span>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Gross Revenue</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
              {storeProfile.currencySymbol}{totalRevenue.toLocaleString()}
            </p>
            <span className="text-[11px] text-emerald-700 font-medium">
              {orders.length} orders fulfilled
            </span>
          </div>
        </div>

        {/* Section Tabs (Inventory vs Orders) */}
        <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveSection('inventory')}
              className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all ${
                activeSection === 'inventory'
                  ? 'bg-emerald-800 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              <span>Inventory & Goods Catalog ({products.length})</span>
            </button>

            <button
              onClick={() => setActiveSection('orders')}
              className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all ${
                activeSection === 'orders'
                  ? 'bg-emerald-800 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              <span>Incoming Orders ({orders.length})</span>
            </button>
          </div>

          {activeSection === 'inventory' && (
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={inventorySearch}
                  onChange={e => setInventorySearch(e.target.value)}
                  placeholder="Filter inventory items..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none w-48 sm:w-56"
                />
              </div>

              <button
                onClick={() => {
                  setEditingProduct(null);
                  setIsEditorOpen(true);
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm active:scale-95 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Add Good</span>
              </button>
            </div>
          )}
        </div>

        {/* SECTION 1: INVENTORY & GOODS CATALOG */}
        {activeSection === 'inventory' && (
          <div className="mt-6 space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredInventory.map(product => {
                const isOutOfStock = !product.inStock || product.stockCount === 0;
                const isLowStock = !isOutOfStock && product.stockCount <= 5;

                return (
                  <div
                    key={product.id}
                    className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm flex flex-col justify-between hover:border-emerald-300 transition-colors"
                  >
                    <div>
                      {/* Product header & picture */}
                      <div className="flex gap-3 items-start">
                        <ProductImage
                          src={product.imageUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-xl object-cover bg-slate-100 shrink-0 border border-slate-200"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="capitalize">{product.category.replace('-', ' ')}</span>
                            <span>·</span>
                            <span>Per {wholesaleUnitOf(product).toLowerCase()}</span>
                          </div>
                          <h4 className="font-bold text-slate-900 text-sm truncate mt-0.5">
                            {product.name}
                          </h4>
                          <div className="flex items-baseline gap-2 mt-1">
                            <span className="text-base font-extrabold text-slate-900 tabular-nums">
                              {storeProfile.currencySymbol}{product.price.toLocaleString()}
                            </span>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-md tabular-nums ${
                              isOutOfStock
                                ? 'bg-rose-100 text-rose-800'
                                : isLowStock
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {isOutOfStock ? '0 in stock' : `${product.stockCount} in stock`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-slate-500 line-clamp-2 mt-2.5 leading-relaxed">
                        {product.description}
                      </p>

                      {/* Stock Quantity Adjuster (Fast Restock) */}
                      <div className="mt-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/70">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1.5">
                          <span>Quick Restock Inventory:</span>
                          <span className="tabular-nums text-emerald-800">{product.stockCount} units</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => adjustProductStock(product.id, -1)}
                            disabled={product.stockCount <= 0}
                            title="Remove 1 unit"
                            className="min-h-[30px] px-2 text-xs font-bold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            -1
                          </button>
                          <button
                            onClick={() => adjustProductStock(product.id, 1)}
                            title="Add 1 unit"
                            className="min-h-[30px] px-2 text-xs font-bold rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                          >
                            +1
                          </button>
                          <button
                            onClick={() => adjustProductStock(product.id, 5)}
                            title="Add 5 units"
                            className="min-h-[30px] px-2 text-xs font-bold rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                          >
                            +5
                          </button>
                          <button
                            onClick={() => adjustProductStock(product.id, 10)}
                            title="Add 10 units"
                            className="min-h-[30px] px-2 text-xs font-bold rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-extrabold"
                          >
                            +10
                          </button>

                          <button
                            onClick={() => {
                              const input = window.prompt(`Enter exact inventory count for "${product.name}":`, product.stockCount.toString());
                              if (input !== null) {
                                const parsed = parseInt(input);
                                if (!isNaN(parsed)) setProductStock(product.id, parsed);
                              }
                            }}
                            className="ml-auto text-[11px] text-slate-500 hover:text-emerald-700 underline font-medium"
                          >
                            Set count
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Stock toggle & action controls */}
                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        onClick={() => toggleProductStock(product.id)}
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors ${
                          product.inStock && product.stockCount > 0
                            ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                        }`}
                      >
                        {product.inStock && product.stockCount > 0 ? '● In Stock' : '○ Out of Stock'}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingProduct(product);
                            setIsEditorOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-900 hover:bg-emerald-50 transition-colors flex items-center gap-1 text-xs font-semibold"
                          title="Edit full product details"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          onClick={() => deleteProduct(product.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete from catalog"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredInventory.length === 0 && (
              <div className="py-12 text-center bg-white rounded-2xl border border-dashed border-slate-200 p-8">
                <Package className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-800">No goods match your search</p>
                <button
                  onClick={() => {
                    setEditingProduct(null);
                    setIsEditorOpen(true);
                  }}
                  className="mt-3 px-4 py-2 bg-emerald-700 text-white text-xs font-bold rounded-xl"
                >
                  + Add New Good
                </button>
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: INCOMING ORDERS */}
        {activeSection === 'orders' && (
          <div className="mt-6 space-y-4">
            {/* Filter Pills */}
            <div className="flex items-center gap-2">
              {[
                { id: 'all', label: 'All Orders' },
                { id: 'active', label: 'Active Pipeline' },
                { id: 'delivered', label: 'Completed' },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setOrderStatusFilter(f.id as any)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                    orderStatusFilter === f.id
                      ? 'bg-emerald-800 text-white font-bold'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredOrders.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-200">
                <p className="text-xs text-slate-500">No orders in this view.</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {filteredOrders.map(order => {
                  const nextAction = getNextStatusAction(order.status);
                  return (
                    <div
                      key={order.id}
                      className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-sm flex flex-col justify-between"
                    >
                      <div>
                        {/* Order Header */}
                        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-sm text-slate-900 font-mono">
                                {order.orderNumber}
                              </span>
                              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md capitalize ${
                                order.status === 'delivered'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-emerald-100 text-emerald-900'
                              }`}>
                                {order.status.replace('_', ' ')}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 mt-0.5 block">
                              Placed {order.createdAt} · Paid via {order.paymentMethod.replace('_', ' ')}
                            </span>
                          </div>

                          <span className="text-base font-extrabold text-slate-900 tabular-nums">
                            {storeProfile.currencySymbol}{order.total.toLocaleString()}
                          </span>
                        </div>

                        {/* Customer & Destination */}
                        <div className="py-3 text-xs space-y-1 text-slate-600 border-b border-slate-100">
                          <p className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{order.deliveryAddress.fullName}</span>
                            <span className="text-slate-400 font-normal">·</span>
                            <a href={`tel:${order.deliveryAddress.phone}`} className="text-slate-500 hover:text-slate-900 flex items-center gap-1">
                              <Phone className="w-3 h-3" />
                              <span>{order.deliveryAddress.phone}</span>
                            </a>
                          </p>
                          <p className="flex items-center gap-1 text-slate-500">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">
                              {order.deliveryAddress.street}, {order.deliveryAddress.city}
                            </span>
                          </p>
                          {order.deliveryAddress.deliveryNotes && (
                            <p className="text-[11px] text-emerald-900 bg-emerald-50/80 p-1.5 rounded-md italic">
                              "{order.deliveryAddress.deliveryNotes}"
                            </p>
                          )}
                        </div>

                        {/* Items ordered */}
                        <div className="py-3 space-y-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                            Goods to Pack ({order.items.length})
                          </span>
                          {order.items.map(item => (
                            <div key={item.product.id} className="flex justify-between text-xs">
                              <span className="text-slate-800">
                                <strong className="tabular-nums font-bold mr-1.5">{item.quantity}×</strong>
                                {item.product.name}
                              </span>
                              <span className="tabular-nums text-slate-500 font-medium">
                                ${(item.product.price * item.quantity).toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Merchant Action Footer */}
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          onClick={() => {
                            setActiveOrderId(order.id);
                            setActiveTab('tracking');
                          }}
                          className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2"
                        >
                          View Live Map Tracker
                        </button>

                        {nextAction ? (
                          <button
                            onClick={() => updateOrderStatus(order.id, nextAction.nextStatus)}
                            className="min-h-[40px] px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl transition-all active:scale-95 shadow-sm"
                          >
                            {nextAction.label} →
                          </button>
                        ) : (
                          <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                            <CheckCircle className="w-4 h-4" />
                            Delivered
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Product Editor Modal */}
      {isEditorOpen && (
        <ProductEditorModal
          productToEdit={editingProduct}
          onClose={() => {
            setIsEditorOpen(false);
            setEditingProduct(null);
          }}
        />
      )}
    </div>
  );
};
