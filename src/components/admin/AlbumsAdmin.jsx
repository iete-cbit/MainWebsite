import React, { useMemo, useState } from 'react';
import { ExternalLink, Eye, EyeOff, Pencil, Plus } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { getDhyuthiFestEvents } from '../../utils/dhyuthi';
import { asPhotos } from '../../utils/photos';
import { uniqueSlug } from '../../utils/siteLayout';
import { albumDate, newestAlbums } from '../blocks/AlbumCards';
import { Actions, Badge, Button, EditorForm, PageHeader } from './AdminUI';
import { QrButton } from './QrCodes';
import { SchemaFields, findProblem, newId, tidy } from './SchemaForm';

/** Every event an album can belong to: [id, name, first day]. */
function useEventChoices() {
  const { siteData } = useSiteData();
  return useMemo(
    () => [
      ...siteData.eventDivisions.flatMap((d) => d.events.map((e) => [e.id, `${d.shortName}: ${e.title}`, e.startDate || '', e.title])),
      ...getDhyuthiFestEvents(siteData).map((e) => [e.id, `Fest: ${e.title}`, '', e.title]),
    ],
    [siteData]
  );
}

function AlbumForm({ album, eventId, onClose }) {
  const { siteData, updateSection } = useSiteData();
  const events = useEventChoices();
  const [values, setValues] = useState(() => {
    if (album) return { ...album, photos: asPhotos(album.photos), shown: !album.hidden };
    const event = events.find(([id]) => id === eventId);
    return { title: event?.[3] || '', date: event?.[2] || '', event: event?.[0] || '', text: '', photos: [], shown: true };
  });
  const [problem, setProblem] = useState('');

  const fields = [
    { key: 'photos', label: 'Photos', type: 'photos', captions: true },
    { key: 'title', label: 'Album name', type: 'text', required: true, wide: true, maxLength: 100, placeholder: 'e.g. PCB Design Workshop' },
    { key: 'date', label: 'Date', type: 'date' },
    {
      key: 'event',
      label: 'Event (its page gets a button to these photos)',
      type: 'select',
      options: [['', 'No event'], ...events.map(([id, name]) => [id, name])],
    },
    { key: 'text', label: 'A few words (optional)', type: 'textarea', rows: 2 },
    { key: 'shown', label: 'Show this album on the website', type: 'toggle', wide: true },
  ];

  const save = (e) => {
    e.preventDefault();
    const { shown, ...clean } = tidy(fields, values);
    const found = findProblem(fields, clean) || (shown && !clean.photos.length && 'Please add at least one photo.');
    if (found) return setProblem(found);
    const taken = new Set(siteData.photoAlbums.filter((a) => a.id !== album?.id).map((a) => a.slug));
    const record = { ...clean, hidden: !shown, id: album?.id || newId(), slug: album?.slug || uniqueSlug(clean.title, taken, 'album') };
    updateSection(
      'photoAlbums',
      (list) => (album ? list.map((a) => (a.id === album.id ? record : a)) : [record, ...list]),
      `Photo album "${record.title}"`
    );
    onClose();
  };
  const remove = () => {
    if (!window.confirm(`Delete the album "${album.title}"? Its photos stay in the photo library.`)) return;
    updateSection('photoAlbums', (list) => list.filter((a) => a.id !== album.id), `Deleted the album "${album.title}"`);
    onClose();
  };

  return (
    <EditorForm
      title={album ? album.title : 'New photo album'}
      onSubmit={save}
      onCancel={onClose}
      onDelete={album && remove}
      saveLabel="Save album"
    >
      <SchemaFields fields={fields} values={values} onChange={setValues} />
      {problem && <p className="adm-wide adm-problem" role="alert">{problem}</p>}
    </EditorForm>
  );
}

export default function AlbumsAdmin({ place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const events = new Map(useEventChoices().map(([id, , , title]) => [id, title]));
  const albums = newestAlbums(siteData.photoAlbums);
  const open = place.event ? albums.find((a) => a.event === place.event) : albums.find((a) => a.id === place.item);

  if (open || place.item === 'new' || place.event) {
    return <AlbumForm key={open?.id || 'new'} album={open} eventId={place.event} onClose={() => setPlace({ tab: 'albums' })} />;
  }
  return (
    <>
      <PageHeader
        title="Photo albums"
        text="One album for each event. Albums appear on the Gallery page and as a button on their event."
      >
        <a href="/gallery" target="_blank" rel="noreferrer" className="adm-btn adm-btn--secondary">
          <ExternalLink aria-hidden="true" /> View gallery
        </a>
        <Button variant="primary" icon={Plus} onClick={() => setPlace({ tab: 'albums', item: 'new' })}>New album</Button>
      </PageHeader>
      <div className="adm-list">
        {albums.length === 0 && <p className="adm-empty">No albums yet. Press "New album" and choose all the photos of an event at once.</p>}
        {albums.map((album) => {
          const count = album.photos.length;
          return (
            <div key={album.id} className={`adm-item${album.hidden ? ' adm-ann-hidden' : ''}`}>
              <div className="adm-item-body">
                {count > 0 && <img src={asPhotos(album.photos)[0]?.image} alt="" />}
                <div>
                  <h3>
                    {album.title} {album.hidden && <Badge tone="wait">Hidden</Badge>}
                  </h3>
                  <p>{[`${count} ${count === 1 ? 'photo' : 'photos'}`, albumDate(album), events.get(album.event)].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <Actions>
                <QrButton path={`/gallery/${album.slug}`} name={album.title} caption="Scan for photos" />
                <Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: 'albums', item: album.id })} aria-label={`Edit ${album.title}`}>Edit</Button>
                <Button
                  size="sm"
                  icon={album.hidden ? Eye : EyeOff}
                  aria-label={`${album.hidden ? 'Show' : 'Hide'} ${album.title}`}
                  onClick={() =>
                    updateSection(
                      'photoAlbums',
                      (list) => list.map((a) => (a.id === album.id ? { ...a, hidden: !album.hidden } : a)),
                      `Photo album "${album.title}" ${album.hidden ? 'shown' : 'hidden'}`
                    )
                  }
                >
                  {album.hidden ? 'Show' : 'Hide'}
                </Button>
              </Actions>
            </div>
          );
        })}
      </div>
    </>
  );
}
