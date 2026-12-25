import QRCode from 'qrcode';
import jsQR from 'jsqr';

/**
 * QR codes for posters, made in the browser: a large PNG, or an SVG that stays sharp at any size.
 * All measures are in modules (the small squares), so both files look the same.
 */

const QUIET = 4; // white edge that scanners need around the code
const LOGO_SHARE = 0.22;
const FONT = 'Arial, Helvetica, sans-serif';

/** The logo as a picture that may be copied into our own file, or null when its server does not allow that. */
export function loadLogo(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = 600 / Math.max(img.naturalWidth || 600, img.naturalHeight || 600);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((img.naturalWidth || 600) * scale);
      canvas.height = Math.round((img.naturalHeight || 600) * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        canvas.toDataURL();
        resolve(canvas);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Where everything goes. With a logo in the middle, the code carries more spare information. */
function plan(text, { logo, caption }) {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: logo ? 'H' : 'M' }).modules;
  const width = size + QUIET * 2;
  const words = String(caption || '').trim();
  const out = { size, data, width, height: width, words };
  if (words) {
    out.font = Math.min(width * 0.075, (size * 1.7) / words.length);
    out.height = width + width * 0.075;
    out.wordsY = width + width * 0.005;
  }
  if (logo) {
    const pad = Math.round(size * LOGO_SHARE) + 2;
    const box = pad % 2 === size % 2 ? pad : pad + 1; // the same number of squares on each side
    const scale = (box - 1.6) / Math.max(logo.width, logo.height);
    out.pad = { at: (width - box) / 2, size: box };
    out.logo = {
      w: logo.width * scale, h: logo.height * scale,
      x: (width - logo.width * scale) / 2, y: (width - logo.height * scale) / 2,
    };
  }
  return out;
}

/** Runs of dark squares: [x, y, length] */
function runs({ size, data }) {
  const out = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const from = x;
      while (x < size && data[y * size + x]) x += 1;
      if (x > from) out.push([from + QUIET, y + QUIET, x - from]);
    }
  }
  return out;
}

/** options: { logo, color, caption }. Every square is a whole number of pixels, so edges stay sharp. */
export function drawQr(text, options, minWidth = 2000) {
  const p = plan(text, options);
  const s = Math.ceil(minWidth / p.width);
  const canvas = document.createElement('canvas');
  canvas.width = p.width * s;
  canvas.height = Math.round(p.height * s);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = options.color;
  runs(p).forEach(([x, y, length]) => ctx.fillRect(x * s, y * s, length * s, s));
  if (p.words) {
    ctx.font = `bold ${p.font * s}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.words, canvas.width / 2, p.wordsY * s);
  }
  if (p.logo) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(p.pad.at * s, p.pad.at * s, p.pad.size * s, p.pad.size * s);
    ctx.drawImage(options.logo, p.logo.x * s, p.logo.y * s, p.logo.w * s, p.logo.h * s);
  }
  return canvas;
}

const escapeXml = (value) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function qrSvg(text, options) {
  const p = plan(text, options);
  const path = runs(p).map(([x, y, length]) => `M${x} ${y}h${length}v1h-${length}z`).join('');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${p.width} ${p.height}" width="1000" height="${Math.round((1000 * p.height) / p.width)}">`,
    `<rect width="${p.width}" height="${p.height}" fill="#ffffff"/>`,
    `<path d="${path}" fill="${options.color}" shape-rendering="crispEdges"/>`,
    p.words && `<text x="${p.width / 2}" y="${p.wordsY}" dy="0.35em" font-family="${FONT}" font-weight="bold" font-size="${p.font}" text-anchor="middle" fill="${options.color}">${escapeXml(p.words)}</text>`,
    p.logo && `<rect x="${p.pad.at}" y="${p.pad.at}" width="${p.pad.size}" height="${p.pad.size}" fill="#ffffff"/>`,
    p.logo && `<image x="${p.logo.x}" y="${p.logo.y}" width="${p.logo.w}" height="${p.logo.h}" xlink:href="${options.logo.toDataURL('image/png')}"/>`,
    '</svg>',
  ].filter(Boolean).join('\n');
}

/** Reads the finished picture back, the way a phone would. */
export function canBeScanned(canvas, text) {
  const small = document.createElement('canvas');
  small.width = 600;
  small.height = Math.round((600 * canvas.height) / canvas.width);
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const { data, width, height } = ctx.getImageData(0, 0, small.width, small.height);
  return jsQR(data, width, height)?.data === text;
}

export function saveFile(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
