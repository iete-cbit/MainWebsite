import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Linkedin, Instagram } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import CampusGallery from '../components/CampusGallery';
import WelcomeSection from '../components/WelcomeSection';
import HeroCarousel from '../components/HeroCarousel';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';
import ScrollRevealLink from '../components/ScrollRevealLink';
import DhyuthiShowcase from '../components/DhyuthiShowcase';
import SiteLogo from '../components/SiteLogo';
import PersonAvatar from '../components/PersonAvatar';
import PageSections from '../components/blocks/PageSections';

export default function HomePage() {
  const { siteData } = useSiteData();
  const t = useText();
  const {
    heroSlides,
    impactStats,
    projectWings,
    eventDivisions,
    merchProducts,
    directory,
    aboutConfig,
    campusGallery = [],
  } = siteData;

  // Shown in the order chosen in Admin → Pages → Home
  const parts = {
    welcome: <WelcomeSection fullScreen />,
    carousel: (
      <HeroCarousel slides={heroSlides} heading={t('home.carousel.title')} />
    ),
    numbers: (
      <div className="bg-white border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-2 lg:grid-cols-4 gap-8">
          {impactStats.map((stat, i) => (
            <div key={i}>
              <div className="font-display font-extrabold text-3xl text-iete-950">
                {stat.value}
              </div>
              <div className="text-sm font-medium text-slate-600 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    about: (
      <section className="py-20 sm:py-28 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-5">
            <ScrollRevealText
              as="p"
              variant="unblur-fade"
              tone="blue"
              className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold"
            >
              {t('home.about.eyebrow')}
            </ScrollRevealText>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950 leading-tight"
            >
              {t('home.about.title')}
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 text-base sm:text-lg leading-relaxed"
            >
              {t('home.about.text')}
            </ScrollRevealText>
            <div className="flex flex-wrap items-center gap-6 pt-2">
              <ScrollRevealLink
                to="/about"
                tone="blue"
                className="inline-flex items-center gap-2 text-sm font-semibold text-iete-600 hover:text-iete-700"
                icon={<ArrowRight className="w-4 h-4" />}
              >
                {t('home.about.button')}
              </ScrollRevealLink>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-iete-50 border border-slate-200/80 p-8 flex items-center gap-5">
              <ScrollRevealImage className="w-16 h-16 shrink-0">
                <SiteLogo className="w-16 h-16 object-contain" />
              </ScrollRevealImage>
              {(String(aboutConfig.mottoSanskrit ?? '').trim() || String(aboutConfig.mottoEnglish ?? '').trim()) && (
                <div>
                  <ScrollRevealText
                    as="p"
                    variant="unblur-fade"
                    tone="blue"
                    className="text-[11px] font-mono-tech uppercase tracking-wider text-iete-600 font-semibold"
                  >
                    {t('home.about.mottoLabel')}
                  </ScrollRevealText>
                  {String(aboutConfig.mottoSanskrit ?? '').trim() && (
                    <p className="font-display font-bold text-2xl text-iete-950 mt-1">
                      {aboutConfig.mottoSanskrit}
                    </p>
                  )}
                  {String(aboutConfig.mottoEnglish ?? '').trim() && (
                    <p className="text-sm text-slate-500 mt-0.5 italic">
                      &ldquo;{aboutConfig.mottoEnglish}&rdquo;
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    ),
    membership: (
      <section className="py-16 sm:py-20 bg-white border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-iete-50 border border-slate-200/80 p-8 sm:p-12 grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-4 space-y-3">
              <ScrollRevealText
                as="p"
                variant="unblur-fade"
                tone="blue"
                className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold"
              >
                {t('home.membership.eyebrow')}
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950 leading-tight"
              >
                {t('home.membership.title')}
              </ScrollRevealText>
              <div className="pt-2">
                <ScrollRevealLink
                  to="/membership"
                  tone="blue"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-iete-600 hover:text-iete-700"
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  {t('home.membership.button')}
                </ScrollRevealLink>
              </div>
            </div>

            <div className="lg:col-span-8">
              <ScrollRevealText
                as="p"
                variant="unblur-grow"
                tone="slate"
                className="text-slate-600 text-base sm:text-lg leading-relaxed"
              >
                {t('home.membership.text')}
              </ScrollRevealText>
            </div>
          </div>
        </div>
      </section>
    ),
    wings: (
      <section className="py-20 sm:py-28 bg-iete-50 border-y border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <ScrollRevealText
                as="p"
                variant="unblur-fade"
                tone="blue"
                className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
              >
                {t('home.wings.eyebrow')}
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950"
              >
                {t('home.wings.title')}
              </ScrollRevealText>
            </div>
            <ScrollRevealLink
              to="/projects"
              tone="blue"
              className="text-sm font-semibold text-iete-600 hover:text-iete-700 inline-flex items-center gap-1.5"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              {t('home.wings.button')}
            </ScrollRevealLink>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {projectWings.map((wing) => (
              <Link
                key={wing.slug}
                to={`/projects/${wing.slug}`}
                className="group bg-white rounded-xl overflow-hidden border border-slate-200/80 hover:shadow-lg transition-all duration-300 flex flex-col"
              >
                <ScrollRevealImage className="h-48 overflow-hidden bg-iete-950">
                  <img
                    src={wing.image}
                    alt={wing.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </ScrollRevealImage>
                <div className="p-6 flex-1 flex flex-col">
                  <h3 className="font-display font-bold text-lg text-iete-950 group-hover:text-iete-600 transition-colors mb-2">
                    {wing.name}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed flex-1 mb-4">
                    {wing.tagline}
                  </p>
                  <span className="text-xs font-semibold text-iete-600 group-hover:text-iete-600">
                    {t('home.wings.cardLink')}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    ),
    events: (
      <section className="py-20 sm:py-28 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <ScrollRevealText
              as="p"
              variant="unblur-fade"
              tone="blue"
              className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
            >
              {t('home.events.eyebrow')}
            </ScrollRevealText>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950"
            >
              {t('home.events.title')}
            </ScrollRevealText>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {eventDivisions.map((div) => (
              <div
                key={div.slug}
                className="group rounded-xl bg-iete-50 hover:bg-white border border-slate-200/80 p-6 hover:shadow-md transition-all flex flex-col"
              >
                <h3 className="font-display font-bold text-lg text-iete-950 group-hover:text-iete-600 mb-2">
                  {div.shortName}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed flex-1 mb-5">
                  {div.tagline}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80">
                  <Link
                    to={`/events/${div.slug}`}
                    className="text-xs font-semibold text-iete-600 hover:text-iete-700"
                  >
                    {t('home.events.cardLink')}
                  </Link>
                  <Link
                    to={`/events?division=${encodeURIComponent(div.slug)}#calendar`}
                    className="text-xs font-semibold text-slate-600 hover:text-iete-600"
                  >
                    {t('home.events.cardCalendar')}
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-2 flex justify-center">
            <ScrollRevealLink
              to="/events#calendar"
              tone="blue"
              className="inline-flex items-center gap-2 text-sm font-semibold text-iete-600 hover:text-iete-700"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              {t('home.events.button')}
            </ScrollRevealLink>
          </div>
        </div>
      </section>
    ),
    fest: (
      <DhyuthiShowcase />
    ),
    gallery: campusGallery.length > 0 && (
        <section className="py-20 sm:py-24 bg-iete-50 border-y border-slate-100">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <ScrollRevealText
              as="p"
              variant="unblur-fade"
              tone="blue"
              className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
            >
              {t('home.gallery.eyebrow')}
            </ScrollRevealText>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl text-iete-950"
            >
              {t('home.gallery.title')}
            </ScrollRevealText>
          </div>
          <CampusGallery
            images={campusGallery}
            title={t('home.gallery.title')}
          />
        </section>
      ),
    vault: (
      <section className="py-20 sm:py-24 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <ScrollRevealText
                as="p"
                variant="unblur-fade"
                tone="blue"
                className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
              >
                {t('home.vault.eyebrow')}
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl text-iete-950"
              >
                {t('home.vault.title')}
              </ScrollRevealText>
            </div>
            <ScrollRevealLink
              to="/vault"
              tone="blue"
              className="text-sm font-semibold text-iete-600 hover:text-iete-700 inline-flex items-center gap-1.5"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              {t('home.vault.button')}
            </ScrollRevealLink>
          </div>

          <div className="grid sm:grid-cols-3 gap-8">
            {merchProducts.slice(0, Number(t('home.vault.count')) || 3).map((prod) => (
              <Link
                key={prod.id}
                to="/vault"
                className="group bg-white rounded-xl border border-slate-200/80 overflow-hidden hover:shadow-lg transition-all"
              >
                <ScrollRevealImage className="aspect-square bg-iete-50 overflow-hidden">
                  <img
                    src={prod.image}
                    alt={prod.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </ScrollRevealImage>
                <div className="p-5">
                  <h3 className="font-display font-bold text-base text-iete-950 line-clamp-1 mb-1">
                    {prod.title}
                  </h3>
                  <div className="text-sm font-bold text-slate-800">₹{prod.price}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    ),
    people: (
      <section className="py-20 sm:py-28 bg-white text-iete-950 border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-xl">
              <ScrollRevealText
                as="p"
                variant="unblur-fade"
                tone="blue"
                className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
              >
                {t('home.people.eyebrow')}
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950"
              >
                {t('home.people.title')}
              </ScrollRevealText>
              <ScrollRevealText
                as="p"
                variant="unblur-grow"
                tone="slate"
                className="text-slate-600 mt-3 text-base"
              >
                {t('home.people.text')}
              </ScrollRevealText>
            </div>
            {t('home.people.button') && (
              <Link
                to="/chat-with-a-student"
                className="shrink-0 inline-flex items-center gap-2 bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm px-6 py-3.5 rounded-md transition-colors"
              >
                {t('home.people.button')} <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {directory.slice(0, Number(t('home.people.count')) || 3).map((person) => {
              const linkedin = String(person.linkedin ?? '').trim();
              const instagram = String(person.instagram ?? '').trim();
              return (
                <div
                  key={person.id}
                  className="rounded-xl bg-iete-50 border border-slate-200/80 hover:shadow-md transition-all p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-3.5 mb-4">
                      <PersonAvatar person={person} />
                      <div>
                        <h3 className="font-display font-bold text-base text-iete-950">{person.name}</h3>
                        {String(person.batch ?? '').trim() && (
                          <p className="text-xs text-slate-500">{person.batch}</p>
                        )}
                      </div>
                    </div>
                    {String(person.title ?? '').trim() && (
                      <p className="text-sm font-medium text-slate-700 mb-2">{person.title}</p>
                    )}
                    {String(person.bio ?? '').trim() && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mb-5">
                        {person.bio}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                    <div className="flex items-center gap-2">
                      {linkedin && (
                        <a
                          href={linkedin}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="LinkedIn"
                          className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-[#0A66C2] text-slate-700 hover:text-white transition-colors"
                        >
                          <Linkedin className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {instagram && (
                        <a
                          href={instagram}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Instagram"
                          className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-[#E1306C] text-slate-700 hover:text-white transition-colors"
                        >
                          <Instagram className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <ScrollRevealLink
                      to="/chat-with-a-student"
                      tone="blue"
                      className="text-xs font-semibold text-iete-600 hover:text-iete-950"
                    >
                      Connect →
                    </ScrollRevealLink>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="bg-white">
      <PageSections page="home" parts={parts} />
    </div>
  );
}
