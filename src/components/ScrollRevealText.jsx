import React, { useEffect, useRef } from 'react';
import { registerReveal, supportsSvgTextReveal } from '../utils/scrollRevealQueue';

const M = 10;

/**
 * Sequential scroll-driven reveal text (zero character wrapping, zero DOM duplication).
 *
 * Variants:
 *  - "undissolve"  : main section headings (#reveal-5)
 *  - "unblur-grow" : content / body paragraphs (#reveal-3)
 *  - "unblur-fade" : sub-headings, eyebrows & blue hyperlinks (#reveal-2)
 */
export default function ScrollRevealText(props) {
  // A text emptied in the admin panel leaves no gap on the page
  return props.children === '' || props.children == null ? null : <RevealText {...props} />;
}

function RevealText({
  as: Tag = 'p',
  variant = 'undissolve',
  tone = 'slate',
  className = '',
  children,
}) {
  const ref = useRef(null);
  const rawLen = typeof children === 'string' ? Math.max(children.length, 1) : 28;
  // Proportional & wide-tracked uppercase fonts are wider than monospace `1ch`,
  // so pad `--n` to ensure the final characters always finish revealing cleanly.
  const isWide =
    className.includes('uppercase') ||
    className.includes('tracking-') ||
    className.includes('kicker');
  const n = Math.ceil(rawLen * (isWide ? 1.55 : 1.2));
  const useSvg = supportsSvgTextReveal();

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return registerReveal(el, {
      kind: variant,
      size: rawLen,
      n,
      m: M,
    });
  }, [variant, rawLen, n]);

  return (
    <Tag
      ref={ref}
      className={`sr-text sr-${variant} sr-tone-${tone}${useSvg ? ' sr-svg-mode' : ' sr-fallback-mode'}${
        className ? ` ${className}` : ''
      }`}
      style={{ '--n': n, '--m': M, '--k': -(M + 1) }}
    >
      <span className="sr-text-span">{children}</span>
    </Tag>
  );
}
