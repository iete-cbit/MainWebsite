import React, { useEffect, useRef, useState } from 'react';
import { useText } from '../context/SiteDataContext';

/**
 * Full-width flagship motto band for the About Us page.
 * Features monumental uppercase typography, signal-wave rings,
 * precision diamond beams, staggered masked word reveals,
 * cursor-reactive spotlight, and focus-on-hover dimming.
 */
export default function AboutManifesto() {
  const t = useText();
  const words = ['word1', 'word2', 'word3', 'word4'].map((key, i) => ({
    key,
    text: t(`about.motto.${key}`),
    delay: `${i * 160}ms`,
    accent: i === 3,
  }));
  const rows = [words.slice(0, 2), words.slice(2)].map((row) => row.filter((w) => w.text)).filter((row) => row.length);
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
        } else if (entry.boundingClientRect.top > 0) {
          setInView(false);
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const handlePointerMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    el.style.setProperty('--mx', `${x.toFixed(1)}%`);
    el.style.setProperty('--my', `${y.toFixed(1)}%`);
  };

  return (
    <section
      ref={ref}
      onMouseMove={handlePointerMove}
      className={`abt-manifesto${inView ? ' is-in' : ''}`}
      aria-label={words.map((w) => w.text).join(' ')}
    >
      <div className="abt-manifesto-grid" aria-hidden="true" />
      <div className="abt-manifesto-aura" aria-hidden="true" />
      <div className="abt-manifesto-orb abt-manifesto-orb--l" aria-hidden="true" />
      <div className="abt-manifesto-orb abt-manifesto-orb--r" aria-hidden="true" />
      <div className="abt-manifesto-spot" aria-hidden="true" />

      {/* Subtle signal-wave rings echoing the IETE logo intro */}
      <div className="abt-manifesto-rings" aria-hidden="true">
        <span className="abt-manifesto-ring" />
        <span className="abt-manifesto-ring abt-manifesto-ring--2" />
      </div>

      <div className="abt-manifesto-inner">
        <div className="abt-manifesto-rail abt-manifesto-rail--top" aria-hidden="true">
          <span className="abt-manifesto-line" />
          <span className="abt-manifesto-diamond" />
          <span className="abt-manifesto-line" />
        </div>

        <h2 className="abt-manifesto-words">
          {rows.map((row, rIdx) => (
            <span key={rIdx} className="abt-manifesto-row">
              {row.map((word) => (
                <span key={word.key} className="abt-manifesto-mask">
                  <span
                    className={`abt-manifesto-word${word.accent ? ' is-accent' : ''}`}
                    style={{ '--mf-delay': word.delay }}
                  >
                    <span className="abt-manifesto-glyph">{word.text}</span>
                  </span>
                </span>
              ))}
            </span>
          ))}
        </h2>

        <div className="abt-manifesto-rail abt-manifesto-rail--bot" aria-hidden="true">
          <span className="abt-manifesto-line" />
          <span className="abt-manifesto-diamond" />
          <span className="abt-manifesto-line" />
        </div>
      </div>
    </section>
  );
}
