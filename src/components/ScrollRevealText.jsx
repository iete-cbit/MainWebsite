import React from 'react';

const M = 10;

/**
 * Renders text with the scroll-driven SVG "undissolve" reveal effect without wrapping
 * each character or duplicating text in the DOM. Falls back cleanly to static text on
 * browsers without CSS scroll-driven animations.
 */
export default function ScrollRevealText({
  as: Tag = 'p',
  tone = 'slate',
  className = '',
  children,
}) {
  const rawLen = typeof children === 'string' ? Math.max(children.length, 1) : 40;
  // Proportional & wide-tracked uppercase fonts are wider than monospace `1ch`,
  // so pad `--n` to guarantee the final characters always finish revealing cleanly.
  const isWide =
    className.includes('uppercase') ||
    className.includes('tracking-') ||
    className.includes('kicker');
  const n = Math.ceil(rawLen * (isWide ? 1.55 : 1.2));

  return (
    <Tag
      className={`sr-undissolve sr-undissolve--${tone}${className ? ` ${className}` : ''}`}
      style={{ '--n': n, '--m': M }}
    >
      <span className="sr-undissolve-span">{children}</span>
    </Tag>
  );
}
