import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X, Wand2, RotateCw, Maximize2, Check, Loader2, Sparkles
} from 'lucide-react';
import {
  DEFAULT_CORNERS,
  FULL_CORNERS,
  detectAutoEdges,
  rotateImage90,
  warpAndFilterDocument
} from '../../utils/idCardCanvas';

const FILTERS = [
  { id: 'original', label: 'Original', sub: 'Keep transparency' },
  { id: 'magic_color', label: 'Magic Color', sub: 'White paper boost' },
  { id: 'bw_scan', label: 'Crisp B&W', sub: 'Sharp scan' },
  { id: 'grayscale_hd', label: 'Grayscale', sub: 'Soft mono' }
];

export default function LiveCropModal({
  isOpen,
  title = 'Crop & Enhance Image',
  initialUrl,
  initialCorners,
  initialFilter = 'original',
  initialBrightness = 0,
  initialContrast = 0,
  selectedCount = 1,
  totalCount = 1,
  onClose,
  onApply
}) {
  const [rawUrl, setRawUrl] = useState(initialUrl || '');
  const [corners, setCorners] = useState(initialCorners || DEFAULT_CORNERS.map(c => ({ ...c })));
  const [filter, setFilter] = useState(initialFilter);
  const [brightness, setBrightness] = useState(initialBrightness);
  const [contrast, setContrast] = useState(initialContrast);
  const [rotationSteps, setRotationSteps] = useState(0);
  const [cropPresetMode, setCropPresetMode] = useState('custom');
  const [applyScope, setApplyScope] = useState('single');

  const [livePreviewUrl, setLivePreviewUrl] = useState('');
  const [activeDot, setActiveDot] = useState(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const imgBoxRef = useRef(null);
  const renderIdRef = useRef(0);

  useEffect(() => {
    if (isOpen && initialUrl) {
      setRawUrl(initialUrl);
      setCorners(
        Array.isArray(initialCorners) && initialCorners.length === 4
          ? initialCorners.map(c => ({ ...c }))
          : DEFAULT_CORNERS.map(c => ({ ...c }))
      );
      setFilter(initialFilter || 'original');
      setBrightness(initialBrightness || 0);
      setContrast(initialContrast || 0);
      setRotationSteps(0);
      setCropPresetMode('custom');
      setApplyScope(selectedCount > 1 ? 'selected' : 'single');
    }
  }, [isOpen, initialUrl, initialCorners, initialFilter, initialBrightness, initialContrast, selectedCount]);

  // Fast live preview render whenever corners, filter, brightness, or contrast change
  const renderFastPreview = useCallback(async (src, pts, flt, br, ct) => {
    if (!src) return;
    const reqId = ++renderIdRef.current;
    setIsRendering(true);
    try {
      const res = await warpAndFilterDocument(src, pts, {
        filter: flt,
        brightness: br,
        contrast: ct,
        maxDim: 560
      });
      if (reqId === renderIdRef.current) {
        setLivePreviewUrl(res.dataUrl);
      }
    } catch (err) {
      console.error('Live crop preview error:', err);
    } finally {
      if (reqId === renderIdRef.current) {
        setIsRendering(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !rawUrl) return;
    const timer = setTimeout(() => {
      renderFastPreview(rawUrl, corners, filter, brightness, contrast);
    }, activeDot !== null ? 45 : 10);
    return () => clearTimeout(timer);
  }, [isOpen, rawUrl, corners, filter, brightness, contrast, activeDot, renderFastPreview]);

  if (!isOpen || !rawUrl) return null;

  const updateCorner = (clientX, clientY, idx) => {
    const el = imgBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.min(0.99, Math.max(0.01, (clientX - rect.left) / rect.width));
    const ny = Math.min(0.99, Math.max(0.01, (clientY - rect.top) / rect.height));
    setCropPresetMode('custom');
    setCorners(prev => prev.map((pt, i) => (i === idx ? { x: nx, y: ny } : pt)));
  };

  const handleAutoCrop = async () => {
    setIsDetecting(true);
    try {
      const detected = await detectAutoEdges(rawUrl);
      setCropPresetMode('auto');
      setCorners(detected);
    } finally {
      setIsDetecting(false);
    }
  };

  const handleRotate = async () => {
    setIsRendering(true);
    try {
      const rotated = await rotateImage90(rawUrl);
      setRawUrl(rotated);
      setRotationSteps(prev => (prev + 1) % 4);
      setCropPresetMode('full');
      setCorners(FULL_CORNERS.map(c => ({ ...c })));
    } finally {
      setIsRendering(false);
    }
  };

  const handleSave = async () => {
    setIsApplying(true);
    try {
      const finalRes = await warpAndFilterDocument(rawUrl, corners, {
        filter,
        brightness,
        contrast,
        maxDim: 1800
      });
      await onApply({
        rawUrl,
        corners,
        filter,
        brightness,
        contrast,
        croppedUrl: finalRes.dataUrl,
        naturalWidth: finalRes.width,
        naturalHeight: finalRes.height,
        aspectRatio: finalRes.width / Math.max(1, finalRes.height),
        rotationSteps,
        cropPresetMode,
        applyScope
      });
    } finally {
      setIsApplying(false);
    }
  };

  const polyPoints = corners.map(c => `${c.x * 100},${c.y * 100}`).join(' ');
  const activePt = activeDot !== null ? corners[activeDot] : null;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-none sm:rounded-2xl w-full max-w-5xl h-dvh sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border-0 sm:border border-slate-200">
        {/* Top Bar */}
        <div className="bg-[#1E293B] text-white px-3.5 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between shrink-0">
          <div>
            <p className="text-[10px] text-amber-400 font-extrabold uppercase tracking-wider">
              Live 4-Dot Perspective Crop &amp; Transparency
            </p>
            <h3 className="text-sm font-bold truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
          {/* Left: Interactive 4-Dot Source */}
          <div className="lg:col-span-7 p-4 flex flex-col gap-3 border-b lg:border-b-0 lg:border-r border-slate-200">
            <div className="relative bg-slate-900 rounded-2xl p-3 flex items-center justify-center min-h-[260px]">
              <div
                ref={imgBoxRef}
                onPointerMove={(e) => {
                  if (activeDot !== null) {
                    e.preventDefault();
                    updateCorner(e.clientX, e.clientY, activeDot);
                  }
                }}
                onPointerUp={() => setActiveDot(null)}
                onPointerCancel={() => setActiveDot(null)}
                className="relative inline-block touch-none select-none"
              >
                <img
                  src={rawUrl}
                  alt="Crop source"
                  draggable={false}
                  className="max-h-[30dvh] sm:max-h-[42vh] w-auto block rounded"
                />

                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <defs>
                    <mask id="live-crop-mask">
                      <rect x="0" y="0" width="100" height="100" fill="white" />
                      <polygon points={polyPoints} fill="black" />
                    </mask>
                  </defs>
                  <rect
                    x="0"
                    y="0"
                    width="100"
                    height="100"
                    fill="rgba(15, 23, 42, 0.55)"
                    mask="url(#live-crop-mask)"
                  />
                  <polygon
                    points={polyPoints}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="0.9"
                    strokeLinejoin="round"
                  />
                </svg>

                {corners.map((pt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      setActiveDot(idx);
                    }}
                    style={{
                      left: `${pt.x * 100}%`,
                      top: `${pt.y * 100}%`,
                      transform: 'translate(-50%, -50%)'
                    }}
                    aria-label={`Corner ${idx + 1}`}
                    className={`absolute w-11 h-11 rounded-full flex items-center justify-center touch-none transition-transform ${
                      activeDot === idx ? 'scale-125' : 'hover:scale-110'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full bg-[#F59E0B] border-2 border-white shadow-lg block" />
                  </button>
                ))}
              </div>

              {/* Corner Zoom Loupe while dragging */}
              {activePt && (
                <div
                  className="absolute top-3 right-3 w-20 h-20 rounded-full border-2 border-amber-400 shadow-2xl overflow-hidden pointer-events-none bg-slate-950"
                  style={{
                    backgroundImage: `url(${rawUrl})`,
                    backgroundSize: '260% 260%',
                    backgroundPosition: `${activePt.x * 100}% ${activePt.y * 100}%`
                  }}
                >
                  <div className="w-full h-full flex items-center justify-center">
                    <span className="w-3 h-3 rounded-full border border-amber-400 bg-amber-400/30" />
                  </div>
                </div>
              )}
            </div>

            {/* Geometry Tools */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleAutoCrop}
                disabled={isDetecting}
                className="py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                {isDetecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                Auto-Crop
              </button>
              <button
                type="button"
                onClick={handleRotate}
                className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-4 h-4" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  setCropPresetMode('full');
                  setCorners(FULL_CORNERS.map(c => ({ ...c })));
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                  cropPresetMode === 'full'
                    ? 'bg-amber-50 border-amber-400 text-amber-900 font-extrabold'
                    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <Maximize2 className="w-4 h-4" />
                Full Image
              </button>
            </div>
          </div>

          {/* Right: Live Cropped Result + Color Filters */}
          <div className="lg:col-span-5 p-4 flex flex-col gap-3 bg-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 uppercase flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                Live Cropped Output
              </span>
              {isRendering && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />}
            </div>

            {/* Checkered Transparency Preview Box */}
            <div
              className="rounded-2xl border border-slate-200 p-3 flex items-center justify-center min-h-[190px]"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0'
              }}
            >
              {livePreviewUrl ? (
                <img
                  src={livePreviewUrl}
                  alt="Live cropped output"
                  className="max-h-[220px] w-auto object-contain rounded shadow-sm"
                />
              ) : (
                <span className="text-xs text-slate-400">Rendering preview...</span>
              )}
            </div>

            {/* Filters */}
            <div>
              <span className="text-[11px] font-bold text-slate-600 uppercase block mb-1.5">
                Color &amp; Scan Mode
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {FILTERS.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                      filter === f.id
                        ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{f.label}</div>
                    <div className="text-[10px] text-slate-500">{f.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Brightness & Contrast */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                  <span>Brightness</span>
                  <span>{brightness > 0 ? `+${brightness}` : brightness}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                  <span>Contrast</span>
                  <span>{contrast > 0 ? `+${contrast}` : contrast}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-white border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {totalCount > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Apply to:</span>
              <button
                type="button"
                onClick={() => setApplyScope('single')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                  applyScope === 'single'
                    ? 'bg-[#1E293B] text-white border-[#1E293B]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                This Only
              </button>
              {selectedCount > 1 && selectedCount < totalCount && (
                <button
                  type="button"
                  onClick={() => setApplyScope('selected')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border ${
                    applyScope === 'selected'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  {selectedCount} Selected
                </button>
              )}
              <button
                type="button"
                onClick={() => setApplyScope(selectedCount === totalCount && selectedCount > 1 ? 'selected' : 'all')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border ${
                  applyScope === 'all' || (applyScope === 'selected' && selectedCount === totalCount)
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                }`}
              >
                All {totalCount} Pages / Images
              </button>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isApplying}
              onClick={handleSave}
              className="px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
            >
              {isApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>
                {isApplying
                  ? (applyScope === 'single' ? 'Applying High-Res...' : 'Applying to All...')
                  : applyScope === 'all'
                    ? `Apply to All ${totalCount}`
                    : applyScope === 'selected' && selectedCount > 1
                      ? `Apply to ${selectedCount === totalCount ? `All ${totalCount}` : `${selectedCount} Selected`}`
                      : 'Apply Crop to Page'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
