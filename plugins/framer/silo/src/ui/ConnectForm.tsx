import { useState, type FormEvent } from 'react';
import { canUpload, normalizeSiloUrl, SiloClient, SiloError } from '../silo/client';
import type { SiloConnection } from '../silo/connections';

interface Props {
  /** Set when fixing an existing connection (new key or address). */
  initial?: SiloConnection;
  newId: () => string;
  onConnected: (connection: SiloConnection) => void;
  onCancel?: () => void;
}

export function ConnectForm({ initial, newId, onConnected, onCancel }: Props) {
  const [url, setUrl] = useState(initial?.url ?? '');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setWarning(null);
    setBusy(true);
    try {
      const baseUrl = normalizeSiloUrl(url);
      const key = apiKey.trim();
      if (!key) throw new SiloError('invalid-key', 'Paste your Silo API key.');

      const session = await new SiloClient(baseUrl, key).session();
      const connection: SiloConnection = {
        id: initial?.id ?? newId(),
        url: baseUrl,
        apiKey: key,
        keyLabel: session.label,
      };

      if (!canUpload(session)) {
        // Browsing works with any key, so connect anyway and say what's missing.
        setWarning(
          "Connected, but this key can't upload. You can still browse and place files. Ask your Silo admin for a key with the media:create permission to upload.",
        );
        setTimeout(() => onConnected(connection), 2500);
        return;
      }
      onConnected(connection);
    } catch (caught) {
      setError(caught instanceof SiloError ? caught.message : 'Something went wrong talking to Silo.');
      setBusy(false);
    }
  };

  return (
    <main className="app connect">
      <h1>{initial ? 'Reconnect to Silo' : 'Connect to Silo'}</h1>
      <p className="muted">
        Use files from your Silo media library in Framer. Your key stays in this browser only; it is
        never saved in the Framer project.
      </p>
      <form onSubmit={submit} className="form">
        <label>
          <span>Silo address</span>
          <input
            type="text"
            value={url}
            placeholder="silo.example.com"
            autoComplete="url"
            spellCheck={false}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
          />
        </label>
        <label>
          <span>API key</span>
          <input
            type="password"
            value={apiKey}
            placeholder="silo_…"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setApiKey(e.target.value)}
            disabled={busy}
          />
        </label>
        <p className="hint">
          The address is the one you open Silo in. Ask your Silo admin for an API key with the
          media:create permission.
        </p>
        {error && <p className="notice notice-error">{error}</p>}
        {warning && <p className="notice notice-warning">{warning}</p>}
        <div className="form-actions">
          {onCancel && (
            <button type="button" onClick={onCancel} disabled={busy && !warning}>
              Cancel
            </button>
          )}
          <button type="submit" className="framer-button-primary" disabled={busy || !url || !apiKey}>
            {busy && !warning ? 'Checking…' : 'Connect'}
          </button>
        </div>
      </form>
    </main>
  );
}
