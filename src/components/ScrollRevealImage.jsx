import React, { useEffect, useRef } from 'react';
import { registerReveal, supportsSvgTextReveal } from '../utils/scrollRevealQueue';

/**
 * Sequential full-color "undissolve" reveal wrapper for images.
 * The inner mask-image sweeps the alpha edge while the outer SVG filter
 * scatters pixels along the dissolve front without altering image RGB colors.
 * Once finished (.sr-done), both filter and mask are removed for crisp rendering.
 */
export default function ScrollRevealImage({ className = '', children }) {
  const ref = useRef(null);
  const useSvg = supportsSvgTextReveal();

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return registerReveal(el, { kind: 'image', size: 1 });
  }, []);

  return (
    <div
      ref={ref}
      className={`sr-img${useSvg ? ' sr-img-svg' : ' sr-img-fallback'}${
        className ? ` ${className}` : ''
      }`}
      style={{ '--p': 0 }}
    >
      <div className="sr-img-mask">{children}</div>
    </div>
  );
}
