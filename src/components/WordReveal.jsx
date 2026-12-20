import React from 'react';

/** Splits text into words, also where a full stop joins them: "INNOVATE.CONNECT." → two words. */
function toWords(text) {
  return text
    .split(/(\s+)/)
    .flatMap((part) => (part.trim() ? part.match(/.+?(?:\.(?=\p{L})|$)/gu) : [part]))
    .filter(Boolean);
}

/** Shows text one word after another. Long text speeds up, so it never takes much over a second. */
export default function WordReveal({ text, stepMs = 170 }) {
  const parts = toWords(text);
  const wordCount = parts.filter((p) => p.trim()).length;
  const step = Math.min(stepMs, 520 / wordCount);
  let shown = 0;

  return parts.map((part, i) => {
    if (!part.trim()) return part;
    const delay = Math.round(step * shown);
    shown += 1;
    return (
      <span key={i} className="word-reveal" style={{ '--word-delay': `${delay}ms` }}>
        {part}
      </span>
    );
  });
}
