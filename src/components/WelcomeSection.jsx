import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import SiteLogo from './SiteLogo';
import WordReveal from './WordReveal';

/** Extracts an 11-character YouTube video ID from standard watch, share, shorts, or embed URLs. */
export function extractYouTubeId(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (markerIdx !== -1 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return '';
  }
  return '';
}

/** Extracts a Google Drive file ID from share, preview, open, or download URLs. */
export function extractGoogleDriveId(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'drive.google.com' && host !== 'drive.usercontent.google.com') return '';
    const fileMatch = /\/file\/d\/([a-zA-Z0-9_-]{10,80})/.exec(u.pathname);
    if (fileMatch) return fileMatch[1];
    const idParam = u.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,80}$/.test(idParam)) return idParam;
  } catch {
    return '';
  }
  return '';
}

/** Extracts an Instagram post/reel/tv embed path from standard Instagram URLs. */
export function extractInstagramEmbed(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'instagram.com' && host !== 'm.instagram.com' && host !== 'instagr.am') return '';
    const match = /^\/(reel|reels|p|tv)\/([a-zA-Z0-9_-]{5,40})/i.exec(u.pathname);
    if (!match) return '';
    const kind = match[1].toLowerCase() === 'reels' ? 'reel' : match[1].toLowerCase();
    return `https://www.instagram.com/${kind}/${match[2]}/embed/`;
  } catch {
    return '';
  }
}

/** Resolves any supported video URL into a playback descriptor shared by WelcomeSection & Admin preview. */
export function parseHeroVideoUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return { kind: 'none', src: '' };
  const ytId = extractYouTubeId(s);
  if (ytId) {
    return {
      kind: 'youtube',
      id: ytId,
      src: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&mute=1&loop=1&playlist=${ytId}&controls=0&showinfo=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&disablekb=1`,
    };
  }
  const driveId = extractGoogleDriveId(s);
  if (driveId) {
    return {
      kind: 'gdrive',
      id: driveId,
      src: `/api/video?gdrive=${encodeURIComponent(driveId)}`,
    };
  }
  const igEmbed = extractInstagramEmbed(s);
  if (igEmbed) {
    return {
      kind: 'instagram',
      src: igEmbed,
    };
  }
  if (s.startsWith('/') && !s.startsWith('//')) {
    return { kind: 'direct', src: s };
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return { kind: 'direct', src: u.toString() };
    }
  } catch {
    return { kind: 'invalid', src: '' };
  }
  return { kind: 'invalid', src: '' };
}

/**
 * The "Welcome to IETE–ISF" block at the top of the Home and About pages.
 * With `fullScreen` (Home page) it fills the first screen, animates in, shows the IETE logo,
 * and plays a full-bleed looping background video when one is set in Admin → Pages → Home.
 */
export default function WelcomeSection({ fullScreen = false }) {
  const { aboutConfig = {} } = useSiteData().siteData;
  const t = useText();
  const tagline = t(fullScreen ? 'home.welcome.tagline' : 'about.welcome.tagline');
  const {
    chapterTitle,
    chapterSubtitle,
    heroVideoUrl = '',
    heroVideoPoster = '',
    heroVideoOverlay = 0.58,
  } = aboutConfig;

  const videoRef = useRef(null);
  const userPausedRef = useRef(false);
  const retriedRef = useRef(false);
  const [paused, setPaused] = useState(false);

  const parsed = useMemo(
    () => (fullScreen ? parseHeroVideoUrl(heroVideoUrl) : { kind: 'none', src: '' }),
    [fullScreen, heroVideoUrl]
  );
  const posterParsed = useMemo(() => parseHeroVideoUrl(heroVideoPoster), [heroVideoPoster]);
  const isDirectVideo = parsed.kind === 'direct' || parsed.kind === 'gdrive';
  const isIframeVideo = parsed.kind === 'youtube' || parsed.kind === 'instagram';
  const hasVideo = isDirectVideo || isIframeVideo;

  const overlayOpacity = useMemo(() => {
    const n = Number(heroVideoOverlay);
    if (!Number.isFinite(n)) return 0.58;
    return Math.min(0.88, Math.max(0.25, n));
  }, [heroVideoOverlay]);

  const attemptPlay = () => {
    const el = videoRef.current;
    if (!el || userPausedRef.current) return;
    // Ensure DOM muted properties are set (React's JSX `muted` attribute alone can miss autoplay checks on some browsers).
    el.defaultMuted = true;
    el.muted = true;
    el.playsInline = true;
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    const p = el.play?.();
    if (p && typeof p.then === 'function') {
      p.then(() => setPaused(false)).catch(() => {
        if (el.paused) setPaused(true);
      });
    }
  };

  useEffect(() => {
    userPausedRef.current = false;
    retriedRef.current = false;
    if (!isDirectVideo) return;
    attemptPlay();
  }, [isDirectVideo, parsed.src]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      userPausedRef.current = false;
      el.defaultMuted = true;
      el.muted = true;
      el.play?.().then(() => setPaused(false)).catch(() => {});
    } else {
      userPausedRef.current = true;
      el.pause();
      setPaused(true);
    }
  };

  return (
    <section
      className={`bg-iete-950 text-white ${fullScreen ? 'welcome-full' : 'py-20'}${hasVideo ? ' has-video' : ''}`}
      style={hasVideo ? { '--hero-overlay': overlayOpacity } : undefined}
    >
      {hasVideo && (
        <div className="welcome-video-wrap" aria-hidden="true">
          {parsed.kind === 'youtube' ? (
            <iframe
              className="welcome-yt-frame"
              src={parsed.src}
              title="Background video"
              allow="autoplay; encrypted-media"
              tabIndex={-1}
            />
          ) : parsed.kind === 'instagram' ? (
            <iframe
              className="welcome-ig-frame"
              src={parsed.src}
              title="Instagram background video"
              allow="autoplay; encrypted-media"
              tabIndex={-1}
            />
          ) : (
            <video
              ref={videoRef}
              className="welcome-video"
              src={parsed.src}
              poster={posterParsed.kind === 'direct' ? posterParsed.src : undefined}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              onLoadedData={attemptPlay}
              onCanPlay={attemptPlay}
              onPlay={() => setPaused(false)}
              onPause={() => {
                if (videoRef.current?.paused) setPaused(true);
              }}
              onError={() => {
                if (retriedRef.current || !videoRef.current) return;
                retriedRef.current = true;
                setTimeout(() => {
                  const el = videoRef.current;
                  if (!el) return;
                  el.load();
                  attemptPlay();
                }, 1800);
              }}
            />
          )}
          <div className="welcome-video-scrim" />
        </div>
      )}

      <div className={`w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8${fullScreen ? ' welcome-row' : ''}`}>
        <div className="welcome-text">
          {!tagline ? null : fullScreen ? (
            <p className="welcome-tagline">
              <WordReveal text={tagline} />
            </p>
          ) : (
            <p className="text-sm font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
              {tagline}
            </p>
          )}
          <h1 className="welcome-title font-display font-extrabold text-3xl sm:text-5xl max-w-4xl mb-4">
            {chapterTitle}
          </h1>
          <p className="text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed">
            {chapterSubtitle}
          </p>
        </div>

        {fullScreen && (
          <div className="welcome-logo">
            <SiteLogo
              alt="The Institution of Electronics and Telecommunication Engineers, India"
              width="500"
              height="500"
            />
          </div>
        )}
      </div>

      {isDirectVideo && (
        <button
          type="button"
          onClick={togglePlay}
          className="welcome-video-toggle"
          aria-label={paused ? 'Play background video' : 'Pause background video'}
          title={paused ? 'Play video' : 'Pause video'}
        >
          {paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>{paused ? 'Play' : 'Pause'}</span>
        </button>
      )}
    </section>
  );
}
