/**
 * The Silo instances this person has connected, with their API keys.
 *
 * Kept in this browser's local storage for the plugin only. Keys are never written to the Framer
 * project, so teammates each connect with their own key and never see anyone else's.
 */

export interface SiloConnection {
  id: string;
  url: string;
  apiKey: string;
  /** The key's label in Silo, shown so people can tell keys apart. */
  keyLabel: string;
}

interface StoredState {
  connections: SiloConnection[];
  activeId: string | null;
}

const STORAGE_KEY = 'silo-plugin.connections.v1';

export function loadConnections(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { connections: [], activeId: null };
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    const connections = Array.isArray(parsed.connections)
      ? parsed.connections.filter(
          (c): c is SiloConnection =>
            !!c && typeof c.id === 'string' && typeof c.url === 'string' && typeof c.apiKey === 'string',
        )
      : [];
    const activeId = connections.some((c) => c.id === parsed.activeId)
      ? (parsed.activeId as string)
      : (connections[0]?.id ?? null);
    return { connections, activeId };
  } catch {
    return { connections: [], activeId: null };
  }
}

export function saveConnections(state: StoredState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked (private windows, strict settings). The plugin still works for this
    // session; the person just has to connect again next time.
  }
}

export function newConnectionId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function hostName(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
