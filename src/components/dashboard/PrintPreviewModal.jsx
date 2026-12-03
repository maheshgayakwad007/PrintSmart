import React, { useState } from 'react';
import {
  X, Printer, Download, ExternalLink, Sliders, CheckCircle2, Plus, Minus
} from 'lucide-react';
import { PAPER_MM } from '../../utils/idCardCanvas';

export default function PrintPreviewModal({
  order,
  mode = 'view', // 'view' | 'print'
  printers = [],
  selectedPrinterName = '',
  onSelectPrinter,
  onClose,
  onTriggerBrowserPrint,
  onOpenEdit
}) {
  const filesList = Array.isArray(order?.files) && order.files.length > 0
    ? order.files
    : [{
        id: 'main',
        name: order?.file_name || 'Shared File',
        isPdf: (order?.print_asset_url || order?.preview_url || '').toLowerCase().endsWith('.pdf'),
        originalUrl: order?.print_asset_url || order?.preview_url,
        previewUrl: order?.preview_url
      }];

  const [activeIdx, setActiveIdx] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [naturalOrient, setNaturalOrient] = useState(null);
  const [copies, setCopies] = useState(Math.max(1, Number(order?.copies) || 1));

  if (!order) return null;

  const activeFile = filesList[activeIdx] || filesList[0];
  const assetUrl = activeIdx === 0 && order.print_asset_url
    ? order.print_asset_url
    : (activeFile?.originalUrl || activeFile?.previewUrl || '');
  const isPdf = (activeIdx === 0 && Boolean(order.editMeta?.isMultiPagePdf))
    || Boolean(activeFile?.isPdf)
    || assetUrl.toLowerCase().endsWith('.pdf')
    || assetUrl.startsWith('data:application/pdf');

  const orientation = order.editMeta?.orientation || naturalOrient || 'portrait';
  const basePaper = PAPER_MM[order.paper_size || 'A4'] || PAPER_MM.A4;
  const mmW = orientation === 'landscape' ? basePaper.height : basePaper.width;
  const mmH = orientation === 'landscape' ? basePaper.width : basePaper.height;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-none sm:rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl border-0 sm:border border-slate-200 flex flex-col h-dvh sm:h-auto sm:max-h-[92vh]">
        <div className="bg-[#1E293B] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-amber-400 font-bold uppercase tracking-wider">
              {mode === 'print' ? 'Prepare & Preview Print Sheet' : 'Lossless Original View'} • Token #{order.token}
            </p>
            <h3 className="text-sm font-bold truncate">
              {order.id} — {order.customer_name} ({activeFile?.name})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* File Switcher if customer shared multiple files */}
        {filesList.length > 1 && (
          <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex gap-2 overflow-x-auto no-scrollbar">
            {filesList.map((f, idx) => (
              <button
                key={f.id || idx}
                type="button"
                onClick={() => {
                  setImgLoaded(false);
                  setActiveIdx(idx);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border ${
                  idx === activeIdx
                    ? 'bg-[#1E293B] text-white border-[#1E293B]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {idx + 1}. {f.name}
              </button>
            ))}
          </div>
        )}

        {/* True Portrait/Landscape Paper Preview Canvas */}
        <div className="flex-1 overflow-auto bg-slate-200/80 p-4 sm:p-6 flex flex-col items-center justify-center gap-2.5">
          <div className="text-[11px] font-bold text-slate-700 bg-white px-3 py-1 rounded-full border border-slate-300 shadow-2xs uppercase tracking-wide">
            {order.paper_size || 'A4'} • {orientation} ({mmW}×{mmH} mm)
          </div>

          {isPdf ? (
            <iframe
              src={assetUrl}
              title={`PDF Preview ${order.id}`}
              className="w-full h-[56vh] bg-white rounded-lg border border-slate-300 shadow"
            />
          ) : assetUrl ? (
            <div
              style={{ aspectRatio: `${mmW} / ${mmH}` }}
              className={`bg-white rounded-sm shadow-xl border border-slate-300 overflow-hidden flex items-center justify-center ${
                orientation === 'landscape'
                  ? 'w-full max-w-xl h-auto'
                  : 'h-[54vh] max-h-[500px] w-auto max-w-full'
              }`}
            >
              <img
                src={assetUrl}
                alt={`Print Preview ${order.id}`}
                onLoad={(e) => {
                  setImgLoaded(true);
                  const img = e.currentTarget;
                  if (!order.editMeta?.orientation && img.naturalWidth && img.naturalHeight) {
                    setNaturalOrient(img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait');
                  }
                }}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <p className="text-sm text-slate-500">No preview file attached.</p>
          )}

          {!isPdf && imgLoaded && (
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Exact {orientation} sheet loaded &amp; ready
            </div>
          )}
        </div>

        {/* Printer Controls, Copies Stepper & Action Bar */}
        <div className="bg-white border-t border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Copies Stepper */}
            <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl px-2 py-1">
              <span className="text-[11px] font-bold text-slate-600">Copies:</span>
              <button
                type="button"
                onClick={() => setCopies(c => Math.max(1, c - 1))}
                className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-6 text-center text-xs font-extrabold text-slate-900">{copies}</span>
              <button
                type="button"
                onClick={() => setCopies(c => Math.min(100, c + 1))}
                className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <div className="text-xs text-slate-600 font-semibold">
              {order.paper_size} • {order.color_mode === 'color' ? 'COLOUR' : 'B&W'} •{' '}
              {order.print_sides === 'double' ? 'DOUBLE SIDE' : 'SINGLE SIDE'}
            </div>

            {printers.length > 0 && onSelectPrinter && (
              <select
                value={selectedPrinterName || order.printer_name || printers[0]?.name || ''}
                onChange={(e) => onSelectPrinter(order.id, e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
              >
                {printers.map(p => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isPdf && onOpenEdit && (
              <button
                type="button"
                onClick={() => onOpenEdit(order)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
              >
                <Sliders className="w-3.5 h-3.5" />
                Edit Crop &amp; Align
              </button>
            )}
            {assetUrl && (
              <a
                href={assetUrl}
                download={activeFile?.name || `${order.id}`}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
            {assetUrl && (
              <a
                href={assetUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Raw
              </a>
            )}
            <button
              type="button"
              onClick={() => onTriggerBrowserPrint(order, assetUrl, copies)}
              className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              {mode === 'print' ? `Confirm & Print (${copies})` : `Print (${copies})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
