import { useCallback, useEffect, useMemo, useState } from 'react';
import { SiloClient, SiloError, type SiloSession } from './silo/client';
import {
  loadConnections,
  newConnectionId,
  saveConnections,
  type SiloConnection,
} from './silo/connections';
import { ConnectForm } from './ui/ConnectForm';
import { InstanceMenu } from './ui/InstanceMenu';
import { Library } from './ui/Library';

type SessionState =
  | { status: 'checking' }
  | { status: 'ready'; session: SiloSession }
  | { status: 'failed'; error: SiloError };

type Screen = { name: 'library' } | { name: 'connect'; editing?: SiloConnection };


export function App() {
  const [{ connections, activeId }, setState] = useState(loadConnections);
  const [screen, setScreen] = useState<Screen>(() =>
    connections.length ? { name: 'library' } : { name: 'connect' },
  );
  const [session, setSession] = useState<SessionState>({ status: 'checking' });
  const [sessionCheck, setSessionCheck] = useState(0);

  const active = connections.find((c) => c.id === activeId) ?? null;
  const client = useMemo(
    () => (active ? new SiloClient(active.url, active.apiKey) : null),
    [active],
  );

  const update = useCallback((next: { connections: SiloConnection[]; activeId: string | null }) => {
    saveConnections(next);
    setState(next);
  }, []);

  // Check the key every time the active Silo changes, so a revoked key is caught on open.
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    setSession({ status: 'checking' });
    client.session().then(
      (result) => !cancelled && setSession({ status: 'ready', session: result }),
      (error: unknown) =>
        !cancelled &&
        setSession({
          status: 'failed',
          error:
            error instanceof SiloError
              ? error
              : new SiloError('server', 'Something went wrong talking to Silo.'),
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [client, sessionCheck]);

  const handleConnected = (connection: SiloConnection) => {
    const exists = connections.some((c) => c.id === connection.id);
    update({
      connections: exists
        ? connections.map((c) => (c.id === connection.id ? connection : c))
        : [...connections, connection],
      activeId: connection.id,
    });
    setScreen({ name: 'library' });
    setSessionCheck((n) => n + 1);
  };

  const disconnect = (connection: SiloConnection) => {
    const rest = connections.filter((c) => c.id !== connection.id);
    update({ connections: rest, activeId: rest[0]?.id ?? null });
    if (!rest.length) setScreen({ name: 'connect' });
  };

  if (screen.name === 'connect' || !active || !client) {
    return (
      <ConnectForm
        initial={screen.name === 'connect' ? screen.editing : undefined}
        newId={newConnectionId}
        onConnected={handleConnected}
        onCancel={connections.length ? () => setScreen({ name: 'library' }) : undefined}
      />
    );
  }

  return (
    <main className="app">
      <header className="header">
        <InstanceMenu
          connections={connections}
          active={active}
          onSelect={(connection) => update({ connections, activeId: connection.id })}
          onRemove={disconnect}
          onAdd={() => setScreen({ name: 'connect' })}
        />
      </header>

      {session.status === 'checking' && <p className="status">Connecting to Silo…</p>}

      {session.status === 'failed' && (
        <div className="notice notice-error">
          <p>{session.error.message}</p>
          <div className="notice-actions">
            {session.error.kind === 'invalid-key' || session.error.kind === 'not-silo' ? (
              <button
                className="framer-button-primary"
                onClick={() => setScreen({ name: 'connect', editing: active })}
              >
                {session.error.kind === 'invalid-key' ? 'Enter a new key' : 'Change address'}
              </button>
            ) : (
              <button className="framer-button-primary" onClick={() => setSessionCheck((n) => n + 1)}>
                Try again
              </button>
            )}
          </div>
        </div>
      )}

      {session.status === 'ready' && (
        <Library
          key={active.id}
          client={client}
          session={session.session}
          onKeyRejected={() => setSessionCheck((n) => n + 1)}
        />
      )}
    </main>
  );
}
