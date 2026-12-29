import React, { useState } from 'react';
import { readDraft, writeDraft } from '../../utils/draft';

const PLACE = 'meeting-guest-name';
export const NAME_NEEDED = 'Please type your name, so that the others know who you are.';

/** The name a guest typed, kept until the browser tab is closed. */
export function useGuestName() {
  const [name, setName] = useState(() => readDraft(PLACE).name || '');
  return [name, (next) => {
    setName(next);
    writeDraft(PLACE, { name: next });
  }];
}

/** For those who join with a link, without an account. */
export default function GuestName({ value, onChange }) {
  return (
    <label className="ivr-comment">
      Your name
      <input value={value} maxLength={60} autoComplete="name" placeholder="So that the others know who you are" onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
