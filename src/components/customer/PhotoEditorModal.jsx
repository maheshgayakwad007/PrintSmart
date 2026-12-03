import React, { useState, useRef, useEffect } from 'react';
import {
  X, RotateCw, Maximize2, Sparkles, Check, Wand2, SlidersHorizontal, Loader2
} from 'lucide-react';
import {
  DEFAULT_CORNERS,
  FULL_CORNERS,
  detectAutoEdges,
  rotateImage90,
  warpAndFilterIdCard
} from '../../utils/idCardCanvas';

const FILTERS = [
  { id: 'original', label: 'Original', desc: 'Natural colors' },
  { id: 'magic_color', label: 'Magic Color', desc: 'Bright & crisp' },
  { id: 'bw_scan', label: 'Crisp B&W Scan', desc: 'High-contrast doc' }
];

export default function PhotoEditorModal({
  isOpen,
  sideLabel = 'Front Side',
  initialImage,
  initialCorners,
  initialFilter = 'magic_color',
  onClose,
  onSave
}) {
  const [workingImage, setWorkingImage] = useState(initialImage);
  const [corners, setCorners] = useState(initialCorners || DEFAULT_CORNERS);
  const [filter, setFilter] = useState(initialFilter);
  const [activeHandle, setActiveHandle] = useState(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [warpedPreview, setWarpedPreview] = useState(null);

  const containerRef = useRef(null);

  useEffect(() => {
    if (isOpen && initialImage) {
      setWorkingImage(initialImage);
      setCorners(initialCorners || DEFAULT_CORNERS.map(c => ({ ...c })));
      setFilter(initialFilter || 'magic_color');
      setPreviewMode(false);
      setWarpedPreview(null);
    }
  }, [isOpen, initialImage, initialCorners, initialFilter]);

  if (!isOpen || !workingImage) return null;

  const updateCornerFromPointer = (clientX, clientY, handleIndex) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.min(0.99, Math.max(0.01, (clientX - rect.left) / rect.width));
    const ny = Math.min(0.99, Math.max(0.01, (clientY - rect.top) / rect.height));
    setCorners(prev => prev.map((pt, idx) => (idx === handleIndex ? { x: nx, y: ny } : pt)));
  };

  const handlePointerDown = (idx, e) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setActiveHandle(idx);
  };

  const handlePointerMove = (e) => {
    if (activeHandle === null) return;
    e.preventDefault();
    updateCornerFromPointer(e.clientX, e.clientY, activeHandle);
  };

  const handlePointerUp = () => {
    setActiveHandle(null);
  };

  const handleAutoEdges = async () => {
    setIsDetecting(true);
    setPreviewMode(false);
    try {
      const detected = await detectAutoEdges(workingImage);
      setCorners(detected);
    } finally {
      setIsDetecting(false);
    }
  };

  const handleFullPhoto = () => {
    setPreviewMode(false);
    setCorners(FULL_CORNERS.map(c => ({ ...c })));
  };

  const handleRotate = async () => {
    setIsProcessing(true);
    setPreviewMode(false);
    try {
      const rotated = await rotateImage90(workingImage);
      setWorkingImage(rotated);
      setCorners(DEFAULT_CORNERS.map(c => ({ ...c })));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTogglePreview = async (nextFilter = filter) => {
    setIsProcessing(true);
    try {
      const out = await warpAndFilterIdCard(workingImage, corners, nextFilter, 680, 429);
      setWarpedPreview(out);
      setPreviewMode(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyAndSave = async () => {
    setIsProcessing(true);
    try {
      const croppedDataUrl = await warpAndFilterIdCard(workingImage, corners, filter);
      onSave({
        rawImage: workingImage,
        corners,
        filter,
        croppedDataUrl
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const polyPoints = corners.map(c => `${c.x * 100},${c.y * 100}`).join(' ');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col">
      {/* Top Bar */}
      <div className="bg-[#1E293B] text-white px-4 py-3 flex items-center justify-between border-b border-slate-700">
        <div>
          <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider">ID Card Scanner & Crop</p>
          <h3 className="text-sm font-bold">Edit {sideLabel}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          aria-label="Close editor"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Canvas Workspace */}
      <div className="flex-1 overflow-hidden flex flex-col items-center justify-center p-4 bg-slate-900 select-none">
        {previewMode && warpedPreview ? (
          <div className="w-full max-w-md flex flex-col items-center gap-3">
            <div className="bg-white p-2 rounded-xl shadow-2xl border-2 border-amber-400 w-full">
              <img
                src={warpedPreview}
                alt="Cropped ID preview"
                className="w-full h-auto rounded-lg object-contain"
              />
            </div>
            <button
              type="button"
              onClick={() => setPreviewMode(false)}
              className="text-xs font-semibold text-amber-400 underline"
            >
              Back to 4-Corner Crop Adjust
            </button>
          </div>
        ) : (
          <div className="relative max-w-full max-h-[54vh] flex items-center justify-center">
            <div
              ref={containerRef}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative inline-block touch-none rounded-lg overflow-hidden shadow-2xl border border-slate-700"
            >
              <img
                src={workingImage}
                alt="Original ID upload"
                draggable={false}
                className="max-h-[52vh] max-w-[90vw] sm:max-w-lg w-auto h-auto block select-none"
              />

              {/* Darkened Outside Mask + Quad Outline */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <defs>
                  <mask id="id-crop-mask">
                    <rect x="0" y="0" width="100" height="100" fill="white" />
                    <polygon points={polyPoints} fill="black" />
                  </mask>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width="100"
                  height="100"
                  fill="rgba(15, 23, 42, 0.58)"
                  mask="url(#id-crop-mask)"
                />
                <polygon
                  points={polyPoints}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                />
              </svg>

              {/* 4 Draggable Corner Handles */}
              {corners.map((pt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onPointerDown={(e) => handlePointerDown(idx, e)}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                    transform: 'translate(-50%, -50%)'
                  }}
                  aria-label={`Corner ${idx + 1}`}
                  className={`absolute w-8 h-8 rounded-full flex items-center justify-center touch-none transition-transform ${
                    activeHandle === idx ? 'scale-125' : 'hover:scale-110'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-amber-500 border-2 border-white shadow-lg block" />
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="text-[11px] text-slate-400 mt-3 text-center">
          Drag the 4 amber corner dots to align with the edges of your ID card
        </p>
      </div>

      {/* Bottom Controls */}
      <div className="bg-white border-t border-slate-200 px-4 pt-3 pb-4 space-y-3">
        {/* Geometry Tools Row */}
        <div className="grid grid-cols-4 gap-2 max-w-lg mx-auto">
          <button
            type="button"
            onClick={handleAutoEdges}
            disabled={isDetecting || isProcessing}
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-slate-700 text-xs font-semibold gap-1"
          >
            {isDetecting ? <Loader2 className="w-4 h-4 animate-spin text-amber-500" /> : <Wand2 className="w-4 h-4 text-amber-600" />}
            <span>Auto-edges</span>
          </button>

          <button
            type="button"
            onClick={handleRotate}
            disabled={isProcessing}
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold gap-1"
          >
            <RotateCw className="w-4 h-4 text-slate-700" />
            <span>Rotate 90°</span>
          </button>

          <button
            type="button"
            onClick={handleFullPhoto}
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold gap-1"
          >
            <Maximize2 className="w-4 h-4 text-slate-700" />
            <span>Full Photo</span>
          </button>

          <button
            type="button"
            onClick={() => handleTogglePreview(filter)}
            disabled={isProcessing}
            className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-xs font-semibold gap-1 ${
              previewMode
                ? 'border-amber-500 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Preview</span>
          </button>
        </div>

        {/* Filter Pills */}
        <div className="max-w-lg mx-auto">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span className="text-xs font-bold text-slate-700">Document Scan Filter</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FILTERS.map(f => {
              const selected = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFilter(f.id);
                    if (previewMode) handleTogglePreview(f.id);
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                    selected
                      ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className={`text-xs font-bold ${selected ? 'text-amber-900' : 'text-slate-800'}`}>
                    {f.label}
                  </div>
                  <div className="text-[10px] text-slate-500">{f.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Confirm Crop CTA */}
        <div className="max-w-lg mx-auto flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyAndSave}
            disabled={isProcessing}
            className="flex-1 py-3 px-4 rounded-xl bg-[#F59E0B] hover:bg-amber-600 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing 300-DPI Crop...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Crop & Place on A4 Sheet</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
