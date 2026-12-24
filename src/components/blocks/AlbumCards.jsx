import React from 'react';
import { Link } from 'react-router-dom';
import { Images } from 'lucide-react';
import { formatDay } from '../../utils/eventSchedule';

export const albumDate = (album) =>
  /^\d{4}-\d{2}-\d{2}$/.test(album.date || '')
    ? formatDay(album.date, { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

/** Newest first; albums without a date go last, in the order the admin gave them. */
export const newestAlbums = (albums) => [...albums].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

export default function AlbumCards({ albums }) {
  return (
    <div className="blk-grid">
      {albums.map((album) => (
        <Link key={album.id} to={`/gallery/${album.slug}`} className="blk-card blk-album">
          <img src={album.photos[0].image} alt="" loading="lazy" />
          <div className="blk-card-body">
            <h3>{album.title}</h3>
            <p className="blk-meta">
              {albumDate(album) && <span>{albumDate(album)}</span>}
              <span>
                <Images aria-hidden="true" /> {album.photos.length} {album.photos.length === 1 ? 'photo' : 'photos'}
              </span>
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
