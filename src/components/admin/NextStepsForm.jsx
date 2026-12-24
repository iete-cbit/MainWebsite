import React, { useState } from 'react';
import { useSiteData } from '../../context/SiteDataContext';
import { groupLinksForEditor, normalizeGroupLinks } from '../../utils/groupLinks';
import { EditorForm, Field } from './AdminUI';
import GroupLinksEditor from './GroupLinksEditor';

/**
 * Links and instructions shown to every student after an order or application.
 * Stored in aboutConfig as <prefix>GroupLinks and <prefix>Instructions.
 */
export default function NextStepsForm(props) {
  const [round, setRound] = useState(0);
  return <Inner key={round} {...props} onSaved={() => setRound(round + 1)} />;
}

function Inner({ prefix, title, note, linkName, placeholder, onSaved }) {
  const { siteData, updateSection } = useSiteData();
  const config = siteData.aboutConfig || {};
  const [links, setLinks] = useState(() =>
    groupLinksForEditor(config[`${prefix}GroupLinks`], config[`${prefix}WhatsappLink`], linkName)
  );
  const [instructions, setInstructions] = useState(config[`${prefix}Instructions`] || '');

  const save = (e) => {
    e.preventDefault();
    const clean = normalizeGroupLinks(links, '', linkName);
    updateSection(
      'aboutConfig',
      (prev) => ({
        ...prev,
        [`${prefix}WhatsappLink`]: clean[0]?.url || '',
        [`${prefix}GroupLinks`]: clean,
        [`${prefix}Instructions`]: instructions.trim(),
        membershipOpen: prev?.membershipOpen ?? true,
      }),
      title
    );
    onSaved();
  };

  return (
    <EditorForm title={title} note={note} onSubmit={save}>
      <GroupLinksEditor links={links} onChange={setLinks} title="Links" labelPlaceholder={`e.g. ${linkName}`} />
      <Field
        label="Important instructions (optional)"
        wide
        rows={2}
        placeholder={placeholder}
        value={instructions}
        onChange={setInstructions}
      />
    </EditorForm>
  );
}
