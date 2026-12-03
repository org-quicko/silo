import { MediaFolderClaimReach } from "@silo/shared/media-folder-claim-reach";
import type { AuditActor } from "../../audit/audit-actor";
import type { Entry } from "../../domain/entry";
import { Scope } from "../../domain/scope";
import { SystemCollections } from "../../domain/system-collections";
import type { AuditService } from "../audit-service";
import type { DeclaredPluginClaims } from "../rename-service";
import type { ServiceContext } from "../support/service-context";

/**
 * What a folder rename does to the folder claims on record (D117): nothing to
 * the strings, and an audit event naming every claim whose reach it changed.
 *
 * Folder claims name paths and are never rewritten — `MediaFolderClaimReach`
 * says why — so a rename can quietly take files out of a key's reach, or bring
 * them in. The trail is the one place that records it, the way it records the
 * pattern claims a scope rename affects (D51). Nothing is written when no claim
 * is affected: the trail holds authority changes, and a rename that changes no
 * one's reach is not one.
 *
 * Two sources, because a plugin's authority is two (D34): every `_keys` record,
 * which carries each key's claims and the managed key minted for a plugin's
 * stored grant, and what `silo.toml` declares for each plugin, which reaches no
 * record at all.
 */
export class MediaFolderGrantAudit {
  /** A page of `_keys`. The whole collection is read, page by page. */
  private static readonly PageLimit = 1000;

  private readonly context: ServiceContext;
  private readonly audit: AuditService;
  private declared: DeclaredPluginClaims = new Map();

  constructor(context: ServiceContext, audit: AuditService) {
    this.context = context;
    this.audit = audit;
  }

  /** What `silo.toml` declares for each plugin, from the config the process
   *  started on. Empty for an embedder with no config. */
  useDeclaredPluginClaims(declared: DeclaredPluginClaims): void {
    this.declared = declared;
  }

  /**
   * Called after the rename, and never allowed to fail it — `AuditService`'s
   * rule. When the keys cannot be read the event is still written, with `null`
   * where the affected claims would be: a rename the trail cannot vouch for is
   * one an operator should check, and silence would say there was nothing to.
   *
   * `merge` is null for a move finished at startup, whose marker does not
   * record it.
   */
  async recordRename(from: string, to: string, merge: boolean | null, actor: AuditActor): Promise<void> {
    let entries: Entry[];
    try {
      entries = await this.allKeys();
    } catch {
      await this.audit.record("media.folder.rename", actor, from, {
        from,
        to,
        merge,
        keys: null,
        plugins: null,
        affected_claims: null,
      });
      return;
    }

    const affected = new Set<string>();
    const keys: string[] = [];
    for (const entry of entries) {
      const claims = Array.isArray(entry.data?.claims)
        ? entry.data.claims.filter((claim: unknown): claim is string => typeof claim === "string")
        : [];
      const hit = MediaFolderClaimReach.affected(claims, from, to);
      if (hit.length === 0) continue;
      keys.push(entry.id);
      hit.forEach((claim) => affected.add(claim));
    }

    const plugins: string[] = [];
    for (const [name, claims] of this.declared) {
      const hit = MediaFolderClaimReach.affected(claims, from, to);
      if (hit.length === 0) continue;
      plugins.push(name);
      hit.forEach((claim) => affected.add(claim));
    }
    if (affected.size === 0) return;

    await this.audit.record("media.folder.rename", actor, from, {
      from,
      to,
      merge,
      keys,
      plugins,
      affected_claims: [...affected].sort(),
    });
  }

  private async allKeys(): Promise<Entry[]> {
    const seen = new Map<string, Entry>();
    for (let offset = 0; ; offset += MediaFolderGrantAudit.PageLimit) {
      const { items } = await this.context.store.list(Scope.System, SystemCollections.Keys, {
        sort: [{ path: "$.created_at", desc: false }],
        limit: MediaFolderGrantAudit.PageLimit,
        offset,
      });
      for (const entry of items) seen.set(entry.id, entry);
      if (items.length < MediaFolderGrantAudit.PageLimit) return [...seen.values()];
    }
  }
}
