import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Printer, Settings, Smartphone, Zap, CheckCircle2, Layers,
  RefreshCw, Bell, Upload, X, Trash2, ShieldCheck, LogOut, AlertTriangle
} from 'lucide-react';
import { api, ensureRealtimeSocket, getAdminToken, getCachedShop } from '../utils/api';
import AdminLoginGate from '../components/dashboard/AdminLoginGate';
import OrderQueueCard from '../components/dashboard/OrderQueueCard';
import PrintPreviewModal from '../components/dashboard/PrintPreviewModal';
import OwnerEditStudioModal from '../components/dashboard/OwnerEditStudioModal';

const TABS = [
  { id: 'pending', label: 'Pending Queue' },
  { id: 'completed', label: 'Completed' },
  { id: 'all', label: 'All' }
];

export default function OwnerDashboardPage() {
  const activeShopId = 'sms-printing-591315';

  const hasSavedToken = Boolean(getAdminToken());
  const [authChecked, setAuthChecked] = useState(!hasSavedToken);
  const [isAuthenticated, setIsAuthenticated] = useState(hasSavedToken);

  const [shop, setShop] = useState(() => getCachedShop(activeShopId));
  const [orders, setOrders] = useState([]);
  const [activeTab, setActiveTab] = useState('pending');
  const [selectedPrinters, setSelectedPrinters] = useState({});
  const [previewState, setPreviewState] = useState(null); // { order, mode: 'view' | 'print' }
  const [editOrder, setEditOrder] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const [cloudHealth, setCloudHealth] = useState(null);
  const [showInstantModal, setShowInstantModal] = useState(false);
  const [instantFile, setInstantFile] = useState(null);
  const [instantColor, setInstantColor] = useState('bw');
  const [instantCopies, setInstantCopies] = useState(1);
  const [printSheetUrl, setPrintSheetUrl] = useState('');
  const instantFileRef = useRef(null);
  const shopRevRef = useRef('');
  const hasLoadedInitialOrdersRef = useRef(false);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  // Verify Admin token in parallel instead of waterfall
  useEffect(() => {
    if (!getAdminToken()) {
      setAuthChecked(true);
      setIsAuthenticated(false);
      return;
    }
    api.checkAdmin()
      .then((res) => {
        setIsAuthenticated(Boolean(res.authenticated));
        if (res.shop) setShop(res.shop);
      })
      .catch(() => {
        api.logoutAdmin();
        setIsAuthenticated(false);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const fetchShopAndOrders = useCallback(async (forceFull = true) => {
    if (!isAuthenticated) return;
    try {
      const since = forceFull ? '' : shopRevRef.current;
      const [{ shop: currentShop }, ordersRes] = await Promise.all([
        api.getShop(activeShopId),
        api.getShopOrders(activeShopId, since)
      ]);
      setShop(currentShop);
      if (ordersRes?.rev) shopRevRef.current = ordersRes.rev;
      if (!ordersRes?.unchanged && Array.isArray(ordersRes?.orders)) {
        hasLoadedInitialOrdersRef.current = true;
        setOrders(ordersRes.orders);
      }
    } catch (err) {
      if (err.status === 401) {
        api.logoutAdmin();
        setIsAuthenticated(false);
      }
    }
  }, [activeShopId, isAuthenticated]);

  useEffect(() => {
    fetchShopAndOrders(true);
    api.getHealth().then(setCloudHealth).catch(() => {});
  }, [fetchShopAndOrders]);

  const triggerBrowserPrintAsset = useCallback(async (order, overrideUrl = null, copiesOverride = null) => {
    const assetUrl = overrideUrl || order.print_asset_url || order.preview_url;
    const printCopies = Math.max(1, Number(copiesOverride || order.copies) || 1);
    const printerName =
      selectedPrinters[order.id] ||
      order.printer_name ||
      shop?.printers?.[0]?.name ||
      'HP Smart Tank 660-670 series';

    await api.dispatchPrintBridge({
      orderId: order.id,
      printerName,
      copies: printCopies,
      paperSize: order.paper_size,
      colorMode: order.color_mode
    }).catch(() => {});

    // Dynamically match @page orientation to Portrait or Landscape for window.print()
    const orient = order.editMeta?.orientation || 'portrait';
    const pageSize = order.paper_size === 'Legal' ? 'legal' : (order.paper_size === 'A3' ? 'A3' : 'A4');
    let styleEl = document.getElementById('dynamic-print-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamic-print-page-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: ${pageSize} ${orient}; margin: 0; } }`;

    const isPdfAsset = Boolean(order.editMeta?.isMultiPagePdf)
      || (assetUrl || '').toLowerCase().endsWith('.pdf')
      || (assetUrl || '').startsWith('data:application/pdf');

    if (assetUrl && !isPdfAsset) {
      setPrintSheetUrl(assetUrl);
      // Wait for image element in print view to load cleanly before firing window.print()
      const preload = new Image();
      preload.onload = () => {
        setTimeout(() => window.print(), 120);
      };
      preload.onerror = () => {
        setTimeout(() => window.print(), 250);
      };
      preload.src = assetUrl;
    } else if (assetUrl) {
      const win = window.open(assetUrl, '_blank');
      if (win) {
        win.addEventListener('load', () => win.print(), { once: true });
      }
    }
  }, [selectedPrinters, shop?.printers]);

  // Real-time Socket.io (local 0ms push) + Conditional ?sinceRev= 1.2s fast polling (Vercel <15ms unchanged check)
  useEffect(() => {
    if (!isAuthenticated) return;
    let disposed = false;
    let connectedSocket = null;

    const onOrderCreated = (newOrder) => {
      if (newOrder.shop_id !== activeShopId) return;
      setOrders(prev => [newOrder, ...prev.filter(o => o.id !== newOrder.id)]);
      showToast(`New File #${newOrder.token} from ${newOrder.customer_name}`);
    };

    const onOrderUpdated = (updated) => {
      if (updated.shop_id !== activeShopId) return;
      setOrders(prev => prev.map(o => (o.id === updated.id ? updated : o)));
    };

    const onOrderDeleted = ({ id }) => {
      setOrders(prev => prev.filter(o => o.id !== id));
    };

    const onAutoPrint = (autoOrder) => {
      if (autoOrder.shop_id !== activeShopId) return;
      showToast(`Auto Mode printing Token #${autoOrder.token}`);
      triggerBrowserPrintAsset(autoOrder);
    };

    const onShopUpdated = (updatedShop) => {
      if (updatedShop.id === activeShopId) setShop(updatedShop);
    };

    ensureRealtimeSocket().then((sock) => {
      if (disposed || !sock) return;
      connectedSocket = sock;
      sock.emit('join:shop', activeShopId);
      sock.on('order:created', onOrderCreated);
      sock.on('order:updated', onOrderUpdated);
      sock.on('order:deleted', onOrderDeleted);
      sock.on('order:auto_print', onAutoPrint);
      sock.on('shop:updated', onShopUpdated);
    });

    const syncOrders = () => {
      if (document.visibilityState === 'hidden') return;
      api.getShopOrders(activeShopId, shopRevRef.current)
        .then((res) => {
          if (res?.rev) shopRevRef.current = res.rev;
          if (!res?.unchanged && Array.isArray(res?.orders)) {
            setOrders(prev => {
              const prevIds = new Set(prev.map(p => p.id));
              const newlyArrived = res.orders.filter(o => !prevIds.has(o.id));
              if (hasLoadedInitialOrdersRef.current && newlyArrived.length > 0) {
                const newest = newlyArrived[0];
                showToast(`New File #${newest.token} from ${newest.customer_name}`);
                if (shop?.auto_mode && newest.status === 'printing') {
                  triggerBrowserPrintAsset(newest);
                }
              }
              hasLoadedInitialOrdersRef.current = true;
              return res.orders;
            });
          }
        })
        .catch(() => {});
    };

    const pollId = setInterval(syncOrders, 1200);
    document.addEventListener('visibilitychange', syncOrders);
    window.addEventListener('focus', syncOrders);

    return () => {
      disposed = true;
      if (connectedSocket) {
        connectedSocket.off('order:created', onOrderCreated);
        connectedSocket.off('order:updated', onOrderUpdated);
        connectedSocket.off('order:deleted', onOrderDeleted);
        connectedSocket.off('order:auto_print', onAutoPrint);
        connectedSocket.off('shop:updated', onShopUpdated);
      }
      clearInterval(pollId);
      document.removeEventListener('visibilitychange', syncOrders);
      window.removeEventListener('focus', syncOrders);
    };
  }, [activeShopId, isAuthenticated, shop?.auto_mode, triggerBrowserPrintAsset]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#0F172A] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AdminLoginGate
        shopId={activeShopId}
        onAuthenticated={(loggedShop) => {
          setShop(loggedShop);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  const handleToggleAutoMode = async () => {
    if (!shop) return;
    const next = !shop.auto_mode;
    const { shop: updated } = await api.updateShop(shop.id, { auto_mode: next });
    setShop(updated);
    showToast(next ? 'Auto Mode ON: Incoming files print automatically' : 'Auto Mode OFF: Review before printing');
  };

  const handleToggleAutoDelete = async () => {
    if (!shop) return;
    const next = !shop.auto_delete_after_print;
    const { shop: updated } = await api.updateShop(shop.id, { auto_delete_after_print: next });
    setShop(updated);
    showToast(next ? 'Privacy Auto-Delete ON: Files deleted on completion' : 'Auto-Delete OFF');
  };

  const handleToggleOnline = async () => {
    if (!shop) return;
    const { shop: updated } = await api.updateShop(shop.id, { printer_online: !shop.printer_online });
    setShop(updated);
  };

  const handlePrintDirect = async (order, overrideUrl = null, copiesOverride = null) => {
    const printerName =
      selectedPrinters[order.id] ||
      order.printer_name ||
      shop?.printers?.[0]?.name ||
      'HP Smart Tank 660-670 series';

    const { order: updated } = await api.updateOrderStatus(order.id, {
      status: 'printing',
      printer_name: printerName
    });

    const finalOrder = copiesOverride ? { ...updated, copies: copiesOverride } : updated;
    setOrders(prev => prev.map(o => (o.id === updated.id ? finalOrder : o)));
    showToast(`Printing ${finalOrder.copies}× Token #${order.token} on ${printerName}`);
    await triggerBrowserPrintAsset(finalOrder, overrideUrl, copiesOverride);
  };

  const handleOpenPreparePrint = (order) => {
    setPreviewState({ order, mode: 'print' });
  };

  const handleMarkCompleted = async (order) => {
    const res = await api.updateOrderStatus(order.id, { status: 'completed' });
    if (res.deleted) {
      setOrders(prev => prev.filter(o => o.id !== order.id));
      showToast(`Token #${order.token} printed & auto-deleted for privacy`);
    } else {
      setOrders(prev => prev.map(o => (o.id === res.order.id ? res.order : o)));
      showToast(`Token #${order.token} marked Completed`);
    }
  };

  const handleDeleteOrder = async (order) => {
    await api.deleteOrder(order.id);
    setOrders(prev => prev.filter(o => o.id !== order.id));
    showToast(`Deleted Token #${order.token} & purged files`);
  };

  const handlePurgeCompleted = async () => {
    const res = await api.purgeShopOrders(activeShopId, 'completed');
    await fetchShopAndOrders();
    showToast(`Purged ${res.purged} completed jobs & files`);
  };

  const handleSaveEditedLayout = async (order, payload, andPrint) => {
    const { order: updated } = await api.saveOrderEdit(order.id, payload);
    setOrders(prev => prev.map(o => (o.id === updated.id ? updated : o)));
    setEditOrder(null);
    showToast(`Saved edited layout for Token #${order.token}`);
    if (andPrint) {
      setPreviewState({ order: updated, mode: 'print' });
    }
  };

  const handlePrintAll = async () => {
    const defaultPrinter = shop?.printers?.[0]?.name || 'HP Smart Tank 660-670 series';
    const res = await api.printAllPending(activeShopId, defaultPrinter);
    await fetchShopAndOrders();
    showToast(`Dispatched ${res.count} pending jobs to ${defaultPrinter}`);
  };

  const handleInstantPrintSubmit = async (e) => {
    e.preventDefault();
    if (!instantFile) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      const { order } = await api.createOrder(activeShopId, {
        customer_name: 'Walk-in Instant Print',
        service_type: 'standard_doc',
        id_doc_label: 'Instant Counter Print',
        paper_size: 'A4',
        color_mode: instantColor,
        print_sides: 'single',
        pages_count: 1,
        copies: instantCopies,
        file_name: instantFile.name,
        previewDataUrl: instantFile.type.startsWith('image/') ? dataUrl : '',
        printAssetDataUrl: dataUrl
      });
      setShowInstantModal(false);
      setInstantFile(null);
      await handlePrintDirect(order);
    };
    reader.readAsDataURL(instantFile);
  };

  const counts = {
    pending: orders.filter(o => ['order_sent', 'waiting_counter', 'printing'].includes(o.status)).length,
    completed: orders.filter(o => o.status === 'completed').length,
    all: orders.length
  };

  const filteredOrders = orders.filter((o) => {
    if (activeTab === 'pending') return ['order_sent', 'waiting_counter', 'printing'].includes(o.status);
    if (activeTab === 'completed') return o.status === 'completed';
    return true;
  });

  return (
    <>
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col no-print">
        {/* Top Navy Header */}
        <header className="bg-[#1E293B] text-white border-b border-slate-700 sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-slate-950 flex items-center justify-center font-black shadow-sm">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-extrabold tracking-tight">
                    {shop?.name || 'SMS Printing Service'}
                  </h1>
                  <button
                    type="button"
                    onClick={handleToggleOnline}
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      shop?.printer_online
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                        : 'bg-rose-500/20 text-rose-300 border-rose-400/30'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        shop?.printer_online ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                      }`}
                    />
                    {shop?.printer_online ? 'Printer Online' : 'Offline'}
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  {shop?.address || 'Shedbal R S, 591315'} • Auto-Expires in {shop?.retention_minutes || 120} mins
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
              <Link
                to="/share"
                className="shrink-0 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                Customer Link
              </Link>

              <Link
                to="/planner"
                className="shrink-0 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                3D Imposition
              </Link>

              <Link
                to={`/dashboard/settings?shop=${activeShopId}`}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" />
                Shop &amp; Lifetime QR
              </Link>

              <button
                type="button"
                onClick={() => {
                  api.logoutAdmin();
                  setIsAuthenticated(false);
                }}
                className="shrink-0 p-2 rounded-xl bg-slate-800 hover:bg-rose-950 border border-slate-700 text-slate-300 hover:text-rose-300"
                title="Lock Admin Dashboard"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {toastMsg && (
          <div className="fixed top-20 right-4 z-50 bg-[#1E293B] text-white border border-amber-400/50 shadow-xl rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs font-bold">
            <Bell className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
          {cloudHealth?.mode === 'vercel-tmp' && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-4 py-3 flex items-start gap-3 text-amber-950 shadow-xs">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <span className="font-extrabold">Cloud Sync Needs Upstash Redis on Vercel:</span>{' '}
                Currently running in <code className="px-1.5 py-0.5 rounded bg-amber-200/70 font-mono font-bold">vercel-tmp</code> mode, so phone uploads may not reach this screen reliably. Attach <strong>Upstash Redis</strong> (or <strong>Vercel KV</strong>) in your Vercel Project <strong>Storage / Marketplace</strong> and click <strong>Redeploy</strong> once.
              </div>
            </div>
          )}

          {/* Top Control Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-5">
                {/* Auto Mode Toggle */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(shop?.auto_mode)}
                    onClick={handleToggleAutoMode}
                    className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      shop?.auto_mode ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                        shop?.auto_mode ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <div>
                    <span className="text-sm font-extrabold text-slate-900">Auto Mode</span>
                    <p className="text-[11px] text-slate-500">Auto-print incoming files</p>
                  </div>
                </div>

                {/* Privacy Auto-Delete Toggle */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(shop?.auto_delete_after_print)}
                    onClick={handleToggleAutoDelete}
                    className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      shop?.auto_delete_after_print ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                        shop?.auto_delete_after_print ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <div>
                    <span className="text-sm font-extrabold text-slate-900 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Auto-Delete After Print
                    </span>
                    <p className="text-[11px] text-slate-500">Zero long-term retention</p>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={fetchShopAndOrders}
                  className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600"
                  title="Refresh queue"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>

                {counts.completed > 0 && (
                  <button
                    type="button"
                    onClick={handlePurgeCompleted}
                    className="px-3 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Completed ({counts.completed})
                  </button>
                )}

                <button
                  type="button"
                  onClick={handlePrintAll}
                  disabled={counts.pending === 0}
                  className="px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4 text-amber-400" />
                  Print All ({counts.pending})
                </button>

                <button
                  type="button"
                  onClick={() => setShowInstantModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-xs"
                >
                  <Zap className="w-4 h-4" />
                  Instant Print
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all ${
                      active
                        ? 'bg-[#1E293B] text-white border-[#1E293B] shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                        active
                          ? 'bg-[#F59E0B] text-slate-950'
                          : 'bg-white text-slate-700 border border-slate-200'
                      }`}
                    >
                      {counts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Shared Jobs Queue */}
          <div className="space-y-3">
            {filteredOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-slate-300 mx-auto" />
                <h3 className="text-sm font-bold text-slate-800">
                  No active jobs in {TABS.find(t => t.id === activeTab)?.label}
                </h3>
                <p className="text-xs text-slate-500">
                  When customers scan your lifetime QR code and upload files, they appear here in real time.
                </p>
              </div>
            ) : (
              filteredOrders.map((order) => (
                <OrderQueueCard
                  key={order.id}
                  order={order}
                  printers={shop?.printers || []}
                  selectedPrinterName={selectedPrinters[order.id]}
                  onSelectPrinter={(ordId, name) =>
                    setSelectedPrinters(prev => ({ ...prev, [ordId]: name }))
                  }
                  onPrintDirect={handleOpenPreparePrint}
                  onMarkCompleted={handleMarkCompleted}
                  onDelete={handleDeleteOrder}
                  onPreview={(ord) => setPreviewState({ order: ord, mode: 'view' })}
                  onEdit={(ord) => setEditOrder(ord)}
                />
              ))
            )}
          </div>
        </main>

        {/* Full File Viewer & Prepare-to-Print Preview Modal */}
        {previewState?.order && (
          <PrintPreviewModal
            key={`${previewState.order.id}-${previewState.mode}`}
            order={previewState.order}
            mode={previewState.mode}
            printers={shop?.printers || []}
            selectedPrinterName={selectedPrinters[previewState.order.id]}
            onSelectPrinter={(ordId, name) =>
              setSelectedPrinters(prev => ({ ...prev, [ordId]: name }))
            }
            onClose={() => setPreviewState(null)}
            onOpenEdit={(ord) => {
              setPreviewState(null);
              setEditOrder(ord);
            }}
            onTriggerBrowserPrint={(ord, url, nextCopies) => {
              setPreviewState(null);
              handlePrintDirect(ord, url, nextCopies);
            }}
          />
        )}

        {/* Owner Print, 4-Dot Crop & Page Space Studio */}
        {editOrder && (
          <OwnerEditStudioModal
            key={editOrder.id}
            order={editOrder}
            onClose={() => setEditOrder(null)}
            onSaveEdited={handleSaveEditedLayout}
          />
        )}

        {/* Instant Print Modal */}
        {showInstantModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={handleInstantPrintSubmit}
              className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200"
            >
              <div className="bg-[#1E293B] text-white px-5 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold">Counter Instant Print</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstantModal(false)}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <button
                  type="button"
                  onClick={() => instantFileRef.current?.click()}
                  className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-400 bg-slate-50 flex flex-col items-center justify-center gap-1.5"
                >
                  <Upload className="w-6 h-6 text-amber-600" />
                  <span className="text-xs font-bold text-slate-800">
                    {instantFile ? instantFile.name : 'Choose Walk-in PDF or Image'}
                  </span>
                </button>
                <input
                  ref={instantFileRef}
                  type="file"
                  accept=".pdf,image/*"
                  className="hidden"
                  onChange={(e) => setInstantFile(e.target.files?.[0] || null)}
                />

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Color</label>
                    <select
                      value={instantColor}
                      onChange={(e) => setInstantColor(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                    >
                      <option value="bw">Black &amp; White</option>
                      <option value="color">Full Colour</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Copies</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={instantCopies}
                      onChange={(e) => setInstantCopies(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!instantFile}
                  className="w-full py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-500 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  Print Immediately
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Dedicated Print-Only Sheet Container */}
      {printSheetUrl && (
        <div className="hidden print:block fixed inset-0 bg-white">
          <img
            src={printSheetUrl}
            alt="Print Sheet"
            className="w-full h-full object-contain"
          />
        </div>
      )}
    </>
  );
}
