import { framer } from '@framer/plugin';
import { useEffect, useState } from 'react';
import type { SiloAsset, SiloClient, SiloSession } from '../silo/client';

export type DeleteTarget = { type: 'file'; asset: SiloAsset } | { type: 'folder'; path: string };

interface Props {
  target: DeleteTarget;
  client: SiloClient;
  session: SiloSession;
  onClose: () => void;
  /** Called after a successful delete, so the library can refresh. */
  onDeleted: () => void;
  onError: (error: unknown) => string;
}

export function ConfirmDelete({ target, client, session, onClose, onDeleted, onError }: Props) {
  const [deleting, setDeleting] = useState(false);
  const name = target.type === 'file' ? target.asset.filename : target.path.split('/').pop()!;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !deleting && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleting, onClose]);

  const confirm = async () => {
    setDeleting(true);
    try {
      if (target.type === 'file') {
        await client.deleteAsset(target.asset.id);
        void framer.notify(`Deleted ${name}`, { variant: 'success' });
      } else {
        const { failed } = await client.deleteFolder(target.path);
        void framer.notify(
          failed
            ? `Deleted ${name}, apart from ${failed} ${failed === 1 ? 'file' : 'files'} that Silo entries use.`
            : `Deleted ${name}`,
          { variant: failed ? 'warning' : 'success' },
        );
      }
      onDeleted();
    } catch (error) {
      void framer.notify(onError(error), { variant: 'error' });
      setDeleting(false);
    }
  };

  const what = target.type === 'folder' ? 'This folder and everything in it' : 'This file';
  const undo = session.trash.enabled
    ? `${what} goes to Silo's trash${session.trash.retentionDays ? ` for ${session.trash.retentionDays} days` : ''}, where it can be restored.`
    : `${what} will be deleted for good: Silo's trash is off.`;

  return (
    <div className="dialog-backdrop" onClick={() => !deleting && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-labelledby="delete-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="delete-title">
          {target.type === 'folder' ? `Delete folder “${name}”?` : `Delete “${name}”?`}
        </h2>
        <p className="muted">{undo}</p>
        <div className="dialog-actions">
          <button onClick={onClose} disabled={deleting}>
            Cancel
          </button>
          <button className="button-danger" onClick={confirm} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
