import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, MapPin, Clock, CheckCircle2, Send, X } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { api } from '../utils/api';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';

export default function WingDetailPage() {
  const { wingSlug } = useParams();
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { projectWings } = siteData;
  const wing = projectWings.find((w) => w.slug === wingSlug);

  const [pitchOpen, setPitchOpen] = useState(false);
  const [pitchSubmitted, setPitchSubmitted] = useState(false);
  const [pitch, setPitch] = useState({ name: '', rollNo: '', email: '', message: '' });

  useEffect(() => {
    if (!student?.authed) return;
    const p = student.profile || {};
    const acct = student.studentAccount || {};
    setPitch((prev) => ({
      ...prev,
      name: prev.name || p.name || '',
      rollNo: prev.rollNo || acct.rollNo || p.rollNo || '',
      email: prev.email || acct.email || p.email || '',
    }));
  }, [student]);
  const [pitchBusy, setPitchBusy] = useState(false);
  const [pitchError, setPitchError] = useState('');

  const handlePitch = async (e) => {
    e.preventDefault();
    setPitchBusy(true);
    setPitchError('');
    try {
      await api('/api/submit', { method: 'POST', body: { type: 'join', target: wing.name, ...pitch } });
      setPitchSubmitted(true);
    } catch (err) {
      setPitchError(err.message);
    } finally {
      setPitchBusy(false);
    }
  };

  if (!wing) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center">
        <h1 className="font-display font-bold text-3xl text-iete-950 mb-4">Wing Not Found</h1>
        <Link
          to="/projects"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-iete-600 text-white font-semibold text-sm"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Wings
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white">
      <section className="relative bg-iete-950 text-white overflow-hidden">
        <div className="absolute inset-0">
          <img src={wing.image} alt={wing.name} className="w-full h-full object-cover opacity-25" />
          <div className="absolute inset-0 bg-gradient-to-r from-iete-950 via-iete-950/90 to-iete-950/60" />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="text-xs font-mono-tech text-slate-300 mb-3 flex items-center gap-2">
            <Link to="/projects" className="hover:text-white">Projects</Link>
            <span>/</span>
            <span className="text-iete-300">{wing.shortName}</span>
          </div>

          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">
            {wing.name}
          </h1>
          <p className="text-lg text-slate-200 max-w-2xl mb-6">{wing.tagline}</p>

          <div className="flex flex-wrap gap-6 text-xs text-slate-300">
            <span className="inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-iete-300" /> {wing.lab}
            </span>
            <span className="inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-iete-300" /> {wing.meetingTime}
            </span>
          </div>
        </div>
      </section>

      {/* Switcher */}
      <div className="bg-iete-50 border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center gap-2 overflow-x-auto">
          {projectWings.map((w) => (
            <Link
              key={w.slug}
              to={`/projects/${w.slug}`}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors ${
                w.slug === wing.slug
                  ? 'bg-iete-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-iete-950'
              }`}
            >
              {w.shortName}
            </Link>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-12">
          <div className="space-y-4">
            <h2 className="font-display font-bold text-2xl text-iete-950">Wing Overview</h2>
            <p className="text-slate-600 leading-relaxed text-base">{wing.overview}</p>
            <div className="flex flex-wrap gap-2 pt-2">
              {wing.tools.map((t) => (
                <span
                  key={t}
                  className="px-3 py-1 rounded-md bg-iete-50 border border-slate-200 text-xs font-mono-tech text-slate-700"
                >
                  {t}
                </span>
              ))}
            </div>
            {wing.images?.length > 1 && (
              <PhotoGalleryStrip images={wing.images} title={wing.name} />
            )}
          </div>

          <div className="space-y-6">
            <h2 className="font-display font-bold text-2xl text-iete-950">Wing Projects</h2>
            <div className="space-y-5">
              {wing.projects.map((proj) => (
                <article
                  key={proj.id}
                  className="rounded-xl border border-slate-200 p-7 bg-white space-y-3"
                >
                  <div className="flex items-center justify-between text-xs font-mono-tech">
                    <span className="text-emerald-700 font-semibold">{proj.status}</span>
                    <span className="text-slate-400">
                      {proj.year} · {proj.teamSize}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-xl text-iete-950">{proj.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{proj.summary}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {proj.stack.slice(0, 4).map((tech) => (
                      <span
                        key={tech}
                        className="text-xs font-mono-tech px-2.5 py-0.5 rounded bg-slate-100 text-slate-700"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                  <PhotoGalleryStrip images={proj.images || []} title={proj.title} />
                </article>
              ))}
            </div>
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl bg-iete-50 border border-slate-200 p-7 space-y-4">
            <h3 className="font-display font-bold text-base text-iete-950">Lab Equipment</h3>
            <ul className="space-y-3">
              {wing.equipment.map((eq) => (
                <li key={eq} className="flex items-start gap-2.5 text-sm text-slate-600">
                  <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                  <span>{eq}</span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => {
                setPitchOpen(true);
                setPitchSubmitted(false);
                setPitchError('');
              }}
              className="w-full mt-4 py-3 rounded-xl bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm cursor-pointer"
            >
              Join or Pitch a Project
            </button>
          </div>
        </aside>
      </div>

      {/* Clean Pitch Modal */}
      {pitchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPitchOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 sm:p-7 space-y-4 modal-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Join {wing.shortName}</h3>
              <button onClick={() => setPitchOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {pitchSubmitted ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">
                Request sent for <strong>{pitch.name}</strong>. The wing meets {wing.meetingTime}, and the team
                will reply to {pitch.email}.
              </div>
            ) : (
              <form onSubmit={handlePitch} className="space-y-3">
                {pitchError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{pitchError}</div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Student Name"
                  value={pitch.name}
                  onChange={(e) => setPitch({ ...pitch, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="CBIT Roll Number"
                  value={pitch.rollNo}
                  onChange={(e) => setPitch({ ...pitch, rollNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  required
                  placeholder="Email ID"
                  value={pitch.email}
                  onChange={(e) => setPitch({ ...pitch, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Project Idea / Interest Area"
                  value={pitch.message}
                  onChange={(e) => setPitch({ ...pitch, message: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={pitchBusy}
                  className="w-full py-2.5 rounded-lg bg-iete-600 disabled:opacity-70 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" /> {pitchBusy ? 'Sending...' : 'Submit Request'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
