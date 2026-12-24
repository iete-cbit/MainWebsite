/**
 * A link typed by an admin, made safe to open: a page of this website ("/membership"), a web
 * address, an email address or a phone number. Anything else (such as javascript:) becomes ''.
 */
export function safeLink(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('#')) return s;
  if (s.startsWith('/')) return s.startsWith('//') || s.startsWith('/\\') ? '' : s;
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(s)) return `mailto:${s}`;
  if (/^\+?[\d][\d\s()-]{6,}$/.test(s)) return `tel:${s.replace(/[^\d+]/g, '')}`;
  try {
    // "www.cbit.ac.in" without https:// still works
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if (['https:', 'http:'].includes(url.protocol)) return url.hostname.includes('.') || url.hostname === 'localhost' ? url.href : '';
    return ['mailto:', 'tel:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

export const isWebLink = (link) => /^https?:/i.test(link);

const EMBED_HOSTS = [
  'docs.google.com', 'calendar.google.com', 'drive.google.com', 'www.google.com', 'maps.google.com', 'google.com',
  'forms.gle', 'www.canva.com', 'canva.com', 'www.youtube.com', 'www.youtube-nocookie.com', 'forms.office.com',
];

/** Web address to show inside the page for a pasted link, embed code or place name, or '' if it can't be. */
export function embedAddress(raw) {
  let s = String(raw || '').trim();
  const code = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(s);
  if (code) s = code[1].replace(/&amp;/g, '&');
  if (!s) return '';
  if (!/^(https?:|www\.|[a-z0-9.-]+\.[a-z]{2,}\/)/i.test(s)) {
    return /[<>]/.test(s) ? '' : `https://www.google.com/maps?q=${encodeURIComponent(s)}&output=embed`;
  }
  let url;
  try {
    url = new URL(/^https?:/i.test(s) ? s : `https://${s}`);
  } catch {
    return '';
  }
  url.protocol = 'https:';
  if (!EMBED_HOSTS.includes(url.hostname)) return '';
  if (url.hostname === 'docs.google.com') {
    if (/^\/forms\//.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/(edit|preview|closedform)?$/, '/viewform');
      url.searchParams.set('embedded', 'true');
    } else {
      url.pathname = url.pathname.replace(/\/edit$/, /presentation/.test(url.pathname) ? '/embed' : '/preview');
    }
    url.hash = '';
  }
  if (url.hostname === 'drive.google.com') url.pathname = url.pathname.replace(/\/(view|edit)$/, '/preview');
  if (url.hostname.endsWith('canva.com')) {
    url.pathname = url.pathname.replace(/\/(edit|view)$/, '/view');
    url.search = '?embed';
  }
  if (/^(www\.|maps\.)?google\.com$/.test(url.hostname) && !/^\/maps/.test(url.pathname)) return '';
  if (/^(www\.|maps\.)?google\.com$/.test(url.hostname) && !/^\/maps\/embed/.test(url.pathname)) {
    // An ordinary Google Maps link: show the place it points to
    const place = /\/place\/([^/]+)/.exec(url.pathname)?.[1];
    const spot = /@(-?[\d.]+,-?[\d.]+)/.exec(url.pathname)?.[1];
    const q = url.searchParams.get('q') || (place && decodeURIComponent(place.replace(/\+/g, ' '))) || spot;
    return q ? `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed` : '';
  }
  return url.href;
}
