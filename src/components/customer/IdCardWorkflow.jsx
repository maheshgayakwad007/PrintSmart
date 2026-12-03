import React, { useState, useEffect, useRef } from 'react';
import {
  Camera, Image as ImageIcon, Edit3, Trash2, CheckCircle2,
  Minus, Plus, ArrowRight, CreditCard, Sparkles, Loader2
} from 'lucide-react';
import PhotoEditorModal from './PhotoEditorModal';
import {
  readFileAsNormalizedDataUrl,
  composeIdCardsToA4,
  DEFAULT_CORNERS
} from '../../utils/idCardCanvas';

const ID_TYPES = [
  'Aadhar Card Copy',
  'PAN Card Copy',
  'Voter ID Copy',
  'Driving License Copy',
  'Visiting Card Copy'
];

function generateDemoIdPhotoDataUrl(side = 'front', docType = 'Aadhar Card Copy') {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 660;
  const ctx = canvas.getContext('2d');

  // Desk background
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Draw slightly tilted card in middle so Auto-edges & perspective crop shine
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-0.035);
  const w = 720;
  const h = 454;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 20);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Header band
  ctx.fillStyle = docType.includes('PAN') ? '#0284C7' : '#EA580C';
  ctx.fillRect(-w / 2, -h / 2, w, 58);
  ctx.fillStyle = '#16A34A';
  ctx.fillRect(-w / 2, -h / 2 + 58, w, 12);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    side === 'front' ? `${docType.replace(' Copy', '').toUpperCase()} - FRONT` : `${docType.replace(' Copy', '').toUpperCase()} - BACK`,
    0,
    -h / 2 + 39
  );

  if (side === 'front') {
    // Photo box
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-w / 2 + 34, -h / 2 + 102, 145, 178);
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.arc(-w / 2 + 106, -h / 2 + 165, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-w / 2 + 106, -h / 2 + 245, 48, 30, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Details
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'left';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('Rohan Deshmukh', -w / 2 + 210, -h / 2 + 140);
    ctx.font = '20px Arial, sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('DOB: 14/08/1996', -w / 2 + 210, -h / 2 + 185);
    ctx.fillText('Gender: MALE', -w / 2 + 210, -h / 2 + 220);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('4829 7310 5521', 0, h / 2 - 48);
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'left';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('Address:', -w / 2 + 36, -h / 2 + 125);
    ctx.font = '19px Arial, sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('S/O Suresh Deshmukh, Flat 402,', -w / 2 + 36, -h / 2 + 162);
    ctx.fillText('Prabhat Road, Lane 5, Pune,', -w / 2 + 36, -h / 2 + 194);
    ctx.fillText('Maharashtra - 411004', -w / 2 + 36, -h / 2 + 226);

    // Mock QR box
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(w / 2 - 190, -h / 2 + 100, 150, 150);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(w / 2 - 170, -h / 2 + 120, 40, 40);
    ctx.fillRect(w / 2 - 100, -h / 2 + 120, 40, 40);
    ctx.fillRect(w / 2 - 170, -h / 2 + 190, 40, 40);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('4829 7310 5521', 0, h / 2 - 48);
  }
  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.92);
}

export default function IdCardWorkflow({ shop, paperSize, onProceed }) {
  const [docType, setDocType] = useState(ID_TYPES[0]);
  const [frontSlot, setFrontSlot] = useState(null); // { rawImage, corners, filter, croppedDataUrl }
  const [backSlot, setBackSlot] = useState(null);
  const [colorMode, setColorMode] = useState('color'); // 'bw' | 'color'
  const [copies, setCopies] = useState(1);

  const [a4Result, setA4Result] = useState({ previewDataUrl: '', printDataUrl: '' });
  const [isComposing, setIsComposing] = useState(false);

  const [editorState, setEditorState] = useState({
    isOpen: false,
    side: 'front',
    initialImage: null,
    initialCorners: null,
    initialFilter: 'magic_color'
  });

  const frontCamRef = useRef(null);
  const frontGalRef = useRef(null);
  const backCamRef = useRef(null);
  const backGalRef = useRef(null);

  // Re-compose 300-DPI A4 sheet whenever cropped front/back or colorMode changes
  useEffect(() => {
    let cancelled = false;
    async function rebuildSheet() {
      if (!frontSlot?.croppedDataUrl) {
        setA4Result({ previewDataUrl: '', printDataUrl: '' });
        return;
      }
      setIsComposing(true);
      try {
        const result = await composeIdCardsToA4({
          frontUrl: frontSlot.croppedDataUrl,
          backUrl: backSlot?.croppedDataUrl || null,
          colorMode,
          showCutGuides: true
        });
        if (!cancelled) {
          setA4Result(result);
        }
      } finally {
        if (!cancelled) setIsComposing(false);
      }
    }
    rebuildSheet();
    return () => { cancelled = true; };
  }, [frontSlot?.croppedDataUrl, backSlot?.croppedDataUrl, colorMode]);

  const handleFilePicked = async (side, file) => {
    if (!file) return;
    const normalized = await readFileAsNormalizedDataUrl(file);
    setEditorState({
      isOpen: true,
      side,
      initialImage: normalized,
      initialCorners: DEFAULT_CORNERS.map(c => ({ ...c })),
      initialFilter: colorMode === 'bw' ? 'bw_scan' : 'magic_color'
    });
  };

  const handleLoadSample = async () => {
    const frontRaw = generateDemoIdPhotoDataUrl('front', docType);
    const backRaw = generateDemoIdPhotoDataUrl('back', docType);
    // Open editor on front immediately or set both cropped cleanly
    setEditorState({
      isOpen: true,
      side: 'front',
      initialImage: frontRaw,
      initialCorners: [
        { x: 0.12, y: 0.14 },
        { x: 0.87, y: 0.12 },
        { x: 0.89, y: 0.85 },
        { x: 0.14, y: 0.87 }
      ],
      initialFilter: colorMode === 'bw' ? 'bw_scan' : 'magic_color',
      queuedBackRaw: backRaw
    });
  };

  const handleEditorSave = (payload) => {
    const side = editorState.side;
    if (side === 'front') {
      setFrontSlot(payload);
    } else {
      setBackSlot(payload);
    }

    if (editorState.queuedBackRaw && side === 'front') {
      const nextRaw = editorState.queuedBackRaw;
      setEditorState({
        isOpen: true,
        side: 'back',
        initialImage: nextRaw,
        initialCorners: [
          { x: 0.12, y: 0.14 },
          { x: 0.87, y: 0.12 },
          { x: 0.89, y: 0.85 },
          { x: 0.14, y: 0.87 }
        ],
        initialFilter: payload.filter
      });
    } else {
      setEditorState(prev => ({ ...prev, isOpen: false, queuedBackRaw: null }));
    }
  };

  const canContinue = Boolean(frontSlot?.croppedDataUrl) && !isComposing;

  return (
    <div className="space-y-4 pb-24">
      {/* ID Card Type Pills */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-amber-600" />
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">Select ID Document</span>
          </div>
          {!frontSlot && (
            <button
              type="button"
              onClick={handleLoadSample}
              className="text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              Try Demo ID
            </button>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {ID_TYPES.map((type) => {
            const active = docType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setDocType(type)}
                className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                  active
                    ? 'bg-[#1E293B] text-white border-[#1E293B]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {type.replace(' Copy', '')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Front & Back Side-by-Side Upload Slots */}
      <div className="grid grid-cols-2 gap-3">
        {[
          {
            key: 'front',
            title: 'Front Side',
            required: true,
            slot: frontSlot,
            setSlot: setFrontSlot,
            camRef: frontCamRef,
            galRef: frontGalRef
          },
          {
            key: 'back',
            title: 'Back Side',
            required: false,
            slot: backSlot,
            setSlot: setBackSlot,
            camRef: backCamRef,
            galRef: backGalRef
          }
        ].map((item) => (
          <div
            key={item.key}
            className={`bg-white rounded-2xl border-2 p-3 flex flex-col justify-between transition-all ${
              item.slot ? 'border-emerald-400 shadow-xs' : 'border-dashed border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800">{item.title}</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  item.required
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {item.required ? 'Required' : 'Optional'}
              </span>
            </div>

            {item.slot?.croppedDataUrl ? (
              <div className="space-y-2">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-[1.586/1]">
                  <img
                    src={item.slot.croppedDataUrl}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-1.5 right-1.5 bg-emerald-500 text-white rounded-full p-0.5 shadow">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEditorState({
                        isOpen: true,
                        side: item.key,
                        initialImage: item.slot.rawImage,
                        initialCorners: item.slot.corners,
                        initialFilter: item.slot.filter
                      })
                    }
                    className="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> Crop
                  </button>
                  <button
                    type="button"
                    onClick={() => item.setSlot(null)}
                    className="py-1.5 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 py-2">
                <button
                  type="button"
                  onClick={() => item.camRef.current?.click()}
                  className="w-full py-2.5 px-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4 text-amber-600" />
                  <span>Open Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => item.galRef.current?.click()}
                  className="w-full py-2 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                  <span>Gallery</span>
                </button>

                <input
                  ref={item.camRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    handleFilePicked(item.key, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={item.galRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleFilePicked(item.key, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Live A4 Sheet Preview */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Live {paperSize} Print Sheet Preview
            </h3>
            <p className="text-[11px] text-slate-500">
              Exact ISO ID-1 scale (85.6mm × 53.98mm) • 300 DPI ready
            </p>
          </div>
          {isComposing && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-1 rounded-full">
              <Loader2 className="w-3 h-3 animate-spin" /> Rendering
            </span>
          )}
        </div>

        <div className="bg-slate-100 rounded-xl p-3 flex justify-center border border-slate-200">
          {a4Result.previewDataUrl ? (
            <div className="bg-white shadow-md border border-slate-300 rounded-sm overflow-hidden max-w-[230px] w-full aspect-[210/297]">
              <img
                src={a4Result.previewDataUrl}
                alt="Live A4 ID Card Sheet Preview"
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="bg-white border border-dashed border-slate-300 rounded-sm max-w-[230px] w-full aspect-[210/297] p-3 flex flex-col">
              <div className="grid grid-cols-2 gap-2 mt-2">
                <div className="aspect-[1.586/1] rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[9px] font-semibold text-slate-400">
                  FRONT ID
                </div>
                <div className="aspect-[1.586/1] rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[9px] font-semibold text-slate-400">
                  BACK ID
                </div>
              </div>
              <div className="flex-1 flex items-center justify-center text-center px-3">
                <p className="text-[11px] text-slate-400">
                  Upload Front Side photo to auto-align onto your {paperSize} sheet
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Color Mode & Copies Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-3.5">
        <div>
          <label className="text-xs font-bold text-slate-800 uppercase tracking-wide block mb-2">
            Print Color Mode
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setColorMode('bw')}
              className={`p-3 rounded-xl border text-left transition-all ${
                colorMode === 'bw'
                  ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">B&W</span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                  Laser
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Crisp laser black &amp; white</p>
            </button>

            <button
              type="button"
              onClick={() => setColorMode('color')}
              className={`p-3 rounded-xl border text-left transition-all ${
                colorMode === 'color'
                  ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Colour</span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950">
                  Full HD
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Full vibrant photo quality</p>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div>
            <span className="text-sm font-bold text-slate-900">Number of Copies</span>
            <p className="text-[11px] text-slate-500">{paperSize} Sheet • Side-by-side ID layout</p>
          </div>
          <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setCopies(c => Math.max(1, c - 1))}
              className="w-9 h-9 rounded-lg bg-white shadow-xs flex items-center justify-center text-slate-800 hover:bg-slate-50"
              aria-label="Decrease copies"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center font-extrabold text-slate-900 text-sm">{copies}</span>
            <button
              type="button"
              onClick={() => setCopies(c => Math.min(50, c + 1))}
              className="w-9 h-9 rounded-lg bg-white shadow-xs flex items-center justify-center text-slate-800 hover:bg-slate-50"
              aria-label="Increase copies"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Bottom CTA */}
      <div className="fixed bottom-16 left-0 right-0 z-30 px-4 pointer-events-none">
        <div className="max-w-md mx-auto pointer-events-auto">
          <button
            type="button"
            disabled={!canContinue}
            onClick={() =>
              onProceed({
                service_type: 'id_card',
                id_doc_label: docType,
                paper_size: paperSize,
                color_mode: colorMode,
                print_sides: 'single',
                pages_count: 1,
                copies,
                file_name: `${docType.toLowerCase().replace(/\s+/g, '-')}-a4.png`,
                previewDataUrl: a4Result.previewDataUrl,
                printAssetDataUrl: a4Result.printDataUrl
              })
            }
            className="w-full py-3.5 px-5 rounded-2xl bg-[#F59E0B] hover:bg-amber-500 disabled:bg-slate-300 disabled:text-slate-500 text-slate-950 font-extrabold text-base shadow-lg shadow-amber-500/20 flex items-center justify-between transition-all"
          >
            <span>{canContinue ? 'Continue to Share' : 'Upload Front ID to Continue'}</span>
            <span className="flex items-center gap-1.5">
              <span>{copies} {copies === 1 ? 'Copy' : 'Copies'}</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      </div>

      {/* Photo Editor Modal */}
      <PhotoEditorModal
        isOpen={editorState.isOpen}
        sideLabel={editorState.side === 'front' ? 'Front Side' : 'Back Side'}
        initialImage={editorState.initialImage}
        initialCorners={editorState.initialCorners}
        initialFilter={editorState.initialFilter}
        onClose={() => setEditorState(prev => ({ ...prev, isOpen: false, queuedBackRaw: null }))}
        onSave={handleEditorSave}
      />
    </div>
  );
}
