import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Images, Link2, Loader2, Upload, X } from 'lucide-react';
import { uploadPhotos } from '../../utils/imageFiles';
import { asPhoto } from '../../utils/photos';
import { Button, FileButton, useMarkChanged } from './AdminUI';
import PhotoLibraryDialog from './PhotoLibrary';

/**
 * Many photos in order. Drag a photo, or use its arrows, to move it.
 * With `captions` the list holds { image, caption }, otherwise plain addresses.
 */
export default function MultiImagePickerField({ label = 'Photos', images, onChange, captions, cover = !captions }) {
  const markChanged = useMarkChanged();
  const [progress, setProgress] = useState('');
  const [problems, setProblems] = useState([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [dragged, setDragged] = useState(null);
  const [dropping, setDropping] = useState(false);

  const list = Array.isArray(images) ? images : [];
  const set = (next) => {
    markChanged();
    onChange(next);
  };
  // `onChange` may be called after other edits, so new photos are added to the latest list
  const latest = React.useRef(list);
  latest.current = list;
  const add = (urls) => set([...latest.current, ...urls.map((url) => (captions ? { image: url, caption: '' } : url))]);

  const upload = async (files) => {
    const photos = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name));
    if (!photos.length) return;
    setProblems([]);
    const result = await uploadPhotos(photos, (done, total) => setProgress(`Uploading ${done} of ${total}...`));
    setProgress('');
    setProblems(result.problems);
    if (result.urls.length) add(result.urls);
  };

  const move = (from, to) => {
    if (to < 0 || to >= list.length || from === to) return;
    const next = [...list];
    const [photo] = next.splice(from, 1);
    next.splice(to, 0, photo);
    set(next);
  };

  const addLink = () => {
    if (!link.trim()) return;
    add([link.trim()]);
    setLink('');
  };

  return (
    <div
      className={`adm-wide adm-photos${dropping ? ' is-dropping' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setDropping(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDropping(false);
        upload(e.dataTransfer.files);
      }}
    >
      <span className="adm-label">
        {label} ({list.length})
      </span>
      <div className="adm-photo-btns">
        <FileButton
          icon={progress ? Loader2 : Upload}
          multiple
          accept="image/*"
          disabled={Boolean(progress)}
          onChange={(e) => {
            const files = [...e.target.files];
            e.target.value = '';
            upload(files);
          }}
        >
          {progress || 'Upload photos'}
        </FileButton>
        <Button icon={Images} onClick={() => setLibraryOpen(true)}>Choose from library</Button>
        <Button size="icon" icon={Link2} aria-expanded={linkOpen} aria-label="Paste a photo link" title="Paste a photo link" onClick={() => setLinkOpen((v) => !v)} />
      </div>
      {linkOpen && (
        <div className="adm-picker-row">
          <input
            type="text"
            className="adm-input"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              addLink();
            }}
            placeholder="https://..."
            aria-label="Photo link"
          />
          <Button onClick={addLink}>Add</Button>
        </div>
      )}
      {problems.map((text, i) => (
        <p key={i} className="adm-bad" role="alert">{text}</p>
      ))}

      {list.length === 0 ? (
        <p className="adm-photos-empty">Choose many photos at once, or drop them here.</p>
      ) : (
        <ol className="adm-photos-grid">
          {list.map((item, i) => {
            const { image, caption } = asPhoto(item);
            return (
              <li
                key={`${image.slice(-40)}-${i}`}
                className={dragged === i ? 'is-dragged' : undefined}
                onDragOver={(e) => dragged !== null && e.preventDefault()}
                onDrop={(e) => {
                  if (dragged === null) return;
                  e.preventDefault();
                  move(dragged, i);
                  setDragged(null);
                }}
              >
                <div
                  className="adm-photos-img"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    setDragged(i);
                  }}
                  onDragEnd={() => setDragged(null)}
                >
                  <img src={image} alt={caption || `Photo ${i + 1}`} loading="lazy" draggable="false" />
                  {cover && i === 0 && <span className="adm-photos-cover">Main photo</span>}
                  <button type="button" className="adm-photos-remove" aria-label={`Remove photo ${i + 1}`} title="Remove" onClick={() => set(list.filter((_, n) => n !== i))}>
                    <X aria-hidden="true" />
                  </button>
                  <span className="adm-photos-move">
                    <button type="button" disabled={i === 0} aria-label={`Move photo ${i + 1} earlier`} onClick={() => move(i, i - 1)}>
                      <ArrowLeft aria-hidden="true" />
                    </button>
                    <button type="button" disabled={i === list.length - 1} aria-label={`Move photo ${i + 1} later`} onClick={() => move(i, i + 1)}>
                      <ArrowRight aria-hidden="true" />
                    </button>
                  </span>
                </div>
                {captions && (
                  <input
                    type="text"
                    className="adm-input"
                    value={caption}
                    maxLength={200}
                    onChange={(e) => set(list.map((p, n) => (n === i ? { ...asPhoto(p), caption: e.target.value } : p)))}
                    placeholder="Caption (optional)"
                    aria-label={`Caption for photo ${i + 1}`}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {libraryOpen && <PhotoLibraryDialog multiple onPick={add} onClose={() => setLibraryOpen(false)} />}
    </div>
  );
}
