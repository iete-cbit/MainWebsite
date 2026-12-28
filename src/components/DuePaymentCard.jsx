import React, { useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { api } from '../utils/api';
import { startCheckout } from '../utils/razorpay';

/**
 * Shown in place of the whole student portal while something is still to pay for the membership (api/_lib/dues.js).
 * The server sends nothing else until then. A roll number typed wrong can still be corrected here.
 */
export default function DuePaymentCard({ due, onOpenSimulator, onChanged, onLogout }) {
  const { siteData, payments } = useSiteData();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [rollNo, setRollNo] = useState(due.rollNo);
  const closed = payments === 'disabled';

  const run = async (what, work, message) => {
    setError('');
    setBusy(what);
    try {
      await work();
      await onChanged(message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const pay = () => run('pay', () => startCheckout({ kind: 'topup' }, { onOpenSimulator }), 'Payment received. Your portal is open again.');
  const saveRoll = (e) => {
    e.preventDefault();
    run('roll', () => api('/api/member?action=update-rollno', { method: 'POST', body: { rollNo: rollNo.trim() } }), 'Roll number saved.');
  };

  return (
    <div className="mp-auth-wrap">
      <section className="mp-auth-card" aria-labelledby="due-title">
        <div className="mp-auth-head">
          <Lock size={26} aria-hidden="true" />
          <h1 className="mp-auth-title" id="due-title">Pay ₹{due.amount} to open your portal</h1>
        </div>
        <div className="mp-auth-body">
          <p className="mp-auth-desc">
            You paid for a cheaper plan than the one for your year. Your roll number is {due.rollNo} and you applied in {due.year}.
          </p>
          <dl className="mp-due-sum">
            <div><dt>{due.year} plan</dt><dd>₹{due.price}</dd></div>
            <div><dt>Already paid</dt><dd>− ₹{due.paid}</dd></div>
            <div className="is-total"><dt>Left to pay</dt><dd>₹{due.amount}</dd></div>
          </dl>
          {error && <div className="mp-alert mp-alert-error" role="alert">{error}</div>}
          {closed ? (
            <div className="mp-alert mp-alert-error">Online payments are off now. Please pay at the IETE desk at the {siteData.siteDetails.desk}.</div>
          ) : (
            <button type="button" className="mp-btn mp-btn-primary" disabled={Boolean(busy)} onClick={pay}>
              {busy === 'pay' && <Loader2 size={16} className="animate-spin" />}
              {busy === 'pay' ? 'Opening payment...' : `Pay ₹${due.amount}`}
            </button>
          )}
          {editing ? (
            <form onSubmit={saveRoll} className="mp-due-roll">
              <label className="mp-label" htmlFor="due-roll">Your correct roll number</label>
              <input id="due-roll" className="mp-input" required value={rollNo} onChange={(e) => setRollNo(e.target.value.toUpperCase())} />
              <div className="mp-due-buttons">
                <button type="submit" className="mp-btn mp-btn-primary" disabled={Boolean(busy)}>{busy === 'roll' ? 'Saving...' : 'Save'}</button>
                <button type="button" className="mp-btn mp-btn-outline" disabled={Boolean(busy)} onClick={() => { setEditing(false); setRollNo(due.rollNo); setError(''); }}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="mp-link-row">
              <button type="button" className="mp-text-btn" onClick={() => setEditing(true)}>Wrong roll number?</button>
              <button type="button" className="mp-text-btn mp-text-muted" onClick={onLogout}>Log out</button>
            </div>
          )}
          <p className="mp-auth-desc">Paid at the desk, or is something wrong here? Ask at the IETE desk.</p>
        </div>
      </section>
    </div>
  );
}
