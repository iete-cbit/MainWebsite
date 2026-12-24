import React from 'react';
import { Link } from 'react-router-dom';
import { isWebLink, safeLink } from '../utils/links';

/** Opens a page of this website in place, and other websites in a new tab. */
export default function SmartLink({ to, children, ...props }) {
  const link = safeLink(to);
  if (link.startsWith('/')) return <Link to={link} {...props}>{children}</Link>;
  if (!link) return <span {...props}>{children}</span>;
  const newTab = isWebLink(link) ? { target: '_blank', rel: 'noreferrer' } : {};
  return <a href={link} {...newTab} {...props}>{children}</a>;
}
