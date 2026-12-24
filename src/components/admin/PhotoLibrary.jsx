import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { SECTION_LABELS } from '../../utils/cmsExport';
import { api } from '../../utils/api';
import { Button } from './AdminUI';

const PHOTO = /^(\/images\/[^\s"]+|\/api\/image\?id=[a-f0-9]{24}|https?:\/\/[^\s"]+\.(jpe?g|png|webp|gif)(\?[^\s"]*)?)$/i;

/** Every photo the website uses: address -> names of the places it is used in. */
export function photosInUse(siteData) {
  const used = new Map();
  const walk = (value, place) => {
    if (typeof value === 'string') {
      if (PHOTO.test(value)) used.set(value, (used.get(value) || new Set()).add(place));
    } else if (value && typeof value === 'object') Object.values(value).forEach((v) => walk(v, place));
  };
  for (const [section, value] of Object.entries(siteData)) walk(value, SECTION_LABELS[section] || section);
  return used;
}

/** Uploaded photos, newest first, followed by other photos the website uses. */
export function usePhotoLibrary() {
  const { siteData } = useSiteData();
  const [uploads, setUploads] = useState(null);
  const [error, setError] = useState('');
  const load = () =>
    api('/api/image?library=1')
      .then((d) => setUploads(d.photos))
      .catch((err) => {
        setUploads([]);
        setError(err.message);
      });
  useEffect(() => {
    load();
  }, []);

  const photos = useMemo(() => {
    const used = photosInUse(siteData);
    const list = (uploads || []).map((p) => ({ ...p, uploaded: true, places: [...(used.get(p.url) || [])] }));
    const known = new Set(list.map((p) => p.url));
    for (const [url, places] of used) if (!known.has(url)) list.push({ url, places: [...places] });
    return list;
  }, [siteData, uploads]);

  return { photos, loading: uploads === null, error, setUploads, reload: load };
}

/** Pick photos that are already on the website. onPick receives a list of addresses. */
export default function PhotoLibraryDialog({ multiple, onPick, onClose }) {
  const ref = useRef(null);
  const { photos, loading, error } = usePhotoLibrary();
  const [picked, setPicked] = useState([]);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  const choose = (url) => {
    if (!multiple) {
      onPick([url]);
      ref.current.close();
      return;
    }
    setPicked((list) => (list.includes(url) ? list.filter((u) => u !== url) : [...list, url]));
  };

  return (
    <dialog
      ref={ref}
      className="adm-dialog"
      aria-label="Photo library"
      onClose={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="adm-dialog-head">
        <h3>{multiple ? 'Choose photos' : 'Choose a photo'}</h3>
        <Button size="icon" icon={X} onClick={() => ref.current.close()} aria-label="Close" />
      </div>
      <div className="adm-dialog-body">
        {loading && <p className="adm-muted">Loading photos...</p>}
        {error && <p className="adm-bad">{error}</p>}
        {!loading && !photos.length && <p className="adm-muted">No photos yet. Upload one first.</p>}
        <div className="adm-lib">
          {photos.map((p) => (
            <button
              key={p.url}
              type="button"
              className={`adm-lib-photo${picked.includes(p.url) ? ' is-picked' : ''}`}
              aria-pressed={multiple ? picked.includes(p.url) : undefined}
              aria-label={p.places.length ? `Photo used in ${p.places.join(', ')}` : 'Photo not used yet'}
              onClick={() => choose(p.url)}
            >
              <img src={p.url} alt="" loading="lazy" />
              {picked.includes(p.url) && <Check aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
      {multiple && (
        <div className="adm-dialog-foot">
          <span className="adm-muted">{picked.length} chosen</span>
          <Button
            variant="primary"
            disabled={!picked.length}
            onClick={() => {
              onPick(picked);
              ref.current.close();
            }}
          >
            Add {picked.length === 1 ? 'photo' : 'photos'}
          </Button>
        </div>
      )}
    </dialog>
  );
}
