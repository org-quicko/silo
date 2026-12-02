import type { Context } from "hono";
import type { Claim } from "@silo/shared/claim";
import { Claims } from "@silo/shared/claims";
import type { WebhookActionEvent } from "@silo/shared/webhook-event";
import { WebhookEvents } from "@silo/shared/webhook-events";
import type { WebhookScopeFilter } from "@silo/shared/webhook-scope-filter";
import { ForbiddenError } from "../../core/errors/forbidden-error";
import type { AuthenticatedKey } from "../../core/keys/authenticated-key";
import type { WebhookVisibilityRequirement } from "../../core/webhooks/webhook-delivery";
import type { WebhookDataMode, WebhookRecord } from "../../core/webhooks/webhook-record";
import { RouteAuth } from "./route-auth";

/**
 * Enforces `webhooks:manage` plus D37 subscription reach checks (D116).
 *
 * A key holding `webhooks:manage` with narrow content claims cannot create,
 * retarget, rotate, trigger, replay, or delete a webhook whose subscribed
 * events/scopes or historical payloads exceed the caller's own reach.
 */
export class WebhookAuthority {
  private static readonly AllScopes: readonly WebhookScopeFilter[] = [
    { project: "*", env: "*", collection: "*" },
  ];

  static requireManage(
    c: Context,
    existing?: WebhookRecord,
    proposed?: WebhookRecord,
  ): AuthenticatedKey {
    const key = RouteAuth.requireClaim(c, Claims.WebhooksManage);
    if (existing) {
      WebhookAuthority.assertCoversRecord(key, existing, "existing webhook");
    }
    if (proposed) {
      WebhookAuthority.assertCoversRecord(key, proposed, "requested webhook subscription");
    }
    return key;
  }

  static requireVisibilityReach(
    c: Context,
    visibility: readonly WebhookVisibilityRequirement[],
    label = "delivery payload",
  ): AuthenticatedKey {
    const key = RouteAuth.requireKey(c);
    for (const item of visibility) {
      const missing = WebhookAuthority.missingForRequirement(key, item);
      if (missing) {
        throw new ForbiddenError(
          `cannot access ${label} for "${item.event}"; missing claim "${missing}"`,
        );
      }
    }
    return key;
  }

  static coversRecord(key: AuthenticatedKey, record: WebhookRecord): boolean {
    if (Claims.has(key.claims, Claims.Root)) return true;
    if (record.trigger_mode === "schedule") return true;

    const scopes =
      record.scopes.length > 0 ? record.scopes : WebhookAuthority.AllScopes;
    const expanded = WebhookEvents.expand(record.events);
    for (const event of expanded) {
      for (const scope of scopes) {
        if (!WebhookAuthority.coversAction(key, event, scope, record.data_mode)) {
          return false;
        }
      }
    }
    return true;
  }

  static coversVisibility(
    key: AuthenticatedKey,
    visibility: readonly WebhookVisibilityRequirement[],
  ): boolean {
    if (Claims.has(key.claims, Claims.Root)) return true;
    for (const item of visibility) {
      if (WebhookAuthority.missingForRequirement(key, item) !== null) return false;
    }
    return true;
  }

  private static assertCoversRecord(
    key: AuthenticatedKey,
    record: WebhookRecord,
    label: string,
  ): void {
    if (Claims.has(key.claims, Claims.Root)) return;
    if (record.trigger_mode === "schedule") return;

    const scopes =
      record.scopes.length > 0 ? record.scopes : WebhookAuthority.AllScopes;
    const expanded = WebhookEvents.expand(record.events);

    for (const event of expanded) {
      for (const scope of scopes) {
        const missing = WebhookAuthority.missingForAction(key, event, scope, record.data_mode);
        if (missing) {
          throw new ForbiddenError(
            `${label} covers "${event}" at ${scope.project}/${scope.env}/${scope.collection}; this key is missing claim "${missing}"`,
          );
        }
      }
    }
  }

  private static coversAction(
    key: AuthenticatedKey,
    event: WebhookActionEvent,
    scope: WebhookScopeFilter,
    dataMode: WebhookDataMode,
  ): boolean {
    return WebhookAuthority.missingForAction(key, event, scope, dataMode) === null;
  }

  private static missingForRequirement(
    key: AuthenticatedKey,
    item: WebhookVisibilityRequirement,
  ): string | null {
    if (Claims.has(key.claims, Claims.Root)) return null;
    if (
      item.event === "webhook.scheduled" ||
      item.event === "webhook.test" ||
      item.event === "webhook.manual" ||
      item.event === "webhook.digest"
    ) {
      return null;
    }

    const filter: WebhookScopeFilter = {
      project: item.scope?.project ?? "*",
      env: item.scope?.env ?? "*",
      collection: item.scope?.collection ?? "*",
    };

    if (item.event === "settings.config.updated") {
      return Claims.has(key.claims, Claims.SettingsConfigure) ? null : Claims.SettingsConfigure;
    }
    if (item.event === "settings.media.updated") {
      return Claims.has(key.claims, Claims.MediaConfigure) ? null : Claims.MediaConfigure;
    }
    if (item.event === "transfer.imported" && !item.scope?.project) {
      if (!Claims.has(key.claims, Claims.TransferImport)) return Claims.TransferImport;
      const readClaim = Claims.collection("*", "*", "*", Claims.CollectionEntriesRead);
      return Claims.canDelegate(key.claims, [readClaim]) ? null : readClaim;
    }

    return WebhookAuthority.missingForAction(
      key,
      item.event,
      filter,
      item.data_mode ?? "raw",
    );
  }

  private static missingForAction(
    key: AuthenticatedKey,
    event: WebhookActionEvent,
    scope: WebhookScopeFilter,
    dataMode: WebhookDataMode,
  ): Claim | null {
    const required = WebhookAuthority.requiredClaimsFor(event, scope, dataMode);
    for (const claim of required) {
      if (!Claims.canDelegate(key.claims, [claim])) return claim;
    }
    return null;
  }

  private static requiredClaimsFor(
    event: WebhookActionEvent,
    scope: WebhookScopeFilter,
    dataMode: WebhookDataMode,
  ): Claim[] {
    const domain = WebhookEvents.domainOf(event);
    switch (domain) {
      case "entry":
        return [
          Claims.collection(
            scope.project,
            scope.env,
            scope.collection,
            dataMode === "metadata"
              ? Claims.CollectionSchemaRead
              : Claims.CollectionEntriesRead,
          ),
        ];
      case "collection":
        return [
          Claims.collection(scope.project, scope.env, scope.collection, Claims.CollectionSchemaRead),
        ];
      case "project":
        return [Claims.collection(scope.project, "*", "*", Claims.CollectionSchemaRead)];
      case "environment":
        return [Claims.collection(scope.project, scope.env, "*", Claims.CollectionSchemaRead)];
      case "variable":
        if (event === "variable.updated") {
          return [Claims.collection(scope.project, scope.env, "*", Claims.CollectionEntriesRead)];
        }
        return [Claims.collection(scope.project, "*", "*", Claims.CollectionSchemaRead)];
      case "media":
        // Reading media catalog metadata requires no separate claim since D58.
        return [];
      case "settings":
        if (event === "settings.config.updated") return [Claims.SettingsConfigure];
        return [Claims.MediaConfigure];
      case "trash":
        return [
          Claims.collection(scope.project, scope.env, scope.collection, Claims.CollectionEntriesRead),
          Claims.collection(scope.project, scope.env, scope.collection, Claims.CollectionSchemaRead),
        ];
      case "transfer":
        if (event === "transfer.applied") {
          return [
            Claims.TransferCopy,
            Claims.collection(scope.project, scope.env, "*", Claims.CollectionEntriesRead),
          ];
        }
        return [
          Claims.TransferImport,
          Claims.collection(scope.project, scope.env, scope.collection, Claims.CollectionEntriesRead),
        ];
    }
  }
}
