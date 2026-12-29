import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { groupLinksForEditor, normalizeGroupLinks } from '../../utils/groupLinks';
import { Actions, Button, EditorForm, Field, TypedElsewhere } from './AdminUI';
import GroupLinksEditor from './GroupLinksEditor';

const EVERYONE = 'everyone';

/** What is behind each kind of "after": where it is stored, and how to call it. */
const KINDS = {
  membership: {
    title: 'After applying',
    note: 'Links and notes students get right after they apply. Each student sees those of their plan first, then those for everyone.',
    everyone: 'Everyone who applies',
    everyoneNote: 'Every student sees this, whatever their plan is.',
    oneNote: 'Only students with this plan see this. The links for everyone come below it.',
    linkName: 'Join IETE–ISF Members WhatsApp Group',
    placeholder: 'e.g. Check your portal for your interview date & time.',
  },
  vault: {
    title: 'After an order',
    note: 'Links and notes a member gets right after an order. They see those of the items they bought first, then those for every order.',
    everyone: 'Every order (merch and IDs)',
    everyoneNote: 'Shown after every Vault order, of merch and of IDs.',
    oneNote: 'Only members who order this item see this. The links for every order come below it.',
    linkName: 'Join IETE Vault Updates Group',
    placeholder: 'e.g. Batch printing takes 5 days. Pickup is from 1 to 4 PM.',
  },
};

const linksOf = (list) => normalizeGroupLinks(list);

/** "2 links: Group, Rulebook. With a note." */
function summary({ groupLinks, instructions }) {
  const links = linksOf(groupLinks);
  const names = links.map((l) => l.label).join(', ');
  const note = String(instructions || '').trim();
  return [links.length ? `${links.length} ${links.length === 1 ? 'link' : 'links'}: ${names}` : 'No links', note && 'with a note'].filter(Boolean).join(', ');
}

/** In the form of a plan or product: what students get afterwards, and the way to change it. */
export function AfterLine({ kind, item, isNew, onOpen }) {
  const { title } = KINDS[kind];
  return (
    <TypedElsewhere label={title} button="Change" onOpen={isNew ? undefined : onOpen}>
      {isNew ? `Links and notes can be added in the "${title}" tab once this is saved.` : `${summary(item)}.`}
    </TypedElsewhere>
  );
}

function AfterForm({ kind, name, links: saved, instructions: savedNote, everyone, onSave, onClose }) {
  const words = KINDS[kind];
  const linkName = everyone ? words.linkName : `Join ${name} WhatsApp Group`;
  const [links, setLinks] = useState(() => groupLinksForEditor(saved, '', linkName));
  const [instructions, setInstructions] = useState(savedNote || '');

  const save = (e) => {
    e.preventDefault();
    onSave(normalizeGroupLinks(links, '', linkName), instructions.trim());
    onClose();
  };

  return (
    <EditorForm title={`${words.title}: ${name}`} note={everyone ? words.everyoneNote : words.oneNote} onSubmit={save} onCancel={onClose}>
      <GroupLinksEditor links={links} onChange={setLinks} title="Links" labelPlaceholder={`e.g. ${linkName}`} />
      <Field label="Important instructions (optional)" wide rows={3} placeholder={words.placeholder} value={instructions} onChange={setInstructions} />
    </EditorForm>
  );
}

/**
 * The one place for what students see after applying or ordering: for everyone, and for each plan or
 * product. `section` is the list the plans or products are in. The open one is in the address
 * (place.item), so other screens can lead here.
 */
export default function NextSteps({ kind, section, place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const words = KINDS[kind];
  const items = siteData[section] || [];
  const about = siteData.aboutConfig;
  const forEveryone = { groupLinks: about[`${kind}GroupLinks`], instructions: about[`${kind}Instructions`] };
  const list = () => setPlace({ tab: place.tab, view: 'after' });

  if (place.item === EVERYONE) {
    return (
      <AfterForm
        key={EVERYONE}
        kind={kind}
        everyone
        name={words.everyone}
        links={forEveryone.groupLinks}
        instructions={forEveryone.instructions}
        onClose={list}
        onSave={(groupLinks, instructions) =>
          updateSection('aboutConfig', (now) => ({ ...now, [`${kind}GroupLinks`]: groupLinks, [`${kind}Instructions`]: instructions }), `${words.title}: ${words.everyone}`)
        }
      />
    );
  }
  const open = items.find((x) => x.id === place.item);
  if (open) {
    const name = open.name || open.title;
    return (
      <AfterForm
        key={open.id}
        kind={kind}
        name={name}
        links={open.groupLinks}
        instructions={open.instructions}
        onClose={list}
        onSave={(groupLinks, instructions) =>
          updateSection(section, (now) => now.map((x) => (x.id === open.id ? { ...x, groupLinks, instructions } : x)), `${words.title}: ${name}`)
        }
      />
    );
  }

  return (
    <>
      <p className="adm-event-hint">{words.note}</p>
      <div className="adm-list">
        {[[EVERYONE, words.everyone, forEveryone], ...items.map((x) => [x.id, x.name || x.title, x])].map(([id, name, value]) => (
          <div key={id} className="adm-item">
            <div className="adm-item-body">
              <div>
                <h3>{name}</h3>
                <div>{summary(value)}</div>
              </div>
            </div>
            <Actions>
              <Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: place.tab, view: 'after', item: id })} aria-label={`Edit ${name}`}>Edit</Button>
            </Actions>
          </div>
        ))}
      </div>
    </>
  );
}
