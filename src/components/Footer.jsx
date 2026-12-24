import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Building2, ExternalLink, Facebook, Instagram, Linkedin, Mail, MapPin, MessageCircle, Phone, Youtube } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { isWebLink, safeLink } from '../utils/links';
import { menuLinks } from './Navbar';
import SiteLogo from './SiteLogo';
import SmartLink from './SmartLink';

const XIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
    <path d="M18.2 2.3h3.3l-7.2 8.2 8.5 11.2h-6.7l-5.2-6.8-6 6.8H1.6l7.7-8.8L1.2 2.3H8l4.7 6.2 5.5-6.2Zm-1.2 17.5h1.8L7 4.1H5l12 15.7Z" />
  </svg>
);

const SOCIAL = [
  ['instagram', 'Instagram', Instagram],
  ['linkedin', 'LinkedIn', Linkedin],
  ['youtube', 'YouTube', Youtube],
  ['whatsapp', 'WhatsApp', MessageCircle],
  ['facebook', 'Facebook', Facebook],
  ['x', 'X (Twitter)', XIcon],
];

export default function Footer() {
  const { pathname } = useLocation();
  const { siteData } = useSiteData();
  const t = useText();
  const student = useStudentProfile();
  const { aboutConfig, navigation, siteDetails } = siteData;
  const showCbitCta = pathname === '/' && Boolean(student?.authed && student?.isCbitStudent);
  const columns = (navigation.footer || [])
    .map((c) => ({ ...c, links: menuLinks(c, siteData) }))
    .filter((c) => c.links.length > 0);
  const social = SOCIAL.filter(([key]) => safeLink(siteDetails[key]));
  const email = String(aboutConfig.email ?? '').trim();
  const phone = String(siteDetails.phone ?? '').trim();

  return (
    <footer className="bg-iete-950 text-slate-300">
      {/* Pre-Footer Calm CTA Strip — home page only, logged-in CBIT students */}
      {showCbitCta && (
        <div className="bg-white text-iete-950 border-t border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                {t('shared.footer.joinEyebrow')}
              </p>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-iete-950">
                {t('shared.footer.joinTitle')}
              </h2>
            </div>
            <div className="flex flex-wrap gap-3">
              {t('shared.footer.joinButton1') && (
                <Link
                  to="/membership"
                  className="bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm px-6 py-3.5 rounded-md inline-flex items-center gap-2 transition-colors"
                >
                  {t('shared.footer.joinButton1')} <ArrowRight className="w-4 h-4" />
                </Link>
              )}
              {t('shared.footer.joinButton2') && (
                <Link
                  to="/chat-with-a-student"
                  className="bg-iete-50 hover:bg-slate-100 border border-slate-200 text-iete-950 font-semibold text-sm px-6 py-3.5 rounded-md transition-colors"
                >
                  {t('shared.footer.joinButton2')}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Column Institutional Footer */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className={`footer-grid has-${columns.length}`} style={{ '--columns': Math.min(columns.length, 4) }}>
          {/* Brand & Address Column */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
                <SiteLogo className="w-full h-full object-contain" />
              </div>
              <div>
                <div className="font-display font-extrabold text-lg text-white">{t('shared.footer.name')}</div>
                <div className="text-xs text-slate-400">{t('shared.footer.line')}</div>
              </div>
            </div>

            {t('shared.footer.text') && (
              <p className="text-sm text-slate-400 leading-relaxed">{t('shared.footer.text')}</p>
            )}

            <div className="space-y-2 text-xs text-slate-400 pt-2">
              {String(aboutConfig.address ?? '').trim() && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-iete-300 shrink-0 mt-0.5" />
                  <span>{aboutConfig.address}</span>
                </div>
              )}
              {email && (
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-iete-300 shrink-0" />
                  <a href={`mailto:${email}`} className="hover:text-white transition-colors">{email}</a>
                </div>
              )}
              {phone && (
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-iete-300 shrink-0" />
                  <a href={safeLink(phone) || undefined} className="hover:text-white transition-colors">{phone}</a>
                </div>
              )}
              {t('shared.footer.affiliation') && (
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-iete-300 shrink-0" />
                  <span>{t('shared.footer.affiliation')}</span>
                </div>
              )}
            </div>

            {social.length > 0 && (
              <div className="footer-social">
                {social.map(([key, name, Icon]) => (
                  <SmartLink key={key} to={siteDetails[key]} aria-label={name} title={name}>
                    <Icon aria-hidden="true" />
                  </SmartLink>
                ))}
              </div>
            )}
          </div>

          {columns.map((column, i) => (
            <div key={column.id || i}>
              <h4 className="font-display font-bold text-sm text-white uppercase tracking-wider mb-4">{column.title}</h4>
              <ul className="space-y-2.5 text-sm">
                {column.links.map((l, n) => (
                  <li key={n}>
                    <SmartLink
                      to={l.to}
                      className={`inline-flex items-center gap-1.5 hover:text-white transition-colors${
                        // A label ending in an arrow stands out from the rest
                        l.label.trim().endsWith('→') ? ' text-iete-300 font-semibold' : ''
                      }`}
                    >
                      {l.long || l.label} {isWebLink(safeLink(l.to)) && <ExternalLink className="w-3.5 h-3.5" />}
                    </SmartLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom Copyright */}
        <div className="mt-12 pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} {t('shared.footer.copyright')}
          </p>
          {t('shared.footer.motto') && <p className="font-mono-tech text-slate-400">{t('shared.footer.motto')}</p>}
        </div>
      </div>
    </footer>
  );
}
