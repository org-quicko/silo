import { useEffect, useRef, useState } from 'react';
import { hostName, type SiloConnection } from '../silo/connections';

interface Props {
  connections: SiloConnection[];
  active: SiloConnection;
  onSelect: (connection: SiloConnection) => void;
  onRemove: (connection: SiloConnection) => void;
  onAdd: () => void;
}

/**
 * Picks the Silo to browse. Each row is the address, with a check on the current one; hovering a
 * row swaps the check for a remove button.
 */
export function InstanceMenu({ connections, active, onSelect, onRemove, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="instance-menu" ref={root}>
      <button
        className="instance-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="instance-label">{hostName(active.url)}</span>
        <Chevron />
      </button>

      {open && (
        <div className="instance-list" role="menu">
          {connections.map((connection) => {
            const host = hostName(connection.url);
            const current = connection.id === active.id;
            return (
              <div key={connection.id} className="instance-row">
                <button
                  role="menuitemradio"
                  aria-checked={current}
                  className="instance-item"
                  onClick={() => {
                    onSelect(connection);
                    setOpen(false);
                  }}
                >
                  <span className="instance-label">{host}</span>
                  {current && <Check />}
                </button>
                <button
                  className="instance-remove"
                  aria-label={`Remove ${host}`}
                  onClick={() => onRemove(connection)}
                >
                  <Cross />
                </button>
              </div>
            );
          })}
          <button
            role="menuitem"
            className="instance-item instance-add"
            onClick={() => {
              setOpen(false);
              onAdd();
            }}
          >
            <span className="instance-label">Connect another Silo…</span>
          </button>
        </div>
      )}
    </div>
  );
}

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg className="instance-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Cross() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
