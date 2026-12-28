import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Download,
  UserCheck,
  ArrowRight,
  ArrowDown,
  Upload,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useStudentProfile, notifyStudentAuthChange } from '../utils/useStudentProfile';
import { startCheckout } from '../utils/razorpay';
import { saveNextSteps } from '../utils/nextStepsStorage';
import { api } from '../utils/api';
import {
  planIncludesTshirt,
  planMatchesYear,
  normalizeStudyYear,
} from '../utils/pricing';
import { STUDY_YEARS, rollMismatch, withRoll } from '../utils/studyYear';
import TextBlock from '../components/TextBlock';
import YearNote from '../components/YearNote';
import SiteIcon from '../components/SiteIcon';
import PageSections from '../components/blocks/PageSections';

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
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function KycPhotoField({ label, hint, slot, state, onSelect, onRemove, disabled }) {
  return (
    <div
      style={{
        border: `1.5px dashed ${state.token ? '#10b981' : state.error ? '#ef4444' : '#cbd5e1'}`,
        backgroundColor: state.token ? '#ecfdf5' : state.error ? '#fef2f2' : '#f8fafc',
        borderRadius: '0.85rem',
        padding: '0.9rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
        <div>
          <div className="text-xs font-bold text-iete-950">{label}</div>
          <div className="text-[11px] text-slate-500">{hint}</div>
        </div>
        {(state.previewUrl || state.token) && (
          <button
            type="button"
            onClick={() => onRemove(slot)}
            className="text-slate-400 hover:text-red-600 cursor-pointer"
            title="Remove photo"
          >
            <Trash2 className="w-3.5 h-3.5" />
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
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...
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
            color: disabled ? '#94a3b8' : 'var(--color-iete-950)',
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
  const t = useText();
  const { branches, tshirtSizes } = siteData.formOptions;
  const student = useStudentProfile();
  const navigate = useNavigate();
  const { membershipPlans } = siteData;

  const [form, setForm] = useState({
    email: '',
    sscName: '',
    officialEmail: '',
    rollNo: '',
    fatherName: '',
    dob: '',
    address: '',
    phone: '',
    year: '',
    branch: 'ECE',
    section: '',
    aadharName: '',
    aadharNumber: '',
    wing: '',
    tshirtSize: '',
  });

  // The year decides the plan. It starts as the one on their account and can be corrected in the form.
  const studentYear = form.year || normalizeStudyYear(student?.profile?.year);
  const matchingPlans =
    student?.authed && studentYear
      ? membershipPlans.filter((p) => planMatchesYear(p, studentYear))
      : membershipPlans;
  const visiblePlans =
    student?.authed && student?.isCbitStudent && studentYear ? matchingPlans : membershipPlans;

  const [selectedPlanId, setSelectedPlanId] = useState(
    visiblePlans[0]?.id || membershipPlans[0]?.id || ''
  );
  const selectedPlan =
    visiblePlans.find((p) => p.id === selectedPlanId) ||
    visiblePlans[0] ||
    membershipPlans[0];

  const [yearPick, setYearPick] = useState('');

  useEffect(() => {
    if (visiblePlans.length > 0 && !visiblePlans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(visiblePlans[0].id);
    }
  }, [visiblePlans, selectedPlanId]);

  const [photos, setPhotos] = useState({
    passport: { ...EMPTY_PHOTO },
    aadhaarFront: { ...EMPTY_PHOTO },
    aadhaarBack: { ...EMPTY_PHOTO },
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedReceipt, setReceipt] = useState(() => {
    try {
      const saved = localStorage.getItem('cbit_iete_membership');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  // The browser may belong to several students, so only the receipt of the one signed in is shown
  const receipt = student.memberships?.some((m) => m.id === savedReceipt?.isfId) ? savedReceipt : null;
  const isMember = student.membershipState === 'active';
  const owes = student.membershipState === 'dues';
  const hasApplied = isMember || owes || student.membershipState === 'pending_hq';

  useEffect(() => {
    if (savedReceipt) {
      localStorage.setItem('cbit_iete_membership', JSON.stringify(savedReceipt));
    }
  }, [savedReceipt]);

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
      year: prev.year || normalizeStudyYear(p.year),
      branch: p.branch || prev.branch,
      section: prev.section || p.section || '',
    }));
  }, [student]);

  const needsTshirt = planIncludesTshirt(selectedPlan);
  const planBasePrice = Math.max(0, Number(selectedPlan?.price) || 0);
  const finalPayable = planBasePrice;
  const applicationsClosed = siteData.aboutConfig?.membershipOpen === false;
  const closed = applicationsClosed || (payments === 'disabled' && finalPayable > 0);
  const canUpload = !closed && Boolean(form.sscName.trim() && form.rollNo.trim());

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
    const mismatch = rollMismatch({ rollNo: form.rollNo, year: studentYear });
    if (mismatch) {
      setError(mismatch);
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
            year: studentYear,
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
      const nextSteps = record.nextSteps || {
        kind: 'membership',
        referenceId: record.id,
        paymentId: record.paymentId,
        amount: record.amount,
        isTest: record.paymentMode === 'simulator',
        studentName: record.customer?.sscName || record.customer?.name || '',
        rollNo: record.customer?.rollNo || '',
        badge: t('shared.confirm.membershipBadge'),
        title: t('shared.confirm.membershipTitle'),
        subtitle: record.planName || selectedPlan?.name || 'IETE–ISF Membership',
        slot: '',
        instructions: '',
        whatsappGroups: [],
        backTo: '/membership',
        backLabel: 'Back to Membership',
      };
      saveNextSteps(nextSteps);
      notifyStudentAuthChange();
      navigate('/next-steps', { state: { nextSteps } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const parts = {
    top: (
      <section className="mem-hero">
        <div className="mem-container">
          <div className="mem-hero-inner">
            {t('membership.top.eyebrow') && <span className="mem-eyebrow">{t('membership.top.eyebrow')}</span>}
            <h1 className="mem-hero-title">{t('membership.top.title')}</h1>
            {t('membership.top.text') && <p className="mem-hero-lead">{t('membership.top.text')}</p>}
            {t('membership.top.text2') && <p className="mem-hero-sub">{t('membership.top.text2')}</p>}
            <div className="mem-hero-actions">
              <a href="#apply" className="mem-btn mem-btn-white">
                {student?.authed ? 'Apply Now' : 'View Plans & Apply'} <ArrowDown size={16} />
              </a>
              <Link to="/login" className="mem-hero-link">
                Already a member? Sign in <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    ),
    benefits: (
      <section className="mem-section">
        <div className="mem-container">
          <div className="mem-section-head">
            <TextBlock as="span" className="mem-section-kicker">
              {t('membership.benefits.eyebrow')}
            </TextBlock>
            <TextBlock as="h2" className="mem-section-title">
              {t('membership.benefits.title')}
            </TextBlock>
          </div>

          <div className="mem-benefits-grid">
            {t.list('membership.benefits.list').map(({ icon, title, points }, i) => (
              <article key={i} className="mem-benefit-card">
                <div className="mem-benefit-top">
                  {icon ? (
                    <div className="mem-benefit-icon">
                      <SiteIcon name={icon} size={20} />
                    </div>
                  ) : (
                    <span />
                  )}
                  <span className="mem-benefit-num">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="mem-benefit-title">{title}</h3>
                <ul className="mem-benefit-list">
                  {(points || []).map((pt, n) => (
                    <li key={n}>
                      <CheckCircle2 size={15} />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>
    ),
    apply: (
      <section id="apply" className="mem-section mem-section-soft">
        <div className="mem-container">
          <div className="mem-section-head">
            <TextBlock as="span" className="mem-section-kicker">
              {t('membership.apply.eyebrow')}
            </TextBlock>
            <TextBlock as="h2" className="mem-section-title">
              {receipt
                ? 'Application Confirmed'
                : hasApplied
                ? isMember ? 'Your Membership' : 'Your Application'
                : !student.authed
                ? t('membership.apply.title')
                : student.isCbitStudent && studentYear && matchingPlans.length > 0
                ? 'Complete Your Application'
                : 'Get Started'}
            </TextBlock>
          </div>

          {student.loading ? (
            <div className="mem-gate-card">
              <Loader2 size={24} className="animate-spin" style={{ color: 'var(--color-iete-600)', margin: '0 auto 0.75rem' }} />
              <p className="mem-gate-text" style={{ marginBottom: 0 }}>
                Checking your account...
              </p>
            </div>
          ) : !student.authed ? (
            <>
              {applicationsClosed && (
                <div className="mem-alert mem-alert-warn" style={{ marginBottom: '1.25rem' }}>
                  {t('membership.apply.closed')}
                </div>
              )}
              <div className="mem-plans-grid">
                {membershipPlans.map((plan) => (
                  <div key={plan.id} className="mem-plan-card">
                    <span className="mem-plan-year">{plan.year || plan.badge}</span>
                    <div className="mem-plan-price">₹{plan.price}</div>
                    {plan.mrp > plan.price && (
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', textDecoration: 'line-through' }}>
                        ₹{plan.mrp}
                      </div>
                    )}
                    {String(plan.duration ?? '').trim() && (
                      <p className="mem-plan-duration">{plan.duration}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="mem-gate-card">
                <div className="mem-gate-icon">
                  <ShieldCheck size={24} />
                </div>
                <h3 className="mem-gate-title">{t('membership.apply.signInTitle')}</h3>
                <p className="mem-gate-text">
                  {t('membership.apply.signInText')}
                </p>
                <div className="mem-gate-actions">
                  <Link to="/login?next=/membership" className="mem-btn mem-btn-primary">
                    Sign In / Sign Up <ArrowRight size={16} />
                  </Link>
                </div>
              </div>
            </>
          ) : !student.isCbitStudent ? (
            <div className="mem-gate-card">
              <div className="mem-gate-icon is-warn">
                <ShieldCheck size={24} />
              </div>
              <h3 className="mem-gate-title">{t('membership.apply.otherTitle')}</h3>
              <p className="mem-gate-text">
                {t('membership.apply.otherText')}
              </p>
              <div className="mem-gate-actions">
                <Link to="/fest-registrations" className="mem-btn mem-btn-primary">
                  Explore Fest Events <ArrowRight size={16} />
                </Link>
              </div>
              <div className="mem-gate-foot">
                Studying at CBIT? <Link to="/login">Update your account →</Link>
              </div>
            </div>
          ) : receipt ? (
            <div className="mem-receipt">
              <div className="mem-receipt-head">
                <div>
                  <p className="mem-receipt-status">
                    {receipt.test ? 'TEST PAYMENT' : 'APPLICATION SUBMITTED'}
                  </p>
                  <h3 className="mem-receipt-title">CBIT IETE Membership</h3>
                </div>
                <UserCheck size={28} color="#34d399" />
              </div>

              <div className="mem-receipt-body">
                <p className="mem-gate-text" style={{ textAlign: 'left', margin: 0 }}>
                  Your application will be forwarded to IETE Head Office. Track status anytime in
                  the Student Portal.
                </p>
                <div className="mem-receipt-grid">
                  <div>
                    <div className="mem-receipt-lbl">Application ID</div>
                    <div className="mem-input-mono" style={{ fontWeight: 700, color: 'var(--color-iete-600)' }}>
                      {receipt.isfId}
                    </div>
                  </div>
                  <div>
                    <div className="mem-receipt-lbl">Payment ID</div>
                    <div className="mem-input-mono" style={{ fontWeight: 600 }}>
                      {receipt.paymentId}
                    </div>
                  </div>
                  <div>
                    <div className="mem-receipt-lbl">Student</div>
                    <div style={{ fontWeight: 600 }}>
                      {receipt.name} ({receipt.rollNo})
                    </div>
                  </div>
                  <div>
                    <div className="mem-receipt-lbl">Amount Paid</div>
                    <div style={{ fontWeight: 700, color: '#047857' }}>₹{receipt.amount}</div>
                  </div>
                </div>

                <div className="mem-receipt-foot">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="mem-btn mem-btn-primary"
                      style={{ padding: '0.62rem 1.1rem', fontSize: '0.82rem' }}
                    >
                      <Download size={15} /> Save Receipt
                    </button>
                    <Link to="/login" className="mem-hero-link" style={{ color: 'var(--color-iete-600)', fontSize: '0.82rem' }}>
                      Track Status <ArrowRight size={14} />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : hasApplied ? (
            <div className="mem-gate-card">
              <div className="mem-gate-icon">
                <UserCheck size={24} />
              </div>
              <h3 className="mem-gate-title">{isMember ? 'You are already a member' : owes ? 'Part of your fee is left to pay' : 'You have already applied'}</h3>
              <p className="mem-gate-text">
                {isMember
                  ? 'Your membership card and validity are in the Student Portal.'
                  : owes
                  ? 'You can pay the rest in the Student Portal.'
                  : 'Your application was received, so there is no need to apply again. Its status is in the Student Portal.'}
              </p>
              <div className="mem-gate-actions">
                <Link to="/login" className="mem-btn mem-btn-primary">
                  {isMember ? 'See My Membership' : owes ? 'Pay the Rest' : 'Track Status'} <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          ) : !studentYear || matchingPlans.length === 0 ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setForm({ ...form, year: yearPick || studentYear });
                setYearPick('');
              }}
              className="mem-gate-card"
            >
              <h3 className="mem-gate-title">{studentYear ? 'Open for 2nd–4th Year' : 'Select Your Year of Study'}</h3>
              <p className="mem-gate-text">
                {studentYear ? `There is no membership plan for ${studentYear} students. Is this your year?` : "We'll show the plan for your year."}
              </p>
              <div style={{ marginBottom: '1rem' }}>
                <select
                  required
                  aria-label="Year of study"
                  value={yearPick || studentYear}
                  onChange={(e) => setYearPick(e.target.value)}
                  className="mem-input"
                >
                  <option value="">Select year</option>
                  {STUDY_YEARS.map((y) => <option key={y}>{y}</option>)}
                </select>
                <YearNote rollNo={form.rollNo} year={yearPick || studentYear} isCbit onUse={setYearPick} />
              </div>
              <button
                type="submit"
                disabled={!membershipPlans.some((p) => planMatchesYear(p, yearPick || studentYear))}
                className="mem-btn mem-btn-primary"
                style={{ width: '100%' }}
              >
                Continue
              </button>
            </form>
          ) : (
            <div className="mem-workspace">
              {/* Left Sticky Selected Plan Summary */}
              <aside className="mem-summary-aside">
                <div className="mem-summary-card">
                  <div className="mem-summary-head">
                    <span className="mem-summary-year">{selectedPlan?.year || selectedPlan?.badge}</span>
                    <div className="mem-summary-price">{finalPayable === 0 ? 'Free' : `₹${finalPayable}`}</div>
                    {selectedPlan?.mrp > planBasePrice && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-iete-200)', textDecoration: 'line-through', marginTop: '0.15rem' }}>
                        ₹{selectedPlan.mrp}
                      </div>
                    )}
                    <p className="mem-summary-name">{selectedPlan?.name}</p>
                    {String(selectedPlan?.duration ?? '').trim() && (
                      <p className="mem-summary-dur">{selectedPlan.duration}</p>
                    )}
                  </div>
                  <div className="mem-summary-body">
                    <ul className="mem-steps">
                      <li>
                        <span className="mem-step-dot">1</span> Personal &amp; Academic Details
                      </li>
                      <li>
                        <span className="mem-step-dot">2</span> Aadhaar Details
                      </li>
                      <li>
                        <span className="mem-step-dot">3</span> Required Photos
                      </li>
                    </ul>
                  </div>
                </div>
              </aside>

              {/* Right Application Form */}
              <div className="mem-form-card">
                <div className="mem-form-head">
                  <div>
                    <h3 className="mem-form-title">Membership Application</h3>
                    <p className="mem-form-sub">{selectedPlan?.name}</p>
                  </div>
                  <span className="mem-form-price">{finalPayable === 0 ? 'Free' : `₹${finalPayable}`}</span>
                </div>

                {closed && (
                  <div className="mem-alert mem-alert-warn">
                    {applicationsClosed
                      ? t('membership.apply.closed')
                      : `Online applications are currently closed. Please visit the IETE desk at the ${siteData.siteDetails.desk}.`}
                  </div>
                )}

                <form onSubmit={handleCheckout} className="mem-form">
                  {/* Group 1: Personal & SSC Details */}
                  <div className="mem-group">
                    <h4 className="mem-group-title">1. Personal &amp; Academic Details</h4>

                    <div className="mem-row-2">
                      <div>
                        <label className="mem-label">Name (As per SSC) *</label>
                        <input
                          type="text"
                          required
                          placeholder="Full name as on SSC memo"
                          value={form.sscName}
                          onChange={(e) => setForm({ ...form, sscName: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                      <div>
                        <label className="mem-label">Father&apos;s Name (As per SSC) *</label>
                        <input
                          type="text"
                          required
                          placeholder="Father's full name"
                          value={form.fatherName}
                          onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                    </div>

                    <div className="mem-row-2">
                      <div>
                        <label className="mem-label">Personal E-mail *</label>
                        <input
                          type="email"
                          required
                          placeholder="you@gmail.com"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                      <div>
                        <label className="mem-label">Official E-mail *</label>
                        <input
                          type="email"
                          required
                          placeholder="name@cbit.ac.in"
                          value={form.officialEmail}
                          onChange={(e) => setForm({ ...form, officialEmail: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                    </div>

                    <div className="mem-row-3">
                      <div>
                        <label className="mem-label">Roll Number *</label>
                        <input
                          type="text"
                          required
                          placeholder="160124735042"
                          value={form.rollNo}
                          onChange={(e) => setForm(withRoll({ ...form, year: studentYear }, e.target.value.toUpperCase()))}
                          className="mem-input"
                        />
                      </div>
                      <div>
                        <label className="mem-label">Date of Birth *</label>
                        <input
                          type="date"
                          required
                          value={form.dob}
                          onChange={(e) => setForm({ ...form, dob: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                      <div>
                        <label className="mem-label">Contact Number *</label>
                        <input
                          type="tel"
                          required
                          placeholder="10-digit mobile no."
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                    </div>

                    <div className="mem-row-3">
                      <div>
                        <label className="mem-label">Year of Study *</label>
                        <select
                          value={studentYear}
                          onChange={(e) => setForm({ ...form, year: e.target.value })}
                          className="mem-input"
                        >
                          {STUDY_YEARS.map((y) => <option key={y}>{y}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="mem-label">Branch *</label>
                        <select
                          value={form.branch}
                          onChange={(e) => setForm({ ...form, branch: e.target.value })}
                          className="mem-input"
                        >
                          {branches.map((b) => (
                            <option key={b.value} value={b.value}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mem-label">Section *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. A / B / C / 1"
                          value={form.section}
                          onChange={(e) => setForm({ ...form, section: e.target.value.toUpperCase() })}
                          className="mem-input"
                        />
                      </div>
                    </div>

                    <YearNote rollNo={form.rollNo} year={studentYear} isCbit hint="You can pay once they match." onUse={(year) => setForm({ ...form, year })} />

                    <div>
                      <label className="mem-label">Residential Address *</label>
                      <textarea
                        rows={2}
                        required
                        placeholder="House No., Street, Area, City, State, PIN Code"
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                        className="mem-input"
                      />
                    </div>

                    {needsTshirt && (
                      <div>
                        <label htmlFor="tshirt-size" className="mem-label">
                          T-Shirt Size *
                        </label>
                        <select
                          id="tshirt-size"
                          required
                          value={form.tshirtSize}
                          onChange={(e) => setForm({ ...form, tshirtSize: e.target.value })}
                          className="mem-input"
                        >
                          <option value="">Choose a size</option>
                          {tshirtSizes.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Group 2: Aadhaar Details */}
                  <div className="mem-group">
                    <h4 className="mem-group-title">2. Aadhaar Details</h4>
                    <div className="mem-row-2">
                      <div>
                        <label className="mem-label">Name (As per Aadhaar Card) *</label>
                        <input
                          type="text"
                          required
                          placeholder="Exact name printed on Aadhaar"
                          value={form.aadharName}
                          onChange={(e) => setForm({ ...form, aadharName: e.target.value })}
                          className="mem-input"
                        />
                      </div>
                      <div>
                        <label className="mem-label">Aadhaar Number *</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={14}
                          placeholder="XXXX XXXX XXXX"
                          value={form.aadharNumber}
                          onChange={(e) => setForm({ ...form, aadharNumber: formatAadharInput(e.target.value) })}
                          className="mem-input mem-input-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Group 3: Required Photos */}
                  <div className="mem-group">
                    <div>
                      <h4 className="mem-group-title">3. Required Photos</h4>
                      <p className="mem-group-sub">
                        {canUpload
                          ? 'Upload clear photos for verification.'
                          : closed
                          ? 'Photo uploads are currently closed.'
                          : 'Fill in your name and roll number first.'}
                      </p>
                    </div>
                    <div className="mem-row-3">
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

                  {/* Next to the button: the form is long, and its top is out of sight here */}
                  {error && <div className="mem-alert mem-alert-error" role="alert">{error}</div>}
                  <div className="mem-submit-wrap">
                    <button
                      type="submit"
                      disabled={busy || closed}
                      className="mem-btn mem-btn-primary mem-submit-btn"
                    >
                      <CreditCard size={17} />
                      {busy
                        ? 'Starting checkout...'
                        : applicationsClosed
                        ? 'Applications currently closed'
                        : closed
                        ? 'Applications not open yet'
                        : finalPayable === 0
                        ? 'Submit Application (Free)'
                        : `Submit & Pay ₹${finalPayable}`}
                    </button>
                    <div className="mem-secure-note">
                      <ShieldCheck size={15} color="#059669" />
                      <span>Secure upload · Razorpay UPI, Cards &amp; Netbanking</span>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </section>
    ),
    why: (
      <section className="mem-why">
        <div className="mem-container">
          <div className="mem-why-card">
            <h2 className="mem-why-title">{t('membership.why.title')}</h2>
            <p className="mem-why-text">{t('membership.why.text')}</p>
            <a href="#apply" className="mem-btn mem-btn-primary">
              {student?.authed ? 'Go to Application' : t('membership.why.button')} <ArrowRight size={16} />
            </a>
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="mem-page">
      <PageSections page="membership" parts={parts} />
    </div>
  );
}
