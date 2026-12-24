import React, { useState, useEffect } from 'react';
import { X, FlaskConical, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import SiteLogo from './SiteLogo';

/**
 * Test checkout shown whenever Razorpay keys are not yet configured.
 * Automatically replaced by real Razorpay Checkout once keys are added. No real money moves.
 */
export default function RazorpayModal({ session, onClose }) {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setProcessing(false);
    setError('');
  }, [session]);

  useEffect(() => {
    if (!session) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !processing) cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!session) return null;

  function cancel() {
    session.onCancel?.();
    onClose();
  }

  const handlePay = async (e) => {
    e.preventDefault();
    setProcessing(true);
    setError('');
    try {
      await session.onPay();
      onClose();
    } catch (err) {
      setError(err.message || 'Payment could not be confirmed.');
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-iete-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !processing && cancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Test checkout"
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-iete-100 modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-iete-600 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
              <SiteLogo alt="" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-base">CBIT IETE Student Forum</span>
              </div>
              <p className="text-xs text-iete-100 truncate max-w-[230px]">{session.description}</p>
            </div>
          </div>
          <button
            onClick={() => !processing && cancel()}
            aria-label="Close checkout"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-iete-50 px-5 py-4 border-b border-iete-100 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono-tech uppercase text-slate-500">Amount</div>
            <div className="font-display font-extrabold text-2xl text-iete-950">
              ₹{session.amountInRupees.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="text-right text-xs text-slate-500">
            <div className="font-semibold text-slate-700">{session.prefill?.name || 'CBIT Student'}</div>
            <div className="truncate max-w-[170px]">{session.prefill?.email}</div>
          </div>
        </div>

        <form onSubmit={handlePay} className="p-5 space-y-4">
          <div className="rounded-xl border border-iete-200 bg-iete-50 p-4 flex gap-3">
            <FlaskConical className="w-5 h-5 text-iete-600 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 leading-relaxed">
              <p className="font-semibold text-iete-950">Test checkout — no real money</p>
              <p className="mt-1">
                Razorpay is not configured yet, so this checkout completes automatically as a test
                payment with no real money charged. The order is saved and appears in the Admin
                panel marked as a test.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <button
            type="submit"
            disabled={processing}
            className="w-full py-3 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {processing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Confirming...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" /> Complete test payment of ₹
                {session.amountInRupees.toLocaleString('en-IN')}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => !processing && cancel()}
            className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-iete-700 cursor-pointer"
          >
            Cancel
          </button>
        </form>
      </div>
    </div>
  );
}
