import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSiteData } from '../context/SiteDataContext';
import { applyBrandColors } from '../utils/brandColors';
import { pageMeta } from '../utils/siteLayout';

/** Keeps the browser tab title, description, icon and brand colours as set in the admin panel. */
export default function SiteHead() {
  const { siteData } = useSiteData();
  const { pathname } = useLocation();
  const { siteDetails } = siteData;

  useEffect(() => {
    const { title, text } = pageMeta(siteData, pathname);
    document.title = pathname.startsWith('/admin') ? `Admin | ${siteDetails.brandName}` : title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', text);
  }, [siteData, siteDetails, pathname]);

  useEffect(() => {
    document.querySelector('link[rel="icon"]')?.setAttribute('href', siteDetails.logo);
  }, [siteDetails.logo]);

  useEffect(() => applyBrandColors(siteDetails), [siteDetails.mainColor, siteDetails.darkColor]);

  return null;
}
