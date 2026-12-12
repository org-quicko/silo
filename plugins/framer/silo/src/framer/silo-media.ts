import {
  framer,
  isCodeFileComponentExport,
  isComponentInstanceNode,
  type CanvasNode,
  type CodeFile,
  type ComponentInstanceNode,
} from '@framer/plugin';
import componentSource from '../../component/SiloMedia.tsx?raw';
import { mediaKind, type SiloAsset } from '../silo/client';

/**
 * Installs the Silo Media code component in the open project, keeps it current, and places or
 * updates instances of it on the canvas.
 */

const FILE_NAME = 'SiloMedia.tsx';
const VERSION_PATTERN = /silo-media-version:\s*(\d+)/;
const BUNDLED_VERSION = versionOf(componentSource);

/** The prop the component reads its URL from. Also how the plugin recognises its instances. */
export const SRC_CONTROL = 'siloSrc';

/** Largest width an inserted layer starts at, so a 4000px photo doesn't fill the canvas. */
const MAX_INSERT_WIDTH = 600;

function versionOf(source: string): number {
  const match = VERSION_PATTERN.exec(source);
  return match ? Number(match[1]) : 0;
}

/**
 * Returns the component's insert URL, adding the code file to the project the first time and
 * updating it when this plugin carries a newer version.
 */
export function ensureSiloMediaComponent(): Promise<string> {
  // One install at a time: two overlapping calls would both see no file and add it twice.
  pending ??= installComponent().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}

let pending: Promise<string> | null = null;

async function installComponent(): Promise<string> {
  const files = await framer.getCodeFiles();
  let file: CodeFile | null =
    files.find((f) => f.name === FILE_NAME || f.path.endsWith(`/${FILE_NAME}`)) ?? null;

  if (!file) {
    file = await framer.createCodeFile(FILE_NAME, componentSource);
  } else if (versionOf(file.content) < BUNDLED_VERSION) {
    file = await file.setFileContent(componentSource);
  }

  return waitForInsertUrl(file);
}

/** A new or changed code file takes a moment to compile before it exports a component. */
async function waitForInsertUrl(file: CodeFile): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const current = attempt === 0 ? file : await framer.getCodeFile(file.id);
    const component = current?.exports.find(isCodeFileComponentExport);
    if (component) return component.insertURL;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `The ${FILE_NAME} component didn't finish loading. Open it in Assets → Code to check for errors.`,
  );
}

export function isSiloMediaInstance(node: CanvasNode): node is ComponentInstanceNode {
  return isComponentInstanceNode(node) && SRC_CONTROL in (node.controls ?? {});
}

export function controlsFor(asset: SiloAsset): Record<string, unknown> {
  return {
    [SRC_CONTROL]: asset.url,
    kind: mediaKind(asset) === 'video' ? 'video' : 'image',
    // Always set, so swapping to a file without sizes clears the previous file's.
    siloSrcset: asset.srcset ?? '',
    // The URL the sizes belong to: the component drops them when the URL changes without them.
    siloSrcsetFor: asset.srcset ? asset.url : '',
  };
}

/** Reads the file's natural size so the new layer keeps its shape. */
export function measure(asset: SiloAsset): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const done = (width: number, height: number) =>
      resolve(width > 0 && height > 0 ? fit(width, height) : null);
    const timeout = setTimeout(() => resolve(null), 5000);

    if (mediaKind(asset) === 'video') {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.onloadedmetadata = () => {
        clearTimeout(timeout);
        done(video.videoWidth, video.videoHeight);
      };
      video.onerror = () => {
        clearTimeout(timeout);
        resolve(null);
      };
      video.src = asset.url;
      return;
    }

    const image = new Image();
    image.onload = () => {
      clearTimeout(timeout);
      done(image.naturalWidth, image.naturalHeight);
    };
    image.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    image.src = asset.url;
  });
}

function fit(width: number, height: number) {
  const scale = Math.min(1, MAX_INSERT_WIDTH / width);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export function layerAttributes(
  asset: SiloAsset,
  size: { width: number; height: number } | null,
) {
  return {
    name: asset.filename,
    controls: { ...controlsFor(asset), alt: '' },
    ...(size ? { width: `${size.width}px` as const, height: `${size.height}px` as const } : {}),
  };
}

export async function insertAsset(insertUrl: string, asset: SiloAsset): Promise<void> {
  const size = await measure(asset);
  const node = await framer.addComponentInstance({
    url: insertUrl,
    attributes: layerAttributes(asset, size),
  });
  await framer.setSelection(node.id);
}

/** Points the selected Silo Media layers at a different file, keeping their other settings. */
export async function replaceAsset(nodes: ComponentInstanceNode[], asset: SiloAsset): Promise<void> {
  await Promise.all(
    nodes.map((node) =>
      node.setAttributes({ controls: { ...node.controls, ...controlsFor(asset) } }),
    ),
  );
}
