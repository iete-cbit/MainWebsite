import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Search, Trash2, X } from 'lucide-react';

/**
 * Building blocks shared by every admin screen, so buttons, forms and lists keep the
 * same size and position everywhere. Styles live in src/styles/admin.css.
 */

const cx = (...names) => names.filter(Boolean).join(' ');

/** variant: primary | secondary | success | danger | danger-solid | glass | white */
export function Button({ variant = 'secondary', size, icon: Icon, spin, className, children, ...props }) {
  return (
    <button
      type="button"
      className={cx('adm-btn', `adm-btn--${variant}`, size && `adm-btn--${size}`, className)}
      {...props}
    >
      {Icon && <Icon className={spin ? 'animate-spin' : undefined} aria-hidden="true" />}
      {children}
    </button>
  );
}

/** Looks like a button, opens the file chooser. */
export function FileButton({ variant = 'secondary', size, icon: Icon, children, ...inputProps }) {
  return (
    <label className={cx('adm-btn', `adm-btn--${variant}`, size && `adm-btn--${size}`)}>
      {Icon && <Icon aria-hidden="true" />}
      {children}
      <input type="file" className="adm-file" {...inputProps} />
    </label>
  );
}

/** Page title on the left, buttons on the right. Put the main button last. */
export function PageHeader({ title, text, children }) {
  return (
    <div className="adm-head">
      <h2>{title}</h2>
      {children && <div className="adm-head-actions">{children}</div>}
      {text && <p className="adm-head-text">{text}</p>}
    </div>
  );
}

/** items: [{ id, label, count }] */
export function Tabs({ items, value, onChange, label }) {
  return (
    <div className="adm-tabs" role="group" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={t.id === value}
          onClick={() => onChange(t.id)}
          className={cx('adm-tab', t.id === value && 'is-active')}
        >
          {t.label}
          {t.count !== undefined && <span className="adm-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Search box, with room for one extra control on its right. */
export function SearchBar({ value, onChange, placeholder, children }) {
  return (
    <div className={cx('adm-filter', children && 'has-extra')}>
      <div className="adm-search">
        <Search aria-hidden="true" />
        <input
          className="adm-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
        />
      </div>
      {children}
    </div>
  );
}

/** Equal-width buttons for a list row. stack: one button per line on wider screens. */
export function Actions({ stack, children }) {
  return <div className={cx('adm-actions', stack && 'adm-actions--stack')}>{children}</div>;
}

export function EditDelete({ name, onEdit, onDelete }) {
  return (
    <Actions>
      <Button size="sm" icon={Pencil} onClick={onEdit} aria-label={`Edit ${name}`}>
        Edit
      </Button>
      <Button size="sm" variant="danger" icon={Trash2} onClick={onDelete} aria-label={`Delete ${name}`}>
        Delete
      </Button>
    </Actions>
  );
}

/** tone: ok | wait | bad | info | new */
export function Badge({ tone, icon: Icon, children }) {
  return (
    <span className={cx('adm-badge', tone && `adm-badge--${tone}`)}>
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </span>
  );
}

const CUSTOM_SENTINEL = '__adm_custom__';

/** Labelled text box, text area (rows) or dropdown (options). onChange receives the new value. */
export function Field({
  label,
  wide,
  rows,
  options,
  value,
  onChange,
  allowCustom = false,
  customLabel = 'Choose another…',
  customPlaceholder = 'Enter custom value',
  children,
  ...props
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const customRef = useRef(null);

  const normalizedOptions = options
    ? options.map((o) => (Array.isArray(o) ? o : [o, o]))
    : [];
  const optionValues = new Set(normalizedOptions.map(([val]) => String(val)));
  const strVal = value ?? '';
  const hasUnlistedValue =
    allowCustom && strVal !== '' && !optionValues.has(String(strVal));
  const showCustomInput = allowCustom && (customOpen || hasUnlistedValue);

  useEffect(() => {
    if (customOpen) {
      customRef.current?.focus();
    }
  }, [customOpen]);

  const shared = {
    className: 'adm-input',
    value: strVal,
    onChange: (e) => onChange(e.target.value),
    ...props,
  };

  let control = children;
  if (!control && options) {
    if (allowCustom) {
      const selectValue = showCustomInput ? CUSTOM_SENTINEL : strVal;
      control = (
        <div className="adm-field-stack">
          <select
            className="adm-input"
            value={selectValue}
            disabled={props.disabled}
            required={props.required && !showCustomInput}
            onChange={(e) => {
              const next = e.target.value;
              if (next === CUSTOM_SENTINEL) {
                setCustomOpen(true);
                if (optionValues.has(String(strVal))) {
                  onChange('');
                }
              } else {
                setCustomOpen(false);
                onChange(next);
              }
            }}
          >
            {normalizedOptions.map(([val, text]) => (
              <option key={String(val)} value={val}>
                {text}
              </option>
            ))}
            <option value={CUSTOM_SENTINEL}>{customLabel}</option>
          </select>
          {showCustomInput && (
            <input
              ref={customRef}
              type="text"
              className="adm-input adm-field-custom"
              value={strVal}
              disabled={props.disabled}
              required={props.required}
              placeholder={customPlaceholder}
              aria-label={`${label} (custom)`}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </div>
      );
    } else {
      control = (
        <select {...shared}>
          {normalizedOptions.map(([val, text]) => (
            <option key={String(val)} value={val}>
              {text}
            </option>
          ))}
        </select>
      );
    }
  } else if (!control) {
    control = rows ? <textarea rows={rows} {...shared} /> : <input type="text" {...shared} />;
  }
  return (
    <label className={cx('adm-field', wide && 'adm-wide')}>
      <span className="adm-label">
        {label}
        {props.required && ' *'}
      </span>
      {control}
    </label>
  );
}

/** Cancel on the left, the saving button on the far right. */
export function FormActions({ onCancel, cancelLabel = 'Cancel', children }) {
  return (
    <div className="adm-form-actions">
      {onCancel && <Button onClick={onCancel}>{cancelLabel}</Button>}
      {children}
    </div>
  );
}

/** Add / edit form used by all website content screens. */
export function EditorForm({ title, onSubmit, onCancel, onDelete, saveLabel = 'Save', children }) {
  const ref = useRef(null);
  // Edit can be pressed far down a list, so bring the form into view when it opens.
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  return (
    <form ref={ref} onSubmit={onSubmit} className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>{title}</h3>
        <Button size="icon" icon={X} onClick={onCancel} aria-label="Close" title="Close" />
      </div>
      <div className="adm-fields">{children}</div>
      <FormActions onCancel={onCancel}>
        {onDelete && (
          <Button variant="danger" icon={Trash2} onClick={onDelete}>
            Delete
          </Button>
        )}
        <Button type="submit" variant="primary">
          {saveLabel}
        </Button>
      </FormActions>
    </form>
  );
}
