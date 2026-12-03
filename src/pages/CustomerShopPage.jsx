import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Printer, QrCode, ShoppingBag, Package, AlertCircle, CheckCircle2, Clock
} from 'lucide-react';
import { api, ensureRealtimeSocket, getCachedShop } from '../utils/api';
import BlinkitUploadFlow from '../components/customer/BlinkitUploadFlow';
import OrderTracker from '../components/customer/OrderTracker';
import QrScannerModal from '../components/customer/QrScannerModal';

export default function CustomerShopPage() {
  const { shopId = 'sms-printing-591315' } = useParams();
  const navigate = useNavigate();

  const initialShop = getCachedShop(shopId);
  const [shop, setShop] = useState(initialShop);
  const [loading, setLoading] = useState(!initialShop);
  const [error, setError] = useState('');

  const [viewStep, setViewStep] = useState('configure'); // 'configure' | 'tracker' | 'my_orders' | 'other_products'
  const [activeOrder, setActiveOrder] = useState(null);
  const [myOrders, setMyOrders] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const activeOrderRevRef = useRef('');

  const storageKey = `printview_orders_${shopId}`;

  const loadShop = useCallback(async () => {
    if (!getCachedShop(shopId)) setLoading(true);
    setError('');
    try {
      const { shop: loaded } = await api.getShop(shopId);
      setShop(loaded);
    } catch (err) {
      if (!getCachedShop(shopId)) {
        setError(err.message || 'Shop not found');
      }
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  const loadSavedOrders = useCallback(async () => {
    try {
      const savedIds = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(savedIds) || savedIds.length === 0) {
        setMyOrders([]);
        return;
      }
      const results = await Promise.all(
        savedIds.slice(0, 8).map(id => api.getOrder(id).then(r => r.order).catch(() => null))
      );
      setMyOrders(results.filter(Boolean));
    } catch {
      setMyOrders([]);
    }
  }, [storageKey]);

  useEffect(() => {
    loadShop();
    loadSavedOrders();
  }, [loadShop, loadSavedOrders]);

  // Real-time Socket.io (local) + Fast Conditional ?sinceRev= Polling (Vercel)
  useEffect(() => {
    let disposed = false;
    let connectedSocket = null;
    let pollTimer = null;

    const handleShopUpdated = (updatedShop) => {
      if (updatedShop?.id === shopId) {
        setShop(updatedShop);
      }
    };

    const handleOrderUpdated = (updatedOrder) => {
      if (activeOrder?.id === updatedOrder.id) {
        setActiveOrder(updatedOrder);
      }
      setMyOrders(prev => prev.map(o => (o.id === updatedOrder.id ? updatedOrder : o)));
    };

    ensureRealtimeSocket().then((sock) => {
      if (disposed || !sock) return;
      connectedSocket = sock;
      sock.emit('join:shop', shopId);
      if (activeOrder?.id) sock.emit('join:order', activeOrder.id);
      sock.on('shop:updated', handleShopUpdated);
      sock.on('order:updated', handleOrderUpdated);
    });

    const syncActiveOrder = () => {
      if (document.visibilityState === 'hidden' || !activeOrder?.id || activeOrder.status === 'completed') return;
      api.getOrder(activeOrder.id, activeOrderRevRef.current)
        .then((res) => {
          if (res?.rev) activeOrderRevRef.current = res.rev;
          if (!res?.unchanged && res?.order) setActiveOrder(res.order);
          if (res?.shop) setShop(res.shop);
        })
        .catch(() => {});
    };

    if (activeOrder?.id && activeOrder.status !== 'completed') {
      pollTimer = setInterval(syncActiveOrder, 1500);
      document.addEventListener('visibilitychange', syncActiveOrder);
    }

    return () => {
      disposed = true;
      if (connectedSocket) {
        connectedSocket.off('shop:updated', handleShopUpdated);
        connectedSocket.off('order:updated', handleOrderUpdated);
      }
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', syncActiveOrder);
    };
  }, [shopId, activeOrder?.id, activeOrder?.status]);

  const handleSubmitOrder = async (payload) => {
    setIsSubmitting(true);
    try {
      const { order } = await api.createOrder(shopId, payload);
      const prevIds = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const nextIds = [order.id, ...prevIds.filter(id => id !== order.id)].slice(0, 10);
      localStorage.setItem(storageKey, JSON.stringify(nextIds));

      setActiveOrder(order);
      setMyOrders(prev => [order, ...prev.filter(o => o.id !== order.id)]);
      setViewStep('tracker');
    } catch (err) {
      alert(`Failed to send file: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-600">Connecting to Print Shop...</p>
        </div>
      </div>
    );
  }

  if (error || !shop) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="text-lg font-extrabold text-slate-900">Print Shop Not Found</h2>
          <p className="text-xs text-slate-500">
            Could not find shop code <span className="font-mono font-bold">{shopId}</span>.
          </p>
          <button
            type="button"
            onClick={() => navigate('/share')}
            className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-slate-950 font-bold text-sm"
          >
            Open SMS Printing Service
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Clean Blinkit/Fintech Header */}
      <header className="bg-[#1E293B] text-white sticky top-0 z-30 border-b border-slate-700/80 shadow-sm">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F59E0B] text-slate-950">
                Instant Print Share
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  shop.printer_online
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    shop.printer_online ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                  }`}
                />
                {shop.printer_online ? 'Printer Online' : 'Printer Offline'}
              </span>
            </div>
            <h1 className="text-base font-extrabold truncate mt-1">{shop.name}</h1>
            <p className="text-[11px] text-slate-400 truncate">{shop.address}</p>
          </div>
        </div>
      </header>

      {/* Main Mobile Container */}
      <main className="flex-1 max-w-md w-full mx-auto px-4 pt-4 pb-24">
        {viewStep === 'configure' && (
          <BlinkitUploadFlow
            shop={shop}
            onSubmitOrder={handleSubmitOrder}
            isSubmitting={isSubmitting}
          />
        )}

        {viewStep === 'tracker' && (
          <OrderTracker
            order={activeOrder}
            shop={shop}
            onNewOrder={() => {
              setViewStep('configure');
            }}
          />
        )}

        {viewStep === 'my_orders' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">My Shared Prints</h2>
              <button
                type="button"
                onClick={() => setViewStep('configure')}
                className="text-xs font-bold text-amber-700 hover:underline"
              >
                + Share New File
              </button>
            </div>

            {myOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700">No active files on this device</p>
                <p className="text-xs text-slate-500">
                  Shared files auto-expire after printing or 2 hours for your privacy.
                </p>
                <button
                  type="button"
                  onClick={() => setViewStep('configure')}
                  className="mt-2 px-4 py-2 rounded-xl bg-[#F59E0B] text-slate-950 text-xs font-extrabold"
                >
                  Upload Document or ID
                </button>
              </div>
            ) : (
              myOrders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => {
                    setActiveOrder(ord);
                    setViewStep('tracker');
                  }}
                  className="w-full bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-3.5 text-left flex items-center justify-between gap-3 shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#1E293B] text-[#F59E0B] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[9px] text-slate-300 uppercase">Token</span>
                      <span className="text-sm font-black font-mono">{ord.token}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{ord.id_doc_label}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {ord.id} • {ord.copies} {ord.copies === 1 ? 'copy' : 'copies'} • {ord.color_mode === 'color' ? 'Colour' : 'B&W'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      ord.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : ord.status === 'printing'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {ord.status === 'completed' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : ord.status === 'printing' ? (
                      <Printer className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {ord.status === 'completed' ? 'Ready' : ord.status === 'printing' ? 'Printing' : 'Waiting'}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {viewStep === 'other_products' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Shop Services</h2>
              <button
                type="button"
                onClick={() => setViewStep('configure')}
                className="text-xs font-bold text-amber-700 hover:underline"
              >
                Back to Upload
              </button>
            </div>

            {[
              { name: 'ID Card Pouch Lamination', tag: 'At Counter', desc: 'Heavy 125-micron thermal lamination for Aadhar & PAN' },
              { name: 'Spiral Binding', tag: 'At Counter', desc: 'Clear front acetate sheet + black back cover' },
              { name: 'Passport Size Photos', tag: 'Photo Paper', desc: 'Glossy 4×6 photo paper instant print' },
              { name: 'A3 / Legal Printing', tag: 'Select Size', desc: 'Choose A3 or Legal right on the upload screen' }
            ].map((srv) => (
              <div key={srv.name} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{srv.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{srv.desc}</p>
                </div>
                <span className="shrink-0 text-[11px] font-extrabold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900">
                  {srv.tag}
                </span>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div className="max-w-md mx-auto grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => setViewStep(viewStep === 'other_products' ? 'configure' : 'other_products')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
              viewStep === 'other_products' ? 'text-amber-600' : 'text-slate-600'
            }`}
          >
            <Package className="w-5 h-5" />
            <span>Services</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-slate-900"
          >
            <span className="w-10 h-10 -mt-5 rounded-full bg-[#F59E0B] text-slate-950 shadow-md border-2 border-white flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </span>
            <span>Scan Shop QR</span>
          </button>

          <button
            type="button"
            onClick={() => {
              loadSavedOrders();
              setViewStep('my_orders');
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
              viewStep === 'my_orders' || viewStep === 'tracker' ? 'text-amber-600' : 'text-slate-600'
            }`}
          >
            <ShoppingBag className="w-5 h-5" />
            <span>My Prints</span>
            {myOrders.some(o => o.status !== 'completed') && (
              <span className="absolute top-2.5 right-8 w-2 h-2 rounded-full bg-amber-500" />
            )}
          </button>
        </div>
      </nav>

      {/* QR Scanner Modal */}
      <QrScannerModal
        isOpen={showQrScanner}
        onClose={() => setShowQrScanner(false)}
        onSelectShop={(nextShopId) => {
          setViewStep('configure');
          navigate(`/shop/${nextShopId}`);
        }}
      />
    </div>
  );
}
