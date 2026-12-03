import React from 'react';
import {
  CheckCircle2, Clock, Printer, Send, PlusCircle, Receipt, Sparkles
} from 'lucide-react';

const STEPS = [
  { key: 'order_sent', label: 'File Shared', desc: 'Uploaded to shop dashboard', icon: Send },
  { key: 'waiting_counter', label: 'Waiting for Owner Review', desc: 'Show your 4-digit token at desk', icon: Clock },
  { key: 'printing', label: 'Printing...', desc: 'Sent directly to shop printer', icon: Printer },
  { key: 'completed', label: 'Completed', desc: 'Ready to collect at counter!', icon: CheckCircle2 }
];

function getStepIndex(status) {
  if (status === 'completed') return 3;
  if (status === 'printing') return 2;
  if (status === 'waiting_counter') return 1;
  return 0;
}

export default function OrderTracker({ order, shop, onNewOrder }) {
  if (!order) return null;

  const currentIdx = getStepIndex(order.status);
  const isCompleted = order.status === 'completed';
  const isReturned = order.status === 'returned';

  return (
    <div className="space-y-4 pb-24">
      {/* Token Banner */}
      <div className="bg-[#1E293B] text-white rounded-2xl p-5 shadow-md text-center relative overflow-hidden">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold mb-2">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isCompleted ? 'PRINT READY FOR PICKUP' : 'FILE SENT TO SHOP'}</span>
        </div>

        <p className="text-xs text-slate-300 uppercase tracking-widest font-semibold">
          Your 4-Digit Print Token
        </p>
        <div className="text-5xl font-black tracking-[0.2em] text-[#F59E0B] my-2 font-mono">
          {order.token}
        </div>
        <p className="text-xs text-slate-300">
          Job ID: <span className="font-mono font-bold text-white">{order.id}</span> • {shop?.name}
        </p>
      </div>

      {/* Live Status Timeline */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Live Print Status
          </h3>
          <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Live Sync
          </span>
        </div>

        {isReturned ? (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">
            This job was marked for re-check at the counter. Please speak with the shop owner.
          </div>
        ) : (
          <div className="space-y-4">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const done = idx < currentIdx || (idx === 3 && isCompleted);
              const active = idx === currentIdx && !isCompleted;

              return (
                <div key={step.key} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all ${
                        done
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : active
                            ? 'bg-amber-500 border-amber-500 text-slate-950 animate-pulse'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    {idx < STEPS.length - 1 && (
                      <div
                        className={`w-0.5 h-6 mt-1 ${
                          idx < currentIdx ? 'bg-emerald-400' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </div>

                  <div className="pt-0.5">
                    <p
                      className={`text-sm font-bold ${
                        done || active ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </p>
                    <p className="text-xs text-slate-500">{step.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Shared File Mini Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center gap-3">
        {order.preview_url ? (
          <img
            src={order.preview_url}
            alt="Print job thumbnail"
            className="w-14 h-20 object-contain rounded-lg border border-slate-200 bg-white shrink-0"
          />
        ) : (
          <div className="w-14 h-20 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5 text-slate-400" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">{order.id_doc_label}</p>
          <p className="text-xs text-slate-500 truncate">{order.file_name}</p>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
              {order.paper_size}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
              {order.color_mode === 'color' ? 'COLOUR' : 'B&W'}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
              {order.copies} {order.copies === 1 ? 'Copy' : 'Copies'}
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onNewOrder}
        className="w-full py-3.5 px-4 rounded-2xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm"
      >
        <PlusCircle className="w-4 h-4" />
        <span>Share Another File / ID</span>
      </button>
    </div>
  );
}
