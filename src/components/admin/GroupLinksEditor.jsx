import React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, Field } from './AdminUI';

/**
 * Reusable editor for any number of custom-labeled post-registration links
 * (e.g. "Join www WhatsApp group", "Rulebook PDF", "Discord Server").
 */
export default function GroupLinksEditor({
  links = [],
  onChange,
  title = 'Group & resource links (buttons shown after registering)',
  addLabel = 'Add link',
  emptyText = 'No links added yet. Click “Add link” to add a WhatsApp group, Discord invite, rulebook, or any important link.',
  labelPlaceholder = 'e.g. Join www WhatsApp group',
  urlPlaceholder = 'https://chat.whatsapp.com/...',
}) {
  const list = Array.isArray(links) ? links : [];

  const add = () => {
    onChange([...list, { id: `gl_${Date.now()}_${list.length}`, label: '', url: '' }]);
  };

  const update = (idx, patch) => {
    onChange(list.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const move = (idx, delta) => {
    const next = [...list];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  const remove = (idx) => {
    onChange(list.filter((_, i) => i !== idx));
  };

  return (
    <div className="adm-wide adm-cf-list">
      <div className="adm-cf-head">
        <span className="adm-label">{title} ({list.length})</span>
        <Button size="sm" icon={Plus} disabled={list.length >= 12} data-changes onClick={add}>
          {addLabel}
        </Button>
      </div>

      {list.length === 0 && <p className="adm-muted">{emptyText}</p>}

      {list.map((item, idx) => (
        <div key={item.id || idx} className="adm-cf-card">
          <div className="adm-fields">
            <Field
              label="Button label"
              placeholder={labelPlaceholder}
              value={item.label || ''}
              onChange={(v) => update(idx, { label: v })}
            />
            <Field
              label="Link URL"
              type="url"
              placeholder={urlPlaceholder}
              value={item.url || ''}
              onChange={(v) => update(idx, { url: v })}
            />
          </div>
          <div className="adm-cf-actions">
            <span className="adm-muted">Button #{idx + 1}</span>
            <div className="adm-cf-btns">
              <button
                type="button"
                className="adm-ann-move"
                disabled={idx === 0}
                data-changes
                onClick={() => move(idx, -1)}
                title="Move up"
                aria-label="Move link up"
              >
                <ArrowUp aria-hidden="true" />
              </button>
              <button
                type="button"
                className="adm-ann-move"
                disabled={idx === list.length - 1}
                data-changes
                onClick={() => move(idx, 1)}
                title="Move down"
                aria-label="Move link down"
              >
                <ArrowDown aria-hidden="true" />
              </button>
              <Button
                size="icon"
                variant="danger"
                icon={Trash2}
                title="Remove link"
                data-changes
                aria-label="Remove link"
                onClick={() => remove(idx)}
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
