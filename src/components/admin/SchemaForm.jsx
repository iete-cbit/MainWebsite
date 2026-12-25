import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { PAGES } from '../../data/pageContent';
import { contrastWithWhite } from '../../utils/brandColors';
import { getDhyuthiFestEvents } from '../../utils/dhyuthi';
import { embedAddress, safeLink } from '../../utils/links';
import { getAt, setAt } from '../../utils/siteText';
import { parseHeroVideoUrl } from '../WelcomeSection';
import SiteIcon, { ICON_OPTIONS } from '../SiteIcon';
import { Button, Field, FileButton, MoveButtons, moved, useMarkChanged } from './AdminUI';
import ImagePickerField from './ImagePickerField';
import MultiImagePickerField from './MultiImagePickerField';

/**
 * Draws a form from a list of fields (see src/data/pageContent.js and blockTypes.js), so every
 * section of the website is edited the same way.
 */

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Pages, wings, divisions and albums to choose from when something needs a link. */
export function useLinkOptions() {
  const { siteData } = useSiteData();
  return useMemo(
    () => [
      ['', 'Nothing'],
      ...PAGES.map((p) => [p.path, p.label]),
      ['/vault/ids', 'IETE Vault: IDs'],
      ['/events#calendar', 'Event calendar'],
      ['/projects/pitch', 'Pitch a project'],
      ['/login', 'Student login'],
      ['/chats', 'My chats (after signing in)'],
      ...siteData.customPages.map((p) => [`/${p.slug}`, `Page: ${p.title}`]),
      ...siteData.photoAlbums.map((a) => [`/gallery/${a.slug}`, `Photos: ${a.title}`]),
      ...siteData.projectWings.map((w) => [`/projects/${w.slug}`, `Wing: ${w.name}`]),
      ...siteData.eventDivisions.map((d) => [`/events/${d.slug}`, `Events: ${d.name}`]),
      ...getDhyuthiFestEvents(siteData).map((e) => [`/fest-registrations?event=${encodeURIComponent(e.id)}`, `Register: ${e.title}`]),
    ],
    [siteData]
  );
}

export function LinkField({ label, value, onChange, required, wide }) {
  const options = useLinkOptions();
  const bad = value && !safeLink(value);
  return (
    <Field
      label={label}
      wide={wide}
      required={required}
      options={options}
      allowCustom
      customLabel="Another address…"
      customPlaceholder="https://..., an email or a phone number"
      value={value}
      onChange={onChange}
      note={bad ? 'This address will not work. Start it with https:// or choose a page.' : undefined}
    />
  );
}

/** Uploads straight to the server; the form only keeps the address. */
function VideoField({ label, value, onChange, required }) {
  const markChanged = useMarkChanged();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const video = parseHeroVideoUrl(value);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) {
      setError('Please choose an MP4, WebM or MOV video.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('This video is larger than 25 MB. Put it on YouTube or Google Drive and paste its link instead.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/video', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `The video could not be uploaded (${res.status}).`);
      markChanged();
      onChange(data.url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const hints = {
    none: 'Paste a YouTube, Google Drive or Instagram link, or upload a video of up to 25 MB.',
    youtube: 'YouTube video.',
    gdrive: 'Google Drive video. Set its sharing to "Anyone with the link".',
    instagram: 'Instagram video. It shows inside an Instagram frame, so another kind looks better as a background.',
    direct: 'Uploaded or direct video.',
    invalid: 'This link will not work. Paste a YouTube, Google Drive or Instagram link.',
  };
  return (
    <div className="adm-wide adm-field">
      <span className="adm-label">
        {label}
        {required && ' *'}
      </span>
      <div className="adm-video-row">
        <input
          type="text"
          className="adm-input"
          value={value || ''}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder="https://..."
          aria-label={`${label} link`}
        />
        <FileButton icon={busy ? Loader2 : Upload} accept="video/mp4,video/webm,video/quicktime" disabled={busy} onChange={upload}>
          {busy ? 'Uploading...' : 'Upload video'}
        </FileButton>
        {value && (
          <Button
            size="icon"
            variant="danger"
            icon={X}
            aria-label="Remove video"
            title="Remove video"
            onClick={() => {
              markChanged();
              onChange('');
            }}
          />
        )}
      </div>
      {error ? <p className="adm-bad" role="alert">{error}</p> : <p className="adm-muted">{hints[video.kind]}</p>}
      {video.kind === 'direct' && <video className="adm-video-preview" src={video.src} muted controls playsInline preload="metadata" />}
    </div>
  );
}

function ColorField({ label, value, onChange, note, fallback }) {
  const ok = /^#[0-9a-f]{6}$/i.test(value || '');
  const contrast = contrastWithWhite(value);
  return (
    <div className="adm-field">
      <span className="adm-label">{label}</span>
      <div className="adm-color-row">
        <input type="color" value={ok ? value : fallback} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: pick`} />
        <input type="text" className="adm-input" value={value || ''} maxLength={7} onChange={(e) => onChange(e.target.value.trim())} aria-label={`${label}: code`} />
      </div>
      <span className={ok && contrast >= 4.5 ? 'adm-muted' : 'adm-bad'}>
        {!ok ? 'Type a colour code such as #0304d2.' : contrast < 4.5 ? 'Too light: white words on this colour are hard to read.' : note}
      </span>
    </div>
  );
}

/** What a closed row of a list shows. */
const rowTitle = (item, fields) => {
  const words = fields.filter((f) => f.type === 'text' || f.type === 'textarea').map((f) => String(getAt(item, f.key) || '').trim());
  return words.find(Boolean) || '';
};

/** A list of cards, links, slides…: one row each, and only one open at a time. */
export function ItemsField({ field, value, onChange }) {
  const markChanged = useMarkChanged();
  const list = Array.isArray(value) ? value : [];
  const [open, setOpen] = useState(null);
  const { one = 'item', fields, min = 0, max = 50 } = field;
  const photo = fields.find((f) => f.type === 'image');

  const set = (next) => {
    markChanged();
    onChange(next);
  };
  const addItem = () => {
    const item = { id: newId() };
    fields.forEach((f) => {
      if (f.value !== undefined) item[f.key] = f.value;
    });
    set([...list, item]);
    setOpen(list.length);
  };
  const remove = (i) => {
    const name = rowTitle(list[i], fields);
    if (name && !window.confirm(`Delete "${name}"?`)) return;
    set(list.filter((_, n) => n !== i));
    setOpen(null);
  };

  return (
    <div className="adm-wide adm-items">
      <div className="adm-items-head">
        <span className="adm-label">
          {field.label} ({list.length})
        </span>
        <Button size="sm" icon={Plus} disabled={list.length >= max} onClick={addItem}>
          Add {one}
        </Button>
      </div>
      {field.note && <p className="adm-muted">{field.note}</p>}
      {list.length === 0 && <p className="adm-photos-empty">Nothing here yet.</p>}
      {list.map((item, i) => {
        const name = rowTitle(item, fields) || `New ${one}`;
        const image = photo && getAt(item, photo.key);
        const isOpen = open === i;
        return (
          <div key={item.id || i} className={`adm-items-row${isOpen ? ' is-open' : ''}`}>
            <div className="adm-items-line">
              <MoveButtons
                name={name}
                index={i}
                count={list.length}
                onMove={(step) => {
                  set(moved(list, i, step));
                  setOpen(null);
                }}
              />
              <button type="button" className="adm-items-name" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)}>
                {image && <img src={image} alt="" />}
                <span>{name}</span>
                <ChevronDown aria-hidden="true" />
              </button>
              <Button
                size="icon"
                variant="danger"
                icon={Trash2}
                disabled={list.length <= min}
                aria-label={`Delete ${name}`}
                title={list.length <= min ? `At least ${min} is needed` : 'Delete'}
                onClick={() => remove(i)}
              />
            </div>
            {isOpen && (
              <div className="adm-fields adm-items-fields">
                <SchemaFields fields={fields} values={item} onChange={(next) => onChange(list.map((x, n) => (n === i ? next : x)))} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function OneField({ field, value, onChange }) {
  const { type, label, required, wide, note, maxLength, placeholder } = field;
  const basic = { label, required, wide, note, maxLength, placeholder, value: value ?? '', onChange };
  switch (type) {
    case 'textarea':
      return <Field {...basic} wide rows={field.rows || 3} />;
    case 'lines':
      return (
        <Field
          {...basic}
          wide
          rows={4}
          value={(Array.isArray(value) ? value : []).join('\n')}
          onChange={(text) => onChange(text.split('\n'))}
        />
      );
    case 'select':
      return <Field {...basic} options={field.options} value={value ?? field.value ?? ''} />;
    case 'toggle':
      return (
        <label className={`adm-toggle${wide ? ' adm-wide' : ''}`}>
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          <span>
            {label}
            {note && <small>{note}</small>}
          </span>
        </label>
      );
    case 'icon':
      return (
        <div className="adm-icon-field">
          <Field {...basic} options={ICON_OPTIONS} />
          <span className="adm-icon-preview"><SiteIcon name={value} /></span>
        </div>
      );
    case 'date':
      return <Field {...basic} type="date" />;
    case 'web':
      return <Field {...basic} type="url" placeholder="https://..." />;
    case 'datetime':
      return <Field {...basic} type="datetime-local" />;
    case 'range':
      return (
        <Field label={`${label}: ${Math.round((Number(value) || field.value) * 100)}%`} wide={wide}>
          <input
            type="range"
            min={field.min}
            max={field.max}
            step={field.step}
            value={Number(value) || field.value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="adm-range"
          />
        </Field>
      );
    case 'color':
      return <ColorField label={label} value={value} onChange={onChange} note={note} fallback={field.value} />;
    case 'link':
      return <LinkField label={label} value={value} onChange={onChange} required={required} wide={wide} />;
    case 'video':
      return <VideoField label={label} value={value} onChange={onChange} required={required} />;
    case 'image':
      return <ImagePickerField label={label} value={value} onChange={onChange} required={required} note={note} />;
    case 'photos':
      return <MultiImagePickerField label={label} images={value} onChange={onChange} captions={field.captions} />;
    case 'items':
      return <ItemsField field={field} value={value} onChange={onChange} />;
    default:
      return <Field {...basic} />;
  }
}

/** `values` is an object; a field's key may lead inside it ("primaryCta.label"). */
export function SchemaFields({ fields, values, onChange }) {
  // Photos finish uploading later, when other fields may have changed: always start from the latest values
  const latest = React.useRef(values);
  useEffect(() => {
    latest.current = values;
  }, [values]);
  return fields
    .filter((f) => !f.showIf || f.showIf(values))
    .map((f) => (
      <OneField
        key={f.key}
        field={f}
        value={getAt(values, f.key)}
        onChange={(value) => {
          latest.current = setAt(latest.current, f.key, value);
          onChange(latest.current);
        }}
      />
    ));
}

/** The first thing that still has to be filled in, as a sentence, or ''. */
export function findProblem(fields, values) {
  for (const f of fields) {
    if (f.showIf && !f.showIf(values)) continue;
    const value = getAt(values, f.key);
    if (f.required && !String(value ?? '').trim()) return `Please fill in "${f.label}".`;
    if (f.type === 'link' && value && !safeLink(value)) return `"${f.label}" has an address that will not work.`;
    if (f.type === 'video' && value && parseHeroVideoUrl(value).kind === 'invalid') return `"${f.label}" has a link that will not work.`;
    if (f.type === 'color' && !/^#[0-9a-f]{6}$/i.test(value || '')) return `"${f.label}" needs a colour code such as #0304d2.`;
    if (f.key === 'url' && f.required && !embedAddress(value)) {
      return 'This link cannot be shown on the page. Use a Google Forms, Sheets, Slides, Calendar, Drive, Maps or Canva link.';
    }
    if (f.type === 'items') {
      for (const item of Array.isArray(value) ? value : []) {
        const problem = findProblem(f.fields, item);
        if (problem) return `${f.label}, "${rowTitle(item, f.fields) || `new ${f.one}`}": ${problem}`;
      }
    }
  }
  return '';
}

/** Removes spaces around texts and empty lines, once, when saving. */
export function tidy(fields, values) {
  return fields.reduce((out, f) => {
    const value = getAt(out, f.key);
    if (typeof value === 'string') return value === value.trim() ? out : setAt(out, f.key, value.trim());
    if (f.type === 'lines' && Array.isArray(value)) return setAt(out, f.key, value.map((l) => l.trim()).filter(Boolean));
    if (f.type === 'items' && Array.isArray(value)) return setAt(out, f.key, value.map((item) => tidy(f.fields, item)));
    return out;
  }, values);
}
