import React from 'react';
import { Check } from 'lucide-react';
import { Button } from './AdminUI';

const isLink = (value) => /^https?:\/\/\S+$/.test(value);

/**
 * What different places say about one student, side by side: only the details that are not the same,
 * and one button under each place. For uploaded sheets and for records that are here twice.
 *   people  [{ id, title, sub, button }], without a button where there is nothing to choose
 *   fields  [{ key, label, values }], one value for each of the people
 *   choice  the chosen id, when the buttons choose something ('' while nothing is chosen). Without it
 *           they do something at once.
 *   other   { label, onClick }, the answer that is none of these. It starts the line of buttons.
 */
export default function CompareCard({ name, rollNo, text, people, fields, choice, onChoose, other, disabled, children }) {
  const chooses = choice !== undefined;
  const look = (id) => (chooses && id === choice ? 'is-chosen' : undefined);
  return (
    <article className={`adm-compare${choice === '' ? ' is-open' : ''}`}>
      <div>
        <h4>{name} {rollNo && <span className="adm-muted">{rollNo}</span>}</h4>
        <p>{text}</p>
      </div>
      <div className="adm-compare-scroll">
        <table style={{ '--people': people.length }}>
          <thead>
            <tr>
              <td />
              {people.map((p) => (
                <th key={p.id} scope="col" className={look(p.id)}>{p.title}<small>{p.sub}</small></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => (
              <tr key={f.key}>
                <th scope="row">{f.label}</th>
                {f.values.map((value, i) => (
                  <td key={people[i].id} className={look(people[i].id)}>
                    {isLink(value) ? <a className="adm-link" href={value} target="_blank" rel="noopener noreferrer">Open</a> : <div>{value || '—'}</div>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>{other && <Button size="sm" disabled={disabled} onClick={other.onClick}>{other.label}</Button>}</td>
              {people.map((p) => (
                <td key={p.id} className={look(p.id)}>
                  {p.button && (
                    <Button
                      size="sm"
                      variant={chooses && p.id === choice ? 'primary' : 'secondary'}
                      icon={chooses && p.id === choice ? Check : undefined}
                      aria-pressed={chooses ? p.id === choice : undefined}
                      aria-label={`${p.button}: ${chooses ? name : p.title}`}
                      disabled={disabled}
                      onClick={() => onChoose(p.id)}
                    >
                      {p.button}
                    </Button>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {children}
    </article>
  );
}
