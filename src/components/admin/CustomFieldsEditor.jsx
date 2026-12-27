import React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { CUSTOM_FIELD_TYPES } from '../../utils/dhyuthi';
import { RATING_TYPE } from '../../utils/feedback';
import { Button, Field, moved } from './AdminUI';

/** Adds, changes and reorders the fields of a form. `questions` is for whole questions, which need more room than an event's short labels. `ratings`: they may also be answered with stars. */
export default function CustomFieldsEditor({ questions = false, ratings = false, empty, fields = [], onChange }) {
  const word = questions ? 'question' : 'field';
  const update = (idx, patch) => onChange(fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  const add = () => onChange([...fields, { id: `cf_${Date.now()}`, label: '', type: ratings ? RATING_TYPE[0] : 'text', required: false, placeholder: '', optionsText: '' }]);
  return (
    <div className="adm-wide adm-cf-list">
      <div className="adm-cf-head">
        <span className="adm-label">{questions ? 'Questions' : 'Custom fields'} ({fields.length})</span>
        <Button size="sm" icon={Plus} disabled={fields.length >= 25} data-changes onClick={add}>
          Add {word}
        </Button>
      </div>
      {fields.length === 0 && <p className="adm-muted">{empty}</p>}
      {fields.map((cf, idx) => (
        <div key={cf.id || idx} className="adm-cf-card">
          <div className="adm-fields adm-fields--3">
            <Field
              wide={questions}
              label={questions ? 'Question' : 'Field label'}
              placeholder={questions ? 'e.g. Why do you want to join?' : 'e.g. Startup Pitch Deck URL'}
              maxLength={80}
              value={cf.label}
              onChange={(v) => update(idx, { label: v })}
            />
            <Field label="Input type" options={ratings ? [RATING_TYPE, ...CUSTOM_FIELD_TYPES] : CUSTOM_FIELD_TYPES} value={cf.type} onChange={(v) => update(idx, { type: v })} />
            {cf.type === 'select' ? (
              <Field
                label="Options (comma-separated)"
                placeholder="e.g. Beginner, Intermediate, Pro"
                value={cf.optionsText ?? (cf.options || []).join(', ')}
                // The text replaces the saved list, which would otherwise win when the form is read
                onChange={(v) => update(idx, { optionsText: v, options: undefined })}
              />
            ) : cf.type === 'rating' ? (
              <div className="adm-cf-placeholder-note">From 1 (poor) to 5 (excellent)</div>
            ) : cf.type === 'checkbox' ? (
              <div className="adm-cf-placeholder-note">Tick-box confirmation field</div>
            ) : (
              <Field
                label="Placeholder (optional)"
                placeholder="e.g. Paste Google Drive link"
                value={cf.placeholder || ''}
                onChange={(v) => update(idx, { placeholder: v })}
              />
            )}
          </div>
          <div className="adm-cf-actions">
            <label className="adm-check">
              <input type="checkbox" checked={Boolean(cf.required)} onChange={(e) => update(idx, { required: e.target.checked })} />
              Required
            </label>
            <div className="adm-cf-btns">
              <button type="button" className="adm-ann-move" disabled={idx === 0} data-changes onClick={() => onChange(moved(fields, idx, -1))} title="Move up" aria-label={`Move ${word} up`}>
                <ArrowUp aria-hidden="true" />
              </button>
              <button type="button" className="adm-ann-move" disabled={idx === fields.length - 1} data-changes onClick={() => onChange(moved(fields, idx, 1))} title="Move down" aria-label={`Move ${word} down`}>
                <ArrowDown aria-hidden="true" />
              </button>
              <Button size="icon" variant="danger" icon={Trash2} title={`Remove ${word}`} aria-label={`Remove ${word}`} data-changes onClick={() => onChange(fields.filter((_, i) => i !== idx))} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
