import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import ScrollRevealImage from '../components/ScrollRevealImage';
import PageSections from '../components/blocks/PageSections';

export default function ProjectsPage() {
  const { siteData } = useSiteData();
  const t = useText();
  const student = useStudentProfile();
  const { projectWings } = siteData;
  const [query, setQuery] = useState('');
  const hidePitch = Boolean(student?.authed && !student?.isCbitStudent);

  const matchingWings = projectWings.filter(
    (w) =>
      !query.trim() ||
      w.name.toLowerCase().includes(query.toLowerCase()) ||
      w.tagline.toLowerCase().includes(query.toLowerCase()) ||
      w.projects.some((p) => p.title.toLowerCase().includes(query.toLowerCase()))
  );

  const parts = {
    top: (
      <section className="bg-iete-950 text-white py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            {t('projects.top.eyebrow') && (
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
                {t('projects.top.eyebrow')}
              </p>
            )}
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">
              {t('projects.top.title')}
            </h1>
            <p className="text-slate-300 text-base sm:text-lg leading-relaxed">
              {t('projects.top.text')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto items-stretch sm:items-center">
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search wings or projects..."
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg bg-white text-iete-950 focus:outline-none"
              />
            </div>
            {!hidePitch && t('projects.top.button') && (
              <Link
                to="/projects/pitch"
                className="px-4 py-2.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                {t('projects.top.button')} <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>
      </section>
    ),
    list: (
      <section className="py-20 bg-iete-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {matchingWings.map((wing) => (
              <Link
                key={wing.slug}
                to={`/projects/${wing.slug}`}
                className="group bg-white rounded-xl border border-slate-200/80 overflow-hidden hover:shadow-lg transition-all duration-300 flex flex-col"
              >
                <ScrollRevealImage className="h-48 bg-iete-950 overflow-hidden">
                  <img
                    src={wing.image}
                    alt={wing.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </ScrollRevealImage>
                <div className="p-7 flex-1 flex flex-col">
                  <span className="text-[11px] font-mono-tech text-iete-600 font-semibold mb-1.5">
                    {wing.projects.length} {t('projects.list.count')}
                  </span>
                  <h2 className="font-display font-bold text-xl text-iete-950 group-hover:text-iete-600 transition-colors mb-2">
                    {wing.name}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed flex-1 mb-5">
                    {wing.tagline}
                  </p>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-iete-600 group-hover:text-iete-600">
                    Open {wing.shortName} <ArrowRight className="w-4 h-4" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="bg-white">
      <PageSections page="projects" parts={parts} />
    </div>
  );
}
