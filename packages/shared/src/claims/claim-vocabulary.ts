import type { ClaimPreset } from "./claim-preset";
import type { CollectionPermission } from "./collection-permission";
import type { FixedClaim } from "./fixed-claim";
import type { MediaFolderPermission } from "./media-folder-permission";

/**
 * Every claim string silo knows, and the tables that keep the lists complete.
 *
 * `Claims` extends this, so the constants are reachable as `Claims.Root` and
 * friends without being restated anywhere.
 */
export class ClaimVocabulary {
  static readonly Root = "*";

  static readonly CollectionCreate = "create";
  static readonly CollectionDelete = "delete";
  static readonly CollectionSchemaRead = "schema:read";
  static readonly CollectionSchemaUpdate = "schema:update";
  static readonly CollectionAccessUpdate = "access:update";
  static readonly CollectionEntriesCreate = "entries:create";
  static readonly CollectionEntriesRead = "entries:read";
  static readonly CollectionEntriesUpdate = "entries:update";
  static readonly CollectionEntriesDelete = "entries:delete";

  static readonly KeysRead = "keys:read";
  static readonly KeysCreate = "keys:create";
  static readonly KeysRevoke = "keys:revoke";
  static readonly KeysExport = "keys:export";
  static readonly KeysImport = "keys:import";
  static readonly TransferExport = "transfer:export";
  static readonly TransferImport = "transfer:import";
  static readonly TransferCopy = "transfer:copy";
  static readonly MediaCreate = "media:create";
  static readonly MediaDelete = "media:delete";
  /**
   * Swapping the bytes behind an existing asset (D67) — `POST
   * /api/media/:id/content`, which keeps the id, the URL and every reference
   * and changes only what they resolve to.
   *
   * A separate claim for the reason `media:purge` is one: `media:create` is
   * what an integration managing its own uploads holds, and both the `write`
   * and the `manage` preset carry it. Replacing is not a larger version of
   * uploading. It reaches every asset in the instance-global library,
   * including the ones the caller never uploaded, and it is the one media
   * operation whose effect is **invisible** at the reference — the field
   * still resolves, to a different file.
   *
   * Carried by `manage` but not by `write`, which is where it parts company
   * with `media:purge` (root only). Replacing a stale asset is ordinary
   * content work on an operator's Tuesday, and pricing it at `root` would
   * put editors in the account D38 wants used least. `write` is the
   * integration preset — a key that uploads its own files has no business
   * overwriting somebody else's.
   *
   * Never sufficient alone where the asset is referenced:
   * `RouteAuth.requireMediaContentAuthority` additionally requires
   * `entries:update` at every scope that refers to it, the same gate a force
   * delete passes (`MediaContentPermissions`).
   */
  static readonly MediaReplace = "media:replace";
  /**
   * Emptying the whole library in one request (D65) — `POST /api/media/purge`,
   * which asks for this *in addition to* `media:delete`.
   *
   * A separate claim because `media:delete` is what an integration that
   * manages its own uploads holds, and both the `write` and the `manage`
   * preset carry it. Purge is not a larger version of that job: it is one
   * request that ends every asset in the instance, including the ones the
   * caller never uploaded and the ones it cannot see referenced. Carried by no
   * preset but `root`, so an operator hands it over deliberately or not at
   * all — the shape `media:configure` (D45) and `settings:configure` (D47)
   * already take.
   */
  static readonly MediaPurge = "media:purge";
  /** Reading and changing how the media library is set up: where it keeps its
   *  bytes (D45), where its URLs point, and what it accepts (D46). A
   *  configuration claim, not a per-asset one — see `PluginForbiddenClaims`
   *  and §6.4 / §6.5 in `resources/design/storage.md`. */
  static readonly MediaConfigure = "media:configure";

  /**
   * Reading and changing the rest of `silo.toml` from the API (D47): logging,
   * search, schema validation and the auth switch.
   *
   * One claim rather than a read/write pair, following `media:configure`: the
   * read is not the harmless half. It names the data directory, the log path
   * and whether authentication is on at all, which is a map of the instance
   * rather than metadata about it.
   */
  static readonly SettingsConfigure = "settings:configure";

  // Plugin management (D34). D31 declined these because there was no install
  // API for them to guard; `_plugins` is that API, so the reasoning inverts.
  // `PluginsGrant` and `PluginsEnable` are privilege-escalation primitives —
  // a plugin runs code — so `PluginGrantService` refuses to grant any of them
  // *to a plugin*, and only `root` carries them by preset.
  static readonly PluginsRead = "plugins:read";
  static readonly PluginsConfigure = "plugins:configure";
  static readonly PluginsGrant = "plugins:grant";
  static readonly PluginsEnable = "plugins:enable";

  /**
   * Destroying trashed content for good (D113) — purging one item, emptying the
   * trash, and `?permanent=true` on a delete route.
   *
   * Sending something to the trash asks for the delete claim it always asked
   * for, and restoring asks for the write claims at the destination, so this is
   * the only claim the feature adds. It is separate for `media:purge`'s reason
   * (D65): whoever deleted the thing already spent their delete claim, and
   * ending it forever is a second decision. Carried by no preset but `root`.
   *
   * Absent from `PluginForbiddenClaims` on purpose: it destroys data but grants
   * no way out of a plugin's own grant, which is the test that list applies.
   */
  static readonly TrashPurge = "trash:purge";

  // The trail of authority changes (D38). Read-only by construction: nothing
  // updates or deletes an audit event, so there is no `audit:write` for a claim
  // to guard and inventing one would imply a capability that does not exist.
  static readonly AuditRead = "audit:read";

  /**
   * Read bounded, aggregate operating metrics for this process: normalized API
   * routes, status classes, latency, memory/CPU totals and local storage size.
   *
   * No request path parameters, query strings, caller identities, content or
   * filesystem paths cross this boundary. Keeping it separate from
   * `settings:configure` lets an operator or an ordinary plugin inspect health
   * without gaining the ability to rewrite `silo.toml`.
   */
  static readonly ObservabilityRead = "observability:read";

  /**
   * Reading the server's recent log lines (D118) — `GET /api/logs`.
   *
   * Not `observability:read`'s sibling in what it shows: a log line carries the
   * exact path of every scope, key labels and ids, and free-form plugin and
   * error text, none of which can be folded to the caller's reach the way D99
   * folds metrics. Carried by no preset but `root`.
   */
  static readonly LogsRead = "logs:read";

  /**
   * Reading webhook configurations and delivery history (D116).
   *
   * Carried by `manage` and `root`. Routes additionally enforce per-webhook
   * and per-delivery visibility against the caller's content/config claims so
   * a scoped manager never reads payloads from scopes it cannot reach.
   */
  static readonly WebhooksRead = "webhooks:read";

  /**
   * Creating, editing, deleting, rotating secrets for, and manually triggering
   * or replaying webhooks (D116).
   *
   * Root-only by preset and barred from plugins (`PluginForbiddenClaims`),
   * matching `settings:configure` and `media:configure`.
   */
  static readonly WebhooksManage = "webhooks:manage";

  /**
   * Serving the routes a plugin declared, under `/api/ext/{name}/*` (D36, phase
   * 6).
   *
   * A **plugin-shaped** claim, like `hooks:…`: it authorises being *reached*,
   * not reaching anything, so a key that holds it gains nothing. It is one
   * claim rather than one per route because the routes are already enumerated in
   * the manifest and mounted under the plugin's own name — a plugin cannot
   * escape its prefix, so there is no reach for a scope to narrow. What the
   * operator weighs is the route list, which the grant screen shows.
   */
  static readonly HttpRoute = "http:route";

  // These lookup tables are `Record<Union, true>` rather than sets so the
  // compiler enforces that they stay *complete*: adding a member to one of the
  // unions without listing it here is an error, instead of a claim that
  // typechecks everywhere and is then rejected at runtime by `normalize`.
  // Read them only through `Object.hasOwn`, never `in` — inherited keys like
  // "constructor" must not validate.
  static readonly CollectionPermissions: Record<CollectionPermission, true> = {
    [ClaimVocabulary.CollectionCreate]: true,
    [ClaimVocabulary.CollectionDelete]: true,
    [ClaimVocabulary.CollectionSchemaRead]: true,
    [ClaimVocabulary.CollectionSchemaUpdate]: true,
    [ClaimVocabulary.CollectionAccessUpdate]: true,
    [ClaimVocabulary.CollectionEntriesCreate]: true,
    [ClaimVocabulary.CollectionEntriesRead]: true,
    [ClaimVocabulary.CollectionEntriesUpdate]: true,
    [ClaimVocabulary.CollectionEntriesDelete]: true,
  };

  /**
   * Each folder permission and the library-wide claim it narrows (D117).
   *
   * The library-wide claim is the folder claim for the root, which is why it
   * covers every folder claim of the same permission and why the root has no
   * spelling of its own.
   */
  static readonly MediaFolderPermissions: Record<MediaFolderPermission, FixedClaim> = {
    create: ClaimVocabulary.MediaCreate,
    delete: ClaimVocabulary.MediaDelete,
    replace: ClaimVocabulary.MediaReplace,
  };

  static readonly FixedClaims: Record<FixedClaim, true> = {
    [ClaimVocabulary.KeysRead]: true,
    [ClaimVocabulary.KeysCreate]: true,
    [ClaimVocabulary.KeysRevoke]: true,
    [ClaimVocabulary.KeysExport]: true,
    [ClaimVocabulary.KeysImport]: true,
    [ClaimVocabulary.TransferExport]: true,
    [ClaimVocabulary.TransferImport]: true,
    [ClaimVocabulary.TransferCopy]: true,
    [ClaimVocabulary.MediaCreate]: true,
    [ClaimVocabulary.MediaDelete]: true,
    [ClaimVocabulary.MediaReplace]: true,
    [ClaimVocabulary.MediaPurge]: true,
    [ClaimVocabulary.MediaConfigure]: true,
    [ClaimVocabulary.SettingsConfigure]: true,
    [ClaimVocabulary.PluginsRead]: true,
    [ClaimVocabulary.PluginsConfigure]: true,
    [ClaimVocabulary.PluginsGrant]: true,
    [ClaimVocabulary.PluginsEnable]: true,
    [ClaimVocabulary.TrashPurge]: true,
    [ClaimVocabulary.AuditRead]: true,
    [ClaimVocabulary.ObservabilityRead]: true,
    [ClaimVocabulary.LogsRead]: true,
    [ClaimVocabulary.WebhooksRead]: true,
    [ClaimVocabulary.WebhooksManage]: true,
    [ClaimVocabulary.HttpRoute]: true,
  };

  /**
   * The fixed claims a **plugin** may never be granted (D34, extended by D37,
   * D45 and D47).
   *
   * A plugin runs code, so each of these is a way out of its own grant, and a
   * grant model that can be stepped around is decoration. Four shapes:
   *
   * - `plugins:*` **widen the record.** A plugin holding `plugins:grant` grants
   *   itself more and then acts on it.
   * - `media:configure` **moves the bytes.** It repoints the whole library at a
   *   bucket and a credential of the holder's choosing, so a plugin holding it
   *   receives every future upload in the instance — including uploads made by
   *   keys it has no `media:read` over — and it does that by writing the
   *   operator's `silo.toml`, which is the file that decides what code runs
   *   (D45). Neither half survives being granted to a package.
   * - `settings:configure` **changes the ground everything else stands on.** It
   *   writes the same `silo.toml`, and `[schema] allow_remote_refs` alone turns
   *   every schema validation into an outbound fetch of the holder's choosing
   *   (D47). Like `media:configure`, it is a way for a package to rewrite the
   *   file that decides what code runs.
   * - `keys:*` **bypass the record.** `keys:create` mints an *unmanaged* key,
   *   which is a credential nothing revokes when the plugin is revoked;
   *   `keys:import` plants a `_keys` row whose hash the planter chose, which is
   *   root with no grant at all (D37 measured it); `keys:revoke` destroys other
   *   principals' credentials, which is not escalation but is a lockout.
   *
   * `keys:read` and `keys:export` are deliberately **not** here. They disclose
   * the authority map — labels, claims, prefixes — and disclosure is a decision
   * an operator can weigh. These eight are not, because no grant that includes
   * them means what it says.
   *
   * Refused at the grant, not at the call, so it is visible to whoever is
   * approving rather than surfacing later as a 403.
   */
  static readonly PluginForbiddenClaims: readonly FixedClaim[] = [
    ClaimVocabulary.PluginsGrant,
    ClaimVocabulary.PluginsEnable,
    ClaimVocabulary.PluginsConfigure,
    ClaimVocabulary.MediaConfigure,
    ClaimVocabulary.SettingsConfigure,
    ClaimVocabulary.WebhooksManage,
    ClaimVocabulary.KeysCreate,
    ClaimVocabulary.KeysRevoke,
    ClaimVocabulary.KeysImport,
  ];

  /**
   * Claims silo used to know and no longer does (D58).
   *
   * `media:read` was retired when reading the library stopped needing one: the
   * bytes were already public, so a claim over the catalog that named them was
   * a lock on the index of an open shelf.
   *
   * They are kept here rather than deleted outright because credentials
   * outlive releases. A key minted last year still carries the string, and an
   * export taken from an older instance still names it — so `normalize` drops
   * a retired claim where it would otherwise refuse the whole list, and every
   * check treats it as granting nothing. What this is *not* is a second
   * vocabulary: nothing here is grantable, and `isValid` says so.
   */
  static readonly RetiredClaims: Record<string, true> = {
    "media:read": true,
  };

  static readonly Presets: Record<ClaimPreset, true> = {
    read: true,
    write: true,
    manage: true,
    root: true,
  };
}
