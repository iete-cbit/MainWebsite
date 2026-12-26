/** Stores photos: in Supabase Storage when configured, otherwise in the key-value or file storage. */
import crypto from 'node:crypto';
import { httpError } from './http.js';
import { getJSON, setJSON, hasSupabase, uploadPublicImage } from './store.js';

const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export const LIBRARY_KEY = 'site:media';
const MAX_LIBRARY = 5000;

/** Many photos can upload at once, so changes to the list run one after another. */
let queue = Promise.resolve();
export function updateLibrary(change) {
  const run = queue.then(async () => setJSON(LIBRARY_KEY, change((await getJSON(LIBRARY_KEY)) || [])));
  queue = run.catch(() => {});
  return run;
}
const addToLibrary = (url) =>
  updateLibrary((list) =>
    [{ url, at: new Date().toISOString() }, ...list.filter((p) => p.url !== url)].slice(0, MAX_LIBRARY)
  );

/** Saves a `data:image/...` photo and adds it to the photo library. Returns { url, storage }. */
export async function saveImage(dataUrl) {
  const match = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match || !ALLOWED.includes(match[1])) throw httpError(400, 'Upload a JPG, PNG, WebP or GIF image.');
  const mimeType = match[1];
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) throw httpError(413, 'Image is larger than 3.5 MB. Please use a smaller photo.');
  const id = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);

  // Preferred: straight to Supabase Storage (public CDN)
  if (hasSupabase()) {
    const url = await uploadPublicImage({ id, mimeType, bytes });
    await addToLibrary(url);
    return { url, storage: 'supabase-storage' };
  }

  // Local dev or Upstash only
  await setJSON(`img:${id}`, { type: mimeType, data: match[2] });
  const url = `/api/image?id=${id}`;
  await addToLibrary(url);
  return { url, storage: 'inline' };
}
