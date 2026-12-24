import React, { useState } from 'react';
import { Images, Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { uploadPhoto } from '../../utils/imageFiles';
import { Button, FileButton, useMarkChanged } from './AdminUI';
import PhotoLibraryDialog from './PhotoLibrary';

/** One photo: upload it, pick one that is already on the website, or paste a link. */
export default function ImagePickerField({ label = 'Photo', value, onChange, required, note }) {
  const markChanged = useMarkChanged();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const set = (url) => {
    markChanged();
    setError('');
    onChange(url);
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      set(await uploadPhoto(file));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-wide adm-photo-field">
      <span className="adm-label">
        {label}
        {required && ' *'}
      </span>
      <div className="adm-photo-row">
        {value ? (
          <img src={value} alt="Chosen" className="adm-photo-thumb" />
        ) : (
          <span className="adm-photo-thumb is-empty">No photo</span>
        )}
        <div className="adm-photo-tools">
          <div className="adm-photo-btns">
            <FileButton icon={busy ? Loader2 : Upload} accept="image/*" disabled={busy} onChange={handleFile}>
              {busy ? 'Uploading...' : value ? 'Upload another' : 'Upload photo'}
            </FileButton>
            <Button icon={Images} onClick={() => setLibraryOpen(true)}>Choose from library</Button>
            <Button size="icon" icon={Link2} aria-expanded={linkOpen} aria-label="Paste a photo link" title="Paste a photo link" onClick={() => setLinkOpen((v) => !v)} />
            {value && (
              <Button size="icon" variant="danger" icon={Trash2} aria-label="Remove photo" title="Remove photo" onClick={() => set('')} />
            )}
          </div>
          {linkOpen && (
            <input
              type="text"
              className="adm-input"
              value={value || ''}
              onChange={(e) => set(e.target.value.trim())}
              placeholder="https://..."
              aria-label={`${label} link`}
            />
          )}
          {note && !error && <p className="adm-muted">{note}</p>}
          {error && <p className="adm-bad" role="alert">{error}</p>}
        </div>
      </div>
      {libraryOpen && <PhotoLibraryDialog onPick={([url]) => set(url)} onClose={() => setLibraryOpen(false)} />}
    </div>
  );
}
