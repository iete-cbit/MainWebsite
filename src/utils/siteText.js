/** Reads the editable page texts. Used by the website, the admin panel and the API. */
import { TEXT_FIELDS } from '../data/pageContent.js';

export const getAt = (obj, path) => path.split('.').reduce((v, key) => v?.[key], obj);

export function setAt(obj, path, value) {
  const [key, ...rest] = path.split('.');
  return { ...obj, [key]: rest.length ? setAt(obj?.[key], rest.join('.'), value) : value };
}

/** The saved value of a field, or its starting value. */
export function readField(content, key) {
  const field = TEXT_FIELDS.get(key);
  if (!field) {
    console.error(`Unknown page text: ${key}`);
    return '';
  }
  return (field.at ? getAt(content, field.at) : content?.siteText?.[key]) ?? field.value ?? '';
}

/** Names that many texts use. Each has one place in the admin panel, and replaces its {word} everywhere. */
export const sharedWords = (content) => ({
  desk: content?.siteDetails?.desk || 'IETE desk',
  fest: String(readField(content, 'home.fest.title')).trim() || 'Fest',
  motto: String(content?.aboutConfig?.mottoSanskrit ?? '').trim(),
});

/** Puts values in place of {desk}, {id} and so on. Unknown names are left as typed. */
export function fillIn(value, vars) {
  if (typeof value === 'string') {
    return value.replace(/\{([a-z]+)\}/gi, (whole, name) => (vars[name] === undefined ? whole : String(vars[name])));
  }
  if (Array.isArray(value)) return value.map((v) => fillIn(v, vars));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillIn(v, vars)]));
  }
  return value;
}

/**
 * t('home.about.title') gives a text, t.list('about.mission.list') a list and
 * t.paragraphs('about.vision.text') the paragraphs of a long text.
 */
export function makeText(content) {
  const shared = sharedWords(content);
  const read = (key, vars) => fillIn(readField(content, key), { ...shared, ...vars });
  const t = (key, vars) => String(read(key, vars)).trim();
  t.list = (key, vars) => {
    const list = read(key, vars);
    return Array.isArray(list) ? list.filter(Boolean) : [];
  };
  t.paragraphs = (key, vars) => toParagraphs(t(key, vars));
  /** For words that are kept with an item, such as the pickup line of a product. */
  t.fill = (words) => String(fillIn(String(words ?? ''), shared)).trim();
  return t;
}

export function toParagraphs(text) {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
