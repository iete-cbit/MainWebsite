import React from 'react';
import { useSiteData } from '../context/SiteDataContext';

const M = 10;
const IMG_M = 8;
const SLOTS = Array.from({ length: M + 1 }, (_, i) => i);
const IMG_SLOTS = Array.from({ length: IMG_M + 1 }, (_, i) => i);

/** '#0304d2' -> [r, g, b] from 0 to 1 */
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const tonesFor = (main, dark) => [
  { key: 'navy', rgb: toRgb(dark), dissolveScale: 0.065, growScale: 0.09 },
  { key: 'slate', rgb: [71 / 255, 85 / 255, 105 / 255], dissolveScale: 0.045, growScale: 0.075 },
  { key: 'blue', rgb: toRgb(main), dissolveScale: 0.065, growScale: 0.09 },
  { key: 'white', rgb: [1, 1, 1], dissolveScale: 0.065, growScale: 0.09 },
];

const BASE_GRAD_MATRIX = '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0';
const VERT_DMAP_MATRIX = '0 0 0 0 0 0 0 0 0 0.5 0 0 0 0 0 0 1 0 0 0';

function baseTextMatrixFor(rgb) {
  const [r, g, b] = rgb.map((v) => v.toFixed(4));
  return `0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 1 0 0`;
}

/** #reveal-5: undissolve — used for main section headings */
function UndissolveTextFilter({ toneKey, rgb, dissolveScale }) {
  return (
    <filter
      id={`undissolve-${toneKey}`}
      x="-12%"
      y="-22%"
      width="124%"
      height="144%"
      colorInterpolationFilters="sRGB"
      primitiveUnits="objectBoundingBox"
    >
      <feColorMatrix in="SourceGraphic" values={baseTextMatrixFor(rgb)} result="basetext" />
      <feTurbulence type="fractalNoise" baseFrequency="1.73" result="noisemap" />
      <feColorMatrix in="SourceGraphic" values={BASE_GRAD_MATRIX} result="basegrad" />

      {Array.from({ length: M }, (_, idx) => {
        const i = idx + 1;
        const tableValues = SLOTS.map((j) => (i === j ? (i / M).toFixed(2) : '0')).join(' ');
        const displacement = ((dissolveScale * (M - i)) / M).toFixed(4);
        const isFirst = i === 1;

        return (
          <React.Fragment key={i}>
            <feComponentTransfer in="basegrad">
              <feFuncA type="discrete" tableValues={tableValues} />
            </feComponentTransfer>
            <feComposite in="basetext" operator="in" />
            <feDisplacementMap
              in2="noisemap"
              scale={displacement}
              xChannelSelector="R"
              yChannelSelector="G"
              result={isFirst ? `layer${i}` : undefined}
            />
            {!isFirst && (
              <feBlend in={`layer${i - 1}`} mode="normal" result={`layer${i}`} />
            )}
          </React.Fragment>
        );
      })}
    </filter>
  );
}

/** #reveal-3: unblur & grow — used for content paragraphs (matches user reference photo) */
function UnblurGrowFilter({ toneKey, rgb, growScale }) {
  return (
    <filter
      id={`unblur-grow-${toneKey}`}
      x="-14%"
      y="-18%"
      width="128%"
      height="136%"
      colorInterpolationFilters="sRGB"
      primitiveUnits="objectBoundingBox"
    >
      <feColorMatrix in="SourceGraphic" values={baseTextMatrixFor(rgb)} result="basetext" />
      <feColorMatrix in="SourceGraphic" values={VERT_DMAP_MATRIX} result="vertdmap" />
      <feComponentTransfer in="vertdmap" result="vertrect">
        <feFuncA type="discrete" tableValues="0 1 0" />
      </feComponentTransfer>
      <feColorMatrix in="SourceGraphic" values={BASE_GRAD_MATRIX} result="basegrad" />

      {Array.from({ length: M + 1 }, (_, i) => {
        const tableValues = SLOTS.map((j) => (i === j ? '1' : '0')).join(' ');
        const displacement = ((growScale * (M - i)) / M).toFixed(4);
        const dilateY = ((0.35 * i) / M).toFixed(4);
        const blurX = ((0.02 * (M - i)) / M).toFixed(4);
        const blurY = ((0.002 * (M - i)) / M).toFixed(4);
        const isFirst = i === 0;

        return (
          <React.Fragment key={i}>
            <feComponentTransfer in="basegrad" result={`cell${i}`}>
              <feFuncA type="discrete" tableValues={tableValues} />
            </feComponentTransfer>
            <feComposite in="basetext" operator="in" />
            <feDisplacementMap
              in2="vertdmap"
              scale={displacement}
              xChannelSelector="G"
              result="displace"
            />
            <feMorphology in="vertrect" operator="dilate" radius={`0 ${dilateY}`} />
            <feComposite in="displace" operator="in" />
            <feComposite in2={`cell${i}`} operator="in" />
            <feGaussianBlur
              stdDeviation={`${blurX} ${blurY}`}
              result={isFirst ? `layer${i}` : undefined}
            />
            {!isFirst && (
              <feBlend in={`layer${i - 1}`} mode="normal" result={`layer${i}`} />
            )}
          </React.Fragment>
        );
      })}
    </filter>
  );
}

/** #reveal-2: unblur & fade in — used for sub-headings & blue hyperlinks */
function UnblurFadeFilter({ toneKey, rgb }) {
  return (
    <filter
      id={`unblur-fade-${toneKey}`}
      x="-10%"
      y="-20%"
      width="120%"
      height="140%"
      colorInterpolationFilters="sRGB"
      primitiveUnits="objectBoundingBox"
    >
      <feColorMatrix in="SourceGraphic" values={baseTextMatrixFor(rgb)} result="basetext" />
      <feColorMatrix in="SourceGraphic" values={BASE_GRAD_MATRIX} result="basegrad" />

      {Array.from({ length: M - 1 }, (_, idx) => {
        const i = idx + 2; // 2..M (0..1 stay completely invisible)
        const tableValues = SLOTS.map((j) => (i === j ? (i / M).toFixed(2) : '0')).join(' ');
        const blur = ((0.01 * (M - i)) / M).toFixed(4);
        const isFirst = i === 2;

        return (
          <React.Fragment key={i}>
            <feComponentTransfer in="basegrad">
              <feFuncA type="discrete" tableValues={tableValues} />
            </feComponentTransfer>
            <feComposite in="basetext" operator="in" />
            <feGaussianBlur
              stdDeviation={`${blur} ${blur}`}
              result={isFirst ? `layer${i}` : undefined}
            />
            {!isFirst && (
              <feBlend in={`layer${i - 1}`} mode="normal" result={`layer${i}`} />
            )}
          </React.Fragment>
        );
      })}
    </filter>
  );
}

/**
 * Full-color image undissolve: operates directly on the masked alpha edge of
 * any photo so RGB colors stay vivid while pixels materialize out of noise dust.
 */
function UndissolveImageFilter() {
  return (
    <filter
      id="undissolve-image"
      x="-6%"
      y="-6%"
      width="112%"
      height="112%"
      colorInterpolationFilters="sRGB"
      primitiveUnits="objectBoundingBox"
    >
      <feTurbulence type="fractalNoise" baseFrequency="1.15" result="noisemap" />

      {Array.from({ length: IMG_M }, (_, idx) => {
        const i = idx + 1;
        const tableValues = IMG_SLOTS.map((j) => (i === j ? (i / IMG_M).toFixed(2) : '0')).join(' ');
        const displacement = ((0.075 * (IMG_M - i)) / IMG_M).toFixed(4);
        const isFirst = i === 1;

        return (
          <React.Fragment key={i}>
            <feComponentTransfer in="SourceGraphic">
              <feFuncA type="discrete" tableValues={tableValues} />
            </feComponentTransfer>
            <feDisplacementMap
              in2="noisemap"
              scale={displacement}
              xChannelSelector="R"
              yChannelSelector="G"
              result={isFirst ? `layer${i}` : undefined}
            />
            {!isFirst && (
              <feBlend in={`layer${i - 1}`} mode="normal" result={`layer${i}`} />
            )}
          </React.Fragment>
        );
      })}
    </filter>
  );
}

/**
 * Shared hidden SVG filter definitions for the site's sequential scroll reveals:
 *  - Main headings & images: undissolve
 *  - Content paragraphs:     unblur & grow
 *  - Sub-headings & links:   unblur & fade in
 */
export default function ScrollRevealFilters() {
  const { mainColor, darkColor } = useSiteData().siteData.siteDetails;
  const tones = tonesFor(mainColor, darkColor);
  return (
    <svg className="sr-svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        {tones.map((tone) => (
          <React.Fragment key={tone.key}>
            <UndissolveTextFilter
              toneKey={tone.key}
              rgb={tone.rgb}
              dissolveScale={tone.dissolveScale}
            />
            <UnblurGrowFilter
              toneKey={tone.key}
              rgb={tone.rgb}
              growScale={tone.growScale}
            />
            <UnblurFadeFilter toneKey={tone.key} rgb={tone.rgb} />
          </React.Fragment>
        ))}
        <UndissolveImageFilter />
      </defs>
    </svg>
  );
}
