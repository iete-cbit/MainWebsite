import React from 'react';

const M = 10;
const SLOTS = Array.from({ length: M + 1 }, (_, i) => i);

const TONES = [
  { id: 'undissolve-navy', rgb: [5 / 255, 5 / 255, 58 / 255], scale: 0.065 },
  { id: 'undissolve-slate', rgb: [71 / 255, 85 / 255, 105 / 255], scale: 0.045 },
  { id: 'undissolve-blue', rgb: [3 / 255, 4 / 255, 210 / 255], scale: 0.065 },
  { id: 'undissolve-white', rgb: [1, 1, 1], scale: 0.065 },
];

function UndissolveFilter({ id, rgb, scale }) {
  const [r, g, b] = rgb.map((v) => v.toFixed(4));
  const baseTextMatrix = `0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 1 0 0`;
  const baseGradMatrix = '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0';

  return (
    <filter
      id={id}
      x="-12%"
      y="-22%"
      width="124%"
      height="144%"
      colorInterpolationFilters="sRGB"
      primitiveUnits="objectBoundingBox"
    >
      {/* Extract the glyph mask from the blue channel and tint to the brand color */}
      <feColorMatrix in="SourceGraphic" values={baseTextMatrix} result="basetext" />
      {/* High-frequency fractal noise for the granular dust scatter */}
      <feTurbulence type="fractalNoise" baseFrequency="1.73" result="noisemap" />
      {/* Extract the horizontal reveal ramp from the red channel */}
      <feColorMatrix in="SourceGraphic" values={baseGradMatrix} result="basegrad" />

      {Array.from({ length: M }, (_, idx) => {
        const i = idx + 1; // 1..M (0 stays completely transparent)
        const tableValues = SLOTS.map((j) => (i === j ? (i / M).toFixed(2) : '0')).join(' ');
        const displacement = ((scale * (M - i)) / M).toFixed(4);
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

/**
 * Shared hidden SVG filter defs for the character-by-character scroll "undissolve" effect.
 * Adapted from Ana Tudor's SVG/CSS scroll-reveal technique for light and dark brand tones.
 */
export default function ScrollRevealFilters() {
  return (
    <svg className="sr-svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        {TONES.map((tone) => (
          <UndissolveFilter key={tone.id} {...tone} />
        ))}
      </defs>
    </svg>
  );
}
