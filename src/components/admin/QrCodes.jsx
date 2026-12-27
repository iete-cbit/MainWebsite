import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Copy, Download, ExternalLink, QrCode, TriangleAlert, X } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { DEFAULT_SITE_DETAILS } from '../../data/siteDefaults';
import { getEventStatus } from '../../utils/eventSchedule';
import { safeLink } from '../../utils/links';
import { canBeScanned, drawQr, loadLogo, qrSvg, saveFile } from '../../utils/qrImage';
import { eventAddress, eventById, isLinkShown, toSlug } from '../../utils/siteLayout';
import { Button, Field, PageHeader } from './AdminUI';
import { useLinkOptions } from './SchemaForm';

/** QR codes that open a page of this website, ready to be placed on a poster. */

/** The full address of a page, from Site details or the address bar. */
export function useAddress(path) {
  const { siteDetails } = useSiteData().siteData;
  if (!path.startsWith('/')) return safeLink(path);
  const own = safeLink(siteDetails.siteUrl);
  const origin = /^https?:/i.test(own) ? new URL(own).origin : window.location.origin;
  return origin + path;
}

/** What someone who scans the code would find wrong, in one sentence. */
function problemOf(siteData, path, address) {
  if (/^https?:\/\/(localhost|127\.)/.test(address)) {
    return 'This is the test website on your computer. Make the code on the live website, or phones cannot open it.';
  }
  const id = /^\/e\/(.+)$/.exec(path)?.[1];
  const event = id && eventById(siteData, decodeURIComponent(id));
  const page = id ? event?.path : path;
  if (id && !event) return 'This event no longer exists.';
  if (path.startsWith('/') && !isLinkShown(siteData, page)) return 'This page is hidden or empty, so visitors cannot see it yet.';
  if (event && event.event.registrationOpen === false) return 'Registrations for this event are stopped at the moment.';
  return '';
}

function QrMaker({ path, name, caption = '' }) {
  const { siteData } = useSiteData();
  const { siteDetails } = siteData;
  const address = useAddress(path);
  const [words, setWords] = useState(caption);
  const [withLogo, setWithLogo] = useState('yes');
  const [color, setColor] = useState('#000000');
  const [made, setMade] = useState(null); // { options, picture, scans }
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    setCopied(false);
    (async () => {
      const logo = withLogo === 'yes' ? await loadLogo(siteDetails.logo || DEFAULT_SITE_DETAILS.logo) : null;
      if (!current) return;
      const options = { logo, color, caption: words };
      try {
        const canvas = drawQr(address, options, 600);
        setMade({ address, options, picture: canvas.toDataURL(), scans: canBeScanned(canvas, address), noLogo: withLogo === 'yes' && !logo });
      } catch {
        setMade({ address, problem: 'This address is too long for a QR code.' });
      }
    })();
    return () => {
      current = false;
    };
  }, [address, words, withLogo, color, siteDetails.logo]);

  const problem = problemOf(siteData, path, address);
  const file = `qr-${toSlug(name) || 'code'}`;
  const ready = made?.picture && made.address === address;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      window.prompt('Copy this link:', address);
    }
  };

  return (
    <div className="adm-qrm">
      <div className="adm-qrm-picture">
        {made?.picture && <img src={made.picture} alt={`QR code for ${name}`} />}
        {ready && made.scans && (
          <p className="adm-qrm-ok"><CheckCircle2 aria-hidden="true" /> Tested: this code scans correctly.</p>
        )}
      </div>
      <div className="adm-qrm-form">
        {made?.problem && <p className="adm-problem" role="alert">{made.problem}</p>}
        {ready && !made.scans && (
          <p className="adm-problem is-warning"><TriangleAlert aria-hidden="true" /> This code may be hard to scan. Use black, or leave the logo out.</p>
        )}
        {ready && made.noLogo && <p className="adm-problem is-warning"><TriangleAlert aria-hidden="true" /> The logo could not be added. The code works without it.</p>}
        {problem && <p className="adm-problem is-warning"><TriangleAlert aria-hidden="true" /> {problem}</p>}
        <div>
          <span className="adm-label">Opens</span>
          <p className="adm-qrm-link">{address}</p>
          <div className="adm-qrm-buttons">
            <Button size="sm" icon={Copy} onClick={copy}>{copied ? 'Copied' : 'Copy link'}</Button>
            <a href={address} target="_blank" rel="noreferrer" className="adm-btn adm-btn--secondary adm-btn--sm"><ExternalLink aria-hidden="true" /> Open</a>
          </div>
        </div>
        <Field label="Words under the code (optional)" value={words} onChange={setWords} maxLength={40} placeholder="e.g. Scan to register" />
        <div className="adm-qrm-two">
          <Field label="Logo in the middle" options={[['yes', 'Yes'], ['no', 'No']]} value={withLogo} onChange={setWithLogo} />
          <Field label="Colour" options={[['#000000', 'Black'], [siteDetails.mainColor || DEFAULT_SITE_DETAILS.mainColor, 'Website colour']]} value={color} onChange={setColor} />
        </div>
        <div className="adm-qrm-buttons">
          <Button
            variant="primary" icon={Download} disabled={!ready}
            onClick={() => drawQr(address, made.options).toBlob((blob) => saveFile(blob, `${file}.png`), 'image/png')}
          >
            Download image
          </Button>
          <Button
            icon={Download} disabled={!ready}
            onClick={() => saveFile(new Blob([qrSvg(address, made.options)], { type: 'image/svg+xml' }), `${file}.svg`)}
          >
            SVG for large prints
          </Button>
        </div>
        <p className="adm-muted">Keep the white edge around the code, and print it at least 2.5 cm wide.</p>
      </div>
    </div>
  );
}

function QrDialog({ onClose, ...code }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  // The dialog can be opened from inside a form, which must not count this as a change of its own
  const own = (e) => e.stopPropagation();
  return createPortal(
    <dialog
      ref={ref}
      className="adm-dialog"
      aria-label={`QR code: ${code.name}`}
      onClose={onClose}
      onChange={own}
      onClick={(e) => {
        own(e);
        if (e.target === ref.current) ref.current.close();
      }}
    >
      <div className="adm-dialog-head">
        <h3>QR code: {code.name}</h3>
        <Button size="icon" icon={X} onClick={() => ref.current.close()} aria-label="Close" />
      </div>
      <div className="adm-dialog-body"><QrMaker {...code} /></div>
    </dialog>,
    document.body
  );
}

/** path: page to open; name: used for the title and file name; caption: words under the code */
export function QrButton({ path, name, caption, size = 'sm', label = 'QR code' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} icon={QrCode} onClick={() => setOpen(true)} aria-label={`${label}: ${name}`}>{label}</Button>
      {open && <QrDialog path={path} name={name} caption={caption} onClose={() => setOpen(false)} />}
    </>
  );
}

export const EventQrButton = ({ event, label }) => (
  <QrButton path={eventAddress(event.id)} name={event.title} caption="Scan to register" label={label} />
);

/** Tools → QR codes: for any page, event or other address. */
export function QrCodesAdmin() {
  const { siteData } = useSiteData();
  const links = useLinkOptions();
  const [path, setPath] = useState('');
  const options = useMemo(() => {
    const over = (e) => getEventStatus(e, Date.now()) === 'Completed';
    const events = siteData.eventDivisions.flatMap((d) => d.events).filter((e) => !e.sample);
    return [
      ['', 'Choose...'],
      ...events.sort((a, b) => over(a) - over(b)).map((e) => [eventAddress(e.id), `Event: ${e.title}`]),
      ...siteData.dhyuthiEvents.map((e) => [eventAddress(e.id), `Fest event: ${e.title}`]),
      ...links.filter(([to]) => to && to !== '/chats' && !to.startsWith('/fest-registrations?')),
    ];
  }, [siteData, links]);
  const [, name] = options.find(([to]) => to === path) || ['', path];
  const isEvent = path.startsWith('/e/');
  const valid = path.startsWith('/') || Boolean(safeLink(path));
  return (
    <>
      <PageHeader title="QR codes" text="Make a QR code for a page or event, download it and place it on your poster." />
      <section className="adm-card">
        <Field
          label="What should the code open?"
          options={options}
          allowCustom
          customLabel="Another address..."
          customPlaceholder="https://..."
          value={path}
          onChange={setPath}
          note={path && !valid ? 'This address will not work. Start it with https:// or choose a page.' : undefined}
        />
        {path && valid && (
          <QrMaker key={isEvent ? path : 'page'} path={path} name={name.replace(/^(Event|Fest event|Page): /, '')} caption={isEvent ? 'Scan to register' : ''} />
        )}
      </section>
    </>
  );
}
