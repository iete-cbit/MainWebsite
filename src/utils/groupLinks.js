/**
 * Shared normalizer for multiple custom-labeled post-registration links
 * (WhatsApp groups, rulebooks, Discord, Drive folders, etc.).
 * Backwards-compatible with legacy single `whatsappLink` strings.
 */

export function cleanGroupUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return '';
  }
  return '';
}

export function isWhatsAppUrl(raw) {
  try {
    const host = new URL(String(raw || '').trim()).hostname.replace(/^www\./, '').toLowerCase();
    return host === 'chat.whatsapp.com' || host === 'wa.me' || host.endsWith('whatsapp.com');
  } catch {
    return false;
  }
}

export function normalizeGroupLinks(rawLinks, legacyWhatsappLink = '', fallbackLabel = 'Join WhatsApp Group') {
  const seen = new Set();
  const out = [];
  const push = (label, url) => {
    const clean = cleanGroupUrl(url);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push({
      label: String(label || fallbackLabel).trim().slice(0, 80) || fallbackLabel,
      url: clean,
    });
  };
  if (Array.isArray(rawLinks)) {
    for (const item of rawLinks) {
      if (item && typeof item === 'object') {
        push(item.label, item.url);
      }
    }
  }
  if (legacyWhatsappLink) {
    push(fallbackLabel, legacyWhatsappLink);
  }
  return out.slice(0, 12);
}

/** Keeps editor draft rows intact even while partially filled (e.g. empty URL before typing). */
export function groupLinksForEditor(rawLinks, legacyWhatsappLink = '', fallbackLabel = 'Join WhatsApp Group') {
  const norm = normalizeGroupLinks(rawLinks, legacyWhatsappLink, fallbackLabel);
  return norm.map((item, idx) => ({ id: `gl_${idx}_${Date.now()}`, label: item.label, url: item.url }));
}
