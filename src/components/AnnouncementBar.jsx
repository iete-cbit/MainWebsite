import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Megaphone, ChevronDown, ArrowUpRight, X } from 'lucide-react';

/**
 * Allows empty links, single-slash internal app routes ("/membership"),
 * or http(s) URLs. Returns null for unsafe or malformed values.
 */
export function safeAnnouncementLink(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/')) {
    if (s.startsWith('//') || s.startsWith('/\\')) return null;
    return s;
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeActiveAnnouncements(announcements) {
  if (!Array.isArray(announcements)) return [];
  return announcements
    .filter((a) => a && a.active !== false && String(a.text || '').trim().length > 0)
    .map((a, idx) => {
      const link = safeAnnouncementLink(a.link);
      return {
        id: a.id || `ann-${idx}`,
        tag: String(a.tag || '').trim(),
        text: String(a.text || '').trim(),
        link: link || '',
      };
    });
}

function AnnouncementItemContent({ item }) {
  return (
    <>
      {item.tag && <span className="announcement-tag">{item.tag}</span>}
      <span className="announcement-text">{item.text}</span>
    </>
  );
}

function AnnouncementItem({ item, isClone, onNavigate }) {
  const isExternal = item.link.startsWith('http://') || item.link.startsWith('https://');
  const tabIndex = isClone ? -1 : undefined;

  return (
    <span className="announcement-item" data-repeat={isClone ? 'true' : undefined}>
      {item.link ? (
        isExternal ? (
          <a
            href={item.link}
            target="_blank"
            rel="noreferrer"
            tabIndex={tabIndex}
            className="announcement-link"
            onClick={onNavigate}
          >
            <AnnouncementItemContent item={item} />
            <ArrowUpRight className="announcement-link-icon" aria-hidden="true" />
          </a>
        ) : (
          <Link
            to={item.link}
            tabIndex={tabIndex}
            className="announcement-link"
            onClick={onNavigate}
          >
            <AnnouncementItemContent item={item} />
          </Link>
        )
      ) : (
        <span className="announcement-static">
          <AnnouncementItemContent item={item} />
        </span>
      )}
      <span className="announcement-sep" aria-hidden="true" />
    </span>
  );
}

/** Continuously scrolling horizontal marquee track. Reused in the admin preview. */
export function AnnouncementTicker({ announcements, interactive = true }) {
  const active = useMemo(
    () => normalizeActiveAnnouncements(announcements),
    [announcements]
  );

  const { repeated, durationSec } = useMemo(() => {
    if (active.length === 0) return { repeated: [], durationSec: 28 };
    const singleChars = active.reduce(
      (sum, item) => sum + item.text.length + item.tag.length + 14,
      0
    );
    // Repeat short lists inside each half-track so the bar never shows a blank gap
    const repeats = Math.min(12, Math.max(1, Math.ceil(220 / Math.max(singleChars, 1))));
    const list = [];
    for (let r = 0; r < repeats; r += 1) {
      active.forEach((item, idx) => {
        list.push({ item, repeatIdx: r, key: `${r}-${item.id}-${idx}` });
      });
    }
    const totalUnits = singleChars * repeats;
    const duration = Math.max(18, Math.round(totalUnits * 0.14));
    return { repeated: list, durationSec: duration };
  }, [active]);

  if (active.length === 0) {
    return (
      <div className="announcement-viewport announcement-viewport--empty">
        <span className="announcement-empty">No active announcements</span>
      </div>
    );
  }

  return (
    <div
      className="announcement-viewport"
      role={interactive ? 'region' : undefined}
      aria-label={interactive ? 'Latest announcements' : undefined}
    >
      <div
        className="announcement-track"
        style={{ '--marquee-duration': `${durationSec}s` }}
      >
        <div className="announcement-group">
          {repeated.map(({ item, repeatIdx, key }) => (
            <AnnouncementItem
              key={`a-${key}`}
              item={interactive ? item : { ...item, link: '' }}
              isClone={repeatIdx > 0}
            />
          ))}
        </div>
        <div className="announcement-group" aria-hidden="true" data-clone="true">
          {repeated.map(({ item, key }) => (
            <AnnouncementItem
              key={`b-${key}`}
              item={interactive ? item : { ...item, link: '' }}
              isClone
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AnnouncementBar({ announcements }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const location = useLocation();
  const active = useMemo(
    () => normalizeActiveAnnouncements(announcements),
    [announcements]
  );

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="announcement-bar">
      <button
        type="button"
        className="announcement-trigger"
        aria-expanded={open}
        aria-controls="header-announcements-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <Megaphone className="announcement-trigger-icon" aria-hidden="true" />
        <span className="announcement-trigger-label">Announcements</span>
        <ChevronDown
          className={`announcement-trigger-chevron${open ? ' is-open' : ''}`}
          aria-hidden="true"
        />
      </button>

      <AnnouncementTicker announcements={active} />

      {open && (
        <div
          id="header-announcements-panel"
          className="announcement-dropdown"
          role="dialog"
          aria-label="All announcements"
        >
          <div className="announcement-dropdown-head">
            <div className="announcement-dropdown-title">
              <Megaphone className="w-3.5 h-3.5 text-iete-600" aria-hidden="true" />
              <span>Announcements</span>
              {active.length > 0 && (
                <span className="announcement-dropdown-count">{active.length}</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close announcements"
              className="announcement-dropdown-close"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="announcement-dropdown-list">
            {active.length === 0 ? (
              <p className="announcement-dropdown-empty">
                No active announcements right now. Check back soon.
              </p>
            ) : (
              active.map((item) => {
                const isExternal =
                  item.link.startsWith('http://') || item.link.startsWith('https://');
                const body = (
                  <>
                    <div className="announcement-dropdown-body">
                      {item.tag && (
                        <span className="announcement-dropdown-tag">{item.tag}</span>
                      )}
                      <span className="announcement-dropdown-text">{item.text}</span>
                    </div>
                    {item.link && (
                      <ArrowUpRight
                        className="announcement-dropdown-arrow"
                        aria-hidden="true"
                      />
                    )}
                  </>
                );

                if (item.link) {
                  return isExternal ? (
                    <a
                      key={item.id}
                      href={item.link}
                      target="_blank"
                      rel="noreferrer"
                      className="announcement-dropdown-item is-link"
                      onClick={() => setOpen(false)}
                    >
                      {body}
                    </a>
                  ) : (
                    <Link
                      key={item.id}
                      to={item.link}
                      className="announcement-dropdown-item is-link"
                      onClick={() => setOpen(false)}
                    >
                      {body}
                    </Link>
                  );
                }
                return (
                  <div key={item.id} className="announcement-dropdown-item">
                    {body}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
