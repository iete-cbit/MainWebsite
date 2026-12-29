import React from 'react';
import { Copy, Link2, Link2Off, MessageCircle } from 'lucide-react';
import { Button } from './AdminUI';
import { useAddress } from './QrCodes';

/**
 * A link for people outside the group, who join without an account: made here, and sent on by the admin.
 * path   its address on this website, or '' while there is none
 * offer  what is said before there is one, `text` and `note` once there is one
 * words  (address) => the whole invitation
 */
export default function GuestLink({ path, name, offer, text, note, words, busy, showToast, onMake, onStop }) {
  const address = useAddress(path || '/');
  if (!path) {
    return (
      <div className="adm-person-told">
        <p>{offer}</p>
        <Button size="sm" icon={Link2} disabled={busy} onClick={onMake}>Make a link</Button>
      </div>
    );
  }
  const invitation = words(address);
  const copy = async (what, done) => {
    try {
      await navigator.clipboard.writeText(what);
      showToast(done);
    } catch {
      window.prompt('Copy this:', what);
    }
  };
  return (
    <div className="adm-mt-mails">
      <p><strong>Link for guests.</strong> {text}</p>
      {/^https?:\/\/(localhost|127\.)/.test(address) && <p className="adm-warn">This is the test website on your computer. Share the link from the live website, or others cannot open it.</p>}
      <input className="adm-input" readOnly value={address} aria-label={`Guest link for ${name}`} onFocus={(e) => e.target.select()} />
      <div className="adm-mt-share">
        <Button size="sm" variant="primary" icon={Copy} onClick={() => copy(address, 'Link copied. Send it only to the people you want to invite.')}>Copy link</Button>
        <Button size="sm" icon={Copy} onClick={() => copy(invitation, 'Invitation copied, with the link.')}>Copy invitation</Button>
        <a className="adm-btn adm-btn--secondary adm-btn--sm" href={`https://wa.me/?text=${encodeURIComponent(invitation)}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> WhatsApp</a>
        <Button size="sm" variant="danger" icon={Link2Off} disabled={busy} onClick={onStop}>Turn off link</Button>
      </div>
      <p className="adm-muted">{note}</p>
    </div>
  );
}
