import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { allAlbums, eventById, visibleAlbums } from '../utils/siteLayout';
import { albumDate } from '../components/blocks/AlbumCards';
import PhotoGrid from '../components/blocks/PhotoGrid';
import RichText from '../components/RichText';
import PageMessage from '../components/PageMessage';

export default function AlbumPage() {
  const { albumSlug } = useParams();
  const { siteData, contentLoaded, isAdmin } = useSiteData();
  const album =
    visibleAlbums(siteData).find((a) => a.slug === albumSlug) ||
    // An admin can look at an album before showing it
    (isAdmin && allAlbums(siteData).find((a) => a.slug === albumSlug && a.photos?.length));

  if (!album) {
    return contentLoaded ? (
      <PageMessage title="Album not found" text="It may have been renamed or removed." to="/gallery" button="All photo albums" />
    ) : (
      <div className="min-h-screen" />
    );
  }

  const of = eventById(siteData, album.event);

  return (
    <>
      <section className="bg-iete-950 text-white py-20">
        <div className="blk-wrap">
          <p className="mb-3">
            <Link to="/gallery" className="album-back">
              <ArrowLeft aria-hidden="true" /> All photo albums
            </Link>
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">{album.title}</h1>
          <p className="text-slate-300">
            {[albumDate(album), `${album.photos.length} ${album.photos.length === 1 ? 'photo' : 'photos'}`].filter(Boolean).join(' · ')}
          </p>
        </div>
      </section>
      <section className="blk">
        <div className="blk-wrap">
          {(album.text || of) && (
            <div className="blk-head">
              <RichText text={album.text} />
              {of && (
                <Link to={of.path} className="blk-link album-event">
                  About {of.event.title} <ArrowRight aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
          <PhotoGrid photos={album.photos} title={album.title} />
        </div>
      </section>
    </>
  );
}
