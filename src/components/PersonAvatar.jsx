import React from 'react';

/** A person's photo, or their initials on a coloured square when they have none. */
export default function PersonAvatar({ person, size = 'w-11 h-11', words = 'text-sm' }) {
  if (person.photo) {
    return <img src={person.photo} alt="" loading="lazy" className={`${size} rounded-xl object-cover shrink-0`} />;
  }
  return (
    <div
      className={`${size} rounded-xl bg-gradient-to-br ${person.avatarColor} text-white font-display font-bold ${words} flex items-center justify-center shrink-0`}
    >
      {person.initials}
    </div>
  );
}
