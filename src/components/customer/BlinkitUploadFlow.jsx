import React, { useState, useRef } from 'react';
import {
  Upload, Camera, FileText, CreditCard, Trash2, Plus, Minus,
  Send, ShieldCheck, CheckCircle2, Loader2, Sparkles, User, MessageSquare, Move
} from 'lucide-react';
import { loadPdfDocument, renderPdfPageToDataUrl } from '../../utils/pdfEngine';
import { readFileRawLosslessDataUrl } from '../../utils/idCardCanvas';
import { uploadLargeDataUrlIfNeeded } from '../../utils/api';
import FreePageLayoutStudio from '../shared/FreePageLayoutStudio';

function formatBytes(bytes) {
  if (!bytes) return 'Original';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BlinkitUploadFlow({ shop, onSubmitOrder, isSubmitting }) {
  const [mode, setMode] = useState('files'); // 'files' | 'id_card'
  const [files, setFiles] = useState([]);
  // { id, name, mime, size, isPdf, pagesCount, dataUrl, previewDataUrl }

  const [paperSize, setPaperSize] = useState('A4');
  const [colorMode, setColorMode] = useState('bw');
  const [printSides, setPrintSides] = useState('single');
  const [copies, setCopies] = useState(1);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [isReading, setIsReading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [showLayoutStudio, setShowLayoutStudio] = useState(false);
  const [layoutPreset, setLayoutPreset] = useState('side_by_side'); // 'side_by_side' | 'up_down' | 'separate_pages'
  const [studioSession, setStudioSession] = useState(1);
  const [customLayout, setCustomLayout] = useState(null);

  const multiFileRef = useRef(null);
  const cameraFileRef = useRef(null);
  const idFrontRef = useRef(null);
  const idBackRef = useRef(null);

  const processSelectedFiles = async (fileList, slotTag = null) => {
    const picked = Array.from(fileList || []);
    if (picked.length === 0) return;

    setIsReading(true);
    try {
      const processed = [];
      for (const file of picked) {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        // Exact original file bytes — 0% compression / 0% resizing
        const rawDataUrl = await readFileRawLosslessDataUrl(file);
        let pagesCount = 1;
        let previewDataUrl = isPdf ? '' : rawDataUrl;

        if (isPdf) {
          try {
            const loaded = await loadPdfDocument(file);
            pagesCount = loaded.pageCount;
            previewDataUrl = (await renderPdfPageToDataUrl(loaded.pdfDoc, 1, 0.7)) || '';
          } catch {
            pagesCount = 1;
          }
        }

        processed.push({
          id: slotTag || `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          slotTag,
          name: slotTag ? `${slotTag.toUpperCase()}_${file.name}` : file.name,
          mime: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
          size: file.size,
          isPdf,
          pagesCount,
          dataUrl: rawDataUrl,
          previewDataUrl
        });
      }

      if (slotTag) {
        setFiles(prev => {
          const filtered = prev.filter(item => item.slotTag !== slotTag);
          const merged = [...filtered, ...processed];
          return merged.sort((a, b) => (a.slotTag === 'front' ? -1 : b.slotTag === 'front' ? 1 : 0));
        });
      } else {
        setFiles(prev => [...prev, ...processed]);
      }
      setCustomLayout(null);
    } finally {
      setIsReading(false);
    }
  };

  const removeFile = (id) => {
    setFiles(prev => prev.filter(f => f.id !== id));
    setCustomLayout(null);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (files.length === 0 || isSubmitting) return;

    setUploadProgress('Sending original quality files...');
    try {
      const preparedFiles = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setUploadProgress(`Uploading ${i + 1}/${files.length} (Lossless)...`);
        const uploadedUrlOrData = await uploadLargeDataUrlIfNeeded(f.dataUrl, shop?.id);
        preparedFiles.push({
          id: f.id,
          name: f.name,
          mime: f.mime,
          size: f.size,
          isPdf: f.isPdf,
          pagesCount: f.pagesCount,
          dataUrl: uploadedUrlOrData,
          previewDataUrl: f.isPdf ? f.previewDataUrl : uploadedUrlOrData
        });
      }

      const first = preparedFiles[0];
      const totalPages = customLayout?.pageCount
        || preparedFiles.reduce((acc, f) => acc + (f.pagesCount || 1), 0);
      const isIdMode = mode === 'id_card';

      const presetLabel = layoutPreset === 'up_down'
        ? 'Front & Back Up-Down (1 Page)'
        : layoutPreset === 'separate_pages'
          ? 'Front on Page 1, Back on Page 2'
          : 'Front & Back Side-by-Side (1 Page)';

      let customPrintUrl = '';
      let customPreviewUrl = '';
      let layoutItemsForMeta = null;

      if (customLayout?.printDataUrl) {
        setUploadProgress('Uploading custom sheet layout...');
        customPrintUrl = await uploadLargeDataUrlIfNeeded(customLayout.printDataUrl, shop?.id);
        customPreviewUrl = customLayout.previewDataUrl || customPrintUrl;
        layoutItemsForMeta = customLayout.items?.map((it, idx) => {
          const matchedFile = preparedFiles.find(pf => pf.id === it.sourceFileId || pf.id === it.id)
            || preparedFiles[idx]
            || preparedFiles[0];
          return {
            id: it.id,
            sourceFileId: it.sourceFileId || matchedFile?.id,
            label: it.label,
            pageIndex: it.pageIndex || 1,
            x: it.x,
            y: it.y,
            w: it.w,
            h: it.h,
            rotation: it.rotation,
            filter: it.filter,
            brightness: it.brightness,
            contrast: it.contrast,
            corners: it.corners,
            aspectRatio: it.aspectRatio,
            naturalWidth: it.naturalWidth,
            naturalHeight: it.naturalHeight,
            rawUrl: matchedFile?.dataUrl || ''
          };
        });
      }

      await onSubmitOrder({
        customer_name: customerName.trim() || 'Walk-in Customer',
        customer_phone: customerPhone.trim(),
        service_type: isIdMode ? 'id_card' : (first.isPdf ? 'standard_doc' : 'image_or_id'),
        id_doc_label: isIdMode
          ? `ID Card Copy (${presetLabel})`
          : (preparedFiles.length > 1 ? `${preparedFiles.length} Files Shared` : first.name),
        paper_size: customLayout?.paperSize || paperSize,
        color_mode: customLayout?.colorMode || colorMode,
        print_sides: layoutPreset === 'separate_pages' ? 'double' : printSides,
        pages_count: totalPages,
        copies,
        file_name: first.name,
        files: preparedFiles,
        previewDataUrl: customPreviewUrl,
        printAssetDataUrl: customPrintUrl,
        editMeta: {
          layoutPreset,
          isMultiPagePdf: Boolean(customLayout?.isMultiPagePdf),
          paperSize: customLayout?.paperSize || paperSize,
          orientation: customLayout?.orientation || 'portrait',
          colorMode: customLayout?.colorMode || colorMode,
          showCutGuides: customLayout?.showCutGuides ?? isIdMode,
          ...(layoutItemsForMeta ? { layoutItems: layoutItemsForMeta } : {})
        },
        notes: [notes.trim(), isIdMode || imageFiles.length >= 2 ? `Layout: ${presetLabel}` : '']
          .filter(Boolean)
          .join(' • ')
      });
    } finally {
      setUploadProgress('');
    }
  };

  const frontFile = files.find(f => f.slotTag === 'front');
  const backFile = files.find(f => f.slotTag === 'back');
  const totalPages = files.reduce((acc, f) => acc + (f.pagesCount || 1), 0);
  const imageFiles = files.filter(f => !f.isPdf);

  return (
    <form onSubmit={handleSend} className="space-y-4 pb-28">
      {/* Privacy & Zero-Compression Banner */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5">
        <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
        <div className="text-[11px] leading-snug text-emerald-950">
          <span className="font-extrabold">100% Original Quality &amp; Private:</span> Files upload with zero compression and auto-delete after printing / 2 hours.
        </div>
      </div>

      {/* Mode Switcher (Blinkit/Zepto Card Tabs) */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setMode('files');
            setFiles([]);
          }}
          className={`p-3.5 rounded-2xl border-2 text-left transition-all ${
            mode === 'files'
              ? 'border-[#F59E0B] bg-amber-50/70 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <span className="text-sm font-extrabold text-slate-900">Docs &amp; Photos</span>
          </div>
          <p className="text-[11px] text-slate-600 mt-1.5">
            Upload PDFs, images, forms or screenshots as-is
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('id_card');
            setFiles([]);
          }}
          className={`p-3.5 rounded-2xl border-2 text-left transition-all ${
            mode === 'id_card'
              ? 'border-[#F59E0B] bg-amber-50/70 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <span className="text-sm font-extrabold text-slate-900">ID Card Copy</span>
          </div>
          <p className="text-[11px] text-slate-600 mt-1.5">
            Just snap Front &amp; Back — owner crops &amp; aligns
          </p>
        </button>
      </div>

      {/* Upload Area */}
      {mode === 'files' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => multiFileRef.current?.click()}
              disabled={isReading}
              className="col-span-2 py-4 px-3 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/50 hover:bg-amber-50 flex flex-col items-center justify-center gap-1.5 text-center"
            >
              {isReading ? (
                <Loader2 className="w-6 h-6 text-amber-600 animate-spin" />
              ) : (
                <Upload className="w-6 h-6 text-amber-600" />
              )}
              <span className="text-xs font-extrabold text-slate-900">
                {isReading ? 'Reading Original File...' : 'Upload PDFs or Images'}
              </span>
              <span className="text-[10px] text-slate-500">Select 1 or multiple files • Lossless</span>
            </button>

            <button
              type="button"
              onClick={() => cameraFileRef.current?.click()}
              disabled={isReading}
              className="py-4 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex flex-col items-center justify-center gap-1.5"
            >
              <Camera className="w-6 h-6 text-slate-700" />
              <span className="text-xs font-bold text-slate-800">Camera</span>
              <span className="text-[10px] text-slate-500">Snap doc</span>
            </button>
          </div>

          <input
            ref={multiFileRef}
            type="file"
            multiple
            accept=".pdf,application/pdf,image/*"
            className="hidden"
            onChange={(e) => {
              processSelectedFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraFileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              processSelectedFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Selected Files Preview List */}
          {files.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>{files.length} {files.length === 1 ? 'File' : 'Files'} Ready ({totalPages} {totalPages === 1 ? 'pg' : 'pgs'})</span>
                <span className="text-emerald-600 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Full Quality
                </span>
              </div>
              {files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                >
                  <div className="w-11 h-14 rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
                    {f.previewDataUrl ? (
                      <img src={f.previewDataUrl} alt={f.name} className="w-full h-full object-cover" />
                    ) : (
                      <FileText className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{f.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {formatBytes(f.size)} • {f.isPdf ? `${f.pagesCount} pages PDF` : 'Original Image'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(f.id)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                    aria-label="Remove file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Fast 2-Tap ID Card Upload (Zero Cropping Stress for Customer!) */
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="text-xs text-slate-600">
            Upload Front &amp; Back photos, then tap <span className="font-bold text-slate-900">Position &amp; Crop on {paperSize}</span> to place Side 1 &amp; Side 2 exactly where you want!
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { tag: 'front', label: 'Front Side', req: 'Required', file: frontFile, ref: idFrontRef },
              { tag: 'back', label: 'Back Side', req: 'Optional', file: backFile, ref: idBackRef }
            ].map((slot) => (
              <div
                key={slot.tag}
                className={`rounded-xl border-2 p-3 flex flex-col justify-between gap-2 ${
                  slot.file ? 'border-emerald-400 bg-emerald-50/40' : 'border-dashed border-slate-300 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900">{slot.label}</span>
                  <span className="text-[10px] font-bold text-slate-500">{slot.req}</span>
                </div>

                {slot.file ? (
                  <div className="space-y-2">
                    <div className="relative aspect-[1.58/1] rounded-lg overflow-hidden border border-slate-200 bg-white">
                      <img src={slot.file.previewDataUrl} alt={slot.label} className="w-full h-full object-cover" />
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 bg-white rounded-full absolute top-1 right-1" />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(slot.file.id)}
                      className="w-full py-1.5 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-bold"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => slot.ref.current?.click()}
                    className="py-5 rounded-lg bg-white border border-slate-200 hover:border-amber-400 flex flex-col items-center justify-center gap-1"
                  >
                    <Camera className="w-5 h-5 text-amber-600" />
                    <span className="text-[11px] font-bold text-slate-800">Photo / Gallery</span>
                  </button>
                )}

                <input
                  ref={slot.ref}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    processSelectedFiles(e.target.files, slot.tag);
                    e.target.value = '';
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Customer Live Page Position & 4-Dot Crop Card (for any uploaded images / ID cards) */}
      {imageFiles.length > 0 && (
        <div className="bg-white rounded-2xl border-2 border-amber-300 p-3.5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                Choose Placement &amp; Customize on {customLayout?.paperSize || paperSize}
              </h3>
              <p className="text-[11px] text-slate-500">
                Pick how Front &amp; Back print, or drag freely anywhere on the page
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStudioSession(s => s + 1);
                setShowLayoutStudio(true);
              }}
              className="shrink-0 px-3 py-2 rounded-xl bg-[#1E293B] hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              <Move className="w-3.5 h-3.5 text-amber-400" />
              {customLayout ? 'Edit Layout' : 'Move & Crop'}
            </button>
          </div>

          {/* Requirement Buttons for 2+ Images / Front & Back ID */}
          {imageFiles.length >= 2 && (
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'side_by_side', title: 'Side-by-Side', sub: '1 Page' },
                { id: 'up_down', title: 'Up & Down', sub: '1 Page' },
                { id: 'separate_pages', title: 'Front Pg1 / Back Pg2', sub: '2 Pages' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLayoutPreset(opt.id);
                    setCustomLayout(null);
                    if (opt.id === 'separate_pages') setPrintSides('double');
                  }}
                  className={`p-2 rounded-xl border text-center transition-all ${
                    layoutPreset === opt.id
                      ? 'bg-[#1E293B] text-white border-[#1E293B]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50'
                  }`}
                >
                  <div className="text-[11px] font-extrabold leading-tight">{opt.title}</div>
                  <div className={`text-[9px] mt-0.5 ${layoutPreset === opt.id ? 'text-amber-300' : 'text-slate-500'}`}>
                    {opt.sub}
                  </div>
                </button>
              ))}
            </div>
          )}

          {customLayout?.previewDataUrl && (
            <div className="bg-slate-100 rounded-xl p-2.5 flex flex-col items-center border border-slate-200">
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {(customLayout.pagePreviews?.length ? customLayout.pagePreviews : [customLayout.previewDataUrl]).map((pUrl, i) => (
                  <div key={i} className="text-center">
                    <img
                      src={pUrl}
                      alt={`Custom sheet page ${i + 1}`}
                      className="max-h-44 w-auto rounded shadow-sm border border-slate-300 bg-white"
                    />
                    {customLayout.pagePreviews?.length > 1 && (
                      <span className="text-[10px] font-bold text-slate-600 block mt-1">
                        {i === 0 ? 'Page 1 (Front)' : 'Page 2 (Back)'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <span className="text-[10px] font-bold text-emerald-700 mt-1.5">
                Custom {customLayout.paperSize} ({customLayout.pageCount || 1} {(customLayout.pageCount || 1) === 1 ? 'Page' : 'Pages'}) Ready!
              </span>
            </div>
          )}
        </div>
      )}

      {/* Blinkit-Style Quick Print Preferences */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-extrabold text-slate-900">Copies</span>
          <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setCopies(c => Math.max(1, c - 1))}
              className="w-8 h-8 rounded-lg bg-white shadow-xs flex items-center justify-center text-slate-800"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center font-extrabold text-slate-900 text-sm">{copies}</span>
            <button
              type="button"
              onClick={() => setCopies(c => Math.min(100, c + 1))}
              className="w-8 h-8 rounded-lg bg-white shadow-xs flex items-center justify-center text-slate-800"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Color</span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'bw', label: 'B&W' },
                { id: 'color', label: 'Colour' }
              ].map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorMode(c.id)}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    colorMode === c.id
                      ? 'bg-[#1E293B] text-white border-[#1E293B]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Sides</span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'single', label: 'Single' },
                { id: 'double', label: 'Double' }
              ].map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setPrintSides(s.id)}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    printSides === s.id
                      ? 'bg-[#1E293B] text-white border-[#1E293B]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <span className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Paper Size</span>
          <div className="grid grid-cols-3 gap-1.5">
            {['A4', 'A3', 'Legal'].map(sz => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  paperSize === sz
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Optional Name & Note */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="relative">
            <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Your Name (opt.)"
              className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-amber-500"
            />
          </div>
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Mobile (optional)"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>
        <div className="relative">
          <MessageSquare className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note for shop owner (e.g. fit in half page, glossy, laminate)"
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Sticky Send CTA */}
      <div className="fixed bottom-16 left-0 right-0 z-30 px-4">
        <div className="max-w-md mx-auto">
          <button
            type="submit"
            disabled={files.length === 0 || isSubmitting}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#F59E0B] hover:bg-amber-500 disabled:bg-slate-300 disabled:text-slate-500 text-slate-950 font-extrabold text-base shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-all"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>{uploadProgress || 'Sending to Print Shop...'}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>
                  {files.length > 0
                    ? `Send ${files.length} ${files.length === 1 ? 'File' : 'Files'} to Printer`
                    : 'Upload File or ID to Send'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Customer Free-Form Live Page Layout & 4-Dot Crop Studio */}
      <FreePageLayoutStudio
        isOpen={showLayoutStudio}
        sessionKey={`cust-${studioSession}-${layoutPreset}`}
        title={`Place & Crop on ${paperSize} Sheet`}
        sourceImages={imageFiles.map((f, idx) => ({
          id: f.id,
          label: f.slotTag === 'front'
            ? 'Front Side'
            : f.slotTag === 'back'
              ? 'Back Side'
              : `Image ${idx + 1}`,
          url: f.dataUrl
        }))}
        initialItems={customLayout?.items || null}
        initialPaperSize={customLayout?.paperSize || paperSize}
        initialOrientation={customLayout?.orientation || 'portrait'}
        initialColorMode={customLayout?.colorMode || colorMode}
        initialCopies={copies}
        initialLayoutPreset={layoutPreset}
        isIdMode={mode === 'id_card'}
        showPrintButton={false}
        onClose={() => setShowLayoutStudio(false)}
        onSave={(result) => {
          setCustomLayout(result);
          setPaperSize(result.paperSize);
          setColorMode(result.colorMode);
          if (result.copies) setCopies(result.copies);
          if ((result.pageCount || 1) > 1) {
            setLayoutPreset('separate_pages');
            setPrintSides('double');
          }
          setShowLayoutStudio(false);
        }}
      />
    </form>
  );
}
