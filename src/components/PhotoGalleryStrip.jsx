import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Expand } from 'lucide-react';

export default function PhotoGalleryStrip({ images = [], title = 'Gallery' }) {
  const [lightboxIdx, setLightboxIdx] = useState(null);

  const safeImages = Array.isArray(images) ? images.filter(Boolean) : [];

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight')
        setLightboxIdx((i) => (i + 1) % safeImages.length);
      if (e.key === 'ArrowLeft')
        setLightboxIdx((i) => (i - 1 + safeImages.length) % safeImages.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, safeImages.length]);

  if (safeImages.length === 0) return null;

  return (
    <>
      <div className="flex flex-wrap gap-2.5 pt-2">
        {safeImages.map((src, idx) => (
          <button
            type="button"
            key={`${src.slice(0, 24)}-${idx}`}
            onClick={() => setLightboxIdx(idx)}
            className="group relative w-24 h-16 sm:w-28 sm:h-20 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer shrink-0"
          >
            <img
              src={src}
              alt={`${title} photo ${idx + 1}`}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
              <Expand className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
            </span>
          </button>
        ))}
      </div>

      {lightboxIdx !== null &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setLightboxIdx(null)}
          >
            <div
              className="relative max-w-4xl w-full flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setLightboxIdx(null)}
                className="absolute -top-10 right-0 w-9 h-9 rounded-full bg-white/10 hover:bg-iete-600 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="relative w-full flex items-center justify-center">
                {safeImages.length > 1 && (
                  <button
                    onClick={() =>
                      setLightboxIdx((lightboxIdx - 1 + safeImages.length) % safeImages.length)
                    }
                    className="absolute left-2 sm:left-4 w-10 h-10 rounded-full bg-black/60 hover:bg-iete-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                <img
                  src={safeImages[lightboxIdx]}
                  alt={`${title} ${lightboxIdx + 1}`}
                  className="max-h-[78vh] max-w-full rounded-xl object-contain"
                />

                {safeImages.length > 1 && (
                  <button
                    onClick={() => setLightboxIdx((lightboxIdx + 1) % safeImages.length)}
                    className="absolute right-2 sm:right-4 w-10 h-10 rounded-full bg-black/60 hover:bg-iete-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </div>

              <div className="mt-3 text-xs text-slate-300 font-mono-tech">
                {title} · Photo {lightboxIdx + 1} of {safeImages.length}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
