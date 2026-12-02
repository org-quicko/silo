import { ValidationError } from "../errors/validation-error";
import type {
  WebhookActionEvent,
  WebhookEventDomain,
  WebhookEventMetadata,
  WebhookEventSubscription,
} from "./webhook-event";

/**
 * Closed catalog, normalization, and matching rules for webhook event subscriptions (D116).
 */
export class WebhookEvents {
  static readonly Wildcard = "*" as const;

  static readonly Domains: readonly WebhookEventDomain[] = [
    "entry",
    "collection",
    "project",
    "environment",
    "variable",
    "media",
    "settings",
    "trash",
    "transfer",
  ];

  static readonly Catalog: readonly WebhookEventMetadata[] = [
    {
      name: "entry.created",
      domain: "entry",
      label: "Entry created",
      description: "Fired after a new entry is committed to a collection.",
      scoped: "collection",
    },
    {
      name: "entry.updated",
      domain: "entry",
      label: "Entry updated",
      description: "Fired after an entry is updated via PUT or PATCH.",
      scoped: "collection",
    },
    {
      name: "entry.deleted",
      domain: "entry",
      label: "Entry deleted",
      description: "Fired after an entry is trashed or permanently deleted.",
      scoped: "collection",
    },
    {
      name: "collection.created",
      domain: "collection",
      label: "Collection created",
      description: "Fired when a new collection schema is created.",
      scoped: "collection",
    },
    {
      name: "collection.updated",
      domain: "collection",
      label: "Collection schema updated",
      description: "Fired when an existing collection schema or public access changes.",
      scoped: "collection",
    },
    {
      name: "collection.renamed",
      domain: "collection",
      label: "Collection renamed",
      description: "Fired after a collection is renamed within an environment.",
      scoped: "collection",
    },
    {
      name: "collection.deleted",
      domain: "collection",
      label: "Collection deleted",
      description: "Fired after a collection and its entries are erased or trashed.",
      scoped: "collection",
    },
    {
      name: "project.created",
      domain: "project",
      label: "Project created",
      description: "Fired when a new project is created.",
      scoped: "project",
    },
    {
      name: "project.renamed",
      domain: "project",
      label: "Project renamed",
      description: "Fired after a project is renamed.",
      scoped: "project",
    },
    {
      name: "project.deleted",
      domain: "project",
      label: "Project deleted",
      description: "Fired after a project is trashed or permanently deleted.",
      scoped: "project",
    },
    {
      name: "environment.created",
      domain: "environment",
      label: "Environment created",
      description: "Fired when a new environment is created inside a project.",
      scoped: "env",
    },
    {
      name: "environment.renamed",
      domain: "environment",
      label: "Environment renamed",
      description: "Fired after an environment is renamed.",
      scoped: "env",
    },
    {
      name: "environment.deleted",
      domain: "environment",
      label: "Environment deleted",
      description: "Fired after an environment is trashed or permanently deleted.",
      scoped: "env",
    },
    {
      name: "variable.created",
      domain: "variable",
      label: "Variable declared",
      description: "Fired when a project variable is declared (metadata only).",
      scoped: "project",
    },
    {
      name: "variable.updated",
      domain: "variable",
      label: "Variable updated",
      description: "Fired when a variable declaration or environment value changes (no raw value emitted).",
      scoped: "env",
    },
    {
      name: "variable.deleted",
      domain: "variable",
      label: "Variable deleted",
      description: "Fired when a project variable declaration is removed.",
      scoped: "project",
    },
    {
      name: "media.uploaded",
      domain: "media",
      label: "Media uploaded",
      description: "Fired when a new file is uploaded to the media library.",
      scoped: "none",
    },
    {
      name: "media.updated",
      domain: "media",
      label: "Media metadata updated",
      description: "Fired when a media asset is renamed or moved to another folder.",
      scoped: "none",
    },
    {
      name: "media.replaced",
      domain: "media",
      label: "Media bytes replaced",
      description: "Fired when an existing media asset's file bytes are replaced in place.",
      scoped: "none",
    },
    {
      name: "media.deleted",
      domain: "media",
      label: "Media deleted",
      description: "Fired when a media asset is trashed or permanently deleted.",
      scoped: "none",
    },
    {
      name: "media.folder.created",
      domain: "media",
      label: "Media folder created",
      description: "Fired when a media folder is created.",
      scoped: "none",
    },
    {
      name: "media.folder.renamed",
      domain: "media",
      label: "Media folder renamed",
      description: "Fired when a media folder is renamed or moved.",
      scoped: "none",
    },
    {
      name: "media.folder.deleted",
      domain: "media",
      label: "Media folder deleted",
      description: "Fired when a media folder is trashed or permanently deleted.",
      scoped: "none",
    },
    {
      name: "media.purged",
      domain: "media",
      label: "Media library purged",
      description: "Fired when the media library purge completes.",
      scoped: "none",
    },
    {
      name: "settings.config.updated",
      domain: "settings",
      label: "Server configuration updated",
      description: "Fired when a silo.toml section is saved via /api/settings/{table}.",
      scoped: "none",
    },
    {
      name: "settings.media.updated",
      domain: "settings",
      label: "Media settings updated",
      description: "Fired when [blob_storage] or [media] configuration is updated.",
      scoped: "none",
    },
    {
      name: "trash.restored",
      domain: "trash",
      label: "Trash item restored",
      description: "Fired when a trashed project, environment, collection, entry, or media item is restored.",
      scoped: "none",
    },
    {
      name: "trash.purged",
      domain: "trash",
      label: "Trash item purged",
      description: "Fired when a trash receipt is permanently purged manually or by retention sweep.",
      scoped: "none",
    },
    {
      name: "transfer.imported",
      domain: "transfer",
      label: "Transfer imported or copied",
      description: "Fired when an archive import or scope-to-scope copy commits.",
      scoped: "none",
    },
    {
      name: "transfer.applied",
      domain: "transfer",
      label: "Prepared transfer applied",
      description: "Fired when a prepared remote transfer commits into a destination environment.",
      scoped: "env",
    },
  ];

  private static readonly Complete: Record<WebhookActionEvent, true> = {
    "entry.created": true,
    "entry.updated": true,
    "entry.deleted": true,
    "collection.created": true,
    "collection.updated": true,
    "collection.renamed": true,
    "collection.deleted": true,
    "project.created": true,
    "project.renamed": true,
    "project.deleted": true,
    "environment.created": true,
    "environment.renamed": true,
    "environment.deleted": true,
    "variable.created": true,
    "variable.updated": true,
    "variable.deleted": true,
    "media.uploaded": true,
    "media.updated": true,
    "media.replaced": true,
    "media.deleted": true,
    "media.folder.created": true,
    "media.folder.renamed": true,
    "media.folder.deleted": true,
    "media.purged": true,
    "settings.config.updated": true,
    "settings.media.updated": true,
    "trash.restored": true,
    "trash.purged": true,
    "transfer.imported": true,
    "transfer.applied": true,
  };

  private static readonly ByName = new Map<WebhookActionEvent, WebhookEventMetadata>(
    WebhookEvents.Catalog.map((item) => [item.name, item]),
  );

  private static readonly DomainSet = new Set<string>(WebhookEvents.Domains);

  static isActionEvent(value: string): value is WebhookActionEvent {
    return Object.hasOwn(WebhookEvents.Complete, value);
  }

  static isDomainWildcard(value: string): value is `${WebhookEventDomain}.*` {
    if (!value.endsWith(".*")) return false;
    const domain = value.slice(0, -2);
    return WebhookEvents.DomainSet.has(domain);
  }

  static isValidSubscription(value: string): value is WebhookEventSubscription {
    return (
      value === WebhookEvents.Wildcard ||
      WebhookEvents.isDomainWildcard(value) ||
      WebhookEvents.isActionEvent(value)
    );
  }

  static metadata(event: WebhookActionEvent): WebhookEventMetadata {
    return WebhookEvents.ByName.get(event)!;
  }

  static domainOf(event: WebhookActionEvent): WebhookEventDomain {
    return WebhookEvents.metadata(event).domain;
  }

  /**
   * Validates, deduplicates, and collapses redundant subscriptions (`*` absorbs
   * all; `<domain>.*` absorbs events in that domain), returning a sorted list.
   */
  static normalizeSubscriptions(value: unknown): WebhookEventSubscription[] {
    if (!Array.isArray(value)) {
      throw new ValidationError("events must be an array of strings");
    }

    const valid = new Set<WebhookEventSubscription>();
    for (const raw of value) {
      if (typeof raw !== "string" || !WebhookEvents.isValidSubscription(raw)) {
        throw new ValidationError(`unknown or invalid webhook event "${String(raw)}"`);
      }
      valid.add(raw);
    }

    if (valid.has(WebhookEvents.Wildcard)) return [WebhookEvents.Wildcard];

    const domainWildcards = new Set<WebhookEventDomain>();
    for (const sub of valid) {
      if (WebhookEvents.isDomainWildcard(sub)) {
        domainWildcards.add(sub.slice(0, -2) as WebhookEventDomain);
      }
    }

    const collapsed: WebhookEventSubscription[] = [];
    for (const sub of valid) {
      if (WebhookEvents.isActionEvent(sub) && domainWildcards.has(WebhookEvents.domainOf(sub))) {
        continue;
      }
      collapsed.push(sub);
    }
    return collapsed.sort();
  }

  static matches(
    subscriptions: readonly WebhookEventSubscription[],
    event: WebhookActionEvent,
  ): boolean {
    const domain = WebhookEvents.domainOf(event);
    for (const sub of subscriptions) {
      if (sub === WebhookEvents.Wildcard) return true;
      if (sub === event) return true;
      if (sub === `${domain}.*`) return true;
    }
    return false;
  }

  /** Expands wildcards into the concrete action events covered by `subscriptions`. */
  static expand(subscriptions: readonly WebhookEventSubscription[]): WebhookActionEvent[] {
    const result: WebhookActionEvent[] = [];
    for (const entry of WebhookEvents.Catalog) {
      if (WebhookEvents.matches(subscriptions, entry.name)) {
        result.push(entry.name);
      }
    }
    return result;
  }

  /** Whether any subscribed event carries a project/env/collection scope. */
  static anyScoped(subscriptions: readonly WebhookEventSubscription[]): boolean {
    return WebhookEvents.expand(subscriptions).some(
      (name) => WebhookEvents.metadata(name).scoped !== "none",
    );
  }
}
