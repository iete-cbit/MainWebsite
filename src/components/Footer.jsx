import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, MapPin, Mail, Building2, ExternalLink } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';

export default function Footer() {
  const { pathname } = useLocation();
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { projectWings, aboutConfig } = siteData;
  const showCbitCta = pathname === '/' && Boolean(student?.authed && student?.isCbitStudent);

  return (
    <footer className="bg-iete-950 text-slate-300">
      {/* Pre-Footer Calm CTA Strip — home page only, logged-in CBIT students */}
      {showCbitCta && (
        <div className="bg-white text-iete-950 border-t border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                CBIT · DEPARTMENT OF ECE · IETE STUDENT FORUM
              </p>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-iete-950">
                Join CBIT IETE &amp; Connect with Our ECE Community
              </h2>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/membership"
                className="bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm px-6 py-3.5 rounded-md inline-flex items-center gap-2 transition-colors"
              >
                Take ISF Membership <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/chat-with-a-student"
                className="bg-iete-50 hover:bg-slate-100 border border-slate-200 text-iete-950 font-semibold text-sm px-6 py-3.5 rounded-md transition-colors"
              >
                Chat with a Student
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Column Institutional Footer */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand & Address Column */}
          <div className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
                <img
                  src="/IETE_Logo.png"
                  alt="IETE Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="font-display font-extrabold text-lg text-white">
                  CBIT IETE Student Forum
                </div>
                <div className="text-xs text-slate-400">
                  The Institution of Electronics &amp; Telecommunication Engineers
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-400 leading-relaxed">
              Official student chapter under the Department of ECE at Chaitanya Bharathi Institute
              of Technology, advancing VLSI, IoT, RF communications, and peer-led hardware
              innovation.
            </p>

            <div className="space-y-2 text-xs text-slate-400 pt-2">
              {String(aboutConfig.address ?? '').trim() && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-iete-300 shrink-0 mt-0.5" />
                  <span>{aboutConfig.address}</span>
                </div>
              )}
              {String(aboutConfig.email ?? '').trim() && (
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-iete-300 shrink-0" />
                  <span>{aboutConfig.email}</span>
                </div>
              )}
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-iete-300 shrink-0" />
                <span>Affiliated to IETE Hyderabad Centre &amp; IETE New Delhi</span>
              </div>
            </div>
          </div>

          {/* Portal Tabs */}
          <div className="lg:col-span-2">
            <h4 className="font-display font-bold text-sm text-white uppercase tracking-wider mb-4">
              Navigation
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/about" className="hover:text-white transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/membership" className="hover:text-white transition-colors">
                  Membership
                </Link>
              </li>
              <li>
                <Link to="/projects" className="hover:text-white transition-colors">
                  Project Wings
                </Link>
              </li>
              <li>
                <Link to="/events" className="hover:text-white transition-colors">
                  Events &amp; Divisions
                </Link>
              </li>
              <li>
                <Link to="/fest-registrations" className="hover:text-white transition-colors">
                  Fest Registrations
                </Link>
              </li>
              <li>
                <Link to="/merch" className="hover:text-white transition-colors">
                  Club Merch Store
                </Link>
              </li>
            </ul>
          </div>

          {/* Technical Wings */}
          <div className="lg:col-span-3">
            <h4 className="font-display font-bold text-sm text-white uppercase tracking-wider mb-4">
              Project Wings
            </h4>
            <ul className="space-y-2.5 text-sm">
              {projectWings.map((w) => (
                <li key={w.slug}>
                  <Link to={`/projects/${w.slug}`} className="hover:text-white transition-colors">
                    {w.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Connect & Official Links */}
          <div className="lg:col-span-3">
            <h4 className="font-display font-bold text-sm text-white uppercase tracking-wider mb-4">
              Connect &amp; Bodies
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  to="/chat-with-a-student"
                  className="text-iete-300 hover:text-white font-semibold transition-colors"
                >
                  Chat with a Student / Alumni →
                </Link>
              </li>
              <li>
                <a
                  href="https://www.cbit.ac.in/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
                >
                  CBIT Official Website <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
              <li>
                <a
                  href="https://www.iete.org/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
                >
                  IETE India Headquarters <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="mt-12 pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} IETE Student Forum (ISF), Department of ECE · CBIT
            Hyderabad. All rights reserved.
          </p>
          <p className="font-mono-tech text-slate-400">सह वीर्यं करवावहै · Est. CBIT ECE Chapter</p>
        </div>
      </div>
    </footer>
  );
}
