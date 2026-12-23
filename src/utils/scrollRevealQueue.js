/**
 * Per-Section Independent Priority Scroll-Reveal Engine
 *
 * Key design guarantees:
 *  1. ZERO cross-section blocking — every section animates the exact moment the
 *     user scrolls to it, even if a previous section is still animating above it.
 *  2. Trigger timing is measured against the section's actual revealed content
 *     (`minTop` of its reveal elements), NOT empty section padding.
 *  3. Within each section, priority order is always preserved with crisp overlap
 *     so there are no blank dead gaps:
 *       1. Main headings (`undissolve`)             — starts immediately (t = 0)
 *       2. Sub-headings / links (`unblur-fade`)
 *          AND images (`image`) in parallel         — starts at 55% of Wave 1
 *       3. Content / body paragraphs (`unblur-grow`)— starts at 50% of Wave 2
 *  4. Scrolling back up cleanly rolls the section back so scrolling down replays
 *     the animation every time.
 */

const entries = new Map(); // element -> entry
const activeBatch = new Set(); // all currently animating forward entries (across all visible sections)
const reversing = new Set(); // all currently reversing entries

let forwardRafId = null;
let reverseRafId = null;
let checkRafId = null;
let listenersAttached = false;
let reducedMotion = null;
let hasSvgFilterSupport = null;

// Viewport ratios measured against the section's first visible reveal element:
//   - Triggers at 88% of viewport height so the animation is visibly underway
//     right as the section enters the reader's eye line (never blank mid-screen).
//   - Rolls back at 97% so scrolling up resets cleanly for replay.
const TRIGGER_RATIO = 0.88;
const RESET_RATIO = 0.97;
const REVERSE_MS = 180;

// Start the next wave once the previous wave has reached this fraction (0..1)
// so precedence (1 → 2 → 3) is unmistakable without leaving dead blank pauses.
const WAVE_ADVANCE = {
  1: 0.55,
  2: 0.5,
};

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
  if (entry.kind === 'image') return 560;
  if (entry.kind === 'undissolve') {
    return Math.round(Math.min(620, Math.max(440, len * 12)));
  }
  if (entry.kind === 'unblur-grow') {
    // sqrt scaling: smooth on short lines, brisk per-char on heavy paragraphs
    return Math.round(Math.min(920, Math.max(500, Math.sqrt(len) * 40)));
  }
  // Sub-headings, eyebrows & blue hyperlinks (unblur-fade)
  return Math.round(Math.min(460, Math.max(340, len * 10)));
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

function startEntryForward(entry, now) {
  reversing.delete(entry);
  entry.state = 'animating';
  entry.eligible = false;
  entry.fwdStartProgress = entry.progress || 0;
  const remaining = Math.max(0.05, 1 - entry.fwdStartProgress);
  entry.fwdDuration = getDurationMs(entry) * remaining;
  entry.fwdStartTime = now;
  entry.el.classList.remove('sr-waiting', 'sr-done');
  entry.el.classList.add('sr-animating');
  activeBatch.add(entry);
}

/**
 * Groups all registered elements by their enclosing section/article and starts
 * the next eligible priority wave INSIDE each eligible section independently.
 * Because there is no global single-section lock, scrolling quickly into any
 * section triggers its animation right away.
 */
function pump(now = performance.now()) {
  if (checkReducedMotion()) {
    finishAllImmediately();
    return;
  }

  const sections = new Map();
  entries.forEach((entry) => {
    let list = sections.get(entry.section);
    if (!list) {
      list = [];
      sections.set(entry.section, list);
    }
    list.push(entry);
  });

  let startedAny = false;

  sections.forEach((sectionEntries) => {
    // Check waiting eligible items inside this section
    const waitingEligible = sectionEntries.filter(
      (e) => e.state === 'waiting' && e.eligible
    );
    if (waitingEligible.length === 0) return;

    const nextPriority = Math.min(...waitingEligible.map((e) => e.priority));

    // Only wait for an earlier wave in this SAME section until it passes WAVE_ADVANCE
    let blockedByEarlierWave = false;
    for (const e of sectionEntries) {
      if (e.priority < nextPriority && e.state === 'animating') {
        const gate = WAVE_ADVANCE[e.priority] ?? 0.6;
        if (e.progress < gate) {
          blockedByEarlierWave = true;
          break;
        }
      }
    }
    if (blockedByEarlierWave) return;

    for (const entry of waitingEligible) {
      if (entry.priority === nextPriority) {
        startEntryForward(entry, now);
        startedAny = true;
      }
    }
  });

  if (startedAny || activeBatch.size > 0) {
    ensureForwardLoop();
  }
}

function ensureForwardLoop() {
  if (forwardRafId !== null || activeBatch.size === 0) return;
  const tick = (now) => {
    let shouldPump = false;
    activeBatch.forEach((entry) => {
      if (!entries.has(entry.el)) {
        activeBatch.delete(entry);
        shouldPump = true;
        return;
      }
      const elapsed = now - entry.fwdStartTime;
      const t = Math.min(1, elapsed / entry.fwdDuration);
      const nextP = entry.fwdStartProgress + (1 - entry.fwdStartProgress) * t;
      setEntryProgress(entry, nextP);
      const gate = WAVE_ADVANCE[entry.priority] ?? 0.6;
      if (nextP >= gate) {
        shouldPump = true;
      }
      if (t >= 1) {
        markDone(entry);
        shouldPump = true;
      }
    });

    if (shouldPump) {
      pump(now);
    }

    if (activeBatch.size > 0) {
      forwardRafId = requestAnimationFrame(tick);
    } else {
      forwardRafId = null;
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

function measureSectionContentTop(sectionEntries, fallbackTop) {
  let minTop = Infinity;
  for (const entry of sectionEntries) {
    const r = entry.el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.top < minTop) minTop = r.top;
  }
  return minTop === Infinity ? fallbackTop : minTop;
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

    const contentTop = measureSectionContentTop(sectionEntries, sRect.top);

    // 1. Entire section already scrolled off the top → snap done
    if (sRect.bottom < -40) {
      sectionEntries.forEach((entry) => {
        if (entry.state !== 'done') {
          markDone(entry);
          needsPump = true;
        }
      });
      return;
    }

    // 2. Content is completely off-screen below → reset for replay
    if (contentTop >= vh + 24 && sRect.top >= vh) {
      sectionEntries.forEach((entry) => {
        if (entry.state !== 'waiting' || entry.eligible) {
          markWaiting(entry);
          needsPump = true;
        }
      });
      return;
    }

    // 3. Scroll-up rollback band — smoothly reverse the section when dropped below resetY
    if (!atBottom && contentTop > resetY) {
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

    // 4. Trigger band — mark all items in this section eligible immediately so
    //    this section plays its own 1 → 2 → 3 wave the moment it scrolls into view
    if (contentTop <= triggerY || sRect.top <= triggerY * 0.85 || atBottom) {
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

  if (needsPump) {
    pump();
  }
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
  window.addEventListener('load', scheduleEvaluate, { passive: true });
}

/**
 * Registers a DOM node for per-section, priority-ordered, reversible scroll reveal.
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
    fwdDuration: 440,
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
    const wasAnimating = activeBatch.has(entry);
    activeBatch.delete(entry);
    reversing.delete(entry);
    entries.delete(el);
    if (activeBatch.size === 0 && forwardRafId !== null) {
      cancelAnimationFrame(forwardRafId);
      forwardRafId = null;
    }
    if (reversing.size === 0 && reverseRafId !== null) {
      cancelAnimationFrame(reverseRafId);
      reverseRafId = null;
    }
    if (wasAnimating && entries.size > 0) {
      pump();
    }
  };
}
