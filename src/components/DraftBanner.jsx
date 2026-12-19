import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';

/** Shown only in an admin's browser while they have unpublished edits. */
export default function DraftBanner() {
  const { hasDraft, discardDraft } = useSiteData();
  const { pathname } = useLocation();
  if (!hasDraft || pathname.startsWith('/admin')) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl bg-iete-950 text-white rounded-2xl shadow-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
      <div className="flex items-center gap-2 flex-1">
        <Eye className="w-4 h-4 text-iete-300 shrink-0" />
        <span>
          <strong>Preview:</strong> you are seeing unpublished admin changes. Visitors still see the
          live version.
        </span>
      </div>
      <div className="flex gap-2 shrink-0">
        <button
          onClick={() => window.confirm('Throw away all unpublished changes?') && discardDraft()}
          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
        >
          Discard
        </button>
        <Link to="/admin" className="px-3 py-1.5 rounded-lg bg-white text-iete-700 font-bold hover:bg-iete-50">
          Review &amp; publish
        </Link>
      </div>
    </div>
  );
}
