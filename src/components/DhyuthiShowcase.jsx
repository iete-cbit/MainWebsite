import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, X } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { safeAnnouncementLink } from './AnnouncementBar';

function StackedGallery({ event, onOpen }) {
  const images = (Array.isArray(event.images) ? event.images : []).filter(Boolean);

  if (images.length === 0) {
    return (
      <div className="dhy-stack dhy-stack--empty" aria-hidden="true">
        <span>No Photos Yet</span>
      </div>
    );
  }

  const displayImages = images.slice(0, 3).reverse();

  return (
    <button
      type="button"
      className="dhy-stack"
      onClick={(e) => {
        e.currentTarget.blur();
        onOpen();
      }}
      aria-label={`Open photo gallery for ${event.title}`}
    >
      {displayImages.map((img, reversedIdx) => {
        const actualIdx = displayImages.length - 1 - reversedIdx;
        const slot = actualIdx === 0 ? 'top' : actualIdx === 1 ? 'left' : 'right';
        return (
          <div
            key={`${event.id}-${actualIdx}`}
            className={`dhy-stack-card dhy-stack-card--${slot}`}
          >
            <img src={img} alt={`${event.title} preview ${actualIdx + 1}`} draggable="false" />
            {slot === 'top' && <span className="dhy-stack-shade" aria-hidden="true" />}
            {slot === 'top' && images.length > 3 && (
              <span className="dhy-stack-more">+{images.length - 3} MORE</span>
            )}
          </div>
        );
      })}
    </button>
  );
}

function EventStage({ event, index, isLast, onOpenGallery }) {
  const t = useText();
  const stageRef = useRef(null);
  const revealedRef = useRef(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    let rafId = 0;
    const easeOutCubic = (t) => 1 - (1 - t) ** 3;

    const update = () => {
      rafId = 0;
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const stickyOffset = window.innerWidth <= 640 ? 88 : 96;
      const viewH = Math.max(1, window.innerHeight - stickyOffset);
      const total = Math.max(1, rect.height - viewH);
      const p = Math.min(1, Math.max(0, (stickyOffset - rect.top) / total));

      // Continuous GPU-composited scroll choreography for the receding background title
      // Phase A (0 -> 0.44): smoothly shrinks, dims, blurs, and lifts into the background
      // Phase B (0.44 -> 1.0): subtle continuing parallax drift while reading the event
      const phaseA = Math.min(1, p / 0.44);
      const easedA = easeOutCubic(phaseA);
      const phaseB = Math.max(0, (p - 0.44) / 0.56);

      const bgScale = 1.06 - easedA * 0.22 - phaseB * 0.03;
      const bgY = -(easedA * 22 + phaseB * 28);
      const bgOpacity = 1 - easedA * 0.8; // 1.00 -> 0.20
      const bgBlur = easedA * 1.4; // 0px -> 1.4px
      const bgTrack = easedA * 0.032; // subtle tracking pull-back (em)
      const numOpacity = Math.max(0, 1 - Math.min(1, p / 0.24));

      el.style.setProperty('--bg-scale', bgScale.toFixed(4));
      el.style.setProperty('--bg-y', `${bgY.toFixed(1)}px`);
      el.style.setProperty('--bg-opacity', bgOpacity.toFixed(3));
      el.style.setProperty('--bg-blur', `${bgBlur.toFixed(2)}px`);
      el.style.setProperty('--bg-track', `${bgTrack.toFixed(4)}em`);
      el.style.setProperty('--num-opacity', numOpacity.toFixed(3));

      // Small hysteresis band prevents flicker if the user pauses right at the threshold
      const next = revealedRef.current ? p >= 0.19 : p >= 0.24;
      if (next !== revealedRef.current) {
        revealedRef.current = next;
        setRevealed(next);
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const isReversed = index % 2 === 1;
  const images = (Array.isArray(event.images) ? event.images : []).filter(Boolean);
  const rawLink = safeAnnouncementLink(event.link);
  const safeLink =
    rawLink === '/fest-registrations' && event.id
      ? `/fest-registrations?event=${encodeURIComponent(event.id)}`
      : rawLink;
  const hasRedirect = Boolean(safeLink);
  const isExternal = safeLink.startsWith('http://') || safeLink.startsWith('https://');
  const isClosed = event.registrationOpen === false;
  const redirectLabel = String(event.linkLabel || '').trim() || 'Register Now';

  return (
    <div
      ref={stageRef}
      className={`dhy-ev-stage${revealed ? ' is-revealed' : ''}`}
    >
      <div className="dhy-ev-sticky">
        {/* Step 1 -> Step 2: event heading starts centered & monumental, then recedes into the background */}
        <div className="dhy-ev-head-bg">
          <span className="dhy-ev-head-num">{String(index + 1).padStart(2, '0')}</span>
          <h3 className="dhy-ev-head-title">{event.title}</h3>
        </div>

        {/* Existing Portfolio-style photos & content arrive with the exact same slide-in animation */}
        <article
          className={`dhy-ev-row${isReversed ? ' is-reverse' : ''}${revealed ? ' is-visible' : ''}`}
        >
          <div className="dhy-ev-media">
            <StackedGallery event={event} onOpen={onOpenGallery} />
            <span className="dhy-ev-badge" aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
          </div>

          <div className="dhy-ev-text">
            <p className="dhy-ev-desc">{event.description}</p>
            <div className="dhy-ev-actions">
              {images.length > 0 && t('home.fest.gallery') && (
                <button type="button" className="dhy-ev-cta" onClick={onOpenGallery}>
                  <span>{t('home.fest.gallery')}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              {hasRedirect &&
                (isClosed ? (
                  <span className="dhy-ev-cta dhy-ev-cta--closed" aria-disabled="true">
                    Registrations Closed
                  </span>
                ) : isExternal ? (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noreferrer"
                    className="dhy-ev-cta dhy-ev-cta--redirect"
                  >
                    <span>{redirectLabel}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <Link to={safeLink} className="dhy-ev-cta dhy-ev-cta--redirect">
                    <span>{redirectLabel}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                ))}
            </div>
          </div>

          {!isLast && <div className="dhy-ev-divider" aria-hidden="true" />}
        </article>
      </div>
    </div>
  );
}

function GalleryLightbox({ gallery, onClose }) {
  const scrollerRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollBy({ left: e.deltaY, behavior: 'auto' });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div
      className="dhy-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${gallery.title} photos`}
      onClick={onClose}
    >
      <div className="dhy-lightbox-head" onClick={(e) => e.stopPropagation()}>
        <h3 className="dhy-lightbox-title">{gallery.title}</h3>
        <button
          type="button"
          className="dhy-lightbox-close"
          onClick={onClose}
          aria-label="Close gallery"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div
        ref={scrollerRef}
        className="dhy-lightbox-track"
        onClick={(e) => e.stopPropagation()}
      >
        {gallery.images.map((img, i) => (
          <div key={`${img}-${i}`} className="dhy-lightbox-item">
            <img src={img} alt={`${gallery.title} photo ${i + 1}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DhyuthiShowcase() {
  const { siteData } = useSiteData();
  const t = useText();
  const events = Array.isArray(siteData.dhyuthiEvents) ? siteData.dhyuthiEvents : [];
  const [activeGallery, setActiveGallery] = useState(null);

  return (
    <section className="dhyuthi-outer" aria-label={t('home.fest.title') || 'Fest events'}>
      <div className="dhyuthi-section">
        <div className="dhyuthi-grid" aria-hidden="true" />

        {/* Monumental DHYUTHI Header — scrolls up normally */}
        <div className="dhyuthi-hero">
          <div className="dhyuthi-aura" aria-hidden="true" />
          <div className="dhyuthi-stage">
            <div className="dhyuthi-rule" aria-hidden="true" />
            <h2 className="dhyuthi-title">{t('home.fest.title')}</h2>
            <div className="dhyuthi-rule" aria-hidden="true" />
          </div>
        </div>

        {/* All DHYUTHI Events — each heading zooms into background, then existing slide-in photos & content follow */}
        {events.length > 0 && (
          <div className="dhy-events">
            {events.map((event, idx) => {
              const images = (Array.isArray(event.images) ? event.images : []).filter(Boolean);
              return (
                <EventStage
                  key={event.id || idx}
                  event={event}
                  index={idx}
                  isLast={idx === events.length - 1}
                  onOpenGallery={() => setActiveGallery({ title: event.title, images })}
                />
              );
            })}
          </div>
        )}
      </div>

      {activeGallery &&
        createPortal(
          <GalleryLightbox gallery={activeGallery} onClose={() => setActiveGallery(null)} />,
          document.body
        )}
    </section>
  );
}
