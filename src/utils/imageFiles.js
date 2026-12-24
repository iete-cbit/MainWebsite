/** Gets photos from a computer or phone ready for the website: sensible size, right way up. */
import { api } from './api';

const MAX_BYTES = 3.2 * 1024 * 1024;
const bytesOf = (dataUrl) => (dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75;

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`${file.name} could not be read.`));
    reader.readAsDataURL(file);
  });
}

function loadImage(src, name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${name} is not a photo this browser can open. Save it as JPG or PNG and try again.`));
    img.src = src;
  });
}

function hasTransparency(ctx, width, height) {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/** Photos become JPEG; logos and drawings with a see-through background keep it. */
export async function prepareImage(file, maxSide = 1600) {
  const original = await readFile(file);
  // Moving GIFs would stop moving if they were drawn again
  if (file.type === 'image/gif' && bytesOf(original) <= MAX_BYTES) return original;

  const img = await loadImage(original, file.name);
  for (let side = maxSide; side >= 400; side = Math.round(side * 0.75)) {
    const width = img.naturalWidth || 1000; // drawings (SVG) may have no size of their own
    const height = img.naturalHeight || 1000;
    const scale = Math.min(1, side / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const keep = file.type !== 'image/jpeg' && hasTransparency(ctx, canvas.width, canvas.height);
    const ready = keep ? canvas.toDataURL('image/webp', 0.9) : canvas.toDataURL('image/jpeg', 0.84);
    if (bytesOf(ready) <= MAX_BYTES) return ready;
  }
  throw new Error(`${file.name} is too large. Please use a smaller photo.`);
}

export async function uploadPhoto(file) {
  const dataUrl = await prepareImage(file);
  const { url } = await api('/api/image', { method: 'POST', body: { dataUrl } });
  return url;
}

/**
 * Uploads many photos, three at a time, keeping their order. A photo that fails does not stop
 * the others. onProgress(done, total)
 */
export async function uploadPhotos(files, onProgress = () => {}) {
  const urls = new Array(files.length).fill('');
  const problems = [];
  let next = 0;
  let done = 0;
  onProgress(0, files.length);
  const worker = async () => {
    while (next < files.length) {
      const i = next;
      next += 1;
      try {
        urls[i] = await uploadPhoto(files[i]);
      } catch (err) {
        problems.push(err.message);
      }
      done += 1;
      onProgress(done, files.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
  return { urls: urls.filter(Boolean), problems };
}
