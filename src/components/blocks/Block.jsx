import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, ChevronDown, MapPin } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import CampusGallery from '../CampusGallery';
import RichText from '../RichText';
import ScrollRevealText from '../ScrollRevealText';
import SiteIcon from '../SiteIcon';
import SmartLink from '../SmartLink';
import { EventStatus } from '../EventCalendar';
import { extractGoogleDriveId, extractYouTubeId, parseHeroVideoUrl } from '../WelcomeSection';
import { asPhotos } from '../../utils/photos';
import { embedAddress, safeLink } from '../../utils/links';
import { visibleAlbums } from '../../utils/siteLayout';
import { formatEventDate } from '../../utils/eventDetails';
import { eventRange, getEventStatus } from '../../utils/eventSchedule';
import { useAllEvents, useNow } from '../../utils/useEvents';
import AlbumCards, { newestAlbums } from './AlbumCards';
import PhotoGrid from './PhotoGrid';

/** A section added in Admin → Pages. Its fields are described in src/data/blockTypes.js. */

const listOf = (block, needed = 'title') =>
  (Array.isArray(block.list) ? block.list : []).filter((x) => x && String(x[needed] || '').trim());

/** The whole card is the link when it has one. */
function Card({ link, className = '', children }) {
  return safeLink(link) ? (
    <SmartLink to={link} className={`blk-card is-link ${className}`}>{children}</SmartLink>
  ) : (
    <div className={`blk-card ${className}`}>{children}</div>
  );
}

function VideoPlayer({ url, title }) {
  const youtube = extractYouTubeId(url);
  const drive = extractGoogleDriveId(url);
  const video = parseHeroVideoUrl(url);
  if (video.kind === 'direct') return <video className="blk-video" src={video.src} controls playsInline preload="metadata" />;
  const src = youtube
    ? `https://www.youtube-nocookie.com/embed/${youtube}?rel=0`
    : drive
      ? `https://drive.google.com/file/d/${drive}/preview`
      : video.src;
  return (
    <iframe
      className={`blk-video${video.kind === 'instagram' ? ' is-tall' : ''}`}
      src={src}
      title={title || 'Video'}
      loading="lazy"
      allow="encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
    />
  );
}

function UpcomingEvents({ count }) {
  const now = useNow();
  const events = useAllEvents()
    .map((e) => ({ ...e, status: getEventStatus(e, now), start: eventRange(e)?.start || '9999' }))
    .filter((e) => e.status !== 'Completed')
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, Number(count) || 3);
  if (!events.length) return <p className="blk-empty">New events will be announced here soon.</p>;
  return (
    <div className="blk-grid">
      {events.map((e) => (
        <Link key={`${e.divisionSlug}-${e.id}`} to={`/events/${e.divisionSlug}`} className="blk-card is-link">
          <div className="blk-card-body">
            <EventStatus status={e.status} />
            <h3>{e.title}</h3>
            {e.summary && <p className="blk-clamp">{e.summary}</p>}
            <p className="blk-meta">
              {formatEventDate(e) && <span><Calendar aria-hidden="true" /> {formatEventDate(e)}</span>}
              {e.venue && <span><MapPin aria-hidden="true" /> {e.venue}</span>}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}

function LatestAlbums({ count }) {
  const { siteData } = useSiteData();
  const albums = newestAlbums(visibleAlbums(siteData));
  if (!albums.length) return <p className="blk-empty">Photos will be added here soon.</p>;
  return (
    <>
      <AlbumCards albums={albums.slice(0, Number(count) || 3)} />
      {albums.length > (Number(count) || 3) && (
        <p className="blk-more"><Link to="/gallery" className="blk-link">All photo albums <ArrowRight aria-hidden="true" /></Link></p>
      )}
    </>
  );
}

/** Returns the inside of a section, or null when there is nothing to show yet. */
function content(block) {
  switch (block.type) {
    case 'text':
      return block.text ? <RichText text={block.text} /> : null;
    case 'gallery': {
      const photos = asPhotos(block.photos);
      if (!photos.length || block.style === 'slide') return null;
      return <PhotoGrid photos={photos} title={block.title} />;
    }
    case 'cards': {
      const cards = listOf(block);
      return cards.length > 0 && (
        <div className="blk-grid">
          {cards.map((c, i) => (
            <Card key={i} link={c.link}>
              {c.image && <img src={c.image} alt="" loading="lazy" />}
              <div className="blk-card-body">
                {!c.image && c.icon && <span className="blk-icon"><SiteIcon name={c.icon} /></span>}
                <h3>{c.title}</h3>
                {/* Links inside a card that is itself a link would not work, so only the words show there */}
                {c.text && (safeLink(c.link) ? <p className="blk-plain">{c.text}</p> : <RichText text={c.text} />)}
                {c.button && safeLink(c.link) && <span className="blk-link">{c.button} <ArrowRight aria-hidden="true" /></span>}
              </div>
            </Card>
          ))}
        </div>
      );
    }
    case 'people': {
      const people = listOf(block);
      return people.length > 0 && (
        <div className="blk-people">
          {people.map((p, i) => (
            <Card key={i} link={p.link} className="blk-person">
              {p.image ? (
                <img src={p.image} alt="" loading="lazy" />
              ) : (
                <span className="blk-initials" aria-hidden="true">
                  {p.title.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                </span>
              )}
              <h3>{p.title}</h3>
              {p.text && <p>{p.text}</p>}
            </Card>
          ))}
        </div>
      );
    }
    case 'numbers': {
      const numbers = listOf(block, 'value');
      return numbers.length > 0 && (
        <dl className="blk-numbers">
          {numbers.map((n, i) => (
            <div key={i}><dd>{n.value}</dd><dt>{n.title}</dt></div>
          ))}
        </dl>
      );
    }
    case 'schedule': {
      const lines = listOf(block);
      return lines.length > 0 && (
        <ol className="blk-schedule">
          {lines.map((l, i) => (
            <li key={i}>
              {l.value && <span className="blk-when">{l.value}</span>}
              <div><h3>{l.title}</h3><RichText text={l.text} /></div>
            </li>
          ))}
        </ol>
      );
    }
    case 'faq': {
      const questions = listOf(block);
      return questions.length > 0 && (
        <div className="blk-faq">
          {questions.map((q, i) => (
            <details key={i}>
              <summary>{q.title}<ChevronDown aria-hidden="true" /></summary>
              <RichText text={q.text} />
            </details>
          ))}
        </div>
      );
    }
    case 'video':
      return ['none', 'invalid'].includes(parseHeroVideoUrl(block.video).kind) ? null : (
        <>
          <VideoPlayer url={block.video} title={block.title} />
          <RichText text={block.text} />
        </>
      );
    case 'buttons': {
      const buttons = listOf(block).filter((b) => safeLink(b.link));
      return (block.text || buttons.length > 0) && (
        <>
          <RichText text={block.text} />
          {buttons.length > 0 && (
            <div className="blk-buttons">
              {buttons.map((b, i) => (
                <SmartLink key={i} to={b.link} className={`blk-btn${i > 0 ? ' is-second' : ''}`}>{b.title}</SmartLink>
              ))}
            </div>
          )}
        </>
      );
    }
    case 'logos': {
      const logos = listOf(block, 'image');
      return logos.length > 0 && (
        <div className="blk-logos">
          {logos.map((l, i) =>
            safeLink(l.link) ? (
              <SmartLink key={i} to={l.link}><img src={l.image} alt={l.title} loading="lazy" /></SmartLink>
            ) : (
              <span key={i}><img src={l.image} alt={l.title} loading="lazy" /></span>
            )
          )}
        </div>
      );
    }
    case 'embed': {
      const src = embedAddress(block.url);
      return src && (
        <iframe
          className="blk-embed"
          src={src}
          title={block.title || 'Form or map'}
          style={{ height: `${Number(block.height) || 600}px` }}
          loading="lazy"
          allowFullScreen
        />
      );
    }
    case 'upcoming':
      return <UpcomingEvents count={block.count} />;
    case 'albums':
      return <LatestAlbums count={block.count} />;
    default:
      return null;
  }
}

function Heading({ block }) {
  const navy = block.background === 'navy';
  if (!block.eyebrow && !block.title) return null;
  return (
    <div className="blk-head">
      <ScrollRevealText as="p" variant="unblur-fade" tone={navy ? 'white' : 'blue'} className="blk-eyebrow">
        {block.eyebrow}
      </ScrollRevealText>
      <ScrollRevealText as="h2" variant="undissolve" tone={navy ? 'white' : 'navy'} className="blk-title">
        {block.title}
      </ScrollRevealText>
    </div>
  );
}

export default function Block({ block }) {
  const look = `blk blk--${block.background || 'white'}${block.align === 'center' ? ' is-center' : ''}`;

  if (block.type === 'photoText') {
    if (!block.image && !block.title && !block.text) return null;
    return (
      <section className={look}>
        <div className={`blk-wrap blk-split${block.side === 'right' ? ' is-right' : ''}`}>
          {block.image && <img src={block.image} alt="" loading="lazy" />}
          <div>
            <Heading block={block} />
            <RichText text={block.text} />
            {block.button && safeLink(block.link) && (
              <div className="blk-buttons"><SmartLink to={block.link} className="blk-btn">{block.button}</SmartLink></div>
            )}
          </div>
        </div>
      </section>
    );
  }

  const inside = content(block);
  const slides = block.type === 'gallery' && block.style === 'slide' ? asPhotos(block.photos) : [];
  if (!inside && !slides.length && !block.title) return null;
  return (
    <section className={look}>
      <div className="blk-wrap">
        <Heading block={block} />
        {inside}
      </div>
      {slides.length > 0 && <CampusGallery images={slides} title={block.title} />}
    </section>
  );
}
