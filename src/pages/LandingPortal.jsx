import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  QrCode, Smartphone, Monitor, Settings, Layers, Printer, ArrowRight, ShieldCheck, Lock
} from 'lucide-react';
import { api } from '../utils/api';

export default function LandingPortal() {
  const [shop, setShop] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [lanIp, setLanIp] = useState('');

  const resolvedOrigin = (() => {
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocal && lanIp) {
      const port = window.location.port ? `:${window.location.port}` : '';
      return `${window.location.protocol}//${lanIp}${port}`;
    }
    return window.location.origin;
  })();

  // Single lifetime QR path that works both on LAN and on live Vercel deployment
  const lifetimeShareLink = `${resolvedOrigin}/share`;

  useEffect(() => {
    api.getShop('sms-printing-591315').then(d => setShop(d.shop)).catch(() => {});
    api.getNetworkInfo().then(d => {
      if (d?.primaryIp) setLanIp(d.primaryIp);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    QRCode.toDataURL(lifetimeShareLink, { width: 220, margin: 1 })
      .then(setQrUrl)
      .catch(() => {});
  }, [lifetimeShareLink]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-[#1E293B] text-white border-b border-slate-700">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-slate-950 flex items-center justify-center font-black">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">
                {shop?.name || 'SMS Printing Service'}
              </h1>
              <p className="text-xs text-slate-400">
                {shop?.address || 'Shedbal R S, 591315'} • Lifetime QR Print Share
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/share"
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white"
            >
              Customer Upload
            </Link>
            <Link
              to="/dashboard"
              className="px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin Desk
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-4">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
              <QrCode className="w-3.5 h-3.5" /> One Lifetime QR • Private &amp; Lossless
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 leading-tight">
              Scan, Upload Lossless Files &amp; Print Instantly
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Customers scan your permanent shop QR from anywhere—no login, no compression, no app install—and upload PDFs or ID photos in seconds. Only the single Shop Admin logs in to review, auto-crop with 4-dot precision, set page space &amp; alignment, print directly, or delete for complete privacy.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/share"
                className="px-5 py-3.5 rounded-2xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 font-extrabold text-sm flex items-center gap-2 shadow-sm"
              >
                <Smartphone className="w-4 h-4" />
                Open Customer Upload (/share)
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/dashboard"
                className="px-5 py-3.5 rounded-2xl bg-[#1E293B] hover:bg-slate-800 text-white font-extrabold text-sm flex items-center gap-2 shadow-sm"
              >
                <Monitor className="w-4 h-4 text-amber-400" />
                Admin Print Studio (/dashboard)
              </Link>
            </div>
          </div>

          {/* Lifetime QR Preview */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm text-center space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
                Lifetime Shop Share QR
              </div>
              {qrUrl && (
                <div className="inline-block p-3 rounded-2xl border-2 border-amber-400 bg-amber-50/40">
                  <img src={qrUrl} alt="Lifetime Shop QR Code" className="w-44 h-44 mx-auto rounded-lg" />
                </div>
              )}
              <div>
                <p className="text-sm font-extrabold text-slate-900">
                  {shop?.name || 'SMS Printing Service'}
                </p>
                <p className="text-xs text-slate-600">{shop?.address || 'Shedbal R S, 591315'}</p>
                <p className="text-xs font-mono text-slate-500 mt-1 break-all">{lifetimeShareLink}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] font-semibold text-emerald-700">
                <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> 0% Compression</span>
                <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Auto-Purge Privacy</span>
              </div>
            </div>
          </div>
        </div>

        {/* Route Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            to="/share"
            className="bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-5 shadow-xs transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mb-3">
              <Smartphone className="w-5 h-5" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 group-hover:text-amber-700">
              Customer Instant Share
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Blinkit/Zepto-style upload for PDFs, photos, and Front/Back IDs at 100% original quality with 4-digit token tracking.
            </p>
          </Link>

          <Link
            to="/dashboard"
            className="bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-5 shadow-xs transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center mb-3">
              <Monitor className="w-5 h-5" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 group-hover:text-amber-700">
              Single-Admin Print Studio
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              PIN-protected dashboard with Print, View, Edit (Auto-Crop, 4-dot crop, colors, page space %), and Delete.
            </p>
          </Link>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-3">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3">
                <Settings className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Lifetime QR Poster &amp; 3D Planner
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Change Admin PIN, auto-expiry retention window, download your lifetime QR poster, or open the 3D Duplex Planner.
              </p>
            </div>
            <div className="flex gap-2">
              <Link
                to="/dashboard/settings"
                className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold text-center"
              >
                Shop &amp; QR
              </Link>
              <Link
                to="/planner"
                className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold text-center flex items-center justify-center gap-1"
              >
                <Layers className="w-3.5 h-3.5" /> 3D Planner
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
