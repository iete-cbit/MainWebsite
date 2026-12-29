import React, { useRef } from 'react';
import { flushSync } from 'react-dom';
import { GripVertical } from 'lucide-react';
import { useMarkChanged } from './AdminUI';

/**
 * Lists whose order is changed by dragging, with a mouse, a finger or the arrow keys.
 * Every line of such a list has `data-drag-row` and holds one <DragHandle>.
 */

const START = 4; // px the pointer moves before a press becomes a drag
const EDGE = 100; // px from the top and bottom of the window where the page starts to scroll
const SPEED = 1; // px per ms, at the very edge
const GLIDE = 150; // ms a line needs to settle, the same as in admin.css

const rowsOf = (list) => [...list.children].filter((el) => el.hasAttribute('data-drag-row'));
const between = (value, low, high) => Math.max(low, Math.min(high, value));
let busy = false;

/**
 * Lets the pressed line follow the pointer while the others make room. `handlers()` gives
 * { onStart, onMove }: onStart runs before the lines are measured (to close an open one),
 * onMove(step) once the line is let go in another place.
 */
export function startDrag(down, handlers) {
  if (busy || down.button !== 0 || !down.isPrimary) return;
  const row = down.currentTarget.closest('[data-drag-row]');
  const list = row.parentElement;
  const pointer = { x: down.clientX, y: down.clientY };
  let drag = null;
  let frame = 0;
  let then = 0;

  const begin = () => {
    const before = row.getBoundingClientRect();
    const { onStart } = handlers();
    if (onStart) flushSync(onStart);
    const after = row.getBoundingClientRect();
    const rows = rowsOf(list);
    const boxes = rows.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left + window.scrollX, top: r.top + window.scrollY, width: r.width, height: r.height };
    });
    const from = rows.indexOf(row);
    drag = {
      rows,
      boxes,
      from,
      to: from,
      grid: boxes.some((b) => Math.abs(b.left - boxes[0].left) > 1),
      // The point of the page where the line is held
      x: down.clientX + after.left - before.left + window.scrollX,
      y: down.clientY + after.top - before.top + window.scrollY,
    };
    busy = true;
    row.setAttribute('data-dragging', '');
    document.documentElement.setAttribute('data-sorting', '');
    frame = requestAnimationFrame(follow);
  };

  /** How far each line is from its own place when the dragged one is at `to`. */
  const shifts = (to) => {
    const { boxes, from, grid } = drag;
    const order = boxes.map((_, i) => i).filter((i) => i !== from);
    order.splice(to, 0, from);
    const gap = boxes[1].top - boxes[0].top - boxes[0].height;
    let top = boxes[0].top;
    const out = [];
    order.forEach((i, place) => {
      out[i] = grid ? [boxes[place].left - boxes[i].left, boxes[place].top - boxes[i].top] : [0, top - boxes[i].top];
      top += boxes[i].height + gap;
    });
    return out;
  };

  const shift = (el, [x, y]) => {
    el.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
  };

  const place = () => {
    const { rows, boxes, from, grid } = drag;
    const mine = boxes[from];
    const last = boxes[boxes.length - 1];
    const right = Math.max(...boxes.map((b) => b.left + b.width));
    const x = grid ? between(pointer.x + window.scrollX - drag.x, boxes[0].left - mine.left, right - mine.left - mine.width) : 0;
    const y = between(pointer.y + window.scrollY - drag.y, boxes[0].top - mine.top, last.top + last.height - mine.top - mine.height);
    shift(row, [x, y]);

    const top = mine.top + y;
    const middle = (b) => b.top + b.height / 2;
    let to = from;
    if (grid) {
      const far = boxes.map((b) => Math.hypot(b.left - mine.left - x, b.top - top));
      to = far.indexOf(Math.min(...far));
    } else if (y < 0) {
      while (to > 0 && top < middle(boxes[to - 1])) to -= 1;
    } else {
      while (to < boxes.length - 1 && top + mine.height > middle(boxes[to + 1])) to += 1;
    }
    if (to === drag.to) return;
    drag.to = to;
    const all = shifts(to);
    rows.forEach((el, i) => i !== from && shift(el, all[i]));
  };

  /** Near the edge of the window the page scrolls along, as long as the list goes on there. */
  const follow = (now) => {
    if (!row.isConnected) return stop(false);
    const passed = then ? Math.min(now - then, 50) : 0;
    then = now;
    const { boxes } = drag;
    const last = boxes[boxes.length - 1];
    const listTop = boxes[0].top - window.scrollY;
    const listEnd = last.top + last.height - window.scrollY;
    const up = listTop < EDGE ? between((EDGE - pointer.y) / EDGE, 0, 1) : 0;
    const below = listEnd > window.innerHeight - 24 ? between((pointer.y - window.innerHeight + EDGE) / EDGE, 0, 1) : 0;
    if (up || below) {
      window.scrollTo({ top: window.scrollY + (below - up) * SPEED * passed, behavior: 'instant' });
      place();
    }
    frame = requestAnimationFrame(follow);
  };

  const clean = () => {
    drag.rows.forEach((el) => {
      el.style.transform = '';
    });
    row.removeAttribute('data-dragging');
    row.removeAttribute('data-dropping');
    document.documentElement.removeAttribute('data-sorting');
    busy = false;
  };

  const stop = (drop) => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('keydown', key, true);
    if (!drag) return;
    const step = drop ? drag.to - drag.from : 0;
    if (!row.isConnected) return clean();
    const all = shifts(drag.from + step);
    row.setAttribute('data-dropping', '');
    drag.rows.forEach((el, i) => shift(el, all[i]));
    setTimeout(() => {
      clean();
      if (step) flushSync(() => handlers().onMove(step));
    }, GLIDE);
  };

  const move = (e) => {
    if (e.pointerId !== down.pointerId) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (!drag) {
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < START) return;
      begin();
    }
    place();
  };
  const up = (e) => e.pointerId === down.pointerId && stop(true);
  const cancel = () => stop(false);
  const key = (e) => {
    if (e.key !== 'Escape' || !drag) return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
  window.addEventListener('keydown', key, true);
}

const STEPS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };

/**
 * onMove(step): how many places down (or up, when below 0) the line goes. onStart: see startDrag.
 * off: the list is sorted or filtered now, so a place in it says nothing about the real order.
 */
export function DragHandle({ name, index, count, off, onMove, onStart }) {
  const markChanged = useMarkChanged();
  const latest = useRef(null);
  latest.current = {
    onStart,
    onMove: (step) => {
      markChanged();
      onMove(step);
    },
  };
  const press = (e) => {
    const step = STEPS[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (busy || index + step < 0 || index + step >= count) return;
    const list = e.currentTarget.closest('[data-drag-row]').parentElement;
    flushSync(() => {
      onStart?.();
      latest.current.onMove(step);
    });
    rowsOf(list)[index + step]?.querySelector('.adm-drag')?.focus();
  };
  return (
    <button
      type="button"
      className="adm-drag"
      disabled={off || count < 2}
      title={off ? 'To move lines, press “Clear all” above the list first' : 'Drag to move (or press the arrow keys)'}
      aria-label={`Move ${name}, ${index + 1} of ${count}`}
      onPointerDown={(e) => startDrag(e, () => latest.current)}
      onKeyDown={press}
    >
      <GripVertical aria-hidden="true" />
    </button>
  );
}

/** Only the order, for things that are tabs on their page. items: [{ id, name }], onMove(id, step) */
export function OrderList({ items, onMove }) {
  return (
    <div className="adm-items">
      <p className="adm-muted">Drag a line up or down. The new order is saved at once.</p>
      <div className="adm-items">
        {items.map((item, i) => (
          <div key={item.id} className="adm-items-row" data-drag-row>
            <div className="adm-items-line">
              <DragHandle name={item.name} index={i} count={items.length} onMove={(step) => onMove(item.id, step)} />
              <strong className="adm-order-name">{item.name}</strong>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
