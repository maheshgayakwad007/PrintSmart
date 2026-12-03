import React, { useState, useRef } from 'react';
import {
  FileText, Upload, Minus, Plus, ArrowRight, CheckCircle2, Loader2, Sparkles
} from 'lucide-react';
import { loadPdfDocument, renderPdfPageToDataUrl } from '../../utils/pdfEngine';
import { loadImageElement } from '../../utils/idCardCanvas';

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function generateSampleDocPreview() {
  const canvas = document.createElement('canvas');
  canvas.width = 794;
  canvas.height = 1123;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(60, 70, 674, 68);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('PROJECT REPORT — COMPUTER NETWORKS', 86, 112);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText('1. Executive Summary & Architecture Overview', 60, 190);
  ctx.fillStyle = '#64748B';
  ctx.font = '15px Arial, sans-serif';
  for (let i = 0; i < 14; i++) {
    ctx.fillRect(60, 225 + i * 34, i % 4 === 3 ? 440 : 660, 12);
  }
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(60, 730, 674, 210);
  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('Sample 4-Page PDF Document Ready for Shop Print', 95, 842);
  return canvas.toDataURL('image/png');
}

export default function StandardPrintCard({ shop, paperSize, onProceed }) {
  const [docState, setDocState] = useState(null);
  // { fileName, pagesCount, previewDataUrl, printAssetDataUrl }
  const [colorMode, setColorMode] = useState('bw');
  const [printSides, setPrintSides] = useState('single');
  const [copies, setCopies] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileRef = useRef(null);

  const handleFileChange = async (file) => {
    if (!file) return;
    setErrorMsg('');
    setIsLoading(true);
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const loaded = await loadPdfDocument(file);
        const page1Url = await renderPdfPageToDataUrl(loaded.pdfDoc, 1, 1.0);
        const pdfDataUrl = await fileToDataUrl(file);
        setDocState({
          fileName: file.name,
          pagesCount: loaded.pageCount,
          previewDataUrl: page1Url,
          printAssetDataUrl: pdfDataUrl
        });
      } else {
        const imgUrl = await fileToDataUrl(file);
        const img = await loadImageElement(imgUrl);
        const canvas = document.createElement('canvas');
        canvas.width = 1240;
        canvas.height = 1754;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min((canvas.width - 80) / img.width, (canvas.height - 80) / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        const a4ImgUrl = canvas.toDataURL('image/png');
        setDocState({
          fileName: file.name,
          pagesCount: 1,
          previewDataUrl: a4ImgUrl,
          printAssetDataUrl: a4ImgUrl
        });
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not read document.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleTrySampleDoc = () => {
    const preview = generateSampleDocPreview();
    setDocState({
      fileName: 'Assignment_Notes_4Pages.pdf',
      pagesCount: 4,
      previewDataUrl: preview,
      printAssetDataUrl: preview
    });
  };

  const sheetsPerCopy = docState
    ? (printSides === 'double' ? Math.ceil(docState.pagesCount / 2) : docState.pagesCount)
    : 1;

  return (
    <div className="space-y-4 pb-24">
      {/* Upload Box */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-600" />
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Upload PDF or Document Image
            </span>
          </div>
          {!docState && (
            <button
              type="button"
              onClick={handleTrySampleDoc}
              className="text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" /> Demo 4-Page PDF
            </button>
          )}
        </div>

        {docState ? (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50/60 border border-emerald-300">
            <div className="w-16 h-22 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
              <img
                src={docState.previewDataUrl}
                alt="Document preview"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <p className="text-sm font-bold text-slate-900 truncate">{docState.fileName}</p>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {docState.pagesCount} {docState.pagesCount === 1 ? 'Page' : 'Pages'} • {paperSize}
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-2 text-xs font-bold text-amber-700 hover:text-amber-800 underline"
              >
                Replace File
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={isLoading}
            className="w-full py-7 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-400 bg-slate-50 hover:bg-amber-50/40 flex flex-col items-center justify-center gap-2 transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-7 h-7 text-amber-500 animate-spin" />
            ) : (
              <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                <Upload className="w-5 h-5" />
              </div>
            )}
            <span className="text-sm font-bold text-slate-800">
              {isLoading ? 'Reading document pages...' : 'Tap to Choose PDF, Photo or Document'}
            </span>
            <span className="text-[11px] text-slate-500">Supports PDF, JPG, PNG • Instant page count</span>
          </button>
        )}

        {errorMsg && (
          <p className="mt-2 text-xs font-semibold text-rose-600">{errorMsg}</p>
        )}

        <input
          ref={fileRef}
          type="file"
          accept=".pdf,application/pdf,image/*"
          className="hidden"
          onChange={(e) => {
            handleFileChange(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {/* Color Mode & Print Sides */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div>
          <label className="text-xs font-bold text-slate-800 uppercase tracking-wide block mb-2">
            Color Mode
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
                <span className="text-sm font-bold text-slate-900">Black &amp; White</span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                  B&amp;W
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Text &amp; notes</p>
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
                <span className="text-sm font-bold text-slate-900">Full Color</span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950">
                  Colour
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Charts &amp; certificates</p>
            </button>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-800 uppercase tracking-wide block mb-2">
            Print Sides
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { id: 'single', label: 'Single Sided', sub: '1 page per sheet' },
              { id: 'double', label: 'Double Sided', sub: 'Front & back (Eco)' }
            ].map((side) => {
              const active = printSides === side.id;
              return (
                <button
                  key={side.id}
                  type="button"
                  onClick={() => setPrintSides(side.id)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-[#1E293B] bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold">{side.label}</div>
                  <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {side.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Copies Counter */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div>
            <span className="text-sm font-bold text-slate-900">Copies</span>
            <p className="text-[11px] text-slate-500">
              {sheetsPerCopy} {sheetsPerCopy === 1 ? 'sheet' : 'sheets'} per copy • {paperSize}
            </p>
          </div>
          <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setCopies(c => Math.max(1, c - 1))}
              className="w-9 h-9 rounded-lg bg-white shadow-xs flex items-center justify-center text-slate-800"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center font-extrabold text-slate-900 text-sm">{copies}</span>
            <button
              type="button"
              onClick={() => setCopies(c => Math.min(100, c + 1))}
              className="w-9 h-9 rounded-lg bg-white shadow-xs flex items-center justify-center text-slate-800"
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
            disabled={!docState}
            onClick={() =>
              onProceed({
                service_type: 'standard_doc',
                id_doc_label: 'Standard Document Print',
                paper_size: paperSize,
                color_mode: colorMode,
                print_sides: printSides,
                pages_count: docState.pagesCount,
                copies,
                file_name: docState.fileName,
                previewDataUrl: docState.previewDataUrl,
                printAssetDataUrl: docState.printAssetDataUrl
              })
            }
            className="w-full py-3.5 px-5 rounded-2xl bg-[#F59E0B] hover:bg-amber-500 disabled:bg-slate-300 disabled:text-slate-500 text-slate-950 font-extrabold text-base shadow-lg shadow-amber-500/20 flex items-center justify-between transition-all"
          >
            <span>{docState ? 'Continue to Share' : 'Upload a File to Continue'}</span>
            <span className="flex items-center gap-1.5">
              <span>{copies} {copies === 1 ? 'Copy' : 'Copies'}</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
