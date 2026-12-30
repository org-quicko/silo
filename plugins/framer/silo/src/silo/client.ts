/**
 * A small client for the parts of Silo's HTTP API this plugin uses: checking a key, listing
 * folders and media, and uploading files. Every failure becomes a `SiloError` whose message is
 * written for the person using the plugin, not for a developer.
 */

export interface SiloAsset {
  id: string;
  url: string;
  filename: string;
  folder: string;
  size: number;
  content_type: string;
  created_at: string;
  /**
   * Smaller copies of an image for `<img srcset>`, as absolute URLs. Silo 1.9.0 and later send it
   * for a JPEG, PNG or WebP whose size it knows, and later ones for an AVIF the server can resize;
   * other files and older Silos have none.
   */
  srcset?: string;
}

export interface SiloSession {
  label: string;
  claims: string[];
  /** Whether deleted media goes to Silo's trash, and for how long it can be restored. */
  trash: { enabled: boolean; retentionDays: number | null };
}

export interface FolderDeleteResult {
  /** Files that weren't deleted, usually because Silo entries still use them. */
  failed: number;
}

export interface MediaPage {
  items: SiloAsset[];
  total: number;
}

export type SiloErrorKind =
  | 'unreachable'
  | 'not-silo'
  | 'invalid-key'
  | 'no-permission'
  | 'rejected'
  | 'in-use'
  | 'server';

export class SiloError extends Error {
  constructor(
    readonly kind: SiloErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'SiloError';
  }
}

/** The claim Silo requires to upload media. `*` is the root key, which holds every claim. */
const UPLOAD_CLAIM = 'media:create';

const DELETE_CLAIM = 'media:delete';

export function canUpload(session: SiloSession): boolean {
  return session.claims.includes('*') || session.claims.includes(UPLOAD_CLAIM);
}

export function canDelete(session: SiloSession): boolean {
  return session.claims.includes('*') || session.claims.includes(DELETE_CLAIM);
}

/**
 * Turns what a person types into a base URL: adds `https://` when no scheme is given and drops
 * any path, so pasting a link to a page in the Silo admin still works.
 */
export function normalizeSiloUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new SiloError('unreachable', 'Enter the address of your Silo.');
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new SiloError('unreachable', `"${trimmed}" isn't a web address.`);
  }
  return url.origin;
}

export class SiloClient {
  constructor(
    readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  /** Checks the key and returns what it is allowed to do. */
  async session(): Promise<SiloSession> {
    const body = await this.request<{
      label?: string;
      claims?: unknown;
      trash?: { enabled?: unknown; retention_days?: unknown };
    }>('/api/session');
    const claims = Array.isArray(body.claims)
      ? body.claims.filter((claim): claim is string => typeof claim === 'string')
      : [];
    return {
      label: body.label ?? '',
      claims,
      trash: {
        enabled: body.trash?.enabled === true,
        retentionDays:
          typeof body.trash?.retention_days === 'number' ? body.trash.retention_days : null,
      },
    };
  }

  async folders(): Promise<string[]> {
    const body = await this.request<{ items?: unknown }>('/api/media/folders');
    const items = Array.isArray(body.items) ? body.items : [];
    return items
      .filter((item): item is string => typeof item === 'string')
      .map(cleanFolder)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }

  /**
   * Lists media in a folder, newest first. `folder` is a path like `a/b`, or `''` for the top
   * level. Without `recursive`, only the files directly in that folder; with it, everything
   * inside it too (for the top level, the whole library).
   */
  async media(options: {
    folder: string;
    recursive: boolean;
    search?: string;
    kind?: 'image' | 'video';
    limit: number;
    offset: number;
  }): Promise<MediaPage> {
    const params = new URLSearchParams({
      sort: '-created_at',
      limit: String(options.limit),
      offset: String(options.offset),
    });
    if (options.recursive) {
      if (options.folder) {
        params.set('folder', options.folder);
        params.set('recursive', 'true');
      }
    } else {
      // Silo reads "/" as the top level; leaving `folder` out would list the whole library.
      params.set('folder', options.folder || '/');
    }
    if (options.search?.trim()) params.set('q', options.search.trim());
    if (options.kind) params.set('type', `${options.kind}/`);
    const body = await this.request<{ items?: SiloAsset[]; total?: number }>(
      `/api/media?${params}`,
    );
    const items = Array.isArray(body.items) ? body.items.map((item) => this.withSrcset(item)) : [];
    return { items, total: typeof body.total === 'number' ? body.total : items.length };
  }

  /** Creates a folder (`a/b`) and returns its path. Creating one that exists just returns it. */
  async createFolder(path: string): Promise<string> {
    const body = await this.request<{ path?: unknown }>('/api/media/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    return typeof body.path === 'string' ? cleanFolder(body.path) : path;
  }

  /** Deletes a file. Into Silo's trash when the trash is on; never forced past Silo entries. */
  async deleteAsset(id: string): Promise<void> {
    await this.request<void>(`/api/media/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  /** Deletes a folder and everything in it, apart from files Silo entries still use. */
  async deleteFolder(path: string): Promise<FolderDeleteResult> {
    const params = new URLSearchParams({ path, recursive: 'true' });
    const body = await this.request<{ failed?: unknown[] } | undefined>(
      `/api/media/folders?${params}`,
      { method: 'DELETE' },
    );
    return { failed: Array.isArray(body?.failed) ? body.failed.length : 0 };
  }

  async upload(file: File, folder?: string): Promise<SiloAsset> {
    const form = new FormData();
    form.append('file', file, file.name);
    if (folder) form.append('folder', folder);
    const asset = await this.request<SiloAsset>('/api/media', { method: 'POST', body: form });
    return this.withSrcset(asset);
  }

  /**
   * Silo writes `url` and `srcset` relative to its own address when it has no public address
   * set. A Framer site is on another address, so both are made absolute here.
   */
  private withSrcset(asset: SiloAsset): SiloAsset {
    const { srcset, ...fields } = asset;
    const rest = { ...fields, url: new URL(fields.url, this.baseUrl).href };
    if (typeof srcset !== 'string' || !srcset.trim()) return rest;
    const candidates = srcset.split(',').map((candidate) => {
      const [url, descriptor] = candidate.trim().split(/\s+/);
      return `${new URL(url, this.baseUrl).href} ${descriptor}`;
    });
    return { ...rest, srcset: candidates.join(', ') };
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.apiKey}`);
    headers.set('Accept', 'application/json');

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new SiloError(
        'unreachable',
        `Couldn't reach ${hostOf(this.baseUrl)}. Check the address and your internet connection.`,
      );
    }

    if (response.status === 204) return undefined as T;

    const body = await readJson(response);

    if (response.ok) {
      if (body === undefined) throw notSilo(this.baseUrl);
      return body as T;
    }

    // Silo always answers errors as `{ error: { code, message } }`. Anything else came from
    // something in front of it (a CDN, a proxy, another website).
    const error = siloErrorBody(body);
    if (!error) {
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        throw notSilo(this.baseUrl);
      }
      throw new SiloError(
        'server',
        `${hostOf(this.baseUrl)} answered with an error (${response.status}). Try again in a moment.`,
      );
    }

    if (error.code === 'media_in_use') {
      const count = /referenced by (\d+)/.exec(error.message)?.[1];
      throw new SiloError(
        'in-use',
        `Silo won't delete this file because ${count ? `${count} Silo ${count === '1' ? 'entry uses' : 'entries use'}` : 'Silo entries use'} it. Remove it from those entries first.`,
      );
    }

    switch (response.status) {
      case 401:
        throw new SiloError(
          'invalid-key',
          "Silo doesn't recognise this API key. It may have been mistyped or revoked.",
        );
      case 403:
        throw new SiloError(
          'no-permission',
          "This API key isn't allowed to do that. Ask your Silo admin for a key with the media:create permission.",
        );
      case 400:
      case 413:
      case 415:
        throw new SiloError('rejected', error.message || 'Silo refused this file.');
      default:
        throw new SiloError(
          'server',
          error.message || `Silo answered with an error (${response.status}). Try again in a moment.`,
        );
    }
  }
}

async function readJson(response: Response): Promise<unknown> {
  const type = response.headers.get('Content-Type') ?? '';
  if (!type.includes('json')) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function siloErrorBody(body: unknown): { code: string; message: string } | undefined {
  if (!body || typeof body !== 'object' || !('error' in body)) return undefined;
  const error = (body as { error: unknown }).error;
  if (!error || typeof error !== 'object') return undefined;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code !== 'string') return undefined;
  return { code, message: typeof message === 'string' ? message : '' };
}

function notSilo(baseUrl: string): SiloError {
  return new SiloError(
    'not-silo',
    `${hostOf(baseUrl)} doesn't look like a Silo admin address. Use the address you open Silo in.`,
  );
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

function cleanFolder(folder: string): string {
  return folder.replace(/^\/+|\/+$/g, '');
}

export function mediaKind(asset: Pick<SiloAsset, 'content_type'>): 'image' | 'video' | 'other' {
  if (asset.content_type.startsWith('image/')) return 'image';
  if (asset.content_type.startsWith('video/')) return 'video';
  return 'other';
}
