import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, X } from 'lucide-react';

const DHYUTHI_EVENTS = [
  {
    id: 'quiz-zap',
    title: 'Quiz Zap',
    tag: 'DHYUTHI Event · Rapid-Fire Quiz',
    description:
      'A fast-paced technical quiz competition featuring multiple-choice questions. Participants must answer each question within a specified time limit, testing their technical knowledge, accuracy, and quick thinking.',
    images: [
      '/images/campus-auditorium-seminar.jpg',
      '/images/hero-electronics-lab.jpg',
      '/images/vlsi-semiconductor-clean.jpg',
      '/images/pcb-hardware-workshop.jpg',
    ],
  },
  {
    id: 'shark-on-trial',
    title: 'Shark on Trial',
    tag: 'DHYUTHI Event · Pitch & Defense',
    description:
      'Inspired by the popular television show Shark Tank, this event challenges participants to present their innovative business ideas or startup concepts before a panel of judges (Sharks). Participants must pitch their ideas, demonstrate their potential, and convince the judges of their value.',
    images: [
      '/images/campus-auditorium-seminar.jpg',
      '/images/merch-tech-bundle.jpg',
      '/images/iot-robotics-showcase.jpg',
    ],
  },
  {
    id: 'rover-rumble',
    title: 'Rover Rumble',
    tag: 'DHYUTHI Event · Robotics Arena',
    description:
      'A robotics challenge where participants build and operate their own rovers. The objective is to navigate the rover through a designated track, from the starting point to the finish line, overcoming various obstacles and unexpected path variations along the way.',
    images: [
      '/images/iot-robotics-showcase.jpg',
      '/images/pcb-hardware-workshop.jpg',
      '/images/hero-electronics-lab.jpg',
      '/images/vlsi-semiconductor-clean.jpg',
    ],
  },
  {
    id: 'snakes-and-seedi',
    title: 'Snakes & Seedi',
    tag: 'DHYUTHI Event · Strategy & Luck',
    description:
      'Inspired by the classic Snakes and Ladders game, this event combines board-game mechanics with interactive challenges. Participants encounter different tasks when landing on snakes or ladders. They must successfully complete these tasks while progressing across the board to reach the finish line.',
    images: [
      '/images/merch-varsity-jacket.jpg',
      '/images/merch-tshirt-royal.jpg',
      '/images/campus-auditorium-seminar.jpg',
    ],
  },
  {
    id: 'escape-rooms',
    title: 'Escape Rooms',
    tag: 'DHYUTHI Event · Puzzle Breakout',
    description:
      'An immersive problem-solving event where participants enter a specially designed, themed dark room filled with puzzles, games, and hidden challenges. They must work together to solve the challenges, uncover clues, and unlock the final door to successfully escape the room.',
    images: [
      '/images/hero-electronics-lab.jpg',
      '/images/vlsi-semiconductor-clean.jpg',
      '/images/pcb-hardware-workshop.jpg',
      '/images/iot-robotics-showcase.jpg',
    ],
  },
];

function StackedGallery({ event, onOpen }) {
  const images = event.images || [];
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
        <p className="dhy-ev-tag">{event.tag}</p>
        <p className="dhy-ev-desc">{event.description}</p>
        <button type="button" className="dhy-ev-cta" onClick={onOpenGallery}>
          <span>View Gallery</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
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

        {/* 5 DHYUTHI Events — Portfolio-style alternating stacked cards */}
        <div className="dhy-events">
          {DHYUTHI_EVENTS.map((event, idx) => (
            <EventRow
              key={event.id}
              event={event}
              index={idx}
              isLast={idx === DHYUTHI_EVENTS.length - 1}
              onOpenGallery={() => setActiveGallery({ title: event.title, images: event.images })}
            />
          ))}
        </div>
      </div>

      {activeGallery &&
        createPortal(
          <GalleryLightbox gallery={activeGallery} onClose={() => setActiveGallery(null)} />,
          document.body
        )}
    </section>
  );
}
