/**
 * Checkout flow for CBIT IETE Student Forum.
 *
 * 1. POST /api/create-order – the server prices the order and saves a pending record.
 * 2. Pay:
 *    - live: official Razorpay Checkout with the server's order_id
 *    - simulator: local test modal (only allowed by the server in dev / previews)
 * 3. POST /api/verify-payment – the server checks the signature and marks the record paid.
 *
 * startCheckout() resolves with the saved record, or rejects with an Error to show the user.
 */
import { api } from './api';

export function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function startCheckout(payload, { onOpenSimulator }) {
  const order = await api('/api/create-order', { method: 'POST', body: payload });

  if (order.free) return { ...order.record, nextSteps: order.nextSteps || null };

  const verify = (extra) =>
    api('/api/verify-payment', {
      method: 'POST',
      body: { kind: order.kind, recordId: order.recordId, ...extra },
    }).then((r) => ({ ...r.record, nextSteps: r.nextSteps || null }));

  if (order.mode === 'simulator') {
    return new Promise((resolve, reject) => {
      onOpenSimulator({
        amountInRupees: order.amount,
        description: order.description,
        prefill: order.prefill,
        onPay: () => verify({ simulated: true }).then((record) => resolve(record)),
        onCancel: () => reject(new Error('Payment cancelled.')),
      });
    });
  }

  const loaded = await loadRazorpayScript();
  if (!loaded) throw new Error('Unable to load Razorpay Checkout. Please check your network.');

  return new Promise((resolve, reject) => {
    let lastFailure = '';
    const rzp = new window.Razorpay({
      key: order.keyId,
      order_id: order.razorpayOrderId,
      amount: Math.round(order.amount * 100),
      currency: 'INR',
      name: 'CBIT IETE Student Forum',
      description: order.description,
      // The browser tab icon is the logo from Admin → Site details
      image: document.querySelector('link[rel="icon"]')?.href,
      prefill: order.prefill,
      notes: { record_id: order.recordId },
      theme: { color: document.documentElement.dataset.mainColor || '#0304d2' },
      handler: (response) => {
        verify({
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        }).then(resolve, (err) =>
          reject(
            new Error(
              `${err.message} If money was deducted, contact the IETE desk with reference ${order.recordId}.`
            )
          )
        );
      },
      modal: {
        ondismiss: () => reject(new Error(lastFailure || 'Payment cancelled.')),
      },
    });
    // Razorpay lets the user retry inside its window, so only remember the reason here.
    rzp.on('payment.failed', (resp) => {
      lastFailure = resp?.error?.description || 'Payment failed. Please try again.';
    });
    rzp.open();
  });
}
