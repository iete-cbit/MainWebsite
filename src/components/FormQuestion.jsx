import React from 'react';
import { Star } from 'lucide-react';
import { RATING_WORDS, STARS } from '../utils/feedback';

/** Five stars to choose from. Chosen stars that are not required can be taken away with a second tap. */
export function StarRating({ name, label, required, value, onChange, big }) {
  const chosen = Number(value) || 0;
  return (
    <fieldset className={`mp-stars${big ? ' is-big' : ''}`}>
      <legend className="mp-label">{label}{required ? ' *' : ''}</legend>
      <div className="mp-stars-row">
        {STARS.map((n) => (
          <label key={n} className={n <= chosen ? 'is-on' : ''} title={RATING_WORDS[n]}>
            <input
              type="radio"
              name={name}
              value={n}
              checked={chosen === n}
              required={required}
              aria-label={`${n} ${n === 1 ? 'star' : 'stars'}: ${RATING_WORDS[n]}`}
              onChange={() => onChange(String(n))}
              onClick={() => !required && chosen === n && onChange('')}
            />
            <Star aria-hidden="true" />
          </label>
        ))}
        <span className="mp-stars-word">{RATING_WORDS[chosen] || (big ? 'Tap a star' : '')}</span>
      </div>
    </fieldset>
  );
}

/** A few short choices next to each other, quicker on a phone than a dropdown. */
export function Choices({ name, label, required, options, value, onChange }) {
  return (
    <fieldset className="mp-choices">
      <legend className="mp-label">{label}{required ? ' *' : ''}</legend>
      <div>
        {options.map((o) => {
          const { value: key, label: text, disabled } = typeof o === 'string' ? { value: o, label: o } : o;
          return (
            <label key={key} className={`${value === key ? 'is-on' : ''}${disabled ? ' is-off' : ''}`}>
              <input
                type="radio"
                name={name}
                value={key}
                checked={value === key}
                required={required}
                disabled={disabled}
                onChange={() => onChange(key)}
                onClick={() => !required && value === key && onChange('')}
              />
              {text}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** One question of a form whose questions the admin wrote. quick: buttons instead of a short dropdown. */
export default function FormQuestion({ q, prefix, value, onChange, quick }) {
  const id = `${prefix}-${q.id}`;
  const label = `${q.label}${q.required ? ' *' : ''}`;
  const field = { id, required: q.required, className: 'mp-input', value: value ?? '', onChange: (e) => onChange(e.target.value) };
  if (q.type === 'rating') return <StarRating name={id} label={q.label} required={q.required} value={value} onChange={onChange} />;
  if (quick && q.type === 'select' && q.options.length <= 6) {
    return <Choices name={id} label={q.label} required={q.required} options={q.options} value={value ?? ''} onChange={onChange} />;
  }
  if (q.type === 'checkbox') {
    return (
      <label className="mp-eb-check">
        <input type="checkbox" required={q.required} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        <span>{label}</span>
      </label>
    );
  }
  return (
    <div>
      <label className="mp-label" htmlFor={id}>{label}</label>
      {q.type === 'textarea' ? (
        <textarea {...field} rows={quick ? 3 : 4} maxLength={1000} placeholder={q.placeholder} />
      ) : q.type === 'select' ? (
        <select {...field}>
          <option value="">Choose</option>
          {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <input {...field} type={q.type} step={q.type === 'number' ? 'any' : undefined} maxLength={300} placeholder={q.placeholder} />
      )}
    </div>
  );
}
