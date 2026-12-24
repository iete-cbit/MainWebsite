import React from 'react';
import { useSiteData } from '../../context/SiteDataContext';
import { pageSections } from '../../utils/siteLayout';
import Block from './Block';

/**
 * The sections of a page in the order chosen in Admin → Pages, without the hidden ones.
 * `parts` holds the page's own sections by id; added sections are drawn by Block.
 */
export default function PageSections({ page, parts }) {
  const { siteData } = useSiteData();
  return pageSections(siteData, page)
    .filter((s) => !s.hidden)
    .map((s) => <React.Fragment key={s.id}>{s.block ? <Block block={s.block} /> : parts[s.id]}</React.Fragment>);
}
