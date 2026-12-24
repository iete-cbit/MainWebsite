import React from 'react';
import { Link } from 'react-router-dom';
import { Images } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { albumsForEvent, isPageHidden } from '../utils/siteLayout';

/** Buttons to the photo albums of an event (Admin → Photo albums). */
export default function EventAlbums({ event }) {
  const { siteData } = useSiteData();
  if (isPageHidden(siteData, 'gallery')) return null;
  const albums = [event.id, event.festLinkedId].flatMap((id) => albumsForEvent(siteData, id));
  if (!albums.length) return null;
  return (
    <div className="ev-albums">
      {albums.map((album) => (
        <Link key={album.id} to={`/gallery/${album.slug}`}>
          <Images aria-hidden="true" />
          {albums.length > 1 ? album.title : 'See the photos'} ({album.photos.length})
        </Link>
      ))}
    </div>
  );
}
