import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ShoppingBag, Plus, Minus, Trash2, CheckCircle2, CreditCard, Loader2 } from 'lucide-react';
import { startCheckout } from '../utils/razorpay';
import { saveNextSteps } from '../utils/nextStepsStorage';
import { computePlanDiscount } from '../utils/pricing';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useStudentProfile, notifyStudentAuthChange } from '../utils/useStudentProfile';

export default function CartDrawer({
  open,
  onClose,
  cart,
  onUpdateQty,
  onRemove,
  onClearCart,
  onOpenSimulator,
}) {
  const { siteData } = useSiteData();
  const t = useText();
  const navigate = useNavigate();
  const merchProducts = [...(siteData.merchProducts || []), ...(siteData.vaultIds || [])];
  const student = useStudentProfile();
  const [printName, setPrintName] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [email, setEmail] = useState('');
  const [orderReceipt, setOrderReceipt] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!student?.authed) return;
    const p = student.profile || {};
    const acct = student.studentAccount || {};
    setPrintName((prev) => prev || p.name || acct.name || '');
    setRollNo((prev) => prev || acct.rollNo || p.rollNo || '');
    setEmail((prev) => prev || acct.email || p.email || '');
  }, [student]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isEB = Boolean(student?.authed && student?.isExecutiveBoard);
  const hasActiveMember = Boolean(student?.authed && student?.hasActiveMembership && student?.activeMembership);
  const activePlanId = hasActiveMember ? String(student.activeMembership.planId || '') : '';
  const activePlanName = hasActiveMember ? String(student.activeMembership.planName || 'IETE-ISF Membership') : '';

  const linePricing = cart.map((item) => {
    const live = merchProducts.find((p) => p.id === item.id);
    const unavailable = !live || live.availability === 'hidden' || live.availability === 'out_of_stock';
    const unavailableLabel = !live || live.availability === 'hidden' ? 'No longer available' : 'Out of stock';
    const unitPrice = Number(live?.price ?? item.price) || 0;
    const mem = activePlanId
      ? computePlanDiscount(unitPrice, live?.planDiscounts, activePlanId, { allowLegacyIsfFee: false })
      : { standardFee: unitPrice, discountAmount: 0, finalFee: unitPrice };
    return {
      item,
      unavailable,
      unavailableLabel,
      unitPrice,
      memberDiscount: mem.discountAmount * item.qty,
      lineSubtotal: unitPrice * item.qty,
      lineTotal: mem.finalFee * item.qty,
    };
  });

  const hasUnavailable = linePricing.some((l) => l.unavailable);
  const subtotal = linePricing.reduce((acc, l) => acc + l.lineSubtotal, 0);
  const memberDiscount = linePricing.reduce((acc, l) => acc + l.memberDiscount, 0);
  const total = Math.max(0, subtotal - memberDiscount);

  const handleCheckout = async (e) => {
    e.preventDefault();
    setError('');
    if (hasUnavailable) {
      setError('Please remove unavailable or out-of-stock items from your bag before placing the order.');
      return;
    }
    if (!printName.trim() || !rollNo.trim() || !email.trim()) {
      setError('Please enter the name and roll number to print on your order, plus your email.');
      return;
    }

    setBusy(true);
    try {
      const record = await startCheckout(
        {
          kind: 'merch',
          items: cart.map((c) => ({ id: c.id, size: c.size, color: c.color, qty: c.qty })),
          customer: {
            name: printName.trim(),
            printName: printName.trim(),
            rollNo: rollNo.trim(),
            email: email.trim(),
          },
        },
        { onOpenSimulator }
      );
      setOrderReceipt(record);
      onClearCart();
      const nextSteps = record.nextSteps || {
        kind: 'merch',
        referenceId: record.id,
        paymentId: record.paymentId,
        amount: record.amount,
        isTest: record.paymentMode === 'simulator',
        studentName: record.printDetails?.name || record.customer?.name || '',
        rollNo: record.printDetails?.rollNo || record.customer?.rollNo || '',
        badge: t('shared.confirm.orderBadge'),
        title: t('shared.confirm.orderTitle'),
        subtitle: 'IETE Vault Order',
        slot: t('shared.confirm.orderPickup'),
        instructions: '',
        whatsappGroups: [],
        backTo: '/vault',
        backLabel: 'Back to IETE Vault',
      };
      saveNextSteps(nextSteps);
      notifyStudentAuthChange();
      setOrderReceipt(null);
      onClose();
      navigate('/next-steps', { state: { nextSteps } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end" onClick={onClose}>
      <div
        className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-iete-950 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-iete-300" />
            <h2 className="font-display font-bold text-lg">Your Vault Bag</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close bag"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-iete-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {orderReceipt ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center space-y-3 mt-6">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h3 className="font-display font-bold text-xl text-emerald-950">
                Merch Order Confirmed!
              </h3>
              <p className="text-xs text-emerald-800 leading-relaxed">
                Order <strong>{orderReceipt.id}</strong> for <strong>₹{orderReceipt.amount}</strong> is
                confirmed (payment {orderReceipt.paymentId}). Print details:{' '}
                <strong>
                  {orderReceipt.printDetails?.name || orderReceipt.customer?.name} (
                  {orderReceipt.printDetails?.rollNo || orderReceipt.customer?.rollNo})
                </strong>
                . Show this receipt at the CBIT IETE Desk for pickup.
              </p>
              <button
                onClick={() => {
                  setOrderReceipt(null);
                  onClose();
                }}
                className="px-5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <ShoppingBag className="w-12 h-12 mx-auto text-slate-300 mb-3" />
              <p className="font-semibold text-slate-700">Your Vault bag is empty</p>
              <p className="text-xs mt-1">Add merch or ID cards from the IETE Vault.</p>
            </div>
          ) : (
            linePricing.map(({ item, unavailable, unavailableLabel }) => (
              <div
                key={`${item.id}-${item.size}-${item.color}`}
                className="flex gap-3.5 p-3.5 rounded-xl border border-slate-200 bg-iete-50"
              >
                <img
                  src={item.image}
                  alt={item.title}
                  className="w-20 h-20 rounded-lg object-cover bg-white border border-slate-200 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="font-display font-bold text-sm text-iete-950 line-clamp-1">
                    {item.title}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Size: <strong>{item.size}</strong> · {item.color}
                  </p>
                  {unavailable && (
                    <p className="text-[11px] font-semibold text-red-600 mt-0.5">
                      {unavailableLabel} — remove to continue
                    </p>
                  )}
                  <div className="font-bold text-sm text-iete-950 mt-1">
                    ₹{item.price * item.qty}
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <div className="inline-flex items-center border border-slate-300 rounded-md bg-white">
                      <button
                        onClick={() => onUpdateQty(item, -1)}
                        className="p-1 text-slate-600 hover:text-black cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-bold">{item.qty}</span>
                      <button
                        onClick={() => onUpdateQty(item, 1)}
                        className="p-1 text-slate-600 hover:text-black cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      onClick={() => onRemove(item)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && !orderReceipt && (
          <div className="border-t border-slate-200 p-5 bg-white space-y-4">
            {error && <p className="text-xs text-red-600 font-medium">{error}</p>}

            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{subtotal}</span>
              </div>
              {memberDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Member Discount ({activePlanName})</span>
                  <span>-₹{memberDiscount}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Campus Pickup (CBIT {siteData.siteDetails.desk})</span>
                <span className="text-emerald-700 font-semibold">FREE</span>
              </div>
              <div className="flex justify-between text-base font-display font-extrabold text-iete-950 pt-2 border-t border-slate-200">
                <span>Order Total</span>
                <span>{total === 0 ? 'Free' : `₹${total}`}</span>
              </div>
            </div>

            {!isEB ? (
              <p className="rounded-xl bg-slate-100 px-4 py-3 text-xs font-semibold text-slate-600">
                {student?.authed
                  ? 'Only Executive Board members can buy from the IETE Vault.'
                  : 'Sign in as an Executive Board member to buy from the IETE Vault.'}
              </p>
            ) : (
            <form onSubmit={handleCheckout} className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Name to print on ID card / merch *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="Exact name to be printed"
                  value={printName}
                  onChange={(e) => setPrintName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Roll No. to print on ID card / merch *
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  placeholder="Exact roll number to be printed"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Email for receipt *
                </label>
                <input
                  type="email"
                  required
                  placeholder="Email for receipt & pickup updates"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy || hasUnavailable}
                className="w-full py-3 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {busy
                  ? 'Starting secure checkout...'
                  : total === 0
                  ? 'Place Order (Free)'
                  : `Proceed to Buy (₹${total} via Razorpay)`}
              </button>
            </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
