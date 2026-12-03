import React from 'react';
import {
  Printer, CheckCircle2, Eye, Trash2, Sliders, User, Phone, CreditCard, FileText
} from 'lucide-react';

export default function OrderQueueCard({
  order,
  printers = [],
  selectedPrinterName,
  onSelectPrinter,
  onPrintDirect,
  onMarkCompleted,
  onDelete,
  onPreview,
  onEdit
}) {
  const isCompleted = order.status === 'completed';
  const isPrinting = order.status === 'printing';
  const isWalkIn = !order.customer_name || order.customer_name === 'Walk-in Customer';
  const filesCount = Array.isArray(order.files) && order.files.length > 0 ? order.files.length : 1;
  const hasImage = !((order.print_asset_url || order.preview_url || '').toLowerCase().endsWith('.pdf'))
    || (Array.isArray(order.files) && order.files.some(f => !f.isPdf));

  const typeLabel = order.service_type === 'id_card'
    ? `ID Card Copy (${order.paper_size})`
    : `Document / Photo (${order.paper_size})`;

  const createdTime = order.created_at
    ? new Date(order.created_at.replace(' ', 'T') + (order.created_at.includes('Z') ? '' : 'Z')).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

  return (
    <div
      className={`bg-white rounded-2xl border transition-all shadow-xs overflow-hidden ${
        isPrinting
          ? 'border-blue-400 ring-1 ring-blue-100'
          : isCompleted
            ? 'border-emerald-200'
            : 'border-slate-200 hover:border-amber-300'
      }`}
    >
      <div className="p-4 flex flex-col lg:flex-row gap-4">
        {/* Thumbnail Preview */}
        <button
          type="button"
          onClick={() => onPreview(order)}
          className="group relative w-full lg:w-28 h-36 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center"
          title="Click to view full file"
        >
          {order.preview_url ? (
            <img
              src={order.preview_url}
              alt={`${order.id} preview`}
              className="w-full h-full object-contain bg-white group-hover:scale-105 transition-transform"
            />
          ) : (
            <FileText className="w-8 h-8 text-slate-300" />
          )}
          <span className="absolute bottom-1.5 right-1.5 bg-slate-900/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
            <Eye className="w-3 h-3" /> {filesCount > 1 ? `${filesCount} files` : 'View'}
          </span>
        </button>

        {/* Job Info + Actions */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#1E293B] text-[#F59E0B]">
                  TOKEN #{order.token}
                </span>
                <span className="font-mono text-xs font-bold text-slate-600">{order.id}</span>
                <span className="text-xs text-slate-400">• {createdTime}</span>
              </div>

              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                  isCompleted
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : isPrinting
                      ? 'bg-blue-100 text-blue-800 border-blue-200'
                      : 'bg-amber-100 text-amber-900 border-amber-200'
                }`}
              >
                {isCompleted ? 'Printed & Ready' : isPrinting ? 'Printing...' : 'New Shared File'}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <User className="w-4 h-4 text-slate-400" />
                <span>{order.customer_name || 'Walk-in Customer'}</span>
              </div>
              {isWalkIn && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                  Walk-in
                </span>
              )}
              {order.customer_phone && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 font-medium">
                  <Phone className="w-3 h-3" /> {order.customer_phone}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
                {order.service_type === 'id_card' ? (
                  <CreditCard className="w-3 h-3" />
                ) : (
                  <FileText className="w-3 h-3" />
                )}
                {typeLabel}
              </span>
              <span className="text-[11px] font-bold px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                {order.print_sides === 'double' ? 'DOUBLE SIDE' : 'SINGLE SIDE'}
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-1 rounded-md border ${
                  order.color_mode === 'color'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-900 text-white border-slate-900'
                }`}
              >
                {order.color_mode === 'color' ? 'COLOUR' : 'B&W'}
              </span>
              <span className="text-[11px] font-bold px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                {order.pages_count} {order.pages_count === 1 ? 'PG' : 'PGS'} × {order.copies}{' '}
                {order.copies === 1 ? 'COPY' : 'COPIES'}
              </span>
            </div>

            {order.notes && (
              <p className="mt-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                <span className="font-bold">Customer Note:</span> {order.notes}
              </p>
            )}
          </div>

          {/* Printer Selection & Clear 4-Action Bar (Print / View / Edit / Delete) */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <Printer className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={selectedPrinterName || order.printer_name || printers[0]?.name || ''}
                onChange={(e) => onSelectPrinter(order.id, e.target.value)}
                disabled={isCompleted}
                className="w-full max-w-xs text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:border-amber-500"
              >
                {printers.map(p => (
                  <option key={p.id} value={p.name}>
                    {p.name} ({p.connection_type})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onPreview(order)}
                className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                View
              </button>

              {hasImage && (
                <button
                  type="button"
                  onClick={() => onEdit(order)}
                  className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-amber-50 hover:border-amber-300 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5 text-amber-600" />
                  Edit
                </button>
              )}

              {isPrinting ? (
                <button
                  type="button"
                  onClick={() => onMarkCompleted(order)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Complete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onPrintDirect(order)}
                  className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
              )}

              <button
                type="button"
                onClick={() => onDelete(order)}
                className="p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600"
                title="Delete file & job permanently"
                aria-label="Delete job"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
