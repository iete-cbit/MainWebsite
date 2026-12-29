import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Field, moved } from './AdminUI';
import { DragHandle } from './DragOrder';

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
        <div key={item.id || idx} className="adm-cf-card" data-drag-row>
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
            <DragHandle name={item.label || `button ${idx + 1}`} index={idx} count={list.length} onMove={(step) => onChange(moved(list, idx, step))} />
            <span className="adm-muted">Button #{idx + 1}</span>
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
      ))}
    </div>
  );
}
