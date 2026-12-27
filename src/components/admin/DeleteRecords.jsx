import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from './AdminUI';

/** Deleting rows of a list, one or many: the same question and the same steps on every screen. */

function DeleteDialog({ rows, note, tip, busy, onConfirm, onClose }) {
  const ref = useRef(null);
  const cancel = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
    cancel.current.focus();
  }, []);
  const n = rows.length;
  return (
    <dialog
      ref={ref}
      className="adm-dialog adm-dialog--ask"
      aria-labelledby="adm-delete-title"
      onCancel={(e) => busy && e.preventDefault()}
      onClose={onClose}
    >
      <div className="adm-dialog-head">
        <h3 id="adm-delete-title">{n === 1 ? `Delete ${rows[0].name}?` : `Delete these ${n}?`}</h3>
      </div>
      <div className="adm-dialog-body">
        {n > 1 && <p className="adm-dialog-names">{rows.map((r) => r.name).join(', ')}</p>}
        <p>{note}</p>
        <p className="adm-bad"><strong>This cannot be undone.</strong> {tip}</p>
      </div>
      <div className="adm-dialog-foot">
        <Button ref={cancel} disabled={Boolean(busy)} onClick={() => ref.current.close()}>Cancel</Button>
        <Button variant="danger-solid" icon={Trash2} disabled={Boolean(busy)} onClick={onConfirm}>
          {busy || (n === 1 ? 'Delete' : `Delete ${n}`)}
        </Button>
      </div>
    </dialog>
  );
}

/**
 * ask(rows) opens the question, `dialog` has to be on the page.
 * rows     [{ id, name }]
 * note     what goes with them, or a function of the rows
 * tip      how to keep a copy first, '' where there is no list to export
 * remove   (ids) => the server's answer
 * onDone   shows the list again, also when something went wrong halfway
 */
export function useDelete({ remove, note, tip = 'Export CSV first if you want to keep a copy.', showToast, onDone }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState('');

  const confirm = async () => {
    let done = 0;
    let filesLeft = 0;
    try {
      // A few at a time, so one slow answer cannot lose the rest
      for (let i = 0; i < rows.length; i += 25) {
        const ids = rows.slice(i, i + 25).map((r) => r.id);
        setBusy(rows.length > 25 ? `${i} of ${rows.length} deleted...` : 'Deleting...');
        filesLeft += (await remove(ids)).filesLeft || 0;
        done += ids.length;
      }
      const what = rows.length === 1 ? `${rows[0].name} deleted.` : `${rows.length} deleted.`;
      if (filesLeft) showToast(`${what} ${filesLeft === 1 ? '1 file is' : `${filesLeft} files are`} still in Google Drive. Please delete them there.`, 'error');
      else showToast(what);
    } catch (err) {
      showToast(rows.length > 1 ? `${err.message} ${done} of ${rows.length} were deleted.` : err.message, 'error');
    }
    setBusy('');
    setRows(null);
    onDone();
  };

  return {
    ask: setRows,
    dialog: rows && (
      <DeleteDialog rows={rows} note={typeof note === 'function' ? note(rows) : note} tip={tip} busy={busy} onConfirm={confirm} onClose={() => setRows(null)} />
    ),
  };
}

/** For the bar above a list: deletes the ticked rows. */
export function DeleteTicked({ rows, onAsk, disabled }) {
  return (
    <Button size="sm" variant="danger" icon={Trash2} disabled={!rows.length || disabled} onClick={() => onAsk(rows)}>
      Delete ({rows.length})
    </Button>
  );
}
