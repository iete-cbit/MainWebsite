import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useSiteData } from '../context/SiteDataContext';
import { makeText } from '../utils/siteText';
import { isPartOff } from '../utils/siteLayout';
import SiteLogo from './SiteLogo';
import WordReveal from './WordReveal';

const SHOW_MS = 1500; // how long the logo and quote stay on screen together
const MAX_WAIT_MS = 1000; // don't hold visitors up if the logo, fonts or quote are slow to load
const FADE_MS = 550; // same as the .intro transition in home.css

// The whole page is laid out again when these arrive, which would freeze the animation halfway
const FONTS = ['800 1em "Plus Jakarta Sans"', '400 1em Inter', '600 1em "JetBrains Mono"'];

/** White opening screen with the IETE logo and a tagline (editable under Admin → Pages → Home). */
export default function IntroScreen() {
  const { siteData, contentLoaded } = useSiteData();
  const [logoLoaded, setLogoLoaded] = useState(false);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [waitedEnough, setWaitedEnough] = useState(false);
  const [quote, setQuote] = useState(null); // fixed once shown, so it can't change while being read
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(() => isPartOff(siteData, 'home', 'opening'));

  const showLogo = logoLoaded && (fontsLoaded || waitedEnough);
  const ready = waitedEnough || (showLogo && contentLoaded);

  useEffect(() => {
    let frame;
    // Two frames later the page has been laid out with the new fonts, so the animation can start
    const settle = () => {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setFontsLoaded(true));
      });
    };
    Promise.allSettled(FONTS.map((font) => document.fonts.load(font))).then(settle);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setWaitedEnough(true), MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || done) return undefined;
    if (isPartOff(siteData, 'home', 'opening')) {
      setDone(true);
      return undefined;
    }
    setQuote(makeText(siteData)('home.welcome.tagline'));
    const leave = setTimeout(() => setLeaving(true), SHOW_MS);
    const finish = setTimeout(() => setDone(true), SHOW_MS + FADE_MS);
    return () => {
      clearTimeout(leave);
      clearTimeout(finish);
    };
    // Runs once, when the screen is ready: later content updates must not restart the timer.
  }, [ready]);

  // Until it starts fading: no scrolling behind it, and the welcome text waits to animate in
  useLayoutEffect(() => {
    if (leaving || done) return undefined;
    document.documentElement.classList.add('has-intro');
    return () => document.documentElement.classList.remove('has-intro');
  }, [leaving, done]);

  if (done) return null;

  return (
    <div className={`intro${leaving ? ' is-leaving' : ''}`}>
      <div className="intro-inner">
        <div className={`intro-logo${showLogo ? ' is-loaded' : ''}`}>
          <SiteLogo alt="IETE" onLoad={() => setLogoLoaded(true)} />
        </div>
        {quote && (
          <p className="intro-quote">
            <WordReveal text={quote} />
          </p>
        )}
      </div>
    </div>
  );
}
