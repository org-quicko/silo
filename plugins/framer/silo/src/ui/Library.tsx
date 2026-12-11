import { framer, useIsAllowedTo, type CanvasNode, type ComponentInstanceNode } from '@framer/plugin';
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ensureSiloMediaComponent,
  insertAsset,
  isSiloMediaInstance,
  replaceAsset,
} from '../framer/silo-media';
import { canDelete, canUpload, SiloError, type SiloAsset, type SiloClient, type SiloSession } from '../silo/client';
import { AssetTile } from './AssetTile';
import { ConfirmDelete, type DeleteTarget } from './ConfirmDelete';
import { TrashIcon } from './TrashIcon';

interface Props {
  client: SiloClient;
  session: SiloSession;
  /** Called when Silo stops accepting the key mid-session, so the app can re-check it. */
  onKeyRejected: () => void;
}

type Kind = '' | 'image' | 'video';

interface Upload {
  id: string;
  name: string;
  state: 'uploading' | 'done' | 'failed';
  message?: string;
}

const PAGE_SIZE = 48;

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Videos' },
];

/** `a/b/c` → `a/b`; a top-level folder's parent is `''`. */
function parentOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function NewFolderIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
        d="M1.5 3.5a1 1 0 0 1 1-1h3.6l1.4 1.5h6a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1Z"
      />
      <path stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" d="M8 6.5v4.5M5.75 8.75h4.5" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg width="36" height="30" viewBox="0 0 36 30" aria-hidden="true">
      <path
        fill="currentColor"
        d="M3 0h10.2c.8 0 1.6.3 2.1.9L18 3.6h15a3 3 0 0 1 3 3V27a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z"
      />
    </svg>
  );
}

/** Not supported yet: Silo refuses SVG by default, and the component would need to sanitise it. */
const UNSUPPORTED_EXTENSIONS = ['svg'];

function useSelection() {
  const [selection, setSelection] = useState<CanvasNode[]>([]);
  useEffect(() => framer.subscribeToSelection(setSelection), []);
  return selection;
}

function errorMessage(error: unknown): string {
  if (error instanceof SiloError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong.';
}

export function Library({ client, session, onKeyRejected }: Props) {
  const uploadAllowed = canUpload(session);
  const deleteAllowed = canDelete(session);
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget | null>(null);
  const canInsert = useIsAllowedTo('addComponentInstance');
  const canReplace = useIsAllowedTo('Node.setAttributes');
  const canCreateComponent = useIsAllowedTo('createCodeFile');

  const selection = useSelection();
  const selectedSiloLayers = selection.filter(isSiloMediaInstance) as ComponentInstanceNode[];

  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  const [kind, setKind] = useState<Kind>('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [assets, setAssets] = useState<SiloAsset[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const [insertUrl, setInsertUrl] = useState<string | null>(null);
  const [componentError, setComponentError] = useState<string | null>(null);

  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragOver, setDragOver] = useState(false);
  /** The name being typed into a new folder tile, or null when not creating one. */
  const [newFolder, setNewFolder] = useState<{ name: string; busy: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const handleError = useCallback(
    (error: unknown) => {
      if (error instanceof SiloError && error.kind === 'invalid-key') onKeyRejected();
      return errorMessage(error);
    },
    [onKeyRejected],
  );

  // Add or update the Silo Media component as soon as the plugin opens, so drag and drop works
  // straight away.
  useEffect(() => {
    if (!canCreateComponent) return;
    let cancelled = false;
    ensureSiloMediaComponent().then(
      (url) => !cancelled && setInsertUrl(url),
      (error: unknown) => !cancelled && setComponentError(errorMessage(error)),
    );
    return () => {
      cancelled = true;
    };
  }, [canCreateComponent]);

  const searching = debouncedSearch.trim() !== '';
  const subfolders = searching ? [] : folders.filter((f) => parentOf(f) === folder);
  const folderName = folder ? nameOf(folder) : 'Library';

  const openFolder = (path: string) => {
    setFolder(path);
    setSearch('');
    setDebouncedSearch('');
    setNewFolder(null);
  };

  const startNewFolder = () => {
    setSearch('');
    setDebouncedSearch('');
    setNewFolder({ name: '', busy: false });
  };

  const createFolder = async (event: FormEvent) => {
    event.preventDefault();
    if (!newFolder || newFolder.busy) return;
    const name = newFolder.name.trim();
    if (!name) {
      setNewFolder(null);
      return;
    }
    if (name.includes('/')) {
      void framer.notify(`A folder name can't contain "/".`, { variant: 'error' });
      return;
    }
    setNewFolder({ name, busy: true });
    try {
      const created = await client.createFolder(folder ? `${folder}/${name}` : name);
      setFolders((current) => (current.includes(created) ? current : [...current, created].sort()));
      openFolder(created);
    } catch (error) {
      setNewFolder({ name, busy: false });
      void framer.notify(handleError(error), { variant: 'error' });
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    client.folders().then(setFolders, () => setFolders([]));
  }, [client, reload]);

  // First page whenever the filters change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setListError(null);
    client
      .media({
        folder,
        recursive: searching,
        search: debouncedSearch,
        kind: kind || undefined,
        limit: PAGE_SIZE,
        offset: 0,
      })
      .then(
        (page) => {
          if (cancelled) return;
          setAssets(page.items);
          setTotal(page.total);
        },
        (error: unknown) => !cancelled && setListError(handleError(error)),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [client, folder, searching, debouncedSearch, kind, reload, handleError]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const page = await client.media({
        folder,
        recursive: searching,
        search: debouncedSearch,
        kind: kind || undefined,
        limit: PAGE_SIZE,
        offset: assets.length,
      });
      setAssets((current) => [...current, ...page.items]);
      setTotal(page.total);
    } catch (error) {
      setListError(handleError(error));
    } finally {
      setLoading(false);
    }
  };

  const placeAsset = async (asset: SiloAsset) => {
    try {
      if (selectedSiloLayers.length) {
        if (!canReplace) return;
        await replaceAsset(selectedSiloLayers, asset);
        void framer.notify(
          selectedSiloLayers.length === 1
            ? `Swapped to ${asset.filename}`
            : `Swapped ${selectedSiloLayers.length} layers to ${asset.filename}`,
          { variant: 'success' },
        );
        return;
      }
      if (!canInsert) return;
      const url = insertUrl ?? (await ensureSiloMediaComponent());
      setInsertUrl(url);
      await insertAsset(url, asset);
    } catch (error) {
      void framer.notify(errorMessage(error), { variant: 'error' });
    }
  };

  const uploadFiles = async (files: File[]) => {
    if (!files.length) return;
    if (!uploadAllowed) {
      void framer.notify(
        "This API key can't upload. Ask your Silo admin for a key with the media:create permission.",
        { variant: 'error' },
      );
      return;
    }

    const queued: (Upload & { file: File })[] = files.map((file) => ({
      id: `${file.name}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      file,
      state: 'uploading',
    }));
    setUploads((current) => [...queued.map(({ file: _file, ...rest }) => rest), ...current]);

    const setResult = (id: string, patch: Partial<Upload>) =>
      setUploads((current) => current.map((u) => (u.id === id ? { ...u, ...patch } : u)));

    let uploaded = 0;
    for (const item of queued) {
      const extension = item.name.split('.').pop()?.toLowerCase() ?? '';
      if (UNSUPPORTED_EXTENSIONS.includes(extension)) {
        setResult(item.id, { state: 'failed', message: `.${extension} files aren't supported yet.` });
        continue;
      }
      try {
        await client.upload(item.file, folder || undefined);
        uploaded++;
        setResult(item.id, { state: 'done' });
      } catch (error) {
        setResult(item.id, { state: 'failed', message: handleError(error) });
      }
    }

    if (uploaded) setReload((n) => n + 1);
    // Clear finished rows after a moment; keep failures until the person dismisses them.
    setTimeout(() => setUploads((current) => current.filter((u) => u.state !== 'done')), 3000);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    void uploadFiles(Array.from(event.dataTransfer.files));
  };

  const hint = selectedSiloLayers.length
    ? `Click a file to swap ${selectedSiloLayers.length === 1 ? 'the selected layer' : `${selectedSiloLayers.length} selected layers`}.`
    : 'Click a file to add it, or drag it onto the canvas.';

  return (
    <section
      className={`library${dragOver ? ' drag-over' : ''}`}
      onDragOver={(event) => {
        if (!uploadAllowed || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="toolbar">
        <div className="path-bar">
        <nav className="breadcrumbs" aria-label="Folder">
          <button
            className={`crumb${folder ? '' : ' crumb-current'}`}
            onClick={() => openFolder('')}
            disabled={!folder}
          >
            Library
          </button>
          {folder.split('/').filter(Boolean).map((segment, index, segments) => {
            const path = segments.slice(0, index + 1).join('/');
            const current = index === segments.length - 1;
            return (
              <span key={path} className="crumb-part">
                <span className="crumb-separator">/</span>
                <button
                  className={`crumb${current ? ' crumb-current' : ''}`}
                  onClick={() => openFolder(path)}
                  disabled={current}
                  title={segment}
                >
                  {segment}
                </button>
              </span>
            );
          })}
        </nav>
        {uploadAllowed && (
          <button
            className="icon-button"
            title={`New folder in ${folderName}`}
            aria-label={`New folder in ${folderName}`}
            onClick={startNewFolder}
            disabled={!!newFolder}
          >
            <NewFolderIcon />
          </button>
        )}
        </div>
        <input
          type="search"
          placeholder={folder ? `Search in ${folderName}` : 'Search all files'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="segmented" role="radiogroup" aria-label="Type">
          {KIND_OPTIONS.map((option) => (
            <button
              key={option.value}
              role="radio"
              aria-checked={kind === option.value}
              className={kind === option.value ? 'segment segment-active' : 'segment'}
              onClick={() => setKind(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {uploadAllowed ? (
          <button className="framer-button-primary" onClick={() => fileInput.current?.click()}>
            Upload to {folderName}
          </button>
        ) : (
          <p className="notice notice-warning">
            This key can browse but not upload. Ask your Silo admin for a key with the media:create
            permission.
          </p>
        )}
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="image/*,video/*,.pdf"
          // Opened by the Upload button. An inline style, because the plugin stylesheet can
          // override the plain `hidden` attribute and show the browser's own file button.
          style={{ display: 'none' }}
          onChange={(e) => {
            void uploadFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
      </div>

      {!canCreateComponent && !insertUrl && (
        <p className="notice notice-warning">
          You don't have permission to add code components in this project, so files can't be
          placed yet. Ask a project editor to open the Silo plugin once.
        </p>
      )}
      {componentError && <p className="notice notice-error">{componentError}</p>}

      {uploads.length > 0 && (
        <ul className="uploads">
          {uploads.map((u) => (
            <li key={u.id} className={`upload upload-${u.state}`}>
              <span className="upload-name">{u.name}</span>
              <span className="upload-state">
                {u.state === 'uploading' ? 'Uploading…' : u.state === 'done' ? 'Uploaded' : u.message}
              </span>
              {u.state === 'failed' && (
                <button
                  className="link-button"
                  aria-label="Dismiss"
                  onClick={() => setUploads((current) => current.filter((x) => x.id !== u.id))}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {listError ? (
        <div className="notice notice-error">
          <p>{listError}</p>
          <button onClick={() => setReload((n) => n + 1)}>Try again</button>
        </div>
      ) : (
        <>
          <div className="grid">
            {newFolder && (
              <form className="tile" onSubmit={createFolder}>
                <div className="tile-preview tile-folder tile-folder-new">
                  <FolderIcon />
                </div>
                <input
                  className="tile-name-input"
                  autoFocus
                  placeholder="Folder name"
                  value={newFolder.name}
                  disabled={newFolder.busy}
                  onChange={(e) => setNewFolder({ ...newFolder, name: e.target.value })}
                  onKeyDown={(e) => e.key === 'Escape' && setNewFolder(null)}
                  onBlur={() => !newFolder.busy && !newFolder.name.trim() && setNewFolder(null)}
                />
              </form>
            )}
            {subfolders.map((path) => (
              <div key={path} className="tile">
                <button className="tile-preview tile-folder" onClick={() => openFolder(path)} title={path}>
                  <FolderIcon />
                </button>
                <div className="tile-meta">
                  <span className="tile-name" title={nameOf(path)}>
                    {nameOf(path)}
                  </span>
                  {deleteAllowed && (
                    <button
                      className="icon-button icon-button-small icon-button-danger"
                      title={`Delete folder ${nameOf(path)}`}
                      aria-label={`Delete folder ${nameOf(path)}`}
                      onClick={() => setPendingDelete({ type: 'folder', path })}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {assets.map((asset) => (
              <AssetTile
                key={asset.id}
                asset={asset}
                insertUrl={insertUrl}
                onUse={placeAsset}
                onDelete={
                  deleteAllowed ? (target) => setPendingDelete({ type: 'file', asset: target }) : undefined
                }
              />
            ))}
          </div>
          {!loading && !newFolder && assets.length === 0 && subfolders.length === 0 && (
            <p className="status">
              {searching || kind
                ? 'No files match.'
                : folder
                  ? uploadAllowed
                    ? 'This folder is empty. Upload or drop files here.'
                    : 'This folder is empty.'
                : uploadAllowed
                  ? 'No files yet. Upload or drop files here.'
                  : 'No files yet.'}
            </p>
          )}
          {loading && <p className="status">Loading…</p>}
          {!loading && assets.length < total && (
            <button className="load-more" onClick={loadMore}>
              Load more ({total - assets.length} left)
            </button>
          )}
        </>
      )}

      <footer className="footer">{hint}</footer>
      {pendingDelete && (
        <ConfirmDelete
          target={pendingDelete}
          client={client}
          session={session}
          onClose={() => setPendingDelete(null)}
          onDeleted={() => {
            setPendingDelete(null);
            setReload((n) => n + 1);
          }}
          onError={handleError}
        />
      )}
      {dragOver && <div className="drop-overlay">Drop to upload to {folderName}</div>}
    </section>
  );
}
