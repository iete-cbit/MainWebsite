import { DEFAULT_SITE_DETAILS } from '../data/siteDefaults.js';

const isColor = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

/** How well white words can be read on a colour. 4.5 and above is comfortable. */
export function contrastWithWhite(color) {
  if (!isColor(color)) return 0;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** Makes every blue of the website follow the two colours from Admin → Site details. */
export function applyBrandColors({ mainColor, darkColor }) {
  const root = document.documentElement;
  const main = isColor(mainColor) ? mainColor : DEFAULT_SITE_DETAILS.mainColor;
  const dark = isColor(darkColor) ? darkColor : DEFAULT_SITE_DETAILS.darkColor;
  const usual = [main, dark].join().toLowerCase() === `${DEFAULT_SITE_DETAILS.mainColor},${DEFAULT_SITE_DETAILS.darkColor}`;
  const mix = (a, percent, b) => `color-mix(in srgb, ${a} ${percent}%, ${b})`;
  const shades = {
    50: mix(main, 5, 'white'),
    100: mix(main, 11, 'white'),
    200: mix(main, 23, 'white'),
    300: mix(main, 40, 'white'),
    500: mix(main, 82, 'white'),
    600: main,
    700: mix(main, 80, 'black'),
    800: mix(main, 55, dark),
    900: mix(main, 25, dark),
    950: dark,
  };
  for (const [name, color] of Object.entries(shades)) {
    // The usual blues are already in base.css
    if (usual) root.style.removeProperty(`--color-iete-${name}`);
    else root.style.setProperty(`--color-iete-${name}`, color);
  }
  root.dataset.mainColor = main;
}
