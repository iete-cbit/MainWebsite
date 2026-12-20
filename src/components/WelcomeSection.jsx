import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import WordReveal from './WordReveal';

const TAGLINE = 'INNOVATE.CONNECT.ENGINEER.';

/**
 * The "Welcome to IETE–ISF" block at the top of the Home and About pages.
 * With `onScrollDown` (Home page) it fills the first screen, animates in, and shows a scroll button.
 */
export default function WelcomeSection({ onScrollDown }) {
  const { chapterTitle, chapterSubtitle } = useSiteData().siteData.aboutConfig;

  return (
    <section className={`bg-iete-950 text-white ${onScrollDown ? 'welcome-full' : 'py-20'}`}>
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {onScrollDown ? (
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

      {onScrollDown && (
        <button type="button" onClick={onScrollDown} className="welcome-scroll">
          Scroll down
          <ChevronDown className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
