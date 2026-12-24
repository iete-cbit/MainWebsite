import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSiteData } from '../context/SiteDataContext';
import { safeLink } from '../utils/links';
import RichText from './RichText';
import SmartLink from './SmartLink';

const SEEN_KEY = 'cbit_iete_notice_seen';
const QUIET = /^\/(admin|login|portal|student-login|member-login|my-membership|next-steps)/;

/** Times are typed in India time, wherever the visitor is. */
const timeOf = (value) => (value ? Date.parse(`${value}:00+05:30`) : NaN);

export function isNoticeLive(notice, now = Date.now()) {
  if (!notice?.on || !(notice.title || notice.text || notice.image)) return false;
  return !(timeOf(notice.from) > now) && !(timeOf(notice.until) <= now);
}

function seen(id) {
  try {
    return localStorage.getItem(SEEN_KEY) === id;
  } catch {
    return false;
  }
}

/** Pop-up from Admin → Site details. Each visitor sees it once, until it is changed. */
export default function SiteNotice() {
  const { siteData, contentLoaded } = useSiteData();
  const { pathname } = useLocation();
  const notice = siteData.siteNotice;
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const wanted =
    contentLoaded &&
    isNoticeLive(notice) &&
    !QUIET.test(pathname) &&
    (notice.where === 'all' || pathname === '/') &&
    !seen(notice.id);

  useEffect(() => {
    if (!wanted) return undefined;
    // Wait for the opening logo screen to finish
    const timer = setInterval(() => {
      if (document.documentElement.classList.contains('has-intro')) return;
      clearInterval(timer);
      setOpen(true);
    }, 700);
    return () => clearInterval(timer);
  }, [wanted, notice.id]);

  useEffect(() => {
    if (open && !ref.current.open) ref.current.showModal();
  }, [open]);

  if (!open) return null;

  const close = () => {
    try {
      localStorage.setItem(SEEN_KEY, notice.id);
    } catch {
      // Storage is blocked: it shows again next time
    }
    setOpen(false);
  };

  return (
    <dialog
      ref={ref}
      className="site-notice"
      aria-label={notice.title || 'Notice'}
      onClose={close}
      onClick={(e) => e.target === ref.current && close()}
    >
      {notice.image && <img src={notice.image} alt="" />}
      <div className="site-notice-body">
        {notice.title && <h2>{notice.title}</h2>}
        <RichText text={notice.text} />
        <div className="blk-buttons">
          {notice.button && safeLink(notice.link) && (
            <SmartLink to={notice.link} className="blk-btn" onClick={close}>{notice.button}</SmartLink>
          )}
          <button type="button" className="blk-btn is-second" onClick={close}>Close</button>
        </div>
      </div>
    </dialog>
  );
}
