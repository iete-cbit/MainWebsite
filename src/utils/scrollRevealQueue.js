/**
 * Section-Level Priority Scroll-Reveal Queue
 *
 * Triggering happens per `<section>` (or `<article>`), NOT per individual element's
 * bounding box — so even in multi-column side-by-side layouts where a tall body
 * paragraph starts higher than a vertically-centered heading, the entire section
 * becomes eligible at once and always plays in strict priority order:
 *
 *   1. Main headings (`undissolve`)
 *   2. Sub-headings / eyebrows / blue links (`unblur-fade`) AND images (`image`) — parallel
 *   3. Content / body paragraphs (`unblur-grow`)
 *
 * Scrolling back up rolls the section back smoothly (with hysteresis) so scrolling
 * down replays the exact 1 → 2 → 3 wave every time.
 */

const entries = new Map(); // element -> entry
const activeBatch = new Set(); // current parallel wave animating forward
const reversing = new Set(); // entries currently animating back to 0

let forwardRafId = null;
let reverseRafId = null;
let checkRafId = null;
let listenersAttached = false;
let reducedMotion = null;
let hasSvgFilterSupport = null;

// Hysteresis thresholds measured against the section's top edge (fraction of viewport height)
const TRIGGER_RATIO = 0.80; // trigger cleanly as the section enters the lower viewport
const RESET_RATIO = 0.92; // roll back once the section drops back near the bottom edge
const REVERSE_MS = 220;

function checkReducedMotion() {
  if (reducedMotion !== null) return reducedMotion;
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion = mq.matches;
  mq.addEventListener?.('change', (e) => {
    reducedMotion = e.matches;
    if (reducedMotion) finishAllImmediately();
  });
  return reducedMotion;
}

export function supportsSvgTextReveal() {
  if (hasSvgFilterSupport !== null) return hasSvgFilterSupport;
  if (typeof window === 'undefined' || !window.CSS?.supports) {
    hasSvgFilterSupport = false;
    return false;
  }
  hasSvgFilterSupport =
    window.CSS.supports('animation-range', 'entry 0% exit 0%') &&
    window.CSS.supports('background-blend-mode', 'lighten');
  return hasSvgFilterSupport;
}

function getPriority(kind) {
  if (kind === 'undissolve') return 1; // Main headings first
  if (kind === 'unblur-fade' || kind === 'image') return 2; // Sub-headings, links & images equal
  return 3; // Content paragraphs last
}

function getSectionKey(el) {
  return el.closest('article, section') || el.closest('main') || document.body;
}

function getDurationMs(entry) {
  const len = Math.max(1, entry.size || 1);
  if (entry.kind === 'image') return 520;
  if (entry.kind === 'undissolve') {
    return Math.round(Math.min(560, Math.max(300, len * 13)));
  }
  if (entry.kind === 'unblur-grow') {
    // sqrt scaling: smooth on short lines, brisk per-char on heavy paragraphs
    return Math.round(Math.min(1050, Math.max(400, Math.sqrt(len) * 46)));
  }
  // Sub-headings, eyebrows & blue hyperlinks (unblur-fade)
  return Math.round(Math.min(380, Math.max(200, len * 11)));
}

function setEntryProgress(entry, progress) {
  const p = Math.max(0, Math.min(1, progress));
  entry.progress = p;
  const { el, kind, n, m } = entry;
  if (kind === 'image') {
    el.style.setProperty('--p', p.toFixed(4));
    return;
  }
  const start = -(m + 1);
  const k = start + (n - start) * p;
  el.style.setProperty('--k', k.toFixed(2));
}

function markDone(entry) {
  activeBatch.delete(entry);
  reversing.delete(entry);
  entry.state = 'done';
  entry.eligible = false;
  setEntryProgress(entry, 1);
  entry.el.classList.remove('sr-waiting', 'sr-animating');
  entry.el.classList.add('sr-done');
}

function markWaiting(entry) {
  activeBatch.delete(entry);
  reversing.delete(entry);
  entry.state = 'waiting';
  entry.eligible = false;
  setEntryProgress(entry, 0);
  entry.el.classList.remove('sr-done', 'sr-animating');
  entry.el.classList.add('sr-waiting');
}

function startReverse(entry) {
  if (entry.state === 'waiting' || entry.state === 'reversing') return;
  activeBatch.delete(entry);
  entry.state = 'reversing';
  entry.eligible = false;
  entry.revStartProgress = entry.progress;
  entry.revStartTime = performance.now();
  entry.el.classList.remove('sr-done', 'sr-waiting');
  entry.el.classList.add('sr-animating');
  reversing.add(entry);
  ensureReverseLoop();
}

function ensureForwardLoop() {
  if (forwardRafId !== null || activeBatch.size === 0) return;
  const tick = (now) => {
    let anyFinished = false;
    activeBatch.forEach((entry) => {
      if (!entries.has(entry.el)) {
        activeBatch.delete(entry);
        anyFinished = true;
        return;
      }
      const elapsed = now - entry.fwdStartTime;
      const t = Math.min(1, elapsed / entry.fwdDuration);
      const nextP = entry.fwdStartProgress + (1 - entry.fwdStartProgress) * t;
      setEntryProgress(entry, nextP);
      if (t >= 1) {
        markDone(entry);
        anyFinished = true;
      }
    });

    if (activeBatch.size > 0) {
      forwardRafId = requestAnimationFrame(tick);
    } else {
      forwardRafId = null;
      if (anyFinished) pump();
    }
  };
  forwardRafId = requestAnimationFrame(tick);
}

function ensureReverseLoop() {
  if (reverseRafId !== null || reversing.size === 0) return;
  const tick = (now) => {
    reversing.forEach((entry) => {
      if (!entries.has(entry.el)) {
        reversing.delete(entry);
        return;
      }
      const elapsed = now - entry.revStartTime;
      const frac = Math.min(1, elapsed / REVERSE_MS);
      const nextP = entry.revStartProgress * (1 - frac);
      if (frac >= 1 || nextP <= 0.001) {
        markWaiting(entry);
      } else {
        setEntryProgress(entry, nextP);
      }
    });

    if (reversing.size > 0) {
      reverseRafId = requestAnimationFrame(tick);
    } else {
      reverseRafId = null;
    }
  };
  reverseRafId = requestAnimationFrame(tick);
}

function finishAllImmediately() {
  if (forwardRafId !== null) {
    cancelAnimationFrame(forwardRafId);
    forwardRafId = null;
  }
  if (reverseRafId !== null) {
    cancelAnimationFrame(reverseRafId);
    reverseRafId = null;
  }
  activeBatch.clear();
  reversing.clear();
  entries.forEach((entry) => {
    if (entry.state !== 'done') markDone(entry);
  });
}

function compareDomNodes(a, b) {
  if (a === b) return 0;
  const pos = a.compareDocumentPosition(b);
  if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
  if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
  return 0;
}

function evaluateViewport() {
  if (checkReducedMotion()) {
    finishAllImmediately();
    return;
  }

  const vh = window.innerHeight || 800;
  const triggerY = vh * TRIGGER_RATIO;
  const resetY = vh * RESET_RATIO;
  const scrollH = document.documentElement.scrollHeight || 0;
  const atBottom = vh + (window.scrollY || 0) >= scrollH - 40;

  // Group all registered elements by their enclosing section/article
  const sections = new Map();
  entries.forEach((entry) => {
    let list = sections.get(entry.section);
    if (!list) {
      list = [];
      sections.set(entry.section, list);
    }
    list.push(entry);
  });

  let needsPump = false;

  sections.forEach((sectionEntries, sectionEl) => {
    const sRect = sectionEl.getBoundingClientRect();
    if (sRect.width === 0 && sRect.height === 0) return;

    // 1. Entire section scrolled above top edge → snap all items in it done
    if (sRect.bottom < -40) {
      sectionEntries.forEach((entry) => {
        if (entry.state !== 'done') {
          markDone(entry);
          needsPump = true;
        }
      });
      return;
    }

    // 2. Entire section off-screen below bottom edge → reset all items for replay
    if (sRect.top >= vh + 10) {
      sectionEntries.forEach((entry) => {
        if (entry.state !== 'waiting' || entry.eligible) {
          markWaiting(entry);
          needsPump = true;
        }
      });
      return;
    }

    // 3. Scroll-up rollback band — reverse the whole section cleanly together
    if (!atBottom && sRect.top > resetY) {
      sectionEntries.forEach((entry) => {
        if (entry.state === 'done' || entry.state === 'animating') {
          startReverse(entry);
          needsPump = true;
        } else if (entry.state === 'waiting') {
          entry.eligible = false;
        }
      });
      return;
    }

    // 4. Trigger band — mark ALL items in this section eligible at the exact same instant
    //    so priority 1 (heading) ALWAYS beats priority 2 (subheading/image) and 3 (content),
    //    even in side-by-side multi-column layouts!
    if (sRect.top <= triggerY || atBottom) {
      sectionEntries.forEach((entry) => {
        if (entry.state === 'reversing') {
          reversing.delete(entry);
          entry.state = 'waiting';
          entry.eligible = true;
          needsPump = true;
        } else if (entry.state === 'waiting' && !entry.eligible) {
          entry.eligible = true;
          needsPump = true;
        }
      });
    }
  });

  if (needsPump || activeBatch.size === 0) pump();
}

function scheduleEvaluate() {
  if (checkRafId !== null) return;
  checkRafId = requestAnimationFrame(() => {
    checkRafId = null;
    evaluateViewport();
  });
}

function ensureListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;
  window.addEventListener('scroll', scheduleEvaluate, { passive: true });
  window.addEventListener('resize', scheduleEvaluate, { passive: true });
}

function pump() {
  if (checkReducedMotion()) {
    finishAllImmediately();
    return;
  }
  if (activeBatch.size > 0) return;

  const ready = [];
  entries.forEach((entry) => {
    if (entry.state === 'waiting' && entry.eligible) {
      ready.push(entry);
    }
  });

  if (ready.length === 0) return;

  // Pick the earliest section in DOM order that has waiting eligible items
  const sectionSet = new Set(ready.map((e) => e.section));
  const sections = Array.from(sectionSet).sort(compareDomNodes);
  const targetSection = sections[0];
  const sectionItems = ready.filter((e) => e.section === targetSection);

  // Within that section, run all items of the highest priority tier together:
  //   1 = Main headings (undissolve)
  //   2 = Sub-headings, blue links & images (equal, parallel)
  //   3 = Content paragraphs (unblur & grow)
  const minPriority = Math.min(...sectionItems.map((e) => e.priority));
  const batch = sectionItems.filter((e) => e.priority === minPriority);
  const now = performance.now();

  for (const entry of batch) {
    reversing.delete(entry);
    entry.state = 'animating';
    entry.fwdStartProgress = entry.progress || 0;
    const remaining = Math.max(0.05, 1 - entry.fwdStartProgress);
    entry.fwdDuration = getDurationMs(entry) * remaining;
    entry.fwdStartTime = now;
    entry.el.classList.remove('sr-waiting', 'sr-done');
    entry.el.classList.add('sr-animating');
    activeBatch.add(entry);
  }

  ensureForwardLoop();
}

/**
 * Registers a DOM node for section-level, priority-ordered, reversible scroll reveal.
 * Returns an unregister cleanup function.
 */
export function registerReveal(el, { kind = 'undissolve', size = 20, n = 24, m = 10 } = {}) {
  if (!el) return () => {};

  const entry = {
    el,
    kind,
    priority: getPriority(kind),
    section: getSectionKey(el),
    size,
    n,
    m,
    progress: 0,
    state: 'waiting',
    eligible: false,
    fwdStartProgress: 0,
    fwdStartTime: 0,
    fwdDuration: 400,
    revStartProgress: 0,
    revStartTime: 0,
  };

  if (checkReducedMotion() || typeof window === 'undefined') {
    markDone(entry);
    return () => {};
  }

  ensureListeners();
  entries.set(el, entry);
  markWaiting(entry);
  scheduleEvaluate();

  return () => {
    activeBatch.delete(entry);
    reversing.delete(entry);
    entries.delete(el);
    if (activeBatch.size === 0) {
      if (forwardRafId !== null) {
        cancelAnimationFrame(forwardRafId);
        forwardRafId = null;
      }
      pump();
    }
  };
}
