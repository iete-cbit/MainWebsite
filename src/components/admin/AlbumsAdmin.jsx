import React, { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { divisionsNow, festEventsNow, idsOf, twinOf } from '../../utils/events';
import { asPhotos } from '../../utils/photos';
import { allAlbums, uniqueSlug } from '../../utils/siteLayout';
import { albumDate, newestAlbums } from '../blocks/AlbumCards';
import { Button, EditorForm, PageHeader, PickList, PickRow } from './AdminUI';
import { Arranged } from './ListTools';
import { albumFields } from './listFields';
import { StatusSelect } from './Status';
import { QrButton } from './QrCodes';
import { SchemaFields, findProblem, newId, tidy } from './SchemaForm';

const ALBUM_STATES = [['shown', 'Shown', 'ok'], ['hidden', 'Hidden', undefined]];

/** Every event an album can belong to: [id, name, first day, title]. One that is also a fest event is there once. */
function useEventChoices() {
  const { siteData } = useSiteData();
  return useMemo(
    () => [
      ...divisionsNow(siteData).flatMap((d) => d.events.map((e) => [e.id, `${d.shortName || d.name}: ${e.title}`, e.startDate || '', e.title])),
      ...festEventsNow(siteData).filter((e) => !e.twinId).map((e) => [e.id, `Fest: ${e.title}`, e.startDate || '', e.title]),
    ],
    [siteData]
  );
}

function AlbumForm({ album, eventId, onClose }) {
  const { siteData, updateSection } = useSiteData();
  const events = useEventChoices();
  const [values, setValues] = useState(() => {
    const id = album ? album.event : eventId;
    const event = twinOf(siteData, id)?.id || id || '';
    if (album) return { ...album, event, photos: asPhotos(album.photos), shown: !album.hidden };
    return { title: '', date: '', event, text: '', photos: [], shown: true };
  });
  const [problem, setProblem] = useState('');
  const event = events.find(([id]) => id === values.event);

  const fields = [
    { key: 'photos', label: 'Photos', type: 'photos', captions: true },
    {
      key: 'event',
      label: 'Event (its page gets a button to these photos)',
      type: 'select',
      wide: true,
      options: [['', 'No event'], ...events.map(([id, name]) => [id, name])],
    },
    {
      key: 'title', label: event ? 'Another album name (optional)' : 'Album name', type: 'text', required: !event, wide: Boolean(event?.[2]),
      maxLength: 100, placeholder: event ? `Left empty: ${event[3]}` : 'e.g. PCB Design Workshop',
    },
    // An event with a date gives it to its album
    ...(event?.[2] ? [] : [{ key: 'date', label: 'Date', type: 'date' }]),
    { key: 'text', label: 'A few words (optional)', type: 'textarea', rows: 2 },
    { key: 'shown', label: 'Show this album on the website', type: 'toggle', wide: true },
  ];

  const name = album?.title || event?.[3] || '';
  const save = (e) => {
    e.preventDefault();
    const { shown, ...clean } = tidy(fields, values);
    const found = findProblem(fields, clean) || (shown && !clean.photos.length && 'Please add at least one photo.');
    if (found) return setProblem(found);
    const taken = new Set(siteData.photoAlbums.filter((a) => a.id !== album?.id).map((a) => a.slug));
    // An album called the same as its event follows the event when it is renamed
    const record = { ...clean, title: clean.title === event?.[3] ? '' : clean.title, hidden: !shown, id: album?.id || newId(), slug: album?.slug || uniqueSlug(clean.title || event?.[3], taken, 'album') };
    updateSection(
      'photoAlbums',
      (list) => (album ? list.map((a) => (a.id === album.id ? record : a)) : [record, ...list]),
      `Photo album "${record.title || event[3]}"`
    );
    onClose();
  };
  const remove = () => {
    if (!window.confirm(`Delete the album "${name}"? Its photos stay in the photo library.`)) return;
    updateSection('photoAlbums', (list) => list.filter((a) => a.id !== album.id), `Deleted the album "${name}"`);
    onClose();
  };

  return (
    <EditorForm
      title={album ? name || 'Photo album' : 'New photo album'}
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
  const albums = newestAlbums(allAlbums(siteData));
  const ids = idsOf(siteData, place.event);
  const open = siteData.photoAlbums.find((a) => (place.event ? ids.includes(a.event) : a.id === place.item));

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
      {albums.length === 0 && <div className="adm-list"><p className="adm-empty">No albums yet. Press "New album" and choose all the photos of an event at once.</p></div>}
      {albums.length > 0 && (
        <Arranged rows={albums} fields={albumFields({ eventOf: (a) => events.get(a.event), dayOf: (a) => a.date, photosOf: (a) => a.photos.length })} placeholder="Search albums" usual="Newest first">
          {(rows) => (
            <PickList edits>
              {rows.map((album) => {
                const count = album.photos.length;
                return (
                  <PickRow
                    key={album.id}
                    name={album.title}
                    className={album.hidden ? 'is-off' : undefined}
                    title={(
                      <div className="adm-cell-lead">
                        {count > 0 && <img src={asPhotos(album.photos)[0]?.image} alt="" />}
                        <div>
                          <strong>{album.title}</strong>
                          <div className="adm-muted">{albumDate(album)}</div>
                        </div>
                      </div>
                    )}
                    info={(
                      <>
                        <div>{count} {count === 1 ? 'photo' : 'photos'}</div>
                        <div className="adm-muted">{events.get(album.event)}</div>
                      </>
                    )}
                    status={(
                      <StatusSelect
                        name={album.title}
                        value={album.hidden ? 'hidden' : 'shown'}
                        choices={ALBUM_STATES}
                        onPick={(to) =>
                          updateSection(
                            'photoAlbums',
                            (list) => list.map((a) => (a.id === album.id ? { ...a, hidden: to === 'hidden' } : a)),
                            `Photo album "${album.title}" ${to}`
                          )
                        }
                      />
                    )}
                    action={<Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: 'albums', item: album.id })} aria-label={`Edit ${album.title}`}>Edit</Button>}
                    button={<QrButton path={`/gallery/${album.slug}`} name={album.title} caption="Scan for photos" />}
                  />
                );
              })}
            </PickList>
          )}
        </Arranged>
      )}
    </>
  );
}
