import React from 'react';
import { useSiteData } from '../context/SiteDataContext';
import WordReveal from './WordReveal';

const TAGLINE = 'INNOVATE.CONNECT.ENGINEER.';

/**
 * The "Welcome to IETE–ISF" block at the top of the Home and About pages.
 * With `fullScreen` (Home page) it fills the first screen, animates in, and shows the IETE logo.
 */
export default function WelcomeSection({ fullScreen = false }) {
  const { chapterTitle, chapterSubtitle } = useSiteData().siteData.aboutConfig;

  return (
    <section className={`bg-iete-950 text-white ${fullScreen ? 'welcome-full' : 'py-20'}`}>
      <div className={`w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8${fullScreen ? ' welcome-row' : ''}`}>
        <div className="welcome-text">
          {fullScreen ? (
            <p className="welcome-tagline">
              <WordReveal text={TAGLINE} />
            </p>
          ) : (
            <p className="text-sm font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
              {TAGLINE}
            </p>
          )}
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight max-w-3xl mb-4">
            {chapterTitle}
          </h1>
          <p className="text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed">
            {chapterSubtitle}
          </p>
        </div>

        {fullScreen && (
          <div className="welcome-logo">
            <img
              src="/IETE_Logo.png"
              alt="The Institution of Electronics and Telecommunication Engineers, India"
              width="500"
              height="500"
            />
          </div>
        )}
      </div>
    </section>
  );
}
