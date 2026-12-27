import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Search, Trash2, X } from 'lucide-react';
import { leaveOk, useUnsaved } from './unsaved';

/**
 * Building blocks shared by every admin screen, so buttons, forms and lists keep the
 * same size and position everywhere. Styles live in src/styles/admin.css.
 */

const cx = (...names) => names.filter(Boolean).join(' ');

/** variant: primary | secondary | success | wait | danger | danger-solid | glass | white */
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
    <label className={cx('adm-btn', `adm-btn--${variant}`, size && `adm-btn--${size}`, inputProps.disabled && 'is-disabled')}>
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

/** items: [{ id, label, count, alert }]. alert: the count stands out when it is not 0. */
export function Tabs({ items, value, onChange, label }) {
  const strip = useRef(null);
  // Not all tabs fit on a phone: the chosen one moves into sight, also when a link opened it.
  // The numbers in the tabs may come later and make them wider.
  const counts = items.map((t) => t.count).join();
  useEffect(() => {
    const box = strip.current.getBoundingClientRect();
    const tab = strip.current.querySelector('.is-active')?.getBoundingClientRect();
    if (tab) strip.current.scrollLeft += tab.left - box.left - (box.width - tab.width) / 2;
  }, [value, counts]);
  return (
    <div ref={strip} className="adm-tabs" role="group" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={t.id === value}
          onClick={() => onChange(t.id)}
          className={cx('adm-tab', t.id === value && 'is-active')}
        >
          {t.label}
          {t.count !== undefined && <span className={cx('adm-count', t.alert && t.count > 0 && 'is-alert')}>{t.count}</span>}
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

/** The tick box of one row. `picked` is a Set of ids. */
export function Tick({ id, picked, setPicked }) {
  return (
    <label className="adm-check mb-1.5">
      <input
        type="checkbox"
        checked={picked.has(id)}
        onChange={(e) => {
          const next = new Set(picked);
          if (e.target.checked) next.add(id);
          else next.delete(id);
          setPicked(next);
        }}
      />
      Select
    </label>
  );
}

/**
 * The bar above a list, for doing one thing with many rows: tick all of them on the left, buttons on
 * the right, and room below for a question. rows: everything that can be ticked, [{ id }]
 */
export function BulkBar({ rows, picked, setPicked, hint, children, panel }) {
  const count = rows.filter((r) => picked.has(r.id)).length;
  return (
    <div className="adm-card adm-hub-bulk">
      <div className="adm-iv-bulk">
        <label className="adm-check">
          <input
            type="checkbox"
            checked={rows.length > 0 && count === rows.length}
            onChange={(e) => setPicked(new Set(e.target.checked ? rows.map((r) => r.id) : []))}
          />
          Select all {rows.length}
        </label>
        <span className="adm-muted">{count ? `${count} selected` : hint}</span>
        <div className="adm-hub-bulk-btns">{children}</div>
      </div>
      {panel}
    </div>
  );
}

/**
 * Equal-width buttons for a list row. stack: one button per line on wider screens, two for those with
 * adm-half. A div with adm-actions-line inside keeps its buttons together on one line.
 */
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

/** Up and down arrows for the order of a list. onMove(-1) or onMove(1) */
export function MoveButtons({ name, index, count, onMove }) {
  return (
    <div className="adm-ann-order">
      <button type="button" className="adm-ann-move" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${name} up`} title="Move up">
        <ArrowUp aria-hidden="true" />
      </button>
      <button type="button" className="adm-ann-move" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${name} down`} title="Move down">
        <ArrowDown aria-hidden="true" />
      </button>
    </div>
  );
}

/** A copy of the list with one item moved by `step` places. */
export function moved(list, index, step) {
  const to = index + step;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item);
  return next;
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
  note,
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
      {note && <span className="adm-muted">{note}</span>}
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

/**
 * For links that lead straight to one item ("Add an event", a search result): calls open(place)
 * once, then takes the item out of the address so a refresh shows the list again.
 */
export function useOpenAtStart(place, setPlace, open) {
  useEffect(() => {
    if (!place.item && !place.new) return;
    open(place);
    setPlace({ tab: place.tab, ...(place.view && place.tab === 'membership' ? { view: place.view } : {}) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

const ChangedContext = createContext(() => {});

/**
 * For fields that are not plain inputs (such as photos), to tell their form that something changed.
 * A button that changes something at once can have data-changes instead.
 */
export const useMarkChanged = () => useContext(ChangedContext);

/**
 * Add / edit form used by all website content screens. Asks before closing with unsaved changes.
 * Without onCancel it is a settings form that is always open.
 */
export function EditorForm({ title, note, onSubmit, onCancel, onDelete, saveLabel = 'Save', children, after }) {
  const ref = useRef(null);
  const [changed, setChanged] = useState(false);
  const markChanged = useRef(() => setChanged(true)).current;
  useUnsaved(changed);
  // Edit can be pressed far down a list, so bring the form into view when it opens.
  useEffect(() => {
    if (onCancel) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const cancel = onCancel && (() => leaveOk() && onCancel());
  return (
    <ChangedContext.Provider value={markChanged}>
      <form
        ref={ref}
        onSubmit={onSubmit}
        onChange={markChanged}
        onClick={(e) => e.target.closest('[data-changes]') && markChanged()}
        className={cx('adm-card', cancel && 'adm-card--edit')}
      >
        <div className="adm-card-head">
          <h3>{title}</h3>
          {cancel && <Button size="icon" icon={X} onClick={cancel} aria-label="Close" title="Close" />}
        </div>
        {note && <p className="adm-head-text">{note}</p>}
        <div className="adm-fields">{children}</div>
        <FormActions onCancel={cancel}>
          {onDelete && (
            <Button variant="danger" icon={Trash2} onClick={onDelete}>
              Delete
            </Button>
          )}
          <Button type="submit" variant="primary" disabled={!cancel && !changed}>
            {saveLabel}
          </Button>
        </FormActions>
      </form>
      {after}
    </ChangedContext.Provider>
  );
}
