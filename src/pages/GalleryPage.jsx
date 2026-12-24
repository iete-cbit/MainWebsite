import React from 'react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { visibleAlbums } from '../utils/siteLayout';
import AlbumCards, { newestAlbums } from '../components/blocks/AlbumCards';
import PageHero from '../components/PageHero';
import PageSections from '../components/blocks/PageSections';

/** All photo albums. */
export default function GalleryPage() {
  const { siteData } = useSiteData();
  const t = useText();
  const albums = newestAlbums(visibleAlbums(siteData));

  const parts = {
    top: <PageHero eyebrow={t('gallery.top.eyebrow')} title={t('gallery.top.title')} text={t('gallery.top.text')} />,
    albums: (
      <section className="blk">
        <div className="blk-wrap">
          {albums.length > 0 ? <AlbumCards albums={albums} /> : <p className="blk-empty">{t('gallery.albums.empty')}</p>}
        </div>
      </section>
    ),
  };

  return <PageSections page="gallery" parts={parts} />;
}
