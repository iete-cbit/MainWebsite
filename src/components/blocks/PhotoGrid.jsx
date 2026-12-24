import React, { useState } from 'react';
import { PhotoLightbox } from '../PhotoGalleryStrip';
import { asPhotos } from '../../utils/photos';

/** Square photos in rows. Clicking one opens it full size. */
export default function PhotoGrid({ photos, title }) {
  const [open, setOpen] = useState(null);
  const list = asPhotos(photos);
  return (
    <>
      <div className="blk-photos">
        {list.map((photo, i) => (
          <button
            key={`${photo.image}-${i}`}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={photo.caption ? `Open photo: ${photo.caption}` : `Open photo ${i + 1} of ${list.length}`}
          >
            <img src={photo.image} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <PhotoLightbox images={list} index={open} onChange={setOpen} title={title} />
    </>
  );
}
