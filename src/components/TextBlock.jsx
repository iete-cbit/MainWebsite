import React from 'react';

/** Text from the admin panel. A text emptied there leaves no gap on the page. */
export default function TextBlock({ as: Tag = 'p', className, children }) {
  if (children === '' || children == null) return null;
  return <Tag className={className}>{children}</Tag>;
}
