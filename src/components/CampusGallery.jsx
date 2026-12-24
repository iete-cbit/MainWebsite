import React, { useEffect, useRef, useState } from 'react';
import { PhotoLightbox } from './PhotoGalleryStrip';
import { asPhotos } from '../utils/photos';

/**
 * Large photos on a strip that scrolls sideways, each at its own depth so they drift past
 * one another. Based on the idea of Paulina Hetman's "horizontal parallax gallery" on CodePen.
 *
 * Mouse wheel: moves the photos only while the cursor is on them. At either end the page
 * scrolls on as usual. Phones: swipe sideways. Click a photo to open it full size.
 *
 * Photos are black and white and show their colours under the cursor. Touch screens have no
 * cursor, so there the photo in the middle is the one in colour.
 */

// depth: below 0 is further away (moves slower), above 0 is closer (moves faster).
// drop: how far above or below the middle. size: how large it looks.
const LAYERS = [
  { depth: -0.18, drop: '-13%', size: 0.96 },
  { depth: 0.12, drop: '15%', size: 0.88 },
  { depth: -0.08, drop: '-9%', size: 1 },
  { depth: 0.15, drop: '12%', size: 0.86 },
  { depth: -0.22, drop: '-15%', size: 0.94 },
  { depth: 0.06, drop: '10%', size: 0.95 },
];

const END_PAUSE_MS = 250; // short stop at either end before the page takes over
const PAGE_SCROLL_MS = 320; // a pause this long ends a page scroll, so the photos can take the next one

/** Turns wheel movement over `ref` into sideways scrolling, with a soft glide. */
function useSidewaysWheel(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    let position = 0;
    let target = 0;
    let reachedEndAt = 0;
    let pageWheelAt = -Infinity;

    // Runs after onWheel: whatever the photos did not use is scrolling the page.
    const onPageWheel = (e) => {
      if (!e.defaultPrevented) pageWheelAt = e.timeStamp;
    };

    const glide = (now) => {
      const gap = target - position;
      if (Math.abs(gap) < 0.5) {
        el.scrollLeft = target;
        frame = 0;
        return;
      }
      position += gap * (1 - Math.exp(-Math.min(now - last, 50) / 90));
      last = now;
      el.scrollLeft = position;
      frame = requestAnimationFrame(glide);
    };

    const onWheel = (e) => {
      // Zooming and sideways movement on a trackpad stay as they are.
      if (e.ctrlKey || e.shiftKey || !e.cancelable || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      // The photos slid under the cursor during a page scroll: let that scroll finish.
      if (!frame && e.timeStamp - pageWheelAt < PAGE_SCROLL_MS) return;

      const max = el.scrollWidth - el.clientWidth;
      const box = el.getBoundingClientRect();
      const visible = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
      if (max < 1 || visible < box.height * 0.6) return;

      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? el.clientWidth : 1;
      const from = frame ? target : el.scrollLeft;
      const next = Math.min(max, Math.max(0, from + e.deltaY * unit));
      if (Math.abs(next - from) < 1) {
        if (frame || e.timeStamp - reachedEndAt < END_PAUSE_MS) e.preventDefault();
        return;
      }

      e.preventDefault();
      if (next === 0 || next === max) reachedEndAt = e.timeStamp;
      target = next;
      if (reduced.matches) {
        el.scrollLeft = next;
      } else if (!frame) {
        position = el.scrollLeft;
        last = performance.now();
        frame = requestAnimationFrame(glide);
      }
    };

    window.addEventListener('wheel', onPageWheel, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', onPageWheel);
      el.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(frame);
    };
  }, [ref]);
}

/** On touch screens: the number of the photo in the middle of the strip. With a mouse: null. */
function useMiddlePhoto(ref, photos) {
  const [middle, setMiddle] = useState(null);
  const list = photos.join('|');
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia('(hover: none)').matches) return undefined;
    const buttons = [...el.children];
    const observer = new IntersectionObserver(
      (entries) => {
        const entered = entries.find((entry) => entry.isIntersecting);
        if (entered) setMiddle(buttons.indexOf(entered.target));
      },
      { root: el, rootMargin: '0px -50% 0px -50%' } // a thin line down the middle
    );
    buttons.forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [ref, list]);
  return middle;
}

export default function CampusGallery({ images = [], title }) {
  const scroller = useRef(null);
  const [open, setOpen] = useState(null);
  const [ratios, setRatios] = useState({});
  const photos = asPhotos(images);
  useSidewaysWheel(scroller);
  const middle = useMiddlePhoto(scroller, photos.map((p) => p.image));

  // Photos are drawn as 16:9 until their real shape is known.
  const noteShape = (src, img) => {
    if (!img?.naturalWidth) return;
    const ratio = Math.min(1.9, Math.max(0.7, img.naturalWidth / img.naturalHeight));
    setRatios((prev) => (prev[src] === ratio ? prev : { ...prev, [src]: ratio }));
  };

  return (
    <>
      <div ref={scroller} className="cg" role="group" aria-label={title}>
        {photos.map(({ image: src, caption }, i) => {
          const { depth, drop, size } = LAYERS[i % LAYERS.length];
          return (
            <button
              key={`${src}-${i}`}
              type="button"
              className={`cg-photo${depth > 0 ? ' is-near' : ''}${i === middle ? ' is-middle' : ''}`}
              style={{ '--depth': depth, '--drop': drop, '--size': size, '--ratio': ratios[src] || 16 / 9 }}
              onClick={(e) => {
                // Not for the keyboard (detail 0): a clicked photo would stay in colour once closed.
                if (e.detail) e.currentTarget.blur();
                setOpen(i);
              }}
              aria-label={`Open photo ${i + 1} of ${photos.length}${caption ? `: ${caption}` : ''}`}
            >
              <img
                src={src}
                alt=""
                draggable="false"
                onLoad={(e) => noteShape(src, e.currentTarget)}
              />
            </button>
          );
        })}
      </div>
      <PhotoLightbox images={photos} index={open} onChange={setOpen} title={title} />
    </>
  );
}
