import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, MapPin, Clock, CheckCircle2, Rocket } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';
import ScrollRevealText from '../components/ScrollRevealText';

export default function WingDetailPage() {
  const { wingSlug } = useParams();
  const { siteData } = useSiteData();
  const t = useText();
  const student = useStudentProfile();
  const { projectWings } = siteData;
  const wing = projectWings.find((w) => w.slug === wingSlug);
  const hidePitch = Boolean(student?.authed && !student?.isCbitStudent);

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

  const wingLab = String(wing.lab ?? '').trim();
  const wingMeetingTime = String(wing.meetingTime ?? '').trim();
  const wingTools = (wing.tools || []).map((tool) => String(tool ?? '').trim()).filter(Boolean);
  const wingEquipment = (wing.equipment || []).map((eq) => String(eq ?? '').trim()).filter(Boolean);
  const showSidebar = wingEquipment.length > 0 || !hidePitch;

  return (
    <div className="bg-white">
      <section className="relative bg-iete-950 text-white overflow-hidden">
        <div className="absolute inset-0">
          {wing.image && <img src={wing.image} alt={wing.name} className="w-full h-full object-cover opacity-25" />}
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
          {String(wing.tagline ?? '').trim() && (
            <p className={`text-lg text-slate-200 max-w-2xl${wingLab || wingMeetingTime ? ' mb-6' : ''}`}>
              {wing.tagline}
            </p>
          )}

          {(wingLab || wingMeetingTime) && (
            <div className="flex flex-wrap gap-6 text-xs text-slate-300">
              {wingLab && (
                <span className="inline-flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-iete-300" /> {wingLab}
                </span>
              )}
              {wingMeetingTime && (
                <span className="inline-flex items-center gap-2">
                  <Clock className="w-4 h-4 text-iete-300" /> {wingMeetingTime}
                </span>
              )}
            </div>
          )}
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
        <div className={`${showSidebar ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-12`}>
          <div className="space-y-4">
            <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-bold text-2xl text-iete-950">
              {t('projects.wing.overview')}
            </ScrollRevealText>
            {String(wing.overview ?? '').trim() && (
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="text-slate-600 leading-relaxed text-base">
                {String(wing.overview)}
              </ScrollRevealText>
            )}
            {wingTools.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {wingTools.map((tool) => (
                  <span
                    key={tool}
                    className="px-3 py-1 rounded-md bg-iete-50 border border-slate-200 text-xs font-mono-tech text-slate-700"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            )}
            {wing.images?.length > 1 && (
              <PhotoGalleryStrip images={wing.images} title={wing.name} />
            )}
          </div>

          <div className="space-y-6">
            <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-bold text-2xl text-iete-950">
              {t('projects.wing.projects')}
            </ScrollRevealText>
            <div className="space-y-5">
              {wing.projects.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-iete-50 p-8 sm:p-10 text-center space-y-3">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 text-iete-600 flex items-center justify-center mx-auto">
                    <Rocket className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-bold text-lg text-iete-950">
                    {t('projects.wing.emptyTitle')}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
                    {t('projects.wing.emptyText', { wing: wing.shortName || wing.name })}
                  </p>
                  {!hidePitch && (
                    <div className="pt-2">
                      <Link
                        to={`/projects/${wing.slug}/pitch`}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white font-semibold text-xs sm:text-sm transition-colors"
                      >
                        <Rocket className="w-4 h-4" /> {t('projects.pitch.pitchTitle')}
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
              wing.projects.map((proj) => {
                const projStatus = String(proj.status ?? '').trim();
                const projMeta = [proj.year, proj.teamSize]
                  .map((v) => String(v ?? '').trim())
                  .filter(Boolean)
                  .join(' · ');
                const projStack = (proj.stack || [])
                  .map((s) => String(s ?? '').trim())
                  .filter(Boolean)
                  .slice(0, 4);
                return (
                  <article
                    key={proj.id}
                    className="rounded-xl border border-slate-200 p-7 bg-white space-y-3"
                  >
                    {(projStatus || projMeta) && (
                      <div className="flex items-center justify-between text-xs font-mono-tech">
                        {projStatus ? (
                          <span className="text-emerald-700 font-semibold">{projStatus}</span>
                        ) : (
                          <span />
                        )}
                        {projMeta && <span className="text-slate-400">{projMeta}</span>}
                      </div>
                    )}
                    <h3 className="font-display font-bold text-xl text-iete-950">{proj.title}</h3>
                    {String(proj.summary ?? '').trim() && (
                      <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="text-sm text-slate-600 leading-relaxed">
                        {String(proj.summary)}
                      </ScrollRevealText>
                    )}
                    {projStack.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {projStack.map((tech) => (
                          <span
                            key={tech}
                            className="text-xs font-mono-tech px-2.5 py-0.5 rounded bg-slate-100 text-slate-700"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    )}
                    <PhotoGalleryStrip images={proj.images || []} title={proj.title} />
                  </article>
                );
              })
              )}
            </div>
          </div>
        </div>

        {showSidebar && (
          <aside className="lg:col-span-4 space-y-6">
            <div className="rounded-2xl bg-iete-50 border border-slate-200 p-7 space-y-4">
              {wingEquipment.length > 0 && (
                <>
                  <h3 className="font-display font-bold text-base text-iete-950">{t('projects.wing.equipment')}</h3>
                  <ul className="space-y-3">
                    {wingEquipment.map((eq) => (
                      <li key={eq} className="flex items-start gap-2.5 text-sm text-slate-600">
                        <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                        <span>{eq}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {!hidePitch && (
                <Link
                  to={`/projects/${wing.slug}/pitch`}
                  className={`w-full${wingEquipment.length > 0 ? ' mt-4' : ''} py-3 rounded-xl bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors`}
                >
                  <Rocket className="w-4 h-4" /> {t('projects.wing.button')}
                </Link>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
