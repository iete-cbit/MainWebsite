import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Search, Trash2, X } from 'lucide-react';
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

/** Above the title of a screen that was opened from a list. */
export function BackLink({ onClick, children }) {
  return (
    <button type="button" className="adm-back" onClick={onClick}>
      <ArrowLeft aria-hidden="true" /> {children}
    </button>
  );
}

/** items: [{ id, label, count, alert }]. alert: the count stands out when it is not 0. */
export function Tabs({ items, value, onChange, label }) {
  const strip = useRef(null);
  // Not all tabs fit on a phone: the chosen one moves into sight, also when a link opened it.
  // The numbers in the tabs and the font may come later and make them wider.
  const counts = items.map((t) => t.count).join();
  useEffect(() => {
    const showChosen = () => {
      const box = strip.current?.getBoundingClientRect();
      const tab = strip.current?.querySelector('.is-active')?.getBoundingClientRect();
      if (tab) strip.current.scrollLeft += tab.left - box.left - (box.width - tab.width) / 2;
    };
    showChosen();
    document.fonts?.ready.then(showChosen);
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

/**
 * The way through a piece of work, from left to right. items: [{ id, label, note, alert, icon }]
 * alert: something is to do there. icon: instead of the number, for a list that is not a step.
 */
export function Steps({ items, value, onChange }) {
  return (
    <ol className="adm-steps">
      {items.map((s, i) => (
        <li key={s.id}>
          <button type="button" className={cx('adm-step', s.id === value && 'is-active')} aria-current={s.id === value ? 'step' : undefined} onClick={() => onChange(s.id)}>
            <b aria-hidden="true">{s.icon ? <s.icon /> : i + 1}</b>
            <span>
              <strong>{s.label}</strong>
              <small className={s.alert ? 'is-alert' : ''}>{s.note}</small>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Only a search box. Lists have ListTools, which can sort and filter too. */
export function SearchBar({ value, onChange, placeholder }) {
  return (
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
  );
}

/** One thing to do: what it is on the left, its buttons on the right. Several in a card line up. */
export function Task({ title, badge, text, warnings = [], children }) {
  return (
    <div className="adm-do">
      <div className="adm-do-text">
        <h3>{title} {badge}</h3>
        <p>{text}</p>
        {warnings.filter(Boolean).map((w) => <p key={w} className="adm-warn">{w}</p>)}
      </div>
      <div className="adm-do-buttons">{children}</div>
    </div>
  );
}

const ListContext = createContext({});

/**
 * A list of short lines (PickRow), with "Select all" on top.
 * ids        every line that can be ticked. Without setPicked there is nothing to tick.
 * picked     a Set of the ticked ids
 * hasAction  the lines have a button for the one thing to do next to "Open"
 * badges     the status is only shown, so its column can be narrow
 * edits      every line has "Edit" as its action: on phones it shares a line with the last button
 */
export function PickList({ ids = [], picked, setPicked, hint, hasAction: withAction, badges, edits, className, children }) {
  const canPick = Boolean(setPicked);
  const hasAction = withAction || edits;
  return (
    <ListContext.Provider value={{ picked, setPicked, hasAction, columns: 4 + canPick + Boolean(hasAction) }}>
      <div className="adm-table-wrap">
        {canPick && (
          <div className="adm-pickall">
            <label className="adm-check">
              <input type="checkbox" checked={ids.length > 0 && ids.every((id) => picked.has(id))} onChange={(e) => setPicked(new Set(e.target.checked ? ids : []))} />
              Select all {ids.length}
            </label>
            {hint && <span className="adm-muted">{hint}</span>}
          </div>
        )}
        <table className={cx('adm-table adm-table--lean', !canPick && 'has-no-ticks', edits && 'is-edits', className)}>
          <colgroup>
            {canPick && <col className="adm-col-tick" />}
            <col />
            <col className="adm-col-info" />
            <col className={badges ? 'adm-col-badge' : 'adm-col-status--wide'} />
            {hasAction && <col className="adm-col-do" />}
            <col className="adm-col-open" />
          </colgroup>
          <tbody>{children}</tbody>
        </table>
      </div>
    </ListContext.Provider>
  );
}

/**
 * One line of a PickList: who or what it is, what matters now, the status, and "Open" for the rest.
 * name     for the labels of the buttons
 * action   the button for the one thing to do, when the list has one
 * open     whether `children`, everything else about it, is shown under the line
 * button   another last button instead of "Open"
 * drags    the line has a DragHandle in its title
 */
export function PickRow({ id, name, title, info, status, action, open, onOpen, button, drags, className, children }) {
  const { picked, setPicked, hasAction, columns } = useContext(ListContext);
  return (
    <>
      <tr className={cx('adm-row', className)} data-drag-row={drags ? '' : undefined}>
        {setPicked && (
          <td className="adm-cell-tick">
            <label className="adm-check">
              <input
                type="checkbox"
                checked={picked.has(id)}
                aria-label={`Select ${name}`}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(id);
                  else next.delete(id);
                  setPicked(next);
                }}
              />
            </label>
          </td>
        )}
        <td className="adm-cell-name">{title}</td>
        <td className="adm-cell-info">{info}</td>
        <td className="adm-cell-status">{status}</td>
        {hasAction && <td className="adm-cell-do">{action}</td>}
        <td className="adm-cell-open">{button || <OpenButton name={name} open={open} onClick={onOpen} />}</td>
      </tr>
      {open && (
        <tr className="adm-panel-row">
          <td colSpan={columns}>{children}</td>
        </tr>
      )}
    </>
  );
}

/** Shows and hides everything else about one line. */
export function OpenButton({ name, open, onClick }) {
  return (
    <Button size="sm" icon={open ? ChevronUp : ChevronDown} aria-expanded={Boolean(open)} aria-label={`${open ? 'Close' : 'Open'} ${name}`} onClick={onClick}>
      {open ? 'Close' : 'Open'}
    </Button>
  );
}

/** The top of what "Open" shows: who it is, how to reach them, and what can be done, with Delete at the end. */
export function OpenHead({ name, email, phone, busy, onDelete, children }) {
  return (
    <div className="adm-person-head">
      <div>
        <strong>{name}</strong>
        {(email || phone) && (
          <p>
            {email && <a className="adm-link" href={`mailto:${email}`}>{email}</a>}
            {phone && <a className="adm-link" href={`tel:${phone}`}>{phone}</a>}
          </p>
        )}
      </div>
      {(children || onDelete) && (
        <div className="adm-person-do">
          {children}
          {onDelete && <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={onDelete} aria-label={`Delete ${name}`}>Delete</Button>}
        </div>
      )}
    </div>
  );
}

/** Details in columns, each with its name above it. items: [[name, value, warning]] */
export function Facts({ items, children }) {
  return (
    <div className="adm-fields adm-fields--3 adm-facts">
      {items.map(([label, value, warning], i) => (
        <div key={`${i}-${label}`}>
          <div className="adm-muted">{label}</div>
          <strong className="adm-wrap">{value || '—'}</strong>
          {warning && <div className="adm-warn">{warning}</div>}
        </div>
      ))}
      {children}
    </div>
  );
}

/** One group of details with its name above it: fields as children, or `items` to look at (see Facts). */
export function Part({ title, note, items, children }) {
  return (
    <section className="adm-part">
      <h4>{title}</h4>
      {note && <p className="adm-muted">{note}</p>}
      {items ? <Facts items={items}>{children}</Facts> : <div className="adm-fields adm-fields--3">{children}</div>}
    </section>
  );
}

/** What can be done with the ticked lines. It stays in sight at the bottom. instead: a question in the place of the buttons */
export function PickBar({ count, onClear, instead, children }) {
  return (
    <div className="adm-pickbar" role="region" aria-label="For the selected ones">
      {instead || (
        <>
          <p><strong>{count} selected</strong> <Button size="sm" icon={X} onClick={onClear}>Clear</Button></p>
          <div className="adm-hub-bulk-btns">{children}</div>
        </>
      )}
    </div>
  );
}

/** Equal-width buttons for a list row, or a status and two buttons. */
export function Actions({ children }) {
  return <div className="adm-actions">{children}</div>;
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


/**
 * In a form: a detail that is typed on another screen, with what it says now and the way there. So
 * every detail is typed once.
 */
export function TypedElsewhere({ label, button, onOpen, children }) {
  return (
    <div className="adm-wide adm-elsewhere">
      <div>
        <span className="adm-label">{label}</span>
        <p>{children}</p>
      </div>
      {onOpen && <Button size="sm" onClick={onOpen}>{button}</Button>}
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
 * once, then takes the item out of the address so a refresh shows the list again. The "after" tab
 * keeps it there: see NextStepsForm.
 */
export function useOpenAtStart(place, setPlace, open) {
  useEffect(() => {
    if ((!place.item && !place.new) || place.view === 'after') return;
    open(place);
    setPlace({ tab: place.tab, ...(place.view && ['membership', 'merch', 'vault-ids'].includes(place.tab) ? { view: place.view } : {}) });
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
