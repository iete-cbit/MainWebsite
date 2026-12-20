import React from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';

export default function AboutPage() {
  const { siteData } = useSiteData();
  const { facultyBoard, aboutConfig } = siteData;

  return (
    <div className="bg-white">
      <section className="bg-iete-950 text-white py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
            INNOVATE.CONNECT.ENGINEER.
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight max-w-3xl mb-4">
            {aboutConfig.chapterTitle}
          </h1>
          <p className="text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed">
            {aboutConfig.chapterSubtitle}
          </p>
        </div>
      </section>

      <section className="py-20 sm:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-7 space-y-6">
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950">
              Bridging Academics &amp; Real Hardware Engineering
            </h2>
            <p className="text-slate-600 leading-relaxed text-base">
              The <strong>Institution of Electronics and Telecommunication Engineers (IETE)</strong>{' '}
              is India&apos;s leading recognized professional society dedicated to Electronics,
              Telecommunications, and IT.
            </p>
            <p className="text-slate-600 leading-relaxed text-base">
              At CBIT Hyderabad, the <strong>IETE Student Forum (ISF)</strong> empowers ECE and
              allied undergraduates through project wings, practical bootcamps, technical seminars,
              and direct alumni mentorship.
            </p>

            <ul className="space-y-3 pt-2">
              {aboutConfig.highlights.map((pt) => (
                <li key={pt} className="flex items-start gap-3 text-sm text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-iete-50 border border-slate-200/80 p-8 space-y-6">
            <div className="flex items-center gap-4">
              <img
                src="/IETE_Logo.png"
                alt="IETE Official Logo"
                className="w-16 h-16 object-contain shrink-0"
              />
              <div>
                <div className="text-xs font-mono-tech text-iete-600 font-bold uppercase">
                  Official Motto
                </div>
                <div className="font-display font-bold text-xl text-iete-950">
                  {aboutConfig.mottoSanskrit}
                </div>
                <div className="text-xs text-slate-500 italic">
                  &ldquo;{aboutConfig.mottoEnglish}&rdquo;
                </div>
              </div>
            </div>

            <div className="space-y-3 text-sm border-t border-slate-200 pt-5 text-slate-600">
              <div className="flex justify-between gap-4">
                <span>Institution</span>
                <span className="font-semibold text-iete-950">CBIT, Gandipet</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Department</span>
                <span className="font-semibold text-iete-950">Dept. of ECE</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Centre</span>
                <span className="font-semibold text-iete-950">IETE Hyderabad</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/membership"
                className="px-4 py-2.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold"
              >
                Take Membership
              </Link>
              <Link
                to="/chat-with-a-student"
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-white text-xs font-semibold"
              >
                Meet Core &amp; Alumni
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-iete-50 border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                Advisory Board
              </p>
              <h2 className="font-display font-extrabold text-3xl text-iete-950">
                Faculty Mentors
              </h2>
            </div>
            <Link
              to="/chat-with-a-student"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-iete-600 hover:text-iete-600"
            >
              Student &amp; Alumni Directory <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {facultyBoard.map((advisor) => (
              <div
                key={advisor.role}
                className="bg-white rounded-xl border border-slate-200/80 p-7 space-y-2"
              >
                <GraduationCap className="w-6 h-6 text-iete-600 mb-3" />
                <h3 className="font-display font-bold text-lg text-iete-950">{advisor.role}</h3>
                <p className="text-xs font-semibold text-iete-600">{advisor.title}</p>
                <p className="text-sm text-slate-600 leading-relaxed pt-1">{advisor.focus}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
