import React from 'react';
import SmartLink from './SmartLink';
import { toParagraphs } from '../utils/siteText';

/** **bold** and [words](link) inside a line. Everything else is shown exactly as typed. */
export function RichLine({ text }) {
  return String(text ?? '')
    .split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/)
    .map((part, i) => {
      if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      return link ? <SmartLink key={i} to={link[2]}>{link[1]}</SmartLink> : part;
    });
}

const isPoint = (line) => /^\s*[-•]\s+/.test(line);

/** Paragraphs, "- " lists, bold and links from a plain text box. */
export default function RichText({ text, className = 'rich' }) {
  const parts = [];
  for (const paragraph of toParagraphs(text)) {
    for (const line of paragraph.split('\n')) {
      const kind = isPoint(line) ? 'list' : 'text';
      const last = parts[parts.length - 1];
      if (last?.kind === kind && last.paragraph === paragraph) last.lines.push(line);
      else parts.push({ kind, paragraph, lines: [line] });
    }
  }
  if (!parts.length) return null;
  return (
    <div className={className}>
      {parts.map((part, i) =>
        part.kind === 'list' ? (
          <ul key={i}>
            {part.lines.map((line, n) => (
              <li key={n}><RichLine text={line.replace(/^\s*[-•]\s+/, '')} /></li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {part.lines.map((line, n) => (
              <React.Fragment key={n}>
                {n > 0 && <br />}
                <RichLine text={line} />
              </React.Fragment>
            ))}
          </p>
        )
      )}
    </div>
  );
}
