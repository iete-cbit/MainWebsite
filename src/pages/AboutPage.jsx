import React from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import WelcomeSection from '../components/WelcomeSection';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';
import ScrollRevealLink from '../components/ScrollRevealLink';

export default function AboutPage() {
  const { siteData } = useSiteData();
  const { facultyBoard, aboutConfig } = siteData;

  return (
    <div className="bg-white">
      <WelcomeSection />

      <section className="py-20 sm:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-7 space-y-6">
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950"
            >
              Bridging Academics & Real Hardware Engineering
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              The Institution of Electronics and Telecommunication Engineers (IETE) is India&apos;s leading recognized professional society dedicated to Electronics, Telecommunications, and IT.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              At CBIT Hyderabad, the IETE Student Forum (ISF) empowers ECE and allied undergraduates through project wings, practical bootcamps, technical seminars, and direct alumni mentorship.
            </ScrollRevealText>

            {(aboutConfig.highlights || []).filter((pt) => String(pt ?? '').trim()).length > 0 && (
              <ul className="space-y-3 pt-2">
                {aboutConfig.highlights
                  .map((pt) => String(pt ?? '').trim())
                  .filter(Boolean)
                  .map((pt) => (
                    <li key={pt} className="flex items-start gap-3 text-sm text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-iete-50 border border-slate-200/80 p-8 space-y-6">
            <div className="flex items-center gap-4">
              <ScrollRevealImage className="w-16 h-16 shrink-0">
                <img
                  src="/IETE_Logo.png"
                  alt="IETE Official Logo"
                  className="w-16 h-16 object-contain"
                />
              </ScrollRevealImage>
              {(String(aboutConfig.mottoSanskrit ?? '').trim() || String(aboutConfig.mottoEnglish ?? '').trim()) && (
                <div>
                  <ScrollRevealText
                    as="div"
                    variant="unblur-fade"
                    tone="blue"
                    className="text-xs font-mono-tech text-iete-600 font-bold uppercase"
                  >
                    Official Motto
                  </ScrollRevealText>
                  {String(aboutConfig.mottoSanskrit ?? '').trim() && (
                    <div className="font-display font-bold text-xl text-iete-950">
                      {aboutConfig.mottoSanskrit}
                    </div>
                  )}
                  {String(aboutConfig.mottoEnglish ?? '').trim() && (
                    <div className="text-xs text-slate-500 italic">
                      &ldquo;{aboutConfig.mottoEnglish}&rdquo;
                    </div>
                  )}
                </div>
              )}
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
              <ScrollRevealText
                as="p"
                variant="unblur-fade"
                tone="blue"
                className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
              >
                Advisory Board
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl text-iete-950"
              >
                Faculty Mentors
              </ScrollRevealText>
            </div>
            <ScrollRevealLink
              to="/chat-with-a-student"
              tone="blue"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-iete-600 hover:text-iete-700"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Student & Alumni Directory
            </ScrollRevealLink>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {facultyBoard
              .filter(
                (advisor) =>
                  String(advisor.role ?? '').trim() ||
                  String(advisor.title ?? '').trim() ||
                  String(advisor.focus ?? '').trim()
              )
              .map((advisor, idx) => (
                <div
                  key={advisor.role || idx}
                  className="bg-white rounded-xl border border-slate-200/80 p-7 space-y-2"
                >
                  <GraduationCap className="w-6 h-6 text-iete-600 mb-3" />
                  {String(advisor.role ?? '').trim() && (
                    <h3 className="font-display font-bold text-lg text-iete-950">{advisor.role}</h3>
                  )}
                  {String(advisor.title ?? '').trim() && (
                    <p className="text-xs font-semibold text-iete-600">{advisor.title}</p>
                  )}
                  {String(advisor.focus ?? '').trim() && (
                    <p className="text-sm text-slate-600 leading-relaxed pt-1">{advisor.focus}</p>
                  )}
                </div>
              ))}
          </div>
        </div>
      </section>
    </div>
  );
}
