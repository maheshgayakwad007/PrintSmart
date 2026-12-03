import React, { useState } from 'react';
import {
  ArrowLeft, ShieldCheck, User, Phone, MessageSquare, Loader2, Send
} from 'lucide-react';

export default function CheckoutSummary({
  shop,
  draftOrder,
  onBack,
  onSubmitOrder,
  isSubmitting
}) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');

  if (!draftOrder) return null;

  const sheetsPerCopy = draftOrder.service_type === 'id_card'
    ? 1
    : (draftOrder.print_sides === 'double'
      ? Math.ceil(draftOrder.pages_count / 2)
      : draftOrder.pages_count);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmitOrder({
      ...draftOrder,
      customer_name: customerName.trim() || 'Walk-in Customer',
      customer_phone: customerPhone.trim(),
      notes: notes.trim()
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pb-28">
      {/* Header Back Bar */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="p-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="text-base font-extrabold text-slate-900">Review &amp; Share to Printer</h2>
          <p className="text-xs text-slate-500">Send directly to {shop?.name} print desk</p>
        </div>
      </div>

      {/* Preview + Print Specs Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
          <div className="w-16 h-22 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
            {draftOrder.previewDataUrl && (
              <img
                src={draftOrder.previewDataUrl}
                alt="Order print preview"
                className="w-full h-full object-contain bg-white"
              />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
              {draftOrder.service_type === 'id_card' ? draftOrder.id_doc_label : 'Document Print'}
            </span>
            <p className="text-sm font-bold text-slate-900 mt-1 truncate">{draftOrder.file_name}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {draftOrder.paper_size} • {draftOrder.color_mode === 'color' ? 'Full Colour' : 'Black & White'} •{' '}
              {draftOrder.print_sides === 'double' ? 'Double Sided' : 'Single Sided'}
            </p>
          </div>
        </div>

        <div className="space-y-2 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Pages / Layout</span>
            <span className="font-semibold text-slate-900">
              {draftOrder.pages_count} {draftOrder.pages_count === 1 ? 'page' : 'pages'} ({sheetsPerCopy}{' '}
              {sheetsPerCopy === 1 ? 'sheet' : 'sheets'})
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Paper Size</span>
            <span className="font-semibold text-slate-900">{draftOrder.paper_size}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Color Mode</span>
            <span className="font-semibold text-slate-900">
              {draftOrder.color_mode === 'color' ? 'Colour' : 'B&W'}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Copies</span>
            <span className="font-bold text-slate-900">× {draftOrder.copies}</span>
          </div>
        </div>
      </div>

      {/* Optional Customer Details & Print Note */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Your Details (Optional)
          </h3>
          <span className="text-[11px] text-slate-400">Helps owner identify your print</span>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Your Name (e.g. Rahul)"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Mobile Number (optional)"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="relative">
            <MessageSquare className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Instruction for owner (e.g. thick paper, laminate)"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>
      </div>

      {/* Trust Note */}
      <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <ShieldCheck className="w-4 h-4 text-emerald-600" />
        <span>File is sent instantly to {shop?.name} dashboard for review &amp; print</span>
      </div>

      {/* Sticky Submit CTA */}
      <div className="fixed bottom-16 left-0 right-0 z-30 px-4">
        <div className="max-w-md mx-auto">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#F59E0B] hover:bg-amber-500 disabled:opacity-60 text-slate-950 font-extrabold text-base shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Sending File to Shop...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Send File to Shop Printer</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
