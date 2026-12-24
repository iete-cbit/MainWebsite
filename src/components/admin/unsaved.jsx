import { useEffect } from 'react';

/**
 * Remembers whether a form has changes that were not saved, so leaving it asks first.
 * Only one form is open at a time in the admin panel.
 */
let unsaved = false;

export const leaveOk = () => {
  if (unsaved && !window.confirm('You have changes that are not saved. Leave without saving?')) return false;
  unsaved = false;
  return true;
};

export function useUnsaved(changed) {
  useEffect(() => {
    unsaved = changed;
    if (!changed) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [changed]);
}
