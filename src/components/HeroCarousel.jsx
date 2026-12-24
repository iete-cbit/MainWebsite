import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import SmartLink from './SmartLink';

const SLIDE_MS = 4200; // how long each slide stays; the progress bar under the photos uses it too
const SWIPE_PX = 40;
const FACES = [0, 1, 2, 3];
const SIDES = ['front', 'right', 'back', 'left']; // where a face of the box is, in quarter turns

const wrap = (n, size) => ((n % size) + size) % size;

/** True when the visitor turned animations off on their device. */
function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** One side of the box. A new photo fades in over the one it replaces. */
function Face({ slides, index, side, fresh }) {
  const [shown, setShown] = useState([index]);
  const last = shown[shown.length - 1];
  if (last !== index) setShown([last, index]);

  return (
    <div className={`sym-face${fresh ? ' is-fresh' : ''}`} data-side={side} aria-hidden={side !== 'front'}>
      {shown.map(
        (i) =>
          slides[i] && (
            <img key={i} src={slides[i].image} alt={slides[i].caption || slides[i].title} draggable="false" />
          )
      )}
    </div>
  );
}

/**
 * Home page photo carousel: a box of four photos that makes a quarter turn per slide, with the text
 * about the photo beside it. It starts, and keeps moving, only while it is on screen.
 */
export default function HeroCarousel({ slides, heading }) {
  const count = slides.length;
  // `turn` counts quarter turns and never wraps, so the box always turns the short way round.
  // `dir` is 1 when moving forwards and -1 backwards.
  const [{ active, turn, dir, back }, setSlide] = useState({ active: 0, turn: 0, dir: 1, back: 2 });
  const [seen, setSeen] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useReducedMotion();
  const isPlaying = onScreen && !paused;
  const heroRef = useRef(null);
  const stageRef = useRef(null);
  const touchStartX = useRef(null);

  const current = active < count ? active : 0;

  const goTo = (idx, direction) => {
    if (idx === current) return;
    setSlide((s) => ({
      active: idx,
      // Without movement the box stands still and its photos fade into the new ones
      turn: reducedMotion ? s.turn : s.turn + direction,
      dir: direction,
      // The side that turns away keeps its photo until it is out of sight
      back: current - direction,
    }));
  };
  const step = (direction) => goTo(wrap(current + direction, count), direction);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        // Several reports can arrive together; only the last one is still true
        const visible = entries[entries.length - 1].isIntersecting;
        setOnScreen(visible);
        if (visible) setSeen(true);
      },
      { threshold: 0.2 }
    );
    observer.observe(heroRef.current);
    return () => observer.disconnect();
  }, []);

  // Move on by itself; every change (also a click or swipe) restarts the wait
  useEffect(() => {
    if (count <= 1 || !isPlaying) return undefined;
    const timer = setTimeout(() => step(1), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [count, current, isPlaying, reducedMotion]);

  // The box turns along with the finger while swiping
  const handleTouchMove = (e) => {
    if (touchStartX.current === null || count <= 1) return;
    const delta = e.touches[0].clientX - touchStartX.current;
    const degrees = Math.max(-50, Math.min(50, (delta / stageRef.current.clientWidth) * 90));
    stageRef.current.classList.add('is-dragging');
    stageRef.current.style.setProperty('--drag', `${degrees.toFixed(1)}deg`);
  };

  const handleTouchEnd = (e) => {
    const delta = touchStartX.current === null ? 0 : e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    stageRef.current.classList.remove('is-dragging');
    stageRef.current.style.removeProperty('--drag');
    if (e.type === 'touchcancel' || count <= 1) return;
    if (delta < -SWIPE_PX) step(1);
    else if (delta > SWIPE_PX) step(-1);
  };

  if (count === 0) return null;

  const slideOn = { front: current, right: current + 1, back, left: current - 1 };

  return (
    <section
      ref={heroRef}
      className={`sym-hero${seen ? ' is-seen' : ''}${isPlaying ? ' is-playing' : ''}`}
      aria-label="Featured highlights"
      style={{ '--slide-time': `${SLIDE_MS}ms` }}
    >
      <div className="sym-inner">
        <div className="sym-show">
          <div
            ref={stageRef}
            className="sym-stage"
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0].clientX;
            }}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            onClick={(e) => {
              const side = e.target.closest('.sym-face')?.dataset.side;
              if (side === 'left') step(-1);
              if (side === 'right') step(1);
            }}
          >
            <div className="sym-ring" style={{ '--turn': turn }}>
              {FACES.map((face) => {
                const side = SIDES[wrap(face - turn, 4)];
                if (count === 1 && side !== 'front') return null;
                return (
                  <Face
                    key={face}
                    slides={slides}
                    index={wrap(slideOn[side], count)}
                    side={side}
                    // This side was at the back, out of sight, so its photo can change at once
                    fresh={side === (dir > 0 ? 'right' : 'left')}
                  />
                );
              })}
            </div>
          </div>

          {count > 1 && (
            <div className="sym-controls">
              <button type="button" onClick={() => step(-1)} aria-label="Previous slide" className="sym-nav-btn">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="sym-dots" role="tablist" aria-label="Choose slide">
                {slides.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === current}
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => goTo(idx, idx < current ? -1 : 1)}
                    className={`sym-dot${idx === current ? ' is-active' : ''}`}
                  >
                    <span className="sym-dot-fill" />
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => step(1)} aria-label="Next slide" className="sym-nav-btn">
                <ChevronRight className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume carousel' : 'Pause carousel'}
                aria-pressed={paused}
                title={paused ? 'Play' : 'Pause'}
                className={`sym-nav-btn${paused ? ' is-paused' : ''}`}
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>

        <div className="sym-text">
          {heading && <h2 className="sym-heading">{heading}</h2>}

          {/* All texts share one spot, so nothing around them moves when the slide changes */}
          <div className="sym-captions" style={{ '--dir': dir }}>
            {slides.map((item, idx) => (
              <div
                key={item.id}
                className={`sym-caption-box${idx === current ? ' is-active' : ''}`}
                aria-hidden={idx !== current}
              >
                <h3 className="sym-title">{item.title}</h3>
                <p className="sym-subtitle">{item.subtitle}</p>
                {item.caption && <p className="sym-photo-note">{item.caption}</p>}
                {(item.primaryCta?.to || item.secondaryCta?.to) && (
                  <div className="sym-actions">
                    {item.primaryCta?.to && item.primaryCta?.label && (
                      <SmartLink to={item.primaryCta.to} className="sym-btn-primary">
                        <span>{item.primaryCta.label}</span>
                        <ArrowRight className="w-4 h-4" />
                      </SmartLink>
                    )}
                    {item.secondaryCta?.to && item.secondaryCta?.label && (
                      <SmartLink to={item.secondaryCta.to} className="sym-btn-link">
                        {item.secondaryCta.label}
                      </SmartLink>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
