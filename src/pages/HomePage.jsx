import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Linkedin, Instagram } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';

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
  const [active, setActive] = useState(0);
  const [centerWidth, setCenterWidth] = useState(null);
  const touchStartX = useRef(null);

  const count = heroSlides.length;
  const safeActive = count > 0 && active < count ? active : 0;

  // Measure the right edge of "CBIT IETE" in the header so the central carousel card's
  // left border aligns cleanly with it on desktop viewports.
  useEffect(() => {
    const updateWidth = () => {
      if (window.innerWidth < 1024) {
        setCenterWidth(null);
        return;
      }
      const brandText = document.querySelector('.navbar-brand-text');
      if (!brandText) {
        setCenterWidth(null);
        return;
      }
      // Measure the exact text range right edge (not the wider subtitle parent)
      const range = document.createRange();
      range.selectNodeContents(brandText);
      const brandRight = range.getBoundingClientRect().right;
      const centerX = window.innerWidth / 2;
      const halfSpan = centerX - brandRight;
      if (halfSpan > 180) {
        const perspectiveScale = 1400 / (1400 - 48); // matches translateZ(48px) in hero.css
        setCenterWidth(Math.round((halfSpan * 2) / perspectiveScale));
      } else {
        setCenterWidth(null);
      }
    };

    updateWidth();
    window.addEventListener('resize', updateWidth);
    document.fonts?.ready?.then(updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Auto-scroll smoothly every 4.2 seconds (timer restarts on manual click/swipe)
  useEffect(() => {
    if (count <= 1) return;
    const timer = setInterval(() => {
      setActive((prev) => (prev + 1) % count);
    }, 4200);
    return () => clearInterval(timer);
  }, [count, safeActive]);

  const slide = heroSlides[safeActive] || heroSlides[0];
  const handlePrev = () => setActive((prev) => (prev - 1 + count) % count);
  const handleNext = () => setActive((prev) => (prev + 1) % count);

  const getSlot = (idx) => {
    if (count <= 1) return 'center';
    if (idx === safeActive) return 'center';
    const prevIdx = (safeActive - 1 + count) % count;
    const nextIdx = (safeActive + 1) % count;
    if (idx === prevIdx) return 'prev';
    if (count > 2 && idx === nextIdx) return 'next';
    return 'hidden';
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null || count <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (delta < -40) handleNext();
    else if (delta > 40) handlePrev();
    touchStartX.current = null;
  };

  return (
    <div className="bg-white">
      {/* 1. Symmetry-Style 3D Curved Auto-Scrolling Carousel */}
      <section
        className="sym-hero"
        aria-label="Featured highlights"
        style={centerWidth ? { '--sym-center-w': `${centerWidth}px` } : undefined}
      >
        <div className="sym-inner">
          <div className="sym-top">
            <p className="sym-eyebrow">CBIT · Dept. of ECE · IETE Student Forum</p>
            <h2 className="sym-heading">Highlights at CBIT IETE</h2>
          </div>

          <div
            className="sym-stage-wrap"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="sym-fade-left" aria-hidden="true" />
            <div className="sym-fade-right" aria-hidden="true" />

            <div className="sym-stage-band">
              {heroSlides.map((item, idx) => {
                const slot = getSlot(idx);
                const isCenter = slot === 'center';
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-slot={slot}
                    onClick={() => {
                      if (!isCenter) setActive(idx);
                    }}
                    aria-label={isCenter ? item.caption || item.title : `View slide ${idx + 1}`}
                    className="sym-panel"
                  >
                    <div className="sym-panel-frame">
                      <img src={item.image} alt={item.caption || item.title} />
                      <span className="sym-panel-label">{item.caption || item.title}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sym-footer">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous slide"
              className="sym-nav-btn"
              style={{ visibility: count > 1 ? 'visible' : 'hidden' }}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div key={slide.id} className="sym-caption-box">
              <h1 className="sym-title">{slide.title}</h1>
              <p className="sym-subtitle">{slide.subtitle}</p>
              <div className="sym-actions">
                <Link to={slide.primaryCta.to} className="sym-btn-primary">
                  <span>{slide.primaryCta.label}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link to={slide.secondaryCta.to} className="sym-btn-link">
                  {slide.secondaryCta.label}
                </Link>
              </div>
            </div>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next slide"
              className="sym-nav-btn"
              style={{ visibility: count > 1 ? 'visible' : 'hidden' }}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {count > 1 && (
            <div className="sym-dots" role="tablist" aria-label="Choose slide">
              {heroSlides.map((s, idx) => (
                <button
                  key={`dot-${s.id}`}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeActive}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setActive(idx)}
                  className={`sym-dot${idx === safeActive ? ' is-active' : ''}`}
                >
                  <span key={`${s.id}-${safeActive}`} className="sym-dot-fill" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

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
            <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold">
              About the Chapter
            </p>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950 leading-tight">
              Advancing Core Electronics &amp; Communication Engineering at CBIT
            </h2>
            <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
              Operating under the Department of ECE at Chaitanya Bharathi Institute of Technology,
              the IETE Student Forum connects undergraduates with specialized project wings,
              hands-on workshops, fest arenas, and senior alumni mentorship.
            </p>
            <div className="flex flex-wrap items-center gap-6 pt-2">
              <Link
                to="/about"
                className="inline-flex items-center gap-2 text-sm font-semibold text-iete-600 hover:text-iete-700"
              >
                About CBIT IETE <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/membership"
                className="text-sm font-semibold text-iete-600 hover:underline"
              >
                Take Membership →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-iete-50 border border-slate-200/80 p-8 flex items-center gap-5">
              <img
                src="/IETE_Logo.png"
                alt="IETE Crest"
                className="w-16 h-16 object-contain shrink-0"
              />
              <div>
                <p className="text-[11px] font-mono-tech uppercase tracking-wider text-iete-600 font-semibold">
                  Official IETE Motto
                </p>
                <p className="font-display font-bold text-2xl text-iete-950 mt-1">
                  {aboutConfig.mottoSanskrit}
                </p>
                <p className="text-sm text-slate-500 mt-0.5 italic">
                  &ldquo;{aboutConfig.mottoEnglish}&rdquo;
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Project Wings (Spacious 3x2 Showcase) */}
      <section className="py-20 sm:py-28 bg-iete-50 border-y border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                Projects &amp; Labs
              </p>
              <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950">
                Technical Wings
              </h2>
            </div>
            <Link
              to="/projects"
              className="text-sm font-semibold text-iete-600 hover:text-iete-600 inline-flex items-center gap-1.5"
            >
              View All Wings <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {projectWings.map((wing) => (
              <Link
                key={wing.slug}
                to={`/projects/${wing.slug}`}
                className="group bg-white rounded-xl overflow-hidden border border-slate-200/80 hover:shadow-lg transition-all duration-300 flex flex-col"
              >
                <div className="h-48 overflow-hidden bg-iete-950">
                  <img
                    src={wing.image}
                    alt={wing.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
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

      {/* 4. Events & Direct Fest Registrations */}
      <section className="py-20 sm:py-28 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                Events &amp; Fest Arena
              </p>
              <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-iete-950">
                Hackathons, Workshops &amp; Conferences
              </h2>
            </div>
            <Link
              to="/fest-registrations"
              className="text-sm font-semibold text-iete-600 hover:underline inline-flex items-center gap-1.5"
            >
              Direct Fest Registrations <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {eventDivisions.map((div) => (
              <Link
                key={div.slug}
                to={`/events/${div.slug}`}
                className="group rounded-xl bg-iete-50 hover:bg-white border border-slate-200/80 p-6 hover:shadow-md transition-all flex flex-col"
              >
                <h3 className="font-display font-bold text-lg text-iete-950 group-hover:text-iete-600 mb-2">
                  {div.shortName}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed flex-1 mb-5">
                  {div.tagline}
                </p>
                <span className="text-xs font-semibold text-iete-600">
                  View Division →
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Dark Contrast Editorial Band: Chat with a Student / Alumni */}
      <section className="py-20 sm:py-28 bg-iete-950 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-xl">
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-2">
                Core &amp; Alumni Network
              </p>
              <h2 className="font-display font-extrabold text-3xl sm:text-4xl text-white">
                Chat with a CBIT Student or Alumni
              </h2>
              <p className="text-slate-300 mt-3 text-base">
                Connect directly via LinkedIn or Instagram for career advice, core placements, and
                wing guidance.
              </p>
            </div>
            <Link
              to="/chat-with-a-student"
              className="shrink-0 inline-flex items-center gap-2 bg-iete-600 hover:bg-iete-700 text-white font-semibold text-sm px-6 py-3.5 rounded-md transition-colors"
            >
              Open Full Directory <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {directory.slice(0, 3).map((person) => (
              <div
                key={person.id}
                className="rounded-xl bg-white/[0.04] border border-white/10 p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-3.5 mb-4">
                    <div
                      className={`w-11 h-11 rounded-xl bg-gradient-to-br ${person.avatarColor} text-white font-display font-bold text-sm flex items-center justify-center shrink-0`}
                    >
                      {person.initials}
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-base text-white">{person.name}</h3>
                      <p className="text-xs text-slate-400">{person.batch}</p>
                    </div>
                  </div>
                  <p className="text-sm font-medium text-slate-200 mb-2">{person.title}</p>
                  <p className="text-xs text-slate-400 leading-relaxed line-clamp-2 mb-5">
                    {person.bio}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <div className="flex items-center gap-2">
                    <a
                      href={person.linkedin}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="LinkedIn"
                      className="p-2 rounded-lg bg-white/10 hover:bg-[#0A66C2] text-white transition-colors"
                    >
                      <Linkedin className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={person.instagram}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Instagram"
                      className="p-2 rounded-lg bg-white/10 hover:bg-[#E1306C] text-white transition-colors"
                    >
                      <Instagram className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <Link
                    to="/chat-with-a-student"
                    className="text-xs font-semibold text-slate-200 hover:text-iete-300"
                  >
                    Connect →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Campus Moments Multi-Photo Gallery */}
      {campusGallery.length > 0 && (
        <section className="py-20 sm:py-24 bg-white border-b border-slate-100">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                  Life at CBIT IETE
                </p>
                <h2 className="font-display font-extrabold text-3xl text-iete-950">
                  Campus Labs &amp; Event Moments
                </h2>
              </div>
              <Link
                to="/events"
                className="text-sm font-semibold text-iete-600 hover:text-iete-600 inline-flex items-center gap-1.5"
              >
                Explore Events <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <PhotoGalleryStrip
              images={campusGallery.map((g) => g.image)}
              title="CBIT IETE Campus Moments"
            />
          </div>
        </section>
      )}

      {/* 7. Minimal Merch Strip */}
      <section className="py-20 sm:py-24 bg-iete-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-600 font-semibold mb-2">
                Official Apparel
              </p>
              <h2 className="font-display font-extrabold text-3xl text-iete-950">
                Club Merch Store
              </h2>
            </div>
            <Link
              to="/merch"
              className="text-sm font-semibold text-iete-600 hover:text-iete-600 inline-flex items-center gap-1.5"
            >
              Shop All Merch <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-3 gap-8">
            {merchProducts.slice(0, 3).map((prod) => (
              <Link
                key={prod.id}
                to="/merch"
                className="group bg-white rounded-xl border border-slate-200/80 overflow-hidden hover:shadow-lg transition-all"
              >
                <div className="aspect-square bg-iete-50 overflow-hidden">
                  <img
                    src={prod.image}
                    alt={prod.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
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
    </div>
  );
}
