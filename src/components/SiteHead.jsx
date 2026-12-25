import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSiteData } from '../context/SiteDataContext';
import { applyBrandColors } from '../utils/brandColors';
import { useUnreadCount } from '../utils/chatAlerts';
import { pageMeta } from '../utils/siteLayout';

/** Keeps the browser tab title, description, icon and brand colours as set in the admin panel. */
export default function SiteHead() {
  const { siteData } = useSiteData();
  const { pathname } = useLocation();
  const { siteDetails } = siteData;
  const unread = useUnreadCount();

  useEffect(() => {
    const { title, text } = pageMeta(siteData, pathname);
    // "(2) CBIT IETE" while two chats have something new
    document.title = `${unread ? `(${unread}) ` : ''}${pathname.startsWith('/admin') ? `Admin | ${siteDetails.brandName}` : title}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', text);
  }, [siteData, siteDetails, pathname, unread]);

  useEffect(() => {
    document.querySelector('link[rel="icon"]')?.setAttribute('href', siteDetails.logo);
  }, [siteDetails.logo]);

  useEffect(() => applyBrandColors(siteDetails), [siteDetails.mainColor, siteDetails.darkColor]);

  return null;
}
