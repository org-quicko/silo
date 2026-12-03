/**
 * The authority changes silo records (D38).
 *
 * A closed union rather than a free string, for the reason every other
 * vocabulary in this codebase is closed: a log nobody can query by action is a
 * log nobody reads, and an open string guarantees that two call sites will spell
 * the same event differently. Adding a member here is the deliberate act of
 * saying a new kind of decision exists.
 *
 * Only **authority** changes are in scope. Entry writes are not audited — that
 * is what `rev`, `updated_at` and the hook stream already are, and duplicating
 * content history here would turn a log about decisions into a log about
 * traffic, which is the thing that makes an audit log too big to read.
 */
export type AuditAction =
  /** A key was minted. `detail.claims` is what it was given. */
  | "key.create"
  /**
   * A key's label or claims were changed (D63).
   *
   * The one operation that alters what an **already-distributed** secret can
   * do, so `detail` carries both sides — `claims_from`/`claims_to` and
   * `label_from`/`label_to` — rather than only the result. A trail that
   * recorded the new claim list alone could not answer "what did this key lose
   * when it stopped working", which is the question an edit creates and
   * nothing else answers: the secret is unchanged, the prefix is unchanged, and
   * the holder is told nothing.
   */
  | "key.update"
  /** A key was revoked. `detail.cascaded` names the descendants that went with
   *  it, which is the one part of the outcome the 204 cannot carry. */
  | "key.revoke"
  /** A plugin's grant was approved or narrowed. */
  | "plugin.grant"
  /** A plugin's stored grant was withdrawn. */
  | "plugin.revoke"
  /**
   * A plugin's record was destroyed, package and all (D43).
   *
   * Distinct from `plugin.revoke`, which leaves a plugin listed, installed and
   * approved for nothing. This is the end of the record, so it is the last
   * entry the trail will ever hold about that name — and the trail outlives it,
   * which is the point: `detail.withdrawn` is what the plugin could do at the
   * moment it was taken away, and nothing else records that once the record is
   * gone.
   */
  | "plugin.uninstall"
  /** A plugin was started or stopped. Since phase 4 that happens immediately
   *  rather than at the next load (D39). */
  | "plugin.enable"
  | "plugin.disable"
  /**
   * A plugin's stored config override was set or cleared (D39).
   *
   * An authority change, narrowly but genuinely: config decides what a plugin
   * *does* with the claims it holds — which endpoint it calls, which collection
   * it mirrors — so an operator asking "why did this plugin start writing
   * there?" is asking a question only this answers. `detail.cleared` says which
   * of the two it was, because reverting to `silo.toml` and pinning an override
   * look identical in a diff of the record.
   */
  | "plugin.configure"
  /**
   * The media library was repointed at a different store (D45).
   *
   * In scope for the same narrow reason `plugin.configure` is: it decides which
   * bucket every future upload lands in and which credential reaches it, so
   * "who moved the library, and when did uploads stop arriving in the old one"
   * is a question only this answers. `detail` carries the driver and the bucket
   * or path, and `secret_access_key_set` rather than the secret — the trail
   * records that a credential was configured, never the credential.
   */
  | "media.configure"

  /**
   * A table of `silo.toml` rewritten through `PUT /api/settings/{table}` (D47).
   *
   * The trail's own subject, since one of the settings it covers is whether
   * authentication is checked at all and another turns every schema validation
   * into an outbound fetch. `subject` is the table and `detail` is what was
   * written — none of these settings is a credential, unlike the one above.
   */
  | "settings.configure"

  /**
   * A project, environment or collection was renamed (D51).
   *
   * An authority change rather than a content one, which is what puts it in
   * this trail: claim strings name these things, so a rename **rewrites**
   * claims on `_keys` and `_plugins` records. `detail.rewritten_claims` is what
   * followed the rename; `detail.pattern_affected_claims` is the other half
   * nothing else records — claims naming the subject through a wildcard
   * ancestor, whose reach changed although no claim was edited, and which
   * therefore leave no trace anywhere but here. `subject` is the record's id,
   * because it is the one identifier the rename did not move.
   */
  | "project.rename"
  | "environment.rename"
  | "collection.rename"
  /**
   * A media folder was renamed or moved, and the move changed what some
   * folder claims reach (D117).
   *
   * Folder claims name paths and are never rewritten, so this is the only
   * record that a key lost — or gained — the files under a path.
   * `detail.affected_claims` are those claims, `detail.keys` the `_keys` ids
   * holding them and `detail.plugins` the plugins `silo.toml` declares them
   * for. Recorded only when something was affected, or with those three
   * `null` when the keys could not be read. `merge` is null for a move a
   * restart finished. `subject` is the old path.
   */
  | "media.folder.rename"
  /** Outbound webhook configuration, secret rotation, and manual triggers (D116). */
  | "webhook.create"
  | "webhook.update"
  | "webhook.delete"
  | "webhook.rotate_secret"
  | "webhook.trigger";
