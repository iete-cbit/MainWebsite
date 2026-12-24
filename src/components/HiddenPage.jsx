import React from 'react';
import { EyeOff } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import PageMessage from './PageMessage';

/** Visitors get a short message instead of a hidden page. A signed-in admin still sees the page. */
export default function HiddenPage({ hidden, children }) {
  const { isAdmin, contentLoaded } = useSiteData();
  if (!hidden) return children;
  if (!contentLoaded) return <div className="min-h-screen" />;
  if (!isAdmin) return <PageMessage title="This page is not available" text="It may be back later." />;
  return (
    <>
      <p className="hidden-note">
        <EyeOff aria-hidden="true" /> This page is hidden. Only you can see it, because you are signed in as admin.
      </p>
      {children}
    </>
  );
}
