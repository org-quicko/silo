import { ValidationError } from "@silo/shared/validation-error";
import type { Entry } from "../../domain/entry";
import { NotFoundError } from "../../errors/not-found-error";
import { MediaCatalog } from "../../media/media-catalog";
import type { MediaAssetView } from "../../media/media-asset-view";
import type { MediaFolderGuard } from "../../media/media-folder-guard";
import type { MediaLinks } from "../../media/media-links";
import type { MediaBytes } from "../../media/media-bytes";
import type { MediaStream } from "../../media/media-stream";
import type { ByteRangeRequest } from "../../media/byte-range";
import type { MediaQuery } from "../../media/media-query";
import type { MediaReconcileResult } from "../../media/media-reconcile-result";
import type { MediaImageAnswer } from "../../media/media-image-answer";
import type { MediaImageSpec } from "../../media/media-image-request";
import type { MediaMeasureResult } from "../../media/media-measure-result";
import type { MediaImageCacheSweep } from "../../ports/media-image-cache";
import type { MediaRekeyResult } from "../../media/media-rekey-result";
import type { MediaUsage } from "../../media/media-usage";
import type { DeleteOptions } from "../../trash/delete-options";
import type { ServiceContext } from "../support/service-context";
import type { TrashService } from "../trash/trash-service";
import type { MediaAssetPatchInput } from "./media-asset-patch";
import type { MediaArchivePart } from "../../media/media-archive-plan";
import type { MediaStats } from "../../media/media-stats";
import { type MediaArchiveDownload, MediaArchiveService } from "./media-archive-service";
import type { MediaArchiveTicket } from "./media-archive-tickets";
import { MediaStatsCounter } from "./media-stats-counter";
import {
  MediaAssetService,
  type MediaAssetPage,
  type MediaUsageVisibility,
} from "./media-asset-service";
import { MediaCatalogStore } from "./media-catalog-store";
import { MediaDelivery } from "./media-delivery";
import { MediaDeletionService } from "./media-deletion-service";
import { MediaFolderMoveService } from "./media-folder-move-service";
import { MediaFolderService } from "./media-folder-service";
import type { MediaFolderTrashOutcome } from "./media-folder-trash-outcome";
import { MediaLinkResolver } from "./media-link-resolver";
import type { MediaContentReach } from "./media-usage-scopes";
import { MediaUsageScopes } from "./media-usage-scopes";
import type { MediaPurgeOutcome, MediaPurgeResult } from "./media-purge-service";
import { MediaPurgeService } from "./media-purge-service";
import { MediaReconciler } from "./media-reconciler";
import { MediaImageDelivery } from "./media-image-delivery";
import { MediaMeasurer } from "./media-measurer";
import { MediaRekeyer } from "./media-rekeyer";
import { MediaReferenceGuard } from "./media-reference-guard";
import { MediaTrashService } from "./media-trash-service";
import { MediaUsageCounter } from "./media-usage-counter";

/**
 * The media library (D23), instance-global: one library for the whole server,
 * not one per project/env. Its write claims can be narrowed to a folder (D117),
 * never to a project.
 *
 * A facade over collaborators, so callers see one media surface rather than
 * having to know which of them owns a given verb.
 */
export class MediaService {
  private readonly catalog: MediaCatalogStore;
  private readonly assets: MediaAssetService;
  private readonly delivery: MediaDelivery;
  private readonly images: MediaImageDelivery;
  private readonly folders: MediaFolderService;
  private readonly folderMove: MediaFolderMoveService;
  private readonly deletion: MediaDeletionService;
  private readonly reconciler: MediaReconciler;
  private readonly rekeyer: MediaRekeyer;
  private readonly measurer: MediaMeasurer;
  private readonly linkResolver: MediaLinkResolver;
  private readonly usageScopes: MediaUsageScopes;
  private readonly purgeService: MediaPurgeService;
  private readonly archives: MediaArchiveService;
  private readonly statsCounter: MediaStatsCounter;
  private readonly trashService: MediaTrashService;

  /** The entry write path checks new references through this (§8.1). */
  readonly referenceGuard: MediaReferenceGuard;

  constructor(context: ServiceContext, trash: TrashService) {
    const catalog = new MediaCatalogStore(context);

    this.catalog = catalog;
    this.assets = new MediaAssetService(context, catalog, new MediaUsageCounter(context));
    this.delivery = new MediaDelivery(context, catalog);
    this.images = new MediaImageDelivery(context, catalog);
    this.folders = new MediaFolderService(context, catalog);
    this.folderMove = new MediaFolderMoveService(context, catalog);
    this.deletion = new MediaDeletionService(context, catalog);
    this.reconciler = new MediaReconciler(context, catalog, this.deletion, trash);
    this.rekeyer = new MediaRekeyer(context, catalog);
    this.measurer = new MediaMeasurer(context, catalog);
    this.referenceGuard = new MediaReferenceGuard(catalog);
    this.linkResolver = new MediaLinkResolver(context, catalog);
    this.usageScopes = new MediaUsageScopes(context, catalog);
    this.purgeService = new MediaPurgeService(context, catalog);
    this.archives = new MediaArchiveService(context, catalog, this.delivery);
    this.statsCounter = new MediaStatsCounter(catalog);
    this.trashService = new MediaTrashService(context, catalog, this.folders, trash);
  }

  /**
   * How this response should render media references (D46).
   *
   * Every route that resolves media fields calls this first and passes the
   * result to `EntryUtils.toApiResponse`, rather than passing an origin string:
   * the answer depends on `[media]`, and — always, since D48 — on the catalog,
   * which is also what lets a reference to a force-deleted asset resolve to
   * `null` instead of a link that 404s.
   */
  links(requestBase: string, payload: unknown): Promise<MediaLinks> {
    return this.linkResolver.forPayload(requestBase, payload);
  }

  list(query: MediaQuery = {}): Promise<MediaAssetPage> {
    return this.assets.list(query);
  }

  get(id: string): Promise<MediaAssetView> {
    return this.assets.get(id);
  }

  /**
   * The folder an asset sits in, or null when there is no such asset — what a
   * folder claim is checked against (D117).
   *
   * Read straight off the catalog: `get` also counts usages, which an
   * authority check has no use for. A malformed id is a miss here rather than a
   * refusal, so a batch can still report it as its own per-id outcome.
   */
  async folderOf(id: string): Promise<string | null> {
    try {
      return MediaCatalog.toAsset(await this.catalog.asset(id)).folder;
    } catch (caught) {
      if (caught instanceof NotFoundError || ValidationError.is(caught)) return null;
      throw caught;
    }
  }

  /** Every distinct file extension in the library — the admin's Type filter
   *  menu (D55). */
  listExtensions(): Promise<string[]> {
    return this.assets.listExtensions();
  }

  /** File, byte and folder totals for the whole library, with a split by kind. */
  stats(): Promise<MediaStats> {
    return this.statsCounter.count();
  }

  /** Plans a bulk download of `{ids, folders}` into ZIP parts behind one ticket (D106). */
  prepareArchive(selection: unknown): Promise<MediaArchiveTicket> {
    return this.archives.prepare(selection);
  }

  archivePart(ticketId: string, partNumber: number): MediaArchivePart {
    return this.archives.part(ticketId, partNumber);
  }

  /** Streams one part of a prepared download, holding one of a few server-wide slots. */
  openArchive(ticketId: string, partNumber: number): MediaArchiveDownload {
    return this.archives.open(ticketId, partNumber);
  }

  usages(
    id: string,
    page: { limit?: number; offset?: number } = {},
    visibility?: MediaUsageVisibility
  ): Promise<{ items: MediaUsage[]; total: number; visible: number; visibleCapped: boolean }> {
    return this.assets.usages(id, page, visibility);
  }

  /** Stores a new asset. Its content type is read off the filename's
   *  extension, never off what an upload declared (D83). */
  save(originalName: string, fileData: Uint8Array, folder?: string): Promise<MediaAssetView> {
    return this.assets.save(originalName, fileData, folder);
  }

  /** `guard` is checked against the asset's folder under the write lock (D117). */
  update(id: string, patch: MediaAssetPatchInput, guard?: MediaFolderGuard): Promise<MediaAssetView> {
    return this.assets.update(id, patch, guard);
  }

  /** Swaps an asset's bytes, keeping its id and every reference to it (D67).
   *  The blob key and the extension stay put — see
   *  `MediaAssetService.replaceContent`. */
  replaceContent(
    id: string,
    originalName: string,
    fileData: Uint8Array,
    guard?: MediaFolderGuard
  ): Promise<MediaAssetView> {
    return this.assets.replaceContent(id, originalName, fileData, guard);
  }

  bytes(idOrKey: string): Promise<MediaBytes | null> {
    return this.delivery.bytes(idOrKey);
  }

  /** The asset as a body to send, whole or a range of it, never held whole (D80). */
  open(idOrKey: string, range: ByteRangeRequest | null): Promise<MediaStream | null> {
    return this.delivery.open(idOrKey, range);
  }

  /** A resized copy for `/media/{id}?w=` (D120), or word to send the upload. */
  openImage(idOrKey: string, spec: MediaImageSpec, ifNoneMatch?: string): Promise<MediaImageAnswer | null> {
    return this.images.open(idOrKey, spec, ifNoneMatch);
  }

  /** The hourly clean-up of resized copies `silo serve` runs (D120). */
  sweepImageCache(): Promise<MediaImageCacheSweep> {
    return this.images.sweep();
  }

  /**
   * `force` skips the usage check and deletes over a live reference (D48).
   * Unless `permanent`, this moves the asset to the trash instead of running
   * the deletion saga, so its bytes survive until a purge (D113). Answers the
   * receipt's id when it did, so the caller can offer an undo.
   */
  async delete(
    id: string,
    options?: { force?: boolean; folderGuard?: MediaFolderGuard } & DeleteOptions
  ): Promise<string | null> {
    if (this.trashService.handles(options)) {
      return this.trashService.moveToTrash(id, options ?? {});
    }
    await this.deletion.delete(id, options);
    return null;
  }

  /** Finishes any folder move the process died partway through (D49), and
   *  names the ones it finished so their effect on folder claims can be
   *  audited (D117). */
  resumePendingFolderMoves(): Promise<{
    finished: number;
    pending: number;
    moves: { from: string; to: string }[];
  }> {
    return this.folderMove.resumePending();
  }

  resumePendingDeletions(): Promise<{ finished: number; pending: number }> {
    return this.deletion.resumePending();
  }

  listFolders(): Promise<string[]> {
    return this.folders.list();
  }

  createFolder(folderPath: unknown): Promise<string> {
    return this.folders.create(folderPath);
  }

  /** Deletes an empty folder. Unless `permanent`, its records go to the trash
   *  as one receipt, whose id this answers (D113). */
  async deleteFolder(folderPath: unknown, options?: DeleteOptions): Promise<string | null> {
    if (this.trashService.handles(options)) {
      return this.trashService.moveEmptyFolderToTrash(folderPath, options ?? {});
    }
    await this.folders.delete(folderPath);
    return null;
  }

  /** Whether a delete with these options goes to the trash. */
  recoverable(options?: DeleteOptions): boolean {
    return this.trashService.handles(options);
  }

  /** A recursive folder delete into the trash: `ids` and the folder records
   *  become one receipt (D113). The permanent path is `MediaFolderRoutes`'. */
  trashFolder(
    folderPath: unknown,
    ids: readonly string[],
    options: { force?: boolean } & DeleteOptions
  ): Promise<MediaFolderTrashOutcome> {
    return this.trashService.moveFolderToTrash(folderPath, ids, options);
  }

  /** Renames or moves a folder, its descendant folders, and every asset
   *  within — no entry touched, no blob moved (D49). `merge` allows the move
   *  into an existing folder instead of refusing on collision — the opt-in
   *  that finishes an interrupted rename as well as an ordinary merge. */
  renameFolder(from: unknown, to: unknown, options?: { merge?: boolean }): Promise<{ from: string; to: string }> {
    return this.folderMove.rename(from, to, options);
  }

  /** Every asset in `folderPath`'s subtree, for a recursive folder delete's
   *  force-authority check and its delete loop, both run by `MediaFolderRoutes`
   *  before either touches the catalog (D49). */
  async folderAssetIds(folderPath: unknown): Promise<string[]> {
    return (await this.folders.assetsWithin(folderPath)).map((entry: Entry) => entry.id);
  }

  /** Removes every explicit folder record at or beneath `folderPath` — called
   *  by `MediaFolderRoutes` once a recursive delete confirms the subtree is
   *  actually empty (D49). */
  finishFolderDeletion(folderPath: unknown): Promise<number> {
    return this.folders.deleteRecordsWithin(folderPath);
  }

  reconcile(): Promise<MediaReconcileResult> {
    return this.reconciler.run();
  }

  /** Moves assets stored under a pre-D88 key onto `media/<id>`, so the store
   *  holding them can answer `/media/<id>` itself. One-off, and safe to run
   *  again. */
  rekey(options: { rewrite?: boolean } = {}): Promise<MediaRekeyResult> {
    return this.rekeyer.run(options);
  }

  /** Records the width and height of pictures stored before D120, so they
   *  get a `srcset`. One-off, and safe to run again. */
  measure(): Promise<MediaMeasureResult> {
    return this.measurer.run();
  }

  /** The true, unfiltered scopes an operation on `ids` would change the
   *  resolved content of — a force-delete (D49) or a replace (D67) — which is
   *  what `RouteAuth.requireMediaContentAuthority` checks claims against. */
  contentReach(ids: readonly string[]): Promise<MediaContentReach> {
    return this.usageScopes.reach(ids);
  }

  /** Empties the whole library: every catalog asset, then every folder record
   *  (D49). `requireForce` and `deleteBatch` are the http layer's own
   *  concerns, injected rather than imported across the boundary. */
  purge(
    force: boolean,
    requireForce: (ids: string[]) => Promise<void>,
    deleteBatch: (ids: string[], force: boolean) => Promise<MediaPurgeOutcome>
  ): Promise<MediaPurgeResult> {
    return this.purgeService.run(force, requireForce, deleteBatch);
  }
}
