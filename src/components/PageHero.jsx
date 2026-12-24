import React from 'react';

/** Dark blue heading at the top of a page. Empty texts leave no gap. */
export default function PageHero({ eyebrow, title, text, image, children }) {
  return (
    <section className={`bg-iete-950 text-white py-20${image ? ' page-hero-photo' : ''}`}>
      {image && <img src={image} alt="" className="page-hero-image" />}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {eyebrow && (
          <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">{title}</h1>
        {text && <p className="text-slate-300 max-w-2xl text-base sm:text-lg leading-relaxed">{text}</p>}
        {children}
      </div>
    </section>
  );
}
