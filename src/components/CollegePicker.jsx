import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  CheckCircle2,
  MapPin,
  Building2,
  Loader2,
  X,
  PlusCircle,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { api } from '../utils/api';
import { validateFullCollegeName } from '../utils/collegeValidation';

/** Highlights case-insensitive token matches safely without dangerouslySetInnerHTML. */
function HighlightedName({ name, query }) {
  const text = String(name || '');
  const terms = String(query || '')
    .trim()
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length >= 2);
  if (terms.length === 0) return text;

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(re);

  return parts.map((part, idx) =>
    terms.some((t) => t === part.toUpperCase()) ? (
      <mark key={idx} className="cp-highlight">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/**
 * Professional searchable combobox backed by all 71,736 official AISHE Indian
 * Higher Education institutions (/api/colleges). Zero State/City dropdowns needed.
 */
export default function CollegePicker({
  value = null,
  onChange,
  emailHint = '',
  rollHint = '',
  inputId = 'college-picker-input',
  placeholder = 'Search your college...',
  autoFocus = false,
}) {
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  const selectedName = value?.name ? String(value.name).toUpperCase() : '';
  const hasSelected = Boolean(selectedName && (value?.aisheCode || value?.isCustom));

  const [query, setQuery] = useState(selectedName && !hasSelected ? selectedName : '');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [featured, setFeatured] = useState(true);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchError, setSearchError] = useState('');

  const [manualMode, setManualMode] = useState(Boolean(value?.isCustom));
  const [manualText, setManualText] = useState(value?.isCustom ? selectedName : '');
  const [manualError, setManualError] = useState('');
  const [manualSuggestion, setManualSuggestion] = useState('');

  const [autoHint, setAutoHint] = useState(null); // { match, source: 'email' | 'roll' }

  // Fetch non-blocking smart suggestion from verified email domain or local roll prefix
  useEffect(() => {
    let cancelled = false;
    if (hasSelected || manualMode) return;

    const run = async () => {
      if (emailHint) {
        try {
          const r = await api(`/api/colleges?action=by-email&email=${encodeURIComponent(emailHint)}`);
          if (!cancelled && r?.match) {
            setAutoHint({ match: r.match, source: 'email' });
            return;
          }
        } catch {
          // ignore hint error
        }
      }
      if (rollHint) {
        try {
          const r = await api(`/api/colleges?action=by-roll&rollNo=${encodeURIComponent(rollHint)}`);
          if (!cancelled && r?.match) {
            setAutoHint({ match: r.match, source: 'roll' });
          }
        } catch {
          // ignore hint error
        }
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [emailHint, rollHint, hasSelected, manualMode]);

  // Close dropdown on outside click
  useEffect(() => {
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const fetchColleges = useCallback(async (term) => {
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setSearchError('');
    try {
      const qs = new URLSearchParams({ limit: '12' });
      if (term.trim()) qs.set('q', term.trim());
      const res = await fetch(`/api/colleges?${qs.toString()}`, {
        signal: ctrl.signal,
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not search colleges.');
      setResults(Array.isArray(data.results) ? data.results : []);
      setFeatured(Boolean(data.featured));
      setActiveIndex(-1);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setSearchError(err.message || 'Search failed. Please try again.');
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  // Debounced live search while dropdown is open
  useEffect(() => {
    if (!open || manualMode || hasSelected) return;
    const timer = setTimeout(() => fetchColleges(query), query.trim() ? 140 : 0);
    return () => clearTimeout(timer);
  }, [query, open, manualMode, hasSelected, fetchColleges]);

  const handleSelect = (item) => {
    const next = {
      name: String(item.name || '').toUpperCase(),
      aisheCode: item.aisheCode || '',
      state: item.state || '',
      district: item.district || '',
      categoryLabel: item.categoryLabel || 'College',
      verified: item.verified !== false,
      isCustom: false,
    };
    setOpen(false);
    setQuery('');
    setManualMode(false);
    setManualError('');
    setManualSuggestion('');
    onChange(next);
  };

  const handleClear = () => {
    onChange(null);
    setQuery('');
    setManualMode(false);
    setManualText('');
    setManualError('');
    setManualSuggestion('');
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length === 0 ? -1 : (prev + 1) % results.length));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? -1 : prev <= 0 ? results.length - 1 : prev - 1
      );
      return;
    }
    if (e.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  const enterManualMode = () => {
    const seed = query.trim().toUpperCase();
    setManualMode(true);
    setOpen(false);
    setManualText(seed);
    setManualError('');
    setManualSuggestion('');
    if (seed) {
      const check = validateFullCollegeName(seed);
      onChange(
        check.ok
          ? { name: check.value, aisheCode: '', state: '', district: '', verified: false, isCustom: true }
          : null
      );
    } else {
      onChange(null);
    }
  };

  const handleManualChange = (raw) => {
    const upper = raw.toUpperCase();
    setManualText(upper);
    setManualError('');
    setManualSuggestion('');
    const check = validateFullCollegeName(upper);
    if (check.ok) {
      onChange({
        name: check.value,
        aisheCode: '',
        state: '',
        district: '',
        verified: false,
        isCustom: true,
      });
    } else {
      onChange(null);
      if (upper.trim().length >= 3) {
        setManualError(check.error);
        setManualSuggestion(check.suggestion || '');
      }
    }
  };

  // --- Selected Official or Custom Card ---
  if (hasSelected && !manualMode) {
    const loc = [value.district, value.state].filter(Boolean).join(', ');
    return (
      <div className="cp-selected" ref={rootRef}>
        <div className="cp-selected-icon">
          <CheckCircle2 size={19} />
        </div>
        <div className="cp-selected-body">
          <div className="cp-selected-name">{selectedName}</div>
          <div className="cp-selected-meta">
            {loc ? (
              <span className="cp-meta-inline">
                <MapPin size={12} /> {loc}
              </span>
            ) : !value.verified ? (
              <span className="cp-code-pill is-custom">Added manually</span>
            ) : null}
          </div>
        </div>
        <button type="button" onClick={handleClear} className="cp-change-btn">
          Change
        </button>
      </div>
    );
  }

  // --- Manual Unlisted College Mode ---
  if (manualMode) {
    return (
      <div className="cp-root" ref={rootRef}>
        <div className="cp-manual-bar">
          <span className="cp-manual-title">Enter your college name</span>
          <button
            type="button"
            className="cp-manual-back"
            onClick={() => {
              setManualMode(false);
              setManualError('');
              setManualSuggestion('');
              onChange(null);
              setOpen(true);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
          >
            <ArrowLeft size={13} /> Back to search
          </button>
        </div>

        <input
          id={inputId}
          type="text"
          value={manualText}
          autoFocus
          placeholder="e.g. MAHATMA GANDHI INSTITUTE OF TECHNOLOGY"
          onChange={(e) => handleManualChange(e.target.value)}
          className="mp-input cp-manual-input"
        />

        {manualError && (
          <div className="cp-manual-error">
            <div>{manualError}</div>
            {manualSuggestion && (
              <button
                type="button"
                className="cp-suggest-btn"
                onClick={() => handleManualChange(manualSuggestion)}
              >
                Use: {manualSuggestion}
              </button>
            )}
          </div>
        )}

        <div className="cp-hint">
          Please enter the full name of your college.
        </div>
      </div>
    );
  }

  // --- Default Searchable AISHE Combobox ---
  return (
    <div className="cp-root" ref={rootRef}>
      {autoHint?.match && (
        <div className="cp-autohint">
          <div className="cp-autohint-head">
            <Sparkles size={13} />
            <span>Suggested for you</span>
          </div>
          <div className="cp-autohint-row">
            <div className="cp-autohint-info">
              <div className="cp-autohint-name">{autoHint.match.name}</div>
              <div className="cp-autohint-loc">
                {[autoHint.match.district, autoHint.match.state].filter(Boolean).join(', ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleSelect(autoHint.match)}
              className="cp-autohint-btn"
            >
              Use this
            </button>
          </div>
        </div>
      )}

      <div className={`cp-input-wrap${open ? ' is-open' : ''}`}>
        <Search size={16} className="cp-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          autoFocus={autoFocus}
          autoComplete="off"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${inputId}-listbox`}
          aria-activedescendant={
            activeIndex >= 0 && results[activeIndex]
              ? `${inputId}-opt-${results[activeIndex].aisheCode}`
              : undefined
          }
          value={query}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
            if (value) onChange(null);
          }}
          onKeyDown={handleKeyDown}
          className="cp-input"
        />
        {loading && <Loader2 size={15} className="cp-right-icon animate-spin" aria-hidden="true" />}
        {!loading && query && (
          <button
            type="button"
            className="cp-clear-icon"
            aria-label="Clear college search"
            onClick={() => {
              setQuery('');
              onChange(null);
              inputRef.current?.focus();
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {open && (
        <div className="cp-dropdown" role="listbox" id={`${inputId}-listbox`}>
          <div className="cp-dropdown-head">
            <span>
              {featured
                ? 'Popular Colleges'
                : loading
                ? 'Searching...'
                : results.length > 0
                ? 'Select your college'
                : 'No colleges found'}
            </span>
          </div>

          {searchError ? (
            <div className="cp-empty">{searchError}</div>
          ) : results.length === 0 && !loading ? (
            <div className="cp-empty">
              Try another name or add your college manually below.
            </div>
          ) : (
            <div className="cp-options">
              {results.map((item, idx) => {
                const isActive = idx === activeIndex;
                const loc = [item.district, item.state].filter(Boolean).join(', ');
                return (
                  <button
                    key={item.aisheCode}
                    id={`${inputId}-opt-${item.aisheCode}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(item);
                    }}
                    className={`cp-option${isActive ? ' is-active' : ''}`}
                  >
                    <div className="cp-option-name">
                      <HighlightedName name={item.name} query={query} />
                    </div>
                    <div className="cp-option-meta">
                      {loc && (
                        <span className="cp-meta-inline">
                          <MapPin size={11} /> {loc}
                        </span>
                      )}
                      <span className="cp-cat-pill">
                        <Building2 size={10} /> {item.categoryLabel || 'College'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            className="cp-footer-action"
            onMouseDown={(e) => {
              e.preventDefault();
              enterManualMode();
            }}
          >
            <PlusCircle size={14} />
            <span>Can&apos;t find your college? Add it manually</span>
          </button>
        </div>
      )}
    </div>
  );
}
