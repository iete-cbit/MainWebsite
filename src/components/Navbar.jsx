import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X, ArrowUpRight, ChevronDown, User } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { isWebLink, safeLink } from '../utils/links';
import { isLinkShown } from '../utils/siteLayout';
import AnnouncementBar from './AnnouncementBar';
import SiteLogo from './SiteLogo';
import SmartLink from './SmartLink';

/** Links inside a menu item, without those that lead to a hidden page. */
export function menuLinks(item, siteData) {
  const links =
    item.dropdown === 'wings'
      ? siteData.projectWings.map((w) => ({ label: w.shortName, long: w.name, to: `/projects/${w.slug}` }))
      : item.dropdown === 'divisions'
        ? siteData.eventDivisions.map((d) => ({ label: d.shortName, long: d.name, to: `/events/${d.slug}` }))
        : item.dropdown === 'links'
          ? item.links || []
          : [];
  return links.filter((l) => l.label && isLinkShown(siteData, safeLink(l.to)));
}

const linkClass = (active) =>
  `px-3 py-2 text-[13px] xl:text-sm font-medium transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
    active ? 'text-iete-600 font-semibold' : 'text-slate-700 hover:text-iete-600'
  }`;

const dropLinkClass = 'block px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-iete-50 hover:text-iete-950';

/** One item of the wide menu: a link, a list that drops down, or both. */
function MenuItem({ item, alignRight }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);

  const to = safeLink(item.to);
  const words = (
    <>
      {item.label}
      {item.links.length > 0 && <ChevronDown className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />}
    </>
  );
  const main = to.startsWith('/') ? (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => linkClass(isActive)}>{words}</NavLink>
  ) : to ? (
    <SmartLink to={to} className={linkClass(false)}>{words}</SmartLink>
  ) : (
    <button type="button" className={`${linkClass(false)} cursor-pointer`} aria-expanded={open} onClick={() => setOpen(true)}>
      {words}
    </button>
  );
  if (!item.links.length) return main;

  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      {main}
      {open && (
        <div className={`absolute ${alignRight ? 'right-0' : 'left-0'} top-full pt-2 w-60 z-50`}>
          <div className="nav-drop bg-white rounded-xl shadow-lg border border-slate-200 p-2">
            {item.allLabel && to && (
              <>
                <SmartLink to={to} className="block px-3 py-2 rounded-lg text-xs font-semibold text-iete-600 hover:bg-slate-50">
                  {item.allLabel}
                </SmartLink>
                <div className="my-1 border-t border-slate-100" />
              </>
            )}
            {item.links.map((l, i) => (
              <SmartLink key={i} to={l.to} className={dropLinkClass}>{l.label}</SmartLink>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** How many menu items fit beside the logo; the rest go under "More". */
function useFittingItems(count, labels) {
  const row = useRef(null);
  const measure = useRef(null);
  const [fitting, setFitting] = useState(count);

  useLayoutEffect(() => {
    const update = () => {
      const space = row.current?.clientWidth;
      if (!space) return; // hidden on small screens
      const widths = [...measure.current.children].map((el) => el.getBoundingClientRect().width + 4);
      const more = widths.pop();
      if (widths.reduce((a, b) => a + b, 0) <= space) return setFitting(widths.length);
      let used = more;
      let n = 0;
      while (n < widths.length && used + widths[n] <= space) used += widths[n++];
      setFitting(n);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(row.current);
    observer.observe(measure.current); // changes when the font arrives
    return () => observer.disconnect();
  }, [labels]);

  return { row, measure, fitting: Math.min(fitting, count) };
}

export default function Navbar() {
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { announcements, navigation, siteDetails } = siteData;
  const studentLabel = student?.authed
    ? student.studentAccount?.rollNo || student.profile?.rollNo || student.profile?.email || 'My Portal'
    : '';
  const panel = student?.panel && { page: student.panel.page, label: student.panel.isHead ? 'Team Head Dashboard' : 'Interviews' };
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const items = (navigation.menu || [])
    .map((item) => ({ ...item, to: isLinkShown(siteData, safeLink(item.to)) ? item.to : '', links: menuLinks(item, siteData) }))
    .filter((item) => item.label && (item.to || item.links.length));
  const topLinks = (navigation.top || []).filter((l) => l.label && isLinkShown(siteData, safeLink(l.to)));
  const { row, measure, fitting } = useFittingItems(items.length, items.map((i) => `${i.label}${i.links.length > 0}`).join('|'));
  const extra = items.slice(fitting);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setMobileOpen(false), [location.pathname]);

  const brand = String(siteDetails.brandName || '').trim().split(/\s+/);
  const lastWord = brand.pop();

  return (
    <header className="sticky top-0 z-40 w-full">
      {/* Top Announcements Utility Bar */}
      <div className="bg-iete-950 text-slate-300 text-xs border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between gap-4">
          <AnnouncementBar announcements={announcements} />

          <div className="hidden sm:flex items-center gap-5 shrink-0">
            {panel && (
              <Link to={panel.page} className="text-white hover:text-iete-300 transition-colors font-semibold">{panel.label}</Link>
            )}
            {(!panel || student.authed) && <Link
              to="/login"
              title={student?.authed ? 'Open your Student & Member Dashboard' : 'Student & Member Login'}
              className={`text-white hover:text-iete-300 transition-colors inline-flex items-center gap-1.5 font-semibold${
                student?.authed ? ' font-mono-tech' : ''
              }`}
            >
              <User className="w-3.5 h-3.5" />
              {student?.authed ? studentLabel : 'Student Login'}
            </Link>}
            {topLinks.map((l, i) => (
              <SmartLink key={i} to={l.to} className="hover:text-white transition-colors inline-flex items-center gap-1">
                {l.label} {isWebLink(safeLink(l.to)) && <ArrowUpRight className="w-3 h-3" />}
              </SmartLink>
            ))}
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
            <SiteLogo className="w-10 h-10 object-contain" />
            <div className="leading-tight">
              <div className="navbar-brand-text font-display font-extrabold text-base sm:text-lg tracking-tight text-iete-950">
                {brand.join(' ')} <span className="text-iete-600">{lastWord}</span>
              </div>
              {siteDetails.brandLine && <p className="text-[11px] text-slate-500">{siteDetails.brandLine}</p>}
            </div>
          </Link>

          {/* Top Navigation Tabs */}
          <div ref={row} className="nav-row hidden xl:flex items-center gap-1">
            {items.slice(0, fitting).map((item, i) => (
              <MenuItem key={item.id || i} item={item} alignRight={i > 2 && i >= items.length - 2} />
            ))}
            {extra.length > 0 && (
              <MenuItem
                item={{
                  label: 'More',
                  links: extra.flatMap((x) => (x.to ? [{ label: x.label, to: x.to }] : x.links)),
                }}
                alignRight
              />
            )}
            {/* Invisible copy of every item, to know how many fit */}
            <div ref={measure} className="nav-measure" aria-hidden="true">
              {[...items, { label: 'More', links: [1] }].map((item, i) => (
                <span key={i} className={linkClass(false)}>
                  {item.label}
                  {item.links.length > 0 && <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              ))}
            </div>
          </div>

          {/* Mobile Toggle */}
          <div className="xl:hidden flex items-center gap-2">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              className="xl:hidden p-2 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="xl:hidden bg-white border-t border-slate-100 px-5 py-4 space-y-2 shadow-xl max-h-[80vh] overflow-y-auto">
            {items.map((item, i) => (
              <React.Fragment key={item.id || i}>
                {item.to ? (
                  <SmartLink to={item.to} className="block py-2 text-sm font-medium text-slate-800">{item.label}</SmartLink>
                ) : (
                  <p className="py-2 text-sm font-medium text-slate-500">{item.label}</p>
                )}
                {/* Wings and divisions are listed on their own page */}
                {item.dropdown === 'links' &&
                  item.links
                    .filter((l) => l.to !== item.to)
                    .map((l, n) => (
                      <SmartLink key={n} to={l.to} className="nav-sub block py-2 text-sm font-medium text-slate-800">
                        {l.label}
                      </SmartLink>
                    ))}
              </React.Fragment>
            ))}
            {panel && <Link to={panel.page} className="block py-2 text-sm font-semibold text-iete-600">{panel.label}</Link>}
            {(!panel || student.authed) && <Link
              to="/login"
              className={`block py-2 text-sm font-semibold text-iete-600${student?.authed ? ' font-mono-tech' : ''}`}
            >
              {student?.authed ? studentLabel : 'Student & Member Login'}
            </Link>}
          </div>
        )}
      </nav>
    </header>
  );
}
