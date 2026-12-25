/**
 * GET /api/manifest  Lets phones and computers install the chats like an app, with the name, logo
 * and colour from the admin panel.
 */
import { httpError, route, sendJson } from './_lib/http.js';
import { getRecentContent } from './_lib/content.js';
import { DEFAULT_SITE_DETAILS } from '../src/data/siteDefaults.js';

const picture = (file, size, purpose = 'any') => ({ src: `/images/${file}`, sizes: `${size}x${size}`, type: 'image/png', purpose });
const ICONS = [picture('app-192.png', 192), picture('app-512.png', 512), picture('app-round-512.png', 512, 'maskable')];

export default route(async (req, res) => {
  if (req.method !== 'GET') throw httpError(405, 'Method not allowed');
  const { siteDetails } = await getRecentContent();
  const { logo, brandName, mainColor } = siteDetails;
  sendJson(res, 200, {
    id: '/chats',
    name: `${brandName} Chats`,
    short_name: `${brandName} Chats`,
    start_url: '/chats',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: mainColor,
    icons: logo && logo !== DEFAULT_SITE_DETAILS.logo ? [{ src: logo, sizes: 'any', purpose: 'any' }] : ICONS,
  });
});
