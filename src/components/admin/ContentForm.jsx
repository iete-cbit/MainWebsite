import React, { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { getAt, readField, setAt } from '../../utils/siteText';
import { EditorForm } from './AdminUI';
import { SchemaFields, findProblem, tidy } from './SchemaForm';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Edits one group of fields wherever each is stored: page texts under `prefix` ("home.about"),
 * and fields with `at` in that place of the content ("siteDetails.phone").
 * Without onClose it is a settings form that stays on the screen.
 */
export default function ContentForm(props) {
  const [round, setRound] = useState(0);
  return <Inner key={round} {...props} onSaved={props.onClose || (() => setRound(round + 1))} />;
}

function Inner({ title, prefix = '', section, onClose, onSaved, setPlace, alsoChange }) {
  const { siteData, updateSections } = useSiteData();
  const { fields } = section;
  const [before] = useState(() =>
    fields.reduce(
      (all, f) => setAt(all, f.key, f.at ? getAt(siteData, f.at) ?? f.value ?? '' : readField(siteData, `${prefix}.${f.key}`)),
      {}
    )
  );
  const [values, setValues] = useState(before);
  const [problem, setProblem] = useState('');
  const original = Object.fromEntries(fields.filter((f) => !f.at).map((f) => [f.key, f.value ?? '']));
  const isOriginal = Object.entries(original).every(([key, value]) => same(values[key], value));

  const save = (e) => {
    e.preventDefault();
    const clean = tidy(fields, values);
    const found = findProblem(fields, clean);
    if (found) return setProblem(found);

    const changes = {};
    const change = (key, fn) => {
      const earlier = changes[key];
      changes[key] = earlier ? (now) => fn(earlier(now)) : fn;
    };
    for (const f of fields) {
      const value = getAt(clean, f.key);
      if (same(value, getAt(before, f.key))) continue;
      if (f.at) {
        const [key, ...path] = f.at.split('.');
        change(key, (now) => (path.length ? setAt(now, path.join('.'), value) : value));
      } else {
        // Only texts that differ from the starting ones are stored
        change('siteText', (now) => {
          const { [`${prefix}.${f.key}`]: _, ...rest } = now;
          return same(value, f.value ?? '') ? rest : { ...rest, [`${prefix}.${f.key}`]: value };
        });
      }
    }
    if (Object.keys(changes).length) {
      Object.entries(alsoChange || {}).forEach(([key, fn]) => change(key, fn));
      updateSections(changes, title);
    }
    onSaved();
  };

  return (
    <EditorForm title={title} note={section.hint} onSubmit={save} onCancel={onClose}>
      <SchemaFields fields={fields} values={values} onChange={setValues} />
      {(section.manage || !isOriginal) && (
        <div className="adm-wide adm-links">
          {section.manage && (
            <button type="button" className="adm-link" onClick={() => setPlace(typeof section.manage[0] === 'string' ? { tab: section.manage[0] } : section.manage[0], true)}>
              {section.manage[1]} →
            </button>
          )}
          {!isOriginal && (
            <button type="button" className="adm-link" data-changes onClick={() => setValues((now) => ({ ...now, ...original }))}>
              <Undo2 aria-hidden="true" /> Put back the starting words
            </button>
          )}
        </div>
      )}
      {problem && <p className="adm-wide adm-problem" role="alert">{problem}</p>}
    </EditorForm>
  );
}
