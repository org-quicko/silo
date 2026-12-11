import { framer } from '@framer/plugin';
import { useEffect, useRef, useState } from 'react';
import { layerAttributes } from '../framer/silo-media';
import { mediaKind, type SiloAsset } from '../silo/client';
import { TrashIcon } from './TrashIcon';

interface Props {
  asset: SiloAsset;
  /** The Silo Media component's insert URL; dragging is enabled once it's known. */
  insertUrl: string | null;
  onUse: (asset: SiloAsset) => void;
  /** Shown only when the key may delete. */
  onDelete?: (asset: SiloAsset) => void;
}

const MAX_TILE_SIZE = 600;

export function AssetTile({ asset, insertUrl, onUse, onDelete }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const size = useRef<{ width: number; height: number } | null>(null);
  const kind = mediaKind(asset);
  const [copied, setCopied] = useState(false);

  const remember = (width: number, height: number) => {
    if (!width || !height) return;
    const scale = Math.min(1, MAX_TILE_SIZE / width);
    size.current = { width: Math.round(width * scale), height: Math.round(height * scale) };
  };

  useEffect(() => {
    const element = ref.current;
    if (!element || !insertUrl || kind === 'other') return;
    return framer.makeDraggable(element, () => ({
      type: 'componentInstance',
      url: insertUrl,
      attributes: layerAttributes(asset, size.current),
      ...(kind === 'image' ? { previewImage: asset.url } : {}),
    }));
  }, [asset, insertUrl, kind]);

  const copyUrl = async () => {
    await copyText(asset.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="tile">
      <button
        ref={ref}
        className="tile-preview"
        title={asset.filename}
        disabled={kind === 'other'}
        onClick={() => onUse(asset)}
      >
        {kind === 'image' && (
          <img
            src={asset.url}
            alt=""
            loading="lazy"
            draggable={false}
            onLoad={(e) => remember(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
          />
        )}
        {kind === 'video' && (
          <>
            <video
              src={asset.url}
              muted
              preload="metadata"
              onLoadedMetadata={(e) => remember(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
            />
            <span className="badge">Video</span>
          </>
        )}
        {kind === 'other' && <span className="file-ext">{extensionOf(asset.filename)}</span>}
      </button>
      <div className="tile-meta">
        <span className="tile-name" title={asset.filename}>
          {asset.filename}
        </span>
        <div className="tile-actions">
          <button className="link-button" onClick={copyUrl} title="Copy URL, e.g. to paste into a CMS field">
            {copied ? 'Copied' : 'Copy URL'}
          </button>
          {onDelete && (
            <button
              className="icon-button icon-button-small icon-button-danger"
              title={`Delete ${asset.filename}`}
              aria-label={`Delete ${asset.filename}`}
              onClick={() => onDelete(asset)}
            >
              <TrashIcon />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function extensionOf(filename: string): string {
  const extension = filename.split('.').pop();
  return extension && extension !== filename ? extension.toUpperCase() : 'FILE';
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // The plugin runs in an iframe where the async clipboard can be blocked; fall back below.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}
