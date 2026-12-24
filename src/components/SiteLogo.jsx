import React from 'react';
import { useSiteData } from '../context/SiteDataContext';
import { DEFAULT_SITE_DETAILS } from '../data/siteDefaults';

/** The logo chosen in Admin → Site details. */
export default function SiteLogo({ alt = 'IETE logo', ...props }) {
  const { siteData } = useSiteData();
  return <img src={siteData.siteDetails.logo || DEFAULT_SITE_DETAILS.logo} alt={alt} {...props} />;
}
