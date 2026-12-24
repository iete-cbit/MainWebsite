import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, X } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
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

function EventRow({ event, index, isLast, onOpenGallery }) {
  const rowRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        setVisible(entry.isIntersecting);
      },
      { threshold: 0.16, rootMargin: '0px 0px -30px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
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
    <article
      ref={rowRef}
      className={`dhy-ev-row${isReversed ? ' is-reverse' : ''}${visible ? ' is-visible' : ''}`}
    >
      <div className="dhy-ev-media">
        <StackedGallery event={event} onOpen={onOpenGallery} />
        <span className="dhy-ev-badge" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
      </div>

      <div className="dhy-ev-text">
        <h3 className="dhy-ev-title">{event.title}</h3>
        {String(event.tag || '').trim() && <p className="dhy-ev-tag">{event.tag}</p>}
        <p className="dhy-ev-desc">{event.description}</p>
        <div className="dhy-ev-actions">
          {images.length > 0 && (
            <button type="button" className="dhy-ev-cta" onClick={onOpenGallery}>
              <span>View Gallery</span>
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
  const events = Array.isArray(siteData.dhyuthiEvents) ? siteData.dhyuthiEvents : [];
  const [activeGallery, setActiveGallery] = useState(null);

  return (
    <section className="dhyuthi-outer" aria-label="DHYUTHI">
      <div className="dhyuthi-section">
        <div className="dhyuthi-grid" aria-hidden="true" />

        {/* Monumental DHYUTHI Header */}
        <div className="dhyuthi-hero">
          <div className="dhyuthi-aura" aria-hidden="true" />
          <div className="dhyuthi-beam" aria-hidden="true" />
          <div className="dhyuthi-stage">
            <div className="dhyuthi-rule" aria-hidden="true" />
            <h2 className="dhyuthi-title">DHYUTHI</h2>
            <div className="dhyuthi-rule" aria-hidden="true" />
          </div>
        </div>

        {/* DHYUTHI Events — Portfolio-style alternating stacked cards */}
        {events.length > 0 && (
          <div className="dhy-events">
            {events.map((event, idx) => {
              const images = (Array.isArray(event.images) ? event.images : []).filter(Boolean);
              return (
                <EventRow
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
