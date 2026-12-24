import React from 'react';
import { Link } from 'react-router-dom';

/** A short message in place of a page that is not available. */
export default function PageMessage({ title, text, to = '/', button = 'Go to the Home page' }) {
  return (
    <div className="max-w-3xl mx-auto px-4 py-24 text-center">
      <h1 className="font-display font-bold text-3xl text-iete-950 mb-4">{title}</h1>
      {text && <p className="text-slate-600 mb-6">{text}</p>}
      <Link to={to} className="blk-btn inline-flex">{button}</Link>
    </div>
  );
}
