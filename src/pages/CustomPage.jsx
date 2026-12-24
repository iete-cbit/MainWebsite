import React from 'react';
import { useLocation } from 'react-router-dom';
import { useSiteData } from '../context/SiteDataContext';
import { findCustomPage } from '../utils/siteLayout';
import Block from '../components/blocks/Block';
import PageHero from '../components/PageHero';
import HiddenPage from '../components/HiddenPage';

/** A page made in Admin → Pages. Any other unknown address shows `children` (the Home page). */
export default function CustomPage({ children }) {
  const { siteData, contentLoaded } = useSiteData();
  const { pathname } = useLocation();
  const page = findCustomPage(siteData, pathname);

  // A new page may not be in this browser's saved copy yet
  if (!page) return contentLoaded ? children : <div className="min-h-screen" />;

  return (
    <HiddenPage hidden={page.hidden}>
      <PageHero eyebrow={page.eyebrow} title={page.title} text={page.intro} image={page.image} />
      {(page.sections || [])
        .filter((s) => s.block && !s.hidden)
        .map((s) => <Block key={s.id} block={s.block} />)}
    </HiddenPage>
  );
}
