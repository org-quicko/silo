import { FsBlobStorage } from "../../adapters/blob/fs-blob-storage";
import { FsMediaImageCache } from "../../adapters/cache/fs-media-image-cache";
import type { MediaConfig } from "../../config/media-config";
import type { TransferConfig } from "../../config/transfer-config";
import type { TrashConfig } from "../../config/trash-config";
import type { WebhooksConfig } from "../../config/webhooks-config";
import { Logger } from "../../logging/logger";
import type { Meta } from "../domain/meta";
import type { Hooks } from "../hooks/hooks";
import type { BlobStorage } from "../ports/blob-storage";
import type { Storage } from "../ports/storage";
import type { SchemaValidatorOptions } from "../schema/schema-validator";
import { ScanSearcher } from "../search/scan-searcher";
import type { Searcher } from "../search/searcher";
import { AuditService } from "./audit-service";
import { MediaFolderGrantAudit } from "./media/media-folder-grant-audit";
import { CollectionService } from "./collection-service";
import { EntryService } from "./entry-service";
import { KeyService } from "./key-service";
import { MediaService } from "./media/media-service";
import { PluginGrantService } from "./plugin-grant-service";
import { PreparedTransferService } from "./prepared-transfer-service";
import { RenameService } from "./rename-service";
import { ScopeService } from "./scope-service";
import { SearchService } from "./search-service";
import { ImportLimits } from "../transfer/import-limits";
import { SchemaRegistry } from "./support/schema-registry";
import { ScopeRenameCascade } from "./support/scope-rename-cascade";
import { ServiceContext } from "./support/service-context";
import { TransferService } from "./transfer-service";
import { TrashService } from "./trash/trash-service";
import { VariableService } from "./variable-service";
import { WebhookService } from "./webhooks/webhook-service";

/** How to build a `SiloService`. Everything is optional; the defaults are what
 *  a plain source checkout runs with. */
export interface SiloServiceOptions extends SchemaValidatorOptions {
  /** Where the default filesystem blob store keeps its files. Ignored when
   *  `blobStorage` is given. */
  mediaDir?: string;
  blobStorage?: BlobStorage;
  /** A native engine when the adapter has one; otherwise the portable scan. */
  searcher?: Searcher;
  /** Where a transfer unpacks an archive. Defaults to the platform temp
   *  directory, which on a hardened unit is often RAM (§7.2). */
  stagingDir?: string;
  /** Where resized copies of images are kept (D120). Absent, nothing is
   *  cached and every `?w=` request resizes again. */
  imageCacheDir?: string;
  /** How large a streamed archive may be and how much it may expand to
   *  (D85). Absent leaves a streamed import unbounded. */
  transfer?: TransferConfig;
  /** How long a deleted thing stays recoverable (D113). Absent leaves the
   *  defaults: on, thirty days. */
  trash?: TrashConfig;
  /** Outbound webhook runtime, SSRF policy, and delivery defaults (D116). */
  webhooks?: WebhooksConfig;
  /** Bounds for the portable engine; ignored when a native one is given. */
  scan?: { visitLimit?: number; timeBudgetMs?: number };
  /** Where an audit append that fails is reported (D38). Silent by default, so
   *  a test or an embedder does not have to opt out of output it never asked
   *  for; `Cli` passes the real one. */
  logger?: Logger;
}

/**
 * The application service layer: everything the HTTP routes and the CLI act
 * through, grouped by what it acts on.
 *
 * This class owns no behaviour of its own beyond wiring. Each field below is a
 * service with one subject — `service.entries.create(...)`,
 * `service.media.save(...)` — which is what keeps any one of them small enough
 * to read.
 */
export class SiloService {
  readonly store: Storage;

  readonly scopes: ScopeService;
  readonly collections: CollectionService;
  readonly entries: EntryService;
  readonly search: SearchService;
  readonly keys: KeyService;
  /** The trail of authority changes (D38). Every service that changes who may
   *  do what writes here, and nothing else does. */
  readonly audit: AuditService;
  /** Plugin grants and their managed keys (D34). */
  readonly plugins: PluginGrantService;
  readonly media: MediaService;
  /** What a media folder rename does to the folder claims on record (D117). */
  readonly mediaFolderGrants: MediaFolderGrantAudit;
  readonly transfer: TransferService;
  /** Transfers from another instance, pulled and reviewed before they are
   *  applied (D109). */
  readonly preparedTransfers: PreparedTransferService;
  /** Renaming any of the three record kinds, and the claim cascade that
   *  follows (D51). */
  readonly renames: RenameService;
  /** Variables: declared per project, valued per environment, substituted into
   *  `{{NAME}}` on the way out (D57). */
  readonly variables: VariableService;
  /** What a delete leaves behind, and the two ways out of it (D113). */
  readonly trash: TrashService;
  /** Durable outbound webhooks, cron schedules, and delivery history (D116). */
  readonly webhooks: WebhookService;

  private readonly context: ServiceContext;
  private readonly renameCascade: ScopeRenameCascade;

  constructor(store: Storage, options: SiloServiceOptions = {}) {
    const blobStorage =
      options.blobStorage ?? new FsBlobStorage(options.mediaDir || "./silo_data/media");
    // The portable engine is the default rather than an absence, so search
    // works on every adapter without wiring (D30).
    const searcher = options.searcher ?? new ScanSearcher(store, options.scan ?? {});

    this.context = new ServiceContext(
      store,
      blobStorage,
      new SchemaRegistry(store, options),
      searcher
    );

    if (options.stagingDir) this.context.useStagingDirectory(options.stagingDir);
    if (options.imageCacheDir) this.context.useImageCache(new FsMediaImageCache(options.imageCacheDir));
    if (options.transfer) this.context.useImportLimits(ImportLimits.of(options.transfer));

    this.store = store;

    this.renameCascade = new ScopeRenameCascade(this.context);
    // Before every service that deletes: each captures into the trash before
    // it erases anything (D113).
    this.trash = new TrashService(this.context);
    if (options.trash) this.trash.useConfig(options.trash);
    this.collections = new CollectionService(this.context, this.trash);
    // Before `scopes`, which holds it: deleting a project or an environment
    // has to take that scope's declarations and values with it (D57).
    this.variables = new VariableService(this.context);
    this.scopes = new ScopeService(
      this.context,
      this.collections,
      this.renameCascade,
      this.variables,
      this.trash
    );
    this.media = new MediaService(this.context, this.trash);
    this.entries = new EntryService(this.context, this.media, this.trash);
    this.search = new SearchService(this.context);
    this.audit = new AuditService(this.context, options.logger ?? Logger.silent());
    this.keys = new KeyService(this.context, this.audit);
    this.mediaFolderGrants = new MediaFolderGrantAudit(this.context, this.audit);
    this.plugins = new PluginGrantService(this.context, this.keys, this.audit);
    this.transfer = new TransferService(this.context);
    this.preparedTransfers = new PreparedTransferService(this.context);
    this.renames = new RenameService(
      this.context,
      this.scopes,
      this.collections,
      this.audit,
      this.renameCascade
    );
    this.webhooks = new WebhookService(
      this.context,
      this.audit,
      this.media,
      this.variables,
      options.logger ?? Logger.silent()
    );
    if (options.webhooks) this.webhooks.useConfig(options.webhooks);
    this.context.useWebhooks(this.webhooks);
    this.renames.useWebhookRefresh(() => this.webhooks.invalidateCache());
  }

  /**
   * Finishes any claim cascade a crash left half-applied (D51).
   *
   * Called **before plugins load**, unlike the two media resumes: a plugin
   * boots on the authority its record holds, so replaying after it started
   * would leave it running on claims naming a scope that no longer exists.
   */
  resumePendingRenames(): Promise<{ resumed: number; failed: number }> {
    return this.renameCascade.resumePending();
  }

  /** Finishes any trash capture, restore or purge a crash left half-done
   *  (D113). */
  resumePendingTrash(): Promise<{ finished: number; failed: number }> {
    return this.trash.resumePending();
  }

  /** Recovers interrupted webhook deliveries, flushes pending outbox events,
   *  and settles overdue schedules at startup (D116). */
  resumePendingWebhooks() {
    return this.webhooks.resumePending();
  }

  /**
   * Attaches the plugin hook bus (D31). A second step rather than a
   * constructor argument because a plugin's context calls back into this
   * service, so the two cannot both be built first — the wiring order stays
   * visible at the one site that does it (`Cli`).
   */
  useHooks(hooks: Hooks): void {
    this.context.useHooks(hooks);
  }

  /** Where media bytes live. Read through the context rather than held here,
   *  because it can be repointed while the process runs (D45). */
  get blobStorage(): BlobStorage {
    return this.context.blobStorage;
  }

  /** Repoint media storage, handing back the store it replaces so the caller
   *  can close it. See `ServiceContext.useBlobStorage`. */
  useBlobStorage(blobStorage: BlobStorage): BlobStorage {
    return this.context.useBlobStorage(blobStorage);
  }

  /** What the library accepts and where its URLs point (D46). */
  get mediaConfig(): MediaConfig {
    return this.context.mediaConfig;
  }

  /** Replaces the media policy, handing back the one it replaces. See
   *  `ServiceContext.useMediaConfig`. */
  useMediaConfig(media: MediaConfig): MediaConfig {
    return this.context.useMediaConfig(media);
  }

  async meta(): Promise<Meta> {
    return this.store.meta();
  }
}
