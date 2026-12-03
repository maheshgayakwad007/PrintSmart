import React, { useState } from 'react';
import { Lock, ShieldCheck, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { api } from '../../utils/api';

export default function AdminLoginGate({ shopId = 'sms-printing-591315', onAuthenticated }) {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.loginAdmin(shopId, pin);
      onAuthenticated(data.shop);
    } catch (err) {
      setError(err.message || 'Invalid Admin PIN');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
      <div className="max-w-sm w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-[#1E293B] text-white px-6 py-6 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-slate-950 flex items-center justify-center mx-auto shadow-md">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold tracking-tight">Shop Admin Login</h1>
          <p className="text-xs text-slate-300">
            SMS Printing Service • Shedbal R S, 591315
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2 text-[11px] text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Customer uploads are private. Only the single Shop Admin can view, edit, print, and delete customer files.
            </span>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">
              Enter Admin PIN / Password
            </label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter PIN (default: 591315)"
                autoFocus
                className="w-full px-3.5 py-3 pr-10 rounded-xl border border-slate-300 text-sm font-bold tracking-wider focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowPin(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {error && <p className="text-xs font-bold text-rose-600 mt-1.5">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={!pin.trim() || loading}
            className="w-full py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-500 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            <span>{loading ? 'Verifying...' : 'Unlock Print Dashboard'}</span>
          </button>

          <p className="text-[11px] text-center text-slate-400">
            Default PIN is <span className="font-mono font-bold text-slate-600">591315</span> (changeable in Shop Settings).
          </p>
        </form>
      </div>
    </div>
  );
}
