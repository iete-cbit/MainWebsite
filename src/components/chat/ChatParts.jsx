import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

const COLOURS = ['#0304d2', '#0f766e', '#7c3aed', '#b45309', '#be185d', '#0369a1', '#4d7c0f'];

/** Round photo, or initials on a colour that stays the same for the same name. */
export function Face({ name = '', photo, small }) {
  if (photo) return <img src={photo} alt="" className={`cht-face${small ? ' is-small' : ''}`} />;
  const words = name.split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 && words.at(-1)].filter(Boolean).map((w) => w[0].toUpperCase()).join('');
  const colour = COLOURS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLOURS.length];
  return (
    <span className={`cht-face${small ? ' is-small' : ''}`} style={{ backgroundColor: colour }} aria-hidden="true">
      {letters || '?'}
    </span>
  );
}

export function Switch({ label, note, checked, onChange, disabled }) {
  return (
    <label className={`cht-switch${disabled ? ' is-disabled' : ''}`}>
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function Popup({ title, onClose, children }) {
  const ref = useRef(null);
  const heading = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
    heading.current.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      className="cht-popup"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="cht-popup-in">
        <header>
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          <button type="button" className="cht-icon" onClick={() => ref.current.close()} aria-label="Close"><X /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export const Problem = ({ children }) => (children ? <p className="cht-problem" role="alert">{children}</p> : null);
