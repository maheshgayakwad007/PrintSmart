import React, { useEffect, useRef, useState } from 'react';
import { X, QrCode, Store, ArrowRight, Camera } from 'lucide-react';
import { api } from '../../utils/api';

export default function QrScannerModal({ isOpen, onClose, onSelectShop }) {
  const [shops, setShops] = useState([]);
  const [manualId, setManualId] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    api.getShops().then((d) => setShops(d.shops || [])).catch(() => {});

    let stream = null;
    let rafId = null;
    let stopped = false;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access unavailable in this browser. Pick a shop below or enter Shop ID.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        if ('BarcodeDetector' in window) {
          const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          const scanLoop = async () => {
            if (stopped || !videoRef.current) return;
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                const raw = codes[0].rawValue;
                const match = raw.match(/\/shop\/([^/?#]+)/i);
                const parsedId = match ? match[1] : raw.trim();
                if (parsedId) {
                  onSelectShop(parsedId);
                  onClose();
                  return;
                }
              }
            } catch {
              // ignore transient detection frame errors
            }
            rafId = requestAnimationFrame(scanLoop);
          };
          rafId = requestAnimationFrame(scanLoop);
        }
      } catch {
        setCameraError('Camera permission denied or no camera found. Choose a shop below.');
      }
    }

    startCamera();

    return () => {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
  }, [isOpen, onClose, onSelectShop]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl border border-slate-200">
        <div className="bg-[#1E293B] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-sm">Scan Print Shop QR Code</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Camera Viewfinder */}
          <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center border border-slate-800">
            {cameraError ? (
              <div className="p-4 text-center space-y-1.5">
                <Camera className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-300">{cameraError}</p>
              </div>
            ) : (
              <>
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-36 h-36 border-2 border-amber-400 rounded-2xl shadow-[0_0_0_999px_rgba(15,23,42,0.45)]" />
                </div>
              </>
            )}
          </div>

          {/* Manual Shop ID Entry */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualId.trim()) {
                onSelectShop(manualId.trim());
                onClose();
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              placeholder="Or enter Shop Code (e.g. sms-printing-591315)"
              className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 font-bold text-sm"
            >
              Go
            </button>
          </form>

          {/* Available Shops List */}
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">
              Nearby Verified Print Shops
            </p>
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {shops.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectShop(s.id);
                    onClose();
                  }}
                  className="w-full p-3 rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 flex items-center justify-between text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Store className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{s.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{s.id}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
