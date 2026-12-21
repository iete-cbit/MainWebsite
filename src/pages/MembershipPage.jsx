import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Download,
  UserCheck,
  ArrowRight,
  Upload,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { startCheckout } from '../utils/razorpay';
import { api } from '../utils/api';
import { planIncludesTshirt, TSHIRT_SIZES } from '../utils/pricing';

function formatAadharInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 12);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function compressImageToJpeg(file, maxDim = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file. Please upload a JPEG, PNG, or WebP photo.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function KycPhotoField({ label, hint, slot, state, onSelect, onRemove, disabled }) {
  return (
    <div
      style={{
        border: state.token ? '1.5px solid #10b981' : '1.5px dashed #cbd5e1',
        borderRadius: '0.85rem',
        padding: '0.9rem',
        backgroundColor: state.token ? '#ecfdf5' : '#f8faff',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-iete-950">{label}</div>
          <div className="text-[11px] text-slate-500">{hint}</div>
        </div>
        {state.token && (
          <button
            type="button"
            onClick={() => onRemove(slot)}
            className="text-slate-500 hover:text-red-600 cursor-pointer"
            aria-label={`Remove ${label}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {state.previewUrl && (
        <img
          src={state.previewUrl}
          alt={label}
          style={{
            width: '100%',
            height: '8.5rem',
            objectFit: 'cover',
            borderRadius: '0.5rem',
            border: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
          }}
        />
      )}

      {state.uploading ? (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-iete-600">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading to Google Drive...
        </div>
      ) : state.token ? (
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" /> Uploaded ({state.fileName || 'Ready'})
        </div>
      ) : (
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            padding: '0.55rem 0.85rem',
            borderRadius: '0.55rem',
            border: '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            fontSize: '0.75rem',
            fontWeight: 600,
            color: disabled ? '#94a3b8' : '#05053a',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          <Upload className="w-3.5 h-3.5" /> Choose Photo
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={disabled}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onSelect(slot, file);
              e.target.value = '';
            }}
            style={{ display: 'none' }}
          />
        </label>
      )}

      {state.error && <div className="text-[11px] text-red-700">{state.error}</div>}
    </div>
  );
}

const EMPTY_PHOTO = { uploading: false, token: '', fileName: '', previewUrl: '', error: '' };

export default function MembershipPage({ onOpenSimulator }) {
  const { siteData, payments } = useSiteData();
  const student = useStudentProfile();
  const { membershipPlans } = siteData;
  const [selectedPlanId, setSelectedPlanId] = useState(membershipPlans[0]?.id || '');
  const selectedPlan =
    membershipPlans.find((p) => p.id === selectedPlanId) || membershipPlans[0];

  const [form, setForm] = useState({
    email: '',
    sscName: '',
    officialEmail: '',
    rollNo: '',
    fatherName: '',
    dob: '',
    address: '',
    phone: '',
    year: '2nd Year',
    branch: 'ECE',
    section: '',
    aadharName: '',
    aadharNumber: '',
    wing: '',
    tshirtSize: '',
  });
  const [photos, setPhotos] = useState({
    passport: { ...EMPTY_PHOTO },
    aadhaarFront: { ...EMPTY_PHOTO },
    aadhaarBack: { ...EMPTY_PHOTO },
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(() => {
    try {
      const saved = localStorage.getItem('cbit_iete_membership');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (receipt) {
      localStorage.setItem('cbit_iete_membership', JSON.stringify(receipt));
    }
  }, [receipt]);

  // Auto-fill from saved Student Portal profile
  useEffect(() => {
    if (!student?.authed) return;
    const p = student.profile || {};
    const acct = student.studentAccount || {};
    setForm((prev) => ({
      ...prev,
      email: prev.email || acct.email || p.email || '',
      sscName: prev.sscName || p.name || '',
      officialEmail: prev.officialEmail || p.officialEmail || '',
      rollNo: prev.rollNo || acct.rollNo || p.rollNo || '',
      fatherName: prev.fatherName || p.fatherName || '',
      dob: prev.dob || p.dob || '',
      address: prev.address || p.address || '',
      phone: prev.phone || p.phone || '',
      year: p.year || prev.year,
      branch: p.branch || prev.branch,
      section: prev.section || p.section || '',
    }));
  }, [student]);

  const needsTshirt = planIncludesTshirt(selectedPlan);
  // While payments are off, checkout would refuse the application, so don't collect ID photos either.
  const closed = payments === 'disabled' && Number(selectedPlan?.price) > 0;

  const handlePhotoSelect = async (slot, file) => {
    setError('');
    if (!form.sscName.trim() || !form.rollNo.trim()) {
      setPhotos((prev) => ({
        ...prev,
        [slot]: { ...prev[slot], error: 'Enter SSC Name and Roll Number above first.' },
      }));
      return;
    }
    setPhotos((prev) => ({
      ...prev,
      [slot]: { ...EMPTY_PHOTO, uploading: true },
    }));
    try {
      const dataUrl = await compressImageToJpeg(file, 1280, 0.82);
      const res = await api('/api/kyc-upload', {
        method: 'POST',
        body: {
          slot,
          rollNo: form.rollNo.trim().toUpperCase(),
          studentName: form.sscName.trim(),
          planId: selectedPlan.id,
          dataUrl,
        },
      });
      setPhotos((prev) => ({
        ...prev,
        [slot]: {
          uploading: false,
          token: res.token,
          fileName: res.fileName,
          previewUrl: dataUrl,
          error: '',
        },
      }));
    } catch (err) {
      setPhotos((prev) => ({
        ...prev,
        [slot]: { ...EMPTY_PHOTO, error: err.message },
      }));
    }
  };

  const handlePhotoRemove = (slot) => {
    setPhotos((prev) => ({ ...prev, [slot]: { ...EMPTY_PHOTO } }));
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    setError('');
    const aadharDigits = form.aadharNumber.replace(/\D/g, '');
    if (
      !form.email.trim() ||
      !form.sscName.trim() ||
      !form.officialEmail.trim() ||
      !form.rollNo.trim() ||
      !form.fatherName.trim() ||
      !form.dob.trim() ||
      !form.address.trim() ||
      !form.phone.trim() ||
      !form.section.trim() ||
      !form.aadharName.trim()
    ) {
      setError('Please fill in all required membership application fields.');
      return;
    }
    if (needsTshirt && !form.tshirtSize) {
      setError('Please choose your T-shirt size.');
      return;
    }
    if (aadharDigits.length !== 12) {
      setError('Please enter a valid 12-digit Aadhaar number.');
      return;
    }
    if (photos.passport.uploading || photos.aadhaarFront.uploading || photos.aadhaarBack.uploading) {
      setError('Please wait for your photos to finish uploading.');
      return;
    }
    if (!photos.passport.token || !photos.aadhaarFront.token || !photos.aadhaarBack.token) {
      setError('Please upload your Passport photo, Aadhaar Front photo, and Aadhaar Back photo.');
      return;
    }

    setBusy(true);
    try {
      const record = await startCheckout(
        {
          kind: 'membership',
          planId: selectedPlan.id,
          customer: {
            ...form,
            name: form.sscName.trim(),
            aadharNumber: aadharDigits,
          },
          kycTokens: {
            passport: photos.passport.token,
            aadhaarFront: photos.aadhaarFront.token,
            aadhaarBack: photos.aadhaarBack.token,
          },
        },
        { onOpenSimulator }
      );
      setReceipt({
        isfId: record.id,
        plan: record.planName,
        amount: record.amount,
        paymentId: record.paymentId,
        name: record.customer.sscName || record.customer.name,
        rollNo: record.customer.rollNo,
        email: record.customer.email,
        test: record.paymentMode === 'simulator',
        issuedAt: new Date(record.paidAt || record.createdAt).toLocaleString('en-IN'),
      });
      setPhotos({
        passport: { ...EMPTY_PHOTO },
        aadhaarFront: { ...EMPTY_PHOTO },
        aadhaarBack: { ...EMPTY_PHOTO },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const canUpload = !closed && Boolean(form.sscName.trim() && form.rollNo.trim());

  return (
    <div className="bg-iete-50 min-h-screen">
      <section className="bg-iete-950 text-white py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
            Membership · Razorpay Checkout
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">
            Join the CBIT IETE Student Forum
          </h1>
          <p className="text-slate-300 max-w-xl text-base sm:text-lg leading-relaxed">
            Pick a student tier below and submit your official details for IETE Head Office enrollment.
          </p>
          <div className="mt-6">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-iete-300 transition-colors"
            >
              Already a member? Sign in to view your pass <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-14">
        {receipt ? (
          <div className="max-w-xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="bg-iete-950 text-white p-6 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono-tech text-emerald-400 font-semibold">
                  {receipt.test ? 'TEST PAYMENT · NOT A REAL MEMBERSHIP' : 'APPLICATION SUBMITTED · AWAITING IETE HQ'}
                </p>
                <h2 className="font-display font-bold text-xl mt-1">
                  CBIT IETE Membership Application
                </h2>
              </div>
              <UserCheck className="w-7 h-7 text-emerald-400 shrink-0" />
            </div>

            <div className="p-8 space-y-6">
              <p className="text-xs text-slate-600 leading-relaxed">
                Your application has been recorded and will be forwarded to the IETE Head Office.
                Approval typically takes about <strong>1 month</strong>. Track your status anytime in the Student Portal.
              </p>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Application / ISF ID</div>
                  <div className="font-mono-tech font-bold text-iete-600">{receipt.isfId}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Payment ID</div>
                  <div className="font-mono-tech font-semibold">{receipt.paymentId}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Student</div>
                  <div className="font-semibold">
                    {receipt.name} ({receipt.rollNo})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Amount Paid</div>
                  <div className="font-bold text-emerald-700">₹{receipt.amount}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-iete-950 text-white text-sm font-semibold cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Save Receipt
                  </button>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-iete-600 hover:text-iete-950"
                  >
                    Track Status <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <button
                  onClick={() => {
                    localStorage.removeItem('cbit_iete_membership');
                    setReceipt(null);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-iete-600 cursor-pointer"
                >
                  Enroll Another Student
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Step 1: 3 Calm Tier Cards */}
            <div>
              <h2 className="font-display font-bold text-xl text-iete-950 mb-6">
                1. Choose a Membership Plan
              </h2>
              <div className="grid md:grid-cols-3 gap-6">
                {membershipPlans.map((plan) => {
                  const isSelected = selectedPlan?.id === plan.id;
                  return (
                    <div
                      key={plan.id}
                      onClick={() => setSelectedPlanId(plan.id)}
                      className={`rounded-2xl border-2 p-6 bg-white cursor-pointer transition-all flex flex-col ${
                        isSelected
                          ? 'border-iete-600 shadow-md'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 mb-2">
                        <span className="text-[10px] font-mono-tech uppercase text-iete-600 font-bold">
                          {plan.badge}
                        </span>
                        <span className="font-display font-extrabold text-2xl text-iete-950">
                          ₹{plan.price}
                        </span>
                      </div>
                      <h3 className="font-display font-bold text-base text-iete-950 mb-1">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-slate-500 mb-4">{plan.duration}</p>
                      <ul className="space-y-2 text-xs text-slate-600 flex-1">
                        {plan.perks.slice(0, 3).map((perk) => (
                          <li key={perk} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-iete-600 shrink-0 mt-0.5" />
                            <span>{perk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Complete Official Application Form (15 Fields + Private Google Drive Photos) */}
            <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 shadow-xs">
              <div className="flex items-baseline justify-between pb-5 border-b border-slate-100 mb-6">
                <div>
                  <h2 className="font-display font-bold text-xl text-iete-950">
                    2. Official Membership Application
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">{selectedPlan?.name}</p>
                </div>
                <span className="font-display font-extrabold text-2xl text-iete-600">
                  ₹{selectedPlan?.price}
                </span>
              </div>

              {closed && (
                <div className="mb-5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Online membership applications are not open yet because online payments are switched off. Please
                  visit the IETE desk at the ECE Block to join.
                </div>
              )}

              {error && (
                <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleCheckout} className="space-y-7">
                {/* Subsection A: Personal & SSC Details */}
                <div className="space-y-4">
                  <h3 className="text-xs font-mono-tech uppercase tracking-wider text-iete-600 font-bold">
                    Personal &amp; Academic Details (As per SSC)
                  </h3>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Name of the Student (As per SSC) *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Full name as on SSC memo"
                        value={form.sscName}
                        onChange={(e) => setForm({ ...form, sscName: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Father&apos;s Name (As per SSC) *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Father's full name"
                        value={form.fatherName}
                        onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Personal E-mail *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="you@gmail.com"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Official E-mail *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="name@cbit.ac.in"
                        value={form.officialEmail}
                        onChange={(e) => setForm({ ...form, officialEmail: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Roll Number *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="160124735042"
                        value={form.rollNo}
                        onChange={(e) => setForm({ ...form, rollNo: e.target.value.toUpperCase() })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Date of Birth *
                      </label>
                      <input
                        type="date"
                        required
                        value={form.dob}
                        onChange={(e) => setForm({ ...form, dob: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Contact Number *
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="10-digit mobile no."
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Year of Study *
                      </label>
                      <select
                        value={form.year}
                        onChange={(e) => setForm({ ...form, year: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option>1st Year</option>
                        <option>2nd Year</option>
                        <option>3rd Year</option>
                        <option>4th Year</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Branch *
                      </label>
                      <select
                        value={form.branch}
                        onChange={(e) => setForm({ ...form, branch: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option>ECE</option>
                        <option>EEE</option>
                        <option>CSE</option>
                        <option>CSM / AIML</option>
                        <option>IT</option>
                        <option>MECH</option>
                        <option>CIVIL</option>
                        <option>CHEM</option>
                        <option>BIOTECH</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Section *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. A / B / C / 1"
                        value={form.section}
                        onChange={(e) => setForm({ ...form, section: e.target.value.toUpperCase() })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Residential Address *
                    </label>
                    <textarea
                      rows={2}
                      required
                      placeholder="House No., Street, Area, City, State, PIN Code"
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                    />
                  </div>

                  {needsTshirt && (
                    <div>
                      <label htmlFor="tshirt-size" className="block text-xs font-semibold text-slate-700 mb-1">
                        T-Shirt Size (included in this plan) *
                      </label>
                      <select
                        id="tshirt-size"
                        required
                        value={form.tshirtSize}
                        onChange={(e) => setForm({ ...form, tshirtSize: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">Choose a size</option>
                        {TSHIRT_SIZES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Subsection B: Aadhaar Verification Details */}
                <div className="space-y-4 pt-5 border-t border-slate-100">
                  <h3 className="text-xs font-mono-tech uppercase tracking-wider text-iete-600 font-bold">
                    Aadhaar Details (For IETE Head Office Verification)
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Name of the Student (As per Aadhaar Card) *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Exact name printed on Aadhaar"
                        value={form.aadharName}
                        onChange={(e) => setForm({ ...form, aadharName: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Aadhaar Number (12 Digits) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={14}
                        placeholder="XXXX XXXX XXXX"
                        value={form.aadharNumber}
                        onChange={(e) => setForm({ ...form, aadharNumber: formatAadharInput(e.target.value) })}
                        className="w-full px-4 py-2.5 text-sm font-mono-tech border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
                      />
                    </div>
                  </div>
                </div>

                {/* Subsection C: Required Photos */}
                <div className="space-y-4 pt-5 border-t border-slate-100">
                  <div>
                    <h3 className="text-xs font-mono-tech uppercase tracking-wider text-iete-600 font-bold">
                      Required Photos (Stored Privately in CBIT IETE Google Drive)
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {canUpload
                        ? 'Photos are automatically compressed and kept strictly private for Head Office verification only.'
                        : closed
                          ? 'Photo uploads open once online payments are switched on.'
                          : 'Enter your SSC Name and Roll Number above first to enable photo uploads.'}
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <KycPhotoField
                      label="Passport Size Photo *"
                      hint="Clear front face photo"
                      slot="passport"
                      state={photos.passport}
                      onSelect={handlePhotoSelect}
                      onRemove={handlePhotoRemove}
                      disabled={!canUpload}
                    />
                    <KycPhotoField
                      label="Aadhaar Card — Front *"
                      hint="Name, DOB & photo visible"
                      slot="aadhaarFront"
                      state={photos.aadhaarFront}
                      onSelect={handlePhotoSelect}
                      onRemove={handlePhotoRemove}
                      disabled={!canUpload}
                    />
                    <KycPhotoField
                      label="Aadhaar Card — Back *"
                      hint="Address clearly readable"
                      slot="aadhaarBack"
                      state={photos.aadhaarBack}
                      onSelect={handlePhotoSelect}
                      onRemove={handlePhotoRemove}
                      disabled={!canUpload}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || closed}
                  className="w-full py-3.5 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  {busy ? 'Starting secure checkout...' : closed ? 'Applications not open yet' : `Submit & Pay ₹${selectedPlan?.price} with Razorpay`}
                </button>

                <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Private Google Drive storage · Razorpay UPI, Cards &amp; Netbanking</span>
                </div>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
