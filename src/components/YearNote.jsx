import React from 'react';
import { CircleAlert } from 'lucide-react';
import { rollYearNote } from '../utils/studyYear';

/**
 * Under a year of study: says when it does not fit the roll number, with a button that corrects it.
 * It never stops anyone, because some students really are in another year. `hint` is added when it offers one.
 */
export default function YearNote({ onUse, hint, ...about }) {
  const note = rollYearNote(about);
  return (
    <div role="status">
      {note && (
        <div className="year-note">
          <CircleAlert aria-hidden="true" />
          <span>{note.text}{note.use && hint && ` ${hint}`}</span>
          {note.use && onUse && <button type="button" onClick={() => onUse(note.use)}>Use {note.use}</button>}
        </div>
      )}
    </div>
  );
}
