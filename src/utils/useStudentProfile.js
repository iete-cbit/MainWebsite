import { useState, useEffect } from 'react';
import { api } from './api';

let cachedData = null;
let inFlight = null;

function fetchStudentMe(force = false) {
  if (!force && cachedData) return Promise.resolve(cachedData);
  if (!force && inFlight) return inFlight;
  inFlight = api('/api/member?action=me')
    .then((res) => {
      cachedData = res || { authed: false };
      return cachedData;
    })
    .catch(() => {
      cachedData = { authed: false };
      return cachedData;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function notifyStudentAuthChange() {
  cachedData = null;
  inFlight = null;
  window.dispatchEvent(new Event('iete-auth-change'));
}

/**
 * Shared hook returning the signed-in student's profile across Navbar, Footer,
 * and registration forms (deduplicates to a single `/api/member?action=me` request).
 */
export function useStudentProfile() {
  const [data, setData] = useState(() =>
    cachedData ? { ...cachedData, loading: false } : { authed: false, loading: true }
  );

  useEffect(() => {
    let active = true;
    const load = (force = false) => {
      fetchStudentMe(force).then((res) => {
        if (active) setData({ ...res, loading: false });
      });
    };
    load(false);
    const onChange = () => load(true);
    window.addEventListener('iete-auth-change', onChange);
    return () => {
      active = false;
      window.removeEventListener('iete-auth-change', onChange);
    };
  }, []);

  return data;
}
