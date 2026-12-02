/**
 * Every collection silo keeps its own data in, named once (D51).
 *
 * These were declared in six different files — one per subject that owns its
 * data — which was fine while nothing had to enumerate them. Record keying
 * changes that: `entries.collection_id` is a foreign key, so a system
 * collection needs a `collections` row before anything can be written into it,
 * and both adapters have to seed the same set. A list assembled by hand at each
 * seeding site is a list that will disagree with itself, so the names live here
 * and each subject aliases this.
 *
 * They carry `Schema` rather than a real one: system writes go through
 * `store.put` against `Scope.System` and never reach `EntryService`, so nothing
 * validates against it. `x-silo-*` is reserved for silo (§5.2), which is the
 * honest way to say the row exists for referential integrity.
 */
export type SystemCollection =
  | "_keys"
  | "_media"
  | "_media_folders"
  | "_media_folder_moves"
  | "_plugins"
  | "_audit"
  | "_scope_renames"
  | "_transfers"
  | "_variables"
  | "_trash"
  | "_trash_items"
  | "_webhooks"
  | "_webhook_outbox"
  | "_webhook_deliveries"
  | "_webhook_buffers";

export class SystemCollections {
  static readonly Keys = "_keys" as const;
  static readonly Media = "_media" as const;
  static readonly MediaFolders = "_media_folders" as const;
  static readonly MediaFolderMoves = "_media_folder_moves" as const;
  static readonly Plugins = "_plugins" as const;
  static readonly Audit = "_audit" as const;
  static readonly ScopeRenames = "_scope_renames" as const;
  /** One row per transfer from another instance this one applied, written in
   *  the same commit as its content (D111). */
  static readonly Transfers = "_transfers" as const;
  /** Variable declarations and their per-environment values (D57). */
  static readonly Variables = "_variables" as const;
  /** One receipt per explicitly deleted thing (D113) — what the trash lists. */
  static readonly Trash = "_trash" as const;
  /** The records a receipt parked, replayed on restore and never listed. */
  static readonly TrashItems = "_trash_items" as const;
  /** Webhook subscriptions and schedule state (D116). */
  static readonly Webhooks = "_webhooks" as const;
  /** Transactional webhook event outbox records (D116). */
  static readonly WebhookOutbox = "_webhook_outbox" as const;
  /** Webhook delivery outbox and execution history (D116). */
  static readonly WebhookDeliveries = "_webhook_deliveries" as const;
  /** Pending debounce and scheduled-digest event buffers (D116). */
  static readonly WebhookBuffers = "_webhook_buffers" as const;

  /**
   * Reserved collections whose documents may contain historical or snapshot
   * `silo://media/<id>` tokens that must never count as live media usages on
   * the filesystem scanner (D113, D116).
   */
  static readonly NonLiveMediaCollections: ReadonlySet<string> = new Set([
    SystemCollections.Trash,
    SystemCollections.TrashItems,
    SystemCollections.Webhooks,
    SystemCollections.WebhookOutbox,
    SystemCollections.WebhookDeliveries,
    SystemCollections.WebhookBuffers,
  ]);

  /** What every system collection's row holds in place of a schema. */
  static readonly Schema: Readonly<Record<string, unknown>> = { "x-silo-system": true };

  /** Seeded into both adapters at init, in this order. */
  static readonly All: readonly SystemCollection[] = [
    SystemCollections.Audit,
    SystemCollections.Keys,
    SystemCollections.Media,
    SystemCollections.MediaFolderMoves,
    SystemCollections.MediaFolders,
    SystemCollections.Plugins,
    SystemCollections.ScopeRenames,
    SystemCollections.Transfers,
    SystemCollections.Trash,
    SystemCollections.TrashItems,
    SystemCollections.Variables,
    SystemCollections.WebhookBuffers,
    SystemCollections.WebhookDeliveries,
    SystemCollections.WebhookOutbox,
    SystemCollections.Webhooks,
  ];

  /**
   * A completeness guard, not a lookup: `Record<Union, true>` means adding a
   * member to `SystemCollection` without listing it above is a compile error,
   * rather than a name that typechecks everywhere and is then missing from the
   * seed. The same discipline `ClaimVocabulary` states for its own tables.
   */
  private static readonly Complete: Record<SystemCollection, true> = {
    _audit: true,
    _keys: true,
    _media: true,
    _media_folder_moves: true,
    _media_folders: true,
    _plugins: true,
    _scope_renames: true,
    _transfers: true,
    _trash: true,
    _trash_items: true,
    _variables: true,
    _webhook_buffers: true,
    _webhook_deliveries: true,
    _webhook_outbox: true,
    _webhooks: true,
  };

  /**
   * Whether this is one of silo's own eleven.
   *
   * Deliberately **not** the same question as
   * `EntryUtils.isSystemCollection`, which asks whether a name is
   * `_`-prefixed and so reserves the entire namespace. That one is the
   * security boundary and stays the prefix check; this one is the seed list.
   * An unknown `_`-prefixed name is still reserved and still refused — it just
   * has no row.
   */
  static isKnown(name: string): name is SystemCollection {
    return Object.hasOwn(SystemCollections.Complete, name);
  }
}
