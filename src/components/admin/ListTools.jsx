import React, { useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, SlidersHorizontal, X } from 'lucide-react';
import { differs, filterWords, isSet, isShown, optionsOf, sortRows, waysOf } from '../../utils/arrange';
import { Button } from './AdminUI';

/**
 * Searching, sorting and filtering, the same above every list of the admin panel. It only changes what the
 * admin sees now: nothing is saved, and the order on the website stays as it is.
 *
 *   const arrange = useArrange();
 *   const tools = arrange({ rows, fields });       // rows in their usual order; fields: see utils/arrange.js
 *   <ListTools tools={tools} placeholder="…" />    // and then a list of tools.rows
 *
 * <Arranged> does all three for a list whose other parts do not need to know.
 */

const AS_USUAL = { sort: '', turned: false, filters: {} };

/**
 * start     filters that are on from the beginning: { fieldId: value }
 * onFilter  other lines are shown now, so nobody should stay ticked
 */
export function useArrange({ start, onFilter } = {}) {
  const [search, setSearch] = useState('');
  const [views, setViews] = useState({});
  const viewOf = (id) => views[id] || { ...AS_USUAL, filters: start || {} };

  /** id: lists with other details on one screen each keep their own order and filters. The search is one for all. */
  const arrange = ({ id = '', rows, fields, searchOf }) => {
    const view = viewOf(id);
    const change = (patch) => setViews((all) => ({ ...all, [id]: { ...view, ...patch } }));
    const filterBy = (filters) => {
      change({ filters });
      onFilter?.();
    };
    const look = { fields, filters: view.filters, search, searchOf };
    const shown = rows.filter((r) => isShown(r, look));
    const field = fields.find((f) => f.id === view.sort);
    const active = fields.filter((f) => isSet(view.filters[f.id]));
    return {
      ...view,
      search,
      setSearch,
      fields,
      all: rows,
      rows: field ? sortRows(shown, field, view.turned) : shown,
      field,
      active,
      isArranged: Boolean(field || active.length || search.trim()),
      /** Whether a row of another list would be shown with the same search and filters. */
      has: (r) => isShown(r, look),
      /** The lines there would be without this filter. */
      without: (f) => rows.filter((r) => isShown(r, look, f.id)),
      sortBy: (sort) => change({ sort, turned: false }),
      turn: () => change({ turned: !view.turned }),
      setFilter: (f, value) => filterBy({ ...view.filters, [f.id]: value }),
      clear: () => {
        setSearch('');
        change(AS_USUAL);
        onFilter?.();
      },
    };
  };
  /** The value of one filter, before the list is there. */
  arrange.filter = (fieldId, id = '') => viewOf(id).filters[fieldId] || '';
  return arrange;
}

/** The choices of one detail, with how many lines each of them would show. */
function ChoiceFilter({ tools, field, label, all = 'All', every }) {
  const value = tools.filters[field.id] || '';
  const counts = new Map(optionsOf(field, tools.without(field), value).map((o) => [o.value, o.count]));
  return (
    <select className="adm-input" aria-label={label} value={value} onChange={(e) => tools.setFilter(field, e.target.value)}>
      <option value="">{all} ({tools.without(field).length})</option>
      {optionsOf(field, tools.all, value, every).map((o) => <option key={o.value} value={o.value}>{o.words} ({counts.get(o.value) || 0})</option>)}
    </select>
  );
}

/** From and to, both optional. */
function RangeFilter({ tools, field }) {
  const value = tools.filters[field.id] || {};
  const input = (end, words) => (
    <input
      className="adm-input"
      type={field.kind}
      placeholder={field.kind === 'number' ? 'Any' : undefined}
      aria-label={`${field.label}: ${words}`}
      value={value[end] || ''}
      onChange={(e) => tools.setFilter(field, { ...value, [end]: e.target.value })}
    />
  );
  return <div className="adm-tools-range">{input('from', 'from')}<span>to</span>{input('to', 'to')}</div>;
}

/**
 * main   the detail that is asked for most: its filter is always in sight. { id, all: 'All events', label,
 *        every: also the choices that nobody has now }
 * usual  what the order is called when nothing is chosen
 * note   said while the list is arranged
 */
export function ListTools({ tools, placeholder = 'Search this list', main, usual = 'Usual order', note }) {
  const [open, setOpen] = useState(false);
  const { all, fields, filters, field, active } = tools;
  // One line needs no tools, but whoever searches must be able to stop
  if (all.length < 2 && !tools.isArranged) return null;
  const offered = fields.filter((f) => differs(f, all) || (main?.every && f.id === main.id) || f.id === tools.sort || isSet(filters[f.id]));
  const mainField = main && offered.find((f) => f.id === main.id);
  const filterable = offered.filter((f) => f.kind !== 'text' && f !== mainField).sort((a, b) => (a.kind !== 'choice') - (b.kind !== 'choice'));
  const count = active.filter((f) => f !== mainField).length;
  const ways = field ? waysOf(field, all) : [];
  const way = ways[tools.turned ? 1 : 0];
  const other = ways[tools.turned ? 0 : 1];

  return (
    <div className="adm-tools">
      <div className={`adm-tools-bar ${mainField ? 'has-main' : ''}`}>
        <div className="adm-search">
          <Search aria-hidden="true" />
          <input className="adm-input" value={tools.search} onChange={(e) => tools.setSearch(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        </div>
        {mainField && <ChoiceFilter tools={tools} field={mainField} label={main.label} all={main.all} every={main.every} />}
        <div className="adm-tools-sort">
          <select className="adm-input" aria-label="Sort by" value={tools.sort} onChange={(e) => tools.sortBy(e.target.value)}>
            <option value="">Sort: {usual}</option>
            {offered.map((f) => <option key={f.id} value={f.id}>Sort by {f.label}</option>)}
          </select>
          <Button
            icon={tools.turned ? ArrowUpNarrowWide : ArrowDownWideNarrow}
            disabled={!field}
            title={field ? `Now: ${way}. Press for: ${other}` : 'Choose what to sort by first'}
            aria-label={field ? `Turn the order around: ${other}` : 'Turn the order around'}
            onClick={tools.turn}
          />
        </div>
        <Button icon={SlidersHorizontal} disabled={!filterable.length} aria-expanded={open} variant={count ? 'primary' : 'secondary'} onClick={() => setOpen(!open)}>
          Filter{count > 0 && ` (${count})`}
        </Button>
      </div>

      {open && filterable.length > 0 && (
        <div className="adm-panel adm-tools-panel" role="group" aria-label="Filter">
          {filterable.map((f) => (
            <div key={f.id} className={f.kind === 'choice' ? undefined : 'is-range'}>
              <span className="adm-label" title={f.label}>{f.label}</span>
              {f.kind === 'choice' ? <ChoiceFilter tools={tools} field={f} label={f.label} /> : <RangeFilter tools={tools} field={f} />}
            </div>
          ))}
        </div>
      )}

      {tools.isArranged && (
        <div className="adm-tools-now">
          <p role="status">
            <strong>{tools.rows.length} of {all.length}</strong> shown{field && `, by ${field.label}: ${way}`}.{note && ` ${note}`}
          </p>
          {active.map((f) => (
            <button key={f.id} type="button" className="adm-tools-chip" onClick={() => tools.setFilter(f, '')} aria-label={`Remove the filter ${f.label}`}>
              {f.label}: <strong>{filterWords(f, filters[f.id], all)}</strong> <X aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="adm-link" onClick={tools.clear}>Clear all</button>
        </div>
      )}
    </div>
  );
}

/** Said in the place of a list when the search and the filters leave nothing. */
export function NothingFound({ children }) {
  return <div className="adm-list adm-empty">Nothing matches your search and filters.{children}</div>;
}

/** The tools and the list. children: (rows, tools) => the list of these rows */
export function Arranged({ rows, fields, searchOf, children, ...bar }) {
  const tools = useArrange()({ rows, fields, searchOf });
  return (
    <>
      <ListTools tools={tools} {...bar} />
      {tools.rows.length || !rows.length ? children(tools.rows, tools) : <NothingFound />}
    </>
  );
}

/** For the lists whose order is the order on the website. */
export const WEBSITE_ORDER = { usual: 'Order on the website', note: 'The website keeps its own order.' };
