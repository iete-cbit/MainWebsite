import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { registerReveal, supportsSvgTextReveal } from '../utils/scrollRevealQueue';

const M = 10;

/**
 * Hyperlink wrapper using the same sequential "unblur & fade in" (#reveal-2)
 * animation as sub-headings, while keeping optional trailing icons crisp.
 */
export default function ScrollRevealLink(props) {
  return props.children === '' || props.children == null ? null : <RevealLink {...props} />;
}

function RevealLink({
  to,
  href,
  tone = 'blue',
  className = '',
  icon = null,
  children,
  ...props
}) {
  const ref = useRef(null);
  const rawLen = typeof children === 'string' ? Math.max(children.length, 1) : 18;
  const n = Math.ceil(rawLen * 1.25);
  const useSvg = supportsSvgTextReveal();

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return registerReveal(el, {
      kind: 'unblur-fade',
      size: rawLen,
      n,
      m: M,
    });
  }, [rawLen, n]);

  const cls = `sr-link sr-tone-${tone}${useSvg ? ' sr-link-svg' : ' sr-link-fallback'}${
    className ? ` ${className}` : ''
  }`;

  const content = (
    <>
      <span className="sr-link-text">
        <span className="sr-text-span">{children}</span>
      </span>
      {icon && <span className="sr-link-icon">{icon}</span>}
    </>
  );

  if (href) {
    return (
      <a
        ref={ref}
        href={href}
        className={cls}
        style={{ '--n': n, '--m': M, '--k': -(M + 1) }}
        {...props}
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      ref={ref}
      to={to}
      className={cls}
      style={{ '--n': n, '--m': M, '--k': -(M + 1) }}
      {...props}
    >
      {content}
    </Link>
  );
}
