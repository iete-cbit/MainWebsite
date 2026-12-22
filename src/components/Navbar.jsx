import React, { useState, useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  ArrowUpRight,
  ChevronDown,
  User,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import AnnouncementBar from './AnnouncementBar';

export default function Navbar() {
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { projectWings, eventDivisions, announcements } = siteData;
  const studentLabel = student?.authed
    ? student.studentAccount?.rollNo || student.profile?.rollNo || student.profile?.email || 'My Portal'
    : '';
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setOpenDropdown(null);
  }, [location.pathname]);

  const navLinkClass = ({ isActive }) =>
    `px-3 py-2 text-[13px] xl:text-sm font-medium transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
      isActive ? 'text-iete-600 font-semibold' : 'text-slate-700 hover:text-iete-600'
    }`;

  return (
    <header className="sticky top-0 z-40 w-full">
      {/* Top Announcements Utility Bar */}
      <div className="bg-iete-950 text-slate-300 text-xs border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between gap-4">
          <AnnouncementBar announcements={announcements} />

          <div className="hidden sm:flex items-center gap-5 shrink-0">
            <Link
              to="/login"
              title={student?.authed ? 'Open your Student & Member Dashboard' : 'Student & Member Login'}
              className={`text-white hover:text-iete-300 transition-colors inline-flex items-center gap-1.5 font-semibold${
                student?.authed ? ' font-mono-tech' : ''
              }`}
            >
              <User className="w-3.5 h-3.5" />
              {student?.authed ? studentLabel : 'Student Login'}
            </Link>
            <a
              href="https://www.cbit.ac.in/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors inline-flex items-center gap-1"
            >
              CBIT <ArrowUpRight className="w-3 h-3" />
            </a>
            <a
              href="https://www.iete.org/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors inline-flex items-center gap-1"
            >
              IETE India <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>

      {/* Main Sticky Navbar */}
      <nav
        className={`transition-all duration-300 bg-white/95 backdrop-blur-md border-b ${
          scrolled ? 'border-slate-200 shadow-sm py-2.5' : 'border-slate-100 py-3.5'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0">
            <img
              src="/IETE_Logo.png"
              alt="IETE Official Crest"
              className="w-10 h-10 object-contain"
            />
            <div className="leading-tight">
              <div className="navbar-brand-text font-display font-extrabold text-base sm:text-lg tracking-tight text-iete-950">
                CBIT <span className="text-iete-600">IETE</span>
              </div>
              <p className="text-[11px] text-slate-500">Dept. of ECE · Student Forum</p>
            </div>
          </Link>

          {/* Top Navigation Tabs */}
          <div className="hidden xl:flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>

            <NavLink to="/about" className={navLinkClass}>
              About Us
            </NavLink>

            <NavLink to="/membership" className={navLinkClass}>
              Membership
            </NavLink>

            <div
              className="relative"
              onMouseEnter={() => setOpenDropdown('projects')}
              onMouseLeave={() => setOpenDropdown(null)}
            >
              <NavLink to="/projects" className={navLinkClass}>
                Projects <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </NavLink>
              {openDropdown === 'projects' && (
                <div className="absolute left-0 top-full pt-2 w-60 z-50">
                  <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-2">
                    <Link
                      to="/projects"
                      className="block px-3 py-2 rounded-lg text-xs font-semibold text-iete-600 hover:bg-slate-50"
                    >
                      All Project Wings →
                    </Link>
                    <div className="my-1 border-t border-slate-100" />
                    {projectWings.map((w) => (
                      <Link
                        key={w.slug}
                        to={`/projects/${w.slug}`}
                        className="block px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-iete-50 hover:text-iete-950"
                      >
                        {w.shortName}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div
              className="relative"
              onMouseEnter={() => setOpenDropdown('events')}
              onMouseLeave={() => setOpenDropdown(null)}
            >
              <NavLink to="/events" className={navLinkClass}>
                Events <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </NavLink>
              {openDropdown === 'events' && (
                <div className="absolute left-0 top-full pt-2 w-56 z-50">
                  <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-2">
                    <Link
                      to="/events"
                      className="block px-3 py-2 rounded-lg text-xs font-semibold text-iete-600 hover:bg-slate-50"
                    >
                      All Event Divisions →
                    </Link>
                    <div className="my-1 border-t border-slate-100" />
                    {eventDivisions.map((d) => (
                      <Link
                        key={d.slug}
                        to={`/events/${d.slug}`}
                        className="block px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-iete-50 hover:text-iete-950"
                      >
                        {d.shortName}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <NavLink to="/fest-registrations" className={navLinkClass}>
              Fest Registrations
            </NavLink>

            <div
              className="relative"
              onMouseEnter={() => setOpenDropdown('vault')}
              onMouseLeave={() => setOpenDropdown(null)}
            >
              <NavLink to="/vault" className={navLinkClass}>
                IETE Vault <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </NavLink>
              {openDropdown === 'vault' && (
                <div className="absolute right-0 top-full pt-2 w-48 z-50">
                  <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-2">
                    <Link
                      to="/vault"
                      className="block px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-iete-50 hover:text-iete-950"
                    >
                      Merch
                    </Link>
                    <Link
                      to="/vault/ids"
                      className="block px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-iete-50 hover:text-iete-950"
                    >
                      IDs
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Toggle */}
          <div className="xl:hidden flex items-center gap-2">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation menu"
              className="xl:hidden p-2 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="xl:hidden bg-white border-t border-slate-100 px-5 py-4 space-y-2 shadow-xl max-h-[80vh] overflow-y-auto">
            <Link to="/" className="block py-2 text-sm font-medium text-slate-800">
              Home
            </Link>
            <Link to="/about" className="block py-2 text-sm font-medium text-slate-800">
              About Us
            </Link>
            <Link to="/membership" className="block py-2 text-sm font-medium text-slate-800">
              Membership
            </Link>
            <Link to="/projects" className="block py-2 text-sm font-medium text-slate-800">
              Projects — Wings
            </Link>
            <Link to="/events" className="block py-2 text-sm font-medium text-slate-800">
              Events
            </Link>
            <Link to="/fest-registrations" className="block py-2 text-sm font-medium text-slate-800">
              Fest Registrations
            </Link>
            <Link to="/vault" className="block py-2 text-sm font-medium text-slate-800">
              IETE Vault — Merch
            </Link>
            <Link to="/vault/ids" className="block py-2 text-sm font-medium text-slate-800">
              IETE Vault — IDs
            </Link>
            <Link
              to="/login"
              className={`block py-2 text-sm font-semibold text-iete-600${
                student?.authed ? ' font-mono-tech' : ''
              }`}
            >
              {student?.authed ? studentLabel : 'Student & Member Login'}
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
}
