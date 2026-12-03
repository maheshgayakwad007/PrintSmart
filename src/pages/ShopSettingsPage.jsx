import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowLeft, Save, Download, Printer, QrCode, Store, CheckCircle2, ShieldCheck, Lock
} from 'lucide-react';
import { api, getAdminToken } from '../utils/api';
import AdminLoginGate from '../components/dashboard/AdminLoginGate';

export default function ShopSettingsPage() {
  const [searchParams] = useSearchParams();
  const shopId = searchParams.get('shop') || 'sms-printing-591315';

  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [shop, setShop] = useState(null);
  const [profile, setProfile] = useState({
    name: '',
    address: '',
    phone: '',
    retention_minutes: 120,
    new_admin_pin: ''
  });
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [posterDataUrl, setPosterDataUrl] = useState('');
  const [baseOrigin, setBaseOrigin] = useState(window.location.origin);
  const posterCanvasRef = useRef(null);

  // Permanent Lifetime QR URL (/share)
  const shopUrl = `${baseOrigin.replace(/\/$/, '')}/share`;

  useEffect(() => {
    if (!getAdminToken()) {
      setAuthChecked(true);
      setIsAuthenticated(false);
      return;
    }
    api.checkAdmin()
      .then((res) => setIsAuthenticated(Boolean(res.authenticated)))
      .catch(() => setIsAuthenticated(false))
      .finally(() => setAuthChecked(true));
  }, []);

  const renderPosterCanvas = useCallback(async (shopInfo) => {
    const canvas = posterCanvasRef.current || document.createElement('canvas');
    canvas.width = 1240;
    canvas.height = 1754;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 18;
    ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(36, 36, canvas.width - 72, 310);

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.roundRect(330, 74, 580, 56, 28);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LIFETIME PRINT & ID SHARE QR', 620, 111);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 58px Arial, sans-serif';
    ctx.fillText('Scan & Print in 30 Seconds', 620, 206);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(shopInfo?.name || 'SMS Printing Service', 620, 266);

    if (shopInfo?.address) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '22px Arial, sans-serif';
      ctx.fillText(shopInfo.address, 620, 306);
    }

    const qrSize = 580;
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, shopUrl, {
      width: qrSize,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' }
    });

    const qrBoxX = (canvas.width - 660) / 2;
    const qrBoxY = 400;
    ctx.fillStyle = '#FFFBEB';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(qrBoxX, qrBoxY, 660, 660, 36);
    ctx.fill();
    ctx.stroke();

    ctx.drawImage(qrCanvas, qrBoxX + 40, qrBoxY + 40, qrSize, qrSize);

    const stepsY = 1125;
    const steps = [
      ['1. Scan QR', 'Works from any phone camera'],
      ['2. Share File / ID', '100% original quality upload'],
      ['3. Collect Print', 'Show 4-Digit Token at Desk']
    ];
    steps.forEach(([title, sub], idx) => {
      const cardW = 350;
      const gap = 30;
      const startX = (canvas.width - (cardW * 3 + gap * 2)) / 2;
      const x = startX + idx * (cardW + gap);

      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x, stepsY, cardW, 170, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 28px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, x + cardW / 2, stepsY + 72);

      ctx.fillStyle = '#475569';
      ctx.font = '21px Arial, sans-serif';
      ctx.fillText(sub, x + cardW / 2, stepsY + 120);
    });

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(90, 1345, canvas.width - 180, 210, 24);
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('PRIVATE • LOSSLESS • NO APP NEEDED', 620, 1405);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 31px Arial, sans-serif';
    ctx.fillText(
      'Aadhar • PAN • Voter ID • Driving License • PDFs & Photos',
      620,
      1465
    );
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(
      'Files go directly to shop desk and auto-delete for your privacy',
      620,
      1520
    );

    ctx.fillStyle = '#64748B';
    ctx.font = '22px monospace';
    ctx.fillText(shopUrl, 620, 1640);

    setPosterDataUrl(canvas.toDataURL('image/png'));
  }, [shopUrl]);

  useEffect(() => {
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocal) {
      api.getNetworkInfo().then((info) => {
        if (info?.primaryIp) {
          const port = window.location.port ? `:${window.location.port}` : '';
          setBaseOrigin(`${window.location.protocol}//${info.primaryIp}${port}`);
        }
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    api.getShop(shopId).then(({ shop: s }) => {
      setShop(s);
      setProfile({
        name: s.name || '',
        address: s.address || '',
        phone: s.phone || '',
        retention_minutes: s.retention_minutes || 120,
        new_admin_pin: ''
      });
    });
  }, [shopId, isAuthenticated]);

  useEffect(() => {
    if (shop) renderPosterCanvas(shop);
  }, [shop, renderPosterCanvas]);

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
        shopId={shopId}
        onAuthenticated={(s) => {
          setShop(s);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  const handleSaveAll = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: profile.name,
        address: profile.address,
        phone: profile.phone,
        retention_minutes: Number(profile.retention_minutes) || 120
      };
      if (profile.new_admin_pin.trim().length >= 4) {
        payload.new_admin_pin = profile.new_admin_pin.trim();
      }
      const { shop: updated } = await api.updateShop(shopId, payload);
      setShop(updated);
      setProfile(p => ({ ...p, new_admin_pin: '' }));
      await renderPosterCanvas(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPoster = () => {
    if (!posterDataUrl) return;
    const link = document.createElement('a');
    link.href = posterDataUrl;
    link.download = `sms-printing-lifetime-qr-poster.png`;
    link.click();
  };

  return (
    <>
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 no-print">
        <header className="bg-[#1E293B] text-white border-b border-slate-700 sticky top-0 z-30">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                to="/dashboard"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div>
                <h1 className="text-base font-extrabold">Shop Privacy, Admin &amp; Lifetime QR</h1>
                <p className="text-xs text-slate-400">
                  Manage single-Admin security, auto-expiry privacy timer, and your permanent QR poster
                </p>
              </div>
            </div>

            {savedToast && (
              <div className="inline-flex items-center gap-1.5 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 px-3 py-1.5 rounded-full text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                Saved &amp; Synced
              </div>
            )}
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Shop Profile & Privacy/Admin Security */}
          <form onSubmit={handleSaveAll} className="lg:col-span-6 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Store className="w-4 h-4 text-amber-600" />
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                  Shop Profile
                </h2>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Shop Name</label>
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) => setProfile(p => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Address</label>
                  <input
                    type="text"
                    value={profile.address}
                    onChange={(e) => setProfile(p => ({ ...p, address: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Counter Phone</label>
                  <input
                    type="text"
                    value={profile.phone}
                    onChange={(e) => setProfile(p => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                  Privacy &amp; Single-Admin Security
                </h2>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Auto-Delete Unprinted Files After (Privacy Retention)
                  </label>
                  <select
                    value={profile.retention_minutes}
                    onChange={(e) => setProfile(p => ({ ...p, retention_minutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white focus:outline-none focus:border-amber-500"
                  >
                    <option value={30}>30 Minutes (Ultra Private)</option>
                    <option value={60}>1 Hour</option>
                    <option value={120}>2 Hours (Recommended)</option>
                    <option value={360}>6 Hours</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-1">
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                    Change Admin PIN (leave blank to keep current)
                  </label>
                  <input
                    type="password"
                    value={profile.new_admin_pin}
                    onChange={(e) => setProfile(p => ({ ...p, new_admin_pin: e.target.value }))}
                    placeholder="Minimum 4 characters"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Settings & Update Lifetime QR'}</span>
              </button>
            </div>
          </form>

          {/* Right Column: Lifetime QR Poster */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-amber-600" />
                  <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                    Lifetime Counter QR Poster
                  </h2>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  Permanent /share URL
                </span>
              </div>

              <div className="bg-slate-100 rounded-xl p-3 border border-slate-200 flex justify-center">
                {posterDataUrl ? (
                  <img
                    src={posterDataUrl}
                    alt="Lifetime Shop QR Poster"
                    className="w-full max-w-[300px] rounded shadow-md border border-slate-300 bg-white"
                  />
                ) : (
                  <div className="w-full max-w-[300px] aspect-[210/297] bg-white rounded flex items-center justify-center text-xs text-slate-400">
                    Generating QR Poster...
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 block">
                  Live Domain or LAN IP (e.g. https://smsprint.vercel.app)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={baseOrigin}
                    onChange={(e) => setBaseOrigin(e.target.value)}
                    className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 bg-slate-50 focus:outline-none focus:border-amber-500"
                  />
                  <Link
                    to="/share"
                    className="shrink-0 text-xs font-bold text-amber-700 hover:underline px-2"
                  >
                    Open /share
                  </Link>
                </div>
                <p className="text-[11px] font-mono text-slate-500 truncate">{shopUrl}</p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadPoster}
                  className="py-2.5 px-3 rounded-xl bg-[#1E293B] hover:bg-slate-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  Download PNG
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-2.5 px-3 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  Print Poster
                </button>
              </div>
            </div>
          </div>
        </main>

        <canvas ref={posterCanvasRef} className="hidden" />
      </div>

      {posterDataUrl && (
        <div className="hidden print:block fixed inset-0 bg-white">
          <img src={posterDataUrl} alt="Shop QR Poster" className="w-full h-full object-contain" />
        </div>
      )}
    </>
  );
}
