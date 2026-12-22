import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Rocket,
  Send,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { api } from '../utils/api';
import ScrollRevealText from '../components/ScrollRevealText';

const MAX_FILES = 5;
const MAX_LINKS = 8;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ACCEPT_ATTR = '.pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp';

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function initialsOf(nameOrEmail) {
  const clean = String(nameOrEmail || 'S').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export default function ProjectPitchPage() {
  const { wingSlug } = useParams();
  const [searchParams] = useSearchParams();
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const wings = siteData.projectWings || [];

  const isAuthed = Boolean(student?.authed);
  const isCbitStudent = Boolean(student?.isCbitStudent || student?.studentAccount?.isCbitStudent);
  const hasActiveMembership = Boolean(student?.hasActiveMembership);
  const membershipState = student?.membershipState || 'none';
  const canSeePitch = !isAuthed || isCbitStudent;
  const needsMembershipForPitch = isAuthed && isCbitStudent && !hasActiveMembership;

  const matchedWing = wingSlug ? wings.find((w) => w.slug === wingSlug) : null;
  const [selectedSlug, setSelectedSlug] = useState(matchedWing?.slug || wings[0]?.slug || '');
  const [mode, setMode] = useState(searchParams.get('mode') === 'join' ? 'join' : 'pitch'); // 'pitch' | 'join'

  useEffect(() => {
    if (isAuthed && !isCbitStudent && mode !== 'join') {
      setMode('join');
    }
  }, [isAuthed, isCbitStudent, mode]);
  const [projectTitle, setProjectTitle] = useState('');
  const [teamMembers, setTeamMembers] = useState('');
  const [message, setMessage] = useState('');
  const [links, setLinks] = useState([{ id: 'lnk-0', label: '', url: '' }]);
  const [files, setFiles] = useState([]); // { id, fileName, size, mimeType, uploading, token, error }
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (matchedWing?.slug) {
      setSelectedSlug(matchedWing.slug);
    } else if (!selectedSlug && wings[0]?.slug) {
      setSelectedSlug(wings[0].slug);
    }
  }, [matchedWing?.slug, wings, selectedSlug]);

  const wing = wings.find((w) => w.slug === selectedSlug) || wings[0] || null;
  const returnPath = wingSlug ? `/projects/${wingSlug}/pitch` : '/projects/pitch';

  const account = student?.studentAccount || {};
  const profile = student?.profile || {};
  const displayName = profile.name || account.name || account.email?.split('@')[0] || 'Student';
  const displayRoll = account.rollNo || profile.rollNo || '';
  const displayEmail = account.email || profile.email || '';
  const displayCollege = account.college || profile.college || '';

  const addLinkRow = () => {
    if (links.length >= MAX_LINKS) return;
    setLinks((prev) => [...prev, { id: `lnk-${Date.now()}-${prev.length}`, label: '', url: '' }]);
  };

  const updateLinkRow = (id, key, val) => {
    setLinks((prev) => prev.map((row) => (row.id === id ? { ...row, [key]: val } : row)));
  };

  const removeLinkRow = (id) => {
    setLinks((prev) =>
      prev.length <= 1 ? [{ id: 'lnk-0', label: '', url: '' }] : prev.filter((row) => row.id !== id)
    );
  };

  const handleFilesSelected = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    setError('');

    const available = MAX_FILES - files.length;
    if (available <= 0) {
      setError(`You can attach up to ${MAX_FILES} files.`);
      return;
    }

    const batch = incoming.slice(0, available);
    if (incoming.length > available) {
      setError(`Only the first ${available} file(s) were added (max ${MAX_FILES}).`);
    }

    for (const file of batch) {
      const localId = `f-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (file.size > MAX_FILE_BYTES) {
        setFiles((prev) => [
          ...prev,
          {
            id: localId,
            fileName: file.name,
            size: file.size,
            mimeType: file.type,
            uploading: false,
            token: '',
            error: 'File must be under 8 MB.',
          },
        ]);
        continue;
      }

      setFiles((prev) => [
        ...prev,
        {
          id: localId,
          fileName: file.name,
          size: file.size,
          mimeType: file.type,
          uploading: true,
          token: '',
          error: '',
        },
      ]);

      try {
        const dataUrl = await readFileAsDataUrl(file);
        const res = await api('/api/pitch-upload', {
          method: 'POST',
          body: { fileName: file.name, dataUrl, mode: canSeePitch ? mode : 'join' },
        });
        setFiles((prev) =>
          prev.map((item) =>
            item.id === localId
              ? {
                  ...item,
                  uploading: false,
                  token: res.token,
                  fileName: res.fileName || file.name,
                  mimeType: res.mimeType || file.type,
                  size: res.size || file.size,
                  error: '',
                }
              : item
          )
        );
      } catch (err) {
        setFiles((prev) =>
          prev.map((item) =>
            item.id === localId
              ? { ...item, uploading: false, token: '', error: err.message || 'Upload failed.' }
              : item
          )
        );
      }
    }
  };

  const removeFile = (id) => {
    setFiles((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (files.length >= MAX_FILES) return;
    handleFilesSelected(e.dataTransfer?.files);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const submitMode = canSeePitch ? mode : 'join';

    if (!wing) {
      setError('Please select a technical wing.');
      return;
    }
    if (submitMode === 'pitch' && !projectTitle.trim()) {
      setError('Please enter a project title.');
      return;
    }
    if (!message.trim()) {
      setError(submitMode === 'pitch' ? 'Please describe your project idea.' : 'Please add a short note.');
      return;
    }
    if (files.some((f) => f.uploading)) {
      setError('Please wait for your files to finish uploading.');
      return;
    }

    const cleanLinks = links
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.url);
    const attachmentTokens = files.filter((f) => f.token).map((f) => f.token);

    setBusy(true);
    try {
      const res = await api('/api/submit', {
        method: 'POST',
        body: {
          type: 'join',
          mode: submitMode,
          target: wing.name,
          projectTitle: submitMode === 'pitch' ? projectTitle.trim() : '',
          teamMembers: submitMode === 'pitch' ? teamMembers.trim() : '',
          message: message.trim(),
          links: cleanLinks,
          attachmentTokens,
        },
      });
      setReceipt({
        id: res.id,
        mode: submitMode,
        wingName: wing.name,
        wingSlug: wing.slug,
        meetingTime: wing.meetingTime,
        projectTitle: projectTitle.trim(),
        email: displayEmail,
        linkCount: res.linkCount || 0,
        attachmentCount: res.attachmentCount || 0,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resetForm = () => {
    setReceipt(null);
    setProjectTitle('');
    setTeamMembers('');
    setMessage('');
    setLinks([{ id: 'lnk-0', label: '', url: '' }]);
    setFiles([]);
    setError('');
  };

  const effectiveMode = canSeePitch ? mode : 'join';

  return (
    <div className="pp-page">
      <section className="pp-hero">
        <div className="pp-container">
          <div className="pp-breadcrumb">
            <Link to="/projects">Projects</Link>
            <span>/</span>
            {wing && (
              <>
                <Link to={`/projects/${wing.slug}`}>{wing.shortName}</Link>
                <span>/</span>
              </>
            )}
            <span>{canSeePitch ? 'Pitch & Join' : 'Join Wing'}</span>
          </div>
          <h1 className="pp-hero-title">
            {effectiveMode === 'pitch' ? 'Pitch a Project' : 'Join a Technical Wing'}
          </h1>
          <p className="pp-hero-sub">
            {effectiveMode === 'pitch'
              ? 'Share your idea, links, and supporting documents.'
              : 'Send your interest, links, and resume to join the wing.'}
          </p>
        </div>
      </section>

      <div className="pp-container pp-main">
        {student?.loading ? (
          <div className="pp-gate-wrap">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#475569', fontSize: '0.9rem' }}>
              <Loader2 size={18} className="animate-spin" /> Checking your account...
            </div>
          </div>
        ) : !student?.authed ? (
          <div className="pp-gate-wrap">
            <div className="pp-gate-icon">
              <Lock size={24} />
            </div>
            <h2 className="pp-gate-title">Sign in to continue</h2>
            <p className="pp-gate-text">
              {searchParams.get('mode') === 'join'
                ? 'Log in with your student account to join a wing.'
                : 'Log in with your student account to continue.'}
            </p>
            <div className="pp-gate-actions">
              <Link
                to={`/login?next=${encodeURIComponent(returnPath)}`}
                className="pp-btn pp-btn-primary"
              >
                Sign in / Sign up
              </Link>
              <Link
                to={wing ? `/projects/${wing.slug}` : '/projects'}
                className="pp-btn pp-btn-outline"
              >
                <ArrowLeft size={16} /> Back to {wing ? wing.shortName : 'Projects'}
              </Link>
            </div>
          </div>
        ) : !isCbitStudent ? (
          <div className="pp-gate-wrap">
            <div className="pp-gate-icon">
              <Lock size={24} />
            </div>
            <h2 className="pp-gate-title">CBIT members only</h2>
            <p className="pp-gate-text">
              Only active CBIT IETE members can join a wing or pitch a project.
            </p>
            <div className="pp-gate-actions">
              <Link
                to={wing ? `/projects/${wing.slug}` : '/projects'}
                className="pp-btn pp-btn-primary"
              >
                <ArrowLeft size={16} /> Back to {wing ? wing.shortName : 'Projects'}
              </Link>
            </div>
          </div>
        ) : needsMembershipForPitch ? (
          <div className="pp-gate-wrap">
            <div className="pp-gate-icon">
              <Lock size={24} />
            </div>
            <h2 className="pp-gate-title">
              {membershipState === 'pending_hq'
                ? 'Membership pending approval'
                : membershipState === 'expired'
                ? 'Membership expired'
                : 'Active membership required'}
            </h2>
            <p className="pp-gate-text">
              {membershipState === 'pending_hq'
                ? 'You can join a wing or pitch a project once your membership is active.'
                : membershipState === 'expired'
                ? 'Renew your membership to join a wing or pitch a project.'
                : membershipState === 'rejected'
                ? 'Your previous application was not approved. Please apply again.'
                : 'Only active CBIT IETE members can join a wing or pitch a project.'}
            </p>
            <div className="pp-gate-actions">
              {membershipState === 'pending_hq' ? (
                <Link to="/portal" className="pp-btn pp-btn-primary">
                  View Membership Status
                </Link>
              ) : (
                <Link to="/membership" className="pp-btn pp-btn-primary">
                  {membershipState === 'expired' ? 'Renew Membership' : 'Take Membership'}
                </Link>
              )}
              <Link
                to={wing ? `/projects/${wing.slug}` : '/projects'}
                className="pp-btn pp-btn-outline"
              >
                <ArrowLeft size={16} /> Back to {wing ? wing.shortName : 'Projects'}
              </Link>
            </div>
          </div>
        ) : receipt ? (
          <div className="pp-success">
            <div className="pp-success-icon">
              <CheckCircle2 size={30} />
            </div>
            <div className="pp-success-id">{receipt.id}</div>
            <h2 className="pp-success-title">
              {receipt.mode === 'pitch' ? 'Project Pitch Submitted' : 'Join Request Sent'}
            </h2>
            <p className="pp-success-text">
              {receipt.mode === 'pitch' && receipt.projectTitle ? (
                <>
                  <strong>{receipt.projectTitle}</strong> has been sent to{' '}
                  <strong>{receipt.wingName}</strong>.
                </>
              ) : (
                <>
                  Your request for <strong>{receipt.wingName}</strong> has been received.
                </>
              )}{' '}
              We&apos;ll reply to <strong>{receipt.email}</strong>.
              {(receipt.linkCount > 0 || receipt.attachmentCount > 0) && (
                <>
                  <br />
                  Included {receipt.linkCount} link{receipt.linkCount === 1 ? '' : 's'} and{' '}
                  {receipt.attachmentCount} file{receipt.attachmentCount === 1 ? '' : 's'}.
                </>
              )}
            </p>
            <div className="pp-success-actions">
              <Link to={`/projects/${receipt.wingSlug}`} className="pp-btn pp-btn-primary">
                Back to Wing
              </Link>
              <button type="button" onClick={resetForm} className="pp-btn pp-btn-outline">
                Submit Another
              </button>
              <Link to="/portal" className="pp-btn pp-btn-outline">
                Student Portal
              </Link>
            </div>
          </div>
        ) : (
          <div className="pp-grid">
            <div className="pp-card">
              {canSeePitch && (
                <div className="pp-mode-switch" role="tablist" aria-label="Submission type">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'pitch'}
                    onClick={() => {
                      setMode('pitch');
                      setError('');
                    }}
                    className={`pp-mode-btn${effectiveMode === 'pitch' ? ' is-active' : ''}`}
                  >
                    <Rocket size={16} /> Pitch a Project
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'join'}
                    onClick={() => {
                      setMode('join');
                      setError('');
                    }}
                    className={`pp-mode-btn${effectiveMode === 'join' ? ' is-active' : ''}`}
                  >
                    <Users size={16} /> Join a Wing
                  </button>
                </div>
              )}

              <div className="pp-account-strip">
                <div className="pp-avatar">{initialsOf(displayName)}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="pp-account-name">
                    {displayName}
                    {displayRoll ? ` · ${displayRoll}` : ''}
                  </div>
                  <div className="pp-account-meta">
                    {[displayEmail, displayCollege].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="pp-form">
                {error && <div className="pp-alert pp-alert-error">{error}</div>}

                <div className="pp-field">
                  <label htmlFor="pp-wing" className="pp-label">
                    Technical Wing *
                  </label>
                  <select
                    id="pp-wing"
                    value={selectedSlug}
                    onChange={(e) => setSelectedSlug(e.target.value)}
                    className="pp-select"
                  >
                    {wings.map((w) => (
                      <option key={w.slug} value={w.slug}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                {effectiveMode === 'pitch' && (
                  <div className="pp-row-2">
                    <div className="pp-field">
                      <label htmlFor="pp-title" className="pp-label">
                        Project Title *
                      </label>
                      <input
                        id="pp-title"
                        type="text"
                        required
                        maxLength={140}
                        placeholder="e.g. Low-Power RISC-V Edge Node"
                        value={projectTitle}
                        onChange={(e) => setProjectTitle(e.target.value)}
                        className="pp-input"
                      />
                    </div>
                    <div className="pp-field">
                      <label htmlFor="pp-team" className="pp-label">
                        Teammates <span className="pp-label-opt">(optional)</span>
                      </label>
                      <input
                        id="pp-team"
                        type="text"
                        maxLength={400}
                        placeholder="Names or roll numbers"
                        value={teamMembers}
                        onChange={(e) => setTeamMembers(e.target.value)}
                        className="pp-input"
                      />
                    </div>
                  </div>
                )}

                <div className="pp-field">
                  <label htmlFor="pp-message" className="pp-label">
                    {effectiveMode === 'pitch' ? 'Project Description *' : 'About Your Interest *'}
                  </label>
                  <textarea
                    id="pp-message"
                    required
                    maxLength={4000}
                    placeholder={
                      effectiveMode === 'pitch'
                        ? 'Summarize the problem, your approach, and what support or hardware you need.'
                        : 'Share the topics, tools, or projects you would like to work on.'
                    }
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="pp-textarea"
                  />
                </div>

                <hr className="pp-divider" />

                {/* Links Section */}
                <div className="pp-field" style={{ gap: '0.75rem' }}>
                  <div className="pp-section-head">
                    <div>
                      <h3 className="pp-section-title">
                        <Link2 size={16} color="#0304d2" /> Relevant Links
                      </h3>
                      <p className="pp-section-sub">GitHub, Figma, Drive folder, slides, or demo video.</p>
                    </div>
                    <button
                      type="button"
                      onClick={addLinkRow}
                      disabled={links.length >= MAX_LINKS}
                      className="pp-add-btn"
                    >
                      <Plus size={13} /> Add link
                    </button>
                  </div>

                  <div className="pp-links-list">
                    {links.map((row) => (
                      <div key={row.id} className="pp-link-row">
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="Label (e.g. GitHub)"
                          value={row.label}
                          onChange={(e) => updateLinkRow(row.id, 'label', e.target.value)}
                          className="pp-input"
                        />
                        <input
                          type="text"
                          maxLength={500}
                          placeholder="https://..."
                          value={row.url}
                          onChange={(e) => updateLinkRow(row.id, 'url', e.target.value)}
                          className="pp-input"
                        />
                        <button
                          type="button"
                          onClick={() => removeLinkRow(row.id)}
                          className="pp-icon-btn"
                          aria-label="Remove link"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <hr className="pp-divider" />

                {/* Documents Section */}
                <div className="pp-field" style={{ gap: '0.75rem' }}>
                  <div className="pp-section-head">
                    <div>
                      <h3 className="pp-section-title">
                        <Upload size={16} color="#0304d2" /> Documents &amp; Images
                      </h3>
                      <p className="pp-section-sub">
                        PDF, DOC, PPT, TXT, or images — up to {MAX_FILES} files (8 MB each).
                      </p>
                    </div>
                  </div>

                  <div
                    className={`pp-dropzone${dragOver ? ' is-drag' : ''}${
                      files.length >= MAX_FILES ? ' is-disabled' : ''
                    }`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (files.length < MAX_FILES) setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => {
                      if (files.length < MAX_FILES) fileInputRef.current?.click();
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && files.length < MAX_FILES) {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept={ACCEPT_ATTR}
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        handleFilesSelected(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <div className="pp-drop-icon">
                      <Upload size={18} />
                    </div>
                    <div className="pp-drop-title">
                      {files.length >= MAX_FILES
                        ? 'Maximum files attached'
                        : 'Click to upload or drag & drop'}
                    </div>
                    <div className="pp-drop-sub">
                      {files.length} / {MAX_FILES} attached
                    </div>
                  </div>

                  {files.length > 0 && (
                    <div className="pp-files-list">
                      {files.map((item) => {
                        const isImg = /^image\//i.test(item.mimeType || '');
                        return (
                          <div
                            key={item.id}
                            className={`pp-file-item${item.error ? ' is-error' : ''}`}
                          >
                            <div className="pp-file-icon">
                              {isImg ? <ImageIcon size={16} /> : <FileText size={16} />}
                            </div>
                            <div className="pp-file-info">
                              <div className="pp-file-name">{item.fileName}</div>
                              {item.uploading ? (
                                <div className="pp-file-meta">
                                  <Loader2 size={12} className="animate-spin" /> Uploading...
                                </div>
                              ) : item.error ? (
                                <div className="pp-file-meta is-err">{item.error}</div>
                              ) : (
                                <div className="pp-file-meta is-ok">
                                  <CheckCircle2 size={12} /> Ready · {formatBytes(item.size)}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFile(item.id)}
                              className="pp-icon-btn"
                              aria-label={`Remove ${item.fileName}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy || files.some((f) => f.uploading)}
                  className="pp-btn pp-btn-primary pp-submit-btn"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {busy
                    ? 'Submitting...'
                    : effectiveMode === 'pitch'
                    ? 'Submit Project Pitch'
                    : 'Send Join Request'}
                </button>
              </form>
            </div>

            {/* Wing Details Sidebar */}
            {wing && (
              <aside className="pp-aside">
                <div className="pp-wing-card">
                  {wing.image && <img src={wing.image} alt={wing.name} className="pp-wing-img" />}
                  <div className="pp-wing-body">
                    <span className="pp-wing-tag">{wing.shortName}</span>
                    <h2 className="pp-wing-name">{wing.name}</h2>
                    {(() => {
                      const wLab = String(wing.lab ?? '').trim();
                      const wTime = String(wing.meetingTime ?? '').trim();
                      const wTools = (wing.tools || []).map((t) => String(t ?? '').trim()).filter(Boolean).slice(0, 6);
                      return (
                        <>
                          {(wLab || wTime) && (
                            <div className="pp-wing-meta">
                              {wLab && (
                                <span className="pp-wing-meta-row">
                                  <MapPin size={14} color="#0304d2" /> {wLab}
                                </span>
                              )}
                              {wTime && (
                                <span className="pp-wing-meta-row">
                                  <Clock size={14} color="#0304d2" /> {wTime}
                                </span>
                              )}
                            </div>
                          )}
                          {wTools.length > 0 && (
                            <div className="pp-tools">
                              {wTools.map((t) => (
                                <span key={t} className="pp-tool-chip">
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      );
                    })()}
                    <Link
                      to={`/projects/${wing.slug}`}
                      className="pp-btn pp-btn-outline"
                      style={{ marginTop: '0.5rem', padding: '0.62rem 1rem', fontSize: '0.8rem' }}
                    >
                      <ArrowLeft size={14} /> View Wing Details
                    </Link>
                  </div>
                </div>

                <div className="pp-tips-card">
                  <ScrollRevealText as="h3" variant="undissolve" tone="navy" className="pp-tips-title">
                    What happens next
                  </ScrollRevealText>
                  <ul className="pp-tips-list">
                    <li>
                      <CheckCircle2 size={15} color="#0304d2" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                      <span>Wing leads review your proposal and attached files.</span>
                    </li>
                    <li>
                      <CheckCircle2 size={15} color="#0304d2" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                      <span>We&apos;ll reach out to {displayEmail} with next steps.</span>
                    </li>
                    <li>
                      <CheckCircle2 size={15} color="#0304d2" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                      <span>Shortlisted ideas get lab access and mentorship.</span>
                    </li>
                  </ul>
                </div>
              </aside>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
