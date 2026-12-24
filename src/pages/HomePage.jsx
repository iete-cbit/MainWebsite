import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Linkedin, Instagram } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';
import WelcomeSection from '../components/WelcomeSection';
import HeroCarousel from '../components/HeroCarousel';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';
import ScrollRevealLink from '../components/ScrollRevealLink';
import DhyuthiShowcase from '../components/DhyuthiShowcase';

export default function HomePage() {
  const { siteData } = useSiteData();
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

  return (
    <div className="bg-white">
      {/* Welcome message fills the first screen; the carousel comes after scrolling */}
      <WelcomeSection fullScreen />

      {/* 1. Photo carousel */}
      <HeroCarousel slides={heroSlides} />

      {/* Calm Editorial Stats Strip */}
      <div className="bg-white border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-2 lg:grid-cols-4 gap-8">
          {impactStats.map((stat) => (
            <div key={stat.label}>
              <div className="font-display font-extrabold text-3xl text-iete-950">
                {stat.value}
              </div>
              <div className="text-sm font-medium text-slate-600 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Calm About Us Section */}
      <section className="py-20 sm:py-28 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-5">
            <ScrollRevealText
              as="p"
              variant="unblur-fade"
              tone="blue"
              className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold"
            >
              About the Chapter
            </ScrollRevealText>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950 leading-tight"
            >
              Advancing Core Electronics & Communication Engineering at CBIT
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 text-base sm:text-lg leading-relaxed"
            >
              Based at Chaitanya Bharathi Institute of Technology, the IETE Student Forum connects undergraduates from all engineering disciplines with specialized project wings, hands-on workshops, fest arenas, and senior alumni mentorship.
            </ScrollRevealText>
            <div className="flex flex-wrap items-center gap-6 pt-2">
              <ScrollRevealLink
                to="/about"
                tone="blue"
                className="inline-flex items-center gap-2 text-sm font-semibold text-iete-600 hover:text-iete-700"
                icon={<ArrowRight className="w-4 h-4" />}
              >
                About CBIT IETE
              </ScrollRevealLink>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-iete-50 border border-slate-200/80 p-8 flex items-center gap-5">
              <ScrollRevealImage className="w-16 h-16 shrink-0">
                <img
                  src="/IETE_Logo.png"
                  alt="IETE Crest"
                  className="w-16 h-16 object-contain"
                />
              </ScrollRevealImage>
              {(String(aboutConfig.mottoSanskrit ?? '').trim() || String(aboutConfig.mottoEnglish ?? '').trim()) && (
                <div>
                  <ScrollRevealText
                    as="p"
                    variant="unblur-fade"
                    tone="blue"
                    className="text-[11px] font-mono-tech uppercase tracking-wider text-iete-600 font-semibold"
                  >
                    Official IETE Motto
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

      {/* 2b. IETE Membership Overview */}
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
                IETE Membership
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950 leading-tight"
              >
                Grow Beyond the Classroom
              </ScrollRevealText>
              <div className="pt-2">
                <ScrollRevealLink
                  to="/membership"
                  tone="blue"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-iete-600 hover:text-iete-700"
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  Explore Membership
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
                IETE membership provides students with an opportunity to become part of a professional community dedicated to Electronics, Telecommunications and emerging technologies. It offers a platform to enhance technical knowledge, explore innovative ideas, participate in workshops and technical events, connect with industry professionals, and develop valuable skills beyond academics. Through IETE, students can expand their technical exposure, collaborate with like-minded individuals and take meaningful steps towards their professional growth.
              </ScrollRevealText>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Project Wings (Spacious 3x2 Showcase) */}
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
                Projects & Labs
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950"
              >
                Technical Wings
              </ScrollRevealText>
            </div>
            <ScrollRevealLink
              to="/projects"
              tone="blue"
              className="text-sm font-semibold text-iete-600 hover:text-iete-700 inline-flex items-center gap-1.5"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              View All Wings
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
                    Explore Wing →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Events */}
      <section className="py-20 sm:py-28 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <ScrollRevealText
              as="p"
              variant="unblur-fade"
              tone="blue"
              className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
            >
              Events
            </ScrollRevealText>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950"
            >
              Hackathons, Workshops & Conferences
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
                    View Division →
                  </Link>
                  <Link
                    to={`/events?division=${encodeURIComponent(div.slug)}#calendar`}
                    className="text-xs font-semibold text-slate-600 hover:text-iete-600"
                  >
                    View Calendar →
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
              View Calendar
            </ScrollRevealLink>
          </div>
        </div>
      </section>

      {/* 4b. DHYUTHI */}
      <DhyuthiShowcase />

      {/* 5. Campus Moments Multi-Photo Gallery */}
      {campusGallery.length > 0 && (
        <section className="py-20 sm:py-24 bg-iete-50 border-y border-slate-100">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <ScrollRevealText
                  as="p"
                  variant="unblur-fade"
                  tone="blue"
                  className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2"
                >
                  Life at CBIT IETE
                </ScrollRevealText>
                <ScrollRevealText
                  as="h2"
                  variant="undissolve"
                  tone="navy"
                  className="font-display font-extrabold text-3xl text-iete-950"
                >
                  Campus Labs & Event Moments
                </ScrollRevealText>
              </div>
              <ScrollRevealLink
                to="/events"
                tone="blue"
                className="text-sm font-semibold text-iete-600 hover:text-iete-700 inline-flex items-center gap-1.5"
                icon={<ArrowRight className="w-4 h-4" />}
              >
                Explore Events
              </ScrollRevealLink>
            </div>
            <ScrollRevealImage>
              <PhotoGalleryStrip
                images={campusGallery.map((g) => g.image)}
                title="CBIT IETE Campus Moments"
              />
            </ScrollRevealImage>
          </div>
        </section>
      )}

      {/* 6. Minimal Merch Strip */}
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
                Executive Board Store
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl text-iete-950"
              >
                IETE Vault
              </ScrollRevealText>
            </div>
            <ScrollRevealLink
              to="/vault"
              tone="blue"
              className="text-sm font-semibold text-iete-600 hover:text-iete-700 inline-flex items-center gap-1.5"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Open the Vault
            </ScrollRevealLink>
          </div>

          <div className="grid sm:grid-cols-3 gap-8">
            {merchProducts.slice(0, 3).map((prod) => (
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

      {/* 7. White Editorial Band: Chat with a Student / Alumni */}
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
                Core & Alumni Network
              </ScrollRevealText>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950"
              >
                Chat with a CBIT Student or Alumni
              </ScrollRevealText>
              <ScrollRevealText
                as="p"
                variant="unblur-grow"
                tone="slate"
                className="text-slate-600 mt-3 text-base"
              >
                Connect directly via LinkedIn or Instagram for career advice, core placements, and wing guidance.
              </ScrollRevealText>
            </div>
            <Link
              to="/chat-with-a-student"
              className="shrink-0 inline-flex items-center gap-2 bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm px-6 py-3.5 rounded-md transition-colors"
            >
              Open Full Directory <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {directory.slice(0, 3).map((person) => {
              const linkedin = String(person.linkedin ?? '').trim();
              const instagram = String(person.instagram ?? '').trim();
              return (
                <div
                  key={person.id}
                  className="rounded-xl bg-iete-50 border border-slate-200/80 hover:shadow-md transition-all p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-3.5 mb-4">
                      <div
                        className={`w-11 h-11 rounded-xl bg-gradient-to-br ${person.avatarColor} text-white font-display font-bold text-sm flex items-center justify-center shrink-0`}
                      >
                        {person.initials}
                      </div>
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
    </div>
  );
}
