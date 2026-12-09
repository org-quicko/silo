import type { MediaConfig } from "../../../config/media-config";
import type { Storage } from "../../ports/storage";
import type { BlobStorage } from "../../ports/blob-storage";
import type { MediaImageCache } from "../../ports/media-image-cache";
import { MediaExtensions } from "../../media/media-extensions";
import type { Searcher } from "../../search/searcher";
import type { Hooks } from "../../hooks/hooks";
import { NoOpHooks } from "../../hooks/no-op-hooks";
import type { ImportLimits } from "../../transfer/import-limits";
import { NoOpWebhookEvents } from "../../webhooks/no-op-webhook-events";
import type { WebhookEventSink } from "../../webhooks/webhook-event-sink";
import { AsyncMutex } from "./async-mutex";
import { SchemaRegistry } from "./schema-registry";

/**
 * What every service in this directory shares: the two ports, the schema
 * cache, the instance-wide write lock, the search engine, and the plugin hook
 * bus.
 *
 * One object rather than five constructor arguments per service, and the one
 * place `writeLock` lives — the lock is process-local by design (D25), so it
 * only serialises writes if there is exactly one of it.
 */
export class ServiceContext {
  readonly store: Storage;
  readonly schemaRegistry: SchemaRegistry;
  readonly searcher: Searcher;

  /** Serialises every write in the instance. See D25 for why it is enough. */
  readonly writeLock = new AsyncMutex();

  /** A null object until `useHooks` replaces it, so every dispatch site reads
   *  the same whether or not plugins exist (D31/§13.5). */
  private pluginHooks: Hooks = new NoOpHooks();

  /** Null object until `SiloService` attaches `WebhookService` (D116). */
  private webhookSink: WebhookEventSink = new NoOpWebhookEvents();

  /** One cell, read by every media call site through the getter below (D45). */
  private blobs: BlobStorage;

  /**
   * The same arrangement for the media policy (D46): the settings page edits it
   * while the process runs, so it is read at the moment it is used.
   *
   * A service built without one refuses nothing and rewrites no URL. The
   * allowlist a new instance starts with is `MediaDefaults`, applied by
   * `ConfigLoader` — absent any configuration at all, "accept everything" is
   * the only answer that does not invent a policy the caller never set.
   */
  private media: MediaConfig = { extensions: [MediaExtensions.Any] };

  /**
   * Where a transfer unpacks an archive before walking it. Empty means the
   * platform temp directory.
   *
   * Worth naming because the platform default is frequently the wrong disk:
   * a systemd unit with `PrivateTmp` puts it on a RAM-backed tmpfs, so
   * extracting an archive there costs memory rather than the disk the data
   * directory already sits on (§7.2).
   */
  private staging = "";

  /** How large a streamed archive may be and how much it may expand to
   *  (D85). Absent, a transfer is unbounded — the state of a service built
   *  without a config, which only a test or an embedder does. */
  private limits: ImportLimits | undefined;

  /** Where resized copies are kept (D120). Absent, every `?w=` request
   *  resizes again: a service built without a data directory caches nothing. */
  private images: MediaImageCache | undefined;

  constructor(
    store: Storage,
    blobStorage: BlobStorage,
    schemaRegistry: SchemaRegistry,
    searcher: Searcher
  ) {
    this.store = store;
    this.blobs = blobStorage;
    this.schemaRegistry = schemaRegistry;
    this.searcher = searcher;
  }

  get hooks(): Hooks {
    return this.pluginHooks;
  }

  get webhooks(): WebhookEventSink {
    return this.webhookSink;
  }

  useWebhooks(sink: WebhookEventSink): void {
    this.webhookSink = sink;
  }

  /** Where a transfer unpacks; `undefined` leaves the platform default. */
  get stagingDirectory(): string | undefined {
    return this.staging || undefined;
  }

  useStagingDirectory(directory: string): void {
    this.staging = directory;
  }

  get imageCache(): MediaImageCache | undefined {
    return this.images;
  }

  useImageCache(cache: MediaImageCache): void {
    this.images = cache;
  }

  /** The ceilings a streamed import is held to, or `undefined` for none. */
  get importLimits(): ImportLimits | undefined {
    return this.limits;
  }

  useImportLimits(limits: ImportLimits): void {
    this.limits = limits;
  }

  /** Where media bytes live. A getter rather than a field because it can be
   *  repointed while the process runs (D45) — see `useBlobStorage`. */
  get blobStorage(): BlobStorage {
    return this.blobs;
  }

  /**
   * The URL root a reader outside silo fetches these bytes from, or `""` when
   * the store has no public face and silo serves them itself (D58).
   *
   * Read through the same cell as `blobStorage`, so repointing the library at
   * a bucket repoints every URL it hands out in the same assignment.
   */
  get storeRoot(): string {
    return this.blobs.publicRoot?.() ?? "";
  }

  /**
   * Attaches the plugin hook bus (D31).
   *
   * Deliberately a second step rather than a constructor argument: a plugin's
   * context calls back into the service, so the two cannot both be built
   * first. Read through the getter above at every dispatch site, so a later
   * attach is visible to services built before it.
   */
  useHooks(hooks: Hooks): void {
    this.pluginHooks = hooks;
  }

  /**
   * Point media at a different store, and hand back the one it replaces so the
   * caller can close it (D45).
   *
   * One assignment is the whole of it, for `PluginAuthority`'s reason: every
   * media call site reads `context.blobStorage` at the moment it acts, so there
   * is nothing to tear down and nothing to rebuild — a request already inside
   * `get` finishes against the store it started on, and the next one does not.
   *
   * What this does **not** do is move any bytes. An instance repointed from a
   * directory to a bucket has a catalog full of assets the new store has never
   * heard of, which is a fact about object stores rather than something a swap
   * could paper over; the admin says so before it saves.
   */
  useBlobStorage(blobStorage: BlobStorage): BlobStorage {
    const previous = this.blobs;
    this.blobs = blobStorage;
    return previous;
  }

  /** What the library accepts and where its URLs point (D46). A getter for
   *  `blobStorage`'s reason: the settings page can change it mid-process. */
  get mediaConfig(): MediaConfig {
    return this.media;
  }

  /** Replaces the media policy, and hands back the one it replaced so a caller
   *  that has to undo the change can put it back exactly. */
  useMediaConfig(media: MediaConfig): MediaConfig {
    const previous = this.media;
    this.media = media;
    return previous;
  }

  /** Runs `work` with the instance write lock held. */
  async withWriteLock<T>(work: () => Promise<T>): Promise<T> {
    const release = await this.writeLock.acquire();
    try {
      return await work();
    } finally {
      release();
    }
  }
}
